/* StatLab FC · Prove It grading (SPEC §5). Oracle + Scout, vs a plain G+A per 90 baseline.
   Pure functions over weekly snapshots ({gw, updated, backfilled?, cols, rows}). Works in browser (window.Grade) and node. */
(function (root) {
'use strict';
const WINDOW_DEFAULT = 4, MIN_WEEKS = 3, MIN_PLAYERS = 8, MIN_WINDOW_MIN = 90, HIDDEN_RANK = 30, TOP_N = 10;
const OUTCOMES = {
  gc90:   { label:'Goal contributions per 90', f: w => per90(w, w.goals_scored + w.assists, 'min') },
  xgxa90: { label:'xG + xA per 90', f: w => per90(w, w.expected_goals + w.expected_assists, 'min') },
  minutes:{ label:'Minutes played', f: w => w.min, noMin:true },
  cs90:   { label:'Clean sheets per 90', f: w => per90(w, w.clean_sheets, 'min'), posOnly:[1,2] },
};
// Plain baseline for each outcome: the simple list anyone would make with no formula.
const BASELINES = {
  gc90:   { label:'Plain G+A',   f: p => per90(p, p.goals_scored + p.assists) },
  xgxa90: { label:'Plain xG+xA', f: p => per90(p, p.expected_goals + p.expected_assists) },
  minutes:{ label:'Plain minutes', f: p => p.min },
  cs90:   { label:'Plain clean sheets', f: p => per90(p, p.clean_sheets) },
};
const DEFENSIVE = ['tackles','recoveries','clearances_blocks_interceptions','defensive_contribution','saves','clean_sheets'];
/* Suggest the outcome that fits a formula: mostly defensive dials -> clean sheets, else goal contributions. */
function suggestOutcome(w) {
  let d = 0, t = 0; for (const [k, v] of Object.entries(w)) { t += v; if (DEFENSIVE.includes(k)) d += v; }
  return t && d / t > .5 ? 'cs90' : 'gc90';
}
function per90(w, x) { return w.min > 0 ? x / w.min * 90 : 0; }
function toPlayers(snap) { // rows -> {id,pos,team,min,<stat>...}
  return snap.rows.map(r => { const o = {}; snap.cols.forEach((c, i) => o[c] = r[i]); return o; });
}
function byId(snap) { const m = new Map(); for (const p of toPlayers(snap)) m.set(p.id, p); return m; }
const median = a => { const s = [...a].sort((x, y) => x - y), n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : 0; };
// Same scoring as app.js, but scales come from the lock-in snapshot so a grade is reproducible.
function makeScorer(dials, snap, thr) {
  const ps = toPlayers(snap), scale = {};
  const q95 = a => { a.sort((x, y) => x - y); return a.length ? a[Math.min(a.length - 1, Math.floor(a.length * .95))] : 1; };
  for (const d of dials) {
    const pool = ps.filter(p => p.min >= thr && (d.k === 'saves' ? p.pos === 1 : d.k === 'clean_sheets' ? true : p.pos !== 1));
    scale[d.k] = Math.max(q95(pool.map(p => per90(p, p[d.k]))), 1e-6);
  }
  return (p, w) => { let n = 0, den = 0; for (const d of dials) { const x = w[d.k] || 0; if (x > 0) { n += x * Math.min(1.5, per90(p, p[d.k]) / scale[d.k]); den += x; } } return den ? 10 * n / den : 0; };
}
const rank = (arr, key) => arr.map(p => [p, key(p)]).sort((a, b) => b[1] - a[1] || a[0].id - b[0].id);
/* The plain list's picks for a fair fight: its best players, but as many from each position as the formula picked. Every pick is marked
   against his own position, and some are easier to beat. Same rule as samePositions in metrics.js. */
function samePositions(sorted, top) {
  const need = {}; for (const p of top) need[p.pos] = (need[p.pos] || 0) + 1;
  return sorted.filter(p => need[p.pos] > 0 && need[p.pos]-- > 0);
}
/* Lock a formula: freeze Top 10, the baseline's Top 30 and Hidden Picks from the lock-in snapshot. */
function lockIn(dials, rc, lockSnap, outcome) {
  const o = OUTCOMES[outcome || 'gc90'], thr = rc.thr, elig = toPlayers(lockSnap).filter(p => p.min >= thr && (!o.posOnly || o.posOnly.includes(p.pos)));
  const sc = makeScorer(dials, lockSnap, thr);
  const picks = rank(elig, p => sc(p, rc.w)).slice(0, TOP_N).map(x => x[0]), top = picks.map(p => p.id);
  const ga = rank(elig, BASELINES[outcome || 'gc90'].f);
  const baseTop = samePositions(ga.map(x => x[0]), picks).map(p => p.id), base30 = new Set(ga.slice(0, HIDDEN_RANK).map(x => x[0].id));
  return { eligible: elig.map(p => p.id), top, baseTop, hidden: top.filter(id => !base30.has(id)) };
}
/* Grade one set of picks over [lockSnap, endSnap]. A player is graded only with 90+ minutes in the window (or any, for the minutes outcome). */
function gradePicks(picks, lock, lockSnap, endSnap, outcome) {
  const o = OUTCOMES[outcome], A = byId(lockSnap), B = byId(endSnap);
  const win = id => { const a = A.get(id), b = B.get(id); if (!a || !b) return null; const w = {}; for (const k of Object.keys(b)) if (typeof b[k] === 'number' && k !== 'id' && k !== 'pos') w[k] = b[k] - (a[k] || 0); w.pos = b.pos; return w; };
  const usable = id => { const w = win(id); return w && (o.noMin || w.min >= MIN_WINDOW_MIN) && (!o.posOnly || o.posOnly.includes(w.pos)) ? w : null; };
  const med = {}; // median per position group among every eligible player with a usable window
  for (const pos of [1, 2, 3, 4]) med[pos] = median(lock.eligible.map(usable).filter(w => w && w.pos === pos).map(o.f));
  const graded = picks.map(id => ({ id, w: usable(id) })).filter(x => x.w);
  const hits = graded.filter(x => o.f(x.w) > med[x.w.pos]);
  return { hits: hits.length, graded: graded.length, picked: picks.length, hitIds: hits.map(x => x.id) };
}
/* Full grade of a receipt-like {w, thr, gw, at, outcome?, window?} given snapshots sorted by gw.
   Only data from snapshots AFTER lock-in that were not backfilled and arrived after rc.at counts; anything else is HINDSIGHT. */
function grade(dials, rc, snaps) {
  const win = rc.window || WINDOW_DEFAULT, outcome = rc.outcome || 'gc90';
  const lockSnap = snaps.find(s => s.gw === rc.gw);
  if (!lockSnap) return { error: 'No snapshot for MW' + rc.gw };
  const later = snaps.filter(s => s.gw > rc.gw && s.gw <= rc.gw + win);
  const endSnap = later[later.length - 1];
  const weeks = endSnap ? endSnap.gw - rc.gw : 0;
  const lock = lockIn(dials, rc, lockSnap, outcome);
  const out = { outcome, outcomeLabel: OUTCOMES[outcome].label, baselineLabel: BASELINES[outcome].label, window: win, weeks, lockGw: rc.gw, endGw: endSnap ? endSnap.gw : null, top: lock.top, baseTop: lock.baseTop, hidden: lock.hidden };
  const hindsight = !endSnap || later.some(s => s.backfilled || (rc.at && s.updated < rc.at.slice(0, 10)));
  out.hindsight = hindsight;
  out.counts = !!endSnap && !hindsight;
  if (!endSnap) { out.oracle = out.scout = out.baseline = null; out.verdict = 'Too early'; return out; }
  const ora = gradePicks(lock.top, lock, lockSnap, endSnap, outcome), base = gradePicks(lock.baseTop, lock, lockSnap, endSnap, outcome);
  const sco = gradePicks(lock.hidden, lock, lockSnap, endSnap, outcome);
  const tooEarly = weeks < MIN_WEEKS || ora.graded < MIN_PLAYERS;
  const lift = base.hits ? (ora.hits / ora.graded) / (base.hits / base.graded) - 1 : null; // relative to baseline hit rate
  Object.assign(out, { oracle: ora, baseline: base, scout: sco, tooEarly, scoutTooEarly: weeks < MIN_WEEKS,
    lift, beats: ora.graded && base.graded ? ora.hits / ora.graded - base.hits / base.graded : null,
    oracleText: tooEarly ? 'Too early' : `${ora.hits} of ${ora.graded}`,
    baselineText: base.graded < MIN_PLAYERS || tooEarly ? 'Too early' : `${base.hits} of ${base.graded}`,
    scoutText: out.scoutTooEarly ? 'Too early' : !sco.picked ? 'No Hidden Picks' : `${sco.hits} of ${sco.graded}`,
    stamp: hindsight ? 'HINDSIGHT' : 'LIVE' });
  return out;
}
/* Replay (hindsight only): run a formula over every backfilled lock-in week that has a full window. Never counted, never ranked. */
function replay(dials, rc, snaps) {
  const rows = [];
  for (const s of snaps) {
    if (!s.backfilled) continue;
    const r = grade(dials, { ...rc, gw: s.gw, thr: Math.round(rc.thr / (rc.gw || s.gw) * s.gw), at: null }, snaps);
    if (r.error || !r.endGw || r.tooEarly) continue;
    rows.push({ outcome: r.outcome, baselineLabel: r.baselineLabel, lockGw: s.gw, endGw: r.endGw, weeks: r.weeks, oracleText: r.oracleText, baselineText: r.baselineText, scoutText: r.scoutText,
      oracle: r.oracle, baseline: r.baseline, top: r.top, baseTop: r.baseTop, beats: r.beats, stamp: 'HINDSIGHT', counts: false });
  }
  return rows;
}
const api = { suggestOutcome, BASELINES, replay, grade, lockIn, gradePicks, makeScorer, OUTCOMES, CONST: { WINDOW_DEFAULT, MIN_WEEKS, MIN_PLAYERS, MIN_WINDOW_MIN, HIDDEN_RANK, TOP_N } };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Grade = api;
})(typeof window !== 'undefined' ? window : globalThis);
