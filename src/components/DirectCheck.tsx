import {useEffect,useRef,useState} from 'react';
import {androidNetwork,readNetwork} from '../localNetwork';
import {NeoCard,NeoButton,COLORS} from './NeoUI';

const messages:Record<string,[string,string]>={
  busy:['جارٍ فحص الاتصال…','Checking connection…'],
  changed:['اتصل بواي فاي البيت على البوابة 192.168.1.1 ثم أعد الفحص.','Connect to home Wi-Fi at 192.168.1.1 then retry.'],
  identity:['تعذر التعرف على VR600. لم تُرسل كلمة السر.','VR600 not identified. Password not sent.'],
  protocol:['تعذر تجهيز الاتصال المباشر. لم تُرسل كلمة السر.','Protocol unavailable. Password not sent.'],
  invalid:['راجع طول كلمة المرور.','Check password length.'],
  rejected:['رفض الراوتر بيانات الدخول. راجعها قبل المحاولة مجددًا.','Login rejected. Check your credentials before retrying.'],
  login:['لم يتأكد تسجيل الدخول. لا تكرر المحاولة الآن.','Login unconfirmed. Avoid repeated attempts.'],
  session:['تعذر تأكيد الجلسة. انتظر انتهاءها قبل إعادة المحاولة.','Session unconfirmed. Wait for it to expire.'],
  firmware:['تعذرت مطابقة موديل الراوتر وإصداره.','Could not verify the model and firmware.'],
  cleanup:['تمت قراءة الإصدار. تعذر تأكيد تسجيل الخروج.','Firmware read. Sign-out unconfirmed.'],
  verified:['تم الاتصال المباشر وقراءة الإصدار وتسجيل الخروج.','Firmware read directly. Signed out.'],
  unavailable:['الفحص غير متاح حاليًا.','Check currently unavailable.']
};
export default function DirectCheck({ar}:{ar:boolean}){
  const bridge=androidNetwork();
  const [result,set]=useState({state:'',version:''});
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
      const data=await bridge!.nativePromise('LocalNetwork','verifyHome',{phone:info.phone,gateway:info.gateway,networkId:info.networkId,language:ar?'ar':'en'}) as {state:string;version?:string};
      if(id===epoch.current)set({state:data.state,version:data.version||''});
    }catch{if(id===epoch.current)set({state:'unavailable',version:''})}
  }
  return <NeoCard bg={COLORS.WHITE} padding="p-4">
    <h2 className="font-bold">{ar?'الاتصال المباشر · تجريبي':'Direct connection · Test'}</h2>
    <p className="my-3 text-sm">{ar?'قراءة موديل الراوتر وإصداره مرة واحدة من غير فتح صفحة الإدارة.':'Read the model and firmware once without opening the admin page.'}</p>
    <NeoButton fullWidth bg={COLORS.MINT} disabled={result.state==='busy'} onClick={verify}>{ar?'اختبر الاتصال المباشر':'Test direct connection'}</NeoButton>
    {messages[result.state]&&<div role="status" className="mt-3 text-sm">
      <p>{messages[result.state][ar?0:1]}</p>
      {result.version&&<bdi dir="ltr">Archer VR600 V3 · {result.version}</bdi>}
    </div>}
  </NeoCard>
}
