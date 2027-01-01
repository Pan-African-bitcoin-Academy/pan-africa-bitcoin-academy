import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = fs.readFileSync(path.join(root, 'src/app/dca/market-insights.ts'), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2020,
  },
});
const loadedModule = { exports: {} };
new Function('require', 'module', 'exports', outputText)(
  require,
  loadedModule,
  loadedModule.exports,
);

const {
  calculateMarketPerformance,
  getBitcoinSupplyAtHeight,
} = loadedModule.exports;

test('computes protocol issuance and subsidy at halving boundaries', () => {
  assert.deepEqual(getBitcoinSupplyAtHeight(0), {
    issuedBtc: 50,
    currentSubsidyBtc: 50,
  });
  assert.deepEqual(getBitcoinSupplyAtHeight(210_000), {
    issuedBtc: 10_500_025,
    currentSubsidyBtc: 25,
  });
  assert.deepEqual(getBitcoinSupplyAtHeight(840_000), {
    issuedBtc: 19_687_503.125,
    currentSubsidyBtc: 3.125,
  });
  assert.equal(getBitcoinSupplyAtHeight(6_930_000).issuedBtc, 20_999_999.9769);
});

test('computes price changes, volatility and historical extrema', () => {
  const start = Date.parse('2021-01-01T00:00:00Z');
  const now = Date.parse('2025-01-08T00:00:00Z');
  const dailyPrices = [];
  const dayMs = 24 * 60 * 60 * 1000;
  for (let timestamp = start, index = 0; timestamp <= now; timestamp += dayMs, index += 1) {
    dailyPrices.push({ timestamp, price: 100 + index });
  }

  const summary = calculateMarketPerformance(dailyPrices, null, now);
  assert.ok(summary.change7d > 0);
  assert.ok(summary.change30d > 0);
  assert.ok(summary.change90d > 0);
  assert.ok(summary.changeYtd > 0);
  assert.ok(summary.change1y > 0);
  assert.ok(summary.change4y > 0);
  assert.ok(summary.dailyVolatility > 0);
  assert.ok(summary.dailyVolatility < 1);
  assert.equal(summary.allTimeLow.price, 100);
  assert.equal(summary.allTimeHigh.price, dailyPrices[dailyPrices.length - 1].price);
  assert.equal(summary.distanceFromHigh, 0);
});

test('returns unavailable changes when the historical range is not covered', () => {
  const now = Date.parse('2025-01-08T00:00:00Z');
  const summary = calculateMarketPerformance(
    [{ timestamp: now - 2 * 24 * 60 * 60 * 1000, price: 100 }],
    null,
    now,
  );
  assert.equal(summary.change7d, null);
  assert.equal(summary.change4y, null);
  assert.equal(summary.dailyVolatility, null);
});

