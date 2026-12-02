"use client";

/**
 * Visualizador de ondas / ecualizador estilo "skyline".
 *
 * ¿Por qué no usa la Web Audio API (AnalyserNode)? Conectar el <audio> a un
 * AudioContext rompe la reproducción en segundo plano y con pantalla bloqueada
 * en iOS, y con audio de otro origen (sin CORS) devuelve silencio. Para una
 * radio, que siga sonando con el celular bloqueado es lo prioritario, así que la
 * animación es procedural: "baila" mientras suena y reposa en pausa.
 *
 * RENDIMIENTO: dibuja a 30 fps (15 en reposo) y se detiene por completo cuando
 * el lienzo no está en pantalla (scroll, Modo TV encima) o la pestaña está oculta,
 * para dejar CPU libre al audio en teléfonos modestos y Smart TV.
 */
import { useEffect, useRef } from "react";

interface Props {
  active: boolean;
  className?: string;
  /** Número de barras (se ajusta al ancho si se omite). */
  bars?: number;
  /** Intensidad visual 0–1 (Modo TV la baja para no distraer). */
  intensity?: number;
  /** Dibuja también una onda continua sobre las barras. */
  wave?: boolean;
  /** Detiene la animación (p. ej. cuando otra vista la tapa por completo). */
  paused?: boolean;
}

export function Visualizer({ active, className, bars, intensity = 1, wave = true, paused = false }: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeRef = useRef(active);
  const pausedRef = useRef(paused);
  const kickRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    activeRef.current = active;
    pausedRef.current = paused;
    kickRef.current?.(); // el bucle puede estar detenido: lo reactivamos
  }, [active, paused]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let width = 0;
    let height = 0;
    let count = 0;
    let heights: number[] = [];
    let targets: number[] = [];
    let skyline: number[] = []; // silueta de reposo (edificios)
    let raf = 0;
    let energy = 0; // 0 = reposo, 1 = sonando (transición suave)
    let t = 0;
    let lastFrame = 0;
    let onScreen = true;
    let grad: CanvasGradient | null = null;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      width = rect.width;
      height = rect.height;
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      grad = ctx.createLinearGradient(0, height, 0, 0);
      grad.addColorStop(0, "rgba(225,29,72,0.95)"); // rojo RADIO
      grad.addColorStop(0.55, "rgba(244,63,94,0.85)");
      grad.addColorStop(1, "rgba(251,191,36,0.95)"); // dorado
      const next = bars ?? Math.max(16, Math.min(96, Math.round(width / 14)));
      if (next !== count) {
        count = next;
        heights = Array.from({ length: count }, () => 0.08);
        targets = Array.from({ length: count }, () => 0.1);
        // Silueta pseudoaleatoria estable que recuerda al skyline del logo.
        skyline = Array.from({ length: count }, (_, i) => {
          const n = Math.sin(i * 12.9898) * 43758.5453;
          const r = n - Math.floor(n);
          const center = 1 - Math.abs(i / (count - 1) - 0.5) * 1.2; // más alto al centro
          return 0.06 + r * 0.16 * center + (i % 7 === 3 ? 0.08 : 0);
        });
      }
    };

    const running = () => onScreen && !pausedRef.current && !document.hidden;

    const loop = (now: number) => {
      raf = 0;
      if (!running()) return;
      const settled = !activeRef.current && energy < 0.01;
      // 30 fps sonando, 15 fps en reposo: a simple vista es igual de fluido.
      const minGap = settled ? 1000 / 15 - 2 : 1000 / 30 - 2;
      if (now - lastFrame < minGap) {
        raf = requestAnimationFrame(loop);
        return;
      }
      // Avance del tiempo según lo transcurrido (máx. 0,1 s tras una pausa).
      const steps = lastFrame ? Math.min(6, (now - lastFrame) / (1000 / 60)) : 1;
      lastFrame = now;
      draw(steps);
      if (!reduceMotion || Math.abs((activeRef.current ? 1 : 0) - energy) > 0.01) raf = requestAnimationFrame(loop);
    };
    const schedule = () => {
      if (!raf && running()) raf = requestAnimationFrame(loop);
    };

    const draw = (steps = 1) => {
      t += steps / 60;
      const target = activeRef.current ? 1 : 0;
      energy += (target - energy) * (1 - Math.pow(1 - 0.04, steps));
      const ease = activeRef.current ? 0.22 : 0.08;
      const follow = 1 - Math.pow(1 - ease, steps);

      ctx.clearRect(0, 0, width, height);
      const gap = Math.max(2, width / count / 4);
      const bw = width / count - gap;

      for (let i = 0; i < count; i++) {
        if (Math.random() < 1 - Math.pow(1 - 0.12, steps)) {
          // Nuevo objetivo: mezcla de "graves" lentos y "agudos" rápidos.
          const x = i / count;
          const bass = 0.55 + 0.35 * Math.sin(t * 2.1 + x * 3);
          const mids = 0.5 + 0.5 * Math.sin(t * 5.3 + i * 0.7);
          const envelope = 1 - Math.abs(x - 0.45) * 0.9;
          targets[i] = Math.min(1, (bass * 0.6 + mids * 0.4) * envelope * (0.55 + Math.random() * 0.6));
        }
        const live = targets[i] * intensity;
        const rest = skyline[i] + Math.sin(t * 0.8 + i * 0.5) * 0.01;
        const goal = rest * (1 - energy) + live * energy;
        heights[i] += (goal - heights[i]) * follow;

        const h = Math.max(2, heights[i] * height);
        const x = i * (bw + gap) + gap / 2;
        ctx.fillStyle = grad ?? "#E11D48";
        ctx.globalAlpha = 0.35 + 0.65 * energy;
        roundRect(ctx, x, height - h, bw, h, Math.min(4, bw / 2));
        // "Ventanitas" encendidas en reposo, como en el skyline del logo.
        if (energy < 0.5 && i % 3 === 1 && h > 14) {
          ctx.globalAlpha = 0.5 * (1 - energy * 2);
          ctx.fillStyle = "#FBBF24";
          ctx.fillRect(x + bw / 2 - 1, height - h + 5, 2, 2);
        }
      }
      ctx.globalAlpha = 1;

      if (wave) {
        // Onda suave tipo radio por encima de las barras.
        ctx.beginPath();
        const amp = height * (0.04 + 0.12 * energy) * intensity;
        const mid = height * 0.42;
        for (let x = 0; x <= width; x += 4) {
          const y =
            mid +
            Math.sin(x / 55 + t * (0.6 + 2.2 * energy)) * amp +
            Math.sin(x / 23 - t * (1 + 3 * energy)) * amp * 0.35;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = `rgba(251,191,36,${0.18 + 0.4 * energy})`;
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    };

    resize();
    const ro = new ResizeObserver(() => {
      resize();
      if (reduceMotion) draw();
    });
    ro.observe(canvas);

    // Sin animación fuera de pantalla (scroll, Modo TV encima) ni con la pestaña oculta.
    const io = new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting;
      schedule();
    });
    io.observe(canvas);
    document.addEventListener("visibilitychange", schedule);
    kickRef.current = schedule;
    schedule();

    return () => {
      kickRef.current = null;
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      document.removeEventListener("visibilitychange", schedule);
    };
  }, [bars, intensity, wave]);

  return <canvas ref={canvasRef} className={className} aria-hidden="true" />;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
  ctx.fill();
}
