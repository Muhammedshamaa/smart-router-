import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const script = readFileSync('android-demo/network/pageState.js','utf8');
test('status observes controls without reading fields or changing submissions', () => {
  const events = {};
  let visible = true;
  const window = {addEventListener(key, fn) { assert.ok(!events[key]); events[key] = fn; }};
  const document = {...window,querySelectorAll:()=>[{
    get value() {throw Error('field access');},getClientRects:()=>visible ? [1] : []
  }]};
  const state = () => vm.runInNewContext(script,{window,document});
  assert.equal(state(),4);
  events.click({target:{closest:()=>null,textContent:''}});
  assert.equal(state(),4);
  events.click({target:{closest:()=>null,textContent:'Log in'}});
  assert.equal(state(),5);
  events.error();
  assert.equal(state(),7);
  visible = false;
  assert.equal(state(),3);
});
