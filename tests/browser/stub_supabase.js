// Minimal in-browser stand-in for supabase-js v2, for testing only.
(function () {
  // kept in localStorage so a reload behaves like the real service (stays signed in, data kept)
  const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const db = load('__stubDb', { sessions: [], profiles: [] });
  const users = { 'p1@example.com': { id: 'user-1', email: 'p1@example.com', password: 'secret123' },
                  'p2@example.com': { id: 'user-2', email: 'p2@example.com', password: 'secret456' } };
  let session = load('__stubSession', null); const listeners = [];
  const persist = () => { localStorage.setItem('__stubDb', JSON.stringify(db)); localStorage.setItem('__stubSession', JSON.stringify(session)); };
  const emit = (ev) => { persist(); listeners.forEach((fn) => fn(ev, session)); };
  function query(table) {
    const state = { filters: [] };
    const api = {
      select() { return api; },
      order() { return Promise.resolve({ data: db[table].filter((r) => session && r.user_id === session.user.id), error: null }); },
      eq(col, val) { state.filters.push([col, val]); return api; },
      maybeSingle() { const r = db[table].find((x) => state.filters.every(([c, v]) => x[c] === v)); return Promise.resolve({ data: r ?? null, error: null }); },
      upsert(rows, opts) {
        const list = Array.isArray(rows) ? rows : [rows];
        for (const r of list) {
          if (!session || r.user_id !== session.user.id) return Promise.resolve({ error: { message: 'row-level security' } });
          const keys = opts.onConflict.split(',');
          const i = db[table].findIndex((x) => keys.every((k) => x[k] === r[k]));
          if (i < 0) db[table].push({ ...r }); else if (!opts.ignoreDuplicates) db[table][i] = { ...r };
        }
        persist();
        return Promise.resolve({ error: null });
      },
    };
    return api;
  }
  window.__stubDb = db;
  window.supabase = {
    createClient() {
      return {
        auth: {
          async getSession() { return { data: { session } }; },
          onAuthStateChange(fn) { listeners.push(fn); return { data: { subscription: { unsubscribe() {} } } }; },
          async signInWithPassword({ email, password }) {
            const u = users[email];
            if (!u || u.password !== password) return { data: {}, error: { message: 'Invalid login credentials' } };
            session = { user: { id: u.id, email: u.email } }; emit('SIGNED_IN'); return { data: { session }, error: null };
          },
          async signUp({ email, password }) { users[email] = { id: 'user-' + Object.keys(users).length + 1, email, password }; return { data: { session: null }, error: null }; },
          async signOut() { session = null; emit('SIGNED_OUT'); return { error: null }; },
        },
        from: query,
      };
    },
  };
})();
