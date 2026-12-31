import {useState} from 'react';
import {androidNetwork,type Route} from '../localNetwork';
import {hilinkGateways} from '../routerProfiles';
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
export function GatewayStatus({route,ar}:{route:Route;ar:boolean}){
  const [data,set]=useState<Record<string,string>>({});
  const {phone,gateway,networkId}=route;
  const live=labels.filter(([key])=>data[key]!==undefined);
  async function read(){
    set({state:'busy'});
    try{
      const fields=await androidNetwork()!.nativePromise('LocalNetwork','homeReport',{phone,gateway,networkId}) as Record<string,string>;
      set({...fields,time:new Date().toLocaleTimeString(ar?'ar-EG':'en-GB')});
    }catch{set({state:'changed'})}
  }
  if(!hilinkGateways.includes(gateway))return <small>{ar?'قراءة UPnP غير متاحة لهذا العنوان.':'UPnP unavailable at this address.'}</small>;
  return <section className="grid gap-2 text-sm">
    <NeoButton bg={COLORS.MINT} fullWidth onClick={read} disabled={data.state==='busy'}>
      {data.state==='busy'?(ar?'جارٍ قراءة الراوتر…':'Reading router…'):(ar?'قراءة حالة الراوتر · UPnP':'Read router status · UPnP')}
    </NeoButton>
    <p>{ar?'قراءة يدوية على شبكة البيت فقط. لا تحتاج كلمة سر ولا تغيّر الإعدادات.':'Manual home network read. No password or settings changes.'}</p>
    <div role="status">
      {data.state==='unsupported'&&(ar?'لم يرسل الراوتر بيانات متوافقة. يظل فحص البوابة متاحًا.':'No compatible response. Gateway check remains available.')}
      {data.state==='changed'&&(ar?'تعذرت القراءة. راجع اتصال الواي فاي.':'Reading unavailable. Check Wi-Fi.')}
      {data.state==='ok'&&<>
        <h3 className="font-bold"><bdi>{data.model||'UPnP'}</bdi> · {data.time}</h3>
        {live.length===0&&<p>{ar?'ظهر اسم الجهاز فقط.':'Only the model was reported.'}</p>}
        {live.map(([key,arab,en,unit])=><div key={key} className="flex justify-between py-2 gap-2 border-b border-slate-400/20">
          <span>{ar?arab:en}</span><bdi dir="auto" className="font-bold">{display(data[key],unit,ar)}</bdi>
        </div>)}
        <small>{ar?'تظهر القيم المتاحة فقط. العدادات تخص الشبكة كلها وقد تبدأ من جديد. لا تمثل استهلاك الباقة.':'Available fields only. Network counters can reset and do not measure billed usage.'}</small>
      </>}
    </div>
  </section>
}
