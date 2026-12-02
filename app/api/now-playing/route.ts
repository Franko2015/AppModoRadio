/**
 * GET /api/now-playing
 *
 * Consulta en el SERVIDOR los metadatos de Icecast (que solo está en HTTP)
 * y los devuelve como JSON por HTTPS → sin errores de CORS ni Mixed Content.
 *
 * Caché: la CDN de Vercel guarda la respuesta 3 s (s-maxage) y, como mucho,
 * sirve 2 s más la versión anterior mientras revalida. Así el título cambia en
 * la web a los pocos segundos y, aunque haya 1.000 oyentes, al servidor de
 * streaming le llegan ~20 peticiones/min (su página de estado responde en <0,5 s).
 */
import { connection, NextResponse } from "next/server";
import { getNowPlaying } from "@/lib/metadata";

export const maxDuration = 30;

export async function GET() {
  await connection(); // siempre en tiempo de petición (nunca prerenderizado)
  const data = await getNowPlaying();
  return NextResponse.json(data, {
    headers: {
      "Cache-Control": "public, max-age=0, s-maxage=3, stale-while-revalidate=2",
    },
  });
}
