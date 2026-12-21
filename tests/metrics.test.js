// node tests/metrics.test.js — the five tests on real FPL per-match data, and the HINDSIGHT rules.
const fs = require('fs'), path = require('path'), M = require('../metrics.js'), F = require('../formula.js');
const rd = f => JSON.parse(fs.readFileSync(path.join(__dirname, '..', f)));
const db = M.prep(rd('matches/2026-27.json'), rd('data.json')), meta = rd('snapshots/2026-27/index.json').meta;
let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.log('FAIL', m); } else console.log('ok  ', m); };
const last = db.gw, W = M.CONST.W;
ok(meta.length === last && meta.every(m => 'backfilled' in m && m.updated), 'snapshot index carries HINDSIGHT meta');
for (const m of M.HOUSE) ok(F.check(m.formula).ok && M.TARGETS[m.target], `house metric parses: ${m.name}`);
const qc = M.run(db, M.HOUSE[0], meta);
ok(qc.top10.length === 10 && qc.top10.every(p => p.pos === 3), 'Top 10 now respects the position scope');
ok(qc.top10.every((p, i) => i === 0 || qc.top10[i - 1].v >= p.v), 'Top 10 sorted high to low');
ok(qc.hindsight.batches === last - W && qc.live.batches === 0, `today every graded batch is HINDSIGHT (${qc.hindsight.batches}), none counted`);
ok(qc.batches.filter(b => b.running).length === W && qc.running.picks === W * 10, 'the last 4 Matchweeks are running picks');
ok(qc.running.firstLive === M.CONST.PUB.gw + W, 'first live grade after MW' + (M.CONST.PUB.gw + W));
ok(qc.hindsight.graded <= qc.hindsight.picks && qc.hindsight.bgraded <= qc.hindsight.batches * 10, 'denominators are graded picks');
ok(qc.batches.filter(b => !b.running).every(b => b.end === b.L + W), 'each batch is graded over the next 4 Matchweeks');
// simulate the future: snapshots that arrived after publishing count, backfilled ones never do
const pub = { gw:3, date:'2026-12-01' };
const liveMeta = meta.map(m => m.gw > 3 ? { ...m, backfilled:false, updated:'2026-12-10' } : m);
const sim = M.run(db, { ...M.HOUSE[0], published:pub }, liveMeta);
ok(sim.live.batches === last - W - 2 && sim.hindsight.batches === 2, `simulated live data counts from the publish MW (${sim.live.batches} live, ${sim.hindsight.batches} hindsight)`);
ok(!M.isLive(pub, 3, liveMeta.map(m => m.gw === 6 ? { ...m, backfilled:true } : m)), 'one backfilled week in the window -> HINDSIGHT');
ok(!M.isLive(pub, 3, liveMeta.map(m => m.gw === 5 ? { ...m, updated:'2026-11-30' } : m)), 'a week that arrived before publishing -> HINDSIGHT');
ok(!M.isLive(null, 5, liveMeta), 'an unpublished draft never counts');
// Too early: only 2 graded batches
const early = M.run(db, { ...M.HOUSE[0], published:{ gw:last - W - 1, date:'2026-12-01' } }, meta.map(m => ({ ...m, backfilled:false, updated:'2026-12-10' })));
ok(early.live.batches === 2 && early.live.tooEarly && early.live.verdict === 'Too early', 'under 3 graded weeks -> Too early');
// Original?: the baseline itself is a 100% twin; Sane?: a constant formula is flagged
const tw = M.run(db, { formula:'per90(xg + xa)', pos:[3, 4], target:'xgi90' }, meta);
ok(tw.original.twin && tw.original.sim >= 99 && tw.original.name === 'xG+xA /90', 'xG+xA per 90 is labelled a twin of xG+xA /90');
ok(!qc.original.twin && qc.original.sim < 90, `Quiet Creator is not a twin (${qc.original.sim}% to ${qc.original.name})`);
const flat = M.run(db, { formula:'1', pos:[3], target:'pts90' }, meta);
ok(!flat.sane.ok && /same score/.test(flat.sane.text), 'Sane? flags a formula that scores everyone the same');
const gk = M.run(db, { formula:'0 - minutes', pos:[1], target:'pts90', thr:0 }, meta);
ok(!gk.sane.ok && /backup keeper/.test(gk.sane.text), 'Sane? flags a backup keeper at #1');
ok(qc.sane.ok, 'Quiet Creator looks like football: ' + qc.sane.text);
ok(qc.stable.r != null && qc.stable.base != null && qc.stable.pairs >= 2, `Stable: ${qc.stable.r.toFixed(2)} vs xGI ${qc.stable.base.toFixed(2)}`);
ok(M.spearman([1, 2, 3, 4], [10, 20, 30, 40]) === 1 && M.spearman([1, 2, 3, 4], [4, 3, 2, 1]) === -1, 'rank correlation');
// Finds: hidden picks are outside the baseline Top 30 and under 5% owned at the time
ok(qc.batches.filter(b => !b.running).every(b => b.hidden.every(id => b.top.includes(id) && db.own[id][b.L - 1] < 5)), 'Hidden picks are under 5% owned at that Matchweek');
// No peeking: a lock at MW L only sees matches up to L
const at5 = M.scoreAt(db, F.parse('apps'), { pos:null, thr:0 }, 5);
ok(at5.every(p => p.v <= 6), 'scoring at MW5 never uses later matches');
const cs = M.run(db, { formula:'per90(tackles)', pos:[3, 4], target:'cs90' }, meta);
ok(cs.scope.pos.join() === '1,2', 'clean-sheet target narrows scope to GK and DEF');
// opponent strength uses the table going into that match, never a later one
const rowsAll = [...db.byPid.values()].flat();
ok(rowsAll.filter(r => r.gw === 1).every(r => r.opp_rank === null) && rowsAll.filter(r => r.gw > 1).every(r => r.opp_rank >= 1 && r.opp_rank <= 20), 'opponent rank: none at MW1, 1-20 after');
const r9 = rowsAll.find(r => r.gw === 9); ok(r9.opp_rank === db.rankAt(8).get(r9.opp), 'opponent rank at MW9 = table after MW8');
const bully = M.run(db, { formula:'per90(xg + xa) where vs bottom_half - per90(xg + xa) where vs top_half', pos:[3, 4], target:'xgi90' }, meta);
ok(bully.top10.length === 10 && bully.hindsight.graded > 0, `Bully Index runs end to end (${bully.hindsight.verdict}, ${bully.original.sim}% to ${bully.original.name})`);
// Fair fight: xGI's picks have the same positions as the metric's, so leaning on an easy position never helps
const posOf = id => db.info.get(id).p, mix = ids => ids.map(posOf).sort().join();
for (const m of [M.HOUSE[1], M.HOUSE[6], { formula:'per90(tackles)', pos:null, target:'gc90' }]) { const r = M.run(db, m, meta);
  ok(r.batches.filter(b => !b.running).every(b => b.btop.length === b.top.length && mix(b.btop) === mix(b.top)), `xGI picks the same positions as ${m.name || 'an all-positions metric'}`); }
const sp = M.samePositions([{ id:1, pos:4 }, { id:2, pos:4 }, { id:3, pos:3 }, { id:4, pos:2 }, { id:5, pos:3 }], [{ pos:3 }, { pos:4 }, { pos:3 }]);
ok(sp.map(x => x.id).join() === '1,3,5', 'samePositions keeps the best of each position, in order');
const self = M.run(db, { formula:'per90(xgi)', pos:[2, 3, 4], target:'gc90' }, meta).hindsight;
ok(self.hits === self.bhits && self.graded === self.bgraded, 'xGI against itself is a dead heat');
console.log(fail ? `\n${fail} FAILED` : '\nall passed'); process.exit(fail ? 1 : 0);
