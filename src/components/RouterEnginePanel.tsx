import {useEffect,useRef,useState} from 'react';
import {androidNetwork,type Route} from '../localNetwork';
import {routerSession,capabilities,type Report,type WifiChange} from '../routerEngine';
import {Management} from './Management';
import type {OsMode} from '../routerEngine';
import {RouterWifi} from './RouterWifi';
import {profile} from '../routerProfiles';
import {GatewayStatus} from './GatewayStatus';
import {HiLinkStatus} from './HiLinkStatus';
import DirectCheck from './DirectCheck';

type Props={route:Route;model:string;ar:boolean;choose:(id:string)=>void;onConflict:(blocked:boolean)=>void};
export function RouterEnginePanel({route,model,ar,choose,onConflict}:Props){
  const engine=useRef<ReturnType<typeof routerSession>|null>(null);
  const [pending,setPending]=useState(false);
  const [report,setReport]=useState<Report>({});
  const [reading,setReading]=useState<Report>({});
  const caps=capabilities(route,model,report);
  useEffect(()=>{
    const session=routerSession(androidNetwork()!,route,model);
    engine.current=session;
    return ()=>{session.close();engine.current=null};
  },[route,model]);
  async function run(method:Parameters<ReturnType<typeof routerSession>['run']>[0],change?:WifiChange,mode?:OsMode){
    const session=engine.current;
    if(!session||pending)throw Error('unavailable');
    setPending(true);
    try{return await session.run(method,ar,change,mode)}
    finally{if(session===engine.current)setPending(false)}
  }
  async function discover(method:'homeReport'|'lineReport'){
    const source=method==='homeReport'?'UPnP':'TR-064';
    setReading({state:'busy',source});
    try{
      const data=await run(method) as Report;
      if(data.state==='ok'){
        setReport(data);
        onConflict(capabilities(route,model,data).mismatch);
      }
      setReading({...data,source,time:new Date().toLocaleTimeString(ar?'ar-EG':'en-GB')});
    }catch{setReading({state:'changed',source})}
  }
  const features=[caps.wan&&(ar?'حالة الاتصال':'WAN'),caps.dsl&&(ar?'سرعة الخط':'DSL rates'),
    caps.counters&&(ar?'عدادات الشبكة':'Network counters')].filter(Boolean);
  return <div className="grid gap-3">
    {caps.upnp?<GatewayStatus ar={ar} read={discover} data={reading} disabled={pending}/>:
      <p>{ar?'فحص البوابة فقط على هذا العنوان.':'Gateway check only at this address.'}</p>}
    {reading.state==='ok'&&features.length>0&&<p className="text-sm font-bold">
      {ar?'تمت قراءة ':'Read successfully · '}{features.join(' · ')}</p>}
    {caps.mismatch&&<p role="alert" className="rounded-xl p-3 bg-amber-100 text-amber-950">
      {ar?'بيانات الراوتر تختلف عن الاختيار. أوقفنا الاتصال المخصص. راجع الموديل والإصدار على الملصق.':
        'Router details conflict with the selection. Model-specific access paused. Check the model and revision on the label.'}</p>}
    {caps.suggestion&&reading.state==='ok'&&<div className="grid gap-2 text-sm">
      <p>{ar?'راجع الملصق قبل اعتماد الموديل المقترح. لن يبدأ تسجيل الدخول تلقائيًا.':'Check the label before selecting this model. Sign-in stays manual.'}</p>
      <button className="neo-btn rounded-xl p-3 bg-sky-100 text-sky-950" onClick={()=>choose(caps.suggestion!)}>
        {ar?'اختيار ':'Select '}<bdi>{profile(caps.suggestion).name}</bdi></button>
    </div>}
    {caps.upnp&&!caps.mismatch&&<RouterWifi ar={ar} pending={pending} run={run}/>}
    {!caps.mismatch&&(model==='routeros'||caps.upnp)&&<Management ar={ar} os={model==='routeros'} pending={pending}
      execute={mode=>run(mode?'manageOs':'restartGateway',undefined,mode)}/>}
    {caps.access==='zte'&&<HiLinkStatus zte ar={ar} disabled={pending} readStatus={()=>run('readZte')}/>}
    {caps.access==='hilink'&&<HiLinkStatus ar={ar} disabled={pending} readStatus={()=>run('readHiLink')}/>}
    {caps.access==='vr600v3'&&<DirectCheck ar={ar} disabled={pending} verifyHome={()=>run('verifyHome')}/>}
  </div>
}
