import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = fs.readFileSync(path.join(root, 'src/app/dca/purchases-csv.ts'), 'utf8');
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

const { buildPurchasesCsv } = loadedModule.exports;

test('exports purchase and wallet-transfer dates with all purchase details', () => {
  const csv = buildPurchasesCsv([{
    purchaseDate: '2026-12-01',
    portfolio: 'Main portfolio',
    amountUsd: 100,
    btcPrice: 50000,
    btcReceived: 0.002,
    feesUsd: 1.5,
    transactionId: 'tx-123',
    source: 'exchange',
    notes: 'Monthly buy',
    wallet: 'Cold wallet',
    isInWallet: true,
    walletTransferDate: '2026-12-03',
  }]);

  assert.equal(csv.charCodeAt(0), 0xFEFF);
  assert.match(csv, /"Date","Portfolio","Amount USD","BTC price USD","BTC received","Fees USD","Transaction ID","Source","Notes","Wallet","In wallet","Wallet transfer date"/);
  assert.match(csv, /"2026-12-01","Main portfolio","100","50000","0\.002","1\.5","tx-123","exchange","Monthly buy","Cold wallet","true","2026-12-03"/);
});

test('escapes quotes and delimiters in CSV text fields', () => {
  const csv = buildPurchasesCsv([{
    purchaseDate: '2026-12-01',
    portfolio: 'Main, "Long-term"',
    amountUsd: 100,
    btcPrice: 50000,
    btcReceived: 0.002,
    feesUsd: 0,
    transactionId: '',
    source: 'manual',
    notes: 'First line,\nsecond line "quoted"',
    wallet: '',
    isInWallet: false,
    walletTransferDate: null,
  }]);

  assert.match(csv, /"Main, ""Long-term"""/);
  assert.match(csv, /"First line,\nsecond line ""quoted"""/);
  assert.match(csv, /"false",""/);
});
