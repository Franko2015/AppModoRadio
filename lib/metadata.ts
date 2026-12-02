/**
 * Lectura de metadatos del servidor de streaming (canción actual, oyentes,
 * mount activo) — se ejecuta SOLO en el servidor (rutas API en Vercel).
 *
 * ICECAST 2 (servidor actual):
 *   1. /status-json.xsl   → JSON oficial (en listen2myradio suele estar DESACTIVADO)
 *   2. /status.xsl        → página HTML de estado: se analiza cada "Mount Point"
 *   3. Metadatos ICY      → se leen del propio stream (StreamTitle='…')
 *   Icecast NO guarda historial de canciones: el historial lo arma el navegador
 *   (ver PlayerProvider) con cada título que detecta.
 *
 * SHOUTCAST (si algún día vuelves a Shoutcast: STREAM_SERVER_TYPE=shoutcast):
 *   /stats?sid=1&json=1 → /7.html → /currentsong → ICY;  historial: /played
 */
import { icyGetText, icyRequest, readIcyTitle } from "./icy-client";
import { RADIO_SERVER, UA_BROWSER, UA_PLAYER, directUrlFor } from "./server-config";
import type { HistorySource, MetadataSource, NowPlaying, Track } from "./types";

const HEADERS = { "User-Agent": UA_BROWSER };
const HISTORY_LIMIT = 15;
const UNREACHABLE = ["ECONNREFUSED", "EHOSTUNREACH", "ENETUNREACH", "ENOTFOUND"];

/* ───────────────────────────── utilidades ───────────────────────────── */

const NAMED_ENTITIES: Record<string, string> = {
  quot: '"', apos: "'", lt: "<", gt: ">", nbsp: " ", amp: "&",
  iexcl: "¡", iquest: "¿", ntilde: "ñ", Ntilde: "Ñ", ccedil: "ç", Ccedil: "Ç",
  aacute: "á", eacute: "é", iacute: "í", oacute: "ó", uacute: "ú",
  Aacute: "Á", Eacute: "É", Iacute: "Í", Oacute: "Ó", Uacute: "Ú",
  agrave: "à", egrave: "è", ograve: "ò", auml: "ä", euml: "ë", iuml: "ï", ouml: "ö", uuml: "ü", Uuml: "Ü",
  rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", ndash: "–", mdash: "—", hellip: "…",
};

export function decodeEntities(input: string): string {
  return input
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&([a-z]+);/gi, (m, name: string) => NAMED_ENTITIES[name] ?? m);
}

function stripTags(html: string): string {
  return decodeEntities(html.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
}

// Etiquetas típicas de archivos descargados de YouTube que no aportan nada en pantalla.
const NOISE_TAGS =
  /\s*[([](?:official\s*(?:music\s*)?(?:video|audio|lyric\s*video|visualizer)|video\s*oficial|audio\s*oficial|lyric\s*video|letra|lyrics?|visualizer|audio|hd|hq|4k|8k|1080p|720p)[)\]]/gi;

/** "Artista - Canción" → { artist, song }, con limpieza de ruido para mostrar. */
export function toTrack(raw: string, playedAt: string | null = null): Track | null {
  const title = decodeEntities(raw).replace(/\s+/g, " ").trim();
  if (!title) return null;
  const sep = title.indexOf(" - ");
  const artist = sep > 0 ? title.slice(0, sep).trim() : "";
  let song = sep > 0 ? title.slice(sep + 3).trim() : title;
  // "a-ha - a-ha - Take On Me" → quita el artista repetido al inicio de la canción.
  if (artist && song.toLowerCase().startsWith(`${artist.toLowerCase()} - `)) song = song.slice(artist.length + 3);
  song = song.replace(NOISE_TAGS, "").trim() || song;
  return { title, artist, song, playedAt };
}

function toNumber(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function isUnreachable(e: unknown): boolean {
  const code = (e as NodeJS.ErrnoException)?.code;
  return !!code && UNREACHABLE.includes(code);
}

interface CurrentInfo {
  online: boolean;
  title: string;
  listeners: number | null;
  bitrate: number | null;
  serverTitle: string | null;
  genre: string | null;
  source: MetadataSource;
  mount: string | null;
}

/* ═══════════════════════════════ ICECAST ═══════════════════════════════ */

interface IcecastMount {
  mount: string;
  title: string;
  listeners: number | null;
  bitrate: number | null;
  serverName: string | null;
  genre: string | null;
  contentType: string | null;
}

async function icecastFromJson(): Promise<IcecastMount[]> {
  const { status, text } = await icyGetText("/status-json.xsl", { headers: HEADERS });
  if (status !== 200) throw new Error(`status-json ${status}`);
  // Icecast < 2.4.4 puede generar JSON inválido con títulos vacíos ("title": ,).
  const fixed = text.replace(/"title":\s*([,}])/g, '"title":""$1');
  const data = JSON.parse(fixed) as { icestats?: { source?: unknown } };
  const raw = data.icestats?.source;
  const sources = (Array.isArray(raw) ? raw : raw ? [raw] : []) as Array<Record<string, unknown>>;
  return sources.map((s) => {
    const url = String(s.listenurl ?? "");
    const mount = url ? new URL(url, "http://x").pathname : "/";
    const title = s.title ? String(s.title) : s.artist ? `${s.artist} - ${s.title ?? ""}` : "";
    return {
      mount,
      title,
      listeners: toNumber(s.listeners),
      bitrate: toNumber(s.bitrate ?? s["ice-bitrate"]),
      serverName: s.server_name ? String(s.server_name) : null,
      genre: s.genre ? String(s.genre) : null,
      contentType: s.server_type ? String(s.server_type) : null,
    };
  });
}

/** Analiza la página /status.xsl de Icecast 2.x (un bloque por "Mount Point"). */
async function icecastFromStatusHtml(): Promise<IcecastMount[]> {
  const { status, text } = await icyGetText("/status.xsl", { headers: HEADERS });
  if (status !== 200) throw new Error(`status.xsl ${status}`);
  const blocks = text.split(/Mount Point\s*:?\s*/i).slice(1);
  return blocks.map((block) => {
    const mount = (block.match(/^\s*(\/[^\s<"]*)/) ?? [])[1] ?? "/";
    const field = (label: string) => {
      const re = new RegExp(`${label}\\s*:?\\s*</td>\\s*<td[^>]*>([\\s\\S]*?)</td>`, "i");
      const m = block.match(re);
      return m ? stripTags(m[1]) : "";
    };
    return {
      mount,
      title: field("Current Song"),
      listeners: toNumber(field("Current Listeners") || field("Listeners \\(current\\)")),
      bitrate: toNumber(field("Bitrate")),
      serverName: field("Stream Name") || field("Stream Title") || null,
      genre: field("Stream Genre") || field("Genre") || null,
      contentType: field("Content Type") || null,
    };
  });
}

// Último estado leído (por instancia). OJO: incluye el título de la canción, así
// que "Ahora suena" lo pide casi fresco; el proxy de audio tolera algo más viejo.
let mountCache: { at: number; mounts: IcecastMount[]; source: MetadataSource } | null = null;
/**
 * Página de estado que respondió la última vez. Empezamos por /status.xsl porque
 * listen2myradio tiene desactivado /status-json.xsl (404): así no gastamos una
 * petición inútil cada vez que Vercel arranca una instancia nueva.
 */
let preferredStatus: "icecast-json" | "icecast-status" = "icecast-status";
const MOUNTS_TTL_NOW_PLAYING_MS = 8_000;
const MOUNTS_TTL_STREAM_MS = 60_000;

async function readStatus(kind: "icecast-json" | "icecast-status"): Promise<IcecastMount[]> {
  return kind === "icecast-json" ? icecastFromJson() : icecastFromStatusHtml();
}

async function discoverIcecastMounts(maxAgeMs: number): Promise<{ mounts: IcecastMount[]; source: MetadataSource }> {
  if (mountCache && Date.now() - mountCache.at < maxAgeMs && mountCache.mounts.length) return mountCache;
  let result: { mounts: IcecastMount[]; source: MetadataSource } = { mounts: [], source: "none" };
  // Primero la página que funcionó la última vez; luego las demás.
  const order: Array<"icecast-json" | "icecast-status"> =
    preferredStatus === "icecast-status" ? ["icecast-status", "icecast-json"] : ["icecast-json", "icecast-status"];
  for (const kind of order) {
    try {
      result = { mounts: await readStatus(kind), source: kind };
      preferredStatus = kind;
      break;
    } catch (e) {
      if (isUnreachable(e)) throw e;
    }
  }
  mountCache = { at: Date.now(), ...result };
  return result;
}

/** Elige el mount preferido: el configurado si está activo; si no, el primero. */
function pickMount(mounts: IcecastMount[]): IcecastMount | null {
  if (!mounts.length) return null;
  return mounts.find((m) => m.mount === RADIO_SERVER.mount) ?? mounts[0];
}

/**
 * Mounts activos según la página de estado (para cuando el configurado no responde).
 * Devuelve [] si no se pudo leer.
 */
export async function getDiscoveredMounts(): Promise<string[]> {
  if (RADIO_SERVER.type !== "icecast") return [];
  try {
    const { mounts } = await discoverIcecastMounts(MOUNTS_TTL_STREAM_MS);
    const best = pickMount(mounts)?.mount;
    return [...new Set([best, ...mounts.map((m) => m.mount)].filter((m): m is string => !!m))];
  } catch {
    return [];
  }
}

/**
 * Lista ordenada de rutas a probar para el audio:
 * mounts activos descubiertos → mount configurado → mounts de respaldo.
 */
export async function getStreamPathCandidates(): Promise<string[]> {
  const out: string[] = [];
  const add = (p: string | null | undefined) => {
    if (p && !out.includes(p)) out.push(p);
  };
  if (RADIO_SERVER.type === "icecast") {
    try {
      const { mounts } = await discoverIcecastMounts(MOUNTS_TTL_STREAM_MS);
      add(pickMount(mounts)?.mount);
      mounts.forEach((m) => add(m.mount));
    } catch {
      /* el proxy probará igualmente las rutas conocidas */
    }
  }
  add(RADIO_SERVER.mount);
  RADIO_SERVER.fallbackMounts.forEach(add);
  return out;
}

// Bitrate por mount, leído de las cabeceras del stream (cambia muy rara vez).
const bitrateCache = new Map<string, { at: number; kbps: number | null }>();
const BITRATE_TTL_MS = 6 * 60 * 60_000;

/** El proxy de audio ya recibe "icy-br": lo anotamos para no abrir otra conexión solo para leerlo. */
export function rememberBitrate(mount: string, icyBr: string | undefined): void {
  const kbps = toNumber(icyBr?.split(",")[0]);
  if (kbps) bitrateCache.set(mount, { at: Date.now(), kbps });
}

/**
 * Algunos /status.xsl (como el de listen2myradio) no publican el bitrate.
 * Lo obtenemos de las cabeceras del propio stream ("icy-br" o "ice-audio-info")
 * abriendo la conexión y cerrándola al instante. Se cachea 6 horas (y el proxy de
 * audio lo actualiza sin coste) para no sumar "oyentes fantasma" en Icecast.
 */
async function getStreamBitrate(mount: string): Promise<number | null> {
  const cached = bitrateCache.get(mount);
  if (cached && Date.now() - cached.at < BITRATE_TTL_MS) return cached.kbps;
  let kbps: number | null = null;
  try {
    const res = await icyRequest(mount, { headers: { "User-Agent": UA_PLAYER }, timeoutMs: 4000 });
    res.socket.destroy();
    if (res.status === 200) {
      const fromAudioInfo = /(?:^|;)\s*(?:ice-)?bitrate=(\d+)/i.exec(res.headers["ice-audio-info"] ?? "")?.[1];
      kbps = toNumber(res.headers["icy-br"]?.split(",")[0]) ?? toNumber(fromAudioInfo);
    }
  } catch {
    /* sin bitrate: la insignia simplemente no se muestra */
  }
  bitrateCache.set(mount, { at: Date.now(), kbps });
  return kbps;
}

async function icecastCurrent(): Promise<CurrentInfo> {
  const { mounts, source } = await discoverIcecastMounts(MOUNTS_TTL_NOW_PLAYING_MS);
  const m = pickMount(mounts);
  if (m) {
    // Si la página de estado no trae la canción, la leemos de los metadatos ICY.
    const [title, bitrate] = await Promise.all([
      m.title ? Promise.resolve(m.title) : readIcyTitle([m.mount], 5000).then((r) => r?.title ?? ""),
      m.bitrate ?? getStreamBitrate(m.mount),
    ]);
    return {
      online: true,
      title,
      listeners: m.listeners,
      bitrate,
      serverTitle: m.serverName,
      genre: m.genre,
      source,
      mount: m.mount,
    };
  }
  if (source !== "none") {
    // La página de estado responde pero no lista ningún mount: nadie está transmitiendo.
    // (No abrimos conexiones de prueba al stream: serían peticiones extra en cada consulta.)
    return { online: false, title: "", listeners: null, bitrate: null, serverTitle: null, genre: null, source, mount: null };
  }
  // Sin página de estado: comprobamos el stream directamente vía ICY.
  const paths = [...new Set([RADIO_SERVER.mount, ...RADIO_SERVER.fallbackMounts])];
  // En paralelo (cada intento a un mount inexistente es un 404 rápido); gana el primero en orden.
  const probes = await Promise.all(paths.map((p) => readIcyTitle([p], 4000)));
  const icy = probes.find((r) => r !== null) ?? null;
  if (icy) {
    return {
      online: true,
      title: icy.title,
      listeners: null,
      bitrate: null,
      serverTitle: null,
      genre: null,
      source: "icy",
      mount: icy.path,
    };
  }
  throw new Error("icecast: sin estado ni stream");
}

/* ══════════════════════════════ SHOUTCAST ══════════════════════════════ */

async function shoutcastStatsJson(): Promise<CurrentInfo> {
  const { status, text } = await icyGetText(`/stats?sid=${RADIO_SERVER.sid}&json=1`, { headers: HEADERS });
  if (status !== 200) throw new Error(`stats ${status}`);
  const j = JSON.parse(text) as Record<string, unknown>;
  return {
    online: Number(j.streamstatus) === 1,
    title: String(j.songtitle ?? ""),
    listeners: toNumber(j.currentlisteners),
    bitrate: toNumber(j.bitrate),
    serverTitle: j.servertitle ? String(j.servertitle) : null,
    genre: j.servergenre ? String(j.servergenre) : null,
    source: "stats-json",
    mount: null,
  };
}

async function shoutcast7html(): Promise<CurrentInfo> {
  // Formato: listeners,status,peak,max,unique,bitrate,título(con posibles comas)
  const { status, text } = await icyGetText(`/7.html?sid=${RADIO_SERVER.sid}`, { headers: HEADERS });
  if (status !== 200) throw new Error(`7.html ${status}`);
  const parts = stripTags(text).split(",");
  if (parts.length < 7) throw new Error("7.html unexpected format");
  return {
    online: parts[1] === "1",
    title: parts.slice(6).join(","),
    listeners: toNumber(parts[0]),
    bitrate: toNumber(parts[5]),
    serverTitle: null,
    genre: null,
    source: "7.html",
    mount: null,
  };
}

async function shoutcastIcy(): Promise<CurrentInfo> {
  const icy = await readIcyTitle(["/stream", "/;", "/"]);
  if (icy === null) throw new Error("icy unavailable");
  return { online: true, title: icy.title, listeners: null, bitrate: null, serverTitle: null, genre: null, source: "icy", mount: null };
}

async function shoutcastHistory(): Promise<{ tracks: Track[]; source: HistorySource }> {
  try {
    const { status, text } = await icyGetText(`/played?sid=${RADIO_SERVER.sid}&type=json`, { headers: HEADERS });
    if (status !== 200) throw new Error(`played ${status}`);
    const arr = JSON.parse(text) as Array<{ playedat?: number; title?: string }>;
    const tracks = arr
      .map((it) => toTrack(String(it.title ?? ""), it.playedat ? new Date(it.playedat * 1000).toISOString() : null))
      .filter((t): t is Track => t !== null);
    return { tracks, source: "played-json" };
  } catch {
    return { tracks: [], source: "none" };
  }
}

/* ═══════════════════════════════ agregado ═══════════════════════════════ */

async function getCurrent(): Promise<CurrentInfo> {
  if (RADIO_SERVER.type === "icecast") return icecastCurrent();
  const errors: string[] = [];
  for (const fn of [shoutcastStatsJson, shoutcast7html, shoutcastIcy]) {
    try {
      return await fn();
    } catch (e) {
      errors.push((e as Error).message);
      if (isUnreachable(e)) break; // servidor caído: no insistir
    }
  }
  throw new Error(errors.join(" | "));
}

async function getHistory(): Promise<{ tracks: Track[]; source: HistorySource }> {
  if (RADIO_SERVER.type === "shoutcast") return shoutcastHistory();
  return { tracks: [], source: "none" }; // Icecast no expone historial
}

// Caché por instancia para no saturar el servidor (la CDN de Vercel añade otra capa).
let memo: { at: number; data: NowPlaying } | null = null;
const MEMO_MS = 8_000;

// Si llegan varias peticiones a la vez, comparten la misma consulta al servidor de radio.
let inflight: Promise<NowPlaying> | null = null;

export async function getNowPlaying(): Promise<NowPlaying> {
  if (memo && Date.now() - memo.at < MEMO_MS) return memo.data;
  inflight ??= fetchNowPlaying().finally(() => {
    inflight = null;
  });
  return inflight;
}

async function fetchNowPlaying(): Promise<NowPlaying> {

  const [currentRes, historyRes] = await Promise.allSettled([getCurrent(), getHistory()]);
  const history = historyRes.status === "fulfilled" ? historyRes.value : { tracks: [], source: "none" as const };
  const base = {
    serverType: RADIO_SERVER.type,
    historySource: history.source,
    updatedAt: new Date().toISOString(),
  };

  let data: NowPlaying;
  if (currentRes.status === "rejected") {
    data = {
      ...base,
      online: false,
      current: null,
      history: history.tracks.slice(0, HISTORY_LIMIT),
      listeners: null,
      bitrate: null,
      serverTitle: null,
      genre: null,
      source: "none",
      mount: null,
      streamUrl: directUrlFor(RADIO_SERVER.mount),
      error: "No se pudo conectar con el servidor de la radio.",
    };
  } else {
    const c = currentRes.value;
    const current = c.online ? toTrack(c.title) : null;
    let tracks = history.tracks;
    // Shoutcast incluye la canción actual como primer elemento: la quitamos.
    if (current && tracks[0]?.title === current.title) tracks = tracks.slice(1);
    data = {
      ...base,
      online: c.online,
      current,
      history: tracks.slice(0, HISTORY_LIMIT),
      listeners: c.listeners,
      bitrate: c.bitrate,
      serverTitle: c.serverTitle,
      genre: c.genre,
      source: c.source,
      mount: c.mount,
      streamUrl: directUrlFor(c.mount ?? RADIO_SERVER.mount),
    };
  }

  memo = { at: Date.now(), data };
  return data;
}
