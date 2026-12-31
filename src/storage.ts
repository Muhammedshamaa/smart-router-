/**
 * Local storage: device/settings database + AES-256-GCM encrypted ISP credentials vault.
 * Ported from storage.py using localStorage + Web Crypto API (PBKDF2-SHA256 + AES-256-GCM).
 */

import type { Lang } from './strings';

const DB_KEY = 'smart_router_manager_db_v2';
const DB_CORRUPT_BACKUP_KEY = 'smart_router_manager_db_v2.corrupt';
export const VAULT_KEY = 'smart_router_manager_vault_v2';
const VAULT_BACKUP_KEY = 'smart_router_manager_vault_v2.bak';
const LEGACY_MAGIC = 'SRV2W';
const VAULT_MAGIC = 'SRV3W';
const PBKDF2_ITERATIONS = 600_000;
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
  last: { brand: RouterBrand };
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
    last: { brand: 'tplink' },
  };
}

function normalizeDb(raw: unknown): RouterDb {
  const base = defaultDb();
  if (!raw || typeof raw !== 'object') return base;
  const data = raw as Record<string, unknown>;
  if (data.lang === 'ar' || data.lang === 'en') base.lang = data.lang;
  base.global_speed = clampSpeed(data.global_speed);
  if (data.last && typeof data.last === 'object') {
    const last = data.last as Record<string, unknown>;
    const b = String(last.brand ?? 'tplink');
    base.last = {
      brand:
        b === 'tplink' || b === 'universal' || b === 'huawei' || b === 'zte'
          ? b
          : 'tplink',
    };
  }
  return base;
}

export function loadDb(): RouterDb {
  try {
    return normalizeDb(JSON.parse(localStorage.getItem(DB_KEY) ?? 'null'));
  } catch { return defaultDb(); }
}

// Rewrite only the old preferences record. Never modify the encrypted vault or other apps' keys.
export function minimizeSettings(): void {
  const raw = localStorage.getItem(DB_KEY);
  if (raw !== null && raw !== JSON.stringify(loadDb())) saveDb(loadDb());
  localStorage.removeItem(DB_CORRUPT_BACKUP_KEY);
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

export function syncDevices(liveDevices: LiveDeviceInput[], previous: Record<string, DeviceRecord>) {
  const devices: Record<string, DeviceRecord> = {};
  for (const [mac, entry] of Object.entries(previous)) devices[mac] = { ...entry };
  const liveMacs = new Set<string>();
  for (const dev of liveDevices) {
    const mac = normalizeMac(dev.macaddr);
    if (!mac) continue;
    liveMacs.add(mac);
    let name = String(dev.hostname ?? '').trim();
    if (!name || JUNK_NAMES.has(name.toLowerCase())) name = '';
    const entry = devices[mac];
    if (!entry) {
      devices[mac] = {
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
  for (const [mac, entry] of Object.entries(devices)) {
    if (!liveMacs.has(mac)) entry.online = false;
  }
  return devices;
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
  if (parts.length !== 4 || ![VAULT_MAGIC, LEGACY_MAGIC].includes(parts[0])) return false;
  try {
    const salt = base64ToBytes(parts[1]);
    const nonce = base64ToBytes(parts[2]);
    const ct = base64ToBytes(parts[3]);
    return salt.length === SALT_LEN && nonce.length === NONCE_LEN && ct.length >= 16;
  } catch {
    return false;
  }
}

async function deriveKey(password: string, salt: Uint8Array<ArrayBuffer>, legacy = false): Promise<CryptoKey> {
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
      iterations: legacy ? 150_000 : PBKDF2_ITERATIONS,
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
    // Never offer to create over an unreadable or unrecognized vault.
    return raw === null ? 'none' : 'v2';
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

// The unlocked view holds a non-extractable Web Crypto key instead of the password.
export interface VaultSession {
  readonly salt: Uint8Array<ArrayBuffer>;
  readonly key: CryptoKey;
  readonly legacyKey?: CryptoKey;
}

export async function vaultSession(password: string, snapshot: string | null): Promise<VaultSession> {
  if (snapshot !== null && !isValidVaultPayload(snapshot)) throw new VaultError('corrupt');
  // Legacy keys are read-only. The first successful edit uses a fresh v3 key.
  if (snapshot?.trim().startsWith(LEGACY_MAGIC + ':')) {
    const legacyKey = await deriveKey(password, base64ToBytes(snapshot.split(':')[1]), true);
    const salt = crypto.getRandomValues(new Uint8Array(SALT_LEN));
    return {salt, key: await deriveKey(password, salt), legacyKey};
  }
  const salt = snapshot === null
    ? crypto.getRandomValues(new Uint8Array(SALT_LEN))
    : base64ToBytes(snapshot.split(':')[1]);
  return { salt, key: await deriveKey(password, salt) };
}

export async function saveVault(
  password: string | VaultSession, data: VaultData, expected: string | null, active = () => true,
): Promise<string> {
  const {salt, key} = typeof password === 'string' ? await vaultSession(password, null) : password;
  const nonce = crypto.getRandomValues(new Uint8Array(NONCE_LEN));
  const encoded = new TextEncoder().encode(JSON.stringify(data));
  const ctBuffer = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, encoded);
  const ct = new Uint8Array(ctBuffer);
  const packed = `${VAULT_MAGIC}:${bytesToBase64(salt)}:${bytesToBase64(nonce)}:${bytesToBase64(ct)}`;
  await commitVault(expected, packed, active);
  return packed;
}

export async function loadVault(password: string | VaultSession, revision = vaultRevision()): Promise<VaultData> {
  const data = await decodeVault(revision, password);
  if (revision !== vaultRevision()) throw new VaultError('changed');
  return data;
}

async function decodeVault(raw: string | null, password: string | VaultSession): Promise<VaultData> {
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
    const legacy = parts[0] === LEGACY_MAGIC;
    const key = typeof password === 'string' ? await deriveKey(password, salt, legacy)
      : legacy ? password.legacyKey : password.key;
    if (!key) throw new VaultError('corrupt');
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
  oldPassword: string, newPassword: string | VaultSession, expected: string, active = () => true,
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
