import React, { useEffect, useMemo, useState } from 'react';
import {
  Ban,
  CheckCircle2,
  Gauge,
  LockOpen,
  Minus,
  Plus,
  Search,
  SlidersHorizontal,
  Smartphone,
  Users,
  X,
} from 'lucide-react';
import {
  BottomSheet,
  COLORS,
  IconBadge,
  NeoButton,
  NeoCard,
  Pill,
  SectionTitle,
} from './NeoUI';
import { DeviceAvatar } from './DeviceAvatar';
import {
  MAX_MAX_CLIENTS,
  MIN_MAX_CLIENTS,
  type DeviceRecord,
  type PriorityLevel,
} from '../storage';
import { fmtRate, type TrafficSample } from '../routerDrivers';
import type { TranslationKey } from '../strings';

const SPEED_PRESETS = [5, 6, 10, 20, 30] as const;

type DeviceFilter = 'all' | 'online' | 'blocked';

interface DevicesTabProps {
  devices: Record<string, DeviceRecord>;
  traffic: Record<string, TrafficSample>;
  trafficOk: boolean;
  globalSpeed: number;
  maxClients: number;
  myIp: string;
  hasCaps: boolean;
  supportsSpeed: boolean;
  supportsMaxClients: boolean;
  supportsBlock: boolean;
  supportsPriority: boolean;
  busy?: boolean;
  t: (key: TranslationKey, params?: Record<string, string | number>) => string;
  onSetPriority: (mac: string, level: PriorityLevel) => Promise<void>;
  onRequestBlock: (mac: string, block: boolean, isMe: boolean, name: string) => void;
  onRenameDevice: (mac: string, customName: string) => void;
  onSaveGlobalSpeed: (val: number) => Promise<void>;
  onSaveMaxClients: (count: number) => Promise<void>;
}

export function DevicesTab({
  devices,
  traffic,
  trafficOk,
  globalSpeed,
  maxClients,
  myIp,
  hasCaps,
  supportsSpeed,
  supportsMaxClients,
  supportsBlock,
  supportsPriority,
  busy = false,
  t,
  onSetPriority,
  onRequestBlock,
  onRenameDevice,
  onSaveGlobalSpeed,
  onSaveMaxClients,
}: DevicesTabProps) {
  const [filter, setFilter] = useState<DeviceFilter>('all');
  const [query, setQuery] = useState('');
  const [selectedMac, setSelectedMac] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const [speedOpen, setSpeedOpen] = useState(false);
  const [draftSpeed, setDraftSpeed] = useState(String(globalSpeed));
  const [speedError, setSpeedError] = useState('');
  const [draftMax, setDraftMax] = useState(maxClients);

  useEffect(() => {
    setDraftMax(maxClients);
  }, [maxClients]);

  const allList = useMemo(() => Object.values(devices), [devices]);

  const counts = useMemo(
    () => ({
      all: allList.length,
      online: allList.filter((d) => d.online).length,
      blocked: allList.filter((d) => d.blocked).length,
    }),
    [allList],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allList
      .filter((d) => {
        if (filter === 'online' && !d.online) return false;
        if (filter === 'blocked' && !d.blocked) return false;
        if (q && !`${d.custom_name ?? ''} ${d.name} ${d.ip} ${d.mac}`.toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => {
        if (a.online !== b.online) return a.online ? -1 : 1;
        const an = (a.custom_name || a.name || '~').toLowerCase();
        const bn = (b.custom_name || b.name || '~').toLowerCase();
        return an.localeCompare(bn);
      });
  }, [allList, filter, query]);

  const selectedDevice = selectedMac ? devices[selectedMac] : null;
  const clickable = true;

  useEffect(() => {
    if (selectedDevice) {
      setDraftName(selectedDevice.custom_name ?? '');
    }
  }, [selectedDevice]);

  const openSpeedSheet = () => {
    setDraftSpeed(String(globalSpeed));
    setSpeedError('');
    setSpeedOpen(true);
  };

  const handleSaveSpeed = async () => {
    const val = Number.parseInt(draftSpeed, 10);
    if (!Number.isFinite(val) || val < 1 || val > 1000) {
      setSpeedError(t('invalid_number'));
      return;
    }
    setSpeedOpen(false);
    await onSaveGlobalSpeed(val);
  };

  const draftNumeric = Number.parseInt(draftSpeed, 10);
  const sliderVal =
    Number.isFinite(draftNumeric) ? Math.min(Math.max(draftNumeric, 1), 100) : Math.min(Math.max(globalSpeed, 1), 100);

  return (
    <div className="flex flex-col gap-2.5">
      {supportsSpeed && (
        <NeoCard bg={COLORS.YELLOW} padding="px-3.5 py-2.5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex flex-col gap-0.5 flex-1 min-w-0">
              <p className="text-[14px] font-bold text-[#14213d]">{t('global_speed_title')}</p>
              <p className="text-[24px] font-bold text-[#14213d] leading-tight tabular-nums">
                {globalSpeed} {t('mbps')}
              </p>
            </div>
            <NeoButton
              bg={COLORS.WHITE}
              icon={<SlidersHorizontal size={18} />}
              onClick={openSpeedSheet}
            >
              {t('edit')}
            </NeoButton>
          </div>
        </NeoCard>
      )}

      {supportsMaxClients && (
        <NeoCard bg={COLORS.WHITE}>
          <div className="flex flex-col gap-2.5">
            <SectionTitle
              icon={<Users size={18} />}
              text={t('max_clients_title')}
              bg={COLORS.SKY}
            />
            <p className="text-[12px] text-[#4a5b73] leading-relaxed">{t('max_clients_desc')}</p>
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                aria-label="-1"
                disabled={draftMax <= MIN_MAX_CLIENTS}
                onClick={() => setDraftMax((n) => Math.max(MIN_MAX_CLIENTS, n - 1))}
                className="neo-btn p-2.5 bg-white/65 disabled:opacity-40 cursor-pointer"
              >
                <Minus size={18} />
              </button>
              <div className="flex-1 text-center">
                <p className="text-[22px] font-bold text-[#14213d] tabular-nums leading-none">
                  {draftMax}
                </p>
                <p className="text-[11px] font-medium text-[#4a5b73] tabular-nums mt-1">
                  {counts.online} / {draftMax} {t('online')}
                </p>
              </div>
              <button
                type="button"
                aria-label="+1"
                disabled={draftMax >= MAX_MAX_CLIENTS}
                onClick={() => setDraftMax((n) => Math.min(MAX_MAX_CLIENTS, n + 1))}
                className="neo-btn p-2.5 bg-white/65 disabled:opacity-40 cursor-pointer"
              >
                <Plus size={18} />
              </button>
            </div>
            <input
              type="range"
              min={MIN_MAX_CLIENTS}
              max={MAX_MAX_CLIENTS}
              step={1}
              value={draftMax}
              onChange={(e) => setDraftMax(Number(e.target.value))}
              className="w-full accent-[#0a58b8] cursor-pointer h-2"
            />
            <NeoButton
              bg={COLORS.MINT}
              icon={<CheckCircle2 size={17} />}
              disabled={busy || draftMax === maxClients}
              onClick={() => void onSaveMaxClients(draftMax)}
              fullWidth
            >
              {t('save_apply')}
            </NeoButton>
          </div>
        </NeoCard>
      )}

      <div className="relative flex items-center">
        <Search
          size={18}
          className="absolute start-3.5 text-[#4a5b73] pointer-events-none"
        />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('search_hint')}
          className="neo-input w-full py-3 ps-10 pe-3.5"
        />
      </div>

      <div className="flex flex-wrap gap-2">
        {(['all', 'online', 'blocked'] as DeviceFilter[]).map((key) => {
          if (key === 'blocked' && !supportsBlock) return null;
          const active = filter === key;
          const labelKey = `filter_${key}` as TranslationKey;
          return (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              style={{ backgroundColor: active ? COLORS.YELLOW : COLORS.WHITE }}
              className="neo-btn !min-h-[40px] px-3.5 py-1.5 text-[13px] font-bold cursor-pointer"
            >
              {t(labelKey)} ({counts[key]})
            </button>
          );
        })}
      </div>

      {filtered.length === 0 ? (
        <NeoCard bg={COLORS.WHITE}>
          <p className="text-[13px] text-[#4a5b73]">
            {query.trim() || filter !== 'all'
              ? t('no_match')
              : hasCaps
              ? t('no_devices')
              : t('no_devices_universal')}
          </p>
        </NeoCard>
      ) : (
        <div className="flex flex-col gap-2">
          {filtered.map((d) => {
            const isMe = Boolean(myIp) && d.ip === myIp;
            const friendly = d.custom_name || d.name || t('unknown_dev');
            const displayName = `${friendly}${isMe ? ` (${t('this_device')})` : ''}`;
            const sample = traffic[d.mac];
            return (
              <NeoCard
                key={d.mac}
                bg={d.online ? COLORS.WHITE : COLORS.GRAY}
                padding="p-2.5"
                onClick={clickable ? () => setSelectedMac(d.mac) : undefined}
              >
                <div className="flex items-center gap-2.5">
                  <DeviceAvatar
                    customName={d.custom_name}
                    hostname={d.name}
                    online={d.online}
                    blocked={d.blocked}
                    size="md"
                  />
                  <div className="flex-1 min-w-0 flex flex-col gap-0.5">
                    <p className="text-[13.5px] font-bold text-[#14213d] truncate leading-tight">
                      {displayName}
                    </p>
                    {trafficOk && d.online && !d.blocked && (
                      <p className="text-[11.5px] font-bold text-[#0a58b8]" dir="ltr">
                        {sample
                          ? `↓ ${fmtRate(sample.down)} | ↑ ${fmtRate(sample.up)}`
                          : '↓ … | ↑ …'}
                      </p>
                    )}
                    <p className="text-[11px] text-[#4a5b73] truncate leading-tight" dir="ltr">
                      {d.custom_name && d.name ? `${d.name} · ` : ''}{d.ip} · {d.mac}
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-1 shrink-0">
                    {d.blocked ? (
                      <Pill bg={COLORS.CORAL} color="#ffffff">
                        {t('blocked')}
                      </Pill>
                    ) : d.online ? (
                      <Pill bg={COLORS.MINT}>{t('online')}</Pill>
                    ) : (
                      <Pill bg={COLORS.GRAY}>{t('offline')}</Pill>
                    )}
                    {supportsPriority && (d.priority === 'low' || d.priority === 'high') && (
                      <Pill bg={d.priority === 'low' ? COLORS.YELLOW : COLORS.SKY}>
                        {t(`prio_${d.priority}` as TranslationKey)}
                      </Pill>
                    )}
                  </div>
                </div>
              </NeoCard>
            );
          })}
        </div>
      )}

      {/* Device Control Bottom Sheet */}
      <BottomSheet open={Boolean(selectedDevice)} onClose={() => setSelectedMac(null)}>
        {selectedDevice && (
          <>
            <div className="flex items-center gap-3">
              <DeviceAvatar
                customName={selectedDevice.custom_name}
                hostname={selectedDevice.name}
                online={selectedDevice.online}
                blocked={selectedDevice.blocked}
                size="lg"
              />
              <div className="flex-1 min-w-0">
                <h3 className="text-[18px] font-bold text-[#14213d] truncate">
                  {selectedDevice.custom_name || selectedDevice.name || t('unknown_dev')}
                </h3>
                <p className="text-[12px] text-[#4a5b73] whitespace-pre-line" dir="ltr">
                  {`${selectedDevice.custom_name && selectedDevice.name ? `${selectedDevice.name}\n` : ''}IP: ${selectedDevice.ip}\nMAC: ${selectedDevice.mac}`}
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-1.5 mt-1">
              <label className="text-[12px] font-bold text-[#14213d]">
                {t('custom_name_label')}
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  placeholder={t('custom_name_placeholder')}
                  className="neo-input flex-1 min-w-0 px-3 py-2 text-[13px]"
                  maxLength={40}
                />
                <NeoButton
                  bg={COLORS.MINT}
                  className="!min-h-[40px] px-3 text-[13px] shrink-0"
                  onClick={() => {
                    onRenameDevice(selectedDevice.mac, draftName);
                  }}
                >
                  {t('custom_name_save')}
                </NeoButton>
              </div>
              {selectedDevice.custom_name && (
                <button
                  type="button"
                  onClick={() => {
                    setDraftName('');
                    onRenameDevice(selectedDevice.mac, '');
                  }}
                  className="self-start text-[11px] font-bold text-[#c81e45] hover:underline cursor-pointer"
                >
                  {t('custom_name_clear')}
                </button>
              )}
            </div>

            {supportsPriority && (
              <div className="flex flex-col gap-2 mt-1">
                <p className="text-[14px] font-bold text-[#14213d]">{t('prio_title')}</p>
                <div className="glass-segmented grid grid-cols-3 rounded-[16px] p-1 gap-1">
                  {(['low', 'medium', 'high'] as PriorityLevel[]).map((lvl) => {
                    const active = selectedDevice.priority === lvl;
                    return (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => {
                          if (active) return;
                          const mac = selectedDevice.mac;
                          setSelectedMac(null);
                          void onSetPriority(mac, lvl);
                        }}
                        className={`py-2 px-2 rounded-[12px] text-[13px] font-bold cursor-pointer transition-all ${
                          active
                            ? 'bg-white/88 text-[#14213d] shadow-[0_4px_12px_-4px_rgba(20,40,74,0.2)]'
                            : 'text-[#4a5b73] hover:text-[#14213d]'
                        }`}
                      >
                        {t(`prio_${lvl}` as TranslationKey)}
                      </button>
                    );
                  })}
                </div>
                <p className="text-[12px] text-[#4a5b73]">{t('prio_help')}</p>
              </div>
            )}

            {supportsBlock && (
              <div className="mt-1">
                <NeoButton
                  fullWidth
                  bg={selectedDevice.blocked ? COLORS.SKY : COLORS.CORAL}
                  fg={selectedDevice.blocked ? COLORS.INK : '#ffffff'}
                  icon={selectedDevice.blocked ? <LockOpen size={18} /> : <Ban size={18} />}
                  onClick={() => {
                    const mac = selectedDevice.mac;
                    const name = selectedDevice.custom_name || selectedDevice.name || t('unknown_dev');
                    const isMe = Boolean(myIp) && selectedDevice.ip === myIp;
                    const wantBlock = !selectedDevice.blocked;
                    setSelectedMac(null);
                    onRequestBlock(mac, wantBlock, isMe, name);
                  }}
                >
                  {selectedDevice.blocked ? t('unblock') : t('block')}
                </NeoButton>
              </div>
            )}
          </>
        )}
      </BottomSheet>

      {/* Global Speed Limit Bottom Sheet */}
      <BottomSheet open={speedOpen} onClose={() => setSpeedOpen(false)}>
        <SectionTitle
          icon={<Gauge size={18} />}
          text={t('global_speed_title')}
          bg={COLORS.CORAL}
        />
        <p className="text-[22px] font-bold text-[#14213d] tabular-nums">
          {Number.isFinite(draftNumeric) ? draftNumeric : globalSpeed} {t('mbps')}
        </p>
        <div className="flex flex-col gap-1.5">
          <p className="text-[11px] font-bold text-[#4a5b73]">{t('speed_presets')}</p>
          <div className="grid grid-cols-5 gap-1.5">
            {SPEED_PRESETS.map((preset) => {
              const active = draftNumeric === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    setDraftSpeed(String(preset));
                    setSpeedError('');
                  }}
                  style={{ backgroundColor: active ? COLORS.SKY : COLORS.WHITE }}
                  className="neo-btn !min-h-[38px] px-1 py-1.5 text-[13px] font-bold tabular-nums cursor-pointer"
                >
                  {preset}
                </button>
              );
            })}
          </div>
        </div>
        <input
          type="range"
          min={1}
          max={100}
          step={1}
          value={sliderVal}
          onChange={(e) => {
            setDraftSpeed(e.target.value);
            setSpeedError('');
          }}
          className="w-full accent-[#06D6A0] cursor-pointer h-2"
        />
        <p className="text-[11px] text-[#4a5b73] -mt-1">{t('speed_slider_note')}</p>
        <div>
          <label className="block text-[12px] font-bold text-[#14213d] mb-1">
            {t('manual_speed')}
          </label>
          <input
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={4}
            value={draftSpeed}
            onChange={(e) => {
              const cleaned = e.target.value
                .replace(/[^\d]/g, '')
                .replace(/^0+(?=\d)/, '');
              setDraftSpeed(cleaned);
              setSpeedError('');
            }}
            className="neo-input w-full py-3 px-3.5"
          />
          {speedError && (
            <p className="text-[12px] font-bold text-[#c81e45] mt-1">{speedError}</p>
          )}
        </div>
        <div className="flex items-center gap-2 mt-1">
          <NeoButton
            bg={COLORS.MINT}
            icon={<CheckCircle2 size={18} />}
            onClick={() => void handleSaveSpeed()}
            fullWidth
            className="flex-1"
          >
            {t('save_apply')}
          </NeoButton>
          <NeoButton
            bg={COLORS.WHITE}
            icon={<X size={18} />}
            onClick={() => setSpeedOpen(false)}
            fullWidth
            className="flex-1"
          >
            {t('cancel')}
          </NeoButton>
        </div>
      </BottomSheet>
    </div>
  );
}
