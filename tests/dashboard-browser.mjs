import {readFileSync,writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import assert from 'node:assert/strict';

const source=readFileSync('android-demo/network/dashboard.html','utf8').replace('// EXTENSIONS',()=>['usage','journal'].map(n=>readFileSync('android-demo/network/'+n+'.js','utf8')).join('\n'));
for(const lang of ['ar','en']){
  const data={devices:[['هاتف','5G','1KB/s','256B/s','12.5M'],['<img src=x>','2.4G','0B/s','100B/s','15K']]};
  const encoded=Buffer.from(JSON.stringify(data)).toString('base64');
  const checks=`<script>
    receive('${encoded}');receive('${encoded}');
    const chartOK=document.querySelectorAll('polyline').length===2 && el('cards').textContent.includes('هاتف') && !document.querySelector('img');
    const fits=()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth;
    const narrow=fits();
    update({line:[[0,'10239','40959'],[1,'17687','87249'],[2,'8','11.7'],[4,'0','0']]});
    const lineOK=el('cards').textContent.includes('40.959') && fits();
    el('traffic').click();
    if(narrow && chartOK && lineOK && document.querySelector('.saved') && fits()) document.title='dashboard-pass';
  </script>`;
  const file=join(tmpdir(),'dashboard-'+lang+'.html');
  writeFileSync(file,source.replace('<html>',`<html lang="${lang}">`).replace('</body>',checks+'</body>'));
  const result=execFileSync('google-chrome',['--headless','--disable-gpu','--no-sandbox','--window-size=360,800','--dump-dom','file://'+file],{encoding:'utf8',timeout:30000});
  assert.ok(result.includes('<title>dashboard-pass</title>'),lang);
}

// Regression: manual dashboard opens before automatic recognition. No logout link.
const observe=readFileSync('android-demo/network/reader.js','utf8');
const navigate=readFileSync('android-demo/network/navigate.js','utf8');
const html=`<!doctype html><meta charset="utf-8">
<div id="tabs"><span>Basic</span><span id="advanced">Advanced</span></div>
<nav id="menu" hidden><a href="javascript:void(0);" id="tools">System Tools</a>
<a href="#" id="traffic" hidden><span>Traffic Monitor</span></a></nav>
<button id="save">Save</button>
<script>
const byId=id=>document.getElementById(id);
const clicks=[];
byId('advanced').onclick=()=>{clicks.push('A');byId('menu').hidden=false};
byId('tools').onclick=()=>{clicks.push('S');byId('traffic').hidden=false};
byId('traffic').onclick=()=>clicks.push('T');
byId('save').onclick=()=>clicks.push('wrong');
const state=${observe};
const go=${navigate};
go('traffic');go('traffic','|Advanced');go('traffic','|Advanced|System Tools');
if(state.signedIn && clicks.join('')==='AST')document.title='shortcut-pass';
</script>`;
const testPage=join(tmpdir(),'router-navigation.html');
writeFileSync(testPage,html);
const navResult=execFileSync('google-chrome',['--headless','--disable-gpu','--no-sandbox','--dump-dom','file://'+testPage],{encoding:'utf8',timeout:30000});
assert.ok(navResult.includes('<title>shortcut-pass</title>'),'Menu without logout text');
const toolsPage=join(tmpdir(),'router-journal.html');
const verify=`<script>
  const key='X'.repeat(22);
  let stored='';
  window.prompt=(op,data)=>{if(op==='load')return stored;stored=data;return 'ok'};
  const scan=usage=>update({devices:[['Phone','5G','0B/s','0B/s',usage]],keys:[key]});
  scan('10M');enable();document.querySelector('#modal button:last-child').click();
  scan('12M');
  el('historyBtn').click();
  const ok=recording && el('journal').textContent.includes('2.000 MB');
  el('theme').click();
  update({login:true});
  const clean=!recording && !Object.keys(book.days).length && el('journal').hidden;
  if(ok && clean && JSON.parse(stored).version===1)document.title='history-pass';
</script>`;
writeFileSync(toolsPage,source.replace('</body>',verify+'</body>'));
const toolsResult=execFileSync('google-chrome',['--headless','--disable-gpu','--no-sandbox','--window-size=360,800','--dump-dom','file://'+toolsPage],{encoding:'utf8',timeout:30000});
assert.ok(toolsResult.includes('<title>history-pass</title>'),'Encrypted storage handoff, deltas and logout');
