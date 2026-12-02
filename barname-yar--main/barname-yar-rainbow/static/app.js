function decodeKey(s){const p='='.repeat((4-s.length%4)%4);const raw=atob((s+p).replace(/-/g,'+').replace(/_/g,'/'));return Uint8Array.from([...raw].map(c=>c.charCodeAt(0)));}
if('serviceWorker'in navigator) navigator.serviceWorker.register('/sw.js').catch(()=>{});
const b=document.getElementById('enablePush'), status=document.getElementById('pushStatus');
if(b)b.addEventListener('click',async()=>{try{
 if(!('serviceWorker'in navigator)||!('PushManager'in window)){status.textContent='مرورگر اعلان وب را پشتیبانی نمی‌کند.';return;}
 if(!VAPID_PUBLIC_KEY){status.textContent='کلید اعلان هنوز روی سرور تنظیم نشده است.';return;}
 if(await Notification.requestPermission()!=='granted'){status.textContent='اجازهٔ اعلان داده نشد.';return;}
 const reg=await navigator.serviceWorker.ready;
 let sub=await reg.pushManager.getSubscription();
 if(!sub)sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:decodeKey(VAPID_PUBLIC_KEY)});
 const r=await fetch('/api/push/subscribe',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(sub)});
 status.textContent=r.ok?'اعلان‌ها فعال شدند 🌈':'ثبت اعلان ناموفق بود.';
 }catch(e){status.textContent='فعال‌سازی ناموفق بود؛ تنظیمات سرور را بررسی کن.';}});
