import {forProvider,profile,providers,type Provider} from '../routerProfiles';
import {NeoCard,COLORS} from './NeoUI';

export function RouterPicker({ar,provider,id,change}:{ar:boolean;provider:Provider;id:string;change:(p:Provider,id:string)=>void}){
  const access=profile(id).access;
  return <NeoCard bg={COLORS.WHITE} padding="p-4">
    <div className="grid gap-3 text-sm">
      <label className="font-bold">{ar?'مزوّد الخدمة':'Internet provider'}
        <select className="neo-input block w-full mt-1 p-3" value={provider}
          onChange={e=>change(e.target.value as Provider,'generic')}>
          {[...providers].reverse().map(p=><option key={p} value={p}>{p==='other'?(ar?'غير محدد / آخر':'Any / other'):p}</option>)}
        </select>
      </label>
      <label className="font-bold">{ar?'الموديل المكتوب على ملصق الراوتر':'Model on the router label'}
        <select className="neo-input block w-full mt-1 p-3" value={id} onChange={e=>change(provider,e.target.value)}>
          {forProvider(provider).map(p=><option key={p.id} value={p.id}>{p.name||(ar?'راوتر آخر / غير معروف':'Other / unknown router')}{p.providers.includes(provider)?' · '+provider:''}</option>)}
        </select>
      </label>
      <p role="status">{access==='basic'?(ar?'متاح فحص اتصال الهاتف بالإنترنت والبوابة. إدارة الأجهزة وقراءة الاستهلاك غير متاحتين لهذا الاختيار.':'Internet and gateway checks only. No device management or usage data for this selection.'):
        access==='hilink'?(ar?'قراءة تجريبية بدون كلمة مرور. المتاح يختلف حسب إصدار الراوتر.':'Experimental password-free readings. Availability depends on firmware.'):
        (ar?'الاتصال المباشر تجريبي. قراءة الجداول متاحة عبر صفحة الراوتر.':'Experimental direct check. Tables available via the router page.')}</p>
    </div>
  </NeoCard>
}
