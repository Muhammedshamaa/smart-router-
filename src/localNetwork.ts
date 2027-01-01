import { localAdminUrl } from './localAdmin.ts';

type State = 'ambiguous' | 'offline' | 'notWifi' | 'vpn' | 'noRoute' | 'denied' | 'failed';
export type Route = { state: 'ready'; phone: string; gateway: string; networkId: string; localWifi?:true; internet?:'portal'|'validated'|'unconfirmed' };
export type NetworkInfo = Route | {state: State | 'reading' | 'web'};
export type CheckResult = 'reachable' | 'timeout' | 'refused' | 'failed' | 'denied' | 'changed';

interface NativeBridge {
  getPlatform(): string;
  nativePromise(plugin: string, method: string, options: Record<string,string>): Promise<unknown>;
}

export function androidNetwork(): NativeBridge | undefined {
  const cap = (window as Window & {Capacitor?: NativeBridge}).Capacitor;
  return cap?.getPlatform?.() === 'android' ? cap : undefined;
}

function privateIp(value: unknown): value is string {
  return typeof value === 'string' && !value.includes(':') && localAdminUrl(value) === 'http://' + value + '/';
}

export async function readNetwork(bridge: NativeBridge): Promise<NetworkInfo> {
  try {
    const info = await bridge.nativePromise('LocalNetwork', 'current', {}) as Record<string, unknown>;
    if (info.state === 'ready' && privateIp(info.phone) && privateIp(info.gateway)
        && info.phone !== info.gateway && typeof info.networkId === 'string' && info.networkId) {
      return {state:'ready', phone:info.phone, gateway:info.gateway, networkId:info.networkId,...(info.localWifi===true?{localWifi:true as const}:{}),
        ...(info.internet==='portal'||info.internet==='validated'||info.internet==='unconfirmed'?{internet:info.internet}:{})};
    }
    const state: unknown = info.state;
    if (state === 'ambiguous' || state === 'offline' || state === 'notWifi' || state === 'vpn' || state === 'noRoute' || state === 'denied') {
      return { state };
    }
  } catch { /* Surface an unavailable plugin instead of substituting sample addresses. */ }
  return {state:'failed'};
}

export function gatewayScheme(route: Route, address: string): 'http' | 'https' | null {
  const url = localAdminUrl(address);
  if (!url) return null;
  const parsed = new URL(url);
  if (parsed.hostname !== route.gateway || parsed.port !== '') return null;
  return parsed.protocol === 'https:' ? 'https' : 'http';
}

export async function checkGateway(bridge: NativeBridge, route: Route, address: string): Promise<CheckResult> {
  const scheme = gatewayScheme(route, address);
  if (!scheme) return 'failed';
  try {
    const {result} = await bridge.nativePromise('LocalNetwork', 'check', {
      phone: route.phone, gateway: route.gateway, networkId:route.networkId, scheme,
    }) as {result?: string};
    if (result === 'reachable' || result === 'timeout' || result === 'refused'
        || result === 'denied' || result === 'changed') return result;
  } catch { /* Do not expose platform exceptions to the UI. */ }
  return 'failed';
}
