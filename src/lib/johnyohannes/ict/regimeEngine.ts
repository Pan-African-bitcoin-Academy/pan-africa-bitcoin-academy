import type {
  Candle,
  MacroSnapshot,
  MarketRegime,
  MarketRegimeType,
  TimeframeAnalysis,
} from "../types";
import { computeAtr } from "./structure";

export function detectMarketRegime(params: {
  dailyCandles: Candle[];
  fourHourCandles: Candle[];
  dailyAnalysis: TimeframeAnalysis | undefined;
  weeklyAnalysis: TimeframeAnalysis | undefined;
  macro: MacroSnapshot;
}): MarketRegime {
  const { dailyCandles, fourHourCandles, dailyAnalysis, weeklyAnalysis, macro } = params;
  const closed4H = fourHourCandles.filter((c) => c.complete);
  const closed1D = dailyCandles.filter((c) => c.complete);

  const recentAtr = computeAtr(closed4H.slice(-20), 10);
  const baselineAtr = computeAtr(closed4H.slice(-80), 40);
  const atrRatio = baselineAtr > 0 ? Number((recentAtr / baselineAtr).toFixed(2)) : 1;

  const dailyAtr = computeAtr(closed1D.slice(-20), 14);
  const latestDailyRange =
    closed1D.length > 0
      ? closed1D[closed1D.length - 1].high - closed1D[closed1D.length - 1].low
      : 0;
  const newsRiskElevated = Boolean(macro.calendar.highImpactWindowActive);

  let regime: MarketRegimeType = "RANGING";
  let summary = "Price is rotating inside a balanced range without clean HTF expansion.";
  let ictAdaptation = "Favor range-bound liquidity sweeps (PDH/PDL, session highs/lows) and avoid chasing mid-range breakouts.";

  if (newsRiskElevated || (dailyAtr > 0 && latestDailyRange >= dailyAtr * 1.9)) {
    regime = "HIGH_VOLATILITY_NEWS";
    summary = newsRiskElevated
      ? `High-impact US macro window active (${macro.calendar.nextHighImpact?.name ?? "event risk"}).`
      : `Daily range expansion (${(latestDailyRange / Math.max(dailyAtr, 0.01)).toFixed(1)}x ATR) signals event-driven volatility.`;
    ictAdaptation = "Widen invalidation expectations; wait for post-news displacement and 15M/1H MSS before trusting levels.";
  } else if (atrRatio < 0.72) {
    regime = "CONSOLIDATING_BEFORE_EXPANSION";
    summary = `Volatility compression detected (4H ATR ratio ${atrRatio}x baseline) — energy building for expansion.`;
    ictAdaptation = "Expect an initial Judas Swing / false liquidity raid before the true directional expansion leg.";
  } else if (atrRatio < 0.85 && dailyAnalysis?.direction === "NEUTRAL") {
    regime = "LOW_VOLATILITY";
    summary = `Low-volatility environment (4H ATR ratio ${atrRatio}x) with neutral daily structure.`;
    ictAdaptation = "Reduce target expectations to nearest intraday session liquidity; wait for Kill Zone volume.";
  } else if (dailyAnalysis?.direction === "BULLISH" && weeklyAnalysis?.direction !== "BEARISH") {
    regime = "TRENDING_BULLISH";
    summary = `Trending bullish regime (${dailyAnalysis.structureLabel}; 4H ATR ratio ${atrRatio}x).`;
    ictAdaptation = "Prioritize Discount/OTE bullish FVGs and Order Blocks; treat SSL sweeps as continuation fuel.";
  } else if (dailyAnalysis?.direction === "BEARISH" && weeklyAnalysis?.direction !== "BULLISH") {
    regime = "TRENDING_BEARISH";
    summary = `Trending bearish regime (${dailyAnalysis.structureLabel}; 4H ATR ratio ${atrRatio}x).`;
    ictAdaptation = "Prioritize Premium/OTE bearish FVGs and Order Blocks; treat BSL sweeps as continuation fuel.";
  }

  return {
    regime,
    atrRatio,
    newsRiskElevated,
    summary,
    ictAdaptation,
  };
}
