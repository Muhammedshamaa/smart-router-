import {test} from 'node:test';
import assert from 'node:assert/strict';
import {diagnose,supportText,sample,difference} from '../src/diagnostics.ts';
import {routerSession} from '../src/routerEngine.ts';
const route={state:'ready',gateway:'192.168.1.1',phone:'192.168.1.11',networkId:'7'};
function fixture(model,data){
  const calls=[];
  const session=routerSession({nativePromise:async(_,method,args)=>{
    if(method==='current')return route;
    calls.push(method);
    assert.ok(!('password' in args));
    return data[method]??{state:'timeout'};
  }},route,model);
  return {calls,run:()=>diagnose(route,model,m=>session.run(m,true),()=>{})};
}
test('VR setup check without login or secret output',async()=>{
  const f=fixture('vr600v3',{homeReport:{state:'ok',TotalBytesSent:'0',model:'VR600 V3'},
    lineReport:{state:'ok',HostNumberOfEntries:'4',SoftwareVersion:'private'},
    advertisedServices:{state:'ok',clients:'yes',restart:'yes',ssid:'private'},
    checkVr:{state:'HTTP-500'}});
  const {summary}=await f.run();
  assert.deepEqual(f.calls,['homeReport','lineReport','advertisedServices','checkVr']);
  assert.deepEqual(summary.actions,['clients','restart']);
  assert.deepEqual(summary.read,['counters','hosts']);
  assert.equal(summary.states.checkVr,'HTTP-500');
  assert.doesNotMatch(supportText(summary),/private|192[.]168|VR600 V3/);
});
test('conflicting, restricted and unsupported services stop follow-up actions',async()=>{
  const f=fixture('vr600v3',{homeReport:{state:'ok',model:'DG8045'}});
  assert.ok((await f.run()).summary.mismatch);
  assert.deepEqual(f.calls,['homeReport']);
  for(const id of ['h188a','dg8045','Huawei HG630 V2']){
    const p=fixture(id,{lineReport:{state:'ok',restricted:'yes',DHCPServerEnable:'0'}});
    const {summary}=await p.run();
    assert.deepEqual(p.calls,['homeReport','lineReport']);
    assert.equal(summary.states.lineReport,'partial');
    assert.deepEqual(summary.read,['dhcp']);
  }
});
test('report redacts arbitrary errors and distinguishes failed initial page',async()=>{
  const f=fixture('vr600v3',{homeReport:{state:'unknown secret'},checkVr:{state:'PAGE-HTTP-500'}});
  const output=supportText((await f.run()).summary);
  assert.match(output,/PAGE-HTTP-500/);
  assert.doesNotMatch(output,/secret/);
});
test('measured traffic is source-specific, bounded, and handles counter decreases',()=>{
  const a=sample({source:'UPnP',TotalBytesReceived:'0',TotalBytesSent:'32'},0);
  const b=sample({source:'UPnP',TotalBytesReceived:'10000000',TotalBytesSent:'0'},10000);
  assert.deepEqual(difference(a,b),{seconds:10,down:'8.000',up:'reset'});
  assert.equal(difference(a,{...b,source:'TR-064'}),undefined);
  assert.equal(difference(a,{...b,time:500}),undefined);
  assert.equal(difference(a,{...b,time:4000000}),undefined);
  assert.equal(sample({TotalBytesSent:'invalid'},2000),undefined);
});
