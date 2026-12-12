/* ---------------- 📚 BEE Library: the school's shared question bank ----------------
   TEST VERSION. It is switched on only when the page sets window.BEE_LIB (the test build at ExamBuilder-test does).
   In the live BEE nothing here runs and the 📚 tile and account button stay hidden.
   Storage for now: the public `library-data` branch of the ExamBuilder repo (made-up questions only).
   Later: the school's SharePoint list. Only the LIBSTORE object below talks to storage, so only it changes. */
const LIB = window.BEE_LIB || null;

/* the same fingerprint as build/library seed: lower case, letters and digits only, options sorted → FNV-1a + length */
function libFpText(items){
  const parts = [];
  (items || []).forEach(it => {
    if(it.type === "section") return;
    parts.push(it.text || "");
    parts.push(...(Array.isArray(it.options) ? it.options.slice().sort() : []));
    (it.subs || []).forEach(sb => parts.push(sb.text || ""));
  });
  return parts.join(" ").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}
function libFingerprint(items){
  const t = libFpText(items), b = new TextEncoder().encode(t); let h = 0x811c9dc5;
  for(const x of b){ h ^= x; h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, "0") + "-" + t.length.toString(16);
}

if(LIB) (() => {
  const OWNER = LIB.owner, REPO = LIB.repo, BRANCH = LIB.branch;
  if(BRANCH !== "library-data") throw new Error("BEE Library: refusing to use any branch but library-data");

  /* ---------- the test sign-in (stands in for "Sign in with Microsoft") ---------- */
  const TEST_USERS = [
    { id: "jsuresh", name: "Jishnu Suresh", role: "admin", note: "admin · assigns reviewers" },
    { id: "klee", name: "K. Lee", role: "reviewer", subjects: ["English"], note: "reviewer · English" },
    { id: "amartin", name: "A. Martin", role: "reviewer", subjects: ["Mathematics"], note: "reviewer · Mathematics" },
    { id: "teacher", name: "Test Teacher", role: "teacher", note: "an everyday teacher" }
  ];
  const ME_K = "bee.lib.me";
  let ME = null; try{ ME = JSON.parse(localStorage.getItem(ME_K) || "null"); }catch(_){}
  const saveMe = () => { try{ ME ? localStorage.setItem(ME_K, JSON.stringify(ME)) : localStorage.removeItem(ME_K); }catch(_){} };
  const initials = n => String(n || "?").split(/\s+/).filter(Boolean).map(w => w[0]).join("").replace(/\./g, "").slice(0, 2).toUpperCase();

  /* ---------- storage: the only part that knows where the library lives ---------- */
  const LIBSTORE = {
    api: p => `https://api.github.com/repos/${OWNER}/${REPO}/contents/${p}`,
    raw: p => `https://raw.githubusercontent.com/${OWNER}/${REPO}/${BRANCH}/${p}`,
    async read(path){
      let r;
      if(ME && ME.key) r = await fetch(this.api(path) + "?ref=" + BRANCH, { headers: { Authorization: "Bearer " + ME.key, Accept: "application/vnd.github.raw+json" }, cache: "no-store" });
      else r = await fetch(this.raw(path) + "?t=" + Date.now(), { cache: "no-store" });
      if(r.status === 404) return null;
      if(r.status === 401) throw new Error("GitHub didn't accept the key. Sign out and sign in again with a new key.");
      if(!r.ok) throw new Error("The library couldn't be reached (" + r.status + ").");
      return r.json();
    },
    // used by 📤 Share (next step): one file per question, then the index; never on any branch but library-data
    async write(path, obj, message){
      if(!ME || !ME.key) throw new Error("Saving to the test library needs your GitHub key (Sign in).");
      const H = { Authorization: "Bearer " + ME.key, Accept: "application/vnd.github+json" };
      const cur = await fetch(this.api(path) + "?ref=" + BRANCH, { headers: H, cache: "no-store" });
      const sha = cur.ok ? (await cur.json()).sha : undefined;
      const bytes = new TextEncoder().encode(JSON.stringify(obj, null, 1)); let bin = "";
      for(let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
      const r = await fetch(this.api(path), { method: "PUT", headers: H, body: JSON.stringify({ message, content: btoa(bin), branch: BRANCH, sha }) });
      if(!r.ok) throw new Error("Saving failed (" + r.status + ")."); return r.json();
    }
  };
  window.__beeLibStore = LIBSTORE;   // for the share step and the tests

  /* ---------- data ---------- */
  let CUR = null, INDEX = null, loading = null;
  const FULL = {};   // id → the whole library entry, fetched when needed
  async function loadAll(force){
    if(loading && !force) return loading;
    loading = (async () => {
      const [c, ix] = await Promise.all([LIBSTORE.read("curriculum.json"), LIBSTORE.read("index.json")]);
      CUR = c || { grades: [], types: [], difficulty: [] }; INDEX = (ix && ix.items) || [];
    })();
    try{ await loading; }catch(e){ loading = null; throw e; }
    return loading;
  }
  async function entry(id){
    if(!FULL[id]) FULL[id] = LIBSTORE.read("q/" + id + ".json").catch(e => { delete FULL[id]; throw e; });
    return FULL[id];
  }
  const typeLabel = t => ((CUR && CUR.types || []).find(x => x.id === t) || {}).label || t;
  const cap = s => String(s || "").charAt(0).toUpperCase() + String(s || "").slice(1);
  const gradeNum = g => +String(g).replace(/\D/g, "") || 0;
  const inExam = () => new Set(S.items.filter(it => it.lib && it.lib.id).map(it => it.lib.id));

  /* ---------- filters ---------- */
  const F = { q: "", grades: new Set(), subject: "", course: "", type: "", diff: new Set(), std: "", dok: new Set(), pending: false, mine: false, showIn: false, limit: 30 };
  let BASKET = [];

  function coursesFor(){
    const out = [];
    (CUR.grades || []).forEach(g => { if(!F.grades.size || F.grades.has(g.grade)) g.courses.forEach(c => out.push(Object.assign({ grade: g.grade }, c))); });
    return out;
  }
  function fillSelects(){
    const cs = coursesFor();
    const subjects = [...new Set(cs.map(c => c.subject))].sort();
    if(F.subject && !subjects.includes(F.subject)) F.subject = "";
    $("#libSubj").innerHTML = `<option value="">All subjects</option>` + subjects.map(s => `<option${s === F.subject ? " selected" : ""}>${esc(s)}</option>`).join("");
    const courses = [...new Set(cs.filter(c => !F.subject || c.subject === F.subject).map(c => c.course))].sort();
    if(F.course && !courses.includes(F.course)) F.course = "";
    $("#libCourse").innerHTML = `<option value="">All courses</option>` + courses.map(s => `<option${s === F.course ? " selected" : ""}>${esc(s)}</option>`).join("");
    $("#libType").innerHTML = `<option value="">All types</option>` + (CUR.types || []).map(t => `<option value="${t.id}"${t.id === F.type ? " selected" : ""}>${esc(t.label)}</option>`).join("");
  }
  function chips(){
    $("#libGrades").innerHTML = (CUR.grades || []).map(g => `<button type="button" class="lib-chip${F.grades.has(g.grade) ? " on" : ""}" data-g="${esc(g.grade)}" aria-pressed="${F.grades.has(g.grade)}">${gradeNum(g.grade) || esc(g.grade)}</button>`).join("");
    $("#libDiff").innerHTML = (CUR.difficulty || ["easy", "medium", "hard"]).map(d => `<button type="button" class="lib-chip${F.diff.has(d) ? " on" : ""}" data-d="${d}" aria-pressed="${F.diff.has(d)}">${cap(d)}</button>`).join("");
    $("#libDok").innerHTML = [1, 2, 3, 4].map(d => `<button type="button" class="lib-chip${F.dok.has(d) ? " on" : ""}" data-k="${d}" aria-pressed="${F.dok.has(d)}">DOK ${d}</button>`).join("");
  }
  function matches(e){
    if(e.status === "hidden") return false;
    if(e.status === "pending" && !F.pending && !(ME && e.author && e.author.id === ME.id)) return false;
    if(F.grades.size && !F.grades.has(e.grade)) return false;
    if(F.subject && e.subject !== F.subject) return false;
    if(F.course && e.course !== F.course) return false;
    if(F.type && e.type !== F.type) return false;
    if(F.diff.size && !F.diff.has(e.difficulty)) return false;
    if(F.dok.size && !F.dok.has(+e.dok)) return false;
    if(F.mine && !(ME && e.author && e.author.id === ME.id)) return false;
    if(F.std && !String(e.standard || "").toLowerCase().startsWith(F.std.toLowerCase())) return false;
    if(F.q){
      const hay = [e.preview, e.words, e.standard, e.unit, e.course, e.subject, e.author && e.author.name].join(" ").toLowerCase();
      if(!F.q.toLowerCase().split(/\s+/).filter(Boolean).every(w => hay.includes(w))) return false;
    }
    return true;
  }

  /* ---------- drawing a library question (read-only) ---------- */
  function itemHTML(it, n){
    if(it.type === "section") return `<div class="lib-sec">${esc(it.text)}</div>`;
    const lines = String(it.text || "").split("\n"), pics = [];
    const text = lines.filter(l => { const m = l.match(RE_IMG); if(m && it.pics && it.pics[m[1]]){ pics.push(it.pics[m[1]].src); return false; } return true; }).join("\n");
    let h = "";
    try{ h = richHTML(text, it); }catch(_){ h = esc(text); }
    if(it.img && it.img.src) pics.push(it.img.src);
    const im = pics.map(s => `<img src="${s}" alt="Picture in the question" class="lib-img">`).join("");
    let opts = "";
    if(Array.isArray(it.options) && it.options.length){
      const ok = new Set(it.correct || []);
      opts = `<ol class="lib-opts" type="A">` + it.options.map((o, i) => `<li class="${ok.has(i) ? "ok" : ""}">${(() => { try{ return richHTML(o, null); }catch(_){ return esc(o); } })()}${ok.has(i) ? ' <span class="lib-ok" aria-label="correct answer">✓</span>' : ""}</li>`).join("") + `</ol>`;
    }
    const subs = (it.subs || []).map((sb, i) => `<div class="lib-subq"><b>(${String.fromCharCode(97 + i)})</b> ${(() => { try{ return richHTML(sb.text, null); }catch(_){ return esc(sb.text); } })()}</div>`).join("");
    const marks = it.type === "q" && it.marks ? `<span class="lib-marks">[${esc(it.marks)}]</span>` : "";
    return `<div class="lib-q">${n ? `<span class="lib-n">${n}.</span>` : ""}<div class="lib-qb">${h}${im}${opts}${subs}</div>${marks}</div>`;
  }
  function entryHTML(E){
    let n = 0;
    return E.items.map(it => itemHTML(it, it.type === "q" && E.items.length > 1 ? ++n : 0)).join("");
  }

  /* ---------- the drawer ---------- */
  const aside = $("aside.preview"), grid = $("main.grid");
  let pvWasOff = false;
  async function open(){
    if(!ME) return signIn(open);
    pvWasOff = grid.classList.contains("pv-off"); grid.classList.remove("pv-off");
    aside.classList.add("lib-on"); $("#libPane").classList.remove("hidden");
    if(matchMedia("(max-width:980px)").matches) aside.scrollIntoView({ behavior: "smooth", block: "start" });
    $("#libList").innerHTML = `<div class="lib-empty">Opening the library…</div>`;
    try{ await loadAll(); fillSelects(); chips(); draw(); setTimeout(() => $("#libQ").focus({ preventScroll: true }), 50); }
    catch(e){ $("#libList").innerHTML = `<div class="lib-empty">⚠️ ${esc(e.message)}<br><button type="button" class="btn sm" id="libRetry">Try again</button></div>`; $("#libRetry").onclick = () => { loading = null; open(); }; }
  }
  function close(){
    aside.classList.remove("lib-on"); $("#libPane").classList.add("hidden");
    if(pvWasOff) grid.classList.add("pv-off");
  }
  function draw(){
    const IN = inExam();
    const all = INDEX.filter(matches);
    const hiddenIn = F.showIn ? 0 : all.filter(e => IN.has(e.id)).length;
    const list = all.filter(e => F.showIn || !IN.has(e.id)).sort((a, b) => (b.usedIn || 0) - (a.usedIn || 0) || String(b.createdAt).localeCompare(String(a.createdAt)));
    $("#libCount").innerHTML = `<b>${list.length}</b> ${list.length === 1 ? "question" : "questions"}` + (hiddenIn ? ` <span class="lib-hid">· ${hiddenIn} hidden: already in this exam <a href="#" id="libShowIn">show</a></span>` : "");
    const sl = $("#libShowIn"); if(sl) sl.onclick = e => { e.preventDefault(); F.showIn = true; draw(); };
    if(!list.length){ $("#libList").innerHTML = `<div class="lib-empty">No questions match these filters yet.${INDEX.length ? " Try fewer filters." : ""}</div>`; drawFoot(); return; }
    const shown = list.slice(0, F.limit);
    $("#libList").innerHTML = shown.map(e => cardHTML(e, IN.has(e.id))).join("") + (list.length > F.limit ? `<button type="button" class="btn sm lib-moreres" id="libMoreRes">Show more (${list.length - F.limit})</button>` : "");
    const mr = $("#libMoreRes"); if(mr) mr.onclick = () => { F.limit += 30; draw(); };
    shown.forEach(e => entry(e.id).then(E => {
      const b = $("#libList").querySelector(`.lib-card[data-id="${e.id}"] .lib-body`); if(b && E) b.innerHTML = entryHTML(E);
    }).catch(() => {}));
    drawFoot();
  }
  function cardHTML(e, isIn){
    const inB = BASKET.includes(e.id);
    const tags = [`<span class="lib-tag g">${esc(e.grade)}</span>`, `<span class="lib-tag">${esc(typeLabel(e.type))}${e.n > 1 ? " · " + e.n + " questions" : ""}</span>`,
      e.course && e.course !== e.subject ? `<span class="lib-tag">${esc(e.course)}</span>` : `<span class="lib-tag">${esc(e.subject)}</span>`,
      e.standard ? `<span class="lib-tag mono">${esc(e.standard)}</span>` : "", `<span class="lib-tag">${cap(e.difficulty)}</span>`,
      e.dok ? `<span class="lib-tag adv">DOK ${esc(e.dok)}</span>` : "", e.pic ? `<span class="lib-tag b">🖼 picture</span>` : "",
      e.status === "pending" ? `<span class="lib-tag p">Pending review</span>` : "", isIn ? `<span class="lib-tag o">Already in this exam</span>` : ""].join("");
    return `<article class="lib-card${inB ? " inb" : ""}" data-id="${e.id}">
      <div class="lib-tags">${tags}</div>
      <div class="lib-body"><div class="lib-pv">${esc(e.preview)}</div></div>
      <div class="lib-meta"><span>By ${esc(e.author && e.author.name || "?")}${e.unit ? " · " + esc(e.unit) : ""}</span>${e.usedIn ? `<span>Used in ${e.usedIn} exam${e.usedIn === 1 ? "" : "s"}</span>` : ""}
        <a href="#" class="lib-report" data-rep="${e.id}">Report a mistake</a>
        <button type="button" class="btn sm ${inB ? "lib-inb" : "primary"}" data-add="${e.id}">${inB ? "✓ In basket" : "+ Add"}</button></div>
    </article>`;
  }
  function drawFoot(){
    const n = BASKET.length;
    $("#libFoot").classList.toggle("hidden", !n);
    if(!n) return;
    const qs = []; let k = 0; S.items.forEach((it, i) => { if(it.type === "q") qs.push([i, ++k]); });
    $("#libWhere").innerHTML = `<option value="end">at the end</option><option value="top">at the top</option>` + qs.map(([i, k]) => `<option value="${i}">after Question ${k}</option>`).join("");
    $("#libBasketN").textContent = n;
    $("#libInsert").textContent = `Insert ${n} ${n === 1 ? "question" : "questions"}`;
  }
  async function insert(){
    const where = $("#libWhere").value, ids = BASKET.slice();
    $("#libInsert").disabled = true;
    try{
      const entries = await Promise.all(ids.map(entry));
      const add = [];
      entries.forEach(E => {
        if(!E) return;
        E.items.forEach(src => {
          const it = JSON.parse(JSON.stringify(src)); it.id = nid();
          (it.subs || []).forEach(sb => { sb.id = nid(); });
          if(it.pics){   // fresh picture names, so a question added twice never mixes up its pictures
            const map = {}; Object.keys(it.pics).forEach(k => { map[k] = "p" + nid().replace(/\W/g, "").slice(-6); });
            const ren = t => String(t || "").replace(/\{\s*img\s*:\s*([\w-]+)/g, (m, id) => map[id] ? "{img: " + map[id] : m);
            it.text = ren(it.text); (it.subs || []).forEach(sb => { sb.text = ren(sb.text); });
            it.pics = Object.fromEntries(Object.entries(it.pics).map(([k, v]) => [map[k], v]));
          }
          it.lib = { id: E.id, by: E.author && E.author.name, at: Date.now() };
          add.push(it);
        });
      });
      const at = where === "end" ? S.items.length : where === "top" ? 0 : +where + 1;
      S.items.splice(at, 0, ...add);
      lastEdited = add.length ? add[0].id : lastEdited;
      BASKET = []; render(); changed();
      toast(`📚 Added ${add.filter(x => x.type === "q").length} ${add.length === 1 ? "question" : "questions"} from the library. They're copies: edit them freely.`, 5000);
      draw();
      if(add[0]) setTimeout(() => { const c = $("#list").querySelector(`.card[data-id="${add[0].id}"]`); if(c) c.scrollIntoView({ behavior: "smooth", block: "center" }); }, 200);
    }catch(e){ toast("⚠️ " + e.message, 6000); }
    finally{ $("#libInsert").disabled = false; }
  }

  /* ---------- wiring ---------- */
  $("#tileLib").classList.remove("hidden");
  $("#libAcct").classList.remove("hidden");
  $("#tileLib").onclick = open;
  $("#libClose").onclick = close;
  let qT; $("#libQ").addEventListener("input", e => { clearTimeout(qT); qT = setTimeout(() => { F.q = e.target.value.trim(); F.limit = 30; draw(); }, 150); });
  $("#libStd").addEventListener("input", e => { F.std = e.target.value.trim(); draw(); });
  $("#libSubj").onchange = e => { F.subject = e.target.value; F.course = ""; fillSelects(); draw(); };
  $("#libCourse").onchange = e => { F.course = e.target.value; draw(); };
  $("#libType").onchange = e => { F.type = e.target.value; draw(); };
  $("#libPane").addEventListener("click", e => {
    const g = e.target.closest("[data-g]"), d = e.target.closest("[data-d]"), k = e.target.closest("[data-k]");
    const tog = (set, v) => set.has(v) ? set.delete(v) : set.add(v);
    if(g){ tog(F.grades, g.dataset.g); chips(); fillSelects(); draw(); return; }
    if(d){ tog(F.diff, d.dataset.d); chips(); draw(); return; }
    if(k){ tog(F.dok, +k.dataset.k); chips(); draw(); return; }
    const a = e.target.closest("[data-add]");
    if(a){ const id = a.dataset.add; BASKET = BASKET.includes(id) ? BASKET.filter(x => x !== id) : BASKET.concat(id);
      const c = a.closest(".lib-card"); c.classList.toggle("inb", BASKET.includes(id));
      a.className = "btn sm " + (BASKET.includes(id) ? "lib-inb" : "primary"); a.textContent = BASKET.includes(id) ? "✓ In basket" : "+ Add"; drawFoot(); return; }
    const r = e.target.closest("[data-rep]");
    if(r){ e.preventDefault(); toast("📣 Reporting a mistake comes in the next step of the test version.", 4000); }
  });
  $("#libMoreBtn").onclick = () => { const b = $("#libMore"); b.classList.toggle("hidden"); $("#libMoreBtn").textContent = b.classList.contains("hidden") ? "More filters ▾" : "Fewer filters ▴"; };
  $("#libPending").onchange = e => { F.pending = e.target.checked; draw(); };
  $("#libMine").onchange = e => { F.mine = e.target.checked; draw(); };
  $("#libInsert").onclick = insert;
  $("#libClear").onclick = () => { BASKET = []; draw(); };

  /* ---------- account button and test sign-in ---------- */
  function drawAcct(){
    const b = $("#libAcctBtn");
    if(!ME){ b.innerHTML = `<span class="lib-av">?</span><span class="lbl">Sign in</span>`; b.setAttribute("aria-label", "Sign in to the library"); return; }
    const pend = INDEX && (ME.role === "admin" || ME.role === "reviewer") ? INDEX.filter(e => e.status === "pending" && (ME.role === "admin" || (ME.subjects || []).includes(e.subject)) && !(e.author && e.author.id === ME.id)).length : 0;
    b.innerHTML = `<span class="lib-av">${esc(initials(ME.name))}</span><span class="lbl">${esc(ME.name)} ▾</span>${pend ? `<span class="lib-badge">${pend}</span>` : ""}`;
    b.setAttribute("aria-label", `Account: ${ME.name}` + (pend ? `, ${pend} questions to review` : ""));
    const isRev = ME.role === "admin" || ME.role === "reviewer";
    $("#libMenu").innerHTML = `<div class="lib-mh"><span class="lib-av big">${esc(initials(ME.name))}</span><span><b>${esc(ME.name)}</b><br><span class="hint">Test sign-in · ${esc(ME.note || ME.role)}${ME.key ? " · can save" : " · read only"}</span></span></div>
      ${isRev ? `<button type="button" class="qm-item" data-lm="review">📝 Review questions ${pend ? `<span class="lib-badge in">${pend}</span>` : ""}<span class="hint"> · coming next</span></button>` : ""}
      ${ME.role === "admin" ? `<button type="button" class="qm-item" data-lm="settings">⚙️ Library settings<span class="hint"> · coming next</span></button>` : ""}
      <button type="button" class="qm-item" data-lm="mine">📤 My shared questions</button>
      <button type="button" class="qm-item" data-lm="out">🚪 Sign out</button>`;
  }
  $("#libAcctBtn").onclick = e => { e.stopPropagation(); if(!ME) return signIn(); drawAcct(); $("#libMenu").classList.toggle("hidden"); };
  document.addEventListener("click", e => { if(!e.target.closest("#libAcct")) $("#libMenu").classList.add("hidden"); });
  $("#libMenu").addEventListener("click", e => {
    const b = e.target.closest("[data-lm]"); if(!b) return; $("#libMenu").classList.add("hidden");
    if(b.dataset.lm === "out"){ ME = null; saveMe(); drawAcct(); close(); toast("Signed out of the test library."); }
    else if(b.dataset.lm === "mine"){ F.mine = true; $("#libMine").checked = true; $("#libMore").classList.remove("hidden"); open(); }
    else toast("This part comes in a later step of the test version.", 4000);
  });
  let after = null;
  function signIn(then){
    after = then || null;
    $("#libUsers").innerHTML = TEST_USERS.map((u, i) => `<label class="lib-user"><input type="radio" name="libUser" value="${u.id}"${i === 0 ? " checked" : ""}><span class="lib-av">${esc(initials(u.name))}</span><span><b>${esc(u.name)}</b><br><span class="hint">${esc(u.note)}</span></span></label>`).join("");
    $("#libKey").value = ""; openModal("#libSignModal");
  }
  $("#libSignGo").onclick = () => {
    const id = (document.querySelector('input[name="libUser"]:checked') || {}).value, u = TEST_USERS.find(x => x.id === id); if(!u) return;
    ME = Object.assign({}, u, { key: $("#libKey").value.trim() || "" }); saveMe();
    $("#libSignModal").classList.remove("open"); drawAcct();
    toast(`Signed in as ${u.name} (test).` + (ME.key ? "" : " Browsing only: add a GitHub key to share questions."), 4500);
    if(after){ const f = after; after = null; f(); }
  };
  drawAcct();
  loadAll().then(drawAcct).catch(() => {});
})();
