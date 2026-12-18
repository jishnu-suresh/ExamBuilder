/* ---- 📡 live exam room (teacher side): set up the room site (admin), a live view of the students, collect their answers.
   Needs the SharePoint library (LIBX) and a separate exam-room site: students only ever write there. ---- */
const ROOM_LIST = "BEE Exam room", ROOM_DOCS = "BEE Exam answers";
const ROOM_COLS = [["ExamId", "text", 1], ["StudentId", "text"], ["Cls", "text"], ["Status", "text"], ["Answered", "number"], ["Questions", "number"], ["Lefts", "number"],
  ["Section", "text"], ["TimeLeft", "number"], ["Seen", "dateTime"], ["Started", "dateTime"], ["Room", "text"], ["Day", "text", 1], ["ExamTitle", "text"], ["Seat", "text"]];
const ROOM_ON = window.BEE_ROOM !== false;   // the live BEE leaves the room off until it is ready (build/release.json)
const roomOK = () => !!(ROOM_ON && window.LIBX && LIBX.mode === "sharepoint" && LIBX.settings() && LIBX.settings().room);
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
  const tab = $('[data-settab="room"]'); if(tab) tab.classList.toggle("hidden", LIBX.mode !== "sharepoint" || !ROOM_ON);
  if(LIBX.mode !== "sharepoint" || !ROOM_ON){ c.classList.add("hidden"); return; }
  const R = LIBX.settings().room; $("#roomSiteIn").value = R ? R.siteUrl : "";
  const L = (p, t) => `<a href="${esc(R.siteUrl + p)}" target="_blank" rel="noopener">${t} ↗</a>`;
  $("#roomInfo").innerHTML = R ? `✓ Ready on <b>${esc(R.siteUrl)}</b>. Teachers can tick 📡 Live exam room in 💻 Computer version.
    <div class="room-lock"><b>🔒 Lock it down (once, as the site's owner):</b><ol>
      <li>${L(`/_layouts/15/advsetng.aspx?List={${R.list}}`, "Status list › Advanced settings")}: Item-level permissions → <i>Read items that were created by the user</i> and <i>Create items and edit items that were created by the user</i> → OK. Students then see and change only their own row.</li>
      <li>${L("/_layouts/15/role.aspx", "Permission levels")} › Add a Permission Level <i>BEE add only</i>: tick <i>Add Items, View Items, Open Items, View Pages, Browse User Information, Use Remote Interfaces, Open</i> → Create.</li>
      <li>${R.docs ? L(`/_layouts/15/user.aspx?obj={${R.docs}},doclib&List={${R.docs}}`, "Answers library › Permissions") : "BEE Exam answers › Library settings › Permissions for this document library"}: Stop Inheriting Permissions → tick the students' group → Edit User Permissions → only <i>BEE add only</i> → OK. Students can then add answer copies but never change or delete any, nor change the seating plan or the room notes.</li>
    </ol><span class="hint">The setup guide (PDF) shows these steps too.</span></div>
    <div class="room-lock"><b>🔑 Proctor key</b> ${R.proctor ? `<span class="hint">· key ${esc(R.proctor.kid)}, made ${esc(String(R.proctor.at || "").slice(0, 10))}</span>` : `<span class="hint">· none yet</span>`}
      <p class="hint" style="margin:4px 0 6px">Lets a proctor's computer unlock laptops, give time, end tests and send notes from the live view (with each exam's teacher code too). It can't open anyone's answers. Give the file only to proctors; each opens it once in the live view.</p>
      ${LIBX.admin() ? `<button type="button" class="btn sm" id="pkMake">${R.proctor ? "Make a new proctor key (the old one stops working for new exams)" : "Make the proctor key"}</button>` : `<span class="hint">Only the admin makes it.</span>`}</div>` : "Not set up yet.";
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
    await LIBX.saveRoom({ siteUrl: u.href.replace(/\/$/, ""), site, list, docs, drive, at: new Date().toISOString() });
    roomCard(); toast("📡 The exam room is ready.", 5000);
  }catch(e){ toast("⚠️ " + e.message, 8000); }
  finally{ b.disabled = false; b.textContent = "Set up the exam room"; }
};
// 💻 Computer version: the 📡 option, and what the student file needs to know
function liveRowUI(){
  const r = $("#stuLiveRow"); if(!r) return; r.classList.toggle("hidden", !roomOK() || stuMode() === "read");
  const spLib = ROOM_ON && !!(window.LIBX && LIBX.mode === "sharepoint");   // no SharePoint library (the live BEE): say nothing about the room
  $("#stuLiveNo").classList.toggle("hidden", roomOK() || stuMode() === "read" || !spLib);
  document.querySelectorAll(".lib-room-txt").forEach(x => x.classList.toggle("hidden", !spLib));
  $("#stuRoomRow").classList.toggle("hidden", !$("#stuLive").checked);
  let L = []; try{ L = JSON.parse(localStorage.getItem("beeRoomNames") || "[]"); }catch(_){}
  $("#stuRoomList").innerHTML = L.map(n => `<option value="${esc(n)}">`).join("");
}
$("#stuLive").addEventListener("change", liveRowUI);
function liveCfg(){
  if(!roomOK() || !$("#stuLive").checked || stuMode() === "read") return null;
  const R = LIBX.settings().room, C = LIBX.cfg;
  return { tenant: C.tenantId, client: C.clientId, auth: new URL(C.redirectUri || "auth.html", location.href).href, msal: new URL("vendor/msal-browser.min.js", location.href).href,
    room: ($("#stuRoom").value || "").trim().slice(0, 40), proctor: R.proctor ? { kid: R.proctor.kid, pub: R.proctor.pub } : null, site: R.site, list: R.list, drive: R.drive, page: C.takePage || "https://jishnu-suresh.github.io/take-a-test/" };
}
const ROOM_K = "beeRoomExams";
function roomRemember(id, title, room){ try{ if(room){ const N = JSON.parse(localStorage.getItem("beeRoomNames") || "[]").filter(n => n !== room); N.unshift(room); localStorage.setItem("beeRoomNames", JSON.stringify(N.slice(0, 12))); }  const L = JSON.parse(localStorage.getItem(ROOM_K) || "[]").filter(x => x.id !== id); L.unshift({ id, title, at: Date.now() }); localStorage.setItem(ROOM_K, JSON.stringify(L.slice(0, 30))); }catch(_){} }
// 📡 the central view: every live exam of today, from every teacher, grouped by room; open a room to see each laptop

async function openRoom(examId){
  if(!window.LIBX || LIBX.mode !== "sharepoint") return toast("The live exam room works with the school's SharePoint library (the /sp/ BEE).", 6000);
  if(!LIBX.me()) return toast("Sign in to the 📚 Library first (your school account).", 5000);
  try{ await LIBX.load(); }catch(e){ return toast("⚠️ " + e.message, 6000); }
  if(!roomOK()) return toast("The exam room isn't set up yet: the admin does it once in ⚙️ Library settings.", 6000);
  ROOM.room = null; ROOM.focus = examId || null; ROOM.box = "#roomModal"; $("#seatBox").classList.add("hidden");
  openModal("#roomModal"); roomPoll();
}
const ROOMCFG = () => LIBX.settings().room;
const roomMe = () => (LIBX.me() || {}).name || "a teacher";
ROOM.onCollect = files => { $("#roomModal").classList.remove("open"); toast(`📥 ${files.length} answer file${files.length === 1 ? "" : "s"} collected.`, 4000); loadAnswers(files); };

// 🔑 the admin makes the proctor key: public half in the library settings (so new exam files carry it), private half as a file
document.addEventListener("click", async e => {
  if(e.target.id !== "pkMake") return;
  const R = LIBX.settings().room; if(!R || !LIBX.admin()) return;
  if(R.proctor && !confirm("Make a new proctor key? Exams made from now on obey only the new key; give the new file to your proctors.")) return;
  try{
    const kp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
    const pub = await crypto.subtle.exportKey("jwk", kp.publicKey), priv = await crypto.subtle.exportKey("jwk", kp.privateKey);
    const kid = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(pub.x + pub.y)))].slice(0, 4).map(b => b.toString(16).padStart(2, "0")).join("").toUpperCase();
    await LIBX.saveRoom(Object.assign({}, R, { proctor: { kid, pub: { kty: pub.kty, crv: pub.crv, x: pub.x, y: pub.y }, at: new Date().toISOString() } }));
    const blob = new Blob([JSON.stringify({ bee: "proctor", v: 1, kid, priv, site: R.siteUrl, made: new Date().toISOString(), note: "BEE proctor key: unlocks laptops, gives time, ends tests and sends notes from the live exam room. It cannot open answers. Keep it safe." }, null, 1)], { type: "application/json" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `BEE-proctor-key-${kid}.beekey`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    try{ localStorage.setItem("beeProctor:" + R.site, JSON.stringify({ kid, priv })); }catch(_){}
    roomCard(); toast(`🔑 Proctor key ${kid} made and downloaded. This computer has it too.`, 6000);
  }catch(err){ toast("⚠️ " + err.message, 6000); }
});
// with each live exam file: its teacher code's check, so a proctor can type the code in the live view (the code itself isn't stored)
async function roomPublish(X, title){
  if(!X.live || !roomOK()) return;
  const R = LIBX.settings().room;
  try{ await rg(`/drives/${R.drive}/root:/_exams/${encodeURIComponent(X.examId)}.json:/content`, { method: "PUT", raw: true, body: JSON.stringify({ examId: X.examId, title, unlock: X.unlock, at: new Date().toISOString() }) }); }
  catch(e){ toast("⚠️ The exam room couldn't be told about this exam (" + e.message + "): remote unlock won't work for it; the teacher code on the laptop still does.", 8000); }
}
