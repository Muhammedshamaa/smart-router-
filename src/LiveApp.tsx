import {RouterPicker} from './components/RouterPicker';
import {providers,profile,type Provider} from './routerProfiles';
import DirectCheck from './components/DirectCheck';
import {androidNetwork} from './localNetwork';
import {useEffect,useRef,useState} from 'react';
import {House, LockKeyhole, Moon, QrCode, Router, Sun, Wrench} from 'lucide-react';
import {translate, type Lang, type TranslationKey} from './strings';
import {loadDb, minimizeSettings, updateDb} from './storage';
import {LocalRouter} from './components/LocalRouter';
import {Compatibility} from './components/Compatibility';
import {LineComparison} from './components/LineComparison';
import {VaultTab} from './components/VaultTab';
import {WifiTab} from './components/WifiTab';
import {ToastBanner, type ToastItem} from './components/NeoUI';

export default function LiveApp(){
  const [lang,setLang]=useState<Lang>(()=>loadDb().lang);
  const ar=lang==='ar';
  const t=(key:TranslationKey,params?:Record<string,string|number>)=>translate(lang,key,params);
  const [dark,setDark]=useState(()=>matchMedia('(prefers-color-scheme: dark)').matches);
  const [selection,changeSelection]=useState<{provider:Provider;model:string}>(()=>{
    try{
      const saved=JSON.parse(localStorage.getItem('router-choice-v1')||'null');
      if(saved&&providers.includes(saved.provider))return {provider:saved.provider,model:profile(saved.model).id};
    }catch{}
    return {provider:'other',model:'generic'};
  });
  const {provider,model}=selection;
  const vr=profile(model).access==='vr600v3';
  const [tab,select]=useState(0);
  const [toast,setToast]=useState<ToastItem|null>(null);
  const dirty=useRef(false);
  const tell=(text:string,kind:ToastItem['kind']='info')=>setToast({text,kind,id:Date.now()});
  useEffect(()=>{try{minimizeSettings()}catch{tell(t('storage_failed'),'err')}},[]);
  useEffect(()=>{if(toast){const timer=setTimeout(()=>setToast(null),3200);return ()=>clearTimeout(timer)}},[toast]);
  useEffect(()=>{document.documentElement.lang=lang;document.documentElement.dir=ar?'rtl':'ltr'},[ar,lang]);
  function swap(){
    const next=ar?'en':'ar';
    setLang(next);
    try{updateDb(d=>{d.lang=next})}catch{tell(t('storage_failed'),'err')}
  }
  async function copy(value:string,label=''){
    if(!window.confirm(t('clipboard_warning')))return;
    try{
      const bridge=androidNetwork();
      if(bridge) await bridge.nativePromise('LocalNetwork','copySensitive',{value});
      else await navigator.clipboard.writeText(value);
      tell(t('copied',{what:label}),'ok');
    }
    catch{tell(t('copy_failed'),'err')}
  }
  async function openJournal(){
    try {
      await androidNetwork()!.nativePromise('LocalNetwork','openJournal',{language:lang});
    } catch {tell(ar?'تعذر فتح سجل الهاتف':'Could not open local journal','err')}
  }
  const tabs=ar?['الرئيسية','الأدوات','مشاركة','الخزنة']:['Home','Tools','Share','Vault'];
  return <main className={'glass-backdrop live-root '+(dark?'night':'')}>
    <div className="mx-auto max-w-[480px] px-4 py-5 flex flex-col gap-4">
      <header className="live-top"><Router size={28}/><strong className="flex-1">{t('app_title')}</strong>
        <button onClick={()=>setDark(!dark)} aria-label={ar?'تغيير المظهر':'Change theme'}>{dark?<Sun/>:<Moon/>}</button>
        <button onClick={swap}>{t('lang_btn')}</button>
      </header>
      <nav className="live-tabs">{[House,Wrench,QrCode,LockKeyhole].map((Icon,i)=>
        <button key={i} aria-pressed={i===tab} onClick={()=>{
          if(tab===i)return;
          if(dirty.current&&!window.confirm(ar?'الخروج دون حفظ التعديلات؟':'Leave without saving?'))return;
          dirty.current=false;select(i);
        }}><Icon size={19}/>{tabs[i]}</button>)}</nav>
      {tab===0&&<>
        <section className="live-lead"><small dir="ltr">{profile(model).name||'SMART ROUTER'}</small>
          <h1>{ar?'متابعة شبكة البيت':'Home network'}</h1>
          <p>{ar?'راجع القراءات المحفوظة على الهاتف حتى بدون واي فاي.':'Review saved readings on this phone, even offline.'}</p>
          {androidNetwork() && <button className="mt-3 rounded-xl bg-white text-slate-900 font-bold px-4 py-3" onClick={openJournal}>
            {ar?'فتح الباقة والسجل':'Open plan and history'}
          </button>}
        </section>
        <RouterPicker ar={ar} provider={provider} id={model} change={(p,id)=>{
          const next={provider:p,model:id};changeSelection(next);
          try{localStorage.setItem('router-choice-v1',JSON.stringify(next))}catch{tell(t('storage_failed'),'err')}
        }}/>
        {vr&&<DirectCheck ar={ar}/>}
        <LocalRouter key={provider+model} t={t} model={model}/>
        <small className="text-center">Smart Router · 8 RC1</small>
      </>}
      {tab===1&&<>{vr&&<Compatibility t={t}/>}<LineComparison t={t}/></>}
      {tab===2&&<WifiTab t={t} onCopy={copy} onError={s=>tell(s,'err')}/>}
      {tab===3&&<VaultTab t={t} onDirty={v=>{dirty.current=v}} onToast={tell} onCopy={copy}
        onRequestResetConfirm={fn=>{if(window.confirm(t('vault_reset_body')))fn()}}/>}
      <ToastBanner toast={toast}/>
    </div>
  </main>
}
