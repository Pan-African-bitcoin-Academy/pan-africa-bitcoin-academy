import { supabaseAdmin } from "@/lib/supabase";
import type {
  BiasChangeEntry,
  BiasHistoryEntry,
  Candle,
  DirectionalBiasResult,
  Timeframe,
  ValidationMetrics,
} from "./types";

export async function persistCandles(
  provider: string,
  timeframe: Timeframe,
  candles: Candle[],
): Promise<void> {
  const recentClosed = candles.filter((c) => c.complete).slice(-60);
  if (recentClosed.length === 0) return;

  const rows = recentClosed.map((c) => ({
    provider,
    instrument: "XAU_USD",
    timeframe,
    candle_time: c.time,
    open: c.open,
    high: c.high,
    low: c.low,
    close: c.close,
    volume: c.volume,
    complete: c.complete,
  }));

  const { error } = await supabaseAdmin
    .from("johnyohannes_candles")
    .upsert(rows, { onConflict: "provider,instrument,timeframe,candle_time" });

  if (error) {
    console.warn("Johnyohannes candle upsert skipped:", error.message);
  }
}

export async function persistBiasSnapshot(bias: DirectionalBiasResult): Promise<void> {
  const { data: latestRows, error: latestError } = await supabaseAdmin
    .from("johnyohannes_bias_reports")
    .select("id, bias, summary_reasons, created_at")
    .order("created_at", { ascending: false })
    .limit(1);

  if (latestError) {
    console.warn("Johnyohannes bias report lookup skipped:", latestError.message);
    return;
  }

  const latest = latestRows?.[0] as
    | { id: string; bias: string; summary_reasons: string[]; created_at: string }
    | undefined;

  // Avoid flooding DB on 5-second refreshes if bias is unchanged within 15 minutes
  const fifteenMinsAgo = Date.now() - 15 * 60_000;
  const biasChanged = latest ? latest.bias !== bias.primaryBias : false;
  const recentlySaved = latest ? Date.parse(latest.created_at) > fifteenMinsAgo : false;

  if (!biasChanged && recentlySaved) return;

  const { error: insertError } = await supabaseAdmin.from("johnyohannes_bias_reports").insert({
    provider: bias.provider,
    data_timestamp: bias.timestamp,
    current_price: bias.currentPrice,
    bias: bias.primaryBias,
    confidence: bias.confidence,
    draw_on_liquidity_direction: bias.drawOnLiquidity.direction,
    target_price: bias.drawOnLiquidity.targetPrice,
    invalidation_price: bias.invalidationLevel,
    htf_alignment: bias.htfBiasSummary,
    summary_reasons: bias.topReasons,
    report_payload: bias,
    evaluation_horizon_hours: 24,
  });

  if (insertError) {
    console.warn("Johnyohannes bias report insert skipped:", insertError.message);
    return;
  }

  if (latest && biasChanged) {
    await supabaseAdmin.from("johnyohannes_bias_changes").insert({
      previous_bias: latest.bias,
      new_bias: bias.primaryBias,
      price_at_change: bias.currentPrice,
      reason: bias.topReasons[0] ?? "Multi-timeframe structural shift.",
      previous_evidence: latest.summary_reasons ?? [],
      new_evidence: bias.topReasons,
    });
  }
}

export async function evaluateMatureBiasReports(
  fallbackHourlyCandles: Candle[] = [],
): Promise<{ evaluatedCount: number }> {
  const nowMs = Date.now();
  const cutoffIso = new Date(nowMs - 24 * 3_600_000).toISOString();

  const { data: matureReports, error } = await supabaseAdmin
    .from("johnyohannes_bias_reports")
    .select("id, data_timestamp, current_price, bias, target_price, invalidation_price, evaluation_horizon_hours")
    .lte("data_timestamp", cutoffIso)
    .order("data_timestamp", { ascending: false })
    .limit(20);

  if (error || !matureReports || matureReports.length === 0) {
    return { evaluatedCount: 0 };
  }

  const { data: existingVals } = await supabaseAdmin
    .from("johnyohannes_bias_validations")
    .select("report_id")
    .in(
      "report_id",
      matureReports.map((r) => r.id),
    );
  const alreadyEvaluated = new Set((existingVals ?? []).map((v) => String(v.report_id)));
  const pending = matureReports.filter((r) => !alreadyEvaluated.has(String(r.id)));
  if (pending.length === 0) return { evaluatedCount: 0 };

  const { data: storedCandles } = await supabaseAdmin
    .from("johnyohannes_candles")
    .select("candle_time, open, high, low, close, volume, complete")
    .eq("timeframe", "1H")
    .order("candle_time", { ascending: true })
    .limit(720);

  const hourlyCandles: Candle[] =
    storedCandles && storedCandles.length > 0
      ? storedCandles.map((c) => ({
          time: String(c.candle_time),
          open: Number(c.open),
          high: Number(c.high),
          low: Number(c.low),
          close: Number(c.close),
          volume: Number(c.volume ?? 0),
          complete: Boolean(c.complete),
        }))
      : fallbackHourlyCandles;

  if (hourlyCandles.length === 0) return { evaluatedCount: 0 };

  let evaluatedCount = 0;
  for (const report of pending) {
    const startMs = Date.parse(String(report.data_timestamp));
    const horizonHours = Number(report.evaluation_horizon_hours ?? 24);
    const endMs = startMs + horizonHours * 3_600_000;
    if (nowMs < endMs) continue;

    const windowCandles = hourlyCandles.filter((c) => {
      const t = Date.parse(c.time);
      return t > startMs && t <= endMs;
    });
    if (windowCandles.length === 0) continue;

    const startPrice = Number(report.current_price);
    const endPrice = windowCandles[windowCandles.length - 1].close;
    const highestPrice = Math.max(...windowCandles.map((c) => c.high));
    const lowestPrice = Math.min(...windowCandles.map((c) => c.low));
    const targetPrice = report.target_price != null ? Number(report.target_price) : null;
    const invalidationPrice = report.invalidation_price != null ? Number(report.invalidation_price) : null;
    const bias = String(report.bias);

    let targetReached = false;
    let invalidationHit = false;
    let hoursToTarget: number | null = null;

    for (const c of windowCandles) {
      if (targetPrice != null && !targetReached) {
        const hit = bias === "BULLISH" ? c.high >= targetPrice : bias === "BEARISH" ? c.low <= targetPrice : false;
        if (hit) {
          targetReached = true;
          hoursToTarget = Number(((Date.parse(c.time) - startMs) / 3_600_000).toFixed(2));
        }
      }
      if (invalidationPrice != null && !invalidationHit) {
        const inv =
          bias === "BULLISH" ? c.low <= invalidationPrice : bias === "BEARISH" ? c.high >= invalidationPrice : false;
        if (inv) invalidationHit = true;
      }
    }

    const mfe =
      bias === "BULLISH"
        ? Math.max(0, highestPrice - startPrice)
        : bias === "BEARISH"
          ? Math.max(0, startPrice - lowestPrice)
          : 0;
    const mae =
      bias === "BULLISH"
        ? Math.max(0, startPrice - lowestPrice)
        : bias === "BEARISH"
          ? Math.max(0, highestPrice - startPrice)
          : 0;

    const directionCorrect =
      bias === "BULLISH"
        ? (targetReached && !invalidationHit) || endPrice > startPrice
        : bias === "BEARISH"
          ? (targetReached && !invalidationHit) || endPrice < startPrice
          : null;

    const { error: upsertError } = await supabaseAdmin.from("johnyohannes_bias_validations").upsert(
      {
        report_id: report.id,
        horizon_hours: horizonHours,
        start_price: startPrice,
        end_price: endPrice,
        highest_price: highestPrice,
        lowest_price: lowestPrice,
        target_reached: targetReached,
        invalidation_hit: invalidationHit,
        direction_correct: directionCorrect,
        mfe: Number(mfe.toFixed(2)),
        mae: Number(mae.toFixed(2)),
        hours_to_target: hoursToTarget,
      },
      { onConflict: "report_id,horizon_hours" },
    );

    if (!upsertError) evaluatedCount += 1;
  }

  return { evaluatedCount };
}

export async function fetchBiasHistoryAndMetrics(): Promise<{
  reports: BiasHistoryEntry[];
  changes: BiasChangeEntry[];
  metrics: ValidationMetrics;
  dbAvailable: boolean;
}> {
  const [reportsRes, changesRes, validationsRes] = await Promise.all([
    supabaseAdmin
      .from("johnyohannes_bias_reports")
      .select("id, provider, data_timestamp, current_price, bias, confidence, target_price, invalidation_price, summary_reasons, created_at")
      .order("created_at", { ascending: false })
      .limit(30),
    supabaseAdmin
      .from("johnyohannes_bias_changes")
      .select("id, previous_bias, new_bias, price_at_change, reason, changed_at")
      .order("changed_at", { ascending: false })
      .limit(20),
    supabaseAdmin
      .from("johnyohannes_bias_validations")
      .select("direction_correct, target_reached, invalidation_hit, mfe, mae, hours_to_target, evaluated_at, johnyohannes_bias_reports(bias, data_timestamp)")
      .order("evaluated_at", { ascending: false })
      .limit(100),
  ]);

  if (reportsRes.error) {
    return {
      reports: [],
      changes: [],
      metrics: {
        totalEvaluated: 0,
        directionalAccuracyPct: null,
        bullishAccuracyPct: null,
        bearishAccuracyPct: null,
        neutralFrequencyPct: null,
        avgMfe: null,
        avgMae: null,
        avgHoursToTarget: null,
        biasChangesCount: 0,
      },
      dbAvailable: false,
    };
  }

  const reports: BiasHistoryEntry[] = (reportsRes.data ?? []).map((r) => ({
    id: String(r.id),
    provider: String(r.provider),
    dataTimestamp: String(r.data_timestamp),
    currentPrice: Number(r.current_price),
    bias: r.bias as BiasHistoryEntry["bias"],
    confidence: r.confidence as BiasHistoryEntry["confidence"],
    targetPrice: r.target_price != null ? Number(r.target_price) : null,
    invalidationPrice: r.invalidation_price != null ? Number(r.invalidation_price) : null,
    summaryReasons: Array.isArray(r.summary_reasons) ? (r.summary_reasons as string[]) : [],
    createdAt: String(r.created_at),
  }));

  const changes: BiasChangeEntry[] = (changesRes.data ?? []).map((c) => ({
    id: String(c.id),
    previousBias: c.previous_bias as BiasChangeEntry["previousBias"],
    newBias: c.new_bias as BiasChangeEntry["newBias"],
    priceAtChange: Number(c.price_at_change),
    reason: String(c.reason),
    changedAt: String(c.changed_at),
  }));

  const validations = (validationsRes.data ?? []) as Array<{
    direction_correct: boolean | null;
    target_reached: boolean | null;
    invalidation_hit: boolean | null;
    mfe: number | null;
    mae: number | null;
    hours_to_target: number | null;
    evaluated_at: string | null;
    johnyohannes_bias_reports?: { bias?: string; data_timestamp?: string } | Array<{ bias?: string; data_timestamp?: string }> | null;
  }>;
  const directionalVals = validations.filter((v) => v.direction_correct !== null);
  const correctCount = directionalVals.filter((v) => v.direction_correct === true).length;
  const targetHitCount = directionalVals.filter((v) => v.target_reached === true).length;
  const invalidationHitCount = directionalVals.filter((v) => v.invalidation_hit === true).length;

  const getReportMeta = (v: (typeof validations)[number]) =>
    Array.isArray(v.johnyohannes_bias_reports)
      ? v.johnyohannes_bias_reports[0]
      : v.johnyohannes_bias_reports;

  const bullVals = directionalVals.filter((v) => getReportMeta(v)?.bias === "BULLISH");
  const bearVals = directionalVals.filter((v) => getReportMeta(v)?.bias === "BEARISH");
  const bullCorrect = bullVals.filter((v) => v.direction_correct === true).length;
  const bearCorrect = bearVals.filter((v) => v.direction_correct === true).length;

  const weekdayBuckets = new Map<string, { total: number; correct: number }>();
  for (const v of directionalVals) {
    const ts = getReportMeta(v)?.data_timestamp ?? v.evaluated_at;
    if (!ts) continue;
    const wd = new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "Africa/Kampala" }).format(new Date(ts));
    const cur = weekdayBuckets.get(wd) ?? { total: 0, correct: 0 };
    cur.total += 1;
    if (v.direction_correct === true) cur.correct += 1;
    weekdayBuckets.set(wd, cur);
  }
  const byWeekday = [...weekdayBuckets.entries()].map(([weekday, s]) => ({
    weekday,
    evaluated: s.total,
    accuracyPct: s.total > 0 ? Number(((s.correct / s.total) * 100).toFixed(1)) : null,
  }));

  const avg = (nums: number[]) =>
    nums.length ? Number((nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(2)) : null;

  const neutralCount = reports.filter((r) => r.bias === "NEUTRAL").length;

  const metrics: ValidationMetrics = {
    totalEvaluated: validations.length,
    directionalAccuracyPct:
      directionalVals.length > 0
        ? Number(((correctCount / directionalVals.length) * 100).toFixed(1))
        : null,
    bullishAccuracyPct:
      bullVals.length > 0 ? Number(((bullCorrect / bullVals.length) * 100).toFixed(1)) : null,
    bearishAccuracyPct:
      bearVals.length > 0 ? Number(((bearCorrect / bearVals.length) * 100).toFixed(1)) : null,
    targetHitRatePct:
      directionalVals.length > 0
        ? Number(((targetHitCount / directionalVals.length) * 100).toFixed(1))
        : null,
    invalidationRatePct:
      directionalVals.length > 0
        ? Number(((invalidationHitCount / directionalVals.length) * 100).toFixed(1))
        : null,
    neutralFrequencyPct:
      reports.length > 0 ? Number(((neutralCount / reports.length) * 100).toFixed(1)) : null,
    avgMfe: avg(validations.map((v) => Number(v.mfe)).filter(Number.isFinite)),
    avgMae: avg(validations.map((v) => Number(v.mae)).filter(Number.isFinite)),
    avgHoursToTarget: avg(
      validations
        .map((v) => (v.hours_to_target != null ? Number(v.hours_to_target) : NaN))
        .filter(Number.isFinite),
    ),
    biasChangesCount: changes.length,
    byWeekday,
  };

  return { reports, changes, metrics, dbAvailable: true };
}
