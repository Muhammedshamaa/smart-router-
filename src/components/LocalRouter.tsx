import {GatewayStatus} from './GatewayStatus';
import { useEffect, useRef, useState } from 'react';
import {liveAccess,profile} from '../routerProfiles';
import {HiLinkStatus} from './HiLinkStatus';
import { ExternalLink, RefreshCw, Wifi } from 'lucide-react';
import { COLORS, NeoButton, NeoCard, NeoField } from './NeoUI';
import { localAdminUrl } from '../localAdmin';
import { androidNetwork, checkGateway, gatewayScheme, readNetwork,
  type CheckResult, type NetworkInfo } from '../localNetwork';
import type { TranslationKey } from '../strings';

type Props = { model?:string; t: (key: TranslationKey) => string };

export function LocalRouter({ t, model="generic" }: Props) {
  const bridge = androidNetwork();
  const [info, setInfo] = useState<NetworkInfo>({state: bridge ? 'reading' : 'web'});
  const [address, setAddress] = useState('');
  const [result, setResult] = useState<CheckResult | 'readerError' | 'checking' | null>(null);
  const epoch = useRef(0);
  const url = localAdminUrl(address);
  const scheme = info.state === 'ready' ? gatewayScheme(info, address) : null;

  const ar=t('reader_language')==='ar';
  const access=info.state==='ready'?liveAccess(model,info.gateway):'basic';

  function edit(value: string) {
    epoch.current++;
    setAddress(value);
    setResult(null);
  }

  async function refresh() {
    if (!bridge) return;
    const token = ++epoch.current;
    setInfo({state:'reading'});
    setResult(null);
    setAddress('');
    const current = await readNetwork(bridge);
    if (token !== epoch.current) return;
    setInfo(current);
    if (current.state === 'ready') setAddress(current.gateway);
  }

  useEffect(() => {
    if (!bridge) return;
    const update = () => {
      if (document.hidden) {
        edit('');
        setInfo({state:'reading'});
      } else void refresh();
    };
    update();
    window.addEventListener('routerNetworkChanged', update);
    document.addEventListener('visibilitychange', update);
    return () => {
      epoch.current++;
      window.removeEventListener('routerNetworkChanged', update);
      document.removeEventListener('visibilitychange', update);
    };
  }, [bridge]);

  async function openReader() {
    if (access!=='vr600v3' || !bridge || info.state !== 'ready' || scheme !== 'http' || result !== 'reachable'
        || info.gateway !== '192.168.1.1' || !window.confirm(t('reader_warn'))) return;
    const token = ++epoch.current;
    try {
      await bridge.nativePromise('LocalNetwork', 'openReader', {
        profile:model, phone: info.phone, gateway: info.gateway, networkId: info.networkId, language: t('reader_language'),
      });
    } catch {
      if (token === epoch.current) setResult('readerError');
    }
  }

  async function check() {
    if (!bridge || info.state !== 'ready' || !scheme) return;
    const token = ++epoch.current;
    setResult('checking');
    const outcome = await checkGateway(bridge, info, address);
    if (token !== epoch.current) return;
    if (outcome === 'changed') {
      await refresh();
      return;
    }
    setResult(outcome);
  }

  return (
    <NeoCard bg={COLORS.WHITE} padding="p-4">
      <div className="flex flex-col gap-3">
        {bridge && (
          <>
            <div className="flex gap-2 items-center">
              <Wifi size={19} color={COLORS.BLUE} />
              <h2 className="flex-1 font-bold">{t('net_title')}</h2>
              <button type="button" className="flex gap-1 items-center text-sm text-[#0a58b8] py-2 px-1"
                onClick={() => void refresh()} disabled={info.state === 'reading'}>
                <RefreshCw size={15} />{t('refresh')}
              </button>
            </div>
            {info.state === 'ready' ? (
              <dl className="grid grid-cols-2 gap-2 text-[13px]">
                {([['net_phone',info.phone],['net_gateway',info.gateway]] as const).map(([k,v]) =>
                  <div key={k} className="rounded-xl bg-white/60 border border-white/80 p-2.5">
                    <dt className="text-[#4a5b73]">{t(k)}</dt>
                    <dd className="font-bold tabular-nums break-all"><bdi dir="ltr">{v}</bdi></dd>
                  </div>)}
              </dl>
            ) : info.state !== 'web' && <p role="status" className="text-sm">{t(`net_${info.state}`)}</p>}
          </>
        )}
        {info.state==='ready' && info.internet && <p className="text-sm font-bold" role="status">
          {info.internet==='validated'?(ar?'أندرويد أكد اتصال الهاتف بالإنترنت':'Android confirmed internet access'):
            info.internet==='portal'?(ar?'الشبكة تطلب تسجيل الدخول':'Network sign-in required'):
            (ar?'أندرويد لم يؤكد الوصول للإنترنت':'Internet access unconfirmed')}
        </p>}
        {info.state==='ready' && <GatewayStatus key={info.networkId+':'+info.gateway} ar={ar} route={info}/>}
        {info.state==='ready' && access==='hilink' && <HiLinkStatus key={info.networkId+':'+info.gateway} route={info} ar={ar}/>}
        {info.state==='ready' && profile(model).access!=='basic' && access==='basic' && <p role="status">
          {ar?'العنوان الحالي يدعم الفحص العام فقط.':'Only basic checks are available for this gateway.'}
        </p>}
        <details><summary className="cursor-pointer py-2 font-bold">{ar?'اختبار البوابة وصفحة الإدارة':'Check gateway and open admin page'}</summary>
        <div className="flex flex-col gap-3">
        <p className="text-sm">{t(info.state === 'ready' ? 'net_help' : 'local_help')}</p>
        {info.state !== 'reading' && <>
          <NeoField label={t('router_url')} value={address} onChange={edit} inputMode="url"
            placeholder="192.168.1.1" />
          {info.state === 'ready' && (
            <div className="flex items-center gap-2 text-xs">
              <span>{t('net_gateway')}</span>
              {(['https','http'] as const).map(protocol =>
                <button key={protocol} type="button" aria-pressed={scheme === protocol}
                  className="rounded-xl px-3 py-2 bg-white/70 aria-pressed:bg-sky-200 font-bold"
                  onClick={() => edit(protocol + '://' + info.gateway)}>
                  {protocol.toUpperCase()}
                </button>)}
            </div>
          )}
          {url ? (
            <>
              {scheme && <NeoButton bg={COLORS.MINT} disabled={result === 'checking'}
                onClick={() => void check()} fullWidth>
                {t(result === 'checking' ? 'net_checking' : 'net_check')}
              </NeoButton>}
              {info.state === 'ready' && !scheme && <p className="text-xs">{t('net_manual')}</p>}
              {result && result !== 'checking' && <p role="status" className="text-sm font-semibold">
                {result === 'readerError' ? t('reader_error') : t(`net_${result}`)}
              </p>}
              {access==='vr600v3' && info.state === 'ready' && info.gateway === '192.168.1.1' && scheme === 'http'
                && result === 'reachable' && <NeoButton bg={COLORS.MINT} fullWidth onClick={() => void openReader()}>
                  {t('reader_open')}
                </NeoButton>}
              <a href={url} target="_blank" rel="noopener noreferrer"
                className="neo-btn bg-sky-200/70 flex items-center justify-center gap-2">
                <ExternalLink size={16} />{t('open_router_page')}
              </a>
            </>
          ) : address.trim() && <p role="alert">{t('local_error')}</p>}
        </>}
        </div></details>
      </div>
    </NeoCard>
  );
}
