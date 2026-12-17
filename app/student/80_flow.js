/* ---- start → test → end ---- */
let RESUME = null, saveDir = null, lastBackup = 0, picking = false;
const fileStem = (...parts) => {
  const ps = parts.flat().filter(Boolean).map(p => String(p).normalize("NFC")
    .replace(/[\\/:*?"<>|()\[\]{}#%&+,;=@!$'`~^]+/g, " ").trim().replace(/\s*[-–—]\s*/g, "-").replace(/\s+/g, "-").replace(/-+/g, "-").replace(/^[-.]+|[-.]+$/g, "")).filter(Boolean);
  if(!ps.length) return "exam";
  // a long title is shortened, never the end: the student's name and "answers", "backup"… always stay whole
  const rest = ps.slice(1).map(x => x.slice(0, 40).replace(/-$/, "")), room = Math.max(24, 110 - rest.reduce((t, x) => t + x.length + 1, 0));
  return [ps[0].slice(0, room).replace(/-$/, ""), ...rest].join("_");
};
function saveFile(text, name, type){
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type: type || "application/octet-stream" })); a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
}

let STORE_OK = true;

/* ---- 📂 the student link (any browser; the workaround for iPads, shared by Jishnu): an empty player that opens a student file ----
   iPad Safari can't open an HTML file from Files, so the student opens this page and chooses the file.
   The exam stays sealed: only the start code opens it, exactly as in the file itself. */
function examFromFile(text){
  const at = text.indexOf("let EXAM = ") >= 0 ? text.indexOf("let EXAM = ") + 11 : text.indexOf("const EXAM = ") >= 0 ? text.indexOf("const EXAM = ") + 13 : -1;
  if(at < 0 || text[at] !== "{") return null;
  let depth = 0, str = false, esc = false, end = -1;            // the end of the exam's data: matching braces, outside strings
  for(let i = at; i < text.length; i++){
    const ch = text[i];
    if(str){ if(esc) esc = false; else if(ch === "\\") esc = true; else if(ch === '"') str = false; continue; }
    if(ch === '"') str = true; else if(ch === "{") depth++; else if(ch === "}" && --depth === 0){ end = i + 1; break; }
  }
  if(end < 0) return null;
  try{ const ex = JSON.parse(text.slice(at, end).replace(/<\\!--/g, "<!--")); return ex && ex.bee === "student-exam" ? ex : null; }catch(_){ return null; }
}
function pickExam(){
  document.title = "BEE · take a test";
  const L = document.createElement("div"); L.id = "pick"; L.className = "screen pick-layer";
  L.innerHTML = `<div class="box pick">
    <div class="logo">🐝</div><h1>Take a test</h1>
    <p>Your teacher gives you the test file (it ends in <b>.html</b>). Choose it here: it opens in this browser, and your answers save on this device.</p>
    <label class="btn primary big" id="pkBtn" tabindex="0">📂 Choose the exam file<input type="file" id="pkFile" accept=".html,.htm,text/html"></label>
    <div class="err" id="pkErr" role="alert"></div>
    <p class="muted small">Opened this test before on this device? Choose the same file again: you carry on where you were.</p>
  </div>`;
  document.body.appendChild(L);
  $("#pkBtn").onkeydown = e => { if(e.key === "Enter" || e.key === " "){ e.preventDefault(); $("#pkFile").click(); } };
  $("#pkFile").onchange = async e => {
    const f = e.target.files && e.target.files[0]; if(!f) return;
    $("#pkErr").textContent = "Opening…";
    const ex = examFromFile(await f.text().catch(() => ""));
    e.target.value = "";
    if(!ex){ $("#pkErr").textContent = "That isn't a BEE test file. Choose the file your teacher gave you (it ends in computer-version.html or read-aloud.html)."; return; }
    EXAM = ex; L.remove(); boot();
  };
}
async function boot(){
  if(!EXAM) return pickExam();          // the student link (a website of its own, see student-site/): the student chooses the exam file
  document.title = EXAM.title + " — computer version";
  if(!window.crypto || !crypto.subtle){ document.body.innerHTML = '<div class="screen"><div class="box"><h1>This browser can\'t open the test</h1><p>Please open this file with Chrome, Edge, Firefox or Safari.</p></div></div>'; return; }
  $("#stTitle").textContent = EXAM.title; $("#stSub").textContent = EXAM.subject || "";
  const facts = [];
  if(EXAM.timeMin) facts.push(["Time", EXAM.timeMin + " minutes" + (EXAM.extraPct ? ` (includes ${EXAM.extraPct}% extra time)` : "")]); else facts.push(["Time", "no time limit"]);
  if(EXAM.total) facts.push(["Total", EXAM.total + " marks"]);
  facts.push(["Questions", EXAM.nq]);
  $("#stFacts").innerHTML = facts.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("");
  if(!("showDirectoryPicker" in window)){ $("#stSaveBtn").classList.add("hidden"); $("#stSaveName").textContent = "this computer's Downloads folder (this browser can't choose another one)"; }
  else { const h = await DB.get("dir:" + EXAM.examId); if(h && h.name) $("#stSaveName").textContent = h.name + " — click Choose to connect it again"; }
  if(READ_ONLY()){
    $("#stSub").textContent = (EXAM.subject ? EXAM.subject + " · " : "") + "Read-aloud version";
    $("#stRules").innerHTML = "<li>Click 🔊 next to a question to hear it. You can pause, slow down, change the voice, or let it keep reading.</li><li><b>Write your answers on your printed paper.</b></li><li>Stay on this screen. <b>If you leave it, it locks</b> with a sound and only your teacher can open it again.</li>";
    ["#stNew", "#stSaveRow", "#stBackup"].forEach(s => $(s).classList.add("hidden"));
    $("#stGo").textContent = "Open the paper";
  }
  // opened in a preview (not a web browser): answers can't be saved here — say so plainly
  STORE_OK = await DB.works().catch(() => false);
  if(!STORE_OK && !READ_ONLY()) $("#stPreview").classList.remove("hidden");
  const done = await DB.get(DONE());
  if(done) return showEnded(done);
  const run = await DB.get(RUN());
  if(run && !run.ended && !READ_ONLY()) setResume(run, "this computer");
  if(run && !run.ended && READ_ONLY()) RESUME = Object.assign(run, { where: "this computer" });
  liveStartUI(); show("#scrStart"); setTimeout(() => (RESUME ? $("#stCode") : $("#stName")).focus(), 60);
  openWait();
}
/* ⏰ the teacher's opening time: before it, the test can't start (the teacher code can start it early). A test already started carries on. */
let earlyOK = false, openT = null;
const notYet = () => !!EXAM.opensAt && Date.now() < EXAM.opensAt && !earlyOK && !RESUME;
function openWait(){
  clearInterval(openT); const box = $("#stOpenWait");
  const tick = () => {
    if(!notYet()){ box.classList.add("hidden"); $("#stEarlyRow").classList.add("hidden"); clearInterval(openT); return; }
    const d = new Date(EXAM.opensAt), ms = EXAM.opensAt - Date.now(), m = Math.ceil(ms / 60000);
    const when = d.toLocaleString([], { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
    box.innerHTML = `⏰ This test opens on <b>${esc(when)}</b> <span class="muted">(${m > 90 ? Math.round(m / 60) + " hours" : m + " min"} from now)</span>.`;
    box.classList.remove("hidden");
  };
  tick(); if(EXAM.opensAt) openT = setInterval(tick, 15000);
}
$("#stEarlyGo").onclick = async () => {
  if(!(await teacherOK($("#stEarlyCode").value))){ $("#stErr").textContent = "That's not the teacher code."; return; }
  earlyOK = true; $("#stEarlyRow").classList.add("hidden"); $("#stErr").textContent = ""; openWait(); toast("OK — now press Start the test.", 4000); $("#stGo").focus();
};
$("#stEarlyCode").addEventListener("keydown", e => { if(e.key === "Enter") $("#stEarlyGo").click(); });
function setResume(run, where){
  RESUME = run; RESUME.where = where;
  $("#stNew").classList.add("hidden"); $("#stResume").classList.remove("hidden"); $("#stResName").textContent = run.name || "";
  $("#stGo").textContent = "Carry on with the test";
}
$("#stCode").addEventListener("keydown", e => { if(e.key === "Enter") $("#stGo").click(); });
$("#stName").addEventListener("keydown", e => { if(e.key === "Enter") $("#stClass").focus(); });
$("#stClass").addEventListener("keydown", e => { if(e.key === "Enter") $("#stCode").focus(); });

// developer tools docked in the window make the page much smaller than the window (browser zoom can look the same,
// so the teacher code lets the test start anyway — and the log says so)
// (not on iPads and phones: they have no developer tools here, and their on-screen keyboard changes the window's size)
const touchOnly = () => navigator.maxTouchPoints > 0 && matchMedia("(pointer: coarse)").matches && !matchMedia("(any-pointer: fine)").matches;
// iPad / iPhone, with or without a keyboard or trackpad (iPadOS Safari says it is a Mac, but a Mac has no touch screen):
// Safari there leaves full screen whenever a text box gets the focus, so BEE never asks for full screen on them
const appleTouch = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const noFullScreen = () => touchOnly() || appleTouch();
const devtoolsLikely = () => !touchOnly() && !appleTouch() && outerWidth > 0 && (outerWidth - innerWidth > 200 || outerHeight - innerHeight > 260);
let devOK = false, devOverride = false;
$("#stDevGo").onclick = async () => {
  if(!(await teacherOK($("#stDevCode").value))){ $("#stErr").textContent = "That's not the teacher code."; return; }
  devOK = devOverride = true; $("#stDevRow").classList.add("hidden"); $("#stErr").textContent = ""; toast("OK — now press Start the test.", 4000); $("#stGo").focus();
};
$("#stDevCode").addEventListener("keydown", e => { if(e.key === "Enter") $("#stDevGo").click(); });
$("#stGo").onclick = async () => {
  const err = $("#stErr"); err.textContent = "";
  if(notYet()){ err.textContent = "It's not time yet: the test opens at " + new Date(EXAM.opensAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) + ". Your teacher can type the teacher code to start earlier.";
    $("#stEarlyRow").classList.remove("hidden"); return; }
  if(!devOK && devtoolsLikely()){
    err.textContent = "The browser's developer tools look open (F12). Close them, then press Start again. If they aren't open (for example the page is zoomed), the teacher can type the teacher code to start anyway.";
    $("#stDevRow").classList.remove("hidden"); return;
  }
  // Chrome / Edge: a backup copy in a folder (a USB stick…) is rewritten every minute — ask once before starting without one
  if("showDirectoryPicker" in window && !saveDir && !READ_ONLY() && !window.__noFolderOK && !navigator.webdriver){
    window.__noFolderOK = true;
    err.textContent = "No backup folder yet. Choose a folder or USB stick (button below): a backup copy is rewritten there every minute, so nothing is lost if this laptop stops. Or press Start again to go without.";
    $("#stSaveRow").classList.add("nudge"); $("#stTeach").open = true; $("#stSaveBtn").focus(); return;
  }
  // a folder chosen earlier: the browser may want to ask again before BEE can save there — ask now, before the test starts,
  // so no browser question takes the focus once the test is running
  if(saveDir && saveDir.queryPermission){
    try{ picking = true; if(await saveDir.queryPermission({ mode: "readwrite" }) !== "granted" && await saveDir.requestPermission({ mode: "readwrite" }) !== "granted"){ saveDir = null; $("#stSaveName").textContent = "this computer's Downloads folder"; } }
    catch(_){ } finally{ setTimeout(() => { picking = false; }, 600); }
  }
  if(liveBlocks()){ err.textContent = "Sign in with your school account first (📡 above). No Wi-Fi? Your teacher can start it offline."; $("#stLiveIn").focus(); return; }
  const name = $("#stName").value.trim();
  if(!RESUME && !READ_ONLY() && name.length < 2){ err.textContent = "Please type your name first."; $("#stName").focus(); return; }
  const code = $("#stCode").value;
  if(!code){ err.textContent = "Your teacher needs to type the start code."; $("#stCode").focus(); return; }
  goFull(); soundOn();                       // must happen right away, while the click still counts
  $("#stGo").disabled = true; $("#stGo").textContent = "Opening…";
  try{
    const key = await BC.codeKey(code, EXAM.salt, EXAM.iter);
    try{ PAPER = await BC.unlock(key, EXAM.paper); }
    catch(_){ throw new Error("code"); }
    CK = key;
    if(RESUME){
      ST = await BC.unlock(CK, RESUME.box);
      await restorePics(RESUME.pics);
      const gap = now() - (ST.savedAt || now());
      logEv(RESUME.where === "this computer" ? "test reopened" : "carried on from a backup (another computer)", { ms: gap });
      if(ST.locked){ ST.locked = null; logEv("unlocked by teacher (start code)"); }
    }else{
      ST = { v: 1, examId: EXAM.examId, name, cls: $("#stClass").value.trim(), startedAt: now(), extraMin: 0, answers: {}, flags: {}, log: [], prefs: { size: 17, rate: 1, mathKb: true, accents: false }, ua: navigator.userAgent };
      logEv("started");
      if(liveOn()){ if(ST_LIVE){ ST.live = Object.assign({}, ST_LIVE); if(!ST.live.room && $("#stRoom").value.trim()) ST.live.room = $("#stRoom").value.trim().slice(0, 40); logEv("signed in for the live exam room as " + ST_LIVE.id); } else logEv("started offline with the teacher code (live exam room)"); }
      if(SECS()){ secBegin(0); logEv("section 1 started"); }
      if(devOverride) logEv("started with the teacher code although the developer tools looked open");
      if(earlyOK && EXAM.opensAt) logEv("started early with the teacher code (opens " + new Date(EXAM.opensAt).toLocaleString() + ")");
    }
    startExam();
  }catch(e){
    if(e.message !== "code") console.error(e);
    err.textContent = e.message === "code" ? "That start code isn't right. Check it with your teacher." : "Something went wrong: " + e.message;
    if(fsEl()) fsExit();
  }finally{ $("#stGo").disabled = false; $("#stGo").textContent = READ_ONLY() ? "Open the paper" : RESUME ? "Carry on with the test" : "Start the test"; }
};
function startExam(){
  const RO = READ_ONLY();
  MINE = Date.now();                                   // this window now holds the test (an older window of it stops)
  try{ window.__beeBC && window.__beeBC.postMessage({ examId: EXAM.examId, me: ME }); }catch(_){}
  $("#bTitle").textContent = EXAM.title; $("#bTitle").title = EXAM.title; $("#bWho").textContent = RO ? "· read-aloud version" : "· " + ST.name + (ST.cls ? " · " + ST.cls : "");
  ["#bMathKb", "#bAccents", "#bEnd"].forEach(s => $(s).classList.toggle("hidden", RO));
  $("#bFinish").classList.toggle("hidden", !RO);
  $("#bReadAll").classList.toggle("hidden", !(RO || EXAM.readAloud));
  $("#bReadAll").textContent = RO ? "▶ Read from the start" : "🔊 Read aloud";
  $("#bReadAll").title = RO ? "Read the paper aloud from the beginning" : "Read aloud from the part on the screen (or press 🔊 next to any part)";
  $(".nav .key").classList.toggle("hidden", RO);
  // the paper comes first: an extra that can't start here (in a preview, an old browser…) never stops the questions appearing
  const safe = (f, what) => { try{ f(); }catch(e){ console.warn("BEE: " + what + " could not start here", e); } };
  show("#scrExam"); safe(() => { if(!RO) setupMathKeyboard(); }, "the maths keyboard"); renderPaper();
  safe(applyPrefs, "the display settings"); safe(setupReading, "read aloud"); safe(setupCalc, "the calculator"); safe(clipUI, "cut, copy and paste");
  safe(() => { if(ST.prefs.accents && !RO){ accBar(); $("#accBar").classList.remove("hidden"); } }, "the accents bar");
  safe(guardStart, "the exam lock"); tick(); changed(); saveNow();
  window.scrollTo(0, 0);
  if(ST.breakAt) showBreak();          // carried on during a rest break: still paused
  secHeader(); if(SECS() && ST.secBreak) secBreakShow();
}

/* ---- backup copy on a USB stick or folder (Chrome / Edge) ---- */
/* ---- where files are saved: one folder (a USB stick, a shared drive…) for backups and the answers file; Chrome / Edge ---- */
async function chooseFolder(){
  picking = true;                         // the folder window takes the focus: that is not leaving the test
  try{
    const old = await DB.get("dir:" + EXAM.examId);
    saveDir = await showDirectoryPicker(Object.assign({ id: "bee-answers", mode: "readwrite" }, old ? { startIn: old } : {}));
    await DB.set("dir:" + EXAM.examId, saveDir);
    lastBackup = 0;
    return true;
  }catch(_){ return false; }
  finally{ setTimeout(() => { picking = false; }, 600); }
}
const saveWhere = () => saveDir ? saveDir.name : "this computer's Downloads folder";
$("#stSaveBtn").onclick = async () => { if(await chooseFolder()){ $("#stSaveName").textContent = saveDir.name + " ✓"; $("#stSaveRow").classList.remove("nudge"); if(/backup folder/.test($("#stErr").textContent)) $("#stErr").textContent = ""; } };
window.backupTick = async box => {
  if(!saveDir || now() - lastBackup < 60000 && !ST.endedAt) return;
  lastBackup = now();
  try{
    const f = await saveDir.getFileHandle(fileStem(EXAM.title, ST.name, ST.cls, "backup") + ".bee-backup", { create: true });
    const w = await f.createWritable(); await w.write(JSON.stringify({ bee: "backup", v: 1, examId: EXAM.examId, name: ST.name, savedAt: now(), box, pics: PICS })); await w.close();
    window.lastFolderSave = now();
  }catch(e){ console.warn("backup", e); }
};
$("#stBackup").onclick = () => {
  const old = document.getElementById("stFilePick"); if(old) old.remove();   // kept on the page until used (see BEE's fileChooser)
  const inp = document.createElement("input"); inp.type = "file"; inp.accept = ".bee-backup"; inp.id = "stFilePick";
  inp.style.cssText = "position:fixed;left:-9999px;width:1px;height:1px;opacity:0"; document.body.appendChild(inp);
  inp.addEventListener("cancel", () => inp.remove());
  inp.onchange = async () => {
    try{
      const o = JSON.parse(await inp.files[0].text());
      if(o.bee !== "backup" || !o.box) throw new Error("This isn't a BEE backup file.");
      if(o.examId !== EXAM.examId) throw new Error("This backup is from a different test.");
      setResume({ name: o.name, box: o.box, pics: o.pics || null }, "backup"); $("#stErr").textContent = "";
      toast("Backup found for " + o.name + ". Your teacher types the start code to carry on.", 5000);
    }catch(e){ $("#stErr").textContent = e.message; }
    inp.remove();
  };
  inp.click();
};

/* ---- end the test ---- */
$("#bEnd").onclick = () => {
  const qs = PAPER.items.filter(it => it.k === "q" && inSec(it)), miss = qs.filter(it => !isAnswered(it)), fl = qs.filter(it => ST.flags[it.id]);
  $("#endInfo").innerHTML = (miss.length ? `<p>You haven't answered <b>${miss.length}</b> question${miss.length === 1 ? "" : "s"}:</p><div class="list-miss">${miss.map(it => `<a href="#q-${it.id}" data-close>${esc(it.no || "•")}</a>`).join("")}</div>` : "<p>✓ You have answered every question.</p>") +
    (fl.length ? `<p>🚩 You wanted to come back to:</p><div class="list-miss">${fl.map(it => `<a class="f" href="#q-${it.id}" data-close>${esc(it.no || "•")}</a>`).join("")}</div>` : "") +
    (EXAM.timeMin && leftMs() > 0 ? `<p class="muted">You still have ${dur(leftMs())} left.</p>` : "");
  $("#endCode").value = ""; $("#endErr").textContent = "";
  const sec = SECS() && !secLast(); $("#mEnd").classList.toggle("secmode", sec);
  $("#mEnd h2").textContent = sec ? `Finish ${secLabel().split(":")[0]}?` : "Check your answers first";
  $("#endSecTxt").innerHTML = sec ? `<b>You can't come back to Section ${ST.sec.i + 1} after this.</b> ${EXAM.sections[ST.sec.i].breakMin ? `Then a ${EXAM.sections[ST.sec.i].breakMin}-minute break, and ` : ""}Section ${ST.sec.i + 2} starts.` : "";
  openM("#mEnd"); setTimeout(() => $("#endBack").focus(), 50);
};
// finishing a section (not the last): the student may go on without the teacher (like Bluebook's "Next section")
$("#endSecGo").onclick = () => { closeM("#mEnd"); secNext("student"); };
// ending before the time is up: only with the teacher code (the student goes back to the paper otherwise)
$("#endGo").onclick = async () => {
  const c = $("#endCode").value.trim();
  if(!c){ $("#endErr").textContent = "Ask your teacher: only they can end the test early."; $("#endCode").focus(); return; }
  if(!(await teacherOK(c))){ $("#endErr").textContent = "That's not the teacher code."; logEv("wrong teacher code"); return; }
  closeM("#mEnd"); logEv("ended early by the teacher (student asked)"); endTest("teacher");
};
$("#endCode").addEventListener("keydown", e => { if(e.key === "Enter") $("#endGo").click(); });
$("#bFinish").onclick = () => openM("#mFinish");
$("#finGo").onclick = () => { closeM("#mFinish"); finishReading("student"); };
async function finishReading(by){
  if(!ST || ST.endedAt) return;
  ST.endedAt = now(); ST.endedBy = by; logEv("finished", { by });
  if(ST.breakAt){ ST.paused = (ST.paused || 0) + now() - ST.breakAt; ST.breakAt = null; }
  guardStop(); stopReading(); $("#scrLock").classList.add("hidden"); $("#scrBreak").classList.add("hidden"); $$(".modal").forEach(m => m.classList.add("hidden"));
  await saveNow();
  show("#scrEnded");
  $("#scrEnded h1").textContent = "Finished";
  $("#enWho").textContent = by === "time" ? "Time is up." : by === "teacher" ? "Your teacher closed the paper." : "";
  $("#scrEnded p:nth-of-type(2)").textContent = "Hand in your printed paper. You can close this window.";
  $("#enWhere").classList.add("hidden"); $("#enAgain").classList.add("hidden"); $("#enNewRow").classList.add("hidden");
}
// the sealed answers file (also copied online every 2 minutes in the live exam room)
async function answersFile(by){
  const payload = { examId: EXAM.examId, name: ST.name, cls: ST.cls, startedAt: ST.startedAt, endedAt: ST.endedAt, endedBy: by || null,
    timeMin: EXAM.timeMin, baseMin: EXAM.baseMin, extraPct: EXAM.extraPct, extraMin: ST.extraMin || 0, backMs: ST.backMs || 0, log: ST.log, answers: JSON.parse(JSON.stringify(ST.answers, (k, v) => k === "ops" || k === "pid" ? undefined : v)), flags: ST.flags,   // the pictures, without the strokes behind them (only needed to change a drawing)
    prefs: ST.prefs, ua: ST.ua,
    paused: ST.paused || 0, breaks: ST.breaks || 0, hlCount: ST.hlCount || 0, acc: EXAM.acc || {} };
  const file = { bee: "answers", v: 1, kid: EXAM.kid, examId: EXAM.examId, title: EXAM.title, created: now(), sealed: await BC.seal(payload, EXAM.pub), teacher: EXAM.teacher };
  const name = fileStem(EXAM.title, ST.name, ST.cls) + ".bee-answers", text = JSON.stringify(file);
  return { name, text, liveName: fileStem(ST.name, ST.cls) + "_" + ST.startedAt + ".bee-answers" };
}
async function endTest(by){
  if(READ_ONLY()) return finishReading(by);
  if(!ST || ST.endedAt || ELSEWHERE || await otherWindow()) return;
  ST.endedAt = now(); ST.endedBy = by; logEv("ended", { by });
  if(ST.breakAt){ ST.paused = (ST.paused || 0) + now() - ST.breakAt; ST.breakAt = null; }
  guardStop(); stopReading(); $("#scrLock").classList.add("hidden"); $("#scrBreak").classList.add("hidden"); $$(".modal").forEach(m => m.classList.add("hidden"));
  if(window.mathVirtualKeyboard) try{ mathVirtualKeyboard.hide(); }catch(_){}
  const { name, text } = await answersFile(by);
  const done = { name, text, who: ST.name, at: ST.endedAt, by, folder: "" };
  // into the chosen folder; if there is none (or it was unplugged), into Downloads
  if(saveDir){ try{ const f = await saveDir.getFileHandle(name, { create: true }); const w = await f.createWritable(); await w.write(text); await w.close(); done.folder = saveDir.name; }catch(e){ console.warn(e); } }
  if(!done.folder) saveFile(text, name);
  await DB.set(DONE(), done);
  await saveNow();
  showEnded(done);
  if(liveOn() && ST.live){ liveBeat("end").then(() => { const w = $("#enWhere"); if(w && ST.live.upAt >= ST.endedAt){ w.classList.remove("hidden"); w.innerHTML = (w.innerHTML ? w.innerHTML + "<br>" : "") + "📡 <b>Sent to your teacher online.</b>"; } }); }
}
/* the same laptop, the next student: the teacher code clears this computer for a new start.
   The finished student's sealed file was already saved; a copy also stays here, just in case. */
$("#enNew").onclick = () => { $("#enNewRow").classList.add("hidden"); $("#enNewBox").classList.remove("hidden"); $("#enCode").value = ""; $("#enErr").textContent = ""; setTimeout(() => $("#enCode").focus(), 50); };
$("#enCancel").onclick = () => { $("#enNewBox").classList.add("hidden"); $("#enNewRow").classList.remove("hidden"); };
$("#enCode").addEventListener("keydown", e => { if(e.key === "Enter") $("#enNewGo").click(); });
$("#enNewGo").onclick = async () => {
  if(!(await teacherOK($("#enCode").value))){ $("#enErr").textContent = "That's not the teacher code."; return; }
  const done = await DB.get(DONE());
  if(done) await DB.set("archive:" + EXAM.examId + ":" + (done.at || now()), done);
  await DB.set(DONE(), null); await DB.set(RUN(), null);
  location.reload();
};
function showEnded(done){
  show("#scrEnded");
  $("#enWho").textContent = (done.who ? done.who + " · " : "") + "ended at " + hm(done.at) + (done.by === "time" ? " (time was up)" : done.by === "teacher" ? " (by the teacher)" : "");
  $("#enFile").textContent = done.name;
  if(done.folder) $("#enWhere").innerHTML = `It is in the folder <b>${esc(done.folder)}</b> that your teacher chose. (The button below puts another copy in Downloads.)`;
  $("#enAgain").onclick = () => saveFile(done.text, done.name);
  sendSetup(done);
}
/* 📤 Send to teacher: the device's own share menu (AirDrop, Mail, Teams…), where the browser offers it with files
   with the file's real name (Safari on iPads and Macs; Chrome and Edge refuse a ".bee-answers" file, so there the
   button stays hidden and the student downloads it as before). A web page can't switch Wi-Fi on:
   it only says so when the computer is offline. */
function shareFile(done){
  if(!navigator.share || !navigator.canShare) return null;
  try{ const f = new File([done.text], done.name, { type: "application/octet-stream" }); if(navigator.canShare({ files: [f] })) return f; }catch(_){}
  return null;
}
function sendSetup(done){
  const f = shareFile(done), box = $("#enSendBox"); if(!box) return;
  box.classList.toggle("hidden", !f); if(!f) return;
  $("#enAgain").classList.remove("primary");
  const off = () => { const o = $("#enOffline"); o.classList.toggle("hidden", navigator.onLine !== false);
    o.textContent = "This device is offline: turn Wi-Fi on to send by Mail or Teams. (AirDrop works without the internet, with Wi-Fi and Bluetooth switched on.)"; };
  off(); window.addEventListener("online", off); window.addEventListener("offline", off);
  $("#enSend").onclick = async () => {
    try{ await navigator.share({ files: [f], title: done.name }); toast("Done. Check with your teacher that it arrived."); }
    catch(e){ if(e && e.name !== "AbortError") toast("Couldn't open the send menu here. Use ⬇ Download instead and give the file to your teacher."); }
  };
}
boot();

// ⌨️ the first Tab offers a jump past the tools and the question numbers, straight to the first answer
$("#bSkip").addEventListener("click", e => { e.preventDefault(); const f = $("#paper").querySelector("textarea, input, math-field, [contenteditable=true], button"); if(f){ f.scrollIntoView({ block: "center" }); f.focus(); } });
