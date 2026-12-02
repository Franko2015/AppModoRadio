"use client";

/**
 * Botón "Instalar Modo Radio" (PWA).
 *  - Chrome/Edge/Android: usa el evento `beforeinstallprompt` (capturado muy
 *    temprano por un script en layout.tsx para no perderlo antes de hidratar).
 *  - iOS/iPadOS: Safari no dispara ese evento → mostramos una guía breve
 *    (Compartir → "Agregar a inicio").
 *  - Otros navegadores: guía genérica.
 *  - Si la app ya está instalada (display-mode: standalone) el botón se oculta.
 */
import { useEffect, useState } from "react";
import { isAndroid, isIOS, isSmartTV, isStandalone } from "@/lib/device";
import { SITE } from "@/lib/site";
import { useHydrated } from "@/lib/use-hydrated";
import { DownloadIcon, ShareIcon } from "./icons";
import { Modal } from "./Modal";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

declare global {
  interface Window {
    __modoInstallPrompt?: BeforeInstallPromptEvent | null;
  }
}

type Platform = "ios" | "android" | "tv" | "desktop";

export function InstallButton({ variant = "header" }: { variant?: "header" | "panel" }) {
  const mounted = useHydrated();
  // El evento pudo llegar antes de hidratar (lo guardó el script de layout.tsx).
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(() =>
    typeof window !== "undefined" ? (window.__modoInstallPrompt ?? null) : null,
  );
  const [installedNow, setInstalled] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const installed = installedNow || (mounted && isStandalone());
  const platform: Platform = !mounted
    ? "desktop"
    : isIOS()
      ? "ios"
      : isSmartTV()
        ? "tv"
        : isAndroid()
          ? "android"
          : "desktop";

  useEffect(() => {
    const onAvailable = () => setDeferred(window.__modoInstallPrompt ?? null);
    const onInstalled = () => {
      setInstalled(true);
      setDeferred(null);
    };
    window.addEventListener("modo:installable", onAvailable);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("modo:installable", onAvailable);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  // Evita parpadeos en el render del servidor y no se muestra si ya está instalada.
  if (!mounted || installed) return null;

  const onClick = async () => {
    if (deferred) {
      await deferred.prompt();
      const { outcome } = await deferred.userChoice;
      if (outcome === "accepted") setInstalled(true);
      window.__modoInstallPrompt = null;
      setDeferred(null);
      return;
    }
    setHelpOpen(true);
  };

  const cls = variant === "header" ? "btn-primary px-4 py-2.5 text-sm" : "btn-primary justify-center";

  return (
    <>
      <button type="button" className={cls} onClick={onClick}>
        <DownloadIcon className="h-5 w-5" />
        <span className={variant === "header" ? "hidden sm:inline" : ""}>Instalar {SITE.name}</span>
        {variant === "header" && <span className="sm:hidden">Instalar</span>}
      </button>

      <Modal open={helpOpen} onClose={() => setHelpOpen(false)} title={`Instalar ${SITE.name}`}>
        <InstallSteps platform={platform} />
        <button type="button" data-nav-default className="btn-primary mt-6 w-full justify-center" onClick={() => setHelpOpen(false)}>
          Entendido
        </button>
      </Modal>
    </>
  );
}

function InstallSteps({ platform }: { platform: Platform }) {
  const step = "flex gap-3 items-start";
  const num = "grid h-7 w-7 shrink-0 place-items-center rounded-full bg-gold text-sm font-black text-ink-950";

  if (platform === "ios") {
    return (
      <ol className="space-y-4 text-silver">
        <li className={step}>
          <span className={num}>1</span>
          <span>
            Abre esta página en <strong>Safari</strong> (en iOS 16.4+ también funciona desde Chrome).
          </span>
        </li>
        <li className={step}>
          <span className={num}>2</span>
          <span>
            Toca el botón <strong>Compartir</strong> <ShareIcon className="inline h-4 w-4 align-[-2px] text-gold" /> en la
            barra inferior (o superior en iPad).
          </span>
        </li>
        <li className={step}>
          <span className={num}>3</span>
          <span>
            Elige <strong>“Agregar a inicio”</strong> y confirma con <strong>Agregar</strong>.
          </span>
        </li>
      </ol>
    );
  }
  if (platform === "android") {
    return (
      <ol className="space-y-4 text-silver">
        <li className={step}>
          <span className={num}>1</span>
          <span>
            Abre el menú <strong>⋮</strong> de Chrome (arriba a la derecha).
          </span>
        </li>
        <li className={step}>
          <span className={num}>2</span>
          <span>
            Toca <strong>“Instalar app”</strong> o <strong>“Agregar a la pantalla principal”</strong>.
          </span>
        </li>
      </ol>
    );
  }
  if (platform === "tv") {
    return (
      <p className="text-silver">
        Los navegadores de Smart TV no permiten instalar apps web. Guarda esta página en <strong>Favoritos</strong> y usa el{" "}
        <strong>Modo TV</strong> para una experiencia a pantalla completa. También puedes descargar la lista{" "}
        <a className="text-gold underline" href="/listen.m3u">
          .m3u
        </a>{" "}
        y abrirla en una app de radio/IPTV.
      </p>
    );
  }
  return (
    <ol className="space-y-4 text-silver">
      <li className={step}>
        <span className={num}>1</span>
        <span>
          En <strong>Chrome</strong> o <strong>Edge</strong>, busca el icono de instalar{" "}
          <DownloadIcon className="inline h-4 w-4 align-[-2px] text-gold" /> en la barra de direcciones.
        </span>
      </li>
      <li className={step}>
        <span className={num}>2</span>
        <span>
          O abre el menú del navegador y elige <strong>“Instalar {SITE.name}”</strong>. En Safari (Mac): Archivo →{" "}
          <strong>“Agregar al Dock”</strong>.
        </span>
      </li>
    </ol>
  );
}
