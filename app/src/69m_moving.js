/* ---------------- 📦 BEE is moving to buildeditevaluate.com: a notice every time this website opens (not in the offline copy) ---------------- */
(() => {
  if(location.hostname !== "jishnu-suresh.github.io" && !window.__showMoving) return;
  const st = document.createElement("style");
  st.textContent = `#moving{position:fixed;inset:0;z-index:2000;background:rgba(30,25,15,.6);display:flex;align-items:center;justify-content:center;padding:18px}
#moving .mv{position:relative;background:#fff;border-radius:16px;border-top:7px solid #B5892E;max-width:500px;width:100%;max-height:92vh;overflow:auto;padding:22px 26px 22px;box-shadow:0 20px 60px rgba(0,0,0,.3);font-size:15px;line-height:1.5}
#moving h2{font-size:23px;margin:0 34px 8px 0}#moving p{margin:0 0 10px}#moving ul{margin:0 0 16px;padding-left:20px}#moving li{margin:0 0 6px}
#moving .mv-date{background:#FBF5E6;border:1px solid #E7DECB;border-radius:10px;padding:9px 12px}
#moving .mv-x{position:absolute;top:12px;right:12px;border:0;background:none;font-size:20px;line-height:1;padding:8px 10px;cursor:pointer;border-radius:8px;color:#5b5347}#moving .mv-x:hover{background:#F4E9CC}
#moving .mv-b{display:flex;gap:10px;flex-wrap:wrap;justify-content:flex-end}#moving a.btn{text-decoration:none}
@media print{#moving{display:none}}`;
  document.head.appendChild(st);
  const d = document.createElement("div"), back = document.activeElement;
  d.id = "moving"; d.setAttribute("role", "dialog"); d.setAttribute("aria-modal", "true"); d.setAttribute("aria-labelledby", "mvT");
  d.innerHTML = `<div class="mv"><button type="button" class="mv-x" aria-label="Close">✕</button>
<h2 id="mvT">🐝 BEE is moving</h2>
<p class="mv-date">After <b>Monday 4 January 2027</b>, BEE won't be available here anymore. Its new home is <b>buildeditevaluate.com</b>.</p>
<ul><li><b>You need a BEE Pass</b> for the new page. Ask Jishnu for yours.</li>
<li><b>Save each exam as a file before then</b> (File › Save as…), and open the file on the new page.</li>
<li>Exams kept only in this browser <b>don't move by themselves</b>.</li></ul>
<div class="mv-b"><button type="button" class="btn mv-c">Close</button><a class="btn primary" href="https://buildeditevaluate.com/" target="_blank" rel="noopener">Open the new BEE ↗</a></div></div>`;
  const close = () => { d.remove(); removeEventListener("keydown", key, true); try{ back && back.focus(); }catch(_){} };
  const key = e => {
    if(e.key === "Escape"){ e.preventDefault(); e.stopImmediatePropagation(); close(); return; }
    if(e.key !== "Tab") return;
    const f = [...d.querySelectorAll("button,a")], i = f.indexOf(document.activeElement);
    e.preventDefault(); f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
  };
  d.querySelectorAll("button").forEach(b => b.onclick = close);
  addEventListener("keydown", key, true);
  document.body.appendChild(d);
  setTimeout(() => { if(d.isConnected) d.querySelector(".mv-c").focus(); }, 500);   // after the start window has taken the focus
})();

