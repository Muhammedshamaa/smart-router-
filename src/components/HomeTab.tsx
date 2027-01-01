import React from 'react';
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  ExternalLink,
  LogOut,
  Power,
  RefreshCw,
  RotateCcw,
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
import { DeviceAvatar } from './DeviceAvatar';
import type { DeviceRecord } from '../storage';
import {
  safeHttpUrl,
  type RouterModelSpec,
  type UnifiedStatus,
  type UsageSummary,
  type WifiBand,
} from '../routerDrivers';
import type { TranslationKey } from '../strings';

interface HomeTabProps {
  status: UnifiedStatus;
  devices: Record<string, DeviceRecord>;
  routerModel: RouterModelSpec;
  usage: UsageSummary | null;
  hasCaps: boolean;
  isSimulated: boolean;
  supportsWifi: boolean;
  supportsReboot: boolean;
  supportsFactoryReset: boolean;
  routerUrl: string;
  busy: boolean;
  t: (key: TranslationKey, params?: Record<string, string | number>) => string;
  onToggleWifi: (band: WifiBand, next: boolean) => void;
  onRefresh: () => void;
  onReboot: () => void;
  onFactoryReset: () => void;
  onLogout: () => void;
  onSeeAllDevices: () => void;
  onOpenUsage?: () => void;
}

export function HomeTab({
  status,
  devices,
  routerModel,
  usage,
  hasCaps,
  isSimulated,
  supportsWifi,
  supportsReboot,
  supportsFactoryReset,
  routerUrl,
  busy,
  t,
  onToggleWifi,
  onRefresh,
  onReboot,
  onFactoryReset,
  onLogout,
  onSeeAllDevices,
  onOpenUsage,
}: HomeTabProps) {
  const online = Object.values(devices)
    .filter((d) => d.online)
    .sort((a, b) =>
      (a.custom_name || a.name || '~')
        .toLowerCase()
        .localeCompare((b.custom_name || b.name || '~').toLowerCase()),
    );

  const safeUrl = safeHttpUrl(routerUrl);

  return (
    <div className="flex flex-col gap-2">
      <NeoCard bg={COLORS.SKY} padding="px-3.5 py-2.5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex flex-col gap-0.5 flex-1 min-w-0">
            <h2 className="text-[16px] font-bold text-[#14213d] leading-snug">
              {t('router_ok')}
            </h2>
            <p className="text-[11px] font-semibold text-[#14213d]/80 truncate">
              {routerModel.name} · {routerModel.lineTech}
            </p>
            <p className="text-[13px] text-[#14213d] tabular-nums">
              {t('connected_now')}
              {status.clients_total}
            </p>
          </div>
          <div className="flex flex-col items-center gap-1.5 shrink-0">
            <Pill bg={isSimulated ? COLORS.YELLOW : COLORS.MINT}>
              {isSimulated ? t('sim_badge') : t('mode_live')}
            </Pill>
            <IconBadge bg={COLORS.MINT} sizeClass="p-2">
              <CheckCircle2 size={24} strokeWidth={2.2} />
            </IconBadge>
          </div>
        </div>
      </NeoCard>

      {usage && (
        <NeoCard bg={COLORS.WHITE} padding="px-3 py-2" onClick={onOpenUsage}>
          <div className="flex items-center gap-2 mb-1.5">
            <IconBadge bg={COLORS.SKY} sizeClass="p-1">
              <BarChart3 size={15} />
            </IconBadge>
            <h2 className="text-[13px] font-bold text-[#14213d] leading-none">
              {t('usage_title')}
            </h2>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="flex items-baseline justify-between gap-1 rounded-[10px] bg-white/45 border border-white/80 px-2.5 py-1.5 min-w-0">
              <span className="text-[11px] font-semibold text-[#4a5b73] truncate">
                {t('usage_today')}
              </span>
              <span className="text-[14px] font-bold text-[#14213d] tabular-nums whitespace-nowrap">
                {usage.todayGb.toFixed(1)}{' '}
                <span className="text-[10px] font-semibold text-[#4a5b73]">
                  {t('gb_unit')}
                </span>
              </span>
            </div>
            <div className="flex items-baseline justify-between gap-1 rounded-[10px] bg-white/45 border border-white/80 px-2.5 py-1.5 min-w-0">
              <span className="text-[10px] font-semibold text-[#4a5b73] truncate">
                {t('usage_total', { date: usage.startDate.slice(5) })}
              </span>
              <span className="text-[14px] font-bold text-[#14213d] tabular-nums whitespace-nowrap">
                {usage.totalGb.toFixed(1)}{' '}
                <span className="text-[10px] font-semibold text-[#4a5b73]">
                  {t('gb_unit')}
                </span>
              </span>
            </div>
          </div>
        </NeoCard>
      )}

      {!hasCaps && (
        <NeoCard bg={COLORS.YELLOW}>
          <div className="flex flex-col gap-2.5">
            <p className="text-[13px] text-[#14213d] leading-relaxed">{t('universal_note')}</p>
            {safeUrl && (
              <a
                href={safeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="neo-btn inline-flex items-center justify-center gap-2 px-3.5 py-2.5 bg-white/60 text-[#14213d] w-full"
              >
                <ExternalLink size={18} />
                <span>{t('open_router_page')}</span>
              </a>
            )}
          </div>
        </NeoCard>
      )}

      {supportsWifi && (
        <NeoCard bg={COLORS.YELLOW} padding="px-3.5 py-3">
          <div className="flex flex-col gap-2">
            <SectionTitle icon={<Wifi size={18} />} text={t('wifi_toggle_title')} bg={COLORS.MINT} />
            <div className={routerModel.has5g ? 'grid grid-cols-2 gap-2.5' : 'flex'}>
              <div className="flex-1 min-w-0 flex flex-col items-center justify-center gap-2 rounded-[14px] bg-white/40 border border-white/75 px-2.5 py-2.5">
                <span className="text-[12px] font-bold text-[#14213d] text-center leading-tight">
                  {t('wifi_2g')}
                </span>
                <NeoSwitch
                  checked={status.wifi_2g_enable}
                  disabled={busy}
                  onChange={(next) => onToggleWifi('2g', next)}
                />
              </div>
              {routerModel.has5g && (
                <div className="flex-1 min-w-0 flex flex-col items-center justify-center gap-2 rounded-[14px] bg-white/40 border border-white/75 px-2.5 py-2.5">
                  <span className="text-[12px] font-bold text-[#14213d] text-center leading-tight">
                    {t('wifi_5g')}
                  </span>
                  <NeoSwitch
                    checked={status.wifi_5g_enable}
                    disabled={busy}
                    onChange={(next) => onToggleWifi('5g', next)}
                  />
                </div>
              )}
            </div>
          </div>
        </NeoCard>
      )}

      <div className="flex items-stretch gap-1.5">
        <button
          type="button"
          onClick={onRefresh}
          style={{ backgroundColor: COLORS.MINT, color: COLORS.INK }}
          className="neo-btn flex-1 min-w-0 flex flex-col items-center justify-center gap-1 px-1 py-2 min-h-[58px] text-[10px] font-bold leading-[1.15] text-center cursor-pointer"
        >
          <RefreshCw size={17} />
          <span className="line-clamp-2">{t('refresh')}</span>
        </button>
        {supportsReboot && (
          <button
            type="button"
            onClick={onReboot}
            style={{ backgroundColor: COLORS.CORAL, color: '#ffffff' }}
            className="neo-btn flex-1 min-w-0 flex flex-col items-center justify-center gap-1 px-1 py-2 min-h-[58px] text-[10px] font-bold leading-[1.15] text-center cursor-pointer"
          >
            <Power size={17} />
            <span className="line-clamp-2">{t('reboot')}</span>
          </button>
        )}
        {supportsFactoryReset && (
          <button
            type="button"
            onClick={onFactoryReset}
            style={{ backgroundColor: COLORS.CORAL, color: '#ffffff' }}
            className="neo-btn flex-1 min-w-0 flex flex-col items-center justify-center gap-1 px-1 py-2 min-h-[58px] text-[10px] font-bold leading-[1.15] text-center cursor-pointer"
          >
            <RotateCcw size={17} />
            <span className="line-clamp-2">{t('factory_reset')}</span>
          </button>
        )}
        {safeUrl && (
          <a
            href={safeUrl}
            target="_blank"
            rel="noopener noreferrer"
            style={{ backgroundColor: COLORS.WHITE, color: COLORS.INK }}
            className="neo-btn flex-1 min-w-0 flex flex-col items-center justify-center gap-1 px-1 py-2 min-h-[58px] text-[10px] font-bold leading-[1.15] text-center"
          >
            <ExternalLink size={17} />
            <span className="line-clamp-2">{t('open_router_page')}</span>
          </a>
        )}
        <button
          type="button"
          onClick={onLogout}
          style={{ backgroundColor: COLORS.WHITE, color: COLORS.INK }}
          className="neo-btn flex-1 min-w-0 flex flex-col items-center justify-center gap-1 px-1 py-2 min-h-[58px] text-[10px] font-bold leading-[1.15] text-center cursor-pointer"
        >
          <LogOut size={17} />
          <span className="line-clamp-2">{t('logout')}</span>
        </button>
      </div>

      <SectionTitle
        icon={<Smartphone size={18} />}
        text={`${t('devices_now')} (${online.length})`}
        bg={COLORS.SKY}
      />

      {online.length > 0 ? (
        <div className="flex flex-col gap-2">
          {online.slice(0, 5).map((d) => (
            <NeoCard key={d.mac} bg={COLORS.WHITE} padding="p-2">
              <div className="flex items-center gap-2.5">
                <DeviceAvatar
                  customName={d.custom_name}
                  hostname={d.name}
                  online={d.online}
                  blocked={d.blocked}
                  size="sm"
                />
                <div className="flex-1 min-w-0">
                  <p className="text-[13.5px] font-bold text-[#14213d] truncate leading-tight">
                    {d.custom_name || d.name || t('unknown_dev')}
                  </p>
                  <p className="text-[11.5px] text-[#4a5b73] truncate tabular-nums leading-tight" dir="ltr">
                    {d.custom_name && d.name ? `${d.name} · ` : ''}{d.ip}
                  </p>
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
          <p className="text-[13px] text-[#4a5b73]">
            {hasCaps ? t('no_devices') : t('no_devices_universal')}
          </p>
        </NeoCard>
      )}
    </div>
  );
}
