// node tests/formula.test.js — the formula language: parsing, safety (no eval), evaluation rules, plain English.
const F = require('../formula.js');
let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.log('FAIL', m); } else console.log('ok  ', m); };
const near = (a, b) => Math.abs(a - b) < 1e-9;
// two matches: a home win 2-1 where he started and scored, an away 0-0 off the bench
const rows = [
  { minutes:90, starts:1, goals:1, assists:0, xg:.6, xa:.1, points:8, tackles:2, recoveries:5, goals_conceded:1, home:true, result:'win', opp:'ARS', team_scored:2, team_conceded:1, margin:1 },
  { minutes:30, starts:0, goals:0, assists:1, xg:.1, xa:.3, points:4, tackles:1, recoveries:1, goals_conceded:0, home:false, result:'draw', opp:'IPS', team_scored:0, team_conceded:0, margin:0 },
];
const env = { price:8, ownership:3.2, rankOf: t => ({ ARS:1, IPS:20 })[t] || 10 };
const v = s => F.evaluate(F.parse(s), rows, env);
ok(near(v('goals + assists'), 2), 'totals add up over matches');
ok(near(v('per90(goals + assists)'), 2 / 120 * 90), 'per90 divides by minutes in the same matches');
ok(near(v('per90(goals) where away'), 0), 'where narrows the matches (away: no goals)');
ok(near(v('per90(assists) where away'), 3), 'where also narrows the minutes (1 assist in 30 away minutes = 3 per 90)');
ok(near(v('per_start(points)'), 12), 'per_start');
ok(near(v('per_match(tackles)'), 1.5), 'per_match');
ok(near(v('per_million(points)'), 1.5), 'per_million uses price');
ok(near(v('share(matches where goals + assists >= 1)'), 1) && near(v('share(goals >= 1)'), .5), 'share = how often');
ok(near(v('count(started)'), 1) && near(v('share(sub)'), .5), 'started / sub');
ok(near(v('goals where vs top_half'), 1) && near(v('assists where vs bottom_half'), 1), 'vs top_half uses the table');
ok(near(v('goals where vs ARS'), 1) && near(v('goals where vs ipS'), 0), 'vs a club code');
ok(near(v('points where result = win'), 8) && near(v('points where result != win'), 4) && near(v('points where loss'), 0), 'result conditions');
ok(near(v('points where margin <= 1 and home'), 8) && near(v('points where home or draw'), 12), 'and / or');
ok(near(v('points where not (home or draw)'), 0), 'not with brackets');
ok(near(v('last(1, points)'), 4), 'last(n) keeps the latest matches');
ok(near(v('tackles / 0'), 0), 'dividing by zero gives 0, not Infinity');
ok(near(v('(tackles + recoveries) / max(1, goals_conceded)'), 9), 'max guard');
ok(near(v('-goals + 2 * 3'), 5) && near(v('10 - 2 - 3'), 5) && near(v('12 / 2 / 3'), 2), 'precedence and left-to-right');
ok(near(v('xgi'), 1.1) && near(v('ga'), 2) && near(v('goals_scored'), 1), 'shorthands and FPL names');
ok(near(v('ownership'), 3.2) && near(v('price'), 8), 'ownership and price as inputs');
ok(near(v('2 × 3 − 1 ÷ 1'), 5) && near(v('goals where minutes ≥ 90'), 1), 'phone keyboard symbols');
ok(near(v('per90(assists) where vs bottom_half - per90(goals) where vs top_half'), 3 - 1), 'two conditioned terms subtract (Bully Index shape)');
ok(near(v('points where away / points where home'), .5) && near(v('points where home + 1'), 9) && near(v('points where home + points where away * 2'), 16), 'chained where terms keep normal maths order');
ok(near(v('goals where opponent_top_half'), 1) && near(v('goals where won') , 1) && near(v('assists where lost'), 0), 'friendly aliases: opponent_top_half, won, lost');
const r2 = [{ ...rows[0], opp_rank:15 }, { ...rows[1], opp_rank:null }];
ok(near(F.evaluate(F.parse('goals where vs bottom_half'), r2, env), 1) && near(F.evaluate(F.parse('apps where vs top_half or vs bottom_half'), r2, env), 1), 'opponent rank at match time wins over today; MW1 (no table) is in neither half');
ok(near(v('count(decisive)'), 2), 'decisive: involvement in a draw, or a win by no more than his involvements');
ok(near(F.evaluate(F.parse('count(decisive)'), [{ goals:1, assists:0, result:'win', margin:2 }, { goals:1, result:'loss', margin:1 }], env), 0), 'decisive: not in a 2-goal win with 1 involvement, never in a loss');
ok(near(F.evaluate(F.parse('price_change + ownership_change'), rows, { price_change:.2, ownership_change:1.5 }), 1.7), 'price_change and ownership_change inputs');
for (const bad of ['constructor', '__proto__', 'toString(goals)', 'alert(1)', 'process.exit()', 'goals; 1', '`x`', 'goals[0]', 'this', 'Function("x")'])
  ok(!F.check(bad).ok, 'rejected, never run: ' + bad);
ok(/passes/.test(F.check('per90(passes)').error), 'explains missing FPL stats in one line');
ok(/margin <= 1/.test(F.check('goals where level').error), 'in-match timeline -> suggests margin <= 1');
ok(/condition/.test(F.check('goals + home').error), 'condition word used as a number is explained');
ok(!F.check('per90(goals').ok && !F.check('goals where').ok && !F.check('last(0, goals)').ok && !F.check('max(goals)').ok, 'broken formulas are caught');
ok(!F.check('x'.repeat(500)).ok, 'length cap');
ok(!F.check('('.repeat(60) + 'goals' + ')'.repeat(60)).ok, 'nesting cap');
ok(F.check('per90(tackles + recoveries) where away').text === 'Tackles plus recoveries per 90, only in matches where he played away.', 'plain English line');
ok([...F.uses(F.parse('per90(xgi) / price'))].sort().join() === 'price,xa,xg', 'lists the stats a formula uses');
console.log(fail ? `\n${fail} FAILED` : '\nall passed'); process.exit(fail ? 1 : 0);
