import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const source = require('node:fs').readFileSync(
  new URL('../src/components/dca/portfolio-history.ts', import.meta.url),
  'utf8',
);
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

const { buildPortfolioHistory } = loadedModule.exports;

test('builds wallet, separate manual, combined BTC and USD history across price dates', () => {
  const history = buildPortfolioHistory({
    snapshots: [
      { wallet_id: 'wallet-1', balance_sats: 1_000_000, recorded_at: '2026-11-13T12:00:00Z' },
      { wallet_id: 'wallet-1', balance_sats: 2_000_000, recorded_at: '2026-11-15T12:00:00Z' },
    ],
    manualRecords: [
      { purchaseDate: '2026-11-14', btcReceived: 0.005, isInWallet: false, walletTransferDate: null },
    ],
    priceHistory: [
      { timestamp: Date.parse('2026-11-13T12:00:00Z'), price: 50_000 },
      { timestamp: Date.parse('2026-11-14T12:00:00Z'), price: 60_000 },
      { timestamp: Date.parse('2026-11-15T12:00:00Z'), price: 55_000 },
    ],
    walletIds: ['wallet-1'],
    asOfDate: '2026-11-16',
    currentPrice: 54_000,
  });

  assert.deepEqual(history.map(({ walletBtc, manualBtc, combinedBtc, combinedValue }) => ({
    walletBtc,
    manualBtc,
    combinedBtc,
    combinedValue,
  })), [
    { walletBtc: 0.01, manualBtc: 0, combinedBtc: 0.01, combinedValue: 500 },
    { walletBtc: 0.01, manualBtc: 0.005, combinedBtc: 0.015, combinedValue: 900 },
    { walletBtc: 0.02, manualBtc: 0.005, combinedBtc: 0.025, combinedValue: 1375 },
    { walletBtc: 0.02, manualBtc: 0.005, combinedBtc: 0.025, combinedValue: 1350 },
  ]);
});

test('shows manual-only history while wallet balance is not yet known', () => {
  const history = buildPortfolioHistory({
    snapshots: [
      { wallet_id: 'wallet-1', balance_sats: 1_000_000, recorded_at: '2026-11-15T12:00:00Z' },
    ],
    manualRecords: [
      { purchaseDate: '2026-11-13', btcReceived: 0.005, isInWallet: false, walletTransferDate: null },
    ],
    priceHistory: [
      { timestamp: Date.parse('2026-11-13T12:00:00Z'), price: 50_000 },
    ],
    walletIds: ['wallet-1'],
    asOfDate: '2026-11-15',
    currentPrice: 55_000,
  });

  assert.equal(history[0].walletBtc, null);
  assert.equal(history[0].manualBtc, 0.005);
  assert.equal(history[0].combinedBtc, null);
  assert.equal(history[1].walletBtc, 0.01);
  assert.equal(history[1].manualBtc, 0.005);
  assert.equal(history[1].combinedBtc, 0.015);
  assert.equal(history[1].combinedValue, 825);
});
