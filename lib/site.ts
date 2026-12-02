/**
 * ─────────────────────────────────────────────────────────────────────────────
 *  CONFIGURACIÓN PÚBLICA DE MODO RADIO
 *  Este archivo se usa tanto en el servidor como en el navegador:
 *  NO pongas aquí contraseñas ni datos privados.
 *
 *  ✏️  Reemplaza los enlaces marcados con "TU_" antes de publicar.
 *      Los que sigan con "TU_" se muestran como "Próximamente" y no son clicables.
 * ─────────────────────────────────────────────────────────────────────────────
 */

export const SITE = {
  name: "Modo Radio",
  tagline: "Música Variada y Tendencia.",
  description:
    "Modo Radio: música variada y tendencia, en vivo las 24 horas. Escúchanos desde tu celular, PC o Smart TV en cualquier lugar del mundo.",
  /** Dominio final (se usa en metadatos/OG). Configúralo en Vercel con NEXT_PUBLIC_SITE_URL. */
  url: process.env.NEXT_PUBLIC_SITE_URL || "https://modo-radio.vercel.app",
  /** Logo usado en la interfaz (generado por `npm run icons` desde brand/). */
  logo: "/logo.png",
  locale: "es",
  themeColor: "#0B0C10",

  /** Canal o grupo de WhatsApp (así no expones tu número personal). */
  whatsappChannel:
    process.env.NEXT_PUBLIC_WHATSAPP_CHANNEL || "https://whatsapp.com/channel/TU_ENLACE",

  /** Redes sociales: edita las URLs. Borra las que no uses. */
  socials: [
    { id: "instagram", label: "Instagram", url: "https://instagram.com/TU_USUARIO" },
    { id: "facebook", label: "Facebook", url: "https://facebook.com/TU_PAGINA" },
    { id: "tiktok", label: "TikTok", url: "https://tiktok.com/@TU_USUARIO" },
    { id: "youtube", label: "YouTube", url: "https://youtube.com/@TU_CANAL" },
    { id: "x", label: "X (Twitter)", url: "https://x.com/TU_USUARIO" },
  ] as const,
} as const;

export type SocialId = (typeof SITE.socials)[number]["id"] | "whatsapp";

/** true si un enlace todavía es un marcador de posición sin configurar. */
export function isPlaceholder(url: string | undefined | null): boolean {
  return !url || url.includes("TU_");
}

/**
 * Datos públicos del stream (visibles en el navegador).
 *
 * Orden de reproducción que intenta el reproductor (ver components/PlayerProvider.tsx):
 *  1. NEXT_PUBLIC_STREAM_HTTPS_URL  → si consigues una URL HTTPS directa (lo ideal).
 *  2. URL HTTP directa (Icecast)    → solo si la página se abrió por http:// (dev local).
 *  3. /api/stream                   → proxy HTTPS en Vercel (evita Mixed Content).
 *  4. URL HTTP directa              → último intento (algunos navegadores de TV la permiten).
 *  Si todo falla se muestran botones de ayuda: enlace directo, .m3u para VLC, copiar URL.
 */
export const STREAM_PUBLIC = {
  /**
   * URL directa (HTTP) del mount de Icecast. Si tu mount no es "/stream",
   * define NEXT_PUBLIC_STREAM_URL (y STREAM_MOUNT). Cuando la radio está al aire,
   * /api/now-playing informa el mount real detectado y se usa ese.
   */
  directUrl:
    process.env.NEXT_PUBLIC_STREAM_URL || "http://uk19freenew.listen2myradio.com:22372/stream",
  /** Alternativa por IP (por si falla el DNS del hostname). */
  altDirectUrls: ["http://176.227.215.27:22372/stream"],
  httpsUrl: process.env.NEXT_PUBLIC_STREAM_HTTPS_URL || "",
  proxyUrl: process.env.NEXT_PUBLIC_DISABLE_PROXY === "true" ? "" : "/api/stream",
  /** Cada cuánto se consulta /api/now-playing (ms) con la página a la vista. */
  pollMs: 15_000,
  /** Con la pestaña oculta pero sonando (pantalla bloqueada): basta con menos. */
  pollHiddenMs: 45_000,
  /** Radio fuera del aire y sin reproducir: solo para enterarnos de que volvió. */
  pollOfflineMs: 60_000,
} as const;
