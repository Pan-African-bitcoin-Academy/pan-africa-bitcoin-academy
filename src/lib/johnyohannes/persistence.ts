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
      .select("direction_correct, mfe, mae, hours_to_target")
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

  const validations = validationsRes.data ?? [];
  const directionalVals = validations.filter((v) => v.direction_correct !== null);
  const correctCount = directionalVals.filter((v) => v.direction_correct === true).length;

  const avg = (nums: number[]) =>
    nums.length ? Number((nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(2)) : null;

  const neutralCount = reports.filter((r) => r.bias === "NEUTRAL").length;

  const metrics: ValidationMetrics = {
    totalEvaluated: validations.length,
    directionalAccuracyPct:
      directionalVals.length > 0
        ? Number(((correctCount / directionalVals.length) * 100).toFixed(1))
        : null,
    bullishAccuracyPct: null,
    bearishAccuracyPct: null,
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
  };

  return { reports, changes, metrics, dbAvailable: true };
}
