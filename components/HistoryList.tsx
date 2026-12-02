"use client";

/** "Últimas sonadas": historial del servidor Shoutcast o, si no lo expone, historial local. */
import type { Track } from "@/lib/types";
import { useHydrated } from "@/lib/use-hydrated";
import { ListIcon, MusicIcon } from "./icons";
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
    <li className="group flex items-center gap-4 rounded-2xl border border-transparent px-3 py-3 transition hover:border-white/5 hover:bg-white/[0.03]">
      <span className="w-6 shrink-0 text-right font-display text-lg text-white/25 tabular-nums">{index + 1}</span>
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-radio/25 to-gold/10 text-gold">
        <MusicIcon className="h-5 w-5" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold text-white">{track.song}</p>
        {track.artist && <p className="truncate text-sm text-ash">{track.artist}</p>}
      </div>
      {time && <time className="shrink-0 text-sm text-ash tabular-nums">{time}</time>}
    </li>
  );
}

export function HistoryList() {
  const { history, historyIsLocal, metaLoading, nowPlaying } = usePlayer();

  return (
    <section id="ultimas" aria-labelledby="ultimas-titulo" className="panel">
      <header className="mb-4 flex flex-wrap items-end justify-between gap-3">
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
          {Array.from({ length: 5 }).map((_, i) => (
            <li key={i} className="flex items-center gap-4 px-3 py-3">
              <span className="h-11 w-11 animate-pulse rounded-xl bg-white/10" />
              <span className="h-4 flex-1 animate-pulse rounded bg-white/5" />
            </li>
          ))}
        </ul>
      ) : history.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-white/10 px-6 py-10 text-center">
          <ListIcon className="h-8 w-8 text-gold/70" />
          <p className="font-semibold text-white">Aún no hay canciones en la lista</p>
          <p className="max-w-sm text-sm text-ash">
            {nowPlaying?.online === false
              ? "La radio está fuera del aire. Cuando vuelva la señal verás aquí los temas que van sonando."
              : "Nuestro servidor (Icecast) no guarda historial, así que iremos anotando aquí cada tema que suene mientras tengas la página abierta."}
          </p>
        </div>
      ) : (
        <ol className="-mx-3 space-y-1">
          {history.map((t, i) => (
            <Row key={`${t.title}-${t.playedAt ?? i}`} track={t} index={i} />
          ))}
        </ol>
      )}
    </section>
  );
}
