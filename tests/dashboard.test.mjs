import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const script=readFileSync('android-demo/network/dashboard.html','utf8').split('<script>')[1].split('</script>')[0];
function setup(){
  const element=()=>({children:[],style:{},setAttribute(){},appendChild(x){this.children.push(x)},
    set textContent(v){this.text=v;this.children=[]},get textContent(){return (this.text||'')+this.children.map(c=>c.textContent).join(' ')}});
  const nodes={};
  const ctx=vm.createContext({atob,TextDecoder,location:{hash:''},document:{documentElement:element(),
    getElementById:k=>nodes[k]??=element(),createElement:element,createElementNS:element}});
  const run=src=>vm.runInContext(src,ctx);
  run(script);
  return {run,nodes,send:data=>ctx.receive(Buffer.from(JSON.stringify(data)).toString('base64'))};
}
const traffic={devices:[['هاتف','5G','2B/s','1.5KB/s','12K'],['Sample','5G','0B/s','500B/s','1M']]};
test('decodes UTF-8, aggregates mixed units, caps history and does not accumulate usage',()=>{
  const {run,nodes,send}=setup();
  for(let i=0;i<35;i++)send(traffic);
  assert.equal(run('trend.length'),30);
  assert.equal(run('trend[0].join()'),'2000,2');
  assert.match(nodes.cards.textContent,/هاتف/);
  assert.match(nodes.cards.textContent,/12K/);
  assert.equal(run("amount('1.5M')"),1500000);
});
test('shows previous reading explicitly on table switch, clears on login',()=>{
  const {run,nodes,send}=setup();
  send(traffic);
  send({line:[[0,'10239','40959'],[1,'17687','87249'],[2,'8','11.7'],[4,'0','0']]});
  assert.match(nodes.cards.textContent,/40959/);
  nodes.traffic.onclick();
  assert.match(nodes.stamp.textContent,/سابقة/);
  send({login:true});
  assert.equal(run('snapshots.every(s=>!s) && !trend.length'),true);
  assert.doesNotMatch(nodes.cards.textContent,/هاتف/);
});
test('missing or malformed data stays empty and untrusted labels remain text',()=>{
  const {nodes,send}=setup();
  send({devices:[['foo']]});
  assert.match(nodes.cards.textContent,/Traffic Monitor/);
  send({devices:[['<img src=x>','5G','1B/s','2B/s','1M']]});
  assert.match(nodes.cards.textContent,/<img src=x>/);
  send(null);
  assert.match(nodes.stamp.textContent,/سابقة/);
});
