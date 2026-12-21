/* StatLab FC · the five tests on a metric's page (SPEC §5), on FPL per-match data (matches/<season>.json).
   Predicts (rolling: a Top 10 frozen every Matchweek, each pick graded over the next 4 vs the median player at his position,
   next to the plain xG+xA per 90 baseline, which picks as many players from each position as the metric did), Stable, Finds, Original?, Sane?.
   HINDSIGHT: a batch counts only if the metric was published at or before its Matchweek and every snapshot in its window
   arrived after publishing and wasn't backfilled. Everything else is shown as HINDSIGHT and never counts.
   Needs Formula (formula.js) and Grade (grading.js, for the shared constants). Browser (window.Metric) and node. */
(function (root) {
'use strict';
const F = typeof module !== 'undefined' && module.exports ? require('./formula.js') : root.Formula;
const G = typeof module !== 'undefined' && module.exports ? require('./grading.js') : root.Grade;
const { WINDOW_DEFAULT: W, MIN_WEEKS, MIN_PLAYERS, MIN_WINDOW_MIN, HIDDEN_RANK, TOP_N } = G.CONST;
const HIDDEN_OWN = 5, TWIN = 0.9, DEF_THR = 450, STABLE_MIN = 180;
const POS = { 1:'GK', 2:'DEF', 3:'MID', 4:'FWD' };
const p90 = (x, m) => (m > 0 ? x / m * 90 : 0);
const TARGETS = {
  pts90:  { label:'FPL points per 90', short:'FPL points /90', f: w => p90(w.points, w.minutes) },
  gc90:   { label:'Goals + assists per 90', short:'G+A /90', f: w => p90(w.goals + w.assists, w.minutes) },
  xgi90:  { label:'xG + xA per 90', short:'xG+xA /90', f: w => p90(w.xg + w.xa, w.minutes) },
  cs90:   { label:'Clean sheets per 90 (GK and DEF)', short:'clean sheets /90', f: w => p90(w.clean_sheets, w.minutes), pos:[1, 2] },
  minutes:{ label:'Minutes ("trusted by his manager")', short:'minutes', f: w => w.minutes, noMin:true },
};
const BASELINE = 'per90(xgi)';
const PANEL = [ // Original? compares against these
  ['G+A /90', 'per90(goals + assists)'], ['xG+xA /90', 'per90(xg + xa)'], ['FPL points /90', 'per90(points)'],
  ['BPS /90', 'per90(bps)'], ['ICT /90', 'per90(ict)'], ['minutes', 'minutes'],
];
// House metrics: defined (and so published) in the code on 21 Dec 2026, after MW15. Git history is the proof they weren't changed.
const PUB = { gw:15, date:'2026-12-21' };
const HOUSE = [
  { id:'quiet-creator', name:'Quiet Creator', claim:'Finds midfielders who make chances for others instead of shooting.', formula:'per90(creativity) - 0.5 * per90(threat)', pos:[3], target:'pts90' },
  { id:'away-day', name:'Away Day Hero', claim:'Rewards attackers who still deliver on the road.', formula:'per90(goals + assists) where away', pos:[3, 4], target:'gc90' },
  { id:'reliable-returner', name:'Reliable Returner', claim:'How often he returns, not how much. Rewards the steady over the streaky.', formula:'share(matches where goals + assists >= 1)', pos:[3, 4], target:'gc90' },
  { id:'close-game', name:'Close-Game Closer', claim:'Goal involvements when the game is tight, not in the 4-0s.', formula:'per90(goals + assists) where margin <= 1', pos:[3, 4], target:'gc90' },
  { id:'brick-wall', name:'Brick Wall', claim:'Defenders who do the dirty work and still keep the door shut.', formula:'per_match(tackles + cbi + recoveries) / max(1, per_match(goals_conceded))', pos:[2], target:'cs90' },
  { id:'bargain-threat', name:'Bargain Threat', claim:'Chance involvement per £1m. Value hunters, this is yours.', formula:'per_million(per90(xg + xa))', pos:[3, 4], target:'xgi90' },
  { id:'in-form', name:'Hot Hand', claim:'Points per 90 over the last 4 matches. Is form a thing?', formula:'last(4, per90(points))', pos:[2, 3, 4], target:'pts90' },
  { id:'trusted', name:'Teamsheet Lock', claim:'Players their manager never leaves out.', formula:'share(started)', pos:[2, 3, 4], target:'minutes' },
].map(m => ({ ...m, by:'statlab', house:true, thr:DEF_THR, published:PUB, version:1 }));

// ---------- data ----------
function prep(M, D) {
  const fx = new Map(M.fixtures.map(f => [f[0], { gw:f[1], h:f[2], a:f[3], hs:f[4], as:f[5] }]));
  const byPid = new Map(), info = new Map();
  for (const p of D.players) info.set(p.id, p);
  for (const r of M.rows) {
    const o = {}; M.cols.forEach((c, i) => (o[c] = r[i]));
    const f = fx.get(o.fixture); if (!f) continue;
    o.home = o.was_home === 1; o.team = o.home ? f.h : f.a; o.opp = o.home ? f.a : f.h;
    o.team_scored = (o.home ? f.hs : f.as) || 0; o.team_conceded = (o.home ? f.as : f.hs) || 0;
    o.goal_diff = o.team_scored - o.team_conceded; o.margin = Math.abs(o.goal_diff);
    o.result = o.goal_diff > 0 ? 'win' : o.goal_diff < 0 ? 'loss' : 'draw';
    if (!byPid.has(o.id)) byPid.set(o.id, []);
    byPid.get(o.id).push(o);
  }
  for (const rs of byPid.values()) rs.sort((a, b) => a.gw - b.gw || a.fixture - b.fixture);
  const tables = new Map();
  const rankAt = L => { // league table using only matches up to Matchweek L
    if (tables.has(L)) return tables.get(L);
    const t = {}; for (const s of Object.keys(D.teams)) t[s] = { pts:0, gd:0, gf:0 };
    for (const f of fx.values()) if (f.gw <= L && f.hs != null) {
      const h = t[f.h] || (t[f.h] = { pts:0, gd:0, gf:0 }), a = t[f.a] || (t[f.a] = { pts:0, gd:0, gf:0 });
      h.gf += f.hs; a.gf += f.as; h.gd += f.hs - f.as; a.gd += f.as - f.hs;
      if (f.hs > f.as) h.pts += 3; else if (f.hs < f.as) a.pts += 3; else { h.pts++; a.pts++; }
    }
    const order = Object.keys(t).sort((x, y) => t[y].pts - t[x].pts || t[y].gd - t[x].gd || t[y].gf - t[x].gf || x.localeCompare(y));
    const m = new Map(order.map((s, i) => [s, i + 1])); tables.set(L, m); return m;
  };
  for (const rs of byPid.values()) for (const o of rs) o.opp_rank = o.gw > 1 ? rankAt(o.gw - 1).get(o.opp) || null : null;
  const teamGames = (team, L) => { let n = 0; for (const f of fx.values()) if (f.gw <= L && (f.h === team || f.a === team)) n++; return n; };
  return { gw:M.gw, season:M.season, players:D.players, info, byPid, price:M.price, own:M.own, rankAt, teamGames, cache:new Map() };
}
const asOf = (arr, L) => (arr && arr.length ? arr[Math.min(L, arr.length) - 1] ?? 0 : 0);
const rowsIn = (db, id, lo, hi) => (db.byPid.get(id) || []).filter(r => r.gw > lo && r.gw <= hi);
const sum = (rows, k) => rows.reduce((s, r) => s + (r[k] || 0), 0);
const thrAt = (thr, L) => Math.min(thr, 45 * L);   // early in the season: half the minutes available so far
function window_(rows) { const w = { minutes:0, points:0, goals:0, assists:0, xg:0, xa:0, clean_sheets:0 }; for (const r of rows) for (const k in w) w[k] += r[k] || 0; return w; }

/* Score every eligible player in scope using only matches in (lo, L]. Returns [{id, pos, team, v}] sorted high to low. */
function scoreAt(db, ast, scope, L, lo = 0, minMin) {
  const out = [], rankOf = t => db.rankAt(L).get(t) || 10, need = minMin != null ? minMin : thrAt(scope.thr || DEF_THR, L);
  for (const p of db.players) {
    if (scope.pos && !scope.pos.includes(p.p)) continue;
    const rows = rowsIn(db, p.id, lo, L); if (sum(rows, 'minutes') < need) continue;
    const pr = asOf(db.price[p.id], L), ow = asOf(db.own[p.id], L), L0 = Math.max(1, L - W);
    const env = { price: pr, ownership: ow, price_change: pr - asOf(db.price[p.id], L0), ownership_change: ow - asOf(db.own[p.id], L0), rankOf };
    out.push({ id:p.id, pos:p.p, team:p.t, min: sum(rows, 'minutes'), v: F.evaluate(ast, rows, env) });
  }
  return out.sort((a, b) => b.v - a.v || b.min - a.min || a.id - b.id);   // ties go to the player with more minutes
}
/* The baseline's picks for a fair fight: its best players, but as many from each position as the metric picked.
   Every pick is marked against his own position, and some positions are easier to beat than others. Without this a metric
   could look better than xGI just by leaning on the easy ones. sorted: scoreAt() output for the baseline. */
function samePositions(sorted, top) {
  const need = {}; for (const x of top) need[x.pos] = (need[x.pos] || 0) + 1;
  return sorted.filter(x => need[x.pos] > 0 && need[x.pos]-- > 0);
}
const median = a => { const s = [...a].sort((x, y) => x - y), n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : 0; };
function ranks(vals) { const idx = vals.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]), r = new Array(vals.length); for (let i = 0; i < idx.length;) { let j = i; while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++; for (let k = i; k <= j; k++) r[idx[k][1]] = (i + j) / 2 + 1; i = j + 1; } return r; }
function spearman(a, b) {
  const n = a.length; if (n < 3) return null;
  const ra = ranks(a), rb = ranks(b), ma = (n + 1) / 2; let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) { const x = ra[i] - ma, y = rb[i] - ma; sxy += x * y; sxx += x * x; syy += y * y; }
  return sxx && syy ? sxy / Math.sqrt(sxx * syy) : null;
}
// Is batch L counted (LIVE), given the metric's publish info and the snapshot index meta?
function isLive(pub, L, meta) {
  if (!pub || L < pub.gw) return false;
  for (let g = L + 1; g <= L + W; g++) { const s = (meta || []).find(m => m.gw === g); if (!s || s.backfilled || s.updated < pub.date) return false; }
  return true;
}

/* Run all five tests. metric: {formula, pos, thr, target, published?}. meta: snapshots index meta [{gw, updated, backfilled}]. */
function run(db, metric, meta) {
  const ast = typeof metric.formula === 'string' ? F.parse(metric.formula) : metric.formula;
  const tgt = TARGETS[metric.target] || TARGETS.pts90;
  const scope = { pos: tgt.pos ? (metric.pos || [1, 2, 3, 4]).filter(x => tgt.pos.includes(x)) : metric.pos, thr: metric.thr || DEF_THR };
  if (scope.pos && !scope.pos.length) scope.pos = tgt.pos;
  const base = F.parse(BASELINE), last = db.gw;
  const rec = () => ({ hits:0, graded:0, picks:0, bhits:0, bgraded:0, batches:0, fhits:0, fgraded:0, fpicks:0 });
  const live = rec(), hind = rec(), batches = [];
  for (let L = 1; L <= last; L++) {
    const ms = scoreAt(db, ast, scope, L), bs = scoreAt(db, base, scope, L);
    const top = ms.slice(0, TOP_N), btop = samePositions(bs, top), b30 = new Set(bs.slice(0, HIDDEN_RANK).map(x => x.id));
    const hidden = top.filter(x => !b30.has(x.id) && asOf(db.own[x.id], L) < HIDDEN_OWN).map(x => x.id);
    if (L + W > last) { batches.push({ L, running:true, top:top.map(x => x.id) }); continue; }
    const win = new Map(), usable = id => { if (!win.has(id)) { const w = window_(rowsIn(db, id, L, L + W)); win.set(id, tgt.noMin || w.minutes >= MIN_WINDOW_MIN ? w : null); } return win.get(id); };
    const med = {}; for (const pos of [1, 2, 3, 4]) med[pos] = median(ms.filter(x => x.pos === pos).map(x => usable(x.id)).filter(Boolean).map(tgt.f));
    const grade = list => { const g = list.filter(x => usable(x.id)); const h = g.filter(x => tgt.f(usable(x.id)) > med[x.pos]); return { graded:g.length, hits:h.length, hitIds:h.map(x => x.id) }; };
    const a = grade(top), b = grade(btop), hp = grade(top.filter(x => hidden.includes(x.id)));
    const isL = isLive(metric.published, L, meta), r = isL ? live : hind;
    r.batches++; r.picks += top.length; r.hits += a.hits; r.graded += a.graded; r.bhits += b.hits; r.bgraded += b.graded;
    r.fpicks += hidden.length; r.fhits += hp.hits; r.fgraded += hp.graded;
    batches.push({ L, end:L + W, live:isL, top:top.map(x => x.id), btop:btop.map(x => x.id), hits:a.hitIds, bhits:b.hitIds, hidden, a, b });
  }
  const summarise = r => {
    const tooEarly = r.batches < MIN_WEEKS || r.graded < MIN_PLAYERS, rate = r.graded ? r.hits / r.graded : null, brate = r.bgraded ? r.bhits / r.bgraded : null;
    const diff = rate != null && brate != null ? rate - brate : null;
    return { ...r, tooEarly, rate, brate, diff, verdict: tooEarly ? 'Too early' : diff > 0.02 ? 'Beats xGI' : diff < -0.02 ? 'Trails xGI' : 'Level with xGI',
      findsTooEarly: r.fgraded < 3 };
  };
  const running = batches.filter(b => b.running);
  // Top 10 now (latest Matchweek)
  const now = scoreAt(db, ast, scope, last), bnow = scoreAt(db, base, scope, last), b30 = new Set(bnow.slice(0, HIDDEN_RANK).map(x => x.id));
  const top10 = now.slice(0, TOP_N).map((x, i) => ({ ...x, rank:i + 1, own: asOf(db.own[x.id], last), price: asOf(db.price[x.id], last), hidden: !b30.has(x.id) && asOf(db.own[x.id], last) < HIDDEN_OWN }));
  return { target:metric.target || 'pts90', targetLabel:tgt.label, targetShort:tgt.short, scope, gw:last, window:W,
    live: summarise(live), hindsight: summarise(hind), batches,
    running: { batches:running.length, picks:running.reduce((s, b) => s + b.top.length, 0), lastGw: running.length ? running[running.length - 1].L + W : null, firstLive: metric.published ? metric.published.gw + W : null },
    top10, eligible: now.length, stable: stable(db, ast, base, scope), original: original(now, db, scope), sane: sane(db, now, top10, last) };
}

/* Stable: rank correlation of the metric between consecutive 4-Matchweek blocks (players with 180+ minutes in both). */
function stable(db, ast, base, scope) {
  const blocks = []; for (let s = 0; s + W <= db.gw; s += W) blocks.push([s, s + W]);
  const corr = a => { const rs = []; for (let i = 1; i < blocks.length; i++) {
    const x = new Map(scoreAt(db, a, scope, blocks[i - 1][1], blocks[i - 1][0], STABLE_MIN).map(p => [p.id, p.v]));
    const y = scoreAt(db, a, scope, blocks[i][1], blocks[i][0], STABLE_MIN).filter(p => x.has(p.id));
    if (y.length >= 20) { const r = spearman(y.map(p => x.get(p.id)), y.map(p => p.v)); if (r != null) rs.push(r); } }
    return rs.length ? rs.reduce((s, r) => s + r, 0) / rs.length : null; };
  const r = corr(ast), b = corr(base);
  return { r, base:b, pairs: Math.max(0, blocks.length - 1), tooEarly: r == null,
    label: r == null ? 'Too early' : r >= 0.5 ? 'Real' : r >= 0.25 ? 'Some signal' : 'Noise',
    text: r == null ? 'Not enough months yet' : r >= 0.5 ? 'Mostly the same players each month' : r >= 0.25 ? 'Partly the same players each month' : 'Mostly noise: a different list each month' };
}
/* Original?: closest of the fixed panel stats by rank correlation, on the latest eligible players. */
function original(now, db, scope) {
  if (now.length < 10) return { tooEarly:true };
  const vals = now.map(p => p.v); let best = null;
  for (const [name, src] of PANEL) {
    const m = new Map(scoreAt(db, F.parse(src), { ...scope, pos:null }, db.gw, 0, 0).map(p => [p.id, p.v]));
    const r = spearman(vals, now.map(p => m.get(p.id) || 0));
    if (r != null && (!best || Math.abs(r) > Math.abs(best.r))) best = { name, r };
  }
  if (!best) return { tooEarly:false, flat:true, twin:false, sim:0, name:null };
  const sim = Math.round(Math.abs(best.r) * 100);
  return { tooEarly:false, twin: Math.abs(best.r) >= TWIN, sim, name:best.name, negative: best.r < 0 };
}
/* Sane?: floor checks on the current Top 10. Not a score. */
function sane(db, now, top10, L) {
  const why = [];
  if (now.length && now.every(p => p.v === now[0].v)) why.push('Everyone gets the same score');
  const clubs = {}; top10.forEach(p => (clubs[p.team] = (clubs[p.team] || 0) + 1));
  const [club, n] = Object.entries(clubs).sort((a, b) => b[1] - a[1])[0] || [null, 0];
  if (n >= 6) why.push(`${n} of the Top 10 are from ${club}`);
  const one = top10[0];
  if (one && one.pos === 1) { const st = sum(rowsIn(db, one.id, 0, L), 'starts'), g = db.teamGames(one.team, L); if (st < g / 2) why.push('A backup keeper is #1'); }
  const tied = now.filter(p => p.v === (now[0] || {}).v).length;
  if (tied > TOP_N && tied < now.length) why.push(`${tied} players tie for #1, so the Top 10 is picked by minutes`);
  if (top10.length < TOP_N) why.push(`Only ${top10.length} players qualify`);
  const gk = top10.filter(p => p.pos === 1 && sum(rowsIn(db, p.id, 0, L), 'starts') < db.teamGames(p.team, L) / 2).length;
  return { ok: !why.length, why, clubs: Object.keys(clubs).length,
    text: why.length ? why.join('. ') + '.' : `${Object.keys(clubs).length} clubs in the Top 10, ${gk ? gk + ' backup keeper' + (gk > 1 ? 's' : '') : 'no backup keepers'}.` };
}

/* Leaderboards rank metrics, never players (SPEC 6). entries: [{ m, r (result of run()), adopts }].
   Record boards (Best predictors, Best finders) only take metrics whose LIVE record has cleared "Too early", so HINDSIGHT never ranks anything.
   Most stable uses the consistency number once it exists. Most adopted and Newest are not record boards, so they list everyone.
   Twins (>= 90% like a panel stat) are badged by the page and are not ranked as original work. */
const stamp = e => (e.m.published && (e.m.published.at || e.m.published.date)) || '';
function boards(entries) {
  const by = (list, key) => list.slice().sort((a, b) => key(b) - key(a) || stamp(b).localeCompare(stamp(a)) || a.m.name.localeCompare(b.m.name));
  const liveOk = e => e.r.live.batches > 0 && !e.r.live.tooEarly;
  return {
    predict: by(entries.filter(liveOk), e => e.r.live.diff * 1000 + e.r.live.rate),
    stable: by(entries.filter(e => !e.r.stable.tooEarly), e => e.r.stable.r),
    finds: by(entries.filter(e => liveOk(e) && !e.r.live.findsTooEarly && e.r.live.fpicks > 0), e => e.r.live.fhits / e.r.live.fgraded * 1000 + e.r.live.fgraded),
    adopted: by(entries.filter(e => (e.adopts || 0) > 0), e => e.adopts),
    newest: entries.slice().sort((a, b) => stamp(b).localeCompare(stamp(a)) || a.m.name.localeCompare(b.m.name)),
  };
}
/* "If a fork beats its parent's record, both pages say so": only on the same target, only on live records that cleared Too early. */
function forkVerdict(child, parent) {
  if (child.target !== parent.target) return null;
  const c = child.live, p = parent.live;
  if (!c.batches || c.tooEarly || !p.batches || p.tooEarly) return null;
  return c.diff > p.diff + 0.02 ? 'child' : p.diff > c.diff + 0.02 ? 'parent' : 'level';
}

const api = { boards, forkVerdict, prep, run, scoreAt, samePositions, spearman, isLive, HOUSE, TARGETS, PANEL, POS, BASELINE, CONST:{ W, HIDDEN_OWN, TWIN, DEF_THR, PUB } };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Metric = api;
})(typeof window !== 'undefined' ? window : globalThis);
