// Supabase との通信。config.js が空なら使わない。
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

export const configured = Boolean(SUPABASE_URL && SUPABASE_KEY);
const LIB = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.57.4/+esm';
const CONFLICT = { books: 'user_id,id', items: 'user_id,book_id,n', attempts: 'user_id,id', sessions: 'user_id,id', reviews: 'user_id,day' };
const PAGE = 1000;

export async function connect() {
  const { createClient } = await import(LIB);
  const sb = createClient(SUPABASE_URL, SUPABASE_KEY);
  const must = ({ data, error }) => { if (error) throw error; return data; };
  let userId = null, email = '';
  const set = u => { userId = u?.id || null; email = u?.email || ''; };
  set((await sb.auth.getSession()).data.session?.user);
  sb.auth.onAuthStateChange((_e, ses) => set(ses?.user));
  return {
    get userId() { return userId; },
    get email() { return email; },
    async signUp(email, password) { const d = must(await sb.auth.signUp({ email, password })); set(d.session?.user); return Boolean(d.session); },
    async signIn(email, password) { set(must(await sb.auth.signInWithPassword({ email, password })).user); },
    async signOut() { await sb.auth.signOut(); set(null); },
    async join(code, nick, grade) { must(await sb.rpc('join_with_code', { p_code: code, p_nick: nick, p_grade: grade })); },
    async hasProfile() { return must(await sb.from('profiles').select('user_id')).length > 0; },
    async deleteAccount() { must(await sb.rpc('delete_my_account')); await sb.auth.signOut(); set(null); },
    async push(table, rows) {
      // profiles は join_with_code が作る。生徒にできるのは自分の行の書きかえだけ
      if (table === 'profiles') return must(await sb.from(table).update(rows[0]).eq('user_id', userId));
      must(await sb.from(table).upsert(rows.map(r => ({ ...r, user_id: userId })), { onConflict: CONFLICT[table] }));
    },
    async pull(table, since) {
      const all = [];
      for (let from = 0; ; from += PAGE) {
        let q = sb.from(table).select('*').order('updated_at').range(from, from + PAGE - 1);
        for (const c of (CONFLICT[table] || 'user_id').split(',')) q = q.order(c);
        if (since) q = q.gte('updated_at', since);
        const rows = must(await q);
        all.push(...rows);
        if (rows.length < PAGE) return all;
      }
    },
  };
}
