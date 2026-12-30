import test from 'node:test';
import assert from 'node:assert/strict';
import {profiles,providers,forProvider,liveAccess,profile} from '../src/routerProfiles.ts';
import {readNetwork,checkGateway} from '../src/localNetwork.ts';
test('provider changes never select a login protocol, retail models remain available',()=>{
  for(const p of providers){
    const list=forProvider(p);
    assert.equal(list[0].id,'generic');
    assert.equal(new Set(list.map(x=>x.id)).size,profiles.length);
    assert.equal(list[0].access,'basic');
  }
  assert.equal(forProvider('WE')[1].id,'h188a');
  assert.equal(forProvider('Orange')[1].id,'h188a');
  assert.equal(forProvider('Vodafone')[1].id,'h188av2');
});
test('no cross-model credentials or guessed support from matching gateway or brand',()=>{
  for(const id of ['vr600','VR600v','h188a','h188av2','dg8045','HG630 V2','generic','unknown','__proto__'])
    assert.equal(liveAccess(id,'192.168.1.1'),'basic');
  assert.equal(liveAccess('vr600v3','192.168.1.1'),'vr600v3');
  assert.equal(liveAccess('vr600v3','192.168.8.1'),'basic');
  assert.equal(liveAccess('B311-221','192.168.8.1'),'hilink');
  assert.equal(liveAccess('hilink','8.8.8.8'),'basic');
  assert.equal(profile('dg8045').access,'basic');
});
test('generic mode accepts different private gateways and filters network status',async()=>{
  for(const gateway of ['192.168.1.1','192.168.8.1','192.168.0.1','10.0.0.1','172.16.50.1']){
    for(const internet of ['validated','portal','unconfirmed','invalid']){
      const bridge={nativePromise:async (_,method)=>method==='current'?{state:'ready',gateway,phone:gateway+'2',networkId:'4',internet}:{result:'reachable'}};
      const route=await readNetwork(bridge);
      assert.equal(route.internet,internet==='invalid'?undefined:internet);
      assert.equal(await checkGateway(bridge,route,gateway),'reachable');
    }
  }
});
