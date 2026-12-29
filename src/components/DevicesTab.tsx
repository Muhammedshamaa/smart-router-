import React, { useMemo, useState } from 'react';
import {
  Ban,
  CheckCircle2,
  Gauge,
  LockOpen,
  Search,
  SlidersHorizontal,
  Smartphone,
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
import type { DeviceRecord, PriorityLevel } from '../storage';
import { fmtRate, type TrafficSample } from '../routerDrivers';
import type { TranslationKey } from '../strings';

type DeviceFilter = 'all' | 'online' | 'blocked';

interface DevicesTabProps {
  devices: Record<string, DeviceRecord>;
  traffic: Record<string, TrafficSample>;
  trafficOk: boolean;
  globalSpeed: number;
  myIp: string;
  hasCaps: boolean;
  supportsSpeed: boolean;
  supportsBlock: boolean;
  supportsPriority: boolean;
  t: (key: TranslationKey, params?: Record<string, string | number>) => string;
  onSetPriority: (mac: string, level: PriorityLevel) => Promise<void>;
  onRequestBlock: (mac: string, block: boolean, isMe: boolean, name: string) => void;
  onSaveGlobalSpeed: (val: number) => Promise<void>;
}

export function DevicesTab({
  devices,
  traffic,
  trafficOk,
  globalSpeed,
  myIp,
  hasCaps,
  supportsSpeed,
  supportsBlock,
  supportsPriority,
  t,
  onSetPriority,
  onRequestBlock,
  onSaveGlobalSpeed,
}: DevicesTabProps) {
  const [filter, setFilter] = useState<DeviceFilter>('all');
  const [query, setQuery] = useState('');
  const [selectedMac, setSelectedMac] = useState<string | null>(null);
  const [speedOpen, setSpeedOpen] = useState(false);
  const [draftSpeed, setDraftSpeed] = useState(String(globalSpeed));
  const [speedError, setSpeedError] = useState('');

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
        if (q && !`${d.name} ${d.ip} ${d.mac}`.toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => {
        if (a.online !== b.online) return a.online ? -1 : 1;
        return (a.name || '~').toLowerCase().localeCompare((b.name || '~').toLowerCase());
      });
  }, [allList, filter, query]);

  const selectedDevice = selectedMac ? devices[selectedMac] : null;
  const clickable = supportsBlock || supportsPriority;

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
    <div className="flex flex-col gap-3">
      {supportsSpeed && (
        <NeoCard bg={COLORS.YELLOW}>
          <div className="flex items-center justify-between gap-3">
            <div className="flex flex-col gap-0.5 flex-1 min-w-0">
              <p className="text-[14px] font-bold text-[#14213d]">{t('global_speed_title')}</p>
              <p className="text-[24px] font-bold text-[#14213d] leading-tight">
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
        <div className="flex flex-col gap-2.5">
          {filtered.map((d) => {
            const isMe = Boolean(myIp) && d.ip === myIp;
            const displayName = `${d.name || t('unknown_dev')}${
              isMe ? ` (${t('this_device')})` : ''
            }`;
            const sample = traffic[d.mac];
            return (
              <NeoCard
                key={d.mac}
                bg={d.online ? COLORS.WHITE : 'rgba(220, 230, 240, 0.34)'}
                padding="p-3"
                onClick={clickable ? () => setSelectedMac(d.mac) : undefined}
              >
                <div className="flex items-center gap-2.5">
                  <IconBadge
                    bg={d.blocked ? COLORS.CORAL : d.online ? COLORS.MINT : COLORS.GRAY}
                    sizeClass="p-2"
                  >
                    <Smartphone size={20} color={d.blocked ? '#ffffff' : COLORS.INK} />
                  </IconBadge>
                  <div className="flex-1 min-w-0 flex flex-col gap-0.5">
                    <p className="text-[14px] font-bold text-[#14213d] truncate">
                      {displayName}
                    </p>
                    {trafficOk && d.online && !d.blocked && (
                      <p className="text-[12px] font-bold text-[#0a58b8]" dir="ltr">
                        {sample
                          ? `↓ ${fmtRate(sample.down)} | ↑ ${fmtRate(sample.up)}`
                          : '↓ … | ↑ …'}
                      </p>
                    )}
                    <p className="text-[11px] text-[#4a5b73] truncate" dir="ltr">
                      {d.ip} · {d.mac}
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-1 shrink-0">
                    {d.blocked ? (
                      <Pill bg="#af2047" color="#ffffff">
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
            <h3 className="text-[19px] font-bold text-[#14213d]">
              {selectedDevice.name || t('unknown_dev')}
            </h3>
            <p className="text-[12px] text-[#4a5b73] whitespace-pre-line" dir="ltr">
              {`IP: ${selectedDevice.ip}\nMAC: ${selectedDevice.mac}`}
            </p>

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
                  bg={selectedDevice.blocked ? COLORS.SKY : "#af2047"}
                  fg={selectedDevice.blocked ? COLORS.INK : "#ffffff"}
                  icon={selectedDevice.blocked ? <LockOpen size={18} /> : <Ban size={18} />}
                  onClick={() => {
                    const mac = selectedDevice.mac;
                    const name = selectedDevice.name || t('unknown_dev');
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
        <p className="text-[22px] font-bold text-[#14213d]">
          {Number.isFinite(draftNumeric) ? draftNumeric : globalSpeed} {t('mbps')}
        </p>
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
              const cleaned = e.target.value.replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 1632));
              if (!/^[0-9]*$/.test(cleaned)) {
                setDraftSpeed('');
                setSpeedError(t('invalid_number'));
                return;
              }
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
