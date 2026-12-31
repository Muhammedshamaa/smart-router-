import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const script=readFileSync('android-demo/network/dashboard.html','utf8').replace('// EXTENSIONS',()=>['usage','journal'].map(n=>readFileSync('android-demo/network/'+n+'.js','utf8')).join('\n')).split('<script>')[1].split('</script>')[0];
function setup(){
  const element=()=>({hidden:true,children:[],style:{},setAttribute(){},appendChild(x){this.children.push(x)},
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
  assert.match(nodes.cards.textContent,/40\.959/);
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
test('sorts by total, converts bytes per second to Mbps and does not compound samples',()=>{
  const {run,send,nodes}=setup();
  send(traffic);send(traffic);
  const out=nodes.cards.textContent;
  assert.ok(out.indexOf('Sample')<out.indexOf('هاتف'));
  assert.match(out,/1\.012 MB/);
  assert.equal(run('speed(125000)'),'1 Mbps');
  assert.equal(run('speed(1)'),'0.000008 Mbps');
  assert.equal(run('times.length'),2);
  send({login:true});
  assert.equal(run('times.length'),0);
});
test('DSL units, SNR meter and shortcut availability follow table state',()=>{
  const {send,nodes}=setup();
  send({line:[[0,'10239','40959'],[2,'8.3','11.6']]});
  assert.match(nodes.cards.textContent,/11\.6 dB/);
  assert.match(nodes.cards.textContent,/10\.239/);
  assert.equal(nodes.jump.hidden,true);
  nodes.traffic.onclick();
  assert.equal(nodes.jump.href,'router55://traffic');
  assert.equal(nodes.jump.hidden,false);
});
test('local journal restores saved totals without a router, sampling or writes',()=>{
  const {run,nodes}=setup();
  run(`const saved=emptyBook();saved.plan=300;saved.renew=25;saved.seen=true;
    saved.days[dateKey(new Date())]={device:43701000};
    globalThis.prompt=op=>{if(op!=='load')throw Error(op);return JSON.stringify(saved)};
    openLocalJournal()`);
  assert.equal(nodes.live.hidden,true);
  assert.equal(nodes.sections.hidden,true);
  assert.match(nodes.journal.textContent,/43\.701 MB/);
  assert.match(nodes.journal.textContent,/300 GB/);
  assert.match(nodes.journal.textContent,/25/);
  assert.doesNotMatch(nodes.journal.textContent,/مسح سجل/);
});
test('offline errors never display a false zero or overwrite saved history',()=>{
  for(const input of ['error',null,'bad json']){
    const {run,nodes}=setup();
    run(`globalThis.prompt=op=>{if(op!=='load')throw Error(op);return ${JSON.stringify(input)}};openLocalJournal()`);
    assert.match(nodes.journal.textContent,/تعذرت/);
    assert.doesNotMatch(nodes.journal.textContent,/0 B|إعداد الباقة/);
  }
});
test('empty offline journal does not claim zero usage, saves a single renewal day',()=>{
  const {run,nodes}=setup();
  run("let stored='';globalThis.prompt=(op,value)=>op==='load'?stored:(stored=value,'ok');openLocalJournal()");
  assert.doesNotMatch(nodes.journal.textContent,/0 B/);
  run("configure();const card=el('modal').children[0];card.children[1].children[0].value='300';const day=card.children[2].children[0]");
  assert.equal(run('day.children.length'),31);
  run("day.value='25';card.children.at(-1).children[1].onclick();openLocalJournal()");
  assert.equal(run('book.plan'),300);
  assert.equal(run('book.renew'),25);
  assert.doesNotMatch(nodes.journal.textContent,/المتبقي/);
});
test('manual ISP usage is separate, survives reopening and expires at renewal',()=>{
  const {run,nodes}=setup();
  run("let stored='';globalThis.prompt=(op,value)=>op==='load'?stored:(stored=value,'ok');openLocalJournal();configure()");
  run("const card=el('modal').children[0];card.children[1].children[0].value='300';card.children[3].children[0].value='250.5';card.children.at(-1).children[1].onclick();openLocalJournal()");
  assert.equal(run('book.providerReading.gb'),250.5);
  assert.match(nodes.journal.textContent,/49\.500 GB/);
  assert.equal(run("Object.keys(book.days).length"),0);
  run("book.providerReading.cycle='2020-03-01';renderJournal()");
  assert.doesNotMatch(nodes.journal.textContent,/49\.500 GB/);
});

test('unsupported table is distinct from loading or signed out',()=>{
  const {nodes,send}=setup();
  send({unsupported:true});
  assert.match(nodes.notice.textContent,/غير مدعوم/);
  send(null);
  assert.doesNotMatch(nodes.notice.textContent,/غير مدعوم/);
  send({login:true});
  assert.match(nodes.notice.textContent,/الدخول/);
});
