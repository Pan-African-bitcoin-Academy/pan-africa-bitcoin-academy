'use client';

import { Coins, Gauge } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

const subsidyByEra = [
  { era: '2009', subsidy: 50 },
  { era: '2012', subsidy: 25 },
  { era: '2016', subsidy: 12.5 },
  { era: '2020', subsidy: 6.25 },
  { era: '2024', subsidy: 3.125 },
];

export interface BitcoinSupplyChartLabels {
  title: string;
  supplyTitle: string;
  subsidyTitle: string;
  issued: string;
  remaining: string;
  issuedShort: string;
  subsidy: string;
  loading: string;
  noData: string;
}

function formatBtc(value: number) {
  return `${value.toLocaleString('en-US', { maximumFractionDigits: 8 })} BTC`;
}

function formatTotalSupply(value: number) {
  return `${value.toLocaleString('en-US', { maximumFractionDigits: 4 })} BTC`;
}

export function BitcoinSupplyCharts({
  issuedBtc,
  remainingBtc,
  loading,
  labels,
}: {
  issuedBtc: number | null;
  remainingBtc: number | null;
  loading: boolean;
  labels: BitcoinSupplyChartLabels;
}) {
  const totalSupply = issuedBtc != null && remainingBtc != null
    ? issuedBtc + remainingBtc
    : null;
  const issuedPercent = totalSupply != null && totalSupply > 0 && issuedBtc != null
    ? (issuedBtc / totalSupply) * 100
    : null;

  return (
    <section aria-labelledby="market-supply-heading" className="space-y-3">
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-orange-100 bg-orange-50 text-[#f97602]">
          <Gauge className="h-5 w-5" aria-hidden="true" />
        </span>
        <h3 id="market-supply-heading" className="text-xl font-bold tracking-tight text-zinc-900 sm:text-2xl">
          {labels.title}
        </h3>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="min-w-0 rounded-3xl border border-zinc-200/80 border-t-2 border-t-orange-300 bg-gradient-to-br from-white to-orange-50/20 p-5 shadow-[0_8px_26px_rgba(15,23,42,0.05)] sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-50 text-[#f97602]">
                <Gauge className="h-4 w-4" aria-hidden="true" />
              </span>
              <h4 className="font-semibold tracking-tight text-zinc-900">{labels.supplyTitle}</h4>
            </div>
            {totalSupply != null && (
              <span className="text-right text-xs font-medium tabular-nums text-zinc-500">
                {formatTotalSupply(totalSupply)}
              </span>
            )}
          </div>
          {issuedBtc != null && remainingBtc != null && issuedPercent != null ? (
            <div className="mt-4 grid min-h-52 items-center gap-3 sm:grid-cols-[minmax(150px,0.9fr)_1.1fr]">
              <div className="relative mx-auto h-52 w-full max-w-[220px]">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={[
                        { name: labels.issued, value: issuedBtc },
                        { name: labels.remaining, value: remainingBtc },
                      ]}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius="70%"
                      outerRadius="88%"
                      startAngle={90}
                      endAngle={-270}
                      paddingAngle={1}
                      stroke="none"
                      isAnimationActive={false}
                      aria-label={labels.supplyTitle}
                    >
                      <Cell fill="#f97602" />
                      <Cell fill="#dbe1e8" />
                    </Pie>
                    <Tooltip
                      formatter={(value, name) => [
                        `${Number(value).toLocaleString('en-US', { maximumFractionDigits: 8 })} BTC`,
                        name,
                      ]}
                      contentStyle={{ borderRadius: 12, borderColor: '#e4e4e7', boxShadow: '0 8px 24px rgba(24,24,27,0.08)' }}
                    />
                  </PieChart>
                </ResponsiveContainer>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-base font-bold tracking-tight text-zinc-900 tabular-nums sm:text-lg">
                    {issuedPercent.toLocaleString('en-US', { maximumFractionDigits: 2 })}%
                  </span>
                  <span className="mt-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-zinc-400">
                    {labels.issuedShort}
                  </span>
                </div>
              </div>
              <div className="grid gap-2">
                {[
                  { label: labels.issued, value: issuedBtc, color: 'bg-orange-500' },
                  { label: labels.remaining, value: remainingBtc, color: 'bg-slate-300' },
                ].map((item) => (
                  <div key={item.label} className="rounded-2xl border border-zinc-200/70 bg-white/90 p-4 shadow-[0_3px_10px_rgba(15,23,42,0.025)]">
                    <div className="flex items-center gap-2 text-xs font-medium text-zinc-500">
                      <span className={`h-2.5 w-2.5 shrink-0 rounded-sm ${item.color}`} aria-hidden="true" />
                      {item.label}
                    </div>
                    <p className="mt-2 break-words text-sm font-bold tabular-nums text-zinc-900 sm:text-base">
                      {formatBtc(item.value)}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          ) : loading ? (
            <p className="py-16 text-center text-sm text-zinc-500" role="status">{labels.loading}</p>
          ) : <p className="py-16 text-center text-sm text-zinc-500">{labels.noData}</p>}
        </section>

        <section className="min-w-0 rounded-3xl border border-zinc-200/80 border-t-2 border-t-slate-300 bg-white p-5 shadow-[0_8px_26px_rgba(15,23,42,0.05)] sm:p-6">
          <div className="flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
              <Coins className="h-4 w-4" aria-hidden="true" />
            </span>
            <h4 className="font-semibold tracking-tight text-zinc-900">{labels.subsidyTitle}</h4>
          </div>
          <div className="mt-2 h-64 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={subsidyByEra} margin={{ top: 12, right: 12, left: 0, bottom: 4 }}>
                <CartesianGrid stroke="#e4e4e7" strokeDasharray="3 4" vertical={false} />
                <XAxis dataKey="era" tick={{ fontSize: 11, fill: '#71717a' }} tickLine={false} axisLine={false} tickMargin={10} />
                <YAxis tickFormatter={(value: number) => `${value} BTC`} tick={{ fontSize: 10, fill: '#71717a' }} tickLine={false} axisLine={false} width={48} />
                <Tooltip
                  formatter={(value) => [`${value} BTC`, labels.subsidy]}
                  cursor={{ fill: '#f4f4f5', opacity: 0.6 }}
                  contentStyle={{ borderRadius: 12, borderColor: '#e4e4e7', boxShadow: '0 8px 24px rgba(24,24,27,0.08)' }}
                />
                <Bar dataKey="subsidy" radius={[5, 5, 0, 0]} maxBarSize={56}>
                  {subsidyByEra.map((era) => (
                    <Cell key={era.era} fill={era.era === '2024' ? '#f97602' : '#94a3b8'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>
    </section>
  );
}
