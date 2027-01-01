import type {Report} from './routerEngine.ts';
import {capabilities} from './routerEngine.ts';
import type {Route} from './localNetwork.ts';

export type Step='homeReport'|'lineReport'|'advertisedServices'|'checkVr';
export type Summary={states:Partial<Record<Step,string>>;read:string[];actions:string[];mismatch:boolean};
export const steps:Step[]=['homeReport','lineReport','advertisedServices','checkVr'];
export const readings=['wan','dsl','snr','dhcp','counters','hosts'] as const;
export const actions=['wifi','rename','visibility','clients','restart'] as const;
function state(r:Report,step:Step){
  if(step==='checkVr')return /^(ready|identity|P0[1-9]|(PAGE-)?(HTTP-[1-5][0-9]{2}|timeout))$/.test(r.state)?r.state:'unavailable';
  if(r.state==='ok'&&r.restricted==='yes')return 'partial';
  return /^(ok|restricted|timeout|unsupported)$/.test(r.state)?r.state:'unavailable';
}
export async function diagnose(route:Route,model:string,run:(step:Step)=>Promise<unknown>,progress:(step:Step)=>void){
  const summary:Summary={states:{},read:[],actions:[],mismatch:false};
  const present=new Set<string>();
  let latest:Report={};
  for(const step of steps){
    const caps=capabilities(route,model,latest);
    if(!caps.upnp||caps.mismatch){summary.mismatch=caps.mismatch;break}
    if(step==='checkVr'&&caps.access!=='vr600v3')continue;
    if(step==='advertisedServices'&&!['ok','unsupported'].includes(summary.states.lineReport||''))continue;
    progress(step);
    const data=await run(step) as Report;
    if(data.state==='changed')throw Error('changed');
    summary.states[step]=state(data,step);
    if(data.state!=='ok')continue;
    if(step==='advertisedServices'){
      summary.actions=actions.filter(k=>data[k]==='yes');
    }else if(step==='homeReport'||step==='lineReport'){
      latest=data;
      const c=capabilities(route,model,data);
      if(c.mismatch){summary.mismatch=true;break}
      if(c.wan)present.add('wan');
      if(c.dsl)present.add('dsl');
      if(data.DownstreamNoiseMargin!=null||data.UpstreamNoiseMargin!=null)present.add('snr');
      if(data.DHCPServerEnable!=null||data.MinAddress!=null)present.add('dhcp');
      if(c.counters)present.add('counters');
      if(data.HostNumberOfEntries!=null)present.add('hosts');
    }
  }
  if(!summary.mismatch)summary.read=readings.filter(k=>present.has(k));
  return {summary,latest};
}
// Only fixed codes from this app, never strings derived from router labels or identifiers.
export function supportText(s:Summary){
  return ['Smart Router 9 P6',...steps.filter(k=>s.states[k]).map(k=>k+'='+s.states[k]),
    'read='+s.read.join(','),'advertised='+s.actions.join(','),'conflict='+s.mismatch].join('\n');
}

export type Sample={time:number;source:string;received?:string;sent?:string};
export function sample(data:Report,time:number):Sample|undefined{
  const valid=(v?:string)=>v&&/^\d{1,15}$/.test(v)?v:undefined;
  const received=valid(data.TotalBytesReceived),sent=valid(data.TotalBytesSent);
  if(!received&&!sent)return;
  return {time,source:data.source,received,sent};
}
export function difference(a:Sample|undefined,b:Sample){
  if(!a||a.source!==b.source)return;
  const seconds=(b.time-a.time)/1000;
  if(seconds<1||seconds>3600)return;
  const direction=(key:'received'|'sent')=>{
    if(a[key]==null||b[key]==null)return;
    const delta=Number(b[key])-Number(a[key]);
    return delta<0?'reset':(delta*8/seconds/1e6).toFixed(3);
  };
  return {seconds:Math.round(seconds),down:direction('received'),up:direction('sent')};
}
