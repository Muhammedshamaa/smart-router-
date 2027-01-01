import {useState} from 'react';
import {androidNetwork} from '../localNetwork';
import {supportText,steps,type Step,type Summary} from '../diagnostics';
import {NeoButton,COLORS} from './NeoUI';

const names:Record<string,[string,string]>={
 homeReport:['UPnP','UPnP'],lineReport:['TR-064','TR-064'],advertisedServices:['أوامر الراوتر','Service descriptions'],checkVr:['تجهيز VR600','VR600 setup'],
 wan:['حالة الإنترنت','WAN status'],dsl:['سرعة الخط','DSL rates'],snr:['هامش الضوضاء','Noise margin'],dhcp:['إعدادات DHCP','DHCP'],counters:['عدادات البيانات','Traffic counters'],hosts:['عدد السجلات','Host count'],
 wifi:['اسم الشبكة','Wi-Fi name'],rename:['تغيير الاسم','Rename'],visibility:['إخفاء وإظهار','Visibility'],clients:['الأجهزة النشطة','Active clients'],restart:['إعادة التشغيل','Reboot'],
 ok:['تمت القراءة','Read'],partial:['قراءة جزئية وباقي البيانات مقيدة','Partial access'],restricted:['يحتاج تصريح','Restricted'],timeout:['انتهت المهلة','Timeout'],
 unsupported:['لم تظهر بيانات متوافقة','No compatible data'],ready:['جاهز لطلب الدخول','Ready for sign-in'],identity:['لم نتعرف على الموديل','Unrecognized model'],
 unavailable:['غير متاح','Unavailable']
};
export function CompatibilityReport({ar,pending,start,step,value,failed}:{ar:boolean;pending:boolean;start:()=>void;step?:Step;value?:Summary;failed:boolean}){
 const [copied,set]=useState('');
 const label=(k:string)=>names[k]?.[ar?0:1]||k;
 async function copy(){
   if(!value)return;
   try{
     const bridge=androidNetwork();
     if(!bridge)throw Error();
     await bridge.nativePromise('LocalNetwork','copySensitive',{value:supportText(value)});
     set('ok');
   }catch{set('failed')}
 }
 return <section className="grid gap-3 border border-slate-400/30 rounded-2xl p-4 text-sm">
   <NeoButton fullWidth bg={COLORS.MINT} disabled={pending} onClick={()=>{set('');start()}}>
     {step?((ar?'جارٍ فحص ':'Checking ')+label(step)):(ar?'فحص التوافق':'Check compatibility')}
   </NeoButton>
   <p>{ar?'فحص واحد من غير باسورد أو تغيير إعدادات. لا يشمل تجربة تسجيل الدخول.':'One read-only check. No password or sign-in attempt.'}</p>
   {failed&&<p role="alert">{ar?'توقف الفحص. راجع اتصال الواي فاي.':'Check interrupted. Review your Wi-Fi connection.'}</p>}
   {value&&<div role="status" className="grid gap-3">
     {steps.map(k=>value.states[k]&&<div key={k} className="flex justify-between gap-2">
       <strong>{label(k)}</strong><bdi>{label(value.states[k]!)}</bdi></div>)}
     {value.states.checkVr?.startsWith('PAGE-')?<p>{ar?'توقف الاتصال عند فتح صفحة البداية.':'Stopped while loading the landing page.'}</p>:
      value.states.checkVr?.startsWith('HTTP-')&&<p>{ar?'فشل طلب getParm قبل إرسال كلمة المرور.':'getParm failed before any password was sent.'}</p>}
     {value.mismatch?<p>{ar?'توقّف الفحص بسبب تعارض الموديل.':'Stopped due to conflicting model information.'}</p>:<>
       <strong>{ar?'قراءات وصلت فعلاً':'Data received'}</strong>
       <p>{value.read.map(label).join(' · ')||(ar?'لم تصل قراءات من الجداول القياسية.':'No readings from standard services.')}</p>
       <strong>{ar?'وظائف أعلنها الراوتر':'Advertised features'}</strong>
       <p>{value.actions.map(label).join(' · ')||(ar?'لم نقدر نأكد أي وظيفة.':'No features confirmed.')}</p>
       <small>{ar?'التنفيذ ممكن يحتاج صلاحيات إضافية.':'Using these features may require additional permissions.'}</small>
     </>}
     <button className="neo-btn rounded-xl bg-sky-100 text-sky-950 p-3" onClick={copy} disabled={pending}>{copied==='ok'?(ar?'تم النسخ':'Copied'):(ar?'نسخ أكواد الفحص فقط':'Copy diagnostic codes only')}</button>
     {copied==='failed'&&<pre className="whitespace-pre-wrap break-all" dir="ltr">{supportText(value)}</pre>}
   </div>}
 </section>
}
