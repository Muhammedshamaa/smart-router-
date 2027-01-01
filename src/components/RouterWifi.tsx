import {useState} from 'react';
import {COLORS,NeoButton,NeoField} from './NeoUI';
import {validSsid,type Report,type WifiChange} from '../routerEngine';

type Props={ar:boolean;pending:boolean;run:(method:'wifiRead'|'clientsRead'|'wifiChange',change?:WifiChange)=>Promise<unknown>};
const labels:Record<string,[string,string]>={
  busy:['جارٍ الاتصال بالراوتر…','Contacting the router…'],
  restricted:['الراوتر يطلب تصريحًا. استخدم أدوات الإدارة الخاصة به.','Permission required. Use the router’s own controls.'],
  timeout:['انتهت المهلة دون رد.','Router did not respond in time.'],
  unsupported:['الراوتر لم يقدّم بيانات متوافقة لهذه الوظيفة.','No compatible data for this feature.'],
  stale:['انتهت صلاحية القراءة أو تغيّرت الإعدادات. اقرأ الشبكات من جديد.','Expired or changed settings. Read Wi-Fi again.'],
  cancel:['ألغيت التغيير.','Change cancelled.'],
  verified:['تم الحفظ وتأكدنا من القيمة الجديدة بقراءتها من الراوتر.','Saved and verified by reading the new value.'],
  unconfirmed:['تعذّر تأكيد التغيير. أعد الاتصال وراجع الإعداد قبل أي محاولة أخرى.','Change unconfirmed. Reconnect and check the setting before trying again.'],
  unavailable:['تعذرت القراءة. راجع اتصال الواي فاي.','Read unavailable. Check Wi-Fi.'],
};
function Radio({i,ar,pending,data,apply}:{i:number;ar:boolean;pending:boolean;data:Report;apply:(c:WifiChange)=>void}){
  const name=data['ssid'+i], choice=data['choice'+i], shown=data['visible'+i];
  const [draft,set]=useState(name);
  const edit=data['rename'+i]==='true', toggle=data['broadcast'+i]==='true';
  return <article className="rounded-xl p-3 border border-slate-400/40 grid gap-3">
    <strong className="break-all">Wi-Fi {i+1} · <bdi>{name}</bdi></strong>
    {shown&&<span>{shown==='1'?(ar?'الشبكة ظاهرة':'Visible'):(ar?'الشبكة مخفية':'Hidden')}</span>}
    {edit&&<>
      <NeoField label={ar?'اسم الشبكة الجديد':'New Wi-Fi name'} value={draft} onChange={set}
        error={validSsid(draft)?undefined:ar?'من ١ إلى ٣٢ بايت، بدون مسافات في البداية أو النهاية.':'Use 1–32 bytes with no leading or trailing spaces.'}/>
      <NeoButton disabled={pending||!validSsid(draft)||draft===name} bg={COLORS.MINT}
        onClick={()=>apply({choice,field:'ssid',value:draft})}>{ar?'مراجعة تغيير الاسم':'Review rename'}</NeoButton>
    </>}
    {toggle&&<NeoButton disabled={pending} bg={COLORS.SKY} onClick={()=>apply({choice,field:'visible',value:shown==='1'?'0':'1'})}>
      {shown==='1'?(ar?'مراجعة إخفاء الشبكة':'Review hiding network'):(ar?'مراجعة إظهار الشبكة':'Review showing network')}
    </NeoButton>}
    {!edit&&!toggle&&<p>{ar?'قراءة فقط':'Read only'}</p>}
  </article>
}
export function RouterWifi({ar,pending,run}:Props){
  const [data,set]=useState<Report>({});
  async function read(method:'wifiRead'|'clientsRead'|'wifiChange',change?:WifiChange){
    set({state:'busy'});
    try{
      const result=await run(method,change) as Report;
      set({...result,method});
    }catch{set({state:change?'unconfirmed':'unavailable'})}
  }
  const ok=data.state==='ok';
  return <section className="grid gap-3 text-sm border-t border-slate-400/30 pt-4">
    <h3 className="font-bold text-base">{ar?'الواي فاي والأجهزة':'Wi-Fi and devices'} · TR-064</h3>
    <p>{ar?'تجريبي على شبكة موثوقة فقط. الأزرار بتظهر حسب دعم الراوتر. التغيير قد يفصل الأجهزة.':'Experimental. Trusted networks only. Available controls depend on the router. Changes may disconnect devices.'}</p>
    <div className="grid grid-cols-2 gap-2">
      <NeoButton disabled={pending} bg={COLORS.MINT} onClick={()=>read('wifiRead')}>{ar?'قراءة الشبكات':'Read Wi-Fi'}</NeoButton>
      <NeoButton disabled={pending} bg={COLORS.SKY} onClick={()=>read('clientsRead')}>{ar?'الأجهزة النشطة':'Active devices'}</NeoButton>
    </div>
    <div role="status">{!ok&&data.state&&(labels[data.state]||labels.unavailable)[ar?0:1]}</div>
    {ok&&data.method==='wifiRead'&&[0,1,2,3].map(i=>data['choice'+i]&&
      <Radio key={data['choice'+i]} i={i} ar={ar} data={data} pending={pending} apply={c=>read('wifiChange',c)}/>)}
    {ok&&data.method==='clientsRead'&&<>
      <strong>{ar?'الأجهزة النشطة في القراءة':'Active in this reading'} · {data.count}</strong>
      {data.partial==='true'&&<p>{ar?'القراءة جزئية، بحد أقصى أول ٣٢ سجلًا.':'Partial reading, up to the first 32 entries.'}</p>}
      {Array.from({length:Math.min(32,Number(data.count))},(_,i)=>
        <div key={i} className="flex flex-wrap justify-between gap-2 border-b border-slate-400/30 py-2">
          <bdi className="break-all">{data['client'+i]||((ar?'غير معروف':'Unknown')+' #'+(i+1))}</bdi><bdi>{data['kind'+i]}</bdi>
        </div>)}
    </>}
  </section>
}
