/**
 * GET /api/now-playing
 *
 * Consulta en el SERVIDOR los metadatos de Icecast (que solo está en HTTP)
 * y los devuelve como JSON por HTTPS → sin errores de CORS ni Mixed Content.
 *
 * Caché: la CDN de Vercel guarda la respuesta 10 s (s-maxage) y sirve la anterior
 * mientras revalida. Da igual cuántos oyentes haya: al servidor de streaming le
 * llegan como mucho ~6 peticiones/min, y casi todas las consultas las responde la
 * CDN sin ejecutar la función.
 */
import { connection, NextResponse } from "next/server";
import { getNowPlaying } from "@/lib/metadata";

export const maxDuration = 30;

export async function GET() {
  await connection(); // siempre en tiempo de petición (nunca prerenderizado)
  const data = await getNowPlaying();
  return NextResponse.json(data, {
    headers: {
      "Cache-Control": "public, max-age=0, s-maxage=10, stale-while-revalidate=20",
    },
  });
}
