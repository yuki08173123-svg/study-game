#!/usr/bin/env python3
"""英検アプリ（5/4/3/準2/2/準1級）：塾生Yuki★の声（2026-12-06）の2つ。
  1. 4択に、意味が同じものが2つ出る（affordable 手頃な ／ reasonable 手ごろな、barely の「ほかに：ほとんど〜ない」と
     scarcely・hardly の「ほとんど〜ない」）→ 選択肢を選ぶとき、正解の「いちばん大事な意味（m）」と「ほかの意味（s）」の
     両方と比べ、重なるものは出さない。漢字とひらがなの書き分けだけの組（手頃な／手ごろな など）は MEQ で同じとみなす。
     MEQ は単語・熟語のデータから pykakasi で読みを出して作る（読みが同じで、片方の漢字がもう片方の漢字に含まれる組）。
  2. 音声が聞こえない → 音声ファイルが読みこめない（error）・3秒たっても鳴らないときは、端末の声で読む。
データ（words.js・idioms.js）を直したら、もう一度このスクリプトを動かすと MEQ だけ作り直す。
使い方: python3 tools/eiken-choices-patch.py   （study-game で実行）"""
import itertools, json, re, sys, pathlib
import pykakasi

ROOT = pathlib.Path(__file__).resolve().parent.parent
APPS = ['eiken-5', 'eiken-4', 'eiken-3', 'eiken-p2', 'eiken-2', 'eiken-p1']
K = pykakasi.kakasi()


def norm(s):   # アプリの mkey() と同じ
    s = re.sub(r'^(名|動|形|副|前|接|代|助|疑)\s+', '', s)
    return re.sub(r'[〜～~（）()\s・、]', '', s)


def reading(s):
    return ''.join(x['hira'] for x in K.convert(s))


def kanji(s):
    return {c for c in s if '一' <= c <= '鿿' or c == '々'}


def make_meq(d):
    meq = {}
    for book in ['words', 'idioms']:
        rows = [json.loads(l.rstrip().rstrip(',')) for l in (d / f'{book}.js').read_text().split('\n') if l.startswith('{')]
        items = {}
        for w in rows:
            for m in [w['m']] + list(w.get('s') or []):
                n = norm(m)
                if n: items[n] = reading(n)
        for a, b in itertools.combinations(sorted(items), 2):
            if items[a] != items[b]: continue
            ka, kb = kanji(a), kanji(b)
            if ka < kb or kb < ka:
                meq[a] = meq[b] = items[a]
    return dict(sorted(meq.items()))


NEW_CHOICES = """/* 選択肢に、意味が同じ・重なるものを出さない（塾生の声：手頃な と 手ごろな／barely の「ほかに」と hardly の意味が同じ）。
   いちばん大事な意味（m）と ほかの意味（s）を、〜・品詞・空白をのぞき、書き方のちがい（MEQ）もそろえて比べる */
function mkey(s){ const n = String(s || '').replace(/^(名|動|形|副|前|接|代|助|疑)\\s+/, '').replace(/[〜～~（）()\\s・、]/g, ''); return MEQ[n] || n; }
function mset(w){ return new Set([w.m, ...(w.s || [])].map(mkey)); }
function choicesFor(i, dir){
  const w = W[i], mine = mset(w), wk = mkey(w.m);
  const fp = p => (p || '').split('・')[0];
  const ok = x => x.i !== i && !mine.has(mkey(x.m)) && !mset(x).has(wk);
  const same = W.filter(x => ok(x) && fp(x.p) === fp(w.p));
  const pool = shuffle(same.length >= 3 ? same : W.filter(ok));
  const picked = [], seen = new Set([dir === 'm2w' ? w.w : wk]);
  for(const x of pool){ const key = dir === 'm2w' ? x.w : mkey(x.m); if(seen.has(key)) continue; seen.add(key); picked.push(x.i); if(picked.length === 3) break; }
  return shuffle([i, ...picked]);
}"""

OLD_CHOICES = re.compile(r"function choicesFor\(i, dir\)\{\n  const w = W\[i\];\n.*?\n\}", re.S)

AUDIO = [
    # 読みこめない（error）・3秒たっても鳴らない → 端末の声で読む（あとから鳴っても止まる）
    ("""  a.addEventListener('ended', fin);
  x.t = setTimeout(fin, 8000);   // 8秒たっても鳴り始めなければ、あきらめる（あとから鳴っても止まる）
  a.play().catch(() => { if(alive()){ x.dead = true; clearTimeout(x.t); SPK = null; fallback(); } });""",
     """  a.addEventListener('ended', fin);
  // 読みこめない・3秒たっても鳴らないときは、端末の声で読む（塾生の声：音声が聞こえない）。あとから鳴っても止まる
  const giveUp = () => { if(alive()){ x.dead = true; clearTimeout(x.t); try{ a.pause(); }catch(e){} SPK = null; fallback(); } };
  a.addEventListener('error', giveUp);
  x.t = setTimeout(giveUp, 3000);
  a.play().catch(giveUp);"""),
]


def bump(d, html):
    m = re.search(r"const VER = (\d+);", html); v = int(m.group(1)); nv = v + 1
    html = html.replace(m.group(0), f"const VER = {nv};", 1)
    sw = (d / 'sw.js').read_text()
    sw2, k = re.subn(r"('[a-z0-9]+-v)(\d+)(')", lambda mm: f"{mm.group(1)}{nv}{mm.group(3)}", sw, count=1); assert k == 1
    (d / 'sw.js').write_text(sw2)
    (d / 'version.json').write_text('{ "v": %d, "note": "4択に同じ意味の選択肢を出さない・音声が鳴らないときは端末の声で" }\n' % nv)
    return html, v, nv


for app in APPS:
    d = ROOT / app; f = d / 'index.html'; html = f.read_text()
    meq = make_meq(d)
    meq_line = 'const MEQ = ' + json.dumps(meq, ensure_ascii=False, separators=(',', ':')) + ';   // 書き方だけちがう意味（漢字／ひらがな）・tools/eiken-choices-patch.py が作る'
    first = 'function mkey(' not in html
    if first:
        html, c = OLD_CHOICES.subn(lambda _: meq_line + '\n' + NEW_CHOICES, html, count=1)
        if c != 1: sys.exit(f'{app}: choicesFor が見つからない')
        for old, new in AUDIO:
            if html.count(old) != 1: sys.exit(f'{app}: 音声の目印が見つからない')
            html = html.replace(old, new)
        html, v, nv = bump(d, html)
        print(app, f'v{v} → v{nv}', f'MEQ {len(meq)}語')
    else:
        html = re.sub(r"const MEQ = .*?;   // 書き方だけちがう意味.*", lambda _: meq_line, html, count=1)
        print(app, 'MEQ だけ作り直し', f'{len(meq)}語')
    f.write_text(html)
