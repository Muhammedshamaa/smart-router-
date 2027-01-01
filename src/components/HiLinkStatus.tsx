import {useState} from 'react';

import {NeoButton,COLORS} from './NeoUI';
type Reading={state:string;wifi?:number;signal?:number;up?:number;down?:number;rates?:string;rsrp?:number;network?:string;band?:string;CurrentDownload?:number;CurrentUpload?:number;TotalDownload?:number;TotalUpload?:number;CurrentConnectTime?:number};
function volume(n:number){
  return n>=1e9?(n/1e9).toFixed(3)+' GB':n>=1e6?(n/1e6).toFixed(3)+' MB':n+' B';
}
export function HiLinkStatus({readStatus,ar,disabled,zte=false}:{zte?:boolean;readStatus:()=>Promise<unknown>;ar:boolean;disabled:boolean}){
  const [reading,set]=useState<Reading>({state:''});
  async function read(){
    set({state:'busy'});
    try{
      const result=await readStatus() as Reading;
      set(result);
    }catch{set({state:'changed'})}
  }
  return <div className="grid gap-2 text-sm">
    <NeoButton fullWidth bg={COLORS.MINT} onClick={read} disabled={disabled}>
      {ar?'قراءة حالة ':'Read status · '}{zte?'ZTE MF266':'Huawei HiLink'}
    </NeoButton>
    <div role="status">
      {reading.state==='busy'&&(ar?'جارٍ القراءة…':'Reading…')}
      {reading.state==='changed'&&(ar?'راجع الاتصال ثم حدّث الشبكة.':'Check Wi-Fi and refresh.')}
      {reading.state==='unsupported'&&(ar?'تعذرت القراءة من هذا الإصدار.':'Could not read this firmware.')}
      {reading.state==='restricted'&&(ar?'الراوتر يطلب تصريحًا. توقفت القراءة.':'Authorization required. Reading stopped.')}
      {reading.state==='ok'&&<>
        <p>{ar?'قراءة مباشرة من الراوتر':'Router snapshot'}</p>
        {reading.wifi!=null&&<p>{ar?'أجهزة الواي فاي':'Wi-Fi clients'} · {reading.wifi}</p>}
        {reading.signal!=null&&<p>{ar?'إشارة شبكة المحمول':'Cellular signal'} · <bdi>{reading.signal}/5</bdi></p>}
        {reading.down!=null&&<p>{ar?'تنزيل':'Download'} · <bdi>{(reading.down/1000).toFixed(2)} KB/s</bdi></p>}
        {reading.up!=null&&<p>{ar?'رفع':'Upload'} · <bdi>{(reading.up/1000).toFixed(2)} KB/s</bdi></p>}
        {reading.network&&<p>{ar?'نوع الشبكة':'Network type'} · <bdi>{reading.network}</bdi></p>}
        {reading.band&&<p>{ar?'نطاق التردد':'Band'} · <bdi>{reading.band}</bdi></p>}
        {reading.rsrp!=null&&<p>RSRP · <bdi dir="ltr">{reading.rsrp} dBm</bdi></p>}
        {reading.CurrentConnectTime!=null&&<p>{ar?'مدة الجلسة بالدقائق':'Session minutes'} · {Math.floor(reading.CurrentConnectTime/60)}</p>}
        {([['CurrentDownload','CurrentUpload'],['TotalDownload','TotalUpload']] as const).map(([down,up],i)=>
          (reading[down]!=null||reading[up]!=null)&&<div key={down} className="my-2 p-3 border border-slate-400/30 rounded-xl">
            <b>{i?(ar?'إجمالي عدادات الراوتر':'Router totals'):(ar?'الجلسة الحالية':'Current session')}</b>
            <p dir="ltr">↓ {reading[down]==null?'—':volume(reading[down])} · ↑ {reading[up]==null?'—':volume(reading[up])}</p>
          </div>)}
        {(reading.TotalDownload!=null||reading.TotalUpload!=null)&&<small>{ar?'العدادات ممكن تتصفّر، وممكن تختلف عن حساب الشركة للباقة.':'Counters may reset or differ from ISP billing.'}</small>}
        {!zte&&reading.rates!=='ok'&&<p>{ar?'سرعة النقل غير متاحة':'Rates unavailable'}</p>}
      </>}
    </div>
  </div>
}
