"use client";

/** Controles reutilizables: Play/Pause, volumen, insignia EN VIVO y logo animado. */
import Image from "next/image";
import { SITE } from "@/lib/site";
import { PauseIcon, PlayIcon, SpinnerIcon, UsersIcon, VolumeIcon, VolumeOffIcon } from "./icons";
import { usePlayer } from "./PlayerProvider";

/* ───────────────────────────── Play / Pause ───────────────────────────── */

export function PlayButton({ size = "lg", autoFocusDefault = false }: { size?: "md" | "lg" | "xl"; autoFocusDefault?: boolean }) {
  const { status, isActive, toggle } = usePlayer();
  const connecting = status === "connecting";
  const dims = { md: "h-14 w-14", lg: "h-20 w-20 sm:h-24 sm:w-24", xl: "h-28 w-28 lg:h-36 lg:w-36 phone-landscape:h-16 phone-landscape:w-16" }[size];
  const icon = { md: "h-6 w-6", lg: "h-9 w-9 sm:h-10 sm:w-10", xl: "h-12 w-12 lg:h-16 lg:w-16 phone-landscape:h-7 phone-landscape:w-7" }[size];
  const label = isActive ? "Pausar Modo Radio" : "Escuchar Modo Radio en vivo";

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={label}
      aria-pressed={isActive}
      title={label}
      data-nav-default={autoFocusDefault ? "" : undefined}
      className={`play-btn group relative inline-flex shrink-0 items-center justify-center rounded-full ${dims}`}
    >
      {/* Anillo dorado que "respira" mientras suena */}
      <span
        aria-hidden="true"
        className={`absolute -inset-1.5 rounded-full border-2 border-gold/70 ${status === "playing" ? "animate-ring" : "opacity-40"}`}
      />
      {connecting ? (
        <SpinnerIcon className={`${icon} animate-spin`} />
      ) : isActive ? (
        <PauseIcon className={icon} />
      ) : (
        <PlayIcon className={`${icon} translate-x-[6%]`} />
      )}
    </button>
  );
}

/* ───────────────────────────── Volumen ───────────────────────────── */

/**
 * `fluid`: en móvil la barra ocupa el espacio libre junto al botón Play
 * (evita que el control salte a otra línea en pantallas estrechas).
 */
export function VolumeControl({ compact = false, fluid = false }: { compact?: boolean; fluid?: boolean }) {
  const { volume, muted, canSetVolume, setVolume, toggleMute } = usePlayer();
  const effective = muted ? 0 : volume;
  const pct = Math.round(effective * 100);

  return (
    <div className={`flex items-center gap-3 ${fluid ? "min-w-0 flex-1 sm:flex-none" : ""}`}>
      <button
        type="button"
        onClick={toggleMute}
        className="btn-icon"
        aria-label={muted ? "Activar sonido" : "Silenciar"}
        aria-pressed={muted}
        title={muted ? "Activar sonido (M)" : "Silenciar (M)"}
      >
        {muted || volume === 0 ? <VolumeOffIcon className="h-5 w-5" /> : <VolumeIcon className="h-5 w-5" />}
      </button>
      {canSetVolume ? (
        <input
          type="range"
          min={0}
          max={100}
          step={5}
          value={pct}
          onChange={(e) => setVolume(Number(e.target.value) / 100)}
          aria-label="Volumen"
          aria-valuetext={`${pct}%`}
          className={`volume-range ${compact ? "w-24" : fluid ? "w-full min-w-0 max-w-48 sm:w-40" : "w-32 sm:w-40"}`}
          style={{ ["--fill" as string]: `${pct}%` }}
        />
      ) : (
        // iOS no permite controlar el volumen por código: se usan los botones físicos.
        !compact && <span className="min-w-0 text-xs text-ash">Usa los botones de volumen de tu dispositivo</span>
      )}
    </div>
  );
}

/* ───────────────────────────── EN VIVO ───────────────────────────── */

export function LiveBadge({ large = false }: { large?: boolean }) {
  const { nowPlaying, metaLoading, status } = usePlayer();
  const size = large ? "px-4 py-2 text-base lg:text-xl" : "px-3 py-1 text-xs";

  if (metaLoading && !nowPlaying) {
    return (
      <span className={`badge ${size} border-white/10 bg-white/5 text-ash`} role="status">
        <span className="h-2 w-2 animate-pulse rounded-full bg-ash" /> Conectando…
      </span>
    );
  }
  // Si el reproductor está sonando, la señal está viva aunque la API falle.
  const online = status === "playing" || (nowPlaying?.online ?? false);
  if (!online) {
    return (
      <span className={`badge ${size} border-white/10 bg-white/5 text-ash`} role="status">
        <span className="h-2 w-2 rounded-full bg-ash" /> Fuera del aire
      </span>
    );
  }
  return (
    <span className={`badge ${size} border-radio/40 bg-radio/15 text-white`} role="status">
      <span className="relative flex h-2.5 w-2.5">
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-radio opacity-75" />
        <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-radio" />
      </span>
      En vivo
    </span>
  );
}

export function ListenerCount() {
  const { nowPlaying } = usePlayer();
  // Con 0 oyentes no mostramos nada ("0 oyentes" desanima más de lo que informa).
  if (!nowPlaying?.listeners || !nowPlaying.online) return null;
  return (
    <span className="badge border-white/10 bg-white/5 px-3 py-1 text-xs text-silver" title="Oyentes conectados ahora">
      <UsersIcon className="h-3.5 w-3.5" />
      {nowPlaying.listeners} {nowPlaying.listeners === 1 ? "oyente" : "oyentes"}
    </span>
  );
}

/* ───────────────────────────── Logo ───────────────────────────── */

export function LogoDisc({ className = "", priority = false }: { className?: string; priority?: boolean }) {
  const { status } = usePlayer();
  const playing = status === "playing";
  return (
    <div className={`relative aspect-square ${className}`}>
      {/* Halo dorado/rojo que gira mientras suena */}
      <div
        aria-hidden="true"
        className={`logo-halo absolute -inset-3 rounded-full ${playing ? "animate-spin-slow opacity-100" : "opacity-50"}`}
      />
      <div aria-hidden="true" className="absolute -inset-10 rounded-full bg-radio/20 blur-3xl" />
      <div className="relative h-full w-full overflow-hidden rounded-full bg-ink-950 ring-1 ring-white/10">
        <Image
          src={SITE.logo}
          alt={`${SITE.name} — ${SITE.tagline}`}
          fill
          sizes="(max-width: 640px) 70vw, 420px"
          loading={priority ? "eager" : "lazy"}
          fetchPriority={priority ? "high" : "auto"}
          className={`object-contain transition-transform duration-700 ${playing ? "scale-[1.03]" : "scale-100"}`}
        />
      </div>
    </div>
  );
}
