import {test} from 'node:test';
import assert from 'node:assert/strict';
import {identify,capabilities,routerSession} from '../src/routerEngine.ts';
const route={state:'ready',gateway:'192.168.1.1',phone:'192.168.1.11',networkId:'7'};
test('advertised identifiers resolve to exact profiles, not substrings',()=>{
  for(const [model,id] of [['ZTE ZXHN H188A','h188a'],['ZXHN H188A V2','h188av2'],['DG8045','dg8045'],
    ['B535-232','B535-232'],['HG630V2','Huawei HG630 V2'],['Archer VR600(EU) V3','vr600v3']])
    assert.equal(identify({model}).id,id);
  assert.equal(identify({model:'H188A',modelNumber:'V2'}).id,'h188av2');
  assert.equal(identify({model:'Archer VR600',modelNumber:'V3.0'}).id,'vr600v3');
  for(const model of ['Archer VR600','VR600v','XH188A','DG8045plus','__proto__',''])
    assert.equal(identify({model}).id,undefined);
});
test('contradictory models and manufacturers never enable dedicated access',()=>{
  for(const report of [{manufacturer:'ZTE Corporation'},{model:'H188A'},{model:'VR600 V2'},{model:'VR600 V3',modelNumber:'V2'},{model:'Archer VR600',modelNumber:'V1'},{model:'VR600 V3',modelNumber:'DG8045'}])
    assert.equal(capabilities(route,'vr600v3',report).access,'basic');
  assert.equal(capabilities(route,'generic',{model:'VR600 V3'}).access,'basic');
  assert.equal(capabilities(route,'hilink',{model:'DG8045'}).access,'basic');
});
test('reported capabilities use real fields including zero',()=>{
  const c=capabilities(route,'generic',{TotalBytesSent:'0',ConnectionStatus:'Disconnected'});
  assert.ok(c.wan&&c.counters&&!c.dsl);
  assert.equal(capabilities({...route,gateway:'10.0.0.1'},'dg8045',{}).upnp,false);
});
function fixture(model,respond){
  const calls=[];
  const net={...route};
  const session=routerSession({nativePromise:async(_,method,args)=>{
    if(method==='current')return {...net};
    calls.push({method,args});
    return respond(method);
  }},route,model);
  return {calls,net,session};
}
test('one read never logs in, mismatch blocks subsequent direct attempts',async()=>{
  const {session,calls}=fixture('vr600v3',()=>({state:'ok',model:'DG8045'}));
  await session.run('homeReport',true);
  await assert.rejects(session.run('verifyHome',true),/unsupported/);
  assert.deepEqual(calls.map(c=>c.method),['homeReport']);
});
test('late results discarded on network replacement or session close',async()=>{
  for(const mode of ['network','closed']){
    let resolve;
    const f=fixture('hilink',()=>new Promise(r=>resolve=r));
    const pending=f.session.run('readHiLink',true);
    await new Promise(r=>setImmediate(r));
    await assert.rejects(f.session.run('homeReport',true),/unavailable/);
    if(mode==='network')f.net.networkId='9';else f.session.close();
    resolve({state:'ok'});
    await assert.rejects(pending,/changed/);
  }
});
test('single explicit native request without password or automatic retries',async()=>{
  const f=fixture('vr600v3',()=>({state:'rejected'}));
  assert.equal((await f.session.run('verifyHome',true)).state,'rejected');
  assert.equal(f.calls.length,1);
  assert.deepEqual(Object.keys(f.calls[0].args).sort(),['gateway','language','networkId','phone','profile']);
  f.net.phone='192.168.1.20';
  await assert.rejects(f.session.run('verifyHome',true),/changed/);
  assert.equal(f.calls.length,1);
});
test('TR-064 reads use only the current route and never send credentials',async()=>{
  const f=fixture('h188a',()=>({state:'restricted'}));
  assert.equal((await f.session.run('lineReport',true)).state,'restricted');
  assert.deepEqual(f.calls,[{method:'lineReport',args:{phone:route.phone,networkId:route.networkId,gateway:route.gateway}}]);
});
test('two protocols can complement identity without copying old traffic counts',async()=>{
  const f=fixture('generic',method=>method==='homeReport'?{state:'ok',model:'Archer VR600',TotalBytesReceived:'122'}:
    {state:'ok',HardwareVersion:'V3.0',SoftwareVersion:'2.4',wifi1:'0'});
  await f.session.run('homeReport',false);
  const result=await f.session.run('lineReport',false);
  assert.equal(result.TotalBytesReceived,undefined);
  assert.equal(result.wifi1,'0');
  assert.equal(capabilities(route,'generic',result).suggestion,'vr600v3');
  await assert.rejects(f.session.run('verifyHome',false),/unsupported/);
});
test('cross-protocol disagreement stays blocked after another read',async()=>{
  const f=fixture('vr600v3',method=>({state:'ok',model:method==='homeReport'?'VR600 V3':'DG8045'}));
  for(const method of ['homeReport','lineReport','homeReport'])await f.session.run(method,true);
  await assert.rejects(f.session.run('verifyHome',true),/unsupported/);
});
test('catalog expansion never enables admin sign-in on basic models',()=>{
  for(const name of ['VR900','TD-W9960','TD-W8968','VN020F3','VMG3625','ND300','D-Link DSL-224']){
    const id=identify({model:name}).id;
    assert.ok(id,name);
    assert.equal(capabilities(route,id,{}).access,'basic');
  }
  assert.equal(identify({model:'Archer VR600',HardwareVersion:'V2'}).conflict,true);
});
test('wireless changes validate UTF-8 and do not forward extra fields',async()=>{
  const {session,calls}=fixture('generic',()=>({state:'verified'}));
  const change={choice:'test',field:'ssid',password:'private'};
  for(const value of ['','a\nb','\u202e','ب'.repeat(17)])
    await assert.rejects(session.run('wifiChange',true,{...change,value}),/invalid/);
  assert.equal(calls.length,0);
  await session.run('wifiChange',true,{...change,value:'ب'.repeat(16)});
  assert.equal(calls.length,1);
  assert.equal('password' in calls[0].args,false);
  const other=fixture('vr600v3',()=>({state:'ok',model:'DG8045'}));
  await other.session.run('homeReport',true);
  await assert.rejects(other.session.run('wifiRead',true),/unsupported/);
});
test('RouterOS requires explicit profile, fixed modes, and matching network',async()=>{
  const basic=fixture('h188a',()=>({state:'ok'}));
  await assert.rejects(basic.session.run('manageOs',true,undefined,'list'),/unsupported/);
  const ros=fixture('routeros',()=>({state:'cancel'}));
  await assert.rejects(ros.session.run('manageOs',true,undefined,'reset'),/unsupported/);
  await ros.session.run('manageOs',true,undefined,'key');
  assert.deepEqual(ros.calls[0].args,{gateway:route.gateway,networkId:'7',phone:route.phone,language:'ar',mode:'key',profile:'routeros'});
  ros.net.networkId='8';
  await assert.rejects(ros.session.run('manageOs',false,undefined,'block'),/changed/);
  assert.equal(ros.calls.length,1);
  await basic.session.run('restartGateway',true);
  assert.equal(basic.calls[0].method,'restartGateway');
});
test('cellular queries stay on the explicitly selected family',async()=>{
  const zte=fixture('mf266',()=>({state:'ok',model:'DG8045'}));
  assert.equal(identify({model:'ZTE MF266'}).id,'mf266');
  await zte.session.run('readZte',true);
  assert.equal(zte.calls[0].args.profile,'mf266');
  await assert.rejects(zte.session.run('readHiLink',true),/unsupported/);
  await zte.session.run('lineReport',true);
  await assert.rejects(zte.session.run('readZte',true),/unsupported/);
  for(const id of ['generic','h188a','dg8045','hilink','vr600v3'])
    await assert.rejects(fixture(id,()=>({state:'ok'})).session.run('readZte',true),/unsupported/);
});
