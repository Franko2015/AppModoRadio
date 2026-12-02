"use client";

/**
 * Modo TV / Ambient: vista inmersiva a pantalla completa para televisores y monitores.
 *  - Textos enormes y alto contraste, legibles a 3 metros.
 *  - Pantalla completa real (Fullscreen API) si el navegador la soporta.
 *  - Wake Lock: evita que la TV/monitor entre en reposo mientras está abierto.
 *  - Control remoto: flechas + OK; "Back"/Escape para salir.
 *  - El cursor se oculta tras unos segundos sin moverse.
 *  - En teléfonos se exige la pantalla en horizontal: en vertical se muestra un
 *    aviso para girar el equipo y, donde se puede (Android), se bloquea la orientación.
 */
import { useEffect, useRef, useState } from "react";
import { SITE } from "@/lib/site";
import { isBackKey } from "@/lib/keys";
import { CloseIcon, PhoneIcon } from "./icons";
import { NowPlayingText } from "./PlayerCard";
import { LiveBadge, LogoDisc, PlayButton, VolumeControl } from "./PlayerControls";
import { usePlayer } from "./PlayerProvider";
import { Visualizer } from "./Visualizer";

type WakeLockSentinelLike = { release: () => Promise<void> };
type LockableOrientation = ScreenOrientation & { lock?: (o: "landscape") => Promise<void>; unlock?: () => void };

/** Teléfono (táctil, sin puntero fino y con pantalla pequeña). Tablets y TVs quedan fuera. */
function isPhone(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  const touch = window.matchMedia("(hover: none) and (pointer: coarse)").matches;
  return touch && Math.min(window.screen.width, window.screen.height) < 768;
}

function Clock() {
  const [now, setNow] = useState<string>("");
  useEffect(() => {
    const tick = () => setNow(new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }));
    tick();
    const id = window.setInterval(tick, 10_000);
    return () => window.clearInterval(id);
  }, []);
  return <span className="font-display text-3xl text-white/70 tabular-nums lg:text-5xl phone-landscape:text-2xl">{now}</span>;
}

export function TvMode() {
  const { tvMode, setTvMode, status, history } = usePlayer();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [idle, setIdle] = useState(false);

  useEffect(() => {
    if (!tvMode) return;
    const root = rootRef.current;
    let wakeLock: WakeLockSentinelLike | null = null;
    let enteredFullscreen = false;
    let lockedOrientation = false;
    const orientation = screen.orientation as LockableOrientation | undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    // Pantalla completa (no disponible en iPhone: el overlay ya ocupa todo).
    const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => Promise<void> };
    const req = el.requestFullscreen?.bind(el) ?? el.webkitRequestFullscreen?.bind(el);
    if (req && !document.fullscreenElement) {
      Promise.resolve(req())
        .then(() => {
          enteredFullscreen = true;
          // Android/Chrome solo permite bloquear la orientación estando en pantalla completa.
          if (isPhone() && orientation?.lock) {
            return orientation
              .lock("landscape")
              .then(() => {
                lockedOrientation = true;
              })
              .catch(() => {}); // iOS / sin soporte: queda el aviso para girar el teléfono
          }
        })
        .catch(() => {});
    }

    const requestWakeLock = async () => {
      try {
        const nav = navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<WakeLockSentinelLike> } };
        wakeLock = (await nav.wakeLock?.request("screen")) ?? null;
      } catch {
        /* sin soporte o denegado */
      }
    };
    requestWakeLock();
    const onVisible = () => {
      if (!document.hidden) requestWakeLock(); // el wake lock se libera al ocultar la pestaña
    };
    document.addEventListener("visibilitychange", onVisible);

    // Si el usuario sale de pantalla completa (Esc del navegador), cerramos el modo TV.
    const onFsChange = () => {
      if (enteredFullscreen && !document.fullscreenElement) setTvMode(false);
    };
    document.addEventListener("fullscreenchange", onFsChange);

    const onKey = (e: KeyboardEvent) => {
      if (isBackKey(e)) {
        e.preventDefault();
        setTvMode(false);
      }
    };
    window.addEventListener("keydown", onKey);

    // Enfocar Play para que el control remoto funcione de inmediato.
    root?.querySelector<HTMLElement>("[data-nav-default]")?.focus();

    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener("visibilitychange", onVisible);
      document.removeEventListener("fullscreenchange", onFsChange);
      window.removeEventListener("keydown", onKey);
      wakeLock?.release().catch(() => {});
      if (lockedOrientation) {
        try {
          orientation?.unlock?.();
        } catch {
          /* ignorar */
        }
      }
      if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    };
  }, [tvMode, setTvMode]);

  // Ocultar cursor y atenuar controles tras 4 s de inactividad.
  useEffect(() => {
    if (!tvMode) return;
    let timer = window.setTimeout(() => setIdle(true), 4000);
    const wake = () => {
      setIdle(false);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setIdle(true), 4000);
    };
    window.addEventListener("mousemove", wake);
    window.addEventListener("keydown", wake);
    window.addEventListener("touchstart", wake);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("mousemove", wake);
      window.removeEventListener("keydown", wake);
      window.removeEventListener("touchstart", wake);
    };
  }, [tvMode]);

  if (!tvMode) return null;
  const previous = history[0];

  return (
    <div
      ref={rootRef}
      role="dialog"
      aria-modal="true"
      aria-label={`${SITE.name} — Modo TV`}
      data-nav-scope
      className={`tv-ambient fixed inset-0 z-[60] flex flex-col overflow-hidden bg-ink-950 text-white ${idle ? "cursor-none" : ""}`}
    >
      {/* Fondos ambientales en movimiento lento */}
      <div aria-hidden="true" className="ambient-blob ambient-blob--red" />
      <div aria-hidden="true" className="ambient-blob ambient-blob--gold" />

      {/* Teléfono en vertical: se pide girarlo. El contenido del Modo TV se oculta hasta entonces. */}
      <RotatePrompt onExit={() => setTvMode(false)} />

      <header className="relative z-10 flex items-center justify-between gap-6 px-6 pt-6 sm:px-12 sm:pt-10 phone-landscape:px-8 phone-landscape:pt-4 phone-portrait:hidden">
        <LiveBadge large />
        <Clock />
      </header>

      <main className="relative z-10 grid min-h-0 flex-1 grid-cols-1 items-center gap-10 px-6 sm:px-12 lg:grid-cols-[minmax(0,4fr)_minmax(0,7fr)] lg:gap-20 phone-landscape:grid-cols-[auto_minmax(0,1fr)] phone-landscape:gap-8 phone-landscape:px-8 phone-portrait:hidden">
        <LogoDisc className="mx-auto hidden w-full max-w-[min(32vw,30rem)] lg:block phone-landscape:block phone-landscape:w-[min(42vh,11rem)]" />
        <div className="min-w-0">
          <p className="eyebrow mb-3 text-lg lg:text-2xl phone-landscape:mb-1 phone-landscape:text-xs">Ahora suena</p>
          <NowPlayingText size="tv" />
          {previous && (
            <p className="mt-6 truncate text-lg text-ash lg:text-2xl phone-landscape:mt-2 phone-landscape:text-sm">
              Antes sonó: <span className="text-silver">{previous.title}</span>
            </p>
          )}

          <div
            className={`mt-10 flex flex-wrap items-center gap-6 transition-opacity duration-700 lg:gap-10 phone-landscape:mt-4 phone-landscape:flex-nowrap phone-landscape:gap-5 ${idle ? "opacity-40" : "opacity-100"}`}
          >
            <PlayButton size="xl" autoFocusDefault />
            <VolumeControl compact />
            <button type="button" onClick={() => setTvMode(false)} className="btn-ghost text-lg lg:text-xl phone-landscape:px-4 phone-landscape:py-2.5 phone-landscape:text-base">
              <CloseIcon className="h-6 w-6" /> Salir
            </button>
          </div>
        </div>
      </main>

      <Visualizer
        active={status === "playing"}
        intensity={0.75}
        className="relative z-0 block h-[18vh] w-full shrink-0 opacity-80 phone-landscape:h-[14vh] phone-portrait:hidden"
      />
    </div>
  );
}

/** Aviso para teléfonos en vertical: el Modo TV solo se usa en horizontal. Solo CSS, reacciona al girar al instante. */
function RotatePrompt({ onExit }: { onExit: () => void }) {
  return (
    <div
      role="alert"
      className="relative z-20 hidden flex-1 flex-col items-center justify-center gap-6 px-8 text-center phone-portrait:flex"
    >
      <div className="relative grid h-32 w-32 place-items-center rounded-full border border-gold/30 bg-gold/10">
        <PhoneIcon className="h-16 w-16 animate-rotate-phone text-gold" />
      </div>
      <div className="space-y-3">
        <p className="font-display text-4xl uppercase leading-none tracking-wide text-white">Gira tu teléfono</p>
        <p className="mx-auto max-w-xs text-base text-silver">
          El Modo TV se ve en <strong className="text-white">horizontal</strong>. Pon tu teléfono de lado para continuar.
        </p>
        <p className="mx-auto max-w-xs text-sm text-ash">Si la pantalla no gira, desactiva el bloqueo de rotación de tu teléfono.</p>
      </div>
      <button type="button" onClick={onExit} className="btn-ghost">
        <CloseIcon className="h-5 w-5" /> Salir del Modo TV
      </button>
    </div>
  );
}
