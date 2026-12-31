import type {
  BiasDirection,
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
  parentDirection?: BiasDirection;
  parentRange?: { high: number; low: number } | null;
}): DealingRange | null {
  const { timeframe, swings, currentPrice, fvgs, pdArrays, parentDirection, parentRange } = params;
  const sigHighs = swings.filter((s) => s.type === "HIGH" && s.tier !== "SHORT_TERM");
  const sigLows = swings.filter((s) => s.type === "LOW" && s.tier !== "SHORT_TERM");

  const highs = sigHighs.length > 0 ? sigHighs : swings.filter((s) => s.type === "HIGH");
  const lows = sigLows.length > 0 ? sigLows : swings.filter((s) => s.type === "LOW");
  if (highs.length === 0 || lows.length === 0) return null;

  // Use the most recent confirmed swing high and swing low defining the current dealing leg.
  // If price is outside the very latest pair, step back to the most recent significant leg that brackets price.
  let rangeHighSwing = highs[highs.length - 1];
  let rangeLowSwing = lows[lows.length - 1];
  let steppedBack = false;

  if (currentPrice > rangeHighSwing.price) {
    const bracketingHigh = [...highs].reverse().find((h) => h.price >= currentPrice);
    if (bracketingHigh) {
      rangeHighSwing = bracketingHigh;
      steppedBack = true;
    }
  }
  if (currentPrice < rangeLowSwing.price) {
    const bracketingLow = [...lows].reverse().find((l) => l.price <= currentPrice);
    if (bracketingLow) {
      rangeLowSwing = bracketingLow;
      steppedBack = true;
    }
  }

  if (rangeHighSwing.price <= rangeLowSwing.price) return null;

  const rangeHigh = rangeHighSwing.price;
  const rangeLow = rangeLowSwing.price;
  const highTimeMs = Date.parse(rangeHighSwing.time);
  const lowTimeMs = Date.parse(rangeLowSwing.time);
  const legDirection: DealingRange["legDirection"] =
    highTimeMs > lowTimeMs ? "BULLISH_LEG" : "BEARISH_LEG";

  const highViolated = currentPrice > rangeHigh;
  const lowViolated = currentPrice < rangeLow;
  const isValid = !highViolated && !lowViolated;

  const isInsideParent =
    parentRange != null && rangeHigh <= parentRange.high && rangeLow >= parentRange.low;

  let legClassification: DealingRange["legClassification"] =
    legDirection === "BULLISH_LEG" ? "BULLISH_EXPANSION_LEG" : "BEARISH_EXPANSION_LEG";

  if (isInsideParent && parentDirection && parentDirection !== "NEUTRAL") {
    if (parentDirection === "BEARISH") {
      legClassification =
        legDirection === "BEARISH_LEG" ? "BEARISH_EXPANSION_LEG" : "BULLISH_RETRACEMENT_LEG";
    } else {
      legClassification =
        legDirection === "BULLISH_LEG" ? "BULLISH_EXPANSION_LEG" : "BEARISH_RETRACEMENT_LEG";
    }
  } else if (isInsideParent) {
    legClassification = "INTERNAL_RANGE";
  }

  const selectionReason = [
    `Anchored to most recent ${sigHighs.length > 0 ? "significant (intermediate/external)" : "short-term"} ${legDirection === "BULLISH_LEG" ? "low-to-high" : "high-to-low"} leg`,
    steppedBack ? "(stepped back to bracket current price)" : "",
    isInsideParent ? "inside higher-timeframe range" : "",
  ]
    .filter(Boolean)
    .join(" ");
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
    rangeHighTier: rangeHighSwing.tier,
    rangeLow,
    rangeLowTime: rangeLowSwing.time,
    rangeLowTier: rangeLowSwing.tier,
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
    legDirection,
    legClassification,
    highViolated,
    lowViolated,
    isValid,
    selectionReason,
  };
}
