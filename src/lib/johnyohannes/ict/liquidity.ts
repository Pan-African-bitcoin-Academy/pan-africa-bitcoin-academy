import type {
  Candle,
  LiquidityPool,
  LiquidityStatus,
  LiquiditySweep,
  StructureEvent,
  SwingPoint,
  Timeframe,
} from "../types";

function evaluatePoolStatus(
  poolPrice: number,
  evalStartTime: string,
  side: "BSL" | "SSL",
  candles: Candle[],
  inclusiveStart = false,
): { status: LiquidityStatus; sweepCandle: Candle | null; reclaimed: boolean; closedBeyond: boolean } {
  const poolMs = Date.parse(evalStartTime);
  const after = candles.filter((c) => {
    const t = Date.parse(c.time);
    return inclusiveStart ? t >= poolMs : t > poolMs;
  });

  let status: LiquidityStatus = "UNTOUCHED";
  let sweepCandle: Candle | null = null;
  let reclaimed = false;
  let closedBeyond = false;

  for (let i = 0; i < after.length; i += 1) {
    const c = after[i];
    if (side === "BSL" && c.high > poolPrice) {
      if (!sweepCandle) sweepCandle = c;
      if (c.close > poolPrice) {
        closedBeyond = true;
        status = "BROKEN";
      } else {
        reclaimed = true;
        status = "SWEPT";
      }
    } else if (side === "SSL" && c.low < poolPrice) {
      if (!sweepCandle) sweepCandle = c;
      if (c.close < poolPrice) {
        closedBeyond = true;
        status = "BROKEN";
      } else {
        reclaimed = true;
        status = "SWEPT";
      }
    } else if (sweepCandle && status === "BROKEN") {
      // Check if later candle reclaimed back inside the level
      if (side === "BSL" && c.close < poolPrice) {
        reclaimed = true;
        status = "RECLAIMED";
      } else if (side === "SSL" && c.close > poolPrice) {
        reclaimed = true;
        status = "RECLAIMED";
      }
    }
  }

  return { status, sweepCandle, reclaimed, closedBeyond };
}

function getEqualLevelTolerance(tf: Timeframe): number {
  if (tf === "1D" || tf === "1W" || tf === "1MO") return 0.0015;
  if (tf === "4H") return 0.0008;
  return 0.0005;
}

function detectEqualLevels(
  swings: SwingPoint[],
  type: "HIGH" | "LOW",
  tolerancePct = 0.0012,
): SwingPoint[][] {
  const filtered = swings.filter((s) => s.type === type);
  const groups: SwingPoint[][] = [];
  for (let i = 0; i < filtered.length; i += 1) {
    for (let j = i + 1; j < filtered.length; j += 1) {
      const a = filtered[i];
      const b = filtered[j];
      const diffPct = Math.abs(a.price - b.price) / a.price;
      if (diffPct <= tolerancePct && Math.abs(b.index - a.index) >= 3) {
        groups.push([a, b]);
        break;
      }
    }
  }
  return groups.slice(-3);
}

export function detectLiquidityPools(params: {
  currentPrice: number;
  dailyCandles: Candle[];
  weeklyCandles: Candle[];
  monthlyCandles: Candle[];
  intradayCandles: Candle[];
  swingsByTimeframe: Partial<Record<Timeframe, SwingPoint[]>>;
  sessionLevels?: { label: string; high: number | null; low: number | null; time: string }[];
  structureEvents: StructureEvent[];
}): {
  pools: LiquidityPool[];
  sweeps: LiquiditySweep[];
  nearestBsl: LiquidityPool | null;
  nearestSsl: LiquidityPool | null;
} {
  const {
    currentPrice,
    dailyCandles,
    weeklyCandles,
    monthlyCandles,
    intradayCandles,
    swingsByTimeframe,
    sessionLevels = [],
    structureEvents,
  } = params;

  const pools: LiquidityPool[] = [];
  const sweeps: LiquiditySweep[] = [];

  const addPool = (
    side: "BSL" | "SSL",
    category: LiquidityPool["category"],
    label: string,
    price: number,
    time: string,
    timeframe: Timeframe,
    evalCandles: Candle[],
    evalStartTime = time,
    inclusiveStart = false,
  ) => {
    const evalResult = evaluatePoolStatus(price, evalStartTime, side, evalCandles, inclusiveStart);
    const distanceFromPrice = side === "BSL" ? price - currentPrice : currentPrice - price;
    const distancePercent = currentPrice > 0 ? (distanceFromPrice / currentPrice) * 100 : 0;

    let hierarchyTier: LiquidityPool["hierarchyTier"] = "INTERNAL_RANGE";
    let priorityRank = 50;
    if (category === "PMH" || category === "PML" || category === "PWH" || category === "PWL") {
      hierarchyTier = "EXTERNAL_HTF";
      priorityRank = 100;
    } else if (category === "PDH" || category === "PDL") {
      hierarchyTier = "PERIOD_KEY";
      priorityRank = 90;
    } else if (category === "EQUAL_HIGHS" || category === "EQUAL_LOWS") {
      hierarchyTier = "EQUAL_POOL";
      priorityRank = 80;
    } else if (category === "SWING_HIGH" || category === "SWING_LOW") {
      hierarchyTier = timeframe === "1D" ? "EXTERNAL_HTF" : "INTERNAL_RANGE";
      priorityRank = timeframe === "1D" ? 85 : timeframe === "4H" ? 70 : 55;
    } else if (category === "SESSION_HIGH" || category === "SESSION_LOW") {
      hierarchyTier = "SESSION_POOL";
      priorityRank = 65;
    }

    pools.push({
      id: `${timeframe}-${category}-${time}`,
      side,
      category,
      label,
      price,
      time,
      timeframe,
      status: evalResult.status,
      distanceFromPrice: Number(distanceFromPrice.toFixed(2)),
      distancePercent: Number(distancePercent.toFixed(3)),
      hierarchyTier,
      priorityRank,
      relevance: Math.abs(distancePercent) <= 5.0 ? "ACTIONABLE" : "DISTANT_HISTORICAL",
    });

    if (evalResult.sweepCandle) {
      const sweepTimeMs = Date.parse(evalResult.sweepCandle.time);
      const mssAfter = structureEvents.some(
        (e) =>
          e.kind === "MSS" &&
          Date.parse(e.time) >= sweepTimeMs &&
          ((side === "BSL" && e.direction === "BEARISH") ||
            (side === "SSL" && e.direction === "BULLISH")),
      );
      const isSweep = !evalResult.closedBeyond || evalResult.reclaimed || mssAfter;
      sweeps.push({
        id: `SWEEP-${timeframe}-${category}-${evalResult.sweepCandle.time}`,
        side,
        levelSwept: price,
        label,
        sweepTime: evalResult.sweepCandle.time,
        timeframe,
        closedBeyond: evalResult.closedBeyond,
        reclaimed: evalResult.reclaimed,
        displacementFollowed: mssAfter,
        mssFollowed: mssAfter,
        oppositeLiquidityTargeted: isSweep,
        classification: isSweep ? "LIQUIDITY_SWEEP" : "CONTINUATION_BREAKOUT",
      });
    }
  };

  // Previous Day High / Low (evaluate strictly after previous day ends)
  const closedDaily = dailyCandles.filter((c) => c.complete);
  if (closedDaily.length >= 1) {
    const pd = closedDaily[closedDaily.length - 1];
    const nextDayStart = new Date(Date.parse(pd.time) + 86_400_000).toISOString();
    const curDay = dailyCandles[dailyCandles.length - 1];
    const evalStart = !curDay.complete ? curDay.time : nextDayStart;
    addPool("BSL", "PDH", "Previous Day High (PDH)", pd.high, pd.time, "1D", intradayCandles, evalStart, true);
    addPool("SSL", "PDL", "Previous Day Low (PDL)", pd.low, pd.time, "1D", intradayCandles, evalStart, true);
  }

  // Previous Week High / Low (evaluate strictly against candles after that week ended)
  const closedWeekly = weeklyCandles.filter((c) => c.complete);
  if (closedWeekly.length >= 1) {
    const pw = closedWeekly[closedWeekly.length - 1];
    const nextWeekStart = new Date(Date.parse(pw.time) + 7 * 86_400_000).toISOString();
    const curWeek = weeklyCandles[weeklyCandles.length - 1];
    const evalStart = !curWeek.complete ? curWeek.time : nextWeekStart;
    addPool("BSL", "PWH", "Previous Week High (PWH)", pw.high, pw.time, "1W", dailyCandles, evalStart, true);
    addPool("SSL", "PWL", "Previous Week Low (PWL)", pw.low, pw.time, "1W", dailyCandles, evalStart, true);
  }

  // Previous Month High / Low (evaluate strictly against candles after that month ended)
  const closedMonthly = monthlyCandles.filter((c) => c.complete);
  if (closedMonthly.length >= 1) {
    const pm = closedMonthly[closedMonthly.length - 1];
    const pmDate = new Date(pm.time);
    const nextMonthStart = new Date(Date.UTC(pmDate.getUTCFullYear(), pmDate.getUTCMonth() + 1, 1)).toISOString();
    const curMonth = monthlyCandles[monthlyCandles.length - 1];
    const evalStart = !curMonth.complete ? curMonth.time : nextMonthStart;
    addPool("BSL", "PMH", "Previous Month High (PMH)", pm.high, pm.time, "1MO", dailyCandles, evalStart, true);
    addPool("SSL", "PML", "Previous Month Low (PML)", pm.low, pm.time, "1MO", dailyCandles, evalStart, true);
  }

  // Major swing highs/lows & Equal highs/lows across 1D, 4H, 1H
  const timeframesToScan: { tf: Timeframe; candles: Candle[] }[] = [
    { tf: "1D", candles: dailyCandles },
    { tf: "4H", candles: intradayCandles },
    { tf: "1H", candles: intradayCandles },
  ];

  for (const { tf, candles } of timeframesToScan) {
    const swings = swingsByTimeframe[tf] ?? [];
    const tol = getEqualLevelTolerance(tf);
    for (const eqHigh of detectEqualLevels(swings, "HIGH", tol)) {
      const level = Math.max(eqHigh[0].price, eqHigh[1].price);
      addPool("BSL", "EQUAL_HIGHS", `${tf} Equal Highs (EQH)`, level, eqHigh[1].time, tf, candles);
    }
    for (const eqLow of detectEqualLevels(swings, "LOW", tol)) {
      const level = Math.min(eqLow[0].price, eqLow[1].price);
      addPool("SSL", "EQUAL_LOWS", `${tf} Equal Lows (EQL)`, level, eqLow[1].time, tf, candles);
    }
    const recentSwings = swings.filter((s) => s.tier !== "SHORT_TERM").slice(-4);
    for (const s of recentSwings) {
      if (s.type === "HIGH") {
        addPool("BSL", "SWING_HIGH", `${tf} Swing High`, s.price, s.time, tf, candles);
      } else {
        addPool("SSL", "SWING_LOW", `${tf} Swing Low`, s.price, s.time, tf, candles);
      }
    }
  }

  for (const sess of sessionLevels) {
    if (sess.high != null) {
      addPool("BSL", "SESSION_HIGH", `${sess.label} High`, sess.high, sess.time, "15M", intradayCandles);
    }
    if (sess.low != null) {
      addPool("SSL", "SESSION_LOW", `${sess.label} Low`, sess.low, sess.time, "15M", intradayCandles);
    }
  }

  // Score untouched pools by combining institutional priorityRank and proximity
  const rankPoolScore = (p: LiquidityPool) => {
    const distPct = Math.abs(p.distancePercent);
    const priority = p.priorityRank ?? 50;
    return priority - distPct * 12;
  };

  const untouchedBsl = pools
    .filter((p) => p.side === "BSL" && p.price > currentPrice && p.status === "UNTOUCHED")
    .sort((a, b) => rankPoolScore(b) - rankPoolScore(a));
  const untouchedSsl = pools
    .filter((p) => p.side === "SSL" && p.price < currentPrice && p.status === "UNTOUCHED")
    .sort((a, b) => rankPoolScore(b) - rankPoolScore(a));

  const sortedSweeps = [...sweeps].sort(
    (a, b) => Date.parse(a.sweepTime) - Date.parse(b.sweepTime),
  );

  return {
    pools,
    sweeps: sortedSweeps.slice(-10),
    nearestBsl: untouchedBsl[0] ?? null,
    nearestSsl: untouchedSsl[0] ?? null,
  };
}
