import {diagnose,difference,sample,type Sample,type Step,type Summary} from '../diagnostics';
import {CompatibilityReport} from './CompatibilityReport';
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
  },[route.networkId,route.phone,route.gateway,model]);
  async function run(method:Parameters<ReturnType<typeof routerSession>['run']>[0],change?:WifiChange,mode?:OsMode){
    const session=engine.current;
    if(!session||pending)throw Error('unavailable');
    setPending(true);
    try{return await session.run(method,ar,change,mode)}
    finally{if(session===engine.current)setPending(false)}
  }
  const [summary,show]=useState<Summary>();
  const [step,progress]=useState<Step>();
  const [failed,fail]=useState(false);
  const previous=useRef<Sample|undefined>(undefined);
  const [delta,measure]=useState<ReturnType<typeof difference>>();
  async function check(){
    const session=engine.current;
    if(!session||pending)return;
    setPending(true);show(undefined);fail(false);setReading({});measure(undefined);
    try{
      const result=await diagnose(route,model,method=>session.run(method,ar),progress);
      if(session!==engine.current)return;
      show(result.summary);
      if(result.latest.state==='ok'){
        setReport(result.latest);
        onConflict(result.summary.mismatch);
      }
    }catch{if(session===engine.current)fail(true)}
    finally{if(session===engine.current){progress(undefined);setPending(false)}}
  }
  function rate(v?:string){return v==='reset'?(ar?'العداد انخفض':'Counter decreased'):v==null?'—':v+' Mbps'}
  async function discover(method:'homeReport'|'lineReport'){
    const source=method==='homeReport'?'UPnP':'TR-064';
    show(undefined);fail(false);measure(undefined);
    setReading({state:'busy',source});
    try{
      const data=await run(method) as Report;
      if(data.state==='ok'){
        setReport(data);
        const next=sample({...data,source},performance.now());
        if(next&&!capabilities(route,model,data).mismatch){
          measure(difference(previous.current,next));
          previous.current=next;
        }else previous.current=undefined;
        onConflict(capabilities(route,model,data).mismatch);
      }
      setReading({...data,source,time:new Date().toLocaleTimeString(ar?'ar-EG':'en-GB')});
    }catch{setReading({state:'changed',source})}
  }
  const features=[caps.wan&&(ar?'حالة الاتصال':'WAN'),caps.dsl&&(ar?'سرعة الخط':'DSL rates'),
    caps.counters&&(ar?'عدادات الشبكة':'Network counters')].filter(Boolean);
  return <div className="grid gap-3">
    {caps.access==='vr600v3'&&<DirectCheck ar={ar} disabled={pending} verifyHome={()=>run('verifyHome')}/>}
    {caps.upnp&&!caps.mismatch&&<CompatibilityReport ar={ar} pending={pending} start={check} value={summary} step={step} failed={failed}/>}
    {caps.upnp?<GatewayStatus ar={ar} read={discover} data={reading} disabled={pending}/>:
      <p>{ar?'فحص البوابة فقط على هذا العنوان.':'Gateway check only at this address.'}</p>}
    {reading.state==='ok'&&features.length>0&&<p className="text-sm font-bold">
      {ar?'تمت قراءة ':'Read successfully · '}{features.join(' · ')}</p>}
    {reading.state==='ok'&&caps.counters&&!caps.mismatch&&<div className="rounded-xl p-3 text-sm border border-slate-400/30">
      {delta?<><b>{ar?'متوسط حركة الشبكة خلال آخر':'Average network traffic over'} {delta.seconds} {ar?'ثانية':'s'}</b>
        <p dir="ltr">↓ {rate(delta.down)} · ↑ {rate(delta.up)}</p></>:
        <p>{ar?'اقرأ نفس المصدر بعد عدة ثوان لحساب متوسط حركة الشبكة.':'Read the same source again in a few seconds for average network traffic.'}</p>}
    </div>}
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

  </div>
}
