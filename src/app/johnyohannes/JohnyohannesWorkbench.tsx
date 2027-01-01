"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type {
  BiasChangeEntry,
  BiasDirection,
  BiasHistoryEntry,
  Candle,
  DataQualityReport,
  DealingRange,
  DirectionalBiasResult,
  InstitutionalNarrative,
  LiquidityPool,
  LiquiditySweep,
  MacroSnapshot,
  MarketQuote,
  SessionAnalysis,
  TimeframeAnalysis,
  ValidationMetrics,
} from "@/lib/johnyohannes/types";

interface AnalysisResponse {
  status: "LIVE" | "DATA_UNAVAILABLE";
  provider?: string;
  error?: string;
  quote?: MarketQuote;
  quality?: DataQualityReport;
  bias?: DirectionalBiasResult;
  narrative?: InstitutionalNarrative;
  timeframes?: TimeframeAnalysis[];
  liquidity?: {
    pools: LiquidityPool[];
    sweeps: LiquiditySweep[];
    nearestBsl: LiquidityPool | null;
    nearestSsl: LiquidityPool | null;
  };
  primaryDealingRange?: DealingRange | null;
  sessions?: SessionAnalysis;
  macro?: MacroSnapshot;
  chartCandles?: {
    "1H": Candle[];
    "15M": Candle[];
  };
}

interface HistoryResponse {
  reports: BiasHistoryEntry[];
  changes: BiasChangeEntry[];
  metrics: ValidationMetrics;
  dbAvailable: boolean;
}

function biasBadgeClass(bias: BiasDirection) {
  if (bias === "BULLISH") {
    return "border-emerald-400/30 bg-emerald-400/15 text-emerald-200";
  }
  if (bias === "BEARISH") {
    return "border-rose-400/30 bg-rose-400/15 text-rose-200";
  }
  return "border-amber-300/30 bg-amber-300/15 text-amber-200";
}

function fmtPrice(value: number | null | undefined, digits = 2) {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return value.toLocaleString(undefined, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export function JohnyohannesWorkbench() {
  const [analysis, setAnalysis] = useState<AnalysisResponse | null>(null);
  const [history, setHistory] = useState<HistoryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [copyStatus, setCopyStatus] = useState("");
  const [activeTab, setActiveTab] = useState<"DASHBOARD" | "NARRATIVE" | "REPORT" | "HISTORY">("DASHBOARD");
  const [chartTf, setChartTf] = useState<"1H" | "15M">("1H");

  const [liveQuote, setLiveQuote] = useState<MarketQuote | null>(null);
  const [liveQuoteProvider, setLiveQuoteProvider] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    try {
      const [analysisRes, historyRes] = await Promise.all([
        fetch("/api/johnyohannes/analysis", { cache: "no-store" }),
        fetch("/api/johnyohannes/history", { cache: "no-store" }),
      ]);
      const analysisJson = (await analysisRes.json()) as AnalysisResponse;
      setAnalysis(analysisJson);
      const spotRef = analysisJson.quality?.spotReference;
      if (spotRef?.quote) {
        setLiveQuote(spotRef.quote);
        setLiveQuoteProvider(spotRef.provider);
      } else if (analysisJson.quote) {
        setLiveQuote((prev) => (prev?.isRealtime ? prev : analysisJson.quote!));
        if (analysisJson.quality?.provider) {
          setLiveQuoteProvider((prev) => prev ?? analysisJson.quality!.provider);
        }
      }
      if (historyRes.ok) {
        const historyJson = (await historyRes.json()) as HistoryResponse;
        setHistory(historyJson);
      }
    } catch {
      setAnalysis({
        status: "DATA_UNAVAILABLE",
        error: "Failed to reach /api/johnyohannes/analysis.",
      });
    } finally {
      setLoading(false);
    }
  }, []);

  const loadQuoteOnly = useCallback(async () => {
    try {
      const res = await fetch("/api/johnyohannes/quote", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { status?: string; provider?: string; quote?: MarketQuote };
      if (data.status === "LIVE" && data.quote) {
        setLiveQuote(data.quote);
        if (data.provider) setLiveQuoteProvider(data.provider);
      }
    } catch {
      // Keep last known quote
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!autoRefresh) return;
    const quoteTimer = setInterval(() => {
      void loadQuoteOnly();
    }, 3_000);
    const analysisTimer = setInterval(() => {
      void loadAll();
    }, 30_000);
    return () => {
      clearInterval(quoteTimer);
      clearInterval(analysisTimer);
    };
  }, [autoRefresh, loadAll, loadQuoteOnly]);

  const copyReport = async () => {
    if (!analysis?.bias?.formattedReport) return;
    try {
      await navigator.clipboard.writeText(analysis.bias.formattedReport);
      setCopyStatus("Daily Bias Report copied.");
    } catch {
      setCopyStatus("Clipboard permission denied.");
    }
  };

  const bias = analysis?.bias;
  const analysisQuote = analysis?.quote;
  const quality = analysis?.quality;
  const spotQuote = liveQuote ?? quality?.spotReference?.quote ?? analysisQuote;
  const quote = spotQuote;
  const quoteIsRealtime = quote?.isRealtime ?? quality?.isRealtime ?? false;
  const quoteProviderLabel = liveQuoteProvider ?? quality?.spotReference?.provider ?? quality?.provider ?? "";
  const macro = analysis?.macro;
  const sessions = analysis?.sessions;
  const dealingRange = analysis?.primaryDealingRange;

  return (
    <div className="min-h-screen bg-[#080c12] px-4 py-8 text-slate-100 sm:px-6 lg:py-10">
      <div className="mx-auto max-w-7xl space-y-6">
        {/* Header & Controls */}
        <header className="rounded-3xl border border-amber-300/15 bg-[radial-gradient(ellipse_at_top_right,_rgba(245,158,11,0.14),_transparent_45%),linear-gradient(135deg,_#141b25,_#0d121a)] p-6 sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.24em] text-amber-200/80">
                Institutional Market Intelligence · Non-Execution
              </p>
              <h1 className="mt-2 text-3xl font-bold tracking-tight text-white sm:text-4xl">
                GOLD (XAUUSD) · ICT Bias System
              </h1>
              <p className="mt-1 text-sm text-slate-300">
                Multi-timeframe market structure, liquidity engineering, PD arrays, sessions (EAT UTC+3) & macro alignment
              </p>
            </div>

            <div className="flex flex-col items-end gap-3">
              {/* Top-Right Live Gold Price Ticker */}
              <div className="flex items-center gap-3 rounded-2xl border border-amber-300/25 bg-[#0b111b]/90 px-4 py-2.5 shadow-lg shadow-black/20">
                <span
                  className={`h-2.5 w-2.5 rounded-full ${
                    quote
                      ? quoteIsRealtime
                        ? "animate-pulse bg-emerald-400"
                        : "bg-amber-300"
                      : loading
                        ? "animate-pulse bg-slate-400"
                        : "bg-rose-400"
                  }`}
                />
                <div>
                  <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    <span>GOLD {quoteProviderLabel.includes("GC=F") && !quoteProviderLabel.includes("Swissquote") ? "(GC=F)" : "(XAUUSD)"}</span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] ${
                        quote
                          ? quoteIsRealtime
                            ? "bg-emerald-400/15 text-emerald-300"
                            : "bg-amber-300/15 text-amber-200"
                          : "bg-rose-400/15 text-rose-300"
                      }`}
                    >
                      {quote ? (quoteIsRealtime ? "LIVE · 3s" : "DELAYED") : loading ? "LOADING" : "UNAVAILABLE"}
                    </span>
                  </div>
                  <div className="mt-0.5 flex items-baseline gap-2.5">
                    <span className="text-2xl font-extrabold tabular-nums text-white sm:text-3xl">
                      {quote ? `$${fmtPrice(quote.mid)}` : loading ? "…" : "—"}
                    </span>
                    {quote && quote.spread > 0 && (
                      <span className="text-[11px] tabular-nums text-slate-400">
                        B ${fmtPrice(quote.bid)} / A ${fmtPrice(quote.ask)}
                      </span>
                    )}
                  </div>
                  {quality?.spotReference && analysisQuote && (
                    <p className="mt-0.5 text-[10px] tabular-nums text-slate-400">
                      ICT Feed (GC=F): ${fmtPrice(analysisQuote.mid)} · Basis: {quality.spotReference.basisVsAnalysisFeed >= 0 ? "+" : ""}${fmtPrice(quality.spotReference.basisVsAnalysisFeed)}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setAutoRefresh((v) => !v)}
                  className={`rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
                    autoRefresh
                      ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-200"
                      : "border-white/10 bg-slate-900/70 text-slate-300"
                  }`}
                >
                  Auto-Refresh (3s/30s): {autoRefresh ? "ON" : "OFF"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLoading(true);
                    void loadAll();
                  }}
                  className="rounded-xl border border-amber-300/30 bg-amber-300/15 px-3.5 py-2 text-xs font-semibold text-amber-100 transition hover:bg-amber-300/25"
                >
                  {loading ? "Analyzing…" : "Refresh Now"}
                </button>
                {bias && (
                  <button
                    type="button"
                    onClick={copyReport}
                    className="rounded-xl bg-amber-300 px-3.5 py-2 text-xs font-bold text-slate-950 transition hover:bg-amber-200"
                  >
                    Copy Daily Report
                  </button>
                )}
              </div>
            </div>
          </div>

          {copyStatus && <p className="mt-3 text-xs text-amber-200">{copyStatus}</p>}

          {/* Navigation Tabs */}
          <div className="mt-6 flex flex-wrap gap-2 border-t border-white/10 pt-4">
            {(["DASHBOARD", "NARRATIVE", "REPORT", "HISTORY"] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setActiveTab(tab)}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                  activeTab === tab
                    ? "bg-white/15 text-white"
                    : "text-slate-400 hover:bg-white/5 hover:text-slate-200"
                }`}
              >
                {tab === "DASHBOARD"
                  ? "Live Intelligence Dashboard"
                  : tab === "NARRATIVE"
                    ? "Institutional Narrative"
                    : tab === "REPORT"
                      ? "Structured Daily Report"
                      : "Bias History & Validation"}
              </button>
            ))}
          </div>
        </header>

        {/* DATA UNAVAILABLE Banner */}
        {!loading && analysis?.status === "DATA_UNAVAILABLE" && (
          <section className="rounded-2xl border border-rose-400/30 bg-rose-950/30 p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-rose-200">DATA UNAVAILABLE — Live XAUUSD Feed Not Connected</h2>
              <span className="rounded-full border border-rose-400/30 bg-rose-400/10 px-3 py-1 text-xs font-semibold text-rose-200">
                No Fake Prices Generated
              </span>
            </div>
            <p className="mt-2 text-sm text-rose-100/90">{analysis.error}</p>
            <p className="mt-3 text-xs text-slate-300">
              Required environment variables for live XAUUSD candles & quotes: <code className="rounded bg-black/40 px-1.5 py-0.5">OANDA_API_TOKEN</code>,{" "}
              <code className="rounded bg-black/40 px-1.5 py-0.5">OANDA_ACCOUNT_ID</code>,{" "}
              <code className="rounded bg-black/40 px-1.5 py-0.5">OANDA_ENVIRONMENT</code> (<code className="rounded bg-black/40 px-1 px-1">practice</code> or <code className="rounded bg-black/40 px-1">live</code>).
              Optional macro keys: <code className="rounded bg-black/40 px-1.5 py-0.5">TWELVEDATA_API_KEY</code> (DXY),{" "}
              <code className="rounded bg-black/40 px-1.5 py-0.5">FRED_API_KEY</code> (US 2Y/10Y/TIPS),{" "}
              <code className="rounded bg-black/40 px-1.5 py-0.5">FINNHUB_API_KEY</code> (Economic Calendar & News).
            </p>
          </section>
        )}

        {activeTab === "DASHBOARD" && (
          <>
            {/* A. Main Directional Indicator */}
            {bias && quote && quality && (
              <section className="grid gap-4 lg:grid-cols-4">
                <div className="rounded-2xl border border-white/10 bg-[#111821]/90 p-5 lg:col-span-2">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-xs uppercase tracking-widest text-slate-400">
                        Analysis Price ({quality.provider.includes("GC=F") ? "GC=F Futures" : "XAUUSD"})
                      </p>
                      <p className="mt-1 text-4xl font-bold tabular-nums text-white">
                        ${fmtPrice(bias.currentPrice)}
                      </p>
                      <p className="mt-1 text-xs text-slate-400 tabular-nums">
                        {quality.spotReference
                          ? `Spot XAU/USD: $${fmtPrice(quote.mid)} · Basis: ${quality.spotReference.basisVsAnalysisFeed >= 0 ? "+" : ""}$${fmtPrice(quality.spotReference.basisVsAnalysisFeed)}`
                          : `Bid: $${fmtPrice(quote.bid)} · Ask: $${fmtPrice(quote.ask)} · Spread: ${fmtPrice(quote.spread)}`}
                      </p>
                    </div>
                    <div className="text-right">
                      <span
                        className={`inline-block rounded-xl border px-4 py-2 text-lg font-extrabold tracking-wide ${biasBadgeClass(bias.primaryBias)}`}
                      >
                        {bias.primaryBias}
                      </span>
                      <p className="mt-2 text-xs text-slate-300">
                        Confidence: <strong className="text-white">{bias.confidence}</strong>
                      </p>
                    </div>
                  </div>
                  <div className="mt-4 flex flex-wrap gap-3 border-t border-white/10 pt-3 text-xs text-slate-400">
                    <span>Provider: <strong className="text-slate-200">{quality.provider}</strong></span>
                    <span>Feed: <strong className={quality.isRealtime ? "text-emerald-300" : "text-amber-300"}>{quality.isRealtime ? "Real-time" : "Delayed / Market Closed"}</strong></span>
                    <span>Updated: <strong className="text-slate-200">{bias.timestampEat}</strong></span>
                  </div>
                  {quality.warnings.length > 0 && (
                    <div className="mt-3 rounded-lg border border-amber-300/20 bg-amber-300/10 px-3 py-2 text-xs text-amber-200">
                      {quality.warnings.join(" ")}
                    </div>
                  )}
                  {bias.decisionMatrix && (
                    <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4 text-[11px]">
                      <div className="rounded-lg bg-[#0b111b] p-2"><span className="text-slate-400 block">1. Directional Bias</span><strong className="text-white">{bias.decisionMatrix.directionalBias}</strong></div>
                      <div className="rounded-lg bg-[#0b111b] p-2"><span className="text-slate-400 block">2. Condition</span><strong className="text-sky-200">{bias.decisionMatrix.marketCondition}</strong></div>
                      <div className="rounded-lg bg-[#0b111b] p-2"><span className="text-slate-400 block">3. Setup Readiness</span><strong className="text-amber-200">{bias.decisionMatrix.setupReadiness.replace(/_/g, " ")}</strong></div>
                      <div className="rounded-lg bg-[#0b111b] p-2"><span className="text-slate-400 block">4. Confirmation</span><strong className="text-emerald-200">{bias.decisionMatrix.confirmationStatus}</strong></div>
                    </div>
                  )}
                  {bias.regime && (
                    <div className="mt-2 rounded-lg border border-white/10 bg-[#0b111b] px-3 py-2 text-xs text-slate-300">
                      <strong className="text-white">Regime: {bias.regime.regime.replace(/_/g, " ")}</strong> · {bias.regime.summary}
                    </div>
                  )}
                  {bias.setupTracker && (
                    <div className="mt-2 rounded-lg border border-white/10 bg-[#0b111b] px-3 py-2 text-[11px]">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-slate-300">
                        <strong className="text-white">Setup Tracker (Prep vs Live Execution)</strong>
                        <span className="text-amber-200">
                          Prep {bias.setupTracker.preparationCount}/{bias.setupTracker.preparationTotal} · Exec {bias.setupTracker.executionCount}/{bias.setupTracker.executionTotal}
                        </span>
                      </div>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {[
                          ["Sweep", bias.setupTracker.liquiditySwept],
                          ["FVG", bias.setupTracker.fvgFormed],
                          ["Retraced", bias.setupTracker.retracementCompleted],
                          ["Target", bias.setupTracker.targetLiquidityIdentified],
                          ["Invalidation", bias.setupTracker.invalidationDefined],
                        ].map(([label, ok]) => (
                          <span
                            key={String(label)}
                            className={`rounded px-1.5 py-0.5 ${ok ? "bg-sky-400/15 text-sky-300" : "bg-white/5 text-slate-500"}`}
                          >
                            {ok ? "✓" : "○"} {label}
                          </span>
                        ))}
                        {[
                          ["LTF Disp", bias.setupTracker.displacementConfirmed],
                          ["LTF MSS", bias.setupTracker.mssConfirmed],
                          ["Live Feed", bias.setupTracker.liveFeedActive],
                        ].map(([label, ok]) => (
                          <span
                            key={String(label)}
                            className={`rounded px-1.5 py-0.5 font-semibold ${ok ? "bg-emerald-400/15 text-emerald-300" : "bg-amber-400/10 text-amber-300"}`}
                          >
                            {ok ? "✓" : "⏳"} {label}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                  {bias.consistencyReport && (bias.consistencyReport.ictConsistencyWarnings.length > 0 || bias.consistencyReport.dataIntegrityWarnings.length > 0) && (
                    <div className="mt-2 rounded-lg border border-sky-400/20 bg-sky-950/20 px-3 py-2 text-[11px] text-sky-200 space-y-1">
                      <strong className="block text-sky-100">
                        Consistency & Data Integrity Check ({bias.consistencyReport.isReliableForLiveConfirmation ? "Live Confirmed" : "Stale / Pending"})
                      </strong>
                      {bias.consistencyReport.ictConsistencyWarnings.slice(0, 2).map((w, i) => (
                        <p key={`ict-${i}`}>• {w}</p>
                      ))}
                      {bias.consistencyReport.dataIntegrityWarnings.slice(0, 2).map((w, i) => (
                        <p key={`data-${i}`}>• {w}</p>
                      ))}
                    </div>
                  )}
                </div>

                {/* Next Likely Price Destination */}
                <div className="rounded-2xl border border-white/10 bg-[#111821]/90 p-5">
                  <p className="text-xs font-semibold uppercase tracking-widest text-amber-200/80">
                    Next Draw on Liquidity
                  </p>
                  <p className="mt-2 text-2xl font-bold tabular-nums text-white">
                    {bias.drawOnLiquidity.targetPrice ? `$${fmtPrice(bias.drawOnLiquidity.targetPrice)}` : "Balanced / Neutral"}
                  </p>
                  <p className="mt-1 text-xs text-slate-300">{bias.drawOnLiquidity.targetLabel}</p>
                  <p className="mt-3 text-xs text-slate-400">
                    Direction: <strong className="text-slate-200">{bias.drawOnLiquidity.direction}</strong> · Action:{" "}
                    <strong className="text-amber-200">{bias.tradingCondition.replace(/_/g, " ")}</strong>
                  </p>
                  {bias.invalidationLevel && (
                    <p className="mt-2 text-xs text-rose-300">
                      Invalidation: ${fmtPrice(bias.invalidationLevel)}
                    </p>
                  )}
                </div>

                {/* Dealing Range & Equilibrium */}
                <div className="rounded-2xl border border-white/10 bg-[#111821]/90 p-5">
                  <p className="text-xs font-semibold uppercase tracking-widest text-sky-200/80">
                    Dealing Range ({dealingRange?.timeframe ?? "1D"})
                  </p>
                  {dealingRange ? (
                    <>
                      <p className="mt-2 text-2xl font-bold text-white">{dealingRange.zone}</p>
                      <p className="mt-1 text-xs text-slate-300 tabular-nums">
                        Equilibrium (50%): <strong>${fmtPrice(dealingRange.equilibrium)}</strong>
                      </p>
                      <p className="mt-1 text-xs text-slate-400 tabular-nums">
                        Range: ${fmtPrice(dealingRange.rangeLow)} – ${fmtPrice(dealingRange.rangeHigh)} ({dealingRange.percentInRange}%)
                      </p>
                      <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-800">
                        <div
                          className="h-full bg-amber-300"
                          style={{ width: `${Math.min(100, Math.max(0, dealingRange.percentInRange))}%` }}
                        />
                      </div>
                    </>
                  ) : (
                    <p className="mt-2 text-xs text-slate-400">Dealing range unavailable.</p>
                  )}
                </div>
              </section>
            )}

            {/* F. Directional Explanation & G. Scenarios */}
            {bias && (
              <section className="grid gap-4 lg:grid-cols-3">
                <div className="rounded-2xl border border-white/10 bg-[#111821]/90 p-5">
                  <h2 className="text-sm font-bold uppercase tracking-wider text-amber-200">
                    Why Gold is {bias.primaryBias}
                  </h2>
                  <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-slate-200">
                    {bias.topReasons.length > 0 ? (
                      bias.topReasons.map((r, i) => <li key={i}>{r}</li>)
                    ) : (
                      <li>Insufficient aligned evidence; keeping bias neutral.</li>
                    )}
                  </ul>
                  {bias.conflicts.length > 0 && (
                    <div className="mt-4 rounded-xl border border-amber-300/20 bg-amber-300/5 p-3 text-xs text-amber-200">
                      <strong>Conflicts:</strong> {bias.conflicts.join(" ")}
                    </div>
                  )}
                </div>

                <div className="rounded-2xl border border-emerald-400/20 bg-emerald-950/15 p-5">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-bold uppercase tracking-wider text-emerald-300">
                      Bullish Scenario
                    </h2>
                    <span className="text-xs text-emerald-200">{bias.bullishScenario.confidence}</span>
                  </div>
                  <dl className="mt-3 space-y-2 text-xs text-slate-300">
                    <div><dt className="text-slate-400">Liquidity Swept:</dt><dd>{bias.bullishScenario.liquiditySwept}</dd></div>
                    <div><dt className="text-slate-400">Key PD Array:</dt><dd>{bias.bullishScenario.keyPdArray}</dd></div>
                    <div><dt className="text-slate-400">Confirmation:</dt><dd>{bias.bullishScenario.confirmationCondition}</dd></div>
                    <div><dt className="text-slate-400">Target:</dt><dd className="text-emerald-200 font-semibold">{bias.bullishScenario.nextLiquidityTarget ? `$${fmtPrice(bias.bullishScenario.nextLiquidityTarget)} (${bias.bullishScenario.targetLabel})` : bias.bullishScenario.targetLabel}</dd></div>
                    <div><dt className="text-slate-400">Invalidation:</dt><dd className="text-rose-300">{bias.bullishScenario.invalidationCondition}</dd></div>
                  </dl>
                </div>

                <div className="rounded-2xl border border-rose-400/20 bg-rose-950/15 p-5">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-bold uppercase tracking-wider text-rose-300">
                      Bearish Scenario
                    </h2>
                    <span className="text-xs text-rose-200">{bias.bearishScenario.confidence}</span>
                  </div>
                  <dl className="mt-3 space-y-2 text-xs text-slate-300">
                    <div><dt className="text-slate-400">Liquidity Swept:</dt><dd>{bias.bearishScenario.liquiditySwept}</dd></div>
                    <div><dt className="text-slate-400">Key PD Array:</dt><dd>{bias.bearishScenario.keyPdArray}</dd></div>
                    <div><dt className="text-slate-400">Confirmation:</dt><dd>{bias.bearishScenario.confirmationCondition}</dd></div>
                    <div><dt className="text-slate-400">Target:</dt><dd className="text-rose-200 font-semibold">{bias.bearishScenario.nextLiquidityTarget ? `$${fmtPrice(bias.bearishScenario.nextLiquidityTarget)} (${bias.bearishScenario.targetLabel})` : bias.bearishScenario.targetLabel}</dd></div>
                    <div><dt className="text-slate-400">Invalidation:</dt><dd className="text-emerald-300">{bias.bearishScenario.invalidationCondition}</dd></div>
                  </dl>
                </div>
              </section>
            )}

            {/* Visual ICT Price & Key Levels Chart */}
            {analysis?.chartCandles && analysis.chartCandles[chartTf]?.length > 0 && (
              <section className="rounded-2xl border border-white/10 bg-[#111821]/90 p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-bold uppercase tracking-wider text-white">
                      Price Structure & ICT Levels ({chartTf})
                    </h2>
                    <p className="text-xs text-slate-400">
                      Unified analysis feed with Equilibrium, Nearest BSL (green), and Nearest SSL (red)
                    </p>
                  </div>
                  <div className="flex gap-1.5">
                    {(["1H", "15M"] as const).map((tf) => (
                      <button
                        key={tf}
                        type="button"
                        onClick={() => setChartTf(tf)}
                        className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                          chartTf === tf
                            ? "bg-amber-300 text-slate-950"
                            : "bg-white/5 text-slate-300 hover:bg-white/10"
                        }`}
                      >
                        {tf}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="mt-4 h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart
                      data={analysis.chartCandles[chartTf].map((c) => ({
                        time: c.time.slice(5, 16).replace("T", " "),
                        close: c.close,
                      }))}
                    >
                      <defs>
                        <linearGradient id="goldFill" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#fcd34d" stopOpacity={0.35} />
                          <stop offset="95%" stopColor="#fcd34d" stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
                      <XAxis dataKey="time" tick={{ fill: "#94a3b8", fontSize: 10 }} minTickGap={30} />
                      <YAxis
                        domain={["auto", "auto"]}
                        tick={{ fill: "#94a3b8", fontSize: 10 }}
                        width={62}
                        tickFormatter={(v: number) => `$${v.toFixed(0)}`}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "#0b111b",
                          border: "1px solid rgba(255,255,255,0.12)",
                          borderRadius: "0.75rem",
                          fontSize: "12px",
                        }}
                      />
                      <Area type="monotone" dataKey="close" stroke="#fcd34d" strokeWidth={2} fill="url(#goldFill)" />
                      {dealingRange && (
                        <ReferenceLine
                          y={dealingRange.equilibrium}
                          stroke="#38bdf8"
                          strokeDasharray="4 4"
                          label={{ value: `Eq $${fmtPrice(dealingRange.equilibrium)}`, fill: "#38bdf8", fontSize: 10, position: "insideTopLeft" }}
                        />
                      )}
                      {bias?.nearestBsl && (
                        <ReferenceLine
                          y={bias.nearestBsl.price}
                          stroke="#34d399"
                          strokeDasharray="3 3"
                          label={{ value: `BSL $${fmtPrice(bias.nearestBsl.price)}`, fill: "#34d399", fontSize: 10, position: "insideTopRight" }}
                        />
                      )}
                      {bias?.nearestSsl && (
                        <ReferenceLine
                          y={bias.nearestSsl.price}
                          stroke="#fb7185"
                          strokeDasharray="3 3"
                          label={{ value: `SSL $${fmtPrice(bias.nearestSsl.price)}`, fill: "#fb7185", fontSize: 10, position: "insideBottomRight" }}
                        />
                      )}
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </section>
            )}

            {/* B2. Independent Monthly / Weekly / Daily / 4H Dealing Ranges */}
            {analysis?.timeframes && (
              <section className="rounded-2xl border border-white/10 bg-[#111821]/90 p-5">
                <h2 className="text-sm font-bold uppercase tracking-wider text-white">
                  Independent Dealing Ranges (Premium / Discount & Equilibrium)
                </h2>
                <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {(["1MO", "1W", "1D", "4H"] as const).map((tf) => {
                    const dr = analysis.timeframes?.find((t) => t.timeframe === tf)?.dealingRange;
                    return (
                      <div key={tf} className="rounded-xl border border-white/10 bg-[#0b111b] p-3.5 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-white">{tf} Range</span>
                          <span className="rounded bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
                            {dr ? `${dr.zone}${dr.inOteZone ? " · OTE" : ""}` : "N/A"}
                          </span>
                        </div>
                        {dr ? (
                          <div className="mt-2 space-y-1 tabular-nums text-slate-300">
                            <p>High: <strong className="text-white">${fmtPrice(dr.rangeHigh)}</strong> <span className="text-[10px] text-slate-500">({dr.rangeHighTime.slice(0, 10)})</span></p>
                            <p>Eq (50%): <strong className="text-amber-200">${fmtPrice(dr.equilibrium)}</strong></p>
                            <p>Low: <strong className="text-white">${fmtPrice(dr.rangeLow)}</strong> <span className="text-[10px] text-slate-500">({dr.rangeLowTime.slice(0, 10)})</span></p>
                            <p className="text-[11px] text-slate-400">Position: {dr.percentInRange}% · {dr.isValid === false ? "Boundary Violated" : "Valid Range"}</p>
                            {dr.legClassification && (
                              <p className="text-[10px] font-semibold text-sky-300">
                                {dr.legClassification.replace(/_/g, " ")}
                              </p>
                            )}
                            {dr.selectionReason && (
                              <p className="text-[10px] leading-4 text-slate-400">{dr.selectionReason}</p>
                            )}
                          </div>
                        ) : (
                          <p className="mt-2 text-slate-500">Insufficient swing leg</p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* B. Multi-Timeframe Table & C. Liquidity Dashboard */}
            {analysis?.timeframes && analysis?.liquidity && (
              <section className="grid gap-4 lg:grid-cols-2">
                <div className="rounded-2xl border border-white/10 bg-[#111821]/90 p-5">
                  <h2 className="text-sm font-bold uppercase tracking-wider text-white">
                    Multi-Timeframe Market Direction
                  </h2>
                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-white/10 text-slate-400">
                        <tr>
                          <th className="py-2 pr-3">TF</th>
                          <th className="py-2 pr-3">Direction</th>
                          <th className="py-2 pr-3">Structure</th>
                          <th className="py-2">FVGs / OBs</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5">
                        {analysis.timeframes.map((tf) => (
                          <tr key={tf.timeframe}>
                            <td className="py-2.5 pr-3 font-bold text-white">{tf.timeframe}</td>
                            <td className="py-2.5 pr-3">
                              <span className={`rounded border px-2 py-0.5 text-[11px] font-semibold ${biasBadgeClass(tf.direction)}`}>
                                {tf.direction}
                              </span>
                            </td>
                            <td className="py-2.5 pr-3 text-slate-300">{tf.structureLabel}</td>
                            <td className="py-2.5 text-slate-400">
                              {tf.fvgs.length} FVG · {tf.pdArrays.length} PD
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="rounded-2xl border border-white/10 bg-[#111821]/90 p-5">
                  <h2 className="text-sm font-bold uppercase tracking-wider text-white">
                    Liquidity Pools & Recent Sweeps
                  </h2>
                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    <div className="rounded-xl border border-white/10 bg-[#0b111b] p-3 text-xs">
                      <p className="text-slate-400">Nearest Untouched BSL</p>
                      <p className="mt-1 text-base font-bold text-emerald-300 tabular-nums">
                        {analysis.liquidity.nearestBsl ? `$${fmtPrice(analysis.liquidity.nearestBsl.price)}` : "None"}
                      </p>
                      <p className="text-slate-400">{analysis.liquidity.nearestBsl?.label ?? "—"}</p>
                    </div>
                    <div className="rounded-xl border border-white/10 bg-[#0b111b] p-3 text-xs">
                      <p className="text-slate-400">Nearest Untouched SSL</p>
                      <p className="mt-1 text-base font-bold text-rose-300 tabular-nums">
                        {analysis.liquidity.nearestSsl ? `$${fmtPrice(analysis.liquidity.nearestSsl.price)}` : "None"}
                      </p>
                      <p className="text-slate-400">{analysis.liquidity.nearestSsl?.label ?? "—"}</p>
                    </div>
                  </div>
                  <div className="mt-4 max-h-56 space-y-2 overflow-y-auto text-xs">
                    {analysis.liquidity.pools
                      .filter(
                        (p) =>
                          p.relevance !== "DISTANT_HISTORICAL" &&
                          (["PDH", "PDL", "PWH", "PWL", "PMH", "PML", "EQUAL_HIGHS", "EQUAL_LOWS"].includes(p.category) ||
                            (p.status === "UNTOUCHED" && (p.hierarchyTier === "EXTERNAL_HTF" || p.timeframe === "4H"))),
                      )
                      .slice(0, 12)
                      .map((pool) => (
                        <div key={pool.id} className="flex items-center justify-between rounded-lg bg-[#0b111b] px-3 py-2">
                          <span className="text-slate-200">{pool.label}</span>
                          <span className="tabular-nums font-semibold text-white">${fmtPrice(pool.price)}</span>
                          <span className="text-[11px] text-slate-400">{pool.status}</span>
                        </div>
                      ))}
                  </div>
                </div>
              </section>
            )}

            {/* D. Important Actionable ICT Levels (FVGs & Order Blocks) */}
            {analysis?.timeframes && (
              <section className="rounded-2xl border border-white/10 bg-[#111821]/90 p-5">
                <h2 className="text-sm font-bold uppercase tracking-wider text-white">
                  Actionable ICT Levels (Nearby FVGs & Order Blocks)
                </h2>
                <p className="mt-1 text-xs text-slate-400">
                  Filtered to Immediately Actionable (&le;2.5%) and Relevant HTF (&le;8%) zones; distant historical gaps excluded.
                </p>
                <div className="mt-4 grid gap-4 lg:grid-cols-2">
                  <div className="space-y-2 text-xs">
                    <p className="font-semibold text-emerald-300">Nearby Bullish Arrays (Support / IRL)</p>
                    {analysis.timeframes
                      .flatMap((t) => t.fvgs)
                      .filter((f) => f.type.startsWith("BULLISH") && f.relevance !== "DISTANT_HISTORICAL")
                      .sort((a, b) => Math.abs(a.distanceFromPrice) - Math.abs(b.distanceFromPrice))
                      .slice(0, 5)
                      .map((f) => (
                        <div key={f.id} className="flex items-center justify-between rounded-lg bg-[#0b111b] px-3 py-2">
                          <span className="font-semibold text-emerald-200">{f.timeframe} {f.type.replace("_", " ")}</span>
                          <span className="tabular-nums text-white">${fmtPrice(f.lower)} – ${fmtPrice(f.upper)} (CE ${fmtPrice(f.consequentEncroachment)})</span>
                          <span className="text-[11px] text-slate-400">{f.relevance === "IMMEDIATELY_ACTIONABLE" ? "ACTIONABLE" : "HTF"}</span>
                        </div>
                      ))}
                  </div>
                  <div className="space-y-2 text-xs">
                    <p className="font-semibold text-rose-300">Nearby Bearish Arrays (Resistance / IRL)</p>
                    {analysis.timeframes
                      .flatMap((t) => t.fvgs)
                      .filter((f) => f.type.startsWith("BEARISH") && f.relevance !== "DISTANT_HISTORICAL")
                      .sort((a, b) => Math.abs(a.distanceFromPrice) - Math.abs(b.distanceFromPrice))
                      .slice(0, 5)
                      .map((f) => (
                        <div key={f.id} className="flex items-center justify-between rounded-lg bg-[#0b111b] px-3 py-2">
                          <span className="font-semibold text-rose-200">{f.timeframe} {f.type.replace("_", " ")}</span>
                          <span className="tabular-nums text-white">${fmtPrice(f.lower)} – ${fmtPrice(f.upper)} (CE ${fmtPrice(f.consequentEncroachment)})</span>
                          <span className="text-[11px] text-slate-400">{f.relevance === "IMMEDIATELY_ACTIONABLE" ? "ACTIONABLE" : "HTF"}</span>
                        </div>
                      ))}
                  </div>
                </div>
              </section>
            )}

            {/* Sessions & Macro Dashboard */}
            <section className="grid gap-4 lg:grid-cols-2">
              {sessions && (
                <div className="rounded-2xl border border-white/10 bg-[#111821]/90 p-5">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-bold uppercase tracking-wider text-white">
                      Session & Time Analysis (EAT UTC+3)
                    </h2>
                    <span className="text-xs text-amber-200">{sessions.powerOfThreePhase}</span>
                  </div>
                  <p className="mt-1 text-xs text-slate-400">
                    {sessions.currentEatTime} · Scheduled: <strong className="text-white">{sessions.scheduledSession ?? sessions.activeSession}</strong> · Exchange:{" "}
                    <strong className={sessions.exchangeStatus === "OPEN" ? "text-emerald-300" : "text-rose-300"}>
                      {sessions.exchangeStatus?.replace(/_/g, " ") ?? "OPEN"}
                    </strong>{" "}
                    · Delivery: <strong className="text-slate-200">{sessions.liveSessionDelivery ?? "ACTIVE"}</strong>
                  </p>
                  <div className="mt-4 grid gap-3 sm:grid-cols-3 text-xs">
                    {[sessions.asian, sessions.london, sessions.newYork].map((s) => (
                      <div key={s.name} className="rounded-xl border border-white/10 bg-[#0b111b] p-3">
                        <p className="font-semibold text-white">{s.label}</p>
                        <p className="text-[11px] text-slate-400">{s.startEat} – {s.endEat}</p>
                        <p className="mt-2 tabular-nums text-slate-200">H: {fmtPrice(s.high)}</p>
                        <p className="tabular-nums text-slate-200">L: {fmtPrice(s.low)}</p>
                      </div>
                    ))}
                  </div>
                  {sessions.judasSwingDetected && (
                    <p className="mt-3 rounded-lg border border-amber-300/20 bg-amber-300/10 px-3 py-2 text-xs text-amber-200">
                      {sessions.judasSwingDetected}
                    </p>
                  )}
                </div>
              )}

              {macro && (
                <div className="rounded-2xl border border-white/10 bg-[#111821]/90 p-5">
                  <h2 className="text-sm font-bold uppercase tracking-wider text-white">
                    Macroeconomic Environment
                  </h2>
                  <div className="mt-4 grid gap-3 sm:grid-cols-2 text-xs">
                    <div className="rounded-xl border border-white/10 bg-[#0b111b] p-3">
                      <p className="text-slate-400">US Dollar Index (DXY)</p>
                      <p className="mt-1 text-base font-bold text-white">
                        {macro.dxy.available ? macro.dxy.price : "DATA UNAVAILABLE"}
                      </p>
                      <p className="mt-1 text-slate-400">{macro.dxy.note}</p>
                      {macro.dxy.structureSummary && (
                        <p className="mt-1 text-[11px] text-sky-300">{macro.dxy.structureSummary}</p>
                      )}
                      {macro.dxy.smtDivergence && (
                        <p className="mt-1 text-[11px] text-amber-200">{macro.dxy.smtDivergence}</p>
                      )}
                    </div>
                    <div className="rounded-xl border border-white/10 bg-[#0b111b] p-3">
                      <p className="text-slate-400">US Treasury & Real Yields</p>
                      <p className="mt-1 text-base font-bold text-white">
                        {macro.yields.available
                          ? `10Y: ${macro.yields.us10Y.value ?? "—"}% · Real: ${macro.yields.realYield10YTips.value ?? "—"}%`
                          : "DATA UNAVAILABLE"}
                      </p>
                      <p className="mt-1 text-slate-400">{macro.yields.goldImplication}</p>
                    </div>
                  </div>
                  <div className="mt-3 rounded-xl border border-white/10 bg-[#0b111b] p-3 text-xs">
                    <p className="font-semibold text-slate-200">Economic Calendar & Next High-Impact Event</p>
                    <p className="mt-1 text-slate-400">
                      {macro.calendar.nextHighImpact
                        ? `${macro.calendar.nextHighImpact.name} — ${macro.calendar.nextHighImpact.timeEat}`
                        : macro.calendar.note}
                    </p>
                    {macro.silverSmt?.available && macro.silverSmt.silverPrice != null && (
                      <div className="mt-1 space-y-0.5 text-[11px]">
                        <p className="text-slate-300">
                          Silver (SI=F) Reference: ${fmtPrice(macro.silverSmt.silverPrice)}
                          {macro.silverSmt.direction ? ` (${macro.silverSmt.direction})` : ""}
                        </p>
                        {macro.silverSmt.divergence && (
                          <p className="text-amber-200">{macro.silverSmt.divergence}</p>
                        )}
                      </div>
                    )}
                    {macro.calendar.events.length > 0 && (
                      <div className="mt-2 max-h-28 space-y-1 overflow-y-auto border-t border-white/10 pt-2">
                        {macro.calendar.events.slice(0, 4).map((ev) => (
                          <div key={ev.id} className="flex justify-between gap-2 text-[11px] text-slate-300">
                            <span className="truncate">{ev.name}</span>
                            <span className="shrink-0 tabular-nums text-slate-400">
                              A: {ev.actual ?? "—"} / F: {ev.forecast ?? "—"}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </section>
          </>
        )}

        {/* Institutional Narrative Tab */}
        {activeTab === "NARRATIVE" && analysis?.narrative && (
          <section className="space-y-4">
            {/* G. Final Institutional Narrative */}
            <div className="rounded-2xl border border-amber-300/20 bg-[#111821]/90 p-5">
              <h2 className="text-sm font-bold uppercase tracking-wider text-amber-200">
                G. Final Institutional Narrative
              </h2>
              <dl className="mt-3 grid gap-3 sm:grid-cols-2 text-xs">
                <div className="rounded-xl bg-[#0b111b] p-3"><dt className="text-slate-400">1. Higher-Timeframe Narrative</dt><dd className="mt-1 text-slate-100">{analysis.narrative.finalNarrative.higherTimeframeNarrative}</dd></div>
                <div className="rounded-xl bg-[#0b111b] p-3"><dt className="text-slate-400">2. Current Liquidity Narrative</dt><dd className="mt-1 text-slate-100">{analysis.narrative.finalNarrative.liquidityNarrative}</dd></div>
                <div className="rounded-xl bg-[#0b111b] p-3"><dt className="text-slate-400">3. Price-Delivery Narrative</dt><dd className="mt-1 text-slate-100">{analysis.narrative.finalNarrative.priceDeliveryNarrative}</dd></div>
                <div className="rounded-xl bg-[#0b111b] p-3"><dt className="text-slate-400">4. Next Likely Liquidity Destination</dt><dd className="mt-1 font-semibold text-amber-200">{analysis.narrative.finalNarrative.nextLikelyDestination}</dd></div>
                <div className="rounded-xl bg-[#0b111b] p-3"><dt className="text-slate-400">5. Required Confirmation</dt><dd className="mt-1 text-slate-100">{analysis.narrative.finalNarrative.requiredConfirmation}</dd></div>
                <div className="rounded-xl bg-[#0b111b] p-3"><dt className="text-slate-400">6. Bias Invalidation</dt><dd className="mt-1 text-rose-300">{analysis.narrative.finalNarrative.biasInvalidation}</dd></div>
                <div className="rounded-xl bg-[#0b111b] p-3 sm:col-span-2"><dt className="text-slate-400">7. Setup Readiness</dt><dd className="mt-1 font-semibold text-white">{analysis.narrative.finalNarrative.readinessConclusion}</dd></div>
              </dl>
            </div>

            {/* D. Confirmed vs Developing vs Unconfirmed */}
            <div className="grid gap-4 lg:grid-cols-3 text-xs">
              <div className="rounded-2xl border border-emerald-400/20 bg-emerald-950/15 p-5">
                <h3 className="font-bold uppercase tracking-wider text-emerald-300">D1. Confirmed</h3>
                <ul className="mt-2 list-disc space-y-1.5 pl-4 text-slate-200">
                  {analysis.narrative.states.confirmed.map((item, idx) => <li key={idx}>{item}</li>)}
                </ul>
              </div>
              <div className="rounded-2xl border border-amber-300/20 bg-amber-950/15 p-5">
                <h3 className="font-bold uppercase tracking-wider text-amber-200">D2. Developing</h3>
                <ul className="mt-2 list-disc space-y-1.5 pl-4 text-slate-200">
                  {analysis.narrative.states.developing.map((item, idx) => <li key={idx}>{item}</li>)}
                </ul>
              </div>
              <div className="rounded-2xl border border-slate-500/30 bg-[#111821]/90 p-5">
                <h3 className="font-bold uppercase tracking-wider text-slate-300">D3. Unconfirmed</h3>
                <ul className="mt-2 list-disc space-y-1.5 pl-4 text-slate-300">
                  {analysis.narrative.states.unconfirmed.map((item, idx) => <li key={idx}>{item}</li>)}
                </ul>
              </div>
            </div>

            {/* A. What Has Happened & B/C. Now & Next */}
            <div className="grid gap-4 lg:grid-cols-2 text-xs">
              <div className="rounded-2xl border border-white/10 bg-[#111821]/90 p-5">
                <h3 className="text-sm font-bold uppercase tracking-wider text-white">A. What Has Happened?</h3>
                <div className="mt-3 space-y-2">
                  {analysis.narrative.whatHasHappened.map((ev, idx) => (
                    <div key={idx} className="rounded-lg bg-[#0b111b] p-2.5">
                      <div className="flex items-center justify-between text-[11px] text-amber-200">
                        <span className="font-semibold">{ev.timeframe} · {ev.category} ({ev.price})</span>
                        <span className="text-slate-400">{ev.timestampEat}</span>
                      </div>
                      <p className="mt-1 text-slate-200">{ev.description}</p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-4">
                <div className="rounded-2xl border border-white/10 bg-[#111821]/90 p-5">
                  <h3 className="text-sm font-bold uppercase tracking-wider text-white">B. What Is Happening Now?</h3>
                  <div className="mt-2 space-y-1.5 text-slate-200">
                    <p><strong>Structure:</strong> {analysis.narrative.whatIsHappeningNow.currentStructure}</p>
                    <p><strong>Dealing Range:</strong> {analysis.narrative.whatIsHappeningNow.dealingRangePosition}</p>
                    <p><strong>Phase / Focus:</strong> {analysis.narrative.whatIsHappeningNow.deliveryPhase} · {analysis.narrative.whatIsHappeningNow.liquidityFocus.replace(/_/g, " ")}</p>
                    <p><strong>PD Array:</strong> {analysis.narrative.whatIsHappeningNow.approachingPdArray}</p>
                  </div>
                </div>

                <div className="rounded-2xl border border-white/10 bg-[#111821]/90 p-5">
                  <h3 className="text-sm font-bold uppercase tracking-wider text-white">F. Bias Transition Monitoring</h3>
                  <p className="mt-1 text-slate-400">{analysis.narrative.biasTransitions.antiNoiseRule}</p>
                  <p className="mt-2 font-semibold text-amber-200">To Neutral:</p>
                  <ul className="list-disc pl-4 text-slate-200">
                    {analysis.narrative.biasTransitions.toNeutral.map((t, i) => <li key={i}>{t}</li>)}
                  </ul>
                  <p className="mt-2 font-semibold text-rose-300">To Opposite Bias:</p>
                  <ul className="list-disc pl-4 text-slate-200">
                    {analysis.narrative.biasTransitions.toOpposite.map((t, i) => <li key={i}>{t}</li>)}
                  </ul>
                </div>
              </div>
            </div>

            {/* E. Multi-Timeframe PD Array Interaction */}
            {analysis.narrative.pdArrayInteractions.length > 0 && (
              <div className="rounded-2xl border border-white/10 bg-[#111821]/90 p-5 text-xs">
                <h3 className="text-sm font-bold uppercase tracking-wider text-white">
                  E. Multi-Timeframe PD Array Interactions
                </h3>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  {analysis.narrative.pdArrayInteractions.map((inter, idx) => (
                    <div key={idx} className="rounded-xl bg-[#0b111b] p-3 space-y-1">
                      <p className="text-emerald-300">Bullish ({inter.bullishTimeframe}): {inter.bullishRange} · {inter.bullishMitigation}</p>
                      <p className="text-rose-300">Bearish ({inter.bearishTimeframe}): {inter.bearishRange} · {inter.bearishMitigation}</p>
                      <p className="text-slate-400">{inter.ltfReaction} · Controlling: <strong className="text-white">{inter.controllingArray}</strong></p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}

        {/* Structured Daily Report Tab */}
        {activeTab === "REPORT" && (
          <section className="rounded-2xl border border-white/10 bg-[#111821]/90 p-6">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-white">GOLD (XAUUSD) DAILY BIAS REPORT</h2>
              {bias && (
                <button
                  type="button"
                  onClick={copyReport}
                  className="rounded-xl bg-amber-300 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-200"
                >
                  Copy Report
                </button>
              )}
            </div>
            <pre className="mt-4 overflow-x-auto whitespace-pre-wrap rounded-xl border border-white/10 bg-[#0b111b] p-5 font-mono text-xs leading-6 text-slate-200">
              {bias?.formattedReport ?? "Live market data is currently unavailable. Connect OANDA credentials to generate the automated Daily Bias Report."}
            </pre>
          </section>
        )}

        {/* Bias History & Validation Tab */}
        {activeTab === "HISTORY" && (
          <section className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-4">
              <div className="rounded-2xl border border-white/10 bg-[#111821]/90 p-4 text-xs">
                <p className="text-slate-400">Evaluated Predictions</p>
                <p className="mt-1 text-2xl font-bold text-white">{history?.metrics.totalEvaluated ?? 0}</p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-[#111821]/90 p-4 text-xs">
                <p className="text-slate-400">Directional Accuracy</p>
                <p className="mt-1 text-2xl font-bold text-emerald-300">
                  {history?.metrics.directionalAccuracyPct != null ? `${history.metrics.directionalAccuracyPct}%` : "N/A"}
                </p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-[#111821]/90 p-4 text-xs">
                <p className="text-slate-400">Neutral Classification Freq</p>
                <p className="mt-1 text-2xl font-bold text-amber-200">
                  {history?.metrics.neutralFrequencyPct != null ? `${history.metrics.neutralFrequencyPct}%` : "N/A"}
                </p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-[#111821]/90 p-4 text-xs">
                <p className="text-slate-400">Recorded Bias Changes</p>
                <p className="mt-1 text-2xl font-bold text-white">{history?.metrics.biasChangesCount ?? 0}</p>
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-[#111821]/90 p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold uppercase tracking-wider text-white">Recent Bias Snapshots</h2>
                  <p className="mt-1 text-xs text-slate-400">
                    Bullish Acc: {history?.metrics.bullishAccuracyPct != null ? `${history.metrics.bullishAccuracyPct}%` : "N/A"} · Bearish Acc:{" "}
                    {history?.metrics.bearishAccuracyPct != null ? `${history.metrics.bearishAccuracyPct}%` : "N/A"} · Avg MFE:{" "}
                    {history?.metrics.avgMfe != null ? `$${fmtPrice(history.metrics.avgMfe)}` : "N/A"} · Avg MAE:{" "}
                    {history?.metrics.avgMae != null ? `$${fmtPrice(history.metrics.avgMae)}` : "N/A"}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    const res = await fetch("/api/johnyohannes/history", { method: "POST" });
                    if (res.ok) {
                      const json = (await res.json()) as HistoryResponse;
                      setHistory(json);
                    }
                  }}
                  className="rounded-xl border border-amber-300/30 bg-amber-300/15 px-3 py-1.5 text-xs font-semibold text-amber-100 transition hover:bg-amber-300/25"
                >
                  Run 24h Validation
                </button>
              </div>
              {!history?.dbAvailable ? (
                <p className="mt-3 text-xs text-amber-200">
                  Supabase history tables are not yet migrated. Apply `supabase/migrations/20261231213000_johnyohannes_ict_gold.sql` to enable persistent bias history and validation.
                </p>
              ) : history.reports.length === 0 ? (
                <p className="mt-3 text-xs text-slate-400">No historical bias snapshots recorded yet.</p>
              ) : (
                <div className="mt-3 space-y-2 text-xs">
                  {history.reports.map((r) => (
                    <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#0b111b] px-3 py-2">
                      <span className={`rounded border px-2 py-0.5 font-semibold ${biasBadgeClass(r.bias)}`}>{r.bias}</span>
                      <span className="tabular-nums text-white">${fmtPrice(r.currentPrice)}</span>
                      <span className="text-slate-400">{r.confidence}</span>
                      <span className="text-slate-400">{r.dataTimestamp}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
