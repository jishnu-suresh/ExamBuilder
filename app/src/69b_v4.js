/* ---------------- 🐝 v4: the BEE Library opening page ----------------
   Shown once, the first time a teacher opens BEE v4 with the Library on (instead of the usual What's new).
   Same idea as the "Something is bee-ing made" teaser: bees around a honey pot, question cards rising out of it. */
const V4_KEY = "bee.v4seen";
function v4Bee(id){
  // BEE's own bee (the app icon's shapes, build.py bee_img), head on the left
  return `<g><ellipse cx="430" cy="295" rx="130" ry="175" fill="#E1F0FF" stroke="#2B241E" stroke-width="26"/>
    <ellipse cx="630" cy="310" rx="130" ry="160" fill="#E1F0FF" stroke="#2B241E" stroke-width="26"/>
    <clipPath id="${id}"><ellipse cx="515" cy="590" rx="345" ry="230"/></clipPath>
    <g clip-path="url(#${id})"><rect x="170" y="360" width="690" height="460" fill="#FFC425"/>
      <rect x="390" y="300" width="85" height="560" fill="#2B241E"/><rect x="560" y="300" width="85" height="560" fill="#2B241E"/><rect x="730" y="300" width="85" height="560" fill="#2B241E"/></g>
    <ellipse cx="515" cy="590" rx="345" ry="230" fill="none" stroke="#2B241E" stroke-width="30"/>
    <polygon points="850,560 960,600 850,640" fill="#2B241E"/>
    <circle cx="195" cy="555" r="135" fill="#2B241E"/><circle cx="207" cy="517" r="37" fill="#fff"/>
    <polyline points="150,440 90,300 40,280" fill="none" stroke="#2B241E" stroke-width="26" stroke-linejoin="round" stroke-linecap="round"/>
    <polyline points="230,425 230,280 190,240" fill="none" stroke="#2B241E" stroke-width="26" stroke-linejoin="round" stroke-linecap="round"/>
    <circle cx="40" cy="285" r="30" fill="#2B241E"/><circle cx="190" cy="240" r="30" fill="#2B241E"/></g>`;
}
function v4Scene(){
  const card = (cls, x, rot) => `<g class="v4-rise ${cls}"><g transform="translate(${x} 150) rotate(${rot})"><g class="v4-sway">
      <rect x="-19" y="-24" width="38" height="48" rx="7" fill="#FFFDF6" stroke="#E0A92E" stroke-width="3"/>
      <text x="0" y="0" text-anchor="middle" font-family="system-ui,sans-serif" font-weight="800" font-size="22" fill="#B5892E">?</text>
      <rect x="-10" y="8" width="20" height="3" rx="1.5" fill="#CFC3A5"/><rect x="-10" y="14" width="13" height="3" rx="1.5" fill="#CFC3A5"/></g></g></g>`;
  const bee = (cls, x, y, s, flip) => `<svg class="v4-bee ${cls}" x="${x}" y="${y}" width="${s}" height="${s * .7}" viewBox="0 200 970 650" overflow="visible">
      <g transform="${flip ? "translate(970 0) scale(-1 1)" : ""}">${v4Bee("v4c" + cls)}</g></svg>`;
  return `<svg class="v4-scene" viewBox="0 0 360 250" role="img" aria-label="Bees flying around a honey pot, with question cards rising out of it">
    <ellipse cx="180" cy="236" rx="78" ry="9" fill="#EADFC4"/>
    ${card("r1", 160, -6)}${card("r2", 205, 8)}${card("r3", 140, -12)}${card("r4", 188, 3)}
    <path d="M112 128 Q104 128 104 138 L104 142 Q104 150 114 150 L246 150 Q256 150 256 142 L256 138 Q256 128 248 128 Z" fill="#C98A1B"/>
    <path d="M118 150 Q94 176 104 206 Q114 234 180 234 Q246 234 256 206 Q266 176 242 150 Z" fill="#F2B632"/>
    <path d="M122 160 Q108 182 116 204" fill="none" stroke="#FFE08A" stroke-width="7" stroke-linecap="round"/>
    <path d="M118 150 Q140 166 152 156 Q164 172 180 158 Q196 174 208 156 Q222 168 242 150 Z" fill="#E0A92E"/>
    <rect x="148" y="182" width="64" height="30" rx="8" fill="#FFF6DA" stroke="#C98A1B" stroke-width="2.5"/>
    <text x="180" y="203" text-anchor="middle" font-family="system-ui,sans-serif" font-weight="800" font-size="15" fill="#7A5B00" letter-spacing="1">BEE</text>
    ${bee("b1", 40, 60, 66, false)}${bee("b2", 262, 40, 56, true)}${bee("b3", 250, 150, 48, true)}${bee("b4", 30, 160, 44, false)}
  </svg>`;
}
function v4Splash(force){
  if(!(window.LIBX && LIBX.mode === "sharepoint")) return false;   // the opening page is for the Library going live
  let seen = null; try{ seen = localStorage.getItem(V4_KEY); }catch(_){}
  if(seen && !force) return false;
  if($("#v4Splash")) return true;
  const css = `<style id="v4css">
  #v4Splash{position:fixed;inset:0;z-index:9000;display:flex;align-items:center;justify-content:center;padding:18px;background:radial-gradient(circle at 50% 30%,#FFF8E6 0,#F3E8CF 60%,#E8D9B6 100%);animation:v4in .5s ease-out}
  #v4Splash .v4-card{max-width:760px;width:100%;max-height:100%;overflow:auto;background:#FFFDF8;border-radius:22px;box-shadow:0 20px 60px rgba(90,60,10,.25);padding:22px 28px 24px;text-align:center;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;color:#2B241E}
  #v4Splash .v4-scene{width:min(360px,80%);height:auto;display:block;margin:0 auto -4px}
  #v4Splash .v4-kick{font-size:13px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:#B5892E;margin:2px 0 4px}
  #v4Splash h2{font-family:Georgia,"Times New Roman",serif;font-size:34px;line-height:1.15;margin:0 0 6px}
  #v4Splash .v4-lead{font-size:17px;color:#5A4D3B;margin:0 auto 16px;max-width:560px;line-height:1.45}
  #v4Splash .v4-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:10px;text-align:left;margin:0 0 14px}
  #v4Splash .v4-t{background:#FFF7E3;border:1.5px solid #F0D99A;border-radius:14px;padding:11px 13px;opacity:0;animation:v4up .5s ease-out forwards}
  #v4Splash .v4-t:nth-child(2){animation-delay:.12s}#v4Splash .v4-t:nth-child(3){animation-delay:.24s}#v4Splash .v4-t:nth-child(4){animation-delay:.36s}
  #v4Splash .v4-t b{display:block;font-size:15.5px;margin-bottom:2px}#v4Splash .v4-t span{font-size:14px;color:#5A4D3B;line-height:1.4}
  #v4Splash .v4-note{font-size:13.5px;color:#6B5E49;margin:0 0 14px}
  #v4Splash .v4-btns{display:flex;gap:10px;justify-content:center;flex-wrap:wrap}
  #v4Splash button{font:inherit;font-size:16px;font-weight:700;border-radius:999px;padding:11px 22px;cursor:pointer;border:2px solid #2B241E}
  #v4Splash .v4-go{background:#2B241E;color:#FFC425}#v4Splash .v4-later{background:transparent;color:#2B241E}
  #v4Splash .v4-go:focus-visible,#v4Splash .v4-later:focus-visible{outline:3px solid #2F6FDE;outline-offset:2px}
  .v4-rise{animation:v4rise 4s ease-in infinite;transform-box:view-box}.v4-rise.r2{animation-delay:-1s}.v4-rise.r3{animation-delay:-2s}.v4-rise.r4{animation-delay:-3s}
  .v4-sway{animation:v4sway 1.8s ease-in-out infinite;transform-box:fill-box;transform-origin:50% 100%}
  .v4-bee{animation:v4fly1 5.2s ease-in-out infinite}.v4-bee.b2{animation:v4fly2 6s ease-in-out infinite}.v4-bee.b3{animation:v4fly3 4.6s ease-in-out infinite}.v4-bee.b4{animation:v4fly4 5.6s ease-in-out infinite}
  @keyframes v4in{from{opacity:0}to{opacity:1}}
  @keyframes v4up{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}
  @keyframes v4rise{0%{transform:translateY(0) scale(.6);opacity:0}15%{opacity:1}75%{opacity:1}100%{transform:translateY(-140px) scale(1.05);opacity:0}}
  @keyframes v4sway{0%,100%{transform:rotate(-7deg)}50%{transform:rotate(7deg)}}
  @keyframes v4fly1{0%,100%{transform:translate(0,0)}25%{transform:translate(40px,-18px)}50%{transform:translate(70px,6px)}75%{transform:translate(28px,22px)}}
  @keyframes v4fly2{0%,100%{transform:translate(0,0)}30%{transform:translate(-46px,16px)}60%{transform:translate(-20px,34px)}80%{transform:translate(-8px,10px)}}
  @keyframes v4fly3{0%,100%{transform:translate(0,0)}50%{transform:translate(-30px,-26px)}}
  @keyframes v4fly4{0%,100%{transform:translate(0,0)}40%{transform:translate(34px,-22px)}70%{transform:translate(14px,-40px)}}
  @media (prefers-reduced-motion: reduce){#v4Splash *,#v4Splash{animation:none!important}#v4Splash .v4-t{opacity:1}.v4-rise{opacity:1}}
  @media (max-width:600px){#v4Splash .v4-grid{grid-template-columns:1fr}#v4Splash h2{font-size:27px}}
  </style>`;
  const el = document.createElement("div");
  el.id = "v4Splash"; el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-labelledby", "v4Title");
  el.innerHTML = css + `<div class="v4-card">
    ${v4Scene()}
    <p class="v4-kick">BEE v4 · new</p>
    <h2 id="v4Title">Something has bee-n made:<br>the BEE Library 📚</h2>
    <p class="v4-lead">One shared shelf of questions for the whole school, kept in our own Microsoft 365. Take from it, give to it, and build an exam in minutes.</p>
    <div class="v4-grid">
      <div class="v4-t"><b>🔎 Find questions in a sentence</b><span>Type “hard fraction questions, grade 7” and BEE sets the filters for you.</span></div>
      <div class="v4-t"><b>🎲 Quick check</b><span>A ready mix of easy, medium and hard questions, in one click.</span></div>
      <div class="v4-t"><b>📤 Share your best questions</b><span>BEE fills in the course, unit, topic and standard for you.</span></div>
      <div class="v4-t"><b>✅ Checked by colleagues</b><span>Every shared question is reviewed by a teacher of that subject first.</span></div>
    </div>
    <p class="v4-note">The first time, sign in with your school account. Not in the Library yet? Ask Jishnu to add you: until then, BEE works exactly as before.</p>
    <div class="v4-btns"><button class="v4-go" type="button">📚 Open the Library</button><button class="v4-later" type="button">Later</button></div>
  </div>`;
  document.body.appendChild(el);
  const close = go => {
    try{ localStorage.setItem(V4_KEY, "1"); localStorage.setItem("bee.news", NEWS[0].id); }catch(_){}
    el.remove(); document.removeEventListener("keydown", onKey, true);
    if(!go) return;
    const t = $("#tileLib"); if(!t || t.classList.contains("hidden")) return;
    const st = $("#startModal");
    if(st && st.classList.contains("open")){   // the start screen comes first (new / open an exam); the Library opens right after it
      const mo = new MutationObserver(() => { if(!st.classList.contains("open")){ mo.disconnect(); setTimeout(() => t.click(), 250); } });
      mo.observe(st, { attributes: true, attributeFilter: ["class"] });
      if(typeof toast === "function") toast("📚 Start or open an exam: the Library opens next to it.");
    } else setTimeout(() => t.click(), 150);
  };
  const onKey = e => { if(e.key === "Escape"){ e.preventDefault(); close(false); } };
  document.addEventListener("keydown", onKey, true);
  el.querySelector(".v4-go").onclick = () => close(true);
  el.querySelector(".v4-later").onclick = () => close(false);
  setTimeout(() => { try{ el.querySelector(".v4-go").focus(); }catch(_){} }, 60);
  return true;
}
