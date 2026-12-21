/* StatLab FC cloud: free Supabase accounts + server-saved takes. Exposes window.Cloud.
   Accounts are anonymous (no email): the device gets a real account, the person claims a handle once.
   Locked takes are insert-only on the server (see supabase/setup.sql), stamped with the server's clock. */
(() => {
'use strict';
const cfg = window.STATLAB_CLOUD || {};
const on = !!(cfg.url && cfg.key);
let sb = null, booting = null, myHandle = null;

function loadLib() {
  if (window.supabase) return Promise.resolve();
  return new Promise((ok, no) => {
    const s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.js';
    s.onload = ok; s.onerror = () => no(new Error('cloud library did not load'));
    document.head.append(s);
  });
}
// Client only: does not create an account. Reading takes never needs one.
function client() {
  if (!on) return Promise.reject(new Error('cloud off'));
  return booting ||= loadLib().then(() => { sb = window.supabase.createClient(cfg.url, cfg.key, { auth: { persistSession: true, autoRefreshToken: true } }); return sb; })
    .catch(e => { booting = null; throw e; });
}
// Account: signs this device in anonymously the first time someone locks in.
async function account() {
  await client();
  let { data: { session } } = await sb.auth.getSession();
  if (!session) {
    const { data, error } = await sb.auth.signInAnonymously();
    if (error) throw error;
    session = data.session;
  }
  return session.user;
}
async function handle() {
  if (myHandle) return myHandle;
  const u = await account();
  const { data, error } = await sb.from('profiles').select('handle').eq('id', u.id).maybeSingle();
  if (error) throw error;
  return myHandle = data ? data.handle : null;
}
// Returns 'ok', 'taken' or throws.
async function claim(h) {
  await account();
  const { error } = await sb.from('profiles').insert({ handle: h });
  if (error) { if (error.code === '23505') return 'taken'; throw error; }
  myHandle = h; return 'ok';
}
const toReceipt = row => ({ ...row.receipt, by: row.handle, at: row.created_at, sid: row.id, uid: row.user_id, ...(row.counter_of ? { counterOf: row.counter_of } : {}) });
async function save(rc) {
  await account();
  const { by, at, sid, uid, counterOf, ...receipt } = rc;
  const { data, error } = await sb.from('takes').insert({ receipt, ...(counterOf ? { counter_of: counterOf } : {}) }).select().single();
  if (error) throw error;
  return toReceipt(data);
}
async function get(sid) {
  await client();
  const { data, error } = await sb.from('takes').select().eq('id', sid).maybeSingle();
  if (error) throw error;
  return data ? toReceipt(data) : null;
}
async function mine() {
  await client();
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return [];
  const { data, error } = await sb.from('takes').select().eq('user_id', session.user.id).order('created_at', { ascending: false }).limit(50);
  if (error) throw error;
  return data.map(toReceipt);
}
// Rivals that countered this take, oldest first.
async function counters(sid) {
  await client();
  const { data, error } = await sb.from('takes').select().eq('counter_of', sid).order('created_at').limit(20);
  if (error) throw error;
  return data.map(toReceipt);
}
// This browser's account id, or null. Never creates an account.
async function me() {
  await client();
  const { data: { session } } = await sb.auth.getSession();
  return session ? session.user.id : null;
}
window.Cloud = { on, handle, claim, save, get, mine, counters, me };
})();
