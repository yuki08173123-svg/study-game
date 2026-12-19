#!/usr/bin/env python3
"""英検アプリ（5/4/3/準2/2/準1級）：4択の選択肢の直し その3（塾生Yuki★の声 2026-12-19）。
overuse「〜を使いすぎる」の選択肢に abuse「〜を乱用する」が出て、どちらも正解に見えた。漢字が重ならないので その2 では防げない。
→ 全級の単語・熟語を意味で読んで「どちらも正解に見える組」を洗い出し（tools/eiken-near/級_品詞.jsonl）、
  級ごとの near.js にして、同じ組の語は選択肢に一緒に出さない。つづりで持つので、番号が変わっても動く。
その1 eiken-choices-patch.py（同じ意味・書き分け）／その2 eiken-choices2-patch.py（同じ漢字）も そのまま効いている。

新しい組を足すとき：tools/eiken-near/級_品詞.jsonl に {"k":"説明","w":["番号:英語","番号:英語"]} を1行足して、
  python3 tools/eiken-near-patch.py   （near.js を作り直し、中身が変わった級だけ版を1つ上げる）"""
import json, re, sys, pathlib
ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / 'tools' / 'eiken-near'
APPS = ['5', '4', '3', 'p2', '2', 'p1']


def rows(g, book):
    return [json.loads(l.rstrip().rstrip(',')) for l in (ROOT / f'eiken-{g}' / f'{book}.js').read_text().split('\n') if l.startswith('{')]


def groups(g, parts, book):
    """その級の組を読む。つづりがデータに無いものは知らせて除く。"""
    have = {w['w'] for w in rows(g, book)}
    out = []
    for p in parts:
        f = SRC / f'{g}_{p}.jsonl'
        if not f.exists(): sys.exit(f'{f.name} がありません')
        for l in f.read_text().split('\n'):
            if not l.strip(): continue
            ws = []
            for x in json.loads(l)['w']:
                w = x.split(':', 1)[1]
                if w not in have: print(f'  {f.name}: データに無い → {w}'); continue
                if w not in ws: ws.append(w)
            if len(ws) > 1: out.append(ws)
    return out


JS_FUNC = """/* 意味が近く、どちらも正解に見える組（near.js・塾生の声：overuse〜を使いすぎる と abuse〜を乱用する）。同じ組の語は選択肢に一緒に出さない */
const NEAR = new Map();
((window.EIKEN_NEAR || {})[BOOK] || []).forEach(g => g.forEach(a => { if(!NEAR.has(a)) NEAR.set(a, new Set()); g.forEach(b => { if(b !== a) NEAR.get(a).add(b); }); }));
function isNear(w, x){ const s = NEAR.get(w.w); return !!s && s.has(x.w); }
function choicesFor(i, dir){"""

for g in APPS:
    d = ROOT / f'eiken-{g}'; f = d / 'index.html'; html = f.read_text()
    data = {'w': groups(g, ['v', 'n', 'x'], 'words'), 'i': groups(g, ['i'], 'idioms')}
    js = '// 4択で「どちらも正解に見える」組（tools/eiken-near-patch.py が作る。手で直さない）\nwindow.EIKEN_NEAR = ' + json.dumps(data, ensure_ascii=False, separators=(',', ':')) + ';\n'
    nf = d / 'near.js'
    first = 'function isNear(' not in html
    if not first and nf.exists() and nf.read_text() == js:
        print(f'eiken-{g} 変わりなし'); continue
    if first:
        for old, new in [
            ('function choicesFor(i, dir){', JS_FUNC),
            ('&& !kjNear(w, x);', '&& !kjNear(w, x) && !isNear(w, x);'),
        ]:
            if html.count(old) != 1: sys.exit(f'eiken-{g}: {html.count(old)}か所 → {old}')
            html = html.replace(old, new)
        html, c = re.subn(r'(<script src="idioms\.js\?v=\d+"></script>)', r'\1\n<script src="near.js?v=0"></script>', html, count=1)
        if c != 1: sys.exit(f'eiken-{g}: idioms.js の読みこみが見つからない')
    nf.write_text(js)
    m = re.search(r'const VER = (\d+);', html); v = int(m.group(1)); nv = v + 1
    html = html.replace(m.group(0), f'const VER = {nv};', 1)
    html, c = re.subn(r'near\.js\?v=\d+', f'near.js?v={nv}', html, count=1); assert c == 1
    sw = (d / 'sw.js').read_text()
    sw2, k = re.subn(r"('[a-z0-9]+-v)(\d+)(')", lambda mm: f'{mm.group(1)}{nv}{mm.group(3)}', sw, count=1); assert k == 1
    (d / 'sw.js').write_text(sw2)
    (d / 'version.json').write_text('{ "v": %d, "note": "4択に、どちらも正解に見える選択肢を出さない（全部の単語・熟語を見直し）" }\n' % nv)
    f.write_text(html)
    print(f'eiken-{g} v{v} → v{nv}', f"単語 {len(data['w'])}組・熟語 {len(data['i'])}組・{len(js.encode()) // 1024}KB")
