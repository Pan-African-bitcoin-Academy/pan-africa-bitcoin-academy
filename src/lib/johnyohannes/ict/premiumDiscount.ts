import type {
  DealingRange,
  FairValueGap,
  PDArray,
  SwingPoint,
  Timeframe,
} from "../types";

export function computeDealingRange(params: {
  timeframe: Timeframe;
  swings: SwingPoint[];
  currentPrice: number;
  fvgs: FairValueGap[];
  pdArrays: PDArray[];
}): DealingRange | null {
  const { timeframe, swings, currentPrice, fvgs, pdArrays } = params;
  const sigHighs = swings.filter((s) => s.type === "HIGH" && s.tier !== "SHORT_TERM");
  const sigLows = swings.filter((s) => s.type === "LOW" && s.tier !== "SHORT_TERM");

  const highs = sigHighs.length > 0 ? sigHighs : swings.filter((s) => s.type === "HIGH");
  const lows = sigLows.length > 0 ? sigLows : swings.filter((s) => s.type === "LOW");
  if (highs.length === 0 || lows.length === 0) return null;

  // Use the most recent confirmed swing high and swing low defining the current dealing leg.
  // If price is outside the very latest pair, step back to the most recent significant leg that brackets price.
  let rangeHighSwing = highs[highs.length - 1];
  let rangeLowSwing = lows[lows.length - 1];

  if (currentPrice > rangeHighSwing.price) {
    const bracketingHigh = [...highs].reverse().find((h) => h.price >= currentPrice);
    if (bracketingHigh) rangeHighSwing = bracketingHigh;
  }
  if (currentPrice < rangeLowSwing.price) {
    const bracketingLow = [...lows].reverse().find((l) => l.price <= currentPrice);
    if (bracketingLow) rangeLowSwing = bracketingLow;
  }

  if (rangeHighSwing.price <= rangeLowSwing.price) return null;

  const rangeHigh = rangeHighSwing.price;
  const rangeLow = rangeLowSwing.price;
  const equilibrium = (rangeHigh + rangeLow) / 2;
  const span = rangeHigh - rangeLow;
  const percentInRange = ((currentPrice - rangeLow) / span) * 100;

  // ICT Optimal Trade Entry (0.618 - 0.786 retracement)
  const oteBullishZone = {
    low: Number((rangeHigh - span * 0.786).toFixed(2)),
    high: Number((rangeHigh - span * 0.618).toFixed(2)),
  };
  const oteBearishZone = {
    low: Number((rangeLow + span * 0.618).toFixed(2)),
    high: Number((rangeLow + span * 0.786).toFixed(2)),
  };
  const inOteZone =
    (currentPrice >= oteBullishZone.low && currentPrice <= oteBullishZone.high) ||
    (currentPrice >= oteBearishZone.low && currentPrice <= oteBearishZone.high);

  let zone: DealingRange["zone"] = "EQUILIBRIUM";
  if (percentInRange > 53) zone = "PREMIUM";
  else if (percentInRange < 47) zone = "DISCOUNT";

  const bullishArraysInDiscount =
    fvgs.filter((f) => f.type.startsWith("BULLISH") && f.consequentEncroachment < equilibrium).length +
    pdArrays.filter((p) => p.direction === "BULLISH" && p.midpoint < equilibrium).length;

  const bearishArraysInPremium =
    fvgs.filter((f) => f.type.startsWith("BEARISH") && f.consequentEncroachment > equilibrium).length +
    pdArrays.filter((p) => p.direction === "BEARISH" && p.midpoint > equilibrium).length;

  return {
    timeframe,
    rangeHigh,
    rangeHighTime: rangeHighSwing.time,
    rangeLow,
    rangeLowTime: rangeLowSwing.time,
    equilibrium: Number(equilibrium.toFixed(2)),
    oteBullishZone,
    oteBearishZone,
    inOteZone,
    currentPrice,
    zone,
    percentInRange: Number(percentInRange.toFixed(1)),
    distanceToEquilibrium: Number((currentPrice - equilibrium).toFixed(2)),
    bullishArraysInDiscount,
    bearishArraysInPremium,
  };
}
