/* StatLab FC · Settle a debate: which two players face off. Pure functions, no DOM, so tests/debate.test.js can run them. */
const Debate = (() => {
'use strict';
const STARTER = .5;                           // at least half the minutes of the busiest player: people have to know him
const POOL = { 1:10, 2:30, 3:40, 4:16 };      // best N per position take part
const ODDS = { 1:.1, 2:.25, 3:.35, 4:.3 };    // how often each position comes up
// The data only knows four positions. How a player plays tells full-backs from centre-backs and wingers from holding midfielders.
const STYLE = ['expected_goals', 'expected_assists', 'creativity', 'tackles', 'recoveries', 'clearances_blocks_interceptions'];
const RIVALS = 6;                             // each player's closest N by style can be his opponent...
const CLOSE = 2.5, FAR = 3.5;                 // ...if the gap is under CLOSE. A one-off keeps his 2 nearest up to FAR, so he still gets a game
// A debate has to be winnable both ways: each player leads on at least one dial the Flip screen opens with (keepers: on goalkeeping).
const FLIP = { gk:['saves', 'clean_sheets', 'recoveries'], out:['goals_scored', 'expected_assists', 'tackles', 'recoveries'] };
const KEEP = 60;                              // pairs remembered, so they don't come straight back
const REST = 8;                               // a player sits out this many debates after appearing

const per90 = (p, k) => p.m > 0 ? p.s[k] / p.m * 90 : 0;
const key = (a, b) => Math.min(a, b) + '-' + Math.max(a, b);

// Best players in one position. Match influence plus bonus is the fairest "is he any good" across roles; goals alone would hide defenders.
function pool(players, pos) {
  const need = STARTER * Math.max(0, ...players.map(p => p.m));
  const q = p => per90(p, 'influence') + 10 * per90(p, 'bonus');
  return players.filter(p => p.p === pos && p.m > 0 && p.m >= need).sort((x, y) => q(y) - q(x) || x.id - y.id).slice(0, POOL[pos]);
}

// Every fair match-up in one position: different clubs, close in style, and either can win.
function pairs(players, pos) {
  const ps = pool(players, pos), keys = pos === 1 ? FLIP.gk : STYLE, dials = pos === 1 ? FLIP.gk : FLIP.out;
  const sd = keys.map(k => { const v = ps.map(p => per90(p, k)), m = v.reduce((s, x) => s + x, 0) / v.length; return Math.sqrt(v.reduce((s, x) => s + (x - m) ** 2, 0) / v.length) || 1; });
  const gap = (x, y) => Math.hypot(...keys.map((k, i) => (per90(x, k) - per90(y, k)) / sd[i]));
  const leads = (x, y) => dials.some(k => per90(x, k) > per90(y, k));
  const out = new Map();
  for (const a of ps) ps.filter(b => b.t !== a.t).map(b => [b, gap(a, b)]).sort((x, y) => x[1] - y[1]).slice(0, RIVALS)
    .filter(([b, g], i) => g <= (i < 2 ? FAR : CLOSE) && leads(a, b) && leads(b, a)).forEach(([b, g]) => out.set(key(a.id, b.id), { a, b, gap: g }));
  return [...out.values()];
}

// seen: pair keys already shown, newest last. Returns [playerA, playerB], or null if no pair can be made.
function pick(players, seen = [], rng = Math.random) {
  const old = new Set(seen), rest = new Set(seen.slice(-REST).flatMap(k => k.split('-').map(Number)));
  const isNew = p => !old.has(key(p.a.id, p.b.id)), rested = p => !rest.has(p.a.id) && !rest.has(p.b.id);
  const all = [1, 2, 3, 4].map(pos => [pos, pairs(players, pos)]);
  // Freshest first: a position that has run dry sits out rather than repeating itself.
  const by = [p => isNew(p) && rested(p), isNew, rested, () => true]
    .map(f => all.map(([pos, l]) => [pos, l.filter(f)]).filter(x => x[1].length)).find(l => l.length);
  if (!by) return null;
  let r = rng() * by.reduce((s, [pos]) => s + ODDS[pos], 0);
  const from = (by.find(([pos]) => (r -= ODDS[pos]) < 0) || by[by.length - 1])[1];
  const { a, b } = from[Math.floor(rng() * from.length)];
  return rng() < .5 ? [a, b] : [b, a];
}
const remember = (seen, a, b) => [...seen, key(a.id, b.id)].slice(-KEEP);

return { pick, pairs, pool, remember, key };
})();
if (typeof module !== 'undefined') module.exports = Debate;
