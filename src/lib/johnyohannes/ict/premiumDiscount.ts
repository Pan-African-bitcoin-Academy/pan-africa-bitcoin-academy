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

  const rangeHighSwing = highs.reduce((best, s) => (s.price > best.price ? s : best), highs[0]);
  const rangeLowSwing = lows.reduce((best, s) => (s.price < best.price ? s : best), lows[0]);

  if (rangeHighSwing.price <= rangeLowSwing.price) return null;

  const rangeHigh = rangeHighSwing.price;
  const rangeLow = rangeLowSwing.price;
  const equilibrium = (rangeHigh + rangeLow) / 2;
  const span = rangeHigh - rangeLow;
  const percentInRange = ((currentPrice - rangeLow) / span) * 100;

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
    currentPrice,
    zone,
    percentInRange: Number(percentInRange.toFixed(1)),
    distanceToEquilibrium: Number((currentPrice - equilibrium).toFixed(2)),
    bullishArraysInDiscount,
    bearishArraysInPremium,
  };
}
