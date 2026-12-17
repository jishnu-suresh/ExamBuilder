/* ---- ⏱ timed sections (like the AP exam): each part has its own time; the next part stays hidden
   until the current one is handed in, and a finished part can't be opened again. An optional break between parts.
   EXAM.sections = [{ title, min, breakMin }] (min already includes the class's extra time %).
   ST.sec = { i, at, p0, x0, b0 }: the current section, when it started, and the pauses / added time / given-back time at that moment */
const SECS = () => !!(EXAM.sections && EXAM.sections.length > 1 && !READ_ONLY());
const secLast = () => ST.sec.i >= EXAM.sections.length - 1;
// which section each item belongs to: EXAM.sections[i].from is the id of the part that opens section i
function secMap(){
  if(!SECS() || PAPER.__secs) return; let k = 0;
  PAPER.items.forEach(it => { if(it.k === "sec"){ const j = EXAM.sections.findIndex(x => x.from === it.id); if(j > 0) k = j; } it.secI = k; });
  PAPER.__secs = 1;
}
const inSec = it => !SECS() || it.secI === ST.sec.i;
function secBegin(i){
  ST.sec = { i, at: now(), p0: ST.paused || 0, x0: ST.extraMin || 0, b0: ST.backMs || 0 };
  ST.secBreak = null; ST.warned = {}; ST.lastCheck = null; ST.timeUpAt = null; ST.graceAt = null; ST.gracePausedAt = null; ST.wrapUp = false;
}
function secLeftMs(){
  const s = ST.sec, S = EXAM.sections[s.i];
  return s.at + S.min * 60000 + ((ST.extraMin || 0) - s.x0) * 60000 + ((ST.backMs || 0) - s.b0) + ((ST.paused || 0) - s.p0) + (ST.breakAt ? now() - ST.breakAt : 0) - now();
}
function secLabel(){ if(!SECS()) return ""; const S = EXAM.sections[ST.sec.i]; return `Section ${ST.sec.i + 1} of ${EXAM.sections.length}${S.title ? ": " + S.title : ""}`; }
function secHeader(){ const b = $("#bSec"); if(!b) return; b.classList.toggle("hidden", !SECS()); if(SECS()) b.textContent = secLabel(); $("#bEnd").textContent = SECS() && !secLast() ? "Finish section ✓" : "End the test"; }
// hand in this section: by the student (no teacher code: the next section is still to come) or by the clock
function secNext(why){
  if(!SECS() || secLast() || ST.endedAt) return;
  const i = ST.sec.i, S = EXAM.sections[i];
  logEv(`section ${i + 1} handed in` + (why === "time" ? " (time up)" : ""), { left: Math.max(0, Math.round(secLeftMs() / 1000)) });
  ["#graceBar", "#lastMin", "#wrapPill"].forEach(s => $(s) && $(s).classList.add("hidden"));
  $$(".modal").forEach(m => m.classList.add("hidden")); try{ stopReading(); }catch(_){}
  if(S.breakMin > 0){
    ST.sec = Object.assign({}, ST.sec, { done: true }); ST.secBreak = { until: now() + S.breakMin * 60000, next: i + 1 };
    logEv(`break before section ${i + 2}`, { min: S.breakMin }); changed(); saveNow(); secBreakShow();
  } else secStart(i + 1);
}
function secStart(i){
  secBegin(i); logEv(`section ${i + 1} started`);
  $("#scrSecBreak").classList.add("hidden"); renderPaper(); secHeader(); window.scrollTo(0, 0);
  changed(); saveNow(); tick();
  const S = EXAM.sections[i]; toast(`${secLabel()} has started: ${S.min} minutes.`, 5000);
}
function secBreakShow(){
  const B = ST.secBreak, n = B.next, S = EXAM.sections[n];
  $("#sbNext").textContent = `Section ${n + 1}${S.title ? ": " + S.title : ""} (${S.min} minutes)`;
  $("#sbDone").textContent = `Section ${n} is handed in.`;
  $("#scrSecBreak").classList.remove("hidden"); secBreakTick();
}
function secBreakTick(){
  const B = ST.secBreak; if(!B) return;
  const left = B.until - now();
  if(left <= 0){ logEv("break over"); secStart(B.next); return; }
  $("#sbLeft").textContent = dur(left);
}
$("#sbGo").onclick = () => { if(!ST.secBreak) return; logEv("started the next section early (break " + dur(ST.secBreak.until - now()) + " left)"); secStart(ST.secBreak.next); };
