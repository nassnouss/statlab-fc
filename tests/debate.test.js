// node tests/debate.test.js  — who faces who in Settle a debate, on the real Stat Sheet.
const fs = require('fs'), path = require('path'), D = require('../debate.js');
const { players } = JSON.parse(fs.readFileSync(path.join(__dirname, '../data.json')));
let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.log('FAIL', m); } else console.log('ok  ', m); };
let s = 7; const rng = () => (s = (s * 16807) % 2147483647) / 2147483647;

const N = 400, drawn = []; let seen = [], soon = 0, back = 0;
for (let i = 0; i < N; i++) {
  const [a, b] = D.pick(players, seen, rng), k = D.key(a.id, b.id);
  if (seen.includes(k)) back++;
  if (seen.slice(-8).some(x => x.split('-').some(id => +id === a.id || +id === b.id))) soon++;
  seen = D.remember(seen, a, b); drawn.push([a, b, k]);
}
ok(drawn.every(([a, b]) => a.id !== b.id && a.p === b.p && a.t !== b.t), 'same position, different clubs, never himself');
const max = Math.max(...players.map(p => p.m));
ok(drawn.every(([a, b]) => a.m >= max / 2 && b.m >= max / 2), 'regular starters only');
ok(new Set(drawn.map(d => d[2])).size >= 150, `plenty of variety (${new Set(drawn.map(d => d[2])).size} different pairs in ${N})`);
ok([1, 2, 3, 4].every(p => drawn.some(([a]) => a.p === p)), 'every position comes up');
ok(back === 0, `a remembered pair never comes back (${back})`);
ok(soon === 0, `nobody returns within 8 debates (${soon})`);
ok(seen.length === 60, 'remembers the last 60 pairs');
const per = (p, k) => p.s[k] / p.m, dials = p => p === 1 ? ['saves', 'clean_sheets', 'recoveries'] : ['goals_scored', 'expected_assists', 'tackles', 'recoveries'];
ok(drawn.every(([a, b]) => dials(a.p).some(k => per(a, k) > per(b, k)) && dials(a.p).some(k => per(b, k) > per(a, k))), 'either player can win every debate');
const every = [1, 2, 3, 4].flatMap(p => D.pairs(players, p)).map(x => D.key(x.a.id, x.b.id));
ok(!!D.pick(players, every, rng), 'still gives a pair when every pair has been seen');
ok(D.pick([], [], rng) === null, 'no players: null, no crash');
console.log(fail ? `${fail} failed` : 'all good'); process.exit(fail ? 1 : 0);
