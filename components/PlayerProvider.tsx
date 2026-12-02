"use client";

/**
 * PlayerProvider — cerebro del reproductor.
 *
 * ESTRATEGIA DE AUDIO (HTTP vs HTTPS):
 *  - El sitio se sirve por HTTPS (Vercel) e Icecast por HTTP:22372.
 *    Chrome/Edge "autoactualizan" el audio http→https (y falla), Safari/iOS y
 *    Firefox lo bloquean como Mixed Content. Por eso se prueba una lista de
 *    fuentes en orden (ver buildSources) y se pasa a la siguiente si una falla.
 *  - El primer play() se ejecuta de forma SÍNCRONA dentro del clic del usuario
 *    (requisito de iOS Safari y de la política de autoplay de Chrome).
 *  - Al pausar no "congelamos" el directo: al reanudar se pide la señal de nuevo
 *    (con un parámetro anti-caché) para volver al momento en vivo.
 *  - Si una fuente que ya sonaba se corta (p. ej. el proxy llega a su
 *    maxDuration en Vercel, o se cae la red), se reconecta automáticamente.
 *  - Con el proxy, donde el navegador lo permite, el audio se alimenta por MSE
 *    (lib/mse-stream.ts): la conexión se renueva antes del corte de Vercel y se
 *    empalma sin silencios. Si MSE falla, se usa el <audio> normal.
 *
 * Además gestiona: volumen/mute persistentes, sondeo de /api/now-playing,
 * historial local de respaldo, Media Session API (pantalla de bloqueo) y teclas
 * multimedia de teclados y controles remotos de Smart TV.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { canControlVolume } from "@/lib/device";
import { attachMseStream, canUseMseStream, type MseStreamHandle } from "@/lib/mse-stream";
import { SITE, STREAM_PUBLIC } from "@/lib/site";
import type { NowPlaying, Track } from "@/lib/types";

export type PlayerStatus = "idle" | "connecting" | "playing" | "paused" | "error";

interface Source {
  url: string;
  label: string;
  /** Alimentar el <audio> por Media Source Extensions (reconexión sin cortes). */
  mse?: boolean;
}

interface PlayerContextValue {
  status: PlayerStatus;
  /** true mientras el usuario quiere escuchar (sonando o conectando). */
  isActive: boolean;
  volume: number;
  muted: boolean;
  canSetVolume: boolean;
  nowPlaying: NowPlaying | null;
  metaLoading: boolean;
  history: Track[];
  historyIsLocal: boolean;
  sourceLabel: string | null;
  errorMessage: string | null;
  play: () => void;
  pause: () => void;
  toggle: () => void;
  setVolume: (v: number) => void;
  toggleMute: () => void;
  tvMode: boolean;
  setTvMode: (v: boolean) => void;
  helpOpen: boolean;
  setHelpOpen: (v: boolean) => void;
}

const PlayerContext = createContext<PlayerContextValue | null>(null);

export function usePlayer(): PlayerContextValue {
  const ctx = useContext(PlayerContext);
  if (!ctx) throw new Error("usePlayer debe usarse dentro de <PlayerProvider>");
  return ctx;
}

const LS_VOLUME = "modo-radio:volume";
const LS_MUTED = "modo-radio:muted";
const LS_HISTORY = "modo-radio:history";
const CONNECT_TIMEOUT_MS = 15_000; // si una fuente no suena en 15 s, se prueba la siguiente
const MAX_RETRIES_SAME_SOURCE = 4;
const UNLOAD_AFTER_PAUSE_MS = 10_000; // corta la descarga tras 10 s en pausa

/**
 * Lista ordenada de fuentes de audio según el contexto (http/https).
 * `detectedUrl` es la URL del mount que el servidor detectó al aire (Icecast).
 */
function buildSources(detectedUrl: string | null): Source[] {
  const list: Source[] = [];
  const add = (url: string | null | undefined, label: string, mse = false) => {
    if (url && !list.some((s) => s.url === url && !!s.mse === mse)) list.push({ url, label, mse });
  };
  const pageIsHttp = window.location.protocol === "http:";
  const direct = detectedUrl || STREAM_PUBLIC.directUrl;

  if (STREAM_PUBLIC.httpsUrl) add(STREAM_PUBLIC.httpsUrl, "Señal HTTPS directa");
  if (pageIsHttp) {
    add(direct, "Señal directa");
    add(STREAM_PUBLIC.directUrl, "Señal directa");
    STREAM_PUBLIC.altDirectUrls.forEach((u) => add(u, "Señal directa (alternativa)"));
  }
  if (STREAM_PUBLIC.proxyUrl) {
    if (canUseMseStream()) add(STREAM_PUBLIC.proxyUrl, "Señal segura", true);
    add(STREAM_PUBLIC.proxyUrl, "Señal segura");
  }
  // Último intento: algunos navegadores de Smart TV todavía permiten audio HTTP en HTTPS.
  if (!pageIsHttp) add(direct, "Señal directa (HTTP)");
  return list;
}

function cacheBust(url: string): string {
  return `${url}${url.includes("?") ? "&" : "?"}t=${Date.now()}`;
}

function unload(audio: HTMLAudioElement, mse: { current: MseStreamHandle | null }) {
  mse.current?.destroy();
  mse.current = null;
  audio.pause();
  audio.removeAttribute("src");
  audio.load(); // cierra la conexión de red
}

export function PlayerProvider({ children }: { children: ReactNode }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const [status, setStatus] = useState<PlayerStatus>("idle");
  const [volume, setVolumeState] = useState(0.9);
  const [muted, setMuted] = useState(false);
  const [canSetVolume, setCanSetVolume] = useState(true);
  const [sourceLabel, setSourceLabel] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [nowPlaying, setNowPlaying] = useState<NowPlaying | null>(null);
  const [metaLoading, setMetaLoading] = useState(true);
  const [localHistory, setLocalHistory] = useState<Track[]>([]);
  const [tvMode, setTvMode] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);

  // Estado mutable del motor de reproducción (refs para evitar closures obsoletos).
  const sourcesRef = useRef<Source[]>([]);
  const indexRef = useRef(0);
  const lastGoodRef = useRef<number | null>(null);
  const genRef = useRef(0);
  const wantPlayRef = useRef(false);
  const reachedPlayingRef = useRef(false);
  const retriesRef = useRef(0);
  const connectTimerRef = useRef<number | undefined>(undefined);
  const retryTimerRef = useRef<number | undefined>(undefined);
  const unloadTimerRef = useRef<number | undefined>(undefined);
  const lastToggleRef = useRef(0);
  const streamUrlRef = useRef<string | null>(null);
  const mseRef = useRef<MseStreamHandle | null>(null);

  const clearTimers = () => {
    window.clearTimeout(connectTimerRef.current);
    window.clearTimeout(retryTimerRef.current);
    window.clearTimeout(unloadTimerRef.current);
  };

  /* ───────────── motor: iniciar una fuente / manejar fallos ───────────── */

  const engineRef = useRef<{ start: (i: number) => void; fail: (gen: number) => void } | null>(null);

  const start = useCallback((index: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    clearTimers();
    const source = sourcesRef.current[index];

    if (!source) {
      // Se agotaron todas las fuentes.
      wantPlayRef.current = false;
      genRef.current++;
      unload(audio, mseRef);
      setStatus("error");
      setErrorMessage(
        "No pudimos conectar con la señal. Puede que la radio esté fuera del aire o que tu navegador bloquee el audio.",
      );
      setHelpOpen(true);
      return;
    }

    const gen = ++genRef.current;
    indexRef.current = index;
    reachedPlayingRef.current = false;
    setStatus("connecting");
    setSourceLabel(source.label);
    setErrorMessage(null);

    mseRef.current?.destroy();
    mseRef.current = null;
    if (source.mse) {
      mseRef.current = attachMseStream(audio, {
        url: source.url,
        onFatal: () => {
          if (gen === genRef.current) engineRef.current?.fail(gen);
        },
      });
    } else {
      audio.src = cacheBust(source.url);
    }
    // ⚠️ play() se llama sin await previo para conservar el "gesto del usuario" en iOS.
    const promise = audio.play();
    promise?.catch((err: DOMException) => {
      if (gen !== genRef.current) return;
      if (err.name === "NotAllowedError") {
        // Autoplay bloqueado: hace falta un toque explícito del usuario.
        wantPlayRef.current = false;
        unload(audio, mseRef);
        setStatus("paused");
        setErrorMessage("Tu navegador pidió confirmación: pulsa Play otra vez para escuchar.");
        return;
      }
      if (err.name === "AbortError") return; // reemplazado por otro intento
      engineRef.current?.fail(gen);
    });

    connectTimerRef.current = window.setTimeout(() => {
      if (gen === genRef.current && !reachedPlayingRef.current) engineRef.current?.fail(gen);
    }, CONNECT_TIMEOUT_MS);
  }, []);

  const fail = useCallback(
    (gen: number) => {
      if (gen !== genRef.current || !wantPlayRef.current) return;
      const idx = indexRef.current;
      // Una fuente que ya funcionó se cortó → reintentar la misma con espera creciente.
      if (lastGoodRef.current === idx && retriesRef.current < MAX_RETRIES_SAME_SOURCE) {
        retriesRef.current++;
        genRef.current++; // invalida eventos del intento anterior
        setStatus("connecting");
        window.clearTimeout(retryTimerRef.current);
        // El primer reintento es inmediato: un corte planificado del proxy no debe oírse.
        retryTimerRef.current = window.setTimeout(() => start(idx), retriesRef.current === 1 ? 0 : 700 * retriesRef.current);
        return;
      }
      retriesRef.current = 0;
      if (lastGoodRef.current === idx) lastGoodRef.current = null;
      start(idx + 1);
    },
    [start],
  );

  useEffect(() => {
    engineRef.current = { start, fail };
  }, [start, fail]);

  /* ─────────────────────────── API pública ─────────────────────────── */

  const play = useCallback(() => {
    // Se recalcula en cada Play: el mount detectado puede haber cambiado.
    sourcesRef.current = buildSources(streamUrlRef.current);
    wantPlayRef.current = true;
    retriesRef.current = 0;
    start(lastGoodRef.current ?? 0);
  }, [start]);

  const pause = useCallback(() => {
    const audio = audioRef.current;
    wantPlayRef.current = false;
    genRef.current++;
    clearTimers();
    setStatus("paused");
    if (!audio) return;
    audio.pause();
    // Mantener la fuente cargada unos segundos deja visibles los controles de la
    // pantalla de bloqueo; después cortamos la descarga para ahorrar datos.
    unloadTimerRef.current = window.setTimeout(() => {
      if (!wantPlayRef.current) unload(audio, mseRef);
    }, UNLOAD_AFTER_PAUSE_MS);
  }, []);

  const toggle = useCallback(() => {
    // Antirrebote: algunas TVs envían a la vez keydown y acción de Media Session.
    const now = Date.now();
    if (now - lastToggleRef.current < 350) return;
    lastToggleRef.current = now;
    if (wantPlayRef.current) pause();
    else play();
  }, [play, pause]);

  const setVolume = useCallback((v: number) => {
    const clamped = Math.min(1, Math.max(0, v));
    setVolumeState(clamped);
    if (clamped > 0) setMuted(false);
    try {
      localStorage.setItem(LS_VOLUME, String(clamped));
    } catch {}
  }, []);

  const toggleMute = useCallback(() => {
    setMuted((m) => {
      try {
        localStorage.setItem(LS_MUTED, String(!m));
      } catch {}
      return !m;
    });
  }, []);

  /* ───────────────────── eventos del elemento <audio> ───────────────────── */

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const onPlaying = () => {
      if (!wantPlayRef.current) return;
      reachedPlayingRef.current = true;
      lastGoodRef.current = indexRef.current;
      retriesRef.current = 0;
      window.clearTimeout(connectTimerRef.current);
      setStatus("playing");
      setErrorMessage(null);
      setHelpOpen(false);
    };
    const onWaiting = () => {
      if (wantPlayRef.current) setStatus("connecting");
    };
    const onFailure = () => {
      if (wantPlayRef.current && audio.getAttribute("src")) fail(genRef.current);
    };
    const onPause = () => {
      // Pausa externa (llamada entrante en iOS, auriculares desconectados, etc.).
      const gen = genRef.current;
      window.setTimeout(() => {
        if (audio.paused && wantPlayRef.current && reachedPlayingRef.current && gen === genRef.current && !audio.ended) {
          pause();
        }
      }, 0);
    };

    audio.addEventListener("playing", onPlaying);
    audio.addEventListener("waiting", onWaiting);
    audio.addEventListener("error", onFailure);
    audio.addEventListener("ended", onFailure); // un directo "terminado" = corte de conexión
    audio.addEventListener("pause", onPause);
    return () => {
      audio.removeEventListener("playing", onPlaying);
      audio.removeEventListener("waiting", onWaiting);
      audio.removeEventListener("error", onFailure);
      audio.removeEventListener("ended", onFailure);
      audio.removeEventListener("pause", onPause);
    };
  }, [fail, pause]);

  /* ─────────────────────── volumen (persistente) ─────────────────────── */

  // Restaurar preferencias guardadas tras montar (localStorage no existe en el
  // servidor; leerlo en el render inicial rompería la hidratación).
  useEffect(() => {
    try {
      const v = parseFloat(localStorage.getItem(LS_VOLUME) ?? "");
      const savedMuted = localStorage.getItem(LS_MUTED) === "true";
      const h = JSON.parse(localStorage.getItem(LS_HISTORY) ?? "[]");
      // eslint-disable-next-line react-hooks/set-state-in-effect -- sincronización única con almacenamiento externo
      setCanSetVolume(canControlVolume());
      if (Number.isFinite(v)) setVolumeState(Math.min(1, Math.max(0, v)));
      setMuted(savedMuted);
      if (Array.isArray(h)) setLocalHistory(h.slice(0, 20));
    } catch {}
    // Enlace directo al Modo TV (ideal como favorito en la Smart TV): /?tv=1
    if (new URLSearchParams(window.location.search).has("tv")) setTvMode(true);
  }, []);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = volume;
    audio.muted = muted;
  }, [volume, muted]);

  /* ───────────────────── metadatos: /api/now-playing ───────────────────── */

  // Historial local de respaldo (Icecast no guarda historial): anota cada título nuevo.
  const rememberTrack = useCallback((cur: Track) => {
    setLocalHistory((prev) => {
      if (prev[0]?.title === cur.title) return prev;
      const next = [{ ...cur, playedAt: new Date().toISOString() }, ...prev.filter((t) => t.title !== cur.title)].slice(
        0,
        20,
      );
      try {
        localStorage.setItem(LS_HISTORY, JSON.stringify(next));
      } catch {}
      return next;
    });
  }, []);

  useEffect(() => {
    let stopped = false;
    let timer: number | undefined;
    let controller: AbortController | null = null;
    let lastKey = "";
    let offline = false;

    const schedule = () => {
      if (stopped) return;
      const ms =
        offline && !wantPlayRef.current
          ? STREAM_PUBLIC.pollOfflineMs
          : document.hidden
            ? STREAM_PUBLIC.pollHiddenMs
            : STREAM_PUBLIC.pollMs;
      timer = window.setTimeout(load, ms);
    };
    async function load() {
      window.clearTimeout(timer);
      // Pestaña oculta y sin sonar → no gastamos peticiones.
      if (document.hidden && !wantPlayRef.current) return schedule();
      controller?.abort();
      controller = new AbortController();
      try {
        const res = await fetch("/api/now-playing", { cache: "no-store", signal: controller.signal });
        if (res.ok) {
          const data = (await res.json()) as NowPlaying;
          offline = !data.online;
          if (data.mount) streamUrlRef.current = data.streamUrl;
          // Solo re-renderizamos si algo cambió (no por la hora de consulta).
          const key = JSON.stringify({ ...data, updatedAt: null });
          if (!stopped && key !== lastKey) {
            lastKey = key;
            setNowPlaying(data);
            if (data.current) rememberTrack(data.current);
          }
        }
      } catch {
        /* red caída: mantenemos el último dato */
      } finally {
        if (!stopped) setMetaLoading(false);
        schedule();
      }
    }

    load();
    const onVisible = () => {
      if (!document.hidden) load();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      controller?.abort();
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [rememberTrack]);

  const current = nowPlaying?.current ?? null;
  const currentTitle = current?.title ?? null;
  const serverHistory = nowPlaying?.history;
  const historyIsLocal = !serverHistory?.length;
  const history = useMemo(
    () => (historyIsLocal ? localHistory.filter((t) => t.title !== currentTitle) : (serverHistory ?? [])),
    [historyIsLocal, localHistory, currentTitle, serverHistory],
  );

  /* ───────────── Media Session API (pantalla de bloqueo / controles) ───────────── */

  const isActive = status === "playing" || status === "connecting";

  useEffect(() => {
    if (!("mediaSession" in navigator)) return;
    const cur = current;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: cur?.song || SITE.name,
        artist: cur?.artist || (cur ? SITE.name : SITE.tagline),
        album: `${SITE.name} · En vivo`,
        artwork: [96, 128, 192, 256, 384, 512].map((s) => ({
          src: `/icons/icon-${s}.png`,
          sizes: `${s}x${s}`,
          type: "image/png",
        })),
      });
    } catch {}
  }, [current]);

  useEffect(() => {
    if (!("mediaSession" in navigator)) return;
    navigator.mediaSession.playbackState = isActive ? "playing" : status === "idle" ? "none" : "paused";
  }, [isActive, status]);

  useEffect(() => {
    if (!("mediaSession" in navigator)) return;
    const set = (action: MediaSessionAction, handler: MediaSessionActionHandler | null) => {
      try {
        navigator.mediaSession.setActionHandler(action, handler);
      } catch {
        /* acción no soportada en este navegador */
      }
    };
    set("play", () => play());
    set("pause", () => pause());
    set("stop", () => pause());
    // Es un directo: no hay adelantar/retroceder.
    set("seekbackward", null);
    set("seekforward", null);
    set("seekto", null);
    set("previoustrack", null);
    set("nexttrack", null);
  }, [play, pause]);

  // Título de la pestaña con la canción actual.
  useEffect(() => {
    const base = `${SITE.name} · ${SITE.tagline}`;
    const cur = current;
    document.title = isActive && cur ? `▶ ${cur.song}${cur.artist ? ` – ${cur.artist}` : ""} | ${SITE.name}` : base;
  }, [isActive, current]);

  /* ─────────── teclas multimedia (teclados, controles remotos de TV) ─────────── */

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const typing =
        t &&
        ((t.tagName === "INPUT" && (t as HTMLInputElement).type !== "range") ||
          t.tagName === "TEXTAREA" ||
          t.isContentEditable);
      if (typing || e.ctrlKey || e.metaKey || e.altKey) return;

      const code = e.keyCode;
      if (e.key === "MediaPlayPause" || code === 179 || code === 10252) {
        e.preventDefault();
        toggle();
      } else if (e.key === "MediaPlay" || code === 415) {
        e.preventDefault();
        if (!wantPlayRef.current) play();
      } else if (e.key === "MediaPause" || e.key === "MediaStop" || code === 19 || code === 413) {
        e.preventDefault();
        if (wantPlayRef.current) pause();
      } else if ((e.key === " " || e.key === "k") && (!t || t === document.body)) {
        // Espacio/K solo cuando no hay un botón enfocado (si no, se activaría dos veces).
        e.preventDefault();
        toggle();
      } else if (e.key === "m" || e.key === "M") {
        toggleMute();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggle, play, pause, toggleMute]);

  useEffect(
    () => () => {
      clearTimers();
      mseRef.current?.destroy();
    },
    [],
  );

  const value: PlayerContextValue = {
    status,
    isActive,
    volume,
    muted,
    canSetVolume,
    nowPlaying,
    metaLoading,
    history,
    historyIsLocal,
    sourceLabel,
    errorMessage,
    play,
    pause,
    toggle,
    setVolume,
    toggleMute,
    tvMode,
    setTvMode,
    helpOpen,
    setHelpOpen,
  };

  return (
    <PlayerContext.Provider value={value}>
      {children}
      {/* preload="none": no se descarga nada hasta que el usuario pulsa Play. */}
      <audio ref={audioRef} preload="none" aria-hidden="true" className="hidden" />
    </PlayerContext.Provider>
  );
}
