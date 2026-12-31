import {useEffect,useRef,useState} from 'react';
import {androidNetwork,readNetwork} from '../localNetwork';
import {NeoCard,NeoButton,COLORS} from './NeoUI';

const messages:Record<string,[string,string]>={
  busy:['جارٍ فحص الاتصال…','Checking connection…'],
  changed:['اتصل بواي فاي البيت على البوابة 192.168.1.1 ثم أعد الفحص.','Connect to home Wi-Fi at 192.168.1.1 then retry.'],
  identity:['تعذر التعرف على VR600. لم تُرسل كلمة السر.','VR600 not identified. Password not sent.'],
  cancel:['تم إلغاء تسجيل الدخول.','Sign-in cancelled.'],
  timeout:['انتهت مهلة فحص التوافق.','Compatibility check timed out.'],
  P01:['تعذّر استلام بيانات التجهيز.','Setup request failed.'],
  P02:['رد الراوتر فارغ أو غير متوقع.','Empty or unexpected response.'],
  P03:['تعذرت قراءة نتيجة الفحص.','Missing setup result.'],
  P04:['الراوتر رفض طلب التجهيز.','Setup request declined.'],
  P05:['لم يظهر المفتاح العام بالصيغة المتوقعة.','Public key not recognized.'],
  P06:['صيغة المفتاح أو طوله غير مدعوم.','Key format or length unsupported.'],
  P07:['معامل المفتاح غير متوافق.','Public exponent not supported.'],
  P08:['تعذرت قراءة رقم التسلسل.','Sequence not recognized.'],
  P09:['تعذر تجهيز الاتصال على الهاتف.','Phone could not initialize the session.'],
  invalid:['راجع طول كلمة المرور.','Check password length.'],
  rejected:['رفض الراوتر بيانات الدخول. توقف عن المحاولة الآن.','Login rejected. Do not retry now.'],
  loginReply:['رد تسجيل الدخول غير متوقع. لا تكرر المحاولة.','Unexpected sign-in response. Do not retry.'],
  declined:['الراوتر لم يقبل طلب الدخول. لا تكرر المحاولة.','Router declined the request. Do not retry.'],
  login:['لم يتأكد تسجيل الدخول. لا تكرر المحاولة الآن.','Login unconfirmed. Avoid repeated attempts.'],
  session:['تعذر تأكيد الجلسة. انتظر انتهاءها قبل إعادة المحاولة.','Session unconfirmed. Wait for it to expire.'],
  firmware:['تعذرت مطابقة موديل الراوتر وإصداره.','Could not verify the model and firmware.'],
  cleanup:['تمت قراءة الإصدار. تعذر تأكيد تسجيل الخروج.','Firmware read. Sign-out unconfirmed.'],
  verified:['تم الاتصال المباشر وقراءة الإصدار وتسجيل الخروج.','Firmware read directly. Signed out.'],
  unavailable:['الفحص غير متاح حاليًا.','Check currently unavailable.']
};
export default function DirectCheck({ar}:{ar:boolean}){
  const bridge=androidNetwork();
  type Snapshot={state:string;version:string;clients?:string[];downstreamCurrRate?:string;upstreamCurrRate?:string;downstreamMaxRate?:string;upstreamMaxRate?:string};
  const [result,set]=useState<Snapshot>({state:'',version:''});
  const epoch=useRef(0);
  useEffect(()=>{
    const reset=()=>{epoch.current++;set({state:'',version:''})};
    document.addEventListener('visibilitychange',reset);
    return ()=>{epoch.current++;document.removeEventListener('visibilitychange',reset)};
  },[]);
  if(!bridge)return null;
  async function verify(){
    const id=++epoch.current;
    set({state:'busy',version:''});
    try{
      const info=await readNetwork(bridge!);
      if(id!==epoch.current)return;
      if(info.state!=='ready'||info.gateway!=='192.168.1.1'){set({state:'changed',version:''});return}
      const data=await bridge!.nativePromise('LocalNetwork','verifyHome',{profile:'vr600v3',phone:info.phone,gateway:info.gateway,networkId:info.networkId,language:ar?'ar':'en'}) as Snapshot;
      if(id===epoch.current)set({...data,state:data.state,version:data.version||''});
    }catch{if(id===epoch.current)set({state:'unavailable',version:''})}
  }
  const diagnostic=/^(P0[1-9]|HTTP-[0-9]{3}|timeout)$/.test(result.state);
  const label=messages[result.state]?.[ar?0:1]||(ar?'الراوتر لم يقبل طلب الفحص.':'Unexpected HTTP status.');
  return <NeoCard bg={COLORS.WHITE} padding="p-4">
    <h2 className="font-bold">{ar?'الاتصال المباشر · تجريبي':'Direct connection · Test'}</h2>
    <p className="my-3 text-sm">{ar?'هنفحص التوافق الأول. لو نجح، هتظهر نافذة كلمة مرور الإدارة لقراءة الإصدار والأجهزة وسرعة الخط.':'Compatibility is checked before asking for the admin password to read firmware, connected devices and DSL rates.'}</p>
    <NeoButton fullWidth bg={COLORS.MINT} disabled={result.state==='busy'} onClick={verify}>{ar?'اختبر الاتصال المباشر':'Test direct connection'}</NeoButton>
    {result.state&&<div role="status" className="mt-3 text-sm">
      <p>{label}</p>
      {diagnostic&&<p className="font-bold"><bdi dir="ltr">{result.state}</bdi> · {ar?'لم تُرسل كلمة مرور.':'No password sent.'}</p>}
      {result.version&&<bdi dir="ltr">Archer VR600 V3 · {result.version}</bdi>}
      {result.version&&<>
        <div className="grid gap-1 my-2">
          <b>{ar?'سرعات الخط':'DSL rates'} · kbps</b>
          <p>{ar?'مزامنة':'Sync'} <bdi dir="ltr">↓ {result.downstreamCurrRate??'—'} · ↑ {result.upstreamCurrRate??'—'}</bdi></p>
          <p>{ar?'أقصى تقدير':'Attainable'} <bdi dir="ltr">↓ {result.downstreamMaxRate??'—'} · ↑ {result.upstreamMaxRate??'—'}</bdi></p>
        </div>
        <b>{ar?'الأجهزة النشطة':'Active devices'} · {result.clients?.length??(ar?'غير متاح':'Unavailable')}</b>
        {result.clients?.map((name,i)=><div key={i} className="py-1 break-all"><bdi>{name||((ar?'جهاز ':'Device ')+(i+1))}</bdi></div>)}
      </>}
    </div>}
  </NeoCard>
}
