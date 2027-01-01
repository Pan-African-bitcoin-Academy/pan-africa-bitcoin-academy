import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = fs.readFileSync(path.join(root, 'src/lib/cryptoAuth.ts'), 'utf8');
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

const { isAccountKeyBackup } = loadedModule.exports;

test('accepts the PBA account backup format generated during account creation', () => {
  assert.equal(
    isAccountKeyBackup({
      format: 'pba-account-key',
      version: 1,
      accountId: `pba_acc_${'a'.repeat(32)}`,
      privateKey: 'base64url-private-key',
      createdAt: '2027-01-01T00:00:00.000Z',
    }),
    true,
  );
});

test('rejects encrypted backups in the direct-key sign-in upload field', () => {
  assert.equal(
    isAccountKeyBackup({
      format: 'pba-dca-encrypted-key',
      version: 1,
      accountId: `pba_acc_${'a'.repeat(32)}`,
      ciphertext: 'encrypted-private-key',
    }),
    false,
  );
});

test('rejects malformed direct-key backup files', () => {
  assert.equal(
    isAccountKeyBackup({
      format: 'pba-account-key',
      version: 1,
      accountId: 'not-an-account-id',
      privateKey: '',
      createdAt: 'not-a-date',
    }),
    false,
  );
});
