/* ---- 📡 the central view of the live exam room: shared by BEE's window (68b_room.js) and its own page (app/room/).
   Needs: rg(path, opt) (Graph), ROOMCFG() → { site, list, drive }, $, esc, toast; ROOM.box = the element that must be visible to keep polling;
   ROOM.onCollect(files) = what to do with the collected answers files. */
const ROOM = { room: null, t: null, rows: [], box: null, onCollect: null };
async function roomPoll(){
  clearTimeout(ROOM.t);
  const box = ROOM.box && $(ROOM.box); if(box && box.classList.contains("modal") && !box.classList.contains("open")) return;
  const R = ROOMCFG(), day = new Date().toLocaleDateString("en-CA");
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
$("#roomGrid").addEventListener("click", e => { const r = e.target.closest("[data-room]"); if(r){ ROOM.room = r.dataset.room; roomDraw(); if(ROOM.onRoom) ROOM.onRoom(); } });
$("#roomBack").onclick = () => { ROOM.room = null; roomDraw(); if(ROOM.onRoom) ROOM.onRoom(); };
$("#roomRefresh").onclick = () => roomPoll();
$("#roomCollect").onclick = async () => {
  if(ROOM.room === null) return; const R = ROOMCFG(), b = $("#roomCollect"), lbl = b.textContent; b.disabled = true; b.textContent = "Collecting…";
  try{
    const ids = [...new Set(ROOM.rows.filter(x => (x.Room || "") === ROOM.room).map(x => x.ExamId))], kids = [];
    for(const id of ids) kids.push(...(((await rg(`/drives/${R.drive}/root:/${encodeURIComponent(id)}:/children?$select=id,name&$top=500`, { allow404: true })) || {}).value || []));
    if(!kids.length) return toast("No answers online yet for this exam.");
    const files = [];
    for(let i = 0; i < kids.length; i += 4) files.push(...await Promise.all(kids.slice(i, i + 4).map(async k => new File([await rg(`/drives/${R.drive}/items/${k.id}/content`, { text: true })], k.name))));
    ROOM.onCollect(files);
  }catch(e){ toast("⚠️ " + e.message, 7000); }
  finally{ b.disabled = false; b.textContent = lbl; }
};
