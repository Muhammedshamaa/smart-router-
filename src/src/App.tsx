import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Cable,
  Globe,
  Home,
  Lock,
  LogOut,
  Moon,
  RefreshCw,
  Smartphone,
  Sun,
  Wifi,
} from 'lucide-react';
import routerIcon from './assets/images/colorful_router_icon_1798815587532.jpg';
import {
  COLORS,
  ConfirmDialog,
  IconBadge,
  NeoButton,
  NeoCard,
  ToastBanner,
  type ToastItem,
} from './components/NeoUI';
import { LoginView } from './components/LoginView';
import { HomeTab } from './components/HomeTab';
import { DevicesTab } from './components/DevicesTab';
import { WifiTab } from './components/WifiTab';
import { LineTab } from './components/LineTab';
import { VaultTab } from './components/VaultTab';
import { PWAInstallButton } from './components/PWAInstallButton';
import {
  loadDb,
  syncDevices,
  updateDb,
  type PriorityLevel,
  type RouterBrand,
  type RouterDb,
  type ThemeMode,
  type WifiPowerLevel,
} from './storage';
import {
  CAP_BLOCK,
  CAP_DNS,
  CAP_DSL,
  CAP_FACTORY_RESET,
  CAP_IPV4,
  CAP_ISP_SETUP,
  CAP_MAX_CLIENTS,
  CAP_PRIORITY,
  CAP_REBOOT,
  CAP_SPEED,
  CAP_TRAFFIC,
  CAP_USAGE,
  CAP_WIFI,
  CAP_WIFI_CONFIG,
  CAP_WIFI_POWER,
  RouterError,
  SIM_MACS,
  createRouterDriver,
  getLocalIp,
  type RouterDriver,
  type TrafficSample,
  type UnifiedDsl,
  type UnifiedIPv4,
  type UnifiedStatus,
  type UsageSummary,
  type WifiBand,
  type WifiConfigMap,
} from './routerDrivers';
import { isNativeCapacitor } from './huaweiLiveDriver';
import { translate, type Lang, type TranslationKey } from './strings';

const LIVE_INTERVAL_MS = 4000;
const STATUS_STALE_MS = 8000;

interface ConfirmState {
  title: string;
  body: string;
  danger: boolean;
  onConfirm: () => void | Promise<void>;
}

const TABS = [
  { id: 0, labelKey: 'tab_home' as TranslationKey, Icon: Home },
  { id: 1, labelKey: 'tab_devices' as TranslationKey, Icon: Smartphone },
  { id: 2, labelKey: 'tab_wifi' as TranslationKey, Icon: Wifi },
  { id: 3, labelKey: 'tab_line' as TranslationKey, Icon: Cable },
  { id: 4, labelKey: 'tab_vault' as TranslationKey, Icon: Lock },
] as const;

export function App() {
  const [db, setDb] = useState<RouterDb>(() => loadDb());
  const [lang, setLang] = useState<Lang>(() => loadDb().lang);
  const [theme, setTheme] = useState<ThemeMode>(() => loadDb().theme);
  const [router, setRouter] = useState<RouterDriver | null>(null);
  const [loginMessage, setLoginMessage] = useState<string | null>(null);
  const [tab, setTab] = useState(0);
  const [busyCount, setBusyCount] = useState(0);
  const [loadingTab, setLoadingTab] = useState(false);
  const [tabError, setTabError] = useState<string | null>(null);

  const [status, setStatus] = useState<UnifiedStatus | null>(null);
  const statusTsRef = useRef(0);
  const [myIp, setMyIp] = useState('');

  // Devices live traffic
  const [traffic, setTraffic] = useState<Record<string, TrafficSample>>({});
  const [trafficOk, setTrafficOk] = useState(false);

  // Line tab state
  const [ipv4, setIpv4] = useState<UnifiedIPv4 | null>(null);
  const [dsl, setDsl] = useState<UnifiedDsl | null>(null);
  const [dslError, setDslError] = useState<string | null>(null);
  const [usage, setUsage] = useState<UsageSummary | null>(null);

  // Wi-Fi tab state
  const [wifiConfig, setWifiConfig] = useState<WifiConfigMap | null>(null);

  // Dialogs & Toasts
  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);
  const [toast, setToast] = useState<ToastItem | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const navTokenRef = useRef(0);

  const t = useCallback(
    (key: TranslationKey, params?: Record<string, string | number>) =>
      translate(lang, key, params),
    [lang],
  );

  // Keep HTML dir & lang synced with selected language
  useEffect(() => {
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    document.documentElement.lang = lang;
    document.title = translate(lang, 'app_title');
  }, [lang]);

  // Keep HTML data-theme & meta theme-color synced with Light/Dark mode
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', theme === 'dark' ? '#0b1324' : '#eef5fb');
    }
  }, [theme]);

  // Clear pending toast timer on unmount
  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const showToast = useCallback(
    (text: string, kind: ToastItem['kind'] = 'ok') => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      setToast({ id: Date.now(), text, kind });
      toastTimerRef.current = window.setTimeout(() => {
        setToast(null);
      }, 3500);
    },
    [],
  );

  const errText = useCallback(
    (ex: unknown): string => {
      if (ex instanceof RouterError) {
        if (ex.kind === 'input') {
          if (ex.detail === 'bad protocol') return t('err_bad_protocol');
          if (ex.detail === 'bad ssid') return t('ssid_required');
          if (ex.detail === 'short wifi password') return t('wifi_pass_short');
          if (ex.detail === 'bad dns') return t('dns_invalid');
          if (ex.detail === 'empty isp credentials') return t('isp_fields_required');
        }
        if (ex.kind === 'unsupported' && ex.detail === 'no_live_driver') {
          return t('err_no_live_driver');
        }
        const keyMap: Record<RouterError['kind'], TranslationKey> = {
          network: 'err_network',
          auth: 'err_auth',
          unsupported: 'err_unsupported',
          router: 'err_router',
          input: 'err_input',
          other: 'err_other',
        };
        let msg = t(keyMap[ex.kind]);
        if (
          (ex.kind === 'router' || ex.kind === 'other' || ex.kind === 'auth' || ex.kind === 'network') &&
          ex.detail
        ) {
          msg += `\n${ex.detail.slice(0, 200)}`;
        }
        return msg;
      }
      return `${t('err_other')}\n${ex instanceof Error ? ex.message : String(ex)}`.slice(0, 200);
    },
    [t],
  );

  const withBusy = useCallback(async <T,>(fn: () => Promise<T>): Promise<T> => {
    setBusyCount((c) => c + 1);
    try {
      return await fn();
    } finally {
      setBusyCount((c) => Math.max(0, c - 1));
    }
  }, []);

  const toLogin = useCallback((message: string | null = null) => {
    navTokenRef.current += 1;
    setRouter(null);
    setStatus(null);
    statusTsRef.current = 0;
    setTab(0);
    setTabError(null);
    setTraffic({});
    setTrafficOk(false);
    setUsage(null);
    setWifiConfig(null);
    setIpv4(null);
    setDsl(null);
    setDslError(null);
    setLoginMessage(message);
  }, []);

  const reportError = useCallback(
    (ex: unknown) => {
      if (ex instanceof RouterError && ex.kind === 'auth') {
        toLogin(t('session_expired'));
        return;
      }
      showToast(errText(ex), 'err');
    },
    [errText, showToast, t, toLogin],
  );

  const copyText = useCallback(
    async (value: string, label?: string) => {
      try {
        await navigator.clipboard.writeText(value);
        showToast(t('copied', { what: label || value }), 'info');
        return;
      } catch {
        // Fallback copy for restricted iframe contexts
      }
      let ok = false;
      const el = document.createElement('textarea');
      el.value = value;
      el.style.position = 'fixed';
      el.style.opacity = '0';
      document.body.appendChild(el);
      try {
        el.select();
        ok = document.execCommand('copy');
      } catch {
        ok = false;
      } finally {
        document.body.removeChild(el);
      }
      if (ok) {
        showToast(t('copied', { what: label || value }), 'info');
      } else {
        showToast(t('copy_failed'), 'err');
      }
    },
    [showToast, t],
  );

  const fetchStatus = useCallback(
    async (drv: RouterDriver, force = false): Promise<UnifiedStatus> => {
      const stale = !status || Date.now() - statusTsRef.current >= STATUS_STALE_MS;
      if (!force && !stale && status) return status;
      const st = await drv.getStatus();
      const updated = syncDevices(st.devices);
      setDb(updated);
      setStatus(st);
      statusTsRef.current = Date.now();
      return st;
    },
    [status],
  );

  const loadTab = useCallback(
    async (drv: RouterDriver, idx: number, force = false) => {
      const token = ++navTokenRef.current;
      setTab(idx);
      setTabError(null);

      try {
        if (idx === 0) {
          if (force || !status || Date.now() - statusTsRef.current >= STATUS_STALE_MS) {
            setLoadingTab(true);
          }
          await fetchStatus(drv, force);
          if (token !== navTokenRef.current) return;
          if (drv.supports(CAP_USAGE)) {
            try {
              const nextUsage = await drv.getUsage(db.usage_start_date);
              if (token === navTokenRef.current) setUsage(nextUsage);
            } catch {
              if (token === navTokenRef.current) setUsage(null);
            }
          } else {
            setUsage(null);
          }
        } else if (idx === 1) {
          if (force || !status || Date.now() - statusTsRef.current >= STATUS_STALE_MS) {
            setLoadingTab(true);
          }
          const st = await fetchStatus(drv, force);
          if (token !== navTokenRef.current) return;
          if (drv.supports(CAP_TRAFFIC)) {
            try {
              const initial = await drv.getDevicesTraffic(st);
              if (token !== navTokenRef.current) return;
              setTraffic(initial);
              setTrafficOk(Object.keys(initial).length > 0);
            } catch {
              setTraffic({});
              setTrafficOk(false);
            }
          } else {
            setTraffic({});
            setTrafficOk(false);
          }
        } else if (idx === 2) {
          if (drv.supports(CAP_WIFI)) {
            if (force || !status || Date.now() - statusTsRef.current >= STATUS_STALE_MS) {
              setLoadingTab(true);
            }
            await fetchStatus(drv, force);
          }
          if (token !== navTokenRef.current) return;
          if (drv.supports(CAP_WIFI_CONFIG)) {
            try {
              const cfg = await drv.getWifiConfig();
              if (token === navTokenRef.current) {
                setWifiConfig(cfg);
                if (!drv.simulated) {
                  setDb(
                    updateDb((draft) => {
                      if (cfg['2g'].ssid) draft.ssid['2g'] = cfg['2g'].ssid;
                      if (cfg['5g'].ssid) draft.ssid['5g'] = cfg['5g'].ssid;
                    }),
                  );
                }
              }
            } catch {
              if (token === navTokenRef.current) setWifiConfig(null);
            }
          } else {
            setWifiConfig(null);
          }
        } else if (idx === 3) {
          setLoadingTab(true);
          let nextIpv4: UnifiedIPv4 | null = null;
          if (drv.supports(CAP_IPV4)) {
            try {
              nextIpv4 = await drv.getIpv4Status();
            } catch (ex) {
              if (ex instanceof RouterError && ex.kind === 'auth') throw ex;
            }
          }
          let nextDsl: UnifiedDsl | null = null;
          let nextDslErr: string | null = null;
          if (drv.supports(CAP_DSL)) {
            try {
              nextDsl = await drv.getDslStatus();
            } catch (ex) {
              if (ex instanceof RouterError && ex.kind === 'auth') throw ex;
              nextDslErr = errText(ex);
            }
          }
          let nextUsage: UsageSummary | null = null;
          if (drv.supports(CAP_USAGE)) {
            try {
              nextUsage = await drv.getUsage(db.usage_start_date);
            } catch {
              nextUsage = null;
            }
          }
          if (token !== navTokenRef.current) return;
          setIpv4(nextIpv4);
          setDsl(nextDsl);
          setDslError(nextDslErr);
          setUsage(nextUsage);
        }
      } catch (ex) {
        if (token !== navTokenRef.current) return;
        if (ex instanceof RouterError && ex.kind === 'auth') {
          toLogin(t('session_expired'));
          return;
        }
        setTabError(errText(ex));
      } finally {
        if (token === navTokenRef.current) {
          setLoadingTab(false);
        }
      }
    },
    [db.usage_start_date, errText, fetchStatus, status, t, toLogin],
  );

  // Live traffic polling loop while on Devices tab
  useEffect(() => {
    if (!router || tab !== 1 || !trafficOk) return;
    let cancelled = false;
    let fails = 0;

    const timer = window.setInterval(async () => {
      if (cancelled) return;
      try {
        const next = await router.getDevicesTraffic();
        if (cancelled) return;
        fails = 0;
        setTraffic(next);
      } catch {
        fails += 1;
        if (fails >= 3 && !cancelled) {
          setTrafficOk(false);
          setTraffic({});
          showToast(t('live_stopped'), 'warn');
          window.clearInterval(timer);
        }
      }
    }, LIVE_INTERVAL_MS);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [router, tab, trafficOk, showToast, t]);

  const handleToggleLang = () => {
    const next: Lang = lang === 'ar' ? 'en' : 'ar';
    setLang(next);
    setDb(
      updateDb((draft) => {
        draft.lang = next;
      }),
    );
  };

  const handleToggleTheme = () => {
    const next: ThemeMode = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    setDb(
      updateDb((draft) => {
        draft.theme = next;
      }),
    );
  };

  const handleLogin = async (
    brand: RouterBrand,
    modelId: string,
    url: string,
    username: string,
    password: string,
  ) => {
    let drv: RouterDriver;
    try {
      const currentDb = loadDb();
      drv = createRouterDriver(brand, modelId, url, password, username, currentDb);
      await withBusy(() => drv.authorize());
    } catch (ex) {
      throw new Error(errText(ex));
    }

    const updated = updateDb((draft) => {
      draft.last = { brand, model: drv.model.id, url: drv.url, username: drv.username };
      if (!drv.simulated) {
        // Purge previously cached simulation devices/SSIDs when connecting to a real router
        for (const mac of Object.keys(draft.devices)) {
          if (SIM_MACS.has(mac.toUpperCase())) {
            delete draft.devices[mac];
          }
        }
        if (draft.ssid['2g']?.endsWith('_2.4G')) delete draft.ssid['2g'];
        if (draft.ssid['5g']?.endsWith('_5G')) delete draft.ssid['5g'];
      }
    });
    setDb(updated);
    // The phone's real LAN IP is not available here; never guess it for a real router.
    setMyIp(drv.simulated ? getLocalIp() : '');
    setLoginMessage(null);
    setRouter(drv);
    await loadTab(drv, 0, true);
  };

  const handleRenameDevice = (mac: string, customName: string) => {
    const clean = customName.trim();
    const updated = updateDb((draft) => {
      const dev = draft.devices[mac];
      if (!dev) return;
      if (clean) dev.custom_name = clean;
      else delete dev.custom_name;
    });
    setDb(updated);
    showToast(t('custom_name_saved'), 'ok');
  };

  const handleLogout = async () => {
    if (router) {
      try {
        await router.logout();
      } catch {
        // Always allow logout
      }
    }
    toLogin(null);
  };

  const handleToggleWifi = (band: WifiBand, next: boolean) => {
    if (!router) return;
    const apply = async () => {
      try {
        await withBusy(() => router.setWifi(band, next));
        statusTsRef.current = 0;
        setStatus((prev) =>
          prev
            ? {
                ...prev,
                wifi_2g_enable: band === '2g' ? next : prev.wifi_2g_enable,
                wifi_5g_enable: band === '5g' ? next : prev.wifi_5g_enable,
              }
            : prev,
        );
        showToast(t('done'), 'ok');
      } catch (ex) {
        reportError(ex);
      }
    };

    if (next) {
      void apply();
    } else {
      setConfirmState({
        title: t('wifi_off_title'),
        body: t('wifi_off_body'),
        danger: true,
        onConfirm: apply,
      });
    }
  };

  const handleReboot = () => {
    if (!router) return;
    setConfirmState({
      title: t('reboot_title'),
      body: t('reboot_body'),
      danger: true,
      onConfirm: async () => {
        try {
          await withBusy(() => router.reboot());
        } catch (ex) {
          if (!(ex instanceof RouterError && ex.kind === 'network')) {
            reportError(ex);
            return;
          }
        }
        showToast(t('reboot_msg'), 'warn');
        toLogin(null);
      },
    });
  };

  const handleSetPriority = async (mac: string, level: PriorityLevel) => {
    if (!router) return;
    try {
      await withBusy(() => router.setDevicePriority(mac, level));
      setDb(
        updateDb((draft) => {
          if (draft.devices[mac]) draft.devices[mac].priority = level;
        }),
      );
      showToast(t('prio_set', { level: t(`prio_${level}` as TranslationKey) }), 'ok');
    } catch (ex) {
      reportError(ex);
    }
  };

  const handleRequestBlock = (mac: string, block: boolean, isMe: boolean, name: string) => {
    if (!router) return;
    if (isMe && block) {
      showToast(t('cant_block_self'), 'warn');
      return;
    }
    const apply = async () => {
      try {
        await withBusy(() => router.setDeviceBlock(mac, block));
        setDb(
          updateDb((draft) => {
            if (draft.devices[mac]) draft.devices[mac].blocked = block;
          }),
        );
        showToast(t('done'), 'ok');
      } catch (ex) {
        reportError(ex);
      }
    };

    if (!block) {
      void apply();
    } else {
      setConfirmState({
        title: t('block_title'),
        body: router.simulated
          ? t('block_body', { name })
          : `${t('block_body', { name })}\n${t('block_self_check', { ip: db.devices[mac]?.ip || '-' })}`,
        danger: true,
        onConfirm: apply,
      });
    }
  };

  const handleSaveGlobalSpeed = async (val: number) => {
    if (!router) return;
    try {
      await withBusy(() => router.setGlobalSpeed(val));
      setDb(
        updateDb((draft) => {
          draft.global_speed = val;
        }),
      );
      showToast(t('speed_applied', { val, unit: t('mbps') }), 'ok');
    } catch (ex) {
      reportError(ex);
    }
  };

  const handleFactoryReset = () => {
    if (!router) return;
    setConfirmState({
      title: t('factory_reset_title'),
      body: t('factory_reset_body'),
      danger: true,
      onConfirm: async () => {
        try {
          await withBusy(() => router.factoryReset());
          setDb(
            updateDb((draft) => {
              draft.global_speed = 30;
              draft.max_clients = 16;
              draft.wifi_power = 'high';
              draft.dns = { primary: '8.8.8.8', secondary: '1.1.1.1' };
              for (const dev of Object.values(draft.devices)) {
                dev.blocked = false;
                dev.priority = 'medium';
              }
            }),
          );
          showToast(t('factory_reset_done'), 'warn');
          toLogin(null);
        } catch (ex) {
          reportError(ex);
        }
      },
    });
  };

  const handleSaveMaxClients = async (count: number) => {
    if (!router) return;
    try {
      await withBusy(() => router.setMaxClients(count));
      setDb(
        updateDb((draft) => {
          draft.max_clients = count;
        }),
      );
      showToast(t('max_clients_saved', { n: count }), 'ok');
    } catch (ex) {
      reportError(ex);
    }
  };

  const handleSetWifiPower = async (level: WifiPowerLevel) => {
    if (!router) return;
    try {
      await withBusy(() => router.setWifiPower(level));
      setDb(
        updateDb((draft) => {
          draft.wifi_power = level;
        }),
      );
      showToast(
        t('wifi_power_saved', { level: t(`wifi_power_${level}` as TranslationKey) }),
        'ok',
      );
    } catch (ex) {
      reportError(ex);
    }
  };

  const handleApplyWifiConfig = async (
    band: WifiBand,
    cfg: { ssid: string; password?: string; hidden: boolean },
  ) => {
    if (!router) return;
    try {
      await withBusy(() => router.setWifiConfig(band, cfg));
      const trimmedSsid = cfg.ssid.trim();
      setDb(
        updateDb((draft) => {
          draft.ssid[band] = trimmedSsid;
        }),
      );
      setWifiConfig((prev) => ({
        '2g': prev?.['2g'] ?? { ssid: trimmedSsid, hidden: false },
        '5g': prev?.['5g'] ?? { ssid: trimmedSsid, hidden: false },
        [band]: { ssid: trimmedSsid, hidden: cfg.hidden },
      }));
      statusTsRef.current = 0;
      showToast(
        t('wifi_applied', { band: band === '2g' ? '2.4GHz' : '5GHz' }),
        'ok',
      );
    } catch (ex) {
      reportError(ex);
    }
  };

  const handleApplyDns = async (primary: string, secondary: string) => {
    if (!router) return;
    try {
      await withBusy(() => router.setDns(primary, secondary));
      setDb(
        updateDb((draft) => {
          draft.dns = { primary: primary.trim(), secondary: secondary.trim() };
        }),
      );
      setIpv4((prev) =>
        prev
          ? {
              ...prev,
              wan_ipv4_pridns: primary.trim(),
              wan_ipv4_snddns: secondary.trim(),
            }
          : {
              wan_ipv4_ipaddr: '-',
              wan_ipv4_pridns: primary.trim(),
              wan_ipv4_snddns: secondary.trim(),
            },
      );
      showToast(
        t('dns_applied', { primary: primary.trim(), secondary: secondary.trim() }),
        'ok',
      );
    } catch (ex) {
      reportError(ex);
    }
  };

  const handleChangeUsageStartDate = async (date: string) => {
    setDb(
      updateDb((draft) => {
        draft.usage_start_date = date;
      }),
    );
    if (!router || !router.supports(CAP_USAGE)) return;
    try {
      const nextUsage = await withBusy(() => router.getUsage(date));
      setUsage(nextUsage);
    } catch (ex) {
      reportError(ex);
    }
  };

  const handleApplyIsp = async (username: string, password: string) => {
    if (!router) return;
    try {
      await withBusy(() => router.applyIspCredentials(username, password));
      showToast(t('isp_applied'), 'ok');
    } catch (ex) {
      reportError(ex);
    }
  };

  const handleSaveSsid = (band: WifiBand, ssid: string) => {
    setDb(
      updateDb((draft) => {
        draft.ssid[band] = ssid;
      }),
    );
  };

  const isBusy = busyCount > 0;
  const hasCaps = router ? router.capabilities.size > 0 : false;
  const isNative = isNativeCapacitor();

  return (
    <div className="min-h-screen glass-backdrop flex justify-center">
      {/* Subtle blurred light orbs behind the frosted glass UI */}
      <div aria-hidden="true" className="glass-orb glass-orb-1" />
      <div aria-hidden="true" className="glass-orb glass-orb-2" />
      <div aria-hidden="true" className="glass-orb glass-orb-3" />

      <div className="w-full max-w-[460px] min-h-screen flex flex-col relative z-10">
        {/* Frosted Sticky Header */}
        <header
          className={`glass-header px-4 pb-2.5 flex items-center justify-between gap-2 sticky top-0 z-40 ${
            isNative
              ? 'pt-[max(2.5rem,env(safe-area-inset-top))]'
              : 'pt-[max(0.75rem,env(safe-area-inset-top))]'
          }`}
        >
          <div className="flex items-center gap-2.5 flex-1 min-w-0">
            <div className="w-9 h-9 rounded-[11px] overflow-hidden border border-white/85 shadow-[0_4px_12px_-4px_rgba(20,40,74,0.22)] shrink-0 bg-white/40">
              <img
                src={routerIcon}
                alt={t('app_title')}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover scale-[1.28]"
              />
            </div>
            <span className="text-[17px] font-bold text-[#14213d] truncate">
              {t('app_title')}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton t={t} />
            <button
              type="button"
              onClick={handleToggleTheme}
              aria-pressed={theme === 'dark'}
              aria-label={theme === 'dark' ? t('theme_light') : t('theme_dark')}
              title={theme === 'dark' ? t('theme_light') : t('theme_dark')}
              className="inline-flex items-center justify-center min-w-[42px] min-h-[42px] p-2 rounded-[14px] border border-white/85 bg-white/50 backdrop-blur-md text-[#14213d] hover:bg-white/70 active:scale-95 shadow-[0_4px_12px_-6px_rgba(20,40,74,0.2)] cursor-pointer shrink-0 transition-all touch-manipulation select-none"
            >
              {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
            </button>
            <button
              type="button"
              onClick={handleToggleLang}
              className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3.5 py-2 rounded-[14px] border border-white/85 bg-white/50 backdrop-blur-md text-[13px] font-bold text-[#14213d] hover:bg-white/70 active:scale-95 shadow-[0_4px_12px_-6px_rgba(20,40,74,0.2)] cursor-pointer shrink-0 transition-all touch-manipulation select-none"
            >
              <Globe size={17} />
              <span>{t('lang_btn')}</span>
            </button>
          </div>
        </header>

        {/* Progress Bar */}
        <div className="h-[3px] w-full overflow-hidden bg-transparent shrink-0">
          {isBusy && (
            <div className="h-full w-2/5 bg-[#0a58b8]/80 rounded-full animate-progress-indeterminate" />
          )}
        </div>

        {/* Main Scrollable Body */}
        <main className={`flex-1 px-4 pt-3 ${router ? (isNative ? 'pb-32' : 'pb-28') : 'pb-10'}`}>
          {!router ? (
            <LoginView
              initialBrand={db.last.brand}
              initialModel={db.last.model}
              initialUrl={db.last.url}
              initialUsername={db.last.username}
              isNative={isNative}
              message={loginMessage}
              t={t}
              onLogin={handleLogin}
            />
          ) : loadingTab ? (
            <div className="flex items-center justify-center py-16">
              <div className="w-10 h-10 rounded-full border-4 border-white/60 border-t-[#0a58b8] animate-spin shadow-[0_4px_12px_rgba(20,40,74,0.12)]" />
            </div>
          ) : tabError ? (
            <NeoCard bg={COLORS.WHITE} padding="p-5">
              <div className="flex flex-col items-center text-center gap-3">
                <IconBadge bg={COLORS.CORAL} sizeClass="p-3.5">
                  <AlertCircle size={32} color="#ffffff" />
                </IconBadge>
                <p className="text-[14px] font-semibold text-[#14213d] whitespace-pre-line">
                  {tabError}
                </p>
                <div className="flex items-center gap-2 w-full">
                  <NeoButton
                    bg={COLORS.MINT}
                    icon={<RefreshCw size={18} />}
                    onClick={() => void loadTab(router, tab, true)}
                    fullWidth
                    className="flex-1"
                  >
                    {t('retry')}
                  </NeoButton>
                  <NeoButton
                    bg={COLORS.WHITE}
                    icon={<LogOut size={18} />}
                    onClick={() => void handleLogout()}
                    fullWidth
                    className="flex-1"
                  >
                    {t('logout')}
                  </NeoButton>
                </div>
              </div>
            </NeoCard>
          ) : tab === 0 && status ? (
            <HomeTab
              status={status}
              devices={db.devices}
              routerModel={router.model}
              usage={usage}
              hasCaps={hasCaps}
              isSimulated={router.simulated}
              supportsWifi={router.supports(CAP_WIFI)}
              supportsReboot={router.supports(CAP_REBOOT)}
              supportsFactoryReset={router.supports(CAP_FACTORY_RESET)}
              routerUrl={router.url}
              busy={isBusy}
              t={t}
              onToggleWifi={handleToggleWifi}
              onRefresh={() => void loadTab(router, 0, true)}
              onReboot={handleReboot}
              onFactoryReset={handleFactoryReset}
              onLogout={() => void handleLogout()}
              onSeeAllDevices={() => void loadTab(router, 1)}
              onOpenUsage={() => void loadTab(router, 3)}
            />
          ) : tab === 1 ? (
            <DevicesTab
              devices={db.devices}
              traffic={traffic}
              trafficOk={trafficOk}
              globalSpeed={db.global_speed}
              maxClients={db.max_clients}
              myIp={myIp}
              hasCaps={hasCaps}
              supportsSpeed={router.supports(CAP_SPEED)}
              supportsMaxClients={router.supports(CAP_MAX_CLIENTS)}
              supportsBlock={router.supports(CAP_BLOCK)}
              supportsPriority={router.supports(CAP_PRIORITY)}
              busy={isBusy}
              t={t}
              onSetPriority={handleSetPriority}
              onRequestBlock={handleRequestBlock}
              onRenameDevice={handleRenameDevice}
              onSaveGlobalSpeed={handleSaveGlobalSpeed}
              onSaveMaxClients={handleSaveMaxClients}
            />
          ) : tab === 2 ? (
            <WifiTab
              status={status}
              has5g={router.model.has5g}
              supportsWifi={router.supports(CAP_WIFI)}
              supportsWifiConfig={router.supports(CAP_WIFI_CONFIG)}
              supportsWifiPower={router.supports(CAP_WIFI_POWER)}
              wifiConfig={wifiConfig}
              wifiPower={db.wifi_power}
              savedSsids={db.ssid}
              busy={isBusy}
              t={t}
              onToggleWifi={handleToggleWifi}
              onSetWifiPower={handleSetWifiPower}
              onApplyWifiConfig={handleApplyWifiConfig}
              onSaveSsid={handleSaveSsid}
              onCopy={(val, label) => void copyText(val, label)}
              onError={(msg) => showToast(msg, 'err')}
            />
          ) : tab === 3 ? (
            <LineTab
              ipv4={ipv4}
              dsl={dsl}
              dslError={dslError}
              usage={usage}
              usageStartDate={db.usage_start_date}
              supportsIpv4={router.supports(CAP_IPV4)}
              supportsDsl={router.supports(CAP_DSL)}
              supportsDns={router.supports(CAP_DNS)}
              supportsUsage={router.supports(CAP_USAGE)}
              routerUrl={router.url}
              busy={isBusy}
              t={t}
              onCopy={(val, label) => void copyText(val, label)}
              onRefresh={() => void loadTab(router, 3, true)}
              onApplyDns={handleApplyDns}
              onChangeUsageStartDate={handleChangeUsageStartDate}
            />
          ) : tab === 4 ? (
            <VaultTab
              supportsIspSetup={router.supports(CAP_ISP_SETUP)}
              busy={isBusy}
              t={t}
              onToast={showToast}
              onCopy={(val, label) => void copyText(val, label)}
              onApplyIsp={handleApplyIsp}
              onRequestResetConfirm={(onConfirm) =>
                setConfirmState({
                  title: t('vault_reset_title'),
                  body: t('vault_reset_body'),
                  danger: true,
                  onConfirm,
                })
              }
            />
          ) : null}
        </main>

        {/* Floating Frosted Glass Bottom Dock */}
        {router && (
          <div
            className={`fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-[460px] px-3 z-30 pointer-events-none ${
              isNative
                ? 'pb-[max(1.5rem,env(safe-area-inset-bottom))]'
                : 'pb-[max(0.75rem,env(safe-area-inset-bottom))]'
            }`}
          >
            <nav className="glass-dock pointer-events-auto rounded-[26px] px-1.5">
              <div className="grid grid-cols-5 h-[64px]">
                {TABS.map(({ id, labelKey, Icon }) => {
                  const active = tab === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => void loadTab(router, id)}
                      className="flex flex-col items-center justify-center gap-1 cursor-pointer transition-transform active:scale-95"
                    >
                      <span
                        className={`px-3.5 py-1 rounded-full transition-all flex items-center justify-center ${
                          active
                            ? 'bg-white/85 border border-white/95 shadow-[0_4px_12px_-4px_rgba(10,88,184,0.28)]'
                            : 'bg-transparent'
                        }`}
                      >
                        <Icon
                          size={20}
                          strokeWidth={active ? 2.4 : 1.9}
                          color={active ? COLORS.BLUE : COLORS.MUTED}
                        />
                      </span>
                      <span
                        className={`text-[11px] leading-none whitespace-nowrap ${
                          active ? 'font-bold text-[#14213d]' : 'font-medium text-[#4a5b73]'
                        }`}
                      >
                        {t(labelKey)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </nav>
          </div>
        )}

        {/* Confirmation Dialog */}
        <ConfirmDialog
          open={Boolean(confirmState)}
          title={confirmState?.title ?? ''}
          body={confirmState?.body ?? ''}
          confirmLabel={t('confirm')}
          cancelLabel={t('cancel')}
          danger={confirmState?.danger}
          onCancel={() => setConfirmState(null)}
          onConfirm={() => {
            const action = confirmState?.onConfirm;
            setConfirmState(null);
            if (action) void action();
          }}
        />

        {/* Floating Toast */}
        <ToastBanner toast={toast} />
      </div>
    </div>
  );
}
export default App;
