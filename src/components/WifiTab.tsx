import React, { useEffect, useRef, useState } from 'react';
import { Copy, QrCode, Wifi } from 'lucide-react';
import {
  COLORS,
  NeoButton,
  NeoCard,
  NeoField,
  NeoSwitch,
  SectionTitle,
} from './NeoUI';
import type { UnifiedStatus, WifiBand } from '../routerDrivers';
import { generateWifiQrDataUrl } from '../qr';
import type { TranslationKey } from '../strings';

interface WifiTabProps {
  status: UnifiedStatus | null;
  supportsWifi: boolean;
  busy: boolean;
  t: (key: TranslationKey, params?: Record<string, string | number>) => string;
  onToggleWifi: (band: WifiBand, next: boolean) => void;
  onCopy: (value: string, label?: string) => void;
  onError: (msg: string) => void;
}

export function WifiTab({
  status,
  supportsWifi,
  busy,
  t,
  onToggleWifi,
  onCopy,
  onError,
}: WifiTabProps) {
  const [band, setBand] = useState<WifiBand>('2g');
  const [ssid, setSsid] = useState('');
  const [ssidError, setSsidError] = useState('');
  const [password, setPassword] = useState('');
  const [hidden, setHidden] = useState(false);
  const [qrResult, setQrResult] = useState<{
    dataUrl: string;
    ssid: string;
  } | null>(null);

  const generation = useRef(0);
  const invalidate = () => {
    generation.current++;
    setQrResult(null);
  };
  const clearWifi = () => {
    invalidate();
    setSsid('');
    setPassword('');
    setHidden(false);
    setSsidError('');
  };
  useEffect(() => {
    const hide = () => { if (document.hidden) clearWifi(); };
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('pagehide', clearWifi);
    return () => {
      generation.current++;
      document.removeEventListener('visibilitychange', hide);
      window.removeEventListener('pagehide', clearWifi);
    };
  }, []);
  useEffect(() => {
    if (!qrResult) return;
    const timer = window.setTimeout(clearWifi, 60_000);
    return () => window.clearTimeout(timer);
  }, [qrResult]);

  const handleBandChange = (nextBand: WifiBand) => {
    if (nextBand === band) return;
    setBand(nextBand);
    clearWifi();
  };

  const handleGenerate = async () => {
    if (!ssid.trim()) {
      setSsidError(t('ssid_required'));
      return;
    }
    setSsidError('');
    const token = ++generation.current;
    try {
      const dataUrl = await generateWifiQrDataUrl(ssid, password, hidden);
      if (token === generation.current) setQrResult({ dataUrl, ssid });
    } catch {
      if (token === generation.current) onError(t('err_other'));
    }
  };

  return (
    <div className="flex flex-col gap-3">
      {supportsWifi && status ? (
        <NeoCard bg={COLORS.YELLOW}>
          <div className="flex flex-col gap-2.5">
            <SectionTitle icon={<Wifi size={18} />} text={t('wifi_toggle_title')} bg={COLORS.MINT} />
            <div className="flex items-center justify-between gap-3 py-1">
              <span className="text-[14px] font-semibold text-[#14213d] flex-1">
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
              <span className="text-[14px] font-semibold text-[#14213d] flex-1">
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
      ) : (
        <NeoCard bg={COLORS.YELLOW}>
          <p className="text-[13px] text-[#14213d] leading-relaxed">{t('wifi_unsupported')}</p>
        </NeoCard>
      )}

      <NeoCard bg={COLORS.WHITE}>
        <div className="flex flex-col gap-3">
          <SectionTitle icon={<QrCode size={18} />} text={t('qr_title')} bg={COLORS.SKY} />
          <p className="text-[12px] text-[#4a5b73]">{t('qr_help')}</p>

          <div className="glass-segmented grid grid-cols-2 rounded-[16px] p-1 gap-1">
            {(['2g', '5g'] as WifiBand[]).map((b) => {
              const active = band === b;
              return (
                <button
                  key={b}
                  type="button"
                  onClick={() => handleBandChange(b)}
                  className={`py-2 rounded-[12px] text-[13px] font-bold cursor-pointer transition-all ${
                    active
                      ? 'bg-white/85 text-[#14213d] shadow-[0_4px_12px_-4px_rgba(20,40,74,0.2)]'
                      : 'text-[#4a5b73] hover:text-[#14213d]'
                  }`}
                >
                  {b === '2g' ? '2.4GHz' : '5GHz'}
                </button>
              );
            })}
          </div>

          <NeoField
            label={t('ssid_label')}
            value={ssid}
            onChange={(v) => {
              setSsid(v);
              setSsidError('');
              invalidate();
            }}
            error={ssidError}
          />

          <NeoField
            label={t('wifi_password')}
            value={password}
            onChange={(v) => {
              setPassword(v);
              invalidate();
            }}
            type="password"
            showLabel={t('show_password')}
            hideLabel={t('hide_password')}
          />

          <div className="flex items-center justify-between gap-3 py-0.5">
            <span className="text-[14px] font-semibold text-[#14213d] flex-1">
              {t('hidden_network')}
            </span>
            <NeoSwitch
              label={t('hidden_network')}
              checked={hidden}
              activeColor="rgba(235, 72, 108, 0.85)"
              onChange={(next) => {
                setHidden(next);
                invalidate();
              }}
            />
          </div>

          <NeoButton
            bg={COLORS.MINT}
            icon={<QrCode size={18} />}
            onClick={() => void handleGenerate()}
            fullWidth
          >
            {t('gen_qr')}
          </NeoButton>

          {qrResult && (
            <div className="flex flex-col items-center gap-2.5 pt-2">
              <p className="text-[13px] font-bold text-[#14213d] text-center">
                {t('scan_qr')}
              </p>
              <div className="bg-white/95 p-3 rounded-[20px] border border-white/90 shadow-[0_12px_28px_-12px_rgba(20,40,74,0.22)]">
                <img
                  src={qrResult.dataUrl}
                  alt={qrResult.ssid}
                  className="w-[230px] h-[230px] object-contain block rounded-[10px]"
                />
              </div>
              <p className="text-[13px] text-[#4a5b73] font-medium">{qrResult.ssid}</p>
              {password && (
                <NeoButton
                  bg={COLORS.WHITE}
                  icon={<Copy size={18} />}
                  onClick={() => onCopy(password, t('wifi_password'))}
                >
                  {t('copy_password')}
                </NeoButton>
              )}
            </div>
          )}

          {(ssid || password || qrResult) && (
            <NeoButton bg={COLORS.WHITE} onClick={clearWifi}>{t('clear_wifi')}</NeoButton>
          )}
          <p className="text-[12px] text-[#4a5b73]">{t('qr_privacy')}</p>
        </div>
      </NeoCard>
    </div>
  );
}
