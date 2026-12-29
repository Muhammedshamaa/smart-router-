import test from 'node:test';
import assert from 'node:assert/strict';
import {compareRouter, releases} from '../src/compatibility.ts';
const model = 'Archer VR600 v3';
const fw = '1.7.0 Build 240929';
const verdict = (hw,firmware=fw,region='EU')=>compareRouter(hw,firmware,region).verdict;

test('matches six documented EU version and build pairs only',()=>{
  assert.equal(releases.length,6);
  for (const [version,date] of releases) {
    assert.equal(verdict(model,version+' Build '+date),'listed');
    assert.equal(verdict(model,version+' Build 991111'),'unlisted');
  }
  assert.equal(verdict(model,'1.6.0 Build 240929'),'unlisted');
  assert.equal(verdict(model,'1.7.0'),'format');
  assert.equal(verdict(model,'240929'),'buildOnly');
});

test('accepts version labels, build suffixes, eight digit dates and Arabic numerals',()=>{
  assert.equal(verdict('Hardware Version: Archer VR600 v3 00000000',
    'Firmware Version: 1.7.0 0.9.1 v009e.0 Build 240929 Rel.12345n'),'listed');
  assert.equal(verdict('TP-Link Archer VR600(EU) V3.0','1.7.0 Build 20240929','unknown'),'listed');
  assert.equal(verdict('VR600 Ver: ٣.٠','١.٧.٠ Build ٢٤٠٩٢٩'),'listed');
});

test('unknown and conflicting regions cannot produce a full match',()=>{
  assert.equal(verdict(model,fw,'unknown'),'needRegion');
  assert.equal(verdict(model,fw,'other'),'region');
  assert.equal(verdict('VR600(US) V3'),'conflict');
  assert.equal(verdict('VR600(US) V3',fw,'unknown'),'region');
  assert.equal(verdict('VR600(EU) V3',fw,'other'),'conflict');
});

test('distinguishes other models, revisions, missing inputs and unsupported firmware',()=>{
  for (const other of ['VR600v V3','VR6000 V3','VR400 V3','Archer VR600 V3 extra','V3'])
    assert.equal(verdict(other),'model');
  for(const v of ['V2','V1','V3.20','V30']) assert.equal(verdict('VR600 '+v),'hardware');
  assert.equal(verdict(model,''),'missing');
  assert.equal(verdict(''),'missing');
  assert.equal(verdict(model,'1.7.0 Build 240929 unrelated'),'format');
  assert.equal(verdict(model,'1.7.0 Build 240929 ISP'),'format');
});
