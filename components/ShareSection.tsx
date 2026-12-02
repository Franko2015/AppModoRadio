"use client";

/** Compartir la radio + canal de WhatsApp + redes sociales. */
import { useState } from "react";
import { SITE, isPlaceholder } from "@/lib/site";
import { useHydrated } from "@/lib/use-hydrated";
import {
  CheckIcon,
  FacebookIcon,
  LinkIcon,
  SOCIAL_ICONS,
  ShareIcon,
  TelegramIcon,
  WhatsAppIcon,
  XLogoIcon,
} from "./icons";
import { usePlayer } from "./PlayerProvider";

/** Copia texto al portapapeles con respaldo para navegadores antiguos / TV. */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* seguimos con el método clásico */
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export function ShareSection() {
  const { nowPlaying } = usePlayer();
  const [copied, setCopied] = useState(false);
  const hydrated = useHydrated();
  // Usa el dominio real donde está abierta la web (sirve también en previews de Vercel).
  const url = hydrated ? window.location.origin : SITE.url;
  const canNativeShare = hydrated && typeof navigator.share === "function";

  const song = nowPlaying?.current?.title;
  const text = song
    ? `🎧 Estoy escuchando "${song}" en ${SITE.name} — ${SITE.tagline}`
    : `🎧 Escucha ${SITE.name} en vivo — ${SITE.tagline}`;
  const enc = encodeURIComponent;

  const shareTargets = [
    { label: "WhatsApp", href: `https://wa.me/?text=${enc(`${text} ${url}`)}`, Icon: WhatsAppIcon },
    { label: "Facebook", href: `https://www.facebook.com/sharer/sharer.php?u=${enc(url)}`, Icon: FacebookIcon },
    { label: "X", href: `https://x.com/intent/tweet?text=${enc(text)}&url=${enc(url)}`, Icon: XLogoIcon },
    { label: "Telegram", href: `https://t.me/share/url?url=${enc(url)}&text=${enc(text)}`, Icon: TelegramIcon },
  ];

  const onCopy = async () => {
    if (await copyText(url)) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    }
  };

  const onNativeShare = async () => {
    try {
      await navigator.share({ title: SITE.name, text, url });
    } catch {
      /* el usuario canceló */
    }
  };

  const waReady = !isPlaceholder(SITE.whatsappChannel);

  return (
    <section id="comparte" aria-labelledby="comparte-titulo" className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      {/* Compartir */}
      <div className="panel">
        <p className="eyebrow">Corre la voz</p>
        <h2 id="comparte-titulo" className="section-title">
          Comparte la señal
        </h2>
        <p className="mt-2 text-ash">Invita a tus amigos a escuchar {SITE.name} desde cualquier lugar del mundo.</p>

        <div className="mt-6 grid grid-cols-1 gap-3 min-[420px]:flex min-[420px]:flex-wrap">
          {canNativeShare && (
            <button type="button" className="btn-primary justify-center" onClick={onNativeShare}>
              <ShareIcon className="h-5 w-5" /> Compartir
            </button>
          )}
          <button type="button" className="btn-ghost justify-center" onClick={onCopy} aria-live="polite">
            {copied ? <CheckIcon className="h-5 w-5 text-gold" /> : <LinkIcon className="h-5 w-5" />}
            {copied ? "¡Enlace copiado!" : "Copiar enlace"}
          </button>
        </div>

        <ul className="mt-5 flex flex-wrap gap-3" aria-label="Compartir en redes">
          {shareTargets.map(({ label, href, Icon }) => (
            <li key={label}>
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-icon h-12 w-12"
                aria-label={`Compartir en ${label}`}
                title={`Compartir en ${label}`}
              >
                <Icon className="h-5 w-5" />
              </a>
            </li>
          ))}
        </ul>
      </div>

      {/* Comunidad */}
      <div className="panel flex flex-col">
        <p className="eyebrow">Comunidad</p>
        <h2 className="section-title">Síguenos</h2>

        <a
          href={waReady ? SITE.whatsappChannel : undefined}
          target="_blank"
          rel="noopener noreferrer"
          aria-disabled={!waReady}
          tabIndex={waReady ? undefined : -1}
          className={`wa-card mt-5 flex items-center gap-3 rounded-2xl border p-3.5 transition sm:gap-4 sm:p-4 ${
            waReady ? "border-[#25D366]/30 bg-[#25D366]/10 hover:bg-[#25D366]/15" : "pointer-events-none border-white/10 bg-white/5 opacity-60"
          }`}
        >
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-[#25D366] text-ink-950">
            <WhatsAppIcon className="h-6 w-6" />
          </span>
          <span className="min-w-0">
            <span className="block font-bold text-white">Únete a nuestro canal de WhatsApp</span>
            <span className="block text-sm text-ash">
              {waReady ? "Novedades, pedidos de canciones y más." : "Próximamente"}
            </span>
          </span>
        </a>

        <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3" aria-label="Redes sociales">
          {SITE.socials.map((s) => {
            const Icon = SOCIAL_ICONS[s.id];
            const ready = !isPlaceholder(s.url);
            return (
              <li key={s.id}>
                {ready ? (
                  <a href={s.url} target="_blank" rel="noopener noreferrer" className="social-chip">
                    <Icon className="h-5 w-5 shrink-0" />
                    <span className="truncate">{s.label}</span>
                  </a>
                ) : (
                  <span className="social-chip opacity-45" title="Próximamente">
                    <Icon className="h-5 w-5 shrink-0" />
                    <span className="truncate">{s.label}</span>
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
