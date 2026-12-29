import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const script = readFileSync('android-demo/network/reader.js','utf8');
function read(rows) {
  const document = {querySelectorAll: selector => selector !== 'tr' ? [] : rows.map(values => ({
    getClientRects: () => [1], querySelector: () => null,
    cells: values.map(innerText => ({ innerText })),
  }))};
  return vm.runInNewContext(script,{document});
}
const header = ['Connection Type','Device Name','MAC Address','Real Time-Rate','Traffic Usage'];
const device = ['5G','Sample','hidden','1.093KB/s↑\n6.370KB/s↓','991.826K'];
test('traffic snapshot keeps units and omits address column', () => {
  assert.equal(read([header, device]), 'Sample · 5G\n↑ 1.093KB/s    ↓ 6.370KB/s    Σ 991.826K');
  assert.match(read([header,['2.4G','','hidden','2B/s↑0B/s↓','1.599M']]), /↓ 0B\/s/);
});
test('missing header, disabled monitor and ambiguous rates provide no data', () => {
  assert.equal(read([device]),'');
  assert.equal(read([header,['--','--','--','--','--'],[...device.slice(0,3),'1 2','5M']]),'');
});
test('DSL direction follows verified headers only', () => {
  const snr = ['SNR Margin (dB)','8.2','11.7'];
  assert.equal(read([['','Upstream','Downstream'],snr]),'SNR Margin (dB)\n↑ 8.2    ↓ 11.7');
  assert.equal(read([['','Downstream','Upstream'],snr]),'');
});
