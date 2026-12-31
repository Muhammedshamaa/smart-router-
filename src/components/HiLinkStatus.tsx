import {useState} from 'react';
import {androidNetwork,type Route} from '../localNetwork';
import {NeoButton,COLORS} from './NeoUI';
type Reading={state:string;wifi?:number;signal?:number;up?:number;down?:number;rates?:string};
export function HiLinkStatus({route,ar}:{route:Route;ar:boolean}){
  const [reading,set]=useState<Reading>({state:''});
  async function read(){
    set({state:'busy'});
    try{
      const {phone,gateway,networkId}=route;
      const result=await androidNetwork()!.nativePromise('LocalNetwork','readHiLink',{phone,gateway,networkId}) as Reading;
      set(result);
    }catch{set({state:'changed'})}
  }
  return <div className="grid gap-2 text-sm">
    <NeoButton fullWidth bg={COLORS.MINT} onClick={read} disabled={reading.state==='busy'}>
      {ar?'قراءة حالة Huawei HiLink':'Read Huawei HiLink status'}
    </NeoButton>
    <div role="status">
      {reading.state==='busy'&&(ar?'جارٍ القراءة…':'Reading…')}
      {reading.state==='changed'&&(ar?'راجع الاتصال ثم حدّث الشبكة.':'Check Wi-Fi and refresh.')}
      {reading.state==='unsupported'&&(ar?'تعذرت القراءة من هذا الإصدار.':'Could not read this firmware.')}
      {reading.state==='restricted'&&(ar?'الراوتر يطلب تصريحًا. توقفت القراءة.':'Authorization required. Reading stopped.')}
      {reading.state==='ok'&&<>
        <p>{ar?'لقطة من الراوتر · إجمالي الشبكة':'Router snapshot · Network totals'}</p>
        {reading.wifi!=null&&<p>{ar?'أجهزة الواي فاي':'Wi-Fi clients'} · {reading.wifi}</p>}
        {reading.signal!=null&&<p>{ar?'إشارة شبكة المحمول':'Cellular signal'} · <bdi>{reading.signal}/5</bdi></p>}
        {reading.down!=null&&<p>{ar?'تنزيل':'Download'} · <bdi>{(reading.down/1000).toFixed(2)} KB/s</bdi></p>}
        {reading.up!=null&&<p>{ar?'رفع':'Upload'} · <bdi>{(reading.up/1000).toFixed(2)} KB/s</bdi></p>}
        {reading.rates!=='ok'&&<p>{ar?'سرعة النقل غير متاحة':'Rates unavailable'}</p>}
      </>}
    </div>
  </div>
}
