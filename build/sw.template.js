// Exam Builder service worker — makes the app work offline and update itself.
const CORE_CACHE = "bee-core-__CORE_VERSION__";   // "bee-" (was "eb-"): drops copies saved through a redirect
const LAZY_CACHE = "bee-lazy-__LAZY_VERSION__";
const CORE = __CORE__;
const LAZY = __LAZY__;   // photo reader + extra fonts: fetched in the background after install

// 🧹 some hosts (Cloudflare) tidy addresses (index.html → /, guide.html → /guide). Safari won't show a saved page
// that came through a redirect, so every copy is saved clean.
const clean = async r => r && r.redirected ? new Response(await r.blob(), { status: r.status, statusText: r.statusText, headers: r.headers }) : r;
const save = async (c, u) => {
  const r = await fetch(new Request(u, { cache: "reload" }));
  if(!r.ok) throw new Error(u + " " + r.status);
  await c.put(u, await clean(r));
};

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CORE_CACHE).then(c => Promise.all(CORE.map(u => save(c, u)))));
});
self.addEventListener("activate", e => {
  e.waitUntil((async () => {
    for(const k of await caches.keys()) if(k !== CORE_CACHE && k !== LAZY_CACHE) await caches.delete(k);
    await self.clients.claim();
    const c = await caches.open(LAZY_CACHE);
    for(const u of LAZY){ try{ if(!(await c.match(u))) await save(c, u); }catch(_){ } }
  })());
});
self.addEventListener("message", e => { if(e.data === "skipWaiting") self.skipWaiting(); });
self.addEventListener("fetch", e => {
  const req = e.request;
  if(req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  if(/\/guide\//.test(new URL(req.url).pathname)) return;     // 📖 the illustrated guide (pages + clips): straight from the website
  // 📂 the student page (…/student/): the newest from the website, or the saved copy when offline — never BEE itself
  if(req.mode === "navigate" && /\/student\/(index\.html)?$/.test(new URL(req.url).pathname)){
    e.respondWith((async () => {
      try{ const res = await clean(await fetch(req)); if(res.ok){ const c = await caches.open(LAZY_CACHE); c.put("student/index.html", res.clone()); } return res; }
      catch(err){ return (await clean(await caches.match("student/index.html"))) || (await clean(await caches.match("student/player.html"))) || Response.error(); }
    })());
    return;
  }
  e.respondWith((async () => {
    const hit = await caches.match(req, { ignoreSearch: true });
    if(hit) return clean(hit);
    if(req.mode === "navigate"){ const idx = await caches.match("index.html"); if(idx) return clean(idx); }
    try{
      const res = await clean(await fetch(req));
      if(res.ok){ const c = await caches.open(LAZY_CACHE); c.put(req, res.clone()); }
      return res;
    }catch(err){
      if(req.mode === "navigate"){ const idx = await caches.match("index.html"); if(idx) return clean(idx); }
      throw err;
    }
  })());
});
