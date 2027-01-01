import React, { useEffect, useState } from 'react';
import { CheckCircle2, Copy, Edit3, QrCode, Signal, Wifi } from 'lucide-react';
import {
  COLORS,
  NeoButton,
  NeoCard,
  NeoField,
  NeoSwitch,
  SectionTitle,
} from './NeoUI';
import type { WifiPowerLevel } from '../storage';
import type { UnifiedStatus, WifiBand, WifiConfigMap } from '../routerDrivers';
import { generateWifiQrDataUrl } from '../qr';
import type { TranslationKey } from '../strings';

interface WifiTabProps {
  status: UnifiedStatus | null;
  has5g: boolean;
  supportsWifi: boolean;
  supportsWifiConfig: boolean;
  supportsWifiPower: boolean;
  wifiConfig: WifiConfigMap | null;
  wifiPower: WifiPowerLevel;
  savedSsids: { '2g'?: string; '5g'?: string };
  busy: boolean;
  t: (key: TranslationKey, params?: Record<string, string | number>) => string;
  onToggleWifi: (band: WifiBand, next: boolean) => void;
  onSetWifiPower: (level: WifiPowerLevel) => Promise<void>;
  onApplyWifiConfig: (
    band: WifiBand,
    cfg: { ssid: string; password?: string; hidden: boolean },
  ) => Promise<void>;
  onSaveSsid: (band: WifiBand, ssid: string) => void;
  onCopy: (value: string, label?: string) => void;
  onError: (msg: string) => void;
}

const POWER_LEVELS: readonly WifiPowerLevel[] = ['low', 'medium', 'high'];

export function WifiTab({
  status,
  has5g,
  supportsWifi,
  supportsWifiConfig,
  supportsWifiPower,
  wifiConfig,
  wifiPower,
  savedSsids,
  busy,
  t,
  onToggleWifi,
  onSetWifiPower,
  onApplyWifiConfig,
  onSaveSsid,
  onCopy,
  onError,
}: WifiTabProps) {
  // Editor state
  const [editBand, setEditBand] = useState<WifiBand>('2g');
  const [editSsid, setEditSsid] = useState(wifiConfig?.['2g']?.ssid ?? savedSsids['2g'] ?? '');
  const [editPassword, setEditPassword] = useState('');
  const [editHidden, setEditHidden] = useState(wifiConfig?.['2g']?.hidden ?? false);
  const [editSsidError, setEditSsidError] = useState('');
  const [editPassError, setEditPassError] = useState('');

  // QR generator state
  const [band, setBand] = useState<WifiBand>('2g');
  const [ssid, setSsid] = useState(savedSsids['2g'] ?? wifiConfig?.['2g']?.ssid ?? '');
  const [ssidError, setSsidError] = useState('');
  const [password, setPassword] = useState('');
  const [hidden, setHidden] = useState(false);
  const [qrResult, setQrResult] = useState<{
    dataUrl: string;
    ssid: string;
    password: string;
  } | null>(null);

  useEffect(() => {
    if (!has5g && editBand === '5g') setEditBand('2g');
    if (!has5g && band === '5g') setBand('2g');
  }, [has5g, editBand, band]);

  useEffect(() => {
    if (!wifiConfig) return;
    setEditSsid(wifiConfig[editBand]?.ssid || savedSsids[editBand] || '');
    setEditHidden(wifiConfig[editBand]?.hidden ?? false);
    if (wifiConfig[band]?.ssid) {
      setSsid(wifiConfig[band].ssid);
      setHidden(wifiConfig[band].hidden);
    }
  }, [wifiConfig, editBand, band, savedSsids]);

  const handleEditBandChange = (nextBand: WifiBand) => {
    setEditBand(nextBand);
    setEditSsid(wifiConfig?.[nextBand]?.ssid ?? savedSsids[nextBand] ?? '');
    setEditHidden(wifiConfig?.[nextBand]?.hidden ?? false);
    setEditPassword('');
    setEditSsidError('');
    setEditPassError('');
  };

  const handleApplyConfig = async () => {
    const trimmed = editSsid.trim();
    if (!trimmed) {
      setEditSsidError(t('ssid_required'));
      return;
    }
    if (editPassword && editPassword.length < 8) {
      setEditPassError(t('wifi_pass_short'));
      return;
    }
    setEditSsidError('');
    setEditPassError('');
    await onApplyWifiConfig(editBand, {
      ssid: trimmed,
      password: editPassword || undefined,
      hidden: editHidden,
    });
    setEditPassword('');
    if (band === editBand) {
      setSsid(trimmed);
      setHidden(editHidden);
      setQrResult(null);
    }
  };

  const handleBandChange = (nextBand: WifiBand) => {
    setBand(nextBand);
    setSsid(wifiConfig?.[nextBand]?.ssid || savedSsids[nextBand] || '');
    setHidden(wifiConfig?.[nextBand]?.hidden ?? false);
    setPassword('');
    setSsidError('');
    setQrResult(null);
  };

  const handleGenerate = async () => {
    const trimmed = ssid.trim();
    if (!trimmed) {
      setSsidError(t('ssid_required'));
      return;
    }
    setSsidError('');
    try {
      const dataUrl = await generateWifiQrDataUrl(trimmed, password, hidden);
      onSaveSsid(band, trimmed);
      setQrResult({ dataUrl, ssid: trimmed, password });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      onError(`${t('err_other')}\n${msg}`);
    }
  };

  const renderBandToggle = (selected: WifiBand, onSelect: (b: WifiBand) => void) => (
    <div className="glass-segmented grid grid-cols-2 rounded-[16px] p-1 gap-1">
      {(['2g', '5g'] as WifiBand[]).map((b) => {
        const active = selected === b;
        return (
          <button
            key={b}
            type="button"
            onClick={() => onSelect(b)}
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
  );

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
                checked={status.wifi_2g_enable}
                disabled={busy}
                onChange={(next) => onToggleWifi('2g', next)}
              />
            </div>
            {has5g && (
              <div className="flex items-center justify-between gap-3 py-1">
                <span className="text-[14px] font-semibold text-[#14213d] flex-1">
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
        </NeoCard>
      ) : (
        <NeoCard bg={COLORS.YELLOW}>
          <p className="text-[13px] text-[#14213d] leading-relaxed">{t('wifi_unsupported')}</p>
        </NeoCard>
      )}

      {supportsWifiPower && (
        <NeoCard bg={COLORS.WHITE}>
          <div className="flex flex-col gap-2.5">
            <SectionTitle
              icon={<Signal size={18} />}
              text={t('wifi_power_title')}
              bg={COLORS.SKY}
            />
            <div className="glass-segmented grid grid-cols-3 rounded-[16px] p-1 gap-1">
              {POWER_LEVELS.map((lvl) => {
                const active = wifiPower === lvl;
                return (
                  <button
                    key={lvl}
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      if (!active) void onSetWifiPower(lvl);
                    }}
                    className={`py-2 px-2 rounded-[12px] text-[13px] font-bold cursor-pointer transition-all disabled:opacity-60 ${
                      active
                        ? 'bg-white/88 text-[#14213d] shadow-[0_4px_12px_-4px_rgba(20,40,74,0.2)]'
                        : 'text-[#4a5b73] hover:text-[#14213d]'
                    }`}
                  >
                    {t(`wifi_power_${lvl}` as TranslationKey)}
                  </button>
                );
              })}
            </div>
          </div>
        </NeoCard>
      )}

      {supportsWifiConfig && (
        <NeoCard bg={COLORS.WHITE}>
          <div className="flex flex-col gap-3">
            <SectionTitle
              icon={<Edit3 size={18} />}
              text={t('wifi_edit_title')}
              bg={COLORS.PURPLE}
            />
            {has5g && renderBandToggle(editBand, handleEditBandChange)}

            <NeoField
              label={t('ssid_label')}
              value={editSsid}
              onChange={(v) => {
                setEditSsid(v);
                setEditSsidError('');
              }}
              error={editSsidError}
            />

            <div className="flex flex-col gap-1">
              <NeoField
                label={t('wifi_password')}
                value={editPassword}
                onChange={(v) => {
                  setEditPassword(v);
                  setEditPassError('');
                }}
                type="password"
                showLabel={t('show_password')}
                hideLabel={t('hide_password')}
                error={editPassError}
              />
              <p className="text-[11px] text-[#4a5b73] px-0.5 leading-relaxed">
                {t('wifi_pass_optional_hint')}
              </p>
            </div>

            <div className="flex items-center justify-between gap-3 py-0.5">
              <span className="text-[14px] font-semibold text-[#14213d] flex-1">
                {t('hidden_network')}
              </span>
              <NeoSwitch
                checked={editHidden}
                activeColor="rgba(235, 72, 108, 0.85)"
                disabled={busy}
                onChange={setEditHidden}
              />
            </div>

            <NeoButton
              bg={COLORS.MINT}
              icon={<CheckCircle2 size={18} />}
              disabled={busy}
              onClick={() => void handleApplyConfig()}
              fullWidth
            >
              {t('wifi_apply_btn')}
            </NeoButton>
          </div>
        </NeoCard>
      )}

      <NeoCard bg={COLORS.WHITE}>
        <div className="flex flex-col gap-3">
          <SectionTitle icon={<QrCode size={18} />} text={t('qr_title')} bg={COLORS.SKY} />
          <p className="text-[12px] text-[#4a5b73]">{t('qr_help')}</p>

          {has5g && renderBandToggle(band, handleBandChange)}

          <NeoField
            label={t('ssid_label')}
            value={ssid}
            onChange={(v) => {
              setSsid(v);
              setSsidError('');
              setQrResult(null);
            }}
            error={ssidError}
          />

          <NeoField
            label={t('wifi_password')}
            value={password}
            onChange={(v) => {
              setPassword(v);
              setQrResult(null);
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
              checked={hidden}
              activeColor="rgba(235, 72, 108, 0.85)"
              onChange={(next) => {
                setHidden(next);
                setQrResult(null);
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
              {qrResult.password && (
                <NeoButton
                  bg={COLORS.WHITE}
                  icon={<Copy size={18} />}
                  onClick={() => onCopy(qrResult.password, t('wifi_password'))}
                >
                  {t('copy_password')}
                </NeoButton>
              )}
            </div>
          )}

          <p className="text-[11px] text-[#4a5b73]">{t('qr_privacy')}</p>
        </div>
      </NeoCard>
    </div>
  );
}
