self.addEventListener('install',e=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('push',e=>{let d={title:'برنامه‌یار 🌈',body:'وقت انجام یکی از کارهاست!'};try{d=e.data.json()}catch(_){}e.waitUntil(self.registration.showNotification(d.title,{body:d.body,icon:'/static/icon-192.png',data:{url:'/'}}));});
self.addEventListener('notificationclick',e=>{e.notification.close();e.waitUntil(clients.openWindow('/'));});
