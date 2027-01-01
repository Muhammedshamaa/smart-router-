import {useState} from 'react';
import type {OsMode,Report} from '../routerEngine';
import {NeoButton,COLORS} from './NeoUI';

const commands:[OsMode,string,string][]=[
 ['list','أجهزة DHCP','DHCP clients'],['key','كلمة سر الواي فاي','Wi-Fi password'],
 ['block','حظر اتصال','Block Wi-Fi'],['unblock','فك الحظر','Unblock'],
 ['limit','تحديد السرعة','Set speed limit'],['unlimit','إزالة الحد','Remove limit'],
 ['reboot','إعادة التشغيل','Restart router']
];
const messages:Record<string,[string,string]>={
 busy:['بانتظار التأكيد أو رد الراوتر…','Waiting for confirmation or router response…'],
 accepted:['الراوتر قبل الطلب. اتأكد من النتيجة بعد إعادة الاتصال.','Request accepted. Check the result after reconnecting.'],
 verified:['تأكدنا من حفظ تعديل القاعدة. جرّب تأثيرها على الجهاز.','Rule change verified. Test the effect on the device.'],
 unconfirmed:['لم نتمكن من تأكيد النتيجة. راجع الراوتر قبل إعادة المحاولة.','Not confirmed. Check your router before retrying.'],
 tls:['شهادة HTTPS غير موثوقة أو غير مطابقة أو الاتصال المشفر غير متاح.','HTTPS unavailable or certificate not trusted for this IP.'],
 unsupported:['الراوتر لم يقدّم دعمًا متوافقًا لهذا الأمر.','No compatible service for this command.'],
 cancel:['ألغيت العملية.','Cancelled.'],
 restricted:['الراوتر رفض الصلاحية. راجع الحساب ودعم الخدمة.','Access denied. Check your account and service permissions.'],
 conflict:['فيه قواعد موجودة ممكن تتعارض مع التغيير. لم نعدّلها.','Existing rules may conflict. No changes made.'],
 missing:['لم نجد الجهاز المتصل أو قاعدة التطبيق المطلوبة.','Active lease or app rule not found.'],
 exists:['القاعدة موجودة. احذفها قبل تغييرها.','Remove the existing app rule before replacing it.'],
 static:['تحديد السرعة يحتاج حجز DHCP ثابت لنفس الجهاز.','A static DHCP lease for this device is required.'],
 invalid:['راجع المدخلات والجهاز المستهدف. لا يمكن اختيار هاتف الإدارة.','Check your inputs and target. This phone cannot be targeted.'],
 unavailable:['تعذّر الاتصال. راجع الشبكة والخدمة.','Connection unavailable. Check the network and service.']
};
export function Management({ar,os,pending,execute}:{ar:boolean;os:boolean;pending:boolean;execute:(mode?:OsMode)=>Promise<unknown>}){
 const [result,set]=useState<Report>({});
 async function start(mode?:OsMode){
   set({state:'busy'});
   try{set(await execute(mode) as Report)}catch{set({state:mode==='list'?'unavailable':'unconfirmed'})}
 }
 return <section className="grid gap-3 text-sm border-t border-slate-400/30 pt-4">
   {os?<><strong dir="ltr">RouterOS 7 · REST / HTTPS</strong>
     <p>{ar?'يتطلب شهادة موثوقة لعنوان البوابة. ابدأ بأجهزة DHCP وخد عنوان MAC. الحظر يمنع الاتصال التالي عبر WiFi. حدود السرعة بالكيلوبت/ثانية لعنوان ثابت وقد يتخطاها FastTrack.':'Requires trusted gateway HTTPS. Get the MAC from DHCP clients. Blocks apply on the next WiFi association. Static IPv4 limits use kbps and may be bypassed by FastTrack.'}</p>
     <p>{ar?'كلمة سر الشبكة من ٨ إلى ٦٣ حرف إنجليزي أو رقم أو رمز. يلزم إعداد WPA2 أو WPA3 شخصي مباشر على واجهة WiFi.':'Use 8–63 printable ASCII characters. Requires a WiFi interface configured directly for WPA2 or WPA3 Personal.'}</p>
     <div className="grid grid-cols-2 gap-2">{commands.map(([mode,arab,en])=>
       <NeoButton key={mode} disabled={pending} bg={mode==='list'?COLORS.MINT:COLORS.SKY} onClick={()=>start(mode)}>{ar?arab:en}</NeoButton>)}</div>
   </>:<NeoButton disabled={pending} bg={COLORS.SKY} onClick={()=>start()}>{ar?'طلب إعادة تشغيل الراوتر · TR-064':'Request router restart · TR-064'}</NeoButton>}
   <div role="status">{result.state==='ok'?<div dir="ltr" className="whitespace-pre-wrap select-text break-all">{result.clients||(ar?'لا توجد أجهزة أخرى مرتبطة عبر DHCP':'No other bound leases')}</div>:
    result.state&&(messages[result.state]||messages.unavailable)[ar?0:1]}</div>
 </section>
}
