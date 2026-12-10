const V='pocketpy-v4',SHELL=['./','index.html','app.js','worker.js','manifest.json','icon.svg'];
let waiters=[],replies=[];
self.addEventListener('install',e=>{e.waitUntil(caches.open(V).then(c=>Promise.allSettled(SHELL.map(f=>c.add(f)))));self.skipWaiting()});
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!=V).map(x=>caches.delete(x)))).then(()=>clients.claim())));
self.addEventListener('message',e=>{const d=e.data;
  if(d.type=='reply'){const f=waiters.shift();f?f(d.text):replies.push(d.text)}
  if(d.type=='reset'){waiters=[];replies=[]}});
self.addEventListener('fetch',e=>{
  const r=e.request,u=new URL(r.url);
  if(u.pathname.endsWith('/input-wait')){e.respondWith(new Promise(res=>{const f=t=>res(new Response(t));replies.length?f(replies.shift()):waiters.push(f)}));return}
  if(r.method!=='GET'||r.headers.has('range'))return;
  e.respondWith(fetch(r).then(res=>{if(res.ok||res.type==='opaque'){const cp=res.clone();caches.open(V).then(c=>c.put(r,cp))}return res})
    .catch(()=>caches.match(r).then(h=>h||(r.mode==='navigate'?caches.match('index.html'):Response.error()))));
});
