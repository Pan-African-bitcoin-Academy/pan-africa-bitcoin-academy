import type {
  BiasDirection,
  Candle,
  DisplacementEvent,
  StructureEvent,
  SwingPoint,
  Timeframe,
} from "../types";

export function computeAtr(candles: Candle[], period = 14): number {
  if (candles.length < 2) return 0;
  const start = Math.max(1, candles.length - period);
  let sum = 0;
  let count = 0;
  for (let i = start; i < candles.length; i += 1) {
    const cur = candles[i];
    const prev = candles[i - 1];
    const tr = Math.max(
      cur.high - cur.low,
      Math.abs(cur.high - prev.close),
      Math.abs(cur.low - prev.close),
    );
    sum += tr;
    count += 1;
  }
  return count > 0 ? sum / count : 0;
}

/**
 * Identifies confirmed fractal swing highs and lows without look-ahead noise.
 * Uses a 2-bar pivot on each side for short-term swings and promotes 4-bar pivots
 * to intermediate-term, plus highest/lowest in window as external range points.
 */
export function detectSwingPoints(candles: Candle[], timeframe: Timeframe): SwingPoint[] {
  const closed = candles.filter((c) => c.complete);
  if (closed.length < 7) return [];

  const swings: SwingPoint[] = [];
  const leftRightShort = 2;
  const leftRightIntermediate = 4;

  for (let i = leftRightShort; i < closed.length - leftRightShort; i += 1) {
    const c = closed[i];
    let isShortHigh = true;
    let isShortLow = true;

    for (let j = 1; j <= leftRightShort; j += 1) {
      if (closed[i - j].high >= c.high || closed[i + j].high > c.high) isShortHigh = false;
      if (closed[i - j].low <= c.low || closed[i + j].low < c.low) isShortLow = false;
    }

    if (isShortHigh) {
      let isInter = i >= leftRightIntermediate && i < closed.length - leftRightIntermediate;
      if (isInter) {
        for (let j = 1; j <= leftRightIntermediate; j += 1) {
          if (closed[i - j].high >= c.high || closed[i + j].high > c.high) {
            isInter = false;
            break;
          }
        }
      }
      swings.push({
        id: `${timeframe}-SH-${c.time}`,
        type: "HIGH",
        tier: isInter ? "INTERMEDIATE" : "SHORT_TERM",
        price: c.high,
        time: c.time,
        index: i,
        timeframe,
      });
    }

    if (isShortLow) {
      let isInter = i >= leftRightIntermediate && i < closed.length - leftRightIntermediate;
      if (isInter) {
        for (let j = 1; j <= leftRightIntermediate; j += 1) {
          if (closed[i - j].low <= c.low || closed[i + j].low < c.low) {
            isInter = false;
            break;
          }
        }
      }
      swings.push({
        id: `${timeframe}-SL-${c.time}`,
        type: "LOW",
        tier: isInter ? "INTERMEDIATE" : "SHORT_TERM",
        price: c.low,
        time: c.time,
        index: i,
        timeframe,
      });
    }
  }

  // Mark external range high & low from intermediate (or all) swings
  const highs = swings.filter((s) => s.type === "HIGH");
  const lows = swings.filter((s) => s.type === "LOW");
  if (highs.length > 0) {
    const extHigh = highs.reduce((best, s) => (s.price > best.price ? s : best), highs[0]);
    extHigh.tier = "EXTERNAL";
  }
  if (lows.length > 0) {
    const extLow = lows.reduce((best, s) => (s.price < best.price ? s : best), lows[0]);
    extLow.tier = "EXTERNAL";
  }

  return swings;
}

/**
 * Detects BOS (trend continuation), MSS (trend reversal), and CISD
 * (body close through an opposing impulse candle's open).
 */
export function detectMarketStructure(
  candles: Candle[],
  swings: SwingPoint[],
  timeframe: Timeframe,
): {
  events: StructureEvent[];
  displacements: DisplacementEvent[];
  direction: BiasDirection;
  swingDirection: BiasDirection;
  deliveryState: "EXPANSION" | "RETRACEMENT" | "MSS_SHIFT" | "CONSOLIDATING";
  structureLabel: string;
} {
  const closed = candles.filter((c) => c.complete);
  if (closed.length < 10 || swings.length < 4) {
    return {
      events: [],
      displacements: [],
      direction: "NEUTRAL",
      swingDirection: "NEUTRAL",
      deliveryState: "CONSOLIDATING",
      structureLabel: "Insufficient swing history",
    };
  }

  const atr = computeAtr(closed, 14);
  const events: StructureEvent[] = [];
  const displacements: DisplacementEvent[] = [];

  // Use intermediate/external swings when available, else short-term
  const sigHighs = swings.filter((s) => s.type === "HIGH" && s.tier !== "SHORT_TERM");
  const sigLows = swings.filter((s) => s.type === "LOW" && s.tier !== "SHORT_TERM");
  const activeHighs = sigHighs.length >= 2 ? sigHighs : swings.filter((s) => s.type === "HIGH");
  const activeLows = sigLows.length >= 2 ? sigLows : swings.filter((s) => s.type === "LOW");

  let trend: BiasDirection = "NEUTRAL";
  const brokenSwingIds = new Set<string>();

  for (let i = 3; i < closed.length; i += 1) {
    const candle = closed[i];
    const priorHighs = activeHighs.filter((h) => h.index < i && !brokenSwingIds.has(h.id));
    const priorLows = activeLows.filter((l) => l.index < i && !brokenSwingIds.has(l.id));

    const lastHigh = priorHighs[priorHighs.length - 1];
    const lastLow = priorLows[priorLows.length - 1];

    if (lastHigh && candle.close > lastHigh.price) {
      for (const h of priorHighs) {
        if (candle.close > h.price) brokenSwingIds.add(h.id);
      }
      const kind: "BOS" | "MSS" = trend === "BEARISH" ? "MSS" : "BOS";
      trend = "BULLISH";
      events.push({
        id: `${timeframe}-${kind}-BULL-${candle.time}`,
        kind,
        direction: "BULLISH",
        price: lastHigh.price,
        time: candle.time,
        timeframe,
        brokenSwingTime: lastHigh.time,
        significance:
          kind === "MSS"
            ? `Body close above ${lastHigh.tier.toLowerCase()} swing high (${lastHigh.price.toFixed(2)}) shifted structure bullish.`
            : `Body close above swing high (${lastHigh.price.toFixed(2)}) confirmed bullish continuation (BOS).`,
      });
    } else if (lastLow && candle.close < lastLow.price) {
      for (const l of priorLows) {
        if (candle.close < l.price) brokenSwingIds.add(l.id);
      }
      const kind: "BOS" | "MSS" = trend === "BULLISH" ? "MSS" : "BOS";
      trend = "BEARISH";
      events.push({
        id: `${timeframe}-${kind}-BEAR-${candle.time}`,
        kind,
        direction: "BEARISH",
        price: lastLow.price,
        time: candle.time,
        timeframe,
        brokenSwingTime: lastLow.time,
        significance:
          kind === "MSS"
            ? `Body close below ${lastLow.tier.toLowerCase()} swing low (${lastLow.price.toFixed(2)}) shifted structure bearish.`
            : `Body close below swing low (${lastLow.price.toFixed(2)}) confirmed bearish continuation (BOS).`,
      });
    }

    // Displacement detection: strong body dominance + ATR multiple + FVG or structure break
    const range = candle.high - candle.low;
    const body = Math.abs(candle.close - candle.open);
    const bodyRatio = range > 0 ? body / range : 0;
    const atrMultiple = atr > 0 ? range / atr : 0;

    if (atr > 0 && bodyRatio >= 0.62 && atrMultiple >= 1.45) {
      const dir: "BULLISH" | "BEARISH" = candle.close > candle.open ? "BULLISH" : "BEARISH";
      const prev = closed[i - 1];
      const next = i + 1 < closed.length ? closed[i + 1] : null;
      const createdFvg = next
        ? dir === "BULLISH"
          ? prev.high < next.low
          : prev.low > next.high
        : false;
      const brokeStructure = events.some((e) => e.time === candle.time);

      if (createdFvg || brokeStructure) {
        const midpoint = (candle.high + candle.low) / 2;
        const retraced = closed
          .slice(i + 1)
          .some((later) => (dir === "BULLISH" ? later.low <= midpoint : later.high >= midpoint));
        const closingPosition =
          range > 0 ? Number((((candle.close - candle.low) / range) * 100).toFixed(1)) : 50;
        const nextTwo = closed.slice(i + 1, i + 3);
        const followThroughMaintained =
          nextTwo.length === 0
            ? true
            : nextTwo.every((later) =>
                dir === "BULLISH" ? later.close >= midpoint : later.close <= midpoint,
              );

        let qualityScore = 30;
        if (bodyRatio >= 0.72) qualityScore += 15;
        if (atrMultiple >= 1.8) qualityScore += 15;
        if (createdFvg) qualityScore += 15;
        if (brokeStructure) qualityScore += 15;
        if (followThroughMaintained) qualityScore += 10;

        displacements.push({
          id: `${timeframe}-DISP-${candle.time}`,
          direction: dir,
          startTime: candle.time,
          endTime: candle.time,
          high: candle.high,
          low: candle.low,
          bodyRatio: Number(bodyRatio.toFixed(2)),
          atrMultiple: Number(atrMultiple.toFixed(2)),
          closingPosition,
          followThroughMaintained,
          qualityScore: Math.min(100, qualityScore),
          createdFvg,
          brokeStructure,
          retraced,
          classification: brokeStructure
            ? events.find((e) => e.time === candle.time)?.kind === "MSS"
              ? "REVERSAL"
              : "CONTINUATION"
            : "IMPULSE",
          timeframe,
        });
      }
    }
  }

  // True ICT CISD: body close through the opening price of the start of the opposing candle delivery series
  const recent = closed.slice(-15);
  if (recent.length >= 4) {
    const latest = recent[recent.length - 1];
    if (latest.close > latest.open) {
      let idx = recent.length - 2;
      while (idx >= 0 && recent[idx].close >= recent[idx].open) idx -= 1;
      if (idx >= 0) {
        while (idx > 0 && recent[idx - 1].close < recent[idx - 1].open) idx -= 1;
        const seriesOrigin = recent[idx];
        if (latest.close > seriesOrigin.open) {
          events.push({
            id: `${timeframe}-CISD-BULL-${latest.time}`,
            kind: "CISD",
            direction: "BULLISH",
            price: seriesOrigin.open,
            time: latest.time,
            timeframe,
            brokenSwingTime: seriesOrigin.time,
            significance: `Bullish CISD: candle closed above opposing bearish delivery origin (${seriesOrigin.open.toFixed(2)}).`,
          });
        }
      }
    } else if (latest.close < latest.open) {
      let idx = recent.length - 2;
      while (idx >= 0 && recent[idx].close <= recent[idx].open) idx -= 1;
      if (idx >= 0) {
        while (idx > 0 && recent[idx - 1].close > recent[idx - 1].open) idx -= 1;
        const seriesOrigin = recent[idx];
        if (latest.close < seriesOrigin.open) {
          events.push({
            id: `${timeframe}-CISD-BEAR-${latest.time}`,
            kind: "CISD",
            direction: "BEARISH",
            price: seriesOrigin.open,
            time: latest.time,
            timeframe,
            brokenSwingTime: seriesOrigin.time,
            significance: `Bearish CISD: candle closed below opposing bullish delivery origin (${seriesOrigin.open.toFixed(2)}).`,
          });
        }
      }
    }
  }

  // Build readable HH/HL/LH/LL swing label and reconcile with latest BOS/MSS delivery
  const lastTwoHighs = activeHighs.slice(-2);
  const lastTwoLows = activeLows.slice(-2);
  let swingDirection: BiasDirection = "NEUTRAL";
  let swingBase = "Consolidating / Ranging";
  if (lastTwoHighs.length === 2 && lastTwoLows.length === 2) {
    const hh = lastTwoHighs[1].price > lastTwoHighs[0].price;
    const hl = lastTwoLows[1].price > lastTwoLows[0].price;
    const lh = lastTwoHighs[1].price < lastTwoHighs[0].price;
    const ll = lastTwoLows[1].price < lastTwoLows[0].price;
    if (hh && hl) {
      swingDirection = "BULLISH";
      swingBase = "Bullish Swing (HH + HL)";
    } else if (lh && ll) {
      swingDirection = "BEARISH";
      swingBase = "Bearish Swing (LH + LL)";
    } else if (hh && ll) {
      swingBase = "Expanding / Volatile";
    } else if (lh && hl) {
      swingBase = "Contracting / Range";
    }
  }

  const latestEvent = events[events.length - 1];
  let deliveryState: "EXPANSION" | "RETRACEMENT" | "MSS_SHIFT" | "CONSOLIDATING" = "CONSOLIDATING";
  let structureLabel = swingBase;

  if (swingDirection !== "NEUTRAL" && trend !== "NEUTRAL" && swingDirection !== trend) {
    deliveryState = latestEvent?.kind === "MSS" ? "MSS_SHIFT" : "RETRACEMENT";
    structureLabel = `${swingBase} · ${trend === "BULLISH" ? "Bullish" : "Bearish"} ${latestEvent?.kind ?? "Retracement"}`;
  } else if (trend !== "NEUTRAL") {
    deliveryState = "EXPANSION";
  }

  return {
    events: events.slice(-12),
    displacements: displacements.slice(-8),
    direction: trend,
    swingDirection,
    deliveryState,
    structureLabel,
  };
}
