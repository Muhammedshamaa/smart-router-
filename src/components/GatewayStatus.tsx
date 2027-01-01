import {COLORS,NeoButton} from './NeoUI';

const labels=[
 ['DHCPServerEnable','خدمة DHCP','DHCP server',''],
 ['MinAddress','أول عنوان DHCP','First DHCP address',''],
 ['MaxAddress','آخر عنوان DHCP','Last DHCP address',''],
 ['SubnetMask','قناع الشبكة','Subnet mask',''],
 ['HardwareVersion','إصدار الجهاز','Hardware version',''],
 ['SoftwareVersion','إصدار البرنامج الثابت','Firmware version',''],
 ['HostNumberOfEntries','سجلات الأجهزة','Host entries',''],
 ['wifi1','اتصالات Wi-Fi · 1','Wi-Fi associations · 1',''],
 ['wifi2','اتصالات Wi-Fi · 2','Wi-Fi associations · 2',''],
 ['wifi3','اتصالات Wi-Fi · 3','Wi-Fi associations · 3',''],
 ['wifi4','اتصالات Wi-Fi · 4','Wi-Fi associations · 4',''],
 ['ConnectionStatus','اتصال الإنترنت','WAN status',''],
 ['PhysicalLinkStatus','حالة الخط','Physical link',''],
 ['Uptime','مدة الاتصال','Connection time','min'],
 ['DownstreamCurrRate','مزامنة التنزيل','Download sync','kbps'],
 ['UpstreamCurrRate','مزامنة الرفع','Upload sync','kbps'],
 ['DownstreamMaxRate','أقصى تنزيل مقدّر','Attainable download','kbps'],
 ['UpstreamMaxRate','أقصى رفع مقدّر','Attainable upload','kbps'],
 ['DownstreamNoiseMargin','هامش ضوضاء التنزيل','Downstream SNR margin','dB'],
 ['UpstreamNoiseMargin','هامش ضوضاء الرفع','Upstream SNR margin','dB'],
 ['DownstreamAttenuation','توهين التنزيل','Downstream attenuation','dB'],
 ['UpstreamAttenuation','توهين الرفع','Upstream attenuation','dB'],
 ['Layer1DownstreamMaxBitRate','حد التنزيل المعلن','Reported downstream','Mbps'],
 ['Layer1UpstreamMaxBitRate','حد الرفع المعلن','Reported upstream','Mbps'],
 ['TotalBytesReceived','عداد التنزيل','Received counter','MB'],
 ['TotalBytesSent','عداد الرفع','Sent counter','MB'],
] as const;
const arabic:Record<string,string>={Enabled:'مفعّلة',Disabled:'متوقفة',Connected:'متصل',Disconnected:'غير متصل',Up:'يعمل',Down:'متوقف',Initializing:'بدء التشغيل',Connecting:'جارٍ الاتصال',Authenticating:'التحقق',Disconnecting:'جارٍ الفصل',Unavailable:'غير متاح',PendingDisconnect:'بانتظار الفصل'};
function display(raw:string,unit:string,ar:boolean){
  if(!unit)return ar&&Object.prototype.hasOwnProperty.call(arabic,raw)?arabic[raw]:raw;
  if(unit==='min')return Math.floor(Number(raw)/60)+(ar?' دقيقة':' min');
  if(unit==='dB')return raw+' dB';
  if(unit==='kbps')return raw+' kbps';
  return (Number(raw)/1e6).toFixed(3)+' '+unit;
}
export function GatewayStatus({data,ar,read,disabled}:{data:Record<string,string>;ar:boolean;read:(method:'homeReport'|'lineReport')=>void;disabled:boolean}){
  const live=labels.filter(([key])=>data[key]!==undefined);
  return <section className="grid gap-2 text-sm">
    <NeoButton bg={COLORS.MINT} fullWidth onClick={()=>read('homeReport')} disabled={disabled}>
      {ar?'تعرّف على الراوتر واقرأ حالته':'Identify router and read status'}
    </NeoButton>
    <NeoButton bg={COLORS.SKY} fullWidth onClick={()=>read('lineReport')} disabled={disabled}>
      {ar?'قراءة الإصدار والاتصالات · TR-064':'Read versions and connections · TR-064'}
    </NeoButton>
    <p>{ar?'كل زر يطلب قراءة واحدة من بوابة المنزل فقط. يعتمد ظهور البيانات على الخدمات المتاحة، ولا تُرسل كلمة مرور.':'Each button requests one home gateway report. Available fields depend on router services. No password sent.'}</p>
    <div role="status">
      {data.source&&<strong dir="ltr">{data.source}</strong>}
      {data.state==='busy'&&<p>{ar?'جارٍ قراءة الراوتر…':'Reading router…'}</p>}
      {data.state==='timeout'&&<p>{ar?'انتهت مهلة القراءة. لم يصل رد في الوقت المحدد.':'No reply within the time limit.'}</p>}
      {(data.state==='restricted'||data.restricted==='yes')&&<p>{ar?'الراوتر منع الوصول لبعض البيانات. توقفت القراءة دون محاولة تسجيل دخول.':'Access restricted. Reading stopped without a sign-in attempt.'}</p>}
      {data.state==='unsupported'&&(ar?'لم يرسل الراوتر بيانات متوافقة. يظل فحص البوابة متاحًا.':'No compatible response. Gateway check remains available.')}
      {data.state==='changed'&&(ar?'تعذرت القراءة. راجع اتصال الواي فاي.':'Reading unavailable. Check Wi-Fi.')}
      {data.state==='ok'&&<>
        <h3 className="font-bold"><bdi>{[data.manufacturer,data.model,data.modelNumber].filter(Boolean).join(' · ')||'UPnP'}</bdi> · {data.time}</h3>
        {live.length===0&&<p>{ar?'لم يرسل الراوتر قراءات إضافية.':'No additional readings reported.'}</p>}
        {live.map(([key,arab,en,unit])=><div key={key} className="flex justify-between py-2 gap-2 border-b border-slate-400/20">
          <span>{ar?arab:en}</span><bdi dir="auto" className="font-bold">{display(data[key],unit,ar)}</bdi>
        </div>)}
        {(data.HostNumberOfEntries!==undefined||live.some(([key])=>key.startsWith('wifi')))&&
          <p>{ar?'سجلات الأجهزة قد تشمل أجهزة غير متصلة. كل عدد Wi-Fi يخص واجهة واحدة، وقد يظهر الجهاز في أكثر من واجهة.':'Host entries may include offline devices. Wi-Fi counts are per interface and may overlap.'}</p>}
        <small>{ar?'تظهر القيم المتاحة فقط. العدادات تخص الشبكة كلها وقد تبدأ من جديد. لا تمثل استهلاك الباقة.':'Available fields only. Network counters can reset and do not measure billed usage.'}</small>
      </>}
    </div>
  </section>
}
