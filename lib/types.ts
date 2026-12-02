/**
 * Tipos compartidos entre las rutas API (servidor) y los componentes (cliente).
 */

export interface Track {
  /** Título crudo tal como lo envía el servidor, p. ej. "Artista - Canción". */
  title: string;
  /** Artista (si el título trae el formato "Artista - Canción"). */
  artist: string;
  /** Nombre de la canción. */
  song: string;
  /** Momento en que sonó (ISO 8601) si se conoce. */
  playedAt?: string | null;
}

export type MetadataSource =
  | "icecast-json" // Icecast 2: /status-json.xsl
  | "icecast-status" // Icecast 2: /status.xsl (HTML)
  | "stats-json" // Shoutcast v2: /stats?sid=1&json=1
  | "7.html" // Shoutcast v1 / v2 compat
  | "icy" // Metadatos ICY leídos del propio stream
  | "none";

export type HistorySource = "played-json" | "none";

export interface NowPlaying {
  serverType: "icecast" | "shoutcast";
  /** true si hay un DJ / encoder conectado y transmitiendo. */
  online: boolean;
  current: Track | null;
  /** Últimas canciones (sin incluir la actual), la más reciente primero. Vacío en Icecast. */
  history: Track[];
  listeners: number | null;
  bitrate: number | null;
  serverTitle: string | null;
  genre: string | null;
  source: MetadataSource;
  historySource: HistorySource;
  /** Mount activo detectado (Icecast), p. ej. "/stream". */
  mount: string | null;
  /** URL HTTP directa del stream (para VLC / enlace directo). */
  streamUrl: string;
  updatedAt: string;
  error?: string;
}
