// 計算だけを置く場所。画面・保存・通信のことは書かない（tests/core.test.js で確かめる）。

// 解き直しの間隔（日）。2026-12-17 ヒラさんが決定。変えるときは docs/METHODS.md も直す。
// できた → 段階が1つ上がり、次は GAPS[段階-1] 日後（1日→3日→7日→14日→30日）。
// はじめての回も「できた」1回に数え、30日後の解き直しも「できた」なら「極まった」。
// まだ → 段階0に戻り、MISS_GAP 日後（翌日）。
export const GAPS = [1, 3, 7, 14, 30];
export const MISS_GAP = 1;
export const MASTER = GAPS.length + 1;
// はじめての問題が全部「できた」だったとき、極まるまでにかかる日数（1+3+7+14+30）
export const DAYS_TO_MASTER = GAPS.reduce((a, b) => a + b, 0);

const pad = n => String(n).padStart(2, '0');
export const dayKey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const utc = key => { const [y, m, d] = key.split('-').map(Number); return Date.UTC(y, m - 1, d); };
export const addDays = (key, n) => new Date(utc(key) + n * 864e5).toISOString().slice(0, 10);
export const diffDays = (from, to) => Math.round((utc(to) - utc(from)) / 864e5);
export const weekday = key => new Date(utc(key)).getUTCDay();

// item = { s: 段階 0〜MASTER, d: 次に解く日（極まったら ''） }
export function applyResult(item, ok, today) {
  if (!ok) return { s: 0, d: addDays(today, MISS_GAP) };
  const s = Math.min(MASTER, (item ? item.s : 0) + 1);
  return s >= MASTER ? { s, d: '' } : { s, d: addDays(today, GAPS[s - 1]) };
}

export const masteredCount = items => Object.values(items || {}).filter(i => i.s >= MASTER).length;
export const startedCount = items => Object.keys(items || {}).length;

// 期限までに極まるように、1日に新しく始める問題の数。
// late = 今日ぜんぶ始めても、期限に間に合わない。
export function pace(book, items, today, startedToday = 0) {
  const left = book.total - startedCount(items) + startedToday;
  if (left <= 0) return { perDay: 0, late: false };
  if (!book.dueOn) return { perDay: Math.min(left, 10), late: false };
  const days = diffDays(today, book.dueOn) - DAYS_TO_MASTER + 1;
  return { perDay: Math.ceil(left / Math.max(1, days)), late: days < 1 };
}

// 今日やる問題。解き直し（古い順）と、はじめての問題（番号順）に分けて返す。
// extra = 生徒が「先に進む」で自分から足した数。
export function queue(book, items, attempts, today, extra = 0) {
  items = items || {};
  const redo = Object.entries(items)
    .filter(([, i]) => i.s < MASTER && i.d && i.d <= today)
    .sort((a, b) => (a[1].d < b[1].d ? -1 : a[1].d > b[1].d ? 1 : a[0] - b[0]))
    .map(([n]) => Number(n));
  const firstDay = {};
  for (const a of attempts) if (a.b === book.id && !(firstDay[a.n] <= a.day)) firstDay[a.n] = a.day;
  const startedToday = Object.values(firstDay).filter(d => d === today).length;
  const room = Math.max(0, pace(book, items, today, startedToday).perDay - startedToday) + extra;
  const fresh = [];
  for (let n = 1; n <= book.total && fresh.length < room; n++) if (!items[n]) fresh.push(n);
  return { redo, fresh };
}

// 「1-31, 40」のような書き方を番号の一覧にする。読めない部分があれば null。
export function parseRange(text, total) {
  const t = String(text || '').normalize('NFKC').replace(/[〜~ー−–—]/g, '-').replace(/[、，\s]+/g, ',').replace(/^,|,$/g, '');
  if (!t) return [];
  const set = new Set();
  for (const part of t.split(',')) {
    const m = part.match(/^(\d+)(?:-(\d+))?$/);
    if (!m) return null;
    const a = Number(m[1]), b = Number(m[2] || m[1]);
    if (a < 1 || b < a || b > total) return null;
    for (let n = a; n <= b; n++) set.add(n);
  }
  return [...set].sort((x, y) => x - y);
}

// [1,2,3,7] → "1〜3、7"
export function formatRange(ns) {
  const out = [];
  const s = [...ns].sort((a, b) => a - b);
  for (let i = 0; i < s.length; i++) {
    let j = i;
    while (s[j + 1] === s[j] + 1) j++;
    out.push(j > i ? `${s[i]}〜${s[j]}` : `${s[i]}`);
    i = j;
  }
  return out.join('、');
}

// マス目。問題が多い本は、何問かを1マスにまとめる（いちばん低い段階に合わせる）。
export function cells(book, items, max = 196) {
  const size = Math.ceil(book.total / max);
  const out = [];
  for (let a = 1; a <= book.total; a += size) {
    const b = Math.min(book.total, a + size - 1);
    let s = MASTER;
    for (let n = a; n <= b; n++) s = Math.min(s, items && items[n] ? items[n].s : 0);
    out.push({ a, b, s });
  }
  return out;
}

export const secondsOn = (sessions, day) => sessions.reduce((t, s) => t + (s.day === day ? s.sec : 0), 0);
export function bestDay(sessions) {
  const by = {};
  for (const s of sessions) by[s.day] = (by[s.day] || 0) + s.sec;
  return Math.max(0, ...Object.values(by));
}
export const mstFor = (mst, day) => ([0, 6].includes(weekday(day)) ? mst.holiday : mst.weekday);
export const elapsed = (timer, now) => Math.max(0, Math.floor((timer.acc + (timer.t0 ? now - timer.t0 : 0)) / 1000));
export function lastReviewBefore(reviews, day) {
  const k = Object.keys(reviews).filter(d => d < day).sort().pop();
  return k ? { day: k, ...reviews[k] } : null;
}
