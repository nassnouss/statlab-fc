/* StatLab FC · Guess First, the front page. Show a saying, take a guess, then reveal what past seasons say and how other fans voted.
   Answers are worked out offline from past FPL seasons and written here by hand; `w` says how each was checked.
   v: 'f' False, 't' True, 'e' Too early to say. b: [label, shown value, bar length]. An id is a vote key: never reuse or rename one. */
(function (root) {
'use strict';
const HUNCHES = [
 { id:'old-club', h:"Players always score against their old club",v:'f',s:"They do a bit worse, if anything. Maybe we just remember the ones who score.",b:[["Against his old club","20%",20],["What you'd expect","27%",27]],u:"How often he got a goal or assist",
  w:"208 matches since 2020/21, midfielders and forwards playing 60 minutes or more. “Expected” allows for how good the player is and how tough the opponent is. Only clubs he played for in the Premier League since 2020/21 count."},
 { id:'super-subs', h:"Super subs are real",v:'t',s:"The same players produce more per minute off the bench than when they start.",b:[["Off the bench","0.42",42],["Starting","0.32",32]],u:"Goals and assists per 90 minutes",
  w:"471 player seasons from 2023/24 to 2025/26, midfielders and forwards. We allowed 7 minutes for stoppage time, which FPL doesn't count. Without that, the gap is bigger."},
 { id:'form', h:"He's in form, so he'll deliver again",v:'f',s:"Good players have hot streaks. If the streak itself adds anything, it's tiny.",b:[["After a hot streak","39.2%",39.2],["Same matches, shuffled","38.6%",38.6]],u:"How often he got a goal or assist next time",
  w:"Hot means a goal or assist in at least 2 of his last 3 matches of 60 minutes or more. We found 4,281 cases over six seasons, then mixed up the order of each player's season 300 times to see what luck alone gives."},
 { id:'due-a-goal', h:"He keeps missing chances, so he's due a goal",v:'t',s:"Back the one who keeps getting chances. Goals usually follow.",b:[["No goals, lots of chances","0.31",31],["No goals, few chances","0.24",24]],u:"Goals per 90 minutes over the next 4 Matchweeks",
  w:"Midfielders and forwards with no goal in their last 4 matches, 2023/24 to 2025/26. “Lots of chances” means at least 1 expected goal in those 4. Each is compared with players in the same position who had been getting similar chances before that. 213 checks on 84 players. It is clear for midfielders but not yet for forwards, where we only have 49 checks."},
 { id:'birthday', h:"Players shine in their birthday week",v:'f',s:"Cake makes no difference.",b:[["Birthday week","26.9%",26.9],["What you'd expect","26.7%",26.7]],u:"How often he got a goal or assist",
  w:"379 matches played on a player's birthday or in the six days after it, over six seasons."},
 { id:'final-day', h:"The final day is a goal fest",v:'e',s:"It looks that way, but 60 matches aren't enough to be sure.",b:[["Final day","3.13",31.3],["Every other day","2.88",28.8]],u:"Goals per match",
  w:"Six final days from 2020/21 to 2025/26. Four had more goals than usual and two had fewer."}
];
// The Shuffle: Haaland's 2024/25 matches of 60+ minutes (1 = goal or assist). The others are the same matches in random order.
const SEASONS = ['1000101101111101110011001011001', '1111100010100110001101111101001', '1001001101110010011100011111110', '1110101011010101010011000111011'], REAL = 1;
const V = { f:'False', t:'True', e:'Too early to say' };
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' }[c]));

/* "7 of 10 fans said True". Always shows the count; percentages only once there are 20 votes. */
function voteLine(c) {
  if (!c || !c.n) return '';
  const top = c.yes * 2 >= c.n ? ['True', c.yes] : ['False', c.n - c.yes];
  if (c.n === 1) return 'You are the first to vote on this one.';
  return c.n < 20 ? `${top[1]} of ${c.n} fans said ${top[0]}.` : `${Math.round(top[1] / c.n * 100)}% of ${c.n} fans said ${top[0]}.`;
}
const counted = () => HUNCHES.filter(x => x.v !== 'e');
const score = a => counted().filter(x => a[x.id] === x.v).length;
/* Saved progress, cleaned: a hunch added later simply turns up as the next one to play. */
function clean(s) {
  const a = {}; if (s && s.a) { for (const x of HUNCHES) if (s.a[x.id] === 't' || s.a[x.id] === 'f') a[x.id] = s.a[x.id]; if (Number.isInteger(s.a.shuffle) && SEASONS[s.a.shuffle]) a.shuffle = s.a.shuffle; }
  return { a, open:null };
}
const nextUp = a => (HUNCHES.find(x => !a[x.id]) || {}).id || (a.shuffle == null ? 'shuffle' : 'end');

/* ctx: { load(), save(state), go(screen), vote(id, guess) -> Promise, counts() -> Promise<{id:{yes,n}}> } */
function mount(el, ctx) {
  let st = clean(ctx.load());
  const rows = pick => SEASONS.map((s, i) => { const done = pick != null, tag = done ? 'div' : 'button', nm = 'Season ' + 'ABCD'[i];
    return `<${tag} class="grow${done && i === REAL ? ' real' : ''}" data-p="${i}">${nm}${done ? (i === REAL ? ': the real one' : ': shuffled') : ''}${pick === i ? ' (your pick)' : ''}<span class="gs" aria-hidden="true">${[...s].map(c => `<i${c === '1' ? ' class="y"' : ''}></i>`).join('')}</span></${tag}>`; }).join('');
  const head = () => { const all = [...HUNCHES.map(x => x.id), 'shuffle'], n = all.filter(k => st.a[k] != null).length;
    return `<div class="ghead"><span class="d brand">STATLAB FC</span><span class="gpips" role="img" aria-label="${n} of ${all.length} played">${all.map(k => `<i${st.a[k] != null ? ' class="on"' : ''}></i>`).join('')}</span><button class="gmore" data-go="home">More</button></div>`; };
  function draw(focus) {
    const at = st.open || nextUp(st.a), x = HUNCHES.find(h => h.id === at); let h = '';
    if (x && !st.open) h = `<div class="gsay"><p>Football fans say</p><h1 class="d" tabindex="-1">“${esc(x.h)}”</h1><p>What do you reckon?</p></div><div class="gkits"><button class="gkit d" data-g="f">False</button><button class="gkit t d" data-g="t">True</button></div>`;
    else if (x) { const g = st.a[x.id], max = Math.max(...x.b.map(b => b[2])) * 1.08;
      h = `<div class="gres ${x.v}"><p>“${esc(x.h)}”</p><h1 class="d" tabindex="-1">${V[x.v]}</h1><b>${x.v === 'e' ? `You said ${V[g].toLowerCase()}. Nobody knows yet.` : g === x.v ? 'You called it.' : 'It fooled you.'}</b><p class="gvote" id="gvote" aria-live="polite"></p></div>
      <div class="gbody"><p>${esc(x.s)}</p><p class="gnote">${esc(x.u)}</p>${x.b.map((b, k) => `<div class="gbar${k ? '' : ' m'}"><div><span>${esc(b[0])}</span><b>${esc(b[1])}</b></div><i style="width:${b[2] / max * 100}%"></i></div>`).join('')}<details><summary>How we checked</summary>${esc(x.w)}</details><button class="gpill d" data-n>Next</button></div>`;
    } else if (at === 'shuffle') { const p = st.a.shuffle, done = p != null;
      h = `<div class="gbody"><h1 class="d" tabindex="-1">${done ? (p === REAL ? 'You spotted it' : 'Luck fooled you') : 'Spot the real Haaland'}</h1><p>${done ? 'His longest run was 5 matches in a row. When we shuffled his season 3,000 times, luck gave a run at least that long 61% of the time.' : "One of these is Haaland's 2024/25 season. The others are the same matches in random order. A tall bar is a match with a goal or assist."}</p><div class="grows">${rows(p)}</div>${done ? '<p>Streaks can look special even when they are just luck.</p><p class="gnote">Matches where he played 60 minutes or more.</p><button class="gpill d" data-n>See my score</button>' : ''}</div>`;
    } else { const c = score(st.a), k = counted().length;
      h = `<div class="gbody"><h1 class="d big" tabindex="-1">${c} of ${k} right</h1><p>${c === k ? 'Nothing gets past you.' : c * 2 > k ? 'Not bad. A few football sayings still got you.' : 'Football sayings have you fooled.'}</p>
      <ul class="glist">${HUNCHES.map(y => `<li><button data-o="${y.id}"><span>${esc(y.h)}<small>You said ${V[st.a[y.id]].toLowerCase()}</small></span><span class="d ${y.v}">${y.v === 'e' ? 'Too early' : V[y.v]}</span></button></li>`).join('')}</ul>
      <button class="gpill d" data-go="metrics">Test your own stat</button><button class="gagain" data-r>Play again</button><p class="gnote">Answers are first checks on past Premier League seasons and can change as more matches are played.</p></div>`; }
    el.innerHTML = `<div class="screen gf">${head()}${h}</div>`;
    if (focus) { root.scrollTo && root.scrollTo(0, 0); el.querySelector('h1').focus({ preventScroll:true }); }
    if (x && st.open) showVotes(x.id);
  }
  let voted = Promise.resolve();
  function showVotes(id) { voted.then(() => ctx.counts()).then(c => { const v = document.getElementById('gvote'); if (v && st.open === id && el.contains(v)) v.textContent = voteLine(c[id]); }).catch(() => {}); }   // no server, no line
  el.firstElementChild && (el.innerHTML = '');
  const box = document.createElement('div'); el.append(box); el = box;
  box.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
    if (d.go) return ctx.go(d.go);
    if (d.g) { const id = nextUp(st.a); st.a[id] = d.g; st.open = id; voted = ctx.vote(id, d.g).catch(() => {}); }
    else if (d.p != null) { st.a.shuffle = +d.p; st.open = 'shuffle'; }
    else if (d.o) st.open = d.o;
    else if ('n' in d) st.open = null;
    else if ('r' in d) st = { a:{}, open:null };
    else return;
    ctx.save({ a:st.a }); draw(true);
  });
  draw();
}
const api = { HUNCHES, SEASONS, REAL, voteLine, score, clean, nextUp, mount };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Guess = api;
})(typeof window !== 'undefined' ? window : globalThis);
