"use client";

import { useEffect, useRef } from "react";

/**
 * Céu do Cortex: estrelas que piscam e estrelas cadentes de vez em quando.
 * Um único canvas fixo atrás de tudo; pausa quando a aba fica escondida
 * e fica parado (só estrelas, sem movimento) para quem pede menos animação no sistema.
 */
export function Starfield() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext("2d")!;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const COLORS = ["255,255,255", "186,230,253", "165,243,252", "221,214,254", "254,243,199"];
    type Star = { x: number; y: number; r: number; a: number; tw: number; ph: number; c: string };
    type Meteor = { x: number; y: number; vx: number; vy: number; len: number; life: number; max: number };
    let stars: Star[] = []; let twinklers: Star[] = []; let meteors: Meteor[] = [];
    const base = document.createElement("canvas"); const bctx = base.getContext("2d")!; // estrelas paradas, desenhadas uma vez
    const FRAME = 1000 / 30; let acc = 0;
    let w = 0, h = 0, dpr = 1, raf = 0, last = performance.now(), nextMeteor = last + 2500 + Math.random() * 3000;

    function resize() {
      dpr = Math.min(2, window.devicePixelRatio || 1);
      w = window.innerWidth; h = window.innerHeight;
      canvas.width = w * dpr; canvas.height = h * dpr;
      canvas.style.width = `${w}px`; canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const count = Math.round(Math.min(220, (w * h) / 7000));
      stars = Array.from({ length: count }, () => {
        const big = Math.random() < 0.08;
        return { x: Math.random() * w, y: Math.random() * h, r: big ? 1.1 + Math.random() * 0.9 : 0.3 + Math.random() * 0.7, a: 0.25 + Math.random() * 0.6, tw: 0.4 + Math.random() * 1.6, ph: Math.random() * Math.PI * 2, c: COLORS[Math.floor(Math.random() * COLORS.length)] };
      });
      // só as maiores e uma parte das outras piscam; o resto fica no fundo pré-desenhado
      twinklers = stars.filter((s, i) => s.r > 1.1 || i % 4 === 0);
      const still = stars.filter((s) => !twinklers.includes(s));
      base.width = w * dpr; base.height = h * dpr; bctx.setTransform(dpr, 0, 0, dpr, 0, 0); bctx.clearRect(0, 0, w, h);
      for (const s of still) { bctx.beginPath(); bctx.fillStyle = `rgba(${s.c},${(s.a * 0.75).toFixed(3)})`; bctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); bctx.fill(); }
    }

    function spawnMeteor() {
      const fromLeft = Math.random() < 0.5;
      const angle = (fromLeft ? 1 : -1) * (Math.PI / 7 + Math.random() * Math.PI / 9);
      const speed = 0.9 + Math.random() * 0.7; // px por ms
      meteors.push({ x: fromLeft ? Math.random() * w * 0.6 : w * 0.4 + Math.random() * w * 0.6, y: Math.random() * h * 0.35, vx: Math.sin(angle) * speed, vy: Math.cos(angle) * speed * 0.55, len: 110 + Math.random() * 140, life: 0, max: 700 + Math.random() * 600 });
    }

    function draw(t: number) {
      const dt = Math.min(64, t - last); last = t;
      if (!reduce) { acc += dt; if (acc < FRAME) { raf = requestAnimationFrame(draw); return; } }
      const step = acc || dt; acc = 0;
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(base, 0, 0, w, h);
      for (const s of twinklers) {
        const a = reduce ? s.a : s.a * (0.55 + 0.45 * Math.sin(t / 1000 * s.tw + s.ph));
        ctx.beginPath(); ctx.fillStyle = `rgba(${s.c},${a.toFixed(3)})`; ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.fill();
        if (s.r > 1.1 && a > 0.45) { // brilho em cruz das estrelas maiores
          ctx.strokeStyle = `rgba(${s.c},${(a * 0.35).toFixed(3)})`; ctx.lineWidth = 0.6;
          ctx.beginPath(); ctx.moveTo(s.x - s.r * 4, s.y); ctx.lineTo(s.x + s.r * 4, s.y); ctx.moveTo(s.x, s.y - s.r * 4); ctx.lineTo(s.x, s.y + s.r * 4); ctx.stroke();
        }
      }
      if (reduce) return;
      if (t > nextMeteor) { spawnMeteor(); nextMeteor = t + 3500 + Math.random() * 6000; }
      meteors = meteors.filter((m) => m.life < m.max);
      for (const m of meteors) {
        m.life += step; m.x += m.vx * step; m.y += m.vy * step;
        const k = m.life / m.max; const alpha = k < 0.15 ? k / 0.15 : 1 - (k - 0.15) / 0.85;
        const n = Math.hypot(m.vx, m.vy); const tx = m.x - (m.vx / n) * m.len; const ty = m.y - (m.vy / n) * m.len;
        const g = ctx.createLinearGradient(m.x, m.y, tx, ty);
        g.addColorStop(0, `rgba(255,255,255,${alpha})`); g.addColorStop(0.25, `rgba(103,232,249,${alpha * 0.6})`); g.addColorStop(1, "rgba(37,99,235,0)");
        ctx.strokeStyle = g; ctx.lineWidth = 1.6; ctx.lineCap = "round";
        ctx.beginPath(); ctx.moveTo(m.x, m.y); ctx.lineTo(tx, ty); ctx.stroke();
        ctx.beginPath(); ctx.fillStyle = `rgba(255,255,255,${alpha})`; ctx.shadowColor = "rgba(0,240,255,0.9)"; ctx.shadowBlur = 10; ctx.arc(m.x, m.y, 1.4, 0, Math.PI * 2); ctx.fill(); ctx.shadowBlur = 0;
      }
      raf = requestAnimationFrame(draw);
    }

    const start = () => { cancelAnimationFrame(raf); last = performance.now(); raf = requestAnimationFrame(draw); };
    const onVis = () => (document.hidden ? cancelAnimationFrame(raf) : start());
    resize(); start();
    window.addEventListener("resize", resize);
    document.addEventListener("visibilitychange", onVis);
    return () => { cancelAnimationFrame(raf); window.removeEventListener("resize", resize); document.removeEventListener("visibilitychange", onVis); };
  }, []);

  return <canvas ref={ref} aria-hidden="true" className="pointer-events-none fixed inset-0 z-0" />;
}
