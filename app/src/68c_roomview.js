/* ---- 📡 the central view of the live exam room: shared by BEE's window (68b_room.js) and its own page (app/room/).
   Needs: rg(path, opt) (Graph), ROOMCFG() → { site, list, drive }, $, esc, toast; ROOM.box = the element that must be visible to keep polling;
   ROOM.onCollect(files) = what to do with the collected answers files. */
const ROOM = { room: null, t: null, rows: [], box: null, onCollect: null, plan: [] };
const roomDay = () => new Date().toLocaleDateString("en-CA");
/* 🪑 seating plan: pasted from Excel (student name or school email · room · seat), kept on the exam-room site for one day
   (_seating/<yyyy-mm-dd>.json). It decides each laptop's room from who signed in, and shows who hasn't started yet. */
const seatKey = s => { s = String(s || "").trim().toLowerCase(); return s.includes("@") ? s : s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim(); };
function seatParse(txt){
  const out = [];
  String(txt || "").split(/\r?\n/).forEach(l => {
    const c = l.split(/\t|;|,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map(x => x.replace(/^"|"$/g, "").trim());
    if(c.length < 2 || !c[0] || !c[1]) return;
    if(/^(student|name|email|élève|nom)$/i.test(c[0]) && /^(room|salle)$/i.test(c[1])) return;   // header row
    out.push({ who: c[0], room: c[1], seat: c[2] || "" });
  });
  return out;
}
function seatOf(x){
  const id = seatKey(x.__by || x.StudentId), nm = seatKey(x.Title);
  return ROOM.plan.find(p => { const k = seatKey(p.who); return k && (k === id || k === nm); }) || null;
}
const roomOf = x => { const p = seatOf(x); return p ? p.room : (x.Room || ""); };
async function seatLoad(){
  const R = ROOMCFG();
  try{ const t = await rg(`/drives/${R.drive}/root:/_seating/${roomDay()}.json:/content`, { text: true, allow404: true }); const o = t ? JSON.parse(t) : null; ROOM.plan = (o && o.rows) || []; }
  catch(_){ ROOM.plan = ROOM.plan || []; }
}
async function roomPoll(){
  clearTimeout(ROOM.t);
  const box = ROOM.box && $(ROOM.box); if(box && box.classList.contains("modal") && !box.classList.contains("open")) return;
  const R = ROOMCFG(), day = roomDay();
  if(!PK.loaded){ PK.loaded = true; pkLoad(); }
  try{
    await seatLoad();
    let url = `/sites/${R.site}/lists/${R.list}/items?$select=id,createdBy&$expand=fields($select=Title,ExamId,ExamTitle,Room,Seat,StudentId,Cls,Status,Answered,Questions,Lefts,Section,TimeLeft,Seen,Started)&$filter=fields/Day eq '${day}'&$top=500`, all = [];
    for(let k = 0; url && k < 10; k++){ const r = await rg(url.replace("https://graph.microsoft.com/v1.0", ""));
      all.push(...(r.value || []).map(x => { const u = (x.createdBy && x.createdBy.user) || {}; return Object.assign({}, x.fields, { __row: x.id, __by: String(u.email || u.userPrincipalName || "").toLowerCase() }); })); url = r["@odata.nextLink"]; }
    ROOM.rows = all; ROOM.err = ""; ROOM.at = Date.now();
    if(ROOM.focus){ const f = all.find(x => x.ExamId === ROOM.focus); if(f){ ROOM.room = roomOf(f); ROOM.focus = null; } }
  }catch(e){ ROOM.err = e.message; }
  roomDraw(); ROOM.t = setTimeout(roomPoll, 15000);
  roomTidy();
}
const ROOM_ST = { writing: ["✏️ Writing", "w"], locked: ["🔒 Locked", "l"], break: ["☕ Break", "b"], "time up": ["⏰ Time up", "t"], finished: ["✓ Finished", "f"], gone: ["📴 No signal", "g"] };
const roomSt = x => x.Status !== "finished" && Date.now() - +new Date(x.Seen || 0) > 120000 ? "gone" : x.Status;
const roomChips = (rows, waiting) => ["locked", "gone", "time up", "break", "writing", "finished"].map(k => [k, rows.filter(x => roomSt(x) === k).length]).filter(([, n]) => n)
  .map(([k, n]) => `<span class="room-chip ${ROOM_ST[k][1]}">${ROOM_ST[k][0].split(" ")[0]} ${n} ${ROOM_ST[k][0].split(" ").slice(1).join(" ").toLowerCase()}</span>`).join("")
  + (waiting ? `<span class="room-chip n">⏳ ${waiting} not started</span>` : "");
// who the plan puts in a room but hasn't signed in today
function notStarted(room){
  const seen = new Set(); ROOM.rows.forEach(x => { seen.add(seatKey(x.StudentId)); seen.add(seatKey(x.Title)); });
  return ROOM.plan.filter(p => (room === undefined || p.room === room) && !seen.has(seatKey(p.who)));
}
const NOPLAN = "\u0000";   // laptops with no room: not on the plan and none in the file
const roomLabel = k => k === NOPLAN ? "Not on the seating plan" : k || "No room given";
function roomDraw(){
  const rows = ROOM.rows, inRoom = ROOM.room !== null, key = x => roomOf(x) || (ROOM.plan.length ? NOPLAN : "");
  $("#roomWhen").textContent = ROOM.at ? "updated " + new Date(ROOM.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }) : "";
  $("#roomBack").classList.toggle("hidden", !inRoom);
  $("#roomName").textContent = inRoom ? "🚪 " + roomLabel(ROOM.room) : `🏫 Today's rooms`;
  $("#roomCollect").classList.toggle("hidden", !inRoom);
  $("#noteBtn").classList.toggle("hidden", !inRoom || ROOM.room === NOPLAN); if(!inRoom) $("#noteBox").classList.add("hidden");
  if($("#seatInfo")) $("#seatInfo").textContent = ROOM.plan.length ? `🪑 Seating plan: ${ROOM.plan.length} students in ${new Set(ROOM.plan.map(p => p.room)).size} rooms` : "🪑 No seating plan for today";
  if(ROOM.err){ $("#roomGrid").innerHTML = `<p class="err">⚠️ ${esc(ROOM.err)}</p>`; return; }
  const mm = s => s < 0 ? "" : Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
  if(!inRoom){
    const by = new Map(); rows.forEach(x => { const k = key(x); if(!by.has(k)) by.set(k, []); by.get(k).push(x); });
    ROOM.plan.forEach(p => { if(!by.has(p.room)) by.set(p.room, []); });
    const waitAll = notStarted().length;
    $("#roomSum").innerHTML = rows.length || ROOM.plan.length ? roomChips(rows, waitAll) + `<span class="hint">${rows.length} laptop${rows.length === 1 ? "" : "s"} in ${by.size} room${by.size === 1 ? "" : "s"}</span>` : "";
    $("#roomGrid").className = "room-grid rooms";
    $("#roomGrid").innerHTML = !by.size ? `<p class="hint">No live exam today yet. Paste today's 🪑 seating plan, and make a 💻 Computer version with 📡 Live exam room ticked: each room fills in as students sign in.</p>` :
      [...by.entries()].sort((a, b) => (a[0] === NOPLAN) - (b[0] === NOPLAN) || a[0].localeCompare(b[0], undefined, { numeric: true })).map(([k, L]) => {
        const bad = L.filter(x => ["locked", "gone"].includes(roomSt(x))).length, ex = [...new Set(L.map(x => x.ExamTitle || "Exam"))], wait = k === NOPLAN ? 0 : notStarted(k).length;
        return `<button type="button" class="room-room${bad || k === NOPLAN ? " alert" : ""}" data-room="${esc(k)}"><div class="room-name">${k === NOPLAN ? "❓" : "🚪"} ${esc(roomLabel(k))}</div><div class="hint">${ex.map(esc).join(" · ") || "Nobody has started yet"}</div>
          <div class="room-sum">${roomChips(L, wait)}</div><div class="hint">${L.length} laptop${L.length === 1 ? "" : "s"}${bad ? ` · <b class="room-warn">${bad} need${bad === 1 ? "s" : ""} a look</b>` : ""}${k === NOPLAN ? ` · <b class="room-warn">add them to the seating plan</b>` : ""}</div></button>`; }).join("");
    return;
  }
  const L = rows.filter(x => key(x) === ROOM.room), wait = ROOM.room === NOPLAN ? [] : notStarted(ROOM.room);
  $("#roomSum").innerHTML = roomChips(L, wait.length);
  $("#roomGrid").className = "room-grid";
  const exams = [...new Set(L.map(x => x.ExamId))];
  $("#roomGrid").innerHTML = (!L.length && !wait.length ? `<p class="hint">Nobody in this room yet.</p>` : "") + exams.map(id => { const E = L.filter(x => x.ExamId === id).sort((a, b) => String((seatOf(a) || {}).seat || a.Seat || a.Title).localeCompare(String((seatOf(b) || {}).seat || b.Seat || b.Title), undefined, { numeric: true }));
    return `<div class="room-exam"><h4>${esc(E[0].ExamTitle || "Exam")} <span class="hint">${E.length} laptop${E.length === 1 ? "" : "s"}</span></h4><div class="room-cards">${E.map(x => { const s = roomSt(x), S = ROOM_ST[s] || ROOM_ST.gone, age = Math.round((Date.now() - +new Date(x.Seen || 0)) / 1000), seat = (seatOf(x) || {}).seat || x.Seat;
      const fake = x.__by && x.StudentId && x.__by !== String(x.StudentId).toLowerCase();
      return `<div class="room-card ${S[1]}${fake ? " l" : ""}">${fake ? `<div class="room-warn">⚠ Sent from another account: ${esc(x.__by)}</div>` : ""}<div class="room-name">${seat ? `<span class="room-seat">${esc(seat)}</span> ` : ""}${esc(x.Title || "?")}</div><div class="hint">${[x.Cls, x.StudentId].filter(Boolean).map(esc).join(" · ")}</div>
        <div class="room-st">${S[0]}${x.Section ? ` · section ${esc(x.Section)}` : ""}</div>
        <div class="room-facts"><span>${+x.Answered || 0}/${+x.Questions || 0} answered</span>${x.TimeLeft >= 0 && s !== "finished" ? `<span>⏱ ${mm(+x.TimeLeft)}</span>` : ""}${+x.Lefts ? `<span class="room-warn">left the test ×${+x.Lefts}</span>` : ""}</div>
        <div class="hint">${s === "gone" ? "last heard " + Math.round(age / 60) + " min ago" : age < 60 ? "just now" : Math.round(age / 60) + " min ago"}</div>
        ${PK.key && s !== "finished" ? `<div class="room-acts">${s === "locked" ? `<button type="button" class="btn sm primary" data-cmd="unlock" data-r="${esc(x.__row)}">🔓 Unlock</button>` : ""}<button type="button" class="btn sm" data-cmd="time" data-r="${esc(x.__row)}" title="Give this student more minutes">＋ Time</button><button type="button" class="btn sm" data-cmd="end" data-r="${esc(x.__row)}" title="End this student's test now">⏹ End</button></div>` : ""}</div>`; }).join("")}</div></div>`; }).join("")
    + (wait.length ? `<div class="room-exam"><h4>⏳ Not started yet <span class="hint">${wait.length} on the seating plan</span></h4><div class="room-cards">${wait.map(p => `<div class="room-card n"><div class="room-name">${p.seat ? `<span class="room-seat">${esc(p.seat)}</span> ` : ""}${esc(p.who)}</div><div class="room-st">⏳ Not signed in yet</div></div>`).join("")}</div></div>` : "");
}
$("#roomGrid").addEventListener("click", e => { const r = e.target.closest("[data-room]"); if(r){ ROOM.room = r.dataset.room; roomDraw(); if(ROOM.onRoom) ROOM.onRoom(); } });
$("#roomBack").onclick = () => { ROOM.room = null; roomDraw(); if(ROOM.onRoom) ROOM.onRoom(); };
$("#roomRefresh").onclick = () => roomPoll();
// 🪑 paste / change today's seating plan
$("#seatBtn").onclick = () => { const P = $("#seatBox"); P.classList.toggle("hidden"); if(!P.classList.contains("hidden")){ $("#seatIn").value = ROOM.plan.map(p => [p.who, p.room, p.seat].filter((v, i) => v || i < 2).join("\t")).join("\n"); $("#seatIn").focus(); } };
$("#seatIn").addEventListener("input", () => { const L = seatParse($("#seatIn").value); $("#seatCount").textContent = L.length ? `${L.length} students · ${new Set(L.map(p => p.room)).size} rooms` : ""; });
$("#seatSave").onclick = async () => {
  const L = seatParse($("#seatIn").value), R = ROOMCFG(), b = $("#seatSave");
  if(!L.length && !confirm("Remove today's seating plan?")) return;
  b.disabled = true;
  try{ await rg(`/drives/${R.drive}/root:/_seating/${roomDay()}.json:/content`, { method: "PUT", raw: true, body: JSON.stringify({ day: roomDay(), rows: L, at: new Date().toISOString() }) });
    ROOM.plan = L; $("#seatBox").classList.add("hidden"); toast(`🪑 Seating plan saved: ${L.length} students.`, 4000); roomDraw(); }
  catch(e){ toast("⚠️ " + e.message, 7000); }
  finally{ b.disabled = false; }
};
$("#roomCollect").onclick = async () => {
  if(ROOM.room === null) return; const R = ROOMCFG(), b = $("#roomCollect"), lbl = b.textContent; b.disabled = true; b.textContent = "Collecting…";
  try{
    // each laptop adds a new copy every 2 minutes (…_<started>_001, _002…): take the newest per student
    const mine = ROOM.rows.filter(x => (roomOf(x) || (ROOM.plan.length ? NOPLAN : "")) === ROOM.room), starts = new Set(mine.map(x => String(+new Date(x.Started)))), best = new Map();
    for(const id of new Set(mine.map(x => x.ExamId))) (((await rg(`/drives/${R.drive}/root:/${encodeURIComponent(id)}:/children?$select=id,name&$top=999`, { allow404: true })) || {}).value || []).forEach(k => {
      const m = k.name.match(/_(\d{10,})(?:_(\d+))?\.bee-answers$/); if(!m || !starts.has(m[1])) return;
      const key = k.name.slice(0, m.index) + "_" + m[1], n = +(m[2] || 0); if(!best.has(key) || best.get(key).n < n) best.set(key, { k, n }); });
    const kids = [...best.values()].map(v => Object.assign({}, v.k, { name: v.k.name.replace(/_\d+\.bee-answers$/, ".bee-answers") }));
    if(!kids.length) return toast("No answers online yet for this room.");
    const files = [];
    for(let i = 0; i < kids.length; i += 4) files.push(...await Promise.all(kids.slice(i, i + 4).map(async k => new File([await rg(`/drives/${R.drive}/items/${k.id}/content`, { text: true })], k.name))));
    ROOM.onCollect(files);
  }catch(e){ toast("⚠️ " + e.message, 7000); }
  finally{ b.disabled = false; b.textContent = lbl; }
};
// 📣 a note to every laptop in a room (_notes/<day>.json on the room site; laptops read it with their 30-second report)
$("#noteBtn").onclick = () => { const b = $("#noteBox"); b.classList.toggle("hidden"); if(!b.classList.contains("hidden")) $("#noteIn").focus(); };
$("#noteSend").onclick = async () => {
  const text = $("#noteIn").value.trim(), b = $("#noteSend"); if(!text || ROOM.room === null) return $("#noteIn").focus();
  const L = ROOM.rows.filter(x => roomOf(x) === ROOM.room && x.Status !== "finished"); if(!L.length) return toast("No laptop is writing in this room.");
  b.disabled = true;
  try{ let n = 0; for(const x of L){ if(await pkSend(x, { act: "note", text: text.slice(0, 200) })) n++; else break; }
    if(n){ $("#noteIn").value = ""; $("#noteSent").textContent = `✓ Sent at ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} to ${n} laptop${n === 1 ? "" : "s"}: “${text.slice(0, 60)}”`; toast("📣 Note sent to " + roomLabel(ROOM.room) + ".", 3500); } }
  finally{ b.disabled = false; }
};
$("#noteIn").addEventListener("keydown", e => { if(e.key === "Enter" && !e.shiftKey){ e.preventDefault(); $("#noteSend").click(); } });
// 🧹 keep the exam-room site small and private: status rows, notes and seating plans after 30 days; answer copies after the
// school year (from 1 August, last year's are cleared). Once a day, by a teacher's live view; quietly skipped without the rights.
async function roomTidy(){
  const K = "beeRoomTidy:" + (ROOMCFG() || {}).site; try{ if(localStorage.getItem(K) === roomDay()) return; localStorage.setItem(K, roomDay()); }catch(_){ return; }
  const R = ROOMCFG(), cut = new Date(Date.now() - 30 * 864e5).toLocaleDateString("en-CA"), now = new Date();
  const yearCut = new Date(now.getMonth() >= 7 ? now.getFullYear() : now.getFullYear() - 1, 7, 1);
  try{
    const old = (await rg(`/sites/${R.site}/lists/${R.list}/items?$select=id&$filter=fields/Day lt '${cut}'&$top=200`)).value || [];
    for(const x of old) await rg(`/sites/${R.site}/lists/${R.list}/items/${x.id}`, { method: "DELETE" });
    for(const dir of ["_cmd", "_exams"]) for(const f of ((await rg(`/drives/${R.drive}/root:/${dir}:/children?$select=id,name,lastModifiedDateTime&$top=999`, { allow404: true })) || {}).value || [])
      if(new Date(f.lastModifiedDateTime) < new Date(Date.now() - 30 * 864e5)) await rg(`/drives/${R.drive}/items/${f.id}`, { method: "DELETE" });
    for(const dir of ["_notes", "_seating"]) for(const f of ((await rg(`/drives/${R.drive}/root:/${dir}:/children?$select=id,name&$top=999`, { allow404: true })) || {}).value || [])
      if(f.name.slice(0, 10) < cut) await rg(`/drives/${R.drive}/items/${f.id}`, { method: "DELETE" });
    for(const f of ((await rg(`/drives/${R.drive}/root/children?$select=id,name,lastModifiedDateTime&$top=999`)) || {}).value || [])
      if(!f.name.startsWith("_") && new Date(f.lastModifiedDateTime) < yearCut) await rg(`/drives/${R.drive}/items/${f.id}`, { method: "DELETE" });
  }catch(_){}
}

/* 🔑 the PROCTOR KEY: an ECDSA key pair made once by the admin. Its public half goes into every live exam file; its private half
   is a file (…-proctor.beekey) opened once on each proctor's computer and kept in that browser. It signs every order (unlock,
   more time, end, note); a laptop obeys only signed orders. It can't open anyone's answers (that's the school key).
   With it, each exam also asks for its teacher code once (checked here, never sent). */
const PK = { key: null, codes: {} };
const pkB64e = u8 => { u8 = new Uint8Array(u8); let s = ""; for(let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
const pkB64d = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const PK_FIELDS = ["id", "examId", "to", "started", "act", "min", "give", "text", "at", "by"];
const pkStr = c => JSON.stringify(PK_FIELDS.map(k => c[k] == null ? null : c[k]));
const pkSha8 = async s => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(s).toLowerCase())))].slice(0, 4).map(b => b.toString(16).padStart(2, "0")).join("");
const PK_LS = () => "beeProctor:" + ((ROOMCFG() || {}).site || "");
function pkLoad(){ try{ const o = JSON.parse(localStorage.getItem(PK_LS()) || "null"); PK.key = o && o.priv ? o : null; }catch(_){ PK.key = null; } pkBtnDraw(); }
function pkBtnDraw(){
  const b = $("#pkBtn"); if(!b) return; const want = ((ROOMCFG() || {}).proctor || {}).kid;
  const stale = PK.key && want && PK.key.kid !== want;
  b.textContent = !PK.key ? "🔑 Proctor key…" : stale ? "🔑 Old proctor key" : "🔑 Proctor ✓";
  b.title = !PK.key ? "Open the proctor key file on this computer to unlock, give time, end tests and send notes" : stale ? "This key is older than the school's current one: new exams won't obey it. Open the new key file." : "This computer can unlock, give time, end tests and send notes. Click to remove the key from this browser.";
  b.classList.toggle("primary", !!PK.key && !stale);
}
$("#pkBtn").onclick = () => {
  if(PK.key && confirm("Remove the proctor key from this browser? This computer will then only watch.")){ try{ localStorage.removeItem(PK_LS()); }catch(_){} PK.key = null; PK.codes = {}; pkBtnDraw(); roomDraw(); return; }
  if(PK.key) return;
  const i = document.createElement("input"); i.type = "file"; i.accept = ".beekey,.json";
  i.onchange = async () => { try{ const o = JSON.parse(await i.files[0].text()); if(o.bee !== "proctor" || !o.priv || !o.kid) throw new Error("This isn't a BEE proctor key.");
    await crypto.subtle.importKey("jwk", o.priv, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
    localStorage.setItem(PK_LS(), JSON.stringify({ kid: o.kid, priv: o.priv })); pkLoad(); roomDraw(); toast("🔑 Proctor key opened: this computer can now act on laptops.", 4500);
  }catch(e){ toast("⚠️ " + e.message, 6000); } };
  i.click();
};
// the exam's teacher code, once per exam on this computer (checked against _exams/<id>.json, made with the student file)
async function pkCode(examId, title){
  if(PK.codes[examId]) return true;
  const R = ROOMCFG(); let V = null;
  try{ const t = await rg(`/drives/${R.drive}/root:/_exams/${encodeURIComponent(examId)}.json:/content`, { text: true, allow404: true }); V = t ? JSON.parse(t).unlock : null; }catch(_){}
  if(!V) { toast("This exam was made before remote control: unlock it on the laptop with the teacher code.", 6000); return false; }
  const code = await pkAsk(`Teacher code for “${title || "this exam"}”`, "Typed once on this computer, checked here; it never leaves this computer.");
  if(!code) return false;
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(String(code).toUpperCase().replace(/[^0-9A-Z]/g, "")), "PBKDF2", false, ["deriveBits"]);
  const h = pkB64e(await crypto.subtle.deriveBits({ name: "PBKDF2", salt: pkB64d(V.salt), iterations: V.iter, hash: "SHA-256" }, base, 256));
  if(h !== V.hash){ toast("⚠️ That's not this exam's teacher code.", 5000); return false; }
  PK.codes[examId] = true; return true;
}
function pkAsk(title, hint, def, type){
  return new Promise(res => {
    const d = document.createElement("div"); d.className = "pk-ask";
    d.innerHTML = `<div class="pk-box"><b>${esc(title)}</b><p class="hint">${esc(hint)}</p><input type="${type || "password"}" autocomplete="off" value="${esc(def || "")}"><div class="pk-row"><button type="button" class="btn sm" data-x>Cancel</button><button type="button" class="btn sm primary" data-ok>OK</button></div></div>`;
    document.body.appendChild(d); const inp = d.querySelector("input"); setTimeout(() => { inp.focus(); inp.select(); }, 30);
    const done = v => { d.remove(); res(v); };
    d.querySelector("[data-x]").onclick = () => done(null); d.querySelector("[data-ok]").onclick = () => done(inp.value.trim());
    inp.addEventListener("keydown", e => { if(e.key === "Enter") done(inp.value.trim()); if(e.key === "Escape") done(null); });
  });
}
async function pkSend(x, o){
  if(!PK.key){ toast("Open the 🔑 proctor key on this computer first.", 5000); return false; }
  const to = String(x.__by || x.StudentId || "").toLowerCase(); if(!to){ toast("This laptop isn't signed in."); return false; }
  if(!(await pkCode(x.ExamId, x.ExamTitle))) return false;
  const c = Object.assign({ id: Math.random().toString(36).slice(2, 10), examId: x.ExamId, to, started: +new Date(x.Started), at: Date.now(), by: roomMe() }, o);
  const k = await crypto.subtle.importKey("jwk", PK.key.priv, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  c.sig = pkB64e(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, k, new TextEncoder().encode(pkStr(c))));
  const R = ROOMCFG(), name = `${await pkSha8(to)}-${c.at}-${c.id}.json`;
  try{ await rg(`/drives/${R.drive}/root:/_cmd/${encodeURIComponent(x.ExamId)}/${name}:/content`, { method: "PUT", raw: true, body: JSON.stringify(c) }); return true; }
  catch(e){ toast("⚠️ " + e.message, 6000); return false; }
}
$("#roomGrid").addEventListener("click", async e => {
  const b = e.target.closest("[data-cmd]"); if(!b) return; e.stopPropagation();
  const x = ROOM.rows.find(r => String(r.__row) === b.dataset.r); if(!x) return;
  const nm = x.Title || "this student", act = b.dataset.cmd;
  let o = { act };
  if(act === "time"){ const m = await pkAsk(`More time for ${nm}`, "Minutes to add (1–240):", "10", "number"); if(!m) return; const n = Math.round(+m); if(!(n >= 1 && n <= 240)) return toast("Type a number of minutes from 1 to 240."); o.min = n; }
  if(act === "end" && !confirm(`End ${nm}'s test now? Their answers are saved and sent.`)) return;
  if(act === "unlock") o.give = true;
  b.disabled = true;
  if(await pkSend(x, o)) toast(act === "unlock" ? `🔓 Sent: ${nm}'s laptop unlocks within a few seconds (locked time given back).` : act === "time" ? `⏱ Sent: +${o.min} min for ${nm}.` : `⏹ Sent: ${nm}'s test ends within a few seconds.`, 5000);
  b.disabled = false;
});
