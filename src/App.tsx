import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Cable,
  Globe,
  Home,
  Lock,
  LogOut,
  RefreshCw,
  Router,
  Smartphone,
  Wifi,
} from 'lucide-react';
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
import {
  loadDb,
  syncDevices,
  updateDb,
  type PriorityLevel,
  type RouterBrand,
  type RouterDb,
} from './storage';
import {
  CAP_BLOCK,
  CAP_DSL,
  CAP_IPV4,
  CAP_PRIORITY,
  CAP_REBOOT,
  CAP_SPEED,
  CAP_TRAFFIC,
  CAP_WIFI,
  RouterError,
  createDemoDriver,
  getLocalIp,
  type RouterDriver,
  type TrafficSample,
  type UnifiedDsl,
  type UnifiedIPv4,
  type UnifiedStatus,
  type WifiBand,
} from './routerDrivers';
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

  useEffect(() => {
    const notify = () => showToast(t("storage_failed"), "err");
    window.addEventListener("settings-write-failed", notify);
    return () => window.removeEventListener("settings-write-failed", notify);
  }, [showToast, t]);

  const errText = useCallback(
    (ex: unknown): string => {
      if (ex instanceof RouterError) {
        if (ex.kind === 'input' && ex.detail === 'bad protocol') {
          return t('err_bad_protocol');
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
        if ((ex.kind === 'router' || ex.kind === 'other') && ex.detail) {
          msg += `\n${ex.detail.slice(0, 140)}`;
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
      const token = navTokenRef.current;
      const st = await drv.getStatus();
      if (token !== navTokenRef.current) return st;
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
          if (token !== navTokenRef.current) return;
          setIpv4(nextIpv4);
          setDsl(nextDsl);
          setDslError(nextDslErr);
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
    [errText, fetchStatus, status, t, toLogin],
  );

  // Live traffic polling loop while on Devices tab
  useEffect(() => {
    if (!router || tab !== 1 || !trafficOk) return;
    let cancelled = false;
    let fails = 0;

    let inFlight = false;
    const timer = window.setInterval(async () => {
      if (cancelled || inFlight) return;
      inFlight = true;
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
      } finally {
        inFlight = false;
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

  const handleLogin = async (brand: RouterBrand) => {
    let drv: RouterDriver;
    try {
      const currentDb = loadDb();
      drv = createDemoDriver(brand, currentDb);
      await withBusy(() => drv.authorize());
    } catch (ex) {
      throw new Error(errText(ex));
    }

    const updated = updateDb((draft) => {
      draft.last = { brand, url: drv.url };
    });
    setDb(updated);
    setMyIp(getLocalIp());
    setLoginMessage(null);
    setRouter(drv);
    await loadTab(drv, 0, true);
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
          reportError(ex);
          return;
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
        body: t('block_body', { name }),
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

  const handleSaveSsid = (band: WifiBand, ssid: string) => {
    setDb(
      updateDb((draft) => {
        draft.ssid[band] = ssid;
      }),
    );
  };

  const isBusy = busyCount > 0;
  const hasCaps = router ? router.capabilities.size > 0 : false;

  return (
    <div className="min-h-full bg-[#FFF8E7] flex justify-center">
      <div className="w-full max-w-[440px] min-h-screen flex flex-col bg-[#FFF8E7] relative">
        {/* Header */}
        <header className="px-3.5 py-2 flex items-center justify-between gap-2 sticky top-0 z-30 bg-[#FFF8E7]">
          <div className="flex items-center gap-2.5 flex-1 min-w-0">
            <IconBadge bg={COLORS.SKY} sizeClass="p-1.5">
              <Router size={20} strokeWidth={2.2} />
            </IconBadge>
            <span className="text-[17px] font-bold text-[#232323] truncate">
              {router?.simulated ? t('sim_badge') : t('app_title')}
            </span>
          </div>
          <button
            type="button"
            onClick={handleToggleLang}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[12px] border-2 border-[#232323] text-[13px] font-bold text-[#232323] bg-transparent hover:bg-black/5 cursor-pointer shrink-0"
          >
            <Globe size={16} />
            <span>{t('lang_btn')}</span>
          </button>
        </header>

        {/* Progress Bar */}
        <div className="h-[3px] w-full overflow-hidden bg-transparent shrink-0">
          {isBusy && (
            <div className="h-full w-2/5 bg-[#232323] animate-progress-indeterminate" />
          )}
        </div>

        {/* Main Scrollable Body */}
        <main className={`flex-1 px-3.5 pt-2 ${router ? 'pb-24' : 'pb-8'}`}>
          {!router ? (
            <LoginView
              initialBrand={db.last.brand}
              message={loginMessage}
              t={t}
              onLogin={handleLogin}
            />
          ) : loadingTab ? (
            <div className="flex items-center justify-center py-16">
              <div className="w-10 h-10 rounded-full border-4 border-[#232323]/20 border-t-[#232323] animate-spin" />
            </div>
          ) : tabError ? (
            <NeoCard bg={COLORS.WHITE} padding="p-5">
              <div className="flex flex-col items-center text-center gap-3">
                <IconBadge bg={COLORS.CORAL} sizeClass="p-3.5">
                  <AlertCircle size={32} />
                </IconBadge>
                <p className="text-[14px] font-semibold text-[#232323] whitespace-pre-line">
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
              hasCaps={hasCaps}
              supportsWifi={router.supports(CAP_WIFI)}
              supportsReboot={router.supports(CAP_REBOOT)}
              routerUrl={router.url}
              busy={isBusy}
              t={t}
              onToggleWifi={handleToggleWifi}
              onRefresh={() => void loadTab(router, 0, true)}
              onReboot={handleReboot}
              onLogout={() => void handleLogout()}
              onSeeAllDevices={() => void loadTab(router, 1)}
            />
          ) : tab === 1 ? (
            <DevicesTab
              devices={db.devices}
              traffic={traffic}
              trafficOk={trafficOk}
              globalSpeed={db.global_speed}
              myIp={myIp}
              hasCaps={hasCaps}
              supportsSpeed={router.supports(CAP_SPEED)}
              supportsBlock={router.supports(CAP_BLOCK)}
              supportsPriority={router.supports(CAP_PRIORITY)}
              t={t}
              onSetPriority={handleSetPriority}
              onRequestBlock={handleRequestBlock}
              onSaveGlobalSpeed={handleSaveGlobalSpeed}
            />
          ) : tab === 2 ? (
            <WifiTab
              status={status}
              supportsWifi={router.supports(CAP_WIFI)}
              savedSsids={db.ssid}
              busy={isBusy}
              t={t}
              onToggleWifi={handleToggleWifi}
              onSaveSsid={handleSaveSsid}
              onCopy={(val, label) => void copyText(val, label)}
              onError={(msg) => showToast(msg, 'err')}
            />
          ) : tab === 3 ? (
            <LineTab
              ipv4={ipv4}
              dsl={dsl}
              dslError={dslError}
              supportsIpv4={router.supports(CAP_IPV4)}
              supportsDsl={router.supports(CAP_DSL)}
              routerUrl={router.url}
              t={t}
              onCopy={(val, label) => void copyText(val, label)}
              onRefresh={() => void loadTab(router, 3, true)}
            />
          ) : tab === 4 ? (
            <VaultTab
              t={t}
              onToast={showToast}
              onCopy={(val, label) => void copyText(val, label)}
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

        {/* Bottom Navigation Bar */}
        {router && (
          <nav className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-[440px] bg-white border-t-2 border-[#232323] z-30 pb-[env(safe-area-inset-bottom)]">
            <div className="grid grid-cols-5 h-[68px]">
              {TABS.map(({ id, labelKey, Icon }) => {
                const active = tab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => void loadTab(router, id)}
                    className="flex flex-col items-center justify-center gap-1 cursor-pointer"
                  >
                    <span
                      style={{ backgroundColor: active ? COLORS.YELLOW : 'transparent' }}
                      className="px-3.5 py-1 rounded-full transition-colors flex items-center justify-center"
                    >
                      <Icon
                        size={20}
                        strokeWidth={active ? 2.5 : 2}
                        color={COLORS.INK}
                      />
                    </span>
                    <span
                      className={`text-[11px] leading-none text-[#232323] ${
                        active ? 'font-bold' : 'font-medium'
                      }`}
                    >
                      {t(labelKey)}
                    </span>
                  </button>
                );
              })}
            </div>
          </nav>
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
