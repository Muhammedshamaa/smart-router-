/**
 * Live driver for TP-Link Archer VR600 v3.
 *
 * Protocol follows the Python library tplinkrouterc6u (TPLinkVRClient):
 * - POST /cgi/getGDPRParm (GET fallback) -> RSA (nn, ee, seq)
 * - AES-128-CBC payloads with raw-RSA signature on /cgi_gdpr
 * - Plain UserName + UTF-8 Base64 Passwd, single login attempt per tap
 *   (repeated failed attempts lock the router with code 71239)
 * - Exact TR-098 OIDs: LAN_HOST_ENTRY, LAN_WLAN, INTERNAL_HOST, RULE,
 *   FIREWALL, IQOS, IQOS_RULE, WAN_IP_CONN, WAN_DSL_INTF_CFG, ACT_REBOOT
 *
 * Never falls back to fake devices or simulated Wi-Fi names.
 */

import type {
  Capability,
  RouterDriver,
  RouterModelSpec,
  TrafficSample,
  UnifiedDevice,
  UnifiedDsl,
  UnifiedIPv4,
  UnifiedStatus,
  UsageSummary,
  WifiBand,
  WifiConfigMap,
} from './routerDrivers';
import {
  RouterError,
  normalizeUrl,
} from './routerDrivers';
import type { PriorityLevel, RouterBrand, WifiPowerLevel } from './storage';

interface CapacitorHttpResponse {
  status: number;
  data: unknown;
  headers: Record<string, string | string[]>;
  url?: string;
}

interface CapacitorHttpPlugin {
  request(options: {
    method: 'GET' | 'POST';
    url: string;
    headers?: Record<string, string>;
    data?: unknown;
    responseType?: 'text' | 'json';
    connectTimeout?: number;
    readTimeout?: number;
  }): Promise<CapacitorHttpResponse>;
}

interface CapacitorGlobal {
  isNativePlatform?: () => boolean;
  Plugins?: {
    CapacitorHttp?: CapacitorHttpPlugin;
  };
}

function getCapacitor(): CapacitorGlobal | undefined {
  return (globalThis as { Capacitor?: CapacitorGlobal }).Capacitor;
}

const TPLINK_LIVE_CAPS: readonly Capability[] = [
  'wifi',
  'block',
  'speed',
  'priority',
  'ipv4',
  'dsl',
  'reboot',
];

// TP-Link ACT opcodes
const ACT_SET = '2';
const ACT_ADD = '3';
const ACT_DEL = '4';
const ACT_GL = '5';
const ACT_GS = '6';
const ACT_OP = '7';
const ACT_CGI = '8';

// ==========================================
// Minimal pure-TS MD5 (RFC 1321)
// ==========================================
function md5Hex(input: string): string {
  const bytes = new TextEncoder().encode(input);
  const len = bytes.length;
  const wordCount = (((len + 8) >> 6) + 1) << 4;
  const words = new Uint32Array(wordCount);
  for (let i = 0; i < len; i += 1) {
    words[i >> 2] |= bytes[i] << ((i & 3) << 3);
  }
  words[len >> 2] |= 0x80 << ((len & 3) << 3);
  const bitLen = len * 8;
  words[wordCount - 2] = bitLen >>> 0;
  words[wordCount - 1] = Math.floor(bitLen / 0x100000000) >>> 0;

  const s = [
    7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
    5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
    4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
    6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
  ];
  const k = new Uint32Array(64);
  for (let i = 0; i < 64; i += 1) {
    k[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0;
  }

  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;

  for (let i = 0; i < wordCount; i += 16) {
    let a = a0;
    let b = b0;
    let c = c0;
    let d = d0;
    for (let j = 0; j < 64; j += 1) {
      let f = 0;
      let g = 0;
      if (j < 16) {
        f = (b & c) | (~b & d);
        g = j;
      } else if (j < 32) {
        f = (d & b) | (~d & c);
        g = (5 * j + 1) & 15;
      } else if (j < 48) {
        f = b ^ c ^ d;
        g = (3 * j + 5) & 15;
      } else {
        f = c ^ (b | ~d);
        g = (7 * j) & 15;
      }
      const temp = d;
      d = c;
      c = b;
      const sum = (a + f + k[j] + words[i + g]) >>> 0;
      const rot = ((sum << s[j]) | (sum >>> (32 - s[j]))) >>> 0;
      b = (b + rot) >>> 0;
      a = temp;
    }
    a0 = (a0 + a) >>> 0;
    b0 = (b0 + b) >>> 0;
    c0 = (c0 + c) >>> 0;
    d0 = (d0 + d) >>> 0;
  }

  return [a0, b0, c0, d0]
    .map((n) => {
      let h = '';
      for (let b = 0; b < 4; b += 1) {
        h += ((n >>> (b * 8)) & 0xff).toString(16).padStart(2, '0');
      }
      return h;
    })
    .join('');
}

// ==========================================
// RSA (BigInt modPow, matches TP-Link tpEncrypt.js)
// ==========================================
function modPow(base: bigint, exp: bigint, mod: bigint): bigint {
  let result = 1n;
  let b = base % mod;
  let e = exp;
  while (e > 0n) {
    if (e & 1n) result = (result * b) % mod;
    e >>= 1n;
    b = (b * b) % mod;
  }
  return result;
}

function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

function rsaEncryptNoPad(plain: string, nnHex: string, eeHex: string): string {
  const n = BigInt(`0x${nnHex}`);
  const e = BigInt(`0x${eeHex}`);
  const keyBytes = Math.ceil(nnHex.length / 2);
  const data = new TextEncoder().encode(plain);
  const chunks: string[] = [];

  for (let offset = 0; offset < data.length; offset += keyBytes) {
    const slice = data.slice(offset, offset + keyBytes);
    let mHex = bytesToHex(slice);
    // TP-Link raw RSA pads short final blocks with trailing 0x00 bytes
    if (mHex.length < keyBytes * 2) {
      mHex = mHex.padEnd(keyBytes * 2, '0');
    }
    const m = BigInt(`0x${mHex}`);
    const c = modPow(m, e, n);
    chunks.push(c.toString(16).padStart(keyBytes * 2, '0'));
  }
  return chunks.join('');
}

// ==========================================
// AES-128-CBC (Web Crypto)
// ==========================================
function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const clean = b64.replace(/\s+/g, '');
  const binary = atob(clean);
  const buf = new ArrayBuffer(binary.length);
  const out = new Uint8Array(buf);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

async function importAesKey(keyStr: string): Promise<CryptoKey> {
  if (!globalThis.crypto?.subtle) {
    throw new RouterError('other', 'Web Crypto API unavailable');
  }
  return globalThis.crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(keyStr) as Uint8Array<ArrayBuffer>,
    { name: 'AES-CBC' },
    false,
    ['encrypt', 'decrypt'],
  );
}

async function aesEncryptBase64(plain: string, keyStr: string, ivStr: string): Promise<string> {
  const key = await importAesKey(keyStr);
  const iv = new TextEncoder().encode(ivStr) as Uint8Array<ArrayBuffer>;
  const data = new TextEncoder().encode(plain) as Uint8Array<ArrayBuffer>;
  const encrypted = await globalThis.crypto.subtle.encrypt({ name: 'AES-CBC', iv }, key, data);
  return bytesToBase64(new Uint8Array(encrypted));
}

async function aesDecryptBase64(b64: string, keyStr: string, ivStr: string): Promise<string> {
  const key = await importAesKey(keyStr);
  const iv = new TextEncoder().encode(ivStr) as Uint8Array<ArrayBuffer>;
  const data = base64ToBytes(b64);
  const decrypted = await globalThis.crypto.subtle.decrypt({ name: 'AES-CBC', iv }, key, data);
  return new TextDecoder().decode(decrypted);
}

function randomDigits16(): string {
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < 16; i += 1) {
    out += String(bytes[i] % 10);
  }
  return out;
}

// ==========================================
// ACT response parser
// ==========================================
interface ActObject {
  stack: string;
  fields: Record<string, string>;
}

function parseActResponse(text: string): ActObject[] {
  // Success must be explicit: anything else means the command did not run.
  const code = text.match(/\[error\](\d+)/)?.[1];
  if (code === '71017') throw new RouterError('auth', 'Session expired (71017)');
  if (code !== '0') {
    throw new RouterError(
      'router',
      code ? `TP-Link error code ${code}` : `Unrecognized router response: ${text.replace(/\s+/g, ' ').slice(0, 60)}`,
    );
  }
  const objects: ActObject[] = [];
  let current: ActObject | null = null;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    const header = line.match(/^\[([0-9,]+)\]\d+$/);
    if (header) {
      current = { stack: header[1], fields: {} };
      objects.push(current);
    } else if (current && !line.startsWith('[')) {
      const eq = line.indexOf('=');
      if (eq > 0) current.fields[line.slice(0, eq)] = line.slice(eq + 1);
    }
  }
  return objects;
}

function explainLoginCode(code: string | undefined): string {
  switch (code) {
    case '71233':
    case '71234':
      return `code ${code} (wrong username or password)`;
    case '71238':
    case '71239':
      return `code ${code} (too many attempts or another browser session is open)`;
    case '71017':
      return 'code 71017 (session expired)';
    default:
      return `code ${code ?? '?'}`;
  }
}

const normMac = (mac: string | undefined): string =>
  (mac ?? '').trim().toUpperCase().replace(/-/g, ':');

export class TPLinkLiveDriver implements RouterDriver {
  readonly brand: RouterBrand = 'tplink';
  readonly model: RouterModelSpec;
  readonly url: string;
  readonly username: string;
  readonly simulated = false;
  readonly capabilities: ReadonlySet<Capability> = new Set<Capability>(TPLINK_LIVE_CAPS);

  private readonly password: string;
  private cookies = new Map<string, string>();
  private nn = '';
  private ee = '';
  private seq = 0;
  private aesKey = '';
  private aesIv = '';
  private authHash = '';
  private tokenId = '';

  constructor(model: RouterModelSpec, url: string, password: string, username = 'admin') {
    this.model = model;
    this.url = normalizeUrl(url);
    this.username = username.trim() || 'admin';
    this.password = password;
  }

  supports(cap: Capability): boolean {
    return this.capabilities.has(cap);
  }

  private storeCookies(headers: Record<string, string | string[]> | undefined): void {
    for (const [k, v] of Object.entries(headers ?? {})) {
      if (k.toLowerCase() !== 'set-cookie') continue;
      const list = Array.isArray(v) ? v : v.split(/,(?=\s*[A-Za-z0-9_-]+=)/);
      for (const raw of list) {
        const pair = raw.split(';')[0]?.trim() ?? '';
        const eq = pair.indexOf('=');
        if (eq <= 0) continue;
        const name = pair.slice(0, eq).trim();
        const val = pair.slice(eq + 1).trim();
        if (!val || val.toLowerCase() === 'deleted') {
          this.cookies.delete(name);
        } else {
          this.cookies.set(name, val);
        }
      }
    }
  }

  private async httpRequest(
    method: 'GET' | 'POST',
    path: string,
    body?: string,
  ): Promise<{ status: number; text: string }> {
    const capHttp = getCapacitor()?.Plugins?.CapacitorHttp;
    if (!capHttp) throw new RouterError('other', 'CapacitorHttp unavailable');

    const headers: Record<string, string> = { Referer: `${this.url}/` };
    const cookie = Array.from(this.cookies, ([k, v]) => `${k}=${v}`).join('; ');
    if (cookie) headers.Cookie = cookie;
    if (this.tokenId) headers.TokenID = this.tokenId;
    if (method === 'POST') headers['Content-Type'] = 'text/plain';

    try {
      const res = await capHttp.request({
        method,
        url: `${this.url}${path}`,
        headers,
        data: body,
        responseType: 'text',
        connectTimeout: 8000,
        readTimeout: 12000,
      });
      this.storeCookies(res.headers);
      return {
        status: res.status,
        text: typeof res.data === 'string' ? res.data : JSON.stringify(res.data ?? ''),
      };
    } catch (err) {
      throw new RouterError('network', err instanceof Error ? err.message : String(err));
    }
  }

  private async sendEncrypted(plain: string, isLogin = false): Promise<string> {
    const data = await aesEncryptBase64(plain, this.aesKey, this.aesIv);
    const prefix = isLogin ? `key=${this.aesKey}&iv=${this.aesIv}&` : '';
    const sign = rsaEncryptNoPad(`${prefix}h=${this.authHash}&s=${this.seq + data.length}`, this.nn, this.ee);
    const res = await this.httpRequest('POST', `/cgi_gdpr?_=${Date.now()}`, `sign=${sign}\r\ndata=${data}\r\n`);
    if (res.status === 401 || res.status === 403) throw new RouterError('auth', `HTTP ${res.status}`);
    if (res.status !== 200) throw new RouterError('router', `HTTP ${res.status}`);
    const raw = res.text.trim();
    if (!raw) throw new RouterError('router', `Empty response (HTTP ${res.status})`);
    if (raw.includes('$.ret=') || raw.includes('[error]')) return raw;
    try {
      return await aesDecryptBase64(raw, this.aesKey, this.aesIv);
    } catch {
      throw new RouterError('router', `Unrecognized response: ${raw.replace(/\s+/g, ' ').slice(0, 60)}`);
    }
  }

  private async act(op: string, oid: string, attrs: string[] = [], stack = '0,0,0,0,0,0'): Promise<ActObject[]> {
    const body = `${op}\r\n[${oid}#${stack}#0,0,0,0,0,0]0,${attrs.length}\r\n${attrs.join('\r\n')}\r\n`;
    return parseActResponse(await this.sendEncrypted(body));
  }

  private async fetchGdprParams(): Promise<{ nn: string; ee: string; seq: number }> {
    let lastStatus = 0;
    let lastSnippet = '';
    for (const method of ['POST', 'GET'] as const) {
      const res = await this.httpRequest(
        method,
        `/cgi/getGDPRParm?_=${Date.now()}`,
        method === 'POST' ? '' : undefined,
      );
      lastStatus = res.status;
      lastSnippet = res.text.replace(/\s+/g, ' ').slice(0, 60);
      const nn = res.text.match(/var\s+nn\s*=\s*["']([0-9a-fA-F]+)["']/)?.[1];
      const ee = res.text.match(/var\s+ee\s*=\s*["']([0-9a-fA-F]+)["']/)?.[1];
      const seq = res.text.match(/var\s+seq\s*=\s*["']?(\d+)["']?/)?.[1];
      if (nn && ee && seq) {
        return { nn, ee, seq: Number(seq) };
      }
    }
    throw new RouterError('router', `RSA params unavailable (HTTP ${lastStatus}: ${lastSnippet || 'empty'})`);
  }

  /** One login attempt per call: repeated wrong attempts lock the router. */
  async authorize(): Promise<void> {
    this.cookies.clear();
    this.tokenId = '';

    const { nn, ee, seq } = await this.fetchGdprParams();
    this.nn = nn;
    this.ee = ee;
    this.seq = seq;
    this.aesKey = randomDigits16();
    this.aesIv = randomDigits16();
    this.authHash = md5Hex(`${this.username}${this.password}`);

    // Exact tplinkrouterc6u format: plain UserName + UTF-8 Base64 Passwd
    const passB64 = bytesToBase64(new TextEncoder().encode(this.password));
    const resp = await this.sendEncrypted(
      `${ACT_CGI}\r\n[/cgi/login#0,0,0,0,0,0#0,0,0,0,0,0]0,2\r\nUserName=${this.username}\r\nPasswd=${passB64}\r\n`,
      true,
    );
    const ret = resp.match(/\$\.ret\s*=\s*(-?\d+)/)?.[1] ?? resp.match(/\[error\](\d+)/)?.[1];
    if (ret !== '0') {
      const detail = ret ? explainLoginCode(ret) : resp.replace(/\s+/g, ' ').slice(0, 80);
      throw new RouterError('auth', `Login failed: ${detail}`);
    }

    const home = await this.httpRequest('GET', `/?_=${Date.now()}`);
    const token =
      home.text.match(/var\s+token\s*=\s*["']([^"']+)["']/)?.[1] ??
      home.text.match(/TokenID\s*=\s*["']([^"']+)["']/i)?.[1];
    if (!token) {
      throw new RouterError('auth', `No session token (HTTP ${home.status})`);
    }
    this.tokenId = token;
  }

  async getStatus(): Promise<UnifiedStatus> {
    const hosts = await this.act(ACT_GL, 'LAN_HOST_ENTRY', [
      'IPAddress', 'MACAddress', 'hostName', 'X_TP_ConnType', 'active',
    ]);
    const devices: UnifiedDevice[] = hosts
      .filter((h) => h.fields.active !== '0' && h.fields.MACAddress)
      .map((h) => ({
        hostname: h.fields.hostName ?? '',
        ipaddr: h.fields.IPAddress ?? '',
        macaddr: normMac(h.fields.MACAddress),
      }));

    // Entry 0 is the 2.4GHz radio, entry 1 the 5GHz radio.
    const wlans = await this.act(ACT_GL, 'LAN_WLAN', ['enable', 'X_TP_Band']);
    return {
      clients_total: devices.length,
      wifi_2g_enable: wlans[0]?.fields.enable === '1',
      wifi_5g_enable: wlans[1]?.fields.enable === '1',
      devices,
    };
  }

  async setWifi(band: WifiBand, enable: boolean): Promise<void> {
    await this.act(ACT_SET, 'LAN_WLAN', [`enable=${enable ? 1 : 0}`], band === '2g' ? '1,1,0,0,0,0' : '1,2,0,0,0,0');
  }

  // Changing SSID / password is not verified on this protocol yet.
  async getWifiConfig(): Promise<WifiConfigMap> {
    throw new RouterError('unsupported', 'wifi_config');
  }

  async setWifiConfig(): Promise<void> {
    throw new RouterError('unsupported', 'wifi_config');
  }

  async setDeviceBlock(mac: string, block: boolean): Promise<void> {
    const norm = normMac(mac);
    const flat = norm.replace(/:/g, '');
    const entryName = `BLK_${flat}`;

    const hosts = (await this.act(ACT_GL, 'INTERNAL_HOST')).filter(
      (h) => normMac(h.fields.mac) === norm || h.fields.entryName === entryName,
    );
    const names = new Set([entryName, ...hosts.map((h) => h.fields.entryName).filter(Boolean)]);
    const rules = (await this.act(ACT_GL, 'RULE')).filter(
      (r) =>
        names.has(r.fields.ruleName ?? '') ||
        names.has(r.fields.internalHostRef ?? '') ||
        (r.fields.ruleName ?? '').toUpperCase().includes(flat),
    );

    if (!block) {
      for (const r of rules) {
        try {
          await this.act(ACT_DEL, 'RULE', [], r.stack);
        } catch {
          await this.act(ACT_SET, 'RULE', ['enable=0'], r.stack);
        }
      }
      for (const h of hosts) {
        await this.act(ACT_DEL, 'INTERNAL_HOST', [], h.stack).catch(() => {});
      }
      return;
    }

    await this.act(ACT_SET, 'FIREWALL', ['enable=1', 'defaultAction=0', 'firewallMode=1']);

    let hostRef = entryName;
    if (hosts.length) hostRef = hosts[0].fields.entryName || entryName;
    else await this.act(ACT_ADD, 'INTERNAL_HOST', ['type=1', `entryName=${entryName}`, `mac=${norm}`]);

    if (rules.length) {
      for (const r of rules) await this.act(ACT_SET, 'RULE', ['enable=1', 'action=1'], r.stack);
      return;
    }
    try {
      await this.act(ACT_ADD, 'RULE', [
        'enable=1', 'action=1', `ruleName=${hostRef}`, 'direction=1', `internalHostRef=${hostRef}`,
      ]);
    } catch {
      await this.act(ACT_ADD, 'RULE', [
        'enable=1', 'action=1', `ruleName=${hostRef}`, 'description=', 'isParentCtrl=0', 'direction=1',
        'serviceType=0', 'protocol=3', `internalHostRef=${hostRef}`, 'externalHostRef=', 'scheduleRef=',
      ]);
    }
  }

  async setGlobalSpeed(mbps: number): Promise<void> {
    await this.act(ACT_SET, 'IQOS', ['enable=1', 'downUnit=1', `downTotalBW=${Math.round(mbps)}`]);
  }

  async setDevicePriority(mac: string, level: PriorityLevel): Promise<void> {
    const norm = normMac(mac);
    const cls = { low: '1', medium: '2', high: '4' }[level];
    await this.act(ACT_SET, 'IQOS', ['enable=1']);
    const matched = (await this.act(ACT_GL, 'IQOS_RULE')).filter((r) => normMac(r.fields.macAddress) === norm);
    if (matched.length) {
      for (const r of matched) await this.act(ACT_SET, 'IQOS_RULE', [`class=${cls}`], r.stack);
      return;
    }
    const attrs = [`macAddress=${norm}`, `class=${cls}`, 'type=11'];
    try {
      await this.act(ACT_ADD, 'IQOS_RULE', attrs);
    } catch {
      await this.act(ACT_ADD, 'IQOS_RULE', [
        'srcPort=0', 'endPort=0', ...attrs, 'confId=0', 'appName=Unknown', 'appId=0',
      ]);
    }
  }

  async getIpv4Status(): Promise<UnifiedIPv4> {
    const wans = await this.act(ACT_GS, 'WAN_IP_CONN', [
      'enable', 'externalIPAddress', 'DNSServers', 'connectionStatus',
    ]);
    const f = (wans.find((w) => w.fields.enable === '1') ?? wans[0])?.fields ?? {};
    const [primary, secondary] = (f.DNSServers ?? '').split(',');
    return {
      wan_ipv4_ipaddr: f.externalIPAddress || '-',
      wan_ipv4_pridns: primary || '-',
      wan_ipv4_snddns: secondary || '-',
    };
  }

  async getDslStatus(): Promise<UnifiedDsl> {
    const slots = await this.act(ACT_GL, 'WAN_DSL_INTF_CFG', [
      'status', 'modulationType', 'upstreamCurrRate', 'downstreamCurrRate',
      'upstreamMaxRate', 'downstreamMaxRate', 'upstreamNoiseMargin', 'downstreamNoiseMargin',
      'upstreamAttenuation', 'downstreamAttenuation', 'X_TP_UpTime',
    ]);
    const f = slots.find((s) => s.fields.status && s.fields.status !== 'Disabled')?.fields;
    if (!f) throw new RouterError('unsupported', 'dsl');
    const num = (v: string | undefined) => Number(v) || 0;
    return {
      modulation: f.modulationType || 'DSL',
      downstream_curr_rate: num(f.downstreamCurrRate),
      upstream_curr_rate: num(f.upstreamCurrRate),
      downstream_max_rate: num(f.downstreamMaxRate),
      upstream_max_rate: num(f.upstreamMaxRate),
      downstream_noise_margin: num(f.downstreamNoiseMargin) / 10,
      upstream_noise_margin: num(f.upstreamNoiseMargin) / 10,
      downstream_attenuation: num(f.downstreamAttenuation) / 10,
      upstream_attenuation: num(f.upstreamAttenuation) / 10,
      uptime: num(f.X_TP_UpTime),
    };
  }

  async getDevicesTraffic(): Promise<Record<string, TrafficSample>> {
    return {};
  }

  async getWifiPower(): Promise<WifiPowerLevel> {
    throw new RouterError('unsupported', 'wifi_power');
  }

  async setWifiPower(): Promise<void> {
    throw new RouterError('unsupported', 'wifi_power');
  }

  async getMaxClients(): Promise<number> {
    throw new RouterError('unsupported', 'max_clients');
  }

  async setMaxClients(): Promise<void> {
    throw new RouterError('unsupported', 'max_clients');
  }

  async setDns(): Promise<void> {
    throw new RouterError('unsupported', 'dns');
  }

  async getUsage(): Promise<UsageSummary> {
    throw new RouterError('unsupported', 'usage');
  }

  async applyIspCredentials(): Promise<void> {
    throw new RouterError('unsupported', 'isp_setup');
  }

  async reboot(): Promise<void> {
    await this.act(ACT_OP, 'ACT_REBOOT');
  }

  async factoryReset(): Promise<void> {
    throw new RouterError('unsupported', 'factory_reset');
  }

  async logout(): Promise<void> {
    await this.act(ACT_CGI, '/cgi/logout').catch(() => {});
    this.cookies.clear();
    this.tokenId = '';
  }
}
