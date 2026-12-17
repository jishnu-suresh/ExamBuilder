/* ---- answer areas: each is a list of blocks — text, maths or a drawing ---- */
const AREA_SPEC = {};      // "qid|key" → { kind, lines, range }
function areaBlocks(aid, create){
  const [qid, key] = aid.split("|");
  const A = ST.answers[qid] || (create ? (ST.answers[qid] = {}) : null); if(!A) return null;
  A.areas = A.areas || {};
  return A.areas[key] || (create ? (A.areas[key] = []) : null);
}
function mountArea(it, key, spec){
  const aid = it.id + "|" + key; AREA_SPEC[aid] = spec;
  const bl = areaBlocks(aid, true);
  if(!bl.length){
    // a drawing space (number line, axes, grid) starts as a drawing; everything else starts as text
    if(EXAM.drawing && /^(numberline|axes|grid)$/.test(spec.kind)) bl.push({ t: "draw", bg: { kind: spec.kind, range: spec.range || "" }, ops: [] });
    bl.push({ t: "text", v: "" });
  }
  renderArea(aid);
}
function renderArea(aid){
  const el = document.querySelector(`[data-area="${aid}"]`); if(!el) return;
  const spec = AREA_SPEC[aid] || {}, bl = areaBlocks(aid, true);
  el.className = "ans";
  el.innerHTML = `<div class="lab">Your answer</div><div class="blks"></div>
    <div class="addrow"><button class="btn" data-add="text">＋ Text</button><button class="btn" data-add="math">＋ Maths</button>${EXAM.drawing ? `<button class="btn" data-add="draw">＋ Drawing</button>` : ""}</div>`;
  const box = el.querySelector(".blks");
  bl.forEach((b, i) => box.appendChild(blockEl(aid, b, i, spec)));
  el.querySelectorAll("[data-add]").forEach(btn => btn.onclick = () => {
    const t = btn.dataset.add;
    addBlock(aid, t === "draw" ? { t: "draw", bg: { kind: /^(numberline|axes|grid)$/.test(spec.kind) ? spec.kind : "blank", range: spec.range || "" }, ops: [] } : { t, v: "" }, true);
  });
}
function addBlock(aid, b, focus){
  if(ST.endedAt) return;
  const bl = areaBlocks(aid, true);
  // an empty text block at the end is replaced instead of piling up
  const last = bl[bl.length - 1];
  if(b.t !== "text" && last && last.t === "text" && !String(last.v || "").trim()) bl.pop();
  bl.push(b); if(b.t !== "text") bl.push({ t: "text", v: "" });
  changed(); renderArea(aid); renderNav();
  const el = document.querySelector(`[data-area="${aid}"] .blks`), k = bl.indexOf(b);
  const node = el && el.children[k];
  if(focus && node){
    if(b.t === "draw") openPad(aid, b);
    else { const f = node.querySelector(".rt, textarea, math-field"); if(f) setTimeout(() => f.focus(), 30); }
  }
}
function blockEl(aid, b, i, spec){
  const d = document.createElement("div"); d.className = "blk";
  const rm = document.createElement("button"); rm.className = "rm"; rm.title = "Remove this part of your answer"; rm.textContent = "✕";
  rm.onclick = () => {
    const bl = areaBlocks(aid, true), has = b.t === "draw" ? (b.ops || []).length : String(b.v || "").trim();
    if(has && rm.dataset.sure !== "1"){ rm.dataset.sure = "1"; rm.textContent = "?"; rm.title = "Click again to remove it"; setTimeout(() => { rm.dataset.sure = ""; rm.textContent = "✕"; }, 2500); return; }
    bl.splice(bl.indexOf(b), 1); if(!bl.length) bl.push({ t: "text", v: "" });
    changed(); renderArea(aid); renderNav();
  };
  if(b.t === "text"){
    // ✍️ a formatted answer box (like AP Classroom): bold, italic, underline, undo/redo, cut/copy/paste inside the test.
    // b.v keeps the plain text (marking, older files); b.r the formatting: paragraphs of runs { s, b, i, u }
    const bar = document.createElement("div"); bar.className = "rt-bar"; bar.setAttribute("role", "toolbar"); bar.setAttribute("aria-label", "Formatting");
    bar.innerHTML = `<button type="button" data-rt="bold" aria-label="Bold" title="Bold"><b>B</b></button><button type="button" data-rt="italic" aria-label="Italic" title="Italic"><i>I</i></button><button type="button" data-rt="underline" aria-label="Underline" title="Underline"><u>U</u></button>`
      + `<span class="sep"></span><button type="button" data-rt="undo" aria-label="Undo" title="Undo">↶</button><button type="button" data-rt="redo" aria-label="Redo" title="Redo">↷</button>`
      + `<span class="sep"></span><button type="button" data-rt="cut" title="Cut the selected words">✂ Cut</button><button type="button" data-rt="copy" title="Copy the selected words (inside the test)">⧉ Copy</button><button type="button" data-rt="paste" title="Paste words you cut or copied in this test">📋 Paste</button>`;
    const ed = document.createElement("div"); ed.className = "rt"; ed.contentEditable = "true";
    ["spellcheck", "autocorrect", "autocomplete", "autocapitalize"].forEach(a => ed.setAttribute(a, "off")); ed.spellcheck = false;
    ed.setAttribute("data-gramm", "false"); ed.setAttribute("role", "textbox"); ed.setAttribute("aria-multiline", "true"); ed.setAttribute("aria-label", "Your answer");
    ed.style.minHeight = (Math.max(2, Math.min(8, +spec.lines || 3)) * 1.55 + 1.1) + "em";
    ed.innerHTML = rtHTML(b);
    const sync = () => { const P = rtRuns(ed); b.r = P.some(p => p.some(r => r.b || r.i || r.u)) ? P : undefined; b.v = P.map(p => p.map(r => r.s).join("")).join("\n"); };
    ed.addEventListener("input", () => { sync(); changed(); if(!ed.dataset.counted){ ed.dataset.counted = 1; renderNav(); } rtState(bar); });
    ed.addEventListener("blur", () => { ed.dataset.counted = ""; renderNav(); });
    ed.addEventListener("keyup", () => rtState(bar)); ed.addEventListener("mouseup", () => rtState(bar));
    bar.addEventListener("pointerdown", e => { if(e.target.closest("button")) e.preventDefault(); });   // the answer keeps the cursor and the selection
    bar.addEventListener("mousedown", e => { if(e.target.closest("button")) e.preventDefault(); });
    bar.addEventListener("click", e => { const k = e.target.closest("[data-rt]"); if(!k || !ST || ST.endedAt) return; rtDo(ed, k.dataset.rt); rtState(bar); });
    d.appendChild(bar); d.appendChild(ed);
  }else if(b.t === "math"){
    const k = document.createElement("span"); k.className = "kind"; k.textContent = "maths"; d.appendChild(k);
    const mf = document.createElement("math-field");
    mf.setAttribute("math-virtual-keyboard-policy", "manual");
    mf.setAttribute("aria-label", "Maths answer");
    d.appendChild(mf);
    customElements.whenDefined("math-field").then(() => {
      mf.value = b.v || "";
      try{ mf.smartFence = true; mf.menuItems = []; mf.inlineShortcutTimeout = 0; }catch(_){}
    });
    mf.addEventListener("input", () => { b.v = mf.value; changed(); });
    mf.addEventListener("focusin", () => { if(ST.prefs.mathKb && window.mathVirtualKeyboard) mathVirtualKeyboard.show({ animate: true }); });
    mf.addEventListener("focusout", () => {
      if(b.v !== mf.value){ b.v = mf.value; changed(); } renderNav();
      // left the maths box for something else (not another maths box, not the keyboard): close the keyboard
      setTimeout(() => { const a = document.activeElement; if(!(a && a.tagName === "MATH-FIELD") && window.mathVirtualKeyboard) try{ mathVirtualKeyboard.hide(); }catch(_){} }, 200);
    });
  }else if(b.t === "draw"){
    const k = document.createElement("span"); k.className = "kind"; k.textContent = "drawing — click to draw"; d.appendChild(k);
    const img = document.createElement("img"); img.className = "drawn"; img.alt = "Your drawing (click to change it)";
    if(!b.png) img.dataset.bg = JSON.stringify(padBg(b));
    img.src = b.png || padPreview(b); img.onclick = () => openPad(aid, b);
    d.appendChild(img);
  }
  if(!(areaBlocks(aid, true).length === 1 && b.t === "text")) d.appendChild(rm);
  return d;
}

/* ---- the formatted answer box ---- */
const rtEsc = t => String(t).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
function rtHTML(b){
  const P = b.r || String(b.v || "").split("\n").map(s => s ? [{ s }] : []);
  return P.map(p => "<div>" + (p.length ? p.map(r => { let h = rtEsc(r.s); if(r.u) h = "<u>" + h + "</u>"; if(r.i) h = "<i>" + h + "</i>"; if(r.b) h = "<b>" + h + "</b>"; return h; }).join("") : "<br>") + "</div>").join("") || "<div><br></div>";
}
// the box's content → paragraphs of runs (whatever tags the browser used for bold/italic/underline and for new lines)
function rtRuns(root){
  const out = [[]]; let need = false;
  const isBlock = n => /^(DIV|P|LI|UL|OL|BLOCKQUOTE|H[1-6])$/.test(n.nodeName);
  const fmt = n => { const f = { b: false, i: false, u: false };
    for(let e = n.parentElement; e && e !== root; e = e.parentElement){ const t = e.tagName, st = e.style;
      if(t === "B" || t === "STRONG") f.b = true; if(t === "I" || t === "EM") f.i = true; if(t === "U") f.u = true;
      if(st){ if(st.fontWeight === "bold" || +st.fontWeight >= 600) f.b = true; if(st.fontStyle === "italic") f.i = true; if(/underline/.test(st.textDecoration || st.textDecorationLine || "")) f.u = true; } }
    return f; };
  const add = n => { const s = n.data.replace(/\u00a0/g, " ").replace(/\u200b/g, ""); if(!s) return; const f = fmt(n), P = out[out.length - 1], L = P[P.length - 1];
    if(L && L.b === f.b && L.i === f.i && L.u === f.u) L.s += s; else P.push(Object.assign({ s }, f)); };
  const walk = n => { for(const c of n.childNodes){
    if(c.nodeType === 3){ if(need){ out.push([]); need = false; } add(c); }
    else if(c.nodeName === "BR"){ if(need){ out.push([]); need = false; } const last = c === c.parentNode.lastChild && (c.parentNode === root || isBlock(c.parentNode)); if(!last) out.push([]); }
    else if(isBlock(c)){ if(out[out.length - 1].length || need) out.push([]); need = false; walk(c); need = true; }
    else if(c.nodeType === 1) walk(c);
  } };
  walk(root);
  while(out.length > 1 && !out[out.length - 1].length) out.pop();
  return out.map(p => p.map(r => { const o = { s: r.s }; if(r.b) o.b = 1; if(r.i) o.i = 1; if(r.u) o.u = 1; return o; }));
}
let rtLast = null, rtRange = null;   // the box being written in, and its selection (the toolbar buttons never take the focus)
document.addEventListener("selectionchange", () => { const s = getSelection(); if(!s || !s.rangeCount) return; const a = s.anchorNode && (s.anchorNode.nodeType === 1 ? s.anchorNode : s.anchorNode.parentElement); const ed = a && a.closest && a.closest(".rt"); if(ed){ rtLast = ed; rtRange = s.getRangeAt(0).cloneRange(); } });
function rtFocus(ed){ ed.focus(); if(rtLast === ed && rtRange){ const s = getSelection(); s.removeAllRanges(); s.addRange(rtRange); } }
function rtDo(ed, cmd){
  rtFocus(ed);
  if(cmd === "copy" || cmd === "cut"){
    const t = getSelection().toString(); if(!t.trim()) return toast("Select some words in your answer first.");
    CLIP.text = t; CLIP.from = "answer"; if(cmd === "cut") document.execCommand("delete");
    ST.clipN = (ST.clipN || 0) + 1; if(ST.clipN === 1) logEv("used cut, copy and paste");
    toast((cmd === "cut" ? "✂ Cut" : "⧉ Copied") + ": “" + t.slice(0, 50) + (t.length > 50 ? "…" : "") + "”. Click where it should go, then 📋 Paste.", 3500); try{ clipUI(); }catch(_){} return;
  }
  if(cmd === "paste"){ if(!CLIP.text) return toast("Cut or copy some words in this test first."); document.execCommand("insertText", false, CLIP.text); return; }
  try{ document.execCommand("styleWithCSS", false, false); }catch(_){}
  document.execCommand(cmd);
}
function rtState(bar){ ["bold", "italic", "underline"].forEach(c => { const b = bar.querySelector(`[data-rt="${c}"]`); let on = false; try{ on = document.queryCommandState(c); }catch(_){} if(b){ b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); } }); }

/* ✕ Close keyboard: a button on the top edge of the maths keyboard, whatever tab is showing */
function kbCloseButton(){
  const K = window.mathVirtualKeyboard; if(!K || document.getElementById("kbClose")) return;
  const b = document.createElement("button"); b.id = "kbClose"; b.type = "button"; b.textContent = "✕ Close keyboard"; b.title = "Close the maths keyboard";
  b.style.cssText = "position:fixed;right:14px;z-index:2147482000;display:none;font:600 13px system-ui,sans-serif;padding:6px 12px;border-radius:9px 9px 0 0;border:1px solid #c9c2b3;border-bottom:0;background:#fff;color:#2a2620;cursor:pointer;box-shadow:0 -2px 8px rgba(0,0,0,.12)";
  b.addEventListener("pointerdown", e => e.preventDefault());       // keep the maths box focused
  b.addEventListener("click", () => { try{ K.hide(); }catch(_){} });
  document.body.appendChild(b);
  const place = () => {
    const h = K.visible ? (K.boundingRect && K.boundingRect.height) || 0 : 0;
    b.style.display = h > 0 ? "block" : "none"; b.style.bottom = h + "px";
    document.body.style.setProperty("--kbh", h + "px");
  };
  K.addEventListener("geometrychange", place); K.addEventListener("virtual-keyboard-toggle", place);
  setInterval(place, 700);           // the keyboard sometimes changes without telling anyone
}

/* ---- the maths keyboard: BEE's own tabs, with the things students reach for most ---- */
function setupMathKeyboard(){
  if(!window.mathVirtualKeyboard) return;
  const K = (latex, insert, extra) => Object.assign({ latex, insert: insert || latex }, extra || {});
  const NAV = ["[left]", "[right]", "[backspace]", { label: "↵", command: ["performWithFeedback", "commit"], class: "action" }, "[hide-keyboard]"];
  const SEP = { class: "separator w5" };
  const frac = K("\\frac{\\square}{\\square}", "\\frac{#@}{#?}", { class: "small", width: 1.5, aside: "fraction" });
  const layouts = [
    { label: "123", tooltip: "Numbers", rows: [
      ["7", "8", "9", "\\div", SEP, frac, K("\\square\\frac{\\square}{\\square}", "#?\\frac{#?}{#?}", { class: "small", aside: "mixed" }), K("\\square^2", "#@^{2}"), K("\\square^{\\square}", "#@^{#?}"), K("\\sqrt{\\square}", "\\sqrt{#0}"), K("\\sqrt[\\square]{\\square}", "\\sqrt[#?]{#0}")],
      ["4", "5", "6", "\\times", SEP, "(", ")", "\\%", "\\pm", "\\pi", K("0.\\overline{3}", "\\overline{#0}", { aside: "recurring" })],
      ["1", "2", "3", "-", SEP, "<", ">", "\\le", "\\ge", "\\ne", "\\approx"],
      ["0", ".", ",", "+", SEP, "=", ...NAV]
    ] },
    { label: "x y", tooltip: "Algebra", rows: [
      ["x", "y", "z", "a", "b", "c", "n", K("\\square_{\\square}", "#@_{#?}", { aside: "small below" }), K("|\\square|", "\\left|#0\\right|")],
      ["(", ")", "[", "]", "\\{", "\\}", K("f(x)", "f(#0)"), "\\infty", "\\propto"],
      ["\\Rightarrow", "\\Leftrightarrow", "\\therefore", "\\because", "\\equiv", ":", "\\ldots", "\\cdot", "!"],
      ["=", "<", ">", "\\le", "\\ge", ...NAV]
    ] },
    { label: "△ °", tooltip: "Geometry and units", rows: [
      ["^{\\circ}", "\\angle", "\\triangle", "\\parallel", "\\perp", "\\cong", "\\sim", "\\theta", "\\alpha", "\\beta"],
      [K("\\overline{AB}", "\\overline{#0}"), K("\\overrightarrow{AB}", "\\overrightarrow{#0}"), K("\\overset{\\frown}{AB}", "\\overset{\\frown}{#0}"), "\\pi", "r", "h", "A", "B", "C"],
      [K("\\mathrm{mm}"), K("\\mathrm{cm}"), K("\\mathrm{m}"), K("\\mathrm{km}"), K("\\mathrm{cm}^2"), K("\\mathrm{m}^2"), K("\\mathrm{cm}^3"), K("\\mathrm{m/s}"), K("\\mathrm{kg}"), K("^{\\circ}\\mathrm{C}")],
      [K("\\mathrm{g}"), K("\\mathrm{L}"), K("\\mathrm{mL}"), K("\\mathrm{s}"), K("\\mathrm{h}"), ...NAV]
    ] },
    { label: "f(x)", tooltip: "Functions", rows: [
      [K("\\sin"), K("\\cos"), K("\\tan"), K("\\sin^{-1}"), K("\\cos^{-1}"), K("\\tan^{-1}"), K("\\log"), K("\\ln"), K("e^{\\square}", "e^{#0}")],
      [K("\\log_{\\square}", "\\log_{#?}"), K("\\lim_{x\\to\\square}", "\\lim_{x\\to#?}"), K("\\frac{d}{dx}", "\\frac{d}{dx}"), K("\\frac{dy}{dx}"), K("\\int", "\\int"), K("\\int_{\\square}^{\\square}", "\\int_{#?}^{#?}"), K("\\sum_{\\square}^{\\square}", "\\sum_{#?}^{#?}"), K("f'(x)"), K("f^{-1}(x)")],
      ["(", ")", "x", "y", "\\pi", "e", "\\infty", "\\to", "\\mapsto"],
      ["=", ...NAV]
    ] },
    { label: "Σ ∈", tooltip: "Statistics and sets", rows: [
      [K("\\bar{x}", "\\bar{#0}"), "\\sum", "\\sigma", "\\mu", K("P(A)", "P(#0)"), K("P(A|B)", "P(#?|#?)"), K("n!", "#@!"), K("\\binom{n}{r}", "\\binom{#?}{#?}"), K("{}^nC_r", "{}^{#?}C_{#?}")],
      ["\\in", "\\notin", "\\subset", "\\subseteq", "\\cup", "\\cap", "\\emptyset", K("A'", "#@'"), "\\setminus"],
      ["\\N", "\\Z", "\\Q", "\\R", "\\{", "\\}", "|", ":", "\\varnothing"],
      ["=", ...NAV]
    ] },
    { label: "H₂O", tooltip: "Chemistry", rows: [
      [K("\\square_{\\square}", "#@_{#?}", { aside: "subscript" }), K("\\square^{\\square}", "#@^{#?}", { aside: "charge" }), "\\rightarrow", "\\rightleftharpoons", "\\uparrow", "\\downarrow", "\\Delta", "+", "-"],
      [K("\\mathrm{(s)}"), K("\\mathrm{(l)}"), K("\\mathrm{(g)}"), K("\\mathrm{(aq)}"), K("\\mathrm{H}"), K("\\mathrm{O}"), K("\\mathrm{C}"), K("\\mathrm{N}"), K("\\mathrm{Na}")],
      [K("\\mathrm{Cl}"), K("\\mathrm{Ca}"), K("\\mathrm{Mg}"), K("\\mathrm{Fe}"), K("\\mathrm{Cu}"), K("\\mathrm{S}"), K("\\mathrm{K}"), K("e^-"), "\\cdot"],
      ["2", "3", "4", ...NAV]
    ] },
    "alphabetic", "greek"
  ];
  kbCloseButton();
  try{ mathVirtualKeyboard.layouts = layouts; }catch(e){ console.warn("keyboard layouts", e); mathVirtualKeyboard.layouts = ["numeric", "symbols", "alphabetic", "greek"]; }
  mathVirtualKeyboard.addEventListener("geometrychange", () => {
    const h = mathVirtualKeyboard.boundingRect.height || 0;
    document.body.style.setProperty("--keyboard-height", h + "px");
    document.body.classList.toggle("kb-up", h > 0);
    document.body.style.paddingBottom = h ? h + 20 + "px" : "";
  });
}
