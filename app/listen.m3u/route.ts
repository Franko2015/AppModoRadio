/**
 * GET /listen.m3u — Lista de reproducción para VLC, Kodi, apps IPTV de Smart TV,
 * Winamp, etc. Estos reproductores no tienen la restricción de Mixed Content,
 * así que apuntan directo al servidor HTTP (no consumen ancho de banda de Vercel).
 * Usa el mount detectado en vivo; si la radio está fuera del aire, el configurado.
 */
import { connection } from "next/server";
import { getStreamPathCandidates } from "@/lib/metadata";
import { directUrlFor } from "@/lib/server-config";
import { SITE, STREAM_PUBLIC } from "@/lib/site";

export async function GET() {
  await connection();
  const [best] = await getStreamPathCandidates();
  const urls = [
    ...new Set([STREAM_PUBLIC.httpsUrl, process.env.NEXT_PUBLIC_STREAM_URL, best ? directUrlFor(best) : "", STREAM_PUBLIC.directUrl]),
  ].filter(Boolean);
  const body = "#EXTM3U\n" + urls.map((u) => `#EXTINF:-1,${SITE.name} - ${SITE.tagline}\n${u}\n`).join("");
  return new Response(body, {
    headers: {
      "Content-Type": "audio/x-mpegurl; charset=utf-8",
      "Content-Disposition": 'attachment; filename="modo-radio.m3u"',
      "Cache-Control": "public, max-age=0, s-maxage=60",
    },
  });
}
