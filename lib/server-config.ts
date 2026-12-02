/**
 * Configuración del servidor de streaming (solo se usa en rutas API / servidor).
 * Todos los valores se pueden sobrescribir con variables de entorno en Vercel.
 *
 * Servidor actual: Icecast 2.4.3 en listen2myradio.
 */
export type ServerType = "icecast" | "shoutcast";

const list = (v: string) =>
  v
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => (p.startsWith("/") ? p : `/${p}`));

export const RADIO_SERVER = {
  type: (process.env.STREAM_SERVER_TYPE === "shoutcast" ? "shoutcast" : "icecast") as ServerType,
  host: process.env.STREAM_HOST || "uk19freenew.listen2myradio.com",
  /** IP de respaldo si el DNS del hostname falla. */
  fallbackIp: process.env.STREAM_IP || "176.227.215.27",
  port: Number(process.env.STREAM_PORT || 22372),
  /** Solo Shoutcast: número de stream (sid). */
  sid: process.env.STREAM_SID || "1",
  /**
   * Punto de montaje (mount) de Icecast — confirmado en el panel de listen2myradio: /stream.
   * Si algún día cambia, se detecta solo leyendo /status.xsl cuando la radio está al aire,
   * o puedes fijarlo con STREAM_MOUNT.
   */
  mount: process.env.STREAM_MOUNT ? list(process.env.STREAM_MOUNT)[0] : "/stream",
  /**
   * Rutas extra a probar si el mount no responde. Vacío por defecto porque el mount
   * es conocido (así no se hacen peticiones de más mientras la radio está fuera del aire).
   * Ejemplo: STREAM_FALLBACK_MOUNTS=/live,/radio
   */
  fallbackMounts: list(process.env.STREAM_FALLBACK_MOUNTS || ""),
} as const;

/** User-Agent para leer páginas de estado. */
export const UA_BROWSER = "Mozilla/5.0 (compatible; ModoRadioWeb/1.0)";
/** User-Agent para pedir el audio (sin "Mozilla": Shoutcast v1 entrega audio y no HTML). */
export const UA_PLAYER = "ModoRadioProxy/1.0";

export function directUrlFor(mount: string): string {
  return `http://${RADIO_SERVER.host}:${RADIO_SERVER.port}${mount}`;
}
