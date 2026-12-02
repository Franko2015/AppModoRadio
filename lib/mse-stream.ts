/**
 * Reproductor de directo sin cortes con Media Source Extensions (MSE).
 *
 * PROBLEMA: el proxy /api/stream vive en una función de Vercel que se corta cada
 * `maxDuration` (300 s). Con <audio src="/api/stream"> eso se oye como un silencio
 * de 2–3 s cada 5 minutos (en mitad de las canciones) mientras se reconecta.
 *
 * SOLUCIÓN: leemos el stream con fetch() y vamos añadiendo los bytes a un
 * SourceBuffer. Antes de que la conexión llegue a su límite abrimos otra en
 * paralelo. Icecast envía exactamente los mismos bytes a todos los oyentes y la
 * conexión nueva empieza con unos segundos de "ráfaga" del pasado, así que
 * localizamos en ella un trozo que ya habíamos recibido y seguimos justo desde
 * el byte siguiente al último añadido: empalme exacto, sin silencio ni repeticiones.
 *
 * Si la conexión se cae sin aviso (red), se reconecta al instante y se empalma
 * igual mientras el audio ya descargado siga sonando (~4 s de margen).
 *
 * Solo se usa con el proxy del mismo dominio (fetch necesita CORS) y en
 * navegadores con MSE + MP3/AAC. iOS queda fuera a propósito: su
 * ManagedMediaSource deja de descargar con la pantalla bloqueada.
 */
import { isIOS } from "./device";

/** Abrimos la conexión de relevo a los 240 s (el servidor corta a los ~295 s). */
const HANDOFF_AFTER_MS = 240_000;
/** Si en este tiempo no aparece el empalme, cambiamos igualmente de conexión. */
const HANDOFF_TIMEOUT_MS = 12_000;
/** Con la conexión anterior ya caída no podemos esperar tanto: el buffer se agota. */
const RESCUE_TIMEOUT_MS = 2_500;
/** Trozo de bytes ya recibidos que buscamos en la conexión nueva. */
const NEEDLE_BYTES = 2048;
/** Máximo que guardamos de la conexión nueva mientras buscamos el empalme. */
const MAX_PENDING_BYTES = 512 * 1024;
/** Audio ya escuchado que se conserva en memoria (el resto se libera). */
const KEEP_BEHIND_S = 20;
/** Si por un corte nos quedamos muy atrás del directo, saltamos hacia delante. */
const MAX_LATENCY_S = 25;
/** Reintentos seguidos sin recibir datos antes de rendirnos (y pasar a otra fuente). */
const MAX_RECONNECTS = 6;

export function canUseMseStream(): boolean {
  if (typeof window === "undefined" || typeof MediaSource === "undefined") return false;
  if (isIOS()) return false;
  try {
    return MediaSource.isTypeSupported("audio/mpeg");
  } catch {
    return false;
  }
}

export interface MseStreamHandle {
  /** Detiene descargas y libera el MediaSource (no toca audio.src). */
  destroy: () => void;
}

interface Options {
  url: string;
  /** Se llama una sola vez si el stream no puede continuar. */
  onFatal: (reason: string) => void;
}

interface Connection {
  controller: AbortController;
  /** true mientras sus bytes se añaden al SourceBuffer. */
  live: boolean;
  /** Relevo: bytes recibidos mientras buscamos el empalme. */
  pending: Uint8Array;
  /** Relevo: trozo ya añadido que buscamos y posición (en bytes añadidos) donde terminaba. */
  needle: Uint8Array;
  needleEnd: number;
  /** Bytes a descartar de lo que llegue (empalme aún por delante de lo recibido). */
  skip: number;
  gotData: boolean;
}

const RESET = "reset" as const;

/**
 * Asigna un MediaSource a `audio` y empieza a alimentarlo. Devuelve enseguida
 * (de forma síncrona) para que el llamador pueda hacer audio.play() dentro del
 * gesto del usuario.
 */
export function attachMseStream(audio: HTMLAudioElement, { url, onFatal }: Options): MseStreamHandle {
  const ms = new MediaSource();
  const objectUrl = URL.createObjectURL(ms);
  let sb: SourceBuffer | null = null;
  let destroyed = false;
  let fatalSent = false;

  /** Cola de bytes pendientes de añadir al SourceBuffer ("reset" = reiniciar el analizador). */
  const queue: Array<Uint8Array | typeof RESET> = [];
  /** Total de bytes añadidos y los últimos NEEDLE_BYTES de ellos. */
  let appended = 0;
  let tail: Uint8Array = new Uint8Array(0);

  let current: Connection | null = null;
  let next: Connection | null = null;
  let currentDead = false;
  let handoffTimer: number | undefined;
  let reconnects = 0;
  let lastTrim = 0;

  const fatal = (reason: string) => {
    if (destroyed || fatalSent) return;
    fatalSent = true;
    destroy();
    onFatal(reason);
  };

  /* ───────────────────────── SourceBuffer ───────────────────────── */

  const pump = () => {
    if (destroyed || !sb || sb.updating || ms.readyState !== "open") return;
    // Liberar el audio ya escuchado para no agotar la cuota del navegador.
    const now = audio.currentTime;
    if (now - lastTrim > 10 && sb.buffered.length && now - sb.buffered.start(0) > KEEP_BEHIND_S + 5) {
      lastTrim = now;
      try {
        sb.remove(0, now - KEEP_BEHIND_S);
        return; // "updateend" vuelve a llamar a pump()
      } catch {
        /* seguimos sin liberar */
      }
    }
    let item = queue.shift();
    while (item === RESET) {
      try {
        sb.abort(); // empalme inexacto: que el analizador busque la siguiente trama
      } catch {}
      item = queue.shift();
    }
    if (!item) return;
    try {
      sb.appendBuffer(item as Uint8Array<ArrayBuffer>);
    } catch (e) {
      if ((e as DOMException).name === "QuotaExceededError") {
        queue.unshift(item);
        try {
          sb.remove(0, Math.max(0, now - 2));
        } catch {}
        return;
      }
      fatal(`appendBuffer: ${(e as Error).message}`);
    }
  };

  const enqueue = (bytes: Uint8Array) => {
    if (!bytes.length) return;
    queue.push(bytes);
    appended += bytes.length;
    tail = appendTail(tail, bytes);
    pump();
  };

  /** Si un corte nos dejó muy por detrás del directo, saltamos al final de lo descargado. */
  const catchUpIfLagging = () => {
    if (!sb || !sb.buffered.length) return;
    const end = sb.buffered.end(sb.buffered.length - 1);
    if (end - audio.currentTime > MAX_LATENCY_S) audio.currentTime = end - 3;
  };

  /* ─────────────────────────── conexiones ─────────────────────────── */

  const open = (asCandidate: boolean): Connection => {
    const conn: Connection = {
      controller: new AbortController(),
      live: !asCandidate,
      pending: new Uint8Array(0),
      // Referencia para el empalme: lo último añadido hasta ahora.
      needle: tail.slice(),
      needleEnd: appended,
      skip: 0,
      gotData: false,
    };
    void read(conn);
    return conn;
  };

  const read = async (conn: Connection) => {
    const sep = url.includes("?") ? "&" : "?";
    let res: Response;
    try {
      res = await fetch(`${url}${sep}t=${Date.now()}`, { cache: "no-store", signal: conn.controller.signal });
    } catch {
      return onConnectionEnd(conn);
    }
    if (!res.ok || !res.body) {
      res.body?.cancel().catch(() => {});
      return onConnectionEnd(conn);
    }

    if (!sb) {
      const type = (res.headers.get("content-type") || "audio/mpeg").split(";")[0].trim();
      if (!MediaSource.isTypeSupported(type)) {
        conn.controller.abort();
        return fatal(`MSE no soporta ${type}`);
      }
      if (ms.readyState !== "open") await waitForOpen(ms);
      if (destroyed) return;
      try {
        sb = ms.addSourceBuffer(type);
        sb.mode = "sequence"; // MP3/AAC no traen marcas de tiempo
        sb.addEventListener("updateend", pump);
      } catch (e) {
        conn.controller.abort();
        return fatal(`addSourceBuffer: ${(e as Error).message}`);
      }
    }

    // El servidor nos corta hacia los 295 s: preparamos el relevo antes.
    if (conn === current) scheduleHandoff(HANDOFF_AFTER_MS);

    const reader = res.body.getReader();
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done || destroyed) break;
        if (conn !== current && conn !== next) break; // ya sustituida por otra conexión
        if (!value?.length) continue;
        conn.gotData = true;
        if (conn.live) {
          reconnects = 0;
          feedLive(conn, value);
        } else {
          conn.pending = joinBytes(conn.pending, value);
          trySplice(conn);
        }
      }
    } catch {
      /* corte de red o abort() */
    }
    reader.cancel().catch(() => {});
    onConnectionEnd(conn);
  };

  const feedLive = (conn: Connection, bytes: Uint8Array) => {
    if (conn.skip) {
      const drop = Math.min(conn.skip, bytes.length);
      conn.skip -= drop;
      bytes = bytes.subarray(drop);
    }
    enqueue(bytes);
  };

  const scheduleHandoff = (afterMs: number) => {
    window.clearTimeout(handoffTimer);
    handoffTimer = window.setTimeout(startCandidate, afterMs);
  };

  /** Abre una conexión de relevo (planificada o de rescate tras un corte). */
  const startCandidate = () => {
    if (destroyed || next) return;
    const candidate = open(true);
    next = candidate;
    watchCandidate(candidate, Date.now());
  };

  /**
   * Si el relevo recibe datos pero el empalme no aparece, se usa tal cual.
   * Si no recibe nada, se aborta (onConnectionEnd decide si reintentar).
   */
  const watchCandidate = (candidate: Connection, startedAt: number) => {
    window.setTimeout(
      () => {
        if (next !== candidate || destroyed) return;
        if (candidate.gotData) return promote(candidate, false);
        const waited = Date.now() - startedAt;
        if (waited < (currentDead ? 10_000 : HANDOFF_TIMEOUT_MS)) return watchCandidate(candidate, startedAt);
        candidate.controller.abort(); // colgado sin datos
      },
      currentDead ? RESCUE_TIMEOUT_MS : HANDOFF_TIMEOUT_MS,
    );
  };

  /** Busca en la conexión nueva el trozo de referencia y calcula dónde continuar. */
  const trySplice = (conn: Connection) => {
    if (conn.needle.length < 256) return promote(conn, false);
    const at = lastIndexOf(conn.pending, conn.needle);
    if (at >= 0) {
      // Bytes que ya añadimos (por la conexión anterior) después de la referencia.
      const already = appended - conn.needleEnd;
      const from = at + conn.needle.length + already;
      conn.skip = Math.max(0, from - conn.pending.length);
      conn.pending = conn.pending.subarray(Math.min(from, conn.pending.length));
      return promote(conn, true);
    }
    if (conn.pending.length > MAX_PENDING_BYTES) conn.pending = conn.pending.slice(-MAX_PENDING_BYTES / 2);
  };

  /** La conexión `conn` pasa a alimentar el audio; la anterior se cierra. */
  const promote = (conn: Connection, spliced: boolean) => {
    if (destroyed || conn.live) return;
    const old = current;
    current = conn;
    currentDead = false;
    if (next === conn) next = null;
    if (old && old !== conn) {
      old.live = false;
      old.controller.abort();
    }
    conn.live = true;
    if (!spliced) queue.push(RESET);
    const pending = conn.pending;
    conn.pending = new Uint8Array(0);
    if (pending.length) feedLive(conn, pending);
    if (conn.gotData) reconnects = 0;
    scheduleHandoff(HANDOFF_AFTER_MS);
    catchUpIfLagging();
  };

  const onConnectionEnd = (conn: Connection) => {
    if (destroyed) return;

    if (conn === next) {
      // Falló el relevo. Si la conexión principal sigue viva, se reintenta en un rato.
      next = null;
      if (!currentDead) return scheduleHandoff(10_000);
      return rescue();
    }
    if (conn !== current) return; // conexión antigua ya sustituida

    // Nunca llegó a sonar (radio fuera del aire, error 502…): que el reproductor pruebe otra fuente.
    if (appended === 0 && !conn.gotData) return fatal("la señal no respondió");

    currentDead = true;
    if (next) {
      // Ya hay relevo en marcha: si no empalma pronto, lo usamos tal cual.
      watchCandidate(next, Date.now());
      return;
    }
    rescue();
  };

  /** Reconexión tras un corte inesperado (la primera, inmediata). */
  const rescue = () => {
    if (++reconnects > MAX_RECONNECTS) return fatal("sin conexión con la señal");
    window.clearTimeout(handoffTimer);
    const delay = reconnects === 1 ? 0 : Math.min(4000, 500 * reconnects);
    handoffTimer = window.setTimeout(startCandidate, delay);
  };

  /* ───────────────────────────── ciclo de vida ───────────────────────────── */

  const destroy = () => {
    if (destroyed) return;
    destroyed = true;
    window.clearTimeout(handoffTimer);
    current?.controller.abort();
    next?.controller.abort();
    current = next = null;
    queue.length = 0;
    // Sin endOfStream(): dispararía "ended" en el <audio> y el reproductor lo tomaría por un corte.
    URL.revokeObjectURL(objectUrl);
  };

  audio.src = objectUrl;
  current = open(false);

  return { destroy };
}

/* ───────────────────────────── utilidades ───────────────────────────── */

function waitForOpen(ms: MediaSource): Promise<void> {
  return new Promise((resolve) => ms.addEventListener("sourceopen", () => resolve(), { once: true }));
}

function joinBytes(a: Uint8Array, b: Uint8Array): Uint8Array {
  if (!a.length) return b;
  const out = new Uint8Array(a.length + b.length);
  out.set(a, 0);
  out.set(b, a.length);
  return out;
}

function appendTail(tail: Uint8Array, bytes: Uint8Array): Uint8Array {
  if (bytes.length >= NEEDLE_BYTES) return bytes.slice(bytes.length - NEEDLE_BYTES);
  const keep = Math.min(tail.length, NEEDLE_BYTES - bytes.length);
  const out = new Uint8Array(keep + bytes.length);
  out.set(tail.subarray(tail.length - keep), 0);
  out.set(bytes, keep);
  return out;
}

/** Última aparición de `needle` en `hay` (la más cercana al directo), o -1. */
function lastIndexOf(hay: Uint8Array, needle: Uint8Array): number {
  const n = needle.length;
  if (!n || hay.length < n) return -1;
  const first = needle[0];
  outer: for (let i = hay.length - n; i >= 0; i--) {
    if (hay[i] !== first) continue;
    for (let j = 1; j < n; j++) if (hay[i + j] !== needle[j]) continue outer;
    return i;
  }
  return -1;
}
