/* ✂ cut, copy and paste — inside the test only.
   BEE keeps its own clipboard: nothing comes in from the computer's clipboard and nothing goes out, so prepared text
   can't be pasted in and the paper can't be copied out. Ctrl/Cmd+C and Ctrl/Cmd+V still lock the test: students use these buttons.
   Words can be copied from an answer, or from the question paper (to quote a passage in a literature answer). */
const CLIP = { text: "", from: "" };
let clipField = null, clipSel = [0, 0], paperSel = { text: "", t: 0 };
const clipOn = () => !!(EXAM && EXAM.clip) && !READ_ONLY();
const isField = el => el && (el.tagName === "TEXTAREA" || (el.tagName === "INPUT" && /^(text|search|)$/.test(el.type || ""))) && el.closest("#paper, .txtbox") && !el.readOnly;
function clipUI(){
  const on = clipOn(); ["#bCut", "#bCopy", "#bPaste"].forEach(s => $(s).classList.toggle("hidden", !on));
  $("#bPaste").disabled = !CLIP.text; $("#bPaste").title = CLIP.text ? "Paste: “" + CLIP.text.slice(0, 40) + (CLIP.text.length > 40 ? "…" : "") + "”" : "Paste (copy or cut some words first)";
}
// remember where the student is writing, and what they selected on the paper (the highlighter may clear it right after)
document.addEventListener("selectionchange", () => {
  const a = document.activeElement;
  if(isField(a)){ clipField = a; clipSel = [a.selectionStart, a.selectionEnd]; return; }
  const s = getSelection(); if(s && !s.isCollapsed && s.rangeCount && s.getRangeAt(0).commonAncestorContainer.parentElement && (s.anchorNode.parentElement || s.anchorNode).closest && (s.anchorNode.nodeType === 1 ? s.anchorNode : s.anchorNode.parentElement).closest("#paper")) paperSel = { text: s.toString(), t: Date.now() };
});
// the buttons never take the focus away from the answer being written (so the selection and the cursor stay)
["#bCut", "#bCopy", "#bPaste"].forEach(s => ["mousedown", "pointerdown"].forEach(ev => $(s).addEventListener(ev, e => e.preventDefault())));
function fieldNow(){ const a = document.activeElement; if(isField(a)) return [a, a.selectionStart, a.selectionEnd]; if(clipField && document.contains(clipField)) return [clipField, clipSel[0], clipSel[1]]; return [null, 0, 0]; }
const tidy = t => String(t).replace(/ /g, " ").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
function clipTake(cut){
  if(!ST || ST.endedAt) return;
  if(typeof rtLast !== "undefined" && rtLast && document.contains(rtLast) && rtRange && !rtRange.collapsed && (!document.activeElement || !isField(document.activeElement))){ rtDo(rtLast, cut ? "cut" : "copy"); return; }
  const [f, s, e] = fieldNow();
  if(f && e > s){
    CLIP.text = f.value.slice(s, e); CLIP.from = "answer";
    if(cut){ f.focus(); f.setRangeText("", s, e, "end"); f.dispatchEvent(new Event("input", { bubbles: true })); }
    else f.focus();
  } else if(!cut){
    const sel = getSelection(), live = sel && !sel.isCollapsed && (sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement).closest("#paper") ? sel.toString() : "";
    const t = live || (Date.now() - paperSel.t < 20000 ? paperSel.text : "");
    if(!tidy(t)) return toast("Select some words first: in your answer, or in the question.");
    CLIP.text = tidy(t); CLIP.from = "paper";
  } else return toast(f ? "Select some words in your answer first." : "Click in your answer and select some words first.");
  ST.clipN = (ST.clipN || 0) + 1; if(ST.clipN === 1) logEv("used cut, copy and paste");
  toast((cut ? "✂ Cut" : "⧉ Copied") + ": “" + CLIP.text.slice(0, 50) + (CLIP.text.length > 50 ? "…" : "") + "”. Click where it should go, then 📋 Paste.", 3500); clipUI();
}
function clipPaste(){
  if(!ST || ST.endedAt || !CLIP.text) return;
  if(typeof rtLast !== "undefined" && rtLast && document.contains(rtLast) && (!document.activeElement || !isField(document.activeElement))){ rtDo(rtLast, "paste"); return; }
  const [f, s, e] = fieldNow();
  if(!f) return toast("Click in your answer where the words should go, then 📋 Paste.");
  f.focus(); f.setRangeText(CLIP.text, s, e, "end"); f.dispatchEvent(new Event("input", { bubbles: true }));
  clipField = f; clipSel = [f.selectionStart, f.selectionEnd];
}
$("#bCut").onclick = () => clipTake(true);
$("#bCopy").onclick = () => clipTake(false);
$("#bPaste").onclick = clipPaste;
