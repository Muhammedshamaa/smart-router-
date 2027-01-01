/**
 * Live HTTP driver for TP-Link Archer VR600 v3 (and VR400/VR900 v3 GDPR firmware).
 *
 * Implements TP-Link's /cgi/getGDPRParm + /cgi_gdpr RSA/AES-128-CBC encrypted
 * TR-181 (DEV2_*) ACT protocol with zero external crypto dependencies:
 * - Compact pure-TS MD5 for credential hashing
 * - BigInt RSA public-key encryption (matches tpEncrypt.js)
 * - Web Crypto AES-128-CBC-PKCS7 for request/response payloads
 * - Native CapacitorHttp request wrapper with in-memory JSESSIONID cookie jar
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
  'wifi_config',
  'block',
  'speed',
  'priority',
  'ipv4',
  'dsl',
  'reboot',
];

// TP-Link ACT opcodes
const ACT_GET = '1';
const ACT_SET = '2';
const ACT_ADD = '3';
const ACT_GL = '5';
const ACT_OP = '7';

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

function rsaEncryptPkcs1v15(plain: string, nnHex: string, eeHex: string): string {
  const n = BigInt(`0x${nnHex}`);
  const e = BigInt(`0x${eeHex}`);
  const keyBytes = Math.ceil(nnHex.length / 2);
  const maxBlock = keyBytes - 11;
  const data = new TextEncoder().encode(plain);
  const chunks: string[] = [];

  for (let offset = 0; offset < data.length; offset += maxBlock) {
    const slice = data.slice(offset, offset + maxBlock);
    const padLen = keyBytes - 3 - slice.length;
    const block = new Uint8Array(keyBytes);
    block[0] = 0x00;
    block[1] = 0x02;
    const rand = new Uint8Array(padLen);
    globalThis.crypto.getRandomValues(rand);
    for (let i = 0; i < padLen; i += 1) {
      block[2 + i] = rand[i] === 0 ? 0xff : rand[i];
    }
    block[2 + padLen] = 0x00;
    block.set(slice, 3 + padLen);
    const m = BigInt(`0x${bytesToHex(block)}`);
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
// TP-Link ACT response parser
// ==========================================
interface ActObject {
  stack: string;
  fields: Record<string, string>;
}

function parseActObjects(text: string): ActObject[] {
  const objects: ActObject[] = [];
  let current: ActObject | null = null;
  const lines = text.split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    const headerMatch = line.match(/^\[([0-9,]+)\]\d+$/);
    if (headerMatch) {
      current = { stack: headerMatch[1], fields: {} };
      objects.push(current);
      continue;
    }
    if (line.startsWith('[error]')) {
      const code = line.slice('[error]'.length).trim();
      if (code && code !== '0') {
        throw new RouterError('router', `TP-Link error code ${code}`);
      }
      continue;
    }
    if (current) {
      const eq = line.indexOf('=');
      if (eq > 0) {
        current.fields[line.slice(0, eq).trim()] = line.slice(eq + 1).trim();
      }
    }
  }
  return objects;
}

function is5gWifiObj(fields: Record<string, string>, idx: number): boolean {
  const hint = [
    fields.name,
    fields.band,
    fields.operatingFrequencyBand,
    fields.X_TP_Band,
    fields.lowerLayers,
    fields.SSID,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  if (hint.includes('5ghz') || hint.includes('5g') || hint.includes('radio.2') || hint.includes('wl1')) {
    return true;
  }
  if (hint.includes('2.4ghz') || hint.includes('2.4g') || hint.includes('radio.1') || hint.includes('wl0')) {
    return false;
  }
  return idx === 1 || idx >= 4;
}

function isGuestWifiObj(fields: Record<string, string>): boolean {
  const hint = `${fields.name ?? ''} ${fields.alias ?? ''} ${fields.X_TP_Type ?? ''}`.toLowerCase();
  return hint.includes('guest') || hint.includes('multi');
}

function toBool(v: string | undefined, fallback = false): boolean {
  if (v === undefined) return fallback;
  const low = v.trim().toLowerCase();
  if (low === '1' || low === 'true' || low === 'enabled' || low === 'up' || low === 'on') return true;
  if (low === '0' || low === 'false' || low === 'disabled' || low === 'down' || low === 'off') return false;
  return fallback;
}

function toNum(v: string | undefined, fallback = 0): number {
  if (!v) return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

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
  private useGdpr = true;
  private wifiStacks: { '2g'?: ActObject; '5g'?: ActObject } = {};
  private wifiApStacks: { '2g'?: ActObject; '5g'?: ActObject } = {};

  constructor(model: RouterModelSpec, url: string, password: string, username = 'admin') {
    this.model = model;
    this.url = normalizeUrl(url);
    // TP-Link VR600 v3 uses password-only login (implicit "admin")
    this.username = username.trim() || 'admin';
    this.password = password;
  }

  supports(cap: Capability): boolean {
    return this.capabilities.has(cap);
  }

  private cookieHeader(): string {
    return Array.from(this.cookies.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join('; ');
  }

  private storeCookies(headers: Record<string, string | string[]> | undefined): void {
    if (!headers) return;
    for (const [k, v] of Object.entries(headers)) {
      if (k.toLowerCase() !== 'set-cookie') continue;
      const list = Array.isArray(v) ? v : v.split(/,(?=\s*[A-Za-z0-9_-]+=)/);
      for (const raw of list) {
        const pair = raw.split(';')[0]?.trim();
        if (!pair) continue;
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
    extraHeaders?: Record<string, string>,
  ): Promise<{ status: number; text: string }> {
    const fullUrl = `${this.url}${path.startsWith('/') ? path : `/${path}`}`;
    const headers: Record<string, string> = {
      Referer: `${this.url}/`,
      ...(extraHeaders ?? {}),
    };
    const cookieStr = this.cookieHeader();
    if (cookieStr) headers.Cookie = cookieStr;
    if (this.tokenId && !headers.TokenID) headers.TokenID = this.tokenId;
    if (method === 'POST' && !headers['Content-Type']) {
      headers['Content-Type'] = 'text/plain; charset=UTF-8';
    }

    const capHttp = getCapacitor()?.Plugins?.CapacitorHttp;
    if (capHttp) {
      try {
        const res = await capHttp.request({
          method,
          url: fullUrl,
          headers,
          data: body,
          responseType: 'text',
          connectTimeout: 8000,
          readTimeout: 12000,
        });
        this.storeCookies(res.headers);
        const text = typeof res.data === 'string' ? res.data : JSON.stringify(res.data ?? '');
        return { status: res.status, text };
      } catch (err) {
        throw new RouterError('network', err instanceof Error ? err.message : String(err));
      }
    }

    const controller = new AbortController();
    const timer = globalThis.setTimeout(() => controller.abort(), 10000);
    try {
      const res = await fetch(fullUrl, {
        method,
        headers,
        body: method === 'POST' ? body : undefined,
        credentials: 'include',
        signal: controller.signal,
      });
      const text = await res.text();
      return { status: res.status, text };
    } catch (err) {
      throw new RouterError('network', err instanceof Error ? err.message : String(err));
    } finally {
      globalThis.clearTimeout(timer);
    }
  }

  private async fetchParm(): Promise<{ ok: boolean; endpoint: string; detail: string }> {
    const attempts: Array<{ method: 'POST' | 'GET'; endpoint: string }> = [
      { method: 'POST', endpoint: '/cgi/getGDPRParm' },
      { method: 'GET', endpoint: '/cgi/getGDPRParm' },
      { method: 'POST', endpoint: '/cgi/getParm' },
      { method: 'GET', endpoint: '/cgi/getParm' },
    ];
    let lastDetail = 'no-rsa-params';
    for (const { method, endpoint } of attempts) {
      try {
        const res = await this.httpRequest(method, endpoint, method === 'POST' ? '' : undefined);
        if (res.status >= 400) {
          lastDetail = `${endpoint}:${res.status}`;
          continue;
        }
        const nn = res.text.match(/var\s+nn\s*=\s*["']([0-9a-fA-F]+)["']/)?.[1];
        const ee = res.text.match(/var\s+ee\s*=\s*["']([0-9a-fA-F]+)["']/)?.[1];
        const seqStr = res.text.match(/var\s+seq\s*=\s*["']?(\d+)["']?/)?.[1];
        if (nn && ee && seqStr) {
          this.nn = nn;
          this.ee = ee;
          this.seq = Number(seqStr);
          this.useGdpr = endpoint === '/cgi/getGDPRParm';
          return { ok: true, endpoint, detail: `HTTP${res.status}` };
        }
        lastDetail = `${endpoint}:unexpected(${res.text.slice(0, 40).replace(/\s+/g, ' ')})`;
      } catch (err) {
        if (err instanceof RouterError && err.kind === 'network') throw err;
        lastDetail = err instanceof Error ? err.message : String(err);
      }
    }
    return { ok: false, endpoint: '', detail: lastDetail };
  }

  private async fetchTokenId(): Promise<void> {
    const res = await this.httpRequest('GET', '/', undefined, { Accept: 'text/html,*/*' });
    const match = res.text.match(/var\s+token\s*=\s*["']([^"']+)["']/i)
      ?? res.text.match(/TokenID\s*=\s*["']([^"']+)["']/i);
    if (match?.[1]) {
      this.tokenId = match[1];
    }
  }

  private usePkcs1 = true;

  private async sendGdpr(
    plainBody: string,
    path = '/cgi_gdpr',
    isLogin = false,
    forcePkcs1?: boolean,
  ): Promise<string> {
    const encryptedData = await aesEncryptBase64(plainBody, this.aesKey, this.aesIv);
    const sigPlain = isLogin
      ? `key=${this.aesKey}&iv=${this.aesIv}&h=${this.authHash}&s=${this.seq + encryptedData.length}`
      : `h=${this.authHash}&s=${this.seq + encryptedData.length}`;
    const pkcs1 = forcePkcs1 ?? this.usePkcs1;
    const signHex = pkcs1
      ? rsaEncryptPkcs1v15(sigPlain, this.nn, this.ee)
      : rsaEncryptNoPad(sigPlain, this.nn, this.ee);
    const payload = `sign=${signHex}\r\ndata=${encryptedData}\r\n`;

    const res = await this.httpRequest('POST', path, payload);
    if (res.status === 401 || res.status === 403) {
      throw new RouterError('auth', `HTTP ${res.status} on ${path}`);
    }
    if (res.status >= 400) {
      throw new RouterError('router', `HTTP ${res.status} on ${path}`);
    }

    const raw = res.text.trim();
    if (!raw) return '';
    if (raw.startsWith('[') || raw.includes('[error]') || raw.includes('$.ret=')) {
      return raw;
    }
    try {
      return await aesDecryptBase64(raw, this.aesKey, this.aesIv);
    } catch {
      return raw;
    }
  }

  private async act(
    op: string,
    oid: string,
    stack = '0,0,0,0,0,0',
    pStack = '0,0,0,0,0,0',
    attrs: string[] = [],
  ): Promise<ActObject[]> {
    const body = `${op}\r\n[${oid}#${stack}#${pStack}]0,${attrs.length}\r\n${
      attrs.length ? `${attrs.join('\r\n')}\r\n` : ''
    }`;
    const resp = await this.sendGdpr(body, this.useGdpr ? '/cgi_gdpr' : '/cgi?5');
    if (resp.includes('$.ret=71017') || resp.includes('[error]71017') || resp.includes('Authorization')) {
      throw new RouterError('auth', 'Session expired');
    }
    return parseActObjects(resp);
  }

  async authorize(): Promise<void> {
    this.cookies.clear();
    this.tokenId = '';
    this.wifiStacks = {};
    this.wifiApStacks = {};

    const parm = await this.fetchParm();
    if (!parm.ok) {
      throw new RouterError('router', `RSA params unavailable (${parm.detail})`);
    }

    this.aesKey = randomDigits16();
    this.aesIv = randomDigits16();
    this.authHash = md5Hex(`${this.username}${this.password}`);

    const diag: string[] = [`parm:${parm.endpoint}`];

    const isSuccessResp = (txt: string) =>
      txt.includes('[error]0') || txt.includes('$.ret=0') || txt.includes('$.ret = 0');
    const isMaxAttempts = (txt: string) =>
      txt.includes('71239') || txt.includes('71238') || txt.toLowerCase().includes('max');
    const isWrongPass = (txt: string) =>
      txt.includes('71233') || txt.includes('71234');

    const gdprBodyB64 = [
      '8',
      '[/cgi/login#0,0,0,0,0,0#0,0,0,0,0,0]0,2',
      `UserName=${btoa(this.username)}`,
      `Passwd=${btoa(this.password)}`,
      '',
    ].join('\r\n');

    const gdprBodyLower = [
      '8',
      '[/cgi/login#0,0,0,0,0,0#0,0,0,0,0,0]0,2',
      `username=${this.username}`,
      `password=${this.password}`,
      '',
    ].join('\r\n');

    let loggedIn = false;

    // 1) Try /cgi_gdpr with both PKCS#1 v1.5 and raw no-pad RSA
    const gdprAttempts: Array<{ label: string; body: string; pkcs1: boolean }> = [
      { label: 'gdpr-p1-b64', body: gdprBodyB64, pkcs1: true },
      { label: 'gdpr-np-b64', body: gdprBodyB64, pkcs1: false },
      { label: 'gdpr-p1-raw', body: gdprBodyLower, pkcs1: true },
      { label: 'gdpr-np-raw', body: gdprBodyLower, pkcs1: false },
    ];

    for (const attempt of gdprAttempts) {
      try {
        const resp = await this.sendGdpr(attempt.body, '/cgi_gdpr', true, attempt.pkcs1);
        if (isSuccessResp(resp)) {
          this.usePkcs1 = attempt.pkcs1;
          this.useGdpr = true;
          loggedIn = true;
          break;
        }
        if (isMaxAttempts(resp)) {
          throw new RouterError('auth', 'Too many login attempts / session busy (71239)');
        }
        const shortResp = resp.replace(/\s+/g, ' ').slice(0, 32);
        diag.push(`${attempt.label}:${shortResp || 'empty'}`);
        if (isWrongPass(resp)) {
          // Continue checking alternate encoding/padding before giving up
          continue;
        }
      } catch (ex) {
        if (ex instanceof RouterError && ex.kind === 'network') throw ex;
        if (ex instanceof RouterError && ex.detail.includes('71239')) throw ex;
        diag.push(`${attempt.label}:${ex instanceof Error ? ex.message.slice(0, 28) : 'err'}`);
      }
    }

    // 2) Try /cgi/login query-string variants (common on TP-Link Archer VR600 v3)
    if (!loggedIn) {
      const loginAttempts: Array<{ label: string; user: string; pass: string; pkcs1: boolean }> = [
        { label: 'login-p1-raw', user: this.username, pass: this.password, pkcs1: true },
        { label: 'login-p1-b64', user: btoa(this.username), pass: btoa(this.password), pkcs1: true },
        { label: 'login-np-raw', user: this.username, pass: this.password, pkcs1: false },
        { label: 'login-np-b64', user: btoa(this.username), pass: btoa(this.password), pkcs1: false },
      ];

      for (const a of loginAttempts) {
        try {
          const encUser = a.pkcs1
            ? rsaEncryptPkcs1v15(a.user, this.nn, this.ee)
            : rsaEncryptNoPad(a.user, this.nn, this.ee);
          const encPass = a.pkcs1
            ? rsaEncryptPkcs1v15(a.pass, this.nn, this.ee)
            : rsaEncryptNoPad(a.pass, this.nn, this.ee);
          const path = `/cgi/login?data=${encodeURIComponent(encPass)}&sign=${encodeURIComponent(
            encUser,
          )}&Action=1&LoginStatus=0`;
          const res = await this.httpRequest('POST', path, '');
          if (isSuccessResp(res.text)) {
            this.usePkcs1 = a.pkcs1;
            this.useGdpr = false;
            loggedIn = true;
            break;
          }
          if (isMaxAttempts(res.text)) {
            throw new RouterError('auth', 'Too many login attempts / session busy (71239)');
          }
          const shortTxt = res.text.replace(/\s+/g, ' ').slice(0, 32);
          diag.push(`${a.label}:${res.status}:${shortTxt || 'empty'}`);
        } catch (ex) {
          if (ex instanceof RouterError && ex.kind === 'network') throw ex;
          if (ex instanceof RouterError && ex.detail.includes('71239')) throw ex;
          diag.push(`${a.label}:${ex instanceof Error ? ex.message.slice(0, 28) : 'err'}`);
        }
      }
    }

    if (!loggedIn) {
      throw new RouterError('auth', diag.join(' | ').slice(0, 220));
    }

    await this.fetchTokenId().catch(() => {});
  }

  private async fetchWifiObjects(): Promise<{
    ssids: ActObject[];
    aps: ActObject[];
  }> {
    let ssids: ActObject[] = [];
    let aps: ActObject[] = [];
    try {
      ssids = await this.act(ACT_GL, 'DEV2_WIFI_SSID');
    } catch (ex) {
      if (ex instanceof RouterError && ex.kind === 'auth') throw ex;
    }
    try {
      aps = await this.act(ACT_GL, 'DEV2_WIFI_AP');
    } catch (ex) {
      if (ex instanceof RouterError && ex.kind === 'auth') throw ex;
    }

    const mainSsids = ssids.filter((o) => !isGuestWifiObj(o.fields));
    const s2 = mainSsids.find((o, i) => !is5gWifiObj(o.fields, i)) ?? mainSsids[0];
    const s5 = mainSsids.find((o, i) => is5gWifiObj(o.fields, i));
    this.wifiStacks = { '2g': s2, '5g': s5 };

    const mainAps = aps.filter((o) => !isGuestWifiObj(o.fields));
    const a2 = mainAps.find((o, i) => !is5gWifiObj(o.fields, i)) ?? mainAps[0];
    const a5 = mainAps.find((o, i) => is5gWifiObj(o.fields, i));
    this.wifiApStacks = { '2g': a2, '5g': a5 };

    return { ssids, aps };
  }

  async getStatus(): Promise<UnifiedStatus> {
    const hosts = await this.act(ACT_GL, 'DEV2_HOST_ENTRY');
    const devices: UnifiedDevice[] = [];
    const seen = new Set<string>();

    for (const h of hosts) {
      const f = h.fields;
      const active = toBool(f.active ?? f.Active, true);
      if (!active) continue;
      const mac = (f.physAddress ?? f.MACAddress ?? f.macAddress ?? '').trim().toUpperCase().replace(/-/g, ':');
      if (!mac || seen.has(mac)) continue;
      seen.add(mac);
      devices.push({
        hostname: (f.hostName ?? f.HostName ?? f.alias ?? '').trim(),
        ipaddr: (f.IPAddress ?? f.ipAddress ?? '').trim(),
        macaddr: mac,
      });
    }

    let wifi2g = true;
    let wifi5g = this.model.has5g;
    try {
      await this.fetchWifiObjects();
      if (this.wifiStacks['2g']) {
        wifi2g = toBool(this.wifiStacks['2g'].fields.enable ?? this.wifiStacks['2g'].fields.Enable, true);
      }
      if (this.wifiStacks['5g']) {
        wifi5g = toBool(this.wifiStacks['5g'].fields.enable ?? this.wifiStacks['5g'].fields.Enable, false);
      }
    } catch (ex) {
      if (ex instanceof RouterError && ex.kind === 'auth') throw ex;
    }

    return {
      clients_total: devices.length,
      wifi_2g_enable: wifi2g,
      wifi_5g_enable: this.model.has5g ? wifi5g : false,
      devices,
    };
  }

  async getWifiConfig(): Promise<WifiConfigMap> {
    await this.fetchWifiObjects();
    const s2 = this.wifiStacks['2g'];
    const s5 = this.wifiStacks['5g'];
    const a2 = this.wifiApStacks['2g'];
    const a5 = this.wifiApStacks['5g'];

    if (!s2 && !s5) {
      throw new RouterError('router', 'Could not read Wi-Fi networks from VR600 v3');
    }

    return {
      '2g': {
        ssid: s2?.fields.SSID ?? s2?.fields.ssid ?? '',
        hidden: a2 ? !toBool(a2.fields.SSIDAdvertisementEnabled, true) : false,
      },
      '5g': {
        ssid: s5?.fields.SSID ?? s5?.fields.ssid ?? '',
        hidden: a5 ? !toBool(a5.fields.SSIDAdvertisementEnabled, true) : false,
      },
    };
  }

  async setWifi(band: WifiBand, enable: boolean): Promise<void> {
    if (!this.wifiStacks[band]) {
      await this.fetchWifiObjects();
    }
    const target = this.wifiStacks[band];
    if (!target) {
      throw new RouterError('unsupported', 'wifi');
    }
    await this.act(ACT_SET, 'DEV2_WIFI_SSID', target.stack, '0,0,0,0,0,0', [
      `enable=${enable ? '1' : '0'}`,
    ]);
    target.fields.enable = enable ? '1' : '0';
  }

  async setWifiConfig(
    band: WifiBand,
    cfg: { ssid: string; password?: string; hidden: boolean },
  ): Promise<void> {
    const ssid = cfg.ssid.trim();
    if (!ssid || ssid.length > 32) {
      throw new RouterError('input', 'bad ssid');
    }
    if (cfg.password && cfg.password.length < 8) {
      throw new RouterError('input', 'short wifi password');
    }
    if (!this.wifiStacks[band]) {
      await this.fetchWifiObjects();
    }
    const sTarget = this.wifiStacks[band];
    const aTarget = this.wifiApStacks[band];
    if (!sTarget) {
      throw new RouterError('unsupported', 'wifi_config');
    }

    await this.act(ACT_SET, 'DEV2_WIFI_SSID', sTarget.stack, '0,0,0,0,0,0', [
      `SSID=${ssid}`,
    ]);
    sTarget.fields.SSID = ssid;

    if (aTarget) {
      await this.act(ACT_SET, 'DEV2_WIFI_AP', aTarget.stack, '0,0,0,0,0,0', [
        `SSIDAdvertisementEnabled=${cfg.hidden ? '0' : '1'}`,
      ]);
      aTarget.fields.SSIDAdvertisementEnabled = cfg.hidden ? '0' : '1';
    }

    if (cfg.password) {
      await this.act(ACT_SET, 'DEV2_WIFI_SECURITY', sTarget.stack, '0,0,0,0,0,0', [
        `keyPassphrase=${cfg.password}`,
      ]);
    }
  }

  async setDeviceBlock(mac: string, block: boolean): Promise<void> {
    const norm = mac.trim().toUpperCase().replace(/-/g, ':');
    if (block) {
      await this.act(ACT_SET, 'DEV2_ACCESS_CTRL', '0,0,0,0,0,0', '0,0,0,0,0,0', [
        'enable=1',
        'accessMode=Black',
      ]).catch(() => {});
      await this.act(ACT_ADD, 'DEV2_ACCESS_CTRL_RULE', '0,0,0,0,0,0', '0,0,0,0,0,0', [
        'enable=1',
        `MACAddress=${norm}`,
        'description=SmartRouterBlock',
      ]);
      return;
    }

    const rules = await this.act(ACT_GL, 'DEV2_ACCESS_CTRL_RULE');
    const found = rules.find(
      (r) => (r.fields.MACAddress ?? '').trim().toUpperCase().replace(/-/g, ':') === norm,
    );
    if (found) {
      await this.act(ACT_SET, 'DEV2_ACCESS_CTRL_RULE', found.stack, '0,0,0,0,0,0', [
        'enable=0',
      ]);
    }
  }

  async setGlobalSpeed(mbps: number): Promise<void> {
    const kbps = Math.round(mbps * 1000);
    await this.act(ACT_SET, 'DEV2_QOS', '0,0,0,0,0,0', '0,0,0,0,0,0', [
      'enable=1',
      `downstreamBandwidth=${kbps}`,
    ]);
  }

  async setDevicePriority(mac: string, level: PriorityLevel): Promise<void> {
    const norm = mac.trim().toUpperCase().replace(/-/g, ':');
    const priorityMap: Record<PriorityLevel, string> = {
      high: '1',
      medium: '2',
      low: '3',
    };
    const entries = await this.act(ACT_GL, 'DEV2_QOS_APP').catch(() => []);
    const existing = entries.find(
      (e) => (e.fields.MACAddress ?? '').trim().toUpperCase().replace(/-/g, ':') === norm,
    );
    if (existing) {
      await this.act(ACT_SET, 'DEV2_QOS_APP', existing.stack, '0,0,0,0,0,0', [
        `priority=${priorityMap[level]}`,
      ]);
    } else {
      await this.act(ACT_ADD, 'DEV2_QOS_APP', '0,0,0,0,0,0', '0,0,0,0,0,0', [
        'enable=1',
        `MACAddress=${norm}`,
        `priority=${priorityMap[level]}`,
      ]);
    }
  }

  async getIpv4Status(): Promise<UnifiedIPv4> {
    try {
      const wans = await this.act(ACT_GL, 'DEV2_ADT_WAN');
      const connected =
        wans.find((w) => (w.fields.connStatusV4 ?? '').toLowerCase() === 'connected') ?? wans[0];
      if (connected) {
        const f = connected.fields;
        const dnsList = (f.connIPv4DnsServer ?? f.DNSServers ?? '').split(',').map((s) => s.trim());
        return {
          wan_ipv4_ipaddr: f.connIPv4Address || f.externalIPAddress || '-',
          wan_ipv4_pridns: dnsList[0] || '-',
          wan_ipv4_snddns: dnsList[1] || '-',
        };
      }
    } catch (ex) {
      if (ex instanceof RouterError && ex.kind === 'auth') throw ex;
    }
    return { wan_ipv4_ipaddr: '-', wan_ipv4_pridns: '-', wan_ipv4_snddns: '-' };
  }

  async getDslStatus(): Promise<UnifiedDsl> {
    const lines = await this.act(ACT_GL, 'DEV2_DSL_LINE');
    const channels = await this.act(ACT_GL, 'DEV2_DSL_CHANNEL').catch(() => []);
    const line = lines[0]?.fields;
    const ch = channels[0]?.fields;
    if (!line && !ch) {
      throw new RouterError('unsupported', 'dsl');
    }
    return {
      modulation: line?.standardUsed || line?.X_TP_ModulationType || 'VDSL2',
      downstream_curr_rate: toNum(ch?.downstreamCurrRate ?? line?.downstreamCurrRate),
      upstream_curr_rate: toNum(ch?.upstreamCurrRate ?? line?.upstreamCurrRate),
      downstream_max_rate: toNum(line?.downstreamMaxBitRate ?? line?.downstreamMaxRate),
      upstream_max_rate: toNum(line?.upstreamMaxBitRate ?? line?.upstreamMaxRate),
      downstream_noise_margin: toNum(line?.downstreamNoiseMargin) / 10,
      upstream_noise_margin: toNum(line?.upstreamNoiseMargin) / 10,
      downstream_attenuation: toNum(line?.downstreamAttenuation) / 10,
      upstream_attenuation: toNum(line?.upstreamAttenuation) / 10,
      uptime: toNum(line?.X_TP_UpTime ?? line?.lastChange),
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
    await this.act(ACT_OP, 'ACT_OP_REBOOT', '0,0,0,0,0,0', '0,0,0,0,0,0');
  }

  async factoryReset(): Promise<void> {
    throw new RouterError('unsupported', 'factory_reset');
  }

  async logout(): Promise<void> {
    await this.act(ACT_OP, 'ACT_OP_LOGOUT', '0,0,0,0,0,0', '0,0,0,0,0,0').catch(() => {});
    this.cookies.clear();
    this.tokenId = '';
  }
}
