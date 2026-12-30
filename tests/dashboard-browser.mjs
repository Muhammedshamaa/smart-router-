import {readFileSync,writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import assert from 'node:assert/strict';

const source=readFileSync('android-demo/network/dashboard.html','utf8');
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
