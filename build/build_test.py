#!/usr/bin/env python3
"""Builds the TEST copy of BEE (library branch) into another folder, for jishnu-suresh.github.io/ExamBuilder-test/.
   Usage:  BEE_ALL=1 python3 build/build.py && python3 build/build_test.py ../exambuilder-test
           … build_test.py ../exambuilder-test --sharepoint TENANT_ID CLIENT_ID https://school.sharepoint.com/sites/BEELibrary
             (once IT has sent the three details: the test copy then uses the real SharePoint library and Microsoft sign-in)
           … build_test.py ../exambuilder-test --subdir sp --sharepoint …
             (a second test copy in ExamBuilder-test/sp/, next to the GitHub one: own saved data ("beeSP:"),
              sign-in returns through the already-registered ExamBuilder-test/auth.html)

The test copy lives on the same web address (jishnu-suresh.github.io) as the live BEE, so browsers would
share saved data between them. To keep the live BEE safe while exams run, the test copy:
  - keeps everything it saves under its own names ("beeTEST:" in front), so it never reads or overwrites
    a teacher's real autosave, codes or settings
  - has no offline mode / install (no service worker, no manifest)
  - does not see the live BEE's "open in another tab" messages
  - shows a red TEST banner, and switches the 📚 Library on (window.BEE_LIB)."""
import os, re, shutil, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "docs")
args = sys.argv[1:]
SP = None
if "--sharepoint" in args:
    k = args.index("--sharepoint"); SP = {"mode": "sharepoint", "tenantId": args[k + 1], "clientId": args[k + 2], "siteUrl": args[k + 3]}; del args[k:k + 4]
REL = "--release" in args           # 👀 a preview of the NEXT live BEE as teachers will see it (no Library, no live room), e.g. --subdir v312 --release
if REL: args.remove("--release")
SUB = None
if "--subdir" in args:
    k = args.index("--subdir"); SUB = args[k + 1]; del args[k:k + 2]
    assert re.fullmatch(r"[a-z0-9-]+", SUB), "subdir: lowercase letters, digits and - only"
DST = os.path.abspath(args[0] if args else os.path.join(ROOT, "..", "exambuilder-test"))
assert os.path.isdir(os.path.join(DST, ".git")), "the target must be the ExamBuilder-test clone: " + DST
assert os.path.realpath(DST) != os.path.realpath(ROOT), "refusing to build the test copy into ExamBuilder itself"
assert REL or os.path.isdir(os.path.join(SRC, "room")), "docs/ is a release build (no Library / live room): build it with  BEE_ALL=1 python3 build/build.py  first"
ROOTDST = DST
if SUB:
    DST = os.path.join(ROOTDST, SUB); os.makedirs(DST, exist_ok=True)
    if SP: SP["redirectUri"] = "../auth.html"     # the address registered in Entra (same site, so the popup still works)
    if SP: SP["takePage"] = "https://jishnu-suresh.github.io/ExamBuilder-test/" + SUB + "/take/"   # 📡 the test copy's own student page (take-a-test is only touched with main)
PREFIX = ("bee" + SUB.upper() + ":") if REL else "beeSP:" if SUB else "beeTEST:"

SHIM = r"""<script>
/* 🧪 BEE TEST COPY: keeps its saved data apart from the live BEE on the same site */
(function(){
  var P = "__PREFIX__", ls = window.localStorage;
  var shim = {
    getItem: function(k){ return ls.getItem(P + k); },
    setItem: function(k, v){ return ls.setItem(P + k, v); },
    removeItem: function(k){ return ls.removeItem(P + k); },
    clear: function(){ Object.keys(ls).forEach(function(k){ if(k.indexOf(P) === 0) ls.removeItem(k); }); },
    key: function(i){ var ks = Object.keys(ls).filter(function(k){ return k.indexOf(P) === 0; }); return ks[i] ? ks[i].slice(P.length) : null; },
    get length(){ return Object.keys(ls).filter(function(k){ return k.indexOf(P) === 0; }).length; }
  };
  try{ Object.defineProperty(window, "localStorage", { configurable: true, get: function(){ return shim; } }); }catch(e){}
  var idb = window.indexedDB;
  if(idb){
    var open = idb.open.bind(idb), del = idb.deleteDatabase.bind(idb);
    idb.open = function(n, v){ return v === undefined ? open(P + n) : open(P + n, v); };
    idb.deleteDatabase = function(n){ return del(P + n); };
  }
  if(window.BroadcastChannel){ var BC = window.BroadcastChannel; window.BroadcastChannel = function(n){ return new BC(P + n); }; window.BroadcastChannel.prototype = BC.prototype; }
  window.BEE_LIB = __LIBCFG__;
})();
</script>"""
_tag = '👀 PREVIEW of the next BEE, exactly as teachers will see it · its own saved data · do not use it for real exams. ' if REL else \
       '🧪 TEST VERSION of BEE · ' + ('📚 Library on the school SharePoint' if SP else 'the 📚 Library is public for now: use made-up questions only') + ' · do not use this copy for real exams. '
BANNER = ('<div style="background:#B4452F;color:#fff;text-align:center;font:600 13px/1.4 system-ui,sans-serif;padding:5px 12px">' + _tag +
          '<a href="https://jishnu-suresh.github.io/ExamBuilder/" style="color:#fff">Live BEE →</a></div>')

# copy docs/ → DST (keeping DST/.git and DST/README.md)
for n in os.listdir(DST):
    if n in (".git", "README.md") or (not SUB and os.path.isdir(os.path.join(DST, n)) and (n == "sp" or re.fullmatch(r"v\d+", n))): continue
    p = os.path.join(DST, n); shutil.rmtree(p) if os.path.isdir(p) else os.remove(p)
for n in os.listdir(SRC):
    s, d = os.path.join(SRC, n), os.path.join(DST, n)
    shutil.copytree(s, d) if os.path.isdir(s) else shutil.copy(s, d)
for n in ("sw.js", "manifest.webmanifest"):
    if os.path.exists(os.path.join(DST, n)): os.remove(os.path.join(DST, n))

import json
def _relcfg():   # 👀 the preview gets the live BEE's Library (if release.json switches it on), signing in through this copy's ../auth.html
    r = json.load(open(os.path.join(ROOT, "build", "release.json")))
    return dict(r["sharepoint"], redirectUri="../auth.html") if r.get("library") and r.get("sharepoint") else None
SHIM = SHIM.replace("__PREFIX__", PREFIX).replace("__LIBCFG__", json.dumps(_relcfg()) if REL else json.dumps(SP or {"mode": "github", "owner": "jishnu-suresh", "repo": "ExamBuilder", "branch": "library-data"}))
ix = os.path.join(DST, "index.html"); h = open(ix, encoding="utf-8").read()
def rep(a, b, count=1):
    global h
    assert h.count(a) >= 1, a[:60]; h = h.replace(a, b, count)
rep("<head>", "<head>\n" + SHIM)                                        # first thing that runs
h = re.sub(r'<link rel="manifest"[^>]*>\s*', "", h)
rep('if("serviceWorker" in navigator){', 'if(false){   /* 🧪 test copy: no offline mode */')
h = re.sub(r"<title>(.*?)</title>", r"<title>🧪 TEST · \1</title>", h, count=1)
h = re.sub(r"(<body[^>]*>)", r"\1\n" + BANNER.replace("\\", "\\\\"), h, count=1)
open(ix, "w", encoding="utf-8").write(h)
# 📡 the live-room page gets the same test settings (the library on SharePoint) as BEE here
rp = os.path.join(DST, "room", "index.html")
if os.path.exists(rp):
    t = open(rp, encoding="utf-8").read().replace("<head>", "<head>\n" + SHIM, 1)
    t = re.sub(r"<title>(.*?)</title>", r"<title>🧪 TEST · \1</title>", t, count=1)
    open(rp, "w", encoding="utf-8").write(t)
# 📡 the student page for this copy (like take-a-test, which only changes with main): students open live exams here
SS = os.path.join(ROOT, "student-site", "index.html")
if os.path.exists(SS):
    os.makedirs(os.path.join(DST, "take"), exist_ok=True)
    t = open(SS, encoding="utf-8").read().replace('if("serviceWorker" in navigator)', 'if(false)')
    t = re.sub(r"<title>(.*?)</title>", r"<title>🧪 TEST · \1</title>", t, count=1)
    open(os.path.join(DST, "take", "index.html"), "w", encoding="utf-8").write(t)
open(os.path.join(ROOTDST, ".nojekyll"), "w").close()
print("test copy written to", DST)
