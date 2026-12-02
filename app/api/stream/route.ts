/**
 * GET /api/stream — Proxy HTTPS del audio de Icecast (o Shoutcast).
 *
 * PROBLEMA: el sitio vive en Vercel con HTTPS y el servidor emite en
 * http://…:22372. Los navegadores bloquean (o "autoactualizan" a https y fallan)
 * el audio HTTP dentro de una página HTTPS: es el error de "Mixed Content".
 *
 * SOLUCIÓN: esta función abre la conexión al servidor de streaming desde Vercel
 * y reenvía los bytes al navegador por HTTPS, desde el mismo dominio.
 *
 * El mount se detecta solo (lee /status.xsl de Icecast); si no, prueba
 * STREAM_MOUNT y luego STREAM_FALLBACK_MOUNTS.
 *
 * LÍMITES (documentados en el README):
 *  - Vercel corta la función al llegar a `maxDuration`. El reproductor detecta
 *    el corte y se reconecta solo en ~1 s.
 *  - Todo el audio pasa por Vercel: consume transferencia (≈58 MB/hora por
 *    oyente a 128 kbps). Para mucha audiencia usa NEXT_PUBLIC_STREAM_HTTPS_URL.
 *  - El servidor verá a los oyentes con IPs de Vercel.
 */
import { connection } from "next/server";
import { icyRequest, type IcyResponse } from "@/lib/icy-client";
import { getDiscoveredMounts, rememberBitrate } from "@/lib/metadata";
import { RADIO_SERVER, UA_PLAYER } from "@/lib/server-config";

// 300 s es el máximo del plan Hobby con Fluid Compute; en Pro puedes subirlo a 800.
export const maxDuration = 300;
/**
 * Cerramos nosotros la respuesta 5 s antes del límite: un final limpio (en vez de
 * que Vercel mate la función) permite al reproductor empalmar la conexión de relevo
 * que ya abrió (ver lib/mse-stream.ts) o reconectar al instante.
 */
const GRACEFUL_END_MS = (maxDuration - 5) * 1000;

export async function GET(request: Request) {
  await connection();

  if (process.env.NEXT_PUBLIC_DISABLE_PROXY === "true") {
    return new Response("Proxy deshabilitado", { status: 404 });
  }

  // Primero el mount configurado (/stream) sin consultar antes la página de estado.
  // Solo si ninguno responde, buscamos los mounts activos y probamos esos.
  const paths = [...new Set([RADIO_SERVER.mount, ...RADIO_SERVER.fallbackMounts])];
  const tried = new Set<string>();
  let discovered = false;
  let lastError = "sin respuesta";

  for (let i = 0; i < paths.length; i++) {
    const path = paths[i];
    if (tried.has(path)) continue;
    tried.add(path);
    let res: IcyResponse | null = null;
    try {
      res = await icyRequest(path, {
        headers: { "User-Agent": UA_PLAYER, "Icy-MetaData": "0" },
        timeoutMs: 8000,
        signal: request.signal,
      });
      const type = (res.headers["content-type"] || "").toLowerCase();
      // 404 (mount inexistente / fuera del aire) o página HTML → siguiente ruta.
      if (res.status !== 200 || type.includes("text/html")) {
        lastError = `${path} → ${res.status} ${type}`;
        res.socket.destroy();
        if (i === paths.length - 1 && !discovered) {
          discovered = true;
          paths.push(...(await getDiscoveredMounts()).filter((m) => !tried.has(m)));
        }
        continue;
      }
      rememberBitrate(path, res.headers["icy-br"]);
      return new Response(toWebStream(res, request.signal), {
        status: 200,
        headers: {
          // "audio/aacp" no lo reconoce Firefox; "audio/aac" es equivalente (ADTS).
          "Content-Type": normalizeType(type),
          "Cache-Control": "no-cache, no-store, must-revalidate",
          "X-Accel-Buffering": "no",
          "X-Stream-Path": path,
          ...(res.headers["icy-br"] ? { "X-Bitrate": res.headers["icy-br"] } : {}),
        },
      });
    } catch (err) {
      res?.socket.destroy();
      lastError = `${path} → ${(err as Error).message}`;
      const code = (err as NodeJS.ErrnoException).code;
      if (request.signal.aborted || code === "ECONNREFUSED") break;
    }
  }

  return new Response(`Stream no disponible (${lastError})`, {
    status: 502,
    headers: { "Cache-Control": "no-store" },
  });
}

function normalizeType(type: string): string {
  if (!type) return "audio/mpeg";
  if (type.startsWith("audio/aacp")) return "audio/aac";
  return type.split(";")[0];
}

/** Convierte el socket TCP en un ReadableStream con control de flujo. */
function toWebStream(res: IcyResponse, signal: AbortSignal): ReadableStream<Uint8Array> {
  const { socket, initial } = res;
  // Si el servidor se queda mudo 20 s, cortamos: el cliente se reconectará.
  socket.setTimeout(20_000, () => socket.destroy(new Error("upstream idle")));
  signal.addEventListener("abort", () => socket.destroy(), { once: true });
  const lifetime = setTimeout(() => socket.destroy(), GRACEFUL_END_MS); // "close" → cierre limpio
  socket.once("close", () => clearTimeout(lifetime));

  let closed = false;
  return new ReadableStream<Uint8Array>(
    {
      start(controller) {
        if (initial.length) controller.enqueue(new Uint8Array(initial));
        socket.on("data", (chunk: Buffer) => {
          if (closed) return;
          controller.enqueue(new Uint8Array(chunk));
          if ((controller.desiredSize ?? 1) <= 0) socket.pause(); // contrapresión
        });
        const end = () => {
          if (closed) return;
          closed = true;
          try {
            controller.close();
          } catch {}
        };
        socket.once("end", end);
        socket.once("close", end);
        socket.once("error", (err) => {
          if (closed) return;
          closed = true;
          try {
            controller.error(err);
          } catch {}
        });
        socket.resume();
      },
      pull() {
        if (!closed) socket.resume();
      },
      cancel() {
        closed = true;
        socket.destroy();
      },
    },
    new ByteLengthQueuingStrategy({ highWaterMark: 256 * 1024 }),
  );
}
