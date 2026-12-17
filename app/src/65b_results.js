/* ==== 📊 Class results, results by unit/standard, ✍️ mark by question, ⬇ results (CSV) ====
   From the students' answers files opened in 📥 Student answers (ANS). Multiple choice is marked by BEE;
   written answers are marked by the teacher in ✍️ Mark by question (kept in this browser, per exam). */
const RES = { exam: "", tab: "q", q: "", blind: false };
const resStore = id => { try{ return JSON.parse(localStorage.getItem("beeMarks:" + id) || "{}"); }catch(_){ return {}; } };
const resSave = (id, o) => { try{ localStorage.setItem("beeMarks:" + id, JSON.stringify(o)); }catch(_){ toast("⚠️ This browser couldn't keep the marks."); } };
const stuKey = r => r.P.name + "|" + (r.P.cls || "") + "|" + r.P.startedAt;
const resRows = () => ANS.filter(r => r.P && r.P.examId === RES.exam);
function resExams(){
  const m = new Map(); ANS.filter(r => r.P).forEach(r => { if(!m.has(r.P.examId)) m.set(r.P.examId, { id: r.P.examId, title: (r.T.snap.d.title || "Exam"), n: 0 }); m.get(r.P.examId).n++; });
  return [...m.values()];
}
// the questions of an exam, numbered as on the paper, with their marks and tags
function resQuestions(snap){
  const M = (() => { const saved = S.items; S.items = snap.items; try{ return computeMeta(); }finally{ S.items = saved; } })();
  return snap.items.filter(it => it.type === "q").map(it => ({ it, id: it.id, no: it.nonum ? "•" : String(M.meta[it.id] || ""), max: +qMarks(it) || 0,
    mcq: !!(it.mcq && Array.isArray(it.options) && optionList(it).length), tags: it.tags || (it.ai && it.ai.tags) || {} }));
}
const mcqRight = (it, ch) => { const c = new Set(it.correct || []), s = new Set(ch || []); return c.size > 0 && s.size === c.size && [...s].every(x => c.has(x)); };
const ansGiven = A => !!A && ((A.choice || []).length || Object.values(A.cells || {}).some(v => String(v || "").trim()) || Object.values(A.areas || {}).some(bl => bl.some(b => b.t === "draw" ? (b.ops || []).length : String(b.v || "").trim())));
const letterOf = (it, i) => { const o = optionList(it).find(x => x.i === i); return o ? o.L : "?"; };
// everything the tables need: per question and per student
function resData(){
  const rows = resRows(), marks = resStore(RES.exam), Q = new Map();
  rows.forEach(r => resQuestions(r.T.snap).forEach(q => { if(!Q.has(q.id)) Q.set(q.id, Object.assign(q, { n: 0, answered: 0, right: 0, wrong: {}, got: 0, marked: 0 })); }));
  const S2 = rows.map(r => {
    const s = { r, key: stuKey(r), name: r.P.name, cls: r.P.cls || "", got: 0, max: 0, mcqGot: 0, mcqMax: 0, toMark: 0, per: {} };
    resQuestions(r.T.snap).forEach(q => {
      const A = (r.P.answers || {})[q.id], g = Q.get(q.id), given = ansGiven(A); g.n++; if(given) g.answered++;
      s.max += q.max;
      if(q.mcq){
        const ok = mcqRight(q.it, A && A.choice); s.mcqMax += q.max;
        if(ok){ g.right++; s.mcqGot += q.max; s.got += q.max; }
        else if(A && (A.choice || []).length){ const k = (A.choice || []).map(i => letterOf(q.it, i)).sort().join("+"); g.wrong[k] = (g.wrong[k] || 0) + 1; }
        s.per[q.id] = { mcq: true, ok, choice: A && A.choice ? A.choice.map(i => letterOf(q.it, i)).join("+") : "", got: ok ? q.max : 0 };
      } else {
        const m = (marks[s.key] || {})[q.id], has = m !== undefined && m !== "";
        if(has){ s.got += +m; g.got += +m; g.marked++; } else if(given) s.toMark++;
        s.per[q.id] = { mcq: false, given, got: has ? +m : null };
      }
    });
    return s;
  });
  return { Q: [...Q.values()], S: S2, marks };
}
const pct = (a, b) => b ? Math.round(a / b * 100) : 0;
const bar = (p, cls) => `<span class="res-bar ${cls || ""}"><i style="width:${p}%"></i></span>`;
function openResults(tab){
  const ex = resExams(); if(!ex.length) return toast("Open some students' answers files first.");
  if(!ex.some(e => e.id === RES.exam)) RES.exam = ex[0].id;
  if(tab) RES.tab = tab; drawResults(); openModal("#resModal");
}
function drawResults(){
  const ex = resExams(), D = resData(), tabs = [["q", "📊 By question"], ["unit", "🎯 By unit / standard"], ["s", "👩‍🎓 By student"], ["mark", "✍️ Mark by question"]];
  $("#resTop").innerHTML = (ex.length > 1 ? `<select class="lib-in" id="resExam" aria-label="Exam">${ex.map(e => `<option value="${esc(e.id)}"${e.id === RES.exam ? " selected" : ""}>${esc(e.title)} (${e.n})</option>`).join("")}</select>` : `<b>${esc(ex[0].title)}</b>`)
    + ` <span class="hint">${D.S.length} student${D.S.length === 1 ? "" : "s"}</span><span style="flex:1"></span>`
    + `<div class="res-tabs" role="tablist">${tabs.map(([k, l]) => `<button type="button" class="lib-rtab${RES.tab === k ? " on" : ""}" data-rtab="${k}">${l}</button>`).join("")}</div>`;
  const B = $("#resBody");
  if(RES.tab === "q") B.innerHTML = resByQuestion(D);
  else if(RES.tab === "unit") B.innerHTML = resByUnit(D);
  else if(RES.tab === "s") B.innerHTML = resByStudent(D);
  else B.innerHTML = resMarkView(D);
}
const qPreview = it => { const t = String(it.text || "").split("\n").find(l => l.trim()) || ""; try{ return richHTML(t.length > 160 ? t.slice(0, 160) + "…" : t, null); }catch(_){ return esc(t.slice(0, 160)); } };
function resByQuestion(D){
  const mc = D.Q.filter(q => q.mcq), avg = mc.length ? Math.round(mc.reduce((a, q) => a + pct(q.right, q.n), 0) / mc.length) : null;
  return `<p class="hint">Multiple choice is marked by BEE. Written answers count once you mark them in ✍️ Mark by question. <b class="res-hard-k">Red</b> = under half the class got it.${avg !== null ? ` Average on multiple choice: <b>${avg}%</b>.` : ""}</p>
  <table class="res-table"><tr><th>#</th><th>Question</th><th>Answered</th><th>Right</th><th>Most chosen wrong answer</th><th>Marks</th></tr>
  ${D.Q.map(q => { const p = q.mcq ? pct(q.right, q.n) : q.marked ? pct(q.got, q.marked * q.max) : null, w = Object.entries(q.wrong).sort((a, b) => b[1] - a[1])[0];
    return `<tr class="${p !== null && p < 50 ? "res-hard" : ""}"><td><b>${esc(q.no)}</b></td><td class="res-q">${qPreview(q.it)}<div class="hint">${q.mcq ? "Multiple choice" + (q.it.mcq === "multi" ? " (several)" : "") + " · ✓ " + esc((q.it.correct || []).map(i => letterOf(q.it, i)).join("+")) : "Written"}${q.tags.unit ? " · " + esc(q.tags.unit) : ""}</div></td>
      <td>${pct(q.answered, q.n)}%</td>
      <td>${q.mcq ? `${bar(p, p < 50 ? "bad" : "")} <b>${p}%</b>` : q.marked ? `${bar(p, p < 50 ? "bad" : "")} ${p}% <span class="hint">(${q.marked} marked)</span>` : `<button type="button" class="btn sm" data-markq="${esc(q.id)}">✍️ Mark</button>`}</td>
      <td>${q.mcq && w ? `<b>${esc(w[0])}</b> · ${pct(w[1], q.n)}%` : "—"}</td>
      <td>${q.max ? (q.mcq || q.marked ? (Math.round((q.mcq ? q.right * q.max : q.got) / (q.mcq ? q.n : q.marked) * 10) / 10) + " / " + q.max : "? / " + q.max) : "—"}</td></tr>`; }).join("")}</table>`;
}
function resByUnit(D){
  const G = new Map(), add = (key, label, q, got, max) => { if(!G.has(key)) G.set(key, { label, qs: new Set(), got: 0, max: 0 }); const g = G.get(key); g.qs.add(q.no); g.got += got; g.max += max; };
  D.S.forEach(s => D.Q.forEach(q => { const p = s.per[q.id]; if(!p || (p.got === null)) return;
    const u = q.tags.unit || "", t = q.tags.topic || "", st = q.tags.standard || "";
    add("u|" + u, u || "Not tagged", q, p.got, q.max);
    if(st) add("s|" + st, st, q, p.got, q.max);
    if(t) add("t|" + u + "|" + t, (u ? u + " › " : "") + t, q, p.got, q.max); }));
  const list = k => [...G.entries()].filter(([x]) => x.startsWith(k)).map(([, g]) => g).sort((a, b) => pct(a.got, a.max) - pct(b.got, b.max));
  const tbl = (title, L) => L.length ? `<h4>${title}</h4><table class="res-table"><tr><th></th><th>Questions</th><th>Class score</th></tr>${L.map(g => { const p = pct(g.got, g.max);
    return `<tr class="${p < 50 ? "res-hard" : ""}"><td>${esc(g.label)}</td><td>${[...g.qs].map(esc).join(", ")}</td><td>${bar(p, p < 50 ? "bad" : "")} <b>${p}%</b></td></tr>`; }).join("")}</table>` : "";
  const untagged = D.Q.filter(q => !q.tags.unit).length;
  return `<p class="hint">From the questions' tags (library questions and 🤖 From AI questions carry them). Multiple choice and the written answers you've marked count. Hardest first.${untagged ? ` ${untagged} question${untagged === 1 ? " has" : "s have"} no tags.` : ""}</p>`
    + tbl("Units", list("u|")) + tbl("Topics", list("t|")) + tbl("US standards", list("s|"));
}
function resByStudent(D){
  return `<table class="res-table"><tr><th>Student</th><th>Multiple choice</th><th>Written (marked)</th><th>Total</th><th></th></tr>
  ${D.S.map(s => { const w = s.got - s.mcqGot, wm = s.max - s.mcqMax, p = pct(s.got, s.max);
    return `<tr><td><b>${esc(s.name)}</b>${s.cls ? ` <span class="hint">${esc(s.cls)}</span>` : ""}</td><td>${s.mcqMax ? s.mcqGot + " / " + s.mcqMax : "—"}</td>
    <td>${wm ? w + " / " + wm : "—"}${s.toMark ? ` <span class="res-tomark">${s.toMark} to mark</span>` : ""}</td><td>${bar(p, p < 50 ? "bad" : "")} <b>${s.got} / ${s.max}</b> (${p}%)</td><td></td></tr>`; }).join("")}</table>`;
}
// one student's answer to one question, as it was typed
function answerHTML(it, A){
  if(!A) return `<span class="hint">No answer.</span>`;
  const out = [];
  if(it.mcq && Array.isArray(it.options)){ const ch = A.choice || []; out.push(ch.length ? `<b>${esc(ch.map(i => letterOf(it, i)).join(", "))}</b> ${mcqRight(it, ch) ? "✓" : "✗"}` : `<span class="hint">No option chosen.</span>`); }
  const label = k => { if(k === "main") return ""; const key = k.slice(2), i = (it.subs || []).findIndex((sb, j) => (sb.key || sb.id || String(j)) === key); return i >= 0 ? `(${LETTERS[i]}) ` : ""; };
  Object.entries(A.areas || {}).forEach(([k, bl]) => bl.forEach(b => {
    if(b.t === "text" && String(b.v || "").trim()){ const P = Array.isArray(b.r) ? b.r : String(b.v).split("\n").map(s => s ? [{ s }] : []);
      out.push(`<div class="res-ans"><b>${label(k)}</b>${P.map(p => "<div>" + (p.map(r => { let h = esc(r.s); if(r.u) h = "<u>" + h + "</u>"; if(r.i) h = "<i>" + h + "</i>"; if(r.b) h = "<b>" + h + "</b>"; return h; }).join("") || "&nbsp;") + "</div>").join("")}</div>`); }
    else if(b.t === "math" && String(b.v || "").trim()){ let h; try{ h = richHTML("$" + b.v + "$", null); }catch(_){ h = esc(b.v); } out.push(`<div class="res-ans"><b>${label(k)}</b>${h}</div>`); }
    else if(b.t === "draw" && (b.ops || []).length) out.push(`<div class="res-ans hint"><b>${label(k)}</b>✏️ A drawing: see the student's PDF.</div>`);
  }));
  const cells = Object.entries(A.cells || {}).filter(([, v]) => String(v || "").trim());
  if(cells.length) out.push(`<div class="res-ans">${cells.map(([, v]) => `<span class="res-cell">${esc(v)}</span>`).join(" ")}</div>`);
  return out.join("") || `<span class="hint">No answer.</span>`;
}
function resMarkView(D){
  const W = D.Q; if(!W.length) return "<p>No questions.</p>";
  if(!W.some(q => q.id === RES.q)) RES.q = (W.find(q => !q.mcq) || W[0]).id;
  const q = W.find(x => x.id === RES.q), it = q.it;
  const order = D.S.map((s, i) => ({ s, i })), nm = (s, i) => RES.blind ? "Student " + (i + 1) : esc(s.name) + (s.cls ? ` <span class="hint">${esc(s.cls)}</span>` : "");
  const done = q.mcq ? D.S.length : D.S.filter(s => s.per[q.id] && s.per[q.id].got !== null).length;
  let model = ""; try{ model = it.answer ? richHTML(it.answer, it) : ""; }catch(_){ model = esc(it.answer || ""); }
  return `<div class="res-markhead"><label>Question <select class="lib-in" id="resQ">${W.map(x => `<option value="${esc(x.id)}"${x.id === RES.q ? " selected" : ""}>${esc(x.no)}${x.mcq ? " (multiple choice)" : ""}</option>`).join("")}</select></label>
    <span class="hint">${done} of ${D.S.length} marked</span><label class="hint"><input type="checkbox" id="resBlind"${RES.blind ? " checked" : ""}> Hide names while marking</label></div>
    <div class="res-qbox"><div class="rich">${(() => { try{ return richHTML(it.text || "", it); }catch(_){ return esc(it.text || ""); } })()}</div>
    ${(it.subs || []).map((sb, i) => `<div class="rich"><b>(${LETTERS[i]})</b> ${(() => { try{ return richHTML(sb.text || "", it); }catch(_){ return esc(sb.text || ""); } })()}${sb.marks ? ` <span class="hint">[${esc(sb.marks)}]</span>` : ""}</div>`).join("")}
    ${model ? `<div class="res-model"><b>Model answer</b><div class="rich">${model}</div></div>` : ""}<div class="hint">Out of ${q.max || "?"} mark${q.max === 1 ? "" : "s"}.${q.mcq ? " BEE marks multiple choice by itself." : " Type a mark, then Enter goes to the next student."}</div></div>
    ${order.map(({ s, i }) => { const p = s.per[q.id] || {}, A = (s.r.P.answers || {})[q.id];
      return `<div class="res-stu${!q.mcq && p.got === null && p.given ? " todo" : ""}"><div class="res-who">${nm(s, i)}</div><div class="res-what">${answerHTML(it, A)}</div>
      <div class="res-mark">${q.mcq ? `<b>${p.got || 0}</b> / ${q.max}` : `<input type="number" class="lib-in" min="0" max="${q.max || 100}" step="0.5" data-mk="${esc(s.key)}" value="${p.got === null || p.got === undefined ? "" : p.got}" aria-label="Mark for ${RES.blind ? "student " + (i + 1) : esc(s.name)}"> / ${q.max}`}</div></div>`; }).join("")}`;
}
function resCSV(){
  const D = resData(), q = D.Q, cell = v => { const s = String(v == null ? "" : v); return /[",\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const head = ["Student", "Class", "Total", "Out of", "%", "Multiple choice", "To mark"].concat(q.map(x => "Q" + x.no + (x.mcq ? " (choice)" : "")), q.filter(x => x.mcq).map(x => "Q" + x.no + " answer"));
  const lines = [head].concat(D.S.map(s => [s.name, s.cls, s.got, s.max, pct(s.got, s.max), s.mcqGot + "/" + s.mcqMax, s.toMark]
    .concat(q.map(x => { const p = s.per[x.id]; return !p ? "" : p.got === null ? "" : p.got; }), q.filter(x => x.mcq).map(x => (s.per[x.id] || {}).choice || ""))));
  const title = (resExams().find(e => e.id === RES.exam) || {}).title || "Exam";
  const blob = new Blob(["\ufeff" + lines.map(r => r.map(cell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = fileStem(title, "results") + ".csv"; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
$("#resModal").addEventListener("click", e => {
  const t = e.target.closest("[data-rtab]"); if(t){ RES.tab = t.dataset.rtab; drawResults(); return; }
  const m = e.target.closest("[data-markq]"); if(m){ RES.q = m.dataset.markq; RES.tab = "mark"; drawResults(); return; }
  if(e.target.id === "resCsv") resCSV();
});
$("#resModal").addEventListener("change", e => {
  const t = e.target;
  if(t.id === "resExam"){ RES.exam = t.value; drawResults(); }
  else if(t.id === "resQ"){ RES.q = t.value; drawResults(); }
  else if(t.id === "resBlind"){ RES.blind = t.checked; drawResults(); }
});
$("#resModal").addEventListener("input", e => {
  const t = e.target; if(!t.dataset.mk) return;
  const M = resStore(RES.exam), v = t.value.trim(), q = resData().Q.find(x => x.id === RES.q), max = q ? q.max : 100;
  M[t.dataset.mk] = M[t.dataset.mk] || {};
  if(v === "") delete M[t.dataset.mk][RES.q];
  else { let n = Math.max(0, Math.min(max || 100, +v)); if(!isFinite(n)) return; M[t.dataset.mk][RES.q] = n; }
  resSave(RES.exam, M); t.closest(".res-stu").classList.toggle("todo", v === "");
});
$("#resModal").addEventListener("keydown", e => {
  if(e.key !== "Enter" || !e.target.dataset.mk) return; e.preventDefault();
  const all = [...$("#resBody").querySelectorAll("[data-mk]")], i = all.indexOf(e.target), nx = all[i + 1];
  if(nx){ nx.focus(); nx.select(); nx.scrollIntoView({ block: "center", behavior: "smooth" }); } else { toast("✓ That was the last student for this question.", 3000); drawResults(); }
});
$("#ansResults").onclick = () => openResults("q");
$("#ansMark").onclick = () => openResults("mark");
$("#ansCsv").onclick = () => { if(!resExams().length) return toast("Open some students' answers files first."); if(!resExams().some(e => e.id === RES.exam)) RES.exam = resExams()[0].id; resCSV(); };
