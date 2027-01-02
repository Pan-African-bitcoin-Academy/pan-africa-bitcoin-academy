import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function loadTypeScript(relativePath, resolveImport = require) {
  const source = fs.readFileSync(path.join(root, relativePath), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
    },
  });
  const loadedModule = { exports: {} };
  new Function('require', 'module', 'exports', outputText)(
    resolveImport,
    loadedModule,
    loadedModule.exports,
  );
  return loadedModule.exports;
}

const calculations = loadTypeScript('src/app/dca/dca-calculations.ts');
const healthScore = loadTypeScript(
  'src/lib/dca/dcaHealthScore.ts',
  (specifier) => specifier === '@/app/dca/dca-calculations'
    ? calculations
    : require(specifier),
);
const {
  getScheduledDates,
  getNextPurchaseDate,
  buildHistoricalValueSeries,
  simulateDca,
  simulateLumpSum,
} = calculations;

const prices = [
  { timestamp: Date.parse('2024-01-01T00:00:00Z'), price: 100 },
  { timestamp: Date.parse('2024-02-01T00:00:00Z'), price: 50 },
  { timestamp: Date.parse('2024-03-01T00:00:00Z'), price: 200 },
];

test('getScheduledDates generates weekly dates inside a range', () => {
  assert.deepEqual(
    getScheduledDates('2024-01-01', '2024-01-22', 'weekly'),
    ['2024-01-01', '2024-01-08', '2024-01-15', '2024-01-22'],
  );
});

test('getNextPurchaseDate returns a future scheduled date', () => {
  assert.equal(
    getNextPurchaseDate('2024-01-01', 'weekly', new Date('2024-01-10T00:00:00Z')),
    '2024-01-15',
  );
});

test('simulateDca applies fees and accumulates BTC', () => {
  const result = simulateDca({
    startDate: '2024-01-01',
    endDate: '2024-03-01',
    contribution: 100,
    frequency: 'monthly',
    feePercent: 1,
    prices,
  });
  assert.equal(result.totalContributions, 300);
  assert.equal(result.totalFees, 3);
  assert.equal(result.totalBtc, 3.465);
  assert.equal(result.skippedPurchases, 0);
});

test('simulateLumpSum buys once and uses the end price for valuation', () => {
  const result = simulateLumpSum({
    startDate: '2024-01-01',
    endDate: '2024-03-01',
    amount: 300,
    feePercent: 1,
    prices,
  });
  assert.equal(result.totalContributions, 300);
  assert.equal(result.totalFees, 3);
  assert.equal(result.totalBtc, 2.97);
  assert.equal(result.portfolioValue, 594);
});

test('simulateLumpSum skips when no price is within the allowed date gap', () => {
  const result = simulateLumpSum({
    startDate: '2024-01-01',
    endDate: '2024-03-01',
    amount: 300,
    feePercent: 0,
    prices: [
      { timestamp: Date.parse('2023-12-25T00:00:00Z'), price: 100 },
      { timestamp: Date.parse('2024-03-01T00:00:00Z'), price: 200 },
    ],
  });

  test('historical value series marks accumulated BTC to each day price', () => {
    const purchases = [
      { date: '2024-01-01', cumulativeContribution: 100, cumulativeBtc: 1 },
      { date: '2024-01-03', cumulativeContribution: 200, cumulativeBtc: 3 },
    ];
    const prices = [
      { timestamp: Date.parse('2023-12-31T00:00:00Z'), price: 90 },
      { timestamp: Date.parse('2024-01-01T00:00:00Z'), price: 100 },
      { timestamp: Date.parse('2024-01-02T00:00:00Z'), price: 150 },
      { timestamp: Date.parse('2024-01-03T00:00:00Z'), price: 50 },
      { timestamp: Date.parse('2024-01-04T00:00:00Z'), price: 200 },
      { timestamp: Date.parse('2024-01-05T00:00:00Z'), price: 300 },
    ];

    const series = buildHistoricalValueSeries(purchases, prices, '2024-01-01', '2024-01-04', 200);
    assert.deepEqual(series.map(({ date, cumulativeContribution, cumulativeBtc, portfolioValue, historicalValue }) => ({
      date,
      cumulativeContribution,
      cumulativeBtc,
      portfolioValue,
      historicalValue,
    })), [
      { date: '2024-01-01', cumulativeContribution: 100, cumulativeBtc: 1, portfolioValue: 200, historicalValue: 100 },
      { date: '2024-01-02', cumulativeContribution: 100, cumulativeBtc: 1, portfolioValue: 200, historicalValue: 150 },
      { date: '2024-01-03', cumulativeContribution: 200, cumulativeBtc: 3, portfolioValue: 600, historicalValue: 150 },
      { date: '2024-01-04', cumulativeContribution: 200, cumulativeBtc: 3, portfolioValue: 600, historicalValue: 600 },
    ]);
  });
  assert.equal(result.skippedPurchases, 1);
  assert.equal(result.totalBtc, 0);
});

test('health score uses only purchases attributed to the selected plan', () => {
  const today = new Date().toISOString().slice(0, 10);
  const start = new Date(Date.now() - 28 * 86400000).toISOString().slice(0, 10);
  const plan = {
    id: 'plan-a',
    name: 'Plan A',
    contributionAmount: 50,
    frequency: 'weekly',
    startDate: start,
    endDate: today,
    initialContribution: 0,
    feePercent: 0,
    targetBtc: 0.1,
    targetDate: null,
    notes: '',
    status: 'active',
    createdAt: start,
  };
  const purchases = [
    { planId: 'plan-a', purchaseDate: start, amountUsd: 50, btcReceived: 0.01 },
    { planId: 'plan-b', purchaseDate: start, amountUsd: 500, btcReceived: 1 },
  ];
  const result = healthScore.calculateDcaHealthScore(plan, purchases, 90);
  assert.equal(result.details.currentSats, 1_000_000);
  assert.equal(result.details.targetSats, 10_000_000);
});

test('health score reweights other components when no BTC target is set', () => {
  const today = new Date().toISOString().slice(0, 10);
  const start = new Date(Date.now() - 28 * 86400000).toISOString().slice(0, 10);
  const plan = {
    id: 'plan-a',
    name: 'Plan A',
    contributionAmount: 50,
    frequency: 'weekly',
    startDate: start,
    endDate: today,
    initialContribution: 0,
    feePercent: 0,
    targetBtc: null,
    targetDate: null,
    notes: '',
    status: 'active',
    createdAt: start,
  };
  const result = healthScore.calculateDcaHealthScore(plan, [], 90);
  assert.equal(result.components.goalProgress, 100);
  assert.equal(result.overallScore, 0);
});
