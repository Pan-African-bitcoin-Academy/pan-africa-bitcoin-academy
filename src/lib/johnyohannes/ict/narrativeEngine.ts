import type {
  DealingRange,
  DirectionalBiasResult,
  InstitutionalNarrative,
  LiquidityPool,
  LiquiditySweep,
  MacroSnapshot,
  NarrativeEventItem,
  PDArrayInteraction,
  SessionAnalysis,
  TimeframeAnalysis,
} from "../types";
import { formatEatTimestamp } from "./sessions";

export function buildInstitutionalNarrative(params: {
  currentPrice: number;
  timeframes: TimeframeAnalysis[];
  liquidityPools: LiquidityPool[];
  sweeps: LiquiditySweep[];
  primaryDealingRange: DealingRange | null;
  sessions: SessionAnalysis;
  macro: MacroSnapshot;
  bias: DirectionalBiasResult;
}): InstitutionalNarrative {
  const {
    currentPrice,
    timeframes,
    liquidityPools,
    sweeps,
    primaryDealingRange,
    sessions,
    macro,
    bias,
  } = params;

  const byTf = (tf: TimeframeAnalysis["timeframe"]) => timeframes.find((t) => t.timeframe === tf);
  const monthly = byTf("1MO");
  const weekly = byTf("1W");
  const daily = byTf("1D");
  const fourHour = byTf("4H");
  const oneHour = byTf("1H");
  const fifteenMin = byTf("15M");

  // A. What has happened? (Confirmed events with exact prices, timeframes, timestamps)
  const whatHasHappened: NarrativeEventItem[] = [];

  for (const s of sweeps.slice(-4).reverse()) {
    whatHasHappened.push({
      category: s.classification === "LIQUIDITY_SWEEP" ? "Liquidity Sweep" : "Liquidity Break",
      timeframe: s.timeframe,
      price: `$${s.levelSwept.toFixed(2)}`,
      timestampEat: formatEatTimestamp(s.sweepTime),
      description: `${s.label} (${s.side}) ${s.reclaimed ? "swept & reclaimed" : s.closedBeyond ? "closed beyond" : "tested"}${s.mssFollowed ? " with subsequent MSS" : ""}.`,
    });
  }

  for (const tf of ["1D", "4H", "1H", "15M"] as const) {
    const analysis = byTf(tf);
    const latestEvent = analysis?.structureEvents.slice(-1)[0];
    if (latestEvent) {
      whatHasHappened.push({
        category: latestEvent.kind,
        timeframe: tf,
        price: `$${latestEvent.price.toFixed(2)}`,
        timestampEat: formatEatTimestamp(latestEvent.time),
        description: latestEvent.significance,
      });
    }
    const latestDisp = analysis?.displacements.slice(-1)[0];
    if (latestDisp) {
      whatHasHappened.push({
        category: "Displacement",
        timeframe: tf,
        price: `$${latestDisp.low.toFixed(2)} – $${latestDisp.high.toFixed(2)}`,
        timestampEat: formatEatTimestamp(latestDisp.endTime),
        description: `${latestDisp.direction} ${latestDisp.classification.toLowerCase()} displacement (${latestDisp.atrMultiple}x ATR${latestDisp.createdFvg ? ", created FVG" : ""}).`,
      });
    }
  }

  const violatedKeyLevels = liquidityPools.filter(
    (p) => ["PDH", "PDL", "PWH", "PWL"].includes(p.category) && p.status !== "UNTOUCHED",
  );
  for (const lvl of violatedKeyLevels.slice(0, 4)) {
    whatHasHappened.push({
      category: `${lvl.category} ${lvl.status}`,
      timeframe: lvl.timeframe,
      price: `$${lvl.price.toFixed(2)}`,
      timestampEat: formatEatTimestamp(lvl.time),
      description: `${lvl.label} status: ${lvl.status}.`,
    });
  }

  // B. What is happening now?
  const actionableFvgs = timeframes
    .flatMap((t) => t.fvgs)
    .filter((f) => f.relevance !== "DISTANT_HISTORICAL")
    .sort((a, b) => Math.abs(a.distanceFromPrice) - Math.abs(b.distanceFromPrice));
  const nearestFvg = actionableFvgs[0] ?? null;
  const insideFvg = actionableFvgs.find(
    (f) => currentPrice >= f.lower && currentPrice <= f.upper,
  );

  let deliveryPhase: InstitutionalNarrative["whatIsHappeningNow"]["deliveryPhase"] = "CONSOLIDATING";
  if (fourHour?.direction && daily?.direction && fourHour.direction === daily.direction && daily.direction !== "NEUTRAL") {
    deliveryPhase = "EXPANDING";
  } else if (
    fourHour?.direction &&
    daily?.direction &&
    fourHour.direction !== "NEUTRAL" &&
    daily.direction !== "NEUTRAL" &&
    fourHour.direction !== daily.direction
  ) {
    deliveryPhase = "RETRACING";
  }

  const liquidityFocus: InstitutionalNarrative["whatIsHappeningNow"]["liquidityFocus"] = insideFvg
    ? "SEEKING_IRL"
    : bias.drawOnLiquidity.targetPrice !== null
      ? "SEEKING_ERL"
      : "BALANCED";

  const currentStructure = `1D: ${daily?.direction ?? "N/A"} (${daily?.structureLabel ?? "N/A"}) | 4H: ${fourHour?.direction ?? "N/A"} | 1H: ${oneHour?.direction ?? "N/A"}`;
  const dealingRangePosition = primaryDealingRange
    ? `${primaryDealingRange.zone}${primaryDealingRange.inOteZone ? " (OTE 0.618–0.786)" : ""} at ${primaryDealingRange.percentInRange}% of ${primaryDealingRange.timeframe} leg ($${primaryDealingRange.rangeLow.toFixed(2)}–$${primaryDealingRange.rangeHigh.toFixed(2)}, Eq $${primaryDealingRange.equilibrium.toFixed(2)})`
    : "Dealing range unavailable";
  const approachingPdArray = insideFvg
    ? `Currently inside ${insideFvg.timeframe} ${insideFvg.type.replace("_", " ")} ($${insideFvg.lower.toFixed(2)}–$${insideFvg.upper.toFixed(2)})`
    : nearestFvg
      ? `Nearest actionable array: ${nearestFvg.timeframe} ${nearestFvg.type.replace("_", " ")} ($${nearestFvg.lower.toFixed(2)}–$${nearestFvg.upper.toFixed(2)}, ${Math.abs(nearestFvg.distanceFromPrice).toFixed(2)} away)`
      : "No nearby actionable FVG within 8%";

  // C. What is likely to happen next?
  const primaryDraw = bias.drawOnLiquidity.targetPrice
    ? `${bias.drawOnLiquidity.direction} toward $${bias.drawOnLiquidity.targetPrice.toFixed(2)} (${bias.drawOnLiquidity.targetLabel})`
    : "Balanced / awaiting clear external draw on liquidity";

  const retracementArray =
    bias.primaryBias === "BULLISH"
      ? actionableFvgs.find((f) => f.type.startsWith("BULLISH") && f.lower <= currentPrice)
      : bias.primaryBias === "BEARISH"
        ? actionableFvgs.find((f) => f.type.startsWith("BEARISH") && f.upper >= currentPrice)
        : nearestFvg;

  const retracementArea = retracementArray
    ? `${retracementArray.timeframe} ${retracementArray.type.replace("_", " ")} ($${retracementArray.lower.toFixed(2)}–$${retracementArray.upper.toFixed(2)})`
    : primaryDealingRange
      ? `${primaryDealingRange.timeframe} Equilibrium ($${primaryDealingRange.equilibrium.toFixed(2)})`
      : "No nearby retracement zone identified";

  // D. Three-state separation: CONFIRMED vs DEVELOPING vs UNCONFIRMED
  const confirmed: string[] = [
    ...whatHasHappened.slice(0, 4).map((e) => `[${e.timeframe} ${e.category}] ${e.description}`),
  ];
  if (confirmed.length === 0) confirmed.push("No major structural breaks or sweeps in the recent window.");

  const developing: string[] = [];
  if (insideFvg) {
    developing.push(
      `Price is testing ${insideFvg.timeframe} ${insideFvg.type.replace("_", " ")} ($${insideFvg.lower.toFixed(2)}–$${insideFvg.upper.toFixed(2)}) — awaiting LTF MSS/CISD confirmation.`,
    );
  }
  if (sessions.activeKillZone !== "NONE") {
    developing.push(`Active ${sessions.activeKillZone.replace(/_/g, " ")} window in progress (${sessions.currentEatTime}).`);
  }
  if (bias.tradingCondition === "WAIT_FOR_CONFIRMATION") {
    developing.push(`HTF bias is ${bias.primaryBias}, but intraday/time-and-price confirmation is still developing.`);
  }
  if (developing.length === 0) {
    developing.push("No active setup currently forming at a key PD array.");
  }

  const unconfirmed: string[] = [
    `Bullish target ${bias.bullishScenario.nextLiquidityTarget ? `$${bias.bullishScenario.nextLiquidityTarget.toFixed(2)}` : "(none)"} remains unconfirmed until ${bias.bullishScenario.confirmationCondition}`,
    `Bearish target ${bias.bearishScenario.nextLiquidityTarget ? `$${bias.bearishScenario.nextLiquidityTarget.toFixed(2)}` : "(none)"} remains unconfirmed until ${bias.bearishScenario.confirmationCondition}`,
  ];

  // E. Multi-timeframe PD Array Interaction (overlapping or nearby opposing arrays)
  const bullFvgs = actionableFvgs.filter((f) => f.type.startsWith("BULLISH"));
  const bearFvgs = actionableFvgs.filter((f) => f.type.startsWith("BEARISH"));
  const pdArrayInteractions: PDArrayInteraction[] = [];
  const ltfDir = fifteenMin?.direction !== "NEUTRAL" ? fifteenMin?.direction : oneHour?.direction ?? "NEUTRAL";

  for (const bf of bullFvgs) {
    for (const sf of bearFvgs) {
      const gapPct = currentPrice > 0 ? (Math.abs(bf.consequentEncroachment - sf.consequentEncroachment) / currentPrice) * 100 : 99;
      if (gapPct <= 1.2) {
        const controllingArray: PDArrayInteraction["controllingArray"] =
          currentPrice > sf.upper
            ? "BULLISH"
            : currentPrice < bf.lower
              ? "BEARISH"
              : ltfDir === "BULLISH"
                ? "BULLISH"
                : ltfDir === "BEARISH"
                  ? "BEARISH"
                  : "CONTESTED";

        pdArrayInteractions.push({
          bullishLabel: `${bf.type.replace("_", " ")}`,
          bullishRange: `$${bf.lower.toFixed(2)}–$${bf.upper.toFixed(2)}`,
          bullishTimeframe: bf.timeframe,
          bullishMitigation: bf.mitigationStatus,
          bearishLabel: `${sf.type.replace("_", " ")}`,
          bearishRange: `$${sf.lower.toFixed(2)}–$${sf.upper.toFixed(2)}`,
          bearishTimeframe: sf.timeframe,
          bearishMitigation: sf.mitigationStatus,
          ltfReaction: `15M/1H delivery is ${ltfDir}`,
          controllingArray,
        });
      }
      if (pdArrayInteractions.length >= 4) break;
    }
    if (pdArrayInteractions.length >= 4) break;
  }

  // F. Bias Transition Monitoring
  const toNeutral: string[] = [];
  const toOpposite: string[] = [];

  if (bias.primaryBias === "BULLISH") {
    toNeutral.push("4H/1H structure shifts bearish (MSS) or price stalls inside a Premium bearish PD array with DXY strengthening.");
    toOpposite.push(
      `Confirmed Daily/4H body close below ${bias.invalidationLevel ? `$${bias.invalidationLevel.toFixed(2)}` : "key discount swing low"} followed by bearish displacement.`,
    );
  } else if (bias.primaryBias === "BEARISH") {
    toNeutral.push("4H/1H structure shifts bullish (MSS) or price reclaims a Discount bullish PD array with DXY/yields softening.");
    toOpposite.push(
      `Confirmed Daily/4H body close above ${bias.invalidationLevel ? `$${bias.invalidationLevel.toFixed(2)}` : "key premium swing high"} followed by bullish displacement.`,
    );
  } else {
    toNeutral.push("Market is already NEUTRAL due to conflicting or insufficient HTF evidence.");
    toOpposite.push("Confirmed Daily/4H displacement + BOS/MSS aligning with an untouched external liquidity draw.");
  }

  // G. Final Institutional Narrative
  const finalNarrative: InstitutionalNarrative["finalNarrative"] = {
    higherTimeframeNarrative: `Monthly: ${monthly?.direction ?? "N/A"}, Weekly: ${weekly?.direction ?? "N/A"}, Daily: ${daily?.direction ?? "N/A"}. Macro alignment: ${macro.fundamentalAlignment.replace(/_/g, " ")}.`,
    liquidityNarrative: `Nearest untouched BSL: ${bias.nearestBsl ? `$${bias.nearestBsl.price.toFixed(2)} (${bias.nearestBsl.label})` : "None"}; Nearest untouched SSL: ${bias.nearestSsl ? `$${bias.nearestSsl.price.toFixed(2)} (${bias.nearestSsl.label})` : "None"}.`,
    priceDeliveryNarrative: `Price is ${deliveryPhase.toLowerCase()} in ${dealingRangePosition}. ${approachingPdArray}.`,
    nextLikelyDestination: primaryDraw,
    requiredConfirmation:
      bias.primaryBias === "BULLISH"
        ? bias.bullishScenario.confirmationCondition
        : bias.primaryBias === "BEARISH"
          ? bias.bearishScenario.confirmationCondition
          : "Wait for 1D/4H MSS + displacement to break the neutral range.",
    biasInvalidation: bias.invalidationReason,
    readinessConclusion:
      bias.tradingCondition === "MONITOR_SETUP"
        ? `READY TO MONITOR: Time (${sessions.activeKillZone}), HTF bias (${bias.primaryBias}), and P/D pricing align. Wait for LTF trigger inside ${retracementArea}.`
        : `WAITING PREFERRED (${bias.tradingCondition.replace(/_/g, " ")}): Do not force entries until confirmation completes.`,
  };

  return {
    whatHasHappened: whatHasHappened.slice(0, 8),
    whatIsHappeningNow: {
      currentStructure,
      dealingRangePosition,
      deliveryPhase,
      approachingPdArray,
      liquidityFocus,
      summary: `${currentStructure}. Price is ${deliveryPhase.toLowerCase()} in ${dealingRangePosition}.`,
    },
    whatIsLikelyNext: {
      primaryDraw,
      retracementArea,
      expectedDelivery: `${bias.primaryBias} (${bias.confidence} confidence)`,
      requiredConfirmation: finalNarrative.requiredConfirmation,
      alternativeScenario:
        bias.primaryBias === "BULLISH"
          ? `If invalidated below ${bias.invalidationLevel ? `$${bias.invalidationLevel.toFixed(2)}` : "support"}, target ${bias.bearishScenario.nextLiquidityTarget ? `$${bias.bearishScenario.nextLiquidityTarget.toFixed(2)}` : "downside SSL"}.`
          : `If invalidated above ${bias.invalidationLevel ? `$${bias.invalidationLevel.toFixed(2)}` : "resistance"}, target ${bias.bullishScenario.nextLiquidityTarget ? `$${bias.bullishScenario.nextLiquidityTarget.toFixed(2)}` : "upside BSL"}.`,
    },
    states: { confirmed, developing, unconfirmed },
    pdArrayInteractions,
    biasTransitions: {
      currentBias: bias.primaryBias,
      toNeutral,
      toOpposite,
      antiNoiseRule: "Bias will NOT flip on a single candle; requires confirmed structural close + displacement.",
    },
    finalNarrative,
  };
}
