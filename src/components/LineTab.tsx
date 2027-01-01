import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BarChart3,
  Cable,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Gauge,
  Globe,
  RefreshCw,
  Shield,
  Star,
} from 'lucide-react';
import { COLORS, NeoButton, NeoCard, NeoField, SectionTitle } from './NeoUI';
import {
  isValidIpv4,
  safeHttpUrl,
  type UnifiedDsl,
  type UnifiedIPv4,
  type UsageSummary,
} from '../routerDrivers';
import type { TranslationKey } from '../strings';

interface DnsPreset {
  name: string;
  tagKey?: TranslationKey;
  primary: string;
  secondary: string;
  bg: string;
}

const DNS_PRESETS: readonly DnsPreset[] = [
  { name: 'Google DNS', primary: '8.8.8.8', secondary: '8.8.4.4', bg: COLORS.WHITE },
  { name: 'Cloudflare', primary: '1.1.1.1', secondary: '1.0.0.1', bg: COLORS.WHITE },
  {
    name: 'Cloudflare Family',
    tagKey: 'dns_antiporn',
    primary: '1.1.1.3',
    secondary: '1.0.0.3',
    bg: COLORS.YELLOW,
  },
  {
    name: 'OpenDNS FamilyShield',
    tagKey: 'dns_family',
    primary: '208.67.222.123',
    secondary: '208.67.220.123',
    bg: COLORS.YELLOW,
  },
  {
    name: 'AdGuard DNS',
    tagKey: 'dns_adguard',
    primary: '94.140.14.14',
    secondary: '94.140.15.15',
    bg: COLORS.SKY,
  },
];

interface LineTabProps {
  ipv4: UnifiedIPv4 | null;
  dsl: UnifiedDsl | null;
  dslError: string | null;
  usage: UsageSummary | null;
  usageStartDate: string;
  supportsIpv4: boolean;
  supportsDsl: boolean;
  supportsDns: boolean;
  supportsUsage: boolean;
  routerUrl: string;
  busy?: boolean;
  t: (key: TranslationKey, params?: Record<string, string | number>) => string;
  onCopy: (value: string, label?: string) => void;
  onRefresh: () => void;
  onApplyDns: (primary: string, secondary: string) => Promise<void>;
  onChangeUsageStartDate: (date: string) => Promise<void>;
}

export function LineTab({
  ipv4,
  dsl,
  dslError,
  usage,
  usageStartDate,
  supportsIpv4,
  supportsDsl,
  supportsDns,
  supportsUsage,
  routerUrl,
  busy = false,
  t,
  onCopy,
  onRefresh,
  onApplyDns,
  onChangeUsageStartDate,
}: LineTabProps) {
  const wan = ipv4?.wan_ipv4_ipaddr || '-';
  const curPri = ipv4?.wan_ipv4_pridns || '';
  const curSec = ipv4?.wan_ipv4_snddns || '';
  const dns = `${curPri || '-'} / ${curSec || '-'}`;

  const [customPrimary, setCustomPrimary] = useState(curPri || '8.8.8.8');
  const [customSecondary, setCustomSecondary] = useState(curSec || '1.1.1.1');
  const [dnsError, setDnsError] = useState('');

  useEffect(() => {
    if (curPri) setCustomPrimary(curPri);
    if (curSec) setCustomSecondary(curSec);
  }, [curPri, curSec]);

  const handleApplyCustomDns = async () => {
    const pri = customPrimary.trim();
    const sec = customSecondary.trim();
    if (!isValidIpv4(pri) || !isValidIpv4(sec)) {
      setDnsError(t('dns_invalid'));
      return;
    }
    setDnsError('');
    await onApplyDns(pri, sec);
  };

  const renderDslCards = () => {
    if (dslError) {
      return (
        <NeoCard bg={COLORS.WHITE}>
          <p className="text-[13px] text-[#c81e45] font-semibold">{dslError}</p>
        </NeoCard>
      );
    }
    if (!dsl) {
      if (!supportsDsl) {
        return (
          <NeoCard bg={COLORS.YELLOW}>
            <div className="flex flex-col gap-2.5">
              <p className="text-[13px] text-[#14213d]">{t('line_unsupported')}</p>
              {safeHttpUrl(routerUrl) && (
                <a
                  href={safeHttpUrl(routerUrl)!}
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
        );
      }
      return null;
    }

    const downCurr = (dsl.downstream_curr_rate / 1000).toFixed(1);
    const upCurr = (dsl.upstream_curr_rate / 1000).toFixed(1);
    const downMax = (dsl.downstream_max_rate / 1000).toFixed(1);
    const upMax = (dsl.upstream_max_rate / 1000).toFixed(1);
    const snrD = dsl.downstream_noise_margin;
    const snrU = dsl.upstream_noise_margin;
    const attD = dsl.downstream_attenuation;
    const attU = dsl.upstream_attenuation;
    const totalMins = Math.floor(dsl.uptime / 60);
    const hrs = Math.floor(totalMins / 60);
    const mins = totalMins % 60;

    let diagMsg = t('diag_bad');
    let diagBg: string = COLORS.CORAL;
    let DiagIcon = AlertTriangle;
    if (snrD >= 10 && attD <= 25) {
      diagMsg = t('diag_excellent');
      diagBg = COLORS.MINT;
      DiagIcon = Star;
    } else if (snrD >= 6 && attD <= 35) {
      diagMsg = t('diag_good');
      diagBg = COLORS.YELLOW;
      DiagIcon = CheckCircle2;
    }

    const title = t('line_status') + (dsl.modulation ? ` (${dsl.modulation})` : '');

    return (
      <>
        <NeoCard bg={COLORS.WHITE}>
          <div className="flex flex-col gap-2.5">
            <SectionTitle icon={<Cable size={18} />} text={title} bg={COLORS.YELLOW} />
            <div className="flex items-center gap-2 text-[13px] font-semibold text-[#14213d] tabular-nums">
              <ArrowDown size={19} color={COLORS.MINT} className="shrink-0" />
              <span>
                {t('down_speed')}
                {downCurr} {t('mbps')} ({t('max_lbl')}
                {downMax})
              </span>
            </div>
            <div className="flex items-center gap-2 text-[13px] font-semibold text-[#14213d] tabular-nums">
              <ArrowUp size={19} color={COLORS.SKY} className="shrink-0" />
              <span>
                {t('up_speed')}
                {upCurr} {t('mbps')} ({t('max_lbl')}
                {upMax})
              </span>
            </div>
            <hr className="border-t border-[#14213d]/12" />
            <div className="flex items-center gap-2 text-[12px] font-semibold text-[#14213d] tabular-nums">
              <Activity size={18} className="shrink-0" />
              <span>
                {t('snr_lbl')}↓ {snrD} dB | ↑ {snrU} dB
              </span>
            </div>
            <div className="flex items-center gap-2 text-[12px] font-semibold text-[#14213d] tabular-nums">
              <Gauge size={18} className="shrink-0" />
              <span>
                {t('att_lbl')}↓ {attD} dB | ↑ {attU} dB
              </span>
            </div>
            <div className="flex items-center gap-2 text-[12px] font-semibold text-[#4a5b73] tabular-nums">
              <Clock size={18} className="shrink-0" />
              <span>
                {t('uptime_lbl')}
                {hrs}h {mins}m
              </span>
            </div>
          </div>
        </NeoCard>

        <NeoCard bg={diagBg}>
          <div className="flex items-center gap-2.5 text-[14px] font-semibold text-[#14213d]">
            <DiagIcon size={20} className="shrink-0" />
            <span>{diagMsg}</span>
          </div>
        </NeoCard>
      </>
    );
  };

  const maxDayGb = usage ? Math.max(...usage.daily.map((d) => d.gb), 1) : 1;

  return (
    <div className="flex flex-col gap-3">
      {supportsIpv4 && (
        <NeoCard bg={COLORS.SKY}>
          <div className="flex flex-col gap-2">
            <SectionTitle icon={<Globe size={18} />} text={t('conn_info')} bg={COLORS.SKY} />
            <div className="flex items-center justify-between gap-2">
              <p className="text-[14px] font-semibold text-[#14213d] select-all flex-1 min-w-0 truncate tabular-nums">
                {t('wan_ip')}
                <span dir="ltr">{wan}</span>
              </p>
              <button
                type="button"
                aria-label={t('copy')}
                onClick={() => onCopy(wan)}
                title={t('copy')}
                className="p-2 rounded-lg hover:bg-black/10 cursor-pointer shrink-0"
              >
                <Copy size={18} color={COLORS.INK} />
              </button>
            </div>
            <p className="text-[13px] text-[#4a5b73] select-all tabular-nums">
              {t('dns_servers')}
              <span dir="ltr">{dns}</span>
            </p>
          </div>
        </NeoCard>
      )}

      {renderDslCards()}

      {supportsUsage && usage && (
        <NeoCard bg={COLORS.WHITE}>
          <div className="flex flex-col gap-3">
            <SectionTitle
              icon={<BarChart3 size={18} />}
              text={t('usage_title')}
              bg={COLORS.SKY}
            />
            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-[14px] bg-white/45 border border-white/80 p-3">
                <p className="text-[11px] font-semibold text-[#4a5b73]">{t('usage_today')}</p>
                <p className="text-[20px] font-bold text-[#14213d] tabular-nums mt-0.5">
                  {usage.todayGb.toFixed(1)}{' '}
                  <span className="text-[12px] font-semibold text-[#4a5b73]">
                    {t('gb_unit')}
                  </span>
                </p>
              </div>
              <div className="rounded-[14px] bg-white/45 border border-white/80 p-3">
                <p className="text-[11px] font-semibold text-[#4a5b73] truncate">
                  {t('usage_total', { date: usage.startDate.slice(5) })}
                </p>
                <p className="text-[20px] font-bold text-[#14213d] tabular-nums mt-0.5">
                  {usage.totalGb.toFixed(1)}{' '}
                  <span className="text-[12px] font-semibold text-[#4a5b73]">
                    {t('gb_unit')}
                  </span>
                </p>
                <p className="text-[10px] font-medium text-[#4a5b73] tabular-nums">
                  {t('usage_days', { n: usage.daysCount })}
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <label
                htmlFor="usage-start-date"
                className="text-[12px] font-bold text-[#14213d] px-0.5"
              >
                {t('usage_start_date')}
              </label>
              <input
                id="usage-start-date"
                type="date"
                value={usageStartDate}
                max={new Date().toISOString().slice(0, 10)}
                onChange={(e) => {
                  if (e.target.value) void onChangeUsageStartDate(e.target.value);
                }}
                className="neo-input w-full py-2.5 px-3.5 text-[13px] font-semibold tabular-nums"
              />
            </div>

            {usage.daily.length > 0 && (
              <div className="flex flex-col gap-2 pt-1">
                <p className="text-[11px] font-bold text-[#4a5b73]">{t('usage_last_7')}</p>
                <div className="flex items-end justify-between gap-1.5 h-[88px] px-1 pt-2 border-b border-[#14213d]/10">
                  {usage.daily.map((day, i) => {
                    const pct = Math.max(8, Math.round((day.gb / maxDayGb) * 100));
                    const isToday = i === usage.daily.length - 1;
                    return (
                      <div
                        key={day.date}
                        title={`${day.date}: ${day.gb.toFixed(1)} ${t('gb_unit')}`}
                        className="flex-1 flex flex-col items-center justify-end h-full gap-1 min-w-0"
                      >
                        <span className="text-[9px] font-semibold text-[#4a5b73] tabular-nums leading-none">
                          {day.gb.toFixed(0)}
                        </span>
                        <div
                          className={`w-full rounded-t-[8px] transition-all ${
                            isToday ? 'bg-[#0a58b8]/80' : 'bg-[#0a58b8]/32'
                          }`}
                          style={{ height: `${pct}%` }}
                        />
                      </div>
                    );
                  })}
                </div>
                <div className="flex items-center justify-between gap-1.5 px-1">
                  {usage.daily.map((day) => (
                    <span
                      key={day.date}
                      dir="ltr"
                      className="flex-1 text-center text-[9px] text-[#4a5b73] tabular-nums truncate"
                    >
                      {day.date}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        </NeoCard>
      )}

      <NeoCard bg={COLORS.WHITE}>
        <div className="flex flex-col gap-2.5">
          <SectionTitle icon={<Shield size={18} />} text={t('dns_title')} bg={COLORS.MINT} />
          <p className="text-[12px] text-[#4a5b73]">{t('dns_help')}</p>
          {DNS_PRESETS.map((preset) => {
            const active =
              curPri === preset.primary && curSec === preset.secondary;
            return (
              <NeoCard
                key={preset.primary}
                bg={preset.bg}
                padding="p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex-1 min-w-0">
                    <p className="text-[14px] font-bold text-[#14213d] truncate">
                      {preset.name}
                    </p>
                    <p className="text-[11px] font-medium text-[#4a5b73] truncate">
                      {[
                        preset.tagKey ? t(preset.tagKey) : null,
                        active ? t('dns_active') : null,
                      ]
                        .filter(Boolean)
                        .join(' · ') || 'DNS'}
                    </p>
                    <p className="text-[12px] text-[#14213d]/85 tabular-nums mt-0.5" dir="ltr">
                      {preset.primary} / {preset.secondary}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {supportsDns && (
                      <button
                        type="button"
                        disabled={busy || active}
                        onClick={() => void onApplyDns(preset.primary, preset.secondary)}
                        style={{ backgroundColor: active ? COLORS.MINT : COLORS.WHITE }}
                        className="neo-btn !min-h-[36px] px-3 py-1.5 text-[12px] font-bold cursor-pointer disabled:opacity-70"
                      >
                        {active ? t('dns_active') : t('dns_apply')}
                      </button>
                    )}
                    <button
                      type="button"
                      aria-label={t('copy')}
                      title={t('copy')}
                      onClick={() => onCopy(preset.primary, preset.name)}
                      className="p-2 rounded-[10px] hover:bg-black/10 cursor-pointer shrink-0"
                    >
                      <Copy size={17} color={COLORS.INK} />
                    </button>
                  </div>
                </div>
              </NeoCard>
            );
          })}

          {supportsDns && (
            <div className="flex flex-col gap-2.5 border-t border-[#14213d]/10 pt-3 mt-1">
              <p className="text-[13px] font-bold text-[#14213d]">{t('dns_custom_title')}</p>
              <div className="grid grid-cols-2 gap-2">
                <NeoField
                  label={t('dns_primary')}
                  value={customPrimary}
                  onChange={(v) => {
                    setCustomPrimary(v);
                    setDnsError('');
                  }}
                />
                <NeoField
                  label={t('dns_secondary')}
                  value={customSecondary}
                  onChange={(v) => {
                    setCustomSecondary(v);
                    setDnsError('');
                  }}
                />
              </div>
              {dnsError && (
                <p className="text-[12px] font-bold text-[#c81e45]">{dnsError}</p>
              )}
              <NeoButton
                bg={COLORS.MINT}
                icon={<CheckCircle2 size={17} />}
                disabled={busy}
                onClick={() => void handleApplyCustomDns()}
                fullWidth
              >
                {t('dns_apply')}
              </NeoButton>
            </div>
          )}
        </div>
      </NeoCard>

      <NeoButton
        bg={COLORS.MINT}
        icon={<RefreshCw size={18} />}
        onClick={onRefresh}
        fullWidth
      >
        {t('refresh_line')}
      </NeoButton>
    </div>
  );
}
