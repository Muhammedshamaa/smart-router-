/**
 * Live HTTP driver for Huawei Home Gateway routers (HG630 V2, HG633, DG8045,
 * DN8245V, DN8245X6, HG531 V1) commonly distributed by WE / TE Data & ISPs.
 *
 * Designed to execute inside a native Capacitor Android app where
 * CapacitorHttp bypasses browser CORS and exposes Set-Cookie headers for
 * LAN gateways such as http://192.168.1.1.
 *
 * Never falls back to simulated devices or fake Wi-Fi names.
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

export function isNativeCapacitor(): boolean {
  const cap = getCapacitor();
  try {
    return Boolean(cap?.isNativePlatform?.());
  } catch {
    return false;
  }
}

const HUAWEI_LIVE_CAPS: readonly Capability[] = [
  'wifi',
  'wifi_config',
  'ipv4',
  'dsl',
  'reboot',
];

function stripHuaweiGuard(raw: string): string {
  let s = raw.trim();
  if (s.startsWith('while(1);')) {
    s = s.slice('while(1);'.length).trim();
  }
  if (s.startsWith('/*') && s.endsWith('*/')) {
    s = s.slice(2, -2).trim();
  }
  return s;
}

function parseHuaweiJson(raw: unknown): Record<string, unknown> | unknown[] | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'object') return raw as Record<string, unknown> | unknown[];
  if (typeof raw !== 'string') return null;
  const cleaned = stripHuaweiGuard(raw);
  if (!cleaned) return null;
  try {
    return JSON.parse(cleaned) as Record<string, unknown> | unknown[];
  } catch {
    return null;
  }
}

function extractCsrfFromHtml(html: string): { param: string; token: string } | null {
  const paramMatch = html.match(/name=["']csrf_param["'][^>]*content=["']([^"']+)["']/i)
    ?? html.match(/content=["']([^"']+)["'][^>]*name=["']csrf_param["']/i);
  const tokenMatch = html.match(/name=["']csrf_token["'][^>]*content=["']([^"']+)["']/i)
    ?? html.match(/content=["']([^"']+)["'][^>]*name=["']csrf_token["']/i);
  if (paramMatch?.[1] && tokenMatch?.[1]) {
    return { param: paramMatch[1], token: tokenMatch[1] };
  }
  return null;
}

function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

function hexToBytes(hex: string): Uint8Array<ArrayBuffer> {
  const clean = hex.trim();
  const buf = new ArrayBuffer(Math.floor(clean.length / 2));
  const out = new Uint8Array(buf);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function xorBytes(a: Uint8Array, b: Uint8Array): Uint8Array<ArrayBuffer> {
  const len = Math.min(a.length, b.length);
  const buf = new ArrayBuffer(len);
  const out = new Uint8Array(buf);
  for (let i = 0; i < len; i += 1) {
    out[i] = a[i] ^ b[i];
  }
  return out;
}

async function sha256Bytes(data: Uint8Array<ArrayBuffer> | string): Promise<Uint8Array<ArrayBuffer>> {
  if (!globalThis.crypto?.subtle) {
    throw new RouterError('other', 'Web Crypto API unavailable');
  }
  const input = typeof data === 'string'
    ? (new TextEncoder().encode(data) as Uint8Array<ArrayBuffer>)
    : data;
  const digest = await globalThis.crypto.subtle.digest('SHA-256', input);
  return new Uint8Array(digest);
}

async function sha256Hex(text: string): Promise<string> {
  return bytesToHex(await sha256Bytes(text));
}

async function hmacSha256(
  keyBytes: Uint8Array<ArrayBuffer> | string,
  msg: string,
): Promise<Uint8Array<ArrayBuffer>> {
  if (!globalThis.crypto?.subtle) {
    throw new RouterError('other', 'Web Crypto API unavailable');
  }
  const rawKey = typeof keyBytes === 'string'
    ? (new TextEncoder().encode(keyBytes) as Uint8Array<ArrayBuffer>)
    : keyBytes;
  const key = await globalThis.crypto.subtle.importKey(
    'raw',
    rawKey,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const msgBytes = new TextEncoder().encode(msg) as Uint8Array<ArrayBuffer>;
  const sig = await globalThis.crypto.subtle.sign('HMAC', key, msgBytes);
  return new Uint8Array(sig);
}

async function pbkdf2Sha256(
  password: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number,
): Promise<Uint8Array<ArrayBuffer>> {
  if (!globalThis.crypto?.subtle) {
    throw new RouterError('other', 'Web Crypto API unavailable');
  }
  const baseKey = await globalThis.crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password) as Uint8Array<ArrayBuffer>,
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await globalThis.crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    baseKey,
    256,
  );
  return new Uint8Array(bits);
}

function randomNonceHex(byteLen = 32): string {
  const arr = new Uint8Array(byteLen);
  globalThis.crypto.getRandomValues(arr);
  return bytesToHex(arr);
}

function asArray(val: unknown): Record<string, unknown>[] {
  if (Array.isArray(val)) return val.filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'));
  if (val && typeof val === 'object') {
    const obj = val as Record<string, unknown>;
    for (const key of ['Hosts', 'HostInfo', 'WlanBasic', 'list', 'data', 'items', 'wan']) {
      if (Array.isArray(obj[key])) {
        return (obj[key] as unknown[]).filter(
          (x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'),
        );
      }
    }
  }
  return [];
}

function pickBool(obj: Record<string, unknown>, keys: string[], fallback = false): boolean {
  for (const k of keys) {
    if (k in obj) {
      const v = obj[k];
      if (typeof v === 'boolean') return v;
      if (typeof v === 'number') return v !== 0;
      if (typeof v === 'string') {
        const low = v.trim().toLowerCase();
        if (low === 'true' || low === '1' || low === 'enabled' || low === 'on') return true;
        if (low === 'false' || low === '0' || low === 'disabled' || low === 'off') return false;
      }
    }
  }
  return fallback;
}

function pickStr(obj: Record<string, unknown>, keys: string[], fallback = ''): string {
  for (const k of keys) {
    if (k in obj && obj[k] !== null && obj[k] !== undefined) {
      return String(obj[k]);
    }
  }
  return fallback;
}

function pickNum(obj: Record<string, unknown>, keys: string[], fallback = 0): number {
  for (const k of keys) {
    if (k in obj && obj[k] !== null && obj[k] !== undefined) {
      const n = Number(obj[k]);
      if (Number.isFinite(n)) return n;
    }
  }
  return fallback;
}

function is5gWlanEntry(entry: Record<string, unknown>, idx: number): boolean {
  const hint = [
    entry.FrequencyBand,
    entry.OperatingFrequencyBand,
    entry.Band,
    entry.Name,
    entry.ID,
    entry.Interface,
    entry.X_WlanIndex,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  if (hint.includes('5g') || hint.includes('5.0') || hint.includes('radio2') || hint.includes('wlan5')) {
    return true;
  }
  if (hint.includes('2.4') || hint.includes('2g') || hint.includes('radio1') || hint.includes('wlan1')) {
    return false;
  }
  const radioIdx = pickNum(entry, ['RadioIndex', 'X_WlanIndex', 'BandIndex'], -1);
  if (radioIdx === 1 || radioIdx === 5) return true;
  if (radioIdx === 0 || radioIdx === 2) return false;
  return idx >= 4;
}

function isMainSsidEntry(entry: Record<string, unknown>): boolean {
  const name = pickStr(entry, ['Name', 'ID', 'Interface', 'X_WlanIndex'], '').toLowerCase();
  if (name.includes('guest') || name.includes('fon') || name.includes('ssid2') || name.includes('ssid3') || name.includes('ssid4')) {
    return false;
  }
  const idx = pickNum(entry, ['Index', 'SsidIndex', 'X_SsidIndex'], -1);
  if (idx > 1 && idx !== 5) return false;
  return true;
}

export class HuaweiLiveDriver implements RouterDriver {
  readonly brand: RouterBrand;
  readonly model: RouterModelSpec;
  readonly url: string;
  readonly username: string;
  readonly simulated = false;
  readonly capabilities: ReadonlySet<Capability> = new Set<Capability>(HUAWEI_LIVE_CAPS);

  private readonly password: string;
  private cookies = new Map<string, string>();
  private csrfParam = '';
  private csrfToken = '';
  private rawWlanEntries: Record<string, unknown>[] = [];

  constructor(model: RouterModelSpec, url: string, password: string, username = 'admin') {
    this.brand = model.brand;
    this.model = model;
    this.url = normalizeUrl(url);
    this.username = username.trim() || model.defaultUser;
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

  private updateCsrfFromJson(parsed: Record<string, unknown> | unknown[] | null): void {
    if (!parsed || Array.isArray(parsed)) return;
    const directParam = parsed.csrf_param;
    const directToken = parsed.csrf_token;
    if (typeof directParam === 'string' && typeof directToken === 'string') {
      this.csrfParam = directParam;
      this.csrfToken = directToken;
      return;
    }
    const nested = parsed.csrf;
    if (nested && typeof nested === 'object') {
      const c = nested as Record<string, unknown>;
      if (typeof c.csrf_param === 'string' && typeof c.csrf_token === 'string') {
        this.csrfParam = c.csrf_param;
        this.csrfToken = c.csrf_token;
      }
    }
  }

  private async httpRequest(
    method: 'GET' | 'POST',
    path: string,
    body?: unknown,
    extraHeaders?: Record<string, string>,
  ): Promise<{ status: number; text: string }> {
    const fullUrl = `${this.url}${path.startsWith('/') ? path : `/${path}`}`;
    const headers: Record<string, string> = {
      Accept: 'application/json, text/plain, */*',
      Referer: `${this.url}/`,
      Origin: this.url,
      'X-Requested-With': 'XMLHttpRequest',
      ...(extraHeaders ?? {}),
    };
    const cookieStr = this.cookieHeader();
    if (cookieStr) {
      headers.Cookie = cookieStr;
    }
    if (this.csrfToken && !headers.__RequestVerificationToken) {
      headers.__RequestVerificationToken = this.csrfToken;
    }
    if (method === 'POST' && body !== undefined && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json;charset=UTF-8';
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
          readTimeout: 10000,
        });
        this.storeCookies(res.headers);
        const text = typeof res.data === 'string' ? res.data : JSON.stringify(res.data ?? '');
        return { status: res.status, text };
      } catch (err) {
        throw new RouterError('network', err instanceof Error ? err.message : String(err));
      }
    }

    // Fallback to fetch if CapacitorHttp plugin object is absent
    const controller = new AbortController();
    const timer = globalThis.setTimeout(() => controller.abort(), 9000);
    try {
      const res = await fetch(fullUrl, {
        method,
        headers,
        body: method === 'POST' && body !== undefined ? JSON.stringify(body) : undefined,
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

  private async getJson(path: string): Promise<Record<string, unknown> | unknown[]> {
    const res = await this.httpRequest('GET', path);
    if (res.status === 401 || res.status === 403) {
      throw new RouterError('auth', `HTTP ${res.status}`);
    }
    if (res.status >= 400) {
      throw new RouterError('router', `HTTP ${res.status} on ${path}`);
    }
    const parsed = parseHuaweiJson(res.text);
    if (!parsed) {
      throw new RouterError('router', `Invalid response from ${path}`);
    }
    this.updateCsrfFromJson(parsed);
    if (!Array.isArray(parsed)) {
      const errCat = String(parsed.errorCategory ?? '').toLowerCase();
      if (errCat === 'user_pass_err' || errCat === 'login_required' || parsed.errcode === 100003) {
        throw new RouterError('auth', errCat || 'auth required');
      }
    }
    return parsed;
  }

  private async postJson(path: string, data: Record<string, unknown>): Promise<Record<string, unknown>> {
    const payload: Record<string, unknown> = {
      csrf: {
        csrf_param: this.csrfParam,
        csrf_token: this.csrfToken,
      },
      data,
    };
    const res = await this.httpRequest('POST', path, payload);
    if (res.status === 401 || res.status === 403) {
      throw new RouterError('auth', `HTTP ${res.status}`);
    }
    const parsed = parseHuaweiJson(res.text);
    this.updateCsrfFromJson(parsed);
    if (!parsed || Array.isArray(parsed)) {
      if (res.status >= 400) throw new RouterError('router', `HTTP ${res.status}`);
      return {};
    }
    return parsed;
  }

  private async refreshCsrf(): Promise<void> {
    for (const p of ['/', '/html/index.html']) {
      const res = await this.httpRequest('GET', p, undefined, { Accept: 'text/html,*/*' });
      const found = extractCsrfFromHtml(res.text);
      if (found) {
        this.csrfParam = found.param;
        this.csrfToken = found.token;
        return;
      }
    }
  }

  private async tryScramLogin(): Promise<boolean> {
    const firstNonce = randomNonceHex(32);
    let nonceRes: Record<string, unknown>;
    try {
      nonceRes = await this.postJson('/api/system/user_login_nonce', {
        username: this.username,
        firstnonce: firstNonce,
      });
    } catch {
      return false;
    }

    const saltHex = typeof nonceRes.salt === 'string' ? nonceRes.salt : '';
    const serverNonce = typeof nonceRes.servernonce === 'string' ? nonceRes.servernonce : '';
    const iterations = Number(nonceRes.iterations ?? 0);
    if (!saltHex || !serverNonce || !Number.isFinite(iterations) || iterations < 1) {
      return false;
    }

    const authMessage = `${firstNonce},${serverNonce},${serverNonce}`;
    const saltBytes = hexToBytes(saltHex);
    const saltedPassword = await pbkdf2Sha256(this.password, saltBytes, iterations);
    const clientKey = await hmacSha256(saltedPassword, 'Client Key');
    const storedKey = await sha256Bytes(clientKey);
    const clientSig = await hmacSha256(storedKey, authMessage);
    const clientProof = bytesToHex(xorBytes(clientKey, clientSig));

    const proofRes = await this.postJson('/api/system/user_login_proof', {
      clientproof: clientProof,
      finalnonce: serverNonce,
    });

    const cat = String(proofRes.errorCategory ?? '').toLowerCase();
    if (cat === 'ok' || (!cat && proofRes.csrf_token)) {
      return true;
    }
    if (cat && cat !== 'ok') {
      throw new RouterError('auth', cat);
    }
    return false;
  }

  private async tryClassicLogin(): Promise<boolean> {
    const passHashHex = await sha256Hex(this.password);
    const passB64 = btoa(passHashHex);
    const digest = await sha256Hex(`${this.username}${passB64}${this.csrfParam}${this.csrfToken}`);

    const res = await this.postJson('/api/system/user_login', {
      UserName: this.username,
      Password: digest,
      isRemember: 0,
    });
    const cat = String(res.errorCategory ?? '').toLowerCase();
    if (cat === 'ok') return true;
    if (cat === 'user_pass_err' || cat === 'err_password' || cat === 'max_err_cnt') {
      throw new RouterError('auth', cat);
    }
    // Check if login succeeded without explicit errorCategory
    if (!cat && res.csrf_token) return true;
    return false;
  }

  async authorize(): Promise<void> {
    this.cookies.clear();
    this.csrfParam = '';
    this.csrfToken = '';

    await this.refreshCsrf();
    if (!this.csrfParam || !this.csrfToken) {
      throw new RouterError('router', 'CSRF token not found on router page');
    }

    // Newer WE Huawei routers (DG8045 / DN8245V / DN8245X6) use SCRAM-SHA256 first
    const scramOk = await this.tryScramLogin();
    if (!scramOk) {
      const classicOk = await this.tryClassicLogin();
      if (!classicOk) {
        throw new RouterError('auth', 'Login rejected by router');
      }
    }

    // Refresh CSRF after session upgrade
    await this.refreshCsrf().catch(() => {});
  }

  private async fetchWlanEntries(): Promise<Record<string, unknown>[]> {
    const parsed = await this.getJson('/api/ntwk/WlanBasic');
    const entries = asArray(parsed);
    this.rawWlanEntries = entries;
    return entries;
  }

  private pickBandEntry(entries: Record<string, unknown>[], band: WifiBand): Record<string, unknown> | null {
    const is5g = band === '5g';
    const matching = entries.filter((e, i) => is5gWlanEntry(e, i) === is5g);
    return matching.find(isMainSsidEntry) ?? matching[0] ?? null;
  }

  async getStatus(): Promise<UnifiedStatus> {
    let hostRaw: Record<string, unknown> | unknown[] | null = null;
    for (const path of ['/api/system/HostInfo', '/api/system/HostInfo?type=homehost']) {
      try {
        hostRaw = await this.getJson(path);
        break;
      } catch (ex) {
        if (ex instanceof RouterError && ex.kind === 'auth') throw ex;
      }
    }

    const hostEntries = asArray(hostRaw);
    const devices: UnifiedDevice[] = [];
    const seenMacs = new Set<string>();
    for (const h of hostEntries) {
      const active = 'Active' in h ? pickBool(h, ['Active'], true) : true;
      if (!active) continue;
      const mac = pickStr(h, ['MACAddress', 'MacAddress', 'macaddr', 'mac'], '').trim().toUpperCase();
      if (!mac || seenMacs.has(mac)) continue;
      seenMacs.add(mac);
      devices.push({
        hostname: pickStr(h, ['HostName', 'Alias', 'DeviceName', 'hostname'], ''),
        ipaddr: pickStr(h, ['IPAddress', 'IpAddress', 'ipaddr', 'ip'], ''),
        macaddr: mac,
      });
    }

    let wifi2g = true;
    let wifi5g = this.model.has5g;
    try {
      const wlans = await this.fetchWlanEntries();
      const e2 = this.pickBandEntry(wlans, '2g');
      const e5 = this.pickBandEntry(wlans, '5g');
      if (e2) wifi2g = pickBool(e2, ['Enable', 'WifiEnable', 'RadioEnable'], true);
      if (e5) wifi5g = pickBool(e5, ['Enable', 'WifiEnable', 'RadioEnable'], false);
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
    const wlans = await this.fetchWlanEntries();
    const e2 = this.pickBandEntry(wlans, '2g');
    const e5 = this.pickBandEntry(wlans, '5g');
    if (!e2 && !e5) {
      throw new RouterError('router', 'No Wi-Fi networks returned by router');
    }
    const ssid2 = e2 ? pickStr(e2, ['SSID', 'WifiSsid', 'ssid'], '') : '';
    const ssid5 = e5 ? pickStr(e5, ['SSID', 'WifiSsid', 'ssid'], '') : '';
    const hidden2 = e2
      ? ('SSIDAdvertisementEnabled' in e2
          ? !pickBool(e2, ['SSIDAdvertisementEnabled'], true)
          : pickBool(e2, ['WifiHide', 'Hidden', 'HideSSID'], false))
      : false;
    const hidden5 = e5
      ? ('SSIDAdvertisementEnabled' in e5
          ? !pickBool(e5, ['SSIDAdvertisementEnabled'], true)
          : pickBool(e5, ['WifiHide', 'Hidden', 'HideSSID'], false))
      : false;

    return {
      '2g': { ssid: ssid2, hidden: hidden2 },
      '5g': { ssid: ssid5, hidden: hidden5 },
    };
  }

  async setWifi(band: WifiBand, enable: boolean): Promise<void> {
    if (this.rawWlanEntries.length === 0) {
      await this.fetchWlanEntries();
    }
    const entry = this.pickBandEntry(this.rawWlanEntries, band);
    if (!entry) {
      throw new RouterError('unsupported', 'wifi');
    }
    const updated: Record<string, unknown> = { ...entry };
    if ('WifiEnable' in entry) updated.WifiEnable = enable;
    else updated.Enable = enable;

    const res = await this.postJson('/api/ntwk/WlanBasic', updated);
    const cat = String(res.errorCategory ?? '').toLowerCase();
    if (cat && cat !== 'ok') {
      throw new RouterError('router', cat);
    }
    this.rawWlanEntries = this.rawWlanEntries.map((x) => (x === entry ? updated : x));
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
    if (this.rawWlanEntries.length === 0) {
      await this.fetchWlanEntries();
    }
    const entry = this.pickBandEntry(this.rawWlanEntries, band);
    if (!entry) {
      throw new RouterError('unsupported', 'wifi_config');
    }
    const updated: Record<string, unknown> = { ...entry };
    if ('WifiSsid' in entry) updated.WifiSsid = ssid;
    else updated.SSID = ssid;

    if ('SSIDAdvertisementEnabled' in entry) {
      updated.SSIDAdvertisementEnabled = !cfg.hidden;
    } else if ('WifiHide' in entry) {
      updated.WifiHide = cfg.hidden;
    } else {
      updated.HideSSID = cfg.hidden;
    }

    if (cfg.password) {
      if ('WifiWpaPreSharedKey' in entry) updated.WifiWpaPreSharedKey = cfg.password;
      else if ('PreSharedKey' in entry) updated.PreSharedKey = cfg.password;
      else updated.WpaPreSharedKey = cfg.password;
    }

    const res = await this.postJson('/api/ntwk/WlanBasic', updated);
    const cat = String(res.errorCategory ?? '').toLowerCase();
    if (cat && cat !== 'ok') {
      throw new RouterError('router', cat);
    }
    this.rawWlanEntries = this.rawWlanEntries.map((x) => (x === entry ? updated : x));
  }

  async getIpv4Status(): Promise<UnifiedIPv4> {
    for (const path of ['/api/ntwk/wan', '/api/ntwk/ipv4']) {
      try {
        const parsed = await this.getJson(path);
        const list = asArray(parsed);
        const connected = list.find(
          (w) => pickStr(w, ['ConnectionStatus', 'Status'], '').toLowerCase() === 'connected',
        ) ?? list[0] ?? (Array.isArray(parsed) ? null : parsed);
        if (connected) {
          const dnsStr = pickStr(connected, ['DNSServers', 'dns_servers'], '');
          const [d1, d2] = dnsStr.split(',').map((s) => s.trim());
          return {
            wan_ipv4_ipaddr: pickStr(connected, ['ExternalIPAddress', 'IPv4Addr', 'wan_ipv4_ipaddr'], '-'),
            wan_ipv4_pridns: pickStr(connected, ['PrimaryDNS', 'wan_ipv4_pridns'], d1 || '-'),
            wan_ipv4_snddns: pickStr(connected, ['SecondaryDNS', 'wan_ipv4_snddns'], d2 || '-'),
          };
        }
      } catch (ex) {
        if (ex instanceof RouterError && ex.kind === 'auth') throw ex;
      }
    }
    return { wan_ipv4_ipaddr: '-', wan_ipv4_pridns: '-', wan_ipv4_snddns: '-' };
  }

  async getDslStatus(): Promise<UnifiedDsl> {
    const parsed = await this.getJson('/api/ntwk/dslinfo');
    const obj = Array.isArray(parsed) ? (parsed[0] as Record<string, unknown> | undefined) : parsed;
    if (!obj) {
      throw new RouterError('unsupported', 'dsl');
    }
    return {
      modulation: pickStr(obj, ['ModulationType', 'Modulation', 'StandardsUsed'], 'VDSL2'),
      downstream_curr_rate: pickNum(obj, ['DownstreamCurrRate', 'DownCurrRate', 'downstream_curr_rate']),
      upstream_curr_rate: pickNum(obj, ['UpstreamCurrRate', 'UpCurrRate', 'upstream_curr_rate']),
      downstream_max_rate: pickNum(obj, ['DownstreamMaxRate', 'DownMaxRate', 'downstream_max_rate']),
      upstream_max_rate: pickNum(obj, ['UpstreamMaxRate', 'UpMaxRate', 'upstream_max_rate']),
      downstream_noise_margin: pickNum(obj, ['DownstreamNoiseMargin', 'DownSNR', 'downstream_noise_margin']),
      upstream_noise_margin: pickNum(obj, ['UpstreamNoiseMargin', 'UpSNR', 'upstream_noise_margin']),
      downstream_attenuation: pickNum(obj, ['DownstreamAttenuation', 'DownAttenuation', 'downstream_attenuation']),
      upstream_attenuation: pickNum(obj, ['UpstreamAttenuation', 'UpAttenuation', 'upstream_attenuation']),
      uptime: pickNum(obj, ['UpTime', 'uptime']),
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

  async setDeviceBlock(): Promise<void> {
    throw new RouterError('unsupported', 'block');
  }

  async setGlobalSpeed(): Promise<void> {
    throw new RouterError('unsupported', 'speed');
  }

  async setDevicePriority(_mac: string, _level: PriorityLevel): Promise<void> {
    throw new RouterError('unsupported', 'priority');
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
    await this.postJson('/api/service/reboot.cgi', {});
  }

  async factoryReset(): Promise<void> {
    throw new RouterError('unsupported', 'factory_reset');
  }

  async logout(): Promise<void> {
    await this.postJson('/api/system/user_logout', {}).catch(() => {});
    this.cookies.clear();
  }
}
