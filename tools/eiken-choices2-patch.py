#!/usr/bin/env python3
"""英検アプリ（5/4/3/準2/2/準1級）：4択の選択肢の直し その2（塾生Yuki★の声 2026-12-11）。
transfer（〜を移す・ほかに 転勤する）の選択肢に relocate「移転する」が出て、どちらも正解に見えた。
意味が近い語は同じ漢字を使うことが多いので、正解の意味（ほかの意味も）と同じ漢字を使う語は選択肢に出さない
（逆に、選択肢の語の ほかの意味に 正解の意味の漢字があっても出さない）。よく使う漢字（的・性・化 など KJ_STOP）は比べない。
その1（同じ意味・書き分けの MEQ）は tools/eiken-choices-patch.py。
使い方: python3 tools/eiken-choices2-patch.py   （study-game で実行。すでに入っている級はとばす）"""
import re, sys, pathlib
ROOT = pathlib.Path(__file__).resolve().parent.parent
APPS = ['eiken-5', 'eiken-4', 'eiken-3', 'eiken-p2', 'eiken-2', 'eiken-p1']
R = [
    ("""function mset(w){ return new Set([w.m, ...(w.s || [])].map(mkey)); }""",
     """function mset(w){ return new Set([w.m, ...(w.s || [])].map(mkey)); }
/* 同じ漢字を使う意味は近いことが多い（塾生の声：transfer の「転勤する」と relocate の「移転する」）。
   よく使う漢字（的・性・化 など）はのぞいて、正解の意味（ほかの意味も）と同じ漢字を使う語は選択肢に出さない */
const KJ_STOP = new Set('的性化者物人不無非未大小上下中一気心事所方用法生子'.split(''));
const KJ = new Map();
function kjOf(x){
  let r = KJ.get(x.i);
  if(!r){
    const pick = list => { const s = new Set(); list.forEach(t => { for(const c of String(t || '')) if(c >= '\\u4e00' && c <= '\\u9fff' && !KJ_STOP.has(c)) s.add(c); }); return s; };
    r = { m: pick([x.m]), all: pick([x.m, ...(x.s || [])]) };
    KJ.set(x.i, r);
  }
  return r;
}
function kjNear(w, x){ const a = kjOf(w), b = kjOf(x); for(const c of b.m) if(a.all.has(c)) return true; for(const c of a.m) if(b.all.has(c)) return true; return false; }"""),
    ("""  const ok = x => x.i !== i && !mine.has(mkey(x.m)) && !mset(x).has(wk);""",
     """  const ok = x => x.i !== i && !mine.has(mkey(x.m)) && !mset(x).has(wk) && !kjNear(w, x);"""),
]
for app in APPS:
    d = ROOT / app; f = d / 'index.html'; html = f.read_text()
    if 'function kjNear(' in html: print(app, 'すでに入っています'); continue
    for old, new in R:
        if html.count(old) != 1: sys.exit(f'{app}: {html.count(old)}か所 → {old[:60]!r}')
        html = html.replace(old, new)
    m = re.search(r"const VER = (\d+);", html); v = int(m.group(1)); nv = v + 1
    html = html.replace(m.group(0), f"const VER = {nv};", 1)
    sw = (d / 'sw.js').read_text()
    sw2, k = re.subn(r"('[a-z0-9]+-v)(\d+)(')", lambda mm: f"{mm.group(1)}{nv}{mm.group(3)}", sw, count=1); assert k == 1
    (d / 'sw.js').write_text(sw2)
    (d / 'version.json').write_text('{ "v": %d, "note": "4択に意味が近い選択肢（同じ漢字を使う意味）を出さない" }\n' % nv)
    f.write_text(html); print(app, f'v{v} → v{nv}')
