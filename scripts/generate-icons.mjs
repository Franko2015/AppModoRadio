/**
 * Genera el logo y TODOS los iconos de la PWA a partir de tu logo.
 *
 *   1. Guarda tu logo en  brand/logo.png  (o .jpg / .webp / .svg)
 *   2. Ejecuta:  npm run icons
 *
 * Si no existe brand/logo.*, usa brand/logo-placeholder.svg.
 *
 * Preparación automática para el diseño oscuro (ver OPTIONS):
 *   - Quita el fondo claro que toca los bordes (relleno por inundación: no toca
 *     el blanco interior de las letras porque está rodeado de contorno).
 *   - Añade un contorno claro tipo "sticker" para que las líneas negras del logo
 *     se vean sobre fondo oscuro.
 *   - Recorta el eslogan de abajo (la web ya lo muestra como texto).
 *   El resultado intermedio se guarda en brand/logo-processed.png para revisarlo.
 *
 * Genera:
 *   public/logo.png                     (1024, usado en la web)
 *   public/icons/icon-{96..512}.png     (manifest, Media Session)
 *   public/icons/maskable-{192,512}.png (Android: icono adaptable con margen)
 *   app/icon.png, app/apple-icon.png    (favicon e icono de iOS)
 *   public/og.png                       (imagen al compartir en redes, 1200×630)
 */
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const OPTIONS = {
  /** Quitar fondo claro conectado a los bordes (solo si la imagen no trae transparencia). */
  removeLightBackground: true,
  /** Tolerancia de color respecto al fondo (0–441). Más alto = quita más. */
  bgTolerance: 60,
  /** Recortar una franja de texto inferior separada del dibujo (el eslogan). */
  removeBottomTagline: true,
  /** Grosor del contorno claro tipo sticker, en % del ancho del logo (0 = sin contorno). */
  stickerOutline: 1.1,
  stickerColor: { r: 245, g: 246, b: 248 },
};

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BG = "#0B0C10";
const BG_RGB = { r: 11, g: 12, b: 16 };
const CLEAR = { r: 0, g: 0, b: 0, alpha: 0 };
/** Salida de los PNG públicos: paleta cuantizada (mucho más livianos, misma apariencia). */
const PNG_OUT = { palette: true, quality: 90, effort: 10, compressionLevel: 9 };

const candidates = ["logo.png", "logo.webp", "logo.jpg", "logo.jpeg", "logo.svg", "logo-placeholder.svg"].map((f) =>
  path.join(root, "brand", f),
);
const source = candidates.find((f) => existsSync(f));
if (!source) {
  console.error("✖ No se encontró ningún logo en brand/. Guarda tu logo como brand/logo.png");
  process.exit(1);
}
console.log(`→ Usando ${path.relative(root, source)}`);
mkdirSync(path.join(root, "public", "icons"), { recursive: true });
const out = (...p) => path.join(root, ...p);

/* ───────────────────────── preparación del logo ───────────────────────── */

async function prepareLogo() {
  const isVector = source.endsWith(".svg");
  let img = sharp(source, { density: isVector ? 600 : 72 }).ensureAlpha();
  const meta = await sharp(source).metadata();
  if (isVector || meta.hasAlpha || !OPTIONS.removeLightBackground) return img.png().toBuffer();

  const { data, info } = await img.raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;
  const idx = (x, y) => (y * w + x) * 4;

  // Color de fondo: promedio de las 4 esquinas. Si es oscuro, no tocamos nada.
  const corners = [idx(0, 0), idx(w - 1, 0), idx(0, h - 1), idx(w - 1, h - 1)];
  const bg = [0, 1, 2].map((c) => corners.reduce((s, i) => s + data[i + c], 0) / 4);
  if (bg[0] + bg[1] + bg[2] < 600) {
    console.log("  (fondo oscuro o de color: se mantiene)");
    return sharp(data, { raw: info }).png().toBuffer();
  }

  // Relleno por inundación desde los bordes; transparencia suave en la orilla.
  const tolHi = OPTIONS.bgTolerance;
  const tolLo = tolHi * 0.45;
  const dist = (i) => Math.hypot(data[i] - bg[0], data[i + 1] - bg[1], data[i + 2] - bg[2]);
  const seen = new Uint8Array(w * h);
  const stack = [];
  for (let x = 0; x < w; x++) stack.push(x, 0, x, h - 1);
  for (let y = 0; y < h; y++) stack.push(0, y, w - 1, y);
  while (stack.length) {
    const y = stack.pop();
    const x = stack.pop();
    if (x < 0 || y < 0 || x >= w || y >= h) continue;
    const p = y * w + x;
    if (seen[p]) continue;
    seen[p] = 1;
    const i = p * 4;
    const d = dist(i);
    if (d >= tolHi) continue;
    data[i + 3] = d <= tolLo ? 0 : Math.round(255 * ((d - tolLo) / (tolHi - tolLo)));
    stack.push(x + 1, y, x - 1, y, x, y + 1, x, y - 1);
  }

  // Detectar y recortar el eslogan: última franja de filas con contenido,
  // separada del dibujo por un hueco y de altura pequeña.
  let cropBottom = h;
  if (OPTIONS.removeBottomTagline) {
    const rowHas = (y) => {
      let n = 0;
      for (let x = 0; x < w; x++) if (data[idx(x, y) + 3] > 128) n++;
      return n > 2;
    };
    let y = h - 1;
    while (y > 0 && !rowHas(y)) y--;
    const bandBottom = y;
    while (y > 0 && rowHas(y)) y--;
    const bandTop = y + 1;
    let gap = 0;
    while (y > 0 && !rowHas(y)) {
      y--;
      gap++;
    }
    const contentTop = (() => {
      let t = 0;
      while (t < h && !rowHas(t)) t++;
      return t;
    })();
    const bandH = bandBottom - bandTop + 1;
    const contentH = bandBottom - contentTop + 1;
    if (gap >= 3 && bandH < contentH * 0.2) {
      cropBottom = bandTop - Math.ceil(gap / 2);
      console.log(`  Eslogan detectado (filas ${bandTop}–${bandBottom}): recortado`);
    }
  }

  const cut = await sharp(data, { raw: info })
    .extract({ left: 0, top: 0, width: w, height: cropBottom })
    .png()
    .toBuffer();
  const trimmed = await sharp(cut).trim({ background: CLEAR, threshold: 10 }).png().toBuffer();

  if (!OPTIONS.stickerOutline) return trimmed;

  // Contorno tipo sticker: silueta dilatada en color claro detrás del logo.
  const tm = await sharp(trimmed).metadata();
  const r = Math.max(2, Math.round((tm.width * OPTIONS.stickerOutline) / 100));
  const pad = r + 2;
  const padded = await sharp(trimmed).extend({ top: pad, bottom: pad, left: pad, right: pad, background: CLEAR }).png().toBuffer();
  const alpha = await sharp(padded).extractChannel("alpha").blur(r * 0.6).threshold(8).toBuffer();
  const pm = await sharp(padded).metadata();
  const sticker = await sharp({
    create: { width: pm.width, height: pm.height, channels: 3, background: OPTIONS.stickerColor },
  })
    .joinChannel(alpha)
    .png()
    .toBuffer();
  return sharp(sticker).composite([{ input: padded }]).png().toBuffer();
}

const logo = await prepareLogo();
await sharp(logo).toFile(out("brand", "logo-processed.png"));

/** Logo centrado en un lienzo cuadrado (transparente o con fondo). */
async function square(size, { padding = 0, background = CLEAR } = {}) {
  const inner = Math.round(size * (1 - padding * 2));
  const resized = await sharp(logo).resize(inner, inner, { fit: "contain", background: CLEAR }).png().toBuffer();
  return sharp({ create: { width: size, height: size, channels: 4, background } })
    .composite([{ input: resized, gravity: "center" }])
    // PNG con paleta: ~4 veces más liviano y visualmente idéntico.
    .png(PNG_OUT);
}

// Logo de la web: se muestra dentro de un disco circular → margen para no cortar las esquinas.
await (await square(1024, { padding: 0.1 })).toFile(out("public", "logo.png"));

// Iconos con fondo de marca (un logo ancho y transparente se ve pobre como icono suelto).
for (const s of [96, 128, 192, 256, 384, 512]) {
  await (await square(s, { padding: 0.06, background: BG_RGB })).toFile(out("public", "icons", `icon-${s}.png`));
}
// Maskable: Android recorta en círculo/squircle → el logo ocupa el 76 % central.
for (const s of [192, 512]) {
  await (await square(s, { padding: 0.12, background: BG_RGB })).toFile(out("public", "icons", `maskable-${s}.png`));
}
await (await square(180, { padding: 0.07, background: BG_RGB })).toFile(out("app", "apple-icon.png"));
await (await square(64, { padding: 0.02, background: BG_RGB })).toFile(out("app", "icon.png"));

// Imagen Open Graph 1200×630: logo sobre fondo oscuro con brillos rojo/dorado.
const ogBg = Buffer.from(`
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630">
  <defs>
    <radialGradient id="r" cx="0.15" cy="0" r="0.9"><stop offset="0" stop-color="#E11D48" stop-opacity=".45"/><stop offset="1" stop-color="#E11D48" stop-opacity="0"/></radialGradient>
    <radialGradient id="g" cx="0.95" cy="1" r="0.8"><stop offset="0" stop-color="#FBBF24" stop-opacity=".3"/><stop offset="1" stop-color="#FBBF24" stop-opacity="0"/></radialGradient>
  </defs>
  <rect width="1200" height="630" fill="${BG}"/>
  <rect width="1200" height="630" fill="url(#r)"/>
  <rect width="1200" height="630" fill="url(#g)"/>
</svg>`);
const ogLogo = await sharp(logo).resize(760, 460, { fit: "contain", background: CLEAR }).png().toBuffer();
await sharp(ogBg).composite([{ input: ogLogo, gravity: "center" }]).png(PNG_OUT).toFile(out("public", "og.png"));

console.log("✔ Logo e iconos generados en public/, public/icons/ y app/ (revisa brand/logo-processed.png)");
