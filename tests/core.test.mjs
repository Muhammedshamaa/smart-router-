import test, {beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import { localAdminUrl } from '../src/localAdmin.ts';
import * as vault from '../src/storage.ts';

const password = 'test-only-123';
const original = {...vault.emptyVault(), notes:'original'};
const replacement = {...vault.emptyVault(), notes:'replacement'};
const records = new Map();
beforeEach(() => {
  records.clear();
  Object.defineProperty(globalThis, 'localStorage', {configurable: true, value: {
    getItem: k => records.get(k) ?? null,
    setItem: (k,v) => records.set(k,v),
    removeItem: k => records.delete(k),
  }});
});

test('opens private IPv4 origins only', () => {
  assert.equal(localAdminUrl('192.168.1.1'),'http://192.168.1.1/');
  assert.equal(localAdminUrl('https://172.16.0.1:8443'),'https://172.16.0.1:8443/');
  for (const url of ['https://example.org','10.0.0.1/path','http://user:pass@10.0.0.1',
    '172.32.0.1','192.168.001.1','10.0.0.256','10.0.0.1:65536','10.0.0.1?x','javascript:alert(1)'])
    assert.equal(localAdminUrl(url),null);
});

test('reset removes both keys and preserves unrelated data', async () => {
  await vault.saveVault(password,original);
  records.set('smart_router_manager_vault_v2.bak',vault.exportVaultBackup());
  records.set('other','unchanged');
  vault.resetVault();
  assert.deepEqual([...records],[['other','unchanged']]);
});

test('silent deletion failure is reported', async () => {
  await vault.saveVault(password,original);
  localStorage.removeItem = () => {};
  assert.throws(vault.resetVault);
});

test('verify before confirming and preserve original on cancel or failure', async () => {
  await vault.saveVault(password,replacement);
  const file = vault.exportVaultBackup();
  await vault.saveVault(password,original);
  const previous = vault.exportVaultBackup();
  let confirmations = 0;
  const cancel = () => { confirmations++; return false; };
  await assert.rejects(vault.importVaultBackup(file,'incorrect',cancel));
  await assert.rejects(vault.importVaultBackup('bad',password,cancel));
  assert.equal(confirmations,0);
  assert.equal(await vault.importVaultBackup(file,password,cancel),false);
  assert.equal(confirmations,1);
  assert.equal(vault.exportVaultBackup(),previous);
  assert.equal(await vault.importVaultBackup(file,password,()=>true),true);
  assert.deepEqual(await vault.loadVault(password),replacement);
});

test('failed write preserves active data', async () => {
  await vault.saveVault(password,original);
  localStorage.setItem = () => {throw new Error('full');};
  await assert.rejects(vault.importVaultBackup(vault.exportVaultBackup(),password,()=>true));
  assert.deepEqual(await vault.loadVault(password),original);
});
