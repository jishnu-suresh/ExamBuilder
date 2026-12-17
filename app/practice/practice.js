/* 🐝 BEE practice add-on — only in the practice page (take-a-test/practice/), never in a real exam.
   Added after the student player's own script by build/practice.py. It:
   · shows PRACTICE everywhere (a pill, the start, lock and end screens, a faint mark behind the paper)
   · shows both practice codes (start ABCD-EFGH, teacher A1B2-C3D4-E5)
   · at the end gives the student a PDF of their answers with PRACTICE – NOT AN EXAM across every page,
     instead of a sealed .bee-answers file (there is no teacher to send it to). */
(function(){
  const START = "ABCD-EFGH", TEACH = "A1B2-C3D4-E5";
  const pill = document.createElement("div"); pill.className = "pr-pill"; pill.textContent = "PRACTICE · not a real test";
  document.body.appendChild(pill); document.body.classList.add("practice");
  const codes = `<div class="pr-codes"><b>Practice codes</b><span>Start code <code>${START}</code></span><span>Teacher code <code>${TEACH}</code></span>
    <small>In a real test, your teacher types the start code, and only your teacher knows the teacher code.</small></div>`;
  const badge = () => `<div class="pr-badge">PRACTICE</div>`;
  const put = (sel, html, where) => { const el = document.querySelector(sel); if(el) el.insertAdjacentHTML(where || "afterbegin", html); };
  put("#scrStart .box", badge()); put("#stSub", codes, "afterend");
  const rules = document.querySelectorAll("#stRules li");
  if(rules[2]) rules[2].innerHTML = "When you have finished, press <b>End the test</b>. In a real test only your teacher can end it early; here you type the practice teacher code. You get a <b>PDF of your answers</b>, just for you.";
  put("#mEnd .end-teacher", `<p class="pr-lockhint" style="flex-basis:100%;margin:0">Practice: type the teacher code <code>${TEACH}</code> to end it.</p>`, "afterbegin");
  put("#scrLock .box", badge());
  const lab = document.querySelector('#scrLock label[for="lkCode"]');
  if(lab) lab.insertAdjacentHTML("beforebegin", `<p class="pr-lockhint">Practice: type the teacher code <code>${TEACH}</code> to carry on.</p>`);
  put("#scrEnded .box", badge());

  // ---------- the PDF of the answers: the questions as the student saw them (bold, italics, maths as pictures,
  // tables with what they typed), then their answers in blue
  const CP1252 = "€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ";
  const clean = s => String(s || "").replace(/\p{Extended_Pictographic}️?/gu, "").normalize("NFKC").replace(/\r/g, "")
    .replace(/[−]/g, "-").replace(/[^\n\t\x20-\x7E\xA0-\xFF]/gu, ch => CP1252.includes(ch) ? ch : /\p{S}/u.test(ch) ? "" : "?");
  const tex = s => {
    let t = String(s || "");
    try{ if(window.MathLive && MathLive.convertLatexToAsciiMath) t = MathLive.convertLatexToAsciiMath(t); else throw 0; }
    catch(_){ for(let k = 0; k < 4; k++) t = t.replace(/\\[dt]?frac\{([^{}]*)\}\{([^{}]*)\}/g, "($1)/($2)");
      t = t.replace(/\\times/g, "×").replace(/\\div/g, "÷").replace(/\\sqrt\{([^{}]*)\}/g, "sqrt($1)").replace(/\\left|\\right/g, "").replace(/\\[a-zA-Z]+/g, m => m.slice(1)).replace(/[{}]/g, ""); }
    return t.replace(/\((\w+)\)\/\((\w+)\)/g, "$1/$2");
  };
  // maths on the page is an SVG: drawn into a picture for the PDF
  const svgPNG = (svg, wPx, hPx) => new Promise(res => {
    try{
      const c = svg.cloneNode(true); c.setAttribute("width", wPx); c.setAttribute("height", hPx); c.style.color = "#000"; c.setAttribute("color", "#000");
      const url = "data:image/svg+xml;base64," + btoa(unescape(encodeURIComponent(new XMLSerializer().serializeToString(c))));
      const im = new Image(); im.onload = () => { const k = 3, cv = document.createElement("canvas"); cv.width = Math.ceil(wPx * k); cv.height = Math.ceil(hPx * k);
        const x = cv.getContext("2d"); x.scale(k, k); x.drawImage(im, 0, 0, wPx, hPx); res(cv.toDataURL("image/png")); };
      im.onerror = () => res(null); im.src = url;
    }catch(_){ res(null); }
  });
  const SKIP = el => el.matches("button, .ico, .tools, .mk, .multi-hint, .drawon, [data-area], input[type=radio], input[type=checkbox]");
  async function tokens(root){
    const out = [], fpx = parseFloat(getComputedStyle(root).fontSize) || 16;
    const walk = async (n, st) => {
      if(n.nodeType === 3){ const t = n.nodeValue.replace(/\s+/g, " "); if(t) out.push({ t: "txt", s: t, st }); return; }
      if(n.nodeType !== 1 || SKIP(n)) return;
      const tag = n.tagName;
      if(n.classList.contains("math")){
        const svg = n.querySelector("svg"), r = n.getBoundingClientRect();
        const png = svg && r.width ? await svgPNG(svg, r.width, r.height) : null;
        out.push(png ? { t: "img", src: png, wpx: r.width, hpx: r.height, fpx } : { t: "txt", s: " " + (n.getAttribute("aria-label") || "") + " ", st }); return;
      }
      if(tag === "BR"){ out.push({ t: "br" }); return; }
      if(tag === "IMG"){ if(n.naturalWidth && /^data:image\/(png|jpe?g)/.test(n.src)) out.push({ t: "pic", src: n.src, w: n.naturalWidth, h: n.naturalHeight }); return; }
      if(tag === "TABLE"){
        out.push({ t: "br" });
        for(const tr of n.querySelectorAll("tr")){
          [...tr.children].forEach((td, k) => {
            if(k) out.push({ t: "txt", s: "  |  ", st: { c: [150, 150, 150] } });
            const inp = td.querySelector("input.cell-in");
            if(inp) out.push({ t: "txt", s: inp.value.trim() ? "[" + inp.value.trim() + "]" : "[   ]", st: { b: true, c: inp.value.trim() ? [20, 60, 140] : [150, 150, 150] } });
            else out.push({ t: "txt", s: td.innerText.replace(/\s+/g, " ").trim(), st: Object.assign({}, st, { b: tr.querySelector("th") ? true : st.b }) });
          });
          out.push({ t: "br" });
        }
        return;
      }
      const block = /^(DIV|P|LI|UL|OL|H\d|BLOCKQUOTE|SECTION)$/.test(tag);
      if(block) out.push({ t: "br" });
      const st2 = Object.assign({}, st, (tag === "B" || tag === "STRONG") && { b: true }, (tag === "I" || tag === "EM") && { i: true });
      for(const ch of n.childNodes) await walk(ch, st2);
      if(block) out.push({ t: "br" });
    };
    await walk(root, {});
    // no line break at the start or end (the question number and marks sit on the same line), and never two in a row
    while(out.length && out[0].t === "br") out.shift();
    while(out.length && out[out.length - 1].t === "br") out.pop();
    return out.filter((t, k) => !(t.t === "br" && out[k - 1] && out[k - 1].t === "br"));
  }
  async function answersPDF(){
    const { jsPDF } = window.jspdf, doc = new jsPDF({ unit: "mm", format: "a4" });
    const W = 210, H = 297, M = 16, TW = W - 2 * M; let y = M;
    const name = ST.name || "", took = Math.max(1, Math.round(((ST.endedAt || now()) - ST.startedAt) / 60000));
    const head = () => { doc.setFont("helvetica", "normal"); doc.setFontSize(8.5); doc.setTextColor(120);
      doc.text(clean("BEE practice test · not an exam · " + name), M, 9); doc.setTextColor(0); };
    const room = h => { if(y + h > H - M){ doc.addPage(); head(); y = M + 2; } };
    const font = (st, size) => { doc.setFont("helvetica", st.b && st.i ? "bolditalic" : st.b ? "bold" : st.i ? "italic" : "normal"); doc.setFontSize(size); };
    // lay out tokens in lines that wrap, with maths pictures in the line
    const flow = (toks, size, indent, base) => {
      const x0 = M + (indent || 0), maxW = TW - (indent || 0), lh = size * 0.45;
      let line = [], x = 0;
      const flush = force => {
        while(line.length && line[line.length - 1].sp) line.pop();
        if(!line.length){ if(force) y += lh * 0.5; return; }
        const hi = Math.max(lh, ...line.map(i => i.h ? i.h + 0.8 : 0)); room(hi);
        const bl = y + hi - lh * 0.28;
        for(const i of line){
          if(i.src){ try{ doc.addImage(i.src, "PNG", x0 + i.x, bl - i.h + i.d, i.w, i.h); }catch(_){} }
          else { font(i.st, size); doc.setTextColor(...(i.st.c || base || [0, 0, 0])); doc.text(i.s, x0 + i.x, bl); }
        }
        doc.setTextColor(0); y += hi; line = []; x = 0;
      };
      for(const t of toks){
        if(t.t === "br"){ flush(false); continue; }
        if(t.t === "pic"){ flush(false); const w = Math.min(maxW, 80, t.w * 0.2), h = w * t.h / t.w; room(h + 2); try{ doc.addImage(t.src, t.src.includes("png") ? "PNG" : "JPEG", x0, y + 1, w, h); }catch(_){} y += h + 3; continue; }
        if(t.t === "img"){
          const k = size / t.fpx * 0.3528 * 1.15, w = t.wpx * k, h = t.hpx * k;
          if(x + w > maxW && line.length) flush(false);
          line.push({ src: t.src, x, w, h, d: Math.min(h * 0.25, 1.2) }); x += w; continue;
        }
        const st = t.st || {}; font(st, size);
        for(const part of clean(t.s).split(/( +)/)){
          if(!part) continue;
          const sp = /^ +$/.test(part); if(sp && !line.length) continue;
          const w = doc.getTextWidth(sp ? " " : part);
          if(!sp && x + w > maxW && line.length){ flush(false); }
          if(sp && x + w > maxW) continue;
          line.push({ s: sp ? " " : part, st, x, sp }); x += w;
        }
      }
      flush(false);
    };
    const para = (text, size, style, color, indent) => flow([{ t: "txt", s: text, st: { b: style === "bold", i: style === "italic", c: color } }], size, indent);
    head();
    para(EXAM.title, 18, "bold"); y += 1;
    para(`${name}${ST.cls ? " · " + ST.cls : ""} · ${new Date(ST.startedAt).toLocaleDateString()} · ${took} minute${took === 1 ? "" : "s"}`, 10, "normal", [90, 90, 90]);
    para("This is a practice. Nobody marks it: it's yours to keep and to look back at.", 10, "italic", [90, 90, 90]); y += 4;
    const answerOf = (id, key) => {
      const A = ST.answers[id] || {}, bl = (A.areas || {})[key] || [], out = [];
      for(const b of bl){
        if(b.t === "text" && String(b.v || "").trim()) out.push({ text: b.v });
        else if(b.t === "math" && String(b.v || "").trim()) out.push({ text: tex(b.v) });
        else if(b.t === "draw" && b.png) out.push({ img: b.png, w: b.w, h: b.h });
      }
      return out;
    };
    const blue = [20, 60, 140], grey = [150, 150, 150];
    const showAns = list => {
      for(const a of list){
        if(a.text != null) para(a.text, 10.5, "normal", blue, 8);
        else { const w = Math.min(TW - 8, 110), h = a.w && a.h ? w * a.h / a.w : w * 0.66;
          room(h + 2); try{ doc.addImage(a.img, "PNG", M + 8, y + 1, w, h); doc.setDrawColor(200); doc.rect(M + 8, y + 1, w, h); }catch(_){}
          y += h + 3; }
      }
    };
    for(const it of PAPER.items){
      if(it.k === "sec"){ y += 3; room(12); para(it.plain, 13, "bold"); y += 1; continue; }
      if(it.k !== "q") continue;
      const q = document.getElementById("q-" + it.id); if(!q) continue;
      room(16); y += 2;
      const body = q.querySelector(".body > [data-u] > .rich");
      flow([{ t: "txt", s: (it.no ? it.no + ".  " : ""), st: { b: true } }, ...(body ? await tokens(body) : [{ t: "txt", s: it.plain, st: {} }]),
        ...(it.marks ? [{ t: "txt", s: `  [${it.marks}]`, st: { c: [110, 110, 110] } }] : [])], 10.5, 0);
      const A = ST.answers[it.id] || {};
      let any = false;
      if(it.mcq){
        const ch = new Set(A.choice || []); any = ch.size > 0;
        for(const o of it.opts){
          const lab = q.querySelector(`input[data-choice][value="${o.i}"]`), rich = lab && lab.closest(".opt").querySelector(".rich");
          const on = ch.has(o.i), st = { b: on, c: on ? blue : [110, 110, 110] };
          flow([{ t: "txt", s: (on ? "[x]  " : "[  ]  ") + o.L + ".  ", st }, ...(rich ? (await tokens(rich)).map(t => t.t === "txt" ? Object.assign({}, t, { st: Object.assign({}, t.st, st) }) : t) : [{ t: "txt", s: o.plain, st }])], 10.5, 8);
        }
      }
      if(Object.values(A.cells || {}).some(v => String(v || "").trim())) any = true;
      if(it.ans){ const l = answerOf(it.id, "main"); if(l.length){ any = true; y += 0.5; showAns(l); } }
      for(const sb of it.subs || []){
        const el = q.querySelector(`.sub[data-sk="${CSS.escape(sb.key)}"] .sl .rich`);
        y += 1; flow([{ t: "txt", s: sb.L + "  ", st: { b: true } }, ...(el ? await tokens(el) : [{ t: "txt", s: sb.plain, st: {} }]),
          ...(sb.marks ? [{ t: "txt", s: `  [${sb.marks}]`, st: { c: [110, 110, 110] } }] : [])], 10.5, 4);
        const l = answerOf(it.id, "s:" + sb.key);
        if(l.length) showAns(l); else para("(no answer)", 10.5, "italic", grey, 8);
      }
      if(!it.subs && !any) para("(no answer)", 10.5, "italic", grey, 8);
    }
    // PRACTICE – NOT AN EXAM, big and faint across every page (on top, so nothing hides it)
    const n = doc.getNumberOfPages();
    for(let p = 1; p <= n; p++){
      doc.setPage(p); doc.saveGraphicsState(); doc.setGState(new doc.GState({ opacity: 0.13 }));
      doc.setFont("helvetica", "bold"); doc.setTextColor(200, 30, 30);
      doc.setFontSize(96); doc.text("PRACTICE", W / 2 + 8, H / 2 + 10, { angle: 55, align: "center" });
      doc.setFontSize(40); doc.text("NOT AN EXAM", W / 2 + 40, H / 2 + 22, { angle: 55, align: "center" });
      doc.restoreGraphicsState(); doc.setTextColor(0);
      doc.setFont("helvetica", "normal"); doc.setFontSize(8.5); doc.setTextColor(120); doc.text(`${p} / ${n}`, W - M, H - 8, { align: "right" }); doc.setTextColor(0);
    }
    return doc.output("arraybuffer");
  }
  window.practiceAnswersPDF = answersPDF;

  // ---------- the end: the PDF instead of the sealed answers file
  endTest = async function(by){
    if(!ST || ST.endedAt || ELSEWHERE || await otherWindow()) return;
    ST.endedAt = now(); ST.endedBy = by; logEv("ended", { by });
    if(ST.breakAt){ ST.paused = (ST.paused || 0) + now() - ST.breakAt; ST.breakAt = null; }
    guardStop(); stopReading(); $("#scrLock").classList.add("hidden"); $("#scrBreak").classList.add("hidden"); $$(".modal").forEach(m => m.classList.add("hidden"));
    if(window.mathVirtualKeyboard) try{ mathVirtualKeyboard.hide(); }catch(_){}
    let pdf = null; try{ pdf = await answersPDF(); }catch(e){ console.warn("practice pdf", e); }
    const name = fileStem("Practice", ST.name, "answers") + ".pdf";
    const done = { name, pdf: pdf ? Array.from(new Uint8Array(pdf)) : null, who: ST.name, at: ST.endedAt, by, folder: "", practice: true };
    if(pdf) savePDF(pdf, name);
    await DB.set(DONE(), done); await saveNow();
    showEnded(done);
  };
  const savePDF = (buf, name) => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([buf], { type: "application/pdf" })); a.download = name;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000); };
  const own = showEnded;
  showEnded = function(done){
    own(Object.assign({}, done, { text: "" }));
    const pdf = done.pdf ? new Uint8Array(done.pdf) : null;
    $("#scrEnded h1").textContent = "Practice finished 🎉";
    $("#scrEnded .box > p:nth-of-type(2)").innerHTML = pdf ? `Your answers are in a PDF: <b>${esc(done.name)}</b>. It says PRACTICE across every page: it's just for you.`
      : "This practice has ended. (The PDF of your answers couldn't be made on this device.)";
    $("#enWhere").innerHTML = "It is in this device's <b>Downloads</b> folder" + (appleTouch() ? " (on an iPad: the <b>Files</b> app › Downloads)." : ".");
    $("#enAgain").textContent = "⬇ Download the PDF again"; $("#enAgain").classList.toggle("hidden", !pdf);
    $("#enAgain").onclick = () => savePDF(pdf, done.name);
    $("#enNew").textContent = "🔁 Start the practice again";
    const box = $("#enSendBox"); box.classList.add("hidden");
    if(pdf && navigator.share && navigator.canShare){
      try{
        const f = new File([pdf], done.name, { type: "application/pdf" });
        if(navigator.canShare({ files: [f] })){
          box.classList.remove("hidden"); $("#enSend").textContent = "📤 Share or save the PDF";
          $("#enSendHow").innerHTML = "Save it to <b>Files</b>, or send it to yourself by <b>AirDrop</b> or <b>Mail</b>.";
          $("#enSend").onclick = async () => { try{ await navigator.share({ files: [f], title: done.name }); }catch(_){} };
        }
      }catch(_){}
    }
  };
})();
