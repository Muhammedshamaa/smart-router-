/**
 * Local storage: device/settings database + AES-256-GCM encrypted ISP credentials vault.
 * Extended with Router Chef model selection, limits, DNS, Wi-Fi power, and usage tracking start date.
 * Wi-Fi passwords are never persisted in localStorage.
 */

import type { Lang } from './strings';

const DB_KEY = 'smart_router_manager_db_v2';
const DB_CORRUPT_BACKUP_KEY = 'smart_router_manager_db_v2.corrupt';
const VAULT_KEY = 'smart_router_manager_vault_v2';
const VAULT_BACKUP_KEY = 'smart_router_manager_vault_v2.bak';
const VAULT_MAGIC = 'SRV2W';
const PBKDF2_ITERATIONS = 150_000;
const SALT_LEN = 16;
const NONCE_LEN = 12;

export const MIN_SPEED_MBPS = 1;
export const MAX_SPEED_MBPS = 1000;
export const MIN_MAX_CLIENTS = 1;
export const MAX_MAX_CLIENTS = 32;
export const MIN_VAULT_PASSWORD_LENGTH = 8;

export type PriorityLevel = 'low' | 'medium' | 'high';
export type WifiPowerLevel = 'low' | 'medium' | 'high';
export type RouterBrand = 'huawei' | 'zte' | 'tplink' | 'zyxel' | 'other' | 'universal';
export type ThemeMode = 'light' | 'dark';

export interface DeviceRecord {
  name: string;
  custom_name?: string;
  ip: string;
  mac: string;
  blocked: boolean;
  priority: PriorityLevel;
  online: boolean;
}

export interface RouterDb {
  lang: Lang;
  theme: ThemeMode;
  global_speed: number;
  max_clients: number;
  wifi_power: WifiPowerLevel;
  dns: {
    primary: string;
    secondary: string;
  };
  usage_start_date: string;
  devices: Record<string, DeviceRecord>;
  last: {
    brand: RouterBrand;
    model: string;
    url: string;
    username: string;
  };
  ssid: {
    '2g'?: string;
    '5g'?: string;
  };
}

export interface VaultData {
  isp_user: string;
  isp_pass: string;
  notes: string;
}

export class VaultError extends Error {
  readonly code: 'unreadable' | 'corrupt' | 'wrong_password';

  constructor(code: 'unreadable' | 'corrupt' | 'wrong_password') {
    super(code);
    this.name = 'VaultError';
    this.code = code;
  }
}

export interface LiveDeviceInput {
  hostname: string;
  ipaddr: string;
  macaddr: string;
}

const JUNK_NAMES = new Set(['unknown', 'network device']);
const VALID_BRANDS = new Set<RouterBrand>(['huawei', 'zte', 'tplink', 'zyxel', 'other', 'universal']);
const DEFAULT_MODEL_BY_BRAND: Record<RouterBrand, string> = {
  huawei: 'dn8245v',
  zte: 'h188a',
  tplink: 'vr600',
  zyxel: 'vmg3625',
  other: 'vn020f3',
  universal: 'universal',
};

function defaultUsageStartDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}-01`;
}

export function normalizeMac(mac: string | null | undefined): string {
  return String(mac ?? '').trim().toUpperCase().replace(/-/g, ':');
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.round(num)));
}

function isValidIsoDate(val: unknown): val is string {
  if (typeof val !== 'string') return false;
  return /^\d{4}-\d{2}-\d{2}$/.test(val);
}

function isValidIpv4Loose(val: unknown): val is string {
  if (typeof val !== 'string') return false;
  const parts = val.trim().split('.');
  if (parts.length !== 4) return false;
  return parts.every((p) => /^\d{1,3}$/.test(p) && Number(p) >= 0 && Number(p) <= 255);
}

function defaultDb(): RouterDb {
  return {
    lang: 'ar',
    theme: 'light',
    global_speed: 30,
    max_clients: 16,
    wifi_power: 'high',
    dns: {
      primary: '8.8.8.8',
      secondary: '1.1.1.1',
    },
    usage_start_date: defaultUsageStartDate(),
    devices: {},
    last: { brand: 'tplink', model: 'vr600', url: 'http://192.168.1.1', username: 'admin' },
    ssid: {},
  };
}

function normalizeDevices(raw: unknown): Record<string, DeviceRecord> {
  const out: Record<string, DeviceRecord> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [key, entry] of Object.entries(raw as Record<string, unknown>)) {
    if (!entry || typeof entry !== 'object') continue;
    const e = entry as Record<string, unknown>;
    const mac = normalizeMac(String(e.mac ?? key));
    if (!mac) continue;
    let name = String(e.name ?? '').trim();
    if (JUNK_NAMES.has(name.toLowerCase())) name = '';
    let prio: PriorityLevel = 'medium';
    if (e.priority === 'low' || e.priority === 'medium' || e.priority === 'high') {
      prio = e.priority;
    } else if (e.high_priority) {
      prio = 'high';
    }
    const customName = typeof e.custom_name === 'string' ? e.custom_name.trim() : '';
    out[mac] = {
      name,
      ...(customName ? { custom_name: customName } : {}),
      ip: String(e.ip ?? ''),
      mac,
      blocked: Boolean(e.blocked),
      priority: prio,
      online: Boolean(e.online),
    };
  }
  return out;
}

function normalizeDb(raw: unknown): RouterDb {
  const base = defaultDb();
  if (!raw || typeof raw !== 'object') return base;
  const data = raw as Record<string, unknown>;
  if (data.lang === 'ar' || data.lang === 'en') base.lang = data.lang;
  if (data.theme === 'light' || data.theme === 'dark') base.theme = data.theme;
  base.global_speed = clampInt(data.global_speed, MIN_SPEED_MBPS, MAX_SPEED_MBPS, 30);
  base.max_clients = clampInt(data.max_clients, MIN_MAX_CLIENTS, MAX_MAX_CLIENTS, 16);
  if (data.wifi_power === 'low' || data.wifi_power === 'medium' || data.wifi_power === 'high') {
    base.wifi_power = data.wifi_power;
  }
  if (data.dns && typeof data.dns === 'object') {
    const d = data.dns as Record<string, unknown>;
    if (isValidIpv4Loose(d.primary)) base.dns.primary = d.primary.trim();
    if (isValidIpv4Loose(d.secondary)) base.dns.secondary = d.secondary.trim();
  }
  if (isValidIsoDate(data.usage_start_date)) {
    base.usage_start_date = data.usage_start_date;
  }
  base.devices = normalizeDevices(data.devices);
  if (data.last && typeof data.last === 'object') {
    const last = data.last as Record<string, unknown>;
    const rawBrand = String(last.brand ?? 'huawei') as RouterBrand;
    const brand: RouterBrand = VALID_BRANDS.has(rawBrand) ? rawBrand : 'huawei';
    base.last = {
      brand,
      model: String(last.model ?? DEFAULT_MODEL_BY_BRAND[brand]),
      url: String(last.url ?? ''),
      username: String(last.username ?? 'admin'),
    };
  }
  if (data.ssid && typeof data.ssid === 'object') {
    const s = data.ssid as Record<string, unknown>;
    if (typeof s['2g'] === 'string') base.ssid['2g'] = s['2g'];
    if (typeof s['5g'] === 'string') base.ssid['5g'] = s['5g'];
  }
  return base;
}

export function loadDb(): RouterDb {
  let text: string | null = null;
  try {
    text = localStorage.getItem(DB_KEY);
    if (!text) return defaultDb();
    return normalizeDb(JSON.parse(text));
  } catch {
    if (text) {
      try {
        localStorage.setItem(DB_CORRUPT_BACKUP_KEY, text);
      } catch {
        // Ignore storage quota errors while backing up corrupt DB
      }
    }
    return defaultDb();
  }
}

export function saveDb(data: RouterDb): void {
  try {
    localStorage.setItem(DB_KEY, JSON.stringify(normalizeDb(data)));
  } catch {
    // Ignore storage quota errors
  }
}

export function updateDb(mutator: (db: RouterDb) => void): RouterDb {
  const db = loadDb();
  mutator(db);
  saveDb(db);
  return db;
}

export function syncDevices(liveDevices: LiveDeviceInput[]): RouterDb {
  return updateDb((db) => {
    const liveMacs = new Set<string>();
    for (const dev of liveDevices) {
      const mac = normalizeMac(dev.macaddr);
      if (!mac) continue;
      liveMacs.add(mac);
      let name = String(dev.hostname ?? '').trim();
      if (!name || JUNK_NAMES.has(name.toLowerCase())) name = '';
      const entry = db.devices[mac];
      if (!entry) {
        db.devices[mac] = {
          name,
          ip: String(dev.ipaddr),
          mac,
          blocked: false,
          priority: 'medium',
          online: true,
        };
      } else {
        if (name) entry.name = name;
        entry.ip = String(dev.ipaddr);
        entry.online = true;
      }
    }
    for (const [mac, entry] of Object.entries(db.devices)) {
      if (!liveMacs.has(mac)) entry.online = false;
    }
  });
}

// ==========================================
// Encrypted Vault (Web Crypto PBKDF2 + AES-256-GCM)
// ==========================================
export type VaultFormat = 'none' | 'v2';

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(b64);
  const buf = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function isValidVaultPayload(raw: string): boolean {
  const parts = raw.trim().split(':');
  if (parts.length !== 4 || parts[0] !== VAULT_MAGIC) return false;
  try {
    const salt = base64ToBytes(parts[1]);
    const nonce = base64ToBytes(parts[2]);
    const ct = base64ToBytes(parts[3]);
    return salt.length === SALT_LEN && nonce.length === NONCE_LEN && ct.length >= 16;
  } catch {
    return false;
  }
}

async function deriveKey(password: string, salt: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export function vaultFormat(): VaultFormat {
  try {
    const raw = localStorage.getItem(VAULT_KEY);
    if (!raw) return 'none';
    return raw.startsWith(VAULT_MAGIC + ':') ? 'v2' : 'none';
  } catch {
    return 'none';
  }
}

export async function saveVault(password: string, data: VaultData): Promise<void> {
  const salt = new Uint8Array(new ArrayBuffer(SALT_LEN));
  const nonce = new Uint8Array(new ArrayBuffer(NONCE_LEN));
  crypto.getRandomValues(salt);
  crypto.getRandomValues(nonce);
  const key = await deriveKey(password, salt);
  const encoded = new TextEncoder().encode(JSON.stringify(data));
  const ctBuffer = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, encoded);
  const ct = new Uint8Array(ctBuffer);
  const packed = `${VAULT_MAGIC}:${bytesToBase64(salt)}:${bytesToBase64(nonce)}:${bytesToBase64(ct)}`;
  localStorage.setItem(VAULT_KEY, packed);
}

export async function loadVault(password: string): Promise<VaultData> {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(VAULT_KEY);
  } catch {
    throw new VaultError('unreadable');
  }
  if (!raw || !isValidVaultPayload(raw)) {
    throw new VaultError('corrupt');
  }

  const parts = raw.trim().split(':');
  let salt: Uint8Array<ArrayBuffer>;
  let nonce: Uint8Array<ArrayBuffer>;
  let ct: Uint8Array<ArrayBuffer>;
  try {
    salt = base64ToBytes(parts[1]);
    nonce = base64ToBytes(parts[2]);
    ct = base64ToBytes(parts[3]);
  } catch {
    throw new VaultError('corrupt');
  }

  let plainBuffer: ArrayBuffer;
  try {
    const key = await deriveKey(password, salt);
    plainBuffer = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, key, ct);
  } catch (err) {
    if (err instanceof DOMException && err.name === 'OperationError') {
      throw new VaultError('wrong_password');
    }
    throw new VaultError('corrupt');
  }

  try {
    const parsed = JSON.parse(new TextDecoder().decode(plainBuffer)) as Partial<VaultData>;
    if (!parsed || typeof parsed !== 'object') throw new Error('invalid payload');
    return {
      isp_user: String(parsed.isp_user ?? ''),
      isp_pass: String(parsed.isp_pass ?? ''),
      notes: String(parsed.notes ?? ''),
    };
  } catch {
    throw new VaultError('corrupt');
  }
}

export async function changeVaultPassword(oldPassword: string, newPassword: string): Promise<void> {
  const data = await loadVault(oldPassword);
  await saveVault(newPassword, data);
}

export function exportVaultBackup(): string | null {
  try {
    const raw = localStorage.getItem(VAULT_KEY);
    return raw && isValidVaultPayload(raw) ? raw : null;
  } catch {
    return null;
  }
}

export function importVaultBackup(raw: string): boolean {
  const trimmed = raw.trim();
  if (!isValidVaultPayload(trimmed)) return false;
  try {
    const existing = localStorage.getItem(VAULT_KEY);
    if (existing) {
      localStorage.setItem(VAULT_BACKUP_KEY, existing);
    }
    localStorage.setItem(VAULT_KEY, trimmed);
    return true;
  } catch {
    return false;
  }
}

export function resetVault(): void {
  try {
    const existing = localStorage.getItem(VAULT_KEY);
    if (existing) {
      localStorage.setItem(VAULT_BACKUP_KEY, existing);
    }
    localStorage.removeItem(VAULT_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function emptyVault(): VaultData {
  return { isp_user: '', isp_pass: '', notes: '' };
}
