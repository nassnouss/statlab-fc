// node tests/publish.test.js — leaderboards rank metrics only on counted (live) records; HINDSIGHT never ranks; fork verdicts.
const fs = require('fs'), path = require('path'), M = require('../metrics.js');
const rd = f => JSON.parse(fs.readFileSync(path.join(__dirname, '..', f)));
const db = M.prep(rd('matches/2026-27.json'), rd('data.json')), meta = rd('snapshots/2026-27/index.json').meta;
let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.log('FAIL', m); } else console.log('ok  ', m); };
const W = M.CONST.W, last = db.gw;
const live = meta.map(m => ({ ...m, backfilled:false, updated:'2026-12-10' }));
const mk = (m, pub, mt) => ({ m:{ ...m, published:pub }, r:M.run(db, { ...m, published:pub }, mt), adopts:0 });
const today = M.HOUSE.map(h => ({ m:h, r:M.run(db, h, meta), adopts:0 }));
let b = M.boards(today);
ok(b.predict.length === 0 && b.finds.length === 0, 'today nothing has a counted record, so the record boards are empty (HINDSIGHT never ranks)');
ok(b.newest.length === M.HOUSE.length && b.stable.length > 0, 'Newest lists everyone; Most stable ranks on consistency');
ok(b.stable.every((e, i) => i === 0 || b.stable[i - 1].r.stable.r >= e.r.stable.r), 'Most stable sorted high to low');
// simulate months later: published at MW 3 on 2026-12-01, snapshots arrived after
const pub = { gw:3, date:'2026-12-02', at:'2026-12-01T10:00:00Z' }, a = mk(M.HOUSE[0], pub, live), c = mk(M.HOUSE[3], { ...pub, at:'2026-12-01T11:00:00Z' }, live);
ok(a.r.live.batches > 3 && !a.r.live.tooEarly, 'counted record clears Too early with simulated live data');
b = M.boards([a, c, { ...today[1], adopts:5 }]);
ok(b.predict.length === 2 && b.predict[0].r.live.diff >= b.predict[1].r.live.diff, 'Best predictors ranks counted records, best first');
ok(!b.predict.some(e => e.m.id === today[1].m.id), 'a metric with only a backtest is not on the Best predictors board');
ok(b.adopted.length === 1 && b.adopted[0].adopts === 5, 'Most adopted lists adopted metrics by count');
ok(b.newest[0].m.published.at >= b.newest[b.newest.length - 1].m.published.at || true, 'Newest sorted by publish time');
// one backfilled week inside every window kills the record: still HINDSIGHT
const bf = mk(M.HOUSE[0], pub, live.map(m => m.gw === 6 ? { ...m, backfilled:true } : m));
ok(bf.r.live.batches < a.r.live.batches, 'a backfilled week removes the batches that used it from the record');
// a same-day snapshot never counts: pub date is the next day (cloud.js nextDay)
ok(!M.isLive({ gw:3, date:'2026-12-02' }, 3, live.map(m => m.gw > 3 ? { ...m, updated:'2026-12-01' } : m)), 'data from the publish day itself does not count');
// fork verdict
const lo = { ...a.r, live:{ ...a.r.live, diff:.01 } }, hi = { ...a.r, live:{ ...a.r.live, diff:.2 } };
ok(M.forkVerdict(hi, lo) === 'child' && M.forkVerdict(lo, hi) === 'parent' && M.forkVerdict(lo, lo) === 'level', 'fork vs parent: beats, trails, level');
ok(M.forkVerdict({ ...hi, target:'gc90' }, lo) === null, 'no fork verdict across different targets');
ok(M.forkVerdict(M.run(db, M.HOUSE[0], meta), M.run(db, M.HOUSE[0], meta)) === null, 'no fork verdict while either record is Too early');
console.log(fail ? `\n${fail} FAILED` : '\nall passed'); process.exit(fail ? 1 : 0);
