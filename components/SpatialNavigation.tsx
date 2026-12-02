"use client";

/**
 * Navegación espacial con flechas para Smart TV (y teclado).
 *
 * Los controles remotos solo tienen ↑ ↓ ← → y OK/Enter. Este componente mueve
 * el foco al elemento más cercano en la dirección pulsada, dentro del "ámbito"
 * activo (el último elemento con [data-nav-scope], p. ej. Modo TV o un modal).
 * El foco se ve claramente gracias a los estilos :focus-visible de globals.css.
 *
 * Además marca <html class="tv"> en televisores para agrandar la interfaz.
 */
import { useEffect } from "react";
import { isSmartTV } from "@/lib/device";
import { FOCUSABLE } from "@/lib/keys";

type Dir = "up" | "down" | "left" | "right";
const DIRS: Record<string, Dir> = {
  ArrowUp: "up",
  ArrowDown: "down",
  ArrowLeft: "left",
  ArrowRight: "right",
  Up: "up",
  Down: "down",
  Left: "left",
  Right: "right",
};

function activeScope(): HTMLElement {
  const scopes = Array.from(document.querySelectorAll<HTMLElement>("[data-nav-scope]"));
  return scopes[scopes.length - 1] ?? document.body; // (sin .at() por TVs antiguas)
}

function isVisible(el: HTMLElement): boolean {
  const r = el.getBoundingClientRect();
  if (r.width === 0 || r.height === 0) return false;
  const style = window.getComputedStyle(el);
  return style.visibility !== "hidden" && style.display !== "none" && !el.closest("[inert],[aria-hidden='true']");
}

function candidates(scope: HTMLElement): HTMLElement[] {
  return Array.from(scope.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(isVisible);
}

/** Elige el mejor candidato en una dirección (distancia + penalización por desvío). */
function findNext(from: HTMLElement, dir: Dir, list: HTMLElement[]): HTMLElement | null {
  const a = from.getBoundingClientRect();
  const acx = a.left + a.width / 2;
  const acy = a.top + a.height / 2;
  let best: HTMLElement | null = null;
  let bestScore = Infinity;

  for (const el of list) {
    if (el === from || el.contains(from)) continue;
    const b = el.getBoundingClientRect();
    const bcx = b.left + b.width / 2;
    const bcy = b.top + b.height / 2;
    let primary: number; // distancia en la dirección pedida
    let secondary: number; // desvío perpendicular

    if (dir === "right" || dir === "left") {
      primary = dir === "right" ? b.left - a.right : a.left - b.right;
      if ((dir === "right" ? bcx - acx : acx - bcx) <= 1) continue;
      const overlap = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      secondary = overlap > 0 ? 0 : Math.abs(bcy - acy);
    } else {
      primary = dir === "down" ? b.top - a.bottom : a.top - b.bottom;
      if ((dir === "down" ? bcy - acy : acy - bcy) <= 1) continue;
      const overlap = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      secondary = overlap > 0 ? 0 : Math.abs(bcx - acx);
    }
    const score = Math.max(0, primary) + secondary * 2.5;
    if (score < bestScore) {
      bestScore = score;
      best = el;
    }
  }
  return best;
}

export function SpatialNavigation() {
  useEffect(() => {
    if (isSmartTV()) document.documentElement.classList.add("tv");

    const onKey = (e: KeyboardEvent) => {
      const dir = DIRS[e.key];
      if (!dir || e.altKey || e.ctrlKey || e.metaKey || e.defaultPrevented) return;

      const active = document.activeElement as HTMLElement | null;
      // El control de volumen usa ← → para ajustar; ↑ ↓ siguen navegando.
      if (active instanceof HTMLInputElement && active.type === "range" && (dir === "left" || dir === "right")) return;
      if (active && (active.tagName === "TEXTAREA" || (active instanceof HTMLInputElement && active.type === "text")))
        return;

      const scope = activeScope();
      const list = candidates(scope);
      if (!list.length) return;

      // Sin foco todavía: empezamos por el elemento marcado como principal (Play).
      if (!active || active === document.body || !scope.contains(active)) {
        const first = scope.querySelector<HTMLElement>("[data-nav-default]") ?? list[0];
        e.preventDefault();
        first.focus();
        return;
      }

      const next = findNext(active, dir, list);
      if (next) {
        e.preventDefault();
        next.focus({ preventScroll: true });
        next.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
      } else if (dir === "up" || dir === "down") {
        // Nada más en esa dirección: dejamos que la página haga scroll normal.
      }
    };

    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return null;
}
