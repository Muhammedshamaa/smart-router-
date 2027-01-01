import test from 'node:test';
import assert from 'node:assert/strict';
import {readNetwork, gatewayScheme, checkGateway} from '../src/localNetwork.ts';

const route = {state:'ready', phone:'192.168.50.9', gateway:'192.168.50.1', networkId:'42'};
const fake = data => ({nativePromise: async () => data});

test('accepts private network snapshots and strips unneeded fields', async () => {
  assert.deepEqual(await readNetwork(fake({...route,ssid:'sample'})),route);
  for (const change of [{gateway:'1.1.1.1'}, {gateway:route.phone}, {phone:'invalid'},
      {gateway:'192.168.50.1:80'}, {networkId:''},{gateway:'10.0.0.1/path'}]) {
    assert.equal((await readNetwork(fake({...route,...change}))).state,'failed');
  }
});

test('reports Wi-Fi unavailability without inventing a gateway',async()=>{
  for (const state of ['offline','vpn','notWifi','noRoute','denied']) {
    assert.deepEqual(await readNetwork(fake({state,gateway:route.gateway})),{state});
  }
  assert.equal((await readNetwork({nativePromise:async()=>{throw Error();}})).state,'failed');
});

test('checks are limited to the active gateway and default web ports',async()=>{
  assert.equal(gatewayScheme(route,route.gateway),'http');
  assert.equal(gatewayScheme(route,'https://192.168.50.1:443'),'https');
  let calls=0;
  const bridge = {nativePromise:async(plugin,method,options)=>{
    calls++;
    assert.equal(plugin,'LocalNetwork');
    assert.equal(method,'check');
    assert.deepEqual(options,{phone:route.phone,gateway:route.gateway,networkId:'42',scheme:'https'});
    return {result:'reachable'};
  }};
  for (const address of ['192.168.50.2', '192.168.50.1:8080','https://192.168.50.1:80','example.org']) {
    assert.equal(await checkGateway(bridge,route,address),'failed');
  }
  assert.equal(calls,0);
  assert.equal(await checkGateway(bridge,route,'https://192.168.50.1'),'reachable');
  assert.equal(calls,1);
});

test('timeout, denied, refused and stale routes never turn into success',async()=>{
  for (const result of ['timeout','denied','refused','changed','failed']) {
    assert.equal(await checkGateway(fake({result}),route,route.gateway),result);
  }
  assert.equal(await checkGateway(fake({result:'ok'}),route,route.gateway),'failed');
});

test('secondary Wi-Fi must include a real private gateway and an explicit flag',async()=>{
  assert.deepEqual(await readNetwork(fake({...route,localWifi:true})),{...route,localWifi:true});
  assert.deepEqual(await readNetwork(fake({...route,localWifi:"true"})),route);
  assert.equal((await readNetwork(fake({...route,localWifi:true,gateway:'8.8.8.8'}))).state,'failed');
  assert.deepEqual(await readNetwork(fake({...route,state:'ambiguous'})),{state:'ambiguous'});
});
