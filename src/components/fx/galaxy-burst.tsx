"use client";

import { useEffect, useRef } from "react";

/**
 * Explosão de galáxia ao tocar em botões: partículas coloridas que saem em espiral,
 * um anel de choque e um clarão no centro. Fica por cima de tudo sem bloquear cliques.
 */
const SELECTOR = 'button:not([disabled]), [role="button"], input[type="submit"], a[class*="rounded-xl"], a[class*="rounded-lg"], a[data-burst]';
const PALETTE = ["0,240,255", "96,165,250", "167,139,250", "244,114,182", "253,230,138", "255,255,255", "52,211,153"];

export function GalaxyBurst() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const canvas = ref.current!;
    const ctx = canvas.getContext("2d")!;
    type P = { x: number; y: number; vx: number; vy: number; r: number; c: string; life: number; max: number; spin: number };
    type Ring = { x: number; y: number; life: number; max: number; c: string };
    let ps: P[] = []; let rings: Ring[] = []; let raf = 0; let running = false; let last = 0;

    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = window.innerWidth * dpr; canvas.height = window.innerHeight * dpr;
      canvas.style.width = `${window.innerWidth}px`; canvas.style.height = `${window.innerHeight}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    function burst(x: number, y: number, big: boolean) {
      const n = big ? 46 : 30; const arms = 3; const base = Math.random() * Math.PI * 2;
      for (let i = 0; i < n; i++) {
        const arm = i % arms; const a = base + (arm / arms) * Math.PI * 2 + (Math.random() - 0.5) * 0.9;
        const sp = (big ? 0.16 : 0.12) + Math.random() * (big ? 0.28 : 0.2);
        ps.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: 0.8 + Math.random() * (big ? 2.4 : 1.8), c: PALETTE[Math.floor(Math.random() * PALETTE.length)], life: 0, max: 600 + Math.random() * 600, spin: (Math.random() < 0.5 ? 1 : -1) * (0.0025 + Math.random() * 0.003) });
      }
      rings.push({ x, y, life: 0, max: 520, c: "0,240,255" }, { x, y, life: -90, max: 620, c: "167,139,250" });
      if (!running) { running = true; last = performance.now(); raf = requestAnimationFrame(tick); }
    }

    function tick(t: number) {
      const dt = Math.min(48, t - last); last = t;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.globalCompositeOperation = "lighter";
      rings = rings.filter((r) => r.life < r.max);
      for (const r of rings) {
        r.life += dt; if (r.life < 0) continue;
        const k = r.life / r.max; const rad = 6 + k * 46;
        ctx.strokeStyle = `rgba(${r.c},${(1 - k) * 0.7})`; ctx.lineWidth = 2 * (1 - k) + 0.5;
        ctx.beginPath(); ctx.arc(r.x, r.y, rad, 0, Math.PI * 2); ctx.stroke();
        if (k < 0.25) { const g = ctx.createRadialGradient(r.x, r.y, 0, r.x, r.y, 26); g.addColorStop(0, `rgba(255,255,255,${0.55 * (1 - k / 0.25)})`); g.addColorStop(1, "rgba(0,240,255,0)"); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(r.x, r.y, 26, 0, Math.PI * 2); ctx.fill(); }
      }
      ps = ps.filter((p) => p.life < p.max);
      for (const p of ps) {
        p.life += dt;
        // giro em espiral (braços da galáxia) e atrito
        const c = Math.cos(p.spin * dt), s = Math.sin(p.spin * dt);
        const vx = p.vx * c - p.vy * s, vy = p.vx * s + p.vy * c;
        p.vx = vx * 0.985; p.vy = vy * 0.985;
        p.x += p.vx * dt; p.y += p.vy * dt;
        const k = 1 - p.life / p.max;
        ctx.fillStyle = `rgba(${p.c},${k})`; ctx.shadowColor = `rgba(${p.c},1)`; ctx.shadowBlur = 8;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r * (0.4 + k * 0.6), 0, Math.PI * 2); ctx.fill();
      }
      ctx.shadowBlur = 0; ctx.globalCompositeOperation = "source-over";
      if (ps.length || rings.length) raf = requestAnimationFrame(tick); else { running = false; ctx.clearRect(0, 0, canvas.width, canvas.height); }
    }

    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      const el = (e.target as Element | null)?.closest?.(SELECTOR) as HTMLElement | null;
      if (!el || el.closest("[data-no-burst]")) return;
      const big = /bg-neon|from-tech|shadow-neon/.test(el.className || "");
      burst(e.clientX, e.clientY, big);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      const el = document.activeElement as HTMLElement | null;
      if (!el || !el.matches(SELECTOR)) return;
      const r = el.getBoundingClientRect(); burst(r.left + r.width / 2, r.top + r.height / 2, false);
    };
    resize();
    window.addEventListener("resize", resize);
    window.addEventListener("pointerdown", onDown, { passive: true });
    window.addEventListener("keydown", onKey);
    return () => { cancelAnimationFrame(raf); window.removeEventListener("resize", resize); window.removeEventListener("pointerdown", onDown); window.removeEventListener("keydown", onKey); };
  }, []);

  return <canvas ref={ref} aria-hidden="true" className="pointer-events-none fixed inset-0 z-[100]" />;
}
