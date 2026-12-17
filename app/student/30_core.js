/* ================= BEE · student computer version =================
   One file, no internet. The exam inside is locked with the start code; answers are sealed for the teacher. */
let EXAM = /*__EXAM__*/null;            // filled in by BEE when the teacher downloads this file
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
// the test's clock: the computer's clock, corrected if someone sets it back during the test (ST.clockFix), so the time can't be stretched
const now = () => Date.now() + ((ST && ST.clockFix) || 0);
let CLK = null;
function clockCheck(){
  if(!ST || ST.endedAt){ CLK = null; return; }
  const w = Date.now(), pf = performance.now();
  if(CLK){
    const dw = w - CLK.w, dp = pf - CLK.p;
    if(dw < dp - 60000){ const back = Math.round(dp - dw); ST.clockFix = (ST.clockFix || 0) + back; logEv("clock moved back", { min: Math.round(back / 60000) }); }
    // put right again (by hand, or the computer's own time sync): the earlier correction is undone, never more — so no time is lost
    else if(dw > dp + 60000 && ST.clockFix > 0){ const fwd = Math.min(ST.clockFix, Math.round(dw - dp)); ST.clockFix -= fwd; ST.lastSeen = Math.min(ST.lastSeen || 0, now()); logEv("clock put right", { min: Math.round(fwd / 60000) }); }
  }
  CLK = { w, p: pf };
  const t = now();   // set back while the test was closed: the last time the test saw is the floor
  if(ST.lastSeen && t < ST.lastSeen - 60000){ const back = ST.lastSeen - t; ST.clockFix = (ST.clockFix || 0) + back; logEv("clock moved back", { min: Math.round(back / 60000), closed: true }); }
  ST.lastSeen = Math.max(ST.lastSeen || 0, now());
}
let PAPER = null;      // the decrypted question paper
let CK = null;         // AES key from the start code (keeps the saved answers private on this computer)
let ST = null;         // everything the student did
let dirty = false;

function toast(msg, ms){
  const t = $("#toast"); t.textContent = msg; t.classList.remove("hidden");
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.add("hidden"), ms || 3200);
}
function show(id){ ["#scrStart", "#scrExam", "#scrEnded"].forEach(s => $(s).classList.toggle("hidden", s !== id)); }
function openM(id){ $(id).classList.remove("hidden"); }
function closeM(id){ $(id).classList.add("hidden"); }
document.addEventListener("click", e => { const c = e.target.closest("[data-close]"); if(c) c.closest(".modal").classList.add("hidden"); });
function hm(ms){ const d = new Date(ms); return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0"); }
function dur(ms){ const s = Math.max(0, Math.round(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return (h ? h + ":" + String(m).padStart(2, "0") : m) + ":" + String(x).padStart(2, "0"); }
function logEv(kind, extra){ if(!ST) return; ST.log.push(Object.assign({ t: now(), kind }, extra || {})); dirty = true; }

/* ---- storage on this computer (IndexedDB, with localStorage as a fallback) ---- */
const DB = (() => {
  let dbp = null;
  const open = () => dbp || (dbp = new Promise((res, rej) => {
    try{ const r = indexedDB.open("bee-student", 1); r.onupgradeneeded = () => r.result.createObjectStore("kv"); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }catch(e){ rej(e); }
  }));
  const tx = (mode, fn) => open().then(db => new Promise((res, rej) => { const t = db.transaction("kv", mode), s = t.objectStore("kv"), r = fn(s); t.oncomplete = () => res(r && r.result); t.onerror = () => rej(t.error); }));
  return {
    async get(k){ try{ return await tx("readonly", s => s.get(k)); }catch(_){ try{ const v = localStorage.getItem("bee:" + k); return v ? JSON.parse(v) : undefined; }catch(e){ return undefined; } } },
    async set(k, v){ try{ await tx("readwrite", s => s.put(v, k)); return true; }catch(_){ try{ localStorage.setItem("bee:" + k, JSON.stringify(v)); return true; }catch(e){ console.warn(e); return false; } } },
    // can answers be kept on this device? Not inside some file previews (iPad Files, apps that preview attachments)
    async works(){ const k = "probe:" + Math.random(); if(!(await this.set(k, 1))) return false; return (await this.get(k)) === 1; }
  };
})();
const RUN = () => "run:" + EXAM.examId, DONE = () => "done:" + EXAM.examId;

/* drawings' pictures are kept apart from the rest, locked once when a drawing changes: the save every 3 s stays small and quick */
let PICS = {};                                   // picture id → locked picture
const PICS_K = () => "pics:" + EXAM.examId;
const drawBlocks = () => { const out = []; for(const A of Object.values((ST && ST.answers) || {})) for(const ar of Object.values(A.areas || {})) for(const b of ar || []) if(b && b.t === "draw") out.push(b); return out; };
const lightST = () => JSON.parse(JSON.stringify(ST, (k, v) => k === "png" ? undefined : v));
async function savePics(){
  const used = new Set(); let ch = false;
  for(const b of drawBlocks()){ if(!b.png){ delete b.pid; continue; }
    if(!b.pid || !PICS[b.pid]){ b.pid = b.pid || "p" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); PICS[b.pid] = await BC.lock(CK, b.png); ch = true; }
    used.add(b.pid); }
  for(const k of Object.keys(PICS)) if(!used.has(k)){ delete PICS[k]; ch = true; }
  if(ch) await DB.set(PICS_K(), PICS);
}
// after reopening (or carrying on from a backup): the pictures come back from where they were kept
async function restorePics(src){
  PICS = Object.assign({}, (await DB.get(PICS_K())) || {}, src || {});
  for(const b of drawBlocks()) if(b.pid && !b.png && PICS[b.pid]){ try{ b.png = await BC.unlock(CK, PICS[b.pid]); }catch(e){ console.warn("picture", e); } }
  if(src && Object.keys(src).length) await DB.set(PICS_K(), PICS);
}
/* the same test opened in a second window: the newest window carries on, the older one stops saving and says so */
const ME = Math.random().toString(36).slice(2);
let MINE = 0, ELSEWHERE = false;
async function otherWindow(){
  if(!ST || !MINE || ELSEWHERE) return ELSEWHERE;
  const cur = await DB.get(RUN());
  if(cur && cur.owner && cur.owner !== ME && (cur.claimed || 0) > MINE){ elsewhere(); return true; }
  return false;
}
function elsewhere(){
  if(ELSEWHERE) return; ELSEWHERE = true;
  try{ guardStop(); }catch(_){}
  try{ if(window.mathVirtualKeyboard) mathVirtualKeyboard.hide(); }catch(_){}
  ["#scrLock", "#scrTimeUp", "#scrBreak"].forEach(s => { const e = $(s); if(e) e.classList.add("hidden"); });
  const d = document.createElement("div"); d.className = "screen elsewhere"; d.id = "scrElsewhere";
  d.innerHTML = `<div class="box"><div class="bee">🪟</div><h1>This test is open in another window</h1><p>Carry on in the other window: your answers are there. You can close this one.</p></div>`;
  document.body.appendChild(d);
}
try{ const bc = new BroadcastChannel("bee-test"); bc.onmessage = e => { if(EXAM && e.data && e.data.examId === EXAM.examId && e.data.me !== ME) setTimeout(otherWindow, 400); }; window.__beeBC = bc; }catch(_){}
setInterval(() => { if(ST && !ST.endedAt && !dirty) otherWindow(); }, 3000);
let saving = false;
async function saveNow(){
  if(!ST || !CK || saving || ELSEWHERE) return;
  if(await otherWindow()) return;
  saving = true;
  try{
    dirty = false; ST.savedAt = now();
    await savePics();
    const box = await BC.lock(CK, lightST());
    const kept = await DB.set(RUN(), { name: ST.name, startedAt: ST.startedAt, ended: !!ST.endedAt, box, owner: ME, claimed: MINE });
    if(!kept){ $("#bSaved").textContent = "⚠ NOT saved on this device"; $("#bSaved").classList.add("bad"); $("#bSaved").title = "This file is open in a preview, so answers can't be kept here. Ask your teacher."; if(window.backupTick) backupTick(box); return; }
    $("#bSaved").classList.remove("bad");
    if(window.backupTick) backupTick(box);
    $("#bSaved").textContent = "✓ Saved " + hm(ST.savedAt) + " on this computer" + (typeof saveDir !== "undefined" && saveDir && window.lastFolderSave ? " · copy in " + saveDir.name + " " + hm(lastFolderSave) : "");
    $("#bSaved").title = typeof saveDir !== "undefined" && saveDir ? "Saved on this computer every few seconds, and a backup copy goes to " + saveDir.name + " every minute." : "Saved on this computer every few seconds. Your teacher can also keep a copy on a USB stick or folder.";
  }catch(e){ console.error(e); $("#bSaved").textContent = "⚠ Not saved"; }
  finally{ saving = false; }
}
setInterval(() => { if(dirty) saveNow(); }, 3000);
document.addEventListener("visibilitychange", () => { if(document.visibilityState === "hidden" && dirty) saveNow(); });
window.addEventListener("pagehide", () => { if(dirty) saveNow(); });
function changed(){ dirty = true; }

/* ---- time ---- */
function allowedMs(){ return EXAM.timeMin ? (EXAM.timeMin + (ST.extraMin || 0)) * 60000 + (ST.backMs || 0) : 0; }   // backMs: lock time given back, to the second
// rest breaks pause the clock: finished breaks are in ST.paused (ms); a break in progress started at ST.breakAt
function leftMs(){ if(typeof SECS === "function" && SECS() && ST.sec) return secLeftMs(); return ST.startedAt + allowedMs() + (ST.paused || 0) + (ST.breakAt ? now() - ST.breakAt : 0) - now(); }
