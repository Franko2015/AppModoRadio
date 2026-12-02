/**
 * Cliente HTTP mínimo sobre TCP para servidores Icecast / Shoutcast.
 *
 * ¿Por qué no usar fetch()? Shoutcast v1 (y algunos v2 en modo compatibilidad)
 * responden con la línea de estado "ICY 200 OK" en lugar de "HTTP/1.0 200 OK".
 * El parser HTTP de Node (undici / llhttp) rechaza esa respuesta, así que
 * hablamos HTTP/1.0 "a mano" sobre un socket TCP: funciona con ambos formatos.
 *
 * Solo se usa en el servidor (rutas API de Next.js en Vercel, runtime Node.js).
 */
import net from "node:net";
import { RADIO_SERVER } from "./server-config";

export interface IcyResponse {
  protocol: string; // "ICY" | "HTTP/1.0" | "HTTP/1.1"
  status: number;
  statusText: string;
  headers: Record<string, string>;
  socket: net.Socket;
  /** Bytes del cuerpo que llegaron junto con las cabeceras. */
  initial: Buffer;
}

interface RequestOptions {
  headers?: Record<string, string>;
  timeoutMs?: number;
  signal?: AbortSignal;
}

const MAX_HEADER_BYTES = 16 * 1024;

/** Abre una petición GET y resuelve en cuanto llegan las cabeceras. */
export async function icyRequest(path: string, opts: RequestOptions = {}): Promise<IcyResponse> {
  try {
    return await icyRequestTo(RADIO_SERVER.host, path, opts);
  } catch (err) {
    // Si el DNS del hostname falla, reintentamos con la IP fija.
    const code = (err as NodeJS.ErrnoException)?.code;
    if (RADIO_SERVER.fallbackIp && (code === "ENOTFOUND" || code === "EAI_AGAIN")) {
      return icyRequestTo(RADIO_SERVER.fallbackIp, path, opts);
    }
    throw err;
  }
}

function icyRequestTo(host: string, path: string, opts: RequestOptions): Promise<IcyResponse> {
  const { headers = {}, timeoutMs = 6000, signal } = opts;
  const port = RADIO_SERVER.port;

  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new Error("aborted"));

    const socket = net.connect({ host, port });
    let buf = Buffer.alloc(0);
    let settled = false;

    const cleanup = () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      socket.off("data", onData);
      socket.off("error", fail);
      socket.off("close", onClose);
    };
    const fail = (err: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      socket.destroy();
      reject(err);
    };
    const onAbort = () => fail(new Error("aborted"));
    const onClose = () => fail(new Error("connection closed before headers"));
    const timer = setTimeout(() => fail(new Error(`timeout after ${timeoutMs}ms`)), timeoutMs);

    const onData = (chunk: Buffer) => {
      buf = Buffer.concat([buf, chunk]);
      let idx = buf.indexOf("\r\n\r\n");
      let sepLen = 4;
      if (idx === -1) {
        idx = buf.indexOf("\n\n"); // servidores antiguos sin CR
        sepLen = 2;
      }
      if (idx === -1) {
        if (buf.length > MAX_HEADER_BYTES) fail(new Error("headers too large"));
        return;
      }

      settled = true;
      cleanup();
      socket.pause(); // quien consuma el cuerpo decide cuándo leer

      const head = buf.subarray(0, idx).toString("latin1");
      const initial = buf.subarray(idx + sepLen);
      const [statusLine = "", ...lines] = head.split(/\r?\n/);
      const m = statusLine.match(/^(ICY|HTTP\/\d(?:\.\d)?)\s+(\d{3})\s*(.*)$/i);
      if (!m) {
        socket.destroy();
        reject(new Error(`unexpected status line: ${statusLine.slice(0, 80)}`));
        return;
      }
      const parsed: Record<string, string> = {};
      for (const line of lines) {
        const i = line.indexOf(":");
        if (i > 0) parsed[line.slice(0, i).trim().toLowerCase()] = line.slice(i + 1).trim();
      }
      resolve({
        protocol: m[1].toUpperCase(),
        status: Number(m[2]),
        statusText: m[3],
        headers: parsed,
        socket,
        initial,
      });
    };

    signal?.addEventListener("abort", onAbort, { once: true });
    socket.on("data", onData);
    socket.once("error", fail);
    socket.once("close", onClose);
    socket.once("connect", () => {
      const reqHeaders: Record<string, string> = {
        Host: `${RADIO_SERVER.host}:${port}`,
        Accept: "*/*",
        Connection: "close",
        ...headers,
      };
      const lines = Object.entries(reqHeaders).map(([k, v]) => `${k}: ${v}`);
      socket.write(`GET ${path} HTTP/1.0\r\n${lines.join("\r\n")}\r\n\r\n`);
    });
  });
}

/** Descarga un recurso de texto completo (páginas de estadísticas). */
export async function icyGetText(
  path: string,
  opts: RequestOptions & { maxBytes?: number } = {},
): Promise<{ status: number; headers: Record<string, string>; text: string }> {
  const { maxBytes = 256 * 1024, timeoutMs = 5000 } = opts;
  const res = await icyRequest(path, { ...opts, timeoutMs });
  const contentType = res.headers["content-type"] || "";
  // Si el servidor respondió con audio (p. ej. ruta equivocada) no lo descargamos.
  if (/^audio\//i.test(contentType)) {
    res.socket.destroy();
    throw new Error("expected text but got audio");
  }

  const body = await new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [res.initial];
    let size = res.initial.length;
    const expected = Number(res.headers["content-length"]) || Infinity;
    const timer = setTimeout(() => finish(), timeoutMs); // devolvemos lo que haya llegado
    const finish = () => {
      clearTimeout(timer);
      res.socket.destroy();
      resolve(Buffer.concat(chunks));
    };
    if (size >= expected) return finish();
    res.socket.on("data", (c: Buffer) => {
      chunks.push(c);
      size += c.length;
      if (size >= expected || size >= maxBytes) finish();
    });
    res.socket.once("end", finish);
    res.socket.once("close", finish);
    res.socket.once("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
    res.socket.resume();
  });

  return { status: res.status, headers: res.headers, text: decodeText(body) };
}

/**
 * Lee el título actual desde los metadatos ICY incrustados en el propio stream.
 * Último recurso cuando el servidor no expone páginas de estadísticas.
 */
export async function readIcyTitle(
  paths: readonly string[],
  timeoutMs = 6000,
): Promise<{ title: string; path: string } | null> {
  for (const path of paths) {
    let res: IcyResponse | null = null;
    try {
      res = await icyRequest(path, {
        headers: { "User-Agent": "ModoRadioProxy/1.0", "Icy-MetaData": "1" },
        timeoutMs,
      });
      const metaint = Number(res.headers["icy-metaint"]);
      const ct = res.headers["content-type"] || "";
      if (res.status !== 200 || /text\/html/i.test(ct)) {
        res.socket.destroy();
        continue;
      }
      if (!metaint) {
        // Hay audio pero sin metadatos incrustados: la señal existe, sin título.
        res.socket.destroy();
        return { title: "", path };
      }
      const title = await extractFirstMetadata(res, metaint, timeoutMs);
      if (title !== null) return { title, path };
    } catch (err) {
      res?.socket.destroy();
      // Servidor caído: no tiene sentido probar más rutas.
      if ((err as NodeJS.ErrnoException).code === "ECONNREFUSED") break;
    }
  }
  return null;
}

function extractFirstMetadata(res: IcyResponse, metaint: number, timeoutMs: number): Promise<string | null> {
  return new Promise((resolve) => {
    let buf = res.initial;
    const socket = res.socket;
    const done = (value: string | null) => {
      clearTimeout(timer);
      socket.destroy();
      resolve(value);
    };
    const timer = setTimeout(() => done(null), timeoutMs);
    const tryParse = () => {
      if (buf.length <= metaint) return;
      const len = buf[metaint] * 16;
      if (len === 0) return done(""); // bloque vacío: sin título
      if (buf.length < metaint + 1 + len) return;
      const raw = decodeText(buf.subarray(metaint + 1, metaint + 1 + len)).replace(/\0+$/, "");
      const m = raw.match(/StreamTitle='([\s\S]*?)';/);
      done(m ? m[1] : "");
    };
    socket.on("data", (c: Buffer) => {
      buf = Buffer.concat([buf, c]);
      if (buf.length > metaint + 4096 + 1) buf = buf.subarray(0, metaint + 4096 + 1);
      tryParse();
    });
    socket.once("error", () => done(null));
    socket.once("close", () => done(null));
    socket.resume();
    tryParse();
  });
}

/** Decodifica como UTF-8 y, si aparecen caracteres inválidos, como Latin-1. */
export function decodeText(buf: Buffer): string {
  const utf8 = buf.toString("utf8");
  return utf8.includes("�") ? buf.toString("latin1") : utf8;
}
