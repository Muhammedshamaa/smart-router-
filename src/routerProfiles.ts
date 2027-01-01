// A provider is a filter, never proof of model, firmware, or an authentication method.
export const providers=['WE','Vodafone','Orange','e& Egypt','other'] as const;
export type Provider=typeof providers[number];
type Access='basic'|'vr600v3'|'hilink'|'zte';
type Profile={id:string;name:string;providers:readonly Provider[];access:Access};
export const profiles:Profile[]=[
  {id:'generic',name:'',providers:[],access:'basic'},
  {id:'routeros',name:'MikroTik RouterOS 7',providers:[],access:'basic'},
  {id:'h188a',name:'ZTE ZXHN H188A',providers:['WE','Orange'],access:'basic'},
  {id:'h188av2',name:'ZTE ZXHN H188A V2',providers:['Vodafone'],access:'basic'},
  {id:'dg8045',name:'Huawei DG8045',providers:['Vodafone'],access:'basic'},
  ...['ZTE ZXHN H168N','ZTE ZXHN H108N','Huawei HG630 V2','Huawei HG633','Huawei DN8245V','Huawei HG531','D-Link DSL-224','TP-Link Archer VR400','TP-Link Archer VR900','TP-Link TD-W9960','TP-Link TD-W8968','TP-Link VN020-F3','Zyxel VMG3625','TOTOLINK ND300'].map(name=>({id:name,name,providers:[],access:'basic' as const})),
  ...['Huawei EchoLife HG8245H','Huawei EG8145V5','ZTE ZXHN F660','ZTE ZXHN F670L','Nokia G-2425G-A','Fiber ONT','4G / 5G CPE','ADSL / VDSL'].map(name=>({id:name,name,providers:[],access:'basic' as const})),
  {id:'vr600v3',name:'TP-Link Archer VR600 V3',providers:[],access:'vr600v3'},
  ...['B311-221','B315s-22','B535-232','B612-233'].map(id=>({id,name:'Huawei '+id,providers:[],access:'hilink' as const})),
  {id:'mf266',name:'ZTE MF266',providers:[],access:'zte'},
  {id:'hilink',name:'Huawei HiLink · 4G / 5G',providers:[],access:'hilink'},
];
export function profile(id:string){return profiles.find(p=>p.id===id)??profiles[0]}
export function forProvider(provider:Provider){
  const match=(p:Profile)=>p.providers.includes(provider);
  return [profiles[0],...profiles.slice(1).filter(match),...profiles.slice(1).filter(p=>!match(p))];
}
export const hilinkGateways=['192.168.8.1','192.168.1.1','192.168.0.1','192.168.100.1'];
export function liveAccess(id:string,gateway:string):Access{
  const type=profile(id).access;
  if(type==='vr600v3'&&gateway==='192.168.1.1')return type;
  if((type==='hilink'||type==='zte')&&hilinkGateways.includes(gateway))return type;
  return 'basic';
}
