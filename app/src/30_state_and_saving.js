/* ⚠️ an unexpected error: offer to report it, with the details copied for the feedback form */
(() => {
  const FORM = "https://forms.cloud.microsoft/r/KXXUcfCRvs", seen = new Set(); let last = "";
  const ignore = (msg, src) => !msg || /ResizeObserver loop|^Script error\.?$|AbortError|NotAllowedError|The user aborted|Failed to fetch|NetworkError|Load failed/i.test(msg)
    || /^(chrome|moz|safari(-web)?)-extension:/.test(src || "");
  function report(msg, src, stack){
    if(ignore(msg, src) || seen.has(msg)) return; seen.add(msg);
    const where = location.protocol === "file:" ? "offline file" : (matchMedia("(display-mode: standalone)").matches ? "installed app" : "website");
    last = ["BEE " + (typeof BEE_VERSION !== "undefined" ? BEE_VERSION : "") + " (build " + (typeof BEE_BUILD !== "undefined" ? BEE_BUILD : "?") + ") · " + where, new Date().toString(), navigator.userAgent, "", msg, src || "", (stack || "").split("\n").slice(0, 6).join("\n")].join("\n");
    const bar = document.getElementById("errBar"); if(bar) bar.classList.remove("hidden");
  }
  window.__beeError = report;
  addEventListener("error", e => report(e.message, e.filename ? e.filename + ":" + e.lineno : "", e.error && e.error.stack));
  addEventListener("unhandledrejection", e => { const r = e.reason || {}; report(r.message || String(r), "", r.stack); });
  addEventListener("DOMContentLoaded", wire); if(document.readyState !== "loading") setTimeout(wire, 0);
  function wire(){
    const go = document.getElementById("errReport"), x = document.getElementById("errClose"); if(!go || go.__w) return; go.__w = 1;
    go.onclick = async () => {
      let copied = false; try{ await navigator.clipboard.writeText(last); copied = true; }catch(_){}
      window.open(FORM, "_blank", "noopener");
      if(typeof toast === "function") toast(copied ? "The details are copied: paste them into the form (Ctrl/⌘ + V)." : "Please describe what you were doing in the form.", 6000);
      document.getElementById("errBar").classList.add("hidden");
    };
    x.onclick = () => document.getElementById("errBar").classList.add("hidden");
  }
})();
/* ---------------- state ---------------- */
const defaults = () => ({
  d: {
    title: "Semester 1 Exam", subtitle: "", year: "", subject: "", subjectSub: "", duration: "2 hrs",
    teacher: "", className: "", date: "", totalOverride: "",
    instructions: "Write all answers clearly, legibly and neatly using a blue or black ink pen.\nYou may use pencils for drawing if needed.\nWrite your answers on the lined paper provided.\nFor multiple-choice questions, you may highlight the chosen answer directly on the exam paper.",
    school: "The Hive Academy", paper: "a4", fontSize: "11", accent: "#2E2E2E",
    lineSpacing: "1", largePrint: false, answerMode: "paper",
    showMarks: true, nameEveryPage: true, sectionNewPage: false,
    endMarker: true, scoreTable: true, bigInline: true, justify: true
  },
  logo: { src: DEFAULT_LOGO, w: DEFAULT_LOGO_SIZE[0], h: DEFAULT_LOGO_SIZE[1], isDefault: true },
  items: []
});
let S = defaults();
let uid = 1;
let lastEdited = null;
const nid = () => "i" + Date.now().toString(36) + (uid++);

/* browser autosave: IndexedDB (room for photos), localStorage as fallback */
const IDB = {
  db: null,
  open(){ return this.db || (this.db = new Promise((res, rej) => { try{ const r = indexedDB.open("examBuilder", 1); r.onupgradeneeded = () => r.result.createObjectStore("kv"); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }catch(e){ rej(e); } })); },
  async get(k){ const db = await this.open(); return new Promise((res, rej) => { const q = db.transaction("kv").objectStore("kv").get(k); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); },
  async set(k, v){ const db = await this.open(); return new Promise((res, rej) => { const t = db.transaction("kv", "readwrite"); t.objectStore("kv").put(v, k); t.oncomplete = () => res(); t.onerror = () => rej(t.error); }); },
  async del(k){ const db = await this.open(); return new Promise(res => { const t = db.transaction("kv", "readwrite"); t.objectStore("kv").delete(k); t.oncomplete = () => res(); t.onerror = () => res(); }); }
};
/* ---------- 🕰️ version history: copies of the exam kept in this browser ---------- */
const VERS_MAX = 30, VERS_BYTES = 60e6;
let versLastAt = 0, versLastSig = "";
async function keepVersion(reason){
  if(window.__wiped) return;
  try{
    if(!S.items.length && !S.d.title) return;
    const snap = snapshot(), json = JSON.stringify(snap), sig = json.length + ":" + strHash(json);
    const meta = { title: S.d.title || "Untitled exam", file: proj.name || "", nq: S.items.filter(i => i.type === "q").length };   // read now, before anything changes
    if(sig === versLastSig) return;                         // nothing changed since the last copy
    const list = (await IDB.get("versions")) || [];
    if(list.length && list[0].sig === sig){ versLastSig = sig; return; }
    const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    await IDB.set("v:" + id, json);
    list.unshift(Object.assign({ id, at: Date.now(), reason, sig, bytes: json.length }, meta));
    let total = 0; const keep = [];
    for(const v of list){ total += v.bytes || 0; if(keep.length < VERS_MAX && (total <= VERS_BYTES || !keep.length)) keep.push(v); else await IDB.del("v:" + v.id); }
    await IDB.set("versions", keep);
    versLastAt = Date.now(); versLastSig = sig;
  }catch(e){ console.warn("version not kept", e); }
}
async function openHistory(){
  const list = (await IDB.get("versions").catch(() => null)) || [];
  const day = t => { const d = new Date(t), n = new Date(); const y = new Date(n); y.setDate(n.getDate() - 1);
    return d.toDateString() === n.toDateString() ? "Today" : d.toDateString() === y.toDateString() ? "Yesterday" : d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" }); };
  $("#histList").innerHTML = list.length ? list.map(v => `<div class="hist-row" data-v="${v.id}" data-at="${v.at}">
      <div class="hist-when"><b>${day(v.at)}</b> ${hhmm(v.at)}</div>
      <div class="hist-what"><b>${esc(v.title)}</b> · ${v.nq} question${v.nq === 1 ? "" : "s"}${v.file ? ` · <span class="hint">${esc(v.file)}</span>` : ""}<div class="hint">${esc(v.reason)}</div></div>
      <div class="hist-act"><button class="btn sm" data-hdl>⬇</button><button class="btn sm primary" data-hrestore>Restore</button></div></div>`).join("")
    : `<p class="hint">No earlier versions yet. BEE keeps a copy every few minutes while you work, and before pasting, opening another file or clearing.</p>`;
  openModal("#histModal");
}
document.getElementById("histList").addEventListener("click", async e => {
  const row = e.target.closest("[data-v]"); if(!row) return;
  const json = await IDB.get("v:" + row.dataset.v).catch(() => null); if(!json){ toast("That version is no longer available"); return; }
  const o = JSON.parse(json);
  if(e.target.closest("[data-hdl]")){
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([json], { type: "application/json" }));
    const t = new Date(+row.dataset.at); a.download = fileStem(o.d && o.d.title || "exam", t.toISOString().slice(0, 10), String(t.getHours()).padStart(2, "0") + "h" + String(t.getMinutes()).padStart(2, "0")) + ".exam.json"; a.click(); return;
  }
  if(e.target.closest("[data-hrestore]")){
    await keepVersion("Before restoring an earlier version");
    applyState(o); saveLocal(); $("#histModal").classList.remove("open");
    toast("Earlier version restored — your work just before is kept in 🕰️ History too");
  }
});
document.getElementById("btnHistory").onclick = () => openHistory();
setInterval(() => { if(S.items.length && (S.savedAt || 0) > versLastAt && Date.now() - versLastAt > 5 * 60000) keepVersion("Saved while you worked"); }, 60000);
function snapshot(){
  const used = new Set(); S.items.forEach(it => [it.text, it.answer].concat((it.subs || []).flatMap(sb => [sb.text, sb.answer])).forEach(t => String(t || "").split("\n").forEach(l => { const m = l.match(RE_IMG); if(m) used.add(m[1]); })));
  const items = S.items.map(it => it.pics && Object.keys(it.pics).some(k => !used.has(k)) ? Object.assign({}, it, { pics: Object.fromEntries(Object.entries(it.pics).filter(([k]) => used.has(k))) }) : it);
  // 🎙️ the teacher's recordings travel with the exam (kept outside d/items, so undo and typing never copy them)
  const audio = S.audio && Object.keys(S.audio).length ? S.audio : undefined;
  return { app: "exam-builder", version: 2, savedAt: S.savedAt || Date.now(), d: S.d, logo: S.logo.isDefault ? { isDefault: true } : S.logo, items, audio };
}
async function loadLocal(){
  let o = null;
  try{ o = await IDB.get("state"); }catch(e){}
  if(!o){ try{ const raw = localStorage.getItem(STORE_KEY); if(raw) o = JSON.parse(raw); }catch(e){} }
  return o;
}
function mergeState(o){
  const base = defaults();
  const out = { d: Object.assign(base.d, o.d || {}), logo: o.logo || base.logo, items: Array.isArray(o.items) ? o.items : [], savedAt: o.savedAt || 0,
    audio: o.audio && typeof o.audio === "object" && !Array.isArray(o.audio) ? o.audio : {} };
  if(out.logo && out.logo.isDefault) out.logo = base.logo;
  if(!out.d.accentChosen && /^#b5892e$/i.test(out.d.accent || "")) out.d.accent = defaults().d.accent;
  // #3: numbering is now set on each part card. An exam saved with the old whole-exam switch ("Restart numbering in
  // each part") opens with every part set to start again at 1, so its numbers don't change.
  if(out.d.restartNumbering){ out.items.forEach(x => { if(x.type === "section") x.restart = true; }); }
  delete out.d.restartNumbering;
  uniqueIds(out.items);
  return out;
}
// Every question needs its own id: its number, answer, pictures and recordings are kept by id. Files made or
// edited outside BEE (an AI, a copied file) can repeat ids, and then questions share one number (47, 47, 47…).
// A repeated id gets a fresh one (the first keeps it); (a)/(b) parts get their own within their question.
function uniqueIds(items){
  const seen = new Set(); let fixed = 0;
  for(const it of items){
    if(!it || typeof it !== "object") continue;
    if(!it.id || seen.has(it.id)){ it.id = nid(); fixed++; }
    seen.add(it.id);
    if(Array.isArray(it.subs)){ const ss = new Set(); for(const sb of it.subs){ if(!sb || typeof sb !== "object") continue; if(sb.id && ss.has(sb.id)){ sb.id = nid(); fixed++; } if(sb.id) ss.add(sb.id); } }
  }
  return fixed;
}
let saveT;
// BEE open twice (two tabs, or a tab and the installed app): both copies are told, so one can be saved and closed
(() => {
  if(!("BroadcastChannel" in window)) return;
  const ch = new BroadcastChannel("bee-tabs"), me = Math.random().toString(36).slice(2), others = new Set();
  let dismissed = false;
  const show = () => { const b = document.getElementById("tabsBanner"); if(b) b.classList.toggle("hidden", !others.size || dismissed); };
  ch.onmessage = e => {
    const m = e.data || {}; if(m.id === me) return;
    if(m.t === "hello"){ others.add(m.id); ch.postMessage({ t: "here", id: me }); dismissed = false; }
    else if(m.t === "here"){ others.add(m.id); }
    else if(m.t === "bye"){ others.delete(m.id); }
    show();
  };
  ch.postMessage({ t: "hello", id: me });
  addEventListener("pagehide", () => ch.postMessage({ t: "bye", id: me }));
  const wire = () => { const ok = document.getElementById("tabsBannerOk"); if(ok) ok.onclick = () => { dismissed = true; show(); }; show(); };
  if(document.readyState === "loading") addEventListener("DOMContentLoaded", wire); else wire();
  window.__otherTabs = () => others.size;
})();
// icon-only buttons (↩️, ↑, B, ✓…) get a spoken name from their tooltip, for screen readers — also ones added later
(() => {
  const letters = s => (s || "").replace(/[^\p{L}\p{N}]/gu, "");
  const name = root => (root.querySelectorAll ? root : document).querySelectorAll("button[title]:not([aria-label]), summary[title]:not([aria-label]), a[title]:not([aria-label])").forEach(el => {
    if(letters(el.textContent).length < 2) el.setAttribute("aria-label", el.title.replace(/\s*[—(].*$/, "").trim() || el.title);
  });
  let queued = false;
  const run = () => { queued = false; name(document); };
  new MutationObserver(() => { if(!queued){ queued = true; requestAnimationFrame(run); } }).observe(document.documentElement, { childList: true, subtree: true });
  if(document.readyState !== "loading") run(); else addEventListener("DOMContentLoaded", run);
})();
// make the browser draw a box again (Safari sometimes leaves a just-shown panel blank until the next click)
function repaint(el){
  if(!el) return;
  el.style.transform = "translateZ(0)"; void el.offsetHeight;
  requestAnimationFrame(() => { el.style.transform = ""; void el.offsetHeight; });
}
// 🧹 shared computers: remove this teacher's exams from this browser (the school key and preferences stay)
async function wipeBrowser(){
  window.__wiped = true; clearTimeout(saveT); proj.dirty = false; proj.handle = null;
  try{
    const db = await IDB.open();
    const keys = await new Promise(res => { const q = db.transaction("kv").objectStore("kv").getAllKeys(); q.onsuccess = () => res(q.result || []); q.onerror = () => res([]); });
    for(const k of keys) if(!/^teacherKey/.test(String(k))) await IDB.del(k);
  }catch(e){ console.warn("wipe", e); }
  try{ localStorage.removeItem(STORE_KEY); }catch(_){}
}
document.addEventListener("click", e => { if(e.target.closest("[data-wipe]")){ e.preventDefault(); document.querySelectorAll(".modal.open").forEach(m => { if(m.id !== "startModal") m.classList.remove("open"); }); openModal("#wipeModal"); } });
document.addEventListener("click", async e => {
  if(!e.target.closest("#wipeGo")) return;
  await wipeBrowser(); location.reload();
});
let BROWSER_SAVE = "ok";      // how much of the exam this browser could keep: ok · noaudio · nopics · none
const BROWSER_LOST = { noaudio: "your voice recordings", nopics: "your pictures and recordings", none: "your exam" };
function saveLocal(clean){
  if(window.__wiped || window.__libEdit) return;   // ✏️ a library question is in the editor: the exam is put aside, untouched
  S.savedAt = Date.now(); if(!clean) proj.dirty = true; updateChip();
  clearTimeout(saveT);
  saveT = setTimeout(async () => {
    const snap = snapshot();
    // the browser copy: whole (IndexedDB), or a smaller copy in localStorage without recordings, or without pictures, or none at all
    const was = BROWSER_SAVE;
    try{ await IDB.set("state", snap); BROWSER_SAVE = "ok"; }
    catch(e){ try{ const s2 = Object.assign({}, snap); delete s2.audio; localStorage.setItem(STORE_KEY, JSON.stringify(s2)); BROWSER_SAVE = snap.audio && Object.keys(snap.audio).length ? "noaudio" : "ok"; }
      catch(_){ try{ localStorage.setItem(STORE_KEY, JSON.stringify(Object.assign({}, snap, { audio: undefined, items: S.items.map(it => Object.assign({}, it, { img: null })) }))); BROWSER_SAVE = "nopics"; }
        catch(__){ BROWSER_SAVE = "none"; } } }
    if(was !== BROWSER_SAVE){ updateChip(); if(BROWSER_SAVE !== "ok" && !proj.handle) toast("⚠ This browser couldn't keep " + BROWSER_LOST[BROWSER_SAVE] + ". Save the exam to a file so nothing is lost.", 7000); }
  }, 400);
}

/* project file: chosen once, then overwritten every minute */
// Chrome/Edge can open and save files directly. Some school computers switch this off (a Chrome/Edge policy):
// the functions are still there but refuse. Then BEE uses the ordinary file window and downloads, and remembers it.
// It is remembered for 14 days only, so a school that changes the setting gets direct saving back.
const FS_BLOCK_KEY = "bee.fsBlocked", FS_BLOCK_DAYS = 14;
let FS_OK = typeof window.showSaveFilePicker === "function" && !(Date.now() - (+localStorage.getItem(FS_BLOCK_KEY) || 0) < FS_BLOCK_DAYS * 864e5);
// a refusal right after a real click = the computer blocks it (a refusal without a fresh click is only a timing problem)
const clicked = () => !navigator.userActivation || navigator.userActivation.isActive;
const fsRefused = (e, act) => !!e && act && (e.name === "SecurityError" || e.name === "NotAllowedError");
function fsOff(){ FS_OK = false; try{ localStorage.setItem(FS_BLOCK_KEY, String(Date.now())); }catch(_){} updateChip(); }
const proj = { handle: null, name: "", dirty: false, lastWrite: 0, perm: "none", writing: false };
const PTYPES = [{ description: "Exam project", accept: { "application/json": [".json"] } }];
function hhmm(t){ return new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }); }
/* ---- 💾 where is the work, really? (1a–1f) ----
   in a file   → 🟢 green: the latest changes are in the project file (or, without file access, in a downloaded copy)
   browser     → 🟠 orange: the latest changes are only in this browser's memory
   danger      → 🔴 red: not saving (permission lost, or a save failed), or only in the browser for more than 10 minutes */
const RISK_MS = 10 * 60000;
const hasWork = () => S.items.length > 0;
function saveState(){
  const last = +(localStorage.getItem("examBuilder.lastDownload") || 0);
  if(proj.handle){
    if(proj.perm !== "granted") return { k: "danger", why: "perm" };
    if(proj.failed) return { k: "danger", why: "failed" };
    if(!proj.dirty) return { k: "file" };
  }else if(!FS_OK && last && last >= (S.savedAt || 0)) return { k: "file", download: last };
  if(!hasWork()) return { k: "file", empty: true };
  if(!proj.unsavedSince) proj.unsavedSince = Date.now();
  if(proj.handle) return { k: "file", pending: true };            // a project file: it saves within a minute
  return { k: Date.now() - proj.unsavedSince > RISK_MS ? "danger" : "browser", why: "nofile" };
}
const agoText = t => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? "just now" : m === 1 ? "1 min ago" : m < 60 ? m + " min ago" : hhmm(t); };
const BASE_TITLE = document.title;
function updateChip(){
  const c = document.getElementById("saveChip"); if(!c) return;
  const st = saveState();
  if(st.k === "file" && !st.pending) proj.unsavedSince = 0;
  c.classList.remove("ok", "warn", "bad");
  let txt, cls;
  if(!proj.handle && BROWSER_SAVE !== "ok" && !st.empty){ txt = "🔴 " + (BROWSER_SAVE === "none" ? "Not saved" : "Not all saved") + " · " + (FS_OK ? "Save to a file" : "Download a copy"); cls = "bad"; }
  else if(st.k === "danger" && st.why === "perm"){ txt = "🔴 Not saving! Click to allow saving to " + proj.name; cls = "bad"; }
  else if(st.k === "danger" && st.why === "failed"){ txt = "🔴 Couldn't save to " + proj.name + " — click to try again"; cls = "bad"; }
  else if(proj.handle){ txt = proj.writing ? "Saving to " + proj.name + "…" : proj.dirty ? "🟢 " + proj.name + " · saving within a minute" : "🟢 Saved in " + proj.name + (proj.lastWrite ? " · " + agoText(proj.lastWrite) : ""); cls = proj.dirty ? "" : "ok"; }
  else if(st.k === "file"){ txt = st.empty ? "Nothing to save yet" : "🟢 Copy downloaded " + agoText(st.download) + " · also in this browser"; cls = st.empty ? "" : "ok"; }
  else { txt = (st.k === "danger" ? "🔴 " : "🟠 ") + "Only in this browser"; cls = st.k === "danger" ? "bad" : "warn"; }
  c.textContent = txt; if(cls) c.classList.add(cls);
  c.title = st.k === "browser" || st.k === "danger" && st.why === "nofile" ? "Your latest changes are kept only in this browser's memory. Clearing the browser, another computer or a full disk could lose them. Save to a file to be safe." : "Your project is saved automatically every minute";
  // the browser tab shows • while the latest changes are not in a file (like Word)
  const risky = st.k !== "file";
  const exam = ((S && S.d && (S.d.title || S.d.subject)) || "").trim();           // the exam's name first, so tabs can be told apart
  document.title = (risky ? "• " : "") + (exam ? exam + " · 🐝 BEE" : BASE_TITLE);
  // the banner nobody can miss: work only in the browser for more than 10 minutes, or saving has stopped
  const ban = document.getElementById("saveBanner");
  if(ban){
    const show = st.k === "danger";
    ban.classList.toggle("hidden", !show);
    if(show){
      $("#saveBannerText").innerHTML = st.why === "perm" ? `<b>BEE is not saving to ${esc(proj.name)}.</b> The browser needs your permission again.`
        : st.why === "failed" ? `<b>The last save to ${esc(proj.name)} failed.</b> Your changes are only in this browser.`
        : `<b>Your changes since ${hhmm(proj.unsavedSince)} are only in this browser</b>, not in a file. Clearing the browser or changing computer would lose them.`;
      $("#saveBannerGo").textContent = st.why === "perm" ? "Allow saving" : st.why === "failed" ? "Try again" : FS_OK ? "💾 Save to a file" : "💾 Download a copy";
    }
  }
}
// leaving with changes that are only in this browser: the browser asks "Leave site?" (not in automated tests)
function unsavedWork(){ return saveState().k !== "file"; }
setInterval(updateChip, 30000);
// ask the browser to keep BEE's storage (it can otherwise clear it when the disk is full)
try{ if(navigator.storage && navigator.storage.persist) navigator.storage.persisted().then(p => p || navigator.storage.persist()); }catch(_){}
async function writeProject(force){
  if(window.__libEdit) return;
  if(!proj.handle || proj.writing) return false;
  if(!force && !proj.dirty) return true;
  // take the file and the exam together, right now: if the teacher switches to another exam while this
  // save is still running, the old file still gets the old exam (never the new one)
  const h = proj.handle, name = proj.name, data = JSON.stringify(snapshot()), was = S.savedAt;
  try{
    proj.writing = true; updateChip();
    if(h.queryPermission){ const p = await h.queryPermission({ mode: "readwrite" }); if(proj.handle === h) proj.perm = p; if(p !== "granted") return false; }
    const w = await h.createWritable();
    await w.write(data);
    await w.close();
    if(proj.handle === h){ if(S.savedAt === was) proj.dirty = false; proj.lastWrite = Date.now(); proj.perm = "granted"; proj.failed = false; }
    return true;
  }catch(e){ console.error(e); if(proj.handle === h) proj.failed = true; toast("Couldn't save to " + name + ": " + (e.message || e)); return false; }
  finally{ proj.writing = false; updateChip(); }
}
// before BEE shows a different exam: save the current one into its own file, then let go of that file,
// so nothing (the minute autosave, switching windows, Ctrl+S) can write the next exam into it
async function leaveCurrentFile(){
  for(let i = 0; i < 40 && proj.writing; i++) await new Promise(r => setTimeout(r, 50));
  if(proj.handle && proj.dirty) await writeProject(true);
  proj.handle = null; proj.name = ""; proj.dirty = false; proj.perm = "none";
}
async function setHandle(h){
  proj.handle = h; proj.name = h ? h.name : ""; proj.perm = h ? "granted" : "none";
  try{ if(h) await IDB.set("handle", h); else await IDB.del("handle"); }catch(e){}
  updateChip();
}
function downloadProject(name){
  try{ localStorage.setItem("examBuilder.lastDownload", String(Date.now() + 1)); }catch(e){}
  setTimeout(updateChip, 50);
  setTimeout(updateChip, 50);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify(snapshot())], { type: "application/json" }));
  a.download = (name || fileName().replace(/\.pdf$/, "")) + ".exam.json";
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}
// Save as: first BEE's own little dialog (name the file), then the computer's folder picker where the browser has one
let svResolve = null, svOpts = {};
// file names: "/" "\\" "|" ":" become " - ", other characters computers refuse are dropped
// compact file names: words joined with "-", parts with "_", no brackets or spaces
// fileStem("Integrated Studies", "End-of-Term Examination", "Version A") → "Integrated-Studies_End-of-Term-Examination_Version-A"
const fileStem = (...parts) => {
  const ps = parts.flat().filter(Boolean).map(p => String(p).normalize("NFC")
    .replace(/[\\/:*?"<>|()\[\]{}#%&+,;=@!$'`~^]+/g, " ").trim().replace(/\s*[-–—]\s*/g, "-").replace(/\s+/g, "-").replace(/-+/g, "-").replace(/^[-.]+|[-.]+$/g, "")).filter(Boolean);
  if(!ps.length) return "exam";
  // a long title is shortened, never the end: the student's name and "answers", "backup"… always stay whole
  const rest = ps.slice(1).map(x => x.slice(0, 40).replace(/-$/, "")), room = Math.max(24, 110 - rest.reduce((t, x) => t + x.length + 1, 0));
  return [ps[0].slice(0, room).replace(/-$/, ""), ...rest].join("_");
};
// #20: every file of one exam starts the same way, subject, class/grade, then title, so they sort together:
// examStem({ subject: "Mathematics", className: "G8", title: "SemExam1" }) → "Mathematics_G8_SemExam1" (one piece, so a long
// title keeps fileStem's full room). Empty details are left out, and a subject or class already in the title isn't repeated.
const examStem = d => {
  d = d || {}; const title = String(d.title || "Exam").trim(), has = x => x && title.toLowerCase().includes(String(x).trim().toLowerCase());
  return [has(d.subject) ? "" : d.subject, has(d.className) ? "" : d.className, title].filter(x => String(x || "").trim()).map(x => fileStem(x)).join("_");
};
const cleanName = t => String(t || "").replace(/\.exam\.json$|\.json$|\.pdf$/i, "")
  .replace(/\s*[\\/|:]+\s*/g, " - ").replace(/[*?"<>]+/g, "").replace(/(\s-\s*)+(?=-|$)/g, "").replace(/(\s-\s)+/g, " - ")
  .replace(/\s+/g, " ").replace(/^[\s.-]+|[\s.-]+$/g, "").slice(0, 120);
function saveAs(opts){
  opts = opts || {};
  return new Promise(res => {
    if(svResolve) svResolve(false);
    svResolve = res; svOpts = opts;
    const SD = (opts.state || S).d;
    const base = opts.isNew ? "" : (cleanName(proj.name || "") || fileName().replace(/\.pdf$/, ""));
    $("#svTitle").textContent = opts.isNew ? "🐝 Name your new exam" : "💾 Save exam as";
    $("#svHint").innerHTML = FS_OK
      ? "Next, choose the folder. BEE then keeps this file up to date by itself every minute."
      : "It goes to your <b>Downloads</b> folder. Open it again later with 📂 Open.";
    $("#svName").value = base;
    const today = new Date().toISOString().slice(0, 10);
    const quick = [
      [cleanName([SD.subject, SD.title].filter(Boolean).join(" - ")), "subject + title"],
      [cleanName([SD.subject, SD.title, SD.className].filter(Boolean).join(" - ")), "with class"],
      ["+date", "＋ " + today], ["+v", "＋ version"], ["+copy", "＋ copy"]
    ].filter(([v], i, A) => v && (v.startsWith("+") || A.findIndex(x => x[0] === v) === i));
    $("#svQuick").innerHTML = quick.map(([v, l]) => `<button type="button" data-v="${esc(v)}" title="${v.startsWith("+") ? "" : esc(v)}">${esc(v.startsWith("+") ? l : v.length > 38 ? v.slice(0, 36) + "…" : v)}</button>`).join("");
    $("#svPdf").checked = false; $("#svPdf").parentElement.classList.toggle("hidden", !!opts.isNew);
    $("#svGo").textContent = FS_OK ? "Choose folder & save" : "💾 Save";
    openModal("#saveModal"); setTimeout(() => { $("#svName").focus(); $("#svName").select(); }, 60);
  });
}
document.getElementById("svQuick").addEventListener("click", e => {
  const b = e.target.closest("[data-v]"); if(!b) return;
  const v = b.dataset.v, n = $("#svName"), cur = n.value.trim();
  if(v === "+date"){ const d = new Date().toISOString().slice(0, 10); n.value = cur.replace(/\s*-?\s*\d{4}-\d{2}-\d{2}$/, "") + " - " + d; }
  else if(v === "+v"){ const m = cur.match(/\s*-?\s*v(\d+)$/i); n.value = m ? cur.slice(0, m.index) + " - v" + (+m[1] + 1) : cur + " - v2"; }
  else if(v === "+copy") n.value = /\(copy\)$/i.test(cur) ? cur : cur + " (copy)";
  else n.value = v;
  n.focus();
});
document.getElementById("svName").addEventListener("keydown", e => { if(e.key === "Enter"){ e.preventDefault(); $("#svGo").click(); } });
document.addEventListener("keydown", e => { if(e.key !== "Escape") return; const open = [...document.querySelectorAll(".modal.open")].filter(m => m.id !== "startModal"); const top = open[open.length - 1]; if(top){ e.preventDefault(); top.classList.remove("open"); } });
document.getElementById("svGo").onclick = async () => {
  const name = cleanName($("#svName").value) || "exam", pdf = $("#svPdf").checked, res = svResolve; svResolve = null;
  $("#saveModal").classList.remove("open");
  let ok = false;
  if(!FS_OK){ downloadProject(name); toast("Saved " + name + ".exam.json to Downloads — open it later with 📂 Open"); ok = true; }
  else{
    const act = clicked();
    try{
      const h = await showSaveFilePicker({ suggestedName: name + ".exam.json", types: PTYPES });
      if(svOpts.state){ await leaveCurrentFile(); S = svOpts.state; }      // a new exam replaces the old one only once its file is chosen
      await setHandle(h); await writeProject(true); toast("Saving to " + h.name + " — automatically every minute"); ok = true;
    }catch(e){
      if(fsRefused(e, act)){ fsOff(); if(svOpts.state){ await leaveCurrentFile(); S = svOpts.state; } downloadProject(name); toast("This computer doesn't let websites save into folders, so " + name + ".exam.json went to Downloads"); ok = true; }
      else if(!(e && e.name === "AbortError")) toast("Couldn't save: " + (e.message || e));
    }
  }
  if(ok && pdf) download({ name });
  if(res) res(ok);
};
// closing the dialog any other way (Cancel, Esc, clicking outside) = not saved
new MutationObserver(() => { if(!$("#saveModal").classList.contains("open") && svResolve){ const r = svResolve; svResolve = null; r(false); } }).observe(document.getElementById("saveModal"), { attributes: true, attributeFilter: ["class"] });
function applyState(o){ window.__folded = 0; window.__rbInit = 0;   /* an exam just opened: fold its details again (unless the teacher chose otherwise) */ S = mergeState(o); refreshDetails(); updateLogoUI(); lastEdited = null; render(); preview(); histReset(); }
async function openProject(){
  if(!FS_OK){ $("#projIn").click(); return false; }
  const act = clicked();
  try{
    const [h] = await showOpenFilePicker({ types: PTYPES, multiple: false });
    return await openFromHandle(h);
  }catch(e){
    if(e && e.name === "AbortError") return false;
    if(fsRefused(e, act)){ fsOff(); $("#projIn").click(); toast("Choose the saved exam (.exam.json). If no window opened, click 📂 Open again.", 6000); return false; }
    toast("Couldn't open the file: " + (e && e.message || e)); return false;
  }
}
async function openFromHandle(h){
  try{
    const file = await h.getFile();
    if(fileKind(file)){ showBlocked(fileKind(file), [file.name]); return false; }
    if(/\.(txt|md|markdown|text)$/i.test(file.name)){ await handleFiles([file]); return true; }
    const o = examJson(await file.text(), file.name); if(!o) return false;
    await keepVersion("Before opening " + file.name);
    await leaveCurrentFile();
    applyState(o);
    proj.handle = h; proj.name = h.name; proj.dirty = false; proj.lastWrite = Date.now(); proj.perm = h.requestPermission ? "prompt" : "granted";
    try{ await IDB.set("handle", h); }catch(_){}
    try{ await IDB.set("state", snapshot()); }catch(_){}
    $("#startModal").classList.remove("open"); updateChip();
    // Ask Chrome/Edge for permission to keep saving into this file, but don't wait for the answer: its small
    // "Allow this site to edit…?" pop-up near the address bar is easy to miss, and BEE stayed stuck on the start screen.
    // Until it's allowed, the 🔴 chip says so and "Allow saving" asks again.
    if(h.requestPermission){
      toast("Opened " + h.name + " · click Allow in the browser's pop-up to keep saving into it", 6000);
      Promise.resolve().then(() => h.requestPermission({ mode: "readwrite" }))
        .then(p => { if(proj.handle === h){ proj.perm = p; updateChip(); if(p === "granted" && proj.dirty) writeProject(true); } }, () => {});
    } else toast("Opened " + h.name);
    return true;
  }catch(e){ if(e && e.name === "AbortError") return false; toast("Couldn't open " + (h && h.name || "the file") + ": " + (e && e.message || e)); return false; }
}
// the saved exam inside a file, or null with a message that says what is wrong
function examJson(txt, name){
  let o; try{ o = JSON.parse(String(txt).replace(/^\uFEFF/, "")); }catch(_){ toast(name + " isn't a saved BEE exam (it can't be read as one). Saved exams end in .exam.json", 6000); return null; }
  if(o && Array.isArray(o.items)) return o;
  toast(name + " isn't a saved BEE exam" + (o && (o.answers || o.student) ? " (it looks like a student's answers: use 📥 Mark answers)" : ""), 6000); return null;
}
// a saved exam chosen in the ordinary file window, or dropped on the page
async function openExamFile(f){
  const o = examJson(await f.text(), f.name); if(!o) return false;
  await keepVersion("Before opening " + f.name); await leaveCurrentFile(); await setHandle(null);
  applyState(o); saveLocal(); $("#startModal").classList.remove("open"); toast("Opened " + f.name); return true;
}
function freshState(){
  const keep = S.d, n = defaults();
  ["school", "teacher", "paper", "fontSize", "lineSpacing", "accent", "border", "instructions", "duration", "year", "title", "showMarks", "nameEveryPage", "sectionNewPage", "endMarker", "scoreTable", "bigInline"].forEach(k => { if(keep[k] !== undefined) n.d[k] = keep[k]; });
  n.logo = S.logo; n.savedAt = Date.now();
  return n;
}
async function newProject(){
  await keepVersion("Before starting a new exam");
  const fresh = freshState();
  if(FS_OK){
    const ok = await saveAs({ isNew: true, state: fresh });
    if(!ok) return false;
    S = fresh;
  }else{ await leaveCurrentFile(); await setHandle(null); S = fresh; }
  applyState(S); saveLocal(true);
  window.__folded = 1; setFold("detPanel", false);       // a new exam starts with its details open (even after a demo)
  return true;
}
setInterval(() => { if(proj.dirty && proj.handle) writeProject(); }, 60000);
document.addEventListener("visibilitychange", () => { if(document.visibilityState === "hidden" && proj.dirty && proj.handle) writeProject(); });
window.addEventListener("beforeunload", e => {
  if(window.__wiped) return;
  if(proj.dirty && proj.handle) writeProject();
  if(!navigator.webdriver && unsavedWork()){ e.preventDefault(); e.returnValue = ""; }
});
document.addEventListener("keydown", e => { if((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s"){ e.preventDefault(); if(proj.handle) writeProject(true).then(ok => ok && toast("Saved")); else saveAs(); } });
