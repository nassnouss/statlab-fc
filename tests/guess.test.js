// node tests/guess.test.js - the front page's hunches, scoring, saved progress and vote wording.
const G = require('../guess.js');
let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.log('FAIL', m); } else console.log('ok  ', m); };
const H = G.HUNCHES, ids = H.map(x => x.id);
ok(new Set(ids).size === ids.length && ids.every(i => /^[a-z0-9-]{1,30}$/.test(i)), 'ids are unique and fit the database rule');
ok(H.every(x => ['t', 'f', 'e'].includes(x.v) && x.h && x.s && x.u && x.w && x.b.length === 2 && x.b.every(b => b[2] > 0)), 'every hunch has an answer, a reason, two bars and how it was checked');
ok(H.filter(x => x.v === 't').every(x => x.b[0][2] > x.b[1][2]), 'a True hunch has the longer first bar');
const ones = s => [...s].filter(c => c === '1').length;
ok(G.SEASONS.every(s => s.length === 31 && ones(s) === ones(G.SEASONS[G.REAL])), 'shuffled seasons hold the same matches as the real one');
const right = Object.fromEntries(H.map(x => [x.id, x.v === 'e' ? 't' : x.v]));
ok(G.score(right) === H.filter(x => x.v !== 'e').length, 'Too early hunches never count in the score');
ok(G.nextUp({}) === ids[0] && G.nextUp(right) === 'shuffle' && G.nextUp({ ...right, shuffle:0 }) === 'end', 'plays hunches, then the shuffle, then the score');
ok(Object.keys(G.clean({ a:{ [ids[0]]:'t', gone:'t', shuffle:9 } }).a).join() === ids[0] && G.nextUp(G.clean('junk').a) === ids[0], 'bad saved progress is dropped');
ok(G.voteLine(null) === '' && G.voteLine({ yes:3, n:5 }) === '3 of 5 fans said True.' && G.voteLine({ yes:5, n:20 }) === '75% of 20 fans said False.', 'vote line always shows how many voted');
console.log(fail ? `${fail} failed` : 'all passed'); process.exit(fail ? 1 : 0);
