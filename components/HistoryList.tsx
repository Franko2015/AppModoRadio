"use client";

/** "Últimas sonadas": historial del servidor Shoutcast o, si no lo expone, historial local. */
import { useState } from "react";
import type { Track } from "@/lib/types";
import { useHydrated } from "@/lib/use-hydrated";
import { ChevronLeftIcon, ChevronRightIcon, ListIcon, MusicIcon } from "./icons";
import { usePlayer } from "./PlayerProvider";

function formatTime(playedAt: string | null | undefined): string | null {
  if (!playedAt) return null;
  // played.html devuelve solo "HH:MM:SS" (hora del servidor): lo mostramos tal cual.
  if (/^\d{1,2}:\d{2}(:\d{2})?$/.test(playedAt)) return playedAt.slice(0, 5);
  const d = new Date(playedAt);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function Row({ track, index }: { track: Track; index: number }) {
  // La hora se calcula en el cliente (zona horaria del oyente) para evitar desajustes de hidratación.
  const hydrated = useHydrated();
  const time = hydrated ? formatTime(track.playedAt) : null;

  return (
    <li className="group flex items-center gap-3 rounded-2xl border border-transparent px-2 py-2.5 transition hover:border-white/5 hover:bg-white/[0.03] sm:gap-4 sm:px-3 sm:py-3">
      <span className="w-5 shrink-0 text-right font-display text-base text-white/25 tabular-nums sm:w-6 sm:text-lg">{index + 1}</span>
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-radio/25 to-gold/10 text-gold max-[359px]:hidden sm:h-11 sm:w-11">
        <MusicIcon className="h-5 w-5" />
      </span>
      <div className="min-w-0 flex-1">
        {/* En móvil el título puede ocupar dos líneas en vez de cortarse a las pocas letras. */}
        <p className="line-clamp-2 font-semibold leading-snug wrap-anywhere text-white sm:line-clamp-1">{track.song}</p>
        {track.artist && <p className="truncate text-sm text-ash">{track.artist}</p>}
      </div>
      {time && <time className="shrink-0 self-start pt-0.5 text-xs text-ash tabular-nums sm:self-center sm:pt-0 sm:text-sm">{time}</time>}
    </li>
  );
}

/** Canciones por página en "Últimas sonadas". */
const PAGE_SIZE = 3;

function Pagination({ page, totalPages, onChange }: { page: number; totalPages: number; onChange: (p: number) => void }) {
  return (
    <nav aria-label="Páginas del historial" className="mt-4 flex items-center justify-between gap-3 border-t border-white/5 pt-4">
      <button
        type="button"
        className="btn-icon disabled:pointer-events-none disabled:opacity-30"
        onClick={() => onChange(page - 1)}
        disabled={page === 0}
        aria-label="Página anterior"
      >
        <ChevronLeftIcon className="h-5 w-5" />
      </button>

      {/* En el teléfono basta con "2 de 7"; en pantallas anchas, los números de página. */}
      <p className="text-sm text-ash tabular-nums sm:hidden" aria-live="polite">
        Página <span className="font-bold text-white">{page + 1}</span> de {totalPages}
      </p>
      <ol className="hidden min-w-0 flex-wrap items-center justify-center gap-1.5 sm:flex">
        {Array.from({ length: totalPages }, (_, i) => (
          <li key={i}>
            <button
              type="button"
              onClick={() => onChange(i)}
              aria-label={`Página ${i + 1}`}
              aria-current={i === page ? "page" : undefined}
              className={`grid h-9 min-w-9 place-items-center rounded-full px-2 text-sm font-bold tabular-nums transition ${
                i === page ? "bg-radio text-white" : "text-ash hover:bg-white/10 hover:text-white"
              }`}
            >
              {i + 1}
            </button>
          </li>
        ))}
      </ol>

      <button
        type="button"
        className="btn-icon disabled:pointer-events-none disabled:opacity-30"
        onClick={() => onChange(page + 1)}
        disabled={page >= totalPages - 1}
        aria-label="Página siguiente"
      >
        <ChevronRightIcon className="h-5 w-5" />
      </button>
    </nav>
  );
}

export function HistoryList() {
  const { history, historyIsLocal, metaLoading, nowPlaying } = usePlayer();
  const [requestedPage, setPage] = useState(0);
  const totalPages = Math.max(1, Math.ceil(history.length / PAGE_SIZE));
  // Si el historial se acorta, nos quedamos en la última página que exista.
  const page = Math.min(requestedPage, totalPages - 1);
  const start = page * PAGE_SIZE;
  const pageItems = history.slice(start, start + PAGE_SIZE);

  return (
    <section id="ultimas" aria-labelledby="ultimas-titulo" className="panel min-w-0">
      <header className="mb-3 flex flex-wrap items-end justify-between gap-x-3 gap-y-1 sm:mb-4">
        <div>
          <p className="eyebrow">Historial</p>
          <h2 id="ultimas-titulo" className="section-title">
            Últimas sonadas
          </h2>
        </div>
        {nowPlaying && (
          <span className="text-xs text-ash">
            {historyIsLocal ? "Anotadas en este dispositivo" : "Directo desde la cabina"}
          </span>
        )}
      </header>

      {metaLoading && !nowPlaying ? (
        <ul className="space-y-2" aria-busy="true" aria-label="Cargando historial">
          {Array.from({ length: PAGE_SIZE }).map((_, i) => (
            <li key={i} className="flex items-center gap-3 px-2 py-2.5 sm:gap-4 sm:px-3 sm:py-3">
              <span className="h-10 w-10 shrink-0 animate-pulse rounded-xl bg-white/10 sm:h-11 sm:w-11" />
              <span className="h-4 flex-1 animate-pulse rounded bg-white/5" />
            </li>
          ))}
        </ul>
      ) : history.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-white/10 px-4 py-8 text-center sm:px-6 sm:py-10">
          <ListIcon className="h-8 w-8 text-gold/70" />
          <p className="font-semibold text-white">Aún no hay canciones en la lista</p>
          <p className="max-w-sm text-sm text-ash">
            {nowPlaying?.online === false
              ? "La radio está fuera del aire. Cuando vuelva la señal verás aquí los temas que van sonando."
              : "Nuestro servidor (Icecast) no guarda historial, así que iremos anotando aquí cada tema que suene mientras tengas la página abierta."}
          </p>
        </div>
      ) : (
        <>
          <ol className="-mx-2 space-y-1 sm:-mx-3" start={start + 1} aria-live="polite">
            {pageItems.map((t, i) => (
              <Row key={`${t.title}-${t.playedAt ?? i}`} track={t} index={start + i} />
            ))}
          </ol>
          {totalPages > 1 && <Pagination page={page} totalPages={totalPages} onChange={setPage} />}
        </>
      )}
    </section>
  );
}
