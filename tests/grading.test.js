// node tests/grading.test.js  — grades sample formulas on the backfilled weeks (all HINDSIGHT) and checks the rules.
const fs = require('fs'), path = require('path'), G = require('../grading.js');
const dir = path.join(__dirname, '../snapshots/2026-27');
const snaps = fs.readdirSync(dir).filter(f => /^gw\d+\.json$/.test(f)).sort().map(f => JSON.parse(fs.readFileSync(path.join(dir, f))));
const dials = ['goals_scored','expected_assists','tackles','recoveries','assists','expected_goals','clearances_blocks_interceptions','defensive_contribution','saves','clean_sheets','bonus','creativity','threat','influence'].map(k => ({ k }));
let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.log('FAIL', m); } else console.log('ok  ', m); };
const formulas = { 'Finisher': { goals_scored: 1.5, expected_goals: .5, assists: .5 }, 'Ball-Winner': { tackles: 1.5, recoveries: 1, defensive_contribution: 1 }, 'Default': { goals_scored: 1.5, expected_assists: 1, tackles: .5, recoveries: .5, assists: .5, expected_goals: .5 } };
for (const [name, w] of Object.entries(formulas)) for (const gw of [1, 4, 6]) {
  const r = G.grade(dials, { w, thr: 45 * gw, gw, at: '2026-12-21T03:00:00Z' }, snaps);
  console.log(`${name} lock GW${gw}: ${r.stamp} weeks=${r.weeks} oracle=${r.oracleText} base=${r.baselineText} scout=${r.scoutText} (hidden ${r.hidden.length}) raw ${r.oracle.hits}/${r.oracle.graded} vs ${r.baseline.hits}/${r.baseline.graded}`);
  ok(r.hindsight && !r.counts && r.stamp === 'HINDSIGHT', `${name} GW${gw} stamped HINDSIGHT and not counted`);
}
const NEWEST = snaps[snaps.length - 1].gw;
const r6 = G.grade(dials, { w: formulas.Default, thr: 360, gw: NEWEST - 2, at: '2026-12-21T03:00:00Z' }, snaps);
ok(r6.weeks === 2 && r6.tooEarly && r6.oracleText === 'Too early', 'only 2 weeks of data -> Too early, no percentage');
const r7 = G.grade(dials, { w: formulas.Default, thr: 450, gw: NEWEST, at: '2026-12-21T03:00:00Z' }, snaps);
ok(r7.weeks === 0 && r7.verdict === 'Too early' && !r7.counts, 'lock at newest GW: nothing to grade yet');
const r8 = G.grade(dials, { w: formulas.Default, thr: 90, gw: 2, at: '2026-12-21T03:00:00Z' }, snaps);
ok(r8.top.length === 10 && /^\d+ of \d+$/.test(r8.oracleText), 'Top 10 and denominators shown ("N of M")');
const live = JSON.parse(JSON.stringify(snaps)); live.forEach(s => { if (s.gw > 6) delete s.backfilled; if (s.gw > 6) s.updated = '2026-12-28'; });
const r9 = G.grade(dials, { w: formulas.Default, thr: 270, gw: 6, at: '2026-12-22T00:00:00Z' }, live);
ok(r9.counts && r9.stamp === 'LIVE' && r9.weeks === 4, 'sanity: simulated live data after lock counts (' + r9.stamp + ', weeks=' + r9.weeks + ')');
const rp = G.replay(dials, { w: formulas.Default, thr: 450, gw: 10 }, snaps);
ok(rp.length > 0 && rp.every(x => x.stamp === 'HINDSIGHT' && x.counts === false && /^\d+ of \d+$/.test(x.oracleText)), 'replay: every row HINDSIGHT, not counted, shows denominators (' + rp.length + ' rows)');
ok(rp.every(x => !('rank' in x)), 'replay: nothing ranked');
const rpLive = G.replay(dials, { w: formulas.Default, thr: 450, gw: 10 }, live);
ok(rpLive.every(x => x.lockGw <= 6), 'replay: only backfilled weeks are replayed');
ok(G.suggestOutcome(formulas['Ball-Winner']) === 'cs90' && G.suggestOutcome(formulas.Finisher) === 'gc90', 'outcome auto-pick: defensive formula -> clean sheets, attacking -> G+A');
const rcs = G.replay(dials, { w: formulas['Ball-Winner'], thr: 450, gw: 10, outcome: 'cs90' }, snaps);
ok(rcs.length > 0 && rcs.every(x => x.baselineLabel === 'Plain clean sheets' && x.stamp === 'HINDSIGHT' && !x.counts), 'clean-sheet replay uses a clean-sheet baseline, still HINDSIGHT');
// Fair fight: the plain list picks the same positions as the formula, whatever the formula leans on
const pos = Object.fromEntries(snaps[5].rows.map(r => [r[snaps[5].cols.indexOf('id')], r[snaps[5].cols.indexOf('pos')]])), mix = ids => ids.map(i => pos[i]).sort().join();
for (const [n, w] of Object.entries(formulas)) for (const outcome of ['gc90', 'cs90']) { const l = G.lockIn(dials, { w, thr: 270 }, snaps[5], outcome);
  ok(l.baseTop.length === l.top.length && mix(l.baseTop) === mix(l.top), `${n} (${outcome}): plain list has the same positions`); }
process.exit(fail ? 1 : 0);
