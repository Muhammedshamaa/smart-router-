let book=emptyBook(),recording=false,tab='cycle',latestKeys=[],recent=[],messages=[],saveError=false;
const journal=el('journal');
const labelsRange=ar?['اليوم','٧ أيام','الشهر','الدورة']:['Today','7 days','Month','Cycle'];
const ranges=['today','week','month','cycle'];
function size(n){
  const i=n>=1e9?3:n>=1e6?2:n>=1000?1:0;
  return (n/1000**i).toFixed(i?3:0)+' '+['B','KB','MB','GB'][i];
}
function action(parent,text,fn){
  const b=add(parent,'button',text,'action');b.type='button';b.onclick=fn;return b;
}
function record(){
  if(recording)saveError=prompt('save',JSON.stringify(book))!=='ok';
  el('storageWarning').hidden=!saveError;
}
function announce(s){
  messages.unshift(s);messages=messages.slice(0,4);
  el('alerts').textContent=messages.join(' • ');el('alerts').hidden=false;
}
function clearSession(){
  recording=false;book=emptyBook();latestKeys=[];recent=[];messages=[];
  el('alerts').hidden=true;el('alerts').textContent='';
  el('modal').hidden=true;el('modal').textContent='';
  journal.hidden=true;journal.textContent='';el('live').hidden=false;
}
function observe(rows,keys){
  latestKeys=Array.isArray(keys)?keys.map(k=>typeof k==='string'&&/^[a-zA-Z0-9_-]{22}$/.test(k)?k:''):[];
  const events=account(book,rows.map((row,i)=>[latestKeys[i],Math.round(amount(row[4]))]),new Date());
  recent=[...new Set([...recent,...events.fresh])].slice(-100);
  if(events.fresh.length)announce(t('أجهزة ظهرت لأول مرة · ','First seen · ')+events.fresh.length);
  if(events.threshold)announce(t('وصل الاستهلاك المقدّر إلى ','Estimated usage reached ')+events.threshold+'%');
  if(events.reset)announce(t('انخفض عدّاد جهاز. بدأ الحساب من قراءة جديدة.','Counter decreased. A new baseline was set.'));
  if(events.skipped && !messages.includes(t('بعض الأجهزة بلا معرّف ثابت','Some devices lack stable IDs')))announce(t('بعض الأجهزة بلا معرّف ثابت','Some devices lack stable IDs'));
  record();
  if(!journal.hidden)renderJournal();
}
function modal(title,body,apply,submit){
  const wrap=el('modal');wrap.textContent='';wrap.hidden=false;
  const card=add(wrap,'article');add(card,'h2',title);body(card);
  const error=add(card,'p','','error');
  const buttons=add(card,'div',undefined,'row');
  const close=()=>{wrap.hidden=true;wrap.textContent=''};
  action(buttons,t('إلغاء','Cancel'),close);
  action(buttons,submit||t('حفظ','Save'),()=>{
    const message=apply();
    if(message){error.textContent=message;return}
    close();display();if(!journal.hidden)renderJournal();
  });
}
function field(box,label,value,type){
  const root=add(box,'label',label);
  const input=add(root,'input');input.type=type;input.value=value;input.maxLength=32;return input;
}
function rename(id){
  let name;
  modal(t('اسم محلي للجهاز','Local device alias'),box=>{
    name=field(box,t('الاسم','Name'),book.aliases[id]||'','text');
    add(box,'small',recording?t('محفوظ على هذا الهاتف','Saved on this phone'):t('لهذه الجلسة فقط','For this session only'));
  },()=>{
    if(!book.known[id])return t('أعد قراءة الجهاز','Refresh device first');
    const value=name.value.trim().replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g,'').slice(0,32);
    if(value)book.aliases[id]=value;else delete book.aliases[id];
    record();
  });
}
function enable(){
  modal(t('تفعيل سجل المنزل','Enable home journal'),box=>{
    add(box,'p',t('فعّله على نفس شبكة البيت فقط. السجل الواحد يضم فروق العدادات والأسماء التي تختارها ومعرّفات محلية لمدة تصل إلى ٩٣ يومًا. لا تُحفظ كلمات المرور أو عناوين MAC.','Enable only on the same home network. One encrypted journal stores deltas, aliases and local identifiers for up to 93 days. No passwords or MAC addresses.'));
    add(box,'p',t('فتح سجل سابق يستبدل سجل الجلسة المؤقت.','An existing journal replaces temporary session data.'));
  },()=>{
    const raw=prompt('load','');
    if(raw==='error'||raw===null)return t('تعذرت قراءة السجل. لم يتم تغييره.','Could not open journal. No changes made.');
    if(raw){
      try{const saved=JSON.parse(raw);if(saved.version!==1)throw Error();book=saved}
      catch{return t('تعذرت قراءة السجل','Invalid journal')}
    }
    recording=true;recent=[];
    if(snapshots[0]&&active[0])observe(snapshots[0].rows,latestKeys);else record();
  },t('تفعيل','Enable'));
}
function configure(){
  let cap,day;
  modal(t('إعداد الباقة','Set plan'),box=>{
    cap=field(box,t('حجم الباقة بالجيجابايت','Plan size in GB'),book.plan||'','number');
    day=field(box,t('يوم التجديد من ١ إلى ٣١','Renewal day 1–31'),book.renew,'number');
    add(box,'small',t('التنبيه عند ٥٠٪ و٨٠٪ و٩٠٪ أثناء القراءة.','Alerts at 50%, 80% and 90% while reading.'));
  },()=>{
    const limit=Number(cap.value),renewal=Number(day.value);
    if(!(limit>0&&limit<=100000&&Number.isInteger(renewal)&&renewal>=1&&renewal<=31))return t('راجع الحجم واليوم','Check size and renewal day');
    if(book.plan!==limit||book.renew!==renewal)book.warned=0;
    book.plan=limit;book.renew=renewal;record();
  });
}
function renderJournal(){
  journal.textContent='';
  const now=new Date(), today=dateKey(now), week=new Date(now);week.setDate(now.getDate()-6);
  const cycle=cycleStart(now,book.renew);
  const start={today,week:dateKey(week),month:today.slice(0,8)+'01',cycle}[tab];
  const summary=add(journal,'article',undefined,'hero');
  add(summary,'h2',recording?t('سجل المنزل مفعّل','Home journal on'):t('سجل مؤقت','Session only'));
  if(!recording)action(summary,t('فتح أو تفعيل سجل المنزل','Open or enable home journal'),enable);
  else action(summary,t('إغلاق السجل','Close journal'),()=>{clearSession();snapshots=[null,null];trend=[];times=[];active=[false,false];display()});
  add(summary,'p',t('أول قراءة نقطة بداية. تُحسب الفروق يوم رصدها، وقد تختلف عن فاتورة الشركة.','First reading sets the baseline. Deltas count on observation day and may differ from your bill.'),'muted');
  const bar=add(journal,'div',undefined,'range');
  ranges.forEach((key,i)=>action(bar,labelsRange[i],()=>{tab=key;renderJournal()}).setAttribute('aria-pressed',String(key===tab)));
  const data=totals(book,start,today);
  const box=add(journal,'article');
  add(box,'small',start+' → '+today).dir='ltr';
  add(box,'b',size(data.total),'big');
  if(tab==='cycle'&&book.plan){
    const limit=book.plan*1e9;
    add(box,'p',t('المتبقي المقدّر · ','Estimated remaining · ')+size(Math.max(0,limit-data.total)));
    add(add(box,'div',undefined,'track'),'div',undefined,'fill').style.width=Math.min(100,data.total*100/limit)+'%';
    add(box,'small',book.plan+' GB · '+t('يوم التجديد ','Renewal day ')+book.renew);
  }
  action(box,t('إعداد الباقة','Plan settings'),configure);
  const days=Object.keys(book.days).filter(d=>d>=start&&d<=today).sort().reverse();
  if(!days.length)add(box,'p',t('لا توجد فروق مسجلة في الفترة.','No observed deltas in this period.'));
  else{
    add(box,'h2',t('الأكثر استهلاكًا','Top devices'));
    for(const [id,n] of Object.entries(data.devices).sort((a,b)=>b[1]-a[1])){
      const row=add(box,'div',undefined,'row');
      add(row,'bdi',book.aliases[id]||'#'+id.slice(0,6));add(row,'b',size(n)).dir='ltr';
    }
    add(box,'h2',t('حسب اليوم','By day'));
    for(const day of days){
      const row=add(box,'div',undefined,'row');
      add(row,'time',day);add(row,'b',size(totals(book,day,day).total)).dir='ltr';
    }
  }
  add(box,'small',t('مرات انخفاض العدادات · ','Counter drops · ')+book.resets);
  action(journal,t('مسح سجل المنزل من الهاتف','Erase home journal'),()=>modal(t('مسح دائم؟','Erase permanently?'),b=>{
    add(b,'p',t('سيتم حذف السجل والأسماء والباقة حتى لو كان السجل مغلقًا.','Deletes saved history, aliases and plan even if closed.'));
  },()=>{
    if(prompt('clear','')!=='ok')return t('تعذر المسح','Erase failed');
    clearSession();snapshots=[null,null];trend=[];times=[];active=[false,false];el('storageWarning').hidden=true;
  },t('مسح','Erase')));
}
el('historyBtn').textContent=t('الباقة والسجل','Plan & history');
el('historyBtn').onclick=()=>{
  journal.hidden=!journal.hidden;el('live').hidden=!journal.hidden;
  if(!journal.hidden)renderJournal();
};
el('homeBtn').textContent=t('المتابعة','Overview');
el('homeBtn').onclick=()=>{journal.hidden=true;el('live').hidden=false};
el('theme').onclick=()=>document.documentElement.classList.toggle('dark');
el('alerts').onclick=()=>{el('alerts').hidden=true;messages=[];recent=[];display()};
el('storageWarning').textContent=t('تعذر حفظ السجل.','Journal save failed.');
el('access').textContent=t('الحظر وفك الحظر','Access control');
el('priority').textContent=t('الأولوية والسرعة','QoS & bandwidth');
el('controlHint').textContent=t('تفتح أدوات الراوتر. راجع الجهاز وأكّد التغيير هناك.','Opens router controls. Check the device and confirm there.');
