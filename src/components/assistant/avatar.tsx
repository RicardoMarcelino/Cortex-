"use client";

import { useCortexThinking } from "@/lib/cortex-activity";
import { useCortexVoice } from "@/lib/cortex-voice";
import { cn } from "@/lib/utils";

// pontos da "rede neural" sobre a cabeça (posições em % da imagem)
export const FACE_NODES = [[44, 14], [56, 12], [36, 22], [62, 21], [50, 24], [30, 31], [42, 30], [58, 31], [68, 30], [47, 37], [36, 40], [60, 40]] as const;
const LINKS = [[0, 1], [0, 2], [1, 3], [0, 4], [1, 4], [2, 5], [2, 6], [3, 7], [3, 8], [4, 6], [4, 7], [6, 9], [7, 9], [5, 10], [8, 11], [9, 10], [9, 11]] as const;
// partículas que sobem devagar em volta do rosto
const MOTES = Array.from({ length: 14 }, (_, i) => ({ left: 8 + ((i * 37) % 84), delay: (i * 0.73) % 6, dur: 6 + ((i * 1.7) % 5), size: 1.5 + (i % 3) }));

/**
 * Rosto holográfico do Cortex.
 * - Repouso: respiração lenta, brilho pulsante, varredura de luz e partículas subindo.
 * - Pensando (`thinking`, automático quando o Cortex está processando algo): anéis girando,
 *   rede neural acendendo, varredura mais rápida e brilho mais forte.
 * - Falando (automático quando o Cortex lê a resposta em voz alta): a boca acende e abre com o volume
 *   real da fala (Web Audio) ou a cada palavra (voz do navegador). `level` e `speaking` forçam valores.
 */
export function CortexAvatar({ level: levelProp, speaking: speakingProp, thinking, compact = false, immersive = false, className, priority = false }: {
  level?: number; speaking?: boolean; thinking?: boolean; compact?: boolean; immersive?: boolean; className?: string; priority?: boolean;
}) {
  const auto = useCortexThinking();
  const voice = useCortexVoice();
  const speaking = speakingProp ?? voice.speaking;
  const think = (thinking ?? auto) && !speaking;
  const l = Math.max(0, Math.min(1, levelProp ?? voice.level));
  return (
    <div className={cn("relative isolate", immersive ? "overflow-visible" : "overflow-hidden", className)} aria-label={speaking ? "Cortex falando" : think ? "Cortex pensando" : "Avatar do Cortex"} role="img" data-thinking={think || undefined} data-speaking={speaking || undefined}>
      {/* halo */}
      <div className={cn("absolute -z-10 rounded-full", immersive ? "-inset-[14%]" : "inset-[8%]", " bg-[radial-gradient(circle,rgb(0_240_255/0.28),rgb(37_99_235/0.12)_45%,transparent_70%)] blur-2xl transition-all duration-700",
        think ? "animate-glow-fast scale-110 bg-[radial-gradient(circle,rgb(0_240_255/0.45),rgb(124_58_237/0.22)_45%,transparent_72%)]" : "animate-glow")} />

      {/* anéis orbitais */}
      {!compact && (
        <svg viewBox="0 0 100 100" className={cn("pointer-events-none absolute left-1/2 top-[30%] -z-0 -translate-x-1/2", immersive ? "w-[125%]" : "w-[92%]", " -translate-y-1/2 transition-opacity duration-700", think ? "opacity-100" : "opacity-35")} aria-hidden="true">
          <g className={think ? "origin-center animate-spin-fast" : "origin-center animate-spin-slow"} style={{ transformBox: "fill-box" }}>
            <ellipse cx="50" cy="50" rx="46" ry="15" fill="none" stroke="url(#cx-ring)" strokeWidth="0.5" strokeDasharray="2 3" />
            <circle cx="96" cy="50" r="1.2" fill="#67e8f9" />
          </g>
          <g className={think ? "origin-center animate-spin-rev-fast" : "origin-center animate-spin-rev-slow"} style={{ transformBox: "fill-box" }}>
            <ellipse cx="50" cy="50" rx="38" ry="38" fill="none" stroke="url(#cx-ring2)" strokeWidth="0.35" strokeDasharray="1 6" />
            <circle cx="12" cy="50" r="0.9" fill="#c4b5fd" />
          </g>
          <defs>
            <linearGradient id="cx-ring" x1="0" x2="1"><stop offset="0" stopColor="#00f0ff" stopOpacity="0" /><stop offset="0.5" stopColor="#00f0ff" /><stop offset="1" stopColor="#2563eb" stopOpacity="0" /></linearGradient>
            <linearGradient id="cx-ring2" x1="0" x2="1"><stop offset="0" stopColor="#a78bfa" /><stop offset="1" stopColor="#00f0ff" /></linearGradient>
          </defs>
        </svg>
      )}

      <div className={cn("relative h-full w-full", think ? "animate-breathe-fast" : "animate-breathe")} style={{ transform: speaking ? `scale(${1 + l * 0.015})` : undefined }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/avatar/cortex-face-512.webp"
          srcSet="/avatar/cortex-face-512.webp 512w, /avatar/cortex-face.webp 1024w"
          sizes="(min-width: 1024px) 360px, 90vw"
          alt=""
          fetchPriority={priority ? "high" : "auto"}
          className={cn("h-full w-full object-cover object-[50%_18%] transition-[filter] duration-700", immersive ? "[mask-image:radial-gradient(ellipse_46%_52%_at_50%_42%,black_45%,transparent_100%)]" : "[mask-image:linear-gradient(to_bottom,black_70%,transparent)]", think && "brightness-110 saturate-150")}
          draggable={false}
        />

        {/* rede neural do rosto: acende quando está pensando (no modo imersivo quem desenha é o palco de tela cheia) */}
        {!compact && !immersive && (
          <svg viewBox="0 0 100 125" preserveAspectRatio="none" className={cn("pointer-events-none absolute inset-0 h-full w-full mix-blend-screen transition-opacity duration-500", think ? "opacity-100" : "opacity-0")} aria-hidden="true">
            {LINKS.map(([a, b], i) => (
              <line key={i} x1={FACE_NODES[a][0]} y1={FACE_NODES[a][1] * 1.25} x2={FACE_NODES[b][0]} y2={FACE_NODES[b][1] * 1.25} stroke="#67e8f9" strokeWidth="0.25" className="animate-synapse" style={{ animationDelay: `${(i * 0.17) % 1.4}s` }} />
            ))}
            {FACE_NODES.map(([x, y], i) => <circle key={i} cx={x} cy={y * 1.25} r="0.9" fill="#e0fbff" className="animate-neuron" style={{ animationDelay: `${(i * 0.23) % 1.6}s` }} />)}
          </svg>
        )}

        {/* boca: brilho que acompanha o volume da fala */}
        <span
          className="pointer-events-none absolute left-[30%] top-[47%] h-[3.2%] w-[10%] -translate-x-1/2 rounded-full bg-cyan-200 mix-blend-screen blur-[3px] transition-[opacity,transform] duration-75"
          style={{ opacity: speaking ? 0.25 + l * 0.7 : 0, transform: `translateX(-50%) scaleY(${1 + l * 1.8})` }}
        />
        {/* varredura de luz */}
        <span className={cn("pointer-events-none absolute top-0 h-1/3 bg-gradient-to-b from-transparent to-transparent", immersive ? "inset-x-[12%] [mask-image:linear-gradient(to_right,transparent,black_35%,black_65%,transparent)]" : "inset-x-0", think ? "via-cyan-200/25 animate-scan-fast" : "via-cyan-300/10 animate-scan")} />
      </div>

      {/* partículas subindo */}
      {!compact && MOTES.map((m, i) => (
        <span key={i} aria-hidden="true" className="pointer-events-none absolute bottom-[18%] rounded-full bg-cyan-200 animate-mote motion-reduce:hidden"
          style={{ left: `${m.left}%`, width: m.size, height: m.size, animationDelay: `${m.delay}s`, animationDuration: `${think ? m.dur / 2 : m.dur}s`, boxShadow: "0 0 6px rgb(103 232 249)" }} />
      ))}
    </div>
  );
}

/** Linha de status que acompanha o avatar: "Em repouso" ou "Pensando..." */
export function CortexStatus({ className }: { className?: string }) {
  const think = useCortexThinking();
  const { speaking } = useCortexVoice();
  return (
    <span className={cn("flex items-center gap-2", className)} role="status" aria-live="polite">
      <span className={cn("size-1.5 rounded-full", speaking ? "animate-ping-soft bg-violet-300 shadow-[0_0_10px_rgb(196_181_253)]" : think ? "animate-ping-soft bg-neon shadow-[0_0_10px_rgb(0_240_255)]" : "bg-emerald-400 shadow-[0_0_8px_rgb(52_211_153)]")} />
      {speaking ? "Falando" : think ? <span>Pensando<span className="animate-dots" /></span> : "Em repouso"}
    </span>
  );
}
