/* ---- 📡 live exam room (teacher side): set up the room site (admin), a live view of the students, collect their answers.
   Needs the SharePoint library (LIBX) and a separate exam-room site: students only ever write there. ---- */
const ROOM_LIST = "BEE Exam room", ROOM_DOCS = "BEE Exam answers";
const ROOM_COLS = [["ExamId", "text", 1], ["StudentId", "text"], ["Cls", "text"], ["Status", "text"], ["Answered", "number"], ["Questions", "number"], ["Lefts", "number"],
  ["Section", "text"], ["TimeLeft", "number"], ["Seen", "dateTime"], ["Started", "dateTime"], ["Room", "text"], ["Day", "text", 1], ["ExamTitle", "text"]];
const roomOK = () => !!(window.LIBX && LIBX.mode === "sharepoint" && LIBX.settings() && LIBX.settings().room);
async function rg(path, opt){
  opt = opt || {}; const t = await LIBX.ms.token(), raw = opt.raw;
  const r = await fetch("https://graph.microsoft.com/v1.0" + path, { method: opt.method || "GET", body: opt.body == null ? undefined : raw ? opt.body : JSON.stringify(opt.body),
    headers: Object.assign({ Authorization: "Bearer " + t }, opt.body == null || raw ? {} : { "Content-Type": "application/json" }) });
  if(r.status === 404 && opt.allow404) return null;
  if(!r.ok){ let m = ""; try{ m = (await r.json()).error.message; }catch(_){} throw new Error((r.status === 403 ? "No access to the exam-room site (ask IT to allow the BEE app and you on it). " : "SharePoint said " + r.status + ". ") + m); }
  if(opt.text) return r.text();
  const x = await r.text(); try{ return x ? JSON.parse(x) : null; }catch(_){ return null; }
}
// ⚙️ admin: the list and the answers library on the room site
function roomCard(){
  const c = $("#libSetRoom"); if(!c) return;
  if(LIBX.mode !== "sharepoint"){ c.classList.add("hidden"); return; }
  const R = LIBX.settings().room; $("#roomSiteIn").value = R ? R.siteUrl : "";
  $("#roomInfo").innerHTML = R ? `✓ Ready on <b>${esc(R.siteUrl)}</b>. Teachers can tick 📡 Live exam room in 💻 Computer version.` : "Not set up yet.";
}
$("#roomSetup").onclick = async () => {
  const url = $("#roomSiteIn").value.trim(), b = $("#roomSetup");
  let u; try{ u = new URL(url); }catch(_){ return toast("Paste the exam-room site's address (https://….sharepoint.com/sites/…)."); }
  if(LIBX.cfg && LIBX.cfg.siteUrl && u.href.replace(/\/$/, "").toLowerCase() === String(LIBX.cfg.siteUrl).replace(/\/$/, "").toLowerCase()) return toast("⚠️ That's the library's own site: students would need access to it. Use a separate site for the exam room.", 7000);
  b.disabled = true; b.textContent = "Setting up…";
  try{
    const site = (await rg(`/sites/${u.hostname}:${u.pathname.replace(/\/$/, "")}?$select=id`)).id;
    const L = ((await rg(`/sites/${site}/lists?$select=id,displayName&$top=200`)).value || []);
    let list = (L.find(x => x.displayName === ROOM_LIST) || {}).id, docs = (L.find(x => x.displayName === ROOM_DOCS) || {}).id;
    if(!list) list = (await rg(`/sites/${site}/lists`, { method: "POST", body: { displayName: ROOM_LIST, list: { template: "genericList" },
      columns: ROOM_COLS.map(([name, t, ix]) => Object.assign({ name, indexed: !!ix }, { [t]: {} })) } })).id;
    else { const have = new Set(((await rg(`/sites/${site}/lists/${list}/columns?$select=name&$top=200`)).value || []).map(x => x.name));
      for(const [name, t, ix] of ROOM_COLS.filter(c => !have.has(c[0]))) await rg(`/sites/${site}/lists/${list}/columns`, { method: "POST", body: Object.assign({ name, indexed: !!ix }, { [t]: {} }) }); }
    if(!docs) docs = (await rg(`/sites/${site}/lists`, { method: "POST", body: { displayName: ROOM_DOCS, list: { template: "documentLibrary" } } })).id;
    const drive = (await rg(`/sites/${site}/lists/${docs}/drive?$select=id`)).id;
    await LIBX.saveRoom({ siteUrl: u.href.replace(/\/$/, ""), site, list, drive, at: new Date().toISOString() });
    roomCard(); toast("📡 The exam room is ready.", 5000);
  }catch(e){ toast("⚠️ " + e.message, 8000); }
  finally{ b.disabled = false; b.textContent = "Set up the exam room"; }
};
// 💻 Computer version: the 📡 option, and what the student file needs to know
function liveRowUI(){
  const r = $("#stuLiveRow"); if(!r) return; r.classList.toggle("hidden", !roomOK() || stuMode() === "read");
  $("#stuRoomRow").classList.toggle("hidden", !$("#stuLive").checked);
  let L = []; try{ L = JSON.parse(localStorage.getItem("beeRoomNames") || "[]"); }catch(_){}
  $("#stuRoomList").innerHTML = L.map(n => `<option value="${esc(n)}">`).join(""); if(!$("#stuRoom").value && L[0]) $("#stuRoom").value = L[0];
}
$("#stuLive").addEventListener("change", liveRowUI);
function liveCfg(){
  if(!roomOK() || !$("#stuLive").checked || stuMode() === "read") return null;
  const R = LIBX.settings().room, C = LIBX.cfg;
  return { tenant: C.tenantId, client: C.clientId, auth: new URL(C.redirectUri || "auth.html", location.href).href, msal: new URL("vendor/msal-browser.min.js", location.href).href,
    room: ($("#stuRoom").value || "").trim().slice(0, 40), site: R.site, list: R.list, drive: R.drive, page: C.takePage || "https://jishnu-suresh.github.io/take-a-test/" };
}
const ROOM_K = "beeRoomExams";
function roomRemember(id, title, room){ try{ if(room){ const N = JSON.parse(localStorage.getItem("beeRoomNames") || "[]").filter(n => n !== room); N.unshift(room); localStorage.setItem("beeRoomNames", JSON.stringify(N.slice(0, 12))); }  const L = JSON.parse(localStorage.getItem(ROOM_K) || "[]").filter(x => x.id !== id); L.unshift({ id, title, at: Date.now() }); localStorage.setItem(ROOM_K, JSON.stringify(L.slice(0, 30))); }catch(_){} }
// 📡 the central view: every live exam of today, from every teacher, grouped by room; open a room to see each laptop
const ROOM = { room: null, t: null, rows: [] };
async function openRoom(examId){
  if(!window.LIBX || LIBX.mode !== "sharepoint") return toast("The live exam room works with the school's SharePoint library (the /sp/ BEE).", 6000);
  if(!LIBX.me()) return toast("Sign in to the 📚 Library first (your school account).", 5000);
  try{ await LIBX.load(); }catch(e){ return toast("⚠️ " + e.message, 6000); }
  if(!roomOK()) return toast("The exam room isn't set up yet: the admin does it once in ⚙️ Library settings.", 6000);
  ROOM.room = null; ROOM.focus = examId || null;
  openModal("#roomModal"); roomPoll();
}
async function roomPoll(){
  clearTimeout(ROOM.t);
  if(!$("#roomModal").classList.contains("open")) return;
  const R = LIBX.settings().room, day = new Date().toLocaleDateString("en-CA");
  try{
    let url = `/sites/${R.site}/lists/${R.list}/items?$expand=fields($select=Title,ExamId,ExamTitle,Room,StudentId,Cls,Status,Answered,Questions,Lefts,Section,TimeLeft,Seen,Started)&$filter=fields/Day eq '${day}'&$top=500`, all = [];
    for(let k = 0; url && k < 10; k++){ const r = await rg(url.replace("https://graph.microsoft.com/v1.0", "")); all.push(...(r.value || []).map(x => x.fields)); url = r["@odata.nextLink"]; }
    ROOM.rows = all; ROOM.err = ""; ROOM.at = Date.now();
    if(ROOM.focus){ const f = all.find(x => x.ExamId === ROOM.focus); if(f){ ROOM.room = f.Room || ""; ROOM.focus = null; } }
  }catch(e){ ROOM.err = e.message; }
  roomDraw(); ROOM.t = setTimeout(roomPoll, 15000);
}
const ROOM_ST = { writing: ["✏️ Writing", "w"], locked: ["🔒 Locked", "l"], break: ["☕ Break", "b"], "time up": ["⏰ Time up", "t"], finished: ["✓ Finished", "f"], gone: ["📴 No signal", "g"] };
const roomSt = x => x.Status !== "finished" && Date.now() - +new Date(x.Seen || 0) > 120000 ? "gone" : x.Status;
const roomChips = rows => ["locked", "gone", "time up", "break", "writing", "finished"].map(k => [k, rows.filter(x => roomSt(x) === k).length]).filter(([, n]) => n)
  .map(([k, n]) => `<span class="room-chip ${ROOM_ST[k][1]}">${ROOM_ST[k][0].split(" ")[0]} ${n} ${ROOM_ST[k][0].split(" ").slice(1).join(" ").toLowerCase()}</span>`).join("");
function roomDraw(){
  const rows = ROOM.rows, inRoom = ROOM.room !== null;
  $("#roomWhen").textContent = ROOM.at ? "updated " + new Date(ROOM.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }) : "";
  $("#roomBack").classList.toggle("hidden", !inRoom);
  $("#roomName").textContent = inRoom ? "🚪 " + (ROOM.room || "No room given") : `🏫 Today's rooms`;
  $("#roomCollect").classList.toggle("hidden", !inRoom);
  if(ROOM.err){ $("#roomGrid").innerHTML = `<p class="err">⚠️ ${esc(ROOM.err)}</p>`; return; }
  if(!inRoom){
    const by = new Map(); rows.forEach(x => { const k = x.Room || ""; if(!by.has(k)) by.set(k, []); by.get(k).push(x); });
    $("#roomSum").innerHTML = rows.length ? roomChips(rows) + `<span class="hint">${rows.length} laptop${rows.length === 1 ? "" : "s"} in ${by.size} room${by.size === 1 ? "" : "s"}</span>` : "";
    $("#roomGrid").className = "room-grid rooms";
    $("#roomGrid").innerHTML = !rows.length ? `<p class="hint">No live exam today yet. Make a 💻 Computer version with 📡 Live exam room ticked: its room appears here when the first student signs in.</p>` :
      [...by.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([k, L]) => { const bad = L.filter(x => ["locked", "gone"].includes(roomSt(x))).length, ex = [...new Set(L.map(x => x.ExamTitle || "Exam"))];
        return `<button type="button" class="room-room${bad ? " alert" : ""}" data-room="${esc(k)}"><div class="room-name">🚪 ${esc(k || "No room given")}</div><div class="hint">${ex.map(esc).join(" · ")}</div>
          <div class="room-sum">${roomChips(L)}</div><div class="hint">${L.length} laptop${L.length === 1 ? "" : "s"}${bad ? ` · <b class="room-warn">${bad} need${bad === 1 ? "s" : ""} a look</b>` : ""}</div></button>`; }).join("");
    return;
  }
  const L = rows.filter(x => (x.Room || "") === ROOM.room), mm = s => s < 0 ? "" : Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
  $("#roomSum").innerHTML = roomChips(L);
  $("#roomGrid").className = "room-grid";
  const exams = [...new Set(L.map(x => x.ExamId))];
  $("#roomGrid").innerHTML = !L.length ? `<p class="hint">Nobody in this room yet.</p>` : exams.map(id => { const E = L.filter(x => x.ExamId === id).sort((a, b) => String(a.Title).localeCompare(String(b.Title)));
    return `<div class="room-exam"><h4>${esc(E[0].ExamTitle || "Exam")} <span class="hint">${E.length} laptop${E.length === 1 ? "" : "s"}</span></h4><div class="room-cards">${E.map(x => { const s = roomSt(x), S = ROOM_ST[s] || ROOM_ST.gone, age = Math.round((Date.now() - +new Date(x.Seen || 0)) / 1000);
      return `<div class="room-card ${S[1]}"><div class="room-name">${esc(x.Title || "?")}</div><div class="hint">${[x.Cls, x.StudentId].filter(Boolean).map(esc).join(" · ")}</div>
        <div class="room-st">${S[0]}${x.Section ? ` · section ${esc(x.Section)}` : ""}</div>
        <div class="room-facts"><span>${+x.Answered || 0}/${+x.Questions || 0} answered</span>${x.TimeLeft >= 0 && s !== "finished" ? `<span>⏱ ${mm(+x.TimeLeft)}</span>` : ""}${+x.Lefts ? `<span class="room-warn">left the test ×${+x.Lefts}</span>` : ""}</div>
        <div class="hint">${s === "gone" ? "last heard " + Math.round(age / 60) + " min ago" : age < 60 ? "just now" : Math.round(age / 60) + " min ago"}</div></div>`; }).join("")}</div></div>`; }).join("");
}
$("#roomGrid").addEventListener("click", e => { const r = e.target.closest("[data-room]"); if(r){ ROOM.room = r.dataset.room; roomDraw(); } });
$("#roomBack").onclick = () => { ROOM.room = null; roomDraw(); };
$("#roomRefresh").onclick = () => roomPoll();
$("#roomCollect").onclick = async () => {
  if(ROOM.room === null) return; const R = LIBX.settings().room, b = $("#roomCollect"), lbl = b.textContent; b.disabled = true; b.textContent = "Collecting…";
  try{
    const ids = [...new Set(ROOM.rows.filter(x => (x.Room || "") === ROOM.room).map(x => x.ExamId))], kids = [];
    for(const id of ids) kids.push(...(((await rg(`/drives/${R.drive}/root:/${encodeURIComponent(id)}:/children?$select=id,name&$top=500`, { allow404: true })) || {}).value || []));
    if(!kids.length) return toast("No answers online yet for this exam.");
    const files = [];
    for(let i = 0; i < kids.length; i += 4) files.push(...await Promise.all(kids.slice(i, i + 4).map(async k => new File([await rg(`/drives/${R.drive}/items/${k.id}/content`, { text: true })], k.name))));
    $("#roomModal").classList.remove("open");
    toast(`📥 ${files.length} answer file${files.length === 1 ? "" : "s"} collected.`, 4000); loadAnswers(files);
  }catch(e){ toast("⚠️ " + e.message, 7000); }
  finally{ b.disabled = false; b.textContent = lbl; }
};
