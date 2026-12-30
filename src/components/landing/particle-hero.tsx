"use client";

import * as React from "react";

const WORDS = ["EXAMINATION", "RESULTS", "ANALYTICS"];
const COLORS = ["#059669", "#10b981", "#047857", "#065f46", "#34d399"];
const COLOR_INDICES = [0, 0, 1, 1, 2, 2, 3, 3, 0, 2, 3, 4];
const FONT_STACK = '"Plus Jakarta Sans", system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
const MARQUEE_TEXT = "examination · grading · results · analytics · question bank · marks · ".repeat(14);
const ROW_HEIGHT = 30;

interface Particle {
  x: number; y: number;
  originX: number; originY: number;
  wordX: number; wordY: number;
  scatterX: number; scatterY: number;
  repelX: number; repelY: number;
  size: number;
  colorIdx: number;
  phase: number;
  delay: number;
  buoyancy: number;
  keep: boolean;
  alpha: number;
}

function randomColorIdx() {
  return COLOR_INDICES[Math.floor(Math.random() * COLOR_INDICES.length)];
}

function makeSprites() {
  return COLORS.map((color) => {
    const canvas = document.createElement("canvas");
    canvas.width = 32;
    canvas.height = 32;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.beginPath();
      ctx.arc(16, 16, 15, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
    }
    return canvas;
  });
}

function measureWord(word: string, width: number, height: number, ctx: CanvasRenderingContext2D) {
  const mobile = width < 768;
  const targetWidth = mobile ? width * 0.9 : Math.min(width * 0.9, 1100);
  const maxHeight = mobile ? height * 0.26 : Math.min(height * 0.4, 260);
  ctx.font = `900 100px ${FONT_STACK}`;
  const scale = targetWidth / (ctx.measureText(word).width || 600);
  const fontSize = Math.round(Math.max(Math.min(100 * scale, maxHeight, 220), mobile ? 32 : 44));
  const font = `900 ${fontSize}px ${FONT_STACK}`;
  ctx.font = font;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const metrics = ctx.measureText(word);
  const textWidth = metrics.width;
  const ascent = metrics.actualBoundingBoxAscent || fontSize * 0.72;
  const descent = metrics.actualBoundingBoxDescent || fontSize * 0.22;
  return {
    word,
    fontSize,
    font,
    centerX: width / 2,
    centerY: height / 2,
    bbox: {
      left: width / 2 - textWidth / 2,
      top: height / 2 - ascent,
      width: textWidth,
      height: ascent + descent,
    },
  };
}

function MarqueeBackground() {
  const containerRef = React.useRef<HTMLDivElement>(null);
  const [rows, setRows] = React.useState(24);

  React.useEffect(() => {
    const update = () => {
      if (!containerRef.current) return;
      setRows(Math.max(Math.ceil(containerRef.current.clientHeight / ROW_HEIGHT), 1));
    };
    update();
    const observer = new ResizeObserver(update);
    if (containerRef.current) observer.observe(containerRef.current);
    window.addEventListener("resize", update);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", update);
    };
  }, []);

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className="absolute inset-0 z-0 pointer-events-none select-none overflow-hidden flex flex-col justify-start"
      style={{ fontFamily: FONT_STACK, fontSize: "20px", fontWeight: 400, color: "rgba(200, 204, 208, 0.65)" }}
    >
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="w-full overflow-hidden flex whitespace-nowrap" style={{ height: `${ROW_HEIGHT}px`, lineHeight: `${ROW_HEIGHT}px` }}>
          <div className={i % 2 === 0 ? "marquee-track-ltr" : "marquee-track-rtl"}>
            <span className="shrink-0">{MARQUEE_TEXT}</span>
            <span className="shrink-0">{MARQUEE_TEXT}</span>
          </div>
        </div>
      ))}
    </div>
  );
}

/** Exact reference interactive green particle typography on white with faint marquee and dot grid. */
export function ParticleHero() {
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const wrapRef = React.useRef<HTMLDivElement>(null);
  const [activeWord, setActiveWord] = React.useState(WORDS[0]);

  React.useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;

    const sprites = makeSprites();
    let stopped = false;
    let width = wrap.clientWidth;
    let height = wrap.clientHeight;
    const pointer = { x: -9999, y: -9999, active: false };
    const particles: Particle[] = [];

    const onPointer = (e: MouseEvent | TouchEvent) => {
      const rect = wrap.getBoundingClientRect();
      const point = "touches" in e && e.touches.length > 0 ? e.touches[0] : (e as MouseEvent);
      pointer.x = point.clientX - rect.left;
      pointer.y = point.clientY - rect.top;
      pointer.active = true;
    };
    const onPointerLeave = () => {
      pointer.active = false;
      pointer.x = -9999;
      pointer.y = -9999;
    };
    wrap.addEventListener("mousemove", onPointer);
    wrap.addEventListener("mouseleave", onPointerLeave);
    wrap.addEventListener("touchmove", onPointer, { passive: true });
    wrap.addEventListener("touchend", onPointerLeave);

    const resizeCanvas = () => {
      width = wrap.clientWidth;
      height = wrap.clientHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resizeCanvas();

    const offscreen = document.createElement("canvas");
    const offCtx = offscreen.getContext("2d", { willReadFrequently: true });

    const samplePoints = (word: string) => {
      if (!offCtx) return { points: [] as Array<{ x: number; y: number }>, stride: 3 };
      const measured = measureWord(word, width, height, ctx);
      offscreen.width = width;
      offscreen.height = height;
      offCtx.clearRect(0, 0, width, height);
      offCtx.font = measured.font;
      offCtx.textAlign = "center";
      offCtx.textBaseline = "middle";
      offCtx.fillStyle = "#000000";
      offCtx.fillText(measured.word, measured.centerX, measured.centerY);
      const x0 = Math.max(0, Math.floor(measured.bbox.left) - 4);
      const y0 = Math.max(0, Math.floor(measured.bbox.top) - 4);
      const w = Math.min(width - x0, Math.ceil(measured.bbox.width + 8));
      const h = Math.min(height - y0, Math.ceil(measured.bbox.height + 8));
      if (w <= 0 || h <= 0) return { points: [] as Array<{ x: number; y: number }>, stride: 3 };
      const data = offCtx.getImageData(x0, y0, w, h).data;
      const limit = width < 768 ? 3500 : 7000;
      let stride = 3;
      let points: Array<{ x: number; y: number }> = [];
      while (stride <= 6) {
        points = [];
        for (let y = 0; y < h; y += stride) {
          const py = y + (stride >> 1);
          if (py >= h) continue;
          for (let x = 0; x < w; x += stride) {
            const px = x + (stride >> 1);
            if (px >= w) continue;
            if (data[(py * w + px) * 4 + 3] > 110) {
              points.push({ x: x0 + x + stride / 2, y: y0 + y + stride / 2 });
            }
          }
        }
        if (points.length <= limit && stride !== 6) stride++;
        else break;
      }
      for (let i = points.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [points[i], points[j]] = [points[j], points[i]];
      }
      return { points, stride };
    };

    const randomScatter = () => ({
      x: 12 + Math.random() * Math.max(width - 24, 1),
      y: 12 + Math.random() * Math.max(height - 24, 1),
    });

    const makeParticle = (target?: { x: number; y: number }, stride = 3): Particle => {
      const s = randomScatter();
      const keep = Math.random() < 0.18;
      return {
        x: s.x, y: s.y,
        originX: s.x, originY: s.y,
        wordX: target?.x ?? 0, wordY: target?.y ?? 0,
        scatterX: s.x, scatterY: s.y,
        repelX: 0, repelY: 0,
        size: stride * 0.95 + Math.random() * 0.2,
        colorIdx: randomColorIdx(),
        phase: Math.random() * Math.PI * 2,
        delay: Math.random() * 0.35,
        buoyancy: 0.25 + Math.random() * 0.45,
        keep,
        alpha: keep ? 1 : 0,
      };
    };

    const setWord = (word: string) => {
      setActiveWord(word);
      const { points, stride } = samplePoints(word);
      if (points.length === 0) return;
      if (particles.length === 0) {
        particles.push(...points.map((p) => makeParticle(p, stride)));
        return;
      }
      if (particles.length < points.length) {
        const missing = points.length - particles.length;
        for (let i = 0; i < missing; i++) particles.push(makeParticle(undefined, stride));
      }
      for (let i = 0; i < particles.length; i++) particles[i].size = stride * 0.95 + Math.random() * 0.2;
      for (let i = 0; i < points.length; i++) {
        particles[i].wordX = points[i].x;
        particles[i].wordY = points[i].y;
      }
      for (let i = points.length; i < particles.length; i++) {
        const fallback = points[Math.floor(Math.random() * points.length)];
        particles[i].wordX = fallback.x;
        particles[i].wordY = fallback.y;
      }
    };

    const ASSEMBLE_MS = 500;
    const DISPERSE_MS = 500;
    const HOLD_MS = 3500;
    let transitionStart = performance.now();
    let transitionDuration = ASSEMBLE_MS;
    let transitioning = true;
    let phase: "converged" | "scattered" = "converged";
    let idleSince = 0;

    const startConverge = (duration = ASSEMBLE_MS) => {
      for (const p of particles) {
        p.originX = p.x + p.repelX;
        p.originY = p.y + p.repelY;
        p.x = p.originX;
        p.y = p.originY;
        p.repelX = 0;
        p.repelY = 0;
      }
      phase = "converged";
      transitioning = true;
      transitionStart = performance.now();
      transitionDuration = duration;
    };
    const startDisperse = (duration = DISPERSE_MS) => {
      for (const p of particles) {
        p.originX = p.x + p.repelX;
        p.originY = p.y + p.repelY;
        p.x = p.originX;
        p.y = p.originY;
        p.repelX = 0;
        p.repelY = 0;
      }
      phase = "scattered";
      transitioning = true;
      transitionStart = performance.now();
      transitionDuration = duration;
    };

    setWord(WORDS[0]);
    startConverge();

    let cycleTimer: ReturnType<typeof setTimeout> | null = null;
    const delay = (ms: number) => new Promise<void>((r) => { cycleTimer = setTimeout(r, ms); });
    const runCycle = async () => {
      let index = 0;
      while (!stopped) {
        const word = WORDS[index];
        setWord(word);
        startConverge();
        await delay(ASSEMBLE_MS);
        if (stopped) return;
        await delay(HOLD_MS);
        if (stopped) return;
        startDisperse();
        await delay(DISPERSE_MS);
        if (stopped) return;
        index = (index + 1) % WORDS.length;
      }
    };

    const boot = async () => {
      try {
        if (typeof document !== "undefined" && "fonts" in document) {
          await Promise.race([
            Promise.all([document.fonts.load(`900 100px "Plus Jakarta Sans"`), document.fonts.ready]),
            new Promise<void>((r) => setTimeout(r, 800)),
          ]);
        }
      } catch {
        // Continue with fallback font.
      }
      if (!stopped) {
        setWord(WORDS[0]);
        startConverge();
        void runCycle();
      }
    };
    void boot();

    let raf = 0;
    const render = (now: number) => {
      if (stopped) return;
      let progress = 0;
      if (transitioning) {
        progress = Math.min((now - transitionStart) / transitionDuration, 1);
        if (progress >= 1) {
          transitioning = false;
          idleSince = now;
        }
      }
      ctx.clearRect(0, 0, width, height);
      ctx.globalAlpha = 1;
      const t = now * 0.002;
      const radius = width < 768 ? 90 : 140;
      const radiusSq = radius * radius;
      const ptrActive = pointer.active;
      const px = pointer.x;
      const py = pointer.y;

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        if (transitioning) {
          const raw = Math.min(Math.max((progress - p.delay) / 0.65, 0), 1);
          const ease = raw * raw * (3 - 2 * raw);
          if (phase === "converged") {
            p.x = p.originX + (p.wordX - p.originX) * ease;
            p.y = p.originY + (p.wordY - p.originY) * ease;
          } else {
            const lift = -28 * p.buoyancy * Math.sin(raw * Math.PI);
            p.x = p.originX + (p.scatterX - p.originX) * ease;
            p.y = p.originY + (p.scatterY - p.originY) * ease + lift;
          }
        } else if (phase === "converged") {
          p.x = p.wordX;
          p.y = p.wordY;
        } else {
          const easeRaw = Math.min(Math.max((now - idleSince) / 1400, 0), 1);
          const ease = easeRaw * easeRaw * (3 - 2 * easeRaw);
          p.x = p.scatterX + Math.cos(t * 0.55 + p.phase) * 14 * ease;
          p.y = p.scatterY + Math.sin(t * 0.75 + p.phase) * 12 * ease;
        }

        if (ptrActive) {
          const dx = p.x - px;
          const dy = p.y - py;
          const distSq = dx * dx + dy * dy;
          if (distSq < radiusSq && distSq > 0.25) {
            const dist = Math.sqrt(distSq);
            const force = Math.pow(1 - dist / radius, 1.7) * 44;
            const nx = dx / dist;
            const ny = dy / dist - 0.35;
            p.repelX += (nx * force - p.repelX) * 0.22;
            p.repelY += (ny * force - p.repelY) * 0.22;
          } else {
            p.repelX *= 0.86;
            p.repelY *= 0.86;
          }
        } else {
          p.repelX *= 0.86;
          p.repelY *= 0.86;
        }

        const targetAlpha = phase === "scattered" && !p.keep ? 0 : 1;
        p.alpha += (targetAlpha - p.alpha) * 0.07;
        if (Math.abs(targetAlpha - p.alpha) < 0.01) p.alpha = targetAlpha;
        if (p.alpha <= 0.02) continue;

        const drawX = p.x + p.repelX;
        const drawY = p.y + p.repelY;
        const sprite = sprites[p.colorIdx];
        if (p.alpha < 0.99) {
          ctx.globalAlpha = p.alpha;
          ctx.drawImage(sprite, drawX - p.size / 2, drawY - p.size / 2, p.size, p.size);
          ctx.globalAlpha = 1;
        } else {
          ctx.drawImage(sprite, drawX - p.size / 2, drawY - p.size / 2, p.size, p.size);
        }
      }
      raf = requestAnimationFrame(render);
    };
    raf = requestAnimationFrame(render);

    const resizeObserver = new ResizeObserver(() => {
      if (stopped) return;
      const oldW = width;
      const oldH = height;
      resizeCanvas();
      const sx = oldW > 0 ? width / oldW : 1;
      const sy = oldH > 0 ? height / oldH : 1;
      for (const p of particles) {
        p.scatterX *= sx;
        p.scatterY *= sy;
      }
      if (particles.length > 0) {
        setWord(WORDS[0]);
        startConverge();
      }
    });
    resizeObserver.observe(wrap);

    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
      if (cycleTimer) clearTimeout(cycleTimer);
      resizeObserver.disconnect();
      wrap.removeEventListener("mousemove", onPointer);
      wrap.removeEventListener("mouseleave", onPointerLeave);
      wrap.removeEventListener("touchmove", onPointer);
      wrap.removeEventListener("touchend", onPointerLeave);
    };
  }, []);

  return (
    <div
      ref={wrapRef}
      className="relative w-full h-[85vh] min-h-[620px] flex flex-col items-center justify-center overflow-hidden bg-white select-none cursor-default"
    >
      <MarqueeBackground />
      <div className="absolute inset-0 bg-[radial-gradient(#10b98115_1px,transparent_1px)] [background-size:24px_24px] pointer-events-none z-[1]" />
      <canvas
        ref={canvasRef}
        aria-label={`Interactive green particle typography animation for ${activeWord} on white background`}
        className="absolute inset-0 w-full h-full block cursor-default z-20"
      />
    </div>
  );
}
