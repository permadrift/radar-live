"""把網站每個檔案的指紋寫進 sw.js，內容有變，裝置就會自動換新版。用法：python stamp_sw.py out"""
import hashlib, json, os, sys
d = sys.argv[1]
files = {}
for root, _, names in os.walk(d):
    for n in sorted(names):
        p = os.path.join(root, n); r = os.path.relpath(p, d).replace(os.sep, "/")
        if r == "sw.js" or r.startswith(("data/", "quiz/", "fonts/")) or r in ("icons/icon-512.png", "icons/maskable-512.png"):
            continue
        files[r] = hashlib.sha256(open(p, "rb").read()).hexdigest()
p = os.path.join(d, "sw.js"); s = open(p, encoding="utf-8").read()
v = hashlib.sha256((s + json.dumps(files, sort_keys=True)).encode()).hexdigest()[:12]
a = "const V = 'dev', FILES = {};"
assert s.count(a) == 1 and "index.html" in files
open(p, "w", encoding="utf-8").write(s.replace(a, "const V = '%s', FILES = %s;" % (v, json.dumps(files, sort_keys=True))))
print("sw", v, len(files), "files")
