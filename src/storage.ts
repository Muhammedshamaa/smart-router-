/**
 * Local storage: device/settings database + AES-256-GCM encrypted ISP credentials vault.
 * Ported from storage.py using localStorage + Web Crypto API (PBKDF2-SHA256 + AES-256-GCM).
 */

import type { Lang } from './strings';

const DB_KEY = 'smart_router_manager_db_v2';
const DB_CORRUPT_BACKUP_KEY = 'smart_router_manager_db_v2.corrupt';
export const VAULT_KEY = 'smart_router_manager_vault_v2';
const VAULT_BACKUP_KEY = 'smart_router_manager_vault_v2.bak';
const VAULT_MAGIC = 'SRV2W';
const PBKDF2_ITERATIONS = 150_000;
const SALT_LEN = 16;
const NONCE_LEN = 12;

export const MIN_SPEED_MBPS = 1;
export const MAX_SPEED_MBPS = 1000;
export const MIN_VAULT_PASSWORD_LENGTH = 8;

export type PriorityLevel = 'low' | 'medium' | 'high';
export type RouterBrand = 'tplink' | 'universal' | 'huawei' | 'zte';

export interface DeviceRecord {
  name: string;
  ip: string;
  mac: string;
  blocked: boolean;
  priority: PriorityLevel;
  online: boolean;
}

export interface RouterDb {
  lang: Lang;
  global_speed: number;
  devices: Record<string, DeviceRecord>;
  last: {
    brand: RouterBrand;
    url: string;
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
  readonly code: 'unreadable' | 'corrupt' | 'wrong_password' | 'changed';

  constructor(code: 'unreadable' | 'corrupt' | 'wrong_password' | 'changed') {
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

export function parseSpeed(input: string): number | null {
  const digits = input.replace(/[٠-٩۰-۹]/g, d => String(d.charCodeAt(0) & 15));
  if (!/^[0-9]{1,4}$/.test(digits)) return null;
  const speed = Number(digits);
  return speed >= MIN_SPEED_MBPS && speed <= MAX_SPEED_MBPS ? speed : null;
}

export function normalizeMac(mac: string | null | undefined): string {
  return String(mac ?? '').trim().toUpperCase().replace(/-/g, ':');
}

function clampSpeed(value: unknown): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return 30;
  return Math.min(MAX_SPEED_MBPS, Math.max(MIN_SPEED_MBPS, Math.round(num)));
}

function defaultDb(): RouterDb {
  return {
    lang: 'ar',
    global_speed: 30,
    devices: {},
    last: { brand: 'tplink', url: '' },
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
    out[mac] = {
      name,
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
  base.global_speed = clampSpeed(data.global_speed);
  base.devices = normalizeDevices(data.devices);
  if (data.last && typeof data.last === 'object') {
    const last = data.last as Record<string, unknown>;
    const b = String(last.brand ?? 'tplink');
    base.last = {
      brand:
        b === 'tplink' || b === 'universal' || b === 'huawei' || b === 'zte'
          ? b
          : 'tplink',
      url: '', // Never retain router URLs or embedded credentials.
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

export class SettingsWriteError extends Error {}

export function saveDb(data: RouterDb): void {
  const text = JSON.stringify(normalizeDb(data));
  try {
    localStorage.setItem(DB_KEY, text);
    if (localStorage.getItem(DB_KEY) !== text) throw new SettingsWriteError();
  } catch {
    throw new SettingsWriteError();
  }
}

export function updateDb(mutator: (db: RouterDb) => void): RouterDb {
  const db = loadDb();
  mutator(db);
  saveDb(db);
  return db;
}

export function syncDevices(liveDevices: LiveDeviceInput[], db: RouterDb): void {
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

// The encrypted snapshot doubles as an opaque revision. Compare inside the lock
// after encryption, so an earlier session cannot overwrite a reset or restore.
export function vaultRevision(): string | null {
  return localStorage.getItem(VAULT_KEY);
}

async function commitVault(expected: string | null, next: string | null, active: () => boolean) {
  const commit = () => {
    if (!active() || vaultRevision() !== expected) throw new VaultError('changed');
    if (next === null) {
      localStorage.removeItem(VAULT_BACKUP_KEY);
      if (localStorage.getItem(VAULT_BACKUP_KEY) !== null) throw new VaultError('unreadable');
      localStorage.removeItem(VAULT_KEY);
    } else {
      localStorage.setItem(VAULT_KEY, next);
    }
    if (vaultRevision() !== next) throw new VaultError('unreadable');
  };
  if (globalThis.navigator?.locks) await navigator.locks.request(VAULT_KEY, async () => commit());
  else commit();
}

export async function saveVault(
  password: string, data: VaultData, expected: string | null, active = () => true,
): Promise<string> {
  const salt = new Uint8Array(new ArrayBuffer(SALT_LEN));
  const nonce = new Uint8Array(new ArrayBuffer(NONCE_LEN));
  crypto.getRandomValues(salt);
  crypto.getRandomValues(nonce);
  const key = await deriveKey(password, salt);
  const encoded = new TextEncoder().encode(JSON.stringify(data));
  const ctBuffer = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, encoded);
  const ct = new Uint8Array(ctBuffer);
  const packed = `${VAULT_MAGIC}:${bytesToBase64(salt)}:${bytesToBase64(nonce)}:${bytesToBase64(ct)}`;
  await commitVault(expected, packed, active);
  return packed;
}

export async function loadVault(password: string, revision = vaultRevision()): Promise<VaultData> {
  const data = await decodeVault(revision, password);
  if (revision !== vaultRevision()) throw new VaultError('changed');
  return data;
}

async function decodeVault(raw: string | null, password: string): Promise<VaultData> {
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
    if (typeof parsed?.isp_user !== 'string' || typeof parsed.isp_pass !== 'string'
      || typeof parsed.notes !== 'string') throw new VaultError('corrupt');
    return { isp_user: parsed.isp_user, isp_pass: parsed.isp_pass, notes: parsed.notes };
  } catch {
    throw new VaultError('corrupt');
  }
}

export async function changeVaultPassword(
  oldPassword: string, newPassword: string, expected: string, active = () => true,
): Promise<string> {
  const data = await loadVault(oldPassword, expected);
  return saveVault(newPassword, data, expected, active);
}

export function exportVaultBackup(): string | null {
  try {
    const raw = localStorage.getItem(VAULT_KEY);
    return raw && isValidVaultPayload(raw) ? raw : null;
  } catch {
    return null;
  }
}

// Validate in memory. Commit only after the user approves the verified file.
export async function importVaultBackup(
  raw: string, password: string, confirm: () => boolean, active = () => true,
): Promise<boolean> {
  const previous = localStorage.getItem(VAULT_KEY);
  const candidate = raw.trim();
  await decodeVault(candidate, password);
  if (!confirm()) return false;
  await commitVault(previous, candidate, active);
  return true;
}

export function hasLegacyBackup(): boolean {
  try { return localStorage.getItem(VAULT_BACKUP_KEY) !== null; }
  catch { return false; }
}

export async function resetVault(expected = vaultRevision(), active = () => true): Promise<void> {
  await commitVault(expected, null, active);
}

export function emptyVault(): VaultData {
  return { isp_user: '', isp_pass: '', notes: '' };
}
