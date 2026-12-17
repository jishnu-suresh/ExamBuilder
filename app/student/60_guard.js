/* ---- staying on the test: full screen, a warning sound and a lock only the teacher can open ---- */
let running = false, audio = null, wake = null, awaySince = 0, beepT = null, beeps = 0;
// sound must be switched on during a click (browsers mute pages that never asked): called by Start and Unlock
function soundOn(){
  try{
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    if(audio.state !== "running") audio.resume();
    const b = audio.createBuffer(1, 1, 22050), s = audio.createBufferSource(); s.buffer = b; s.connect(audio.destination); s.start(0);   // a silent sound unlocks Safari
  }catch(e){ console.warn(e); }
}
function beep(){
  beeps++;
  try{
    if(!audio) soundOn();
    if(audio.state !== "running") audio.resume();
    [0, .28, .56].forEach((t, i) => {
      const o = audio.createOscillator(), g = audio.createGain();
      o.type = "square"; o.frequency.value = i === 1 ? 660 : 880;
      g.gain.setValueAtTime(.0001, audio.currentTime + t); g.gain.exponentialRampToValueAtTime(.4, audio.currentTime + t + .02); g.gain.exponentialRampToValueAtTime(.0001, audio.currentTime + t + .24);
      o.connect(g).connect(audio.destination); o.start(audio.currentTime + t); o.stop(audio.currentTime + t + .26);
    });
  }catch(e){ console.warn(e); }
}
/* ☀️ keep the screen awake for the whole test. The browser's "screen wake lock" is asked for at the start, and again whenever
   the browser drops it (the page was hidden for a moment, battery saver…), on every tap or key, and every minute.
   Where the browser says no (an older browser, battery saver), a tiny silent video playing on a loop keeps the screen on. */
const AWAKE_WEBM = "data:video/webm;base64,GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQJChYECGFOAZwEAAAAAAAH9EU2bdLpNu4tTq4QVSalmU6yBoU27i1OrhBZUrmtTrIHYTbuMU6uEElTDZ1OsggEeTbuMU6uEHFO7a1OsggHn7AEAAAAAAABZAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAVSalmsirXsYMPQkBNgI1MYXZmNjAuMTYuMTAwV0GNTGF2ZjYwLjE2LjEwMESJiECfQAAAAAAAFlSua8GuAQAAAAAAADjXgQFzxYg0cHFjyTjXw5yBACK1nIN1bmSIgQCGhVZfVlA4g4EBI+ODhDuaygDgibCBELqBEJqBAhJUw2f8c3OgY8CAZ8iaRaOHRU5DT0RFUkSHjUxhdmY2MC4xNi4xMDBzc9ZjwItjxYg0cHFjyTjXw2fIoUWjh0VOQ09ERVJEh5RMYXZjNjAuMzEuMTAyIGxpYnZweGfIoUWjiERVUkFUSU9ORIeTMDA6MDA6MDIuMDAwMDAwMDAwAB9DtnXD54EAo6OBAACAEAIAnQEqEAAQAABHCIWFiJmEiAICAAwNYAD+/6tQgKOZgQPoALEBAAEQEAAYADA/9AwAAAD+/6tQgBxTu2uRu4+zgQC3iveBAfGCAZ/wgQM=", AWAKE_MP4 = "data:video/mp4;base64,AAAAIGZ0eXBpc29tAAACAGlzb21pc28yYXZjMW1wNDEAAAMtbW9vdgAAAGxtdmhkAAAAAAAAAAAAAAAAAAAD6AAAB9AAAQAAAQAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgAAAld0cmFrAAAAXHRraGQAAAADAAAAAAAAAAAAAAABAAAAAAAAB9AAAAAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAABAAAAAQAAAAAAAkZWR0cwAAABxlbHN0AAAAAAAAAAEAAAfQAAAAAAABAAAAAAHPbWRpYQAAACBtZGhkAAAAAAAAAAAAAAAAAABAAAAAgABVxAAAAAAALWhkbHIAAAAAAAAAAHZpZGUAAAAAAAAAAAAAAABWaWRlb0hhbmRsZXIAAAABem1pbmYAAAAUdm1oZAAAAAEAAAAAAAAAAAAAACRkaW5mAAAAHGRyZWYAAAAAAAAAAQAAAAx1cmwgAAAAAQAAATpzdGJsAAAAunN0c2QAAAAAAAAAAQAAAKphdmMxAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAAAABAAEABIAAAASAAAAAAAAAABFUxhdmM2MC4zMS4xMDIgbGlieDI2NAAAAAAAAAAAAAAAGP//AAAAMGF2Y0MBQsAK/+EAF2dCwAqmEXsBEAAAAwAQAAADACDxImEYAQAGaMhCDxMgAAAAEHBhc3AAAAABAAAAAQAAABRidHJ0AAAAAAAAClgAAApYAAAAGHN0dHMAAAAAAAAAAQAAAAIAAEAAAAAAFHN0c3MAAAAAAAAAAQAAAAEAAAAcc3RzYwAAAAAAAAABAAAAAQAAAAIAAAABAAAAHHN0c3oAAAAAAAAAAAAAAAIAAAKLAAAACwAAABRzdGNvAAAAAAAAAAEAAANdAAAAYnVkdGEAAABabWV0YQAAAAAAAAAhaGRscgAAAAAAAAAAbWRpcmFwcGwAAAAAAAAAAAAAAAAtaWxzdAAAACWpdG9vAAAAHWRhdGEAAAABAAAAAExhdmY2MC4xNi4xMDAAAAAIZnJlZQAAAp5tZGF0AAACdAYF//9w3EXpvebZSLeWLNgg2SPu73gyNjQgLSBjb3JlIDE2NCByMzEwOCAzMWUxOWY5IC0gSC4yNjQvTVBFRy00IEFWQyBjb2RlYyAtIENvcHlsZWZ0IDIwMDMtMjAyMyAtIGh0dHA6Ly93d3cudmlkZW9sYW4ub3JnL3gyNjQuaHRtbCAtIG9wdGlvbnM6IGNhYmFjPTAgcmVmPTE2IGRlYmxvY2s9MTotMzotMyBhbmFseXNlPTB4MToweDEzMSBtZT11bWggc3VibWU9MTAgcHN5PTEgcHN5X3JkPTIuMDA6MC43MCBtaXhlZF9yZWY9MSBtZV9yYW5nZT0yNCBjaHJvbWFfbWU9MSB0cmVsbGlzPTIgOHg4ZGN0PTAgY3FtPTAgZGVhZHpvbmU9MjEsMTEgZmFzdF9wc2tpcD0xIGNocm9tYV9xcF9vZmZzZXQ9LTQgdGhyZWFkcz0xIGxvb2thaGVhZF90aHJlYWRzPTEgc2xpY2VkX3RocmVhZHM9MCBucj0wIGRlY2ltYXRlPTEgaW50ZXJsYWNlZD0wIGJsdXJheV9jb21wYXQ9MCBjb25zdHJhaW5lZF9pbnRyYT0wIGJmcmFtZXM9MCB3ZWlnaHRwPTAga2V5aW50PTI1MCBrZXlpbnRfbWluPTEgc2NlbmVjdXQ9NDAgaW50cmFfcmVmcmVzaD0wIHJjX2xvb2thaGVhZD02MCByYz1jcmYgbWJ0cmVlPTEgY3JmPTIzLjAgcWNvbXA9MC42MCBxcG1pbj0wIHFwbWF4PTY5IHFwc3RlcD00IGlwX3JhdGlvPTEuNDAgYXE9MToxLjIwAIAAAAAPZYiCAvnP//+HooAAq8/AAAAAB0GaHAXznUA=";
let awakeVid = null, lastInput = Date.now();
function vidAwake(on){
  try{
    if(!on){ if(awakeVid) awakeVid.pause(); return; }
    if(!awakeVid){
      const v = awakeVid = document.createElement("video");
      v.muted = true; v.loop = true; v.playsInline = true; ["muted", "playsinline", "loop"].forEach(a => v.setAttribute(a, "")); v.setAttribute("aria-hidden", "true"); v.tabIndex = -1;
      Object.assign(v.style, { position: "fixed", left: "0", bottom: "0", width: "2px", height: "2px", opacity: "0.01", pointerEvents: "none", zIndex: "1" });
      [[AWAKE_WEBM, "video/webm"], [AWAKE_MP4, "video/mp4"]].forEach(([src, type]) => { const s = document.createElement("source"); s.src = src; s.type = type; v.appendChild(s); });
      document.body.appendChild(v);
    }
    const p = awakeVid.play(); if(p && p.catch) p.catch(() => { if(!keepAwake.told){ keepAwake.told = 1; toast("This computer may let its screen sleep: plug in the charger, or set its sleep time to Never for the exam.", 6000); } });
  }catch(_){}
}
async function keepAwake(){
  if(document.visibilityState !== "visible") return;
  if(wake && !wake.released) return;
  if("wakeLock" in navigator){
    try{ wake = await navigator.wakeLock.request("screen"); wake.addEventListener("release", () => { wake = null; if(running && ST && !ST.endedAt) setTimeout(keepAwake, 1000); }); vidAwake(false); return; }
    catch(_){ wake = null; }
  }
  if(running && ST && !ST.endedAt) vidAwake(true);
}
["pointerdown", "pointermove", "keydown", "wheel", "input", "touchstart"].forEach(ev => document.addEventListener(ev, () => { lastInput = Date.now(); if(running && !wake && !(awakeVid && !awakeVid.paused)) keepAwake(); }, { capture: true, passive: true }));
setInterval(() => { if(running && ST && !ST.endedAt) keepAwake(); }, 60000);
// full screen, and in Chrome/Edge the keyboard too: Esc, Alt+Tab, the Windows key… stay inside the test
// (the browser always keeps one way out: holding Esc for 2 seconds — that still locks the test and beeps)
/* settling: going full screen moves the window (Safari on a Mac animates it into its own space), and for a moment it has
   no focus. Focus changes in the first seconds of the test, or while full screen opens, don't lock at once: when things
   have settled, BEE looks again and locks only if the student really is away. */
let settleUntil = 0, settleT = null;
function settle(ms){
  settleUntil = Math.max(settleUntil, Date.now() + ms);
  clearTimeout(settleT); settleT = setTimeout(() => { settleUntil = 0; if(!running || !ST || ST.endedAt) return;
    if(document.visibilityState === "hidden") left("switched to another window or app, or minimised");
    else if(!document.hasFocus()) left("clicked outside the test");
    else if(fullWanted && !fsEl() && !noFullScreen()) left("left full screen"); }, settleUntil - Date.now() + 50);
}
const settling = () => Date.now() < settleUntil;
let fullWanted = false;
/* Safari: before 16.4 (macOS before Ventura 13.3) full screen only exists as webkit…; and Safari sometimes doesn't redraw
   the page after the window changes size (full screen on or off, a window that wasn't maximized), leaving old pieces
   on the screen. Both ways are asked for, and the page is redrawn after every size or full-screen change. */
const fsEl = () => document.fullscreenElement || document.webkitFullscreenElement || null;
function fsAsk(){
  const d = document.documentElement;
  if(d.requestFullscreen) return d.requestFullscreen({ navigationUI: "hide" });
  if(d.webkitRequestFullscreen){ d.webkitRequestFullscreen(); return new Promise(r => setTimeout(r, 700)); }
  return Promise.reject(new Error("no full screen"));
}
function fsExit(){ try{ if(document.exitFullscreen) return document.exitFullscreen().catch(() => {}); if(document.webkitExitFullscreen) document.webkitExitFullscreen(); }catch(_){} }
let redrawT = null;
function redraw(){
  clearTimeout(redrawT);
  redrawT = setTimeout(() => {
    const h = document.documentElement;
    h.style.minHeight = innerHeight + "px";                       // the page always covers the whole window
    h.classList.add("redraw"); void h.offsetHeight;                // Safari: repaint everything (no focus change, no scroll jump)
    requestAnimationFrame(() => requestAnimationFrame(() => h.classList.remove("redraw")));
  }, 60);
}
["resize", "orientationchange"].forEach(ev => addEventListener(ev, redraw));
["fullscreenchange", "webkitfullscreenchange"].forEach(ev => document.addEventListener(ev, redraw));
async function goFull(){
  // iPads (with or without a keyboard) and other touch-only devices: no full screen (Safari leaves it whenever a text box gets the focus); switching apps is still caught
  if(typeof noFullScreen === "function" && noFullScreen()){ fullWanted = false; return; }
  settle(3000);
  try{ if(!fsEl()){ await fsAsk(); fullWanted = !!fsEl() || !!document.documentElement.requestFullscreen; } else fullWanted = true; }catch(_){ fullWanted = false; }
  redraw();
  settle(1500);
  try{ if(fsEl() && navigator.keyboard && navigator.keyboard.lock) await navigator.keyboard.lock(); }catch(_){}
}
function guardStart(){ running = true; settle(3000); soundOn(); goFull(); keepAwake(); devBase = null; holdPage(); }
// a "back" (trackpad swipe, mouse button, Alt+←) stays on the test: one extra history step, put back each time
let pageHeld = false;
function holdPage(){ if(pageHeld) return; try{ history.pushState({ bee: 1 }, ""); pageHeld = true; }catch(_){} }
window.addEventListener("popstate", () => {
  if(!pageHeld) return; pageHeld = false;
  if(!running || !ST || ST.endedAt) return;
  holdPage(); logEv("tried to go back a page"); beep(); toast("Going back a page is switched off during the test."); saveNow();
});
// developer tools opened during the test (docked in the window): written in the log once (no alarm: zooming looks the same)
let devBase = null, devSeen = false;
setInterval(() => {
  if(!running || !ST || ST.endedAt || outerWidth <= 0) return;
  const d = Math.max(outerWidth - innerWidth, outerHeight - innerHeight);
  if(devBase == null){ devBase = d; return; }
  if(!devSeen && d - devBase > 200){ devSeen = true; logEv("the window's page area shrank a lot (developer tools may have been opened)"); saveNow(); }
}, 2000);
function guardStop(){ running = false; try{ flashOff(); }catch(_){} clearInterval(beepT); beepT = null; try{ navigator.keyboard && navigator.keyboard.unlock && navigator.keyboard.unlock(); }catch(_){} try{ wake && wake.release(); }catch(_){} wake = null; vidAwake(false); if(fsEl()) fsExit(); }
const away = () => document.visibilityState === "hidden" || !document.hasFocus();
// every time the student leaves: beep, lock, record — and keep beeping until they come back
function left(how){
  if(!running || !ST || ST.endedAt || (typeof picking !== "undefined" && picking)) return;
  if(settling() && !/^pressed /.test(how)) return;   // the first seconds / full screen opening: looked at again when things settle (keys still lock at once)
  if(ST.timeUpAt){ logEv("left", { how, afterTimeUp: true }); return; }
  // "came back after …" counts only time really spent outside the window: a key press or leaving full screen locks,
  // but the student never left the page, so it doesn't start the count (it used to, and the next real return
  // was then measured from that old lock)
  if(!awaySince && away()) awaySince = now();
  logEv("left", { how });
  if(!ST.locked){ ST.locked = { at: now(), how }; showLock(); }
  beep();
  if(!beepT) beepT = setInterval(() => { if(!running || !away()){ clearInterval(beepT); beepT = null; return; } beep(); }, 2000);
  saveNow();
}
function back(){
  if(!running || !awaySince) return;
  const ms = now() - awaySince; awaySince = 0;
  logEv("back", { ms });
}
// hidden after minutes with no one touching the computer: it most likely went to sleep or locked its screen by itself — it still
// locks the test (we can't be sure), but the reason says so, for the teacher
document.addEventListener("visibilitychange", () => {
  if(document.visibilityState === "hidden"){ const idle = Date.now() - lastInput;
    left(idle > 120000 ? `the computer went to sleep or locked its screen (no one had touched it for ${Math.round(idle / 60000)} min)` : "switched to another window or app, or minimised"); }
  else { back(); keepAwake(); }
});
window.addEventListener("blur", () => setTimeout(() => { if(!document.hasFocus()) left("clicked outside the test"); }, 150));
window.addEventListener("focus", back);
// leaving full screen counts as leaving the test: beep, lock, only the teacher can reopen it
["fullscreenchange", "webkitfullscreenchange"].forEach(ev => document.addEventListener(ev, () => { if(fsEl()){ fullWanted = true; settle(1200); return; } if(running && ST && !ST.endedAt && fullWanted && !noFullScreen()) left("left full screen"); }));
// keys that try to leave, while the keyboard is captured
document.addEventListener("keydown", e => {
  if(!running || !ST || ST.endedAt) return;
  const k = (e.key || "").toLowerCase();
  if(e.key === "F12" || ((e.ctrlKey || e.metaKey) && (e.shiftKey || e.altKey) && ["i", "j", "c", "ˆ", "∆", "ç"].includes(k)) || ((e.ctrlKey || e.metaKey) && k === "u")){
    e.preventDefault(); e.stopPropagation(); logEv("tried to open the developer tools", { key: e.key }); beep(); toast("Developer tools are switched off during the test."); return;
  }
  // Students only type. Cmd (Mac) / the Windows key locks at once (Cmd+Space, Cmd+Tab…), and so does Ctrl + any key
  // (undo, copy, paste included). Shift and Option/AltGr are for typing (capitals, symbols, é, @, €) and never lock;
  // Ctrl+Alt is AltGr on Windows keyboards (and VoiceOver on a Mac), so it is left alone too.
  const altGr = !!(e.getModifierState && e.getModifierState("AltGraph"));
  const meta = e.key === "Meta" || e.key === "OS" || e.metaKey, ctrl = e.ctrlKey && !e.altKey && e.key !== "Control";
  if(!altGr && (meta || ctrl)){
    e.preventDefault(); e.stopPropagation();
    if(ST.locked || ST.timeUpAt) return;
    const mac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
    const mod = meta ? (mac ? "Cmd" : "the Windows key") : "Ctrl", alone = ["Meta", "OS", "Control"].includes(e.key);
    left("pressed " + mod + (alone ? "" : " + " + (e.key === " " ? "Space" : e.key.length === 1 ? e.key.toUpperCase() : e.key)));
    return;
  }
  if(e.altKey && (e.key === "Tab" || e.key === "F4")){
    e.preventDefault(); logEv("tried to leave with the keyboard", { key: "Alt+" + e.key }); beep(); toast("Stay on the test, please.");
  }
}, true);
// the lock covers everything: the paper, the maths keyboard, the reading bar, a drawing in progress
function showLock(){
  try{ stopReading(); }catch(_){}
  try{ window.mathVirtualKeyboard && mathVirtualKeyboard.hide(); }catch(_){}
  $$(".modal").forEach(m => m.classList.add("hidden")); $("#accBar").classList.add("hidden");
  if(document.activeElement && document.activeElement.blur) document.activeElement.blur();
  const why = $("#lkWhy"); if(why) why.textContent = ST && ST.locked && ST.locked.how ? "Reason: " + ST.locked.how : "";
  $("#scrLock").classList.remove("hidden"); $("#lkCode").value = ""; $("#lkErr").textContent = ""; $("#lkGive").checked = false; setTimeout(() => $("#lkCode").focus(), 50);
  lkTime(); clearInterval(lkT); lkT = setInterval(lkTime, 1000);
  flashOn(); }
// how long it has been locked, for the teacher: "Give this time back" adds it to the nearest whole minute,
// and nothing under 30 s (40 s → 1 min, 1 min 20 s → 1 min, 2 min 40 s → 3 min)
const backMin = ms => Math.round(ms / 60000);
let lkT = null;
const durTxt = ms => { const s = Math.max(0, Math.round(ms / 1000)), m = Math.floor(s / 60); return m ? (s % 60 ? `${m} min ${String(s % 60).padStart(2, "0")} s` : `${m} min`) : `${s} s`; };
function lkTime(){
  if(!ST || !ST.locked || !ST.locked.at){ clearInterval(lkT); lkT = null; return; }
  const ms = Math.max(0, now() - ST.locked.at);
  const m = backMin(ms), box = $("#lkGive");
  $("#lkFor").textContent = "Locked for " + durTxt(ms);
  box.disabled = !m; if(!m) box.checked = false; box.closest(".lk-give").classList.toggle("off", !m);
  $("#lkGiveN").textContent = m ? `(+${m} min)` : "(under 30 s: nothing to give back)";
}
// until the teacher unlocks: the lock screen glows softly, and the window's title alternates (calmly, every 2 s),
// so it shows in the taskbar or tab bar even from another app
let flashT = null, title0 = null;
function flashOn(){
  $("#scrLock").classList.add("flash");
  if(flashT) return;
  title0 = title0 || document.title; let on = false;
  flashT = setInterval(() => { on = !on; document.title = on ? "🔒 Waiting for the teacher" : (title0 || "BEE test"); }, 2000);
  document.title = "🔒 Waiting for the teacher";
}
function flashOff(){ $("#scrLock").classList.remove("flash"); clearInterval(flashT); flashT = null; if(title0) document.title = title0; }
async function teacherOK(code){ return (await BC.codeHash(code, EXAM.unlock.salt, EXAM.unlock.iter)) === EXAM.unlock.hash; }
$("#lkGo").onclick = async () => {
  soundOn(); goFull();                       // while the click still counts
  const c = $("#lkCode").value;
  if(!c || !(await teacherOK(c))){ $("#lkErr").textContent = "That's not the teacher code."; logEv("wrong teacher code"); return; }
  unlockNow($("#lkGive").checked, "unlocked by teacher");
};
// unlock (here with the teacher code, or by a signed order from the live view)
function unlockNow(giveBack, why){
  const lockedMs = ST.locked && ST.locked.at ? Math.max(0, now() - ST.locked.at) : 0, giveMin = backMin(lockedMs), give = giveBack && giveMin > 0;
  ST.locked = null; if(!away()) awaySince = 0; logEv(why, { ms: lockedMs });
  if(give){ ST.backMs = (ST.backMs || 0) + giveMin * 60000; ST.warned = {}; logEv("time given back after the lock", { min: giveMin, ms: lockedMs }); tick(); setTimeout(() => toast(`${giveMin} minute${giveMin > 1 ? "s" : ""} given back.`, 4000), 300); }
  clearInterval(lkT); lkT = null; flashOff(); $("#scrLock").classList.add("hidden"); if(ST.prefs.accents && !READ_ONLY()) $("#accBar").classList.remove("hidden"); clearInterval(beepT); beepT = null; changed(); saveNow(); soundOn(); goFull(); keepAwake();
}
$("#lkCode").addEventListener("keydown", e => { if(e.key === "Enter") $("#lkGo").click(); });

/* no pasting answers in, no copying questions out, no printing */
// (nothing goes in or out: not even inside an answer, so text copied before the test can't be pasted in)
["paste", "drop"].forEach(ev => document.addEventListener(ev, e => { if(running){ e.preventDefault(); e.stopPropagation(); toast("Pasting is switched off during the test."); logEv("tried to paste"); } }, true));
["copy", "cut"].forEach(ev => document.addEventListener(ev, e => { if(running){ e.preventDefault(); e.stopPropagation(); } }, true));
document.addEventListener("contextmenu", e => { if(running) e.preventDefault(); });
document.addEventListener("keydown", e => {
  if(!running) return;
  const k = e.key.toLowerCase();
  if((e.ctrlKey || e.metaKey) && ["p", "s", "o", "u"].includes(k)){ e.preventDefault(); }
});

/* ---- the clock ---- */
// the clock, as the teacher chose: "show" (countdown), "hide" (no countdown, only the 10 and 5 minute notices),
// "checks" (countdown plus a time check every 15 minutes). A rest break pauses it.
function tick(){
  clockCheck();
  if(!ST || ST.endedAt || !EXAM.timeMin || ELSEWHERE) return;
  if(ST.secBreak){ secBreakTick(); return; }
  const ms = leftMs(), t = $("#bTimer"), mode = (EXAM.acc && EXAM.acc.clock) || "show";
  t.classList.toggle("hidden", mode === "hide");
  // ⏱ the student may hide the clock (like Bluebook): it comes back by itself for the last 5 minutes
  const hid = !!ST.clockHidden && ms > 5 * 60000 && !ST.breakAt;
  t.classList.toggle("folded", hid); t.setAttribute("aria-label", hid ? "Clock hidden: tap to show the time left" : "Time left: " + dur(ms) + ". Tap to hide the clock");
  t.textContent = ST.breakAt ? "☕ paused" : hid ? "⏱ Show time" : "⏱ " + dur(ms); t.classList.toggle("low", ms < 5 * 60000);
  t.classList.toggle("ending", !ST.breakAt && ms > 0 && ms <= 2 * 60000);          // the last 2 minutes: only the clock pulses, gently
  const wp = $("#wrapPill"); wp.classList.toggle("hidden", !(ST.wrapUp && ms > 0)); if(ST.wrapUp && ms > 0) wp.textContent = "⏱ Finish your last sentence: the test ends in " + dur(ms);
  if(ST.breakAt) return;
  ST.warned = ST.warned || {};
  const note = (txt, ms) => mode === "hide" ? timeNote(txt) : toast(txt, ms);
  if(ms < 10 * 60000 && !ST.warned[10] && ms > 5 * 60000){ ST.warned[10] = 1; note("10 minutes left.", 6000); }
  if(ms < 5 * 60000 && !ST.warned[5] && ms > 0){ ST.warned[5] = 1; note("5 minutes left. Check your answers.", 7000); }
  if(mode === "checks"){
    const q = Math.floor(ms / 900000);                 // every 15 minutes
    if(ST.lastCheck == null) ST.lastCheck = q;
    if(q < ST.lastCheck && ms > 10 * 60000){ ST.lastCheck = q; timeNote("Time check: " + Math.round(ms / 60000) + " minutes left."); }
  }
  if(ms <= 0 && ST.wrapUp){ ST.wrapUp = false; wp.classList.add("hidden"); logEv("wrap-up time over"); if(SECS() && !secLast()) secNext("time"); else endTest("time"); return; }   // the wrap-up the teacher gave: it ends by itself
  // ⏳ the last minute: a big countdown, whatever clock the teacher chose
  const lm = $("#lastMin"), inLast = ms > 0 && ms <= 60000 && !ST.graceAt;
  lm.classList.toggle("hidden", !inLast); if(inLast) lm.innerHTML = `<span>Last minute</span><b>${Math.ceil(ms / 1000)}</b><span>seconds</span>`;
  // ✏️ time's up: 30 seconds to finish the sentence, then the test ends and saves by itself (no teacher needed).
  // The teacher can still give more time (the countdown waits while the teacher screen is open).
  if(ms <= 0){
    if(!ST.graceAt){ ST.graceAt = now(); ST.timeUpAt = ST.timeUpAt || ST.graceAt; logEv("time up: 30 seconds to finish"); changed(); saveNow(); }
    const teacherOpen = !$("#scrTimeUp").classList.contains("hidden");
    if(teacherOpen){ if(!ST.gracePausedAt) ST.gracePausedAt = now(); $("#graceBar").classList.add("hidden"); return; }
    if(ST.gracePausedAt){ ST.graceAt += now() - ST.gracePausedAt; ST.gracePausedAt = null; changed(); }
    const left = GRACE - (now() - ST.graceAt);
    if(left <= 0){ $("#graceBar").classList.add("hidden"); lm.classList.add("hidden"); if(SECS() && !secLast()){ logEv("time up: section handed in by itself"); secNext("time"); return; } logEv("time up: the test ended by itself"); endTest("time"); return; }
    const gb = $("#graceBar"); gb.classList.remove("hidden");
    $("#graceN").textContent = Math.ceil(left / 1000); $("#graceFill").style.width = Math.max(0, left / GRACE * 100) + "%";
    document.title = "✏️ " + Math.ceil(left / 1000) + " s · finish your sentence";
  }
}
const GRACE = 30000;
$("#graceTeacher").onclick = () => timeUp();
$("#tuBack").onclick = () => { timeUpDone(); goFull(); tick(); };
// ⏰ time's up: the paper is covered (no more typing) until the teacher adds time or finishes the test
// the teacher screen at time-up: more time, a wrap-up, or finish now (opened from "Teacher: more time")
function timeUp(){
  if(!ST.timeUpAt){ ST.timeUpAt = now(); logEv("time up"); changed(); saveNow(); }
  try{ stopReading(); }catch(_){}
  try{ window.mathVirtualKeyboard && mathVirtualKeyboard.hide(); }catch(_){}
  $$(".modal").forEach(m => m.classList.add("hidden"));
  if(document.activeElement && document.activeElement.blur) document.activeElement.blur();
  $("#tuCodeRow").classList.remove("hidden"); $("#tuMenu").classList.add("hidden"); $("#tuCode").value = ""; $("#tuErr").textContent = ""; $("#tuAddN").value = "";
  $("#graceBar").classList.add("hidden"); if(ST.graceAt && !ST.gracePausedAt){ ST.gracePausedAt = now(); changed(); }   // the countdown waits for the teacher
  $("#scrTimeUp").classList.remove("hidden"); setTimeout(() => $("#tuCode").focus(), 50);
  title0 = title0 || document.title; document.title = "⏰ Time's up · waiting for the teacher";
}
function timeUpDone(){ $("#scrTimeUp").classList.add("hidden"); if(title0) document.title = title0; }
$("#tuCode").addEventListener("keydown", e => { if(e.key === "Enter") $("#tuGo").click(); });
$("#tuGo").onclick = async () => {
  soundOn(); goFull();
  if(!(await teacherOK($("#tuCode").value))){ $("#tuErr").textContent = "That's not the teacher code."; logEv("wrong teacher code"); return; }
  $("#tuCodeRow").classList.add("hidden"); $("#tuMenu").classList.remove("hidden");
};
// after "time's up": more time (as many minutes as the teacher wants), or a short wrap-up that ends the test by itself
function moreTime(m, wrap){
  m = Math.round(+m); if(!(m >= 1 && m <= 240)) return toast("Type a number of minutes from 1 to 240.");
  ST.extraMin = (ST.extraMin || 0) + m; ST.warned = {}; ST.timeUpAt = null; ST.graceAt = null; ST.gracePausedAt = null; ST.wrapUp = !!wrap; $("#graceBar").classList.add("hidden");
  logEv(wrap ? "wrap-up time given" : "time added by teacher", { min: m }); changed(); saveNow(); timeUpDone(); goFull(); tick();
  toast(wrap ? `${m} minute${m > 1 ? "s" : ""} to finish, then the test ends by itself.` : `${m} more minutes.`, 4000);
}
document.querySelectorAll("#tuMenu [data-add]").forEach(b => b.onclick = () => moreTime(b.dataset.add));
document.querySelectorAll("#tuMenu [data-wrap]").forEach(b => b.onclick = () => moreTime(b.dataset.wrap, true));
$("#tuAddGo").onclick = () => moreTime($("#tuAddN").value);
$("#tuAddN").addEventListener("keydown", e => { if(e.key === "Enter") moreTime($("#tuAddN").value); });
$("#tuEnd").onclick = () => { timeUpDone(); endTest("time"); };
function timeNote(txt){
  const n = document.createElement("div"); n.className = "time-note"; n.setAttribute("role", "status"); n.textContent = "⏱ " + txt;
  document.body.appendChild(n); setTimeout(() => n.remove(), 9000);
}
setInterval(tick, 1000);

/* ---- teacher menu: add time, end the test for this student ---- */
$("#bTeacher").onclick = () => { $("#tCodeRow").classList.remove("hidden"); $("#tMenu").classList.add("hidden"); $("#tCode").value = ""; $("#tErr").textContent = ""; openM("#mTeacher"); setTimeout(() => $("#tCode").focus(), 50); };
$("#tCode").addEventListener("keydown", e => { if(e.key === "Enter") $("#tOk").click(); });
$("#tOk").onclick = async () => {
  if(!(await teacherOK($("#tCode").value))){ $("#tErr").textContent = "That's not the teacher code."; return; }
  $("#tCodeRow").classList.add("hidden"); $("#tMenu").classList.remove("hidden"); teacherInfo();
};
function teacherInfo(){
  const lefts = ST.log.filter(l => l.kind === "left").length;
  $("#tSaveInfo").innerHTML = "💾 Answers and backups are saved in: <b>" + esc(saveWhere()) + "</b>";
  $("#tSave").classList.toggle("hidden", !("showDirectoryPicker" in window) || READ_ONLY());
  if($("#tCalc")) $("#tCalc").value = (ST.calcKind != null ? ST.calcKind : EXAM.calc) || "";
  $("#tInfo").innerHTML = `${esc(ST.name)} · started ${hm(ST.startedAt)}${EXAM.timeMin ? ` · time allowed ${EXAM.timeMin + (ST.extraMin || 0)} min${ST.backMs ? " + " + durTxt(ST.backMs) + " given back" : ""}` : ""} · left the test ${lefts} time${lefts === 1 ? "" : "s"}`;
}
function addTimeT(m){
  m = Math.round(+m); if(!(m >= 1 && m <= 240)) return toast("Type a number of minutes from 1 to 240.");
  ST.extraMin = (ST.extraMin || 0) + m; ST.warned = {}; ST.wrapUp = false; ST.graceAt = null; ST.gracePausedAt = null; ST.timeUpAt = null; $("#graceBar").classList.add("hidden"); logEv("time added by teacher", { min: m }); changed(); saveNow(); tick(); teacherInfo(); toast(`${m} minutes added.`); $("#tAddN").value = "";
}
document.querySelectorAll("#tMenu [data-add]").forEach(b => b.onclick = () => addTimeT(b.dataset.add));
$("#tAddGo").onclick = () => addTimeT($("#tAddN").value);
$("#tAddN").addEventListener("keydown", e => { if(e.key === "Enter") addTimeT($("#tAddN").value); });
$("#tSave").onclick = async () => { if(await chooseFolder()){ logEv("teacher chose where to save", { folder: saveDir.name }); teacherInfo(); saveNow(); toast("Answers and backups now go to " + saveDir.name + "."); } goFull(); };
$("#mTeacher").addEventListener("click", e => { if(e.target.closest("[data-close]") && running && ST && !ST.endedAt) goFull(); });
$("#tEnd").onclick = () => { closeM("#mTeacher"); endTest("teacher"); };

const clockFlip = () => { if(!ST || ST.endedAt || leftMs() <= 5 * 60000) return; ST.clockHidden = !ST.clockHidden; changed(); tick(); };
$("#bTimer").addEventListener("click", clockFlip);
$("#bTimer").addEventListener("keydown", e => { if(e.key === "Enter" || e.key === " "){ e.preventDefault(); clockFlip(); } });
