import { useState } from 'react';
import { BadgeCheck, ChevronDown, ExternalLink, Info } from 'lucide-react';
import { compareRouter, supportUrl, type Region } from '../compatibility';
import { COLORS, IconBadge, NeoButton, NeoCard } from './NeoUI';
import type { TranslationKey } from '../strings';

type Props = { t: (key: TranslationKey) => string };

const features = [
  ['compat_wifi', 'Advanced › Status › Wireless'],
  ['compat_clients', 'Advanced › Wireless › Statistics'],
  ['compat_access', 'Advanced › Security › Access Control'],
  ['compat_qos', 'Advanced › QoS › QoS Rule List'],
  ['compat_dsl', 'Advanced › Status › DSL'],
  ['compat_online', 'Access Control › Online Devices'],
  ['compat_monitor', 'Advanced › System Tools › Traffic Monitor'],
] as const;

export function Compatibility({t}: Props) {
  const [open,setOpen] = useState(false);
  return <NeoCard bg={COLORS.WHITE} padding="p-4">
    <button className="flex w-full text-start items-center gap-3" type="button"
      aria-expanded={open} onClick={() => setOpen(!open)}>
      <IconBadge bg={COLORS.PURPLE}><BadgeCheck size={20}/></IconBadge>
      <span className="flex-1">
        <span className="block font-bold">{t('compat_title')}</span>
        <bdi className="block text-xs text-[#4a5b73]" dir="ltr">TP-Link Archer VR600 · V3</bdi>
      </span>
      <ChevronDown className={open ? 'rotate-180' : ''} size={18}/>
    </button>
    {open && <CompatibilityForm t={t}/>}
  </NeoCard>;
}

function MonitorState({t}: Props) {
  const [state,setState] = useState('unknown');
  return <div className="rounded-xl bg-white/60 p-3">
    <label>{t('monitor_state')}
      <select className="neo-input w-full p-2 mt-1" value={state} onChange={e=>setState(e.target.value)}>
        <option value="unknown">{t('monitor_unknown')}</option>
        <option value="off">{t('monitor_off')}</option>
        <option value="on">{t('monitor_on')}</option>
      </select>
    </label>
    {state !== 'unknown' && <p role="status" className="text-xs mt-2">
      {t(state==='off' ? 'monitor_off_note' : 'monitor_on_note')}
    </p>}
  </div>;
}

function CompatibilityForm({t}: Props) {
  const [hardware,setHardware] = useState('');
  const [firmware,setFirmware] = useState('');
  const [region,setRegion] = useState<Region>('unknown');
  const [checked,setChecked] = useState(false);
  const [observed,setObserved] = useState<string[]>([]);
  const report = compareRouter(hardware, firmware, region);
  const listed = report.verdict === 'listed';
  const showGuide = listed || ['needRegion','buildOnly','unlisted'].includes(report.verdict);
  const invalidate = () => { setChecked(false); setObserved([]); };
  return <div className="mt-4 border-t border-white/80 pt-3 flex flex-col gap-3 text-sm">
    <p>{t('compat_instructions')}</p>
    <p dir="ltr" className="rounded-xl bg-white/70 p-2.5 text-xs font-semibold">
      Advanced › System Tools › Firmware Upgrade › Device Information
    </p>
    <p className="text-xs text-[#4a5b73]">{t('compat_privacy')}</p>
    {(['hw','fw'] as const).map(field => (
      <label key={field} className="font-bold text-xs">
        {field === 'hw' ? 'Hardware Version' : 'Firmware Version'}
        <textarea dir="ltr" rows={field === 'hw' ? 1 : 2}
          className="neo-input w-full mt-1 px-3 py-3 font-normal leading-5 resize-y"
          placeholder={field === 'hw' ? 'Archer VR600 v3' : '1.7.0 Build 240929'}
          autoComplete="off" spellCheck={false} maxLength={160}
          value={field === 'hw' ? hardware : firmware}
          onChange={e=>{invalidate(); (field === 'hw' ? setHardware : setFirmware)(e.target.value);}}/>
      </label>
    ))}
    <label className="font-bold text-xs">{t('compat_area')}
      <select className="neo-input w-full mt-1 px-3 py-3 font-normal" value={region}
        onChange={e=>{invalidate();setRegion(e.target.value as Region);}}>
        <option value="unknown">{t('compat_unknown')}</option>
        <option value="EU">EU</option>
        <option value="other">{t('compat_other')}</option>
      </select>
    </label>
    <NeoButton fullWidth bg={COLORS.SKY} onClick={()=>setChecked(true)}>{t('compat_check')}</NeoButton>
    {checked && <>
      <div role="status" className="p-3 rounded-2xl" style={{background:listed ? COLORS.MINT : COLORS.YELLOW}}>
        <div className="flex items-start gap-2 font-semibold">
          <Info size={18} className="shrink-0 mt-0.5"/>
          <span>{t(`compat_${report.verdict}`)}</span>
        </div>
        {report.build && <div className="font-mono text-xs mt-2" dir="ltr">
          {report.version} Build {report.build}
        </div>}
      </div>
      <p>{t('compat_limits')}</p>
      {showGuide && <fieldset className="flex flex-col gap-2">
        <legend className="font-bold mb-2">{t('compat_observed')} ({observed.length}/{features.length})</legend>
        <p className="text-xs">{t('compat_help')}</p>
        {features.map(([key,path])=>
          <label key={key} className="flex gap-2 items-center p-2 rounded-xl bg-white/70">
            <input type="checkbox" className="size-4 shrink-0" checked={observed.includes(key)}
              onChange={e=>setObserved(e.target.checked ? [...observed,key] : observed.filter(k=>k!==key))}/>
            <span>{t(key)}<bdi dir="ltr" className="block text-xs text-[#4a5b73]">{path}</bdi></span>
          </label>)}
        {observed.includes('compat_monitor') && <MonitorState t={t}/>}
        {observed.includes('compat_online') && <p className="text-xs">{t('online_pages')}</p>}
        <p className="text-xs">{t('compat_qos_note')}</p>
      </fieldset>}
    </>}
    <div className="flex justify-between items-center gap-2">
      <a href={supportUrl} target="_blank" rel="noopener noreferrer"
        className="flex gap-1 text-[#0a58b8] underline items-center"><ExternalLink size={14}/>{t('compat_source')}</a>
      <button type="button" className="py-2 font-semibold" onClick={()=>{
        invalidate();setHardware('');setFirmware('');setRegion('unknown');
      }}>{t('compat_clear')}</button>
    </div>
  </div>;
}
