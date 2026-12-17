/* ---- the question paper (the HTML was made by BEE, from the same text as the printed paper) ---- */
const READ_ONLY = () => EXAM.mode === "read";
let UNITS = [];         // the parts that can be read aloud, in reading order: { text, label, el }
// the words said around the questions, in the paper's language. "‖" in a reading is a short pause (before each MCQ option)
const SW = () => PAPER && PAPER.lang === "fr"
  ? { ins: "Consignes", part: "Partie", opt: "Réponse", one: "Choisissez une réponse.", multi: "Choisissez toutes les bonnes réponses.", mk: n => String(n).replace(/(\d)[.,](\d)/, "$1 virgule $2") + (parseFloat(String(n).replace(",", ".")) < 2 ? " point." : " points.") }
  : { ins: "Instructions", part: "Part", opt: "Option", one: "Choose one answer.", multi: "Choose all the answers that are right.", mk: n => n + (n === "1" ? " mark." : " marks.") };
function renderPaper(){
  const P = PAPER, c = P.cover, el = $("#paper"), RO = READ_ONLY();
  UNITS = [];
  // tidy the spoken text: no " ." or "?." (they make some voices pause oddly)
  // key: the same key BEE uses for the teacher's 🎙️ recording of this part (if there is one)
  const unit = (label, text, key) => { UNITS.push({ label, audio: key && P.audio && P.audio[key] || null, text: String(text || "").replace(/\s+([.,;:?!])/g, "$1").replace(/([.?!:])(\s*\.)+/g, "$1").replace(/\s+/g, " ").trim() }); return UNITS.length - 1; };
  const sayBtn = (u, t) => EXAM.readAloud ? `<button class="ico" data-say="${u}" title="${esc(t || "Read this aloud")}">🔊</button>` : "";
  const facts = [c.subject && ["Subject", c.subject], (EXAM.timeMin || c.durationText) && ["Time", EXAM.timeMin ? EXAM.timeMin + " minutes" : c.durationText], c.total && ["Total", c.total + " marks"], c.teacher && ["Teacher", c.teacher], c.date && ["Date", c.date]].filter(Boolean);
  let h = `<div class="cover"><h1>${esc(c.title)}</h1>${c.subtitle ? `<div class="sub">${esc(c.subtitle)}</div>` : ""}
    <div class="meta">${facts.map(([k, v]) => `<span>${esc(k)}: <b>${esc(v)}</b></span>`).join("")}</div>
    ${c.instructionsHTML ? `<div class="instr rich" data-u="${unit(SW().ins, SW().ins + ". " + (c.instructionsPlain || ""), "ins")}">${c.instructionsHTML}<div style="text-align:right">${sayBtn(UNITS.length - 1, "Read the instructions")}</div></div>` : ""}</div>`;
  secMap();
  if(SECS()) h += `<div class="secbanner">⏱ <b>${esc(secLabel())}</b>${ST.sec.i ? `<span>Earlier sections are handed in and can't be opened again.</span>` : `<span>The next section opens when you finish this one (or when its time is up).</span>`}</div>`;
  for(const it of P.items){
    if(!inSec(it)) continue;
    if(it.k === "sec"){ h += `<h2 class="sec rich" data-u="${unit(it.plain.slice(0, 40), it.plain, it.id)}">${it.html}</h2>`; continue; }
    if(it.k === "note"){
      if(it.heading){ h += `<div class="note rich heading" data-u="${unit(it.plain.slice(0, 40), it.plain, it.id)}">${it.html}</div>`; continue; }
      const u = unit(it.plain.length > 30 ? "Text" : it.plain, it.plain, it.id);
      h += `<div class="note rich" data-u="${u}">${it.html}${it.plain.length > 30 || RO ? `<div style="text-align:right">${sayBtn(u)}</div>` : ""}</div>`; continue;
    }
    const qn = it.no ? "Question " + it.no : "Question";
    const w = SW(), opts = it.mcq ? " ‖ " + (it.mcq === "multi" ? w.multi : w.one) + it.opts.map(o => " ‖ " + w.opt + " " + o.L + ": " + o.plain + ".").join("") + " ‖ " : "";
    const u = unit(qn, qn + ". " + it.plain + (opts ? "." + opts : "") + (it.marks ? (opts ? "" : ". ") + w.mk(it.marks) : ""), it.id);
    h += `<section class="q" id="q-${it.id}" data-q="${it.id}">
      <div class="qh"><span class="no">${esc(it.no || "")}</span>
        <div class="body"><div data-u="${u}"><div class="rich">${it.html}</div>
          ${it.mcq ? (RO ? `<div class="ro-opts">${it.opts.map(o => `<div><b>${esc(o.L)}.</b><span class="rich">${o.html}</span></div>`).join("")}</div>` : optsHTML(it)) : ""}</div>
          ${it.ans && !RO ? `<div data-area="${it.id}|main"></div>` : ""}
          ${(it.subs || []).map(sb => { const su = unit(qn + " " + sb.L, SW().part + " " + sb.L.replace(/[()]/g, "") + ". " + sb.plain + (sb.marks ? ". " + SW().mk(sb.marks) : ""), "s:" + it.id + ":" + sb.key); return `<div class="sub" data-sk="${esc(sb.key)}"><div class="sl" data-u="${su}"><b>${esc(sb.L)}</b><div class="rich" style="flex:1">${sb.html}</div>
              ${sb.marks ? `<span class="mk">[${esc(sb.marks)}]</span>` : ""}${sayBtn(su, "Read " + sb.L + " aloud")}</div>
              ${RO ? "" : `<div data-area="${it.id}|s:${sb.key}"></div>`}</div>`; }).join("")}
        </div>
        <div class="tools">${it.marks ? `<span class="mk">[${esc(it.marks)}]</span>` : ""}
          ${sayBtn(u, "Read the question aloud")}
          ${RO ? "" : `<button class="ico" data-flag title="Come back to this question later">🚩</button><button class="ico" data-note title="My notes on this question (not marked)" aria-label="My notes">📝</button>`}</div>
      </div>${RO ? "" : `<div class="qnote" hidden><label>📝 My notes <span>(only for you: not marked, not handed in)</span><textarea rows="3" data-qnote="${it.id}" spellcheck="false" autocomplete="off" autocorrect="off" autocapitalize="off"></textarea></label></div>`}</section>`;
  }
  el.innerHTML = h;
  restoreHighlights();
  UNITS.forEach((x, k) => { x.el = el.querySelector(`[data-u="${k}"]`); });
  if(!RO) for(const it of P.items){
    if(it.k !== "q" || !inSec(it)) continue;
    if(it.ans) mountArea(it, "main", it.ans);
    (it.subs || []).forEach(sb => mountArea(it, "s:" + sb.key, sb.ans || { kind: "lines", lines: 3 }));
  }
  // tables to fill in: a small box in every empty cell of a question's table
  if(!RO) $$("#paper .q td.blank[data-cell]").forEach(td => {
    const q = td.closest(".q"), sub = td.closest(".sub"), id = q.dataset.q, key = (sub ? "s:" + sub.dataset.sk : "main") + "|" + td.dataset.cell;
    const inp = document.createElement("input"); inp.type = "text"; inp.className = "cell-in"; inp.setAttribute("aria-label", "Table cell");
    ["spellcheck", "autocorrect", "autocomplete", "autocapitalize"].forEach(a => inp.setAttribute(a, "off")); inp.spellcheck = false;
    inp.value = ((ST.answers[id] || {}).cells || {})[key] || "";
    inp.addEventListener("input", () => { const A = ST.answers[id] || (ST.answers[id] = {}); A.cells = A.cells || {}; A.cells[key] = inp.value; changed(); });
    inp.addEventListener("blur", renderNav);
    td.appendChild(inp);
  });
  // "draw on this picture" under every picture of a question that has somewhere to answer
  if(EXAM.drawing && !RO) $$("#paper .q img.pic[data-pic]").forEach(img => {
    const q = img.closest(".q"), sub = img.closest(".sub");
    const area = (sub && sub.querySelector("[data-area]")) || q.querySelector('[data-area$="|main"]') || q.querySelector("[data-area]");
    if(!area) return;
    const b = document.createElement("button"); b.className = "btn drawon"; b.textContent = "✏️ Draw or label on this picture";
    b.onclick = () => addBlock(area.dataset.area, { t: "draw", bg: { pic: img.dataset.pic } }, true);
    const pw = img.closest(".picwrap"); if(pw) pw.appendChild(b); else img.after(b);     // under the picture, also when it sits beside text or another picture
  });
  $$("#paper .q").forEach(q => { const f = q.querySelector("[data-flag]"); if(f && ST.flags[q.dataset.q]) f.classList.add("on"); });
  // 📝 notes and ✕ crossed-out options come back after a reload
  $$("#paper [data-qnote]").forEach(t => { const v = (ST.notes || {})[t.dataset.qnote]; if(v){ t.value = v; t.closest(".qnote").hidden = false; t.closest(".q").querySelector("[data-note]").classList.add("on"); } });
  renderNav(); creditFit();
}
function optsHTML(it){
  const sel = new Set(((ST.answers[it.id] || {}).choice) || []), xo = new Set(((ST.xout || {})[it.id]) || []), type = it.mcq === "multi" ? "checkbox" : "radio";
  return `${it.mcq === "multi" ? `<div class="multi-hint">Choose all the answers that are right.</div>` : ""}<div class="opts${it.opts.some(o => o.html.includes('class="optpic"')) ? " pics" : ""}" role="${type === "radio" ? "radiogroup" : "group"}">${it.opts.map(o => `
    <label class="opt ${sel.has(o.i) ? "sel" : ""}${xo.has(o.i) ? " xed" : ""}"><input type="${type}" name="o-${it.id}" value="${o.i}" ${sel.has(o.i) ? "checked" : ""} data-choice="${it.id}"><b>${esc(o.L)}.</b><span class="rich" data-plain="${esc(o.L + ". " + o.plain)}">${o.html}</span><button type="button" class="xout" data-xout="${o.i}" aria-pressed="${xo.has(o.i)}" title="${xo.has(o.i) ? "Bring back option " + esc(o.L) : "Cross out option " + esc(o.L) + " (you think it's wrong)"}" aria-label="${xo.has(o.i) ? "Bring back" : "Cross out"} option ${esc(o.L)}">${xo.has(o.i) ? "↺" : "✕"}</button></label>`).join("")}</div>`;
}
document.addEventListener("change", e => {
  const inp = e.target.closest("[data-choice]"); if(!inp || ST.endedAt) return;
  const id = inp.dataset.choice, A = ST.answers[id] || (ST.answers[id] = {});
  A.choice = $$(`input[data-choice="${id}"]`).filter(x => x.checked).map(x => +x.value);
  $$(`input[data-choice="${id}"]`).forEach(x => x.closest(".opt").classList.toggle("sel", x.checked));
  changed(); renderNav();
});
// ✕ cross out an option you think is wrong (like Bluebook): greyed and struck through; crossing out the chosen one un-chooses it
document.addEventListener("click", e => {
  const x = e.target.closest("[data-xout]"); if(!x || ST.endedAt) return;
  e.preventDefault(); e.stopPropagation();
  const lab = x.closest(".opt"), inp = lab.querySelector("[data-choice]"), id = inp.dataset.choice, i = +x.dataset.xout;
  ST.xout = ST.xout || {}; const L = new Set(ST.xout[id] || []), on = !L.has(i);
  on ? L.add(i) : L.delete(i); if(L.size) ST.xout[id] = [...L]; else delete ST.xout[id];
  lab.classList.toggle("xed", on); x.textContent = on ? "↺" : "✕"; x.setAttribute("aria-pressed", on);
  const nm = lab.querySelector("b").textContent.replace(".", ""); x.title = on ? "Bring back option " + nm : "Cross out option " + nm + " (you think it's wrong)"; x.setAttribute("aria-label", (on ? "Bring back" : "Cross out") + " option " + nm);
  if(on && inp.checked){ inp.checked = false; inp.dataset.was = ""; inp.dispatchEvent(new Event("change", { bubbles: true })); }
  changed();
}, true);
// 📝 private notes on a question (Bluebook's annotations): kept with the test on this laptop, never handed in
document.addEventListener("click", e => {
  const b = e.target.closest("[data-note]"); if(!b) return;
  const box = b.closest(".q").querySelector(".qnote"), t = box.querySelector("textarea");
  if(box.hidden){ box.hidden = false; t.focus(); } else if(!t.value.trim()){ box.hidden = true; }
  else t.focus();
  b.classList.toggle("on", !box.hidden);
});
document.addEventListener("input", e => {
  const t = e.target.closest("[data-qnote]"); if(!t || ST.endedAt) return;
  ST.notes = ST.notes || {}; if(t.value.trim()) ST.notes[t.dataset.qnote] = t.value; else delete ST.notes[t.dataset.qnote];
  changed();
});
// a radio answer can be taken back: click the chosen one again
document.addEventListener("click", e => {
  const inp = e.target.closest('input[type=radio][data-choice]'); if(!inp) return;
  if(inp.dataset.was === "1"){ inp.checked = false; inp.dispatchEvent(new Event("change", { bubbles: true })); }
  $$(`input[data-choice="${inp.dataset.choice}"]`).forEach(x => x.dataset.was = x.checked ? "1" : "");
});
document.addEventListener("click", e => {
  const f = e.target.closest("[data-flag]"); if(!f) return;
  const id = f.closest(".q").dataset.q; ST.flags[id] = !ST.flags[id]; if(!ST.flags[id]) delete ST.flags[id];
  f.classList.toggle("on", !!ST.flags[id]); changed(); renderNav();
});
function isAnswered(it){
  const A = ST.answers[it.id]; if(!A) return false;
  if((A.choice || []).length) return true;
  if(Object.values(A.cells || {}).some(v => String(v || "").trim())) return true;
  return Object.values(A.areas || {}).some(bl => bl.some(b => b.t === "draw" ? (b.ops || []).length : String(b.v || "").trim()));
}
document.addEventListener("click", e => {
  const a = e.target.closest && e.target.closest('a[href^="#"]'); if(!a) return;
  e.preventDefault();
  const t = document.getElementById(a.getAttribute("href").slice(1)); if(!t) return;
  t.scrollIntoView({ block: "start", behavior: "smooth" });
  const f = t.querySelector(".rt, textarea:not([data-qnote]), math-field, input"); if(f) setTimeout(() => { try{ f.focus({ preventScroll: true }); }catch(_){} }, 350);
});
function renderNav(){
  const qs = PAPER.items.filter(it => it.k === "q" && inSec(it));
  const RO = READ_ONLY();
  $("#navGrid").innerHTML = qs.map(it => `<a href="#q-${it.id}" class="${!RO && isAnswered(it) ? "done" : ""} ${ST.flags[it.id] ? "flag" : ""}" title="Question ${esc(it.no || "")}">${esc(it.no || "•")}</a>`).join("");
}

// the small corner credit steps aside when the Questions panel reaches the bottom-left corner (long papers)
function creditFit(){
  const c = document.querySelector(".credit.corner"), n = document.querySelector(".nav"); if(!c || !n) return;
  c.style.visibility = "";
  const r = n.getBoundingClientRect(), k = c.getBoundingClientRect();
  if(k.width && r.bottom > k.top - 6 && r.left < k.right + 6 && r.top < k.bottom) c.style.visibility = "hidden";
}
["scroll", "resize"].forEach(ev => window.addEventListener(ev, creditFit, { passive: true }));
