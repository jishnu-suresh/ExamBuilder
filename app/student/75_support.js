/* ---- accommodations the teacher allowed (EXAM.acc): coloured overlay, reading ruler, letter spacing,
        highlighter, supervised rest breaks — plus a big pointer and keyboard shortcuts for everyone ---- */
const ALLOW = () => EXAM.acc || {};
function applySupport(){
  const p = ST.prefs, A = ALLOW(), B = document.body;
  // only what the teacher allowed is offered
  $$("#mView [data-acc]").forEach(el => el.classList.toggle("hidden", !A[el.dataset.acc]));
  $("#bRuler").classList.toggle("hidden", !A.ruler);
  $("#bHigh").classList.toggle("hidden", !A.highlight);
  $("#tBreakRow").classList.toggle("hidden", !A.breaks);
  const ov = A.overlay ? p.overlay || "" : "";
  $("#ovl").className = "overlay" + (ov ? " " + ov : " hidden");
  B.classList.toggle("lt-wide", !!A.spacing && p.letters === "wide"); B.classList.toggle("lt-wider", !!A.spacing && p.letters === "wider");
  B.classList.toggle("big-ptr", p.pointer === "big");
  setRuler(!!A.ruler && !!p.ruler);
  B.classList.toggle("hl-on", !!A.highlight && !!HL.on);
}

/* 📏 reading ruler: everything is dimmed except a band around the line being read (follows the mouse, or the answer being typed) */
let rulerY = innerHeight / 3;
function setRuler(on){
  document.body.classList.toggle("ruler-on", on);
  $("#rulerTop").classList.toggle("hidden", !on); $("#rulerBot").classList.toggle("hidden", !on);
  if(on) placeRuler();
}
function placeRuler(){
  if(!document.body.classList.contains("ruler-on")) return;
  const lh = parseFloat(getComputedStyle(document.body).fontSize) * 1.7 * 1.6, half = Math.max(26, lh);
  $("#rulerTop").style.height = Math.max(0, rulerY - half) + "px";
  $("#rulerBot").style.top = (rulerY + half) + "px";
}
document.addEventListener("pointermove", e => { if(document.body.classList.contains("ruler-on")){ rulerY = e.clientY; placeRuler(); } }, { passive: true });
document.addEventListener("focusin", e => { if(!document.body.classList.contains("ruler-on")) return; const r = e.target.getBoundingClientRect && e.target.getBoundingClientRect(); if(r && r.height){ rulerY = r.top + Math.min(r.height, 60) / 2; placeRuler(); } });
$("#bRuler").onclick = () => { ST.prefs.ruler = !ST.prefs.ruler; if(ST.prefs.ruler) logEv("reading ruler on"); changed(); applySupport(); };

/* 🖍 highlighter: select words in a question to highlight them; click a highlight to remove it. Kept with the answers. */
const HL = { on: false };
$("#bHigh").onclick = () => { HL.on = !HL.on; applySupport(); toast(HL.on ? "Select words in a question, then press 🖍 Highlight (on a touch screen, tap a word). Click a highlight to remove it." : "Highlighter off."); };
function richOf(n){ const el = n && (n.nodeType === 1 ? n : n.parentElement); return el && el.closest("#paper .rich"); }
function saveHighlights(){
  ST.hl = {};
  $$("#paper .rich[data-r]").forEach(el => { if(!el.querySelector("mark.hl")) return; const c = el.cloneNode(true); c.querySelectorAll(".drawon").forEach(x => x.remove()); ST.hl[el.dataset.r] = c.innerHTML; });
  changed();
}
function restoreHighlights(){
  $$("#paper .rich").forEach((el, k) => { el.dataset.r = k; if(ST.hl && ST.hl[k]) el.innerHTML = ST.hl[k]; });
}
// wrap every piece of text inside a range (it can cross bold, italics, lines…)
function hlRange(range){
  if(!richOf(range.startContainer) || !richOf(range.endContainer)) return false;
  const texts = [], root = range.commonAncestorContainer.nodeType === 1 ? range.commonAncestorContainer : range.commonAncestorContainer.parentElement;
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: n => range.intersectsNode(n) && n.textContent.trim() && richOf(n) && !n.parentElement.closest("mark.hl, svg, button") ? 1 : 2 });
  for(let n; (n = w.nextNode());) texts.push(n);
  texts.forEach(n => {
    let s = 0, e = n.textContent.length;
    if(n === range.startContainer) s = range.startOffset;
    if(n === range.endContainer) e = range.endOffset;
    if(e <= s) return;
    const mid = n.splitText(s); mid.splitText(e - s);
    const m = document.createElement("mark"); m.className = "hl"; mid.before(m); m.appendChild(mid);
  });
  if(texts.length){ ST.hlCount = (ST.hlCount || 0) + 1; if(ST.hlCount === 1) logEv("used the highlighter"); saveHighlights(); }
  return texts.length > 0;
}
function hlSelection(){
  if(!HL.on || !ST || ST.endedAt) return;
  const sel = getSelection(); if(!sel.rangeCount || sel.isCollapsed) return;
  if(hlRange(sel.getRangeAt(0))) sel.removeAllRanges();
}
// a computer: when the mouse button is let go after selecting words
let hlDown = false, hlT = null;
document.addEventListener("pointerdown", () => { hlDown = true; }, true);
document.addEventListener("pointerup", () => { hlDown = false; }, true);
// #18 a selection no longer highlights straight away: the bar above the selected words offers 🔊 Read aloud, 🖍 Highlight
// and ⧉ Copy (only what the teacher allowed). A computer shows it when the mouse button is let go; an iPad (long press and
// handles, no "mouse up") once the selection rests. On a touch screen the bar sits below the words, clear of the iPad's own menu.
const SB = { range: null };
const sbRead = () => !!(EXAM && EXAM.readAloud) && hasTTS(), sbHigh = () => !!ALLOW().highlight;
function selOnPaper(){
  const sel = getSelection(); if(!sel || !sel.rangeCount || sel.isCollapsed || !tidy(sel.toString())) return null;
  const r = sel.getRangeAt(0); return richOf(r.startContainer) && richOf(r.endContainer) ? r : null;
}
function hideSelBar(){ $("#selBar").classList.add("hidden"); SB.range = null; }
function showSelBar(){
  if(!ST || ST.endedAt || !PAPER) return hideSelBar();
  const r = selOnPaper(); if(!r) return hideSelBar();
  const read = sbRead(), high = sbHigh(), copy = clipOn();
  if(!read && !high && !copy) return hideSelBar();
  $("#sbRead").classList.toggle("hidden", !read); $("#sbHigh").classList.toggle("hidden", !high); $("#sbCopy").classList.toggle("hidden", !copy);
  SB.range = r.cloneRange();
  const bar = $("#selBar"); bar.classList.remove("hidden", "up", "down");
  const rs = [...r.getClientRects()].filter(x => x.width || x.height), first = rs[0] || r.getBoundingClientRect(), last = rs[rs.length - 1] || first;
  const top0 = ($("#scrExam .bar") ? $("#scrExam .bar").getBoundingClientRect().bottom : 0) + 6, h = bar.offsetHeight, w = bar.offsetWidth;
  if(last.bottom < top0 || first.top > innerHeight){ bar.classList.add("hidden"); return; }      // words scrolled out of sight: back when they return
  let below = hlTouch || first.top - h - 12 < top0, y = below ? last.bottom + 12 : first.top - h - 12;
  if(below && y + h > innerHeight - 8){ below = false; y = Math.max(top0, first.top - h - 12); }
  const cx = below ? (last.left + last.right) / 2 : (first.left + first.right) / 2;
  bar.style.left = Math.min(innerWidth - w / 2 - 6, Math.max(w / 2 + 6, cx)) + "px"; bar.style.top = y + "px";
  bar.classList.add(below ? "down" : "up");
}
document.addEventListener("mouseup", e => { if(e.target.closest && e.target.closest("#selBar")) return; setTimeout(showSelBar, 0); });
document.addEventListener("selectionchange", () => {
  clearTimeout(hlT);
  if(!selOnPaper()){ if(!$("#selBar").classList.contains("hidden")) hideSelBar(); return; }
  hlT = setTimeout(() => { if(!hlDown) showSelBar(); }, 600);
});
addEventListener("scroll", () => { if(SB.range) showSelBar(); }, { passive: true, capture: true });
addEventListener("resize", () => { if(SB.range) showSelBar(); });
// the bar's buttons never take the selection away
["mousedown", "pointerdown"].forEach(ev => $("#selBar").addEventListener(ev, e => e.preventDefault()));
$("#sbHigh").onclick = () => {
  const r = SB.range; if(!r || !sbHigh()) return hideSelBar();
  if(hlRange(r)) getSelection().removeAllRanges(); hideSelBar();
};
$("#sbCopy").onclick = () => { if(clipOn()) clipTake(false); getSelection().removeAllRanges(); hideSelBar(); };
$("#sbRead").onclick = () => {
  const r = SB.range; if(!r || !sbRead()) return hideSelBar();
  // what is on the screen, with maths read from its spoken form (the label each formula carries)
  const box = document.createElement("div"); box.appendChild(r.cloneContents());
  box.querySelectorAll(".math[aria-label]").forEach(m => m.replaceWith(" " + m.getAttribute("aria-label") + " "));
  box.querySelectorAll("button, svg, .drawon").forEach(x => x.remove());
  const text = tidy(box.textContent.replace(/\s+/g, " ")); if(!text) return hideSelBar();
  const el = (r.commonAncestorContainer.nodeType === 1 ? r.commonAncestorContainer : r.commonAncestorContainer.parentElement).closest("[data-u]");
  readSelection(text, el ? +el.dataset.u : -1);    // the bar stays, so the same words can be highlighted next
};
// a touch screen: a tap on a word highlights that word; a tap on a highlight removes it
function wordAt(x, y){
  let r = null;
  if(document.caretRangeFromPoint) r = document.caretRangeFromPoint(x, y);
  else if(document.caretPositionFromPoint){ const p = document.caretPositionFromPoint(x, y); if(p){ r = document.createRange(); r.setStart(p.offsetNode, p.offset); } }
  if(!r || r.startContainer.nodeType !== 3) return null;
  const t = r.startContainer.textContent; let a = r.startOffset, b = r.startOffset;
  const W = /[\p{L}\p{N}'’-]/u;
  while(a > 0 && W.test(t[a - 1])) a--; while(b < t.length && W.test(t[b])) b++;
  if(b <= a) return null;
  const w = document.createRange(); w.setStart(r.startContainer, a); w.setEnd(r.startContainer, b); return w;
}
let hlTouch = false;
document.addEventListener("pointerdown", e => { hlTouch = e.pointerType === "touch" || e.pointerType === "pen"; }, true);
document.addEventListener("click", e => {
  if(!ST || ST.endedAt) return;
  const m = ALLOW().highlight && e.target.closest && e.target.closest("mark.hl");
  if(m && getSelection().isCollapsed){ m.replaceWith(...m.childNodes); saveHighlights(); return; }
  if(!HL.on || !hlTouch || !getSelection().isCollapsed || !e.target.closest || !e.target.closest("#paper .rich")) return;
  const w = wordAt(e.clientX, e.clientY); if(w) hlRange(w);
});

/* ☕ supervised rest break: the teacher starts it (teacher code), the clock stops, the paper is covered */
function showBreak(){
  try{ stopReading(); }catch(_){}
  $("#brkCode").value = ""; $("#brkErr").textContent = ""; $("#brkSince").textContent = "Started at " + hm(ST.breakAt) + ". Time left when you carry on: " + dur(leftMs()) + ".";
  $("#scrBreak").classList.remove("hidden"); setTimeout(() => $("#brkCode").focus(), 60);
}
$("#tBreak").onclick = () => {
  closeM("#mTeacher"); ST.breakAt = now(); logEv("rest break started"); changed(); saveNow(); showBreak();
};
$("#brkGo").onclick = async () => {
  soundOn(); goFull();
  if(!(await teacherOK($("#brkCode").value))){ $("#brkErr").textContent = "That's not the teacher code."; return; }
  const ms = now() - ST.breakAt; ST.paused = (ST.paused || 0) + ms; ST.breakAt = null; ST.breaks = (ST.breaks || 0) + 1;
  logEv("rest break ended", { ms }); $("#scrBreak").classList.add("hidden"); changed(); saveNow(); tick();
};
$("#brkCode").addEventListener("keydown", e => { if(e.key === "Enter") $("#brkGo").click(); });

/* ⌨ keyboard: Alt+↓ / Alt+↑ go to the next / previous question (and into its answer) */
document.addEventListener("keydown", e => {
  if(!e.altKey || (e.key !== "ArrowDown" && e.key !== "ArrowUp") || !PAPER || $("#scrExam").classList.contains("hidden")) return;
  e.preventDefault();
  const qs = $$("#paper .q"); if(!qs.length) return;
  const cur = document.activeElement && document.activeElement.closest && document.activeElement.closest(".q");
  let i = cur ? qs.indexOf(cur) : qs.findIndex(q => q.getBoundingClientRect().top > 70) - (e.key === "ArrowDown" ? 1 : 0);
  i = Math.max(0, Math.min(qs.length - 1, i + (e.key === "ArrowDown" ? 1 : -1)));
  qs[i].scrollIntoView({ block: "start" });
  const f = qs[i].querySelector(".rt, textarea:not([data-qnote]), math-field, input, [data-say]"); if(f) f.focus({ preventScroll: true });
});
