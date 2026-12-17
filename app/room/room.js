/* ---- 📡 the live exam room on its own page (…/room/): sign in with the school account, find the room site in the library's
   settings, then the same central view as in BEE (68c_roomview.js), full screen, refreshing by itself. ---- */
const LIB = window.BEE_LIB || null;
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
let toastT; function toast(m, ms){ const t = $("#toast"); t.textContent = m; t.classList.add("on"); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("on"), ms || 3500); }
const BASE = new URL("../", location.href);              // BEE itself (vendor/, auth.html)
const SCOPES = ["User.Read", "https://graph.microsoft.com/Sites.Selected"];
const MS = {
  app: null, account: null, tok: null,
  async ready(){
    if(LIB.fake || this.app) return;
    if(!window.msal) await new Promise((res, rej) => { const s = document.createElement("script"); s.src = new URL("vendor/msal-browser.min.js", BASE).href; s.onload = res; s.onerror = () => rej(new Error("The Microsoft sign-in couldn't load. Check the internet connection.")); document.head.appendChild(s); });
    this.app = new msal.PublicClientApplication({ auth: { clientId: LIB.clientId, authority: "https://login.microsoftonline.com/" + LIB.tenantId, redirectUri: new URL(LIB.redirectUri || "auth.html", BASE).href }, cache: { cacheLocation: "localStorage" } });
    await this.app.initialize(); this.account = this.app.getAllAccounts()[0] || null;
  },
  async signIn(){
    if(LIB.fake) return (this.account = { name: LIB.fake.user.name, username: LIB.fake.user.id });
    await this.ready(); const r = await this.app.loginPopup({ scopes: SCOPES, prompt: "select_account" }); this.account = r.account; this.app.setActiveAccount(r.account); return r.account;
  },
  async token(){
    if(LIB.fake) return LIB.fake.token;
    if(this.tok && this.tok.exp > Date.now() + 120e3) return this.tok.v;
    await this.ready(); const a = this.account || this.app.getAllAccounts()[0]; if(!a) throw new Error("Please sign in.");
    const r = await this.app.acquireTokenSilent({ scopes: SCOPES, account: a });    // no pop-up while refreshing by itself
    this.tok = { v: r.accessToken, exp: r.expiresOn ? +new Date(r.expiresOn) : Date.now() + 30 * 60e3 }; return this.tok.v;
  }
};
async function rg(path, opt){
  opt = opt || {}; let t;
  try{ t = await MS.token(); }catch(e){ gate("Your sign-in has expired."); throw new Error("Please sign in again."); }
  const r = await fetch("https://graph.microsoft.com/v1.0" + path, { method: opt.method || "GET", body: opt.body == null ? undefined : opt.body, headers: Object.assign({ Authorization: "Bearer " + t }, opt.body == null ? {} : { "Content-Type": opt.raw ? "application/json" : "application/json" }) });
  if(r.status === 404 && opt.allow404) return null;
  if(!r.ok){ let m = ""; try{ m = (await r.json()).error.message; }catch(_){} throw new Error((r.status === 403 ? "No access to the exam-room site. " : "SharePoint said " + r.status + ". ") + m); }
  if(opt.text) return r.text();
  const x = await r.text(); try{ return x ? JSON.parse(x) : null; }catch(_){ return null; }
}
let CFG = null; const ROOMCFG = () => CFG;
const roomMe = () => (MS.account && (MS.account.name || MS.account.username)) || "a proctor";
/*__VIEW__*/
function zipStore(files){
  const crcT = zipStore.t || (zipStore.t = Array.from({ length: 256 }, (_, n) => { let c = n; for(let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; }));
  const crc = d => { let c = 0xFFFFFFFF; for(let i = 0; i < d.length; i++) c = crcT[(c ^ d[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  const enc = new TextEncoder(), parts = [], central = []; let off = 0;
  const d = new Date(), dt = ((d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1)) & 0xFFFF, dd = (((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()) & 0xFFFF;
  for(const f of files){
    const nm = enc.encode(f.name), c = crc(f.data), h = new DataView(new ArrayBuffer(30));
    [[0, 0x04034b50, 4], [4, 20, 2], [6, 0x0800, 2], [8, 0, 2], [10, dt, 2], [12, dd, 2], [14, c, 4], [18, f.data.length, 4], [22, f.data.length, 4], [26, nm.length, 2], [28, 0, 2]].forEach(([o, v, s]) => s === 4 ? h.setUint32(o, v, true) : h.setUint16(o, v, true));
    parts.push(new Uint8Array(h.buffer), nm, f.data);
    const cd = new DataView(new ArrayBuffer(46));
    [[0, 0x02014b50, 4], [4, 20, 2], [6, 20, 2], [8, 0x0800, 2], [10, 0, 2], [12, dt, 2], [14, dd, 2], [16, c, 4], [20, f.data.length, 4], [24, f.data.length, 4], [28, nm.length, 2], [30, 0, 2], [32, 0, 2], [34, 0, 2], [36, 0, 2], [38, 0, 4], [42, off, 4]].forEach(([o, v, s]) => s === 4 ? cd.setUint32(o, v, true) : cd.setUint16(o, v, true));
    central.push(new Uint8Array(cd.buffer), nm);
    off += 30 + nm.length + f.data.length;
  }
  const cs = central.reduce((a, x) => a + x.length, 0), end = new DataView(new ArrayBuffer(22));
  [[0, 0x06054b50, 4], [4, 0, 2], [6, 0, 2], [8, files.length, 2], [10, files.length, 2], [12, cs, 4], [16, off, 4], [20, 0, 2]].forEach(([o, v, s]) => s === 4 ? end.setUint32(o, v, true) : end.setUint16(o, v, true));
  return new Blob([...parts, ...central, new Uint8Array(end.buffer)], { type: "application/zip" });
}

function gate(msg, err){ $("#gate").classList.remove("hidden"); $("#app").classList.add("hidden"); if(msg) $("#gateMsg").textContent = msg; $("#gateErr").textContent = err || ""; }
async function go(){
  const a = MS.account; $("#who").textContent = a ? (a.name || a.username) : "";
  try{
    const u = new URL(LIB.siteUrl), site = (await rg(`/sites/${u.hostname}:${u.pathname.replace(/\/$/, "")}?$select=id`)).id;
    const txt = await rg(`/sites/${site}/drive/root:/${encodeURIComponent("BEE Library")}/settings.json:/content`, { text: true });
    let st = null; try{ st = JSON.parse(txt); if(typeof st === "string") st = JSON.parse(st); }catch(_){}
    CFG = st && st.room;
    if(!CFG) return gate("The exam room isn't set up yet: the admin does it once in BEE › 📚 Library › ⚙️ Library settings › 📡 Live exam room.");
  }catch(e){ return gate("Couldn't read the library's settings.", e.message); }
  $("#gate").classList.add("hidden"); $("#app").classList.remove("hidden");
  const h = decodeURIComponent(location.hash.slice(1)); ROOM.room = h ? h : null;
  roomPoll();
}
ROOM.box = "#app";
ROOM.onRoom = () => { history.replaceState(null, "", ROOM.room === null ? location.pathname + location.search : "#" + encodeURIComponent(ROOM.room)); };
ROOM.onCollect = files => Promise.all(files.map(async f => ({ name: f.name, data: new Uint8Array(await f.arrayBuffer()) }))).then(fs => {
  const a = document.createElement("a"); a.href = URL.createObjectURL(zipStore(fs)); a.download = "answers_" + (ROOM.room || "room").replace(/[^\w -]+/g, "") + "_" + new Date().toISOString().slice(0, 10) + ".zip";
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  toast(`📥 ${files.length} sealed answer file${files.length === 1 ? "" : "s"} in a ZIP. Open them in BEE › 📥 Student answers.`, 7000);
});
window.addEventListener("hashchange", () => { const h = decodeURIComponent(location.hash.slice(1)); ROOM.room = h || null; roomDraw(); });
$("#signIn").onclick = async () => { $("#gateErr").textContent = ""; try{ await MS.signIn(); await go(); }catch(e){ $("#gateErr").textContent = /cancel/i.test(String(e && (e.errorCode || e.message))) ? "The sign-in window was closed." : (e.message || String(e)); } };
$("#fsBtn").onclick = () => { if(document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen && document.documentElement.requestFullscreen(); };
$("#bigBtn").onclick = () => { document.body.classList.toggle("big"); try{ localStorage.setItem("beeRoomBig", document.body.classList.contains("big") ? "1" : ""); }catch(_){} };
try{ if(localStorage.getItem("beeRoomBig")) document.body.classList.add("big"); }catch(_){}
setInterval(() => { $("#clock").textContent = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }); }, 1000);
(async () => {
  if(!LIB || LIB.mode !== "sharepoint") return gate("The live exam room works with the school's SharePoint library. Open it from the BEE with the library on SharePoint.", ""), $("#signIn").classList.add("hidden");
  try{ await MS.ready(); if(LIB.fake ? false : MS.account){ await go(); } }catch(e){ $("#gateErr").textContent = e.message; }
})();
