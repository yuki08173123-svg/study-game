// 画面。計算は core.js、保存は store.js、通信は remote.js。
import * as C from './core.js';
import { createStore } from './store.js';
import { CATALOG, SUBJECTS, GRADES } from './catalog.js';
import * as R from './remote.js';

const $ = (q, el = document) => el.querySelector(q);
const view = $('#view');
const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const today = () => C.dayKey(new Date());
const hm = sec => { const m = Math.floor(sec / 60); return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; };
const clock = sec => { const h = Math.floor(sec / 3600), m = Math.floor(sec / 60) % 60, s = sec % 60, p = n => String(n).padStart(2, '0'); return h ? `${h}:${p(m)}:${p(s)}` : `${m}:${p(s)}`; };
const md = key => { const [, m, d] = key.split('-').map(Number); return `${m}月${d}日`; };
const options = (list, cur) => list.map(x => `<option${x === cur ? ' selected' : ''}>${esc(x)}</option>`).join('');

let remote = null, store = null, tick = null;
// 招待リンク（…/#code=xxxx）で開いた人には、コードを入れておく。# の後ろはサーバーに送られない
const invite = new URLSearchParams(location.hash.slice(1)).get('code') || '';
const NONAME = '名なし';                 // schema.sql の join_with_code が入れる名前と同じにする
const more = {};                       // 「先に進む」で足した数（本ごと・今日だけ）
let ui = { name: 'today' };            // いまの画面と、その画面だけの値
const S = () => store?.state;
const book = id => S().books.find(b => b.id === id);
const nowBooks = () => S().books.filter(b => b.status === 'now');

// ---- 部品 ----
function grid(b, { mark = [], pop = [] } = {}) {
  const cs = C.cells(b, S().items[b.id]);
  const has = (list, c) => list.some(n => n >= c.a && n <= c.b);
  const cols = cs.length <= 12 ? cs.length : cs.length <= 40 ? 10 : 14;
  return `<div class="grid wide" style="--cols:${cols}" role="img" aria-label="${b.total}のうち${C.masteredCount(S().items[b.id])}が極まった">${
    cs.map(c => `<i class="s${c.s}${has(mark, c) ? ' today' : ''}${has(pop, c) ? ' pop' : ''}"></i>`).join('')}</div>
  <div class="legend"><span>まだ</span>${Array.from({ length: C.MASTER + 1 }, (_, n) => n).map(n => `<i style="background:var(--s${n})"></i>`).join('')}<span>極まった</span>${
    mark.length ? '<span class="r"><i style="box-shadow:inset 0 0 0 1.5px var(--ink)"></i>今日やる所</span>' : ''}</div>
  ${cs.length < b.total ? `<p class="mute">1マスは${cs[0].b - cs[0].a + 1}${esc(b.unit)}分です。</p>` : ''}`;
}
const bookhead = b => `<div class="bookhead"><div><p class="mute">${esc(b.subject)}</p><h1>${esc(b.title)}</h1></div>
  <div class="count"><span class="num">${C.masteredCount(S().items[b.id])}</span><span class="mute"> / ${b.total}</span></div></div>`;
const mstBlock = () => {
  const d = today(), sec = C.secondsOn(S().sessions, d), max = C.mstFor(S().mst, d) * 60, left = max - sec;
  return `<section><h2>今日の勉強時間</h2><div class="mst"><span class="num">${hm(sec)}</span><span class="mute">MST（最大勉強時間）${hm(max)}</span></div>
  <div class="bar"><b style="width:${max ? Math.min(100, sec / max * 100) : 100}%"></b></div>
  <div class="between mute"><span>${left > 0 ? `あと${hm(left + 59)}` : 'MSTに届きました'}</span><span>過去最高 ${hm(C.bestDay(S().sessions))}</span></div>
  <button type="button" class="link" data-go="free">ほかの勉強の時間をはかる</button></section>`;
};

// ---- 画面 ----
const views = {
  login() {
    const up = ui.mode === 'up';
    return `<h1 class="lead">問題集を、極める。</h1><p class="mute" style="margin-bottom:28px">${up ? 'はじめての人は、招待コードが必要です。' : '登録したメールとパスワードを入れてください。'}</p>
    <form data-form="login">
      ${up ? field('code', '招待コード', '<input id="code" name="code" required autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" value="' + esc(invite) + '">') : ''}
      ${field('email', 'メールアドレス', '<input id="email" name="email" type="email" required autocomplete="email">')}
      ${field('pw', 'パスワード（8文字以上）', `<input id="pw" name="pw" type="password" required minlength="8" autocomplete="${up ? 'new' : 'current'}-password">`)}
      <p class="err" id="err" role="alert"></p><button class="cta" style="margin-top:4px"><span>${up ? '登録してはじめる' : 'ログイン'}</span></button></form>
    <button type="button" class="link" data-act="mode">${up ? 'もう登録している' : '招待コードを持っている（はじめての人）'}</button>`;
  },

  start() {
    const p = S().profile && S().profile.nick !== NONAME ? S().profile : {};
    return `<h1 class="lead">問題集を、極める。</h1><p class="mute" style="margin-bottom:28px">解いた問題を記録すると、次に解き直す日が自動で決まります。</p>
    <form data-form="start">
      ${field('nick', 'ニックネーム', `<input id="nick" name="nick" required maxlength="20" value="${esc(p.nick)}">`)}
      ${field('grade', '学年', `<select id="grade" name="grade">${options(GRADES, p.grade || '高1')}</select>`)}
      ${mstFields()}
      <button class="cta"><span>次へ</span><small>問題集をえらぶ</small></button></form>`;
  },

  today() {
    const d = today(), bs = nowBooks(), rv = S().reviews[d], last = rv || C.lastReviewBefore(S().reviews, d);
    const prom = last ? `<div class="promise"><span class="mute">${rv ? '明日やると決めたこと' : last.day === C.addDays(d, -1) ? '昨日の自分が決めたこと' : `${md(last.day)}の自分が決めたこと`}</span><b>${esc(last.next)}</b></div>` : '';
    const warn = store.saveError ? '<div class="note" role="alert">この端末に記録を保存できません。空き容量と、プライベートブラウズでないかを確かめてください。</div>' : '';
    if (!bs.length) return `${warn}${prom}<section><h1>いまやる問題集がありません</h1><p class="mute" style="margin-top:8px">教科ごとに1冊だけえらびます。</p><button type="button" class="cta" data-go="${S().books.length ? 'route' : 'add'}"><span>問題集をえらぶ</span></button></section>${mstBlock()}`;
    const b = bs.find(x => x.id === ui.book) || bs[0];
    const qs = new Map(bs.map(x => [x.id, C.queue(x, S().items[x.id], S().attempts, d, more[x.id])]));
    const q = qs.get(b.id), n = q.redo.length + q.fresh.length;
    const did = S().attempts.some(a => a.b === b.id && a.day === d);
    const tabs = bs.length > 1 ? `<div class="tabs">${bs.map(x => { const y = qs.get(x.id); return `<button type="button" data-act="book" data-id="${x.id}" aria-pressed="${x === b}">${esc(x.subject)} ${y.redo.length + y.fresh.length}</button>`; }).join('')}</div>` : '';
    const studied = C.secondsOn(S().sessions, d) > 0;
    const late = C.pace(b, S().items[b.id], d).late ? `<p class="mute" style="margin-top:14px">この期限だと、極まるまでの日数が足りません。<button type="button" class="link" data-act="edit" data-id="${b.id}">期限を直す</button></p>` : '';
    return `${warn}${prom}${tabs}<section>${bookhead(b)}${grid(b, { mark: [...q.redo, ...q.fresh] })}
      ${n ? `<button type="button" class="cta" data-act="work" data-id="${b.id}"><span>勉強をはじめる</span><small>解き直し${q.redo.length}・はじめて${q.fresh.length}</small></button>`
        : `<p style="margin-top:20px">${did ? 'この問題集の今日の分は終わりました。' : '今日やる問題はありません。'}</p>`}${late}
      ${C.startedCount(S().items[b.id]) + q.fresh.length < b.total ? `<button type="button" class="link" data-act="more" data-id="${b.id}">はじめての${esc(b.unit)}を5つ足す</button>` : ''}
      ${studied ? `<button type="button" class="${n || rv ? 'ghost' : 'cta'}" style="margin-top:${n ? 10 : 20}px" data-go="ten">${rv ? `今日の採点は${rv.score}点。直す` : '<span>今日の質を採点する</span>'}</button>` : ''}</section>${mstBlock()}`;
  },

  free() {
    return `<section><h1>ほかの勉強の時間をはかる</h1><p class="mute" style="margin:8px 0 22px">学校の宿題や授業の復習などの時間も、MSTに入ります。</p>
      <div class="pair">${SUBJECTS.map(x => `<button type="button" data-act="free" data-s="${x}">${x}</button>`).join('')}</div>
      <button type="button" class="quit" data-go="today">戻る</button></section>`;
  },

  work() {
    const t = S().timer, b = t.b && book(t.b);
    const list = (name, ns) => ns.length ? `<div><p class="mute">${name}（${ns.length}${esc(b.unit)}）</p><p class="ns">${C.formatRange(ns)}</p></div>` : '';
    return `<div class="${t.t0 ? '' : 'paused'}"><p class="mute">${b ? `${esc(b.title)}　${esc(b.unit)}` : esc(t.subject)}</p>
      <p class="num clock" id="clock">${clock(C.elapsed(t, Date.now()))}</p><p class="mute">${t.t0 ? (b ? '一気に解きます。丸つけはあとでまとめて。' : '勉強中') : '止めています'}</p>
      ${b ? `<div class="todo">${list('解き直し', t.redo)}${list('はじめて', t.fresh)}</div>` : '<div style="height:28px"></div>'}
      <div class="stack"><button type="button" class="cta" data-act="${b ? 'tomark' : 'endfree'}"><span>${b ? '解き終わった' : '終わる'}</span>${b ? '<small>丸つけへ</small>' : ''}</button>
      <button type="button" class="ghost" data-act="pause">${t.t0 ? '一時停止' : '再開する'}</button></div>
      <button type="button" class="quit" data-act="askquit">記録しないでやめる</button><div id="ask"></div></div>`;
  },

  mark() {
    const t = S().timer, b = t.b && book(t.b), ns = b ? [...t.redo, ...t.fresh] : [];
    const done = Object.keys(t.res || {}).length;
    return `<section><h1>${b ? '丸つけ' : '勉強時間の記録'}</h1>
      ${b ? `<div class="rule"><b>できた</b><span class="mute">すぐ解けて、なぜそうなるかも説明できた</span><b>まだ</b><span class="mute">迷った、時間がかかった、答えを見た</span></div>
      <ul class="marks">${ns.map(n => `<li><span class="num">${n}</span>${[['yes', 1, 'できた'], ['no', 0, 'まだ']].map(([c, v, l]) => `<button type="button" class="${c}" data-act="mark" data-n="${n}" data-v="${v}" aria-label="${n} ${l}" aria-pressed="${t.res && t.res[n] === Boolean(v)}">${l}</button>`).join('')}</li>`).join('')}</ul>
      <button type="button" class="link" data-act="rest">残りを全部「できた」にする</button>` : ''}
      <div class="field" style="margin-top:22px"><label for="min">勉強した時間</label><div class="inline"><input class="short" id="min" inputmode="numeric" value="${Math.round(C.elapsed(t, Date.now()) / 60)}"><span>分</span></div></div>
      <p class="err" id="err" role="alert"></p>
      <button type="button" class="cta" style="margin-top:4px" data-act="finish"><span>記録する</span><small id="cnt">${b ? `${done} / ${ns.length}` : ''}</small></button>
      ${b ? '<p class="mute" style="margin-top:12px">解かなかった問題は、えらばなければ残ります。</p>' : ''}
      <button type="button" class="quit" data-act="backwork">タイマーに戻る</button></section>`;
  },

  done() {
    const r = ui.r, b = book(r.b);
    return `<section><h1>${b.status === 'done' ? `${esc(b.title)}が極まりました` : r.gold.length ? `${r.gold.length}${esc(b.unit)}が極まりました` : '今日の分を記録しました'}</h1>
      <div class="result"><div><span class="num">${r.ok}</span><span class="mute">できた</span></div><div><span class="num">${r.ng.length}</span><span class="mute">まだ</span></div><div><span class="num">${hm(r.sec)}</span><span class="mute">勉強時間</span></div></div>
      ${bookhead(b)}${grid(b, { pop: r.up })}
      ${r.ng.length ? `<div class="note" style="margin:22px 0 0"><b>「まだ」の${C.formatRange(r.ng)}</b><br>解けなかった理由と、足りなかったことを自分の言葉で書いて、覚えてから終わります。明日もう一度出ます。</div>` : ''}
      <button type="button" class="cta" data-go="ten"><span>今日の質を採点する</span><small>10点満点</small></button>
      <button type="button" class="quit" data-go="today">まだ勉強を続ける</button></section>`;
  },

  ten() {
    const r = S().reviews[today()] || {};
    ui.pick ??= r.score || 0;
    return `<form data-form="ten"><section><h1>今日の勉強の質は何点？</h1><p class="mute" style="margin:8px 0 18px">自分の感覚で決めます。</p>
      <div class="ten">${Array.from({ length: 10 }, (_, i) => `<button type="button" data-act="pick" data-v="${i + 1}" aria-pressed="${ui.pick === i + 1}">${i + 1}</button>`).join('')}</div></section>
      <section><label for="why" id="whyl">${whyLabel(ui.pick)}</label><textarea id="why" name="why" maxlength="1000" placeholder="例：理由を言えない問題が2問あった">${esc(r.why)}</textarea></section>
      <section><label for="next">明日、1つだけ直すこと</label><textarea id="next" name="next" maxlength="300" placeholder="例：解いたあと、解き方を声に出す">${esc(r.next)}</textarea>
      <p class="err" id="err" role="alert"></p><button class="cta" style="margin-top:4px"><span>決めて終わる</span></button>
      <button type="button" class="quit" data-go="today">戻る</button></section></form>`;
  },

  route() {
    const subs = SUBJECTS.filter(x => S().books.some(b => b.subject === x)), ord = { done: 0, now: 1, next: 2 };
    return `<section><h1>いまは、教科ごとに1冊だけ</h1><p class="mute" style="margin-top:8px">極まったら次の1冊に進みます。</p></section>
      ${subs.map(x => `<section><h2>${x}</h2><ul class="route">${S().books.filter(b => b.subject === x).sort((a, b) => ord[a.status] - ord[b.status]).map(b => `<li class="${b.status}"><b>${esc(b.title)}</b>
        <div class="mute">${b.status === 'done' ? `${md(b.doneOn)}に極まりました` : `極まったのは${C.masteredCount(S().items[b.id])} / ${b.total}${esc(b.unit)}${b.dueOn ? `。期限は${md(b.dueOn)}` : ''}`}</div>
        ${b.status === 'next' ? `<button type="button" class="link" data-act="now" data-id="${b.id}">この本をいまやる</button>` : ''}<button type="button" class="link" data-act="edit" data-id="${b.id}">直す</button></li>`).join('')}</ul></section>`).join('')}
      <button type="button" class="${S().books.length ? 'ghost' : 'cta'}" style="margin-top:24px" data-go="add">問題集を足す</button>`;
  },

  add() {
    if (!ui.form) return `<section><h1>どの問題集を極める？</h1><p class="mute" style="margin:8px 0 18px">ない場合は、自分で入力できます。</p>
      <div class="stack">${CATALOG.map((c, i) => `<button type="button" class="ghost" style="text-align:left" data-act="cat" data-i="${i}"><b>${esc(c.title)}</b><br><span class="mute">${c.subject}・${c.total}${c.unit}</span></button>`).join('')}
      <button type="button" class="cta" data-act="cat" data-i="-1"><span>自分で入力する</span></button></div><button type="button" class="quit" data-go="route">戻る</button></section>`;
    return bookForm(ui.form, false);
  },
  edit() { return bookForm(book(ui.id), true); },

  log() {
    const d = today(), days = Array.from({ length: 7 }, (_, i) => C.addDays(d, i - 6)), secs = days.map(x => C.secondsOn(S().sessions, x));
    const max = C.mstFor(S().mst, d) * 60, top = Math.max(max, 3600, ...secs) * 1.1, revs = Object.entries(S().reviews).sort((a, b) => (a[0] < b[0] ? 1 : -1));
    const wk = S().attempts.filter(a => a.day >= days[0]), ok = wk.filter(a => a.ok).length;
    return `<section><h1>勉強の量と質</h1></section>
      <section><h2>この7日間の勉強時間</h2><div class="chart"><div class="max" style="bottom:${max / top * 140}px"></div>${days.map((x, i) => `<div class="col${i === 6 ? ' t' : ''}">${secs[i] ? `<b style="height:${secs[i] / top * 140}px">${hm(secs[i])}</b>` : '<span>0</span>'}</div>`).join('')}</div>
      <div class="days">${days.map(x => `<span>${'日月火水木金土'[C.weekday(x)]}</span>`).join('')}</div><p class="mute" style="margin-top:10px">点線は今日のMST（${hm(max)}）。7日間の合計は${hm(secs.reduce((a, b) => a + b, 0))}、過去最高は1日${hm(C.bestDay(S().sessions))}です。</p></section>
      <section><h2>この7日間に解いた問題</h2><p>${wk.length ? `${wk.length}問のうち、${ok}問が「できた」（${Math.round(ok / wk.length * 100)}%）` : 'まだありません。'}</p></section>
      <section><h2>10点満点の採点</h2>${revs.length ? `<ul class="log">${revs.slice(0, ui.all ? 999 : 7).map(([k, r]) => `<li><span class="num">${r.score}</span><div><span class="mute">${md(k)}</span><div>${esc(r.why) || '理由は書いていません'}</div><div class="mute">次の日に直すこと：${esc(r.next)}</div></div></li>`).join('')}</ul>${revs.length > 7 && !ui.all ? '<button type="button" class="link" data-act="all">全部見る</button>' : ''}` : '<p class="mute">勉強が終わったら、今日の質を採点します。</p>'}</section>`;
  },

  settings() {
    const p = S().profile;
    return `<form data-form="settings"><section><h1>設定</h1></section><section>
      ${field('nick', 'ニックネーム', `<input id="nick" name="nick" required maxlength="20" value="${esc(p.nick)}">`)}
      ${field('grade', '学年', `<select id="grade" name="grade">${options(GRADES, p.grade)}</select>`)}${mstFields()}
      <button class="cta"><span>変えた内容を保存する</span></button></section></form>
      <section><h2>記録</h2><p class="mute">${remote ? (store.pending ? `まだ送れていない記録が${store.pending}件あります。電波のある所で開くと送られます。` : '記録は保存されています。別の端末でも、ログインすると同じ記録が出ます。') : '記録は、この端末の中だけにあります。'}</p>
      <div class="stack" style="margin-top:14px"><button type="button" class="ghost" data-act="copy">記録を全部コピーする</button>
      ${remote ? '<button type="button" class="ghost" data-act="signout">ログアウト</button>' : ''}
      <button type="button" class="ghost danger" data-act="askwipe">${remote ? '退会して、記録を全部消す' : '記録を全部消す'}</button></div><p class="err" id="msg" role="status"></p><div id="ask"></div></section>`;
  },
};

function field(id, label, html) { return `<div class="field"><label for="${id}">${label}</label>${html}</div>`; }
function whyLabel(n) { return !n ? 'その点数にした理由' : n === 10 ? '10点にした理由' : `${n}点にした理由（足りなかった${10 - n}点は何？）`; }
function mstFields() {
  const f = (id, l, v) => field(id, l, `<div class="inline"><input class="short" id="${id}" name="${id}" inputmode="decimal" required value="${v / 60}"><span>時間</span></div>`);
  return f('wd', 'MST：平日に勉強できる最大の時間', S().mst.weekday) + f('hd', 'MST：土日に勉強できる最大の時間', S().mst.holiday) + '<p class="err" id="err" role="alert"></p>';
}
function readMst(f) {
  const n = k => Math.round(Number(String(f.get(k)).normalize('NFKC')) * 60), m = { weekday: n('wd'), holiday: n('hd') };
  return Object.values(m).every(x => x > 0 && x <= 1440) ? m : null;
}
function bookForm(b, editing) {
  const lock = editing ? ' disabled' : '';
  return `<form data-form="${editing ? 'edit' : 'add'}"><section><h1>${editing ? '問題集を直す' : 'この1冊を極める'}</h1></section><section>
    ${field('subject', '教科', `<select id="subject" name="subject"${lock}>${options(SUBJECTS, b.subject)}</select>`)}
    ${field('title', '問題集の名前', `<input id="title" name="title" required maxlength="60" value="${esc(b.title)}">`)}
    ${field('unit', '数え方（例題、問題、単語など）', `<input id="unit" name="unit" required maxlength="10" value="${esc(b.unit)}">`)}
    ${field('total', '全部でいくつ', `<input class="short" id="total" name="total" inputmode="numeric" required value="${b.total || ''}"${lock}>`)}
    ${field('dueOn', 'いつまでに極める', `<input id="dueOn" name="dueOn" type="date" min="${today()}" value="${b.dueOn || ''}">`)}
    <p class="mute" id="pace" style="margin-top:8px" aria-live="polite"></p>
    ${editing ? '' : field('mast', 'もう極まっている番号（なければ空のまま）', '<input id="mast" name="mast" placeholder="例：1-31、40" autocomplete="off">')}
    <p class="err" id="err" role="alert"></p><button class="cta" style="margin-top:4px"><span>${editing ? '保存する' : 'この問題集ではじめる'}</span></button>
    ${editing ? '<button type="button" class="quit" data-act="askdel">この問題集を消す</button><div id="ask"></div>' : ''}<button type="button" class="quit" data-go="route">戻る</button></section></form>`;
}
function paceHint() {
  const el = $('#pace'), f = $('form[data-form=add],form[data-form=edit]'); if (!el || !f) return;
  const total = num($('#total').value), dueOn = $('#dueOn').value, editing = ui.name === 'edit';
  const mast = editing ? null : C.parseRange($('#mast').value, total);
  if (!total) { el.textContent = ''; return; }
  const items = editing ? S().items[ui.id] : Object.fromEntries((mast || []).map(n => [n, { s: C.MASTER, d: '' }]));
  const p = C.pace({ total, dueOn }, items, today()), u = $('#unit').value;
  el.textContent = !dueOn ? `期限がないときは、1日${p.perDay}${u}ずつ新しく進めます。` : p.late ? `はじめて解いてから極まるまで、早くて${C.DAYS_TO_MASTER}日かかります。もう少し先の日にしてください。` : p.perDay ? `1日に新しく${p.perDay}${u}ずつ。これに解き直しが加わります。` : '';
}
const num = v => { const n = Number(String(v).normalize('NFKC')); return Number.isInteger(n) && n > 0 ? n : 0; };
const fail = t => { const e = $('#err'); if (e) e.textContent = t; };
const tell = t => { $('#msg').textContent = t; };  // 設定画面の「記録」の下に出す
const ask = (q, act, yes) => { $('#ask').innerHTML = `<div class="note" style="margin:14px 0 0"><p>${q}</p><div class="stack" style="margin-top:12px"><button type="button" class="ghost danger" data-act="${act}">${yes}</button><button type="button" class="ghost" data-act="noask">やめておく</button></div></div>`; $('#ask button').focus(); };

// ---- 画面の切りかえ ----
function show(name, extra = {}) {
  clearInterval(tick);
  ui = { name, book: ui.book, ...extra };
  if (store && name !== 'login') {
    if (!S().profile) ui.name = 'start';
    else if (S().timer && !['work', 'mark'].includes(name)) ui.name = 'work';
  }
  if (S()?.timer?.b && !book(S().timer.b)) { store.setTimer(null); ui.name = 'today'; }
  render(); window.scrollTo(0, 0);
}
function render() {
  const n = ui.name;
  view.innerHTML = views[n]();
  const main = ['today', 'route', 'log'].includes(n);
  $('#nav').hidden = !main; $('#setbtn').hidden = !main;
  document.querySelectorAll('#nav button').forEach(b => (b.dataset.go === n ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
  clearInterval(tick);
  if (n === 'work' && S().timer.t0) tick = setInterval(() => { const c = $('#clock'); if (c) c.textContent = clock(C.elapsed(S().timer, Date.now())); }, 500);
  if (n === 'add' || n === 'edit') paceHint();
}
// 同期で記録が変わったとき。入力の途中の画面は書きかえない
function changed() { if (['today', 'route', 'log'].includes(ui.name) && S().profile && !S().timer) render(); }

const acts = {
  book: b => { ui.book = b.id; render(); },
  work: b => { const x = book(b.id), q = C.queue(x, S().items[x.id], S().attempts, today(), more[x.id]); delete more[x.id]; store.setTimer({ b: x.id, subject: x.subject, t0: Date.now(), acc: 0, redo: q.redo, fresh: q.fresh, res: {} }); show('work', { book: x.id }); },
  more: b => { more[b.id] = (more[b.id] || 0) + 5; render(); },
  free: b => { store.setTimer({ b: '', subject: b.s, t0: Date.now(), acc: 0, redo: [], fresh: [], res: {} }); show('work'); },
  pause: () => { const t = S().timer, now = Date.now(); store.setTimer(t.t0 ? { ...t, acc: t.acc + now - t.t0, t0: 0 } : { ...t, t0: now }); render(); },
  tomark: () => { stop(); show('mark'); },
  endfree: () => { stop(); show('mark'); },
  backwork: () => { store.setTimer({ ...S().timer, t0: Date.now() }); show('work'); },
  askquit: () => ask('タイマーの時間は記録されません。やめますか？', 'quit', '記録しないでやめる'),
  quit: () => { store.setTimer(null); show('today'); },
  noask: () => { $('#ask').innerHTML = ''; },
  mark: b => {
    const t = S().timer, v = b.v === '1', res = { ...t.res };
    if (res[b.n] === v) delete res[b.n]; else res[b.n] = v;
    store.setTimer({ ...t, res }); paint();
  },
  rest: () => { const t = S().timer, res = { ...t.res }; for (const n of [...t.redo, ...t.fresh]) if (!(n in res)) res[n] = true; store.setTimer({ ...t, res }); paint(); },
  finish: () => {
    const t = S().timer, raw = $('#min').value.trim(), min = raw === '' || /^[0０]+$/.test(raw) ? 0 : num(raw), shown = Math.round(C.elapsed(t, Date.now()) / 60);
    if ((raw && !min && !/^[0０]+$/.test(raw)) || min > 1440) return fail('時間は、分の数字で入れてください。');
    const res = t.res || {}, ns = Object.keys(res).map(Number);
    if (t.b && !ns.length) return fail('解いた問題の「できた」か「まだ」をえらんでください。');
    const sec = min === shown ? Math.min(86400, C.elapsed(t, Date.now())) : min * 60;
    const gold = store.finishSession({ bookId: t.b, subject: t.subject, sec, day: today(), results: res });
    if (!t.b) return show('today');
    show('done', { r: { b: t.b, sec, gold, up: ns.filter(n => res[n]), ok: ns.filter(n => res[n]).length, ng: ns.filter(n => !res[n]) } });
  },
  pick: b => { ui.pick = Number(b.v); view.querySelectorAll('.ten button').forEach(x => x.setAttribute('aria-pressed', x.dataset.v === b.v)); $('#whyl').textContent = whyLabel(ui.pick); },
  now: b => { store.setNow(b.id); show('route'); },
  edit: b => show('edit', { id: b.id }),
  cat: b => { const c = CATALOG[b.i]; show('add', { form: c ? { ...c } : { subject: '英語', title: '', unit: '問題', total: '' } }); },
  askdel: () => ask('この問題集の進み具合が消えます。勉強時間の記録は残ります。', 'del', 'この問題集を消す'),
  del: () => { store.removeBook(ui.id); show('route'); },
  all: () => { ui.all = true; render(); },
  copy: async () => { try { await navigator.clipboard.writeText(store.exportJson()); tell('コピーしました。メモなどに貼りつけて残せます。'); } catch { tell('コピーできませんでした。'); } },
  mode: () => show('login', { mode: ui.mode === 'up' ? 'in' : 'up' }),
  signout: async () => { if (store.pending && !(await store.sync())) return tell('まだ送れていない記録があります。電波のある所でもう一度押してください。'); store.clear(); await remote.signOut(); store = null; show('login'); },
  askwipe: () => ask('勉強の記録が全部消えます。元には戻せません。', 'wipe', '全部消す'),
  wipe: async () => { if (remote) { try { await remote.deleteAccount(); } catch { return tell('消せませんでした。電波のある所でもう一度押してください。'); } } store.clear(); if (remote) { store = null; show('login'); } else show('start'); },
};
function stop() { const t = S().timer; store.setTimer({ ...t, acc: C.elapsed(t, Date.now()) * 1000, t0: 0 }); }
function paint() {
  const t = S().timer;
  view.querySelectorAll('.marks button').forEach(x => x.setAttribute('aria-pressed', t.res[x.dataset.n] === (x.dataset.v === '1')));
  $('#cnt').textContent = `${Object.keys(t.res).length} / ${t.redo.length + t.fresh.length}`; fail('');
}

const forms = {
  start(f) { const m = readMst(f); if (!m) return fail('時間は、0より大きく24までの数字で入れてください。'); store.setProfile({ nick: f.get('nick').trim() || NONAME, grade: f.get('grade') }, m); show(S().books.length ? 'today' : 'add'); },
  settings(f) { const m = readMst(f); if (!m) return fail('時間は、0より大きく24までの数字で入れてください。'); store.setProfile({ nick: f.get('nick').trim() || NONAME, grade: f.get('grade') }, m); show('today'); },
  ten(f) {
    const next = f.get('next').trim();
    if (!ui.pick) return fail('点数を1つえらんでください。');
    if (!next) { fail('明日直すことを1つ書いてください。'); $('#next').focus(); return; }
    store.setReview(today(), { score: ui.pick, why: f.get('why').trim(), next }); show('today');
  },
  add(f) {
    const total = num(f.get('total')); if (!total || total > 5000) return fail('全部の数は、1から5000までの数字で入れてください。');
    const mast = C.parseRange(f.get('mast'), total); if (!mast) return fail(`極まっている番号は「1-31、40」のように、${total}までの数字で書いてください。`);
    if (mast.length === total) return fail('全部極まっている問題集は、足さなくて大丈夫です。');
    const id = store.addBook({ subject: f.get('subject'), title: f.get('title').trim(), unit: f.get('unit').trim(), total, dueOn: f.get('dueOn') || '' }, mast);
    show(book(id).status === 'now' ? 'today' : 'route', { book: id });
  },
  edit(f) { store.updateBook(ui.id, { title: f.get('title').trim(), unit: f.get('unit').trim(), dueOn: f.get('dueOn') || '' }); show('route'); },
  async login(f) {
    const up = ui.mode === 'up', btn = $('form .cta'); btn.disabled = true; fail('');
    try {
      const email = f.get('email').trim(), pw = f.get('pw');
      if (!up) await remote.signIn(email, pw);
      else {
        // コードの間違いなどで、メールの登録だけ済んでいることがある。メールを打ち直したら、新しい方で登録し直す
        const again = remote.userId && remote.email.toLowerCase() === email.toLowerCase();
        if (remote.userId && !again) await remote.signOut();
        if (again) await remote.signIn(email, pw);
        else if (!(await remote.signUp(email, pw))) return fail('確認のメールを送りました。メールのリンクを押してから、もう一度開いてください。');
        await remote.join(f.get('code'), '', 'その他'); // 名前と学年は次の画面で聞く
      }
      if (!(await remote.hasProfile())) { ui.mode = 'up'; render(); return fail('招待コードの登録がまだです。コードを入れてください。'); }
      await open();
    } catch (e) {
      const m = String(e && e.message);
      fail(/bad_code/.test(m) ? '招待コードがちがうか、期限が切れています。' : /Invalid login/i.test(m) ? 'メールかパスワードがちがいます。' : /already registered/i.test(m) ? 'このメールはもう登録されています。ログインしてください。' : 'つながりませんでした。電波を確かめて、もう一度押してください。');
    } finally { btn.disabled = false; }
  },
};

document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.go) show(b.dataset.go); else if (b.dataset.act) acts[b.dataset.act](b.dataset);
});
document.addEventListener('submit', e => { e.preventDefault(); forms[e.target.dataset.form](new FormData(e.target)); });
document.addEventListener('input', () => { fail(''); if (ui.name === 'add' || ui.name === 'edit') paceHint(); });
// 日付が変わったあとに開き直したとき、今日の画面を新しくする
let seen = today();
document.addEventListener('visibilitychange', () => { if (document.hidden || !store) return; if (remote) store.sync(); if (seen !== today()) { seen = today(); changed(); } });
addEventListener('online', () => store && store.sync());

// 保存を禁止しているブラウザでは、さわっただけでエラーになる。開けなくなるより、保存できないと知らせて動かす
function safeStorage() {
  try { localStorage.getItem('x'); return localStorage; }
  catch { return { getItem: () => null, setItem() { throw new Error('no storage'); }, removeItem() {} }; }
}

async function open() {
  store = createStore({ storage: safeStorage(), key: `hira-study:${remote ? remote.userId : 'local'}`, remote, onChange: changed });
  if (remote && !S().profile) {
    await store.sync();
    // メールは登録したが、招待コードがまだの人
    if (!S().profile) { store = null; return show('login', { mode: 'up' }); }
  } else if (remote) store.sync();
  // 招待コードで入った直後は「名なし」。途中で閉じても、次に開いたとき続きから聞く
  show(S().profile?.nick === NONAME && !S().books.length ? 'start' : 'today');
}
if (R.configured) {
  try { remote = await R.connect(); if (remote.userId) await open(); else show('login', { mode: invite ? 'up' : 'in' }); }
  catch { view.innerHTML = '<p>つながりませんでした。電波を確かめて、開き直してください。</p>'; }
} else open();
