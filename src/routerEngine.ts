import {readNetwork,type Route} from './localNetwork.ts';
import {profiles,profile,liveAccess,hilinkGateways} from './routerProfiles.ts';

export type Report = Record<string,string>;
type Bridge = Parameters<typeof readNetwork>[0];
export type WifiChange={choice:string;field:'ssid'|'visible';value:string};
export function validSsid(s:string){
  return s.length>0 && s.trim()===s && new TextEncoder().encode(s).length<=32 &&
    !/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\uFFFE\uFFFF]/u.test(s);
}
export type OsMode='list'|'block'|'unblock'|'key'|'limit'|'unlimit'|'reboot';
type Method = 'advertisedServices'|'checkVr'|'manageOs'|'restartGateway'|'wifiRead'|'clientsRead'|'wifiChange'|'homeReport'|'lineReport'|'readHiLink'|'readZte'|'verifyHome';
const normalize=(s:string)=>s.trim().toUpperCase().replace(/[ _-]+/g,'');
const aliases=new Map<string,string>();
for(const p of profiles){
  if(!/^(ZTE |Huawei |TP-Link |Zyxel |TOTOLINK |D-Link |Nokia )/.test(p.name)||p.id==='hilink')continue;
  const short=p.name.replace(/^(ZTE (ZXHN )?|Huawei (EchoLife )?|TP-Link (Archer )?|Zyxel |TOTOLINK |D-Link |Nokia )/,'');
  for(const label of [short,p.name,'Archer '+short,'ZXHN '+short]){
    if(label.startsWith('Archer ')&&!p.name.startsWith('TP-Link Archer '))continue;
    if(label.startsWith('ZXHN ')&&!p.name.startsWith('ZTE'))continue;
    aliases.set(normalize(label),p.id);
  }
}
aliases.set('HG531V1','Huawei HG531');
aliases.set('HG630V2','Huawei HG630 V2');
aliases.set('TPLINKARCHERVR600(EU)V3','vr600v3');
aliases.set('ARCHERVR600(EU)V3','vr600v3');

// An advertised model is a hint, never authorization. Do not guess a hardware
// revision from a generic VR600 name or from the provider.
export function identify(report:Report){
  const names=[report.model,report.modelNumber].filter(Boolean).map(normalize);
  const hw=normalize(report.HardwareVersion||'');
  if(names.some(n=>/^(TPLINK)?(ARCHER)?VR600(\(EU\))?$/.test(n)) && /^V[0-9]+(\.0)?$/.test(hw))
    names.push('VR600'+hw.replace(/\.0$/,''));
  if(names.length===2 && !/V[0-9]+(\.0)?$/.test(names[0]) && /^V[0-9]+(\.0)?$/.test(names[1])){
    names.push(names[0]+names[1].replace(/\.0$/,''));
  }
  const matches=new Set(names.map(n=>aliases.get(n)).filter((id):id is string=>!!id));
  if(matches.has('h188av2')&&normalize(report.modelNumber||'')==='V2')matches.delete('h188a');
  const id=[...matches][0];
  const maker=normalize(report.manufacturer||'');
  const vendor=['HUAWEI','ZTE','TPLINK'].find(v=>maker.startsWith(v));
  const vr=names.filter(n=>/^(TPLINK)?(ARCHER)?VR600/.test(n));
  const revision=normalize(report.modelNumber||'');
  const wrongVr=(vr.length>0 && /^V[0-9]/.test(hw) && !/^V3(\.0)?$/.test(hw)) || (vr.length>0 && /^V[0-9]/.test(revision) && !/^V3(\.0)?$/.test(revision)) || vr.some(n=>!/^(TPLINK)?(ARCHER)?VR600(\(EU\))?(V3(\.0)?)?$/.test(n));
  const conflict=report.conflictingIdentity==='yes' || matches.size>1 || !!(vendor&&id&&!normalize(profile(id).name).startsWith(vendor))
    || wrongVr || (vr.length>0 && !!id && id!=='vr600v3');
  return {id:conflict?undefined:id,conflict,vendor,vr:vr.length>0};
}

export function capabilities(route:Route,model:string,report:Report){
  const found=identify(report);
  const chosen=profile(model);
  const mismatch=found.conflict || (chosen.id!=='generic' && (
    (found.vr && (chosen.access==='hilink'||chosen.access==='zte')) ||
    (!!found.id && chosen.id!==found.id && !(chosen.id==='hilink'&&profile(found.id).access==='hilink')) ||
    (!!found.vendor && chosen.access!=='basic'&&!normalize(chosen.name).startsWith(found.vendor))));
  const access=mismatch?'basic':liveAccess(model,route.gateway);
  return {mismatch,access,suggestion:found.id!==chosen.id?found.id:undefined,
    upnp:hilinkGateways.includes(route.gateway),
    dsl:report.DownstreamCurrRate!==undefined||report.UpstreamCurrRate!==undefined,
    counters:report.TotalBytesReceived!==undefined||report.TotalBytesSent!==undefined,
    wan:!!(report.ConnectionStatus||report.PhysicalLinkStatus)};
}

// One foreground session per route. A network switch invalidates even a
// successful response from the old gateway. Password prompts stay native.
export function routerSession(bridge:Bridge,route:Route,model:string){
  let closed=false, pending=false;
  let report:Report={};
  const {phone,gateway,networkId}=route;
  async function current(){
    const fresh=await readNetwork(bridge);
    return !closed && fresh.state==='ready' && fresh.phone===phone &&
      fresh.gateway===gateway && fresh.networkId===networkId;
  }
  async function run(method:Method,ar:boolean,change?:WifiChange,mode?:OsMode):Promise<unknown>{
    if(closed||pending)throw Error('unavailable');
    const caps=capabilities(route,model,report);
    const wifi=['advertisedServices','restartGateway','wifiRead','clientsRead','wifiChange'].includes(method);
    if(method==='wifiChange' && (!change || !change.choice ||
      !(change.field==='ssid'?validSsid(change.value):change.field==='visible'&&/^[01]$/.test(change.value))))throw Error('invalid');
    const os=method==='manageOs'&&model==='routeros'&&!caps.mismatch&&mode&&
      ['list','block','unblock','key','limit','unlimit','reboot'].includes(mode);
    if(!(os||wifi&&caps.upnp&&!caps.mismatch || (method==='homeReport'||method==='lineReport')&&caps.upnp || (method==='verifyHome'||method==='checkVr')&&caps.access==='vr600v3' ||
        method==='readZte'&&caps.access==='zte'||method==='readHiLink'&&caps.access==='hilink'))throw Error('unsupported');
    pending=true;
    try{
      if(!await current())throw Error('changed');
      const args:Record<string,string>={phone,gateway,networkId};
      if(method==='readZte')args.profile=model;
      if(method==='restartGateway')args.language=ar?'ar':'en';
      if(os)Object.assign(args,{mode,profile:model,language:ar?'ar':'en'});
      if(method==='verifyHome'||method==='checkVr')Object.assign(args,{profile:model,language:ar?'ar':'en'});
      if(method==='wifiChange'&&change){
        const {choice,field,value}=change;
        Object.assign(args,{choice,field,value,language:ar?'ar':'en'});
      }
      const data=await bridge.nativePromise('LocalNetwork',method,args);
      if(!await current())throw Error('changed');
      if(!data||typeof data!=='object'||!('state' in data)||typeof data.state!=='string')throw Error('invalid');
      if((method==='homeReport'||method==='lineReport')&&data.state==='ok'){
        const previous=identify(report);
        const next=identify(data as Report);
        // Keep identity evidence only. Never carry counters into a different reading.
        const merged:Report={...data as Report};
        for(const key of ['model','manufacturer','modelNumber','HardwareVersion'])
          if(!merged[key] && report[key])merged[key]=report[key];
        if(previous.conflict || next.conflict || (previous.id&&next.id&&previous.id!==next.id)
           || (previous.vendor&&next.vendor&&previous.vendor!==next.vendor)
           || (previous.vr&&next.id&&next.id!=='vr600v3')
           || (next.vr&&previous.id&&previous.id!=='vr600v3'))
          merged.conflictingIdentity='yes';
        if(previous.id&&!next.id&&!identify(merged).id)merged.model=report.model||report.modelNumber;
        report=merged;
        return report;
      }
      return data;
    }finally{pending=false}
  }
  return {run,close(){closed=true}};
}
