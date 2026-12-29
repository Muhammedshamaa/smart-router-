import React from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  LogOut,
  Power,
  RefreshCw,
  Smartphone,
  Wifi,
} from 'lucide-react';
import {
  COLORS,
  IconBadge,
  NeoButton,
  NeoCard,
  NeoSwitch,
  Pill,
  SectionTitle,
} from './NeoUI';
import type { DeviceRecord } from '../storage';
import { safeHttpUrl, type UnifiedStatus, type WifiBand } from '../routerDrivers';
import type { TranslationKey } from '../strings';

interface HomeTabProps {
  status: UnifiedStatus;
  devices: Record<string, DeviceRecord>;
  hasCaps: boolean;
  supportsWifi: boolean;
  supportsReboot: boolean;
  routerUrl: string;
  busy: boolean;
  t: (key: TranslationKey, params?: Record<string, string | number>) => string;
  onToggleWifi: (band: WifiBand, next: boolean) => void;
  onRefresh: () => void;
  onReboot: () => void;
  onLogout: () => void;
  onSeeAllDevices: () => void;
}

export function HomeTab({
  status,
  devices,
  hasCaps,
  supportsWifi,
  supportsReboot,
  routerUrl,
  busy,
  t,
  onToggleWifi,
  onRefresh,
  onReboot,
  onLogout,
  onSeeAllDevices,
}: HomeTabProps) {
  const online = Object.values(devices)
    .filter((d) => d.online)
    .sort((a, b) => (a.name || '~').toLowerCase().localeCompare((b.name || '~').toLowerCase()));

  return (
    <div className="flex flex-col gap-3">
      <NeoCard bg={COLORS.SKY}>
        <div className="flex items-center justify-between gap-3">
          <div className="flex flex-col gap-1 flex-1 min-w-0">
            <h2 className="text-[18px] font-bold text-[#232323]">{t('router_ok')}</h2>
            <p className="text-[14px] text-[#232323]">
              {t('connected_now')}
              {status.clients_total}
            </p>
            <div className="mt-0.5 flex flex-wrap gap-1.5">
              <Pill bg={COLORS.WHITE}>
                {hasCaps ? t('mode_full') : t('mode_universal')}
              </Pill>
            </div>
          </div>
          <IconBadge bg={COLORS.MINT} sizeClass="p-3">
            <CheckCircle2 size={32} strokeWidth={2.2} />
          </IconBadge>
        </div>
      </NeoCard>

      {!hasCaps && (
        <NeoCard bg={COLORS.YELLOW}>
          <div className="flex flex-col gap-2.5">
            <p className="text-[13px] text-[#232323] leading-relaxed">{t('universal_note')}</p>
            {safeHttpUrl(routerUrl) && (
              <a
                href={safeHttpUrl(routerUrl)!}
                target="_blank"
                rel="noopener noreferrer"
                className="neo-btn inline-flex items-center justify-center gap-2 px-3.5 py-2.5 bg-white text-[#232323] w-full"
              >
                <ExternalLink size={18} />
                <span>{t('open_router_page')}</span>
              </a>
            )}
          </div>
        </NeoCard>
      )}

      {supportsWifi && (
        <NeoCard bg={COLORS.YELLOW}>
          <div className="flex flex-col gap-2.5">
            <SectionTitle icon={<Wifi size={18} />} text={t('wifi_toggle_title')} bg={COLORS.MINT} />
            <div className="flex items-center justify-between gap-3 py-1">
              <span className="text-[14px] font-semibold text-[#232323] flex-1">
                {t('wifi_2g')}
              </span>
              <NeoSwitch
                label={t('wifi_2g')}
                checked={status.wifi_2g_enable}
                disabled={busy}
                onChange={(next) => onToggleWifi('2g', next)}
              />
            </div>
            <div className="flex items-center justify-between gap-3 py-1">
              <span className="text-[14px] font-semibold text-[#232323] flex-1">
                {t('wifi_5g')}
              </span>
              <NeoSwitch
                label={t('wifi_5g')}
                checked={status.wifi_5g_enable}
                disabled={busy}
                onChange={(next) => onToggleWifi('5g', next)}
              />
            </div>
          </div>
        </NeoCard>
      )}

      <div className="flex items-center gap-2">
        <NeoButton
          bg={COLORS.MINT}
          icon={<RefreshCw size={18} />}
          onClick={onRefresh}
          fullWidth
          className="flex-1"
        >
          {t('refresh')}
        </NeoButton>
        {supportsReboot && (
          <NeoButton
            bg={COLORS.CORAL}
            fg={COLORS.WHITE}
            icon={<Power size={18} />}
            onClick={onReboot}
            fullWidth
            className="flex-1"
          >
            {t('reboot')}
          </NeoButton>
        )}
        <NeoButton
          bg={COLORS.WHITE}
          icon={<LogOut size={18} />}
          onClick={onLogout}
          fullWidth
          className="flex-1"
        >
          {t('logout')}
        </NeoButton>
      </div>

      <SectionTitle
        icon={<Smartphone size={18} />}
        text={`${t('devices_now')} (${online.length})`}
        bg={COLORS.SKY}
      />

      {online.length > 0 ? (
        <div className="flex flex-col gap-2.5">
          {online.slice(0, 5).map((d) => (
            <NeoCard key={d.mac} bg={COLORS.WHITE} padding="p-2.5">
              <div className="flex items-center gap-2.5">
                <IconBadge bg={COLORS.MINT} sizeClass="p-1.5">
                  <Smartphone size={20} />
                </IconBadge>
                <div className="flex-1 min-w-0">
                  <p className="text-[14px] font-bold text-[#232323] truncate">
                    {d.name || t('unknown_dev')}
                  </p>
                  <p className="text-[12px] text-[#5A5A5A] truncate">{d.ip}</p>
                </div>
                <Pill bg={COLORS.MINT}>{t('online')}</Pill>
              </div>
            </NeoCard>
          ))}
          {online.length > 5 && (
            <NeoButton
              bg={COLORS.WHITE}
              icon={<ArrowRight size={18} className="rtl:rotate-180" />}
              onClick={onSeeAllDevices}
              fullWidth
            >
              {t('see_all', { n: online.length })}
            </NeoButton>
          )}
        </div>
      ) : (
        <NeoCard bg={COLORS.WHITE}>
          <p className="text-[13px] text-[#5A5A5A]">
            {hasCaps ? t('no_devices') : t('no_devices_universal')}
          </p>
        </NeoCard>
      )}
    </div>
  );
}
