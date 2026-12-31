import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { detectSwingPoints, detectMarketStructure } from "../src/lib/johnyohannes/ict/structure";
import { detectFairValueGaps } from "../src/lib/johnyohannes/ict/pdArrays";
import { computeDealingRange } from "../src/lib/johnyohannes/ict/premiumDiscount";
import { detectLiquidityPools } from "../src/lib/johnyohannes/ict/liquidity";
import type { Candle } from "../src/lib/johnyohannes/types";

function makeCandles(closes: number[], startIso = "2026-12-01T00:00:00.000Z"): Candle[] {
  const startMs = Date.parse(startIso);
  return closes.map((c, idx) => {
    const prev = idx > 0 ? closes[idx - 1] : c - 2;
    return {
      time: new Date(startMs + idx * 3_600_000).toISOString(),
      open: prev,
      high: Math.max(prev, c) + 4,
      low: Math.min(prev, c) - 4,
      close: c,
      volume: 100,
      complete: true,
    };
  });
}

describe("ICT Gold Engine", () => {
  it("detects bullish swing points and BOS/MSS structure", () => {
    const series = [
      3500, 3505, 3512, 3520, 3514, 3508, 3502,
      3506, 3515, 3526, 3538, 3545, 3535, 3528,
      3532, 3542, 3558, 3570, 3582, 3590,
    ];
    const candles = makeCandles(series);
    const swings = detectSwingPoints(candles, "1H");
    assert.ok(swings.some((s) => s.type === "HIGH"));
    assert.ok(swings.some((s) => s.type === "LOW"));

    const structure = detectMarketStructure(candles, swings, "1H");
    assert.equal(structure.direction, "BULLISH");
    assert.ok(structure.events.length > 0);
  });

  it("classifies FVG relevance (actionable vs distant historical)", () => {
    const base = Array.from({ length: 12 }, (_, i) => ({
      time: new Date(Date.parse("2026-12-01T00:00:00.000Z") + i * 86_400_000).toISOString(),
      open: 2500 + i * 5,
      high: 2505 + i * 5,
      low: 2495 + i * 5,
      close: 2502 + i * 5,
      volume: 200,
      complete: true,
    }));

    // Create a clean bullish FVG around 2510 -> 2560
    base[5] = { ...base[5], open: 2500, high: 2510, low: 2498, close: 2508 };
    base[6] = { ...base[6], open: 2508, high: 2565, low: 2508, close: 2562 };
    base[7] = { ...base[7], open: 2562, high: 2575, low: 2560, close: 2572 };

    const distantFvgs = detectFairValueGaps(base, "1MO", 3600);
    assert.ok(distantFvgs.length > 0);
    assert.equal(distantFvgs[0].relevance, "DISTANT_HISTORICAL");

    const nearFvgs = detectFairValueGaps(base, "1D", 2540);
    assert.ok(nearFvgs.length > 0);
    assert.equal(nearFvgs[0].relevance, "IMMEDIATELY_ACTIONABLE");
  });

  it("computes equilibrium and OTE 0.618-0.786 on active dealing leg", () => {
    const candles = makeCandles([
      3400, 3410, 3425, 3415, 3405, 3395, 3410,
      3430, 3455, 3480, 3500, 3485, 3470, 3450,
    ]);
    const swings = detectSwingPoints(candles, "1D");
    const dr = computeDealingRange({
      timeframe: "1D",
      swings,
      currentPrice: 3430,
      fvgs: [],
      pdArrays: [],
    });
    assert.ok(dr !== null);
    assert.equal(dr.equilibrium, Number(((dr.rangeHigh + dr.rangeLow) / 2).toFixed(2)));
    assert.ok(dr.oteBullishZone.low < dr.equilibrium);
    assert.ok(dr.oteBearishZone.high > dr.equilibrium);
  });

  it("identifies untouched PDH/PDL liquidity pools", () => {
    const daily = makeCandles([3500, 3510, 3520, 3530, 3540]);
    const intraday = makeCandles([3538, 3541, 3539]);
    const { nearestBsl, nearestSsl } = detectLiquidityPools({
      currentPrice: 3539,
      dailyCandles: daily,
      weeklyCandles: daily,
      monthlyCandles: daily,
      intradayCandles: intraday,
      swingsByTimeframe: {},
      structureEvents: [],
    });
    assert.ok(nearestBsl !== null);
    assert.ok(nearestSsl !== null);
    assert.ok(nearestBsl.price > 3539);
    assert.ok(nearestSsl.price < 3539);
  });
});
