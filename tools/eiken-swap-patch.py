#!/usr/bin/env python3
"""英検アプリ（3級・準2級・2級・準1級）：語を同じ番号で入れかえる（2026-12-29・2026年度第2回の過去問で抜けていた正解の語）。
中身は tools/eiken_swap_2026_2.py。人数・日数・並び順は変えない。Day1（無料の1日目）は変えない。
記録は番号で持っているので、入れかえた番号の古い記録だけを1度だけ消す（index.html の SWAPS・swapOld）。同期で合わせるときも先に消す。
    python3 tools/eiken-swap-patch.py     何度動かしても同じ結果
音声は ~/eiken-ch/app_audio_swap.py で作る。似た語の組は tools/eiken-near/ を直して eiken-near-patch.py。
次に入れかえるとき：新しい語の表を作り、SWAPS に {w:[…],i:[…]} をもう1つ足す（前の行は消さない）。"""
import json, re, sys, pathlib
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from eiken_swap_2026_2 import N, D
ROOT = pathlib.Path(__file__).resolve().parent.parent
FILE = {'w': 'words.js', 'i': 'idioms.js'}

for g in ['3', 'p2', '2', 'p1']:
    d = ROOT / f'eiken-{g}'
    for b in 'wi':
        f = d / FILE[b]; L = f.read_text().split('\n')
        at = [k for k, l in enumerate(L) if l.startswith('{')]
        for gg, bb, n, old, e in N:
            if (gg, bb) != (g, b): continue
            cur = json.loads(L[at[n - 1]].rstrip().rstrip(','))
            if cur['w'] not in (old, e['w']): sys.exit(f'eiken-{g} {b}{n}: {cur["w"]} は {old} ではない')
            L[at[n - 1]] = json.dumps(e, ensure_ascii=False) + ','
        if b == 'w':
            for gg, n, base, x in D:
                if gg != g: continue
                cur = json.loads(L[at[n - 1]].rstrip().rstrip(',')); assert cur['w'] == base
                if x['w'] not in [y['w'] for y in cur['d']]: cur['d'].append(x)
                L[at[n - 1]] = json.dumps(cur, ensure_ascii=False) + ','
        ws = [json.loads(L[k].rstrip().rstrip(','))['w'] for k in at]
        assert len(ws) == len(set(ws)), f'eiken-{g} {b}: 同じ語が2つある'
        f.write_text('\n'.join(L))
    f = d / 'index.html'; h = f.read_text()
    if 'function swapOld(' in h: print(f'eiken-{g} index.html は直し済み'); continue
    ix = {b: sorted(n - 1 for gg, bb, n, _, _ in N if (gg, bb) == (g, b)) for b in 'wi'}
    for old, new in [
        ('let S;\nfunction blank(){', f"""/* 語を同じ番号で入れかえたとき、その番号に残っている前の語の記録を1度だけ消す（S.sw＝何回目の入れかえまで済んだか・tools/eiken-swap-patch.py） */
const SWAPS = [{json.dumps(ix, separators=(',', ':')).replace('"', '')}];
function swapOld(s, b){{
  if((+s.sw || 0) < SWAPS.length){{ SWAPS.slice(+s.sw || 0).forEach(x => x[b].forEach(i => {{ if(s.w) delete s.w[i]; }})); s.sw = SWAPS.length; }}
  return s;
}}
let S;
function blank(){{"""),
        ("  S.xpDay = S.xpDay || {};\n  let c = null;", "  swapOld(S, BOOK);\n  S.xpDay = S.xpDay || {};\n  let c = null;"),
        # 記録のキーは級で _v1・_v2・_v3 とちがうのに _v3 だけを見ていたので、3級のほかは1語ごとに合わせていなかった
        ("if(!/_(w|i)_v3/.test(k))", "if(!/_(w|i)_v\\d/.test(k))"),
        ("  if((a.resetAt || 0) !== (b.resetAt || 0)) return", "  const bk = /_i_v\\d/.test(k) ? 'i' : 'w'; swapOld(a, bk); swapOld(b, bk);\n  if((a.resetAt || 0) !== (b.resetAt || 0)) return"),
    ]:
        if h.count(old) != 1: sys.exit(f'eiken-{g}: {h.count(old)}か所 → {old[:60]}')
        h = h.replace(old, new)
    for name in ('words', 'idioms'):
        h = re.sub(rf'({name}\.js\?v=)(\d+)', lambda m: m.group(1) + str(int(m.group(2)) + 1), h, count=1)
    v = int(re.search(r'^const VER = (\d+);', h, re.M).group(1)); h = re.sub(r'^const VER = \d+;', f'const VER = {v+1};', h, count=1, flags=re.M)
    f.write_text(h)
    s = d / 'sw.js'; t = s.read_text(); t2 = re.sub(r"(const VER = '[a-z0-9]+-v)\d+'", rf"\g<1>{v+1}'", t); assert t != t2; s.write_text(t2)
    (d / 'version.json').write_text(f'{{ "v": {v+1}, "note": "10月の過去問で抜けていた単語・熟語を足す" }}\n')
    print(f'eiken-{g} v{v} → v{v+1}', ix)
