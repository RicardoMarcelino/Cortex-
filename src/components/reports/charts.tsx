"use client";

import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const fmt = (v: unknown) => brl(Number(v ?? 0));
const short = (v: number) => (Math.abs(v) >= 1000 ? `${(v / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}k` : String(Math.round(v)));
const anim = (begin: number) => ({ isAnimationActive: true, animationBegin: begin, animationDuration: 1000, animationEasing: "ease-out" as const });
const axis = { stroke: "#64748b", fontSize: 11, tickLine: false, axisLine: false } as const;
const tip = { contentStyle: { background: "var(--color-abyss)", border: "1px solid var(--color-line)", borderRadius: 12, fontSize: 12 }, labelStyle: { color: "var(--color-slate-200)" } } as const;

/** Gasto acumulado no mês, dia a dia. */
export function CumulativeChart({ data }: { data: { day: string; expense: number; cumulative: number }[] }) {
  return (
    <div className="chart-shine h-56 rounded-xl" role="img" aria-label="Gasto acumulado no mês, dia a dia">
      <ResponsiveContainer>
        <AreaChart data={data} margin={{ left: -10, right: 8, top: 8 }}>
          <defs><linearGradient id="r-cum" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--color-neon)" stopOpacity="0.45" /><stop offset="1" stopColor="var(--color-neon)" stopOpacity="0" /></linearGradient></defs>
          <CartesianGrid stroke="rgba(148,163,184,.08)" vertical={false} />
          <XAxis dataKey="day" {...axis} interval="preserveStartEnd" minTickGap={18} /><YAxis {...axis} tickFormatter={short} />
          <Tooltip {...tip} formatter={fmt} labelFormatter={(d) => `Dia ${d}`} />
          <Area dataKey="cumulative" name="Acumulado" stroke="var(--color-neon)" strokeWidth={2} fill="url(#r-cum)" {...anim(0)} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Gastos por categoria, em barras deitadas (cores das suas categorias). */
export function CategoryBars({ data }: { data: { name: string; color: string; amount: number; share: number }[] }) {
  const rows = data.slice(0, 8);
  return (
    <div className="chart-shine rounded-xl" style={{ height: Math.max(120, rows.length * 34 + 20) }} role="img" aria-label="Gastos por categoria">
      <ResponsiveContainer>
        <BarChart data={rows} layout="vertical" margin={{ left: 4, right: 16, top: 4, bottom: 4 }}>
          <XAxis type="number" hide /><YAxis type="category" dataKey="name" width={110} {...axis} />
          <Tooltip {...tip} formatter={fmt} cursor={{ fill: "rgba(0,240,255,.05)" }} />
          <Bar dataKey="amount" name="Gasto" radius={[0, 6, 6, 0]} maxBarSize={20} {...anim(100)}>
            {rows.map((r) => <Cell key={r.name} fill={r.color} />)}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
