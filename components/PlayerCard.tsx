"use client";

/** Sección principal: logo, EN VIVO, "Ahora suena", Play grande, volumen y ondas. */
import { SITE } from "@/lib/site";
import { HelpIcon, TvIcon } from "./icons";
import { LiveBadge, ListenerCount, LogoDisc, PlayButton, VolumeControl } from "./PlayerControls";
import { usePlayer } from "./PlayerProvider";
import { Visualizer } from "./Visualizer";

export function NowPlayingText({ size = "default" }: { size?: "default" | "tv" }) {
  const { nowPlaying, metaLoading, status } = usePlayer();
  const cur = nowPlaying?.current;
  const offline = nowPlaying && !nowPlaying.online && status !== "playing";

  const titleCls =
    size === "tv"
      ? "font-display text-5xl leading-[1.05] lg:text-7xl xl:text-8xl phone-landscape:text-4xl phone-landscape:line-clamp-2"
      : "font-display text-[2.15rem] leading-[1.05] sm:text-5xl lg:text-6xl";
  const artistCls = size === "tv" ? "text-2xl lg:text-4xl phone-landscape:mt-1 phone-landscape:text-lg phone-landscape:line-clamp-1" : "text-lg sm:text-2xl";

  if (metaLoading && !nowPlaying) {
    return (
      <div className="space-y-3" aria-busy="true">
        <div className="h-12 w-4/5 animate-pulse rounded-xl bg-white/10" />
        <div className="h-6 w-1/2 animate-pulse rounded-lg bg-white/5" />
      </div>
    );
  }

  const song = offline ? "Volvemos pronto" : cur?.song || `${SITE.name} en vivo`;
  const artist = offline ? "La señal está fuera del aire en este momento" : cur?.artist || SITE.tagline;

  return (
    // aria-live: los lectores de pantalla anuncian el cambio de canción.
    <div aria-live="polite" aria-atomic="true">
      <p className={`${titleCls} line-clamp-3 wrap-anywhere uppercase text-white text-balance`}>{song}</p>
      <p className={`${artistCls} mt-2 line-clamp-2 font-semibold text-gold`}>{artist}</p>
    </div>
  );
}

export function PlayerCard() {
  const { status, errorMessage, sourceLabel, tvMode, setTvMode, setHelpOpen, nowPlaying } = usePlayer();

  return (
    <section
      id="escuchar"
      aria-labelledby="escuchar-titulo"
      className="card-glow relative overflow-hidden rounded-[2rem] border border-white/[0.06] bg-ink-900/80"
    >
      <h1 id="escuchar-titulo" className="sr-only">
        {SITE.name} — {SITE.tagline} Radio online en vivo
      </h1>

      <div className="relative z-10 grid grid-cols-1 items-center gap-7 p-5 sm:gap-8 sm:p-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-14 lg:p-14">
        <LogoDisc priority className="mx-auto w-[min(60vw,22rem)] lg:w-full lg:max-w-[26rem]" />

        <div className="min-w-0">
          <div className="mb-5 flex flex-wrap items-center gap-2">
            <LiveBadge />
            <ListenerCount />
            {nowPlaying?.bitrate ? (
              <span className="badge border-white/10 bg-white/5 px-3 py-1 text-xs text-silver">
                {nowPlaying.bitrate} kbps
              </span>
            ) : null}
          </div>

          <p className="eyebrow mb-2">Ahora suena</p>
          <NowPlayingText />

          <div className="mt-7 flex items-center gap-5 sm:mt-8 sm:gap-6">
            <PlayButton size="lg" autoFocusDefault />
            <VolumeControl fluid />
          </div>

          <div className="mt-7 grid grid-cols-1 gap-3 min-[420px]:flex min-[420px]:flex-wrap">
            <button type="button" className="btn-ghost justify-center" onClick={() => setTvMode(true)}>
              <TvIcon className="h-5 w-5" /> Modo TV
            </button>
            <button type="button" className="btn-ghost justify-center" onClick={() => setHelpOpen(true)}>
              <HelpIcon className="h-5 w-5" /> ¿Problemas para escuchar?
            </button>
          </div>

          <div className="mt-4 min-h-6 text-sm" aria-live="polite">
            {errorMessage ? (
              <p role="alert" className="text-radio-300">
                {errorMessage}
              </p>
            ) : status === "connecting" ? (
              <p className="text-ash">Conectando con la señal…</p>
            ) : status === "playing" && sourceLabel ? (
              <p className="text-ash">Sintonizado · {sourceLabel}</p>
            ) : null}
          </div>
        </div>
      </div>

      {/* Ecualizador / skyline animado */}
      <Visualizer active={status === "playing"} paused={tvMode} className="relative z-0 -mt-6 block h-24 w-full sm:h-32 lg:h-40" />
    </section>
  );
}
