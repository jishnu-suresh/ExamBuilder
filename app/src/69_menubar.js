/* ---------------- 🧭 menu bar (File · Edit · Insert · Print · Students · View · Help), the toolbar under it,
   and keyboard shortcuts. Every command calls what BEE's own buttons already do, so nothing works differently. ---------------- */
const IS_MAC = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || "");
const dlClick = k => { const b = document.querySelector(`#dlMenu [data-dl="${k}"]`); if(b) b.click(); };
const showPanel = (id, tab) => { setFold(id, false, true); if(tab) setTab(tab); const p = document.getElementById(id); if(p) p.scrollIntoView({ behavior: "smooth", block: "start" }); };
const pvOff = () => $("main.grid").classList.contains("pv-off");
// one table: what each command does, and its shortcut ("ca+q" = Ctrl+Alt+Q, ⌃⌥Q on a Mac; "mod+o" = Ctrl+O, ⌘O on a Mac)
const CMDS = {
  new:        { key: "ca+n" },                                  // the File menu items are BEE's own buttons (#btnNew…): only their shortcuts here
  open:       { key: "mod+o", run: () => $("#btnOpen").click() },
  save:       { key: "mod+s", shown: true },                    // ⌘S is BEE's own (saves to the open file, or asks)
  undo:       { key: "mod+z", shown: true, run: () => undo() },
  redo:       { key: IS_MAC ? "mod+shift+z" : "mod+y", shown: true, run: () => redo() },
  find:       { key: "mod+h", shown: true, run: () => openFind() },
  arrange:    { run: () => openArrange() },
  details:    { run: () => showPanel("detPanel") },
  clearall:   { run: () => $("#clearAll").click() },
  addq:       { key: "ca+q", run: () => $("#addQ").click() },
  addmcq:     { key: "ca+m", run: () => $("#addMCQ").click() },
  adds:       { key: "ca+p", run: () => $("#addS").click() },
  addn:       { key: "ca+t", run: () => $("#addN").click() },
  addsub:     { key: "ca+h", run: () => $("#addSub").click() },
  addbrk:     { key: "ca+enter", run: () => $("#addBreak").click() },
  paste:      { key: "ca+v", run: () => $("#tilePaste").click() },
  library:    { key: "ca+l", run: () => { if(!$("#tileLib").classList.contains("hidden")) $("#tileLib").click(); } },
  photos:     { key: "ca+i", run: () => $("#tilePhoto").click() },
  txt:        { run: () => $("#tileFile").click() },
  eq:         { key: "ca+x", run: () => openEq(null) },
  graph:      { key: "ca+g", run: () => openGraph(null) },
  "prompt-gen": { run: () => { const b = document.querySelector('#qPrompts .open-prompt[data-p="gen"]'); if(b) b.click(); } },
  "prompt-ixl": { run: () => { const b = document.querySelector('#qPrompts .open-prompt[data-p="ixl"]'); if(b) b.click(); } },
  "dl-full":  { key: "mod+p", run: () => dlClick("full") },
  "dl-questions": { run: () => dlClick("questions") }, "dl-cover": { run: () => dlClick("cover") }, "dl-rubric": { run: () => dlClick("rubric") },
  "dl-large": { run: () => dlClick("large") }, "dl-dys": { run: () => dlClick("dys") },
  "dl-key":   { run: () => dlClick("key") }, "dl-versions": { run: () => dlClick("versions") },
  "dl-student": { key: "ca+c", run: () => dlClick("student") },
  "dl-answers": { key: "ca+r", run: () => dlClick("answers") },
  look:       { run: () => showPanel("detPanel", "look") },
  printset:   { run: () => showPanel("detPanel", "print") },
  rubric:     { run: () => { $("#rbOn").click(); if($("#rbOn").checked) showPanel("rbPanel"); } },
  keyview:    { key: "ca+k", run: () => { $("#pvKey").click(); } },
  preview:    { key: "ca+d", run: () => (pvOff() ? $("#pvShow") : $("#pvHide")).click() },
  zoomin:     { run: () => $("#zoomIn").click() }, zoomout: { run: () => $("#zoomOut").click() },
  foldall:    { run: () => { setFold("detPanel", true, true); setFold("rbPanel", true, true); } },
  unfoldall:  { run: () => { setFold("detPanel", false, true); setFold("rbPanel", false, true); } },
  mode:       { key: "ca+o", run: () => $("#btnMode").click() },
  formathelp: { run: () => $("#formatHelp").click() },
  shortcuts:  { key: "ca+/", run: () => showShortcuts() },
  tour:       { run: () => startTour() },
  news:       { run: () => showNews() }
};
const NAMES = { new: "New exam", open: "Open a saved exam", save: "Save", undo: "Undo", redo: "Redo", find: "Find & replace", addq: "Add a question", addmcq: "Add a multiple-choice question",
  adds: "Add a part", addn: "Add text / a passage", addsub: "Add a sub-heading", addbrk: "Add a page break", paste: "Paste from AI", library: "From library", photos: "Add photos",
  eq: "Equation", graph: "Graph", "dl-full": "Download the full exam (PDF)", "dl-student": "Computer version", "dl-answers": "Student answers", keyview: "Answer key in the preview",
  preview: "Show / hide the preview", mode: "Basic / All options", shortcuts: "This list of shortcuts" };
// "ca+q" → "⌃⌥Q" on a Mac, "Ctrl+Alt+Q" elsewhere
function keyLabel(k){
  const p = k.split("+"), last = p.pop(), L = last === "enter" ? (IS_MAC ? "↩" : "Enter") : last.toUpperCase();
  if(IS_MAC) return p.map(x => ({ ca: "⌃⌥", mod: "⌘", shift: "⇧" })[x]).sort((a, b) => (a === "⇧" ? -1 : 1) - (b === "⇧" ? -1 : 1)).join("") + L;
  return p.map(x => ({ ca: "Ctrl+Alt", mod: "Ctrl", shift: "Shift" })[x]).join("+") + "+" + L;
}
// show each shortcut on the right of its menu item
document.querySelectorAll("#menuBar [data-cmd], #menuBar [data-key]").forEach(b => {
  const c = CMDS[b.dataset.cmd || b.dataset.key]; if(!c || !c.key) return;
  const k = document.createElement("kbd"); k.className = "mb-kbd"; k.textContent = keyLabel(c.key); b.appendChild(k);
});
// toolbar tooltips carry the shortcut too
document.querySelectorAll("#toolBar [data-cmd]").forEach(b => { const c = CMDS[b.dataset.cmd]; if(c && c.key) b.title += " (" + keyLabel(c.key) + ")"; });
$("#btnUndo").title = "Undo (" + keyLabel("mod+z") + ")"; $("#btnRedo").title = "Redo (" + keyLabel(IS_MAC ? "mod+shift+z" : "mod+y") + ")";
document.querySelectorAll('#toolBar [data-tbfmt]').forEach(b => { b.title = b.getAttribute("aria-label") + " (" + keyLabel("mod+" + b.dataset.tbfmt) + ")"; });
$("#tilePaste").title = "From AI: paste questions from ChatGPT, Claude, Gemini… (" + keyLabel("ca+v") + ")"; $("#tilePhoto").title += " (" + keyLabel("ca+i") + ")"; $("#tileLib").title += " (" + keyLabel("ca+l") + ")";

function runCmd(name){ const c = CMDS[name]; if(c && c.run) c.run(); }
document.addEventListener("click", e => {
  const b = e.target.closest("#menuBar [data-cmd], #toolBar [data-cmd]"); if(!b) return;
  const d = b.closest("details"); if(d) d.open = false;
  runCmd(b.dataset.cmd); syncBars();
});
// menus: one open at a time; while one is open, pointing at another opens that one (like a desktop menu bar)
const MENUS = [...document.querySelectorAll("#menuBar details.mb")];
MENUS.forEach(d => {
  d.addEventListener("toggle", () => { if(d.open){ MENUS.forEach(o => { if(o !== d) o.open = false; }); syncBars(); } });
  d.querySelector("summary").addEventListener("pointerenter", e => { if(e.pointerType === "mouse" && MENUS.some(o => o.open && o !== d)) d.open = true; });
});
document.addEventListener("keydown", e => { if(e.key === "Escape") MENUS.forEach(d => { if(d.open){ d.open = false; d.querySelector("summary").focus(); } }); });
// what the menus and the toolbar show depends on the moment: the library, the install button, the key preview, undo
function syncBars(){
  const lib = !$("#tileLib").classList.contains("hidden");
  document.querySelectorAll("#menuBar .lib-only, #toolBar .lib-only").forEach(x => x.classList.toggle("hidden", !lib));
  const pv = document.querySelector('#toolBar [data-cmd="preview"]'); if(pv) pv.classList.toggle("on", !pvOff());
  const u = document.querySelector('#menuBar [data-cmd="undo"]'), r = document.querySelector('#menuBar [data-cmd="redo"]');
  if(u) u.disabled = $("#btnUndo").disabled; if(r) r.disabled = $("#btnRedo").disabled;
}
$("#pvKey").addEventListener("change", syncBars);
setTimeout(syncBars, 0); setTimeout(syncBars, 1500);
// the toolbar never takes the cursor away from the text being written (so B / I / U work on the selected words)
$("#toolBar").addEventListener("mousedown", e => { if(e.target.closest("[data-tbfmt], [data-cmd]")) e.preventDefault(); });
// B / I / U: the same as the buttons on the card being written in
$("#toolBar").addEventListener("click", e => {
  const b = e.target.closest("[data-tbfmt]"); if(!b) return;
  // the card with the cursor in it; else the last one written in
  const ae = document.activeElement, here = ae && ae.closest && ae.closest("#list .card");
  const id = here ? here.dataset.id : (typeof lastTA !== "undefined" && lastTA && lastTA.id) || lastEdited;
  const f = id && document.querySelector(`.card[data-id="${id}"] .fmtbar [data-fmt="${b.dataset.tbfmt}"]`);
  if(f) f.click(); else toast("Click in a question first, then choose " + b.getAttribute("aria-label") + ".");
});

/* ⌨️ shortcuts: Ctrl+Alt+letter (⌃⌥ on a Mac) for BEE's own commands; ⌘/Ctrl + O and P like other apps */
document.addEventListener("keydown", e => {
  if(e.repeat || document.querySelector(".modal.open")) return;
  let mod;
  if(e.ctrlKey && e.altKey && !e.metaKey) mod = "ca";
  else if((IS_MAC ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey) && !e.altKey && !e.shiftKey) mod = "mod";
  else return;
  // the letter: a Mac's Option key changes e.key (⌥Q = œ), so the key's place is used there; elsewhere Ctrl+Alt is also
  // AltGr (€, @ …): a typed character that isn't the letter itself is left alone
  let k = e.key === "Enter" ? "enter" : e.key === "/" || e.code === "Slash" ? "/" : "";
  if(!k){
    const byCode = /^Key[A-Z]$/.test(e.code) ? e.code.slice(3).toLowerCase() : "";
    if(/^[a-z]$/i.test(e.key)) k = e.key.toLowerCase();
    else if(IS_MAC || mod === "mod") k = byCode;
    else return;
  }
  const name = Object.keys(CMDS).find(n => CMDS[n].key === mod + "+" + k && !CMDS[n].shown);
  if(!name) return;
  e.preventDefault(); e.stopPropagation();
  if(name === "new") $("#btnNew").click(); else runCmd(name);
  syncBars();
}, true);
function showShortcuts(){
  let m = document.getElementById("kbdModal");
  if(!m){
    m = document.createElement("div"); m.className = "modal"; m.id = "kbdModal";
    const rows = Object.keys(NAMES).filter(n => CMDS[n] && CMDS[n].key).map(n => `<tr><td>${esc(NAMES[n])}</td><td><kbd>${esc(keyLabel(CMDS[n].key))}</kbd></td></tr>`).join("");
    m.innerHTML = `<div class="box" style="max-width:460px"><h3 style="margin:0 0 8px">⌨️ Keyboard shortcuts</h3><table class="kbd-table">${rows}</table>
      <p class="hint" style="margin:10px 0 0">Bold, italic and underline: ${IS_MAC ? "⌘B, ⌘I, ⌘U" : "Ctrl+B, Ctrl+I, Ctrl+U"} in any question.</p>
      <div class="actions" style="justify-content:flex-end"><button class="btn primary" type="button" data-kclose>Done</button></div></div>`;
    document.body.appendChild(m);
    m.addEventListener("click", e => { if(e.target === m || e.target.closest("[data-kclose]")) m.classList.remove("open"); });
    document.addEventListener("keydown", e => { if(e.key === "Escape") m.classList.remove("open"); });
  }
  m.classList.add("open");
}

/* 💬 quick tooltips: point at a toolbar or card button and, almost at once, a small label says what it does and its
   shortcut ("Add a question  ⌃⌥Q"). The browser's own slow tooltip is turned off for these buttons. */
const TIP = document.createElement("div"); TIP.className = "qtip"; TIP.setAttribute("role", "tooltip"); document.body.appendChild(TIP);
let tipT = null, tipEl = null;
const TIP_SEL = "#toolBar .tb-btn, #toolBar summary, .card .tools .btn, .card .tools .retypebox, .card .row.hdr .btn.sm, .card .row.hdr .ins-wrap > .btn, #btnMode, #saveChip, .ins-gap-plus";
function tipText(el){
  if(el.title){ el.dataset.tip = el.title; el.removeAttribute("title"); }
  return el.dataset.tip || el.getAttribute("aria-label") || "";
}
function showTip(el){
  const t = tipText(el); if(!t) return;
  const m = t.match(/^(.*?)\s*\(((?:Ctrl|⌘|⌃|⇧)[^)]*)\)\s*$/);          // "Undo (Ctrl/⌘ + Z)" → name + shortcut
  TIP.innerHTML = m ? `${esc(m[1])}<kbd>${esc(m[2])}</kbd>` : esc(t);
  TIP.classList.add("on");
  const r = el.getBoundingClientRect(), w = TIP.offsetWidth, h = TIP.offsetHeight;
  let y = r.bottom + 7; if(y + h > innerHeight - 4) y = r.top - h - 7;
  TIP.style.left = Math.max(6, Math.min(innerWidth - w - 6, r.left + r.width / 2 - w / 2)) + "px"; TIP.style.top = y + "px";
}
function hideTip(){ clearTimeout(tipT); TIP.classList.remove("on"); tipEl = null; }
document.addEventListener("mouseover", e => {
  const el = e.target.closest && e.target.closest(TIP_SEL);
  if(el === tipEl) return; hideTip(); if(!el) return;
  tipEl = el; tipText(el); tipT = setTimeout(() => { if(tipEl === el && !el.closest("details[open]")) showTip(el); }, 280);
});
["mousedown", "scroll", "keydown"].forEach(ev => addEventListener(ev, hideTip, true));
