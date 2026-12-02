"use client";

/**
 * Ayuda cuando el navegador no puede reproducir la señal.
 * Ofrece alternativas que SIEMPRE funcionan aunque el navegador bloquee el
 * audio HTTP dentro de una página HTTPS:
 *  - Abrir el stream directo en una pestaña nueva (navegación de nivel superior,
 *    no es "contenido mixto").
 *  - Descargar /listen.m3u para VLC, Kodi, apps IPTV de Smart TV, Winamp…
 *  - Copiar la URL para pegarla en cualquier reproductor.
 */
import { useState } from "react";
import { isInAppBrowser, isSmartTV } from "@/lib/device";
import { STREAM_PUBLIC } from "@/lib/site";
import { useHydrated } from "@/lib/use-hydrated";
import { CheckIcon, DownloadIcon, ExternalIcon, LinkIcon, RefreshIcon } from "./icons";
import { Modal } from "./Modal";
import { usePlayer } from "./PlayerProvider";
import { copyText } from "./ShareSection";

export function StreamHelp() {
  const { helpOpen, setHelpOpen, play, nowPlaying } = usePlayer();
  const directUrl = nowPlaying?.mount ? nowPlaying.streamUrl : STREAM_PUBLIC.directUrl;
  const [copied, setCopied] = useState(false);
  const hydrated = useHydrated();
  const env = { inApp: hydrated && isInAppBrowser(), tv: hydrated && isSmartTV() };

  const offline = nowPlaying && !nowPlaying.online;

  return (
    <Modal open={helpOpen} onClose={() => setHelpOpen(false)} title="¿No se escucha?">
      <div className="space-y-4 text-silver">
        {offline && (
          <p className="rounded-2xl border border-gold/30 bg-gold/10 p-4 text-sm text-gold-100">
            La radio parece estar <strong>fuera del aire</strong> ahora mismo. Vuelve a intentarlo en unos minutos.
          </p>
        )}
        {env.inApp && (
          <p className="rounded-2xl border border-radio/30 bg-radio/10 p-4 text-sm">
            Estás dentro de una app (Instagram, Facebook, TikTok…). Abre esta página en <strong>Chrome</strong> o{" "}
            <strong>Safari</strong> para escuchar sin cortes y con la pantalla bloqueada.
          </p>
        )}
        <ol className="list-decimal space-y-2 pl-5 text-sm leading-relaxed">
          <li>Revisa que tu dispositivo no esté en silencio y sube el volumen.</li>
          <li>Pulsa “Reintentar”. Si tu red bloquea la señal segura, prueba el enlace directo.</li>
          <li>
            El enlace directo abre el audio en una pestaña nueva. Si tu navegador no lo reproduce, usa la lista{" "}
            <strong>.m3u</strong> con VLC u otro reproductor.
          </li>
          {env.tv && <li>En Smart TV también puedes cargar la lista .m3u en una app IPTV o de radio.</li>}
        </ol>

        <div className="grid gap-3 pt-2 sm:grid-cols-2">
          <button
            type="button"
            data-nav-default
            className="btn-primary justify-center"
            onClick={() => {
              setHelpOpen(false);
              play();
            }}
          >
            <RefreshIcon className="h-5 w-5" /> Reintentar
          </button>
          <a className="btn-ghost justify-center" href={directUrl} target="_blank" rel="noopener noreferrer">
            <ExternalIcon className="h-5 w-5" /> Enlace directo
          </a>
          <a className="btn-ghost justify-center" href="/listen.m3u" download>
            <DownloadIcon className="h-5 w-5" /> Lista .m3u (VLC)
          </a>
          <button
            type="button"
            className="btn-ghost justify-center"
            onClick={async () => {
              if (await copyText(directUrl)) {
                setCopied(true);
                window.setTimeout(() => setCopied(false), 2000);
              }
            }}
          >
            {copied ? <CheckIcon className="h-5 w-5 text-gold" /> : <LinkIcon className="h-5 w-5" />}
            {copied ? "¡Copiada!" : "Copiar URL"}
          </button>
        </div>
        <p className="break-all pt-1 font-mono text-xs text-ash">{directUrl}</p>
      </div>
    </Modal>
  );
}
