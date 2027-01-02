import type {
  Candle,
  FairValueGap,
  PDArray,
  PDArrayRelevance,
  StructureEvent,
  Timeframe,
} from "../types";
import { computeAtr } from "./structure";

function classifyRelevance(
  currentPrice: number,
  lower: number,
  upper: number,
  midpoint: number,
): { distancePercent: number; relevance: PDArrayRelevance } {
  const inside = currentPrice >= lower && currentPrice <= upper;
  const dist = inside ? 0 : Math.abs(currentPrice - midpoint);
  const distancePercent = currentPrice > 0 ? Number(((dist / currentPrice) * 100).toFixed(2)) : 0;
  let relevance: PDArrayRelevance = "DISTANT_HISTORICAL";
  if (distancePercent <= 2.5) relevance = "IMMEDIATELY_ACTIONABLE";
  else if (distancePercent <= 8.0) relevance = "RELEVANT_HTF";
  return { distancePercent, relevance };
}

function scoreFvgQuality(params: {
  timeframe: Timeframe;
  mitigationStatus: FairValueGap["mitigationStatus"];
  relevance: PDArrayRelevance;
  bodySize: number;
  atr: number;
}): { qualityScore: number; causedDisplacement: boolean } {
  const { timeframe, mitigationStatus, relevance, bodySize, atr } = params;
  const causedDisplacement = atr > 0 && bodySize >= atr * 1.25;
  let score = 35;
  if (timeframe === "1D" || timeframe === "4H") score += 20;
  else if (timeframe === "1W" || timeframe === "1MO" || timeframe === "1H") score += 15;
  if (causedDisplacement) score += 20;
  if (mitigationStatus === "UNMITIGATED") score += 15;
  if (relevance === "IMMEDIATELY_ACTIONABLE") score += 10;
  return { qualityScore: Math.min(100, score), causedDisplacement };
}

export function detectFairValueGaps(
  candles: Candle[],
  timeframe: Timeframe,
  currentPrice: number,
): FairValueGap[] {
  const closed = candles.filter((c) => c.complete);
  if (closed.length < 4) return [];

  const atr = computeAtr(closed, 14);
  const fvgs: FairValueGap[] = [];

  for (let i = 1; i < closed.length - 1; i += 1) {
    const c1 = closed[i - 1];
    const c2 = closed[i];
    const c3 = closed[i + 1];

    // Bullish FVG: c1.high < c3.low (filter out micro-gaps < 0.15 * ATR)
    const minGapSize = atr > 0 ? atr * 0.15 : 0;
    if (c1.high < c3.low && c3.low - c1.high >= minGapSize && c2.close > c2.open) {
      const lower = c1.high;
      const upper = c3.low;
      const ce = (upper + lower) / 2;
      const later = closed.slice(i + 2);
      const mitigatedFully = later.some((l) => l.close < lower);
      const touched = later.some((l) => l.low <= upper);

      // If closed below, it becomes an Inverse Bearish FVG (IFVG)
      if (mitigatedFully) {
        const flippedBack = later.some((l) => l.close > upper);
        fvgs.push({
          id: `${timeframe}-BIFVG-${c2.time}`,
          type: "BEARISH_IFVG",
          upper,
          lower,
          consequentEncroachment: ce,
          formationTime: c2.time,
          timeframe,
          mitigationStatus: flippedBack ? "MITIGATED" : "UNMITIGATED",
          distanceFromPrice: Number((currentPrice - ce).toFixed(2)),
          ...classifyRelevance(currentPrice, lower, upper, ce),
        });
      } else {
        const rel = classifyRelevance(currentPrice, lower, upper, ce);
        const mitStatus = touched ? "PARTIALLY_MITIGATED" : "UNMITIGATED";
        const q = scoreFvgQuality({
          timeframe,
          mitigationStatus: mitStatus,
          relevance: rel.relevance,
          bodySize: Math.abs(c2.close - c2.open),
          atr,
        });
        fvgs.push({
          id: `${timeframe}-BFVG-${c2.time}`,
          type: "BULLISH_FVG",
          upper,
          lower,
          consequentEncroachment: ce,
          formationTime: c2.time,
          timeframe,
          mitigationStatus: mitStatus,
          distanceFromPrice: Number((currentPrice - ce).toFixed(2)),
          ...rel,
          ...q,
        });
      }
    }

    // Bearish FVG: c1.low > c3.high (filter out micro-gaps < 0.15 * ATR)
    if (c1.low > c3.high && c1.low - c3.high >= minGapSize && c2.close < c2.open) {
      const upper = c1.low;
      const lower = c3.high;
      const ce = (upper + lower) / 2;
      const later = closed.slice(i + 2);
      const mitigatedFully = later.some((l) => l.close > upper);
      const touched = later.some((l) => l.high >= lower);

      if (mitigatedFully) {
        const flippedBack = later.some((l) => l.close < lower);
        fvgs.push({
          id: `${timeframe}-BULLIFVG-${c2.time}`,
          type: "BULLISH_IFVG",
          upper,
          lower,
          consequentEncroachment: ce,
          formationTime: c2.time,
          timeframe,
          mitigationStatus: flippedBack ? "MITIGATED" : "UNMITIGATED",
          distanceFromPrice: Number((currentPrice - ce).toFixed(2)),
          ...classifyRelevance(currentPrice, lower, upper, ce),
        });
      } else {
        const rel = classifyRelevance(currentPrice, lower, upper, ce);
        const mitStatus = touched ? "PARTIALLY_MITIGATED" : "UNMITIGATED";
        const q = scoreFvgQuality({
          timeframe,
          mitigationStatus: mitStatus,
          relevance: rel.relevance,
          bodySize: Math.abs(c2.close - c2.open),
          atr,
        });
        fvgs.push({
          id: `${timeframe}-BEARFVG-${c2.time}`,
          type: "BEARISH_FVG",
          upper,
          lower,
          consequentEncroachment: ce,
          formationTime: c2.time,
          timeframe,
          mitigationStatus: mitStatus,
          distanceFromPrice: Number((currentPrice - ce).toFixed(2)),
          ...rel,
          ...q,
        });
      }
    }
  }

  return fvgs
    .filter((f) => f.mitigationStatus !== "MITIGATED")
    .slice(-10);
}

export function detectPDArrays(
  candles: Candle[],
  fvgs: FairValueGap[],
  structureEvents: StructureEvent[],
  timeframe: Timeframe,
  currentPrice: number,
): PDArray[] {
  const closed = candles.filter((c) => c.complete);
  if (closed.length < 10) return [];

  const atr = computeAtr(closed, 14);
  const arrays: PDArray[] = [];

  // 1. Order Blocks & Breaker Blocks anchored to BOS/MSS events
  for (const event of structureEvents) {
    const eventIdx = closed.findIndex((c) => c.time === event.time);
    if (eventIdx < 2) continue;

    // Look back up to 6 candles for the last opposing candle before the impulse
    for (let k = eventIdx - 1; k >= Math.max(0, eventIdx - 6); k -= 1) {
      const c = closed[k];
      const isOpposing =
        event.direction === "BULLISH" ? c.close < c.open : c.close > c.open;
      if (!isOpposing) continue;

      const upper = c.high;
      const lower = c.low;
      const midpoint = (upper + lower) / 2;
      const later = closed.slice(eventIdx + 1);

      const brokenIdx = later.findIndex((l) =>
        event.direction === "BULLISH" ? l.close < lower : l.close > upper,
      );
      const broken = brokenIdx !== -1;
      const tested = later.some((l) => l.low <= upper && l.high >= lower);
      const obTimeMs = Date.parse(c.time);
      const eventTimeMs = Date.parse(event.time);
      const producedFvg = fvgs.some((f) => {
        const fMs = Date.parse(f.formationTime);
        const sameDir =
          event.direction === "BULLISH"
            ? f.type.startsWith("BULLISH")
            : f.type.startsWith("BEARISH");
        return sameDir && fMs >= obTimeMs && fMs <= eventTimeMs + Math.max(3_600_000, eventTimeMs - obTimeMs);
      });
      const rel = classifyRelevance(currentPrice, lower, upper, midpoint);

      let obScore = 35;
      if (timeframe === "1D" || timeframe === "4H") obScore += 20;
      else if (timeframe === "1W" || timeframe === "1MO" || timeframe === "1H") obScore += 15;
      if (producedFvg) obScore += 20;
      if (!tested) obScore += 15;
      if (rel.relevance === "IMMEDIATELY_ACTIONABLE") obScore += 10;

      if (broken) {
        const afterBreak = later.slice(brokenIdx + 1);
        const breakerDir = event.direction === "BULLISH" ? "BEARISH" : "BULLISH";
        const breakerMitigated = afterBreak.some((l) =>
          breakerDir === "BEARISH" ? l.close > upper : l.close < lower,
        );
        if (!breakerMitigated) {
          const breakerTested = afterBreak.some((l) => l.low <= upper && l.high >= lower);
          arrays.push({
            id: `${timeframe}-BRK-${c.time}`,
            kind: "BREAKER_BLOCK",
            direction: breakerDir,
            upper,
            lower,
            midpoint,
            formationTime: c.time,
            timeframe,
            mitigationStatus: breakerTested ? "TESTED" : "UNMITIGATED",
            justification: `Failed ${event.direction.toLowerCase()} order block after close through [${lower.toFixed(2)} - ${upper.toFixed(2)}]${producedFvg ? " with FVG" : ""}.`,
            distanceFromPrice: Number((currentPrice - midpoint).toFixed(2)),
            ...rel,
            qualityScore: Math.min(100, obScore),
          });
        }
      } else {
        arrays.push({
          id: `${timeframe}-OB-${c.time}`,
          kind: "ORDER_BLOCK",
          direction: event.direction,
          upper,
          lower,
          midpoint,
          formationTime: c.time,
          timeframe,
          mitigationStatus: tested ? "TESTED" : "UNMITIGATED",
          justification: `Last opposing candle prior to ${event.kind} at ${event.price.toFixed(2)}${producedFvg ? " (with FVG displacement)" : ""}.`,
          distanceFromPrice: Number((currentPrice - midpoint).toFixed(2)),
          ...rel,
          qualityScore: Math.min(100, obScore),
        });
      }
      break;
    }
  }

  // 2. Balanced Price Ranges (overlapping Bullish + Bearish FVGs)
  const bullishFvgs = fvgs.filter((f) => f.type === "BULLISH_FVG");
  const bearishFvgs = fvgs.filter((f) => f.type === "BEARISH_FVG");
  for (const bf of bullishFvgs) {
    for (const sf of bearishFvgs) {
      const overlapLow = Math.max(bf.lower, sf.lower);
      const overlapHigh = Math.min(bf.upper, sf.upper);
      if (overlapHigh > overlapLow) {
        const midpoint = (overlapHigh + overlapLow) / 2;
        arrays.push({
          id: `${timeframe}-BPR-${bf.formationTime}-${sf.formationTime}`,
          kind: "BALANCED_PRICE_RANGE",
          direction: currentPrice >= midpoint ? "BULLISH" : "BEARISH",
          upper: overlapHigh,
          lower: overlapLow,
          midpoint,
          formationTime: sf.formationTime,
          timeframe,
          mitigationStatus: "UNMITIGATED",
          justification: "Overlapping bullish and bearish Fair Value Gaps creating institutional BPR.",
          distanceFromPrice: Number((currentPrice - midpoint).toFixed(2)),
          ...classifyRelevance(currentPrice, overlapLow, overlapHigh, midpoint),
        });
      }
    }
  }

  // 3. Volume Imbalances (body-to-body gaps between consecutive candles) & Rejection Blocks
  for (let i = Math.max(1, closed.length - 30); i < closed.length; i += 1) {
    const prev = closed[i - 1];
    const cur = closed[i];
    const prevBodyHigh = Math.max(prev.open, prev.close);
    const prevBodyLow = Math.min(prev.open, prev.close);
    const curBodyHigh = Math.max(cur.open, cur.close);
    const curBodyLow = Math.min(cur.open, cur.close);

    if (curBodyLow > prevBodyHigh && cur.low <= prev.high) {
      const midpoint = (curBodyLow + prevBodyHigh) / 2;
      arrays.push({
        id: `${timeframe}-VI-BULL-${cur.time}`,
        kind: "VOLUME_IMBALANCE",
        direction: "BULLISH",
        upper: curBodyLow,
        lower: prevBodyHigh,
        midpoint,
        formationTime: cur.time,
        timeframe,
        mitigationStatus: "UNMITIGATED",
        justification: "Body-to-body gap up between consecutive closes/opens.",
        distanceFromPrice: Number((currentPrice - midpoint).toFixed(2)),
        ...classifyRelevance(currentPrice, prevBodyHigh, curBodyLow, midpoint),
      });
    } else if (curBodyHigh < prevBodyLow && cur.high >= prev.low) {
      const midpoint = (prevBodyLow + curBodyHigh) / 2;
      arrays.push({
        id: `${timeframe}-VI-BEAR-${cur.time}`,
        kind: "VOLUME_IMBALANCE",
        direction: "BEARISH",
        upper: prevBodyLow,
        lower: curBodyHigh,
        midpoint,
        formationTime: cur.time,
        timeframe,
        mitigationStatus: "UNMITIGATED",
        justification: "Body-to-body gap down between consecutive closes/opens.",
        distanceFromPrice: Number((currentPrice - midpoint).toFixed(2)),
        ...classifyRelevance(currentPrice, curBodyHigh, prevBodyLow, midpoint),
      });
    }

    // Rejection Block: long wick >= 1.2 * ATR
    const upperWick = cur.high - curBodyHigh;
    const lowerWick = curBodyLow - cur.low;
    if (atr > 0 && upperWick >= atr * 1.2) {
      const midpoint = (cur.high + curBodyHigh) / 2;
      arrays.push({
        id: `${timeframe}-REJ-BEAR-${cur.time}`,
        kind: "REJECTION_BLOCK",
        direction: "BEARISH",
        upper: cur.high,
        lower: curBodyHigh,
        midpoint,
        formationTime: cur.time,
        timeframe,
        mitigationStatus: "UNMITIGATED",
        justification: "Long upper institutional rejection wick above candle body.",
        distanceFromPrice: Number((currentPrice - midpoint).toFixed(2)),
        ...classifyRelevance(currentPrice, curBodyHigh, cur.high, midpoint),
      });
    } else if (atr > 0 && lowerWick >= atr * 1.2) {
      const midpoint = (curBodyLow + cur.low) / 2;
      arrays.push({
        id: `${timeframe}-REJ-BULL-${cur.time}`,
        kind: "REJECTION_BLOCK",
        direction: "BULLISH",
        upper: curBodyLow,
        lower: cur.low,
        midpoint,
        formationTime: cur.time,
        timeframe,
        mitigationStatus: "UNMITIGATED",
        justification: "Long lower institutional rejection wick below candle body.",
        distanceFromPrice: Number((currentPrice - midpoint).toFixed(2)),
        ...classifyRelevance(currentPrice, cur.low, curBodyLow, midpoint),
      });
    }
  }

  return arrays.slice(-12);
}
