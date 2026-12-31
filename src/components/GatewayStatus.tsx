import {COLORS,NeoButton} from './NeoUI';

const labels=[
 ['ConnectionStatus','اتصال الإنترنت','WAN status',''],
 ['PhysicalLinkStatus','حالة الخط','Physical link',''],
 ['Uptime','مدة الاتصال','Connection time','min'],
 ['DownstreamCurrRate','مزامنة التنزيل','Download sync','kbps'],
 ['UpstreamCurrRate','مزامنة الرفع','Upload sync','kbps'],
 ['DownstreamMaxRate','أقصى تنزيل مقدّر','Attainable download','kbps'],
 ['UpstreamMaxRate','أقصى رفع مقدّر','Attainable upload','kbps'],
 ['Layer1DownstreamMaxBitRate','حد التنزيل المعلن','Reported downstream','Mbps'],
 ['Layer1UpstreamMaxBitRate','حد الرفع المعلن','Reported upstream','Mbps'],
 ['TotalBytesReceived','عداد التنزيل','Received counter','MB'],
 ['TotalBytesSent','عداد الرفع','Sent counter','MB'],
] as const;
const arabic:Record<string,string>={Connected:'متصل',Disconnected:'غير متصل',Up:'يعمل',Down:'متوقف',Initializing:'بدء التشغيل',Connecting:'جارٍ الاتصال',Authenticating:'التحقق',Disconnecting:'جارٍ الفصل',Unavailable:'غير متاح',PendingDisconnect:'بانتظار الفصل'};
function display(raw:string,unit:string,ar:boolean){
  if(!unit)return ar?arabic[raw]||raw:raw;
  if(unit==='min')return Math.floor(Number(raw)/60)+(ar?' دقيقة':' min');
  if(unit==='kbps')return raw+' kbps';
  return (Number(raw)/1e6).toFixed(3)+' '+unit;
}
export function GatewayStatus({data,ar,read,disabled}:{data:Record<string,string>;ar:boolean;read:()=>void;disabled:boolean}){
  const live=labels.filter(([key])=>data[key]!==undefined);
  return <section className="grid gap-2 text-sm">
    <NeoButton bg={COLORS.MINT} fullWidth onClick={read} disabled={disabled}>
      {data.state==='busy'?(ar?'جارٍ قراءة الراوتر…':'Reading router…'):(ar?'تعرّف على الراوتر واقرأ حالته':'Identify router and read status')}
    </NeoButton>
    <p>{ar?'UPnP · قراءة يدوية على شبكة البيت فقط. لا تحتاج كلمة سر ولا تغيّر الإعدادات.':'UPnP · Manual home network read. No password or settings changes.'}</p>
    <div role="status">
      {data.state==='unsupported'&&(ar?'لم يرسل الراوتر بيانات متوافقة. يظل فحص البوابة متاحًا.':'No compatible response. Gateway check remains available.')}
      {data.state==='changed'&&(ar?'تعذرت القراءة. راجع اتصال الواي فاي.':'Reading unavailable. Check Wi-Fi.')}
      {data.state==='ok'&&<>
        <h3 className="font-bold"><bdi>{[data.manufacturer,data.model,data.modelNumber].filter(Boolean).join(' · ')||'UPnP'}</bdi> · {data.time}</h3>
        {live.length===0&&<p>{ar?'لم يرسل الراوتر قراءات إضافية.':'No additional readings reported.'}</p>}
        {live.map(([key,arab,en,unit])=><div key={key} className="flex justify-between py-2 gap-2 border-b border-slate-400/20">
          <span>{ar?arab:en}</span><bdi dir="auto" className="font-bold">{display(data[key],unit,ar)}</bdi>
        </div>)}
        <small>{ar?'تظهر القيم المتاحة فقط. العدادات تخص الشبكة كلها وقد تبدأ من جديد. لا تمثل استهلاك الباقة.':'Available fields only. Network counters can reset and do not measure billed usage.'}</small>
      </>}
    </div>
  </section>
}
