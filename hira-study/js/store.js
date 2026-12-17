// 記録の保存と同期。画面はここの関数だけを使い、localStorage や通信を直接さわらない。
import { applyResult, MASTER } from './core.js';

export const emptyState = () => ({
  v: 1, profile: null, mst: { weekday: 180, holiday: 300 },
  books: [], items: {}, attempts: [], sessions: [], reviews: {}, timer: null,
  dirty: {}, since: {}, gone: {}, // gone = 消した本。あとから届いた記録で生き返らせないため
});
// randomUUID は古い iPhone や https でない所では使えないので、同じ形を自分で作る
export function uid(c = crypto) {
  if (c.randomUUID) return c.randomUUID();
  const b = c.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
  const h = [...b].map(x => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

// ---- サーバーの行との変換 ----
const MAP = {
  profiles: { key: () => 'me', row: s => s.profile && { nick: s.profile.nick, grade: s.profile.grade, mst_weekday: s.mst.weekday, mst_holiday: s.mst.holiday },
    put: (s, r) => { s.profile = { nick: r.nick, grade: r.grade }; s.mst = { weekday: r.mst_weekday, holiday: r.mst_holiday }; } },
  books: { key: r => r.id,
    row: (s, id) => { const b = s.books.find(x => x.id === id); return b ? { id, subject: b.subject, title: b.title, unit: b.unit, total: b.total, due_on: b.dueOn || null, status: b.status, done_on: b.doneOn || null, deleted: false } : { id, subject: '', title: '', unit: '', total: 1, due_on: null, status: 'next', done_on: null, deleted: true }; },
    put: (s, r) => {
      s.books = s.books.filter(b => b.id !== r.id);
      if (r.deleted) { s.gone[r.id] = 1; delete s.items[r.id]; return; }
      s.books.push({ id: r.id, subject: r.subject, title: r.title, unit: r.unit, total: r.total, dueOn: r.due_on || '', status: r.status, doneOn: r.done_on || '' });
    } },
  items: { key: r => `${r.book_id}|${r.n}`,
    row: (s, k) => { const [b, n] = k.split('|'); const i = s.items[b] && s.items[b][n]; return i && { book_id: b, n: Number(n), stage: i.s, due_on: i.d || null }; },
    put: (s, r) => { if (!s.gone[r.book_id]) (s.items[r.book_id] ||= {})[r.n] = { s: r.stage, d: r.due_on || '' }; } },
  attempts: { key: r => r.id,
    row: (s, id) => { const a = s.attempts.find(x => x.id === id); return a && { id, book_id: a.b, n: a.n, ok: a.ok, day: a.day }; },
    put: (s, r) => { if (!s.attempts.some(a => a.id === r.id)) s.attempts.push({ id: r.id, b: r.book_id, n: r.n, ok: r.ok, day: r.day }); } },
  sessions: { key: r => r.id,
    row: (s, id) => { const x = s.sessions.find(y => y.id === id); return x && { id, book_id: x.b || null, subject: x.subject, day: x.day, sec: x.sec }; },
    put: (s, r) => { if (!s.sessions.some(x => x.id === r.id)) s.sessions.push({ id: r.id, b: r.book_id || '', subject: r.subject, day: r.day, sec: r.sec }); } },
  reviews: { key: r => r.day,
    row: (s, d) => s.reviews[d] && { day: d, score: s.reviews[d].score, why: s.reviews[d].why, next_fix: s.reviews[d].next },
    put: (s, r) => { s.reviews[r.day] = { score: r.score, why: r.why, next: r.next_fix }; } },
};
export const TABLES = Object.keys(MAP);

export function createStore({ storage, key = 'hira-study:local', remote = null, onChange = () => {} }) {
  let s = emptyState();
  let saveError = false;
  try { const raw = storage.getItem(key); if (raw) s = { ...s, ...JSON.parse(raw) }; } catch { /* 読めなければ空から始める */ }

  const persist = () => { try { storage.setItem(key, JSON.stringify(s)); saveError = false; } catch { saveError = true; } };
  const mark = (table, k) => { if (remote) s.dirty[`${table}:${k}`] = (s.dirty[`${table}:${k}`] || 0) + 1; };
  let syncing = null;
  const commit = () => { persist(); onChange(); if (remote) api.sync(); };

  const api = {
    get state() { return s; },
    get saveError() { return saveError; },
    get pending() { return Object.keys(s.dirty).length; },

    setProfile(p, mst) { s.profile = p; if (mst) s.mst = mst; mark('profiles', 'me'); commit(); },
    addBook(b, masteredNs = []) {
      const id = uid();
      const active = s.books.some(x => x.subject === b.subject && x.status === 'now');
      s.books.push({ doneOn: '', dueOn: '', ...b, id, status: active ? 'next' : 'now' });
      mark('books', id);
      for (const n of masteredNs) { (s.items[id] ||= {})[n] = { s: MASTER, d: '' }; mark('items', `${id}|${n}`); }
      commit(); return id;
    },
    updateBook(id, patch) { Object.assign(s.books.find(b => b.id === id), patch); mark('books', id); commit(); },
    // 「いまやる」は教科ごとに1冊。ほかの本は「次にやる」へ戻す。
    setNow(id) {
      const b = s.books.find(x => x.id === id);
      for (const o of s.books) if (o.subject === b.subject && o.status === 'now' && o.id !== id) { o.status = 'next'; mark('books', o.id); }
      b.status = 'now'; b.doneOn = ''; mark('books', id); commit();
    },
    removeBook(id) { s.gone[id] = 1; s.books = s.books.filter(b => b.id !== id); delete s.items[id]; for (const k in s.dirty) if (k.startsWith(`items:${id}|`)) delete s.dirty[k]; mark('books', id); commit(); },

    setTimer(t) { s.timer = t; persist(); },
    // results = { 番号: true/false }。戻り値 = 今回あたらしく極まった番号
    finishSession({ bookId, subject, sec, day, results = {} }) {
      const gold = [];
      const items = bookId ? (s.items[bookId] ||= {}) : {};
      for (const [n, ok] of Object.entries(results)) {
        items[n] = applyResult(items[n], ok, day);
        if (items[n].s === 4) gold.push(Number(n));
        const id = uid();
        s.attempts.push({ id, b: bookId, n: Number(n), ok, day });
        mark('items', `${bookId}|${n}`); mark('attempts', id);
      }
      if (sec > 0) { const id = uid(); s.sessions.push({ id, b: bookId || '', subject, day, sec }); mark('sessions', id); }
      const b = s.books.find(x => x.id === bookId);
      if (b && Object.keys(items).length === b.total && Object.values(items).every(i => i.s === 4)) { b.status = 'done'; b.doneOn = day; mark('books', b.id); }
      s.timer = null; commit(); return gold;
    },
    setReview(day, r) { s.reviews[day] = r; mark('reviews', day); commit(); },
    exportJson() { const { dirty, since, gone, ...rest } = s; return JSON.stringify(rest, null, 2); },
    clear() { s = emptyState(); try { storage.removeItem(key); } catch { /* 消す物がない */ } onChange(); },

    // 送る → 受け取る。失敗しても記録は端末に残り、次の機会にまた送る。
    sync() {
      if (!remote) return Promise.resolve(false);
      if (syncing) return syncing;
      syncing = (async () => {
        try {
          for (const t of TABLES) {
            const ks = Object.keys(s.dirty).filter(k => k.startsWith(t + ':'));
            for (let i = 0; i < ks.length; i += 500) {
              const part = ks.slice(i, i + 500), seen = part.map(k => s.dirty[k]);
              const rows = part.map(k => MAP[t].row(s, k.slice(t.length + 1))).filter(Boolean);
              if (rows.length) await remote.push(t, rows);
              part.forEach((k, j) => { if (s.dirty[k] === seen[j]) delete s.dirty[k]; });
            }
          }
          for (const t of TABLES) {
            const rows = await remote.pull(t, s.since[t] || null);
            for (const r of rows) {
              if (!s.dirty[`${t}:${MAP[t].key(r)}`]) MAP[t].put(s, r);
              if (r.updated_at > (s.since[t] || '')) s.since[t] = r.updated_at;
            }
          }
          persist(); onChange(); return true;
        } catch (e) { persist(); console.warn('同期できませんでした', e && e.message); return false; }
        finally { syncing = null; }
      })();
      return syncing;
    },
  };
  return api;
}
