/* ---------------- 📚 BEE Library: the school's shared question bank ----------------
   Switched on only when the page sets window.BEE_LIB. The live BEE doesn't, so nothing here runs there.
     BEE_LIB = { mode: "github", owner, repo, branch: "library-data" }                    → TEST library (made-up questions)
     BEE_LIB = { mode: "sharepoint", tenantId, clientId, siteUrl }                          → the school's SharePoint library
   Everything that knows WHERE the library lives is in the two "backends" below (makeGitHub, makeSharePoint).
   The screens (drawer, share, review, settings) only talk to BACK, so they work the same on both. */
const LIB = window.BEE_LIB || null;

/* the same fingerprint as the library seed: lower case, letters and digits only, options sorted → FNV-1a + length */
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
// a question's row in the list, from its file (🩺 the library check rebuilds lost rows with it)
function libIxOf(E){
  const t = E.tags || {}, items = E.items || [], first = items.find(x => x.type === "q") || items[0] || {};
  return { id: E.id, grade: t.grade || "", subject: t.subject || "", discipline: t.discipline || "", course: t.course || "", unit: t.unit || "", topic: t.topic || "", standard: t.standard || "", type: t.type || "short",
    difficulty: t.difficulty || "", dok: t.dok || "", author: E.author || { id: "", name: "" }, status: E.status || "pending", releaseAt: E.releaseAt || null, createdAt: E.createdAt || new Date().toISOString(),
    fp: E.fp || libFingerprint(items), usedIn: E.usedIn || 0, variantOf: E.variantOf || null, reviewedBy: E.reviewedBy || "", reviewedAt: E.reviewedAt || null, note: E.note || "", reports: (E.reports || []).length,
    n: items.filter(x => x.type === "q").length || 1, pic: items.some(x => x.img || x.pics), preview: String((t.type === "group" ? items[0] : first).text || "").replace(/\s+/g, " ").slice(0, 220), words: libFpText(items).slice(0, 400) };
}
function libFingerprint(items){
  const t = libFpText(items), b = new TextEncoder().encode(t); let h = 0x811c9dc5;
  for(const x of b){ h ^= x; h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, "0") + "-" + t.length.toString(16);
}

if(LIB) (() => {
  const MODE = LIB.mode === "sharepoint" ? "sharepoint" : "github";
  if(MODE === "sharepoint" && $("#libTestTag")) $("#libTestTag").remove();   // the school's real library (the test copies say TEST in their banner)
  const PAGE = 30;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const initials = n => String(n || "?").split(/\s+/).filter(Boolean).map(w => w[0]).join("").replace(/\./g, "").slice(0, 2).toUpperCase();

  /* ======================= who is signed in =======================
     github (test):  pick a made-up person; a GitHub key (kept in this browser) is needed to save
     sharepoint:     "Sign in with Microsoft" (the school account), through MSAL */
  const TEST_USERS = [
    { id: "jsuresh", name: "Jishnu Suresh", note: "admin · assigns reviewers" },
    { id: "klee", name: "K. Lee", note: "reviewer · English" },
    { id: "amartin", name: "A. Martin", note: "reviewer · Mathematics" },
    { id: "teacher", name: "Test Teacher", note: "an everyday teacher" }
  ];
  const ME_K = "bee.lib.me";
  let ME = null; try{ ME = JSON.parse(localStorage.getItem(ME_K) || "null"); }catch(_){}
  if(ME && (MODE === "sharepoint") !== !!ME.ms) ME = null;   // a test person can't carry over into SharePoint, or back
  const saveMe = () => { try{ ME ? localStorage.setItem(ME_K, JSON.stringify(ME)) : localStorage.removeItem(ME_K); }catch(_){} };
  const canSave = () => !!ME && (MODE === "sharepoint" || !!ME.key);
  // 📥 imported exams wait, approved but "held", until the admin releases them (a release date far in the future)
  const HOLD = "2100-01-01T00:00:00.000Z", isHeld = e => !!(e && e.releaseAt && String(e.releaseAt).slice(0, 4) >= "2100");

  const SCOPES = ["User.Read", "https://graph.microsoft.com/Sites.Selected"];
  const MS = {
    app: null, account: null,
    async ready(){
      if(LIB.fake) return;                                   // tests: a fake token, no Microsoft
      if(this.app) return;
      if(!window.msal) await new Promise((res, rej) => { const s = document.createElement("script"); s.src = "vendor/msal-browser.min.js"; s.onload = res; s.onerror = () => rej(new Error("The Microsoft sign-in couldn't load. Check the internet connection.")); document.head.appendChild(s); });
      this.app = new msal.PublicClientApplication({ auth: { clientId: LIB.clientId, authority: "https://login.microsoftonline.com/" + LIB.tenantId, redirectUri: new URL(LIB.redirectUri || "auth.html", location.href).href },
        cache: { cacheLocation: "localStorage" } });
      await this.app.initialize();
      this.account = this.app.getAllAccounts()[0] || null;
    },
    async signIn(){
      if(LIB.fake){ return { id: LIB.fake.user.id, name: LIB.fake.user.name, ms: true }; }
      await this.ready();
      const r = await this.app.loginPopup({ scopes: SCOPES, prompt: "select_account" });
      this.account = r.account; this.app.setActiveAccount(r.account);
      return { id: String(r.account.username || "").toLowerCase(), name: r.account.name || r.account.username, ms: true };
    },
    async token(){
      if(LIB.fake) return LIB.fake.token;
      if(this._tok && this._tok.exp > Date.now() + 120e3) return this._tok.v;   // ⚡ one token for many requests
      if(this._tokP) return this._tokP;
      this._tokP = this._token().then(r => { this._tok = r; return r.v; }).finally(() => { this._tokP = null; });
      return this._tokP;
    },
    async _token(){
      await this.ready();
      const account = this.account || this.app.getAllAccounts()[0];
      if(!account) throw new Error("Please sign in with your school Microsoft account.");
      const pack = r => ({ v: r.accessToken, exp: r.expiresOn ? +new Date(r.expiresOn) : Date.now() + 30 * 60e3 });
      try{ return pack(await this.app.acquireTokenSilent({ scopes: SCOPES, account })); }
      catch(_){ return pack(await this.app.acquireTokenPopup({ scopes: SCOPES, account })); }
    },
    async signOut(){ this._tok = null; if(LIB.fake || !this.app) return; const a = this.account || this.app.getAllAccounts()[0]; if(a) try{ await this.app.clearCache({ account: a }); }catch(_){} this.account = null; }
  };

  /* ======================= backends =======================
     A "summary" is one row of the library: { id, grade, subject, discipline, course, unit, standard, type, difficulty, dok,
       author:{id,name}, status, releaseAt, createdAt, fp, usedIn, reports, note, reviewedBy, reviewedAt, variantOf, n, pic, preview, words }
     An "entry" is the whole question: { id, tags, author, status, ..., items: [BEE items] }
     find(Q, want) → { items, more }   Q = { course, subject, grades[], statuses[], authorId, extra(summary) → bool }

     ⚠️ RULE FOR THE SHAREPOINT VERSION (decided 12 Dec 2026): never ask for "everything".
     A list holds up to 30 million items, but any query that touches more than 5,000 items hits SharePoint's
     list view threshold and fails. So: indexed columns (grade, subject, course, status, author, fp, reports, reviewedAt);
     every request filters on indexed columns, most selective first, and fetches pages of 100 until a page of 30 is full;
     counts, duplicate and similar checks use filtered queries too; pictures are separate files loaded only when shown.
     The GitHub test library's single index.json is for the small TEST library only. */

  function makeGitHub(){
    const OWNER = LIB.owner, REPO = LIB.repo, BRANCH = LIB.branch;
    if(BRANCH !== "library-data") throw new Error("BEE Library: refusing to use any branch but library-data");
    let INDEX = [];
    const api = p => `https://api.github.com/repos/${OWNER}/${REPO}/contents/${p}`, raw = p => `https://raw.githubusercontent.com/${OWNER}/${REPO}/${BRANCH}/${p}`;
    async function read(path){
      let r;
      if(ME && ME.key) r = await fetch(api(path) + "?ref=" + BRANCH, { headers: { Authorization: "Bearer " + ME.key, Accept: "application/vnd.github.raw+json" }, cache: "no-store" });
      else r = await fetch(raw(path) + "?t=" + Date.now(), { cache: "no-store" });
      if(r.status === 404) return null;
      if(r.status === 401) throw new Error("GitHub didn't accept the key. Sign out and sign in again with a new key.");
      if(!r.ok) throw new Error("The library couldn't be reached (" + r.status + ").");
      return r.json();
    }
    // ⚡ one action = one commit: all its files together in 5 requests; if someone saved meanwhile, start again
    async function commit(build, message){
      if(!canSave()) throw new Error("Saving to the test library needs your GitHub key (Sign in).");
      const H = { Authorization: "Bearer " + ME.key, Accept: "application/vnd.github+json" }, G = `https://api.github.com/repos/${OWNER}/${REPO}/git/`;
      const j = async (r, what) => { if(!r.ok) throw Object.assign(new Error(what + " failed (" + r.status + ")."), { status: r.status }); return r.json(); };
      for(let tries = 0; ; tries++){
        const head = (await j(await fetch(G + "ref/heads/" + BRANCH, { headers: H, cache: "no-store" }), "Reading the library")).object.sha;
        const readAt = async path => { const r = await fetch(api(path) + "?ref=" + head, { headers: Object.assign({}, H, { Accept: "application/vnd.github.raw+json" }), cache: "no-store" }); if(r.status === 404) return null; return j(r, "Reading " + path); };
        const files = await build(readAt);
        const base = (await j(await fetch(G + "commits/" + head, { headers: H }), "Reading the library")).tree.sha;
        const tree = (await j(await fetch(G + "trees", { method: "POST", headers: H, body: JSON.stringify({ base_tree: base, tree: Object.entries(files).map(([path, o]) => ({ path, mode: "100644", type: "blob", content: JSON.stringify(o, null, 1) })) }) }), "Saving")).sha;
        const c = (await j(await fetch(G + "commits", { method: "POST", headers: H, body: JSON.stringify({ message, tree, parents: [head] }) }), "Saving")).sha;
        const r = await fetch(G + "refs/heads/" + BRANCH, { method: "PATCH", headers: H, body: JSON.stringify({ sha: c, force: false }) });
        if(r.ok) return files;
        if(r.status === 422 && tries < 3){ await sleep(400 + Math.random() * 600); continue; }
        await j(r, "Saving");
      }
    }
    const sortUsed = (a, b) => (b.usedIn || 0) - (a.usedIn || 0) || String(b.createdAt).localeCompare(String(a.createdAt));
    const inQ = (e, Q) => (!Q.course || e.course === Q.course) && (!Q.subject || e.subject === Q.subject) && (!Q.grades || !Q.grades.length || Q.grades.includes(e.grade))
      && (!Q.statuses || Q.statuses.includes(e.status)) && (!Q.authorId || (e.author && e.author.id === Q.authorId));
    return {
      kind: "github",
      async meta(){ const [c, ix, st] = await Promise.all([read("curriculum.json"), read("index.json"), read("settings.json")]); INDEX = (ix && ix.items) || []; return { curriculum: c, settings: st }; },
      async find(Q, want){ const all = INDEX.filter(e => inQ(e, Q) && (!Q.extra || Q.extra(e))).sort(sortUsed); return { items: all.slice(0, want), more: all.length > want, total: all.length }; },
      async get(id){ return read("q/" + id + ".json"); },
      async summaries(ids){ return INDEX.filter(e => ids.includes(e.id)); },
      async byFp(fp){ const m = INDEX.filter(e => e.fp === fp); return m.find(e => e.status !== "removed") || m[0] || null; },
      async pool(course, subject){ return INDEX.filter(e => (course ? e.course === course : e.subject === subject) && (e.status === "approved" || e.status === "pending")); },
      async share(made){
        const now = new Date().toISOString();
        const saved = await commit(async readAt => {
          const ix = (await readAt("index.json")) || { bee: "library-index", v: 1, items: [] };
          ix.items = ix.items.filter(x => !made.some(m => m.ix.id === x.id)).concat(made.map(m => m.ix)); ix.updatedAt = now;
          const files = { "index.json": ix }; made.forEach(m => { files["q/" + m.E.id + ".json"] = m.E; }); return files;
        }, `Library: ${ME.name} shares ${made.length} question${made.length === 1 ? "" : "s"}`);
        INDEX = saved["index.json"].items;
      },
      async update(id, fn, msg){
        const saved = await commit(async readAt => {
          const E = await readAt("q/" + id + ".json"); if(!E) throw new Error("This question is no longer in the library.");
          fn(E); E.updatedAt = new Date().toISOString();
          const ix = await readAt("index.json"), x = ix.items.find(i => i.id === id);
          if(x) Object.assign(x, { status: E.status, reports: (E.reports || []).length, note: E.note || "", reviewedBy: E.reviewedBy || "", reviewedAt: E.reviewedAt || "" });
          ix.updatedAt = E.updatedAt;
          return { ["q/" + id + ".json"]: E, "index.json": ix };
        }, msg);
        INDEX = saved["index.json"].items; return saved["q/" + id + ".json"];
      },
      async saveSettings(d, msg){ await commit(async () => ({ "settings.json": d }), msg || `Library settings: reviewers updated by ${ME.name}`); },
      async broken(){ return false; },
      async prefetchFps(){},
      async health(){ const ix = (await read("index.json")) || { items: [] }; const live = ix.items.filter(x => x.status !== "removed"); const lost = [];
        for(const x of live){ const E = await read("q/" + x.id + ".json").catch(() => null); if(!E) lost.push(Object.assign({}, x, { why: "missing" })); }
        return { rows: live.length, files: live.length - lost.length, lost, orphans: [] }; },
      async restoreRow(){ throw new Error("Not needed in the test library."); },
      async hideList(){ return true; },
      async saveCurriculum(cur){ await commit(async () => ({ "curriculum.json": cur }), `Library: ${ME.name} updates courses, units and topics (v${cur.v || "?"})`); },
      async release(at){
        let n = 0;
        const saved = await commit(async readAt => {
          const ix = await readAt("index.json"); n = 0;
          ix.items.forEach(x => { if(x.reviewedAt === at && isHeld(x)){ x.releaseAt = null; n++; } }); ix.updatedAt = new Date().toISOString();
          return { "index.json": ix };
        }, `Library: ${ME.name} releases imported exam questions`);
        INDEX = saved["index.json"].items; return n;
      },
      async queue(){
        const by = st => INDEX.filter(e => e.status === st);
        return { pending: by("pending"), reported: INDEX.filter(e => (e.status === "hidden" || e.reports) && !["removed", "returned"].includes(e.status)), returned: by("returned"),
          approved: by("approved").sort((a, b) => String(b.reviewedAt || b.createdAt).localeCompare(String(a.reviewedAt || a.createdAt))).slice(0, 40) };
      },
      async pending(){ return INDEX.filter(e => e.status === "pending" || (e.status === "hidden" && e.reports)); },
      used(){}
    };
  }

  function makeSharePoint(){
    const GR = "https://graph.microsoft.com/v1.0", FOLDER = "BEE Library", LISTNAME = "BEE Questions";
    let site = null, list = null; const ITEM = {}, CURSORS = {};   // libId → list item id; query → { rows, next, done }
    const friendly = (st, m) => st === 401 ? "Your sign-in has expired: sign in again." : st === 403 ? "You're not in the BEE Library yet: ask the Library admin (Jishnu) to add you. Everything else in BEE works as before." :
      st === 429 || st === 503 ? "SharePoint is busy: try again in a moment." : "SharePoint error " + st + (m ? ": " + m : "");
    // ⚡ at most 6 requests at a time: SharePoint slows down (429) whoever sends bursts
    let RUN = 0; const WAITQ = [];
    const slot = () => RUN < 6 ? (RUN++, Promise.resolve()) : new Promise(r => WAITQ.push(r));
    const free = () => { const n = WAITQ.shift(); if(n) n(); else RUN--; };
    async function g(path, opt){ await slot(); try{ return await g1(path, opt); } finally{ free(); } }
    async function g1(path, opt){
      opt = opt || {};
      for(let tries = 0; ; tries++){
        const H = Object.assign({ Authorization: "Bearer " + await MS.token() }, opt.body !== undefined && !opt.raw ? { "Content-Type": "application/json" } : {}, opt.headers || {});
        const r = await fetch(path.startsWith("http") ? path : GR + path, { method: opt.method || "GET", headers: H, body: opt.raw ? opt.body : opt.body !== undefined ? JSON.stringify(opt.body) : undefined });
        if((r.status === 429 || r.status === 503) && tries < 3){ await sleep((+r.headers.get("Retry-After") || 2) * 1000); continue; }   // SharePoint asks us to slow down
        if(r.status === 404 && opt.allow404) return null;
        if(!r.ok){ let m = ""; try{ m = (await r.json()).error.message; }catch(_){} throw Object.assign(new Error(friendly(r.status, m)), { status: r.status }); }
        if(r.status === 204) return null;
        if(opt.blob) return r.blob();
        const txt = await r.text(); if(!txt.trim()) return null;   // some answers have no body
        try{ return JSON.parse(txt); }catch(_){ throw new Error("SharePoint sent an answer BEE couldn't read (" + (opt.method || "GET") + "). Try again."); }
      }
    }
    // up to 20 requests in one round trip (Graph JSON batching)
    async function batch(reqs){
      const out = [];
      for(let i = 0; i < reqs.length; i += 20){
        const part = reqs.slice(i, i + 20).map((q, k) => Object.assign({ id: String(k + 1) }, q, q.body !== undefined ? { headers: Object.assign({ "Content-Type": "application/json" }, q.headers || {}) } : {}));
        const r = await g("/$batch", { method: "POST", body: { requests: part } });
        const bad = r.responses.find(x => x.status >= 400);
        if(bad) throw new Error(friendly(bad.status, bad.body && bad.body.error && bad.body.error.message));
        out.push(...r.responses.sort((a, b) => +a.id - +b.id));
      }
      return out;
    }
    const file = p => `/sites/${site}/drive/root:/${encodeURIComponent(FOLDER)}/${p.split("/").map(encodeURIComponent).join("/")}:/content`;
    const EMPTY = "This question's content didn't save when it was shared (a BEE bug, now fixed). Send it back so the author shares it again, or remove it.";
    async function getJSON(p){
      const b = await g(file(p), { allow404: true, blob: true }); if(!b) return null;
      const txt = (await b.text()).replace(/^\uFEFF/, "");
      if(!txt.trim()) throw Object.assign(new Error(EMPTY), { empty: true });
      try{ let o = JSON.parse(txt); if(typeof o === "string") o = JSON.parse(o); return o; }catch(_){ throw Object.assign(new Error(EMPTY), { empty: true }); }
    }
    const putJSON = (p, o) => g(file(p), { method: "PUT", raw: true, body: JSON.stringify(o, null, 1), headers: { "Content-Type": "application/json" } });
    async function ids(){
      if(site && list) return;
      const u = new URL(LIB.siteUrl);
      site = (await g(`/sites/${u.hostname}:${u.pathname.replace(/\/$/, "")}?$select=id`)).id;
      const L = await g(`/sites/${site}/lists?$select=id,displayName&$top=200`);
      const it = (L.value || []).find(x => x.displayName === LISTNAME); list = it ? it.id : null;
    }
    // columns of the list; "ix" = indexed (these are the only ones BEE ever filters on)
    const COLS = [["LibId", "text", 1], ["Grade", "text", 1], ["Subject", "text", 1], ["Discipline", "text"], ["Course", "text", 1], ["Unit", "text"], ["Standard", "text"], ["QType", "text"],
      ["Difficulty", "text"], ["Dok", "number"], ["Topic", "text"], ["Status", "text", 1], ["AuthorId", "text", 1], ["AuthorName", "text"], ["ReleaseAt", "dateTime"], ["Fp", "text", 1], ["Words", "note"],
      ["Preview", "note"], ["UsedIn", "number"], ["Reports", "number", 1], ["Note", "note"], ["ReviewedBy", "text"], ["ReviewedAt", "dateTime", 1], ["VariantOf", "text"], ["N", "number"],
      ["Pic", "boolean"], ["CreatedIso", "dateTime"]];
    const SEL = COLS.map(c => c[0]).join(",");   // (a column the list doesn't have is simply not returned)
    const colDef = ([name, t, ix]) => Object.assign({ name, indexed: !!ix }, t === "note" ? { text: { allowMultipleLines: true } } : { [t]: {} });
    let HAS = null;   // columns the list really has (older lists were made before Topic existed)
    const keep = o => { if(HAS) Object.keys(o).forEach(k => { if(k !== "Title" && !HAS.has(k)) delete o[k]; }); return o; };
    const toFields = x => keep({ Title: x.id, Topic: x.topic || "", LibId: x.id, Grade: x.grade, Subject: x.subject, Discipline: x.discipline || "", Course: x.course, Unit: x.unit || "", Standard: x.standard || "", QType: x.type,
      Difficulty: x.difficulty, Dok: x.dok ? +x.dok : null, Status: x.status, AuthorId: x.author.id, AuthorName: x.author.name, ReleaseAt: x.releaseAt || null, Fp: x.fp, Words: x.words, Preview: x.preview,
      UsedIn: x.usedIn || 0, Reports: x.reports || 0, Note: x.note || "", ReviewedBy: x.reviewedBy || "", ReviewedAt: x.reviewedAt || null, VariantOf: x.variantOf || "", N: x.n, Pic: !!x.pic, CreatedIso: x.createdAt });
    const fromRow = r => { const f = r.fields || {}; ITEM[f.LibId] = r.id;
      return { id: f.LibId, grade: f.Grade, subject: f.Subject, discipline: f.Discipline || "", course: f.Course, unit: f.Unit || "", topic: f.Topic || "", standard: f.Standard || "", type: f.QType, difficulty: f.Difficulty,
        dok: f.Dok || "", status: f.Status, author: { id: f.AuthorId, name: f.AuthorName }, releaseAt: f.ReleaseAt || null, fp: f.Fp, words: f.Words || "", preview: f.Preview || "", usedIn: f.UsedIn || 0,
        reports: f.Reports || 0, note: f.Note || "", reviewedBy: f.ReviewedBy || "", reviewedAt: f.ReviewedAt || "", variantOf: f.VariantOf || null, n: f.N || 1, pic: !!f.Pic, createdAt: f.CreatedIso || r.createdDateTime }; };
    const q = v => "'" + String(v).replace(/'/g, "''") + "'";
    const any = (col, vals) => vals.length === 1 ? `fields/${col} eq ${q(vals[0])}` : "(" + vals.map(v => `fields/${col} eq ${q(v)}`).join(" or ") + ")";
    // the filter, most selective first; refuses to ask for "everything"
    function filterOf(Q){
      const p = [];
      if(Q.fp) p.push(`fields/Fp eq ${q(Q.fp)}`);
      if(Q.fps) p.push(any("Fp", Q.fps));
      if(Q.libIds) p.push(any("LibId", Q.libIds));
      if(Q.course) p.push(`fields/Course eq ${q(Q.course)}`);
      if(Q.authorId) p.push(`fields/AuthorId eq ${q(Q.authorId)}`);
      if(Q.subject) p.push(`fields/Subject eq ${q(Q.subject)}`);
      if(Q.grades && Q.grades.length) p.push(any("Grade", Q.grades));
      if(Q.reviewedSince) p.push(`fields/ReviewedAt ge ${q(Q.reviewedSince)}`);
      if(Q.reviewedBefore) p.push(`fields/ReviewedAt lt ${q(Q.reviewedBefore)}`);
      if(Q.reportsAbove !== undefined) p.push(`fields/Reports gt ${Q.reportsAbove}`);
      const narrow = p.length > 0;
      if(Q.statuses && Q.statuses.length) p.push(any("Status", Q.statuses));
      if(!narrow && !Q.statusOnlyOK) throw Object.assign(new Error("Choose a grade, subject or course first."), { needFilter: true });
      return p.join(" and ");
    }
    async function rows(Q, want){
      await ids(); if(!list) return { items: [], more: false };
      const key = filterOf(Q) + "|" + (Q.tag || ""), C = CURSORS[key] = CURSORS[key] || { rows: [], next: null, done: false, started: false };
      const keep = r => !Q.extra || Q.extra(r);
      let guard = 0;
      while(C.rows.filter(keep).length < want && !C.done && guard++ < 20){
        const url = C.next || `/sites/${site}/lists/${list}/items?$expand=fields($select=${SEL})&$filter=${encodeURIComponent(filterOf(Q))}&$top=100`;
        const r = await g(url); C.rows.push(...(r.value || []).map(fromRow)); C.next = r["@odata.nextLink"] || null; C.done = !C.next;
      }
      const all = C.rows.filter(keep);
      return { items: all.slice(0, want), more: all.length > want || !C.done };
    }
    const FPS = {};
    const forget = () => { Object.keys(CURSORS).forEach(k => delete CURSORS[k]); Object.keys(FPS).forEach(k => delete FPS[k]); };
    // pictures live in their own files: bee-pic:pics/<name>.jpg inside the question; turned back into pictures when needed
    const PIC = {};
    async function picData(path){
      if(!PIC[path]) PIC[path] = g(file(path), { blob: true }).then(b => new Promise(res => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(b); }));
      return PIC[path];
    }
    async function resolvePics(E){
      const fix = async img => { if(img && String(img.src || "").startsWith("bee-pic:")) img.src = await picData(img.src.slice(8)); };
      for(const it of E.items){ await fix(it.img); for(const k of Object.keys(it.pics || {})) await fix(it.pics[k]); }
      return E;
    }
    async function upPics(E){
      const jobs = []; let k = 0;
      const one = img => { if(!img || !String(img.src || "").startsWith("data:")) return; const name = `pics/${E.id}-${++k}.${/^data:image\/png/.test(img.src) ? "png" : "jpg"}`, src = img.src; img.src = "bee-pic:" + name;
        jobs.push(async () => { const b = await (await fetch(src)).blob(); await g(file(name), { method: "PUT", raw: true, body: b, headers: { "Content-Type": b.type } }); }); };
      E.items.forEach(it => { one(it.img); Object.values(it.pics || {}).forEach(one); });
      for(let i = 0; i < jobs.length; i += 4) await Promise.all(jobs.slice(i, i + 4).map(f => f()));
    }
    // ⚡ the subject list (≈0.5 MB) stays on this device until its file on SharePoint changes
    async function curriculum(){
      const K = "beeLibCur:" + LIB.siteUrl;
      let meta = null; try{ meta = await g(`/sites/${site}/drive/root:/${encodeURIComponent(FOLDER)}/curriculum.json?$select=eTag`, { allow404: true }); }catch(_){}
      try{ const c = JSON.parse(localStorage.getItem(K) || "null"); if(c && meta && c.eTag === meta.eTag) return c.cur; }catch(_){}
      const cur = await getJSON("curriculum.json");
      try{ if(cur && meta) localStorage.setItem(K, JSON.stringify({ eTag: meta.eTag, cur })); }catch(_){}
      return cur;
    }
    async function itemId(libId){ if(!ITEM[libId]) await rows({ libIds: [libId], tag: "one" }, 1); if(!ITEM[libId]) throw new Error("This question is no longer in the library."); return ITEM[libId]; }
    return {
      kind: "sharepoint",
      async meta(){
        await ids();
        if(!list) return { setupNeeded: true };
        const [c, st, cols] = await Promise.all([curriculum(), getJSON("settings.json"), HAS ? null : g(`/sites/${site}/lists/${list}/columns?$select=name&$top=200`).catch(() => null)]);
        if(cols && cols.value) HAS = new Set(cols.value.map(x => x.name));
        return { curriculum: c, settings: st, missingCols: HAS ? COLS.filter(x => !HAS.has(x[0])).map(x => x[0]) : [] };
      },
      // admin: new courses / units / topics, and any column the list is missing (e.g. Topic)
      async saveCurriculum(cur){
        await ids(); const have = new Set(((await g(`/sites/${site}/lists/${list}/columns?$select=name&$top=200`)).value || []).map(x => x.name));
        for(const c of COLS.filter(x => !have.has(x[0]))) await g(`/sites/${site}/lists/${list}/columns`, { method: "POST", body: colDef(c) });
        HAS = null; await putJSON("curriculum.json", cur);
      },
      // first use (admin): the list with its indexed columns, the folder, the subject list and the settings
      async setup(curriculum, settings){
        await ids();
        if(!list) list = (await g(`/sites/${site}/lists`, { method: "POST", body: { displayName: LISTNAME, list: { template: "genericList" }, columns: COLS.map(colDef) } })).id;
        await putJSON("curriculum.json", curriculum); await putJSON("settings.json", settings);
      },
      find: rows,
      async get(id){ const E = await getJSON("q/" + id + ".json"); return E ? resolvePics(E) : null; },
      async summaries(libIds){ return libIds.length ? (await rows({ libIds: libIds.slice(0, 20), statuses: [], tag: "ids" + libIds.length }, 20)).items : []; },
      async byFp(fp){ if(fp in FPS) return FPS[fp]; const m = (await rows({ fp, tag: "fp" }, 5)).items; return m.find(e => e.status !== "removed") || m[0] || null; },
      // ⚡ To library: the duplicate check for every question, 12 fingerprints per query
      async prefetchFps(fps){ fps = [...new Set(fps)].filter(f => !(f in FPS));
        for(let i = 0; i < fps.length; i += 12){ const part = fps.slice(i, i + 12), r = await rows({ fps: part, statuses: [], tag: "fps" + Date.now() + i }, 100);
          part.forEach(f => { const m = r.items.filter(x => x.fp === f); FPS[f] = m.find(x => x.status !== "removed") || m[0] || null; }); } },
      async pool(course, subject){ return (await rows(course ? { course, statuses: ["approved", "pending"], tag: "pool" } : { subject, statuses: ["approved", "pending"], tag: "pool" }, 500)).items; },
      async share(made){
        await ids();
        for(const m of made) await upPics(m.E);
        // question files: one direct upload each (a file upload inside a $batch arrives EMPTY on SharePoint)
        for(let i = 0; i < made.length; i += 4) await Promise.all(made.slice(i, i + 4).map(m => putJSON("q/" + m.E.id + ".json", m.E)));
        const fresh = made.filter(m => !m.replace), again = made.filter(m => m.replace);
        if(fresh.length){ const res = await batch(fresh.map(m => ({ method: "POST", url: `/sites/${site}/lists/${list}/items`, body: { fields: toFields(m.ix) } })));
          res.forEach((r, i) => { if(r.body && r.body.id) ITEM[fresh[i].ix.id] = r.body.id; }); }
        for(const m of again){ const iid = await itemId(m.ix.id); const f = toFields(m.ix); delete f.Title; delete f.LibId; delete f.UsedIn; delete f.CreatedIso;
          await g(`/sites/${site}/lists/${list}/items/${iid}/fields`, { method: "PATCH", body: f }); }
        forget();
      },
      async broken(id){ try{ await getJSON("q/" + id + ".json"); return false; }catch(e){ return !!e.empty; } },
      /* 🩺 compares every list row with the question files: rows whose file is gone or empty, files whose row is gone */
      async health(){
        await ids(); const all = [], files = {};
        for(const st of ["pending", "approved", "returned", "hidden", "removed"]){
          let url = `/sites/${site}/lists/${list}/items?$expand=fields($select=${SEL})&$filter=${encodeURIComponent(any("Status", [st]))}&$top=200`;
          for(let k = 0; url && k < 500; k++){ const r = await g(url); (r.value || []).forEach(x => all.push(fromRow(x))); url = r["@odata.nextLink"] || null; }
        }
        let url = `/sites/${site}/drive/root:/${encodeURIComponent(FOLDER)}/q:/children?$select=name,size&$top=999`;
        for(let k = 0; url && k < 500; k++){ const r = await g(url, { allow404: true }); if(!r) break; (r.value || []).forEach(f => { files[f.name.replace(/\.json$/, "")] = f.size || 0; }); url = r["@odata.nextLink"] || null; }
        const rows = all.filter(x => x.status !== "removed");
        return { rows: rows.length, files: Object.keys(files).length,
          lost: rows.filter(x => !files[x.id]).map(x => Object.assign(x, { why: x.id in files ? "empty" : "missing" })),
          orphans: Object.keys(files).filter(id => files[id] > 0 && !all.some(x => x.id === id)) };
      },
      async restoreRow(id){ const E = await getJSON("q/" + id + ".json"); if(!E) throw new Error("The file is gone too."); E.id = E.id || id;
        const r = await g(`/sites/${site}/lists/${list}/items`, { method: "POST", body: { fields: toFields(libIxOf(E)) } }); if(r && r.id) ITEM[id] = r.id; forget(); },
      // the list out of SharePoint's menus (Site contents still shows it to owners)
      async hideList(){ await ids(); try{ await g(`/sites/${site}/lists/${list}`, { method: "PATCH", body: { list: { hidden: true } } }); return true; }catch(e){ return false; } },
      async update(id, fn){
        let E, empty = false;
        try{ E = await getJSON("q/" + id + ".json"); }catch(e){ if(!e.empty) throw e; empty = true; }
        if(!E) empty = true;   // its file is gone (deleted in SharePoint): only the list row can change
        if(empty) E = { id, status: "pending", reports: [], items: [] };   // only the list row can change
        fn(E); E.updatedAt = new Date().toISOString();
        if(empty && E.status === "approved") throw new Error(EMPTY);
        const iid = await itemId(id);
        if(!empty) await putJSON("q/" + id + ".json", E);
        await g(`/sites/${site}/lists/${list}/items/${iid}/fields`, { method: "PATCH", body: { Status: E.status, Reports: (E.reports || []).length, Note: E.note || "", ReviewedBy: E.reviewedBy || "", ReviewedAt: E.reviewedAt || null } });
        forget(); return empty ? E : resolvePics(E);
      },
      async saveSettings(d){ await ids(); await putJSON("settings.json", d); },
      // release one import: its rows share one ReviewedAt second (indexed), so only they are asked for
      async release(at){
        const Q = { reviewedSince: at, reviewedBefore: new Date(Date.parse(at) + 1000).toISOString(), statuses: ["approved", "pending", "hidden", "returned"], extra: isHeld, tag: "rel" + Date.now() };
        let got = { more: true, items: [] }, want = 0;
        while(got.more){ want += 1000; got = await rows(Q, want); }
        await batch(got.items.map(x => ({ method: "PATCH", url: `/sites/${site}/lists/${list}/items/${ITEM[x.id]}/fields`, body: { ReleaseAt: null } })));
        forget(); return got.items.length;
      },
      async queue(){
        const since = new Date(Date.now() - 30 * 864e5).toISOString();
        const [p, h, r, ret, ap] = await Promise.all([rows({ statuses: ["pending"], statusOnlyOK: true, tag: "q" }, 500), rows({ statuses: ["hidden"], statusOnlyOK: true, tag: "q" }, 500),
          rows({ reportsAbove: 0, tag: "q" }, 500), rows({ statuses: ["returned"], statusOnlyOK: true, tag: "q" }, 500), rows({ reviewedSince: since, statuses: ["approved"], tag: "q" }, 40)]);
        const rep = [...h.items, ...r.items.filter(x => !["removed", "returned", "hidden"].includes(x.status))];
        return { pending: p.items, reported: rep, returned: ret.items, approved: ap.items.sort((a, b) => String(b.reviewedAt).localeCompare(String(a.reviewedAt))) };
      },
      async pending(){ return (await rows({ statuses: ["pending", "hidden"], statusOnlyOK: true, tag: "badge" + Date.now() }, 500)).items; },
      used(libIds){   // "used in N exams": count up, quietly, after a teacher inserts
        libIds.forEach(async id => { try{ const iid = await itemId(id), cur = Object.values(CURSORS).flatMap(c => c.rows).find(x => x.id === id);
          await g(`/sites/${site}/lists/${list}/items/${iid}/fields`, { method: "PATCH", body: { UsedIn: ((cur && cur.usedIn) || 0) + 1 } }); }catch(_){} });
      }
    };
  }

  const BACK = MODE === "sharepoint" ? makeSharePoint() : makeGitHub();
  window.__beeLib = { BACK, MS, mode: MODE };   // for the tests

  /* ======================= data shared by the screens ======================= */
  let CUR = null, SET = null, loading = null, SETUP = false, MISSING = [];
  const LATEST_CUR = "https://raw.githubusercontent.com/jishnu-suresh/ExamBuilder/library-data/curriculum.json";
  const FULL = {};   // id → the whole entry, fetched when needed
  async function loadAll(force){
    if(loading && !force) return loading;
    loading = (async () => {
      const m = await BACK.meta();
      SETUP = !!m.setupNeeded;
      CUR = m.curriculum || { grades: [], types: [], difficulty: [] }; MISSING = m.missingCols || [];
      SET = m.settings || { admins: MODE === "github" ? ["jsuresh"] : [], people: MODE === "github" ? TEST_USERS.map(u => ({ id: u.id, name: u.name })) : [], reviewers: {} };
      if(MODE === "sharepoint" && ME && !(SET.people || []).some(p => p.id === ME.id) && !SETUP){   // people who signed in can be picked as reviewers
        SET.people = (SET.people || []).concat({ id: ME.id, name: ME.name }); BACK.saveSettings(SET).catch(() => {});
      }
    })();
    try{ await loading; }catch(e){ loading = null; throw e; }
    return loading;
  }
  async function entry(id){
    if(!FULL[id]) FULL[id] = BACK.get(id).catch(e => { delete FULL[id]; throw e; });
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
  const words = t => new Set(String(t || "").split(" ").filter(w => w.length > 2));
  function jaccard(a, b){ if(!a.size || !b.size) return 0; let n = 0; a.forEach(w => { if(b.has(w)) n++; }); return n / (a.size + b.size - n); }
  /* a course in curriculum.json may list its units, each with its standards (from the school's spreadsheet):
       { "course": "Pre-Algebra", ..., "units": [ { "name": "Exponents", "standards": ["8.EE.A.1 – Know and apply the properties of integer exponents", …] } ] }
     a standard is "CODE – description"; BEE keeps the code. Teachers can always pick "Other…" and type their own. */
  const courseOf = (grade, course) => { if(!course) return null; for(const g of (CUR.grades || [])){ if(grade && g.grade !== grade) continue; const c = g.courses.find(c => c.course === course); if(c) return c; } return null; };
  const unitsOf = (grade, course) => ((courseOf(grade, course) || {}).units || []).map(u => typeof u === "string" ? { name: u, standards: [] } : u);
  const stdParse = s => { const m = String(s).match(/^\s*([^\s–—-][^–—]*?)\s+[–—-]\s+(.+)$/); return m ? { code: m[1].trim(), label: String(s).trim() } : { code: String(s).trim(), label: String(s).trim() }; };
  const standardsOf = (grade, course, unit) => { const c = courseOf(grade, course) || {}, u = unitsOf(grade, course).find(x => x.name === unit);
    // a unit from the list → its standards; "Other…" or no unit → every standard of the course
    const list = u && u.standards && u.standards.length ? u.standards : (c.standards || unitsOf(grade, course).flatMap(x => x.standards || []));
    return [...new Set(list)].map(stdParse); };
  const topicsOf = (grade, course, unit) => { const u = unitsOf(grade, course).find(x => x.name === unit); return (u && u.topics) || []; };
  const allCourses = () => { const o = []; (CUR.grades || []).forEach(g => g.courses.forEach(c => o.push(Object.assign({ grade: g.grade }, c)))); return o; };

  /* ======================= the drawer ======================= */
  const F = { q: "", grades: new Set(), subject: "", course: "", unit: "", topic: "", type: "", diff: new Set(), std: "", dok: new Set(), pending: false, mine: false, author: "", showIn: false, limit: PAGE, ans: true, seeded: false };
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
    const units = F.course ? [...new Set([...(CUR.grades || []).filter(g => !F.grades.size || F.grades.has(g.grade)).flatMap(g => unitsOf(g.grade, F.course).map(u => u.name)),
      ...SHOWN.filter(e => e.course === F.course).map(e => e.unit).filter(Boolean)])].sort() : [];
    if(F.unit && !units.includes(F.unit)) units.push(F.unit);
    $("#libUnit").disabled = !F.course;
    $("#libUnit").innerHTML = F.course ? `<option value="">All units</option>` + units.map(u => `<option${u === F.unit ? " selected" : ""}>${esc(u)}</option>`).join("") : `<option value="">Unit: choose a course first</option>`;
    const tops = F.course && F.unit ? [...new Set((CUR.grades || []).filter(g => !F.grades.size || F.grades.has(g.grade)).flatMap(g => topicsOf(g.grade, F.course, F.unit)))] : [];
    if(F.topic && !tops.includes(F.topic)) F.topic = "";
    $("#libTopic").disabled = !tops.length;
    $("#libTopic").innerHTML = tops.length ? `<option value="">All topics</option>` + tops.map(t => `<option${t === F.topic ? " selected" : ""}>${esc(t)}</option>`).join("") : `<option value="">Topic: choose a unit first</option>`;
    $("#libType").innerHTML = `<option value="">All types</option>` + (CUR.types || []).map(t => `<option value="${t.id}"${t.id === F.type ? " selected" : ""}>${esc(t.label)}</option>`).join("");
  }
  function chips(){
    $("#libGrades").innerHTML = (CUR.grades || []).map(g => `<button type="button" class="lib-chip${F.grades.has(g.grade) ? " on" : ""}" data-g="${esc(g.grade)}" aria-pressed="${F.grades.has(g.grade)}">${gradeNum(g.grade) || esc(g.grade)}</button>`).join("");
    $("#libDiff").innerHTML = (CUR.difficulty || ["easy", "medium", "hard"]).map(d => `<button type="button" class="lib-chip${F.diff.has(d) ? " on" : ""}" data-d="${d}" aria-pressed="${F.diff.has(d)}">${cap(d)}</button>`).join("");
    $("#libDok").innerHTML = [1, 2, 3, 4].map(d => `<button type="button" class="lib-chip${F.dok.has(d) ? " on" : ""}" data-k="${d}" aria-pressed="${F.dok.has(d)}">DOK ${d}</button>`).join("");
  }
  // start from the exam's own grade and subject, so the first page is already relevant
  function seedFilters(){
    if(F.seeded) return; F.seeded = true;
    const m = String(S.d.className || "").match(/\b(\d{1,2})/), g = m && (CUR.grades || []).find(x => gradeNum(x.grade) === +m[1]);
    if(g) F.grades.add(g.grade);
    const want = String(S.d.subject || "").toLowerCase().trim(), c = want && allCourses().find(c => (!g || c.grade === g.grade) && (c.subject.toLowerCase() === want || c.course.toLowerCase() === want));
    if(c) F.subject = c.subject;
  }
  // structured part (asked from storage, indexed) + the rest (checked here)
  function query(){
    const me = ME && ME.id, now = new Date();
    return {
      course: F.course || "", subject: F.subject || "", grades: [...F.grades],
      statuses: F.mine || F.author ? ["approved", "pending", "returned", "hidden"] : F.pending ? ["approved", "pending"] : ["approved"],
      authorId: F.mine ? me : F.author || "",
      extra: e => {
        if(isEditRev(e) && !F.mine && !F.author) return false;   // ✏️ a change waiting for review shows only to its author (and the admin's author view)
        if(e.releaseAt && new Date(e.releaseAt) > now && !(e.author && e.author.id === me) && !isAdmin(me)) return false;
        if(F.unit && e.unit !== F.unit) return false;
        if(F.topic && e.topic !== F.topic) return false;
        if(F.type && e.type !== F.type) return false;
        if(F.diff.size && !F.diff.has(e.difficulty)) return false;
        if(F.dok.size && !F.dok.has(+e.dok)) return false;
        if(F.std && !String(e.standard || "").toLowerCase().startsWith(F.std.toLowerCase())) return false;
        if(F.q){ const hay = [e.preview, e.words, e.standard, e.unit, e.topic, e.course, e.subject, e.author && e.author.name].join(" ").toLowerCase();
          if(!F.q.toLowerCase().split(/\s+/).filter(Boolean).every(w => hay.includes(w) || (w.length > 4 && hay.includes(tgStem(w.normalize("NFD").replace(/[\u0300-\u036f]/g, "")))))) return false; }
        if(!F.showIn && inExam().has(e.id)) return false;
        return true;
      }
    };
  }

  const rh = t => { try{ return richHTML(t, null); }catch(_){ return esc(t); } };
  // ans: show the answer key (✓ on the right option, model answers) for checking
  /* = the question already in the library, shown where the duplicate is flagged: its tags, who shared it, its state; the answer only once it is out for everyone */
  const DUPS = {}, DUPROW = {};
  async function showDup(d){
    DUPROW[d.id] = d;
    const box = document.querySelector(`#libShChecks [data-dupq="${CSS.escape(d.id)}"]`); if(!box) return;
    let E = DUPS[d.id]; if(!E){ E = await BACK.get(d.id).catch(() => null); if(E) DUPS[d.id] = E; }
    const live = d.status === "approved" && !(d.releaseAt && new Date(d.releaseAt) > new Date()), mine = ME && d.author && d.author.id === ME.id;
    const st = d.status === "approved" ? (live ? "✓ approved, in the library" : "🔒 approved, not released yet") : d.status === "pending" ? "⏳ waiting for review" : d.status === "returned" ? "↩ sent back to its author" : d.status === "hidden" ? "hidden while a reviewer checks it" : d.status;
    const tags = [d.grade, d.course, d.unit && (d.unit + (d.topic ? " › " + d.topic : "")), d.standard, d.difficulty && cap(d.difficulty), d.dok && "DOK " + d.dok].filter(Boolean).map(t => `<span class="lib-tag">${esc(t)}</span>`).join(" ");
    const body = E && E.items ? E.items.map((it, i) => itemHTML(it, E.items.length > 1 && it.type === "q" ? E.items.slice(0, i + 1).filter(x => x.type === "q").length : 0, live || mine || (ME && isAdmin(ME.id)))).join("")
      : `<div class="lib-q">${esc(d.preview || "")}</div>`;
    box.innerHTML = `<div class="lib-dupq-h">${tags}</div>${body}<div class="hint">Shared by ${esc(d.author && d.author.name || "someone")} · ${esc(st)}${live ? ` · <a href="#" data-open="${esc(d.id)}">find it in 📚 From library</a>` : ""}</div>`;
  }
  function itemHTML(it, n, ans){
    if(it.type === "section") return `<div class="lib-sec">${esc(it.text)}</div>`;
    const lines = String(it.text || "").split("\n"), pics = [];
    const text = lines.filter(l => { const m = l.match(RE_IMG); if(m && it.pics && it.pics[m[1]]){ pics.push(it.pics[m[1]].src); return false; } return true; }).join("\n");
    let h = "";
    try{ h = richHTML(text, it); }catch(_){ h = esc(text); }
    if(it.img && it.img.src) pics.push(it.img.src);
    const im = pics.filter(s => !String(s).startsWith("bee-pic:") && safeSrc(s)).map(s => `<img src="${esc(s)}" alt="Picture in the question" class="lib-img">`).join("");
    let opts = "";
    if(Array.isArray(it.options) && it.options.length){
      const ok = new Set(it.correct || []);
      opts = `<ol class="lib-opts" type="A">` + it.options.map((o, i) => `<li class="${ans && ok.has(i) ? "ok" : ""}">${rh(o)}${ans && ok.has(i) ? ' <span class="lib-ok" aria-label="correct answer">✓</span>' : ""}</li>`).join("") + `</ol>`;
    }
    const subs = (it.subs || []).map((sb, i) => `<div class="lib-subq"><b>(${String.fromCharCode(97 + i)})</b><div class="lib-subb">${rh(sb.text)}${ans && sb.answer ? `<div class="lib-ans"><b>Answer</b> ${rh(sb.answer)}</div>` : ""}</div>${sb.marks ? `<span class="lib-marks">[${esc(sb.marks)}]</span>` : ""}</div>`).join("");
    const hasOpts = Array.isArray(it.options) && it.options.length;
    const answer = !ans || it.type !== "q" ? "" : String(it.answer || "").trim() ? `<div class="lib-ans"><b>Answer</b> ${rh(it.answer)}</div>`
      : (!hasOpts && !(it.subs || []).some(sb => sb.answer) ? `<div class="lib-ans none">No model answer</div>` : "");
    const tot = it.type !== "q" ? 0 : (it.subs || []).length ? (it.subs || []).reduce((a, sb) => a + (+sb.marks || 0), 0) || +it.marks || 0 : +it.marks || 0;
    const marks = tot ? `<span class="lib-marks">[${tot}]</span>` : "";
    return `<div class="lib-q">${n ? `<span class="lib-n">${n}.</span>` : ""}<div class="lib-qb">${h}${im}${opts}${subs}${answer}</div>${marks}</div>`;
  }
  function entryHTML(E, ans){
    let n = 0;
    return E.items.map(it => itemHTML(it, it.type === "q" && E.items.length > 1 ? ++n : 0, ans)).join("");
  }

  const aside = $("aside.preview"), grid = $("main.grid");
  let pvWasOff = false, SHOWN = [];
  async function open(){
    if(!ME) return signIn(open);
    pvWasOff = grid.classList.contains("pv-off"); grid.classList.remove("pv-off");
    aside.classList.add("lib-on"); $("#libPane").classList.remove("hidden");
    if(matchMedia("(max-width:980px)").matches) aside.scrollIntoView({ behavior: "smooth", block: "start" });
    $("#libList").innerHTML = `<div class="lib-empty">Opening the library…</div>`;
    try{
      await loadAll();
      if(SETUP){ $("#libList").innerHTML = `<div class="lib-empty">📚 The library isn't set up on SharePoint yet.${isAdmin(ME.id) || !(SET.admins || []).length ? ` <br><button type="button" class="btn primary" id="libSetupGo">Set up the library</button>` : " Ask the admin to set it up."}</div>`; const b = $("#libSetupGo"); if(b) b.onclick = setup; return; }
      $("#libAuthRow").classList.toggle("hidden", !(ME && isAdmin(ME.id)));
      seedFilters(); fillSelects(); chips(); draw(); setTimeout(() => $("#libQ").focus({ preventScroll: true }), 50);
    }catch(e){ $("#libList").innerHTML = `<div class="lib-empty">⚠️ ${esc(e.message)}<br><button type="button" class="btn sm" id="libRetry">Try again</button></div>`; $("#libRetry").onclick = () => { loading = null; open(); }; }
  }
  function close(){
    aside.classList.remove("lib-on"); $("#libPane").classList.add("hidden");
    if(pvWasOff) grid.classList.add("pv-off");
  }
  let drawN = 0;
  let LIBOBS = null;
  async function draw(){
    const my = ++drawN, Q = query();
    const IN = inExam();
    $("#libCount").innerHTML = `<span class="hint">Looking…</span>`;
    let res;
    try{ res = await BACK.find(Q, F.limit); }
    catch(e){
      if(my !== drawN) return;
      if(e.needFilter){ $("#libCount").innerHTML = ""; $("#libList").innerHTML = `<div class="lib-empty">Choose a <b>grade</b>, <b>subject</b> or <b>course</b> above to see questions.<br><span class="hint">The library is big, so BEE looks one part of it at a time.</span></div>`; drawFoot(); return; }
      $("#libCount").innerHTML = ""; $("#libList").innerHTML = `<div class="lib-empty">⚠️ ${esc(e.message)}</div>`; return;
    }
    if(my !== drawN) return;   // a newer search started meanwhile
    const list = res.items; SHOWN = list; if(F.course) fillSelects();
    list.forEach(x => { if(x.author && x.author.id) SEEN_AUTH[x.author.id] = x.author.name || x.author.id; }); drawBulk();
    const total = res.total !== undefined ? res.total : null;
    $("#libCount").innerHTML = `<b>${total !== null ? total : list.length + (res.more ? "+" : "")}</b> ${(total !== null ? total : list.length) === 1 ? "question" : "questions"}`
      + (!F.showIn && IN.size ? ` <span class="lib-hid">· questions already in this exam are hidden <a href="#" id="libShowIn">show them</a></span>` : "");
    const sl = $("#libShowIn"); if(sl) sl.onclick = e => { e.preventDefault(); F.showIn = true; draw(); };
    if(!list.length){ $("#libList").innerHTML = `<div class="lib-empty">No questions match these filters yet. Try fewer filters.</div>`; drawFoot(); return; }
    $("#libList").innerHTML = list.map(e => cardHTML(e, IN.has(e.id))).join("") + (res.more ? `<button type="button" class="btn sm lib-moreres" id="libMoreRes">Show more</button>` : "");
    const mr = $("#libMoreRes"); if(mr) mr.onclick = () => { F.limit += PAGE; draw(); };
    // ⚡ the whole question (answers, pictures) only for cards on or near the screen
    const fill = id => entry(id).then(E => { const b = $("#libList").querySelector(`.lib-card[data-id="${id}"] .lib-body`); if(b && E) b.innerHTML = entryHTML(E, F.ans); }).catch(() => {});
    if(LIBOBS) LIBOBS.disconnect();
    if("IntersectionObserver" in window){
      LIBOBS = new IntersectionObserver(es => es.forEach(x => { if(x.isIntersecting){ LIBOBS.unobserve(x.target); fill(x.target.dataset.id); } }), { root: $("#libList"), rootMargin: "500px 0px" });
      $("#libList").querySelectorAll(".lib-card[data-id]").forEach(c => LIBOBS.observe(c));
    } else list.forEach(e => fill(e.id));
    drawFoot();
  }
  function cardHTML(e, isIn){
    const inB = BASKET.includes(e.id);
    const tags = [`<span class="lib-tag g">${esc(e.grade)}</span>`, `<span class="lib-tag">${esc(typeLabel(e.type))}${e.n > 1 ? " · " + e.n + " questions" : ""}</span>`,
      e.course && e.course !== e.subject ? `<span class="lib-tag">${esc(e.course)}</span>` : `<span class="lib-tag">${esc(e.subject)}</span>`,
      e.standard ? `<span class="lib-tag mono">${esc(e.standard)}</span>` : "", `<span class="lib-tag">${cap(e.difficulty)}</span>`,
      e.dok ? `<span class="lib-tag adv">DOK ${esc(e.dok)}</span>` : "", e.pic ? `<span class="lib-tag b">🖼 picture</span>` : "",
      e.status === "pending" ? `<span class="lib-tag p">Pending review</span>` : "", e.status === "returned" ? `<span class="lib-tag r">Sent back to you</span>` : "",
      e.status === "hidden" ? `<span class="lib-tag r">Hidden: reported</span>` : "",
      isHeld(e) ? `<span class="lib-tag p">🔒 Held: imported, not released yet</span>` : e.releaseAt && new Date(e.releaseAt) > new Date() ? `<span class="lib-tag p">🔒 Visible after ${esc(String(e.releaseAt).slice(0, 10))}</span>` : "",
      e.reports ? `<span class="lib-tag p">⚠ ${e.reports} report${e.reports === 1 ? "" : "s"}</span>` : "", isIn ? `<span class="lib-tag o">Already in this exam</span>` : "",
      isEditRev(e) ? `<span class="lib-tag p">✏️ A change to an approved question</span>` : ""].join("");
    const admin = ME && isAdmin(ME.id);
    return `<article class="lib-card${inB ? " inb" : ""}" data-id="${e.id}">
      <div class="lib-tags">${admin ? `<label class="lib-rsel" title="Select to retag several at once"><input type="checkbox" data-bpick="${e.id}"${PICK.has(e.id) ? " checked" : ""} aria-label="Select this question"></label>` : ""}${tags}</div>
      ${e.status === "returned" && e.note ? `<div class="lib-ck block">✍️ ${esc(e.reviewedBy || "The reviewer")}: “${esc(e.note)}” Fix it in your exam and share it again.</div>` : ""}
      <div class="lib-body"><div class="lib-pv">${rh(e.preview)}</div></div>
      <div class="lib-meta"><span>By ${esc(e.author && e.author.name || "?")}${e.unit ? " · " + esc(e.unit) : ""}${e.topic ? " › " + esc(e.topic) : ""}</span>${e.usedIn ? `<span>Used in ${e.usedIn} exam${e.usedIn === 1 ? "" : "s"}</span>` : ""}
        ${canEdit(e) ? `<button type="button" class="btn sm" data-edit="${e.id}">✏️ Edit</button>` : ""}${admin ? `<a href="#" class="lib-report" data-chauth="${e.id}">👤 Change author</a>` : ""}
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
            const ren = t => String(t || "").replace(/\{\s*(img|pic)\s*:\s*([\w-]+)/g, (m, k, id) => map[id] ? "{" + k + ": " + map[id] : m);
            it.text = ren(it.text); (it.subs || []).forEach(sb => { sb.text = ren(sb.text); }); if(Array.isArray(it.options)) it.options = it.options.map(ren);
            it.pics = Object.fromEntries(Object.entries(it.pics).map(([k, v]) => [map[k], v]));
          }
          it.lib = { id: E.id, by: E.author && E.author.name, at: Date.now() };
          if(E.tags) it.tags = Object.assign({}, it.tags || {}, { grade: E.tags.grade, course: E.tags.course, unit: E.tags.unit, topic: E.tags.topic, standard: E.tags.standard, difficulty: E.tags.difficulty, dok: E.tags.dok });   // 🎯 results by unit/standard
          add.push(it);
        });
      });
      const at = where === "end" ? S.items.length : where === "top" ? 0 : +where + 1;
      S.items.splice(at, 0, ...add);
      lastEdited = add.length ? add[0].id : lastEdited;
      BACK.used(ids);
      BASKET = []; render(); changed();
      toast(`📚 Added ${add.filter(x => x.type === "q").length} ${add.length === 1 ? "question" : "questions"} from the library. They're copies: edit them freely.`, 6000);
      draw();
      if(add[0]) setTimeout(() => { const c = $("#list").querySelector(`.card[data-id="${add[0].id}"]`); if(c) c.scrollIntoView({ behavior: "smooth", block: "center" }); }, 200);
    }catch(e){ toast("⚠️ " + e.message, 6000); }
    finally{ $("#libInsert").disabled = false; }
  }

  $("#tileLib").classList.remove("hidden"); $("#drop").classList.add("with-lib");
  $("#libAcct").classList.remove("hidden");
  $("#tileLib").onclick = open;
  $("#libClose").onclick = close;
  const again = () => { F.limit = PAGE; draw(); };
  let qT; $("#libQ").addEventListener("input", e => { clearTimeout(qT); qT = setTimeout(() => { F.q = e.target.value.trim(); again(); }, 200); });
  /* #22 search by sentence (no AI): "hard fraction questions grade 7, multiple choice" → Grade 7 · Hard · Multiple choice
     + course / unit / topic / standard / DOK when named; what's left stays a word search. Runs on Enter; Undo puts everything back. */
  const NL_FILL = new Set("question questions qs q item items exercise exercises problem problems some any give find show list want need me get please level levels type types kind on about for with of from in to the a an and or by that all only more".split(" "));
  const NL_SUBJ = { math: "Mathematics", maths: "Mathematics", mathematics: "Mathematics", science: "Science", english: "English", ela: "English", french: "French", "français": "French", francais: "French",
    history: "History", "social studies": "Social Studies", "computer science": "Computer Science", cs: "Computer Science", business: "Business", "global studies": "Global Studies", "environmental science": "Environmental Science", sat: "SAT Prep" };
  const NL_COURSE = { "pre algebra": "Pre-Algebra", prealgebra: "Pre-Algebra", "algebra 1": "Algebra 1", "algebra 2": "Algebra 2", algebra: "Algebra", geometry: "Geometry", precalc: "Precalculus", precalculus: "Precalculus",
    calc: "Calculus", calculus: "Calculus", stats: "Statistics", statistics: "Statistics", bio: "Biology", biology: "Biology", chem: "Chemistry", chemistry: "Chemistry", physics: "Physics", apes: "Environmental Science",
    psych: "Psychology", psychology: "Psychology", "human geo": "Human Geography", "human geography": "Human Geography", hug: "Human Geography", euro: "European History", apeuro: "European History", "comp gov": "Comparative Government",
    csp: "Computer Science Principles", cyber: "Cybersecurity", cybersecurity: "Cybersecurity", "life science": "Life Science", "earth science": "Earth Science", "physical science": "Physical Science", "world history": "World History",
    "british lit": "British Literature", "brit lit": "British Literature", "ap lang": "AP English Language", "ap lit": "AP English Literature", seminar: "AP Seminar", "art history": "Art History" };
  const NL_TYPE = [[/\b(multiple[- ]choice|mcqs?|mc)\b/, "mcq"], [/\b(true\s*(?:\/|or)\s*false|t\s*\/\s*f)\b/, "tf"], [/\b(fill[- ]in(?:[- ]the)?[- ]blanks?|gap[- ]?fill|cloze)\b/, "fill"], [/\b(matching|match[- ]up)\b/, "match"],
    [/\b(essays?|long[- ]answers?|extended[- ]response|long)\b/, "long"], [/\b(short[- ]answers?|short)\b/, "short"], [/\b(passages?|reading comprehension|with (?:a )?(?:text|source)|source[- ]based)\b/, "group"]];
  function understand(text){
    let t = " " + lc(text).replace(/[,;!?]+/g, " ").replace(/\s+/g, " ") + " ";
    const R = { grades: [], subject: "", course: "", unit: "", type: "", diff: [], dok: [], std: "", said: [] };
    const take = re => { const m = t.match(re); if(m) t = t.replace(m[0], " "); return m; };
    // standard codes first (8.EE.A.1, MS-LS1-2, HSA.SSE…): they contain digits that look like grades
    const sm = take(/\b((?:\d{1,2}|k)\.[a-z]{1,4}(?:\.[a-z0-9]{1,3}){0,3}|ms-[a-z]{2,4}\d(?:-\d{1,2})?|hs-[a-z]{2,4}\d(?:-\d{1,2})?|hs[a-z]\.[a-z]{1,4}(?:\.[a-z0-9]{1,3}){0,3})\b/i);
    if(sm) R.std = sm[1].toUpperCase();
    // grades: "grade 7", "grades 7 and 8", "7th grade", "g7", "6-8"
    let gm;
    while((gm = take(/\b(?:grades?|gr\.?|g)\s*(\d{1,2})(?:\s*(?:-|–|to|and|&|,)\s*(\d{1,2}))?\b/))){ const a = +gm[1], b = gm[2] ? +gm[2] : a; for(let n = Math.min(a, b); n <= Math.max(a, b); n++) R.grades.push(n); }
    while((gm = take(/\b(\d{1,2})(?:st|nd|rd|th)[- ]?(?:grade|graders?)\b/))) R.grades.push(+gm[1]);
    R.grades = [...new Set(R.grades)].map(n => (CUR.grades || []).find(g => gradeNum(g.grade) === n)).filter(Boolean).map(g => g.grade);
    const dm = take(/\b(?:dok|depth(?: of knowledge)?)\s*(?:level\s*)?([1-4])(?:\s*(?:-|–|to|and|or)\s*([1-4]))?\b/);
    if(dm){ const a = +dm[1], b = dm[2] ? +dm[2] : a; for(let n = Math.min(a, b); n <= Math.max(a, b); n++) R.dok.push(n); }
    const D = [[/\b(hard(?:er|est)?|difficult|challenging|tough|advanced)\b/g, "hard"], [/\b(medium|moderate|average|intermediate)\b/g, "medium"], [/\b(easy|easier|simple|basic|beginner)\b/g, "easy"]];
    D.forEach(([re, v]) => { if(re.test(t)){ R.diff.push(v); t = t.replace(re, " "); } });
    for(const [re, v] of NL_TYPE) if(re.test(t)){ R.type = v; t = t.replace(re, " "); break; }
    // course: its full name, a short name ("bio", "precalc", "algebra 1"), the name without "AP"/"Pre-AP"
    const cs = allCourses().filter(c => !R.grades.length || R.grades.includes(c.grade));
    const hits = [];
    cs.forEach(c => { const full = lc(c.course), core = full.replace(/^(pre-ap|ap)\s+/, "").replace(/-/g, " ");
      const keys = [full, full.replace(/-/g, " "), core, ...(c.was || []).map(w => lc(w)).filter(w => w !== "history" && w !== "french" && w !== "english" && w !== "mathematics")].filter(k => k.length > 2 && !NL_SUBJ[k]);
      Object.entries(NL_COURSE).forEach(([k, v]) => { if(lc(c.course).includes(lc(v))) keys.push(k); });
      keys.forEach(k => { const re = new RegExp("(^|\\s)" + k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(?=\\s)"); if(re.test(t)) hits.push({ c, k, ap: /(^|\s)(ap|pre-ap)\s/.test(t) }); }); });
    if(hits.length){
      const best = Math.max(...hits.map(h => h.k.length)); let top = hits.filter(h => h.k.length === best);
      const wantAp = /(^|\s)ap\s/.test(t), wantPre = /(^|\s)pre-?ap\s/.test(t);
      if(top.length > 1){ const f = top.filter(h => wantPre ? /^pre-ap/i.test(h.c.course) : wantAp ? /^ap /i.test(h.c.course) : true); if(f.length) top = f; }
      const names = [...new Set(top.map(h => h.c.course))];
      if(names.length === 1){ R.course = names[0]; R.subject = top[0].c.subject; t = t.replace(new RegExp("(^|\\s)" + top[0].k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(?=\\s)"), " ").replace(/(^|\s)(pre-?ap|ap)(?=\s)/, " "); }
      else { const subs = [...new Set(top.map(h => h.c.subject))]; if(subs.length === 1){ R.subject = subs[0]; t = t.replace(top[0].k, " "); } }
    }
    if(!R.subject) for(const [k, v] of Object.entries(NL_SUBJ).sort((a, b) => b[0].length - a[0].length)){ const re = new RegExp("(^|\\s)" + k + "(?=\\s)"); if(re.test(t) && cs.some(c => c.subject === v)){ R.subject = v; t = t.replace(re, " "); break; } }
    if(R.subject && !R.course){ const only = [...new Set(cs.filter(c => c.subject === R.subject).map(c => c.course))]; if(only.length === 1) R.course = only[0]; }
    // an old roadmap unit name ("Keep Pushing", "The Giver") → its new unit
    if(!R.unit){ const cands = cs.filter(c => (!R.course || c.course === R.course) && (!R.subject || c.subject === R.subject)); let hit = null;
      cands.forEach(c => unitsOf(c.grade, c.course).forEach(u => (u.was || []).forEach(w => { const k = unitCore(w); if(k.length > 4 && t.includes(" " + k + " ") && (!hit || k.length > hit.k.length)) hit = { c, u, k }; })));
      if(hit){ R.unit = hit.u.name; R.course = hit.c.course; R.subject = hit.c.subject; t = t.replace(" " + hit.k + " ", " "); } }
    // unit or topic: words of the sentence against unit names and their topics (in the chosen course, or the subject's courses)
    const toks = tgTokens(t).filter(w => !NL_FILL.has(w));
    if(toks.length){
      const pool = cs.filter(c => (!R.course || c.course === R.course) && (!R.subject || c.subject === R.subject));
      { let best = null;
        pool.forEach(c => unitsOf(c.grade, c.course).forEach(u => {
          const un = new Set(tgTokens(unitCore(u.name))), tp = (u.topics || []).map(x => new Set(tgTokens(x)));
          let sc = 0; const used = new Set();
          toks.forEach(w => { if(un.has(w)){ sc += 1; used.add(w); } else if(tp.some(s => s.has(w))){ sc += .7; used.add(w); } });
          const whole = tp.find(s => s.size && [...s].every(w => toks.includes(w)));   // a whole topic named ("scientific notation")
          if(whole) sc += .6;
          if(sc > 0 && (!best || sc > best.sc)) best = { sc, c, u, used, ties: [c], topic: whole ? (u.topics || []).find(x => { const k = tgTokens(x); return k.length && k.every(w => toks.includes(w)); }) : "" }; else if(best && sc === best.sc){ if(best.u.name !== u.name) best.other = true; else best.ties.push(c); } }));
        if(best && best.sc >= .7 && !best.other){
          const courses = [...new Set(best.ties.map(c => c.course))], subs = [...new Set(best.ties.map(c => c.subject))];
          if(R.course || courses.length === 1){ R.unit = best.u.name; R.topic = best.topic || ""; if(!R.course){ R.course = best.c.course; R.subject = best.c.subject; } R.soft = [...best.used]; }
          else if(subs.length === 1 && !R.subject) R.subject = subs[0]; }
      }
    }
    // what's left: real words only, for the word search
    const rest = t.replace(/\b\d+\b/g, " ").split(/\s+/).filter(w => w.length > 1 && !NL_FILL.has(w) && !TG_STOP.has(w));
    R.rest = R.unit ? rest.filter(w => !tgTokens(w).every(x => tgTokens(unitCore(R.unit)).includes(x))) : rest;
    R.hard = R.rest.filter(w => !tgTokens(w).some(x => (R.soft || []).includes(x)));   // words that didn't point to the unit or topic
    R.found = R.grades.length || R.subject || R.course || R.unit || R.type || R.diff.length || R.dok.length || R.std;
    return R;
  }
  let NL_UNDO = null;
  async function applyUnderstood(R, text){
    NL_UNDO = { F: { grades: new Set(F.grades), subject: F.subject, course: F.course, unit: F.unit, topic: F.topic, type: F.type, diff: new Set(F.diff), dok: new Set(F.dok), std: F.std, q: F.q }, text };
    if(R.grades.length) F.grades = new Set(R.grades);
    if(R.subject || R.course){ F.subject = R.subject; F.course = R.course; F.unit = ""; }
    if(R.unit){ F.unit = R.unit; F.topic = R.topic || ""; if(!R.grades.length){ const g = (CUR.grades || []).filter(x => x.courses.some(c => c.course === F.course)); if(g.length === 1) F.grades = new Set([g[0].grade]); } }
    if(R.type) F.type = R.type;
    if(R.diff.length) F.diff = new Set(R.diff);
    if(R.dok.length){ F.dok = new Set(R.dok); }
    if(R.std){ F.std = R.std; $("#libStd").value = R.std; }
    if(R.dok.length || R.std){ $("#libMore").classList.remove("hidden"); $("#libMoreBtn").textContent = "Fewer filters ▴"; }
    F.q = R.rest.join(" "); $("#libQ").value = F.q;
    const bits = [...F.grades].map(g => g).concat(R.course ? [R.course] : R.subject ? [R.subject] : [], R.unit ? [R.unit] : [], R.topic ? ["topic: " + R.topic] : [], R.diff.map(cap),
      R.type ? [typeLabel(R.type)] : [], R.dok.length ? ["DOK " + R.dok.join("–")] : [], R.std ? ["standard " + R.std] : [], F.q ? [`words “${F.q}”`] : []);
    const say = extra => { $("#libNl").innerHTML = `🔎 <b>Understood:</b> ${bits.map(esc).join(" · ")}${extra || ""} <button type="button" class="lib-link" id="libNlUndo">Undo</button>`; $("#libNl").classList.remove("hidden"); };
    say(); fillSelects(); chips();
    F.limit = PAGE; await draw();
    // the topic words found the unit; if no question in it uses those exact words, show the whole unit instead
    if(!SHOWN.length && R.unit && ((F.q && R.hard.length < R.rest.length) || F.topic)){
      const was = F.topic || F.q; F.q = R.hard.join(" "); $("#libQ").value = F.q; F.topic = ""; fillSelects();
      const wi = bits.findIndex(b => b.startsWith("words")); if(wi >= 0) bits.splice(wi, 1, ...(F.q ? [`words “${F.q}”`] : []));
      const ti = bits.findIndex(b => b.startsWith("topic:")); if(ti >= 0) bits.splice(ti, 1);
      say(`<br><span class="hint">No question in this unit is about “${esc(was)}” yet, so here is the whole unit.</span>`); F.limit = PAGE; await draw(); }
  }
  $("#libQ").addEventListener("keydown", e => {
    if(e.key !== "Enter" || e.isComposing) return;
    const text = e.target.value.trim(); if(!text || !CUR) return;
    const R = understand(text); if(!R.found) return;
    e.preventDefault(); clearTimeout(qT); applyUnderstood(R, text);
  });
  $("#libNl").addEventListener("click", e => {
    if(e.target.id !== "libNlUndo" || !NL_UNDO) return;
    Object.assign(F, NL_UNDO.F); $("#libStd").value = F.std; $("#libQ").value = NL_UNDO.text; F.q = ""; NL_UNDO = null;
    $("#libNl").classList.add("hidden"); fillSelects(); chips(); again(); $("#libQ").focus();
  });
  let sT; $("#libStd").addEventListener("input", e => { clearTimeout(sT); sT = setTimeout(() => { F.std = e.target.value.trim(); again(); }, 200); });
  $("#libSubj").onchange = e => { F.subject = e.target.value; F.course = ""; F.unit = ""; fillSelects(); again(); };
  $("#libCourse").onchange = e => { F.course = e.target.value; F.unit = ""; F.topic = ""; fillSelects(); again(); };
  $("#libUnit").onchange = e => { F.unit = e.target.value; F.topic = ""; fillSelects(); again(); };
  $("#libTopic").onchange = e => { F.topic = e.target.value; again(); };
  $("#libType").onchange = e => { F.type = e.target.value; again(); };
  $("#libPane").addEventListener("click", e => {
    const g = e.target.closest("[data-g]"), d = e.target.closest("[data-d]"), k = e.target.closest("[data-k]");
    const tog = (set, v) => set.has(v) ? set.delete(v) : set.add(v);
    if(g){ tog(F.grades, g.dataset.g); chips(); fillSelects(); again(); return; }
    if(d){ tog(F.diff, d.dataset.d); chips(); again(); return; }
    if(k){ tog(F.dok, +k.dataset.k); chips(); again(); return; }
    const a = e.target.closest("[data-add]");
    if(a){ const id = a.dataset.add; BASKET = BASKET.includes(id) ? BASKET.filter(x => x !== id) : BASKET.concat(id);
      const c = a.closest(".lib-card"); c.classList.toggle("inb", BASKET.includes(id));
      a.className = "btn sm " + (BASKET.includes(id) ? "lib-inb" : "primary"); a.textContent = BASKET.includes(id) ? "✓ In basket" : "+ Add"; drawFoot(); return; }
    const r = e.target.closest("[data-rep]");
    if(r){ e.preventDefault(); reportMistake(r.dataset.rep); return; }
    const ed = e.target.closest("[data-edit]"); if(ed){ startEdit(ed.dataset.edit); return; }
    const ca = e.target.closest("[data-chauth]"); if(ca){ e.preventDefault(); changeAuthor(ca.dataset.chauth); return; }
    const pk = e.target.closest("[data-bpick]"); if(pk){ pk.checked ? PICK.add(pk.dataset.bpick) : PICK.delete(pk.dataset.bpick); pk.closest(".lib-card").classList.toggle("sel", pk.checked); drawBulk(); }
  });
  $("#libMoreBtn").onclick = () => { const b = $("#libMore"); b.classList.toggle("hidden"); $("#libMoreBtn").textContent = b.classList.contains("hidden") ? "More filters ▾" : "Fewer filters ▴"; };
  $("#libPending").onchange = e => { F.pending = e.target.checked; again(); };
  $("#libMine").onchange = e => { F.mine = e.target.checked; again(); };
  // 👤 admin: one teacher's questions (every status)
  $("#libAuthor").addEventListener("focus", () => { $("#libAuthList").innerHTML = authorsKnown().map(a => `<option value="${esc(a.name)}">${esc(a.id)}</option>`).join(""); });
  $("#libAuthor").addEventListener("change", e => { const v = e.target.value.trim(), a = authorsKnown().find(x => x.name.toLowerCase() === v.toLowerCase() || x.id.toLowerCase() === v.toLowerCase());
    const who = v ? (a ? a.id : (/@/.test(v) ? v.toLowerCase() : "")) : ""; if(v && !who) return toast("No one by that name has shared questions yet: try their school email.");
    if(who === F.author) return; F.author = who; again(); });
  $("#libAns").onchange = e => { F.ans = e.target.checked; draw(); };
  $("#libInsert").onclick = insert;
  $("#libClear").onclick = () => { BASKET = []; draw(); };
  // 🎲 quick check: N approved questions at random from the current filters, mixed easy / medium / hard
  async function quickCheck(){
    const n = Math.max(1, Math.min(88, +$("#libQcN").value || 10)), Q = Object.assign(query(), { statuses: ["approved"] });
    const b = $("#libQc"); b.disabled = true; b.textContent = "🎲 Picking…";
    try{
      const res = await BACK.find(Q, PAGE * 6), pool = res.items.filter(e => !BASKET.includes(e.id));
      if(!pool.length) return toast("No approved questions left to pick with these filters.");
      const mix = a => { for(let i = a.length - 1; i > 0; i--){ const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
      const G = {}; pool.forEach(e => (G[e.difficulty || "other"] = G[e.difficulty || "other"] || []).push(e));
      const order = (CUR.difficulty || ["easy", "medium", "hard"]).concat("other").filter(d => G[d]).map(d => mix(G[d])), pick = [];
      while(pick.length < n && order.some(g => g.length)) order.forEach(g => { if(pick.length < n && g.length) pick.push(g.shift()); });
      BASKET = BASKET.concat(pick.map(e => e.id)); draw();
      const by = {}; pick.forEach(e => by[e.difficulty || "other"] = (by[e.difficulty || "other"] || 0) + 1);
      toast(`🎲 ${pick.length} question${pick.length === 1 ? "" : "s"} in the basket (${Object.entries(by).map(([d, k]) => k + " " + d).join(", ")})${pick.length < n ? ": that's all these filters have" : ""}. Choose where, then Insert.`, 6000);
    }catch(e){ toast(e.needFilter ? "Choose a grade, subject or course first, so the check stays on one topic." : "⚠️ " + e.message, 5000); }
    finally{ b.disabled = false; b.textContent = "🎲 Quick check"; }
  }
  $("#libQc").onclick = quickCheck;

  /* ======================= account button and sign-in ======================= */
  let PEND = 0;
  async function countPending(){
    if(!ME || !(isAdmin(ME.id) || revSubjects(ME.id).length)) { PEND = 0; return; }
    try{ PEND = (await BACK.pending()).filter(e => canReview(e, ME.id)).length; }catch(_){ PEND = 0; }
  }
  function drawAcct(){
    const b = $("#libAcctBtn");
    if(!ME){ b.innerHTML = `<span class="lib-av">?</span>`; b.title = "Sign in to the library"; b.setAttribute("aria-label", "Sign in to the library"); return; }
    const pend = PEND;
    b.innerHTML = `<span class="lib-av">${esc(initials(ME.name))}</span>${pend ? `<span class="lib-badge">${pend}</span>` : ""}`; b.title = ME.name + (pend ? ` · ${pend} to review` : "");
    b.setAttribute("aria-label", `Account: ${ME.name}` + (pend ? `, ${pend} questions to review` : ""));
    const isRev = isAdmin(ME.id) || revSubjects(ME.id).length > 0;
    const roleTxt = isAdmin(ME.id) ? "admin" : isRev ? "reviewer · " + revSubjects(ME.id).join(", ") : "teacher";
    const how = MODE === "sharepoint" ? "school Microsoft account" : "Test sign-in" + (ME.key ? " · can save" : " · read only");
    $("#libMenu").innerHTML = `<div class="lib-mh"><span class="lib-av big">${esc(initials(ME.name))}</span><span><b>${esc(ME.name)}</b><br><span class="hint">${esc(how)} · ${esc(roleTxt)}</span></span></div>
      ${isRev ? `<button type="button" class="qm-item" data-lm="review">📝 Review questions ${pend ? `<span class="lib-badge in">${pend}</span>` : ""}</button>` : ""}
      ${isAdmin(ME.id) ? `<button type="button" class="qm-item" data-lm="settings">⚙️ Library settings <span class="hint">· reviewers, releases</span></button>` : ""}
      ${isAdmin(ME.id) ? `<button type="button" class="qm-item" data-lm="import">📥 Import reviewed exams</button>` : ""}
      <button type="button" class="qm-item" data-lm="mine">📤 My shared questions</button>
      <button type="button" class="qm-item" data-lm="out">🚪 Sign out</button>`;
  }
  const refreshAcct = () => countPending().then(drawAcct);
  $("#libAcctBtn").onclick = e => { e.stopPropagation(); if(!ME) return signIn(); drawAcct(); $("#libMenu").classList.toggle("hidden"); };
  document.addEventListener("click", e => { if(!e.target.closest("#libAcct")) $("#libMenu").classList.add("hidden"); });
  $("#libMenu").addEventListener("click", async e => {
    const b = e.target.closest("[data-lm]"); if(!b) return; $("#libMenu").classList.add("hidden");
    if(b.dataset.lm === "out"){ await MS.signOut(); ME = null; saveMe(); drawAcct(); close(); toast("Signed out of the library."); }
    else if(b.dataset.lm === "mine") openMine();   // 📤 its own window (📚 From library keeps "Only mine" for the side panel)
    else if(b.dataset.lm === "review") openReview();
    else if(b.dataset.lm === "settings") openSettings();
    else if(b.dataset.lm === "import") openImport();
  });
  let after = null;
  function signIn(then){
    after = then || null;
    if(MODE === "sharepoint"){
      $("#libSignTest").classList.add("hidden"); $("#libSignMs").classList.remove("hidden");
    }else{
      $("#libSignMs").classList.add("hidden"); $("#libSignTest").classList.remove("hidden");
      $("#libUsers").innerHTML = TEST_USERS.map((u, i) => `<label class="lib-user"><input type="radio" name="libUser" value="${u.id}"${i === 0 ? " checked" : ""}><span class="lib-av">${esc(initials(u.name))}</span><span><b>${esc(u.name)}</b><br><span class="hint">${esc(SET ? (isAdmin(u.id) ? "admin · assigns reviewers" : revSubjects(u.id).length ? "reviewer · " + revSubjects(u.id).join(", ") : "an everyday teacher") : u.note)}</span></span></label>`).join("");
      $("#libKey").value = "";
    }
    openModal("#libSignModal");
  }
  async function signedIn(u){
    ME = u; saveMe(); $("#libSignModal").classList.remove("open");
    try{ await loadAll(true); }catch(_){}
    refreshAcct();
    toast(MODE === "sharepoint" ? `Signed in as ${u.name}.` : `Signed in as ${u.name} (test).` + (ME.key ? "" : " Browsing only: add a GitHub key to share questions."), 4500);
    if(after){ const f = after; after = null; f(); }
  }
  $("#libSignGo").onclick = () => {
    const id = (document.querySelector('input[name="libUser"]:checked') || {}).value, u = TEST_USERS.find(x => x.id === id); if(!u) return;
    signedIn({ id: u.id, name: u.name, key: $("#libKey").value.trim() || "" });
  };
  $("#libSignMsGo").onclick = async () => {
    $("#libSignMsGo").disabled = true;
    try{ signedIn(await MS.signIn()); }
    catch(e){ if(!/user_cancelled|popup_window_error/i.test(String(e && (e.errorCode || e.message)))) toast("⚠️ Sign-in didn't work: " + (e.message || e), 7000); else if(/popup_window_error/.test(String(e.errorCode))) toast("Your browser blocked the sign-in window: allow pop-ups for BEE and try again.", 7000); }
    finally{ $("#libSignMsGo").disabled = false; }
  };

  /* first use on SharePoint: the admin (or the first person, who becomes admin) creates the list and settings */
  async function setup(){
    if(!confirm("Set up the BEE Library on the school's SharePoint site now? This creates the question list with its indexed columns, and makes you the library admin.")) return;
    const b = $("#libSetupGo"); if(b){ b.disabled = true; b.textContent = "Setting up…"; }
    try{
      const cur = LIB.curriculum || await (await fetch(LATEST_CUR, { cache: "no-store" })).json();
      await BACK.setup(cur, { bee: "library-settings", v: 1, admins: [ME.id], people: [{ id: ME.id, name: ME.name }], reviewers: {}, updatedAt: new Date().toISOString(), updatedBy: ME.id });
      loading = null; toast("📚 The library is ready. Next: ⚙️ Library settings to choose reviewers.", 6000); open(); refreshAcct();
    }catch(e){ toast("⚠️ Setup stopped: " + e.message, 8000); if(b){ b.disabled = false; b.textContent = "Set up the library"; } }
  }

  /* ======================= 📤 Share to library ======================= */
  const SH = { units: [], sel: 0, when: "now", date: "", ok: false, busy: false, from: {} };
  function guessType(items){
    if(items.length > 1) return "group";
    const it = items[0], o = it.options || [];
    if(o.length === 2 && /^true$/i.test(String(o[0]).trim()) && /^false$/i.test(String(o[1]).trim())) return "tf";
    if(o.length) return "mcq";
    if(/_{4,}/.test(it.text || "")) return "fill";
    if(/\|.*\|/.test(it.text || "") && /match|relie|connect/i.test(it.text || "")) return "match";
    return (+it.lines >= 6 || +it.marks >= 5) ? "long" : "short";
  }
  function guessTags(items, d){
    d = d || S.d;
    const t = { grade: "", subject: "", discipline: "", course: "", unit: "", topic: "", standard: "", type: guessType(items), difficulty: "", dok: "" };
    const lib = items.map(x => x.lib && x.lib.id).find(Boolean), e = lib && SH.from[lib];
    if(e){ ["grade", "subject", "discipline", "course", "unit", "topic", "standard", "difficulty", "dok"].forEach(k => { t[k] = e[k] || ""; }); return t; }
    const m = String(d.className || "").match(/(?:^|[^\d])(\d{1,2})(?!\d)/) || String(d.title || "").match(/\b(?:G|Grade\s*)(\d{1,2})\b/i); const g = m && (CUR.grades || []).find(x => gradeNum(x.grade) === +m[1]);
    if(g){ t.grade = g.grade;
      const want = String(d.subject || "").toLowerCase().trim();
      if(want){ const c = g.courses.find(c => c.course.toLowerCase() === want) || g.courses.find(c => c.subject.toLowerCase() === want || c.discipline.toLowerCase() === want) || g.courses.find(c => c.course.toLowerCase().includes(want));
        if(c){ t.subject = c.subject; t.discipline = c.discipline; const same = g.courses.filter(x => x.subject === c.subject && x.discipline === c.discipline); t.course = same.length === 1 ? same[0].course : (c.course.toLowerCase() === want ? c.course : ""); } }
    }
    // tags the teacher's AI wrote for this question ({tags: …} from 🤖 From AI): matched to our lists
    const raw = items.map(x => x.tags || (x.ai && x.ai.tags)).find(Boolean);
    if(raw && CUR){ const got = applyRawTags(raw, t); if(got.length){ t._sug = {}; got.forEach(k => { t._sug[k] = "ai"; }); } }
    return t;
  }
  const lc = v => String(v || "").toLowerCase().trim();
  const wd = v => words(lc(v).replace(/[^a-z0-9 ]+/g, " "));
  const unitCore = v => lc(v).replace(/^.*?·\s*/, "").replace(/^(?:unit|big idea|chapter|module|topic)\s*\d+[a-z]?\s*[:.\-–]\s*/i, "").trim();
  // fills EMPTY tags from an AI's tags, only with values from the school's lists; returns the keys it filled
  function applyRawTags(raw, t){
    const got = [];
    if(!t.grade && raw.grade){ const g = (CUR.grades || []).find(x => gradeNum(x.grade) === gradeNum(raw.grade)); if(g){ t.grade = g.grade; got.push("grade"); } }
    const cs = allCourses().filter(c => !t.grade || c.grade === t.grade);
    if(!t.course && (raw.course || raw.subject)){
      const rc = lc(raw.course), rs = lc(raw.subject) || rc;
      let c = rc && (cs.find(c => lc(c.course) === rc) || cs.find(c => (c.was || []).some(w => lc(w) === rc)) || cs.find(c => lc(c.course).includes(rc) || rc.includes(lc(c.course))));
      if(!c && rc){ const W = wd(rc); let bs = 0; cs.forEach(x => { const sc = jaccard(W, wd(x.course)); if(sc > bs){ bs = sc; c = sc >= .5 ? x : c; } }); }
      if(!c){ const by = cs.filter(x => (!t.subject || x.subject === t.subject) && (lc(x.subject) === rs || lc(x.discipline) === rs)); if(by.length === 1) c = by[0]; }
      if(c){ t.course = c.course; t.subject = c.subject; t.discipline = c.discipline; if(!t.grade){ t.grade = c.grade; got.push("grade"); } got.push("course"); }
    }
    const UL = unitsOf(t.grade, t.course);
    if(!t.unit && raw.unit && UL.length){
      const ru = unitCore(raw.unit);
      let u = UL.find(x => lc(x.name) === lc(raw.unit)) || UL.find(x => unitCore(x.name) === ru) || UL.find(x => (x.was || []).some(w => lc(w) === lc(raw.unit) || unitCore(w) === ru)) || UL.find(x => ru.length > 3 && (unitCore(x.name).includes(ru) || ru.includes(unitCore(x.name))));
      if(!u){ const W = wd(ru + " " + (raw.topic || "")); let bs = 0; UL.forEach(x => { const sc = jaccard(W, wd(unitCore(x.name))); if(sc > bs){ bs = sc; if(sc >= .34) u = x; } }); }
      if(u){ t.unit = u.name; got.push("unit"); }
    }
    if(raw.topic && !t.topic){   // the topic: one of the unit's topics; a named topic can also tell the unit
      const rt = lc(raw.topic), W = wd(raw.topic), pick = list => list.find(x => lc(x) === rt) || list.find(x => lc(x).includes(rt) || rt.includes(lc(x))) || (() => { let b = null, bs = 0; list.forEach(x => { const sc = jaccard(W, wd(x)); if(sc > bs){ bs = sc; b = sc >= .5 ? x : b; } }); return b; })();
      if(t.unit){ const tp = pick(topicsOf(t.grade, t.course, t.unit)); if(tp){ t.topic = tp; got.push("topic"); } }
      else { for(const u of UL){ const tp = pick(u.topics || []); if(tp && lc(tp) === rt){ t.unit = u.name; t.topic = tp; got.push("unit", "topic"); break; } } }
    }
    if(!t.standard && raw.standard){
      const codes = String(raw.standard).split(/[,;\s]+/).map(x => x.replace(/[.)]+$/, "").trim()).filter(x => x.length > 2);
      for(const code of codes){
        const inUnit = standardsOf(t.grade, t.course, t.unit).find(x => lc(x.code) === lc(code));
        if(inUnit){ t.standard = inUnit.code; got.push("standard"); break; }
        if(!t.unit){ const u = UL.find(x => (x.standards || []).some(st => lc(stdParse(st).code) === lc(code)));
          if(u){ t.unit = u.name; t.standard = stdParse(u.standards.find(st => lc(stdParse(st).code) === lc(code))).code; got.push("unit", "standard"); break; } }
      }
    }
    if(!t.difficulty && raw.difficulty){ const d = lc(raw.difficulty), v = /easy|simple|low|basic/.test(d) ? "easy" : /med|moder|inter|average/.test(d) ? "medium" : /hard|diffic|challeng|high|advanced/.test(d) ? "hard" : "";
      if(v && (CUR.difficulty || ["easy", "medium", "hard"]).includes(v)){ t.difficulty = v; got.push("difficulty"); } }
    if(!t.dok && raw.dok){ const n = parseInt(String(raw.dok).replace(/\D/g, ""), 10); if(n >= 1 && n <= 4){ t.dok = n; got.push("dok"); } }
    return [...new Set(got)];
  }
  // 🤖 From AI prompt: our units (and codes) for this exam's course, so the AI's tags use the school's names
  window.beeTagHint = () => {
    if(!CUR || !CUR.grades) return ""; let t; try{ t = guessTags([{ type: "q", text: "" }]); }catch(e){ return ""; }
    if(!t.grade) return "";
    const cs = t.course ? [courseOf(t.grade, t.course)].filter(Boolean) : allCourses().filter(c => c.grade === t.grade && (!t.subject || c.subject === t.subject));
    if(!cs.length || cs.length > 3) return "";
    const one = c => { const UL = unitsOf(t.grade, c.course); if(!UL.length) return "";
      const codes = [...new Set(UL.flatMap(u => (u.standards || []).map(st => stdParse(st).code)))];
      return `OUR SCHOOL'S UNITS for ${t.grade}, ${c.course}: in the tags, write grade=${t.grade}; course=${c.course}; unit= exactly as one of these, and topic= one of its topics (in brackets):\n` + UL.map(u => "- " + u.name + ((u.topics || []).length ? " (" + u.topics.join("; ") + ")" : "")).join("\n")
        + (codes.length ? `\nStandard codes we use for this course: ${codes.slice(0, 90).join(", ")}${codes.length > 90 ? ", …" : ""}` : ""); };
    const parts = cs.map(one).filter(Boolean); if(!parts.length) return "";
    return (parts.length > 1 ? `This exam is for one of these courses: pick the one that fits.\n` : "") + parts.join("\n\n");
  };
  function buildUnits(src, d){
    const U = []; let passage = null;
    (src || S.items).forEach(it => {
      if(it.type === "note"){ passage = String(it.text || "").length >= 250 ? { items: [it] } : null; if(passage) U.push(passage); return; }
      if(it.type !== "q"){ passage = null; return; }
      if(passage) passage.items.push(it); else U.push({ items: [it] });
    });
    return U.filter(u => u.items.some(x => x.type === "q")).map((u, k) => Object.assign(u, { key: k, include: true, decision: "", tags: guessTags(u.items, d) }));
  }
  // duplicates and similar questions are looked up in the same course only (a filtered page, never everything)
  const POOL = {};
  async function poolFor(T){ const k = T.course || ("s:" + T.subject); if(!T.course && !T.subject) return []; if(!POOL[k]) POOL[k] = BACK.pool(T.course, T.subject).catch(() => []); return POOL[k]; }
  /* ✨ BEE's own mini tagger (#23): suggests unit, standard, difficulty and DOK with no AI service.
     It compares the question's words with (1) questions of the same course already in the library and
     (2) the course's unit names and standard descriptions, then lets the closest ones vote.
     Free, offline once the course's questions are loaded, any browser. The teacher always confirms. */
  const TG_STOP = new Set(("the and for are was were has have had this that these those with from into what which when where who whom whose why how does did doing done "
    + "will would shall should can could may might must not but all any each every some most more less many much such than then them they their there here "
    + "its it's you your yours our ours his her him she one two three four five six seven eight nine ten use used using given give show write find answer "
    + "question questions explain describe state name list choose correct following below above about between using also only both other another same "
    + "les des une est dans pour que qui sur par avec sont pas plus aux ces son ses leur leurs mais comme tout tous elle ils nous vous").split(" "));
  const tgStem = w => w.length > 5 ? w.replace(/(ations?|ments?|ings?|ness|ies|ied|ed|es|s)$/, "") : w.length > 4 ? w.replace(/(es|s)$/, "") : w;
  function tgTokens(t){
    return plain(t).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9 ]+/g, " ").split(/\s+/)
      .filter(w => w.length > 2 && !TG_STOP.has(w) && !/^\d+$/.test(w)).map(tgStem);
  }
  const tgText = items => items.map(x => [x.text, (x.options || []).join(" "), x.answer].filter(Boolean).join(" ")).join(" ");
  function tgVec(toks, idf){ const v = new Map(); toks.forEach(w => v.set(w, (v.get(w) || 0) + 1)); let n = 0;
    v.forEach((c, w) => { const x = (1 + Math.log(c)) * (idf.get(w) || 1); v.set(w, x); n += x * x; }); n = Math.sqrt(n) || 1; v.forEach((x, w) => v.set(w, x / n)); return v; }
  const tgCos = (a, b) => { let s = 0; const [x, y] = a.size < b.size ? [a, b] : [b, a]; x.forEach((v, w) => { const u = y.get(w); if(u) s += v * u; }); return s; };
  async function suggestTags(items, T){
    if(!T.grade || !(T.course || T.subject)) return null;
    const docs = [], q = tgTokens(tgText(items));
    if(!q.length) return null;
    const pool = T.course ? await poolFor(T) : [];
    const ck = T.grade + "\u0001" + T.course + "\u0001" + (T.subject || "") + "\u0001" + pool.length, hit = TGC.get(ck);
    if(hit) return tgScore(items, T, hit, q);
    pool.forEach(e => { if(e.course === T.course && e.status !== "removed") docs.push({ toks: tgTokens(e.words || e.preview), lib: e, w: 1 }); });
    unitsOf(T.grade, T.course).forEach(u => {
      docs.push({ toks: tgTokens(u.name.replace(/^.*?·\s*U\d+:\s*|^(unit|big idea)\s*\d+:\s*/i, "")).concat(tgTokens(u.name)), unit: u.name, w: .9 });
      (u.standards || []).forEach(st => { const p = stdParse(st); docs.push({ toks: tgTokens(p.label.replace(p.code, "")), unit: u.name, standard: p.code, w: .8 }); });
      (u.topics || []).forEach(tp => { const k = tgTokens(tp); docs.push({ toks: k.concat(k), unit: u.name, topic: tp, w: .85 }); });
    });
    ((courseOf(T.grade, T.course) || {}).standards || []).forEach(st => { const p = stdParse(st); docs.push({ toks: tgTokens(p.label.replace(p.code, "")), standard: p.code, any: true, w: .8 }); });
    if(!docs.length) return null;
    const df = new Map(); docs.forEach(d => new Set(d.toks).forEach(w => df.set(w, (df.get(w) || 0) + 1)));
    const idf = new Map(); df.forEach((n, w) => idf.set(w, Math.log(1 + docs.length / n)));
    docs.forEach(d => { d.vec = tgVec(d.toks, idf); });
    const prep = { docs, idf }; TGC.set(ck, prep); if(TGC.size > 40) TGC.delete(TGC.keys().next().value);
    return tgScore(items, T, prep, q);
  }
  const TGC = new Map();   // ⚡ per course: its documents and word weights, prepared once
  function tgScore(items, T, prep, q){
    const { docs, idf } = prep;
    const qv = tgVec(q, idf);
    const hits = docs.map(d => ({ d, s: tgCos(qv, d.vec) * d.w })).filter(h => h.s > .05).sort((a, b) => b.s - a.s);
    const vote = (key, from) => { const tally = new Map(); let tot = 0;
      from.forEach(h => { const v = h.d.lib ? h.d.lib[key] : h.d[key]; if(v === undefined || v === null || v === "") return; const w = h.s * h.s; tally.set(v, (tally.get(v) || 0) + w); tot += w; });
      if(!tot) return null; const [v, w] = [...tally].sort((a, b) => b[1] - a[1])[0];
      const conf = Math.min(1, (w / tot) * Math.min(1, from[0].s / .35)); return { v, conf, n: from.filter(h => (h.d.lib ? h.d.lib[key] : h.d[key]) === v).length }; };
    const ours = new Set(unitsOf(T.grade, T.course).map(u => u.name)), unitOf = h => h.d.lib ? h.d.lib.unit : h.d.unit;
    const libTop = hits.filter(h => h.d.lib).slice(0, 5);
    // unit: only our own units can win; standard: within the chosen unit, and a standard also brings its unit
    let unit = vote("unit", hits.filter(h => ours.has(unitOf(h))).slice(0, 7));
    const chosen = T.unit || (unit && unit.conf >= .3 ? unit.v : "");
    const stdHits = hits.filter(h => (h.d.lib ? h.d.lib.standard : h.d.standard) && (!chosen || h.d.any || unitOf(h) === chosen)).slice(0, 7);
    const standard = vote("standard", stdHits);
    if(!T.unit && standard && standard.conf >= .3){ const h = stdHits.find(x => (x.d.lib ? x.d.lib.standard : x.d.standard) === standard.v && ours.has(unitOf(x)));
      if(h && (!unit || unit.conf < .3 || unit.v !== unitOf(h))) unit = { v: unitOf(h), conf: Math.max(standard.conf, unit && unit.v === unitOf(h) ? unit.conf : 0), n: 1 }; }
    let dok = vote("dok", libTop);
    if(!dok){   // no look-alikes yet: a rough guess from the question's verbs (Webb), shown as "a guess"
      const v = plain(tgText(items)).toLowerCase();
      const d = /\b(design|investigate|plan an|create an? (?:experiment|model|argument)|research)\b/.test(v) ? 4 : /\b(explain|justify|why|analy[sz]e|evaluate|compare and contrast|argue|predict|interpret|prove)\b/.test(v) ? 3
        : /\b(solve|calculate|find|simplify|compare|classify|estimate|graph|convert|use the|summari[sz]e|describe how)\b/.test(v) ? 2 : /\b(name|identify|define|which|what is|list|label|recall|state)\b/.test(v) ? 1 : 0;
      if(d) dok = { v: d, conf: .3, n: 0 }; }
    const inUnit = T.unit || (unit && unit.conf >= .3 ? unit.v : "");
    const topic = inUnit ? vote("topic", hits.filter(h => (h.d.lib ? h.d.lib.topic : h.d.topic) && unitOf(h) === inUnit).slice(0, 7)) : null;
    return { unit, topic, standard, difficulty: vote("difficulty", libTop), dok, basis: { library: libTop.length, curriculum: hits.slice(0, 7).filter(h => !h.d.lib).length } };
  }
  const confWord = c => c >= .6 ? "likely" : c >= .35 ? "possible" : "a guess";
  // fills the empty tags of one question (never overwrites a choice) and remembers which ones were suggested
  async function applySuggestion(u){
    const T = u.tags; let r = null;
    if(T.grade && !T.course){   // course not known (e.g. "Grade 8 · Mathematics" = 2 courses): try each and keep the clearest match
      const cands = allCourses().filter(c => c.grade === T.grade && (!T.subject || c.subject === T.subject));
      if(cands.length && cands.length <= 12){ let best = null;
        for(const c of cands){ const x = await suggestTags(u.items, Object.assign({}, T, { subject: c.subject, course: c.course, unit: "", standard: "" })).catch(() => null);
          const sc = x && x.unit ? x.unit.conf : 0; if(sc > (best ? best.sc : 0)) best = { c, x, sc }; }
        if(best && best.sc >= .35){ T.course = best.c.course; T.subject = best.c.subject; T.discipline = best.c.discipline; T._sug = T._sug || {}; T._sug.course = best.sc; r = best.x; } }
    }
    if(!r) r = await suggestTags(u.items, T); if(!r) return T._sug && T._sug.course ? 1 : 0;
    T._sug = T._sug || {}; let n = T._sug.course && !T.unit ? 1 : 0;
    [["unit", .3], ["topic", .3], ["standard", .3], ["difficulty", .25], ["dok", .25]].forEach(([k, min]) => {
      const x = r[k]; if(!x || T[k] || x.conf < min) return;
      if(k === "standard" && !standardsOf(T.grade, T.course, T.unit).some(s => s.code === x.v)) return;
      if(k === "topic" && !topicsOf(T.grade, T.course, T.unit).includes(x.v)) return;
      T[k] = k === "dok" ? +x.v : x.v; T._sug[k] = x.conf; n++; });
    T._sugBasis = r.basis; return n;
  }

  // every shared question needs these; a standard too when the unit has a list (or "None of these fits")
  const missingTags = T => ["grade", "subject", "course", "unit", "type", "difficulty", "dok"].filter(k => !T[k])
    .concat(T.unit && !T.topic && topicsOf(T.grade, T.course, T.unit).length ? ["topic"] : [])
    .concat(T.grade && T.course && T.unit && !T.standard && !T._stdNone && standardsOf(T.grade, T.course, T.unit).length ? ["standard"] : []);
  async function checks(u){
    const R = [], T = u.tags, qs = u.items.filter(x => x.type === "q");
    if(qs.some(q => !String(q.text || "").trim() && !q.img && !q.pics)) R.push({ lv: "block", m: "A question has no text." });
    qs.forEach(q => { if(Array.isArray(q.options) && q.options.length){ const n = (q.correct || []).length;
      if(q.mcq === "multi" ? n < 1 : n !== 1) R.push({ lv: "block", m: q.mcq === "multi" ? "Mark at least one correct option." : "Mark exactly one correct option (✓)." }); } });
    const fp = u.fp = libFingerprint(u.items);
    const dup0 = await BACK.byFp(fp).catch(() => null), dup = dup0 && SH.edit && (dup0.id === SH.edit.id || dup0.variantOf === "edit:" + SH.edit.id) ? null : dup0;
    const mineDup = dup && dup.author && ME && dup.author.id === ME.id && (dup.status === "returned" || (dup.status === "pending" && await BACK.broken(dup.id).catch(() => false)));
    if(mineDup){ u.replace = dup.id; R.push({ lv: "ok", m: dup.status === "returned" ? "Shares it again: it replaces your question the reviewer sent back." : "Shares it again: the first time its content didn't save, so this copy replaces it." }); }
    else u.replace = u.replace && u.replaceKeep ? u.replace : null;
    if(dup && dup.status !== "removed" && !mineDup){ return [{ lv: "dup", m: u.items.some(x => x.lib && x.lib.id === dup.id) ? "Already in the library: it came from there and is unchanged." : `Duplicate: the same wording is already in the library (shared by ${dup.author && dup.author.name || "someone"}). It won't be shared twice: here it is.`, id: dup.id, dup }]; }   // only this matters: no tag or ✓ checks for a copy that won't be shared
    const miss = missingTags(T);
    if(miss.length) R.push({ lv: "block", m: "Required: " + miss.map(k => ({ dok: "DOK (depth)", standard: "standard (or “None of these fits”)" }[k] || k)).join(", ") + "." });
    const W = words(libFpText(u.items));
    const self = e => SH.edit && (e.id === SH.edit.id || e.variantOf === "edit:" + SH.edit.id);   // ✏️ not similar to itself (or its own change)
    u.similar = (await poolFor(T)).filter(e => !self(e)).map(e => ({ e, s: jaccard(W, words(e.words)) })).filter(x => x.s >= .45).sort((a, b) => b.s - a.s).slice(0, 3);
    const from = u.items.map(x => x.lib && x.lib.id).find(Boolean), fe = from && SH.from[from];
    if(SH.edit){ R.push({ lv: "ok", m: SH.edit.e.author && ME && SH.edit.e.author.id === ME.id ? "Saves your library question (the same question, in its place)." : `Saves ${SH.edit.e.author && SH.edit.e.author.name || "the"}'s library question, marked as edited by you.` }); return R; }   // ✏️ editing: not a new share
    if(fe && fe.status === "returned" && fe.author && ME && fe.author.id === ME.id && !mineDup){   // edited after it was sent back: replaces it
      u.replace = from; u.replaceKeep = true; if(!R.some(x => x.lv === "ok")) R.push({ lv: "ok", m: "Shares your corrected question: it replaces the one the reviewer sent back." }); }
    else if(from && !u.decision && !mineDup){ u.decision = "variant"; u.variantOf = from; }
    if(u.similar.length && !u.decision) R.push({ lv: "decide", m: `${u.similar.length} similar ${u.similar.length === 1 ? "question is" : "questions are"} already in this course: skip, or share as a variant.` });
    if(u.decision === "skip") R.push({ lv: "skip", m: "Skipped: not shared." });
    if(u.decision === "variant") R.push({ lv: "ok", m: "Shared as a variant" + (u.variantOf ? " of a library question." : ".") });
    if(qs.some(q => !(q.options && q.options.length) && !String(q.answer || "").trim())) R.push({ lv: "warn", m: "No model answer: reviewers and other teachers find one very helpful (✎ Answer)." });
    const big = u.items.reduce((a, x) => a + (x.img && x.img.src ? x.img.src.length : 0) + Object.values(x.pics || {}).reduce((b, p) => b + String(p.src || "").length, 0), 0);
    if(big > 300e3) R.push({ lv: "info", m: `Pictures will be made smaller before sharing (about ${Math.round(big * .75 / 1024)} KB now).` });
    return R;
  }
  const recheck = async u => { u.checks = await checks(u); };
  const state = u => { const c = u.checks || []; return c.find(x => x.lv === "dup") ? "dup" : c.find(x => x.lv === "skip") ? "skip" : c.find(x => x.lv === "block" || x.lv === "decide") ? "fix" : "ready"; };
  const DOT = { ready: ["✓", "#2E7D32", "Ready"], fix: ["!", "#B4452F", "Needs a fix"], dup: ["=", "#7A7062", "Already in the library"], skip: ["–", "#8C8577", "Skipped"] };

  async function openShare(){
    if(!ME) return signIn(openShare);
    try{ await loadAll(true); }catch(e){ return toast("⚠️ " + e.message, 6000); }
    if(SETUP) return toast("The library isn't set up on SharePoint yet: open 📚 From library to set it up.", 6000);
    Object.keys(POOL).forEach(k => delete POOL[k]);
    const fromIds = [...new Set(S.items.map(x => x.lib && x.lib.id).filter(Boolean))];
    SH.from = {}; (await BACK.summaries(fromIds).catch(() => [])).forEach(e => { SH.from[e.id] = e; });
    SH.edit = LE.on || null;
    SH.units = buildUnits(); SH.sel = 0; SH.ok = false; SH.busy = false; SH.when = "now";
    if(SH.edit && SH.units.length !== 1) return toast("A library question is one question (with its parts, or one source with its questions). Remove the extra ones, or share them separately after.", 7000);
    // questions of one exam usually share a course: an untagged question takes the course most of the others have
    const cnt = {}; SH.units.forEach(u => { if(u.tags.grade && u.tags.course){ const k = u.tags.grade + "\u0001" + u.tags.course; cnt[k] = (cnt[k] || 0) + 1; } });
    const top = Object.entries(cnt).sort((a, b) => b[1] - a[1])[0];
    if(top){ const [g, c] = top[0].split("\u0001"), co = courseOf(g, c);
      SH.units.forEach(u => { const T = u.tags; if(!T.course && co && (!T.grade || T.grade === g) && (!T.subject || T.subject === co.subject)){ T.grade = g; T.course = c; T.subject = co.subject; T.discipline = co.discipline; T._sug = Object.assign(T._sug || {}, { course: .7 }); } }); }
    for(const u of SH.units) await applySuggestion(u).catch(() => 0);   // ✨ BEE's tagger runs by itself (empty boxes only)
    const d = new Date(S.d.date || ""); SH.date = !isNaN(d) && d > new Date() ? d.toISOString().slice(0, 10) : "";
    if(SH.date && !SH.edit) SH.when = "after";
    if(!SH.units.length) return toast("There are no questions in this exam to share yet.");
    toast("Checking the questions…", 1500);
    await BACK.prefetchFps(SH.units.map(u => libFingerprint(u.items))).catch(() => {});
    await Promise.all(SH.units.map(recheck));
    drawShare(); openModal("#libShareModal");
  }
  const plain = t => String(t || "").replace(/\$+/g, "").replace(/\\[a-zA-Z]+/g, " ").replace(/[{}*_^]/g, "").replace(/\s+/g, " ").trim();
  function unitTitle(u){
    const q = u.items.filter(x => x.type === "q"), num = it => { let n = 0; for(const x of S.items){ if(x.type === "q") n++; if(x === it) return n; } return "?"; };
    return u.items.length > 1 ? `Text + Q${num(q[0])}–${num(q[q.length - 1])}` : `Q${num(q[0])}`;
  }
  /* the question exactly as BEE prints it: a small PDF of these items (answer key on), cropped to them */
  let PPV = 0;
  async function paperPreview(items, box){
    const run = ++PPV;
    try{
      if(!window.pdfjsLib || typeof buildPDF !== "function") return;
      const its = items.map(x => JSON.parse(JSON.stringify(x)));
      await prepareMath({ items: its, logo: S.logo });
      if(run !== PPV) return;
      const keepI = S.items, keepD = S.d; let doc;
      try{ S.items = its; S.d = Object.assign({}, keepD, { rubricOn: false }); doc = buildPDF({ key: true, noCover: true }); }
      finally{ S.items = keepI; S.d = keepD; }
      const ids = new Set(its.map(x => x.id)), R = (doc.__regions || []).filter(r => ids.has(r.id));
      if(!R.length) return;
      const pdf = await pdfjsLib.getDocument({ data: doc.output("arraybuffer"), isEvalSupported: false }).promise;
      const [PW, PH] = doc.__size, out = document.createElement("div"); out.className = "lib-paper";
      const pages = [...new Set(R.map(r => r.p))].sort((a, b) => a - b), W = Math.max(280, box.clientWidth - 4), dpr = Math.min(2, window.devicePixelRatio || 1);
      for(const pno of pages){
        const rr = R.filter(r => r.p === pno), y0 = Math.max(0, Math.min(...rr.map(r => r.y0)) - 3), y1 = Math.min(PH, Math.max(...rr.map(r => r.y1)) + 3);
        const page = await pdf.getPage(pno), v1 = page.getViewport({ scale: 1 }), sc = W / v1.width * dpr, vp = page.getViewport({ scale: sc });
        const full = document.createElement("canvas"); full.width = Math.floor(vp.width); full.height = Math.floor(vp.height);
        await page.render({ canvasContext: full.getContext("2d"), viewport: vp }).promise;
        const k = full.height / PH, x0 = Math.floor(16 * k), c = document.createElement("canvas"); c.width = full.width - 2 * x0; c.height = Math.max(1, Math.floor((y1 - y0) * k));   // without the page border
        c.getContext("2d").drawImage(full, -x0, -Math.floor(y0 * k)); c.style.width = Math.floor(c.width / dpr) + "px"; c.style.height = Math.floor(c.height / dpr) + "px";
        c.setAttribute("role", "img"); c.setAttribute("aria-label", "The question as it prints, with the answer key"); out.appendChild(c);
      }
      pdf.destroy();
      if(run === PPV && box.isConnected) box.replaceChildren(out);
    }catch(e){ console.warn("paper preview", e); }   // the quick preview stays
  }
  function drawShare(){
    const U = SH.units, u = U[SH.sel];
    $("#libShList").innerHTML = U.map((x, i) => { const st = state(x), [ic, col, lab] = DOT[st], pri = { dup: 1, skip: 2, block: 3, decide: 4, warn: 5 };
      const first = (x.checks.filter(c => c.lv in pri).sort((a, b) => pri[a.lv] - pri[b.lv])[0] || {}).m;
      return `<button type="button" class="lib-sh-row${i === SH.sel ? " on" : ""}" data-u="${i}"><span class="lib-dot" style="background:${col}">${ic}</span><span><b>${esc(unitTitle(x))}</b> ${esc(lab)}<br>${first ? `<span class="hint">${esc(first)}</span>` : `<span class="hint lib-clamp">${rh(String(x.items.find(y => y.type === "q").text || "").split("\n")[0])}</span>`}</span></button>`; }).join("");
    const T = u.tags, cs = allCourses().filter(c => !T.grade || c.grade === T.grade);
    const subjects = [...new Set(cs.map(c => c.subject))].sort(), courses = [...new Set(cs.filter(c => !T.subject || c.subject === T.subject).map(c => c.course))].sort();
    const UL = unitsOf(T.grade, T.course), SL = standardsOf(T.grade, T.course, T.unit), TL = topicsOf(T.grade, T.course, T.unit), needs = missingTags(T);
    // a list from the curriculum + "Other…" (type your own); with no list, just a box to type in
    const pickOrOther = (label, k, v, other, list, ph, why) => {
      if(!list.length) return `<label>${label}<input data-t="${k}" class="lib-in" value="${esc(v)}" placeholder="${esc(why || ph)}"${k === "unit" ? ` list="libShUnits"` : ""}>${k === "unit" ? `<datalist id="libShUnits"></datalist>` : ""}</label>`;
      const inList = list.some(x => x[0] === v), isOther = other || (v && !inList);
      return `<label>${label}<select data-pick="${k}" class="lib-in"><option value="">Choose…</option>${list.map(([val, lab]) => `<option value="${esc(val)}"${val === v && !isOther ? " selected" : ""} title="${esc(lab)}">${esc(lab.length > 60 ? lab.slice(0, 58) + "…" : lab)}</option>`).join("")}${k === "standard" ? `<option value="__none"${T._stdNone && !v ? " selected" : ""}>None of these fits</option>` : ""}<option value="__other"${isOther ? " selected" : ""}>Other…</option></select>`
        + (isOther ? `<input data-t="${k}" class="lib-in lib-other" value="${esc(v)}" placeholder="${esc(ph)}" aria-label="${label} (your own)">` : "") + `</label>`;
    };
    const opt = (v, list, ph) => `<option value="">${ph}</option>` + list.map(x => { const [val, lab] = Array.isArray(x) ? x : [x, x]; return `<option value="${esc(val)}"${String(val) === String(v) ? " selected" : ""}>${esc(lab)}</option>`; }).join("");
    $("#libShTags").innerHTML = `
      <div class="lib-sh-h"><b>${esc(unitTitle(u))} · tags</b><span class="hint">picked from the school list</span>${U.length > 1 ? `<button type="button" class="lib-link" id="libShAll">Use these tags for all questions</button>` : ""}</div>
      <div class="lib-sug-bar"><button type="button" class="btn sm" id="libShSug" title="Fills the empty unit, standard, difficulty and DOK from similar questions in the library and our unit list">✨ Suggest tags</button>${U.length > 1 ? `<button type="button" class="lib-link" id="libShSugAll">✨ for every question</button>` : ""}
        <span class="hint">${T._sug && Object.keys(T._sug).length ? "✨ Filled in: " + Object.entries(T._sug).map(([k, c]) => `${{ grade: "Grade", subject: "Subject", course: "Course", unit: "Unit", topic: "Topic", standard: "Standard", difficulty: "Difficulty", dok: "DOK" }[k] || k} (${c === "ai" ? "from the AI's tags" : confWord(c)})`).join(", ")
          + `. Outlined in gold: check them.` : "BEE fills empty boxes by itself when it can; you can change anything."}${needs.length ? ` <b class="lib-need">Still needed: ${needs.map(k => ({ dok: "DOK" }[k] || k)).join(", ")}.</b>` : ""}</span></div>
      <div class="lib-sh-grid">
        <label>Grade *<select data-t="grade" class="lib-in">${opt(T.grade, (CUR.grades || []).map(g => g.grade), "Choose…")}</select></label>
        <label>Subject *<select data-t="subject" class="lib-in">${opt(T.subject, subjects, "Choose…")}</select></label>
        <label>Course *<select data-t="course" class="lib-in">${opt(T.course, courses, "Choose…")}</select></label>
        ${pickOrOther("Unit *", "unit", T.unit, T._unitOther, UL.map(u => [u.name, u.name]), "e.g. Cells", T.course ? "" : "Choose a course first")}
        ${pickOrOther(TL.length ? "Topic *" : "Topic", "topic", T.topic, T._topicOther, TL.map(x => [x, x]), "e.g. scientific notation", T.unit ? "" : "Choose a unit first")}
        ${pickOrOther(SL.length ? "US standard *" : "US standard", "standard", T.standard, T._stdOther, SL.map(x => [x.code, x.label]), "e.g. 8.EE.A.1", "")}
        <label>Type *<select data-t="type" class="lib-in">${opt(T.type, (CUR.types || []).map(t => [t.id, t.label]), "Choose…")}</select></label>
        <label>Difficulty *<select data-t="difficulty" class="lib-in">${opt(T.difficulty, (CUR.difficulty || []).map(d => [d, cap(d)]), "Choose…")}</select></label>
        <label>Depth (DOK) *<select data-t="dok" class="lib-in">${opt(T.dok, [[1, "1 · Recall"], [2, "2 · Apply"], [3, "3 · Reason"], [4, "4 · Extend"]], "Choose…")}</select></label>
      </div>`;
    Object.keys(T._sug || {}).forEach(k => { const el = $(`#libShTags [data-t="${k}"], #libShTags [data-pick="${k}"]`); if(el) el.classList.add("lib-sug"); });
    needs.forEach(k => { const el = $(`#libShTags [data-t="${k}"], #libShTags [data-pick="${k}"]`); if(el) el.classList.add("lib-req"); });
    if(T.course || T.subject) poolFor(T).then(p => { const dl = $("#libShUnits"); if(dl) dl.innerHTML = [...new Set(p.map(e => e.unit).filter(Boolean))].sort().map(x => `<option value="${esc(x)}">`).join(""); });
    const ch = u.checks.filter(c => c.lv !== "skip");
    setTimeout(() => ch.filter(c => c.dup).forEach(c => showDup(c.dup)), 0);
    $("#libShChecks").innerHTML = ch.map(c => `<div class="lib-ck ${c.lv}">${{ block: "⛔", decide: "≈", dup: "=", warn: "⚠️", info: "🖼", ok: "✓" }[c.lv] || "•"} ${esc(c.m)}${c.id && !c.dup ? ` <a href="#" data-open="${c.id}">open it</a>` : ""}</div>${c.dup ? `<div class="lib-dupq" data-dupq="${esc(c.id)}"><div class="hint">Loading the question already there…</div></div>` : ""}`).join("") || `<div class="lib-ck ok">✓ Ready to share.</div>`;
    $("#libShSim").innerHTML = (u.similar && u.similar.length && state(u) !== "dup") ? `<div class="lib-sh-h"><b>Similar in this course</b></div>` + u.similar.map(s => `<div class="lib-sim">“${esc(s.e.preview.slice(0, 110))}” <span class="hint">· ${Math.round(s.s * 100)}% alike · ${esc(s.e.grade)}</span></div>`).join("")
      + `<div class="lib-sim-btns"><button type="button" class="btn sm${u.decision === "skip" ? " on" : ""}" data-dec="skip">Skip ${esc(unitTitle(u))}</button><button type="button" class="btn sm${u.decision === "variant" ? " on" : ""}" data-dec="variant">Share as a variant</button></div>` : "";
    $("#libShPv").innerHTML = u.items.map((it, i) => itemHTML(it, u.items.length > 1 && it.type === "q" ? u.items.slice(0, i + 1).filter(x => x.type === "q").length : 0, true)).join("");
    paperPreview(u.items, $("#libShPv"));   // then the real printed look (answer key on), as in the exam preview
    const go = U.filter(x => state(x) === "ready");
    const subj = [...new Set(go.map(x => x.tags.subject))], revs = subj.map(s => reviewersOf(s).filter(n => n !== ME.name)).flat();
    $("#libShWho").innerHTML = go.length ? `${go.length} ${go.length === 1 ? "question goes" : "questions go"} to <b>${revs.length ? esc([...new Set(revs)].join(", ")) : "the admin"}</b> for review.` + (SH.when === "after" && SH.date ? ` They become visible after <b>${esc(SH.date)}</b>.` : "") : "Nothing is ready to share yet.";
    $("#libShGo").textContent = SH.edit ? (SH.busy ? "Saving…" : "💾 Save changes") : SH.busy ? "Sharing…" : `Share ${go.length} ${go.length === 1 ? "question" : "questions"}`;
    $("#libShGo").disabled = SH.busy || !go.length || !SH.ok || (SH.when === "after" && !SH.date) || !canSave();
    $("#libShKeyNote").classList.toggle("hidden", canSave());
    $("#libShDate").value = SH.date; $("#libShDate").disabled = SH.when !== "after";
    document.querySelectorAll('input[name="libShWhen"]').forEach(r => { r.checked = r.value === SH.when; });
    $("#libShOk").checked = SH.ok;
  }
  async function setTag(k, v){
    const u = SH.units[SH.sel], T = u.tags; T[k] = k === "dok" ? (v ? +v : "") : v; if(T._sug) delete T._sug[k];
    if(k === "grade"){ const ok = allCourses().some(c => c.grade === T.grade && c.subject === T.subject); if(!ok){ T.subject = ""; T.course = ""; } else if(!allCourses().some(c => c.grade === T.grade && c.course === T.course)) T.course = ""; }
    if(k === "subject") T.course = "";
    if(k === "grade" || k === "subject" || k === "course"){ if(!unitsOf(T.grade, T.course).some(u => u.name === T.unit) && !T._unitOther){ T.unit = ""; T.standard = ""; T.topic = ""; } }
    if(k === "subject" || k === "course"){ const c = allCourses().find(c => (!T.grade || c.grade === T.grade) && c.subject === T.subject && (!T.course || c.course === T.course)); T.discipline = c ? c.discipline : ""; }
    if(T.subject && !T.course){ const only = [...new Set(allCourses().filter(c => (!T.grade || c.grade === T.grade) && c.subject === T.subject).map(c => c.course))]; if(only.length === 1) T.course = only[0]; }
    if(["grade", "subject", "course"].includes(k) && T.grade && T.course) await applySuggestion(u).catch(() => 0);
    await recheck(u); drawShare();
  }
  $("#libShareModal").addEventListener("change", e => {
    const t = e.target;
    if(t.dataset.pick){ const u = SH.units[SH.sel], T = u.tags, k = t.dataset.pick; if(T._sug) delete T._sug[k];
      const ok = { unit: "_unitOther", standard: "_stdOther", topic: "_topicOther" }[k];
      if(t.value === "__other"){ T[ok] = true; T[k] = ""; }
      else{ T[ok] = false; T[k] = t.value; }
      if(k === "unit" && !topicsOf(T.grade, T.course, T.unit).includes(T.topic) && !T._topicOther) T.topic = "";
      if(k === "standard"){ T._stdNone = t.value === "__none"; if(T._stdNone){ T.standard = ""; T._stdOther = false; } }
      if(k === "unit" && !standardsOf(T.grade, T.course, T.unit).some(x => x.code === T.standard)){ T.standard = ""; T._stdOther = false; T._stdNone = false; }
      if(k === "unit" && T.unit) applySuggestion(u).catch(() => 0).then(() => recheck(u)).then(drawShare); else recheck(u).then(drawShare);
      drawShare(); if(T._unitOther || T._stdOther){ const i = $("#libShTags .lib-other"); if(i) i.focus(); } return; }
    if(t.dataset.t) return setTag(t.dataset.t, t.value);
    if(t.name === "libShWhen"){ SH.when = t.value; drawShare(); }
    if(t.id === "libShDate"){ SH.date = t.value; drawShare(); }
    if(t.id === "libShOk"){ SH.ok = t.checked; drawShare(); }
  });
  $("#libShareModal").addEventListener("input", e => { const t = e.target; if(t.dataset.t === "unit" || t.dataset.t === "standard" || t.dataset.t === "topic"){ SH.units[SH.sel].tags[t.dataset.t] = t.value.trim(); } });
  $("#libShareModal").addEventListener("click", async e => {
    const r = e.target.closest("[data-u]"); if(r){ SH.sel = +r.dataset.u; drawShare(); return; }
    const d = e.target.closest("[data-dec]"); if(d){ const u = SH.units[SH.sel]; u.decision = u.decision === d.dataset.dec ? "" : d.dataset.dec; if(u.decision === "variant" && !u.variantOf && u.similar && u.similar[0]) u.variantOf = u.similar[0].e.id; await recheck(u); drawShare(); return; }
    if(e.target.id === "libShSug" || e.target.id === "libShSugAll"){
      const all = e.target.id === "libShSugAll", list = all ? SH.units : [SH.units[SH.sel]];
      if(!list.some(u => u.tags.grade)) return toast("Choose the grade first: the suggestions come from that grade's courses.");
      e.target.disabled = true; let n = 0, q = 0;
      for(const u of list){ const k = await applySuggestion(u).catch(() => 0); if(k){ n += k; q++; await recheck(u); } }
      drawShare(); toast(n ? `✨ ${n} tag${n === 1 ? "" : "s"} suggested${all ? ` for ${q} question${q === 1 ? "" : "s"}` : ""}. They're outlined in gold: check them.` : "✨ Nothing to suggest: the boxes are filled, or nothing in this course is close enough yet.", 5000); return; }
    if(e.target.id === "libShAll"){ const src = SH.units[SH.sel].tags; SH.units.forEach(u => { ["grade", "subject", "discipline", "course", "unit", "difficulty"].forEach(k => { if(src[k]) u.tags[k] = src[k]; }); });
      await Promise.all(SH.units.map(recheck)); drawShare(); toast("Grade, subject, course, unit and difficulty copied to every question."); return; }
    const o = e.target.closest("[data-open]"); if(o){ e.preventDefault(); $("#libShareModal").classList.remove("open"); F.showIn = true; F.q = "";
      const d = DUPROW[o.dataset.open];   // 🔎 straight to that question: its grade, subject and course, and its first words
      if(d){ F.grades = new Set(d.grade ? [d.grade] : []); F.subject = d.subject || ""; F.course = d.course || ""; F.unit = ""; F.topic = ""; F.type = ""; F.diff = new Set(); F.std = ""; F.dok = new Set(); F.seeded = true;
        F.q = String(d.preview || "").toLowerCase().replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter(w => w.length > 3).slice(0, 5).join(" "); }
      open(); if($("#libQ")) $("#libQ").value = F.q; }
  });
  async function shrink(img){
    if(!img || !img.src || img.src.length < 250e3) return img;
    try{ const i = await loadImg(img.src); const r = drawToJpeg(i, i.naturalWidth, i.naturalHeight, 1200, 0); return r.src.length < img.src.length ? Object.assign({}, img, r) : img; }catch(_){ return img; }
  }
  $("#libShGo").onclick = async () => {
    if(SH.edit) return saveEdit();
    const go = SH.units.filter(u => state(u) === "ready"); if(!go.length) return;
    SH.busy = true; drawShare();
    const now = new Date().toISOString(), release = SH.when === "after" && SH.date ? new Date(SH.date + "T00:00:00").toISOString() : null, made = [];
    try{
      let before = 0, after = 0;
      for(const u of go){
        const items = [];
        for(const src of u.items){
          const it = JSON.parse(JSON.stringify(src)); delete it.id; delete it.lib; delete it.tags; delete it.ai; (it.subs || []).forEach(sb => { delete sb.id; });
          if(it.img){ before += it.img.src.length; it.img = await shrink(it.img); after += it.img.src.length; }
          if(it.pics) for(const k of Object.keys(it.pics)){ before += String(it.pics[k].src || "").length; it.pics[k] = await shrink(it.pics[k]); after += String(it.pics[k].src || "").length; }
          items.push(it);
        }
        const id = u.replace || ("L" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5));
        const tags = Object.assign({}, u.tags); Object.keys(tags).filter(k => k[0] === "_").forEach(k => delete tags[k]);
        const E = { bee: "library-item", v: 1, id, tags, author: { id: ME.id, name: ME.name }, status: "pending", releaseAt: release, createdAt: now, updatedAt: now,
          fp: libFingerprint(items), variantOf: u.decision === "variant" ? (u.variantOf || null) : null, usedIn: 0, reports: [], items };
        const first = items.find(x => x.type === "q") || items[0];
        made.push({ u, E, replace: !!u.replace, ix: { id, grade: tags.grade, subject: tags.subject, discipline: tags.discipline, course: tags.course, unit: tags.unit, topic: tags.topic || "", standard: tags.standard, type: tags.type,
          difficulty: tags.difficulty, dok: tags.dok, author: E.author, status: "pending", releaseAt: release, createdAt: now, fp: E.fp, usedIn: 0, variantOf: E.variantOf,
          n: items.filter(x => x.type === "q").length, pic: items.some(x => x.img || x.pics), preview: String((tags.type === "group" ? items[0] : first).text || "").replace(/\s+/g, " ").slice(0, 220), words: libFpText(items).slice(0, 400) } });
      }
      await BACK.share(made);
      made.forEach(m => { delete FULL[m.E.id]; m.u.items.forEach(it => { it.lib = { id: m.E.id, shared: true, at: Date.now() }; }); });
      changed(); $("#libShareModal").classList.remove("open"); refreshAcct();
      toast(`📤 Shared ${made.length} ${made.length === 1 ? "question" : "questions"} with the library. ${release ? "Visible after " + SH.date + ", once approved." : "They're waiting for review."}` + (before > after + 50e3 ? ` Pictures made smaller: ${Math.round(before * .75 / 1024)} → ${Math.round(after * .75 / 1024)} KB.` : ""), 7000);
    }catch(e){
      toast("⚠️ Sharing stopped: " + e.message, 8000);
    }finally{ SH.busy = false; if($("#libShareModal").classList.contains("open")) drawShare(); }
  };
  $("#libShKeyAdd").onclick = () => { const k = $("#libShKey").value.trim(); if(!k) return; ME.key = k; saveMe(); drawAcct(); drawShare(); toast("Key saved in this browser. You can share now."); };
  document.querySelectorAll("[data-libshare]").forEach(b => b.onclick = () => { $("#dlMenu").classList.add("hidden"); openShare(); });
  // Share to library: toolbar 📤 Share and File › Share to library (no longer in Download)

  /* ======================= ✏️ Edit library questions (#65) =======================
     Teachers: their own questions (waiting / sent back: edit freely, it goes to review; approved: tag fixes save at once,
     a change to the wording or answer becomes a new version to review, the approved one stays until it's accepted).
     Reviewers (their subject) and the admin: edit directly, marked "edited by". Admin: anyone's questions (Author filter),
     change author, retag several at once. Editing happens in BEE's own editor; the exam is put aside and comes back after. */
  const isEditRev = e => String((e && e.variantOf) || "").startsWith("edit:");
  const canEditDirect = e => !!(ME && e && (isAdmin(ME.id) || revSubjects(ME.id).includes(e.subject)));
  const canEdit = e => !!(ME && e && e.status !== "removed" && (canEditDirect(e) || (e.author && e.author.id === ME.id)));
  const LE = { on: null };
  const plainItems = items => JSON.stringify((items || []).map(x => { const y = JSON.parse(JSON.stringify(x)); delete y.id; delete y.lib; delete y.tags; delete y.ai; (y.subs || []).forEach(sb => { delete sb.id; }); return y; }));
  async function prepItems(src){
    const items = [];
    for(const s0 of src){
      const it = JSON.parse(JSON.stringify(s0)); delete it.id; delete it.lib; delete it.tags; delete it.ai; (it.subs || []).forEach(sb => { delete sb.id; });
      if(it.img) it.img = await shrink(it.img);
      if(it.pics) for(const k of Object.keys(it.pics)) it.pics[k] = await shrink(it.pics[k]);
      items.push(it);
    }
    return items;
  }
  const cleanTags = T => { const t = Object.assign({}, T); Object.keys(t).filter(k => k[0] === "_").forEach(k => delete t[k]); return t; };
  // a question saved over itself: same ID, place, author, use count, release; the last 3 versions kept for undo
  function overwrite(O, e, ch, now){
    const edits = (O.edits || []).slice(-2).concat({ at: now, by: ME.name, tags: O.tags, items: O.items });
    return Object.assign({}, O, { id: O.id || e.id, author: O.author || e.author, status: e.status, releaseAt: e.releaseAt || null, usedIn: e.usedIn || O.usedIn || 0,
      reviewedBy: e.reviewedBy || O.reviewedBy || "", reviewedAt: e.reviewedAt || O.reviewedAt || null, note: e.note || "", createdAt: O.createdAt || e.createdAt, updatedAt: now, edits }, ch);
  }
  async function startEdit(id){
    if(LE.on) return toast("Finish the question you're editing first: 💾 Save to library or Cancel.");
    const e = shownOne(id) || (await BACK.summaries([id]).catch(() => []))[0];
    if(!canEdit(e)) return toast("You can edit only your own questions.");
    let E; try{ E = await entry(id); }catch(err){ return toast("⚠️ " + err.message, 6000); }
    if(!E || !(E.items || []).length) return toast("This question's content didn't save, so it can't be edited: share it again from your exam.", 7000);
    $("#libMineModal").classList.remove("open");
    LE.on = { id, e, E, back: snapshot() };
    window.__libEdit = true;   // the exam is put aside: nothing is saved while the library question is in the editor
    const items = JSON.parse(JSON.stringify(E.items));
    items.forEach(it => { it.id = nid(); it.lib = { id, edit: true }; (it.subs || []).forEach(sb => { sb.id = nid(); }); });
    S.items = items; close(); render(); changed(); editBar();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  function editBar(){
    let b = $("#libEditBar"); const L = LE.on;
    if(!L){ if(b) b.remove(); document.body.classList.remove("lib-editing"); return; }
    if(!b){ b = document.createElement("div"); b.id = "libEditBar"; b.setAttribute("role", "region"); b.setAttribute("aria-label", "Editing a library question"); document.body.prepend(b); }
    document.body.classList.add("lib-editing");
    const e = L.e, own = e.author && e.author.id === ME.id;
    const how = isAdmin(ME.id) || (canEditDirect(e) && !own) ? "Your changes save straight away (marked as edited by you)." : e.status === "approved" ? "Tag fixes save at once; a change to the wording or answer goes to review, and the approved question stays until it's accepted." : "It goes to review when you save.";
    b.innerHTML = `<span class="lib-eb-t">✏️ <b>Editing a library question</b>${own ? "" : ` by ${esc(e.author && e.author.name || "?")}`} · ${esc(how)} Your exam is safe: it comes back when you finish.</span>
      <span class="lib-eb-b"><button type="button" class="btn primary" id="libEditSave">💾 Save to library…</button><button type="button" class="btn" id="libEditCancel">Cancel</button></span>`;
    $("#libEditSave").onclick = () => openShare();
    $("#libEditCancel").onclick = () => { if(confirm("Stop editing? Your changes to this library question are not saved.")) endEdit(); };
  }
  function endEdit(){
    const L = LE.on; if(!L) return;
    LE.on = null; window.__libEdit = false; SH.edit = null;
    applyState(L.back); render(); changed(); saveLocal(true); editBar();
  }
  async function saveEdit(){
    const L = SH.edit, u = SH.units[0]; if(!L || !u || state(u) !== "ready") return;
    SH.busy = true; drawShare();
    const now = new Date().toISOString();
    try{
      const items = await prepItems(u.items), tags = cleanTags(u.tags), O = L.E, e = L.e;
      const own = e.author && e.author.id === ME.id, direct = isAdmin(ME.id) || (canEditDirect(e) && !own);   // reviewers don't skip review for their own questions
      const same = plainItems(items) === plainItems(O.items);
      let msg;
      if(!direct && e.status === "approved" && !same){
        const id = "L" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
        const E2 = { bee: "library-item", v: 1, id, tags, author: O.author || e.author, status: "pending", releaseAt: null, createdAt: now, updatedAt: now,
          fp: libFingerprint(items), variantOf: "edit:" + e.id, usedIn: 0, reports: [], items, note: "" };
        await BACK.share([{ E: E2, ix: libIxOf(E2) }]);
        msg = "✏️ Your change is waiting for review. The approved question stays in the library until it's accepted.";
      } else {
        const st = direct ? e.status : e.status === "approved" ? "approved" : "pending";
        const N = overwrite(O, e, { tags, items, fp: libFingerprint(items), status: st, note: st === "pending" && e.status === "returned" ? "" : (e.note || ""),
          editedBy: own ? (O.editedBy || "") : ME.name, editedAt: own ? (O.editedAt || "") : now }, now);
        await BACK.share([{ E: N, ix: libIxOf(N), replace: true }]);
        msg = !own ? `💾 Saved: ${e.author && e.author.name || "the"}'s question is updated (marked as edited by you).` : st === "pending" ? "💾 Saved: it's waiting for review." : "💾 Saved: the library question is updated.";
      }
      delete FULL[O.id]; $("#libShareModal").classList.remove("open"); endEdit(); refreshAcct(); toast(msg, 7000);
    }catch(err){ toast("⚠️ Not saved: " + err.message, 8000); }
    finally{ SH.busy = false; if($("#libShareModal").classList.contains("open")) drawShare(); }
  }
  // ✓ a reviewer accepts a change: the approved question takes the new version in place; the change itself is closed
  async function mergeRevision(id, now){
    const R = await BACK.get(id); if(!R) throw new Error("This change is no longer in the library.");
    const oid = String(R.variantOf || "").slice(5), o = (await BACK.summaries([oid]).catch(() => []))[0], O = o && await BACK.get(oid).catch(() => null);
    if(!o || !O || o.status === "removed"){   // the approved one is gone: the change simply becomes the question
      const N = Object.assign({}, R, { variantOf: null, status: "approved", reviewedBy: ME.name, reviewedAt: now, note: "" });
      return BACK.share([{ E: N, ix: libIxOf(N), replace: true }]);
    }
    const N = overwrite(O, o, { tags: R.tags, items: R.items, fp: R.fp, status: "approved", reviewedBy: ME.name, reviewedAt: now, note: "" }, now);
    const done = Object.assign({}, R, { status: "removed", fp: "merged-" + R.fp, note: "Accepted: now part of " + oid, reviewedBy: ME.name, reviewedAt: now, updatedAt: now });
    await BACK.share([{ E: N, ix: libIxOf(N), replace: true }, { E: done, ix: libIxOf(done), replace: true }]);
    delete FULL[oid]; delete FULL[id];
  }
  // 👤 admin: change the author (e.g. a question imported under the wrong name)
  let CHA = null;
  function changeAuthor(id){
    const e = shownOne(id); if(!e) return;
    CHA = e; $("#libChaWhat").textContent = e.preview.slice(0, 140); $("#libChaName").value = e.author && e.author.name || ""; $("#libChaEmail").value = /@/.test(e.author && e.author.id || "") ? e.author.id : "";
    $("#libChaList").innerHTML = authorsKnown().map(a => `<option value="${esc(a.name)}">${esc(a.id)}</option>`).join("");
    openModal("#libChaModal"); setTimeout(() => $("#libChaName").focus(), 50);
  }
  $("#libChaName").oninput = e => { const a = authorsKnown().find(x => x.name.toLowerCase() === e.target.value.trim().toLowerCase()); if(a && /@/.test(a.id)) $("#libChaEmail").value = a.id; };
  $("#libChaGo").onclick = async () => {
    const e = CHA, name = $("#libChaName").value.trim(), email = $("#libChaEmail").value.trim().toLowerCase();
    if(!e || !name) return toast("Type the teacher's name.");
    if(MODE === "sharepoint" && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return toast("Type the teacher's school email: it links the questions to them when they sign in.");
    if(needKey()) return;
    $("#libChaGo").disabled = true;
    try{
      const O = await BACK.get(e.id), now = new Date().toISOString(), id = email || "teacher:" + name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
      const N = overwrite(O || {}, e, { author: { id, name } }, now); N.edits = (O && O.edits) || [];
      await BACK.share([{ E: N, ix: libIxOf(N), replace: true }]);
      delete FULL[e.id]; $("#libChaModal").classList.remove("open"); toast(`👤 Now by ${name}.`);
      if($("#libMineModal").classList.contains("open")) drawMine(); else draw();
    }catch(err){ toast("⚠️ " + err.message, 7000); }
    finally{ $("#libChaGo").disabled = false; }
  };
  // people who have shared questions: the settings' people + every author BEE has seen in the lists
  const SEEN_AUTH = {};
  function authorsKnown(){
    const m = Object.assign({}, SEEN_AUTH); (SET && SET.people || []).forEach(p => { m[p.id] = p.name; });
    if(MODE !== "sharepoint") TEST_USERS.forEach(p => { m[p.id] = p.name; });
    return Object.keys(m).map(id => ({ id, name: m[id] })).sort((a, b) => a.name.localeCompare(b.name));
  }
  // ☑️ admin: retag several at once
  const PICK = new Set();
  function drawBulk(){
    const b = $("#libBulk"); if(!b) return;
    const admin = ME && isAdmin(ME.id); b.classList.toggle("hidden", !admin || !PICK.size); if(!admin || !PICK.size) return;
    const picked = SHOWN.filter(x => PICK.has(x.id)), cs = [...new Set(picked.map(x => x.grade + "\u0001" + x.course))];
    const cur = $("#libBkCourse").value || (cs.length === 1 ? cs[0] : ""), [g, c] = cur ? cur.split("\u0001") : ["", ""];
    $("#libBkN").textContent = `${PICK.size} selected`;
    $("#libBkCourse").innerHTML = `<option value="">Course: keep</option>` + allCourses().map(x => `<option value="${esc(x.grade + "\u0001" + x.course)}"${x.grade + "\u0001" + x.course === cur && $("#libBkCourse").dataset.set ? " selected" : ""}>${esc(x.grade + " · " + x.course)}</option>`).join("");
    const uv = $("#libBkUnit").value;
    $("#libBkUnit").innerHTML = `<option value="">Unit: keep</option>` + (c ? unitsOf(g, c).map(u => `<option${u.name === uv ? " selected" : ""}>${esc(u.name)}</option>`).join("") : "");
    const tv = $("#libBkTopic").value, un = $("#libBkUnit").value;
    $("#libBkTopic").innerHTML = `<option value="">Topic: keep</option>` + (un ? topicsOf(g, c, un).map(t => `<option${t === tv ? " selected" : ""}>${esc(t)}</option>`).join("") : "");
    $("#libBkUnit").disabled = !c; $("#libBkTopic").disabled = !un;
  }
  $("#libBulk").addEventListener("change", e => { if(e.target.id === "libBkCourse") e.target.dataset.set = "1"; if(e.target.id === "libBkCourse" || e.target.id === "libBkUnit") drawBulk(); });
  $("#libBkClear").onclick = () => { PICK.clear(); $("#libList").querySelectorAll("[data-bpick]").forEach(x => { x.checked = false; }); drawBulk(); };
  $("#libBkGo").onclick = async () => {
    const course = $("#libBkCourse").dataset.set ? $("#libBkCourse").value : "", unit = $("#libBkUnit").value, topic = $("#libBkTopic").value, diff = $("#libBkDiff").value, dok = $("#libBkDok").value;
    if(!course && !unit && !topic && !diff && !dok) return toast("Choose what to change first (course, unit, topic, difficulty or DOK).");
    if(needKey()) return;
    const ids = [...PICK]; if(ids.length > 5 && !confirm(`Change the tags of ${ids.length} questions?`)) return;
    $("#libBkGo").disabled = true; const now = new Date().toISOString(), made = [], bad = [];
    for(const id of ids){
      try{
        const e = SHOWN.find(x => x.id === id), O = await BACK.get(id); if(!e || !O) throw new Error("gone");
        const t = Object.assign({}, O.tags || {});
        if(course){ const [g, c] = course.split("\u0001"), co = courseOf(g, c); if(c !== t.course || g !== t.grade){ Object.assign(t, { grade: g, course: c, subject: co.subject, discipline: co.discipline || "", unit: "", topic: "", standard: "" }); } }
        if(unit && unit !== t.unit){ t.unit = unit; t.topic = ""; if(t.standard && !standardsOf(t.grade, t.course, unit).some(s2 => s2.code === t.standard)) t.standard = ""; }
        if(topic) t.topic = topic; if(diff) t.difficulty = diff; if(dok) t.dok = +dok;
        const N = overwrite(O, e, { tags: t, editedBy: ME.name, editedAt: now }, now); made.push({ E: N, ix: libIxOf(N), replace: true });
        $("#libBkN").textContent = `Preparing ${made.length} of ${ids.length}…`;
      }catch(err){ bad.push(id); }
    }
    try{ for(let i = 0; i < made.length; i += 20){ $("#libBkN").textContent = `Saving ${Math.min(i + 20, made.length)} of ${made.length}…`; await BACK.share(made.slice(i, i + 20)); }
      made.forEach(m => { delete FULL[m.E.id]; }); toast(`🏷 ${made.length} question${made.length === 1 ? "" : "s"} retagged.${bad.length ? ` ${bad.length} couldn't be changed.` : ""}`, 6000);
      PICK.clear(); ["libBkCourse", "libBkUnit", "libBkTopic", "libBkDiff", "libBkDok"].forEach(k => { $("#" + k).value = ""; }); delete $("#libBkCourse").dataset.set; draw();
    }catch(err){ toast("⚠️ " + err.message, 7000); }
    finally{ $("#libBkGo").disabled = false; drawBulk(); }
  };

  /* 📤 My shared questions: its own window, every status, with ✏️ Edit (the admin can look at any teacher's) */
  const MINE = { list: [], who: "", st: "all", limit: 40, more: false };
  const shownOne = id => SHOWN.find(x => x.id === id) || MINE.list.find(x => x.id === id);
  const MST = { all: "All", approved: "✓ In the library", pending: "⏳ Waiting for review", returned: "↩ Sent back", hidden: "⚠ Hidden (reported)" };
  async function openMine(){
    if(!ME) return signIn(openMine);
    try{ await loadAll(); }catch(e){ return toast("⚠️ " + e.message, 6000); }
    MINE.who = MINE.who || ME.id; MINE.limit = 40;
    const admin = isAdmin(ME.id);
    $("#libMineWho").classList.toggle("hidden", !admin);
    if(admin){ $("#libMineAuthList").innerHTML = authorsKnown().map(a => `<option value="${esc(a.name)}">${esc(a.id)}</option>`).join(""); $("#libMineAuth").value = MINE.who === ME.id ? "" : (authorsKnown().find(a => a.id === MINE.who) || { name: MINE.who }).name; }
    openModal("#libMineModal"); await drawMine();
  }
  async function drawMine(){
    const who = MINE.who || ME.id, me = who === ME.id;
    $("#libMineT").textContent = me ? "📤 My shared questions" : "📤 Questions by " + ((authorsKnown().find(a => a.id === who) || {}).name || who);
    $("#libMineList").innerHTML = `<div class="lib-empty">Looking…</div>`;
    let res;
    try{ res = await BACK.find({ course: "", subject: "", grades: [], statuses: ["approved", "pending", "returned", "hidden"], authorId: who, extra: () => true }, MINE.limit); }
    catch(e){ $("#libMineList").innerHTML = `<div class="lib-empty">⚠️ ${esc(e.message)}</div>`; return; }
    MINE.list = res.items; MINE.more = !!res.more;
    MINE.list.forEach(x => { if(x.author && x.author.id) SEEN_AUTH[x.author.id] = x.author.name || x.author.id; });
    const cnt = { all: MINE.list.length }; MINE.list.forEach(x => { cnt[x.status] = (cnt[x.status] || 0) + 1; });
    $("#libMineTabs").innerHTML = Object.keys(MST).filter(k => k === "all" || cnt[k]).map(k => `<button type="button" class="lib-chip${MINE.st === k ? " on" : ""}" data-mst="${k}">${MST[k]} <b>${cnt[k] || 0}${k === "all" && MINE.more ? "+" : ""}</b></button>`).join("");
    const q = $("#libMineQ").value.trim().toLowerCase();
    const list = MINE.list.filter(x => (MINE.st === "all" || x.status === MINE.st) && (!q || [x.preview, x.words, x.unit, x.topic, x.course, x.standard].join(" ").toLowerCase().includes(q)));
    if(!MINE.list.length){ $("#libMineList").innerHTML = `<div class="lib-empty">${me ? "You haven't shared any questions yet. In an exam, click 📤 To library." : "No questions by this teacher yet."}</div>`; return; }
    if(!list.length){ $("#libMineList").innerHTML = `<div class="lib-empty">None here. Try another tab or fewer words.</div>`; return; }
    const admin = isAdmin(ME.id);
    $("#libMineList").innerHTML = list.map(e => {
      const st = isHeld(e) ? "🔒 Held: imported, not released yet" : MST[e.status] || e.status;
      return `<article class="lib-card" data-id="${e.id}">
        <div class="lib-tags"><span class="lib-tag ${e.status === "approved" ? "o" : e.status === "returned" || e.status === "hidden" ? "r" : "p"}">${esc(st)}</span>${isEditRev(e) ? `<span class="lib-tag p">✏️ A change to an approved question</span>` : ""}<span class="lib-tag g">${esc(e.grade)}</span><span class="lib-tag">${esc(e.course || e.subject)}</span>${e.standard ? `<span class="lib-tag mono">${esc(e.standard)}</span>` : ""}<span class="lib-tag">${cap(e.difficulty)}</span>${e.dok ? `<span class="lib-tag">DOK ${esc(e.dok)}</span>` : ""}</div>
        ${e.status === "returned" && e.note ? `<div class="lib-ck block">✍️ ${esc(e.reviewedBy || "The reviewer")}: “${esc(e.note)}” Click ✏️ Edit, fix it and save: it goes back to review.</div>` : ""}
        <div class="lib-body"><div class="lib-pv">${rh(e.preview)}</div></div>
        <div class="lib-meta"><span>${esc(e.unit || "")}${e.topic ? " › " + esc(e.topic) : ""}</span>${e.usedIn ? `<span>Used in ${e.usedIn} exam${e.usedIn === 1 ? "" : "s"}</span>` : ""}
          ${admin ? `<a href="#" class="lib-report" data-chauth="${e.id}">👤 Change author</a>` : ""}
          ${canEdit(e) ? `<button type="button" class="btn sm primary" data-edit="${e.id}">✏️ Edit</button>` : ""}</div>
      </article>`;
    }).join("") + (MINE.more ? `<button type="button" class="btn sm lib-moreres" id="libMineMore">Show more</button>` : "");
    const mm = $("#libMineMore"); if(mm) mm.onclick = () => { MINE.limit += 40; drawMine(); };
    list.forEach(e => entry(e.id).then(E => { const b = $("#libMineList").querySelector(`.lib-card[data-id="${e.id}"] .lib-body`); if(b && E) b.innerHTML = entryHTML(E, true); }).catch(() => {}));
  }
  $("#libMineModal").addEventListener("click", e => {
    const t = e.target.closest("[data-mst]"); if(t){ MINE.st = t.dataset.mst; drawMine(); return; }
    const ed = e.target.closest("[data-edit]"); if(ed){ startEdit(ed.dataset.edit); return; }
    const ca = e.target.closest("[data-chauth]"); if(ca){ e.preventDefault(); changeAuthor(ca.dataset.chauth); }
  });
  $("#libMineQ").addEventListener("input", () => { clearTimeout(MINE.t); MINE.t = setTimeout(drawMine, 250); });
  $("#libMineAuth").addEventListener("change", e => { const v = e.target.value.trim(), a = authorsKnown().find(x => x.name.toLowerCase() === v.toLowerCase() || x.id.toLowerCase() === v.toLowerCase());
    const who = !v ? ME.id : a ? a.id : /@/.test(v) ? v.toLowerCase() : "";
    if(!who){ toast("No one by that name has shared questions yet: try their school email."); return; }
    if(who === MINE.who) return;   // (a second change event when the box loses focus: nothing new)
    MINE.who = who; MINE.st = "all"; drawMine(); });

  /* ======================= 📝 Review, ⚠ reports and ⚙️ settings ======================= */
  function needKey(){ if(canSave()) return false; toast("🔑 Saving to the test library needs your GitHub key: Sign out, then sign in again with the key.", 6000); return true; }
  async function updateEntry(id, fn, msg){ const E = await BACK.update(id, fn, msg); FULL[id] = Promise.resolve(E); return E; }

  /* ⚠ Report a mistake (any teacher; two different teachers → hidden until a reviewer looks) */
  let REP = null;
  function reportMistake(id){
    if(!ME) return signIn(() => reportMistake(id));
    const e = SHOWN.find(x => x.id === id); if(!e) return;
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
      $("#libRepModal").classList.remove("open"); refreshAcct(); if(!$("#libPane").classList.contains("hidden")) draw();
      toast(E.status === "hidden" ? "Thanks. Two teachers have now reported this question, so it's hidden until a reviewer checks it." : "Thanks. The reviewer for " + E.tags.subject + " will look at it.", 6000);
    }catch(err){ toast("⚠️ " + err.message, 6000); }
    finally{ $("#libRepGo").disabled = false; }
  };

  /* 📝 the review queue */
  const RV = { tab: "pending", L: null };
  async function openReview(){
    if(!ME) return signIn(openReview);
    try{ await loadAll(true); }catch(e){ return toast("⚠️ " + e.message, 6000); }
    openModal("#libRevModal"); $("#libRevList").innerHTML = `<div class="lib-empty">Loading…</div>`; await loadQueue(); drawReview();
  }
  async function loadQueue(){
    const Q = await BACK.queue(), mine = e => canReview(e, ME.id);
    RV.L = { pending: Q.pending.filter(mine), reported: Q.reported.filter(mine), returned: Q.returned.filter(mine), approved: Q.approved.filter(mine) };
  }
  const POOLS = {};
  async function drawReview(){
    const L = RV.L, subs = isAdmin(ME.id) ? "all subjects (admin)" : revSubjects(ME.id).join(", ");
    $("#libRevWho").textContent = `${ME.name} · ${subs}`;
    $("#libRevTabs").innerHTML = [["pending", "Waiting"], ["reported", "Reported"], ["returned", "Sent back"], ["approved", "Approved (30 days)"]].map(([k, lab]) =>
      `<button type="button" class="lib-rtab${RV.tab === k ? " on" : ""}" data-rt="${k}">${lab} <span class="lib-rn${k === "pending" || k === "reported" ? (L[k].length ? " hot" : "") : ""}">${L[k].length}</span></button>`).join("");
    $("#libRevKey").classList.toggle("hidden", canSave());
    const list = L[RV.tab];
    if(!list.length){ $("#libRevList").innerHTML = `<div class="lib-empty">${{ pending: "Nothing is waiting for review. 🎉", reported: "No reported questions.", returned: "No questions are waiting for their authors.", approved: "Nothing approved in the last 30 days." }[RV.tab]}</div>`; return; }
    const bulkBtns = {
      pending: `<button type="button" class="btn sm primary" data-bulk="approve">✓ Approve selected</button><button type="button" class="btn sm" data-bulk="back">✍️ Send back selected</button><button type="button" class="btn sm danger" data-bulk="remove">Remove selected</button>`,
      reported: `<button type="button" class="btn sm primary" data-bulk="restore">✓ Restore selected</button><button type="button" class="btn sm" data-bulk="back">✍️ Send back selected</button><button type="button" class="btn sm danger" data-bulk="remove">Remove selected</button>`,
      returned: `<button type="button" class="btn sm" data-bulk="approve">Approve selected anyway</button><button type="button" class="btn sm danger" data-bulk="remove">Remove selected</button>`,
      approved: `<button type="button" class="btn sm danger" data-bulk="remove">Remove selected</button>`
    }[RV.tab];
    RV.sel = new Set([...(RV.sel || [])].filter(id => list.some(e => e.id === id)));
    const bulk = `<div class="lib-bulk" id="libRevBulk"><label class="lib-bulk-all"><input type="checkbox" id="libRevAll"${RV.sel.size && RV.sel.size === list.length ? " checked" : ""}> Select all (${list.length})</label>
      <span class="hint" id="libRevSelN">${RV.sel.size} selected</span><span class="lib-bulk-btns">${bulkBtns}</span>
      <div class="lib-bulkback hidden" id="libRevBulkBack"><textarea class="lib-in" rows="2" placeholder="One note for all the selected questions: what should the authors fix?" aria-label="Note for the authors"></textarea><button type="button" class="btn primary" data-bulk="backgo">Send back</button></div></div>`;
    $("#libRevList").innerHTML = bulk + list.map(e => {
      const btns = {
        pending: `<button type="button" class="btn primary" data-act="approve">✓ Approve</button><button type="button" class="btn" data-act="back">✍️ Send back with a note</button><button type="button" class="btn danger" data-act="remove">Remove</button>`,
        reported: `<button type="button" class="btn primary" data-act="restore">✓ It's fine: restore</button><button type="button" class="btn" data-act="back">✍️ Send back to the author</button><button type="button" class="btn danger" data-act="remove">Remove</button>`,
        returned: `<button type="button" class="btn" data-act="approve">Approve anyway</button><button type="button" class="btn danger" data-act="remove">Remove</button>`,
        approved: `<button type="button" class="btn danger" data-act="remove">Remove from the library</button>`
      }[RV.tab];
      return `<article class="lib-card lib-rev${RV.sel.has(e.id) ? " sel" : ""}" data-rid="${e.id}">
        <div class="lib-tags"><label class="lib-rsel" title="Select"><input type="checkbox" data-sel="${e.id}"${RV.sel.has(e.id) ? " checked" : ""} aria-label="Select this question"></label><span class="lib-tag g">${esc(e.grade)}</span><span class="lib-tag">${esc(typeLabel(e.type))}${e.n > 1 ? " · " + e.n + " questions" : ""}</span><span class="lib-tag">${esc(e.course)}</span>${e.unit ? `<span class="lib-tag">${esc(e.unit)}${e.topic ? " › " + esc(e.topic) : ""}</span>` : ""}${e.standard ? `<span class="lib-tag mono">${esc(e.standard)}</span>` : ""}<span class="lib-tag">${cap(e.difficulty)}</span>${e.dok ? `<span class="lib-tag">DOK ${esc(e.dok)}</span>` : ""}<span class="lib-rby">From ${esc(e.author && e.author.name || "?")} · ${esc(String(e.createdAt || "").slice(0, 10))}</span></div>
        ${(RV.tab === "reported" ? `<div class="lib-reps">Loading the reports…</div>` : "")}
        <div class="lib-notes">${[
          isEditRev(e) ? `<div class="lib-ck info">✏️ A change to an approved question by its author. Approving it updates that question in place (same place in the library, same use count).</div>` : e.variantOf ? `<div class="lib-ck info">Shared as a variant of another library question.</div>` : "",
          e.releaseAt && new Date(e.releaseAt) > new Date() ? `<div class="lib-ck warn">🔒 Other teachers see it only after ${esc(String(e.releaseAt).slice(0, 10))} (the exam date).</div>` : "",
          e.status === "returned" && e.note ? `<div class="lib-ck warn">✍️ Sent back by ${esc(e.reviewedBy || "a reviewer")}: “${esc(e.note)}”</div>` : ""].join("")}</div>
        <div class="lib-body"><div class="lib-pv">${rh(e.preview)}</div></div>
        <div class="lib-backbox hidden"><textarea class="lib-in" rows="2" placeholder="What should the author fix? e.g. The answer key says B but it should be C."></textarea><button type="button" class="btn primary" data-act="backgo">Send back</button></div>
        <div class="lib-rbtns">${btns}</div>
      </article>`;
    }).join("");
    list.forEach(e => {
      entry(e.id).then(E => {
        const c = $("#libRevList").querySelector(`[data-rid="${e.id}"]`); if(!c || !E) return;
        c.querySelector(".lib-body").innerHTML = entryHTML(E, true);
        const r = c.querySelector(".lib-reps"); if(r) r.innerHTML = (E.reports || []).map(x => `<div class="lib-ck block">⚠ ${esc(x.name)}: “${esc(x.note)}”</div>`).join("") || "";
      }).catch(err => { const c = $("#libRevList").querySelector(`[data-rid="${e.id}"]`); if(c) c.querySelector(".lib-notes").insertAdjacentHTML("beforeend", `<div class="lib-ck block">⚠️ ${esc(err.message)}</div>`); });
      // duplicates / similar questions: only among approved questions of the same course
      const k = e.course || ("s:" + e.subject); if(!POOLS[k]) POOLS[k] = BACK.pool(e.course, e.subject).catch(() => []);
      POOLS[k].then(pool => {
        const c = $("#libRevList").querySelector(`[data-rid="${e.id}"] .lib-notes`); if(!c) return;
        const ap = pool.filter(x => x.status === "approved" && x.id !== e.id), W = words(e.words);
        const dup = ap.find(x => x.fp === e.fp), sim = ap.map(x => ({ x, s: jaccard(W, words(x.words)) })).filter(o => o.s >= .45).sort((a, b) => b.s - a.s).slice(0, 2);
        c.insertAdjacentHTML("afterbegin", (dup ? `<div class="lib-ck block">= Exactly the same as an approved question: “${esc(dup.preview.slice(0, 90))}”</div>` : "")
          + sim.filter(o => !dup || o.x.id !== dup.id).map(o => `<div class="lib-ck decide">≈ ${Math.round(o.s * 100)}% like an approved question: “${esc(o.x.preview.slice(0, 90))}”</div>`).join(""));
      });
    });
  }
  $("#libRevModal").addEventListener("click", async e => {
    const t = e.target.closest("[data-rt]"); if(t){ RV.tab = t.dataset.rt; drawReview(); return; }
    if(e.target.id === "libRevKeyAdd"){ const k = $("#libRevKeyIn").value.trim(); if(k){ ME.key = k; saveMe(); drawReview(); toast("Key saved in this browser."); } return; }
    const sb = e.target.closest("[data-bulk]");
    if(sb) return bulkReview(sb.dataset.bulk);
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
      await reviewOne(id, act, note, now);
      toast({ approve: "✓ Approved: teachers can now find it.", restore: "✓ Restored: the reports are cleared.", backgo: "✍️ Sent back: the author sees your note in My shared questions.", remove: "Removed from the library." }[act], 4500);
      await loadQueue(); drawReview(); refreshAcct();
    }catch(err){ toast("⚠️ " + err.message, 6000); card.querySelectorAll("button").forEach(b => { b.disabled = false; }); }
  });

  function reviewOne(id, act, note, now){
    const r = RV.L && Object.values(RV.L).flat().find(x => x.id === id);
    if(act === "approve" && isEditRev(r)) return mergeRevision(id, now || new Date().toISOString());
    return updateEntry(id, E => {
      if(act === "approve" || act === "restore"){ E.status = "approved"; E.reports = act === "restore" ? [] : E.reports; E.note = ""; }
      if(act === "backgo"){ E.status = "returned"; E.note = note; }
      if(act === "remove") E.status = "removed";
      E.reviewedBy = ME.name; E.reviewedAt = now || new Date().toISOString();
    }, `Library: ${ME.name} ${{ approve: "approves", restore: "restores", backgo: "sends back", remove: "removes" }[act]} ${id}`);
  }
  // ☑️ select several and approve / send back / remove them together
  $("#libRevModal").addEventListener("change", e => {
    const t = e.target;
    if(t.id === "libRevAll"){ const ids = [...$("#libRevList").querySelectorAll("[data-sel]")].map(x => x.dataset.sel); RV.sel = new Set(t.checked ? ids : []);
      $("#libRevList").querySelectorAll("[data-sel]").forEach(x => { x.checked = t.checked; x.closest(".lib-rev").classList.toggle("sel", t.checked); }); }
    else if(t.dataset.sel){ RV.sel = RV.sel || new Set(); t.checked ? RV.sel.add(t.dataset.sel) : RV.sel.delete(t.dataset.sel); t.closest(".lib-rev").classList.toggle("sel", t.checked);
      const all = $("#libRevAll"); if(all) all.checked = RV.sel.size && RV.sel.size === $("#libRevList").querySelectorAll("[data-sel]").length; }
    else return;
    const n = $("#libRevSelN"); if(n) n.textContent = RV.sel.size + " selected";
  });
  async function bulkReview(act){
    const ids = [...(RV.sel || [])];
    if(!ids.length) return toast("Tick the questions first (or Select all).");
    if(act === "back"){ $("#libRevBulkBack").classList.toggle("hidden"); $("#libRevBulkBack textarea").focus(); return; }
    if(needKey()) return;
    const note = act === "backgo" ? $("#libRevBulkBack textarea").value.trim() : "";
    if(act === "backgo" && !note) return toast("Write a short note so the authors know what to fix.");
    const word = { approve: "Approve", restore: "Restore", backgo: "Send back", remove: "Remove" }[act];
    if((act === "remove" || ids.length > 5) && !confirm(`${word} ${ids.length} question${ids.length === 1 ? "" : "s"}?` + (act === "remove" ? " Teachers will no longer find them. (Exams that already use them keep their copy.)" : ""))) return;
    $("#libRevBulk").querySelectorAll("button, input, textarea").forEach(b => { b.disabled = true; });
    const now = new Date().toISOString(), bad = []; let done = 0;
    const one = async id => { try{ await reviewOne(id, act, note, now); }catch(err){ bad.push({ id, m: err.message }); } done++; $("#libRevSelN").textContent = `${word}: ${done} of ${ids.length}…`; };
    const par = MODE === "sharepoint" ? 3 : 1;   // the test library writes one commit at a time
    for(let i = 0; i < ids.length; i += par) await Promise.all(ids.slice(i, i + par).map(one));
    RV.sel = new Set(bad.map(x => x.id));
    await loadQueue(); drawReview(); refreshAcct();
    const ok = ids.length - bad.length, verb = { approve: "approved", restore: "restored", backgo: "sent back", remove: "removed" }[act];
    toast(`${ok ? `✓ ${ok} ${verb}.` : ""}${bad.length ? ` ⚠️ ${bad.length} couldn't be ${verb} (still ticked): ${bad[0].m}` : ""}`, bad.length ? 9000 : 5000);
  }

  /* 📥 Import reviewed exams (admin): BEE exam files that already went through the school's exam review.
     Each question keeps its teacher as author, is saved as approved, and is held (no teacher sees it) until
     the admin releases the import in ⚙️ Library settings. Exact duplicates are skipped; recordings stay in the exam. */
  const IMP = { exams: [], busy: false, label: "" };
  const titleWords = /^(mr|mrs|ms|miss|mx|dr|prof|m|mme|mlle|sir|madame|monsieur)\.?$/i;
  function guessEmail(name){
    const dom = ME && String(ME.id).includes("@") ? String(ME.id).split("@")[1] : "";
    const w = String(name || "").split(/\s+/).filter(x => x && !titleWords.test(x)).map(x => x.normalize("NFD").replace(/[^a-zA-Z]/g, "")).filter(Boolean);
    return dom && w.length >= 2 ? (w.join("") + "@" + dom).toLowerCase() : "";
  }
  function authorFor(x){
    const known = (SET.people || []).concat(TEST_USERS).find(p => p.id === x.email || p.name.toLowerCase() === String(x.teacher).toLowerCase());
    if(known) return { id: known.id, name: known.name };
    return { id: x.email || "teacher:" + String(x.teacher || "unknown").toLowerCase().replace(/[^a-z0-9]+/g, "-"), name: x.teacher || "Unknown teacher" };
  }
  function problemOf(items){
    const qs = items.filter(x => x.type === "q");
    if(qs.some(q => !String(q.text || "").trim() && !q.img && !q.pics)) return "a question has no text";
    for(const q of qs) if(Array.isArray(q.options) && q.options.length){ const n = (q.correct || []).length; if(q.mcq === "multi" ? n < 1 : n !== 1) return "multiple choice without exactly one ✓"; }
    return "";
  }
  async function readExam(f){
    const o = JSON.parse(await f.text()), d = Object.assign({}, (o && o.d) || {});
    if(!o || !Array.isArray(o.items)) throw new Error(f.name + " isn't a BEE exam file.");
    const units = buildUnits(o.items, d), t0 = (units[0] && units[0].tags) || {};
    const x = { file: f.name, d, units, teacher: String(d.teacher || "").trim(), email: "", grade: t0.grade || "", subject: t0.subject || "", discipline: t0.discipline || "", course: t0.course || "",
      unit: "", difficulty: "medium", include: true, audio: !!(o.audio && Object.keys(o.audio).length) };
    x.email = guessEmail(x.teacher); return x;
  }
  async function countExam(x){
    let ok = 0, dup = 0, bad = 0, upd = 0; const seen = new Set(), U = $("#libImpUpd").checked;
    for(const u of x.units){
      if(problemOf(u.items)){ bad++; u.imp = "bad"; continue; }
      u.fp = libFingerprint(u.items); u.old = null;
      if(seen.has(u.fp) || IMP.fps.has(u.fp)){ dup++; u.imp = "dup"; continue; }
      const old = await BACK.byFp(u.fp).catch(() => null);
      if(old && U){ seen.add(u.fp); IMP.fps.add(u.fp); u.old = old; u.imp = "upd"; upd++; continue; }   // 🔁 the same question: new tags and answers in place
      if(old){ dup++; u.imp = "dup"; continue; }
      seen.add(u.fp); IMP.fps.add(u.fp); u.imp = "ok"; ok++;
    }
    x.counts = { ok, dup, bad, upd };
  }
  async function openImport(){
    if(!ME || !isAdmin(ME.id)) return toast("Only the admin can import exams.");
    try{ await loadAll(true); }catch(e){ return toast("⚠️ " + e.message, 6000); }
    if(SETUP) return toast("The library isn't set up on SharePoint yet: open 📚 From library to set it up.", 6000);
    IMP.exams = []; IMP.busy = false; IMP.fps = new Set(); IMP.label = "Reviewed exams · " + new Date().toLocaleDateString("en-GB", { month: "long", year: "numeric" });
    $("#libImpFiles").value = ""; $("#libImpLabel").value = IMP.label; $("#libImpPublic").classList.toggle("hidden", MODE === "sharepoint"); drawImport(); openModal("#libImpModal");
  }
  function drawImport(){
    const X = IMP.exams, opt = (v, list, ph) => `<option value="">${ph}</option>` + list.map(x => { const [val, lab] = Array.isArray(x) ? x : [x, x]; return `<option value="${esc(val)}"${String(val) === String(v) ? " selected" : ""}>${esc(lab)}</option>`; }).join("");
    $("#libImpBody").innerHTML = X.length ? X.map((x, i) => {
      const cs = allCourses().filter(c => !x.grade || c.grade === x.grade), subjects = [...new Set(cs.map(c => c.subject))].sort(), courses = [...new Set(cs.filter(c => !x.subject || c.subject === x.subject).map(c => c.course))].sort();
      const c = x.counts || {}, miss = !x.grade || !x.subject || !x.course || !x.teacher;
      const upd = c.upd ? `<br><span class="hint">🔁 ${c.upd} to update (already in the library)</span>` : "";
      return `<tr data-ix="${i}" class="${x.include ? "" : "lib-imp-off"}"><td><input type="checkbox" data-f="include"${x.include ? " checked" : ""} aria-label="Import ${esc(x.file)}"></td>
        <td><b>${esc(x.d.title || x.file)}</b><br><span class="hint">${esc(x.file)}${x.d.className ? " · " + esc(x.d.className) : ""}${x.d.date ? " · " + esc(x.d.date) : ""}</span></td>
        <td><input class="lib-in" data-f="teacher" value="${esc(x.teacher)}" placeholder="Teacher's name" aria-label="Teacher">${MODE === "sharepoint" ? `<input class="lib-in" data-f="email" value="${esc(x.email)}" placeholder="school email" aria-label="Teacher's school email">` : ""}</td>
        <td><select class="lib-in" data-f="grade">${opt(x.grade, (CUR.grades || []).map(g => g.grade), "Grade…")}</select><select class="lib-in" data-f="subject">${opt(x.subject, subjects, "Subject…")}</select><select class="lib-in" data-f="course">${opt(x.course, courses, "Course…")}</select></td>
        <td><select class="lib-in" data-f="unit">${opt(x.unit, unitsOf(x.grade, x.course).map(u => u.name), "Unit (optional)")}</select><select class="lib-in" data-f="difficulty">${opt(x.difficulty, (CUR.difficulty || ["easy", "medium", "hard"]).map(d => [d, cap(d)]), "Difficulty…")}</select></td>
        <td>${x.counts ? `<b>${c.ok}</b> to import${upd}${c.dup ? `<br><span class="hint">${c.dup} already in the library</span>` : ""}${c.bad ? `<br><span class="hint">${c.bad} skipped: need a fix in the exam (e.g. no ✓ on a multiple-choice)</span>` : ""}` : "…"}${x.audio ? `<br><span class="hint">🎙 recordings stay in the exam</span>` : ""}${miss && x.include ? `<br><span class="lib-hotc">Choose ${[!x.teacher && "teacher", !x.grade && "grade", !x.subject && "subject", !x.course && "course"].filter(Boolean).join(", ")}</span>` : ""}</td></tr>`;
    }).join("") : `<tr><td colspan="6" class="hint" style="padding:14px">Choose the BEE exam files (.json) of this semester's reviewed exams.</td></tr>`;
    const go = X.filter(x => x.include && x.teacher && x.grade && x.subject && x.course && x.difficulty), n = go.reduce((a, x) => a + ((x.counts || {}).ok || 0), 0), nu = go.reduce((a, x) => a + ((x.counts || {}).upd || 0), 0);
    $("#libImpGo").textContent = IMP.busy ? "Importing…" : (n || !nu ? `Import ${n} question${n === 1 ? "" : "s"} (held)` : "") + (nu ? `${n ? " · " : ""}Update ${nu}` : "");
    $("#libImpGo").disabled = IMP.busy || !(n + nu) || !canSave() || X.some(x => !x.counts);
    $("#libImpKey").classList.toggle("hidden", canSave());
  }
  $("#libImpFiles").onchange = async e => {
    const files = [...e.target.files]; if(!files.length) return;
    for(const f of files){ try{ if(!IMP.exams.some(x => x.file === f.name)) IMP.exams.push(await readExam(f)); }catch(err){ toast("⚠️ " + (err.message || f.name + " couldn't be read."), 6000); } }
    drawImport(); for(const x of IMP.exams) if(!x.counts){ await countExam(x); drawImport(); }
    e.target.value = "";
  };
  $("#libImpModal").addEventListener("change", e => {
    const tr = e.target.closest("[data-ix]"), f = e.target.dataset.f; if(!tr || !f) return; const x = IMP.exams[+tr.dataset.ix];
    x[f] = f === "include" ? e.target.checked : e.target.value.trim();
    if(f === "teacher"){ const g = guessEmail(x.teacher); if(g && (!x.email || x.email === x._lastGuess)) x.email = g; x._lastGuess = g; }
    if(f === "grade"){ if(!allCourses().some(c => c.grade === x.grade && c.subject === x.subject)){ x.subject = ""; x.course = ""; } else if(!allCourses().some(c => c.grade === x.grade && c.course === x.course)) x.course = ""; }
    if(f === "subject") x.course = "";
    if(x.subject && !x.course){ const only = [...new Set(allCourses().filter(c => (!x.grade || c.grade === x.grade) && c.subject === x.subject).map(c => c.course))]; if(only.length === 1) x.course = only[0]; }
    if(f === "grade" || f === "subject" || f === "course"){ const c = allCourses().find(c => c.grade === x.grade && c.course === x.course); x.discipline = c ? c.discipline : ""; if(!unitsOf(x.grade, x.course).some(u => u.name === x.unit)) x.unit = ""; }
    setTimeout(drawImport, 0);   // (after the box's own blur: redrawing during it throws in Chrome)
  });
  $("#libImpLabel").oninput = e => { IMP.label = e.target.value; };
  $("#libImpUpd").onchange = async () => {   // 🔁 count again: matches become "to update" (or "already in the library")
    IMP.fps = new Set(); IMP.exams.forEach(x => { x.counts = null; }); drawImport();
    for(const x of IMP.exams){ await countExam(x); drawImport(); }
  };
  $("#libImpKeyAdd").onclick = () => { const k = $("#libImpKeyIn").value.trim(); if(!k) return; ME.key = k; saveMe(); drawAcct(); drawImport(); toast("Key saved in this browser."); };
  $("#libImpGo").onclick = async () => {
    const go = IMP.exams.filter(x => x.include && x.teacher && x.grade && x.subject && x.course && x.difficulty && x.counts && (x.counts.ok || x.counts.upd));
    if(!go.length || IMP.busy) return;
    const label = (IMP.label || "Reviewed exams").trim();
    IMP.busy = true; IMP.sugN = 0; IMP.updN = 0; drawImport();
    const at = new Date(Math.floor(Date.now() / 1000) * 1000).toISOString(), made = [];
    try{
      for(const x of go){
        const author = authorFor(x);
        for(const u of x.units.filter(u => u.imp === "ok" || u.imp === "upd")){
          const items = [];
          for(const src of u.items){
            const it = JSON.parse(JSON.stringify(src)); delete it.id; delete it.lib; delete it.tags; delete it.ai; (it.subs || []).forEach(sb => { delete sb.id; });
            if(it.img) it.img = await shrink(it.img);
            if(it.pics) for(const k of Object.keys(it.pics)) it.pics[k] = await shrink(it.pics[k]);
            items.push(it);
          }
          const id = "L" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
          const tags = { grade: x.grade, subject: x.subject, discipline: x.discipline || "", course: x.course, unit: x.unit || "", topic: "", standard: "", type: guessType(items), difficulty: x.difficulty, dok: "" };
          let sugd = [];
          // 🏷 tags written on the question in the file (e.g. prepared before the import): matched to our lists only; they win over the exam's row
          const raw = u.items.map(y => y.tags).find(y => y && typeof y === "object");
          if(raw && CUR){
            const t2 = { grade: "", subject: "", discipline: "", course: "", unit: "", topic: "", standard: "", type: tags.type, difficulty: "", dok: "" };
            if(!raw.grade && !raw.course){ t2.grade = tags.grade; t2.subject = tags.subject; t2.discipline = tags.discipline; t2.course = tags.course; }
            applyRawTags(raw, t2);
            if(t2.grade && t2.course){ ["grade", "subject", "discipline", "course"].forEach(k => { tags[k] = t2[k]; }); tags.unit = t2.unit || (t2.course === x.course ? tags.unit : ""); }
            ["unit", "topic", "standard"].forEach(k => { if(t2[k]) tags[k] = t2[k]; });
            const df = lc(raw.difficulty); if(["easy", "medium", "hard"].includes(df)) tags.difficulty = df;
            const dk = +raw.dok; if(dk >= 1 && dk <= 4) tags.dok = dk;
            sugd.push("file");
          }
          if($("#libImpSug").checked){   // ✨ #23: a unit and standard for each question, when the exam gives none
            const r = await suggestTags(items, Object.assign({}, tags)).catch(() => null);
            if(r){ if(!tags.unit && r.unit && r.unit.conf >= .3){ tags.unit = r.unit.v; sugd.push("unit"); }
              if(!tags.standard && r.standard && r.standard.conf >= .3 && standardsOf(tags.grade, tags.course, tags.unit).some(s2 => s2.code === r.standard.v)){ tags.standard = r.standard.v; sugd.push("standard"); }
              if(!tags.dok && r.dok && r.dok.conf >= .4){ tags.dok = +r.dok.v; sugd.push("dok"); }
              if(!tags.topic && tags.unit && r.topic && r.topic.conf >= .3 && topicsOf(tags.grade, tags.course, tags.unit).includes(r.topic.v)){ tags.topic = r.topic.v; sugd.push("topic"); } }
            if(sugd.length) IMP.sugN = (IMP.sugN || 0) + 1;
          }
          const reviewedBy = "School exam review", note = "Imported from " + (x.d.title || x.file);
          if(u.imp === "upd" && u.old){   // 🔁 same ID, author, use count and reports; new tags and items; a removed one comes back (held, released with this import)
            const o = u.old, OE = await BACK.get(o.id).catch(() => null) || {}, back = o.status === "removed";
            const E = Object.assign({}, OE, { bee: "library-item", v: 1, id: o.id, tags, author: OE.author || o.author || author, items, fp: libFingerprint(items), note,
              status: back || o.status !== "approved" ? "approved" : o.status, releaseAt: back ? HOLD : (o.releaseAt || null), reviewedBy, reviewedAt: at, updatedAt: at,
              createdAt: OE.createdAt || o.createdAt || at, usedIn: o.usedIn || OE.usedIn || 0, reports: OE.reports || [], variantOf: OE.variantOf || null,
              import: { at, label, file: x.file, exam: x.d.title || "", suggested: sugd, updated: true } });
            made.push({ E, ix: libIxOf(E), replace: true }); IMP.updN = (IMP.updN || 0) + 1; continue;
          }
          const E = { bee: "library-item", v: 1, id, tags, author, status: "approved", releaseAt: HOLD, createdAt: at, updatedAt: at, reviewedBy, reviewedAt: at, note,
            fp: libFingerprint(items), variantOf: null, usedIn: 0, reports: [], items, import: { at, label, file: x.file, exam: x.d.title || "", suggested: sugd } };
          const first = items.find(y => y.type === "q") || items[0];
          made.push({ E, ix: { id, grade: tags.grade, subject: tags.subject, discipline: tags.discipline, course: tags.course, unit: tags.unit, topic: tags.topic || "", standard: tags.standard, type: tags.type,
            difficulty: tags.difficulty, dok: tags.dok, author, status: "approved", releaseAt: HOLD, createdAt: at, fp: E.fp, usedIn: 0, variantOf: null, reviewedBy, reviewedAt: at, note,
            n: items.filter(y => y.type === "q").length, pic: items.some(y => y.img || y.pics), preview: String((tags.type === "group" ? items[0] : first).text || "").replace(/\s+/g, " ").slice(0, 220), words: libFpText(items).slice(0, 400) } });
        }
      }
      const step = MODE === "sharepoint" ? 40 : 60;
      for(let i = 0; i < made.length; i += step){
        $("#libImpGo").textContent = `Importing… ${Math.min(i + step, made.length)} / ${made.length}`;
        await BACK.share(made.slice(i, i + step));
      }
      const nNew = made.filter(m => !m.replace).length, nUpd = made.length - nNew;
      const S2 = JSON.parse(JSON.stringify(SET)); S2.imports = (S2.imports || []).concat({ at, label, count: made.length, updated: nUpd, exams: go.length, by: ME.name, releasedAt: null });
      await BACK.saveSettings(S2, `Library: ${ME.name} imports ${made.length} reviewed questions (held)`); SET = S2;
      $("#libImpModal").classList.remove("open");
      toast(`📥 Imported ${nNew} question${nNew === 1 ? "" : "s"}${nUpd ? `, updated ${nUpd}` : ""} from ${go.length} exam${go.length === 1 ? "" : "s"}${IMP.sugN ? ` (✨ BEE suggested a unit or standard for ${IMP.sugN})` : ""}.${nNew ? " New ones are held: release them in ⚙️ Library settings when you're ready." : ""}${nUpd ? " Updated ones keep their place (a removed one comes back held)." : ""}`, 9000);
    }catch(e){ toast("⚠️ Import stopped: " + e.message + (made.length ? " Questions already saved stay held; importing the same files again skips them." : ""), 9000); }
    finally{ IMP.busy = false; if($("#libImpModal").classList.contains("open")) drawImport(); }
  };

  /* ⚙️ Library settings: Jishnu (admin) assigns the reviewers of each subject */
  let DRAFT = null, WAIT = {};
  async function openSettings(){
    if(!ME || !isAdmin(ME.id)) return toast("Only the admin can change the library settings.");
    try{ await loadAll(true); }catch(e){ return toast("⚠️ " + e.message, 6000); }
    DRAFT = JSON.parse(JSON.stringify(SET)); DRAFT.reviewers = DRAFT.reviewers || {};
    WAIT = {}; (await BACK.pending().catch(() => [])).filter(e => e.status === "pending").forEach(e => { WAIT[e.subject] = (WAIT[e.subject] || 0) + 1; });
    openModal("#libSetModal"); drawSettings(); if(window.roomCard) roomCard();
  }
  // 🔄 admin: bring in the latest courses, units and topics (BEE's standard catalogue); adds missing list columns too
  let LATEST = null;
  async function drawCurCard(){
    const nU = new Set(allCourses().flatMap(c => (c.units || []).map(u => c.course + "\u0001" + u.name))).size;
    const nC = new Set(allCourses().map(c => c.course)).size;
    $("#libSetCurInfo").innerHTML = `Now: ${nC} courses, ${nU} units${CUR.v ? ` (version ${esc(CUR.v)})` : ""}.` + (MISSING.length ? ` <b>The question list needs ${MISSING.length === 1 ? "a column" : "columns"}: ${esc(MISSING.join(", "))}.</b>` : "");
    try{ LATEST = LATEST || await (await fetch(LATEST_CUR, { cache: "no-store" })).json(); }catch(e){ LATEST = null; }
    const newer = LATEST && (+LATEST.v || 0) > (+CUR.v || 0);
    $("#libSetCurGo").disabled = !newer && !MISSING.length;
    $("#libSetCurGo").textContent = newer || MISSING.length ? `Update units and topics${newer ? ` to version ${LATEST.v}` : ""}` : "✓ Up to date";
    setTabDot("cur", newer || MISSING.length);
  }
  // ⚙️ settings tabs (a red dot on a tab that needs you)
  function setTabDot(k, on){ const t = $(`[data-settab="${k}"]`); if(t) t.classList.toggle("dot", !!on); }
  $("#libSetModal").addEventListener("click", e => {
    const t = e.target.closest("[data-settab]"); if(!t) return;
    document.querySelectorAll("#libSetModal [data-settab]").forEach(b => { b.classList.toggle("on", b === t); b.setAttribute("aria-selected", b === t); });
    document.querySelectorAll("#libSetModal [data-setpane]").forEach(p => p.classList.toggle("hidden", p.dataset.setpane !== t.dataset.settab));
    $("#libSetSave").classList.toggle("hidden", !["rev", "people"].includes(t.dataset.settab));
  });
  $("#libSetCurGo").onclick = async () => {
    const b = $("#libSetCurGo"); if(needKey()) return;
    try{ LATEST = LATEST || await (await fetch(LATEST_CUR, { cache: "no-store" })).json(); }catch(e){ return toast("⚠️ Couldn't fetch the latest units: " + e.message, 7000); }
    if(!confirm("Update the library's courses, units and topics now? Questions already in the library keep their tags; teachers see the new lists the next time they open the library.")) return;
    b.disabled = true; b.textContent = "Updating…";
    try{ await BACK.saveCurriculum(+LATEST.v > +CUR.v ? LATEST : CUR); loading = null; await loadAll(true); drawCurCard(); toast("🔄 Courses, units and topics updated.", 5000); }
    catch(e){ toast("⚠️ Update stopped: " + e.message, 8000); b.disabled = false; b.textContent = "Update units and topics"; }
  };
  // 🩺 the library check (admin)
  $("#libSetHealthGo").onclick = async () => {
    const b = $("#libSetHealthGo"), out = $("#libSetHealth"); b.disabled = true; b.textContent = "Checking…"; out.innerHTML = "";
    try{
      const hid = await BACK.hideList(), H = await BACK.health();
      const L = H.lost, O = H.orphans;
      out.innerHTML = `<div class="lib-ck ${L.length || O.length ? "warn" : "ok"}">${H.rows} questions in the list, ${H.files} question files.${!L.length && !O.length ? " ✓ Everything matches." : ""}${MODE === "sharepoint" ? (hid ? " The list is hidden from SharePoint's menus." : " (BEE couldn't hide the list from SharePoint's menus.)") : ""}</div>`
        + (O.length ? `<div class="lib-ck warn">${O.length} question file${O.length === 1 ? " has" : "s have"} lost ${O.length === 1 ? "its" : "their"} row in the list (someone deleted it in SharePoint). <button type="button" class="btn sm primary" id="libSetHealthFix">Restore ${O.length === 1 ? "it" : "them"}</button></div>` : "")
        + L.map(x => `<div class="lib-ck block" data-hid="${esc(x.id)}">⚠️ <b>${esc(x.preview.slice(0, 80))}</b> <span class="hint">(${esc(x.author && x.author.name || "?")}, ${esc(x.status)})</span>: its content is ${x.why === "empty" ? "empty (it didn't save)" : "gone (deleted in SharePoint)"}.${x.status === "returned" ? ` Already sent back: waiting for the author to share it again.` : ` <button type="button" class="btn sm" data-hact="backgo">Send back to the author</button>`}<button type="button" class="btn sm danger" data-hact="remove">Remove</button></div>`).join("");
      const fx = $("#libSetHealthFix"); if(fx) fx.onclick = async () => { fx.disabled = true; let n = 0; for(const id of O){ try{ await BACK.restoreRow(id); n++; }catch(e){ console.warn(e); } } toast(`🩺 ${n} question${n === 1 ? "" : "s"} back in the library.`, 5000); $("#libSetHealthGo").click(); };
    }catch(e){ out.innerHTML = `<div class="lib-ck block">⚠️ ${esc(e.message)}</div>`; }
    finally{ b.disabled = false; b.textContent = "🩺 Check the library"; }
  };
  $("#libSetHealth").addEventListener("click", async e => {
    const a = e.target.closest("[data-hact]"); if(!a) return; const row = a.closest("[data-hid]"), id = row.dataset.hid, act = a.dataset.hact;
    if(act === "remove" && !confirm("Remove this question from the library?")) return;
    a.disabled = true;
    try{ await updateEntry(id, E => { if(act === "remove") E.status = "removed"; else { E.status = "returned"; E.note = "Its content was lost in the library: please share it again from your exam."; } E.reviewedBy = ME.name; E.reviewedAt = new Date().toISOString(); });
      row.remove(); toast(act === "remove" ? "Removed." : "Sent back: the author can share it again.", 4000); }
    catch(err){ toast("⚠️ " + err.message, 6000); a.disabled = false; }
  });
  function drawSettings(){
    drawCurCard();
    const subj = {}; (CUR.grades || []).forEach(g => g.courses.forEach(c => { (subj[c.subject] = subj[c.subject] || new Set()).add(gradeNum(g.grade)); }));
    const names = Object.keys(subj).sort(), people = (DRAFT.people || []).slice().sort((a, b) => a.name.localeCompare(b.name));
    const span = set => { const a = [...set].sort((x, y) => x - y); return a.length > 1 && a[a.length - 1] - a[0] === a.length - 1 ? a[0] + "–" + a[a.length - 1] : a.join(", "); };
    const none = names.filter(n => !((DRAFT.reviewers[n] || {}).reviewers || []).length);
    $("#libSetWarn").innerHTML = none.length ? `⚠️ No reviewer yet for <b>${esc(none.join(", "))}</b>: questions in these subjects go to the admin.` : "";
    $("#libSetWarn").classList.toggle("hidden", !none.length);
    $("#libSetBody").innerHTML = names.map(n => {
      const R = DRAFT.reviewers[n] || { reviewers: [], backup: "" }, wait = WAIT[n] || 0;
      return `<tr data-sub="${esc(n)}"><th scope="row">${esc(n)}</th><td>${span(subj[n])}</td>
        <td><div class="lib-revs">${(R.reviewers || []).map(id => `<span class="lib-pill">${esc(personName(id))}<button type="button" aria-label="Remove ${esc(personName(id))}" data-rm="${esc(id)}">×</button></span>`).join("") || `<span class="lib-none">None</span>`}
          <select class="lib-in lib-addrev" aria-label="Add a reviewer for ${esc(n)}"><option value="">＋ Add…</option>${people.filter(p => !(R.reviewers || []).includes(p.id)).map(p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join("")}</select></div></td>
        <td><select class="lib-in lib-backup" aria-label="Backup reviewer for ${esc(n)}"><option value="">Admin</option>${people.map(p => `<option value="${esc(p.id)}"${R.backup === p.id ? " selected" : ""}>${esc(p.name)}</option>`).join("")}</select></td>
        <td class="${wait ? "lib-hotc" : ""}">${wait}</td></tr>`;
    }).join("");
    $("#libSetKey").classList.toggle("hidden", canSave());
    $("#libSetPeople").classList.toggle("hidden", MODE !== "sharepoint");
    $("#libSetPeopleNo").classList.toggle("hidden", MODE === "sharepoint");
    const IM = (SET.imports || []).slice().reverse();
    $("#libSetImports").classList.toggle("hidden", !IM.length);
    $("#libSetImpList").innerHTML = IM.map(b => `<div class="lib-imp-b"><span><b>${esc(b.label)}</b><br><span class="hint">${b.count} questions from ${b.exams} exam${b.exams === 1 ? "" : "s"} · imported ${esc(String(b.at).slice(0, 10))} by ${esc(b.by)}</span></span>`
      + (b.releasedAt ? `<span class="lib-tag g">Released ${esc(String(b.releasedAt).slice(0, 10))}</span>` : `<button type="button" class="btn sm primary" data-release="${esc(b.at)}">Release to teachers</button>`) + `</div>`).join("");
  }
  async function releaseImport(at, btn){
    const b = (SET.imports || []).find(x => x.at === at); if(!b || b.releasedAt) return;
    if(needKey()) return;
    if(!confirm(`Release "${b.label}" now? Its ${b.count} questions become visible to every teacher in the library.`)) return;
    btn.disabled = true; btn.textContent = "Releasing…";
    try{
      const n = await BACK.release(at);
      const S2 = JSON.parse(JSON.stringify(SET)); S2.imports.find(x => x.at === at).releasedAt = new Date().toISOString();
      await BACK.saveSettings(S2, `Library: ${ME.name} releases "${b.label}"`); SET = S2;
      if(DRAFT){ DRAFT.imports = JSON.parse(JSON.stringify(S2.imports)); }
      Object.keys(FULL).forEach(k => delete FULL[k]); drawSettings(); toast(`📚 Released: ${n} questions are now visible to every teacher.`, 6000);
    }catch(e){ toast("⚠️ Release stopped: " + e.message, 8000); btn.disabled = false; btn.textContent = "Release to teachers"; }
  }
  $("#libSetModal").addEventListener("change", e => {
    const tr = e.target.closest("[data-sub]"); if(!tr) return; const n = tr.dataset.sub, R = DRAFT.reviewers[n] = DRAFT.reviewers[n] || { reviewers: [], backup: "" };
    if(e.target.classList.contains("lib-addrev") && e.target.value){ R.reviewers = (R.reviewers || []).concat(e.target.value); drawSettings(); }
    if(e.target.classList.contains("lib-backup")){ R.backup = e.target.value; }
  });
  $("#libSetModal").addEventListener("click", e => {
    const rl = e.target.closest("[data-release]"); if(rl){ releaseImport(rl.dataset.release, rl); return; }
    const rm = e.target.closest("[data-rm]"); if(rm){ const n = rm.closest("[data-sub]").dataset.sub; DRAFT.reviewers[n].reviewers = DRAFT.reviewers[n].reviewers.filter(x => x !== rm.dataset.rm); drawSettings(); return; }
    if(e.target.id === "libSetKeyAdd"){ const k = $("#libSetKeyIn").value.trim(); if(k){ ME.key = k; saveMe(); drawSettings(); toast("Key saved in this browser."); } }
    if(e.target.id === "libSetAddPerson"){   // SharePoint: add a teacher by school email, even before they first sign in
      const em = $("#libSetEmail").value.trim().toLowerCase(), nm = $("#libSetName").value.trim();
      if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) return toast("Type the teacher's school email address.");
      if(!(DRAFT.people || []).some(p => p.id === em)) DRAFT.people = (DRAFT.people || []).concat({ id: em, name: nm || em });
      $("#libSetEmail").value = ""; $("#libSetName").value = ""; drawSettings(); toast("Added. You can now choose them as a reviewer.");
    }
  });
  $("#libSetSave").onclick = async () => {
    if(needKey()) return;
    $("#libSetSave").disabled = true;
    try{ DRAFT.updatedAt = new Date().toISOString(); DRAFT.updatedBy = ME.id;
      const d = DRAFT; await BACK.saveSettings(d); SET = d; DRAFT = null;
      $("#libSetModal").classList.remove("open"); refreshAcct(); toast("⚙️ Reviewers saved.");
    }catch(err){ toast("⚠️ " + err.message, 6000); }
    finally{ $("#libSetSave").disabled = false; }
  };

  // 📡 for the live exam room (68b_room.js): the same Microsoft sign-in and the library settings
  window.LIBX = { mode: MODE, ms: MS, cfg: LIB, me: () => ME, settings: () => SET, admin: () => !!(ME && isAdmin(ME.id)),
    load: () => loadAll(), saveRoom: async room => { SET.room = room; if(DRAFT) DRAFT.room = room; await BACK.saveSettings(SET); } };
  drawAcct();
  loadAll().then(refreshAcct).catch(() => {});
})();
