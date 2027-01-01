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
// Newest takes first. Archived ones are left out of public lists (they still count and their links still work).
async function archivedAmong(ids) {
  if (!ids.length) return new Set();
  const { data, error } = await sb.from('take_archives').select('take_id').in('take_id', ids);
  if (error) return new Set();
  return new Set(data.map(r => r.take_id));
}
async function recent(n = 40) {
  await client();
  const { data, error } = await sb.from('takes').select().order('created_at', { ascending: false }).limit(n);
  if (error) throw error;
  const gone = await archivedAmong(data.map(r => r.id));
  return data.filter(r => !gone.has(r.id)).map(toReceipt);
}
// Newest counters, each with the take it answers: [[original, counter], ...]
async function duels(n = 20) {
  await client();
  const { data, error } = await sb.from('takes').select().not('counter_of', 'is', null).order('created_at', { ascending: false }).limit(n);
  if (error) throw error;
  if (!data.length) return [];
  const { data: ps, error: e2 } = await sb.from('takes').select().in('id', [...new Set(data.map(r => r.counter_of))]);
  if (e2) throw e2;
  const by = new Map(ps.map(r => [r.id, toReceipt(r)]));
  return data.map(r => [by.get(r.counter_of), toReceipt(r)]).filter(x => x[0]);
}
// Takes that compare this player or have him in their Top 5.
async function about(id, name) {
  await client();
  const [a, b] = await Promise.all([
    sb.from('takes').select().contains('receipt', { cmp: [id] }).order('created_at', { ascending: false }).limit(40),
    sb.from('takes').select().contains('receipt', { top: [[name]] }).order('created_at', { ascending: false }).limit(40)]);
  if (a.error) throw a.error; if (b.error) throw b.error;
  const seen = new Map(); [...a.data, ...b.data].forEach(r => seen.set(r.id, r));
  const rows = [...seen.values()].sort((x, y) => y.created_at.localeCompare(x.created_at));
  const gone = await archivedAmong(rows.map(r => r.id));
  return rows.filter(r => !gone.has(r.id)).map(toReceipt);
}
// Archive, Undo and share marks (rules are enforced by the database, see supabase/home.sql).
async function archivedIds() {
  await client();
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return new Set();
  const { data, error } = await sb.from('take_archives').select('take_id').eq('user_id', session.user.id);
  if (error) throw error;
  return new Set(data.map(r => r.take_id));
}
async function isArchived(sid) { await client(); return (await archivedAmong([sid])).has(sid); }
async function archive(sid) { await account(); const { error } = await sb.from('take_archives').insert({ take_id: sid }); if (error && error.code !== '23505') throw error; }
async function unarchive(sid) { await account(); const { error } = await sb.from('take_archives').delete().eq('take_id', sid); if (error) throw error; }
async function undo(sid) { await account(); const { error } = await sb.rpc('undo_take', { tid: sid }); if (error) throw error; }
async function markShared(sid) { await account(); const { error } = await sb.from('take_shares').insert({ take_id: sid }); if (error && error.code !== '23505') throw error; }
async function isShared(sid) {
  await client();
  const { data, error } = await sb.from('take_shares').select('take_id').eq('take_id', sid).maybeSingle();
  if (error) return false;
  return !!data;
}
// ---------- Metrics (see supabase/publish.sql): published metrics are insert-only, stamped by the server ----------
const toMetric = r => ({ id:r.id, sid:r.id, by:r.handle, uid:r.user_id, name:r.name, claim:r.claim, formula:r.formula, pos:r.pos, target:r.target, thr:r.thr,
  season:r.season, version:1, forkId:r.fork_of || null, forkHouse:r.fork_house || null, at:r.created_at, published:{ gw:r.data_gw, at:r.created_at, date:nextDay(r.created_at), shown:r.created_at.slice(0, 10) } });
// A snapshot only counts if it arrived on a later calendar day than the publish, so same-day data never counts (SPEC 5, HINDSIGHT).
function nextDay(iso) { const d = new Date(iso.slice(0, 10) + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); }
async function publishMetric(m) {
  await account();
  const { data, error } = await sb.from('metrics').insert({ name:m.name, claim:m.claim, formula:m.formula, pos:[...m.pos].sort(), target:m.target, thr:m.thr || 450,
    season:m.season, data_gw:m.gw, ...(m.forkId ? { fork_of:m.forkId } : {}), ...(m.forkHouse ? { fork_house:m.forkHouse } : {}) }).select().single();
  if (error) throw error;
  return toMetric(data);
}
async function getMetric(id) {
  await client();
  const { data, error } = await sb.from('metrics').select().eq('id', id).maybeSingle();
  if (error) throw error;
  return data ? toMetric(data) : null;
}
async function recentMetrics(n = 60) {
  await client();
  const { data, error } = await sb.from('metrics').select().order('created_at', { ascending:false }).limit(n);
  if (error) throw error;
  return data.map(toMetric);
}
async function metricsBy(handle) {
  await client();
  const { data, error } = await sb.from('metrics').select().ilike('handle', handle.replace(/[%_\\]/g, '\\$&')).order('created_at', { ascending:false }).limit(60);
  if (error) throw error;
  return data.map(toMetric);
}
async function forksOf(id) {
  await client();
  const { data, error } = await sb.from('metrics').select().eq('fork_of', id).order('created_at').limit(30);
  if (error) throw error;
  return data.map(toMetric);
}
// Adoption counts as { metricId: n }, plus whether this browser's account has adopted each of the ids asked about.
async function adoptions() {
  await client();
  const { data, error } = await sb.from('metric_adoptions').select();
  if (error) throw error;
  return Object.fromEntries(data.map(r => [r.metric_id, r.n]));
}
async function adoptedByMe() {
  await client();
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return new Set();
  const { data, error } = await sb.from('metric_adopts').select('metric_id').eq('user_id', session.user.id);
  if (error) throw error;
  return new Set(data.map(r => r.metric_id));
}
async function adopt(id) { await account(); const { error } = await sb.from('metric_adopts').insert({ metric_id:id }); if (error && error.code !== '23505') throw error; }
async function unadopt(id) { await account(); const { error } = await sb.from('metric_adopts').delete().eq('metric_id', id); if (error) throw error; }
// ---------- Guess First votes (see supabase/hunches.sql): one per account per hunch, first guess counts, only totals are readable ----------
async function vote(hunch, guess) { await account(); const { error } = await sb.from('hunch_votes').insert({ hunch, guess }); if (error && error.code !== '23505') throw error; }
async function hunchCounts() {
  await client();
  const { data, error } = await sb.rpc('hunch_counts');
  if (error) throw error;
  return Object.fromEntries(data.map(r => [r.hunch, { yes:r.yes, n:r.n }]));
}
window.Cloud = { vote, hunchCounts, publishMetric, getMetric, recentMetrics, metricsBy, forksOf, adoptions, adoptedByMe, adopt, unadopt, nextDay, on, handle, claim, save, get, mine, counters, me, recent, duels, about, archivedIds, isArchived, archive, unarchive, undo, markShared, isShared };
})();
