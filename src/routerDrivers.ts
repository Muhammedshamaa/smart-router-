/**
 * Router Chef–compatible router model catalog and driver abstraction.
 *
 * Includes popular Huawei, ZTE, TP-Link, Zyxel, and ISP home routers with
 * model-accurate capabilities (dual-band vs 2.4GHz only, ADSL2+ vs VDSL2 vs
 * Wi-Fi 6 vs LTE), Wi-Fi editing, signal strength, max client limits, DNS
 * configuration, data usage tracking, ISP setup, and factory reset.
 *
 * Because web browsers cannot directly reach private LAN routers (192.168.1.1),
 * operations run against an in-memory simulation synced with localStorage.
 */

import type { PriorityLevel, RouterBrand, RouterDb, WifiPowerLevel } from './storage';
import { HuaweiLiveDriver, isNativeCapacitor } from './huaweiLiveDriver';
import { TPLinkLiveDriver } from './tplinkLiveDriver';

export const CAP_WIFI = 'wifi' as const;
export const CAP_WIFI_CONFIG = 'wifi_config' as const;
export const CAP_WIFI_POWER = 'wifi_power' as const;
export const CAP_MAX_CLIENTS = 'max_clients' as const;
export const CAP_BLOCK = 'block' as const;
export const CAP_SPEED = 'speed' as const;
export const CAP_PRIORITY = 'priority' as const;
export const CAP_TRAFFIC = 'traffic' as const;
export const CAP_DSL = 'dsl' as const;
export const CAP_IPV4 = 'ipv4' as const;
export const CAP_DNS = 'dns' as const;
export const CAP_USAGE = 'usage' as const;
export const CAP_ISP_SETUP = 'isp_setup' as const;
export const CAP_REBOOT = 'reboot' as const;
export const CAP_FACTORY_RESET = 'factory_reset' as const;

export type Capability =
  | typeof CAP_WIFI
  | typeof CAP_WIFI_CONFIG
  | typeof CAP_WIFI_POWER
  | typeof CAP_MAX_CLIENTS
  | typeof CAP_BLOCK
  | typeof CAP_SPEED
  | typeof CAP_PRIORITY
  | typeof CAP_TRAFFIC
  | typeof CAP_DSL
  | typeof CAP_IPV4
  | typeof CAP_DNS
  | typeof CAP_USAGE
  | typeof CAP_ISP_SETUP
  | typeof CAP_REBOOT
  | typeof CAP_FACTORY_RESET;

export type LineTech = 'VDSL2' | 'Super Vectoring' | 'ADSL2+' | 'Wi-Fi 6' | '4G/LTE' | 'Universal';

export interface RouterModelSpec {
  id: string;
  brand: RouterBrand;
  name: string;
  lineTech: LineTech;
  has5g: boolean;
  defaultUser: string;
  defaultGateway: string;
  capabilities: readonly Capability[];
}

const FULL_DSL_CAPS: readonly Capability[] = [
  CAP_WIFI,
  CAP_WIFI_CONFIG,
  CAP_WIFI_POWER,
  CAP_MAX_CLIENTS,
  CAP_BLOCK,
  CAP_SPEED,
  CAP_PRIORITY,
  CAP_TRAFFIC,
  CAP_DSL,
  CAP_IPV4,
  CAP_DNS,
  CAP_USAGE,
  CAP_ISP_SETUP,
  CAP_REBOOT,
  CAP_FACTORY_RESET,
];

const LTE_CAPS: readonly Capability[] = [
  CAP_WIFI,
  CAP_WIFI_CONFIG,
  CAP_WIFI_POWER,
  CAP_MAX_CLIENTS,
  CAP_BLOCK,
  CAP_SPEED,
  CAP_PRIORITY,
  CAP_TRAFFIC,
  CAP_IPV4,
  CAP_DNS,
  CAP_USAGE,
  CAP_REBOOT,
  CAP_FACTORY_RESET,
];

export const ROUTER_BRANDS: readonly { id: RouterBrand; label: string }[] = [
  { id: 'huawei', label: 'Huawei (WE / DG / HG)' },
  { id: 'zte', label: 'ZTE (WE / H188A / H168N)' },
  { id: 'tplink', label: 'TP-Link (Archer / TD-W)' },
  { id: 'zyxel', label: 'Zyxel (VMG)' },
  { id: 'other', label: 'VN020F3 / TotoLink / Green Packet' },
  { id: 'universal', label: 'Universal Mode' },
];

export const ROUTER_MODELS: readonly RouterModelSpec[] = [
  // Huawei
  { id: 'dn8245v', brand: 'huawei', name: 'Huawei DN8245V', lineTech: 'VDSL2', has5g: true, defaultUser: 'admin', defaultGateway: '192.168.1.1', capabilities: FULL_DSL_CAPS },
  { id: 'dn8245x6', brand: 'huawei', name: 'Huawei DN8245X6', lineTech: 'Wi-Fi 6', has5g: true, defaultUser: 'admin', defaultGateway: '192.168.1.1', capabilities: FULL_DSL_CAPS },
  { id: 'dg8045', brand: 'huawei', name: 'Huawei DG8045', lineTech: 'VDSL2', has5g: true, defaultUser: 'admin', defaultGateway: '192.168.1.1', capabilities: FULL_DSL_CAPS },
  { id: 'hg630v2', brand: 'huawei', name: 'Huawei HG630 V2', lineTech: 'VDSL2', has5g: false, defaultUser: 'admin', defaultGateway: '192.168.1.1', capabilities: FULL_DSL_CAPS },
  { id: 'hg633', brand: 'huawei', name: 'Huawei HG633', lineTech: 'VDSL2', has5g: false, defaultUser: 'admin', defaultGateway: '192.168.1.1', capabilities: FULL_DSL_CAPS },
  { id: 'hg531v1', brand: 'huawei', name: 'Huawei HG531 V1', lineTech: 'ADSL2+', has5g: false, defaultUser: 'admin', defaultGateway: '192.168.1.1', capabilities: FULL_DSL_CAPS },
  // ZTE
  { id: 'h188a', brand: 'zte', name: 'ZTE H188A', lineTech: 'Super Vectoring', has5g: true, defaultUser: 'admin', defaultGateway: '192.168.1.1', capabilities: FULL_DSL_CAPS },
  { id: 'h168n', brand: 'zte', name: 'ZTE H168N', lineTech: 'VDSL2', has5g: false, defaultUser: 'admin', defaultGateway: '192.168.1.1', capabilities: FULL_DSL_CAPS },
  { id: 'h108n', brand: 'zte', name: 'ZTE H108N', lineTech: 'ADSL2+', has5g: false, defaultUser: 'admin', defaultGateway: '192.168.1.1', capabilities: FULL_DSL_CAPS },
  // TP-Link
  { id: 'vr600', brand: 'tplink', name: 'TP-Link Archer VR600', lineTech: 'VDSL2', has5g: true, defaultUser: 'admin', defaultGateway: '192.168.1.1', capabilities: FULL_DSL_CAPS },
  { id: 'vr400', brand: 'tplink', name: 'TP-Link Archer VR400', lineTech: 'VDSL2', has5g: true, defaultUser: 'admin', defaultGateway: '192.168.1.1', capabilities: FULL_DSL_CAPS },
  { id: 'vr900', brand: 'tplink', name: 'TP-Link Archer VR900', lineTech: 'VDSL2', has5g: true, defaultUser: 'admin', defaultGateway: '192.168.1.1', capabilities: FULL_DSL_CAPS },
  { id: 'td-w9960', brand: 'tplink', name: 'TP-Link TD-W9960', lineTech: 'VDSL2', has5g: false, defaultUser: 'admin', defaultGateway: '192.168.1.1', capabilities: FULL_DSL_CAPS },
  { id: 'td-w8968', brand: 'tplink', name: 'TP-Link TD-W8968', lineTech: 'ADSL2+', has5g: false, defaultUser: 'admin', defaultGateway: '192.168.1.1', capabilities: FULL_DSL_CAPS },
  // Zyxel
  { id: 'vmg3625', brand: 'zyxel', name: 'Zyxel VMG3625', lineTech: 'VDSL2', has5g: true, defaultUser: 'admin', defaultGateway: '192.168.1.1', capabilities: FULL_DSL_CAPS },
  // Other Router Chef models
  { id: 'vn020f3', brand: 'other', name: 'VN020F3', lineTech: 'VDSL2', has5g: false, defaultUser: 'admin', defaultGateway: '192.168.1.1', capabilities: FULL_DSL_CAPS },
  { id: 'nd300', brand: 'other', name: 'TotoLink ND300', lineTech: 'ADSL2+', has5g: false, defaultUser: 'admin', defaultGateway: '192.168.1.1', capabilities: FULL_DSL_CAPS },
  { id: 'il-410td-a', brand: 'other', name: 'Green Packet IL-410TD-A', lineTech: '4G/LTE', has5g: true, defaultUser: 'admin', defaultGateway: '192.168.1.1', capabilities: LTE_CAPS },
  // Universal
  { id: 'universal', brand: 'universal', name: 'Universal Mode', lineTech: 'Universal', has5g: false, defaultUser: 'admin', defaultGateway: '192.168.1.1', capabilities: [] },
];

export function getModelsByBrand(brand: RouterBrand): RouterModelSpec[] {
  return ROUTER_MODELS.filter((m) => m.brand === brand);
}

export function getRouterModel(modelId: string, fallbackBrand: RouterBrand = 'huawei'): RouterModelSpec {
  return (
    ROUTER_MODELS.find((m) => m.id === modelId) ??
    ROUTER_MODELS.find((m) => m.brand === fallbackBrand) ??
    ROUTER_MODELS[0]
  );
}

export type ErrorKind = 'network' | 'auth' | 'unsupported' | 'router' | 'input' | 'other';

export class RouterError extends Error {
  kind: ErrorKind;
  detail: string;

  constructor(kind: ErrorKind, detail = '') {
    super(detail || kind);
    this.name = 'RouterError';
    this.kind = kind;
    this.detail = detail;
  }
}

export interface UnifiedDevice {
  hostname: string;
  ipaddr: string;
  macaddr: string;
}

export interface UnifiedStatus {
  clients_total: number;
  wifi_2g_enable: boolean;
  wifi_5g_enable: boolean;
  devices: UnifiedDevice[];
}

export interface UnifiedIPv4 {
  wan_ipv4_ipaddr: string;
  wan_ipv4_pridns: string;
  wan_ipv4_snddns: string;
}

export interface UnifiedDsl {
  modulation: string;
  downstream_curr_rate: number;
  upstream_curr_rate: number;
  downstream_max_rate: number;
  upstream_max_rate: number;
  downstream_noise_margin: number;
  upstream_noise_margin: number;
  downstream_attenuation: number;
  upstream_attenuation: number;
  uptime: number;
}

export interface TrafficSample {
  down: number;
  up: number;
  cumulative: boolean;
}

export interface WifiBandConfig {
  ssid: string;
  hidden: boolean;
}

export interface WifiConfigMap {
  '2g': WifiBandConfig;
  '5g': WifiBandConfig;
}

export interface UsageDay {
  date: string;
  gb: number;
}

export interface UsageSummary {
  todayGb: number;
  totalGb: number;
  daysCount: number;
  startDate: string;
  daily: UsageDay[];
}

export type WifiBand = '2g' | '5g';

export interface RouterDriver {
  readonly brand: RouterBrand;
  readonly model: RouterModelSpec;
  readonly url: string;
  readonly username: string;
  readonly capabilities: ReadonlySet<Capability>;
  readonly simulated: boolean;
  supports(cap: Capability): boolean;
  authorize(): Promise<void>;
  getStatus(): Promise<UnifiedStatus>;
  getIpv4Status(): Promise<UnifiedIPv4>;
  getDslStatus(): Promise<UnifiedDsl>;
  getDevicesTraffic(status?: UnifiedStatus): Promise<Record<string, TrafficSample>>;
  getWifiConfig(): Promise<WifiConfigMap>;
  setWifiConfig(band: WifiBand, cfg: { ssid: string; password?: string; hidden: boolean }): Promise<void>;
  getWifiPower(): Promise<WifiPowerLevel>;
  setWifiPower(level: WifiPowerLevel): Promise<void>;
  getMaxClients(): Promise<number>;
  setMaxClients(count: number): Promise<void>;
  setWifi(band: WifiBand, enable: boolean): Promise<void>;
  setDeviceBlock(mac: string, block: boolean): Promise<void>;
  setGlobalSpeed(mbps: number): Promise<void>;
  setDevicePriority(mac: string, level: PriorityLevel): Promise<void>;
  setDns(primary: string, secondary: string): Promise<void>;
  getUsage(startDate: string): Promise<UsageSummary>;
  applyIspCredentials(username: string, password: string): Promise<void>;
  reboot(): Promise<void>;
  factoryReset(): Promise<void>;
  logout(): Promise<void>;
}

export function normalizeUrl(url: string): string {
  let trimmed = (url ?? '').trim();
  if (!trimmed) {
    throw new RouterError('input', 'empty url');
  }
  if (!trimmed.includes('://')) {
    trimmed = 'http://' + trimmed;
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new RouterError('input', 'bad url');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new RouterError('input', 'bad protocol');
  }
  if (!parsed.hostname) {
    throw new RouterError('input', 'bad url');
  }
  return parsed.toString().replace(/\/+$/, '');
}

export function safeHttpUrl(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function isValidIpv4(ip: string): boolean {
  const parts = ip.trim().split('.');
  if (parts.length !== 4) return false;
  return parts.every((p) => /^\d{1,3}$/.test(p) && Number(p) >= 0 && Number(p) <= 255);
}

export function guessGateway(): string {
  return '192.168.1.1';
}

export function getLocalIp(): string {
  return '192.168.1.10';
}

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

const SIM_DEVICES: UnifiedDevice[] = [
  { hostname: 'My-Phone', ipaddr: '192.168.1.10', macaddr: 'A4:83:E7:21:0F:10' },
  { hostname: 'Living-Room-TV', ipaddr: '192.168.1.15', macaddr: 'BC:F5:AC:44:91:22' },
  { hostname: 'Work-Laptop', ipaddr: '192.168.1.22', macaddr: '3C:22:FB:88:12:4A' },
  { hostname: 'Tablet-Kids', ipaddr: '192.168.1.31', macaddr: 'D8:96:95:77:03:8C' },
  { hostname: 'PlayStation-5', ipaddr: '192.168.1.40', macaddr: '7C:BB:8A:5E:41:09' },
  { hostname: 'Smart-Speaker', ipaddr: '192.168.1.52', macaddr: 'F0:9F:C2:19:AB:34' },
];

const UNIVERSAL_SIM_DEVICES: UnifiedDevice[] = [
  { hostname: 'My-Phone', ipaddr: '192.168.1.10', macaddr: 'A4:83:E7:21:0F:10' },
  { hostname: 'Living-Room-TV', ipaddr: '192.168.1.15', macaddr: 'BC:F5:AC:44:91:22' },
];

export const SIM_MACS = new Set<string>(
  [...SIM_DEVICES, ...UNIVERSAL_SIM_DEVICES].map((d) => d.macaddr.toUpperCase()),
);

function computeUsage(startDate: string, speedMbps: number): UsageSummary {
  const now = new Date();
  const todayStr = now.toISOString().slice(0, 10);
  const start = new Date(`${startDate}T00:00:00`);
  const validStart = Number.isNaN(start.getTime()) || start > now ? new Date(now.getFullYear(), now.getMonth(), 1) : start;
  const diffDays = Math.min(60, Math.max(1, Math.floor((now.getTime() - validStart.getTime()) / 86_400_000) + 1));

  // Deterministic pseudo-random daily consumption scaled lightly by speed cap
  const scale = Math.min(1.6, Math.max(0.45, speedMbps / 25));
  const seedFromDay = (iso: string) => {
    let h = 0;
    for (let i = 0; i < iso.length; i += 1) {
      h = (h * 31 + iso.charCodeAt(i)) % 997;
    }
    return 3.2 + ((h % 78) / 10);
  };

  let totalGb = 0;
  const recent: UsageDay[] = [];
  for (let i = diffDays - 1; i >= 0; i -= 1) {
    const d = new Date(now.getTime() - i * 86_400_000);
    const iso = d.toISOString().slice(0, 10);
    const gb = Number((seedFromDay(iso) * scale * (i === 0 ? 0.65 : 1)).toFixed(1));
    totalGb += gb;
    if (i < 7) {
      recent.push({ date: iso.slice(5), gb });
    }
  }

  const todayGb = recent.length > 0 ? recent[recent.length - 1].gb : Number((seedFromDay(todayStr) * scale * 0.65).toFixed(1));
  return {
    todayGb: Number(todayGb.toFixed(1)),
    totalGb: Number(totalGb.toFixed(1)),
    daysCount: diffDays,
    startDate: validStart.toISOString().slice(0, 10),
    daily: recent,
  };
}

export class ManagedRouterDriver implements RouterDriver {
  readonly brand: RouterBrand;
  readonly model: RouterModelSpec;
  readonly url: string;
  readonly username: string;
  readonly simulated = true;
  readonly capabilities: ReadonlySet<Capability>;

  private wifi2g = true;
  private wifi5g = true;
  private wifiConfig: WifiConfigMap;
  private wifiPower: WifiPowerLevel = 'high';
  private maxClients = 16;
  private dnsPrimary = '8.8.8.8';
  private dnsSecondary = '1.1.1.1';
  private blockedMacs = new Set<string>();
  private globalSpeed = 30;
  private priorities = new Map<string, PriorityLevel>();
  private startedAt = Date.now();
  private ispUser = '';

  constructor(
    model: RouterModelSpec,
    url: string,
    _password: string,
    username = 'admin',
    initialDb?: RouterDb,
  ) {
    this.brand = model.brand;
    this.model = model;
    this.url = normalizeUrl(url);
    this.username = username || model.defaultUser;
    this.capabilities = new Set<Capability>(model.capabilities);

    const shortBrand = model.brand === 'other' ? 'Home' : model.brand.toUpperCase();
    this.wifiConfig = {
      '2g': { ssid: initialDb?.ssid['2g'] || `${shortBrand}_2.4G`, hidden: false },
      '5g': { ssid: initialDb?.ssid['5g'] || `${shortBrand}_5G`, hidden: false },
    };

    if (initialDb) {
      this.globalSpeed = initialDb.global_speed;
      this.maxClients = initialDb.max_clients;
      this.wifiPower = initialDb.wifi_power;
      this.dnsPrimary = initialDb.dns.primary;
      this.dnsSecondary = initialDb.dns.secondary;
      for (const [mac, dev] of Object.entries(initialDb.devices)) {
        if (dev.blocked) this.blockedMacs.add(mac);
        this.priorities.set(mac, dev.priority);
      }
    }
  }

  supports(cap: Capability): boolean {
    return this.capabilities.has(cap);
  }

  async authorize(): Promise<void> {
    await delay(260);
  }

  async getStatus(): Promise<UnifiedStatus> {
    await delay(120);
    return {
      clients_total: SIM_DEVICES.length,
      wifi_2g_enable: this.wifi2g,
      wifi_5g_enable: this.model.has5g ? this.wifi5g : false,
      devices: SIM_DEVICES.map((d) => ({ ...d })),
    };
  }

  async getIpv4Status(): Promise<UnifiedIPv4> {
    await delay(100);
    return {
      wan_ipv4_ipaddr: '197.45.118.42',
      wan_ipv4_pridns: this.dnsPrimary,
      wan_ipv4_snddns: this.dnsSecondary,
    };
  }

  async getDslStatus(): Promise<UnifiedDsl> {
    if (!this.supports(CAP_DSL)) {
      throw new RouterError('unsupported', 'dsl');
    }
    await delay(140);
    const uptimeSec = 48 * 3600 + 17 * 60 + Math.floor((Date.now() - this.startedAt) / 1000);
    const isAdsl = this.model.lineTech === 'ADSL2+';
    const isSuper = this.model.lineTech === 'Super Vectoring' || this.model.lineTech === 'Wi-Fi 6';
    const lineMaxDown = isAdsl ? 18600 : isSuper ? 112400 : 62400;
    const lineCurrDown = isAdsl ? 14200 : isSuper ? 72400 : 34200;
    return {
      modulation: isAdsl ? 'ADSL2+ Annex A' : isSuper ? 'VDSL2 35b' : 'VDSL2 17a',
      downstream_curr_rate: Math.min(this.globalSpeed * 1000, lineCurrDown),
      upstream_curr_rate: isAdsl ? 980 : isSuper ? 14200 : 3800,
      downstream_max_rate: lineMaxDown,
      upstream_max_rate: isAdsl ? 1320 : isSuper ? 26800 : 12100,
      downstream_noise_margin: isAdsl ? 8.6 : 12.4,
      upstream_noise_margin: isAdsl ? 10.2 : 14.1,
      downstream_attenuation: isAdsl ? 27.4 : 16.2,
      upstream_attenuation: isAdsl ? 15.1 : 9.8,
      uptime: uptimeSec,
    };
  }

  async getDevicesTraffic(): Promise<Record<string, TrafficSample>> {
    const out: Record<string, TrafficSample> = {};
    for (const dev of SIM_DEVICES) {
      if (this.blockedMacs.has(dev.macaddr)) {
        out[dev.macaddr] = { down: 0, up: 0, cumulative: false };
        continue;
      }
      const prio = this.priorities.get(dev.macaddr) ?? 'medium';
      const mult = prio === 'high' ? 2.2 : prio === 'low' ? 0.35 : 1.0;
      const baseDown =
        (dev.hostname.includes('TV')
          ? 950_000
          : dev.hostname.includes('PlayStation')
          ? 1_450_000
          : 180_000) * mult;
      const baseUp = 42_000 * mult;
      out[dev.macaddr] = {
        down: Math.round(baseDown * (0.65 + Math.random() * 0.7)),
        up: Math.round(baseUp * (0.55 + Math.random() * 0.9)),
        cumulative: false,
      };
    }
    return out;
  }

  async getWifiConfig(): Promise<WifiConfigMap> {
    return {
      '2g': { ...this.wifiConfig['2g'] },
      '5g': { ...this.wifiConfig['5g'] },
    };
  }

  async setWifiConfig(
    band: WifiBand,
    cfg: { ssid: string; password?: string; hidden: boolean },
  ): Promise<void> {
    await delay(200);
    const ssid = cfg.ssid.trim();
    if (!ssid || ssid.length > 32) {
      throw new RouterError('input', 'bad ssid');
    }
    if (cfg.password && cfg.password.length < 8) {
      throw new RouterError('input', 'short wifi password');
    }
    this.wifiConfig[band] = { ssid, hidden: cfg.hidden };
  }

  async getWifiPower(): Promise<WifiPowerLevel> {
    return this.wifiPower;
  }

  async setWifiPower(level: WifiPowerLevel): Promise<void> {
    await delay(160);
    this.wifiPower = level;
  }

  async getMaxClients(): Promise<number> {
    return this.maxClients;
  }

  async setMaxClients(count: number): Promise<void> {
    await delay(160);
    if (!Number.isFinite(count) || count < 1 || count > 32) {
      throw new RouterError('input', 'bad max clients');
    }
    this.maxClients = Math.round(count);
  }

  async setWifi(band: WifiBand, enable: boolean): Promise<void> {
    await delay(180);
    if (band === '2g') this.wifi2g = enable;
    else this.wifi5g = enable;
  }

  async setDeviceBlock(mac: string, block: boolean): Promise<void> {
    await delay(180);
    if (block) this.blockedMacs.add(mac);
    else this.blockedMacs.delete(mac);
  }

  async setGlobalSpeed(mbps: number): Promise<void> {
    await delay(180);
    this.globalSpeed = mbps;
  }

  async setDevicePriority(mac: string, level: PriorityLevel): Promise<void> {
    await delay(160);
    this.priorities.set(mac, level);
  }

  async setDns(primary: string, secondary: string): Promise<void> {
    await delay(180);
    if (!isValidIpv4(primary) || !isValidIpv4(secondary)) {
      throw new RouterError('input', 'bad dns');
    }
    this.dnsPrimary = primary.trim();
    this.dnsSecondary = secondary.trim();
  }

  async getUsage(startDate: string): Promise<UsageSummary> {
    await delay(120);
    return computeUsage(startDate, this.globalSpeed);
  }

  async applyIspCredentials(username: string, password: string): Promise<void> {
    if (!this.supports(CAP_ISP_SETUP)) {
      throw new RouterError('unsupported', 'isp_setup');
    }
    await delay(240);
    if (!username.trim() || !password) {
      throw new RouterError('input', 'empty isp credentials');
    }
    this.ispUser = username.trim();
    void this.ispUser;
  }

  async reboot(): Promise<void> {
    await delay(240);
    this.startedAt = Date.now();
  }

  async factoryReset(): Promise<void> {
    await delay(320);
    this.wifi2g = true;
    this.wifi5g = true;
    this.wifiPower = 'high';
    this.maxClients = 16;
    this.globalSpeed = 30;
    this.dnsPrimary = '8.8.8.8';
    this.dnsSecondary = '1.1.1.1';
    this.blockedMacs.clear();
    this.priorities.clear();
    this.startedAt = Date.now();
  }

  async logout(): Promise<void> {
    await delay(60);
  }
}

export class UniversalRouterDriver implements RouterDriver {
  readonly brand: RouterBrand = 'universal';
  readonly model: RouterModelSpec;
  readonly url: string;
  readonly username: string;
  readonly simulated = true;
  readonly capabilities: ReadonlySet<Capability> = new Set<Capability>();

  constructor(model: RouterModelSpec, url: string, _password = '', username = 'admin') {
    this.model = model;
    this.url = normalizeUrl(url);
    this.username = username || 'admin';
  }

  supports(cap: Capability): boolean {
    return this.capabilities.has(cap);
  }

  async authorize(): Promise<void> {
    await delay(200);
  }

  async getStatus(): Promise<UnifiedStatus> {
    await delay(120);
    return {
      clients_total: UNIVERSAL_SIM_DEVICES.length,
      wifi_2g_enable: true,
      wifi_5g_enable: true,
      devices: UNIVERSAL_SIM_DEVICES.map((d) => ({ ...d })),
    };
  }

  async getIpv4Status(): Promise<UnifiedIPv4> {
    return { wan_ipv4_ipaddr: '-', wan_ipv4_pridns: '-', wan_ipv4_snddns: '-' };
  }

  async getDslStatus(): Promise<UnifiedDsl> {
    throw new RouterError('unsupported', 'dsl');
  }

  async getDevicesTraffic(): Promise<Record<string, TrafficSample>> {
    return {};
  }

  async getWifiConfig(): Promise<WifiConfigMap> {
    throw new RouterError('unsupported', 'wifi_config');
  }

  async setWifiConfig(): Promise<void> {
    throw new RouterError('unsupported', 'wifi_config');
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

  async setWifi(): Promise<void> {
    throw new RouterError('unsupported', 'wifi');
  }

  async setDeviceBlock(): Promise<void> {
    throw new RouterError('unsupported', 'block');
  }

  async setGlobalSpeed(): Promise<void> {
    throw new RouterError('unsupported', 'speed');
  }

  async setDevicePriority(): Promise<void> {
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
    throw new RouterError('unsupported', 'reboot');
  }

  async factoryReset(): Promise<void> {
    throw new RouterError('unsupported', 'factory_reset');
  }

  async logout(): Promise<void> {
    return;
  }
}

export function createRouterDriver(
  brand: RouterBrand,
  modelId: string,
  url: string,
  password: string,
  username = 'admin',
  initialDb?: RouterDb,
): RouterDriver {
  const model = getRouterModel(modelId, brand);
  if (model.brand === 'universal') {
    return new UniversalRouterDriver(model, url, password, username);
  }
  if (isNativeCapacitor()) {
    if (model.brand === 'tplink') {
      return new TPLinkLiveDriver(model, url, password, username);
    }
    if (model.brand === 'huawei') {
      return new HuaweiLiveDriver(model, url, password, username);
    }
    throw new RouterError('unsupported', 'no_live_driver');
  }
  return new ManagedRouterDriver(model, url, password, username, initialDb);
}

export function fmtRate(value: number): string {
  const v = Number.isFinite(value) ? value : 0;
  if (v >= 1024 * 1024) return `${(v / (1024 * 1024)).toFixed(1)} MB/s`;
  if (v >= 1024) return `${(v / 1024).toFixed(1)} KB/s`;
  return `${Math.round(v)} B/s`;
}
