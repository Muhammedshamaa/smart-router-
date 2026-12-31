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
  await vault.saveVault(password,original,vault.vaultRevision());
  records.set('smart_router_manager_vault_v2.bak',vault.exportVaultBackup());
  records.set('other','unchanged');
  await vault.resetVault();
  assert.deepEqual([...records],[['other','unchanged']]);
});

test('silent deletion failure is reported', async () => {
  await vault.saveVault(password,original,vault.vaultRevision());
  localStorage.removeItem = () => {};
  await assert.rejects(vault.resetVault());
});

test('verify before confirming and preserve original on cancel or failure', async () => {
  await vault.saveVault(password,replacement,null);
  const file = vault.exportVaultBackup();
  await vault.saveVault(password,original,vault.vaultRevision());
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
  await vault.saveVault(password,original,vault.vaultRevision());
  localStorage.setItem = () => {throw new Error('full');};
  await assert.rejects(vault.importVaultBackup(vault.exportVaultBackup(),password,()=>true));
  assert.deepEqual(await vault.loadVault(password),original);
});

test('reset invalidates stale edits even if storage events are delayed', async () => {
  const revision = await vault.saveVault(password,original,null);
  await vault.resetVault(revision);
  await assert.rejects(vault.saveVault(password,replacement,revision), {code:'changed'});
  assert.equal(vault.vaultRevision(),null);
});

test('concurrent edits from one revision cannot both commit', async () => {
  const revision = await vault.saveVault(password,original,null);
  const results = await Promise.allSettled(['a','b'].map(notes =>
    vault.saveVault(password,{...original,notes},revision)));
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(results.find(r=>r.status==='rejected').reason.code,'changed');
  await assert.rejects(vault.resetVault(revision),{code:'changed'});
});

test('locking while a save is pending prevents that write', async () => {
  const revision = await vault.saveVault(password,original,null);
  let active = true;
  const writing = vault.saveVault(password,replacement,revision,()=>active);
  active = false;
  await assert.rejects(writing,{code:'changed'});
  assert.equal(vault.vaultRevision(),revision);
});

test('password change invalidates older sessions', async () => {
  const revision = await vault.saveVault(password,original,null);
  await vault.changeVaultPassword(password,'other-password',revision);
  await assert.rejects(vault.saveVault(password,replacement,revision),{code:'changed'});
  assert.deepEqual(await vault.loadVault('other-password'),original);
});

test('failed and silently ignored settings writes cannot report success', () => {
  const update = global_speed => vault.updateDb(db => { db.global_speed = global_speed; });
  update(1);
  localStorage.setItem = () => {};
  assert.throws(()=>update(37),vault.SettingsWriteError);
  localStorage.setItem = () => { throw new Error('quota'); };
  assert.throws(()=>update(37),vault.SettingsWriteError);
  assert.equal(vault.loadDb().global_speed,1);
});

test('speed validates the entire string, including Arabic digits', () => {
  for (const bad of ['','1.5','١٫٥','0','1001','10000','-5','2e2','37x',' 4'])
    assert.equal(vault.parseSpeed(bad),null);
  for (const [input,n] of [['١',1],['۲۵',25],['1000',1000],['٣٧',37]])
    assert.equal(vault.parseSpeed(input),n);
});

// Created with c5dacd7 and synthetic fields, before the session changes.
const legacy = 'SRV2W:U+YbKxO6fu4Qp4xr+qI0bw==:Qg6TGxutK0gC7CJ/:5XK85YAtt5DwRfxR27kL5jGD+JOd1V1fm2GtXjbtJsflq1v6U8ubnXwyiDCP/5wbsFbkyT6kdibnDEJGjRHLaOtuHMSQZ6+4NyDrSexRXj3VTeTLnXFsFO0=';

test('privacy migration removes old network metadata without touching vault or unrelated records', () => {
  const id = 'smart_router_manager_db_v2';
  records.set(id, JSON.stringify({lang:'en',global_speed:42,devices:{a:{name:'Example',ip:'10.0.0.1'}},
    last:{brand:'zte',url:'http://10.0.0.1'},ssid:{'2g':'Example'}}));
  records.set(id+'.corrupt','legacy-sample');
  records.set(vault.VAULT_KEY,legacy);
  records.set('unrelated','keep');
  vault.minimizeSettings();
  vault.minimizeSettings();
  assert.deepEqual(JSON.parse(records.get(id)), {lang:'en',global_speed:42,last:{brand:'zte'}});
  assert.equal(records.has(id+'.corrupt'),false);
  assert.equal(records.get('unrelated'),'keep');
  assert.equal(vault.exportVaultBackup(),legacy);
});

test('saving settings never persists extra fields or a device list', () => {
  const settings = vault.loadDb();
  const devices = vault.syncDevices([{hostname:'sample',macaddr:'AA:AA:AA:AA:AA:AA',ipaddr:'10.0.0.1'}],{});
  assert.equal(Object.keys(devices).length,1);
  vault.saveDb({...settings,devices,ssid:{'5g':'example'},password:'example'});
  assert.deepEqual(JSON.parse(records.get('smart_router_manager_db_v2')),settings);
});

test('previous backup opens, edits and reopens without retaining the passphrase in session state',async()=>{
  await vault.importVaultBackup(legacy,'legacy-test-only',()=>true);
  const session = await vault.vaultSession('legacy-test-only',legacy);
  assert.equal(session.key.extractable,false);
  assert.deepEqual(Object.keys(session).sort(),['key','legacyKey','salt']);
  assert.equal(session.legacyKey.extractable,false);
  const data = await vault.loadVault(session,legacy);
  assert.equal(data.notes,'نسخة قديمة');
  const updated = await vault.saveVault(session,{...data,notes:'edited'},legacy);
  assert.match(updated,/^SRV3W:/);
  assert.notEqual(updated.split(':')[1],legacy.split(':')[1]);
  assert.equal((await vault.loadVault(session)).notes,'edited');
  assert.notEqual(updated.split(':')[2],legacy.split(':')[2]);
  assert.equal((await vault.loadVault('legacy-test-only')).notes,'edited');
  const nextSession = await vault.vaultSession('new-test-only',null);
  await vault.changeVaultPassword('legacy-test-only',nextSession,updated);
  assert.equal((await vault.loadVault('new-test-only')).notes,'edited');
  await assert.rejects(vault.loadVault('legacy-test-only'),{code:'wrong_password'});
});

test('an unrecognized existing vault is never presented as an empty slot', () => {
  records.set(vault.VAULT_KEY,'unknown-format');
  assert.notEqual(vault.vaultFormat(),'none');
  assert.equal(vault.exportVaultBackup(),null);
});

test('vault format accepts only known versions and never overwrites on failed migration',async()=>{
  await vault.importVaultBackup(legacy,'legacy-test-only',()=>true);
  await assert.rejects(vault.importVaultBackup(legacy.replace('SRV2W','SRV9W'),'legacy-test-only',()=>true),{code:'corrupt'});
  await assert.rejects(vault.loadVault('bad-password'),{code:'wrong_password'});
  assert.equal(vault.exportVaultBackup(),legacy);
  const fresh=await vault.saveVault(password,original,legacy);
  assert.match(fresh,/^SRV3W:/);
  await assert.rejects(vault.importVaultBackup(fresh.replace('SRV3W','SRV2W'),password,()=>true),{code:'wrong_password'});
  assert.equal(vault.exportVaultBackup(),fresh);
});
