import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const script = readFileSync('android-demo/network/reader.js','utf8');
function read(rows, login=false) {
  const document = {querySelectorAll: selector => selector === 'input[type=password]' && login ?
    [{getClientRects:()=>[1]}] : selector !== 'tr' ? [] : rows.map(values => ({
    getClientRects: () => [1], querySelector: () => null,
    cells: values.map(innerText => ({innerText})),
  }))};
  return JSON.parse(JSON.stringify(vm.runInNewContext(script,{document})));
}
const header = ['Connection Type','Device Name','MAC Address','Real Time-Rate','Traffic Usage'];
const device = ['5G','Sample','hidden','1.093KB/s↑\n6.370KB/s↓','991.826K'];
test('keeps rate direction, decimals and zero, omits MAC', () => {
  assert.deepEqual(read([header,device]).devices,[['Sample','5G','1.093KB/s','6.370KB/s','991.826K']]);
  assert.deepEqual(read([header,['2.4G','','hidden','2B/s↑0B/s↓','1.599M']]).devices,[['—','2.4G','2B/s','0B/s','1.599M']]);
});
test('missing header, disabled monitor and ambiguous rates provide no data', () => {
  assert.deepEqual(read([device]).devices,[]);
  assert.deepEqual(read([header,['--','--','--','--','--'],[...device.slice(0,3),'1 2','5M']]).devices,[]);
});
test('DSL direction follows verified headers only', () => {
  const snr = ['SNR Margin (dB)','8','11.7'];
  assert.deepEqual(read([['','Upstream','Downstream'],snr,['Errors (pkts)','0','0']]).line,[[2,'8','11.7'],[4,'0','0']]);
  assert.deepEqual(read([['','Downstream','Upstream'],snr]).line,[]);
});
test('visible login overrides previous tables',()=>assert.deepEqual(read([header,device],true),{login:true}));
test('keeps separate duplicate devices and drops direction overrides',()=>{
  const r=read([header,device,['5G','\u202eSample',...device.slice(2)]]);
  assert.equal(r.devices.length,2);
  assert.deepEqual(r.devices[0],r.devices[1]);
});
test('advanced alone does not identify an admin landing page',()=>{
  for(const names of [['Advanced'],['Log Out','Advanced']]){
    const document={querySelectorAll:q=>q.startsWith('a,')?names.map(innerText=>({innerText,getClientRects:()=>[1]})):[]};
    assert.equal(vm.runInNewContext(script,{document}).signedIn,names.length===2);
  }
});
test('recognizes admin tabs with no logout text and logout icons',()=>{
  for(const names of [['Basic',' ADVANCED '],['Quick Setup','Advanced'],['Advanced',{title:'Log Out'}]]){
    const document={querySelectorAll:q=>q.startsWith('a,')?names.map(n=>({innerText:typeof n==='string'?n:'',title:n.title,getClientRects:()=>[1]})):[]};
    assert.equal(vm.runInNewContext(script,{document}).signedIn,true);
  }
});
test('native login probe never requests table rows, full read is explicit',()=>{
  const selectors=[];
  const document={querySelectorAll:q=>{selectors.push(q);return []}};
  const run=mode=>vm.runInNewContext('((sessionOnly) => ('+script+'))('+mode+')',{document});
  run(true);
  assert.ok(!selectors.includes('tr'));
  run(false);
  assert.ok(selectors.includes('tr'));
});
test('login probe still recognizes an admin menu without reading traffic',()=>{
  const document={querySelectorAll:q=>q.startsWith('a,')?['Advanced','Basic'].map(innerText=>({innerText,getClientRects:()=>[1]})):[]};
  const result=vm.runInNewContext('((sessionOnly) => ('+script+'))(true)',{document});
  assert.ok(result.signedIn);
  assert.equal(result.devices.length,0);
});

test('alternate labels retain direction and unknown populated layouts are flagged',()=>{
  assert.equal(read([header.slice(0,3).concat('Real-time Rate','TRAFFIC USAGE'),device]).devices.length,1);
  const rate=['Current Rate (kbps)','10','40'];
  assert.deepEqual(read([['','الرفع','التنزيل'],rate]).line,[[0,'10','40']]);
  assert.equal(read([['','Download','Upload'],rate]).unsupported,true);
  assert.equal(read([['new layout'],device]).unsupported,true);
  assert.equal(read([header,['--','--','--','--','--']]).unsupported,false);
  assert.equal(read([]).unsupported,false);
});
