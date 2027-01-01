import type {
  BiasDirection,
  BiasLifecycleState,
  ConfidenceLevel,
  ConsistencyCheckReport,
  DataQualityReport,
  DealingRange,
  DecisionMatrix,
  DirectionalBiasResult,
  FairValueGap,
  LiquidityPool,
  LiquiditySweep,
  MacroSnapshot,
  MarketRegime,
  PDArray,
  ScenarioPlan,
  SessionAnalysis,
  SetupConfirmationTracker,
  Timeframe,
  TimeframeAnalysis,
} from "../types";
import { formatEatTimestamp } from "./sessions";

const TF_WEIGHTS: Record<Timeframe, number> = {
  "1MO": 3.0,
  "1W": 3.0,
  "1D": 2.5,
  "4H": 1.5,
  "1H": 1.0,
  "30M": 0.5,
  "15M": 0.5,
  "5M": 0.0, // Entry confirmation only, never drives directional bias
  "1M": 0.0, // Execution refinement only
};

function summarizeGroup(analyses: TimeframeAnalysis[], tfs: Timeframe[]): string {
  return tfs
    .map((tf) => {
      const found = analyses.find((a) => a.timeframe === tf);
      return found ? `${tf}: ${found.direction}` : `${tf}: N/A`;
    })
    .join(" · ");
}

export function computeDirectionalBias(params: {
  currentPrice: number;
  provider: string;
  dataTimestamp: string;
  timeframes: TimeframeAnalysis[];
  liquidityPools: LiquidityPool[];
  sweeps: LiquiditySweep[];
  nearestBsl: LiquidityPool | null;
  nearestSsl: LiquidityPool | null;
  primaryDealingRange: DealingRange | null;
  sessions: SessionAnalysis;
  macro: MacroSnapshot;
  regime?: MarketRegime;
  quality?: DataQualityReport;
}): DirectionalBiasResult {
  const {
    currentPrice,
    provider,
    dataTimestamp,
    timeframes,
    sweeps,
    nearestBsl,
    nearestSsl,
    primaryDealingRange,
    sessions,
    macro,
    regime,
    quality,
  } = params;

  const byTf = (tf: Timeframe) => timeframes.find((a) => a.timeframe === tf);
  const monthly = byTf("1MO");
  const weekly = byTf("1W");
  const daily = byTf("1D");
  const fourHour = byTf("4H");
  const oneHour = byTf("1H");
  const fifteenMin = byTf("15M");
  const fiveMin = byTf("5M");

  let bullWeight = 0;
  let bearWeight = 0;
  let intradayBullWeight = 0;
  let intradayBearWeight = 0;
  const topReasons: string[] = [];
  const conflicts: string[] = [];

  for (const tfAnalysis of timeframes) {
    const w = TF_WEIGHTS[tfAnalysis.timeframe];
    if (w <= 0) continue;
    const isHtf = tfAnalysis.timeframe === "1MO" || tfAnalysis.timeframe === "1W" || tfAnalysis.timeframe === "1D";
    if (isHtf) {
      if (tfAnalysis.direction === "BULLISH") bullWeight += w;
      else if (tfAnalysis.direction === "BEARISH") bearWeight += w;
    } else {
      if (tfAnalysis.direction === "BULLISH") intradayBullWeight += w;
      else if (tfAnalysis.direction === "BEARISH") intradayBearWeight += w;
    }
  }

  // Cap combined intraday (4H/1H/30M/15M) contribution at 2.0 so LTFs never override 1W+1D
  bullWeight += Math.min(2.0, intradayBullWeight);
  bearWeight += Math.min(2.0, intradayBearWeight);

  // Higher-timeframe conflict check (Monthly/Weekly/Daily)
  const htfDirs = [monthly?.direction, weekly?.direction, daily?.direction].filter(
    (d): d is BiasDirection => d === "BULLISH" || d === "BEARISH",
  );
  const hasHtfBull = htfDirs.includes("BULLISH");
  const hasHtfBear = htfDirs.includes("BEARISH");
  if (hasHtfBull && hasHtfBear) {
    conflicts.push(
      `Higher-timeframe conflict: ${summarizeGroup(timeframes, ["1MO", "1W", "1D"])}.`,
    );
  }

  // ICT Daily Candle Profile: Previous Daily Close vs Prior Day High/Low (Continuation vs Sweep/Rejection)
  if (
    daily?.previousPeriodHigh != null &&
    daily.previousPeriodLow != null &&
    daily.previousPeriodClose != null &&
    daily.priorToPreviousHigh != null &&
    daily.priorToPreviousLow != null
  ) {
    if (daily.previousPeriodClose > daily.priorToPreviousHigh) {
      bullWeight += 0.75;
      topReasons.push(
        `Prior daily candle closed above previous PDH (${daily.priorToPreviousHigh.toFixed(2)}), confirming bullish expansion.`,
      );
    } else if (daily.previousPeriodHigh > daily.priorToPreviousHigh && daily.previousPeriodClose < daily.priorToPreviousHigh) {
      bearWeight += 0.75;
      topReasons.push(
        `Prior daily candle swept PDH (${daily.priorToPreviousHigh.toFixed(2)}) and closed back inside — bearish sweep profile.`,
      );
    } else if (daily.previousPeriodClose < daily.priorToPreviousLow) {
      bearWeight += 0.75;
      topReasons.push(
        `Prior daily candle closed below previous PDL (${daily.priorToPreviousLow.toFixed(2)}), confirming bearish expansion.`,
      );
    } else if (daily.previousPeriodLow < daily.priorToPreviousLow && daily.previousPeriodClose > daily.priorToPreviousLow) {
      bullWeight += 0.75;
      topReasons.push(
        `Prior daily candle swept PDL (${daily.priorToPreviousLow.toFixed(2)}) and closed back inside — bullish sweep profile.`,
      );
    }
  }

  // Recent sweep + MSS alignment
  const latestSweep = sweeps[sweeps.length - 1] ?? null;
  if (latestSweep?.classification === "LIQUIDITY_SWEEP") {
    if (latestSweep.side === "SSL" && latestSweep.mssFollowed) {
      bullWeight += 1.5;
      topReasons.push(
        `Sell-side liquidity (${latestSweep.label} at ${latestSweep.levelSwept.toFixed(2)}) was swept and followed by a bullish MSS.`,
      );
    } else if (latestSweep.side === "BSL" && latestSweep.mssFollowed) {
      bearWeight += 1.5;
      topReasons.push(
        `Buy-side liquidity (${latestSweep.label} at ${latestSweep.levelSwept.toFixed(2)}) was swept and followed by a bearish MSS.`,
      );
    }
  }

  // SMT Divergence supporting evidence (Gold vs Silver & Gold vs DXY — never standalone signal)
  if (macro.silverSmt?.divergence) {
    topReasons.push(macro.silverSmt.divergence);
    if (macro.silverSmt.divergence.startsWith("Bullish Silver SMT")) bullWeight += 0.5;
    else if (macro.silverSmt.divergence.startsWith("Bearish Silver SMT")) bearWeight += 0.5;
  }
  if (macro.dxy.smtDivergence) {
    conflicts.push(macro.dxy.smtDivergence);
  }

  // Macro alignment (only mention real yields if 10Y TIPS data is actually available)
  const hasRealYield = macro.yields.realYield10YTips.value !== null;
  const macroLabel = [
    macro.dxy.available ? "DXY" : null,
    macro.yields.available ? (hasRealYield ? "US real yields" : "US 10Y nominal yield") : null,
  ]
    .filter(Boolean)
    .join(" / ");

  if (macro.fundamentalAlignment === "SUPPORTS_BULLISH") {
    bullWeight += 1.0;
    topReasons.push(`Macro environment (${macroLabel || "macro"}) supports higher Gold prices.`);
  } else if (macro.fundamentalAlignment === "SUPPORTS_BEARISH") {
    bearWeight += 1.0;
    topReasons.push(`Macro environment (${macroLabel || "macro"}) creates headwinds for Gold.`);
  } else if (macro.fundamentalAlignment === "CONFLICTING") {
    conflicts.push("Macro signals (DXY vs Treasury yields) are mixed.");
  }

  // Determine Primary Bias (strict institutional gate: require >= 3.5 net score and no 1W vs 1D opposition)
  const netScore = bullWeight - bearWeight;
  const weeklyDailyOppose =
    (weekly?.direction === "BULLISH" && daily?.direction === "BEARISH") ||
    (weekly?.direction === "BEARISH" && daily?.direction === "BULLISH");

  let primaryBias: BiasDirection = "NEUTRAL";
  if (weeklyDailyOppose) {
    primaryBias = "NEUTRAL";
    conflicts.push("Weekly and Daily structures are directly opposed — holding NEUTRAL until HTF alignment.");
  } else if (netScore >= 3.5 && daily?.direction !== "BEARISH") {
    primaryBias = "BULLISH";
  } else if (netScore <= -3.5 && daily?.direction !== "BULLISH") {
    primaryBias = "BEARISH";
  } else {
    primaryBias = "NEUTRAL";
    if (Math.abs(netScore) < 3.5) {
      conflicts.push("Net multi-timeframe structural edge (< 3.5) is insufficient to force a directional bias.");
    }
  }

  // Confidence level (qualitative, never a fake percentage probability)
  const htfAligned = htfDirs.length >= 2 && !(hasHtfBull && hasHtfBear);
  const intradayAligned =
    (fourHour?.direction === primaryBias || oneHour?.direction === primaryBias) &&
    primaryBias !== "NEUTRAL";

  let confidence: ConfidenceLevel = "LOW";
  if (primaryBias !== "NEUTRAL" && htfAligned && intradayAligned && conflicts.length === 0) {
    confidence = "HIGH";
  } else if (primaryBias !== "NEUTRAL" && (htfAligned || Math.abs(netScore) >= 4)) {
    confidence = "MEDIUM";
  }

  if (daily && daily.direction !== "NEUTRAL") {
    topReasons.unshift(`Daily structure is ${daily.direction} (${daily.structureLabel}).`);
  }
  if (weekly && weekly.direction !== "NEUTRAL") {
    topReasons.push(`Weekly structure is ${weekly.direction} (${weekly.structureLabel}).`);
  }
  if (primaryDealingRange) {
    const oteNote = primaryDealingRange.inOteZone ? " [IN OTE 0.618–0.786]" : "";
    topReasons.push(
      `Price (${currentPrice.toFixed(2)}) is in ${primaryDealingRange.zone}${oteNote} (${primaryDealingRange.percentInRange}% of ${primaryDealingRange.timeframe} range; Eq: ${primaryDealingRange.equilibrium.toFixed(2)}).`,
    );
  }

  // Collect actionable & relevant PD arrays (exclude distant historical arrays >8% away)
  const allFvgs: FairValueGap[] = timeframes
    .flatMap((t) => t.fvgs)
    .filter((f) => f.relevance !== "DISTANT_HISTORICAL")
    .sort((a, b) => Math.abs(a.distanceFromPrice) - Math.abs(b.distanceFromPrice));
  const allPdArrays: PDArray[] = timeframes
    .flatMap((t) => t.pdArrays)
    .filter((p) => p.relevance !== "DISTANT_HISTORICAL")
    .sort((a, b) => Math.abs(a.distanceFromPrice) - Math.abs(b.distanceFromPrice));

  const keyBullishFvg = allFvgs.find((f) => f.type === "BULLISH_FVG" && f.lower <= currentPrice);
  const keyBearishFvg = allFvgs.find((f) => f.type === "BEARISH_FVG" && f.upper >= currentPrice);
  const keyBullishOb = allPdArrays.find((p) => p.direction === "BULLISH" && p.kind === "ORDER_BLOCK");
  const keyBearishOb = allPdArrays.find((p) => p.direction === "BEARISH" && p.kind === "ORDER_BLOCK");

  // IRL <-> ERL & Premium/Discount Confluence Adjustment
  const insideBullishIrl =
    keyBullishFvg?.relevance === "IMMEDIATELY_ACTIONABLE" &&
    currentPrice >= keyBullishFvg.lower &&
    currentPrice <= keyBullishFvg.upper;
  const insideBearishIrl =
    keyBearishFvg?.relevance === "IMMEDIATELY_ACTIONABLE" &&
    currentPrice >= keyBearishFvg.lower &&
    currentPrice <= keyBearishFvg.upper;

  if (primaryDealingRange?.zone === "DISCOUNT" && insideBullishIrl && primaryBias === "BULLISH") {
    topReasons.push(
      `High-confluence IRL reaction: price is inside actionable ${keyBullishFvg!.timeframe} Bullish FVG in ${primaryDealingRange.inOteZone ? "OTE" : "Discount"}.`,
    );
  }
  if (primaryDealingRange?.zone === "PREMIUM" && insideBearishIrl && primaryBias === "BEARISH") {
    topReasons.push(
      `High-confluence IRL reaction: price is inside actionable ${keyBearishFvg!.timeframe} Bearish FVG in ${primaryDealingRange.inOteZone ? "OTE" : "Premium"}.`,
    );
  }

  // Draw on Liquidity & Next Likely Price Destination
  const dolDirection: DirectionalBiasResult["drawOnLiquidity"]["direction"] =
    primaryBias === "BULLISH" ? "ABOVE" : primaryBias === "BEARISH" ? "BELOW" : "BALANCED";
  const dolTargetPool =
    dolDirection === "ABOVE" ? nearestBsl : dolDirection === "BELOW" ? nearestSsl : null;

  const dolReasons: string[] = [];
  if (dolTargetPool) {
    dolReasons.push(
      `${dolTargetPool.label} at ${dolTargetPool.price.toFixed(2)} remains ${dolTargetPool.status.toLowerCase()} (${Math.abs(dolTargetPool.distanceFromPrice).toFixed(2)} away).`,
    );
  }
  if (keyBullishFvg && primaryBias === "BULLISH") {
    dolReasons.push(
      `Unmitigated ${keyBullishFvg.timeframe} bullish FVG [${keyBullishFvg.lower.toFixed(2)}–${keyBullishFvg.upper.toFixed(2)}] supports higher delivery.`,
    );
  }
  if (keyBearishFvg && primaryBias === "BEARISH") {
    dolReasons.push(
      `Unmitigated ${keyBearishFvg.timeframe} bearish FVG [${keyBearishFvg.lower.toFixed(2)}–${keyBearishFvg.upper.toFixed(2)}] caps upside retracements.`,
    );
  }

  const bullishInvalidation =
    nearestSsl?.price ?? primaryDealingRange?.rangeLow ?? daily?.previousPeriodLow ?? null;
  const bearishInvalidation =
    nearestBsl?.price ?? primaryDealingRange?.rangeHigh ?? daily?.previousPeriodHigh ?? null;

  const bullishScenario: ScenarioPlan = {
    direction: "BULLISH",
    confidence: primaryBias === "BULLISH" ? confidence : "LOW",
    supportingEvidence: [
      weekly?.direction === "BULLISH" ? "Weekly structure bullish" : "Requires weekly/daily bullish alignment",
      keyBullishFvg
        ? `${keyBullishFvg.timeframe} Bullish FVG [${keyBullishFvg.lower.toFixed(2)}–${keyBullishFvg.upper.toFixed(2)}]`
        : "No nearby unmitigated bullish FVG detected",
    ],
    liquiditySwept:
      latestSweep?.side === "SSL"
        ? `${latestSweep.label} swept at ${latestSweep.levelSwept.toFixed(2)}`
        : "Awaiting sell-side liquidity sweep or discount PD array reaction",
    structuralTrigger:
      fifteenMin?.structureEvents.find((e) => e.direction === "BULLISH")?.significance ??
      "Wait for 15M/1H bullish MSS with displacement.",
    keyPdArray: keyBullishFvg
      ? `${keyBullishFvg.timeframe} Bullish FVG (CE ${keyBullishFvg.consequentEncroachment.toFixed(2)})`
      : keyBullishOb
        ? `${keyBullishOb.timeframe} Bullish OB [${keyBullishOb.lower.toFixed(2)}–${keyBullishOb.upper.toFixed(2)}]`
        : "None identified near price",
    confirmationCondition: "15M/1H displacement + body close above recent swing high (MSS/BOS).",
    nextLiquidityTarget: nearestBsl?.price ?? null,
    targetLabel: nearestBsl?.label ?? "No untouched BSL target in window",
    invalidationLevel: bullishInvalidation,
    invalidationCondition: bullishInvalidation
      ? `Confirmed 4H or 1D candle body close below ${bullishInvalidation.toFixed(2)} (a 5M/15M intraday wick or close alone does not invalidate).`
      : "Confirmed 4H/1D close below primary discount swing low.",
  };

  const bearishScenario: ScenarioPlan = {
    direction: "BEARISH",
    confidence: primaryBias === "BEARISH" ? confidence : "LOW",
    supportingEvidence: [
      weekly?.direction === "BEARISH" ? "Weekly structure bearish" : "Requires weekly/daily bearish alignment",
      keyBearishFvg
        ? `${keyBearishFvg.timeframe} Bearish FVG [${keyBearishFvg.lower.toFixed(2)}–${keyBearishFvg.upper.toFixed(2)}]`
        : "No nearby unmitigated bearish FVG detected",
    ],
    liquiditySwept:
      latestSweep?.side === "BSL"
        ? `${latestSweep.label} swept at ${latestSweep.levelSwept.toFixed(2)}`
        : "Awaiting buy-side liquidity sweep or premium PD array rejection",
    structuralTrigger:
      fifteenMin?.structureEvents.find((e) => e.direction === "BEARISH")?.significance ??
      "Wait for 15M/1H bearish MSS with displacement.",
    keyPdArray: keyBearishFvg
      ? `${keyBearishFvg.timeframe} Bearish FVG (CE ${keyBearishFvg.consequentEncroachment.toFixed(2)})`
      : keyBearishOb
        ? `${keyBearishOb.timeframe} Bearish OB [${keyBearishOb.lower.toFixed(2)}–${keyBearishOb.upper.toFixed(2)}]`
        : "None identified near price",
    confirmationCondition: "15M/1H displacement + body close below recent swing low (MSS/BOS).",
    nextLiquidityTarget: nearestSsl?.price ?? null,
    targetLabel: nearestSsl?.label ?? "No untouched SSL target in window",
    invalidationLevel: bearishInvalidation,
    invalidationCondition: bearishInvalidation
      ? `Confirmed 4H or 1D candle body close above ${bearishInvalidation.toFixed(2)} (a 5M/15M intraday wick or close alone does not invalidate).`
      : "Confirmed 4H/1D close above primary premium swing high.",
  };

  const invalidationLevel =
    primaryBias === "BULLISH"
      ? bullishInvalidation
      : primaryBias === "BEARISH"
        ? bearishInvalidation
        : null;

  // ICT Time & Price Setup Readiness (Kill Zone + P/D Zone + Intraday Alignment)
  const fourHourRange = fourHour?.dealingRange ?? null;
  const inPrimeKillZone =
    sessions.activeKillZone === "LONDON_KILL_ZONE" ||
    sessions.activeKillZone === "NY_KILL_ZONE" ||
    sessions.activeKillZone === "LONDON_NY_OVERLAP" ||
    sessions.activeKillZone === "NY_AM";
  const goodPricingZone =
    (primaryBias === "BULLISH" &&
      (primaryDealingRange?.zone !== "PREMIUM" || fourHourRange?.zone === "DISCOUNT")) ||
    (primaryBias === "BEARISH" &&
      (primaryDealingRange?.zone !== "DISCOUNT" || fourHourRange?.zone === "PREMIUM"));

  if (primaryBias === "BULLISH" && primaryDealingRange?.zone === "PREMIUM" && fourHourRange?.zone !== "DISCOUNT") {
    conflicts.push(
      `Bullish bias but price is in Premium (${primaryDealingRange.percentInRange}%) — wait for Discount/OTE retracement before chasing.`,
    );
  } else if (primaryBias === "BEARISH" && primaryDealingRange?.zone === "DISCOUNT" && fourHourRange?.zone !== "PREMIUM") {
    conflicts.push(
      `Bearish bias but price is in Discount (${primaryDealingRange.percentInRange}%) — wait for Premium/OTE retracement before chasing.`,
    );
  } else if (primaryBias === "BEARISH" && primaryDealingRange?.zone === "DISCOUNT" && fourHourRange?.zone === "PREMIUM") {
    topReasons.push(
      `Price is in 1D Discount (${primaryDealingRange.percentInRange}%) but has retraced into 4H Premium (${fourHourRange.percentInRange}%) — intraday bearish IRL zone active.`,
    );
  } else if (primaryBias === "BULLISH" && primaryDealingRange?.zone === "PREMIUM" && fourHourRange?.zone === "DISCOUNT") {
    topReasons.push(
      `Price is in 1D Premium (${primaryDealingRange.percentInRange}%) but has retraced into 4H Discount (${fourHourRange.percentInRange}%) — intraday bullish IRL zone active.`,
    );
  }

  const tradingCondition: DirectionalBiasResult["tradingCondition"] =
    primaryBias === "NEUTRAL"
      ? "NO_CLEAR_EDGE"
      : confidence !== "LOW" && intradayAligned && goodPricingZone && inPrimeKillZone
        ? "MONITOR_SETUP"
        : "WAIT_FOR_CONFIRMATION";

  // Component 9: Independent Daily vs Intraday Bias
  const dailyBias: BiasDirection = daily?.direction ?? "NEUTRAL";
  const intradayBias: BiasDirection =
    fourHour?.direction === oneHour?.direction
      ? (fourHour?.direction ?? "NEUTRAL")
      : (oneHour?.direction ?? fourHour?.direction ?? "NEUTRAL");

  let intradayRelation: DirectionalBiasResult["intradayRelation"] = "CONFLICTING";
  if (dailyBias !== "NEUTRAL" && intradayBias === dailyBias) {
    intradayRelation = "ALIGNED_CONTINUATION";
  } else if (dailyBias !== "NEUTRAL" && intradayBias !== "NEUTRAL" && intradayBias !== dailyBias) {
    intradayRelation =
      fifteenMin?.structureEvents.some((e) => e.kind === "MSS" && e.direction === intradayBias)
        ? "POTENTIAL_REVERSAL"
        : "TEMPORARY_RETRACEMENT";
  }

  // Component 10: Bias Lifecycle State
  let biasLifecycle: BiasLifecycleState = "NEW_BIAS_DEVELOPING";
  if (primaryBias === "NEUTRAL") {
    biasLifecycle = "BIAS_INVALIDATED";
  } else if (intradayRelation === "TEMPORARY_RETRACEMENT" || conflicts.length > 0) {
    biasLifecycle = "BIAS_WEAKENING";
  } else if (confidence === "HIGH" || (confidence === "MEDIUM" && intradayAligned)) {
    biasLifecycle = "BIAS_CONFIRMED";
  }

  // Component 12: 4-Part Decision Matrix (kept internally consistent)
  const setupReadiness: DecisionMatrix["setupReadiness"] =
    tradingCondition === "MONITOR_SETUP"
      ? "READY_TO_MONITOR"
      : primaryBias !== "NEUTRAL" && goodPricingZone
        ? "DEVELOPING"
        : "NOT_READY";

  const decisionMatrix: DecisionMatrix = {
    directionalBias: primaryBias,
    marketCondition:
      regime?.regime === "TRENDING_BULLISH" || regime?.regime === "TRENDING_BEARISH"
        ? intradayRelation === "TEMPORARY_RETRACEMENT" || intradayRelation === "POTENTIAL_REVERSAL"
          ? "RETRACING"
          : "TRENDING"
        : regime?.regime === "CONSOLIDATING_BEFORE_EXPANSION"
          ? "CONSOLIDATING"
          : "RANGING",
    setupReadiness,
    confirmationStatus:
      setupReadiness !== "NOT_READY" &&
      intradayBias === primaryBias &&
      (insideBullishIrl || insideBearishIrl || Boolean(latestSweep?.mssFollowed))
        ? "CONFIRMED"
        : primaryBias !== "NEUTRAL"
          ? "PENDING"
          : "NONE",
  };

  // Independent Scenario Setup Trackers (Bullish & Bearish tracked separately)
  const liveFeedActive = !quality?.quoteIsStale && !sessions.marketClosedOrHoliday;

  const buildScenarioTracker = (dir: "BULLISH" | "BEARISH"): SetupConfirmationTracker => {
    const requiredSweepSide = dir === "BULLISH" ? "SSL" : "BSL";
    const matchingSweep = [...sweeps].reverse().find((s) => s.side === requiredSweepSide) ?? null;
    const liquiditySwept = Boolean(matchingSweep);
    const fvgFormed = Boolean(dir === "BULLISH" ? keyBullishFvg : keyBearishFvg);
    const retracementCompleted = Boolean(dir === "BULLISH" ? insideBullishIrl : insideBearishIrl);
    const targetLiquidityIdentified = Boolean(dir === "BULLISH" ? nearestBsl : nearestSsl);
    const invalidationDefined = Boolean(dir === "BULLISH" ? bullishInvalidation : bearishInvalidation);

    const ltfDelivering = fifteenMin?.direction === dir || fiveMin?.direction === dir;
    const sweepTimeMs = matchingSweep ? Date.parse(matchingSweep.sweepTime) : 0;

    // Require displacement & MSS AFTER the associated liquidity sweep
    const ltfDisps = [...(fifteenMin?.displacements ?? []), ...(fiveMin?.displacements ?? [])];
    const ltfEvents = [...(fifteenMin?.structureEvents ?? []), ...(fiveMin?.structureEvents ?? [])];
    const displacementConfirmed = Boolean(
      liveFeedActive &&
        ltfDelivering &&
        ltfDisps.some((d) => d.direction === dir && Date.parse(d.endTime) >= sweepTimeMs),
    );
    const mssConfirmed = Boolean(
      liveFeedActive &&
        ltfDelivering &&
        ltfEvents.some(
          (e) => e.kind === "MSS" && e.direction === dir && Date.parse(e.time) >= sweepTimeMs,
        ),
    );

    const prepChecks = [
      liquiditySwept,
      fvgFormed,
      retracementCompleted,
      targetLiquidityIdentified,
      invalidationDefined,
    ];
    const execChecks = [displacementConfirmed, mssConfirmed, liveFeedActive];
    const preparationCount = prepChecks.filter(Boolean).length;
    const executionCount = execChecks.filter(Boolean).length;

    return {
      liquiditySwept,
      fvgFormed,
      retracementCompleted,
      targetLiquidityIdentified,
      invalidationDefined,
      preparationCount,
      preparationTotal: prepChecks.length,
      displacementConfirmed,
      mssConfirmed,
      liveFeedActive,
      executionCount,
      executionTotal: execChecks.length,
      completedCount: preparationCount + executionCount,
      totalChecks: prepChecks.length + execChecks.length,
    };
  };

  const bullishTracker = buildScenarioTracker("BULLISH");
  const bearishTracker = buildScenarioTracker("BEARISH");
  const setupTracker: SetupConfirmationTracker =
    primaryBias === "BULLISH" ? bullishTracker : bearishTracker;

  // ICT Narrative Consistency & Data Integrity Checker
  const ictConsistencyWarnings: string[] = [];
  const dataIntegrityWarnings: string[] = [];

  for (const tf of timeframes) {
    if (tf.swingDirection && tf.swingDirection !== "NEUTRAL" && tf.direction !== "NEUTRAL" && tf.swingDirection !== tf.direction) {
      ictConsistencyWarnings.push(
        `${tf.timeframe}: Swing sequence is ${tf.swingDirection} while recent delivery/MSS is ${tf.direction} (${tf.deliveryState ?? "RETRACEMENT"}).`,
      );
    }
  }
  if (primaryBias !== "NEUTRAL" && (fifteenMin?.direction !== primaryBias || fiveMin?.direction !== primaryBias)) {
    ictConsistencyWarnings.push(
      `LTF retracement active (15M: ${fifteenMin?.direction ?? "N/A"}, 5M: ${fiveMin?.direction ?? "N/A"}) inside ${primaryBias} HTF bias — await LTF ${primaryBias} MSS/displacement.`,
    );
  }
  if (sessions.marketClosedOrHoliday) {
    dataIntegrityWarnings.push(`${sessions.marketStatusLabel ?? "Market closed"} — session clock is not active trading delivery.`);
  } else if (quality?.quoteIsStale) {
    dataIntegrityWarnings.push("Analysis candle/quote feed is stale — treat live execution confirmation as pending.");
  }
  if (quality?.spotReference) {
    dataIntegrityWarnings.push(
      `ICT levels are computed strictly on ${provider} ($${currentPrice.toFixed(2)}); Spot XAU/USD ($${quality.spotReference.quote.mid.toFixed(2)}) differs by basis ${quality.spotReference.basisVsAnalysisFeed >= 0 ? "+" : ""}$${quality.spotReference.basisVsAnalysisFeed.toFixed(2)}.`,
    );
  }
  if (!hasRealYield) {
    dataIntegrityWarnings.push("10Y TIPS real yield is unavailable (FRED_API_KEY not set); macro uses nominal 10Y + DXY only.");
  }

  const consistencyReport: ConsistencyCheckReport = {
    ictConsistencyWarnings,
    dataIntegrityWarnings,
    isReliableForLiveConfirmation: liveFeedActive,
  };

  const timestampEat = formatEatTimestamp(dataTimestamp);

  const formattedReport = [
    "GOLD (XAUUSD) DAILY BIAS REPORT",
    `Date: ${timestampEat}`,
    `Current Price: ${currentPrice.toFixed(2)} (${provider})`,
    `Primary Bias: ${primaryBias}`,
    `Confidence: ${confidence}`,
    "",
    "HIGHER-TIMEFRAME DIRECTION:",
    `- Monthly: ${monthly?.direction ?? "UNAVAILABLE"} (${monthly?.structureLabel ?? "N/A"})`,
    `- Weekly: ${weekly?.direction ?? "UNAVAILABLE"} (${weekly?.structureLabel ?? "N/A"})`,
    `- Daily: ${daily?.direction ?? "UNAVAILABLE"} (${daily?.structureLabel ?? "N/A"})`,
    "",
    "INSTITUTIONAL MARKET STRUCTURE:",
    `- Current structure: ${daily?.structureLabel ?? "N/A"} | 4H: ${fourHour?.structureLabel ?? "N/A"}`,
    `- Recent MSS/BOS: ${daily?.structureEvents.slice(-1)[0]?.significance ?? "None detected"}`,
    `- Displacement: ${daily?.displacements.slice(-1)[0]?.classification ?? "None recent"}`,
    `- Important PD arrays: ${keyBullishFvg ? `Bull FVG ${keyBullishFvg.lower.toFixed(2)}-${keyBullishFvg.upper.toFixed(2)}` : "No bull FVG"} | ${keyBearishFvg ? `Bear FVG ${keyBearishFvg.lower.toFixed(2)}-${keyBearishFvg.upper.toFixed(2)}` : "No bear FVG"}`,
    "",
    "LIQUIDITY:",
    `- Buy-side liquidity: ${nearestBsl ? `${nearestBsl.label} @ ${nearestBsl.price.toFixed(2)}` : "None nearby"}`,
    `- Sell-side liquidity: ${nearestSsl ? `${nearestSsl.label} @ ${nearestSsl.price.toFixed(2)}` : "None nearby"}`,
    `- Liquidity already swept: ${latestSweep ? `${latestSweep.label} @ ${latestSweep.levelSwept.toFixed(2)}` : "None"}`,
    `- Next draw on liquidity: ${dolTargetPool ? `${dolDirection} -> ${dolTargetPool.price.toFixed(2)} (${dolTargetPool.label})` : "Balanced / Neutral"}`,
    "",
    "PREMIUM/DISCOUNT:",
    `- Current dealing range: ${primaryDealingRange ? `${primaryDealingRange.rangeLow.toFixed(2)} - ${primaryDealingRange.rangeHigh.toFixed(2)} (${primaryDealingRange.timeframe})` : "Unavailable"}`,
    `- Equilibrium: ${primaryDealingRange ? primaryDealingRange.equilibrium.toFixed(2) : "Unavailable"}`,
    `- Current positioning: ${primaryDealingRange ? `${primaryDealingRange.zone} (${primaryDealingRange.percentInRange}%)` : "Unavailable"}`,
    "",
    "MACROECONOMIC ENVIRONMENT:",
    `- DXY: ${macro.dxy.available ? `${macro.dxy.price} (${macro.dxy.note})` : macro.dxy.note}`,
    `- US yields: ${macro.yields.available ? `2Y ${macro.yields.us2Y.value ?? "N/A"}% | 10Y ${macro.yields.us10Y.value ?? "N/A"}% | Real 10Y ${macro.yields.realYield10YTips.value ?? "N/A"}%` : macro.yields.goldImplication}`,
    `- Federal Reserve: ${macro.fedExpectationsSummary}`,
    `- Economic calendar: ${macro.calendar.nextHighImpact ? `Next: ${macro.calendar.nextHighImpact.name} (${macro.calendar.nextHighImpact.timeEat})` : macro.calendar.note}`,
    "",
    "INTRADAY EXPECTATION:",
    `- Active Session: ${sessions.activeSession} (${sessions.activeKillZone})`,
    `- Asian: ${sessions.asian.low?.toFixed(2) ?? "N/A"} - ${sessions.asian.high?.toFixed(2) ?? "N/A"}`,
    `- London: ${sessions.london.low?.toFixed(2) ?? "N/A"} - ${sessions.london.high?.toFixed(2) ?? "N/A"}`,
    `- New York: ${sessions.newYork.low?.toFixed(2) ?? "N/A"} - ${sessions.newYork.high?.toFixed(2) ?? "N/A"}`,
    "",
    "BULLISH SCENARIO:",
    `- Confirmation: ${bullishScenario.confirmationCondition}`,
    `- Target: ${bullishScenario.nextLiquidityTarget?.toFixed(2) ?? "N/A"} (${bullishScenario.targetLabel})`,
    `- Invalidation: ${bullishScenario.invalidationCondition}`,
    "",
    "BEARISH SCENARIO:",
    `- Confirmation: ${bearishScenario.confirmationCondition}`,
    `- Target: ${bearishScenario.nextLiquidityTarget?.toFixed(2) ?? "N/A"} (${bearishScenario.targetLabel})`,
    `- Invalidation: ${bearishScenario.invalidationCondition}`,
    "",
    "FINAL CONCLUSION:",
    `- Directional bias: ${primaryBias}`,
    `- Main reason: ${topReasons[0] ?? "Conflicting timeframe evidence."}`,
    `- What to wait for: ${tradingCondition}`,
    `- Confidence: ${confidence}`,
  ].join("\n");

  return {
    timestamp: dataTimestamp,
    timestampEat,
    currentPrice,
    provider,
    primaryBias,
    dailyBias,
    intradayBias,
    intradayRelation,
    biasLifecycle,
    decisionMatrix,
    setupTracker,
    bullishTracker,
    bearishTracker,
    consistencyReport,
    regime,
    confidence,
    htfBiasSummary: summarizeGroup(timeframes, ["1MO", "1W", "1D"]),
    intradayBiasSummary: summarizeGroup(timeframes, ["4H", "1H", "15M", "5M"]),
    drawOnLiquidity: {
      direction: dolDirection,
      targetPrice: dolTargetPool?.price ?? null,
      targetLabel: dolTargetPool?.label ?? "No clear single target",
      reasons: dolReasons,
    },
    nearestBsl,
    nearestSsl,
    invalidationLevel,
    invalidationReason:
      primaryBias === "BULLISH"
        ? bullishScenario.invalidationCondition
        : primaryBias === "BEARISH"
          ? bearishScenario.invalidationCondition
          : "Bias is neutral; awaiting structural break.",
    fundamentalAlignment: macro.fundamentalAlignment,
    tradingCondition,
    topReasons: topReasons.slice(0, 5),
    conflicts,
    bullishScenario,
    bearishScenario,
    formattedReport,
  };
}
