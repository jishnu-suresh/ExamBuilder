/* ---------------- 💻 computer version for students ----------------
   Export: the exam becomes one offline HTML file (app/student/). The questions inside are locked with the start code;
   the full exam (with the answer key) is sealed for the teacher only and simply carried along.
   Answers: the student's file seals their answers with the teacher's public key. Only this BEE (teacher key) opens them. */
/* 🚀 launched in v2: the computer version is on for everyone. (Old ?beta=… links still open BEE normally.) */
const BETA = true;
try{ localStorage.removeItem("bee.beta"); }catch(_){}
document.body.classList.toggle("beta", BETA);
const PLAYER = /*__PLAYER__*/null;        // the offline BEE carries the template inside; the website fetches it
const BLUE_HEX = "#1F4FB8";
// a length of time for the report: "40 s", "2 min 40 s"
const durS = ms => { const t = Math.max(1, Math.round((ms || 0) / 1000)), m = Math.floor(t / 60); return m ? m + " min" + (t % 60 ? " " + (t % 60) + " s" : "") : t + " s"; };

/* ---- teacher key: kept in this browser, one backup file for safety ---- */
/* The private half of the key is kept encrypted with the teacher's password (PBKDF2 + AES-GCM): in this browser
   and in the backup file. It is opened only in memory, once per session, to open students' answers. */
const KEY_ITER = 300000, OPEN_KEYS = {};          // kid → private key, for this session only
async function teacherKeys(){ return (await IDB.get("teacherKeys")) || []; }
async function saveKeys(ks){ await IDB.set("teacherKeys", ks); }
async function boxPriv(priv, pw){ const salt = BC.b64e(BC.rnd(16)); return { salt, iter: KEY_ITER, box: await BC.lock(await BC.codeKey(pw, salt, KEY_ITER), priv) }; }
// the password dialog: mode "set" (new password, typed twice) or "enter"
function askPassword(mode, info){
  return new Promise(res => {
    const set = mode === "set";
    $("#pwTitle").textContent = set ? "🔐 Choose the school key password" : "🔐 School key password";
    $("#pwText").innerHTML = info || (set ? "It protects the school key: <b>without it, nobody can open students' answers</b>, not even on this computer." : "Type the school key password to open the answers.");
    $("#pw1").value = ""; $("#pw2").value = ""; $("#pwErr").textContent = "";
    $("#pw2Row").classList.toggle("hidden", !set); $("#pwWarn").classList.toggle("hidden", !set);
    $("#pwGo").textContent = set ? "Save the password" : "Open";
    openModal("#pwModal"); setTimeout(() => $("#pw1").focus(), 60);
    const done = v => { $("#pwModal").classList.remove("open"); $("#pwGo").onclick = null; $("#pwCancel").onclick = null; res(v); };
    $("#pwCancel").onclick = () => done(null);
    $("#pwGo").onclick = () => {
      const a = $("#pw1").value;
      if(set){
        if(a.length < 6) return $("#pwErr").textContent = "At least 6 characters, please.";
        if(a !== $("#pw2").value) return $("#pwErr").textContent = "The two passwords are different.";
      }else if(!a) return;
      done(a);
    };
  });
}
["#pw1", "#pw2"].forEach(s => $(s).addEventListener("keydown", e => { if(e.key === "Enter") $("#pwGo").click(); }));
// the school key: one key for the whole school, made once by one person and loaded by every teacher (file + password)
// making or changing the school key is only offered with the admin link  …/?keyadmin=hive  (not remembered),
// and replacing an existing key also needs the current school key password
const KEYADMIN = (() => { try{ return new URLSearchParams(location.search).get("keyadmin") === "hive"; }catch(_){ return false; } })();
document.querySelectorAll(".key-admin").forEach(el => el.classList.toggle("hidden", !KEYADMIN));
const SCHOOL_FILE = () => fileStem(S.d.school || "School", "BEE school key") + ".beekey";
async function currentKey(){ return (await teacherKeys())[0] || null; }
async function needSchoolKey(){
  const k = await currentKey(); if(k) return k;
  return new Promise(res => {
    openModal("#needKeyModal");
    const box = $("#needKeyModal");
    const go = async e => {
      const b = e.target.closest("[data-needkey]"); if(!b) return;
      const act = b.dataset.needkey; let key = null;
      if(act === "load") key = await loadKeyFile();
      if(act === "make") key = await makeSchoolKey();
      if(act !== "cancel" && !key) return;           // still here: try again or cancel
      box.removeEventListener("click", go); box.classList.remove("open"); res(key);
    };
    box.addEventListener("click", go);
  });
}
async function makeSchoolKey(){
  if(!KEYADMIN) return null;
  const cur = await currentKey();
  if(cur && !(await openKey(cur))) return null;        // replacing the school key: prove you know its password first
  const pw = await askPassword("set", "Choose the <b>school key password</b>. Every teacher will type it to open students' answers. Keep it away from students.");
  if(!pw) return null;
  const k = await BC.newTeacherKey();
  const rec = { pub: k.pub, kid: k.kid, created: k.created, privBox: await boxPriv(k.priv, pw) };
  const ks = (await teacherKeys()).filter(x => x.kid !== k.kid); ks.unshift(rec);
  await saveKeys(ks); OPEN_KEYS[k.kid] = k.priv;
  downloadKeyFile(rec); await IDB.set("teacherKeyBackup", rec.kid);
  toast("✨ School key made. Its file is in your Downloads: put it on the staff drive for the other teachers.");
  return rec;
}
function downloadKeyFile(k){
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify({ bee: "teacher-key", v: 2, school: S.d.school || "", kid: k.kid, created: k.created, pub: k.pub, privBox: k.privBox })], { type: "application/json" }));
  a.download = SCHOOL_FILE(); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
// the private key, after the password (asked once per session); older keys without a password get one now
async function openKey(k){
  if(OPEN_KEYS[k.kid]) return OPEN_KEYS[k.kid];
  if(k.priv){
    const pw = await askPassword("set", "This key (" + esc(k.kid.slice(0, 6)) + ") has no password yet. Choose the school key password now, so <b>nobody else can open students' answers</b>, not even on this computer.");
    if(!pw) return null;
    const ks = await teacherKeys(), x = ks.find(y => y.kid === k.kid);
    x.privBox = await boxPriv(k.priv, pw); OPEN_KEYS[k.kid] = k.priv; delete x.priv;
    await saveKeys(ks); return OPEN_KEYS[k.kid];
  }
  let msg = "";
  for(let tries = 0; tries < 5; tries++){
    const pw = await askPassword("enter", msg || ("Type the school key password to open the answers (key " + esc(k.kid.slice(0, 6)) + ")."));
    if(pw == null) return null;
    try{ OPEN_KEYS[k.kid] = await BC.unlock(await BC.codeKey(pw, k.privBox.salt, k.privBox.iter), k.privBox.box); return OPEN_KEYS[k.kid]; }
    catch(_){ msg = "<b style='color:var(--danger)'>That password isn't right.</b> Try again."; }
  }
  return null;
}
async function keyRow(){
  const k = await currentKey(), el = $("#stuKey");
  if(!k){ el.className = "key-row warn"; el.innerHTML = `🐝 This computer doesn't have <b>the school key</b> yet. BEE will ask you to load it (once). <button class="btn sm" type="button" data-keymodal>About the school key</button>`; }
  else if(k.priv){ el.className = "key-row warn"; el.innerHTML = `🐝 This key has <b>no password yet</b>: anyone using this browser could open the answers. <button class="btn sm primary" type="button" data-keymodal>Fix it</button>`; }
  else { el.className = "key-row"; el.innerHTML = `🐝 Sealed with <b>the school key</b> (${esc(k.kid.slice(0, 6))}) 🔐 — any teacher with the school key and its password can open the answers. <button class="btn sm" type="button" data-keymodal>School key</button>`; }
}
document.addEventListener("click", e => { if(e.target.closest("[data-keymodal]")) openKeyModal(); });
async function openKeyModal(){
  const k = await currentKey(), ks = await teacherKeys();
  $("#keyInfo").innerHTML = k ? `On this computer: school key <b>${esc(k.kid.slice(0, 6))}</b> (from ${new Date(k.created).toLocaleDateString()}) · ${k.priv ? "<b style='color:var(--danger)'>no password yet</b>" : "locked with the school password 🔐" + (OPEN_KEYS[k.kid] ? " — open for now" : "")}` + (ks.length > 1 ? ` · ${ks.length - 1} older key${ks.length > 2 ? "s" : ""} kept, so older answers still open` : "") : "This computer doesn't have the school key yet. Load the school key file (from the staff drive).";
  $("#keyBackup").disabled = !k; $("#keyPw").disabled = !k; $("#keyLock").classList.toggle("hidden", !k || !OPEN_KEYS[k.kid]);
  openModal("#keyModal");
}
$("#keyBackup").onclick = async () => {
  let k = await currentKey(); if(!k) return;
  if(k.priv){ if(!(await openKey(k))) return; k = await currentKey(); }
  downloadKeyFile(k); await IDB.set("teacherKeyBackup", k.kid);
  toast("School key file saved (locked with the school password). Share it only with teachers."); keyRow(); openKeyModal();
};
$("#keyPw").onclick = async () => {
  if(!KEYADMIN) return;
  const k = await currentKey(); if(!k) return;
  const priv = await openKey(k); if(!priv) return;
  if(k.priv){ toast("Password saved."); keyRow(); return openKeyModal(); }
  const pw = await askPassword("set", "Choose the new school key password. Then <b>share the new school key file</b>: the old file still opens with the old password, so delete it.");
  if(!pw) return;
  const ks = await teacherKeys(), x = ks.find(y => y.kid === k.kid); x.privBox = await boxPriv(priv, pw); await saveKeys(ks);
  downloadKeyFile(x);
  toast("Password changed. The new school key file is in your Downloads: share it, and delete the old one."); keyRow(); openKeyModal();
};
$("#keyMake").onclick = async () => {
  if(!KEYADMIN) return;
  if(await currentKey() && !confirm("Make a NEW school key?\n\nEvery teacher will need to load the new school key file. Answers sealed with the current key still open on computers that have it.")) return;
  if(await makeSchoolKey()){ keyRow(); openKeyModal(); }
};
$("#keyLock").onclick = () => { Object.keys(OPEN_KEYS).forEach(k => delete OPEN_KEYS[k]); toast("🔒 Locked. The school password is needed again to open answers."); openKeyModal(); };
$("#keyImport").onclick = async () => { if(await loadKeyFile()){ openKeyModal(); keyRow(); } };
// a file chooser kept on the page until it is used: a detached one can be thrown away by the browser while the
// file window is open, and then the chosen file is silently ignored
function fileChooser(accept, multiple, onFiles){
  const old = document.getElementById("beeFilePick"); if(old) old.remove();
  const inp = document.createElement("input"); inp.type = "file"; inp.id = "beeFilePick"; inp.accept = accept; inp.multiple = !!multiple;
  inp.style.cssText = "position:fixed;left:-9999px;width:1px;height:1px;opacity:0";
  inp.addEventListener("change", () => { const fs = [...inp.files]; inp.remove(); if(fs.length) onFiles(fs); });
  inp.addEventListener("cancel", () => inp.remove());
  document.body.appendChild(inp); inp.click();
}
function loadKeyFile(){
  return new Promise(resolve => {
    const picked = async files => {
      try{
        const o = JSON.parse(await files[0].text());
        if(o.bee !== "teacher-key" || !o.pub || !(o.privBox || o.priv)) throw new Error("This isn't a BEE school key file.");
        const kid = await BC.kidOf(o.pub);
        const rec = { pub: o.pub, kid, created: o.created || Date.now() };
        if(o.privBox){
          rec.privBox = o.privBox;
          if(!(await openKey(rec))) throw new Error("the school key password is needed");     // checked now, while the teacher is here
        }else{
          const pw = await askPassword("set", "This key file has no password. Choose the school key password to protect it.");
          if(!pw) throw new Error("a password is needed");
          rec.privBox = await boxPriv(o.priv, pw); OPEN_KEYS[kid] = o.priv;
        }
        const ks = (await teacherKeys()).filter(k => k.kid !== kid); ks.unshift(rec);
        await saveKeys(ks); await IDB.set("teacherKeyBackup", kid);
        toast("🐝 The school key is ready on this computer."); resolve(rec);
      }catch(e){ toast("Couldn't load the school key: " + e.message); resolve(null); }
    };
    fileChooser(".beekey,.json", false, picked);
    const pick = document.getElementById("beeFilePick"); pick.addEventListener("cancel", () => resolve(null));
  });
}

/* ---- time ---- */
function parseDur(s){
  s = String(s || "").toLowerCase().replace(",", ".").replace("½", ".5");
  let m = 0;
  const h = s.match(/(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hour|hours|heure|heures)\b/), mm = s.match(/(\d+)\s*(?:m|min|mins|minute|minutes)\b/), hm = s.match(/(\d+)\s*h\s*(\d{1,2})\b/);
  if(hm) return +hm[1] * 60 + +hm[2];
  if(h) m += Math.round(parseFloat(h[1]) * 60);
  if(mm) m += +mm[1];
  if(!m && /^\s*\d+\s*$/.test(s)) m = +s;
  return m;
}
/* ⏱ timed sections: one row per part (minutes; empty = goes with the part before it) and a break after it */
const stuParts = () => S.items.filter(it => it.type === "section");
const partName = (it, i) => (String(it.text || "").split("\n")[0].replace(/[*_#$\\]/g, "").trim() || "Part " + (i + 1)).slice(0, 60);
function secUI(){
  const P = stuParts(), on = $("#stuSecOn").checked && P.length > 1 && !$("#stuNoTime").checked;
  $("#stuSecRow").classList.toggle("hidden", P.length < 2 || stuMode() === "read");
  $("#stuSecs").classList.toggle("hidden", !on);
  if(on && !$("#stuSecs").dataset.built){
    const M = S.d.stuSecs || {};
    $("#stuSecs").innerHTML = `<table class="sec-tbl"><tr><th>Part</th><th>Minutes</th><th>Break after</th></tr>${P.map((it, i) => { const m = M[it.id] || {};
      return `<tr><td>${esc(partName(it, i))}</td><td><input type="number" min="1" max="600" class="lib-in" data-secmin="${it.id}" value="${m.min || ""}" placeholder="${i ? "with the part above" : "minutes"}"></td>
      <td>${i < P.length - 1 ? `<input type="number" min="0" max="60" class="lib-in" data-secbrk="${it.id}" value="${m.brk || ""}" placeholder="none"> min` : ""}</td></tr>`; }).join("")}</table>
      <p class="hint">Leave a part's minutes empty to time it together with the part above. A break starts by itself when a section is handed in; students can start the next section early. Extra time (%) applies to every section.</p>`;
    $("#stuSecs").dataset.built = "1";
  }
  $("#stuMin").disabled = $("#stuNoTime").checked || on;
  if(on){ const t = secPlan(); if(t.total) $("#stuMin").value = t.total; }
}
// the sections as the student file gets them (minutes before extra time), from the rows
function secPlan(){
  const P = stuParts(), out = []; let total = 0;
  P.forEach((it, i) => {
    const mi = $(`#stuSecs [data-secmin="${it.id}"]`), bi = $(`#stuSecs [data-secbrk="${it.id}"]`);
    const m = Math.max(0, Math.round(+(mi && mi.value) || 0)), b = Math.max(0, Math.round(+(bi && bi.value) || 0));
    if(m || !out.length) out.push({ from: it.id, title: partName(it, i), min: m, breakMin: 0 });
    total += m; out[out.length - 1].breakMin = b;
  });
  if(out.length) out[out.length - 1].breakMin = 0;
  return { secs: out, total };
}
function stuTotal(){
  if(typeof secUI === "function" && $("#stuSecRow")) secUI();
  const no = $("#stuNoTime").checked, base = Math.max(0, +$("#stuMin").value || 0), ex = +$("#stuExtra").value;
  $("#stuExtra").disabled = no;
  $("#stuTotal").innerHTML = no ? "The student has as long as they need." : base ? `Total time: <b>${Math.round(base * (1 + ex / 100))} minutes</b>${ex ? ` (${base} + ${ex}% extra)` : ""}. You can add more during the test (👩‍🏫 teacher menu).` : "Type the time in minutes.";
}
["#stuMin", "#stuExtra", "#stuNoTime"].forEach(s => $(s).addEventListener("input", stuTotal));
$("#stuSecOn").addEventListener("change", stuTotal);
$("#stuSecs").addEventListener("input", () => { const M = S.d.stuSecs = S.d.stuSecs || {};
  document.querySelectorAll("#stuSecs [data-secmin]").forEach(i => { M[i.dataset.secmin] = Object.assign(M[i.dataset.secmin] || {}, { min: i.value }); });
  document.querySelectorAll("#stuSecs [data-secbrk]").forEach(i => { M[i.dataset.secbrk] = Object.assign(M[i.dataset.secbrk] || {}, { brk: i.value }); });
  stuTotal(); });
const stuMode = () => (document.querySelector('input[name="stuMode"]:checked') || {}).value || "answer";
function stuModeUI(){
  const read = stuMode() === "read";
  $("#stuReadRow").classList.toggle("hidden", read); $("#stuDrawRow").classList.toggle("hidden", read); $("#stuClipRow").classList.toggle("hidden", read);
  $("#stuVoiceRow").classList.toggle("hidden", (S.d.lang || "en") !== "en");
  $("#stuGo").textContent = read ? "⬇ Download the read-aloud file" : "⬇ Download the student file";
  $("#stuRecRow").classList.toggle("hidden", !(read || $("#stuRead").checked));      // 🎙️ only when questions can be read aloud
  stuTotal(); if(typeof liveRowUI === "function") liveRowUI();
  if(typeof recInfo === "function") recInfo();
}
$("#stuRead").addEventListener("change", stuModeUI);
document.querySelectorAll('input[name="stuMode"]').forEach(r => r.addEventListener("change", stuModeUI));
$("#stuCodeNew").onclick = () => { $("#stuCode").value = BC.newCode(8); };
$("#stuTCodeNew").onclick = () => { $("#stuTCode").value = BC.newCode(10); codeWarn(); };
async function openStudentDialog(){
  if(!S.items.some(it => it.type === "q")){ toast("Add some questions first."); return; }
  if(!(window.crypto && crypto.subtle)){ toast("This browser can't make sealed files. Please use Chrome, Edge, Firefox or Safari."); return; }
  $("#stuForm").classList.remove("hidden"); $("#stuDone").classList.add("hidden");
  $("#stuOpen").value = S.d.stuOpen && new Date(S.d.stuOpen) > new Date() ? S.d.stuOpen : "";
  drawRefInfo();   // an opening time already past is cleared
  $("#stuMin").value = parseDur(S.d.duration) || 60; $("#stuExtra").value = "0"; $("#stuNoTime").checked = false; $("#stuVer").value = ""; $("#stuCalc").value = "";   // the calculator starts at None each time: the teacher chooses it for this exam
  setCodeMode(dayCodes() ? "day" : "new");      // today's agreed codes, if there are any, else new ones
  if($("#stuLive")) $("#stuLive").checked = !!S.d.stuLive;
  $("#stuSecs").dataset.built = ""; $("#stuSecOn").checked = !!S.d.stuSecOn && stuParts().length > 1;
  stuTotal(); keyRow(); stuModeUI(); stuTab("time"); stuTabsInfo(); openModal("#stuModal");
}
/* 🤝 codes agreed for the day (one start code and one teacher code for every exam in the room):
   typed once, remembered in this browser until midnight, never in the project file */
const DAY_K = "bee-day-codes", today = () => new Date().toLocaleDateString("en-CA");
function dayCodes(){ try{ const d = JSON.parse(localStorage.getItem(DAY_K) || "null"); if(d && d.date === today() && (d.code || d.tcode)) return d; localStorage.removeItem(DAY_K); }catch(e){} return null; }
let CODE_MODE = "new";
function setCodeMode(m){
  CODE_MODE = m; document.querySelectorAll("#stuCodeMode [data-cm]").forEach(b => b.classList.toggle("on", b.dataset.cm === m));
  $("#stuDayHint").classList.toggle("hidden", m !== "day");
  ["#stuCode", "#stuTCode"].forEach(s => $(s).placeholder = m === "day" ? "agreed code, or leave empty" : "");
  if(m === "new"){ $("#stuCode").value = BC.newCode(8); $("#stuTCode").value = BC.newCode(10); }   // the teacher code: 10 random letters and digits (it unlocks everything)
  else { const d = dayCodes() || {}; $("#stuCode").value = d.code || ""; $("#stuTCode").value = d.tcode || ""; }
  codeWarn();
}
document.querySelectorAll("#stuCodeMode [data-cm]").forEach(b => b.onclick = () => setCodeMode(b.dataset.cm));
$("#stuDayForget").onclick = e => { e.preventDefault(); try{ localStorage.removeItem(DAY_K); }catch(_){} setCodeMode("day"); toast("Today's codes are forgotten in this browser."); };
// a gentle word about codes that are easy to guess (it doesn't stop the export)
const easyCode = c => { const n = BC.norm(c); return n.length > 0 && (/^(.)\1+$/.test(n) || /^(.)\1{3}(.)\2{3}$/.test(n) || "0123456789".includes(n) || "ABCDEFGHIJKLMNOPQRSTUVWXYZ".includes(n) || /^(1234|ABCD|0000|1111|AAAA)/.test(n) || /PASSWORD|TEACHER|EXAM|TEST|SCHOOL/.test(n)); };
function codeWarn(){
  const w = $("#stuCodeWarn"), bad = [["start code", $("#stuCode").value], ["teacher code", $("#stuTCode").value]].filter(([, v]) => easyCode(v)).map(([n]) => n);
  const t = BC.norm($("#stuTCode").value), short = t.length > 0 && t.length < 10;
  w.classList.toggle("hidden", !bad.length && !short);
  w.innerHTML = short ? `⚠ The teacher code needs <b>at least 10 letters or digits</b>: it unlocks everything, so it must be hard to crack. <button type="button" class="linkbtn" id="stuTCodePlus">＋ 3 random</button> (e.g. ${esc($("#stuTCode").value.trim())}-${esc(BC.newCode(3).replace("-", ""))})`
    : bad.length ? `⚠ The ${bad.join(" and the ")} ${bad.length > 1 ? "are" : "is"} easy to guess. A mix of letters and digits (like K7MP3-XQ9W2) is safer.` : "";
}
document.addEventListener("click", e => { if(e.target.id !== "stuTCodePlus") return; const v = $("#stuTCode").value.trim().replace(/-+$/, ""); $("#stuTCode").value = (v ? v + "-" : "") + BC.newCode(4).replace("-", "").slice(0, 3); $("#stuTCode").dispatchEvent(new Event("input", { bubbles: true })); });
["#stuCode", "#stuTCode"].forEach(s => $(s).addEventListener("input", codeWarn));

/* ---- the paper as HTML (same reader as the printed paper) ---- */
// spoken form of maths and text (66_speech.js): language and British/American set when the file is made
let SAY = { lang: "en", us: false };
const speakTex = t => " " + SPEECH.tex(t, SAY.lang, SAY) + " ";
// keeps the spaces at the edges of a run: "Choose " + **all** + " the" must not be read as "Chooseallthe"
const speakText = t => { t = String(t || ""); const w = SPEECH.text(t, SAY.lang); return w ? (/^\s/.test(t) ? " " : "") + w + (/\s$/.test(t) ? " " : "") : (/\s/.test(t) ? " " : ""); };
// a table cell counts as "to fill in" when it is empty (or only ___ … ?) and is not a header cell
const blankCell = runs => !runs.length || /^[\s_.…?-]*$/.test(runs.map(r => r.t === "math" ? "x" : r.s).join(""));
function studentRich(text, q, pics){
  const plain = []; let ti = -1;
  const runsH = rs => rs.map(r => {
    if(r.t === "math"){ const m = texSVG(r.tex, !!r.display); plain.push(speakTex(r.tex)); return m.err || !m.svg ? esc(r.tex) : `<span class="math" role="img" aria-label="${esc(speakTex(r.tex).trim())}">${m.svg}</span>`; }
    plain.push(speakText(r.s));
    let h = esc(r.s); if(r.b) h = "<b>" + h + "</b>"; if(r.i) h = "<i>" + h + "</i>"; if(r.u) h = "<u>" + h + "</u>"; if(r.x) h = "<s>" + h + "</s>"; if(r.c) h = `<span style="color:${esc(cssHex(r.c))}">` + h + "</span>"; return h;
  }).join("");
  const pic = (id, P, size, align) => { pics[id] = { src: P.src, w: P.w, h: P.h }; plain.push(SAY.lang === "fr" ? " (image) " : " (picture) "); return `<div class="picwrap" style="text-align:${align || "center"}"><img class="pic" data-pic="${esc(id)}" src="${P.src}" alt="Picture" style="width:${size || 100}%"></div>`; };
  let floated = false;
  const html = parseRich(text, fmtOf(q)).map((b, bi, BL) => {
    if(b.skip) return "";
    if(b.type === "gap"){ plain.push(". "); return "<div style='height:.6em'></div>"; }
    if(b.type === "img" && b.mode === "row"){      // ⇆ side by side
      const R = picRow(BL, bi).filter(x => picData(x.id));
      return `<div class="picrow" style="justify-content:${{ left: "flex-start", right: "flex-end" }[b.align] || "center"}">` + R.map(x => `<div class="picwrap" style="width:${x.size}%">` + pic(x.id, picData(x.id), 100, "center").replace(/^<div class="picwrap"[^>]*>|<\/div>$/g, "") + "</div>").join("") + "</div>";
    }
    if(b.type === "img" && b.mode === "wrap" && b.align !== "center"){     // the text after it flows beside it
      const P = picData(b.id); if(!P) return ""; floated = true;
      return `<div class="picwrap wrap-${b.align}" style="width:${Math.min(65, b.size)}%">` + pic(b.id, P, 100, "center").replace(/^<div class="picwrap"[^>]*>|<\/div>$/g, "") + "</div>";
    }
    if(b.type === "img"){ const P = picData(b.id); return P ? pic(b.id, P, b.size, b.align) : ""; }
    if(b.type === "pic"){ plain.push((SAY.lang === "fr" ? " (image : " : " (picture: ") + b.desc + ") "); return `<div class="picmiss">Picture: ${esc(b.desc)}</div>`; }
    if(b.type === "mol"){ const m = MOLS[b.smi]; plain.push((SAY.lang === "fr" ? " (molécule " : " (molecule ") + (b.cap || "") + ") "); return m && m.png ? `<div class="molbox"><img src="${m.png}" alt="Molecule ${esc(b.cap || b.smi)}">${b.cap ? `<div>${esc(b.cap)}</div>` : ""}</div>` : esc(b.smi); }
    if(b.type === "display"){ const m = texSVG(b.tex, true); plain.push(speakTex(b.tex)); return `<div class="disp"><span class="math" role="img" aria-label="${esc(speakTex(b.tex).trim())}">${m.err || !m.svg ? esc(b.tex) : m.svg}</span></div>`; }
    if(b.type === "table"){ ti++; const h = "<table>" + b.rows.map((r, i) => "<tr>" + r.map((c, k) => { const head = b.header && i === 0, t = head ? "th" : "td";
      const x = !head && blankCell(c) ? `<td class="blank" data-cell="${ti}:${i}:${k}"></td>` : `<${t}>` + runsH(c) + `</${t}>`; plain.push(", "); return x; }).join("") + "</tr>").join("") + "</table>"; plain.push(". "); return h; }
    if(b.pic){      // #19 a picture option: the picture, then its caption; read aloud as "picture: caption"
      const P = picData(b.pic), hasCap = b.runs.some(r => r.t === "math" || String(r.s || "").trim()); plain.push((SAY.lang === "fr" ? " image" : " picture") + (hasCap ? ": " : " "));
      const cap = runsH(b.runs); plain.push(". ");
      if(P) pics[b.pic] = { src: P.src, w: P.w, h: P.h };
      return `<div class="optpic">${P ? `<img class="pic" data-pic="${esc(b.pic)}" src="${P.src}" alt="${esc(SAY.lang === "fr" ? "Image" : "Picture")}">` : ""}${cap ? `<div class="optcap">${cap}</div>` : ""}</div>`;
    }
    const x = `<div style="padding-left:${b.ind ? 1.2 : 0}em${b.align ? ";text-align:" + b.align : ""}${b.scale && b.scale !== 1 ? ";font-size:" + b.scale + "em" : ""}">${b.bullet ? "• " : ""}${runsH(b.runs) || "&nbsp;"}</div>`;
    plain.push(". "); return x;
  }).join("") + (floated ? '<div style="clear:both"></div>' : "");
  return { html, plain: plain.join("").replace(/\s*\.\s*(\.\s*)+/g, ". ").replace(/\s+/g, " ").replace(/^[\s.]+|[\s.]+$/g, "") };
}
function attachedPic(it, pics){
  if(!it.img || !safeSrc(it.img.src)) return "";
  const id = "q_" + it.id; pics[id] = { src: it.img.src, w: it.img.w, h: it.img.h };
  return `<div class="picwrap" style="text-align:${["left", "center", "right"].includes(it.imgAlign) ? it.imgAlign : "left"}"><img class="pic" data-pic="${esc(id)}" src="${esc(it.img.src)}" alt="Picture" style="width:${safeNum(it.imgSize || 100, 1, 100, 100)}%"></div>`;
}
function optionList(it){
  return (it.options || []).map((o, i) => [String(o || ""), i]).filter(([o]) => o.trim()).map(([o, i], k) => ({ o, i, L: LETTERS[k].toUpperCase() }));
}
const SPACE_KINDS = /^(lines|blank|grid|box|numberline|axes)$/;
function areaSpec(space, lines, range, dflt){
  const kind = SPACE_KINDS.test(space || "") ? space : "lines";
  return { kind, lines: num(lines) || dflt, range: range || "" };
}
function buildPaper(items){
  const pics = {}, M = (() => { const saved = S.items; S.items = items; try{ return computeMeta(); }finally{ S.items = saved; } })();
  const out = [];
  for(const it0 of items){
    const it = cloneItem(it0); ensureOptions(it);
    if(it.type === "section"){ const r = studentRich(it.text, it, pics); out.push({ k: "sec", id: it.id, html: r.html, plain: r.plain }); continue; }
    if(it.type !== "q"){
      if(it.pagebreak || !((it.text || "").trim() || it.img)) continue;
      const r = studentRich(it.text, it, pics); out.push({ k: "note", id: it.id, heading: !!it.heading, html: r.html + attachedPic(it, pics), plain: r.plain }); continue;
    }
    const subs = Array.isArray(it.subs) ? it.subs : [], subMarks = subs.some(sb => num(sb.marks) > 0);
    const r = studentRich(it.text, it, pics);
    const q = { k: "q", id: it.id, no: it.nonum ? "" : String(M.meta[it.id] || ""), marks: S.d.showMarks !== false && !it.hideMarks && qMarks(it) > 0 && !subMarks ? fmt(qMarks(it)) : "",
      html: r.html + attachedPic(it, pics), plain: r.plain, mcq: it.mcq || "" };
    if(it.mcq){ q.opts = optionList(it).map(({ o, i, L }) => { const x = studentRich(o, null, pics); return { i, L, html: x.html, plain: x.plain }; }); }
    const hasSpace = num(it.lines) > 0 || /^(numberline|axes)$/.test(it.space || "");
    q.ans = it.mcq ? (hasSpace ? areaSpec(it.space, it.lines, it.range, 3) : null) : subs.length ? (hasSpace ? areaSpec(it.space, it.lines, it.range, 3) : null) : areaSpec(it.space, it.lines, it.range, 3);
    q.subs = subs.map((sb, k) => { const x = studentRich(sb.text || "", null, pics); return { key: sb.id || String(k), L: "(" + LETTERS[k] + ")", marks: S.d.showMarks !== false && num(sb.marks) > 0 ? fmt(num(sb.marks)) : "", html: x.html, plain: x.plain, ans: areaSpec(sb.space, sb.lines, sb.range, 3) }; });
    out.push(q);
  }
  const insR = S.d.instructions ? studentRich(String(S.d.instructions), null, pics) : { html: "", plain: "" }, ins = insR.html;
  return { paper: { lang: S.d.lang || "en", cover: { title: S.d.title || "Exam", subtitle: S.d.subtitle || "", subject: S.d.subject || "", teacher: S.d.teacher || "", date: S.d.date || "", durationText: S.d.duration || "", total: M.total ? fmt(M.total) : "", instructionsHTML: ins, instructionsPlain: insR.plain }, items: out, pics },
           nq: out.filter(x => x.k === "q").length, total: M.total };
}

/* ---- make the student file ---- */
async function playerTemplate(){
  if(PLAYER) return PLAYER;
  const r = await fetch("student/player.html"); if(!r.ok) throw new Error("couldn't load the student version (" + r.status + ")");
  return r.text();
}
let lastExport = null;
$("#stuGo").onclick = async () => {
  const btn = $("#stuGo");
  // agreed codes: an empty box gets a code made up for this exam only
  const typed = { code: $("#stuCode").value.trim(), tcode: $("#stuTCode").value.trim() };
  const day = CODE_MODE === "day", code = typed.code || (day ? BC.newCode(8) : ""), tcode = typed.tcode || (day ? BC.newCode(10) : "");
  if(BC.norm(code).length < 6){ toast("The start code needs at least 6 letters or numbers."); return; }
  if(BC.norm(tcode).length < 10){ toast("The teacher code needs at least 10 letters or digits (like K7MP3-XQ9W2): it unlocks everything, so it must be hard to crack from the student file. Press ↻ for a new one, or ＋ 3 random to strengthen yours.", 8000); $("#stuTCode").focus(); return; }
  if(BC.norm(code) === BC.norm(tcode)){ toast("The start code and the teacher code must be different."); return; }
  if(CODE_MODE === "day"){ try{ localStorage.setItem(DAY_K, JSON.stringify({ date: today(), code: typed.code || "", tcode: typed.tcode || "" })); }catch(_){} }
  btn.disabled = true; const lbl = btn.textContent; btn.textContent = "Making the file…";
  try{
    const ver = $("#stuVer").value, mode = stuMode(), accent = (S.d.lang || "en") === "en" ? $("#stuVoice").value : (S.d.lang === "fr" ? "fr-FR" : S.d.lang);
    SAY = { lang: S.d.lang === "fr" ? "fr" : "en", us: accent === "en-US" };
    const items = ver ? versionItems(S.items, ver, true, true) : S.items.map(cloneItem);
    await prepareMath({ items, logo: S.logo });
    const { paper, nq, total } = buildPaper(items);
    // 🎙️ the teacher's recordings that still match their text (in this version), inside the locked paper
    if(mode === "read" || $("#stuRead").checked){ const au = voiceFor(items); if(Object.keys(au).length) paper.audio = au; }
    const noTime = $("#stuNoTime").checked, base = noTime ? 0 : Math.max(1, +$("#stuMin").value || 60), extraPct = noTime ? 0 : +$("#stuExtra").value;
    // ⏱ timed sections (the minutes of each get the same extra time as the whole test)
    let sections = null;
    if(!noTime && mode !== "read" && $("#stuSecOn").checked && stuParts().length > 1){
      const { secs } = secPlan();
      if(!secs[0].min){ stuTab("time"); toast("Type the minutes for the first part (or untick Timed sections)."); return; }
      if(secs.length > 1) sections = secs.map(x => Object.assign(x, { min: Math.round(x.min * (1 + extraPct / 100)) }));
    }
    S.d.stuSecOn = $("#stuSecOn").checked;
    const key = await needSchoolKey();
    if(!key){ toast("The school key is needed to make student files."); return; }
    const salt = BC.b64e(BC.rnd(16)), iter = 250000, salt2 = BC.b64e(BC.rnd(16)), iter2 = 600000;   // 🛡 the teacher code's check: 600,000 rounds (OWASP 2023)
    const snap = { d: JSON.parse(JSON.stringify(S.d)), logo: S.logo, items: JSON.parse(JSON.stringify(items)), version: ver, exportedAt: Date.now() };
    const EXAM = {
      bee: "student-exam", v: 1, examId: BC.b64e(BC.rnd(12)).replace(/[+/=]/g, "x"), title: S.d.title || "Exam", subject: S.d.subject || "", version: ver,
      nq, total: total ? fmt(total) : "", timeMin: noTime ? 0 : Math.round(base * (1 + extraPct / 100)), baseMin: base, extraPct,
      opensAt: $("#stuOpen").value ? +new Date($("#stuOpen").value) : 0,
      sections, live: typeof liveCfg === "function" ? liveCfg() : null,
      ref: S.d.ref && (S.d.ref.pages || []).length ? { name: S.d.ref.name || "", pages: S.d.ref.pages } : null,   // 📄 reference sheet   // ⏰ can't start before this (the teacher code can)
      acc: { overlay: $("#accOverlay").checked, ruler: $("#accRuler").checked, spacing: $("#accSpacing").checked, highlight: $("#accHigh").checked, breaks: $("#accBreaks").checked, clock: $("#accClock").value },
      mode, accent, readAloud: mode === "read" || $("#stuRead").checked, drawing: mode !== "read" && $("#stuDraw").checked, clip: mode !== "read" && $("#stuClip").checked, calc: $("#stuCalc").value || "", lang: S.d.lang || "en",
      kid: key.kid, pub: key.pub, salt, iter, paper: await BC.lock(await BC.codeKey(code, salt, iter), paper),
      unlock: { salt: salt2, iter: iter2, hash: await BC.codeHash(tcode, salt2, iter2) },
      teacher: await BC.seal({ snap, startCode: code, teacherCode: tcode }, key.pub)
    };
    const tpl = await playerTemplate();
    const html = tpl.replace("/*__EXAM" + "__*/null", () => JSON.stringify(EXAM).replace(/<\//g, "<\\/").replace(/<!--/g, "<\\!--"));
    const name = fileStem(examStem(S.d), ver && "Version " + ver, mode === "read" ? "read-aloud" : "computer version") + ".html";
    S.d.stuOpen = $("#stuOpen").value || ""; changed();
    if(EXAM.live){ roomPublish(EXAM, S.d.title || "Exam"); roomRemember(EXAM.examId, (S.d.title || "Exam") + (ver ? " · version " + ver : ""), EXAM.live.room); S.d.stuLive = true; } else S.d.stuLive = false;
    lastExport = { opensAt: EXAM.opensAt, mode, name, code, tcode, shared: CODE_MODE === "day" ? { code: !!typed.code, tcode: !!typed.tcode } : null, title: S.d.title || "Exam", subject: S.d.subject || "", stem: examStem(S.d), ver, base, extraPct, timeMin: EXAM.timeMin, sections: EXAM.sections, live: EXAM.live, examId: EXAM.examId, nq, kid: key.kid, readAloud: EXAM.readAloud, calc: EXAM.calc || "" };
    $("#stuFile").textContent = name; $("#stuShowCode").textContent = code; $("#stuShowTCode").textContent = tcode;
    // show "ready" first, then download: Safari could leave the window blank when both happened at once
    $("#stuLiveDone").classList.toggle("hidden", !EXAM.live); $("#stuRoomGo").classList.toggle("hidden", !EXAM.live); if(EXAM.live) $("#stuLivePage").textContent = EXAM.live.page;
    $("#stuForm").classList.add("hidden"); $("#stuDone").classList.remove("hidden"); repaint($("#stuModal .box"));
    await new Promise(r => setTimeout(r, 80));
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([html], { type: "text/html" })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    // 🖨 the invigilator sheet comes with it, so it isn't forgotten (the button below downloads it again)
    setTimeout(() => { try{ $("#stuSheet").click(); }catch(e){ console.warn("invigilator sheet:", e); } }, 900);
    setTimeout(() => repaint($("#stuModal .box")), 400);
  }catch(e){ console.error(e); toast("Couldn't make the student file: " + e.message); }
  finally{ btn.disabled = false; btn.textContent = lbl; }
};

/* ---- 🖨 invigilator sheet ---- */
const TAKE_A_TEST_QR = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAARgAAAEYAQAAAACv9dQhAAABkklEQVR42u2aSW7DUAxDySL3v/LrQtNvF+0BJBtIHNsrgiJFKUb/Hl/a+454vkGguMgrSWzG55MIuZFCxg923s4f4jMIhMhb82QzPvOOQZIxkk9/pr6KSBaOosLIHD6JTwmPX/Jg6sn5V6rN7/P8S5+GIXhDEOcHdOdf5V1jXdUMofMvyaJkRxC/g1Fmuz5jFTpYj3MZh6Xt5o+rwhxnds9Td8vxQdhyCDNUZdkuq9/e/xgZY1kms5cZUdqMT1QTFh4hYgyf9f5OjzXS32fEISQ4f496CjvPwlLSant9fTUqo83w9kPW+nxBg9IxIzRbeLm/16wwxFnO+OWeBXk7PiqqqHJFQpU3zHL+/AzwUVKeEZnXzzdacVAzKRQpni3vn7PEKm0Jx37HRa/t9RUF1alCjG4ja7n+vFftZr3HuHyhZ/5MDsgyXOT17U8jW+QO45lFR3O9fr6hmoUZ3MZVwf72g+oNvIVag0K8ffm9lYhavLsWheb4wyxMK4cR5RXOv70/nHRRXdDE1O388f1/7M/jG2jAINqwz8IjAAAAAElFTkSuQmCC";   // → https://jishnu-suresh.github.io/take-a-test/
$("#stuSheet").onclick = () => {
  const X = lastExport; if(!X) return;
  const { jsPDF } = window.jspdf, doc = new jsPDF({ unit: "mm", format: S.d.paper === "letter" ? "letter" : "a4" });
  const PW = doc.internal.pageSize.getWidth(), PH = doc.internal.pageSize.getHeight(); let y = 20;
  const room = h => { if(y + h > PH - 17){ doc.addPage(); y = 20; } };     // a long sheet carries on, on a second page
  const T = (s, size, style, col, x, opt) => { doc.setFont("helvetica", style || "normal"); doc.setFontSize(size); doc.setTextColor(...(col || [38, 34, 28])); doc.text(s, x || 20, y, opt); };
  const para = (s, size) => { doc.setFont("helvetica", "normal"); doc.setFontSize(size || 10.5); doc.setTextColor(38, 34, 28); doc.splitTextToSize(s, PW - 46).forEach(l => { room(4.7); doc.text(l, 26, y); y += 4.7; }); };
  // 📱 top right: a QR code that opens the test page (take-a-test), for devices that can't open the file directly
  const QS = 24, QX = PW - 20 - QS;
  try{ doc.addImage(TAKE_A_TEST_QR, "PNG", QX, 11, QS, QS); }catch(e){ console.warn("QR", e); }
  doc.setFont("helvetica", "normal"); doc.setFontSize(7.5); doc.setTextColor(118, 110, 98);
  doc.text("Scan to open", QX + QS / 2, 11 + QS + 3.5, { align: "center" }); doc.text("the test page", QX + QS / 2, 11 + QS + 6.7, { align: "center" });
  const fitW = QX - 6 - 20, fit = (t, size, style) => { doc.setFont("helvetica", style); let z = size; doc.setFontSize(z); while(z > 11 && doc.getTextWidth(t) > fitW){ z -= .5; doc.setFontSize(z); }
    let u = t; while(doc.getTextWidth(u) > fitW && u.length > 4) u = u.slice(0, -2).trimEnd() + "…"; return [u, z]; };   // the title never runs under the QR code
  T(X.mode === "read" ? "INVIGILATOR SHEET - READ-ALOUD VERSION" : "INVIGILATOR SHEET - COMPUTER VERSION", 9, "bold", [140, 102, 32]); y += 7;
  { const [t, z] = fit(X.title, 17, "bold"); T(t, z, "bold"); } y += 6;
  { const [t, z] = fit([X.subject, X.ver ? "Version " + X.ver : "", X.nq + " questions"].filter(Boolean).join("   |   "), 10.5, "normal"); T(t, z, "normal", [118, 110, 98]); } y += 6;
  T(X.timeMin ? `Time: ${X.timeMin} minutes` + (X.extraPct ? `  (${X.base} min + ${X.extraPct}% extra time)` : "") : "Time: no limit", 10.5, "bold"); y += 7;
  if(X.opensAt){ T("Opens: " + new Date(X.opensAt).toLocaleString([], { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) + "  (to start earlier: the teacher code)", 10, "normal", [118, 110, 98]); y += 6; }
  if(X.live){ T("📡 Live exam room" + (X.live.room ? " · " + X.live.room : "") + ": students open the test on " + X.live.page + " and sign in with their school account. No Wi-Fi: start it offline with the teacher code.", 9, "normal", [118, 110, 98]); y += 6; }
  if(X.sections){ T("Timed sections: " + X.sections.map((x, i) => `${i + 1}. ${x.title} ${x.min} min` + (x.breakMin ? ` + ${x.breakMin} min break` : "")).join(" · "), 9.5, "normal", [118, 110, 98]); y += 5;
    T("Students see one section at a time and can't go back. A break starts by itself; the next section starts when it ends.", 9, "normal", [118, 110, 98]); y += 6; }
  if(X.mode !== "read"){ T("Students can't end the test before the time is up: only you can, with the teacher code.", 9.5, "normal", [118, 110, 98]); y += 6;
    if(X.timeMin){ T("At the end: 30 seconds to finish the sentence, then it ends and saves by itself. More time: \"Teacher: more time\" + the teacher code.", 9.5, "normal", [118, 110, 98]); y += 6; } }
  // green = can be shared, red = never: the words say it too (black-and-white printers, colour-blind readers)
  const box = (x, label, code, note, col, fill, dashed) => {
    doc.setFillColor(...fill); doc.setDrawColor(...col); doc.setLineWidth(dashed ? .6 : .9); if(dashed) doc.setLineDashPattern([2, 1.4], 0); doc.roundedRect(x, y, 80, 26, 3, 3, "FD"); doc.setLineDashPattern([], 0);
    doc.setFont("helvetica", "bold"); doc.setFontSize(9); doc.setTextColor(...col); doc.text(label, x + 40, y + 6.5, { align: "center" });
    doc.setFont("courier", "bold"); doc.setFontSize(21); doc.setTextColor(38, 34, 28); doc.text(code, x + 40, y + 16, { align: "center" });
    doc.setFont("helvetica", "bold"); doc.setFontSize(8); doc.setTextColor(...col); doc.text(note, x + 40, y + 22.5, { align: "center" });
  };
  box(20, "START CODE - OK TO SHARE", X.code, "you may share it with the class", [42, 125, 79], [238, 247, 241], true);
  box(PW - 100, "TEACHER CODE - DO NOT SHARE", X.tcode, "NEVER share it - keep it to yourself", [192, 57, 43], [253, 238, 236], false);
  y += 32;
  if(X.shared && (X.shared.code || X.shared.tcode)){   // 🤝 the day's agreed codes: the invigilator knows they open the other exams too
    const which = X.shared.code && X.shared.tcode ? "Both codes are" : X.shared.code ? "The start code is" : "The teacher code is";
    doc.setFont("helvetica", "bold"); doc.setFontSize(9.5); doc.setTextColor(118, 110, 98);
    doc.text(`${which} shared with other exams today (codes agreed for the day).`, PW / 2, y - 2, { align: "center" }); y += 5;
  }
  // the two things everyone in the room must know, in bold
  const notice = (lines, col, fill) => {
    doc.setFont("helvetica", "bold"); doc.setFontSize(10.5);
    const L = lines.flatMap(t => doc.splitTextToSize(t, PW - 52)), h = L.length * 5.2 + 7;
    doc.setDrawColor(...col); doc.setFillColor(...fill); doc.setLineWidth(.7); doc.roundedRect(20, y, PW - 40, h, 2.5, 2.5, "FD");
    doc.setTextColor(...col); L.forEach((l, i) => doc.text(l, 26, y + 7.5 + i * 5.2)); y += h + 5;
  };
  notice(["Share the START CODE with the class. NEVER share the TEACHER CODE: it unlocks tests, adds time and ends them."], [138, 100, 24], [251, 243, 223]);
  notice(["TELL STUDENTS: DON'T PRESS Cmd, Ctrl OR THE WINDOWS KEY - it LOCKS THE TEST. (Shift and Option/AltGr are fine.)"], [176, 58, 46], [252, 237, 234]);
  const step = (n, title, body) => { room(14); T(n + "  " + title, 11.5, "bold"); y += 5.5; body.forEach(b => para("•  " + b)); y += 2.5; };
  if(X.mode === "read"){
    step("1", "Before the test", ["Copy \u201C" + X.name + "\u201D to the student's laptop and open it in Chrome or Edge (no internet needed). The student writes on the printed paper as usual.", "Plug in the charger; give the student headphones. Most natural voices: Edge \u201CNatural\u201D or Chrome Google voices (need internet); on a Mac, download an Enhanced voice beforehand."]);
    step("2", "Starting", ["Type the START CODE and press Open the paper."]);
    step("3", "During the test", ["The student clicks the speaker next to a question. Leaving the screen LOCKS the paper: type the TEACHER CODE."].concat(X.calc ? ["The " + (CALC_LABEL[X.calc] || X.calc) + " calculator is on the screen (top bar). Teacher button + TEACHER CODE to change it or take it away."] : [], ["File closed by mistake? Open it again and type the START CODE."]));
    step("4", "At the end", ["The student presses Finish. Collect the printed paper: nothing to collect from the laptop."]);
  }else{
    step("1", "Before the test", ["Copy \u201C" + X.name + "\u201D to each laptop and open it in Chrome or Edge (no internet needed). Plug in the chargers. Macs: turn off 3- and 4-finger trackpad swipes (System Settings > Trackpad > More Gestures).", "Optional: \u201CTeacher options\u201D on the start screen chooses a folder or USB stick for backups and answers (otherwise: Downloads)."]);
    step("2", "Starting", ["The student types their name and the START CODE, then presses Start. The clock starts."]);
    step("3", "During the test", ["Leaving the test screen or pressing Cmd, Ctrl or the Windows key LOCKS it: type the TEACHER CODE. Every lock is recorded. Accident? Tick Give this time back before Unlock.", "Teacher button (top) + TEACHER CODE: add time, change the calculator, rest break, or end the test.", "File closed or laptop crashed? Open the same file again and type the START CODE. On another laptop: \u201CTeacher options\u201D, then \u201CCarry on from a backup\u201D."]);
    step("4", "At the end", ["The student presses End the test (or time runs out). Collect the \u201C.bee-answers\u201D files straight away (or students press Send to teacher). A renamed file still opens.", "In BEE: Download, then Student answers, makes a PDF of each paper ready to mark (school key " + X.kid.slice(0, 6) + " needed)."]);
  }
  doc.setFont("helvetica", "italic"); doc.setFontSize(8.5); doc.setTextColor(118, 110, 98);
  for(let pg = 1; pg <= doc.getNumberOfPages(); pg++){ doc.setPage(pg); doc.text("Keep this sheet away from students: it has the TEACHER CODE. Made with BEE - " + new Date().toLocaleDateString() + (doc.getNumberOfPages() > 1 ? "  -  page " + pg + " of " + doc.getNumberOfPages() : ""), PW / 2, PH - 12, { align: "center" }); }
  doc.save(fileStem(X.stem || X.title, X.ver && "Version " + X.ver, X.mode === "read" ? "read-aloud" : "", "invigilator sheet") + ".pdf");
};

/* ---- 📥 open student answers ---- */
const ANS = [];
function pickAnswers(){
  // any name: iPads add ".json", downloading again adds "(1)", "_2"… — what's inside decides
  fileChooser("", true, files => { toast("Opening " + (files.length === 1 ? files[0].name : files.length + " answer files") + "…", 2500); loadAnswers(files); });
}
$("#ansMore").onclick = pickAnswers;
async function loadAnswers(files){
  const ks = await teacherKeys();
  for(const f of files){
    const row = { file: f.name };
    try{
      let o = null; try{ o = JSON.parse(await f.text()); }catch(_){}
      if(!o || o.bee !== "answers" || !o.sealed) throw new Error("not a BEE answers file");
      const k = ks.find(k => k.kid === o.kid);
      if(!k) throw new Error("sealed with a school key this computer doesn't have (" + String(o.kid).slice(0, 6) + "). Load the school key file first (🐝 School key)");
      const priv = await openKey(k); if(!priv) throw new Error("the school key password is needed to open it");
      row.P = await BC.unseal(o.sealed, priv); row.T = await BC.unseal(o.teacher, priv);
      if(row.T && row.T.snap) cleanItems(row.T.snap.items);      // 🛡 a crafted answers file can't carry harmful pictures
      const dup = ANS.findIndex(r => r.P && r.P.examId === row.P.examId && r.P.name === row.P.name && r.P.startedAt === row.P.startedAt);
      if(dup >= 0) ANS.splice(dup, 1);
    }catch(e){ row.err = e.message; }
    ANS.push(row);
  }
  // in class order, then name order (students with no class after the others, files that couldn't open last)
  ANS.sort((a, b) => !!a.err - !!b.err || (a.err ? 0 : String(a.P.cls || "\uffff").localeCompare(String(b.P.cls || "\uffff"), undefined, { numeric: true, sensitivity: "base" }) || String(a.P.name || "").localeCompare(String(b.P.name || ""), undefined, { numeric: true, sensitivity: "base" })));
  renderAnswers(); openModal("#ansModal");
}
const minsOf = ms => Math.round(ms / 60000);
// ⚠ what's worth a look in a student's record (the PDF has the details and times)
function lookAt(P){
  const L = P.log || [], n = re => L.filter(l => re.test(l.kind)).length, out = [];
  const paste = n(/^tried to paste$/), keys = n(/^tried to leave with the keyboard$/), wrong = n(/^wrong teacher code$/), dev = n(/developer tools/), clock = L.filter(l => l.kind === "clock moved back").reduce((t, l) => t + (l.min || 0), 0);
  if(paste) out.push("tried to paste" + (paste > 1 ? " ×" + paste : ""));
  if(keys) out.push("shortcut keys" + (keys > 1 ? " ×" + keys : ""));
  if(wrong) out.push("wrong teacher code" + (wrong > 1 ? " ×" + wrong : ""));
  if(dev) out.push("developer tools?");
  if(clock) out.push("clock set back " + clock + " min");
  return out;
}
function renderAnswers(){
  $("#ansList").innerHTML = ANS.length ? `<table class="ans-table"><tr><th>Student</th><th>Ended</th><th>Time writing</th><th>Left the test</th><th>To look at</th><th></th></tr>${ANS.map((r, i) => r.err ? `<tr><td colspan="5" class="bad">⚠ ${esc(r.file)}: ${esc(r.err)}</td><td></td></tr>` : `<tr>
    <td><b>${esc(r.P.name)}</b>${r.P.cls ? `<br><span class="hint">${esc(r.P.cls)}</span>` : ""}<br><span class="hint">${esc(r.T.snap.d.title || "")}${r.T.snap.version ? " · Version " + esc(r.T.snap.version) : ""}</span></td>
    <td>${new Date(r.P.endedAt).toLocaleString([], { dateStyle: "short", timeStyle: "short" })}${r.P.endedBy === "time" ? "<br><span class='hint'>time was up</span>" : r.P.endedBy === "teacher" ? "<br><span class='hint'>by the teacher</span>" : ""}</td>
    <td>${minsOf(r.P.endedAt - r.P.startedAt - (r.P.paused || 0))} min${r.P.timeMin ? ` <span class="hint">of ${r.P.timeMin + (r.P.extraMin || 0) + Math.round((r.P.backMs || 0) / 60000)}</span>` : ""}</td>
    <td class="${leftCount(r.P) ? "bad" : ""}">${leftCount(r.P) ? leftCount(r.P) + "×" : "never"}</td>
    <td class="${lookAt(r.P).length ? "bad" : "hint"}">${lookAt(r.P).length ? "⚠ " + lookAt(r.P).map(esc).join("<br>") : "—"}</td>
    <td><button class="btn sm primary" data-anspdf="${i}">⬇ PDF</button></td></tr>`).join("")}</table>
    <p class="hint">Blue in the PDF = what the student typed or chose. Mark it like any paper.</p>` : "<p>No files yet.</p>";
  $("#ansZip").classList.toggle("hidden", ANS.filter(r => r.P).length < 2);   // one student: their own ⬇ PDF is enough
}
const CALC_LABEL = { basic: "Basic", scientific: "Scientific", graphing: "Graphing", desmos: "Desmos Graphing", none: "none" };
const leftCount = P => (P.log || []).filter(l => l.kind === "left").length;
$("#ansList").addEventListener("click", async e => {
  const b = e.target.closest("[data-anspdf]"); if(!b) return;
  b.disabled = true;
  try{ const r = await answerPDF(ANS[+b.dataset.anspdf]); r.doc.save(r.name); }catch(err){ console.error(err); toast("Couldn't make the PDF: " + err.message); }
  b.disabled = false;
});
// write a student's table entries into the question's own table text (same counting as studentRich)
function fillTables(text, cells){
  if(!text || !cells || !Object.keys(cells).length) return text;
  const lines = String(text).split("\n"); let ti = -1;
  for(let i = 0; i < lines.length; i++){
    if(!/^\|.*\|$/.test(lines[i].trim())) continue;
    ti++; let r = -1, j = i;
    for(; j < lines.length && /^\|.*\|$/.test(lines[j].trim()); j++){
      const cs = splitRow(lines[j].trim());
      if(cs.every(c => /^\s*:?-{2,}:?\s*$/.test(c))) continue;
      r++;
      let hit = false;
      cs.forEach((c, k) => { const v = cells[ti + ":" + r + ":" + k]; if(v && String(v).trim()){ cs[k] = " {color:" + BLUE_HEX + "}**" + String(v).replace(/[*_$`{}|\\]/g, " ").trim() + "**{/color} "; hit = true; } });
      if(hit) lines[j] = "|" + cs.join("|") + "|";
    }
    i = j - 1;
  }
  return lines.join("\n");
}
function withTables(snap, P){
  return snap.items.map(it0 => {
    const A = P.answers[it0.id]; if(!A || !A.cells) return it0;
    const pick = src => { const o = {}; Object.entries(A.cells).forEach(([k, v]) => { const [s, c] = k.split("|"); if(s === src) o[c] = v; }); return o; };
    const it = JSON.parse(JSON.stringify(it0));
    it.text = fillTables(it.text, pick("main"));
    (it.subs || []).forEach((sb, k) => { sb.text = fillTables(sb.text, pick("s:" + (sb.id || String(k)))); });
    return it;
  });
}
async function answerPDF(r){
  const snap = r.T.snap, P = r.P, keyOn = $("#ansKey").checked;
  // the multiple-choice questions are printed with the chosen option in blue (and the right one in red with the key):
  // their maths must be ready in those colours too, or it prints as "[LaTeX error]"
  await prepareMath(snap, (snap.items || []).filter(it => it.mcq && Array.isArray(it.options))
    .map(it => [qTextResp(it, ((P.answers || {})[it.id] || {}).choice || [], keyOn), fmtOf(it)]));
  // the student's own maths, drawn in blue
  const jobs = [];
  Object.values(P.answers || {}).forEach(A => Object.values(A.areas || {}).forEach(bl => bl.forEach(b => { if(b.t === "math" && String(b.v || "").trim()){ const m = texSVG(mathColor(b.v, BLUE_HEX), true); if(m.svg && !m.png && !m.err) jobs.push(mathPNG(m).catch(() => {})); } })));
  await Promise.all(jobs);
  const resp = Object.assign({}, P, { title: snap.d.title, version: snap.version });
  if($("#ansMarks") && $("#ansMarks").checked && typeof marksFor === "function") Object.assign(resp, marksFor(r));   // ✍️ the teacher's marks and comments
  // the student's exam is in place only while the PDF is drawn — no waiting, so nothing can save it over yours
  const saved = S; let doc;
  S = { d: snap.d, logo: snap.logo, items: withTables(snap, P) };
  const key = keyOn;
  try{ doc = buildPDF({ final: true, resp, key, version: snap.version || undefined }); }finally{ S = saved; }
  return { doc, name: fileStem(examStem(snap.d), P.name, String(P.cls || "").trim().toLowerCase() === String(snap.d.className || "").trim().toLowerCase() ? "" : P.cls, key ? "answers and key" : "answers") + ".pdf" };
}
$("#ansZip").onclick = async () => {
  const btn = $("#ansZip"), lbl = btn.textContent; btn.disabled = true;
  try{
    const files = [], used = {};
    for(const r of ANS.filter(r => r.P)){
      btn.textContent = "Making PDFs… " + (files.length + 1) + "/" + ANS.filter(r => r.P).length;
      const x = await answerPDF(r); let n = x.name; if(used[n]){ n = n.replace(/\.pdf$/, "_" + (++used[n]) + ".pdf"); } else used[n] = 1;
      files.push({ name: n, data: new Uint8Array(x.doc.output("arraybuffer")) });
    }
    const title = examStem((ANS.find(r => r.P) || {}).T.snap.d);
    const a = document.createElement("a"); a.href = URL.createObjectURL(zipStore(files)); a.download = fileStem(title, "student answers") + ".zip"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }catch(e){ console.error(e); toast("Couldn't make the ZIP: " + e.message); }
  btn.disabled = false; btn.textContent = lbl;
};
// a ZIP with no compression (PDFs are already compressed): enough for "all papers in one download"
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

/* ---- inside buildPDF: the chosen MCQ options in blue, and the answer record page ---- */
// chosen options in blue ◀; with the answer key, the right ones also get a red ✓
function qTextResp(it, chosen, key){
  const ch = new Set(chosen || []), co = new Set(key ? it.correct || [] : []), L = optionList(it);
  if(!L.length) return it.text || "";
  const tick = "  {color:#C0392B}**✓**{/color}";
  return (it.text || "").replace(/\s+$/, "") + "\n" + L.map(({ o, i, L }) =>
    ch.has(i) ? "{color:" + BLUE_HEX + "}**" + L + ". " + o + "  ◀**{/color}" + (co.has(i) ? tick : "") :
    co.has(i) ? "{color:#C0392B}" + L + ". " + o + "{/color}" + tick : L + ". " + o).join("\n");
}
const fmtN = n => String(Math.round(n * 10) / 10);
function respRecord(doc, R, h){
  const { font, SANS, INK, MUTED, PW, PH, ML, MR } = h, BLUE = [31, 79, 184];
  const N0 = doc.getNumberOfPages();
  // every page: who answered it
  for(let p = 1; p <= N0; p++){ doc.setPage(p); font(SANS, "normal", 7.5, BLUE); doc.text((R.name || "") + (R.cls ? " · " + R.cls : "") + "  —  answered on a computer", PW - MR, 7, { align: "right" }); }
  doc.insertPage(1); doc.setPage(1);
  let y = 22;
  font(SANS, "bold", 8.5, [140, 102, 32]); doc.text("ANSWER RECORD  ·  COMPUTER VERSION", ML, y); y += 8;
  font(SANS, "bold", 17, INK); { const tl = doc.splitTextToSize(R.title || "Exam", PW - ML - MR); if(tl.length > 3){ tl.length = 3; tl[2] = tl[2].replace(/\s*\S*$/, "") + " …"; } tl.forEach(l => { doc.text(l, ML, y); y += 7; }); }   // a long title: three lines, then …
  if(R.version){ font(SANS, "normal", 10, MUTED); doc.text("Version " + R.version, ML, y); y += 6; }
  y += 3;
  doc.setFillColor(234, 240, 252); doc.roundedRect(ML, y, PW - ML - MR, 17, 2, 2, "F");
  font(SANS, "bold", 15, BLUE); doc.text(R.name || "", ML + 5, y + 7.5);
  font(SANS, "normal", 9.5, BLUE); doc.text((R.cls ? R.cls + "  ·  " : "") + "Answered on a computer  ·  answers in blue", ML + 5, y + 13);
  y += 25;
  const T = t => new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const used = R.endedAt - R.startedAt - (R.paused || 0), allowed = R.timeMin ? R.timeMin + (R.extraMin || 0) : 0;
  const facts = [
    ["Date", new Date(R.startedAt).toLocaleDateString([], { weekday: "long", day: "numeric", month: "long", year: "numeric" })],
    ["Started", T(R.startedAt)], ["Ended", T(R.endedAt) + (R.endedBy === "time" ? "  (time was up)" : R.endedBy === "teacher" ? "  (ended by the teacher)" : "  (the student ended it)")],
    ["Time used", Math.round(used / 60000) + " minutes" + (R.paused ? "  (+ " + (R.paused < 60000 ? "less than 1" : Math.round(R.paused / 60000)) + " min of rest breaks, clock paused)" : "")],
    ...(R.breaks ? [["Rest breaks", R.breaks + " (supervised)"]] : []),
    ["Time allowed", allowed ? allowed + " minutes" + (R.extraPct ? `  (${R.baseMin} + ${R.extraPct}% extra)` : "") + (R.extraMin ? `  + ${R.extraMin} added by the teacher` : "") + (R.backMs ? `  + ${durS(R.backMs)} given back for locks` : "") : "no limit"]
  ];
  if(R.score) facts.unshift(["Score", `${fmtN(R.score.got)} / ${fmtN(R.score.max)}  (${R.score.max ? Math.round(R.score.got / R.score.max * 100) : 0}%)` + (R.score.ap ? `  ·  AP score ${R.score.ap}` : "") + (R.score.toMark ? `  ·  ${R.score.toMark} answer${R.score.toMark === 1 ? "" : "s"} not marked yet` : "")]);
  facts.forEach(([k, v]) => { font(SANS, "normal", 10, MUTED); doc.text(k, ML, y); font(SANS, "bold", 10, INK); doc.text(String(v), ML + 34, y); y += 6; });
  // what the student used (access arrangements record)
  const p = R.prefs || {}, used2 = [];
  if(p.size && p.size !== 17) used2.push("text size " + (p.size > 17 ? "larger" : "smaller") + " (" + p.size + " px)");
  if(p.font) used2.push(p.font === "dys" ? "OpenDyslexic font" : "easy-read font");
  if(p.space) used2.push("wide line spacing");
  if(p.colour) used2.push(p.colour + " colours");
  if(p.overlay) used2.push(p.overlay + " overlay");
  if(p.letters) used2.push(p.letters + " letter spacing");
  if(p.pointer) used2.push("big pointer");
  if((R.log || []).some(l => l.kind === "reading ruler on")) used2.push("reading ruler");
  if(R.hlCount) used2.push("highlighter");
  const reads = (R.log || []).filter(l => l.kind === "read aloud").length; if(reads) used2.push("read aloud (" + reads + "×)");
  if(p.accents) used2.push("French accents");
  const calcs = [...new Set((R.log || []).filter(l => l.kind === "calculator opened" && l.calc).map(l => CALC_LABEL[l.calc] || l.calc))]; if(calcs.length) used2.push("calculator (" + calcs.join(", ") + ")");
  if(used2.length){
    font(SANS, "normal", 10, MUTED); doc.text("Used", ML, y);
    font(SANS, "bold", 10, INK); doc.splitTextToSize(used2.join(" · "), PW - ML - MR - 34).forEach(l => { doc.text(l, ML + 34, y); y += 5.2; }); y += .8;
  }
  y += 4;
  // leaving the test
  const lefts = (R.log || []).filter(l => l.kind === "left");
  font(SANS, "bold", 11.5, INK); doc.text(lefts.length ? `Left the test screen: ${lefts.length} time${lefts.length === 1 ? "" : "s"}` : "Left the test screen: never", ML, y); y += 6;
  const shown = (R.log || []).filter(l => !/^(read aloud|reading ruler on|used the highlighter)$/.test(l.kind));
  const clocks = (R.log || []).filter(l => l.kind === "clock moved back");
  if(clocks.length){ font(SANS, "bold", 10.5, [180, 69, 47]); doc.text(`The computer's clock was set back ${clocks.reduce((t, l) => t + (l.min || 0), 0)} min during the test. The timer was kept right (no extra time).`, ML, y); y += 6; }
  const say = l => l.kind === "clock moved back" ? "the computer's clock was set back " + (l.min || 0) + " min" + (l.closed ? " (while the test was closed)" : "") + "; the timer was kept right" : l.kind === "clock put right" ? "the computer's clock was put right again (" + (l.min || 0) + " min); the timer was kept right" : l.kind === "rest break ended" ? "rest break ended (" + Math.max(1, Math.round((l.ms || 0) / 60000)) + " min)" : l.kind === "left" ? "left the test — " + (l.how || "") : l.kind === "back" ? "came back after " + durS(l.ms) : l.kind === "unlocked by teacher" && l.ms ? "unlocked by teacher (locked for " + durS(l.ms) + ")" : l.kind === "time given back after the lock" ? "teacher gave back " + (l.min ? l.min + " minute" + (l.min === 1 ? "" : "s") : durS(l.ms)) + " for the lock" : l.kind === "time added by teacher" ? "teacher added " + l.min + " minutes" : l.kind === "wrap-up time given" ? "time's up: teacher gave " + l.min + " min to finish, then it ended by itself" : l.kind === "wrap-up time over" ? "wrap-up time over" : l.kind === "ended" ? "ended" : l.kind === "calculator opened" ? "opened the calculator (" + (CALC_LABEL[l.calc] || l.calc || "") + (l.why ? " — " + (CALC_LABEL[l.chosen] || l.chosen) + " needs a bigger screen" : "") + ")" : l.kind === "calculator changed by the teacher" ? "teacher changed the calculator: " + (CALC_LABEL[l.from] || l.from) + " → " + (CALC_LABEL[l.to] || l.to) : l.kind === "tried to leave with the keyboard" ? "tried to leave with the keyboard (" + (l.key || "") + ")" : l.kind === "test reopened" || /backup/.test(l.kind) ? l.kind + (l.ms ? " (" + Math.round(l.ms / 60000) + " min after the last save)" : "") : l.kind;
  if(lefts.length || shown.some(l => /paste|reopened|backup|wrong|tried|rest break|clock/.test(l.kind))){
    const list = shown.slice(0, 40);
    list.forEach(l => { if(y > PH - 60) return; font(SANS, "normal", 9, /left|paste|wrong|tried|clock/.test(l.kind) ? [180, 69, 47] : INK); doc.text(T(l.t), ML + 2, y); doc.text(say(l), ML + 18, y); y += 4.6; });
    if(shown.length > list.length){ font(SANS, "italic", 8.5, MUTED); doc.text("… and " + (shown.length - list.length) + " more", ML + 18, y); y += 4.6; }
  }
  y += 5;
  font(SANS, "italic", 8.5, MUTED);
  doc.text("The student's typing and choices are in blue; empty answer spaces were left blank.", ML, PH - 14);
}

/* 📄 reference sheet for the computer version: a PDF (each page becomes a picture) or pictures, kept with the exam */
function drawRefInfo(){
  const r = S.d.ref, n = r && (r.pages || []).length, kb = n ? Math.round(r.pages.reduce((a, x) => a + x.length * .75, 0) / 1024) : 0;
  $("#stuRefInfo").textContent = n ? `${r.name} · ${n} page${n === 1 ? "" : "s"} · ${kb} KB in the student file` : "";
  $("#stuRefDel").classList.toggle("hidden", !n);
}
/* 📄 the reference sheet: a PDF only, each page kept as a tiny 4-grey picture (a dense page ≈ 25 KB, about 20× smaller than a
   photo-style picture; the PDF reader itself would add 1.4 MB to every student file). Colours become greys. */
async function greyPNG(canvas, bits){
  const w = canvas.width, h = canvas.height, d = canvas.getContext("2d").getImageData(0, 0, w, h).data, lv = (1 << bits) - 1;
  const rowLen = Math.ceil(w * bits / 8), raw = new Uint8Array((rowLen + 1) * h), prev = new Uint8Array(rowLen), cur = new Uint8Array(rowLen);
  for(let y = 0; y < h; y++){
    cur.fill(0);
    for(let x = 0; x < w; x++){ const k = (y * w + x) * 4, g = (d[k] * 299 + d[k + 1] * 587 + d[k + 2] * 114) / 1000, q = Math.round(g / 255 * lv), bit = x * bits; cur[bit >> 3] |= q << (8 - bits - (bit & 7)); }
    const o = y * (rowLen + 1); raw[o] = 2; for(let i = 0; i < rowLen; i++) raw[o + 1 + i] = (cur[i] - prev[i]) & 255; prev.set(cur);
  }
  const z = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream("deflate"))).arrayBuffer());
  const T = []; for(let n = 0; n < 256; n++){ let c = n; for(let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; T[n] = c >>> 0; }
  const crc = b => { let c = 0xFFFFFFFF; for(let i = 0; i < b.length; i++) c = T[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  const chunk = (type, data) => { const out = new Uint8Array(12 + data.length), dv = new DataView(out.buffer); dv.setUint32(0, data.length); for(let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i); out.set(data, 8); dv.setUint32(8 + data.length, crc(out.subarray(4, 8 + data.length))); return out; };
  const ih = new Uint8Array(13), dv = new DataView(ih.buffer); dv.setUint32(0, w); dv.setUint32(4, h); ih[8] = bits; ih[9] = 0;
  const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ih), chunk("IDAT", z), chunk("IEND", new Uint8Array())];
  const blob = new Blob(parts, { type: "image/png" });
  return await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(blob); });
}

async function refPages(files){
  const f = files.find(x => /pdf$/i.test(x.type) || /\.pdf$/i.test(x.name)), out = [];
  if(!f) throw new Error("Choose a PDF (a formula or data sheet). Photos and pictures aren't used: they make the student file too big.");
  const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(await f.arrayBuffer()), isEvalSupported: false }).promise;
  for(let i = 1; i <= Math.min(pdf.numPages, 8); i++){
    const pg = await pdf.getPage(i), v = pg.getViewport({ scale: 1 }), vp = pg.getViewport({ scale: 1400 / v.width }), c = document.createElement("canvas");
    c.width = Math.round(vp.width); c.height = Math.round(vp.height); const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height);
    await pg.render({ canvasContext: x, viewport: vp }).promise;
    out.push(typeof CompressionStream === "function" ? await greyPNG(c, 2) : c.toDataURL("image/jpeg", .6));
  }
  pdf.destroy();
  return out;
}
$("#stuRefIn").addEventListener("change", async e => {
  const files = [...e.target.files]; e.target.value = ""; if(!files.length) return;
  $("#stuRefInfo").textContent = "Reading…";
  try{ const pages = await refPages(files); if(!pages.length) throw new Error("No page or picture found.");
    S.d.ref = { name: (files.find(x => /\.pdf$/i.test(x.name)) || files[0]).name.replace(/\.[^.]+$/, ""), pages }; changed(); drawRefInfo();
    toast(`📄 Reference sheet added (${pages.length} page${pages.length === 1 ? "" : "s"}${pages.length === 8 ? ", the first 8" : ""}).`, 4000); }
  catch(err){ drawRefInfo(); toast("⚠️ " + err.message, 6000); }
});
$("#stuRefDel").onclick = () => { delete S.d.ref; changed(); drawRefInfo(); toast("Reference sheet removed."); };

$("#stuRoomGo").onclick = () => { $("#stuModal").classList.remove("open"); openRoom(lastExport && lastExport.examId); };

/* 💻 Computer version window in tabs: Time · Tools · Support · More, each with a one-line summary of what's set */
function stuTab(k){
  document.querySelectorAll("#stuModal [data-stutab]").forEach(b => { b.classList.toggle("on", b.dataset.stutab === k); b.setAttribute("aria-selected", b.dataset.stutab === k); });
  document.querySelectorAll("#stuModal [data-stupane]").forEach(p => p.classList.toggle("hidden", p.dataset.stupane !== k));
}
function stuTabsInfo(){
  const on = id => $(id) && $(id).checked && !($(id).closest("[id$=Row]") || $(id)).classList.contains("hidden");
  const no = $("#stuNoTime").checked, ex = +$("#stuExtra").value;
  $("#stuTabTime").textContent = no ? "no limit" : `${$("#stuMin").value || "?"} min${ex ? " +" + ex + "%" : ""}${$("#stuSecOn").checked && !$("#stuSecRow").classList.contains("hidden") ? " · sections" : ""}${$("#stuOpen").value ? " · opens later" : ""}`;
  const t = [on("#stuRead") ? "🔊" : "", on("#stuDraw") ? "✏️" : "", on("#stuClip") ? "✂" : "", $("#stuCalc").value && !$("#stuCalcRow").classList.contains("hidden") ? "🧮" : "", S.d.ref && S.d.ref.pages && S.d.ref.pages.length ? "📄" : ""].filter(Boolean);
  $("#stuTabTools").textContent = t.length ? t.join(" ") : "none";
  const a = ["#accOverlay", "#accRuler", "#accSpacing", "#accHigh", "#accBreaks"].filter(id => $(id).checked).length;
  $("#stuTabAcc").textContent = `${a} of 5`;
  const m = [$("#stuVer").value ? "version " + $("#stuVer").value : "", $("#stuLive") && $("#stuLive").checked && !$("#stuLiveRow").classList.contains("hidden") ? "📡 live" : ""].filter(Boolean);
  $("#stuTabMore").textContent = m.join(" · ") || "—";
}
$("#stuModal").addEventListener("click", e => { const b = e.target.closest("[data-stutab]"); if(b) stuTab(b.dataset.stutab); });
["input", "change"].forEach(ev => $("#stuModal").addEventListener(ev, () => setTimeout(stuTabsInfo, 0)));
