"use client";

import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis, ComposedChart } from "recharts";

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const fmt = (v: unknown) => brl(Number(v ?? 0));
const short = (v: number) => Math.abs(v) >= 1000 ? `${(v / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}k` : String(Math.round(v));
const mon = (ym: string) => new Intl.DateTimeFormat("pt-BR", { month: "short", timeZone: "UTC" }).format(new Date(`${ym}-15T12:00:00Z`)).replace(".", "");

/** Entrada animada: barras sobem, linhas se desenham e a rosca gira ao aparecer. */
const anim = (begin: number, duration = 1100) => ({ isAnimationActive: true, animationBegin: begin, animationDuration: duration, animationEasing: "ease-out" as const });

const axis = { stroke: "#64748b", fontSize: 11, tickLine: false, axisLine: false } as const;
const tip = { contentStyle: { background: "var(--color-abyss)", border: "1px solid var(--color-line)", borderRadius: 12, fontSize: 12 }, labelStyle: { color: "var(--color-slate-200)" } } as const;

export function MonthsChart({ data }: { data: { ym: string; income: number; expense: number; margin: number }[] }) {
  return (
    <div className="chart-shine h-64 rounded-xl" role="img" aria-label="Receitas, despesas e resultado por mês">
      <ResponsiveContainer>
        <ComposedChart data={data.map((d) => ({ ...d, mes: mon(d.ym) }))} margin={{ left: -10, right: 8, top: 8 }}>
          <defs>
            <linearGradient id="g-in" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#6ee7b7" /><stop offset="1" stopColor="#059669" stopOpacity="0.7" /></linearGradient>
            <linearGradient id="g-out" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fda4af" /><stop offset="1" stopColor="#e11d48" stopOpacity="0.7" /></linearGradient>
          </defs>
          <CartesianGrid stroke="rgba(148,163,184,.08)" vertical={false} />
          <XAxis dataKey="mes" {...axis} /><YAxis {...axis} tickFormatter={short} />
          <Tooltip {...tip} formatter={fmt} cursor={{ fill: "rgba(0,240,255,.05)" }} />
          <Legend wrapperStyle={{ fontSize: 12 }} formatter={(v) => <span style={{ color: "var(--color-slate-300)" }}>{v}</span>} />
          <Bar dataKey="income" name="Receitas" fill="url(#g-in)" radius={[6, 6, 0, 0]} maxBarSize={28} {...anim(0)} />
          <Bar dataKey="expense" name="Despesas" fill="url(#g-out)" radius={[6, 6, 0, 0]} maxBarSize={28} {...anim(150)} />
          <Line dataKey="margin" name="Resultado" stroke="var(--color-neon)" strokeWidth={2} dot={{ r: 3, fill: "var(--color-neon)" }} activeDot={{ r: 6, fill: "var(--color-neon)", stroke: "var(--color-void)" }} style={{ filter: "drop-shadow(0 0 6px rgb(0 240 255 / 0.8))" }} {...anim(450)} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

export function ScopeChart({ data }: { data: { ym: string; personal: number; business: number }[] }) {
  return (
    <div className="chart-shine h-56 rounded-xl" role="img" aria-label="Despesas pessoais e empresariais por mês">
      <ResponsiveContainer>
        <BarChart data={data.map((d) => ({ ...d, mes: mon(d.ym) }))} margin={{ left: -10, right: 8, top: 8 }}>
          <CartesianGrid stroke="rgba(148,163,184,.08)" vertical={false} />
          <XAxis dataKey="mes" {...axis} /><YAxis {...axis} tickFormatter={short} />
          <Tooltip {...tip} formatter={fmt} cursor={{ fill: "rgba(0,240,255,.05)" }} />
          <Legend wrapperStyle={{ fontSize: 12 }} formatter={(v) => <span style={{ color: "var(--color-slate-300)" }}>{v}</span>} />
          <Bar dataKey="personal" name="Pessoal" stackId="s" fill="#38bdf8" maxBarSize={32} {...anim(0)} />
          <Bar dataKey="business" name="Empresarial" stackId="s" fill="#a78bfa" radius={[6, 6, 0, 0]} maxBarSize={32} {...anim(200)} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function CategoryPie({ data }: { data: { name: string; color: string; current: number }[] }) {
  const rows = data.filter((d) => d.current > 0);
  return (
    <div className="chart-shine h-56 rounded-xl" role="img" aria-label="Despesas do mês por categoria">
      <ResponsiveContainer>
        <PieChart>
          <Pie data={rows} dataKey="current" nameKey="name" innerRadius="55%" outerRadius="85%" paddingAngle={2} stroke="none" {...anim(0, 1400)} style={{ filter: "drop-shadow(0 0 8px rgb(0 240 255 / 0.25))" }}>
            {rows.map((r) => <Cell key={r.name} fill={r.color} />)}
          </Pie>
          <Tooltip {...tip} formatter={fmt} />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}

export function ProjectionChart({ data }: { data: { ym: string; balance: number }[] }) {
  return (
    <div className="chart-shine h-56 rounded-xl" role="img" aria-label="Saldo projetado mês a mês">
      <ResponsiveContainer>
        <LineChart data={data.map((d) => ({ ...d, mes: mon(d.ym) }))} margin={{ left: -10, right: 8, top: 8 }}>
          <CartesianGrid stroke="rgba(148,163,184,.08)" vertical={false} />
          <XAxis dataKey="mes" {...axis} /><YAxis {...axis} tickFormatter={short} />
          <Tooltip {...tip} formatter={fmt} />
          <Line dataKey="balance" name="Saldo projetado" stroke="var(--color-neon)" strokeWidth={2} strokeDasharray="5 4" dot={{ r: 3, fill: "var(--color-neon)" }} style={{ filter: "drop-shadow(0 0 6px rgb(0 240 255 / 0.7))" }} {...anim(0, 1600)} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export function NetWorthChart({ data }: { data: { ym: string; netWorth: number }[] }) {
  return (
    <div className="chart-shine h-48 rounded-xl" role="img" aria-label="Evolução do patrimônio líquido">
      <ResponsiveContainer>
        <LineChart data={data.map((d) => ({ ...d, mes: mon(d.ym) }))} margin={{ left: -10, right: 8, top: 8 }}>
          <CartesianGrid stroke="rgba(148,163,184,.08)" vertical={false} />
          <XAxis dataKey="mes" {...axis} /><YAxis {...axis} tickFormatter={short} />
          <Tooltip {...tip} formatter={fmt} />
          <Line dataKey="netWorth" name="Patrimônio líquido" stroke="#34d399" strokeWidth={2} dot={{ r: 3, fill: "#34d399" }} style={{ filter: "drop-shadow(0 0 6px rgb(52 211 153 / 0.7))" }} {...anim(0, 1600)} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
