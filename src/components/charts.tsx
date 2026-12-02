"use client";

import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from "recharts";

const money = (value: number) =>
  new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    maximumFractionDigits: 0
  }).format(value / 100);
const axisTick = { fill: "var(--muted)", fontSize: 11 };
const tooltipStyle = {
  background: "var(--surface)",
  border: "1px solid var(--line)",
  borderRadius: 12,
  color: "var(--text)"
};

export function CategoryChart({
  data
}: {
  data: Array<{ name: string; value: number; color: string }>;
}) {
  if (!data.length)
    return <div className="chart-empty">Sem despesas categorizadas neste período.</div>;
  return (
    <ResponsiveContainer width="100%" height={260}>
      <BarChart data={data} layout="vertical" margin={{ left: 8, right: 12 }}>
        <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="var(--line)" />
        <XAxis
          type="number"
          tickFormatter={money}
          axisLine={false}
          tickLine={false}
          tick={axisTick}
        />
        <YAxis
          type="category"
          dataKey="name"
          width={95}
          axisLine={false}
          tickLine={false}
          tick={axisTick}
        />
        <Tooltip
          formatter={(value) => money(Number(value))}
          cursor={{ fill: "var(--surface-subtle)" }}
          contentStyle={tooltipStyle}
        />
        <Bar dataKey="value" barSize={18} radius={[0, 6, 6, 0]}>
          {data.map((entry) => (
            <Cell key={entry.name} fill={entry.color} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

export function CashflowChart({
  data
}: {
  data: Array<{ month: string; income: number; expenses: number }>;
}) {
  return (
    <ResponsiveContainer width="100%" height={280}>
      <BarChart data={data} margin={{ left: 4, right: 12 }}>
        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--line)" />
        <XAxis dataKey="month" axisLine={false} tickLine={false} tick={axisTick} />
        <YAxis tickFormatter={money} axisLine={false} tickLine={false} tick={axisTick} width={72} />
        <Tooltip formatter={(value) => money(Number(value))} contentStyle={tooltipStyle} />
        <Legend />
        <Bar name="Receitas" dataKey="income" fill="#1f9d73" radius={[5, 5, 0, 0]} />
        <Bar name="Despesas" dataKey="expenses" fill="#df6b57" radius={[5, 5, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function BalanceChart({ data }: { data: Array<{ label: string; value: number }> }) {
  return (
    <ResponsiveContainer width="100%" height={260}>
      <AreaChart data={data} margin={{ left: 4, right: 12 }}>
        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--line)" />
        <XAxis dataKey="label" axisLine={false} tickLine={false} tick={axisTick} />
        <YAxis tickFormatter={money} axisLine={false} tickLine={false} tick={axisTick} width={72} />
        <Tooltip formatter={(value) => money(Number(value))} contentStyle={tooltipStyle} />
        <Area
          type="monotone"
          dataKey="value"
          stroke="var(--accent)"
          fill="color-mix(in srgb, var(--accent) 16%, transparent)"
          strokeWidth={2.5}
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}
