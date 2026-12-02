# 🎧 Modo Radio — Sitio oficial + App (PWA)

**Música Variada y Tendencia.** Sitio web de la radio online *Modo Radio*, optimizado para
**celulares (Android / iPhone), PC y Smart TV**, instalable como app y listo para **Vercel**.

Construido con **Next.js 16 (App Router) + Tailwind CSS 4 + TypeScript**. Sin dependencias extra en
el navegador: iconos, visualizador y reproductor están hechos a mano.

---

## ✨ Qué incluye

| Sección | Detalle |
|---|---|
| **Reproductor principal** | Logo animado, insignia `EN VIVO` / `Fuera del aire`, oyentes y kbps, botón Play/Pause grande, volumen + silencio, "Ahora suena" y ecualizador/skyline animado. |
| **Últimas sonadas** | Historial con estados de carga y vacío. Icecast no guarda historial, así que se va anotando en el dispositivo del oyente. |
| **Modo TV / Ambient** | Pantalla completa, textos enormes, reloj, ondas suaves, sin reposo de pantalla (Wake Lock), cursor oculto. Enlace directo: **`/?tv=1`**. |
| **Instalar app (PWA)** | `manifest.json`, iconos, Service Worker, página offline y botón **"Instalar Modo Radio"** con guía para iPhone/iPad, Android, PC y TV. |
| **Compartir y redes** | Compartir nativo, copiar enlace, WhatsApp, Facebook, X, Telegram, tarjeta de **Canal de WhatsApp** y redes sociales. |
| **Pantalla de bloqueo** | Media Session API: título, artista, "Modo Radio" y logo en el celular, auriculares y teclas multimedia. |
| **Smart TV / teclado** | Navegación con flechas, foco dorado muy visible, OK/Enter, botón *Back* (Samsung, LG, Android TV), teclas ▶⏸ del control. |
| **Ayuda de audio** | Si el navegador bloquea el audio: reintentar, enlace directo, lista **`.m3u`** para VLC/TV y copiar URL. |

---

## 📁 Estructura

```
├── app/
│   ├── layout.tsx              # Metadatos, fuentes, SEO, captura temprana del evento de instalación
│   ├── page.tsx                # Composición de todas las secciones
│   ├── globals.css             # Paleta de marca, componentes, foco para TV
│   ├── icon.png / apple-icon.png   # Favicon e icono de iOS (generados)
│   ├── api/now-playing/route.ts    # JSON con canción, oyentes, mount (lee Icecast en el servidor)
│   ├── api/stream/route.ts         # Proxy HTTPS del audio (evita Mixed Content)
│   └── listen.m3u/route.ts         # Lista para VLC / Kodi / apps IPTV de TV
├── components/
│   ├── PlayerProvider.tsx      # Motor del reproductor: fuentes, reconexión, Media Session, teclas
│   ├── PlayerCard.tsx          # Sección principal
│   ├── PlayerControls.tsx      # Play, volumen, EN VIVO, logo animado
│   ├── Visualizer.tsx          # Ecualizador / skyline en <canvas>
│   ├── HistoryList.tsx         # Últimas sonadas
│   ├── TvMode.tsx              # Modo TV
│   ├── InstallButton.tsx       # Botón y guía de instalación PWA
│   ├── ShareSection.tsx        # Compartir + WhatsApp + redes
│   ├── StreamHelp.tsx          # "¿No se escucha?"
│   ├── SpatialNavigation.tsx   # Flechas del control remoto
│   ├── SiteChrome.tsx          # Cabecera, pie, mini reproductor, dispositivos
│   └── Modal.tsx, icons.tsx, ServiceWorkerRegister.tsx
├── lib/
│   ├── site.ts                 # ✏️ TEXTOS, REDES, WHATSAPP, URL DEL STREAM (editar aquí)
│   ├── server-config.ts        # Servidor Icecast (host, puerto, mount)
│   ├── metadata.ts             # Lectura de /status.xsl, status-json y metadatos ICY
│   ├── icy-client.ts           # Cliente TCP que entiende respuestas "ICY 200 OK"
│   └── device.ts, keys.ts, types.ts, use-hydrated.ts
├── public/
│   ├── manifest.json, sw.js, offline.html
│   ├── logo.png, og.png, icons/      # Generados con `npm run icons`
├── brand/
│   ├── logo.png                # Logo oficial (original)
│   ├── logo-processed.png      # Versión adaptada a fondo oscuro (generada)
│   └── logo-placeholder.svg    # Logo de respaldo si falta logo.png
├── scripts/generate-icons.mjs
└── .env.example
```

---

## ✏️ Antes de publicar: qué reemplazar

1. **Logo.** Ya está integrado el logo oficial (`brand/logo.png`). Si algún día lo cambias, reemplaza
   ese archivo y ejecuta:
   ```bash
   npm run icons
   ```
   Así se regeneran `public/logo.png`, todos los iconos de la app, el favicon, el icono de iPhone y la
   imagen para compartir en redes (`og.png`). El script **adapta el logo al diseño oscuro** de forma
   automática: quita el fondo claro, le pone un contorno claro tipo sticker para que las líneas negras se
   vean, y recorta el eslogan de abajo, porque la web ya lo muestra como texto. Puedes revisar el
   resultado en `brand/logo-processed.png` y ajustar las opciones al inicio de `scripts/generate-icons.mjs`.
2. **Canal de WhatsApp.** En `lib/site.ts` (`whatsappChannel`) o con la variable
   `NEXT_PUBLIC_WHATSAPP_CHANNEL`. Reemplaza `https://whatsapp.com/channel/TU_ENLACE`.
3. **Redes sociales.** En `lib/site.ts` → `socials`. Las que sigan con `TU_` se muestran como
   "Próximamente" y no se pueden pulsar. Borra las que no uses.
4. **Mount de Icecast.** Ya está configurado: **`/stream`** (confirmado en el panel de listen2myradio).
   Solo si algún día cambia, ajusta `STREAM_MOUNT` y `NEXT_PUBLIC_STREAM_URL` (ver `.env.example`).
   *Aun así, cuando la radio está al aire el sitio detecta el mount solo.*
5. **Dominio.** Cuando tengas el dominio final, define `NEXT_PUBLIC_SITE_URL` (p. ej. `https://modoradio.com`).

---

## 💻 Probar en tu PC

Requisitos: **Node.js 20 o superior**.

```bash
npm install
npm run dev
```

Abre <http://localhost:3000>. En local la página va por `http://`, así que el navegador puede usar
el stream de Icecast directamente.

Para probar la versión de producción: `npm run build && npm start`.

---

## 🚀 Desplegar en Vercel (paso a paso)

### Opción A — con GitHub (recomendada)

1. Crea un repositorio en GitHub y sube el proyecto:
   ```bash
   git init
   git add .
   git commit -m "Modo Radio"
   git branch -M main
   git remote add origin https://github.com/TU_USUARIO/modo-radio.git
   git push -u origin main
   ```
2. Entra en <https://vercel.com>, inicia sesión con GitHub y pulsa **Add New… → Project**.
3. Elige el repositorio `modo-radio`. Vercel detecta Next.js solo: **no cambies** Build Command ni Output.
4. Abre **Environment Variables** y añade las que necesites (todas son opcionales):

   | Variable | Ejemplo | Para qué |
   |---|---|---|
   | `NEXT_PUBLIC_SITE_URL` | `https://modo-radio.vercel.app` | Metadatos e imagen al compartir |
   | `NEXT_PUBLIC_WHATSAPP_CHANNEL` | `https://whatsapp.com/channel/0029Va…` | Botón del canal |
   | `STREAM_MOUNT` | `/stream` | Mount de Icecast |
   | `NEXT_PUBLIC_STREAM_URL` | `http://uk19freenew.listen2myradio.com:22372/stream` | Enlace directo y `.m3u` |
   | `NEXT_PUBLIC_STREAM_HTTPS_URL` | `https://stream.tudominio.com/stream` | Solo si consigues un stream HTTPS |

5. Pulsa **Deploy**. En 1–2 minutos tendrás tu URL `https://….vercel.app`.
6. *(Opcional)* **Settings → Domains** para conectar tu propio dominio.
7. Revisa **Settings → Functions**: con **Fluid Compute** activado (viene por defecto) el proxy de
   audio puede durar hasta 300 s por conexión en el plan gratuito (ver más abajo).

Cada `git push` a `main` vuelve a publicar el sitio automáticamente.

### Opción B — con la terminal

```bash
npm i -g vercel
vercel          # primera vez: vincula el proyecto (vista previa)
vercel --prod   # publica en producción
```

> ⚠️ Si cambias una variable `NEXT_PUBLIC_*` en Vercel, tienes que **volver a desplegar**
> (Deployments → ⋯ → Redeploy), porque esas variables se incrustan al compilar.

---

## 🔊 Estrategia de audio: HTTP vs HTTPS (importante)

Vercel sirve el sitio por **HTTPS**, pero tu Icecast emite por **HTTP** en el puerto 22372. Los
navegadores modernos **no permiten** audio HTTP dentro de una página HTTPS (*Mixed Content*):

| Navegador | Audio `http://` en página `https://` |
|---|---|
| Chrome / Edge / Android | Intenta pasarlo a `https://` y, como el servidor no tiene HTTPS, **falla** |
| Safari (iPhone, iPad, Mac) | **Bloqueado** |
| Firefox | **Bloqueado** |
| Navegadores de Smart TV antiguos | A veces lo permiten |

**Solución implementada.** El reproductor (`components/PlayerProvider.tsx`) prueba estas fuentes en orden
y pasa a la siguiente si una falla:

1. **`NEXT_PUBLIC_STREAM_HTTPS_URL`**, si existe. Es lo ideal: el audio no pasa por Vercel.
2. **Stream HTTP directo**, solo si la página se abrió por `http://` (desarrollo local).
3. **`/api/stream`**, el proxy HTTPS en Vercel: el servidor de Vercel se conecta a Icecast y te reenvía el
   audio por HTTPS desde tu mismo dominio. Funciona en todos los navegadores.
4. **Stream HTTP directo**, como último intento (algunas TVs).

Si todo falla, se abre **"¿No se escucha?"** con botones que *siempre* funcionan:
**enlace directo** (abre el audio en una pestaña nueva, que no es contenido mixto), **lista
`.m3u`** para VLC o apps de TV, y **copiar URL**.

Otros detalles:
- El primer `play()` se ejecuta dentro del toque del usuario (exigido por iOS y por la política de
  reproducción automática de Chrome).
- Al reanudar tras una pausa se vuelve al **directo** (no a audio viejo guardado en memoria).
- Si la conexión se corta, se **reconecta sola** (hasta 4 intentos con espera creciente).
- El ecualizador es una animación, no un análisis real del audio: conectar el audio a la Web Audio API
  hace que en iPhone se corte con la pantalla bloqueada.
- En iPhone el volumen solo se cambia con los botones físicos (Apple no deja hacerlo por código), así
  que en su lugar se muestra un aviso.

### Límites del proxy en Vercel

- **Duración:** cada conexión dura como máximo `maxDuration` (300 s en Hobby con Fluid Compute, hasta
  800 s en Pro); el proxy la cierra limpiamente 5 s antes. En Chrome, Edge, Firefox, Android y Smart TV
  con MSE (`lib/mse-stream.ts`) el reproductor abre la conexión de relevo a los 240 s y empalma los bytes
  exactos: **no se oye ningún corte**. En iOS (y navegadores sin MSE) se usa `<audio>` normal y se
  reconecta al instante, con un salto breve.
- **Ancho de banda:** todo el audio pasa por Vercel. A 128 kbps son **≈ 58 MB por oyente y hora**.
  El plan Hobby incluye unos 100 GB/mes de transferencia, que son unas **1.700 horas de escucha al mes**.
- **Estadísticas de Icecast:** los oyentes del proxy aparecen con IPs de Vercel.

**Cuando crezca la audiencia** consigue una URL **HTTPS** del stream y ponla en
`NEXT_PUBLIC_STREAM_HTTPS_URL` (y `NEXT_PUBLIC_DISABLE_PROXY=true` si quieres apagar el proxy).
Opciones: el plan de pago de tu proveedor de streaming con SSL, un *relay* Icecast propio con
Caddy/Nginx + Let's Encrypt, o un Cloudflare Tunnel delante de un relay.

---

## 📡 Metadatos de Icecast

`/api/now-playing` (respuesta guardada 3 s en la CDN de Vercel: el título cambia en pocos segundos sin saturar el servidor) obtiene los datos así:

1. `/status-json.xsl`. En tu servidor de listen2myradio está **desactivado** (responde 404).
2. `/status.xsl`: se leen el **mount**, la **canción actual**, los **oyentes** y los **kbps**.
3. **Metadatos ICY** leídos del propio stream (`StreamTitle`), por si la página de estado no los muestra.

El mount detectado se usa para el proxy, el enlace directo y la lista `.m3u`.

**Historial:** Icecast no guarda las canciones que ya sonaron. La sección "Últimas sonadas" las va
anotando en el dispositivo del oyente mientras tiene la página abierta. Si en el futuro quieres un
historial común para todos, se puede añadir una base de datos pequeña (por ejemplo Upstash Redis
desde el Marketplace de Vercel) que guarde cada título nuevo.

> ¿Vuelves a Shoutcast algún día? Define `STREAM_SERVER_TYPE=shoutcast`, y el host, puerto y
> `STREAM_FALLBACK_MOUNTS=/stream,/;`. El código también sabe leer `/stats`, `/7.html` y `/played`.

---

## 📺 Smart TV

- Abre la web en el navegador de la TV y pulsa **Modo TV**, o guarda como favorito **`https://tu-dominio/?tv=1`**.
- **Flechas** para moverte, **OK** para pulsar, **Back** para salir del Modo TV o cerrar ventanas.
- Las teclas **▶ / ⏸** del control también funcionan.
- En TVs muy antiguas (anteriores a ~2019) puede que el navegador no muestre bien la web. En ese caso
  usa la lista **`/listen.m3u`** en una app de radio o IPTV (VLC, Kodi, etc.).

## ⌨️ Atajos en PC

`Espacio` o `K`: reproducir/pausar · `M`: silenciar · `Esc`: salir del Modo TV o cerrar ventanas.

---

## 🛠️ Solución de problemas

| Síntoma | Causa probable / solución |
|---|---|
| Dice **"Fuera del aire"** | No hay ningún DJ o encoder conectado a Icecast. Conéctate y en ~5–10 s cambia solo. |
| Suena en local pero no en Vercel | Revisa que el mount sea correcto (`STREAM_MOUNT`) y abre `https://tu-sitio/api/stream`: el mensaje de error dice qué ruta falló. |
| No aparece el título de la canción | Tu programa de emisión (BUTT, Mixxx, SAM, RadioDJ…) debe enviar metadatos ("Artista - Título"). |
| El botón "Instalar" no abre la ventana del navegador | El navegador no lo permite (iOS, Firefox) o ya está instalada: se muestra la guía paso a paso. |
| Cambié el logo y no se ve | Ejecuta `npm run icons` y vuelve a desplegar. En local borra `.next/cache/images` (caché de imágenes optimizadas). Si la app ya estaba instalada, sube `VERSION` en `public/sw.js`. |
| Corte cada 5 minutos | Es el límite del proxy en Vercel. Con MSE el relevo es sin cortes; en iOS la reconexión es automática. Para evitarlo del todo usa un stream HTTPS. |
| Cortes también en VLC / enlace directo | El problema está en la emisión (programa encoder o conexión de subida de quien transmite), no en la web. Revisa en `/status.xsl` si "Mount started" cambia a menudo. |
