import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const script=readFileSync('android-demo/network/navigate.js','utf8');
function menu(names,{login=false,href='#',form=false}={}){
  const clicks=[];
  const nodes=names.map(innerText=>({innerText,click:()=>clicks.push(innerText),getClientRects:()=>[1],
    contains:()=>false,querySelector:()=>null,closest:q=>q.startsWith('form')?form:null,hasAttribute:()=>false,getAttribute:k=>k==='href'?href:null,matches:q=>q.startsWith('a,')}));
  const document={querySelectorAll:key=>key.startsWith('input')?(login?nodes:[]):nodes};
  return {clicks,go:vm.runInNewContext(script,{document,getComputedStyle:()=>({visibility:'visible'})})};
}
test('uses only the requested menu, one step at a time',()=>{
  const {go,clicks}=menu(['Advanced','System Tools','Save','Apply']);
  assert.equal(go('traffic'),'System Tools');
  assert.equal(go('traffic','|System Tools'),'wait');
  assert.deepEqual(clicks,['System Tools']);
  const final=menu(['Traffic Monitor','Status','Save']);
  assert.equal(final.go('dsl'),'done');
  assert.deepEqual(final.clicks,['Status']);
});
test('aborts ambiguous, login, external and form actions',()=>{
  for(const m of [menu(['Status','Status']),menu(['Status'],{form:true}),menu(['Status'],{login:true}),menu(['Status'],{href:'https://example.org'})]){
    m.go('dsl');
    assert.equal(m.clicks.length,0);
  }
});
test('traffic monitor shortcut works with a mixed-case menu without logout',()=>{
  const m=menu(['TRAFFIC   Monitor','Save']);
  assert.equal(m.go('traffic'),'done');
  assert.deepEqual(m.clicks,['TRAFFIC   Monitor']);
});
test('control shortcuts require a navigation context and never click actual controls',()=>{
 for (const target of ['access','priority']){
   const m=menu(['Access Control','QoS','Save','Block','Delete','Apply']);
   m.go(target);
   assert.deepEqual(m.clicks,[]);
 }
});
