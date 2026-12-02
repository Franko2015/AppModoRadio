"use client";

/** Cabecera, pie, mini reproductor fijo (móvil) y panel de dispositivos. */
import Image from "next/image";
import { useEffect, useState } from "react";
import { SITE } from "@/lib/site";
import { useHydrated } from "@/lib/use-hydrated";
import { DownloadIcon, MonitorIcon, PhoneIcon, TvIcon } from "./icons";
import { InstallButton } from "./InstallButton";
import { PlayButton } from "./PlayerControls";
import { usePlayer } from "./PlayerProvider";

/* ───────────────────────────── Cabecera ───────────────────────────── */

export function Header() {
  const { setTvMode } = usePlayer();
  return (
    <header className="sticky top-0 z-40 border-b border-white/5 bg-ink-950/80 backdrop-blur-xl">
      <a href="#escuchar" className="skip-link">
        Saltar al reproductor
      </a>
      <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-2.5 sm:gap-4 sm:px-6 sm:py-3">
        <a href="#escuchar" className="flex min-w-0 items-center gap-3 rounded-full" aria-label={`${SITE.name}, inicio`}>
          <Image src={SITE.logo} alt="" width={44} height={44} className="h-10 w-10 rounded-full ring-1 ring-gold/40 sm:h-11 sm:w-11" />
          <span className="hidden leading-none sm:block">
            <span className="block font-display text-xl uppercase tracking-wide">
              <span className="text-white">Modo</span> <span className="text-radio">Radio</span>
            </span>
            <span className="mt-1 block text-[11px] font-semibold uppercase tracking-[0.18em] text-gold/90">{SITE.tagline}</span>
          </span>
        </a>

        <nav aria-label="Secciones" className="ml-auto hidden items-center gap-1 md:flex">
          <a className="nav-link" href="#escuchar">
            Escuchar
          </a>
          <a className="nav-link" href="#ultimas">
            Últimas sonadas
          </a>
          <a className="nav-link" href="#comparte">
            Comparte
          </a>
        </nav>

        <div className="ml-auto flex items-center gap-2 md:ml-2">
          <button type="button" className="btn-icon" onClick={() => setTvMode(true)} aria-label="Abrir Modo TV" title="Modo TV">
            <TvIcon className="h-5 w-5" />
          </button>
          <InstallButton />
        </div>
      </div>
    </header>
  );
}

/* ───────────────────── Mini reproductor (al hacer scroll) ───────────────────── */

export function MiniPlayer() {
  const { nowPlaying, tvMode } = usePlayer();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const hero = document.getElementById("escuchar");
    if (!hero || !("IntersectionObserver" in window)) return;
    const io = new IntersectionObserver(([entry]) => setVisible(!entry.isIntersecting), { threshold: 0.15 });
    io.observe(hero);
    return () => io.disconnect();
  }, []);

  if (tvMode) return null;
  const cur = nowPlaying?.current;

  return (
    <div
      className={`fixed inset-x-3 bottom-3 z-40 transition-all duration-300 sm:inset-x-auto sm:right-6 sm:bottom-6 sm:w-[24rem] ${
        visible ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-6 opacity-0"
      }`}
      aria-hidden={!visible}
      inert={!visible}
    >
      <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-ink-850/95 p-2.5 pr-4 shadow-2xl shadow-black/60 backdrop-blur-xl">
        <PlayButton size="md" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold text-white">{cur?.song || `${SITE.name} en vivo`}</p>
          <p className="truncate text-xs text-gold">{cur?.artist || SITE.tagline}</p>
        </div>
      </div>
    </div>
  );
}

/* ───────────────────── Escúchanos donde quieras ───────────────────── */

export function DevicesPanel() {
  const { setTvMode } = usePlayer();
  const items = [
    { Icon: PhoneIcon, title: "Celular", text: "Instálala como app en Android o iPhone y escucha con la pantalla bloqueada." },
    { Icon: MonitorIcon, title: "PC", text: "Funciona en Chrome, Edge, Firefox y Safari. Usa Espacio para pausar y M para silenciar." },
    { Icon: TvIcon, title: "Smart TV", text: "Abre la web en el navegador de tu TV, activa el Modo TV y usa las flechas del control." },
  ];
  return (
    <section aria-labelledby="dispositivos-titulo" className="panel flex flex-col">
      <p className="eyebrow">Multiplataforma</p>
      <h2 id="dispositivos-titulo" className="section-title">
        Escúchanos donde quieras
      </h2>
      <ul className="mt-5 space-y-4">
        {items.map(({ Icon, title, text }) => (
          <li key={title} className="flex gap-4">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white/5 text-gold">
              <Icon className="h-5 w-5" />
            </span>
            <span className="min-w-0">
              <span className="block font-bold text-white">{title}</span>
              <span className="block text-sm text-ash">{text}</span>
            </span>
          </li>
        ))}
      </ul>
      <div className="mt-auto grid grid-cols-1 gap-3 pt-6 min-[420px]:flex min-[420px]:flex-wrap">
        <InstallButton variant="panel" />
        <button type="button" className="btn-ghost justify-center" onClick={() => setTvMode(true)}>
          <TvIcon className="h-5 w-5" /> Modo TV
        </button>
        <a className="btn-ghost justify-center" href="/listen.m3u" download>
          <DownloadIcon className="h-5 w-5" /> .m3u
        </a>
      </div>
    </section>
  );
}

/* ───────────────────────────── Pie ───────────────────────────── */

export function Footer() {
  const hydrated = useHydrated();
  const year = hydrated ? new Date().getFullYear() : null;
  return (
    <footer className="mt-12 border-t border-white/5 pb-28 pt-8 sm:mt-16 sm:pb-10 sm:pt-10">
      <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 text-center text-sm text-ash sm:flex-row sm:px-6 sm:text-left">
        <p>
          © {year ?? ""} <span className="font-bold text-white">Modo</span> <span className="font-bold text-radio">Radio</span> ·{" "}
          {SITE.tagline}
        </p>
        <p className="flex items-center gap-2">
          <span className="eq-mini" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          Transmitiendo para todo el mundo
        </p>
      </div>
    </footer>
  );
}
