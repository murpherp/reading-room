// Data layer. Books are always cached in this browser (localStorage) so the
// app opens instantly and works offline. When Supabase is configured in
// config.js and you are signed in, every change is also saved to your
// account, and the latest copy is fetched whenever the app comes back into view.
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

const KEY = 'readingroom.v1';
const PENDING = 'readingroom.pending';
const blank = () => ({ books: {}, settings: { goal: 24, hearts: [], dismissed: [] } });
let state = blank();
const subs = new Set();

// ---------- sync bookkeeping ----------
let sb = null, user = null, status = 'local';
const statusSubs = new Set();
let pending = { up: [], del: [], settings: false };
try { pending = { ...pending, ...JSON.parse(localStorage.getItem(PENDING) || '{}') }; } catch { /* ignore */ }
const savePending = () => { try { localStorage.setItem(PENDING, JSON.stringify(pending)); } catch { /* ignore */ } };
const setStatus = s => { status = s; statusSubs.forEach(fn => fn(s)); };
export const onStatus = fn => { statusSubs.add(fn); fn(status); return () => statusSubs.delete(fn); };
export const syncEnabled = () => !!(SUPABASE_URL && SUPABASE_ANON_KEY);
export const currentUser = () => user;

function markUp(id) { if (!pending.up.includes(id)) pending.up.push(id); pending.del = pending.del.filter(x => x !== id); }
function markDel(id) { if (!pending.del.includes(id)) pending.del.push(id); pending.up = pending.up.filter(x => x !== id); }

// ---------- local ----------
export function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw);
      state = { ...blank(), ...s, settings: { ...blank().settings, ...(s.settings || {}) } };
    }
  } catch (e) { console.warn('Could not read saved books', e); }
  return state;
}

function persist(changed = true) {
  try { localStorage.setItem(KEY, JSON.stringify(state)); }
  catch (e) { console.error(e); window.dispatchEvent(new CustomEvent('rr-save-failed')); }
  if (changed) { savePending(); scheduleFlush(); }
  subs.forEach(fn => fn());
}

export const subscribe = fn => { subs.add(fn); return () => subs.delete(fn); };
export const all = () => Object.values(state.books);
export const get = id => state.books[id];
export const settings = () => state.settings;

export function put(book) { book.updated = Date.now(); state.books[book.id] = book; markUp(book.id); persist(); }
export function putMany(list) { list.forEach(b => { b.updated = Date.now(); state.books[b.id] = b; markUp(b.id); }); persist(); }
export function remove(id) { delete state.books[id]; markDel(id); persist(); }
export function setSettings(patch) { state.settings = { ...state.settings, ...patch }; pending.settings = true; persist(); }

// Replacing the whole library (undo, restore, clear) is turned into row changes.
function replaceWith(next) {
  const prev = state.books;
  state = { ...blank(), ...next, settings: { ...blank().settings, ...(next.settings || {}) } };
  for (const id of Object.keys(prev)) if (!state.books[id]) markDel(id);
  for (const [id, b] of Object.entries(state.books)) if (JSON.stringify(prev[id]) !== JSON.stringify(b)) markUp(id);
  pending.settings = true;
  persist();
}
export const snapshot = () => JSON.stringify(state);
export const restore = json => replaceWith(JSON.parse(json));
export const replaceAll = data => replaceWith(data);
export const wipe = () => replaceWith(blank());

export function isHearted(author) {
  return !!author && state.settings.hearts.includes(author.trim().toLowerCase());
}
export function toggleHeart(author) {
  const k = author.trim().toLowerCase();
  const h = new Set(state.settings.hearts);
  h.has(k) ? h.delete(k) : h.add(k);
  setSettings({ hearts: [...h] });
}

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

export function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function newBook(fields) {
  return {
    id: uid(), title: '', author: '', olKey: '', isbn: '', cover: '', coverChecked: false,
    pages: 0, year: 0, subjects: [], shelf: 'want', order: Date.now(), added: today(),
    started: '', finished: '', progress: 0, rating: 0, review: '', tags: [], format: '',
    quotes: [], reads: [],
    ...Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined)),
  };
}

// ---------- Supabase ----------
function loadScript(src) {
  return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = rej; document.head.append(s); });
}

// Starts sync if configured. Calls onAuth(user|null) whenever sign-in changes.
export async function initSync(onAuth) {
  if (!syncEnabled()) { onAuth(null); return; }
  try {
    await loadScript('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/dist/umd/supabase.min.js');
    sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: true, autoRefreshToken: true } });
  } catch { setStatus('offline'); onAuth(user); return; }
  const { data } = await sb.auth.getSession();
  await setUser(data.session?.user || null);
  onAuth(user);
  sb.auth.onAuthStateChange(async (event, session) => {
    if (event === 'PASSWORD_RECOVERY') window.dispatchEvent(new CustomEvent('rr-recovery'));
    const u = session?.user || null;
    if ((u && u.id) !== (user && user.id)) { await setUser(u); onAuth(user); }
  });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && user) pull(); });
  window.addEventListener('online', () => user && flush());
  setInterval(() => { if (user && (pending.up.length || pending.del.length || pending.settings)) flush(); }, 30000);
}

async function setUser(u) {
  user = u;
  if (!u) { setStatus('signed-out'); return; }
  // The first time this browser links to an account, upload what it already has.
  const linkKey = 'readingroom.linked';
  if (localStorage.getItem(linkKey) !== u.id) {
    Object.keys(state.books).forEach(markUp);
    pending.settings = pending.settings || Object.keys(state.books).length > 0;
    savePending();
    try { localStorage.setItem(linkKey, u.id); } catch { /* ignore */ }
  }
  await flush();
  await pull();
}

export async function pull() {
  if (!sb || !user) return;
  setStatus('syncing');
  try {
    const rows = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await sb.from('books').select('id,data').range(from, from + 999);
      if (error) throw error;
      rows.push(...data);
      if (data.length < 1000) break;
    }
    const { data: srow, error: se } = await sb.from('settings').select('data').maybeSingle();
    if (se) throw se;
    const books = {};
    for (const r of rows) books[r.id] = r.data;
    // Keep local changes that have not reached the server yet.
    for (const id of pending.up) if (state.books[id]) books[id] = state.books[id];
    for (const id of pending.del) delete books[id];
    state = { ...state, books, settings: pending.settings || !srow ? state.settings : { ...blank().settings, ...srow.data } };
    persist(false);
    setStatus(pending.up.length || pending.del.length ? 'pending' : 'saved');
  } catch (e) { console.warn('Sync pull failed', e); setStatus('offline'); }
}

let flushTimer, flushing = false;
function scheduleFlush() { if (!user) return; clearTimeout(flushTimer); setStatus('pending'); flushTimer = setTimeout(flush, 800); }

export async function flush() {
  if (!sb || !user || flushing) return;
  flushing = true;
  setStatus('syncing');
  try {
    const up = [...pending.up], del = [...pending.del], doSettings = pending.settings;
    const sent = Object.fromEntries(up.map(id => [id, state.books[id]?.updated || 0]));
    for (let i = 0; i < up.length; i += 200) {
      const rows = up.slice(i, i + 200).filter(id => state.books[id]).map(id => ({ user_id: user.id, id, data: state.books[id], updated_at: new Date().toISOString() }));
      if (rows.length) { const { error } = await sb.from('books').upsert(rows); if (error) throw error; }
    }
    for (let i = 0; i < del.length; i += 200) {
      const { error } = await sb.from('books').delete().in('id', del.slice(i, i + 200)); if (error) throw error;
    }
    if (doSettings) { const { error } = await sb.from('settings').upsert({ user_id: user.id, data: state.settings, updated_at: new Date().toISOString() }); if (error) throw error; }
    // A book edited again while uploading stays queued.
    pending.up = pending.up.filter(id => !up.includes(id) || (state.books[id]?.updated || 0) !== sent[id]);
    pending.del = pending.del.filter(id => !del.includes(id));
    if (doSettings) pending.settings = false;
    savePending();
    setStatus(pending.up.length || pending.del.length ? 'pending' : 'saved');
  } catch (e) { console.warn('Sync failed, will retry', e); setStatus('offline'); }
  finally { flushing = false; if (pending.up.length || pending.del.length) scheduleFlushLater(); }
}
function scheduleFlushLater() { clearTimeout(flushTimer); flushTimer = setTimeout(flush, 5000); }

export async function signIn(email, password) {
  const { error } = await sb.auth.signInWithPassword({ email, password });
  if (error) throw error;
}
export async function signUp(email, password) {
  const { data, error } = await sb.auth.signUp({ email, password, options: { emailRedirectTo: location.origin + location.pathname } });
  if (error) throw error;
  return !data.session; // true when an email confirmation is needed
}
export async function resetPassword(email) {
  const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
  if (error) throw error;
}
export async function updatePassword(password) {
  const { error } = await sb.auth.updateUser({ password });
  if (error) throw error;
}
export async function signOut() {
  await flush();
  await sb.auth.signOut();
  // Leave nothing of your library behind in this browser.
  state = blank(); pending = { up: [], del: [], settings: false };
  ['readingroom.v1', 'readingroom.pending', 'readingroom.linked', 'readingroom.recs'].forEach(k => { try { localStorage.removeItem(k); } catch { /* ignore */ } });
  subs.forEach(fn => fn());
}

// Asks Claude for recommendations through the Supabase function (the API key stays on the server).
export async function askClaude(prompt) {
  if (!sb || !user) throw new Error('Sign in to ask Claude from here.');
  const { data, error } = await sb.functions.invoke('recommend', { body: { prompt } });
  if (error) {
    let msg = '';
    try { msg = (await error.context.json()).error; } catch { /* not JSON */ }
    if (!msg && error.name === 'FunctionsFetchError') msg = "Couldn't reach the server. Check your connection.";
    if (!msg && error.context?.status === 404) msg = 'Ask Claude is not set up on the server yet.';
    throw new Error(msg || 'Something went wrong. Please try again.');
  }
  return data.text;
}
