import { createEffect, onSettled } from "solid-js";
import type { ThemeMode } from "../state/theme";

export interface ContourFieldProps {
  theme: ThemeMode;
}

export function ContourField(props: ContourFieldProps) {
  let canvasEl: HTMLCanvasElement | undefined;
  let redrawFn: (() => void) | null = null;
  let activeTheme: ThemeMode = "light";

  createEffect(
    () => props.theme,
    (mode) => {
      activeTheme = mode;
      redrawFn?.();
    },
  );

  onSettled(() => {
    const canvas = canvasEl;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    let phase = 0.6;
    let rafId: number | null = null;
    let width = 0;
    let height = 0;
    let dprMediaQuery: MediaQueryList | null = null;

    const targetPointer = { x: 0.58, y: 0.45 };
    const currentPointer = { x: 0.58, y: 0.45 };

    const draw = () => {
      if (width <= 0 || height <= 0) return;
      ctx.clearRect(0, 0, width, height);

      const isDark = activeTheme === "dark";
      const lines = 22;

      for (let i = 0; i < lines; i++) {
        const ratio = i / (lines - 1);
        const baseY = height * (0.14 + ratio * 0.72);
        const alpha = 0.06 + Math.sin(ratio * Math.PI) * 0.22;

        ctx.beginPath();
        ctx.strokeStyle = isDark
          ? `rgba(240, 239, 233, ${alpha.toFixed(3)})`
          : `rgba(22, 22, 20, ${alpha.toFixed(3)})`;
        ctx.lineWidth = i === 10 ? 1.25 : 0.8;

        for (let x = 0; x <= width; x += 6) {
          const nx = x / width;
          const wave1 = Math.sin(nx * 5.2 + phase + ratio * 2.1) * 14;
          const wave2 = Math.cos(nx * 9.5 - phase * 0.65 + ratio * 3.4) * 5;
          const dx = nx - currentPointer.x;
          const dy = ratio - currentPointer.y;
          const dist = Math.hypot(dx * 1.4, dy);
          const ridge = Math.exp(-dist * dist * 9) * 34 * Math.sin(ratio * Math.PI);
          const y = baseY + wave1 + wave2 - ridge;

          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    };

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      width = rect.width;
      height = rect.height;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      draw();
    };

    const onDprChange = () => {
      resize();
      watchDpr();
    };

    const watchDpr = () => {
      dprMediaQuery?.removeEventListener("change", onDprChange);
      dprMediaQuery = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
      dprMediaQuery.addEventListener("change", onDprChange, { once: true });
    };

    const onPointerMove = (event: PointerEvent) => {
      if (reducedMotionQuery.matches) return;
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      targetPointer.x = (event.clientX - rect.left) / rect.width;
      targetPointer.y = (event.clientY - rect.top) / rect.height;
    };

    const stopLoop = () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    };

    const startLoop = () => {
      if (reducedMotionQuery.matches || document.hidden || rafId !== null) return;
      const tick = () => {
        phase += 0.0045;
        currentPointer.x += (targetPointer.x - currentPointer.x) * 0.08;
        currentPointer.y += (targetPointer.y - currentPointer.y) * 0.08;
        draw();
        rafId = requestAnimationFrame(tick);
      };
      rafId = requestAnimationFrame(tick);
    };

    const onVisibilityChange = () => {
      if (document.hidden) stopLoop();
      else startLoop();
    };

    const onMotionPreferenceChange = () => {
      if (reducedMotionQuery.matches) {
        stopLoop();
        draw();
      } else {
        startLoop();
      }
    };

    redrawFn = draw;

    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(canvas);

    window.addEventListener("resize", resize, { passive: true });
    canvas.addEventListener("pointermove", onPointerMove, { passive: true });
    document.addEventListener("visibilitychange", onVisibilityChange);
    reducedMotionQuery.addEventListener("change", onMotionPreferenceChange);

    watchDpr();
    resize();
    startLoop();

    return () => {
      redrawFn = null;
      stopLoop();
      resizeObserver.disconnect();
      dprMediaQuery?.removeEventListener("change", onDprChange);
      window.removeEventListener("resize", resize);
      canvas.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      reducedMotionQuery.removeEventListener("change", onMotionPreferenceChange);
    };
  });

  return (
    <figure class="plate-wrap" aria-label="Generative contour field">
      <div class="plate">
        <canvas
          id="contourCanvas"
          ref={(el) => {
            canvasEl = el;
          }}
          aria-hidden="true"
        />
      </div>
      <figcaption class="plate-caption">
        <span>Continuous field study, responsive to pointer drift</span>
        <span>TypeScript · Systems · Interfaces</span>
      </figcaption>
    </figure>
  );
}
