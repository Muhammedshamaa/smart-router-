import test from 'node:test';
import assert from 'node:assert/strict';
import {compareRates,rateBps} from '../src/lineComparison.ts';

test('mixed bandwidth units use decimal Mbps in both directions',()=>{
  assert.deepEqual(compareRates('40000','48','Mbps'),{syncMbps:40,qosMbps:48,relation:'above',ratio:120});
  assert.equal(compareRates('12000','1800','Kbps').ratio,15);
  assert.equal(compareRates('12000','1800','Kbps').relation,'below');
  assert.equal(compareRates('12500','12.5','Mbps').relation,'equal');
});
test('Arabic and localized decimals are supported',()=>{
  assert.equal(rateBps('١٢٫٥','Mbps'),12500000);
  assert.equal(rateBps('0,125','Kbps'),125);
});
test('invalid or missing data does not produce a zero reading',()=>{
  for(const raw of ['', '0','-1','NaN','1.5.6','5 Mbps','1e6','0.0001']){
    assert.equal(compareRates(raw,'1','Mbps'),null);
    assert.equal(compareRates('40000',raw,'Kbps'),null);
  }
});
