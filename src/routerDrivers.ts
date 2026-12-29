/**
 * Router driver abstraction ported from router_drivers.py.
 *
 * Since browsers cannot directly reach private LAN routers (192.168.1.1) and
 * the Python-only `tplinkrouterc6u` library cannot run in Node/browser, both
 * TpLinkDriver and UniversalRouterDriver use in-memory simulation stubs
 * preserving every capability flag, validation rule, and error kind from the
 * original Python implementation, synced with persisted local device state.
 */

import type { PriorityLevel, RouterBrand, RouterDb } from './storage';

export const CAP_WIFI = 'wifi' as const;
export const CAP_BLOCK = 'block' as const;
export const CAP_SPEED = 'speed' as const;
export const CAP_PRIORITY = 'priority' as const;
export const CAP_TRAFFIC = 'traffic' as const;
export const CAP_DSL = 'dsl' as const;
export const CAP_IPV4 = 'ipv4' as const;
export const CAP_REBOOT = 'reboot' as const;

export type Capability =
  | typeof CAP_WIFI
  | typeof CAP_BLOCK
  | typeof CAP_SPEED
  | typeof CAP_PRIORITY
  | typeof CAP_TRAFFIC
  | typeof CAP_DSL
  | typeof CAP_IPV4
  | typeof CAP_REBOOT;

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

export type WifiBand = '2g' | '5g';

export interface RouterDriver {
  readonly name: string;
  readonly url: string;
  readonly capabilities: ReadonlySet<Capability>;
  readonly simulated: boolean;
  supports(cap: Capability): boolean;
  authorize(): Promise<void>;
  getStatus(): Promise<UnifiedStatus>;
  getIpv4Status(): Promise<UnifiedIPv4>;
  getDslStatus(): Promise<UnifiedDsl>;
  getDevicesTraffic(status?: UnifiedStatus): Promise<Record<string, TrafficSample>>;
  setWifi(band: WifiBand, enable: boolean): Promise<void>;
  setDeviceBlock(mac: string, block: boolean): Promise<void>;
  setGlobalSpeed(mbps: number): Promise<void>;
  setDevicePriority(mac: string, level: PriorityLevel): Promise<void>;
  reboot(): Promise<void>;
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

export class TpLinkDriver implements RouterDriver {
  readonly name = 'tplink';
  readonly url: string;
  readonly simulated = true;
  readonly capabilities: ReadonlySet<Capability> = new Set<Capability>([
    CAP_WIFI,
    CAP_BLOCK,
    CAP_SPEED,
    CAP_PRIORITY,
    CAP_TRAFFIC,
    CAP_DSL,
    CAP_IPV4,
    CAP_REBOOT,
  ]);

  private wifi2g = true;
  private wifi5g = true;
  private blockedMacs = new Set<string>();
  private globalSpeed = 30;
  private priorities = new Map<string, PriorityLevel>();
  private startedAt = Date.now();

  constructor(initialDb?: RouterDb) {
    this.url = '';
    if (initialDb) {
      this.globalSpeed = initialDb.global_speed;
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
    await delay(280);
  }

  async getStatus(): Promise<UnifiedStatus> {
    await delay(140);
    return {
      clients_total: SIM_DEVICES.length,
      wifi_2g_enable: this.wifi2g,
      wifi_5g_enable: this.wifi5g,
      devices: SIM_DEVICES.map((d) => ({ ...d })),
    };
  }

  async getIpv4Status(): Promise<UnifiedIPv4> {
    await delay(120);
    return {
      wan_ipv4_ipaddr: '197.45.118.42',
      wan_ipv4_pridns: '8.8.8.8',
      wan_ipv4_snddns: '1.1.1.1',
    };
  }

  async getDslStatus(): Promise<UnifiedDsl> {
    await delay(150);
    const uptimeSec = 48 * 3600 + 17 * 60 + Math.floor((Date.now() - this.startedAt) / 1000);
    return {
      modulation: 'VDSL2 17a',
      downstream_curr_rate: Math.min(this.globalSpeed * 1000, 34200),
      upstream_curr_rate: 3800,
      downstream_max_rate: 62400,
      upstream_max_rate: 12100,
      downstream_noise_margin: 12.4,
      upstream_noise_margin: 14.1,
      downstream_attenuation: 16.2,
      upstream_attenuation: 9.8,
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
    // Samples are bytes/sec, while the configured download limit is decimal Mbps.
    const samples = Object.values(out);
    const total = samples.reduce((sum, sample) => sum + sample.down, 0);
    const budget = this.globalSpeed * 125_000;
    if (total > budget) {
      for (const sample of samples) sample.down = Math.floor(sample.down * budget / total);
    }
    return out;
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
    this.globalSpeed = mbps;
  }

  async setDevicePriority(mac: string, level: PriorityLevel): Promise<void> {
    await delay(160);
    this.priorities.set(mac, level);
  }

  async reboot(): Promise<void> {
    await delay(250);
    this.startedAt = Date.now();
  }

  async logout(): Promise<void> {
    await delay(60);
  }
}

export class UniversalRouterDriver implements RouterDriver {
  readonly name = 'universal';
  readonly url: string;
  readonly simulated = true;
  readonly capabilities: ReadonlySet<Capability> = new Set<Capability>();

  constructor() {
    this.url = '';
  }

  supports(cap: Capability): boolean {
    return this.capabilities.has(cap);
  }

  async authorize(): Promise<void> {
    await delay(220);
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

  async reboot(): Promise<void> {
    throw new RouterError('unsupported', 'reboot');
  }

  async logout(): Promise<void> {
    return;
  }
}

export function createDemoDriver(brand: RouterBrand, initialDb?: RouterDb): RouterDriver {
  return brand === 'tplink' ? new TpLinkDriver(initialDb) : new UniversalRouterDriver();
}

export function fmtRate(value: number): string {
  const v = Number.isFinite(value) ? value : 0;
  if (v >= 1024 * 1024) return `${(v / (1024 * 1024)).toFixed(1)} MB/s`;
  if (v >= 1024) return `${(v / 1024).toFixed(1)} KB/s`;
  return `${Math.round(v)} B/s`;
}
