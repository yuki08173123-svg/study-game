#!/usr/bin/env python3
"""英検アプリ（6つの級）：はじめの予定を本番に合わせる／1日目を終えたら購入の案内を出す（2026-12-28 ヒラさん「アプリから直して」）。
これまでは、はじめて開くと8周の予定で、本番（2027-01-24）を過ぎて完走する表が出ていた。購入の案内は2日目を開いたときだけだった。
・まだ何も始めていない人だけ、周の数を「単語のあと、熟語も1周できる」数にする（autoLaps）。始めた人・自分で選んだ人の予定は変えない
・本番の日付は common/eiken-exam.js、購入の案内の文は common/eiken-license.js（EIKEN_LIC.nextHTML）
使い方: python3 tools/eiken-exam-buy-patch.py   （すでに入っている級はとばす）"""
import re, sys, pathlib
ROOT = pathlib.Path(__file__).resolve().parent.parent
APPS = ['eiken-5', 'eiken-4', 'eiken-3', 'eiken-p2', 'eiken-2', 'eiken-p1']
R = [
 ("""  setLaps(S.cfg.laps);
}
/* 単語・熟語それぞれの1日の数""", """  autoLaps(); setLaps(S.cfg.laps);
}
/* まだ何も始めていない人は、周の数を本番までに終わる数にする（単語のあとに熟語を1周する日も残す）。
   始めた人・自分で周の数を選んだ人（lapsSet）の予定は変えない。本番の日付がないときは8周 */
function autoLaps(){
  const c = S.cfg;
  if(c.lapsSet || S.startSet || S.tests.length || S.study.length || Object.keys(S.days).length || Object.keys(S.parts).length) return;
  if(c.laps !== 8 && !c.lapsEx) return;
  const ex = window.EIKEN_EXAM ? EIKEN_EXAM.next(today()) : '';
  let room = ex ? diffDays(today(), ex) : 0;
  if(ex && IDIOM){
    let w = {}; try{ w = JSON.parse(localStorage.getItem(keyOf('w'))) || {}; }catch(e){}
    if((w.cfg || {}).lapsEx === ex){ const p = wordsProgress(); room -= Math.max(0, p.total - p.done); }
    else room = 0;   // 単語を本番に合わせていない人は、熟語もこれまでどおり
  }else if(ex) room -= Math.ceil((window.EIKEN_IDIOMS || []).length / perOf('i'));
  if(!ex || (IDIOM && !room)){ c.laps = 8; c.lapsEx = ''; return; }
  c.laps = Math.max(1, Math.min(8, Math.floor(room / DAYS))); c.lapsEx = ex;
}
/* 本番に合わせた予定のときの、ひとこと */
function examNote(){
  const ex = S.cfg.lapsEx, left = ex ? diffDays(today(), ex) : 0;
  if(left <= 0) return '';
  if(addDays(S.start, TOTAL - 1) >= ex) return `本番（${md(ex)}）まであと${left}日。1周が終わらないので、「仕分け」で知っている${BNAME}を外して、覚えるものから進めましょう。`;
  return `本番（${md(ex)}）まであと${left}日。${LAPS}周が ${md(addDays(S.start, TOTAL - 1))} に終わる予定です。周の数は「設定」で変えられます。`;
}
/* 無料の分を終えて、次の日からが購入の範囲になったときの案内（購入済み・塾生・販売前の級では何も出ない） */
function buyCard(){
  if(!window.EIKEN_LIC || EIKEN_LIC.unlocked()) return '';
  const n = curN();
  if(n < 1 || n >= TOTAL || !S.days[n-1] || plan(n).from < EIKEN_LIC.freeN(BOOK)) return '';
  const ex = S.cfg.lapsEx, left = ex ? diffDays(today(), ex) : 0;
  return EIKEN_LIC.nextHTML({ free: `${BNAME}${EIKEN_LIC.freeN(BOOK)}${UNIT}`, words: (window.EIKEN_WORDS || []).length, idioms: (window.EIKEN_IDIOMS || []).length, exam: left > 0 ? `本番（${md(ex)}）まであと${left}日です。` : '' });
}
/* 単語・熟語それぞれの1日の数"""),
 ("""PER = np; DAYS = nd; setLaps(LAPS);""", """PER = np; DAYS = nd; autoLaps(); setLaps(S.cfg.laps);"""),
 ("""S.guideSeen = true; setLaps(S.cfg.laps);""", """S.guideSeen = true; autoLaps(); setLaps(S.cfg.laps);"""),
 ("""${[4,6,8,10].map(n => `<button class="${LAPS===n?'on':''}" data-n="${n}">${n}周</button>`)""",
  """${[...new Set([1,2,3,4,6,8,10,LAPS])].sort((a, b) => a - b).map(n => `<button class="${LAPS===n?'on':''}" data-n="${n}">${n}周</button>`)"""),
 ("""b.onclick = () => { S.cfg.laps = +b.dataset.n; setLaps""", """b.onclick = () => { S.cfg.laps = +b.dataset.n; S.cfg.lapsSet = 1; S.cfg.lapsEx = ''; setLaps"""),
 ("""<div class="seg" id="sLaps">""", """<div class="seg" id="sLaps" style="white-space:nowrap;letter-spacing:-.03em">"""),
 ("""el.innerHTML = order + resumeCardHTML() + hero + sortCard""",
  """const buy = buyCard(), exn2 = n < TOTAL && !buy ? examNote() : '';
  el.innerHTML = order + resumeCardHTML() + buy + hero + (exn2 ? `<div class="note" style="margin-bottom:12px">${exn2}</div>` : '') + sortCard"""),
 ("""  ov.innerHTML = `<div class="ovbar"><button class="x" data-a="x">×</button><div class="ttl">${esc(T.label)}　結果</div></div>""",
  """  const buy = T.type === 'day' || T.type === 'part' ? buyCard() : '';
  ov.innerHTML = `<div class="ovbar"><button class="x" data-a="x">×</button><div class="ttl">${esc(T.label)}　結果</div></div>"""),
 ("""に出ます。</div>
        <div class="wlist wrongs">""", """に出ます。</div>${buy ? '<div style="margin-top:14px">' + buy + '</div>' : ''}
        <div class="wlist wrongs">"""),
 ("""      : `<div class="note" style="text-align:center">全問正解！</div>`}""",
  """      : `<div class="note" style="text-align:center">全問正解！</div>${buy ? '<div style="margin-top:14px">' + buy + '</div>' : ''}`}"""),
 ("""${[1,2,3].map(l => `<div class="l">${l}周</div>`""", """${[1,2,3].filter(l => l <= gl).map(l => `<div class="l">${l}周</div>`"""),
 ("""…8周まで</div>`""", """${gl > 3 ? '…' + gl + '周まで' : gl + '周くり返す'}</div>`"""),
 ("""function guideSlides(){
""", """function guideSlides(){
  const gl = IDIOM ? Math.round(wordsProgress().total / Math.ceil((window.EIKEN_WORDS || []).length / perOf('w'))) : LAPS;   // 単語の周の数
  const gx = !IDIOM && S.cfg.lapsEx && S.cfg.lapsEx > today() ? S.cfg.lapsEx : '';
"""),
 ("""<script src="near.js?""", """<script src="../common/eiken-exam.js?v=1"></script>
<script src="near.js?"""),
 ("""../common/eiken-license.js?v=2""", """../common/eiken-license.js?v=3"""),
 ("""  const _set = renderSet; renderSet = function(){""", """  if(buyCard()) renderAll();   // 最初の表示はこのファイルより先なので、案内があるときだけ出しなおす
  const _set = renderSet; renderSet = function(){"""),
]
RX = [
 (r"t:'単語は[^']*で8周'", "t:`単語を${gl}周する`"),
 (r"これを<b>8周（[^）]*）</b>くり返します。'", "' + (gx ? `はじめは、<b>本番（${md(gx)}）に合わせて${gl}周</b>の予定です。周の数は「設定」で変えられます。` : `これを<b>${gl}周</b>くり返します。`)"),
 (r"で1周</b>（8周で\d+日）です。", "で1周</b>です。"),   # 3級と準1級だけにある文
]
for app in APPS:
    d = ROOT / app; f = d / 'index.html'; h = f.read_text()
    if 'function autoLaps(' in h: print(app, 'すでに入っています'); continue
    for a, b in R:
        if h.count(a) != 1: sys.exit(f'{app}: {h.count(a)}か所 → {a[:70]!r}')
        h = h.replace(a, b)
    for a, b in RX:
        h, k = re.subn(a, lambda m: b, h)
        if k != 1 and '8周で' not in a or k > 1: sys.exit(f'{app}: {k}か所 → {a!r}')
    v = int(re.search(r"const VER = (\d+);", h).group(1)); nv = v + 1
    h = h.replace(f"const VER = {v};", f"const VER = {nv};", 1)
    sw, k = re.subn(r"('[a-z0-9]+-v)(\d+)(')", lambda m: f"{m.group(1)}{nv}{m.group(3)}", (d / 'sw.js').read_text(), count=1); assert k == 1
    (d / 'sw.js').write_text(sw)
    (d / 'version.json').write_text('{ "v": %d, "note": "はじめての人の予定を本番の日に合わせる" }\n' % nv)
    f.write_text(h); print(app, f'v{v} → v{nv}')
