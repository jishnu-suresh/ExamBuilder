/* ---- 📡 live exam room: the student signs in with their school Microsoft account before the test; during the test the
   laptop sends a short status (writing / locked / break / section / answered / time left) every 30 s, and a copy of its
   sealed answers every 2 minutes and at the end, to the school's SharePoint exam-room site (EXAM.live).
   The test never depends on it: no Wi-Fi → it carries on and saves on the laptop as always, and catches up later.
   Sign-in happens only on the start screen: during the test only silent token refreshes (a pop-up would leave the test). */
const LIVE = { app: null, acct: null, tok: null, row: null, busy: false, lastBeat: 0, lastUp: 0, upSig: "", state: "" };
const liveOn = () => !!(EXAM.live && !READ_ONLY());
const liveWeb = () => /^https:$/.test(location.protocol) || /^(127\.0\.0\.1|localhost)$/.test(location.hostname);
const LSCOPES = ["User.Read", "https://graph.microsoft.com/Sites.Selected"];
async function liveMsal(){
  if(LIVE.app) return LIVE.app;
  if(!window.msal) await new Promise((res, rej) => { const s = document.createElement("script"); s.src = EXAM.live.msal; s.onload = res; s.onerror = () => rej(new Error("The Microsoft sign-in couldn't load: is the Wi-Fi on?")); document.head.appendChild(s); });
  const app = new msal.PublicClientApplication({ auth: { clientId: EXAM.live.client, authority: "https://login.microsoftonline.com/" + EXAM.live.tenant, redirectUri: EXAM.live.auth }, cache: { cacheLocation: "localStorage" } });
  await app.initialize(); LIVE.app = app; LIVE.acct = app.getAllAccounts()[0] || null; return app;
}
async function liveToken(){
  if(LIVE.tok && LIVE.tok.exp > Date.now() + 120e3) return LIVE.tok.v;
  const app = await liveMsal(), a = LIVE.acct || app.getAllAccounts()[0]; if(!a) throw new Error("not signed in");
  const r = await app.acquireTokenSilent({ scopes: LSCOPES, account: a });
  LIVE.tok = { v: r.accessToken, exp: r.expiresOn ? +new Date(r.expiresOn) : Date.now() + 30 * 60e3 }; return LIVE.tok.v;
}
async function lg(path, opt){
  opt = opt || {}; const t = await liveToken(), raw = typeof opt.body === "string";
  const r = await fetch("https://graph.microsoft.com/v1.0" + path, { method: opt.method || "GET", body: opt.body == null ? undefined : raw ? opt.body : JSON.stringify(opt.body),
    headers: Object.assign({ Authorization: "Bearer " + t }, opt.body == null ? {} : { "Content-Type": raw ? "application/octet-stream" : "application/json" }) });
  if(!r.ok) throw new Error("Graph " + r.status);
  const x = await r.text(); try{ return x ? JSON.parse(x) : null; }catch(_){ return null; }
}
// the start screen: sign in first (or the teacher code to go without)
function liveStartUI(){
  const box = $("#stLive"); if(!box) return;
  box.classList.toggle("hidden", !liveOn() || !!RESUME);
  if(!liveOn()) return;
  if(!liveWeb()){ $("#stLiveMsg").innerHTML = "📡 This test is handed in online, so open it on the <b>test page</b> (ask your teacher for the link), not as a file. Or your teacher can start it offline with the teacher code."; $("#stLiveIn").classList.add("hidden"); $("#stLiveOffRow").classList.remove("hidden"); return; }
  liveMsal().then(app => { if(LIVE.acct) liveSigned(LIVE.acct); }).catch(() => {});
}
function liveSigned(a){
  ST_LIVE = { id: String(a.username || "").toLowerCase(), name: a.name || a.username };
  $("#stLiveMsg").innerHTML = `✓ Signed in as <b>${esc(ST_LIVE.name)}</b> <span class="muted">(${esc(ST_LIVE.id)})</span>. Not you? <button type="button" class="linkbtn" id="stLiveOther">Sign in as someone else</button>`;
  $("#stLiveIn").classList.add("hidden"); $("#stLiveOffRow").classList.add("hidden");
  const n = $("#stName"); if(n && !n.value.trim()) n.value = ST_LIVE.name;
  $("#stLive").classList.add("ok");
  liveSeat();
}
// 🪑 today's seating plan (on the exam-room site): "Your room: Room 12 · seat A3", or a Room box for the invigilator
async function liveSeat(){
  const day = new Date().toLocaleDateString("en-CA"), K = s => { s = String(s || "").trim().toLowerCase(); return s.includes("@") ? s : s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim(); };
  let plan = [];
  try{ const t = await liveGet(`/drives/${EXAM.live.drive}/root:/_seating/${day}.json:/content`); plan = (t && JSON.parse(t).rows) || []; }catch(_){}
  const me = plan.find(p => [K(ST_LIVE.id), K(ST_LIVE.name)].includes(K(p.who)));
  if(me){ ST_LIVE.room = me.room; ST_LIVE.seat = me.seat || "";
    $("#stSeat").innerHTML = `🪑 Your room: <b>${esc(me.room)}</b>${me.seat ? ` · seat <b>${esc(me.seat)}</b>` : ""}. <span class="muted">Wrong room? Tell your teacher before you start.</span>`; $("#stSeat").classList.remove("hidden"); $("#stRoomRow").classList.add("hidden"); return; }
  $("#stSeat").classList.toggle("hidden", !plan.length);
  if(plan.length) $("#stSeat").innerHTML = `🪑 You're not on today's seating plan: your teacher types the room below.`;
  if(plan.length || !EXAM.live.room){ $("#stRoomList").innerHTML = [...new Set(plan.map(p => p.room))].map(r => `<option value="${esc(r)}">`).join(""); $("#stRoomRow").classList.remove("hidden"); if(!$("#stRoom").value) $("#stRoom").value = EXAM.live.room || ""; }
}
async function liveGet(path){
  const t = await liveToken(), r = await fetch("https://graph.microsoft.com/v1.0" + path, { headers: { Authorization: "Bearer " + t } });
  if(r.status === 404) return null; if(!r.ok) throw new Error("Graph " + r.status); return r.text();
}
let ST_LIVE = null, LIVE_OFF = false;
$("#stLiveIn").onclick = async () => {
  const b = $("#stLiveIn"); b.disabled = true; $("#stLiveErr").textContent = "";
  try{ const app = await liveMsal(); const r = await app.loginPopup({ scopes: LSCOPES, prompt: "select_account" }); LIVE.acct = r.account; app.setActiveAccount(r.account); liveSigned(r.account); }
  catch(e){ $("#stLiveErr").textContent = /user_cancelled|popup/i.test(String(e && (e.errorCode || e.message))) ? "The sign-in window was closed. Try again." : "Couldn't sign in: " + (e.message || e) + ". No Wi-Fi? Your teacher can start it offline."; $("#stLiveOffRow").classList.remove("hidden"); }
  finally{ b.disabled = false; }
};
document.addEventListener("click", e => { if(e.target.id === "stLiveOther"){ ST_LIVE = null; LIVE.acct = null; $("#stLive").classList.remove("ok"); $("#stLiveIn").classList.remove("hidden"); $("#stLiveMsg").textContent = "📡 This test is handed in online. Sign in with your school account first."; $("#stLiveIn").click(); } });
$("#stLiveOffGo").onclick = async () => {
  if(!(await teacherOK($("#stLiveOffCode").value))){ $("#stLiveErr").textContent = "That's not the teacher code."; return; }
  LIVE_OFF = true; $("#stLiveOffRow").classList.add("hidden"); $("#stLiveMsg").textContent = "Offline: the answers are saved on this computer (and in the answers file) as usual."; toast("OK — now press Start the test.", 4000);
};
$("#stLiveOffCode").addEventListener("keydown", e => { if(e.key === "Enter") $("#stLiveOffGo").click(); });
const liveBlocks = () => liveOn() && !RESUME && !ST_LIVE && !LIVE_OFF;
// what the teacher's exam room shows for this student
function liveStatus(){
  if(ST.endedAt) return "finished";
  if(ST.locked) return "locked";
  if(ST.breakAt || ST.secBreak) return "break";
  if(ST.graceAt || ST.timeUpAt) return "time up";
  return "writing";
}
function liveFields(){
  const qs = PAPER.items.filter(it => it.k === "q"), lefts = (ST.log || []).filter(l => /^left the test/.test(l.kind)).length;
  return { ExamId: EXAM.examId, Title: (ST.name || "").slice(0, 200), StudentId: ST.live ? ST.live.id : "", Cls: ST.cls || "", Status: liveStatus(),
    Answered: qs.filter(it => isAnswered(it)).length, Questions: qs.length, Lefts: lefts, Section: typeof SECS === "function" && SECS() && ST.sec ? String(ST.sec.i + 1) + "/" + EXAM.sections.length : "",
    TimeLeft: EXAM.timeMin ? Math.max(0, Math.round(leftMs() / 1000)) : -1, Seen: new Date().toISOString(), Started: new Date(ST.startedAt).toISOString(),
    Room: (ST.live && ST.live.room) || EXAM.live.room || "", Seat: (ST.live && ST.live.seat) || "", Day: new Date(ST.startedAt).toLocaleDateString("en-CA"), ExamTitle: (EXAM.title || "").slice(0, 200) };
}
// every few seconds: a heartbeat every 30 s (at once when the status changes), the answers every 2 minutes and at the end
async function liveBeat(force){
  if(!liveOn() || !ST || !ST.live || LIVE.busy || ELSEWHERE) return;
  const st = liveStatus(), due = force || st !== LIVE.state || Date.now() - LIVE.lastBeat > 30000;
  if(!due) return;
  LIVE.busy = true;
  try{
    const L = EXAM.live, f = liveFields();
    if(!ST.live.row){ const r = await lg(`/sites/${L.site}/lists/${L.list}/items`, { method: "POST", body: { fields: f } }); ST.live.row = r && r.id; changed(); }
    else await lg(`/sites/${L.site}/lists/${L.list}/items/${ST.live.row}/fields`, { method: "PATCH", body: f });
    LIVE.state = st; LIVE.lastBeat = Date.now(); liveDot(true);
    liveNotes();
    const sig = JSON.stringify([ST.answers, ST.endedAt]).length + ":" + (ST.savedAt || 0);
    if(force === "end" || (Date.now() - LIVE.lastUp > 120000 && sig !== LIVE.upSig)){
      const af = await answersFile(ST.endedBy || "");
      const n = (ST.live.upN || 0) + 1, nm = `${af.liveStem}_${String(n).padStart(3, "0")}.bee-answers`;
      await lg(`/drives/${L.drive}/root:/${encodeURIComponent(EXAM.examId)}/${encodeURIComponent(nm)}:/content?@microsoft.graph.conflictBehavior=fail`, { method: "PUT", body: af.text });
      ST.live.upN = n;
      LIVE.lastUp = Date.now(); LIVE.upSig = sig; ST.live.upAt = Date.now(); changed();
      if(!ST.endedAt) logEv("answers copied online");
    }
  }catch(e){ liveDot(false); if(!ST.live.offSince){ ST.live.offSince = Date.now(); } }
  finally{ LIVE.busy = false; }
  if(ST.live.offSince && LIVE.lastBeat > ST.live.offSince){ logEv("online again", { ms: Date.now() - ST.live.offSince }); ST.live.offSince = 0; changed(); }
}
function liveDot(ok){ const d = $("#bLive"); if(!d) return; d.classList.remove("hidden"); d.classList.toggle("off", !ok); d.title = ok ? "📡 Connected: your teacher can see your progress" : "📡 Offline: your answers are safe on this computer and will be sent when the Wi-Fi is back"; d.textContent = ok ? "📡" : "📡 offline"; }
setInterval(() => { try{ liveBeat(); }catch(_){} }, 5000);
// 📣 notes from the exam office to this laptop's room
async function liveNotes(){
  try{
    const t = await liveGet(`/drives/${EXAM.live.drive}/root:/_notes/${new Date().toLocaleDateString("en-CA")}.json:/content`); if(!t) return;
    const me = (ST.live && ST.live.id || "").toLowerCase(), room = (ST.live && ST.live.room) || EXAM.live.room || "", seen = ST.live.notes = ST.live.notes || [];
    const mine = (JSON.parse(t).notes || []).filter(n => !seen.includes(n.id) && +new Date(n.at) >= ST.startedAt - 600000 && ((me && (n.to || []).includes(me)) || (room && n.room === room)));
    mine.forEach(n => { seen.push(n.id); logEv("note from the exam office: " + n.text); });
    if(mine.length){ changed(); noteShow(mine.map(n => n.text)); }
  }catch(_){}
}
function noteShow(texts){
  const m = $("#mNote"); $("#noteTxt").innerHTML = texts.map(x => `<p>${esc(x)}</p>`).join("");
  m.classList.remove("hidden"); $("#noteOk").focus();
}
$("#noteOk").onclick = () => $("#mNote").classList.add("hidden");
// 📡 a test started offline (teacher code, no Wi-Fi): once the Wi-Fi is back, the teacher can sign the student in, so the
// laptop joins the live room and sends its answers. The sign-in window would count as leaving the test: the teacher code allows it.
function liveLaterUI(){
  const b = $("#bLiveIn"); if(!b) return;
  b.classList.toggle("hidden", !(liveOn() && liveWeb() && ST && !ST.live && !ST.endedAt && running && navigator.onLine));
}
setInterval(liveLaterUI, 5000); window.addEventListener("online", liveLaterUI); window.addEventListener("offline", liveLaterUI);
$("#bLiveIn").onclick = () => { $("#liCode").value = ""; $("#liErr").textContent = ""; openM("#mLiveIn"); setTimeout(() => $("#liCode").focus(), 50); };
$("#liBack").onclick = () => closeM("#mLiveIn");
$("#liCode").addEventListener("keydown", e => { if(e.key === "Enter") $("#liGo").click(); });
$("#liGo").onclick = async () => {
  if(!(await teacherOK($("#liCode").value))){ $("#liErr").textContent = "That's not the teacher code."; logEv("wrong teacher code"); return; }
  picking = true; $("#liErr").textContent = "";
  try{
    const app = await liveMsal(), r = await app.loginPopup({ scopes: LSCOPES, prompt: "select_account" }); LIVE.acct = r.account; app.setActiveAccount(r.account);
    ST_LIVE = { id: String(r.account.username || "").toLowerCase(), name: r.account.name || r.account.username };
    await liveSeat().catch(() => {});
    ST.live = Object.assign({}, ST_LIVE); logEv("signed in later for the live exam room as " + ST_LIVE.id + " (teacher code)");
    changed(); closeM("#mLiveIn"); liveLaterUI(); LIVE.lastUp = 0; LIVE.lastBeat = 0; liveBeat(true);
    toast("📡 Signed in: your teacher can now see your progress.", 4000);
  }catch(e){ $("#liErr").textContent = "Couldn't sign in: " + (e.message || e); }
  finally{ setTimeout(() => { picking = false; }, 1500); }
};
