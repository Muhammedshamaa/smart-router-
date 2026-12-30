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
    try{await navigator.clipboard.writeText(value);tell(t('copied',{what:label}),'ok')}
    catch{tell(t('copy_failed'),'err')}
  }
  const tabs=ar?['الاتصال','الأدوات','مشاركة','الخزنة']:['Connect','Tools','Share','Vault'];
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
        <section className="live-lead"><small>ARCHER VR600 · V3</small>
          <h1>{ar?'متابعة شبكة البيت':'Home network'}</h1>
          <p>{ar?'اختبر البوابة، ثم افتح لوحة المتابعة وسجّل الدخول في صفحة الراوتر.':'Check the gateway, open the dashboard and sign in on the router page.'}</p>
        </section>
        <LocalRouter t={t}/>
        <small className="text-center">Smart Router · 6.0 RC1</small>
      </>}
      {tab===1&&<><Compatibility t={t}/><LineComparison t={t}/></>}
      {tab===2&&<WifiTab status={null} supportsWifi={false} busy={false} t={t} onToggleWifi={()=>{}} onCopy={copy} onError={s=>tell(s,'err')}/>}
      {tab===3&&<VaultTab t={t} onDirty={v=>{dirty.current=v}} onToast={tell} onCopy={copy}
        onRequestResetConfirm={fn=>{if(window.confirm(t('vault_reset_body')))fn()}}/>}
      <ToastBanner toast={toast}/>
    </div>
  </main>
}
