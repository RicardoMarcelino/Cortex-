"use client";

import { useEffect, useState } from "react";

export function Clock({ timezone }: { timezone: string }) {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  if (!now) return <span className="inline-block h-6" />;
  const date = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "2-digit", month: "long", year: "numeric", timeZone: timezone }).format(now);
  const time = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: timezone }).format(now);
  return (
    <p className="flex flex-wrap items-baseline gap-x-3 text-sm text-slate-400">
      <span>{date.charAt(0).toUpperCase() + date.slice(1)}</span>
      <span className="tabular font-mono text-base text-neon-soft">{time}</span>
    </p>
  );
}
