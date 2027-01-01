import {forProvider,profile,providers,type Provider} from '../routerProfiles';
import {NeoCard,COLORS} from './NeoUI';

export function RouterPicker({ar,provider,id,change}:{ar:boolean;provider:Provider;id:string;change:(p:Provider,id:string)=>void}){
  const access=profile(id).access;
  return <NeoCard bg={COLORS.WHITE} padding="p-4">
    <div className="grid gap-3 text-sm">
      <p className="leading-relaxed">{ar
        ? 'الفحص الأساسي متاح لكل الموديلات، ومنها راوترات WE. القراءة المتقدمة تجريبية لـ Archer VR600 V3 وZTE MF266 وبعض أجهزة Huawei HiLink، حسب الإصدار.'
        : 'All models, including WE routers, have basic checks. Advanced readings are experimental and limited to Archer VR600 V3 and select Huawei HiLink and ZTE MF266 firmware.'}</p>
      <label className="font-bold">{ar?'مزوّد الخدمة · اختياري':'Internet provider'}
        <select className="neo-input block w-full mt-1 p-3" value={provider}
          onChange={e=>change(e.target.value as Provider,'generic')}>
          {[...providers].reverse().map(p=><option key={p} value={p}>{p==='other'?(ar?'غير محدد / آخر':'Any / other'):p}</option>)}
        </select>
      </label>
      <label className="font-bold">{ar?'الموديل المكتوب على ملصق الراوتر':'Model on the router label'}
        <select className="neo-input block w-full mt-1 p-3" value={id} onChange={e=>change(provider,e.target.value)}>
          {forProvider(provider).map(p=><option key={p.id} value={p.id}>{p.access==='basic'&&p.id!=='routeros'?(ar?'أساسي · ':'Basic · '):(ar?'تجريبي · ':'Experimental · ')}{p.name||(ar?'راوتر آخر / غير معروف':'Other / unknown router')}{p.providers.includes(provider)?' · '+provider:''}</option>)}
        </select>
      </label>
      <p role="status">{id==='routeros'?(ar?'إدارة تجريبية عبر REST وHTTPS بشهادة موثوقة.':'Experimental REST management over trusted HTTPS.'):access==='basic'?(ar?'فحص الشبكة وقراءة البيانات المتاحة عبر UPnP وTR-064. إعدادات الواي فاي حسب الخدمات المتاحة.':'Network checks and available UPnP and TR-064 readings. Wi-Fi controls depend on available services.'):
        (access==='hilink'||access==='zte')?(ar?'قراءة تجريبية بدون كلمة مرور. المتاح يختلف حسب إصدار الراوتر.':'Experimental password-free readings. Availability depends on firmware.'):
        (ar?'الاتصال المباشر تجريبي. قراءة الجداول متاحة عبر صفحة الراوتر.':'Experimental direct check. Tables available via the router page.')}</p>
    </div>
  </NeoCard>
}
