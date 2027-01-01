import React from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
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
import { COLORS, NeoButton, NeoCard, SectionTitle } from './NeoUI';
import { safeHttpUrl, type UnifiedDsl, type UnifiedIPv4 } from '../routerDrivers';
import type { TranslationKey } from '../strings';

const DNS_PRESETS = [
  { name: 'Google', addr: '8.8.8.8', bg: COLORS.WHITE, isKey: false },
  { name: 'Cloudflare', addr: '1.1.1.1', bg: COLORS.WHITE, isKey: false },
  { name: 'dns_family', addr: '1.1.1.3', bg: COLORS.YELLOW, isKey: true },
] as const;

interface LineTabProps {
  ipv4: UnifiedIPv4 | null;
  dsl: UnifiedDsl | null;
  dslError: string | null;
  supportsIpv4: boolean;
  supportsDsl: boolean;
  routerUrl: string;
  t: (key: TranslationKey, params?: Record<string, string | number>) => string;
  onCopy: (value: string, label?: string) => void;
  onRefresh: () => void;
}

export function LineTab({
  ipv4,
  dsl,
  dslError,
  supportsIpv4,
  supportsDsl,
  routerUrl,
  t,
  onCopy,
  onRefresh,
}: LineTabProps) {
  const wan = ipv4?.wan_ipv4_ipaddr || '-';
  const dns = `${ipv4?.wan_ipv4_pridns || '-'} / ${ipv4?.wan_ipv4_snddns || '-'}`;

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
            <div className="flex items-center gap-2 text-[13px] font-semibold text-[#14213d]">
              <ArrowDown size={19} color={COLORS.MINT} className="shrink-0" />
              <span>
                {t('down_speed')}
                {downCurr} {t('mbps')} ({t('max_lbl')}
                {downMax})
              </span>
            </div>
            <div className="flex items-center gap-2 text-[13px] font-semibold text-[#14213d]">
              <ArrowUp size={19} color={COLORS.SKY} className="shrink-0" />
              <span>
                {t('up_speed')}
                {upCurr} {t('mbps')} ({t('max_lbl')}
                {upMax})
              </span>
            </div>
            <hr className="border-t border-[#14213d]/12" />
            <div className="flex items-center gap-2 text-[12px] font-semibold text-[#14213d]">
              <Activity size={18} className="shrink-0" />
              <span>
                {t('snr_lbl')}↓ {snrD} dB | ↑ {snrU} dB
              </span>
            </div>
            <div className="flex items-center gap-2 text-[12px] font-semibold text-[#14213d]">
              <Gauge size={18} className="shrink-0" />
              <span>
                {t('att_lbl')}↓ {attD} dB | ↑ {attU} dB
              </span>
            </div>
            <div className="flex items-center gap-2 text-[12px] font-semibold text-[#4a5b73]">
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

  return (
    <div className="flex flex-col gap-3">
      {supportsIpv4 && (
        <NeoCard bg={COLORS.SKY}>
          <div className="flex flex-col gap-2">
            <SectionTitle icon={<Globe size={18} />} text={t('conn_info')} bg={COLORS.SKY} />
            <div className="flex items-center justify-between gap-2">
              <p className="text-[14px] font-semibold text-[#14213d] select-all flex-1 min-w-0 truncate">
                {t('wan_ip')}
                <span dir="ltr">{wan}</span>
              </p>
              <button
                type="button"
                onClick={() => onCopy(wan)}
                title={t('copy')}
                className="p-2 rounded-lg hover:bg-black/10 cursor-pointer shrink-0"
              >
                <Copy size={18} color={COLORS.INK} />
              </button>
            </div>
            <p className="text-[13px] text-[#4a5b73] select-all">
              {t('dns_servers')}
              <span dir="ltr">{dns}</span>
            </p>
          </div>
        </NeoCard>
      )}

      {renderDslCards()}

      <NeoCard bg={COLORS.WHITE}>
        <div className="flex flex-col gap-2.5">
          <SectionTitle icon={<Shield size={18} />} text={t('dns_title')} bg={COLORS.MINT} />
          <p className="text-[12px] text-[#4a5b73]">{t('dns_help')}</p>
          {DNS_PRESETS.map((preset) => (
            <NeoCard
              key={preset.addr}
              bg={preset.bg}
              padding="p-2.5"
              onClick={() => onCopy(preset.addr)}
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-[14px] font-bold text-[#14213d]">
                    {preset.isKey ? t(preset.name as TranslationKey) : preset.name}
                  </p>
                  <p className="text-[13px] text-[#4a5b73]" dir="ltr">
                    {preset.addr}
                  </p>
                </div>
                <Copy size={19} color={COLORS.INK} />
              </div>
            </NeoCard>
          ))}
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
