"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { useCortexThinking } from "@/lib/cortex-activity";
import { useCortexVoice } from "@/lib/cortex-voice";
import { cn } from "@/lib/utils";
import { FACE_NODES } from "./avatar";

/**
 * Palco do modo foco: o fundo do Cortex ocupa a tela inteira.
 * - Camada de trás: faixas de energia (fitas de luz) que atravessam a tela de ponta a ponta.
 * - Camada da frente: a rede de neurônios, espalhada pela tela e ligada à cabeça do rosto
 *   (o rosto é marcado com `data-neural-anchor`). Parada, ela só respira; quando o Cortex pensa
 *   (ou fala), os neurônios disparam em cascata e sinais correm pelas sinapses.
 * Pausa com a aba escondida; com "reduzir movimento" no sistema, desenha um quadro parado.
 */

type Node = { x: number; y: number; bx: number; by: number; r: number; ph: number; sp: number; dr: number; fire: number; head: boolean; u: number; v: number };
type Edge = { a: number; b: number; len: number };
type Sig = { e: number; dir: 1 | -1; t: number; speed: number; depth: number };
type Ribbon = { y: number; amp: number; th: number; f1: number; f2: number; f3: number; s1: number; s2: number; s3: number; p1: number; p2: number; p3: number; c: string; a: number };

const COLORS = ["0,240,255", "37,99,235", "124,58,237", "103,232,249", "59,130,246", "167,139,250", "14,165,233", "0,240,255"];

function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export function NeuralStage({ children, className }: { children: ReactNode; className?: string }) {
  const back = useRef<HTMLCanvasElement>(null);
  const front = useRef<HTMLCanvasElement>(null);
  const think = useCortexThinking();
  const voice = useCortexVoice();
  const target = useRef(0);
  target.current = voice.speaking ? 0.5 : think ? 1 : 0;

  useEffect(() => {
    const bc = back.current!; const fc = front.current!;
    const bctx = bc.getContext("2d")!; const fctx = fc.getContext("2d")!;
    const host = bc.parentElement!;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    // brilho pré-desenhado (um círculo suave), reaproveitado por todos os neurônios
    const glow = document.createElement("canvas"); glow.width = glow.height = 64;
    { const g = glow.getContext("2d")!; const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, "rgba(224,251,255,1)"); gr.addColorStop(0.25, "rgba(103,232,249,0.55)"); gr.addColorStop(1, "rgba(0,240,255,0)");
      g.fillStyle = gr; g.fillRect(0, 0, 64, 64); }

    let w = 0, h = 0, dpr = 1, raf = 0, last = performance.now(), phase = 0, energy = 0, spawnAcc = 0, anchorKey = "";
    let nodes: Node[] = []; let edges: Edge[] = []; let adj: number[][] = []; let sigs: Sig[] = []; let ribbons: Ribbon[] = [];
    let anchor: HTMLElement | null = null; let ax = 0, ay = 0, aw = 0, ah = 0;
    const rnd = rng(11); // sorteios dos sinais; a posição dos neurônios usa outra semente, fixa

    function readAnchor() {
      if (!anchor || !anchor.isConnected) anchor = host.querySelector<HTMLElement>("[data-neural-anchor]");
      if (!anchor) { aw = ah = 0; return; }
      const r = anchor.getBoundingClientRect(); const c = host.getBoundingClientRect();
      ax = r.left - c.left; ay = r.top - c.top; aw = r.width; ah = r.height;
    }

    function build() {
      const r = rng(7);
      readAnchor();
      nodes = [];
      const count = Math.max(w < 640 ? 24 : 46, Math.min(120, Math.round((w * h) / 10500)));
      const cell = Math.sqrt((w * h) / count);
      for (let gy = 0; gy < Math.ceil(h / cell); gy++) for (let gx = 0; gx < Math.ceil(w / cell); gx++) {
        const x = (gx + 0.5 + (r() - 0.5) * 0.85) * cell; const y = (gy + 0.5 + (r() - 0.5) * 0.85) * cell;
        if (x > w + 10 || y > h + 10) continue;
        if (w < 640 && y < 64) continue; // no celular, deixa o topo (botões) livre
        // dentro da cabeça os neurônios são os do rosto (abaixo), então abre espaço
        if (aw && x > ax + aw * 0.18 && x < ax + aw * 0.82 && y > ay + ah * 0.02 && y < ay + ah * 0.62) continue;
        nodes.push({ x, y, bx: x, by: y, r: 1.2 + r() * 1.5, ph: r() * 6.28, sp: 0.25 + r() * 0.5, dr: 5 + r() * 14, fire: 0, head: false, u: 0, v: 0 });
      }
      if (aw) {
        // neurônios do rosto: os pontos fixos do avatar + uma nuvem sobre a cabeça e o pescoço
        const pts: [number, number][] = FACE_NODES.map(([u, v]) => [u / 100, v / 100]);
        for (let i = 0; i < 26; i++) { const ang = r() * 6.283; const rad = Math.sqrt(r()); pts.push([0.5 + Math.cos(ang) * rad * 0.24, 0.27 + Math.sin(ang) * rad * 0.25]); }
        for (let i = 0; i < 6; i++) pts.push([0.46 + r() * 0.1, 0.5 + r() * 0.2]);
        for (const [u, v] of pts) nodes.push({ x: ax + u * aw, y: ay + v * ah, bx: 0, by: 0, r: 1.5 + r() * 1.4, ph: r() * 6.28, sp: 0.4, dr: 1.2, fire: 0, head: true, u, v });
      }
      // sinapses: cada neurônio liga aos vizinhos mais próximos
      edges = []; adj = nodes.map(() => []);
      const seen = new Set<string>();
      const link = (a: number, b: number) => {
        const k = a < b ? `${a}-${b}` : `${b}-${a}`; if (seen.has(k)) return; seen.add(k);
        const na = nodes[a], nb = nodes[b]; edges.push({ a, b, len: Math.max(8, Math.hypot(na.x - nb.x, na.y - nb.y)) });
        adj[a].push(edges.length - 1); adj[b].push(edges.length - 1);
      };
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        const order = nodes.map((m, j) => ({ j, d: j === i ? Infinity : Math.hypot(m.x - n.x, m.y - n.y) })).sort((p, q) => p.d - q.d);
        if (n.head) {
          let heads = 0, others = 0;
          for (const o of order) {
            if (nodes[o.j].head) { if (heads < 3) { link(i, o.j); heads++; } } else if (others < 1 && o.d < Math.min(cell * 3.2, aw * 0.75)) { link(i, o.j); others++; }
            if (heads >= 3 && others >= 1) break;
          }
        } else {
          let k = 0;
          for (const o of order) { if (k >= 3 || o.d > cell * 1.9) break; link(i, o.j); k++; }
        }
      }
      sigs = [];
      // faixas de energia
      ribbons = Array.from({ length: 8 }, (_, i) => ({
        y: h * (0.06 + 0.88 * (i / 7)), amp: h * (0.05 + r() * 0.07), th: 14 + r() * 30,
        f1: 0.6 + r() * 0.9, f2: 1.4 + r() * 1.6, f3: 0.5 + r() * 1.1, s1: 0.18 + r() * 0.3, s2: 0.2 + r() * 0.35, s3: 0.25 + r() * 0.4,
        p1: r() * 6.28, p2: r() * 6.28, p3: r() * 6.28, c: COLORS[i % COLORS.length], a: 0.05 + r() * 0.05,
      }));
      anchorKey = `${Math.round(ax)}|${Math.round(ay)}|${Math.round(aw)}|${Math.round(ah)}`;
    }

    function resize() {
      dpr = Math.min(1.5, window.devicePixelRatio || 1);
      const rect = host.getBoundingClientRect(); w = Math.max(1, rect.width); h = Math.max(1, rect.height);
      for (const c of [bc, fc]) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); c.style.width = `${w}px`; c.style.height = `${h}px`; }
      bctx.setTransform(dpr, 0, 0, dpr, 0, 0); fctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      build();
      if (reduce) frame(performance.now(), true);
    }

    function fireNode(i: number, depth: number) {
      const n = nodes[i]; if (!n) return; n.fire = 1;
      const list = adj[i]; if (!list.length || sigs.length > 220) return;
      const out = depth === 0 ? 1 + (rnd() < 0.5 ? 1 : 0) : (rnd() < 0.8 - depth * 0.12 ? 1 + (rnd() < 0.35 ? 1 : 0) : 0);
      for (let k = 0; k < out; k++) {
        const e = list[Math.floor(rnd() * list.length)];
        sigs.push({ e, dir: edges[e].a === i ? 1 : -1, t: 0, speed: 240 + rnd() * 220, depth });
      }
    }

    function frame(t: number, still = false) {
      const dt = still ? 0 : Math.min(64, t - last); last = t;
      energy += (target.current - energy) * Math.min(1, dt / 350);
      phase += (dt / 1000) * (1 + 2.6 * energy);
      const seconds = t / 1000;

      // se o rosto mudou de tamanho ou lugar (conversa começou, tela girou), refaz as ligações
      readAnchor();
      const key = `${Math.round(ax)}|${Math.round(ay)}|${Math.round(aw)}|${Math.round(ah)}`;
      if (key !== anchorKey && !still) {
        const moved = Math.abs(ax - Number(anchorKey.split("|")[0])) + Math.abs(aw - Number(anchorKey.split("|")[2]));
        if (moved > 10 || !anchorKey) build(); else anchorKey = key;
      }

      // ---------- camada de trás: faixas de energia ----------
      bctx.clearRect(0, 0, w, h);
      bctx.globalCompositeOperation = "lighter";
      const STEP = 16;
      for (const rb of ribbons) {
        const top: number[] = []; const bot: number[] = []; const mid: number[] = [];
        for (let x = -30; x <= w + 30; x += STEP) {
          const u = x / w;
          const y = rb.y + rb.amp * Math.sin(u * rb.f1 * 6.283 + phase * rb.s1 * 3 + rb.p1) + rb.amp * 0.5 * Math.sin(u * rb.f2 * 6.283 - phase * rb.s2 * 3 + rb.p2);
          const th = rb.th * (0.55 + 0.45 * Math.sin(u * rb.f3 * 6.283 + phase * rb.s3 * 3 + rb.p3)) * (1 + 0.4 * energy);
          mid.push(y); top.push(y - th); bot.push(y + th);
        }
        const gr = bctx.createLinearGradient(0, 0, w, 0);
        const a = rb.a * (1 + 1.1 * energy);
        gr.addColorStop(0, `rgba(${rb.c},0)`); gr.addColorStop(0.2, `rgba(${rb.c},${a})`); gr.addColorStop(0.5, `rgba(${rb.c},${a * 1.5})`); gr.addColorStop(0.8, `rgba(${rb.c},${a})`); gr.addColorStop(1, `rgba(${rb.c},0)`);
        bctx.fillStyle = gr; bctx.beginPath();
        top.forEach((y, i) => { const x = -30 + i * STEP; if (i) bctx.lineTo(x, y); else bctx.moveTo(x, y); });
        for (let i = bot.length - 1; i >= 0; i--) bctx.lineTo(-30 + i * STEP, bot[i]);
        bctx.closePath(); bctx.fill();
        // fios finos dentro da faixa (efeito de seda)
        bctx.strokeStyle = gr; bctx.lineWidth = 0.8;
        for (let s = -2; s <= 2; s++) {
          bctx.beginPath();
          for (let i = 0; i < mid.length; i++) { const y = mid[i] + (s / 2) * (bot[i] - mid[i]); const x = -30 + i * STEP; if (i) bctx.lineTo(x, y); else bctx.moveTo(x, y); }
          bctx.globalAlpha = Math.min(1, 2.4 + energy * 1.4); bctx.stroke(); bctx.globalAlpha = 1;
        }
      }
      bctx.globalCompositeOperation = "source-over";

      // ---------- camada da frente: rede de neurônios ----------
      fctx.clearRect(0, 0, w, h);
      for (const n of nodes) {
        if (n.head) { n.x = ax + n.u * aw; n.y = ay + n.v * ah; } else { n.x = n.bx + Math.sin(seconds * n.sp + n.ph) * n.dr; n.y = n.by + Math.cos(seconds * n.sp * 0.8 + n.ph) * n.dr; }
        n.fire *= Math.pow(0.05, dt / 1000);
        if (n.fire < 0.01) n.fire = 0;
      }
      if (!still) {
        spawnAcc += (dt / 1000) * (0.7 + 30 * energy);
        while (spawnAcc >= 1) {
          spawnAcc -= 1;
          const heads = nodes.map((n, i) => (n.head ? i : -1)).filter((i) => i >= 0);
          const pick = heads.length && rnd() < 0.3 + 0.5 * energy ? heads[Math.floor(rnd() * heads.length)] : Math.floor(rnd() * nodes.length);
          fireNode(pick, 0);
        }
        for (let i = sigs.length - 1; i >= 0; i--) {
          const s = sigs[i]; s.t += (s.speed * dt / 1000) / edges[s.e].len;
          if (s.t >= 1) {
            const e = edges[s.e]; const arrive = s.dir > 0 ? e.b : e.a; sigs.splice(i, 1); fireNode(arrive, s.depth + 1);
          }
        }
      }

      const dim = w < 640 ? 0.4 : 0.65;
      fctx.globalCompositeOperation = "lighter";
      // sinapses paradas (um traço só) e as que estão acesas
      fctx.lineWidth = 0.7; fctx.strokeStyle = `rgba(103,232,249,${0.07 + 0.09 * energy})`; fctx.beginPath();
      for (const e of edges) { const a = nodes[e.a], b = nodes[e.b]; if (a.fire > 0.05 || b.fire > 0.05) continue; fctx.moveTo(a.x, a.y); fctx.lineTo(b.x, b.y); }
      fctx.stroke();
      for (const e of edges) {
        const a = nodes[e.a], b = nodes[e.b]; const raw = Math.max(a.fire, b.fire); if (raw <= 0.05) continue;
        const f = raw * (a.head || b.head ? 1 : dim); // longe do rosto a rede acende mais de leve, para não atrapalhar a leitura
        fctx.strokeStyle = `rgba(165,243,252,${0.08 + 0.45 * f})`; fctx.lineWidth = 0.6 + f * 0.8; fctx.beginPath(); fctx.moveTo(a.x, a.y); fctx.lineTo(b.x, b.y); fctx.stroke();
      }
      // neurônios
      for (const n of nodes) {
        const base = n.head ? 0.5 : 0.28;
        fctx.fillStyle = `rgba(186,230,253,${base + 0.25 * energy})`; fctx.beginPath(); fctx.arc(n.x, n.y, n.r * (n.head ? 0.9 : 0.8), 0, 6.283); fctx.fill();
        const size = n.r * (n.head ? 7 : 6) + n.fire * n.r * 16;
        fctx.globalAlpha = Math.min(1, (n.head ? 0.22 : 0.1) + n.fire * (n.head ? 0.9 : 0.9 * dim)); fctx.drawImage(glow, n.x - size / 2, n.y - size / 2, size, size); fctx.globalAlpha = 1;
      }
      // sinais correndo pelas sinapses
      for (const s of sigs) {
        const e = edges[s.e]; const a = nodes[s.dir > 0 ? e.a : e.b], b = nodes[s.dir > 0 ? e.b : e.a];
        const x = a.x + (b.x - a.x) * s.t, y = a.y + (b.y - a.y) * s.t; const tt = Math.max(0, s.t - 22 / e.len);
        const tx = a.x + (b.x - a.x) * tt, ty = a.y + (b.y - a.y) * tt;
        const near = a.head || b.head ? 1 : dim;
        fctx.globalAlpha = near; fctx.strokeStyle = "rgba(224,251,255,0.85)"; fctx.lineWidth = 1.4; fctx.beginPath(); fctx.moveTo(tx, ty); fctx.lineTo(x, y); fctx.stroke();
        fctx.globalAlpha = 0.95 * near; fctx.drawImage(glow, x - 8, y - 8, 16, 16); fctx.globalAlpha = 1;
      }
      fctx.globalCompositeOperation = "source-over";
    }

    // quadro a quadro, ~36 por segundo (suficiente para o efeito e leve para o celular)
    const FRAME = 1000 / 36; let acc = 0, prev = 0;
    function loop(t: number) {
      raf = requestAnimationFrame(loop);
      acc += t - prev; prev = t;
      if (acc < FRAME) return;
      acc = 0; frame(t);
    }
    const start = () => { if (raf || reduce) return; last = prev = performance.now(); raf = requestAnimationFrame(loop); };
    const stop = () => { if (raf) cancelAnimationFrame(raf); raf = 0; };
    const vis = () => (document.hidden ? stop() : start());

    resize();
    const ro = new ResizeObserver(() => resize()); ro.observe(host);
    document.addEventListener("visibilitychange", vis);
    start();
    return () => { stop(); ro.disconnect(); document.removeEventListener("visibilitychange", vis); };
  }, []);

  return (
    <div className={cn("relative", className)}>
      <canvas ref={back} aria-hidden="true" className="pointer-events-none absolute inset-0 z-0" />
      <div className="relative z-10 flex min-h-0 flex-1 flex-col">{children}</div>
      <canvas ref={front} aria-hidden="true" className="pointer-events-none absolute inset-0 z-20" />
    </div>
  );
}
