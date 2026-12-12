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

  /* ---------- storage: the only part that knows where the library lives ----------
     ⚠️ RULE FOR THE SHAREPOINT VERSION (decided 12 Dec 2026): never ask for "everything".
     A list holds up to 30 million items, but any query that touches more than 5,000 items hits
     SharePoint's list view threshold and fails. So: index grade, subject, course, status (+ author, createdAt);
     every request filters on indexed columns first (most selective first, e.g. course, not status alone)
     and returns one page of about 30, with "Show more" for the next page; counts, duplicate and similar
     checks use filtered queries too; pictures are separate files loaded only when shown.
     The single index.json below is for the small TEST library only: don't carry it over. */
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
    // ⚡ one action = one commit: all its files go up together in 5 requests, however many questions.
    // build(readAt) gets the library as it is at the newest commit and returns { path: object }.
    // If someone else saved in between, GitHub refuses the update and we simply start again.
    async commit(build, message){
      if(!ME || !ME.key) throw new Error("Saving to the test library needs your GitHub key (Sign in).");
      const H = { Authorization: "Bearer " + ME.key, Accept: "application/vnd.github+json" }, G = `https://api.github.com/repos/${OWNER}/${REPO}/git/`;
      const j = async (r, what) => { if(!r.ok) throw Object.assign(new Error(what + " failed (" + r.status + ")."), { status: r.status }); return r.json(); };
      for(let tries = 0; ; tries++){
        const head = (await j(await fetch(G + "ref/heads/" + BRANCH, { headers: H, cache: "no-store" }), "Reading the library")).object.sha;
        const readAt = async path => { const r = await fetch(this.api(path) + "?ref=" + head, { headers: Object.assign({}, H, { Accept: "application/vnd.github.raw+json" }), cache: "no-store" }); if(r.status === 404) return null; return j(r, "Reading " + path); };
        const files = await build(readAt);
        const base = (await j(await fetch(G + "commits/" + head, { headers: H }), "Reading the library")).tree.sha;
        const tree = (await j(await fetch(G + "trees", { method: "POST", headers: H, body: JSON.stringify({ base_tree: base, tree: Object.entries(files).map(([path, o]) => ({ path, mode: "100644", type: "blob", content: JSON.stringify(o, null, 1) })) }) }), "Saving")).sha;
        const commit = (await j(await fetch(G + "commits", { method: "POST", headers: H, body: JSON.stringify({ message, tree, parents: [head] }) }), "Saving")).sha;
        const r = await fetch(G + "refs/heads/" + BRANCH, { method: "PATCH", headers: H, body: JSON.stringify({ sha: commit, force: false }) });
        if(r.ok) return files;
        if(r.status === 422 && tries < 3){ await new Promise(z => setTimeout(z, 400 + Math.random() * 600)); continue; }   // someone saved at the same moment
        await j(r, "Saving");
      }
    },
    // (older: one request per file; kept for small single-file saves)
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
  let CUR = null, INDEX = null, SET = null, loading = null;
  const FULL = {};   // id → the whole library entry, fetched when needed
  async function loadAll(force){
    if(loading && !force) return loading;
    loading = (async () => {
      const [c, ix, st] = await Promise.all([LIBSTORE.read("curriculum.json"), LIBSTORE.read("index.json"), LIBSTORE.read("settings.json")]);
      CUR = c || { grades: [], types: [], difficulty: [] }; INDEX = (ix && ix.items) || [];
      SET = st || { admins: ["jsuresh"], people: TEST_USERS.map(u => ({ id: u.id, name: u.name })), reviewers: {} };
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
  // roles from the settings: admins see everything; a reviewer sees the subjects Jishnu gave them
  const isAdmin = id => !!(SET && (SET.admins || []).includes(id));
  const revSubjects = id => SET ? Object.keys(SET.reviewers || {}).filter(k => (SET.reviewers[k].reviewers || []).includes(id) || SET.reviewers[k].backup === id) : [];
  const personName = id => ((SET && SET.people || []).find(p => p.id === id) || TEST_USERS.find(p => p.id === id) || { name: id }).name;
  const canReview = (e, id) => !(e.author && e.author.id === id) && (isAdmin(id) || revSubjects(id).includes(e.subject));
  const reviewersOf = subj => { const r = SET && SET.reviewers && SET.reviewers[subj]; return r && (r.reviewers || []).length ? r.reviewers.map(personName) : (SET ? (SET.admins || []).map(personName) : []); };
  const inExam = () => new Set(S.items.filter(it => it.lib && it.lib.id).map(it => it.lib.id));

  /* ---------- filters ---------- */
  const F = { q: "", grades: new Set(), subject: "", course: "", type: "", diff: new Set(), std: "", dok: new Set(), pending: false, mine: false, showIn: false, limit: 30, ans: true };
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
    if(e.status === "hidden" || e.status === "removed") return false;
    if(e.status === "returned" && !(ME && e.author && e.author.id === ME.id)) return false;
    if(e.releaseAt && new Date(e.releaseAt) > new Date() && !(ME && e.author && e.author.id === ME.id)) return false;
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
  const rh = t => { try{ return richHTML(t, null); }catch(_){ return esc(t); } };
  // ans: show the answer key (✓ on the right option, model answers) for checking
  function itemHTML(it, n, ans){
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
      opts = `<ol class="lib-opts" type="A">` + it.options.map((o, i) => `<li class="${ans && ok.has(i) ? "ok" : ""}">${rh(o)}${ans && ok.has(i) ? ' <span class="lib-ok" aria-label="correct answer">✓</span>' : ""}</li>`).join("") + `</ol>`;
    }
    const subs = (it.subs || []).map((sb, i) => `<div class="lib-subq"><b>(${String.fromCharCode(97 + i)})</b> ${rh(sb.text)}${ans && sb.answer ? `<div class="lib-ans"><b>Answer</b> ${rh(sb.answer)}</div>` : ""}</div>`).join("");
    const hasOpts = Array.isArray(it.options) && it.options.length;
    const answer = !ans || it.type !== "q" ? "" : String(it.answer || "").trim() ? `<div class="lib-ans"><b>Answer</b> ${rh(it.answer)}</div>`
      : (!hasOpts && !(it.subs || []).some(sb => sb.answer) ? `<div class="lib-ans none">No model answer</div>` : "");
    const marks = it.type === "q" && it.marks ? `<span class="lib-marks">[${esc(it.marks)}]</span>` : "";
    return `<div class="lib-q">${n ? `<span class="lib-n">${n}.</span>` : ""}<div class="lib-qb">${h}${im}${opts}${subs}${answer}</div>${marks}</div>`;
  }
  function entryHTML(E, ans){
    let n = 0;
    return E.items.map(it => itemHTML(it, it.type === "q" && E.items.length > 1 ? ++n : 0, ans)).join("");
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
      const b = $("#libList").querySelector(`.lib-card[data-id="${e.id}"] .lib-body`); if(b && E) b.innerHTML = entryHTML(E, F.ans);
    }).catch(() => {}));
    drawFoot();
  }
  function cardHTML(e, isIn){
    const inB = BASKET.includes(e.id);
    const tags = [`<span class="lib-tag g">${esc(e.grade)}</span>`, `<span class="lib-tag">${esc(typeLabel(e.type))}${e.n > 1 ? " · " + e.n + " questions" : ""}</span>`,
      e.course && e.course !== e.subject ? `<span class="lib-tag">${esc(e.course)}</span>` : `<span class="lib-tag">${esc(e.subject)}</span>`,
      e.standard ? `<span class="lib-tag mono">${esc(e.standard)}</span>` : "", `<span class="lib-tag">${cap(e.difficulty)}</span>`,
      e.dok ? `<span class="lib-tag adv">DOK ${esc(e.dok)}</span>` : "", e.pic ? `<span class="lib-tag b">🖼 picture</span>` : "",
      e.status === "pending" ? `<span class="lib-tag p">Pending review</span>` : "", e.status === "returned" ? `<span class="lib-tag r">Sent back to you</span>` : "",
      e.reports ? `<span class="lib-tag p">⚠ ${e.reports} report${e.reports === 1 ? "" : "s"}</span>` : "", isIn ? `<span class="lib-tag o">Already in this exam</span>` : ""].join("");
    return `<article class="lib-card${inB ? " inb" : ""}" data-id="${e.id}">
      <div class="lib-tags">${tags}</div>
      ${e.status === "returned" && e.note ? `<div class="lib-ck block">✍️ ${esc(e.reviewedBy || "The reviewer")}: “${esc(e.note)}” Fix it in your exam and share it again.</div>` : ""}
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
  $("#tileLib").classList.remove("hidden"); $("#drop").classList.add("with-lib");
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
    if(r){ e.preventDefault(); reportMistake(r.dataset.rep); }
  });
  $("#libMoreBtn").onclick = () => { const b = $("#libMore"); b.classList.toggle("hidden"); $("#libMoreBtn").textContent = b.classList.contains("hidden") ? "More filters ▾" : "Fewer filters ▴"; };
  $("#libPending").onchange = e => { F.pending = e.target.checked; draw(); };
  $("#libMine").onchange = e => { F.mine = e.target.checked; draw(); };
  $("#libAns").onchange = e => { F.ans = e.target.checked; draw(); };
  $("#libInsert").onclick = insert;
  $("#libClear").onclick = () => { BASKET = []; draw(); };

  /* ---------- account button and test sign-in ---------- */
  function drawAcct(){
    const b = $("#libAcctBtn");
    if(!ME){ b.innerHTML = `<span class="lib-av">?</span><span class="lbl">Sign in</span>`; b.setAttribute("aria-label", "Sign in to the library"); return; }
    const pend = INDEX ? INDEX.filter(e => (e.status === "pending" || (e.status === "hidden" && e.reports)) && canReview(e, ME.id)).length : 0;
    b.innerHTML = `<span class="lib-av">${esc(initials(ME.name))}</span><span class="lbl">${esc(ME.name)} ▾</span>${pend ? `<span class="lib-badge">${pend}</span>` : ""}`;
    b.setAttribute("aria-label", `Account: ${ME.name}` + (pend ? `, ${pend} questions to review` : ""));
    const isRev = isAdmin(ME.id) || revSubjects(ME.id).length > 0;
    const roleTxt = isAdmin(ME.id) ? "admin" : isRev ? "reviewer · " + revSubjects(ME.id).join(", ") : "teacher";
    $("#libMenu").innerHTML = `<div class="lib-mh"><span class="lib-av big">${esc(initials(ME.name))}</span><span><b>${esc(ME.name)}</b><br><span class="hint">Test sign-in · ${esc(roleTxt)}${ME.key ? " · can save" : " · read only"}</span></span></div>
      ${isRev ? `<button type="button" class="qm-item" data-lm="review">📝 Review questions ${pend ? `<span class="lib-badge in">${pend}</span>` : ""}</button>` : ""}
      ${isAdmin(ME.id) ? `<button type="button" class="qm-item" data-lm="settings">⚙️ Library settings <span class="hint">· reviewers</span></button>` : ""}
      <button type="button" class="qm-item" data-lm="mine">📤 My shared questions</button>
      <button type="button" class="qm-item" data-lm="out">🚪 Sign out</button>`;
  }
  $("#libAcctBtn").onclick = e => { e.stopPropagation(); if(!ME) return signIn(); drawAcct(); $("#libMenu").classList.toggle("hidden"); };
  document.addEventListener("click", e => { if(!e.target.closest("#libAcct")) $("#libMenu").classList.add("hidden"); });
  $("#libMenu").addEventListener("click", e => {
    const b = e.target.closest("[data-lm]"); if(!b) return; $("#libMenu").classList.add("hidden");
    if(b.dataset.lm === "out"){ ME = null; saveMe(); drawAcct(); close(); toast("Signed out of the test library."); }
    else if(b.dataset.lm === "mine"){ F.mine = true; $("#libMine").checked = true; $("#libMore").classList.remove("hidden"); open(); }
    else if(b.dataset.lm === "review") openReview();
    else if(b.dataset.lm === "settings") openSettings();
  });
  let after = null;
  function signIn(then){
    after = then || null;
    $("#libUsers").innerHTML = TEST_USERS.map((u, i) => `<label class="lib-user"><input type="radio" name="libUser" value="${u.id}"${i === 0 ? " checked" : ""}><span class="lib-av">${esc(initials(u.name))}</span><span><b>${esc(u.name)}</b><br><span class="hint">${esc(SET ? (isAdmin(u.id) ? "admin · assigns reviewers" : revSubjects(u.id).length ? "reviewer · " + revSubjects(u.id).join(", ") : "an everyday teacher") : u.note)}</span></span></label>`).join("");
    $("#libKey").value = ""; openModal("#libSignModal");
  }
  $("#libSignGo").onclick = () => {
    const id = (document.querySelector('input[name="libUser"]:checked') || {}).value, u = TEST_USERS.find(x => x.id === id); if(!u) return;
    ME = Object.assign({}, u, { key: $("#libKey").value.trim() || "" }); saveMe();
    $("#libSignModal").classList.remove("open"); drawAcct();
    toast(`Signed in as ${u.name} (test).` + (ME.key ? "" : " Browsing only: add a GitHub key to share questions."), 4500);
    if(after){ const f = after; after = null; f(); }
  };

  /* ================= 📤 Share to library ================= */
  const SH = { units: [], sel: 0, when: "now", date: "", ok: false, busy: false };
  const words = t => new Set(String(t || "").split(" ").filter(w => w.length > 2));
  function jaccard(a, b){ if(!a.size || !b.size) return 0; let n = 0; a.forEach(w => { if(b.has(w)) n++; }); return n / (a.size + b.size - n); }
  const allCourses = () => { const o = []; (CUR.grades || []).forEach(g => g.courses.forEach(c => o.push(Object.assign({ grade: g.grade }, c)))); return o; };

  function guessType(items){
    if(items.length > 1) return "group";
    const it = items[0], o = it.options || [];
    if(o.length === 2 && /^true$/i.test(String(o[0]).trim()) && /^false$/i.test(String(o[1]).trim())) return "tf";
    if(o.length) return "mcq";
    if(/_{4,}/.test(it.text || "")) return "fill";
    if(/\|.*\|/.test(it.text || "") && /match|relie|connect/i.test(it.text || "")) return "match";
    return (+it.lines >= 6 || +it.marks >= 5) ? "long" : "short";
  }
  function guessTags(items){
    const t = { grade: "", subject: "", discipline: "", course: "", unit: "", standard: "", type: guessType(items), difficulty: "", dok: "" };
    const lib = items.map(x => x.lib && x.lib.id).find(Boolean), e = lib && INDEX.find(x => x.id === lib);
    if(e){ ["grade", "subject", "discipline", "course", "unit", "standard", "difficulty", "dok"].forEach(k => { t[k] = e[k] || ""; }); return t; }
    const m = String(S.d.className || "").match(/\b(\d{1,2})/); const g = m && (CUR.grades || []).find(x => gradeNum(x.grade) === +m[1]);
    if(g){ t.grade = g.grade;
      const want = String(S.d.subject || "").toLowerCase().trim();
      if(want){ const c = g.courses.find(c => c.course.toLowerCase() === want) || g.courses.find(c => c.subject.toLowerCase() === want || c.discipline.toLowerCase() === want) || g.courses.find(c => c.course.toLowerCase().includes(want));
        if(c){ t.subject = c.subject; t.discipline = c.discipline; const same = g.courses.filter(x => x.subject === c.subject && x.discipline === c.discipline); t.course = same.length === 1 ? same[0].course : (c.course.toLowerCase() === want ? c.course : ""); } }
    }
    return t;
  }
  function buildUnits(){
    const U = []; let passage = null;
    S.items.forEach(it => {
      if(it.type === "note"){ passage = String(it.text || "").length >= 250 ? { items: [it] } : null; if(passage) U.push(passage); return; }
      if(it.type !== "q"){ passage = null; return; }
      if(passage) passage.items.push(it); else U.push({ items: [it] });
    });
    return U.filter(u => u.items.some(x => x.type === "q")).map((u, k) => Object.assign(u, { key: k, include: true, decision: "", tags: guessTags(u.items) }));
  }
  function checks(u){
    const R = [], T = u.tags, qs = u.items.filter(x => x.type === "q");
    if(qs.some(q => !String(q.text || "").trim() && !q.img && !q.pics)) R.push({ lv: "block", m: "A question has no text." });
    qs.forEach(q => { if(Array.isArray(q.options) && q.options.length){ const n = (q.correct || []).length;
      if(q.mcq === "multi" ? n < 1 : n !== 1) R.push({ lv: "block", m: q.mcq === "multi" ? "Mark at least one correct option." : "Mark exactly one correct option (✓)." }); } });
    const miss = ["grade", "subject", "course", "type", "difficulty"].filter(k => !T[k]);
    if(miss.length) R.push({ lv: "block", m: "Choose: " + miss.map(k => ({ grade: "grade", subject: "subject", course: "course", type: "type", difficulty: "difficulty" })[k]).join(", ") + "." });
    const fp = libFingerprint(u.items), dup = INDEX.find(e => e.fp === fp);
    u.fp = fp;
    if(dup){ R.push({ lv: "dup", m: u.items.some(x => x.lib && x.lib.id === dup.id) ? "Already in the library: it came from there and is unchanged." : `Already in the library (shared by ${dup.author && dup.author.name || "someone"}). It won't be shared twice.`, id: dup.id }); return R; }
    const W = words(libFpText(u.items));
    u.similar = INDEX.map(e => ({ e, s: jaccard(W, words(e.words)) })).filter(x => x.s >= .45).sort((a, b) => b.s - a.s).slice(0, 3);
    const from = u.items.map(x => x.lib && x.lib.id).find(Boolean);
    if(from && !u.decision){ u.decision = "variant"; u.variantOf = from; }
    if(u.similar.length && !u.decision) R.push({ lv: "decide", m: `${u.similar.length} similar ${u.similar.length === 1 ? "question is" : "questions are"} already in the library: skip, or share as a variant.` });
    if(u.decision === "skip") R.push({ lv: "skip", m: "Skipped: not shared." });
    if(u.decision === "variant") R.push({ lv: "ok", m: "Shared as a variant" + (u.variantOf ? " of a library question." : ".") });
    if(qs.some(q => !(q.options && q.options.length) && !String(q.answer || "").trim())) R.push({ lv: "warn", m: "No model answer: reviewers and other teachers find one very helpful (✎ Answer)." });
    const big = u.items.reduce((a, x) => a + (x.img && x.img.src ? x.img.src.length : 0) + Object.values(x.pics || {}).reduce((b, p) => b + String(p.src || "").length, 0), 0);
    if(big > 300e3) R.push({ lv: "info", m: `Pictures will be made smaller before sharing (about ${Math.round(big * .75 / 1024)} KB now).` });
    return R;
  }
  const state = u => { const c = u.checks || []; return c.find(x => x.lv === "private") ? "private" : c.find(x => x.lv === "dup") ? "dup" : c.find(x => x.lv === "skip") ? "skip" : c.find(x => x.lv === "block" || x.lv === "decide") ? "fix" : "ready"; };
  const DOT = { ready: ["✓", "#2E7D32", "Ready"], fix: ["!", "#B4452F", "Needs a fix"], dup: ["=", "#7A7062", "Already in the library"], private: ["–", "#8C8577", "Kept private"], skip: ["–", "#8C8577", "Skipped"] };

  async function openShare(){
    if(!ME) return signIn(openShare);
    try{ await loadAll(true); }catch(e){ return toast("⚠️ " + e.message, 6000); }
    SH.units = buildUnits(); SH.sel = 0; SH.ok = false; SH.busy = false; SH.when = "now";
    const d = new Date(S.d.date || ""); SH.date = !isNaN(d) && d > new Date() ? d.toISOString().slice(0, 10) : "";
    if(SH.date) SH.when = "after";
    if(!SH.units.length) return toast("There are no questions in this exam to share yet.");
    SH.units.forEach(u => { u.checks = checks(u); });
    drawShare(); openModal("#libShareModal");
  }
  const plain = t => String(t || "").replace(/\$+/g, "").replace(/\\[a-zA-Z]+/g, " ").replace(/[{}*_^]/g, "").replace(/\s+/g, " ").trim();
  function unitTitle(u, i){
    const q = u.items.filter(x => x.type === "q"), num = it => { let n = 0; for(const x of S.items){ if(x.type === "q") n++; if(x === it) return n; } return "?"; };
    return u.items.length > 1 ? `Text + Q${num(q[0])}–${num(q[q.length - 1])}` : `Q${num(q[0])}`;
  }
  function drawShare(){
    const U = SH.units, u = U[SH.sel];
    $("#libShList").innerHTML = U.map((x, i) => { const st = state(x), [ic, col, lab] = DOT[st], pri = { private: 0, dup: 1, skip: 2, block: 3, decide: 4, warn: 5 };
      const first = (x.checks.filter(c => c.lv in pri).sort((a, b) => pri[a.lv] - pri[b.lv])[0] || {}).m;
      return `<button type="button" class="lib-sh-row${i === SH.sel ? " on" : ""}" data-u="${i}"><span class="lib-dot" style="background:${col}">${ic}</span><span><b>${esc(unitTitle(x, i))}</b> ${esc(lab)}<br><span class="hint">${esc(first || plain(x.items.find(y => y.type === "q").text).slice(0, 70))}</span></span></button>`; }).join("");
    // tags of the chosen question
    const T = u.tags, cs = allCourses().filter(c => !T.grade || c.grade === T.grade);
    const subjects = [...new Set(cs.map(c => c.subject))].sort(), courses = [...new Set(cs.filter(c => !T.subject || c.subject === T.subject).map(c => c.course))].sort();
    const opt = (v, list, ph) => `<option value="">${ph}</option>` + list.map(x => { const [val, lab] = Array.isArray(x) ? x : [x, x]; return `<option value="${esc(val)}"${String(val) === String(v) ? " selected" : ""}>${esc(lab)}</option>`; }).join("");
    const units = [...new Set(INDEX.filter(e => e.course === T.course).map(e => e.unit).filter(Boolean))].sort();
    $("#libShTags").innerHTML = `
      <div class="lib-sh-h"><b>${esc(unitTitle(u, SH.sel))} · tags</b><span class="hint">picked from the school list</span>${U.length > 1 ? `<button type="button" class="lib-link" id="libShAll">Use these tags for all questions</button>` : ""}</div>
      <div class="lib-sh-grid">
        <label>Grade<select data-t="grade" class="lib-in">${opt(T.grade, (CUR.grades || []).map(g => g.grade), "Choose…")}</select></label>
        <label>Subject<select data-t="subject" class="lib-in">${opt(T.subject, subjects, "Choose…")}</select></label>
        <label>Course<select data-t="course" class="lib-in">${opt(T.course, courses, "Choose…")}</select></label>
        <label>Unit<input data-t="unit" class="lib-in" list="libShUnits" value="${esc(T.unit)}" placeholder="e.g. Cells"><datalist id="libShUnits">${units.map(x => `<option value="${esc(x)}">`).join("")}</datalist></label>
        <label>US standard<input data-t="standard" class="lib-in" value="${esc(T.standard)}" placeholder="e.g. 8.EE.A.1"></label>
        <label>Type<select data-t="type" class="lib-in">${opt(T.type, (CUR.types || []).map(t => [t.id, t.label]), "Choose…")}</select></label>
        <label>Difficulty<select data-t="difficulty" class="lib-in">${opt(T.difficulty, (CUR.difficulty || []).map(d => [d, cap(d)]), "Choose…")}</select></label>
        <label>Depth (DOK)<select data-t="dok" class="lib-in">${opt(T.dok, [[1, "1 · Recall"], [2, "2 · Apply"], [3, "3 · Reason"], [4, "4 · Extend"]], "Optional")}</select></label>
      </div>`;
    const ch = u.checks.filter(c => c.lv !== "skip");
    $("#libShChecks").innerHTML = ch.map(c => `<div class="lib-ck ${c.lv}">${{ block: "⛔", decide: "≈", dup: "=", private: "🔒", warn: "⚠️", info: "🖼", ok: "✓" }[c.lv] || "•"} ${esc(c.m)}${c.id ? ` <a href="#" data-open="${c.id}">open it</a>` : ""}</div>`).join("") || `<div class="lib-ck ok">✓ Ready to share.</div>`;
    $("#libShSim").innerHTML = (u.similar && u.similar.length && state(u) !== "dup" && state(u) !== "private") ? `<div class="lib-sh-h"><b>Similar in the library</b></div>` + u.similar.map(s => `<div class="lib-sim">“${esc(s.e.preview.slice(0, 110))}” <span class="hint">· ${Math.round(s.s * 100)}% alike · ${esc(s.e.grade)}</span></div>`).join("")
      + `<div class="lib-sim-btns"><button type="button" class="btn sm${u.decision === "skip" ? " on" : ""}" data-dec="skip">Skip ${esc(unitTitle(u))}</button><button type="button" class="btn sm${u.decision === "variant" ? " on" : ""}" data-dec="variant">Share as a variant</button></div>` : "";
    $("#libShPv").innerHTML = u.items.map((it, i) => itemHTML(it, u.items.length > 1 && it.type === "q" ? u.items.slice(0, i + 1).filter(x => x.type === "q").length : 0, true)).join("");
    // who reviews, how many go, the button
    const go = U.filter(x => state(x) === "ready");
    const subj = [...new Set(go.map(x => x.tags.subject))], revs = subj.map(s => reviewersOf(s).filter(n => n !== ME.name)).flat();
    $("#libShWho").innerHTML = go.length ? `${go.length} ${go.length === 1 ? "question goes" : "questions go"} to <b>${revs.length ? esc([...new Set(revs)].join(", ")) : "the admin"}</b> for review.` + (SH.when === "after" && SH.date ? ` They become visible after <b>${esc(SH.date)}</b>.` : "") : "Nothing is ready to share yet.";
    $("#libShGo").textContent = SH.busy ? "Sharing…" : `Share ${go.length} ${go.length === 1 ? "question" : "questions"}`;
    $("#libShGo").disabled = SH.busy || !go.length || !SH.ok || (SH.when === "after" && !SH.date) || !ME.key;
    $("#libShKeyNote").classList.toggle("hidden", !!ME.key);
    $("#libShDate").value = SH.date; $("#libShDate").disabled = SH.when !== "after";
    document.querySelectorAll('input[name="libShWhen"]').forEach(r => { r.checked = r.value === SH.when; });
    $("#libShOk").checked = SH.ok;
  }
  function setTag(k, v){
    const u = SH.units[SH.sel], T = u.tags; T[k] = k === "dok" ? (v ? +v : "") : v;
    if(k === "grade"){ const ok = allCourses().some(c => c.grade === T.grade && c.subject === T.subject); if(!ok){ T.subject = ""; T.course = ""; } else if(!allCourses().some(c => c.grade === T.grade && c.course === T.course)) T.course = ""; }
    if(k === "subject") T.course = "";
    if(k === "subject" || k === "course"){ const c = allCourses().find(c => (!T.grade || c.grade === T.grade) && c.subject === T.subject && (!T.course || c.course === T.course)); T.discipline = c ? c.discipline : ""; }
    if(T.subject && !T.course){ const only = [...new Set(allCourses().filter(c => (!T.grade || c.grade === T.grade) && c.subject === T.subject).map(c => c.course))]; if(only.length === 1) T.course = only[0]; }
    u.checks = checks(u); drawShare();
  }
  $("#libShareModal").addEventListener("change", e => {
    const t = e.target;
    if(t.dataset.t) return setTag(t.dataset.t, t.value);
    if(t.name === "libShWhen"){ SH.when = t.value; drawShare(); }
    if(t.id === "libShDate"){ SH.date = t.value; drawShare(); }
    if(t.id === "libShOk"){ SH.ok = t.checked; drawShare(); }
  });
  $("#libShareModal").addEventListener("input", e => { const t = e.target; if(t.dataset.t === "unit" || t.dataset.t === "standard"){ SH.units[SH.sel].tags[t.dataset.t] = t.value.trim(); } });
  $("#libShareModal").addEventListener("click", e => {
    const r = e.target.closest("[data-u]"); if(r){ SH.sel = +r.dataset.u; drawShare(); return; }
    const d = e.target.closest("[data-dec]"); if(d){ const u = SH.units[SH.sel]; u.decision = u.decision === d.dataset.dec ? "" : d.dataset.dec; if(u.decision === "variant" && !u.variantOf && u.similar && u.similar[0]) u.variantOf = u.similar[0].e.id; u.checks = checks(u); drawShare(); return; }
    if(e.target.id === "libShAll"){ const src = SH.units[SH.sel].tags; SH.units.forEach(u => { ["grade", "subject", "discipline", "course", "unit", "difficulty"].forEach(k => { if(src[k]) u.tags[k] = src[k]; }); u.checks = checks(u); }); drawShare(); toast("Grade, subject, course, unit and difficulty copied to every question."); return; }
    const o = e.target.closest("[data-open]"); if(o){ e.preventDefault(); $("#libShareModal").classList.remove("open"); F.showIn = true; F.q = ""; open(); }
  });
  async function shrink(img){
    if(!img || !img.src || img.src.length < 250e3) return img;
    try{ const i = await loadImg(img.src); const r = drawToJpeg(i, i.naturalWidth, i.naturalHeight, 1200, 0); return r.src.length < img.src.length ? Object.assign({}, img, r) : img; }catch(_){ return img; }
  }
  $("#libShGo").onclick = async () => {
    const go = SH.units.filter(u => state(u) === "ready"); if(!go.length) return;
    SH.busy = true; drawShare();
    const now = new Date().toISOString(), release = SH.when === "after" && SH.date ? new Date(SH.date + "T00:00:00").toISOString() : null, made = [];
    try{
      let before = 0, after = 0;
      for(const u of go){
        const items = [];
        for(const src of u.items){
          const it = JSON.parse(JSON.stringify(src)); delete it.id; delete it.lib; (it.subs || []).forEach(sb => { delete sb.id; });
          if(it.img){ before += it.img.src.length; it.img = await shrink(it.img); after += it.img.src.length; }
          if(it.pics) for(const k of Object.keys(it.pics)){ before += String(it.pics[k].src || "").length; it.pics[k] = await shrink(it.pics[k]); after += String(it.pics[k].src || "").length; }
          items.push(it);
        }
        const id = "L" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
        const tags = Object.assign({}, u.tags, { source: "Teacher" });
        const E = { bee: "library-item", v: 1, id, tags, author: { id: ME.id, name: ME.name }, status: "pending", releaseAt: release, createdAt: now, updatedAt: now,
          fp: libFingerprint(items), variantOf: u.decision === "variant" ? (u.variantOf || null) : null, usedIn: 0, reports: [], items };
        const first = items.find(x => x.type === "q") || items[0];
        made.push({ u, E, ix: { id, grade: tags.grade, subject: tags.subject, discipline: tags.discipline, course: tags.course, unit: tags.unit, standard: tags.standard, type: tags.type,
          difficulty: tags.difficulty, dok: tags.dok, source: tags.source, author: E.author, status: "pending", releaseAt: release, createdAt: now, fp: E.fp, usedIn: 0, variantOf: E.variantOf,
          n: items.filter(x => x.type === "q").length, pic: items.some(x => x.img || x.pics), preview: String((tags.type === "group" ? items[0] : first).text || "").replace(/\s+/g, " ").slice(0, 220), words: libFpText(items).slice(0, 400) } });
      }
      // every question file and the updated index in ONE commit
      const saved = await LIBSTORE.commit(async readAt => {
        const ix = (await readAt("index.json")) || { bee: "library-index", v: 1, items: [] };
        ix.items = ix.items.filter(x => !made.some(m => m.ix.id === x.id)).concat(made.map(m => m.ix)); ix.updatedAt = now;
        const files = { "index.json": ix }; made.forEach(m => { files["q/" + m.E.id + ".json"] = m.E; }); return files;
      }, `Library: ${ME.name} shares ${made.length} question${made.length === 1 ? "" : "s"}`);
      INDEX = saved["index.json"].items; made.forEach(m => { FULL[m.E.id] = Promise.resolve(m.E); });
      made.forEach(m => m.u.items.forEach(it => { it.lib = { id: m.E.id, shared: true, at: Date.now() }; }));
      changed(); $("#libShareModal").classList.remove("open"); drawAcct();
      toast(`📤 Shared ${made.length} ${made.length === 1 ? "question" : "questions"} with the library. ${release ? "Visible after " + SH.date + ", once approved." : "They're waiting for review."}` + (before > after + 50e3 ? ` Pictures made smaller: ${Math.round(before * .75 / 1024)} → ${Math.round(after * .75 / 1024)} KB.` : ""), 7000);
    }catch(e){
      toast("⚠️ Sharing stopped: " + e.message + (made.length ? ` (${made.length} saved before it stopped)` : ""), 8000);
    }finally{ SH.busy = false; if($("#libShareModal").classList.contains("open")) drawShare(); }
  };
  $("#libShKeyAdd").onclick = () => { const k = $("#libShKey").value.trim(); if(!k) return; ME.key = k; saveMe(); drawAcct(); drawShare(); toast("Key saved in this browser. You can share now."); };
  document.querySelectorAll("[data-libshare]").forEach(b => b.onclick = () => { $("#dlMenu").classList.add("hidden"); openShare(); });
  $("#libDlCol").classList.remove("hidden");


  /* ================= 📝 Review, ⚠ reports and ⚙️ settings ================= */
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  function needKey(){ if(ME && ME.key) return false; toast("🔑 Saving to the test library needs your GitHub key: Sign out, then sign in again with the key.", 6000); return true; }
  async function updateEntry(id, fn, msg){
    const saved = await LIBSTORE.commit(async readAt => {
      const E = await readAt("q/" + id + ".json"); if(!E) throw new Error("This question is no longer in the library.");
      fn(E); E.updatedAt = new Date().toISOString();
      const ix = await readAt("index.json"), x = ix.items.find(i => i.id === id);
      if(x) Object.assign(x, { status: E.status, reports: (E.reports || []).length, note: E.note || "", reviewedBy: E.reviewedBy || "" });
      ix.updatedAt = E.updatedAt;
      return { ["q/" + id + ".json"]: E, "index.json": ix };
    }, msg);
    const E = saved["q/" + id + ".json"]; FULL[id] = Promise.resolve(E); INDEX = saved["index.json"].items;
    return E;
  }

  /* ⚠ Report a mistake (any teacher; two different teachers → hidden until a reviewer looks) */
  let REP = null;
  function reportMistake(id){
    if(!ME) return signIn(() => reportMistake(id));
    const e = INDEX.find(x => x.id === id); if(!e) return;
    REP = id; $("#libRepWhat").textContent = e.preview.slice(0, 140); $("#libRepNote").value = ""; openModal("#libRepModal"); setTimeout(() => $("#libRepNote").focus(), 50);
  }
  $("#libRepGo").onclick = async () => {
    const note = $("#libRepNote").value.trim(); if(!note) return toast("Please say what is wrong, so the reviewer can fix it.");
    if(needKey()) return;
    $("#libRepGo").disabled = true;
    try{
      const E = await updateEntry(REP, E => {
        E.reports = (E.reports || []).filter(r => r.by !== ME.id).concat({ by: ME.id, name: ME.name, note, at: new Date().toISOString() });
        if(new Set(E.reports.map(r => r.by)).size >= 2 && E.status === "approved") E.status = "hidden";
      }, `Library: ${ME.name} reports a mistake in ${REP}`);
      $("#libRepModal").classList.remove("open"); drawAcct(); if(!$("#libPane").classList.contains("hidden")) draw();
      toast(E.status === "hidden" ? "Thanks. Two teachers have now reported this question, so it's hidden until a reviewer checks it." : "Thanks. The reviewer for " + E.tags.subject + " will look at it.", 6000);
    }catch(err){ toast("⚠️ " + err.message, 6000); }
    finally{ $("#libRepGo").disabled = false; }
  };

  /* 📝 the review queue */
  const RV = { tab: "pending", open: {} };
  function revLists(){
    const mine = e => canReview(e, ME.id);
    return {
      pending: INDEX.filter(e => e.status === "pending" && mine(e)),
      reported: INDEX.filter(e => (e.status === "hidden" || e.reports) && e.status !== "removed" && e.status !== "returned" && mine(e)),
      returned: INDEX.filter(e => e.status === "returned" && mine(e)),
      approved: INDEX.filter(e => e.status === "approved" && mine(e)).sort((a, b) => String(b.reviewedAt || b.createdAt).localeCompare(String(a.reviewedAt || a.createdAt))).slice(0, 40)
    };
  }
  async function openReview(){
    if(!ME) return signIn(openReview);
    try{ await loadAll(true); }catch(e){ return toast("⚠️ " + e.message, 6000); }
    openModal("#libRevModal"); drawReview();
  }
  function drawReview(){
    const L = revLists(), subs = isAdmin(ME.id) ? "all subjects (admin)" : revSubjects(ME.id).join(", ");
    $("#libRevWho").textContent = `${ME.name} · ${subs}`;
    $("#libRevTabs").innerHTML = [["pending", "Waiting"], ["reported", "Reported"], ["returned", "Sent back"], ["approved", "Approved"]].map(([k, lab]) =>
      `<button type="button" class="lib-rtab${RV.tab === k ? " on" : ""}" data-rt="${k}">${lab} <span class="lib-rn${k === "pending" || k === "reported" ? (L[k].length ? " hot" : "") : ""}">${L[k].length}</span></button>`).join("");
    $("#libRevKey").classList.toggle("hidden", !!ME.key);
    const list = L[RV.tab];
    if(!list.length){ $("#libRevList").innerHTML = `<div class="lib-empty">${{ pending: "Nothing is waiting for review. 🎉", reported: "No reported questions.", returned: "No questions are waiting for their authors.", approved: "Nothing approved yet." }[RV.tab]}</div>`; return; }
    const approved = INDEX.filter(x => x.status === "approved");
    $("#libRevList").innerHTML = list.map(e => {
      const W = words(e.words), sim = approved.filter(x => x.id !== e.id).map(x => ({ x, s: jaccard(W, words(x.words)) })).filter(o => o.s >= .45).sort((a, b) => b.s - a.s).slice(0, 2);
      const dup = approved.find(x => x.id !== e.id && x.fp === e.fp);
      const notes = [
        dup ? `<div class="lib-ck block">= Exactly the same as an approved question: “${esc(dup.preview.slice(0, 90))}”</div>` : "",
        sim.map(o => `<div class="lib-ck decide">≈ ${Math.round(o.s * 100)}% like an approved question: “${esc(o.x.preview.slice(0, 90))}”</div>`).join(""),
        e.variantOf ? `<div class="lib-ck info">Shared as a variant of another library question.</div>` : "",
        e.releaseAt && new Date(e.releaseAt) > new Date() ? `<div class="lib-ck warn">🔒 Other teachers see it only after ${esc(e.releaseAt.slice(0, 10))} (the exam date).</div>` : "",
        e.status === "returned" && e.note ? `<div class="lib-ck warn">✍️ Sent back by ${esc(e.reviewedBy || "a reviewer")}: “${esc(e.note)}”</div>` : ""
      ].join("");
      const btns = {
        pending: `<button type="button" class="btn primary" data-act="approve">✓ Approve</button><button type="button" class="btn" data-act="back">✍️ Send back with a note</button><button type="button" class="btn danger" data-act="remove">Remove</button>`,
        reported: `<button type="button" class="btn primary" data-act="restore">✓ It's fine: restore</button><button type="button" class="btn" data-act="back">✍️ Send back to the author</button><button type="button" class="btn danger" data-act="remove">Remove</button>`,
        returned: `<button type="button" class="btn" data-act="approve">Approve anyway</button><button type="button" class="btn danger" data-act="remove">Remove</button>`,
        approved: `<button type="button" class="btn danger" data-act="remove">Remove from the library</button>`
      }[RV.tab];
      return `<article class="lib-card lib-rev" data-rid="${e.id}">
        <div class="lib-tags"><span class="lib-tag g">${esc(e.grade)}</span><span class="lib-tag">${esc(typeLabel(e.type))}${e.n > 1 ? " · " + e.n + " questions" : ""}</span><span class="lib-tag">${esc(e.course)}</span>${e.standard ? `<span class="lib-tag mono">${esc(e.standard)}</span>` : ""}<span class="lib-tag">${cap(e.difficulty)}</span>${e.dok ? `<span class="lib-tag">DOK ${esc(e.dok)}</span>` : ""}<span class="lib-rby">From ${esc(e.author && e.author.name || "?")} · ${esc(String(e.createdAt || "").slice(0, 10))}</span></div>
        ${(RV.tab === "reported" ? `<div class="lib-reps" data-reps="${e.id}">Loading the reports…</div>` : "")}
        ${notes}
        <div class="lib-body"><div class="lib-pv">${esc(e.preview)}</div></div>
        <div class="lib-backbox hidden"><textarea class="lib-in" rows="2" placeholder="What should the author fix? e.g. The answer key says B but it should be C."></textarea><button type="button" class="btn primary" data-act="backgo">Send back</button></div>
        <div class="lib-rbtns">${btns}</div>
      </article>`;
    }).join("");
    list.forEach(e => entry(e.id).then(E => {
      const c = $("#libRevList").querySelector(`[data-rid="${e.id}"]`); if(!c || !E) return;
      c.querySelector(".lib-body").innerHTML = entryHTML(E, true);
      const r = c.querySelector(".lib-reps"); if(r) r.innerHTML = (E.reports || []).map(x => `<div class="lib-ck block">⚠ ${esc(x.name)}: “${esc(x.note)}”</div>`).join("") || "";
    }).catch(() => {}));
  }
  $("#libRevModal").addEventListener("click", async e => {
    const t = e.target.closest("[data-rt]"); if(t){ RV.tab = t.dataset.rt; drawReview(); return; }
    if(e.target.id === "libRevKeyAdd"){ const k = $("#libRevKeyIn").value.trim(); if(k){ ME.key = k; saveMe(); drawReview(); toast("Key saved in this browser."); } return; }
    const a = e.target.closest("[data-act]"); if(!a) return;
    const card = a.closest("[data-rid]"), id = card.dataset.rid, act = a.dataset.act;
    if(act === "back"){ card.querySelector(".lib-backbox").classList.toggle("hidden"); card.querySelector("textarea").focus(); return; }
    if(needKey()) return;
    if(act === "remove" && !confirm("Remove this question from the library? Teachers will no longer find it. (Exams that already use it keep their copy.)")) return;
    const note = act === "backgo" ? card.querySelector("textarea").value.trim() : "";
    if(act === "backgo" && !note) return toast("Write a short note so the author knows what to fix.");
    card.querySelectorAll("button").forEach(b => { b.disabled = true; });
    const now = new Date().toISOString();
    try{
      await updateEntry(id, E => {
        if(act === "approve" || act === "restore"){ E.status = "approved"; E.reports = act === "restore" ? [] : E.reports; E.note = ""; }
        if(act === "backgo"){ E.status = "returned"; E.note = note; }
        if(act === "remove") E.status = "removed";
        E.reviewedBy = ME.name; E.reviewedAt = now;
      }, `Library: ${ME.name} ${{ approve: "approves", restore: "restores", backgo: "sends back", remove: "removes" }[act]} ${id}`);
      const x = INDEX.find(i => i.id === id); if(x) x.reviewedAt = now;
      toast({ approve: "✓ Approved: teachers can now find it.", restore: "✓ Restored: the reports are cleared.", backgo: "✍️ Sent back: the author sees your note in My shared questions.", remove: "Removed from the library." }[act], 4500);
      drawReview(); drawAcct();
    }catch(err){ toast("⚠️ " + err.message, 6000); card.querySelectorAll("button").forEach(b => { b.disabled = false; }); }
  });

  /* ⚙️ Library settings: Jishnu (admin) assigns the reviewers of each subject */
  let DRAFT = null;
  async function openSettings(){
    if(!ME || !isAdmin(ME.id)) return toast("Only the admin can change the library settings.");
    try{ await loadAll(true); }catch(e){ return toast("⚠️ " + e.message, 6000); }
    DRAFT = JSON.parse(JSON.stringify(SET)); DRAFT.reviewers = DRAFT.reviewers || {};
    openModal("#libSetModal"); drawSettings();
  }
  function drawSettings(){
    const subj = {}; (CUR.grades || []).forEach(g => g.courses.forEach(c => { (subj[c.subject] = subj[c.subject] || new Set()).add(gradeNum(g.grade)); }));
    const names = Object.keys(subj).sort(), people = (DRAFT.people || []).slice().sort((a, b) => a.name.localeCompare(b.name));
    const span = set => { const a = [...set].sort((x, y) => x - y); return a.length > 1 && a[a.length - 1] - a[0] === a.length - 1 ? a[0] + "–" + a[a.length - 1] : a.join(", "); };
    const none = names.filter(n => !((DRAFT.reviewers[n] || {}).reviewers || []).length);
    $("#libSetWarn").innerHTML = none.length ? `⚠️ No reviewer yet for <b>${esc(none.join(", "))}</b>: questions in these subjects go to the admin.` : "";
    $("#libSetWarn").classList.toggle("hidden", !none.length);
    $("#libSetBody").innerHTML = names.map(n => {
      const R = DRAFT.reviewers[n] || { reviewers: [], backup: "" }, wait = INDEX.filter(e => e.subject === n && e.status === "pending").length;
      return `<tr data-sub="${esc(n)}"><th scope="row">${esc(n)}</th><td>${span(subj[n])}</td>
        <td><div class="lib-revs">${(R.reviewers || []).map(id => `<span class="lib-pill">${esc(personName(id))}<button type="button" aria-label="Remove ${esc(personName(id))}" data-rm="${esc(id)}">×</button></span>`).join("") || `<span class="lib-none">None</span>`}
          <select class="lib-in lib-addrev" aria-label="Add a reviewer for ${esc(n)}"><option value="">＋ Add…</option>${people.filter(p => !(R.reviewers || []).includes(p.id)).map(p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join("")}</select></div></td>
        <td><select class="lib-in lib-backup" aria-label="Backup reviewer for ${esc(n)}"><option value="">Admin</option>${people.map(p => `<option value="${esc(p.id)}"${R.backup === p.id ? " selected" : ""}>${esc(p.name)}</option>`).join("")}</select></td>
        <td class="${wait ? "lib-hotc" : ""}">${wait}</td></tr>`;
    }).join("");
    $("#libSetKey").classList.toggle("hidden", !!ME.key);
  }
  $("#libSetModal").addEventListener("change", e => {
    const tr = e.target.closest("[data-sub]"); if(!tr) return; const n = tr.dataset.sub, R = DRAFT.reviewers[n] = DRAFT.reviewers[n] || { reviewers: [], backup: "" };
    if(e.target.classList.contains("lib-addrev") && e.target.value){ R.reviewers = (R.reviewers || []).concat(e.target.value); drawSettings(); }
    if(e.target.classList.contains("lib-backup")){ R.backup = e.target.value; }
  });
  $("#libSetModal").addEventListener("click", e => {
    const rm = e.target.closest("[data-rm]"); if(rm){ const n = rm.closest("[data-sub]").dataset.sub; DRAFT.reviewers[n].reviewers = DRAFT.reviewers[n].reviewers.filter(x => x !== rm.dataset.rm); drawSettings(); return; }
    if(e.target.id === "libSetKeyAdd"){ const k = $("#libSetKeyIn").value.trim(); if(k){ ME.key = k; saveMe(); drawSettings(); toast("Key saved in this browser."); } }
  });
  $("#libSetSave").onclick = async () => {
    if(needKey()) return;
    $("#libSetSave").disabled = true;
    try{ DRAFT.updatedAt = new Date().toISOString(); DRAFT.updatedBy = ME.id;
      const d = DRAFT; await LIBSTORE.commit(async () => ({ "settings.json": d }), `Library settings: reviewers updated by ${ME.name}`); SET = d; DRAFT = null;
      $("#libSetModal").classList.remove("open"); drawAcct(); toast("⚙️ Reviewers saved.");
    }catch(err){ toast("⚠️ " + err.message, 6000); }
    finally{ $("#libSetSave").disabled = false; }
  };

  drawAcct();
  loadAll().then(drawAcct).catch(() => {});
})();
