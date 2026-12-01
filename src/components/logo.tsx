"use client";

import { useId } from "react";
import { cn } from "@/lib/utils";

export function LogoMark({ size = 32, className }: { size?: number; className?: string }) {
  // id único por instância: com dois logos na página, um oculto (display:none), o gradiente compartilhado sumiria.
  const gid = `cx-logo-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" className={className}>
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#2563eb" />
          <stop offset="1" stopColor="#00f0ff" />
        </linearGradient>
      </defs>
      <circle cx="32" cy="32" r="29" fill="none" stroke={`url(#${gid})`} strokeWidth="2.5" />
      <circle cx="32" cy="32" r="19" fill="none" stroke={`url(#${gid})`} strokeWidth="1.5" opacity="0.5" strokeDasharray="3 4" />
      <path d="M40 22a13 13 0 1 0 0 20" fill="none" stroke={`url(#${gid})`} strokeWidth="4.5" strokeLinecap="round" />
      <circle cx="32" cy="32" r="3.5" fill="#00f0ff" />
    </svg>
  );
}

export function Logo({ compact = false, className }: { compact?: boolean; className?: string }) {
  return (
    <span className={cn("flex items-center gap-3", className)}>
      <LogoMark />
      {!compact && (
        <span className="leading-none">
          <span className="block text-lg font-bold tracking-[0.22em] text-white">CORTEX</span>
          <span className="block font-mono text-[10px] tracking-[0.4em] text-neon">AI</span>
        </span>
      )}
    </span>
  );
}
