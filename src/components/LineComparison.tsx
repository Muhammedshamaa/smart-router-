import {useState} from 'react';
import {ArrowDownUp, ChevronDown} from 'lucide-react';
import {compareRates, rateBps, type RateUnit} from '../lineComparison';
import type {TranslationKey} from '../strings';
import {COLORS, IconBadge, NeoCard} from './NeoUI';

type Props = { t: (key: TranslationKey) => string };

function RateRow({t, direction}: Props & {direction:'up'|'down'}) {
  const [sync,setSync] = useState('');
  const [configured,setConfigured] = useState('');
  const [unit,setUnit] = useState<RateUnit>(direction === 'up' ? 'Kbps' : 'Mbps');
  const comparison = compareRates(sync,configured,unit);
  const invalid = (sync !== '' && !rateBps(sync,'Kbps')) ||
    (configured !== '' && !rateBps(configured,unit));
  const label = t(direction === 'up' ? 'line_upload' : 'line_download');
  return <fieldset className="min-w-0 bg-white/60 rounded-2xl px-3 pb-3">
    <legend className="text-sm font-bold">{label}</legend>
    <div className="flex flex-col gap-2 mt-2 text-xs">
      <label>{t('line_current')} (Kbps)
        <input className="neo-input w-full py-2 px-3 mt-1" dir="ltr" inputMode="decimal"
          autoComplete="off" value={sync} onChange={e=>setSync(e.target.value)}/>
      </label>
      <div className="flex items-end gap-2">
        <label className="flex-1 min-w-0">{t('line_configured')}
          <input className="neo-input w-full py-2 px-3 mt-1" dir="ltr" inputMode="decimal"
            autoComplete="off" value={configured} onChange={e=>setConfigured(e.target.value)}/>
        </label>
        <select aria-label={label+' QoS'} className="neo-input px-2 py-2" dir="ltr" value={unit}
          onChange={e=>setUnit(e.target.value as RateUnit)}>
          <option>Kbps</option><option>Mbps</option>
        </select>
      </div>
      {invalid && <p role="alert">{t('line_invalid')}</p>}
      {comparison && <div role="status" className="rounded-xl p-3 text-sm"
          style={{background:comparison.relation === 'above' ? COLORS.YELLOW : COLORS.SKY}}>
        <bdi dir="ltr" className="block tabular-nums font-bold break-words">
          {comparison.qosMbps} / {comparison.syncMbps} Mbps
        </bdi>
        <span>{t('line_ratio')} <bdi dir="ltr">{comparison.ratio}%</bdi></span>
        <p>{t(`line_${comparison.relation}`)}</p>
      </div>}
    </div>
  </fieldset>;
}

export function LineComparison({t}: Props) {
  const [open,setOpen] = useState(false);
  return <NeoCard padding="p-4">
    <button type="button" className="flex w-full items-center gap-3 text-start" aria-expanded={open}
      onClick={()=>setOpen(!open)}>
      <IconBadge bg={COLORS.SKY}><ArrowDownUp size={20}/></IconBadge>
      <span className="flex-1 font-bold">{t('line_compare')}</span>
      <ChevronDown size={18} className={open?'rotate-180':''}/>
    </button>
    {open && <div className="flex flex-col gap-4 mt-3">
      <p className="text-sm">{t('line_manual')}</p>
      <RateRow t={t} direction="up"/>
      <RateRow t={t} direction="down"/>
      <p className="text-xs text-[#4a5b73]">{t('line_disclaimer')}</p>
      <button type="button" className="font-semibold text-sm" onClick={()=>setOpen(false)}>{t('compat_clear')}</button>
    </div>}
  </NeoCard>;
}
