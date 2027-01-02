/* StatLab FC v1 · core loop: Who's better → The Flip → Lock it in → Receipt. No framework, no build step. */
(() => {
'use strict';

// ---------- model ----------
const DIALS = [
  { k:'goals_scored', label:'Goals', unit:'goal', rw:'scoring goals', big:1, def:1.5, word:'Finisher' },
  { k:'expected_assists', label:'Chances created', sub:'xA', unit:'chance created', rw:'creating chances', big:1, def:1, word:'Creator' },
  { k:'tackles', label:'Tackles', unit:'tackle', rw:'tackling', big:1, def:.5, word:'Ball-Winner' },
  { k:'recoveries', label:'Recoveries', unit:'recovery', rw:'winning the ball back', big:1, def:.5, word:'Ball-Winner' },
  { k:'assists', label:'Assists', unit:'assist', rw:'setting up goals', def:.5, word:'Creator' },
  { k:'expected_goals', label:'Goal threat', sub:'xG', unit:'big chance', rw:'getting into scoring positions', def:.5, word:'Finisher' },
  { k:'clearances_blocks_interceptions', label:'Blocks, clearances, interceptions', unit:'block or clearance', rw:'blocking and clearing', def:0, word:'Wall' },
  { k:'defensive_contribution', label:'Defensive contributions', unit:'defensive contribution', rw:'doing the dirty defensive work', def:0, word:'Wall' },
  { k:'saves', label:'Saves', unit:'save', rw:'making saves', def:0, word:'Safe-Hands' },
  { k:'clean_sheets', label:'Clean sheets', unit:'clean sheet', rw:'keeping clean sheets', def:0, word:'Safe-Hands' },
  { k:'bonus', label:'Bonus points', unit:'bonus point', rw:'big-match moments', def:0, word:'Big-Game' },
  { k:'creativity', label:'Creativity', unit:'creativity point', rw:'pulling the strings', def:0, word:'Creator' },
  { k:'threat', label:'Threat', unit:'threat point', rw:'threatening the goal', def:0, word:'Finisher' },
  { k:'influence', label:'Influence', unit:'influence point', rw:'shaping games', def:0, word:'Big-Game' },
];
const POS = { 1:'Goalkeeper', 2:'Defender', 3:'Midfield', 4:'Forward' };
const DEF_THR = 450, BASE_THR = 450, WMAX = 3;
const defaults = () => Object.fromEntries(DIALS.map(d => [d.k, d.def]));

let DATA, BYID = new Map(), BYNAME = new Map(), SCALE = {};
const S = { screen:'guess', pid:null, tab:'locked', filter:'all', a:null, b:null, w:defaults(), thr:DEF_THR, startLeader:null, flipped:false, more:false, receipt:null };

const $app = document.getElementById('app');
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const per90 = (p,k) => p.m > 0 ? p.s[k] / p.m * 90 : 0;

function buildScales() {
  const q95 = a => { a.sort((x,y)=>x-y); return a.length ? a[Math.min(a.length-1, Math.floor(a.length*.95))] : 1; };
  for (const d of DIALS) {
    const pool = DATA.players.filter(p => p.m >= BASE_THR && (d.k==='saves' ? p.p===1 : d.k==='clean_sheets' ? true : p.p!==1));
    SCALE[d.k] = Math.max(q95(pool.map(p => per90(p,d.k))), 1e-6);
  }
}
function score(p, w) {
  let num = 0, den = 0;
  for (const d of DIALS) { const x = w[d.k]; if (x > 0) { num += x * Math.min(1.5, per90(p,d.k) / SCALE[d.k]); den += x; } }
  return den ? 10 * num / den : 0;
}
const eligible = thr => DATA.players.filter(p => p.m >= thr);
const ranked = (w, thr) => eligible(thr).map(p => [p, score(p,w)]).sort((x,y) => y[1]-x[1]);
const nmFs = (n, big) => { const L = n.length, base = big ? 112 : 56; const f = L <= 6 ? 1 : L <= 8 ? .82 : L <= 10 ? .66 : .54; return `font-size:min(${(base*f).toFixed(0)}px,${(big?24:13)*f}vw)`; };
const isSmall = p => p.m < S.thr;
const fullName = p => p.n;

// ---------- colours ----------
const rgb = h => [1,3,5].map(i => parseInt(h.slice(i,i+2),16));
const dist = (a,b) => { const x=rgb(a), y=rgb(b); return Math.hypot(x[0]-y[0], x[1]-y[1], x[2]-y[2]); };
const lum = h => { const [r,g,b]=rgb(h); return (.299*r+.587*g+.114*b)/255; };
const isLight = h => lum(h) > .6;
function kitPair(ta, tb) {
  const ca = (DATA.teams[ta]||{}).c || '#E2332F';
  let cb = (DATA.teams[tb]||{}).c || '#7DB8E8';
  if (dist(ca, cb) < 130) cb = ['#7DB8E8','#F4F1C9','#E2332F','#C6FF3D'].sort((x,y)=>dist(y,ca)-dist(x,ca))[0];
  return [ca, cb];
}

// ---------- translator ----------
function claimOf(w) {
  const pos = DIALS.filter(d => w[d.k] > 0).sort((a,b) => w[b.k]-w[a.k]).slice(0,2);
  if (!pos.length) return 'Rewards nothing. Bold.';
  return 'Rewards ' + pos.map(d => d.rw).join(' and ');
}
function nameOf(w) {
  const top = DIALS.filter(d => w[d.k] > 0).sort((a,b) => w[b.k]-w[a.k])[0];
  return (top ? top.word : 'Mystery') + ' Index';
}
function credibility(w, thr) {
  const r = ranked(w, thr);
  if (r.length < 10) return { ok:false, why:'Not enough eligible players to judge.' };
  const top10 = r.slice(0,10).map(x => x[0].id);
  const d = ranked(defaults(), thr).slice(0,30).map(x => x[0].id);
  const overlap = top10.filter(id => d.includes(id)).length;
  const gkRule = r[0][0].p === 1 && (w.saves + w.clean_sheets) < .5 * Math.max(...Object.values(w));
  if (gkRule) return { ok:false, why:`A goalkeeper at #1 on a formula that barely values keeping goals out.` };
  if (overlap < 2) return { ok:false, why:'Almost nobody in the Top 10 is a widely recognised performer.' };
  return { ok:true, why:`${overlap} of your Top 10 sit in the obvious Top 30. Bold picks welcome.` };
}

// ---------- flip price ----------
function priceText(a, b) {
  const w = S.w, d0 = defaults();
  const dd = DIALS.map(d => [d, w[d.k] - d0[d.k]]).sort((x,y) => Math.abs(y[1]) - Math.abs(x[1]))[0];
  const lead = S.startLeader === 'a' ? b : a; // the one who takes it after the flip
  const lose = S.startLeader === 'a' ? a : b;
  const head = `To rank <b>${esc(lead.n)} above ${esc(lose.n)}</b>`;
  if (!dd || Math.abs(dd[1]) < .05) return `${head}, you have to believe something strange.`;
  const d = dd[0];
  const ref = DIALS.find(x => x.k !== d.k && w[x.k] > 0 && x.k === 'goals_scored') || DIALS.filter(x => x.k !== d.k && w[x.k] > 0).sort((p,q) => w[q.k]/SCALE[q.k] - w[p.k]/SCALE[p.k])[0];
  if (!ref) return `${head}, you have to value <b class="l">${d.label.toLowerCase()}</b> and nothing else.`;
  if (w[d.k] <= 0) return `${head}, you have to <b class="l">ignore ${d.label.toLowerCase()}</b> altogether.`;
  const r = (w[d.k]/SCALE[d.k]) / (w[ref.k]/SCALE[ref.k]);
  const fmt = r >= 10 ? Math.round(r) : r < .1 ? r.toFixed(2) : r.toFixed(1);
  return r >= 1
    ? `${head}, you have to value a <b class="l">${d.unit} at ${fmt}×</b> a ${ref.unit}.`
    : `${head}, you have to value a <b class="l">${d.unit} at just ${fmt}×</b> a ${ref.unit}.`;
}

// ---------- the debate: a new pair every time (debate.js decides who can face who) ----------
function newPair() {
  const saved = lsGet('sl_pairs', []), seen = Array.isArray(saved) ? saved.filter(k => /^\d+-\d+$/.test(k)) : [];
  const [a, b] = Debate.pick(DATA.players, seen) || DATA.players;
  lsSet('sl_pairs', Debate.remember(seen, a, b));
  return [a, b];
}

// ---------- helpers ----------
const fmtDate = iso => new Date(iso).toLocaleDateString('en-GB', { day:'numeric', month:'short', year:'numeric' }).toUpperCase();
function toast(msg) { const t = document.createElement('div'); t.className='toast'; t.textContent=msg; document.body.append(t); setTimeout(()=>t.remove(), 2600); }
const b64e = o => { const u = new TextEncoder().encode(JSON.stringify(o)); let s=''; u.forEach(c=>s+=String.fromCharCode(c)); return btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,''); };
const b64d = t => { const s = atob(t.replace(/-/g,'+').replace(/_/g,'/')); return JSON.parse(new TextDecoder().decode(Uint8Array.from(s, c=>c.charCodeAt(0)))); };
const hash = str => { let h = 2166136261; for (let i=0;i<str.length;i++){ h ^= str.charCodeAt(i); h = Math.imul(h,16777619); } return (h>>>0) % 1000000; };
const seasonLabel = s => 'PL ' + s.slice(2,4) + '/' + s.slice(5);

// ---------- screens ----------
function setScreen(name) { S.screen = name; render(); window.scrollTo(0,0); }

function render() {
  clearInterval(S.tick);
  ({ guess:renderGuess, home:renderHome, pair:renderPair, flip:renderFlip, lock:renderLock, receipt:renderReceipt, takes:renderTakes, hot:renderHot, duels:renderDuels, player:renderPlayer, metrics:renderMetrics, metric:renderMetric, author:renderAuthor })[S.screen]();
}

function kitStyle(c) { return `background-color:${c};`; }

function renderPair() {
  const a = BYID.get(S.a), b = BYID.get(S.b);
  const [ca, cb] = kitPair(a.t, b.t);
  $app.innerHTML = `
  <div class="screen" id="pair">
    <button class="kit half ${isLight(ca)?'dark':''}" style="${kitStyle(ca)}" data-pick="a" aria-label="Change first player: ${esc(a.n)}">
      <span class="top"><span>HOT PAIR · MW${mwNow()}</span></span>
      <span><span class="tag">${esc(DATA.teams[a.t].n.toUpperCase())} · ${POS[a.p].toUpperCase()} ⌄</span><span class="nm d" style="${nmFs(a.n,1)}">${esc(a.n)}</span></span>
    </button>
    <button class="kit half ${isLight(cb)?'dark':''}" style="${kitStyle(cb)};padding:104px 24px 116px" data-pick="b" aria-label="Change second player: ${esc(b.n)}">
      <span><span class="nm d" style="${nmFs(b.n,1)}">${esc(b.n)}</span><span class="tag">${esc(DATA.teams[b.t].n.toUpperCase())} · ${POS[b.p].toUpperCase()} ⌄</span></span>
    </button>
    <button class="d brand ${isLight(ca)?'dark':''}" id="tohome" aria-label="Back to Home">← STATLAB FC</button>
    <div class="stampv d" style="top:50%">WHO'S BETTER?</div>
    <div class="actions"><div class="howrow"><button class="howbtn" id="how" aria-haspopup="dialog"><b>?</b> HOW IT WORKS</button><button class="howbtn" id="newpair"><b aria-hidden="true">↻</b> NEW PAIR</button></div><button class="pill lime d" id="settle" style="background:var(--night)">SETTLE IT <span style="font-family:system-ui">→</span></button></div>
  </div>`;
  $app.querySelectorAll('[data-pick]').forEach(el => el.onclick = () => openPicker(el.dataset.pick));
  document.getElementById('settle').onclick = startFlip;
  document.getElementById('tohome').onclick = () => setScreen('home');
  document.getElementById('how').onclick = openGuide;
  document.getElementById('newpair').onclick = () => { [S.a, S.b] = newPair().map(p => p.id); renderPair(); document.getElementById('newpair').focus({ preventScroll:true }); };
  if (!localStorage.getItem('sl_guide')) setTimeout(openGuide, 700);
}

const GUIDE = [
  ['WHO\u2019S BETTER?', 'Two players are on the pitch. Tap a kit to swap either one, then hit SETTLE IT.'],
  ['THE FLIP', 'Drag the sliders for goals, assists, tackles and more. Keep going until the order flips. The price shows what you\u2019d have to believe.'],
  ['LOCK IT IN', 'Happy with your formula? Slide the bolt all the way across, add a handle, and your take is sealed.'],
  ['THE RECEIPT', 'Share the card. Your track record builds as weeks pass, and Replay shows how it would have done on past matchweeks.']
];
function openGuide() {
  try { localStorage.setItem('sl_guide', '1'); } catch {}
  if (document.querySelector('.sheet')) return;
  const el = document.createElement('div'); el.className = 'sheet';
  el.innerHTML = `<div class="in guide" role="dialog" aria-label="How it works"><div class="grab"></div>
    <div class="d gh">HOW IT WORKS</div>
    <ol class="steps">${GUIDE.map((g,i) => `<li><span class="d n">${i+1}</span><span><b class="d">${g[0]}</b>${g[1]}</span></li>`).join('')}</ol>
    <button class="pill lime d" id="gok">GOT IT <span style="font-family:system-ui">\u2192</span></button></div>`;
  document.body.append(el);
  const close = () => { el.remove(); document.removeEventListener('keydown', esc); };
  const esc = e => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', esc);
  el.onclick = e => { if (e.target === el) close(); };
  el.querySelector('#gok').onclick = close; el.querySelector('#gok').focus();
}

function startFlip() {
  // a fresh debate: nothing carries over from an abandoned Counter, Remix or draft
  S.counter = null; S.remix = null; S.draftId = null; S.draftName = null; S.thr = DEF_THR;
  S.w = defaults(); S.more = false; S.backTo = 'pair';
  const a = BYID.get(S.a), b = BYID.get(S.b);
  S.startLeader = score(a, S.w) >= score(b, S.w) ? 'a' : 'b';
  S.flipped = false;
  setScreen('flip');
}

function renderFlip() {
  const a = BYID.get(S.a), b = BYID.get(S.b);
  const [ca, cb] = kitPair(a.t, b.t);
  const dial = d => `
    <label class="dial"><span class="r"><span>${esc(d.label)}${d.sub?` <small style="display:inline;margin:0">(${d.sub})</small>`:''}</span><b data-val="${d.k}">${S.w[d.k].toFixed(1)}×</b></span>
    <input type="range" min="0" max="${WMAX}" step="0.1" value="${S.w[d.k]}" data-k="${d.k}" style="--v:${S.w[d.k]/WMAX*100}%" aria-label="${esc(d.label)} weight"></label>`;
  $app.innerHTML = `
  <div class="screen" id="flip">
    <div class="tug">
      <div class="side a ${isLight(ca)?'dark':''}" style="${kitStyle(ca)};${isLight(ca)?'color:var(--night)':''}"><span class="nm d" style="${nmFs(a.n)}">${esc(a.n)}</span><span class="sc" id="sa"></span></div>
      <div class="side b" style="${kitStyle(cb)};${isLight(cb)?'color:var(--night)':''}"><span class="nm d" style="${nmFs(b.n)}">${esc(b.n)}</span><span class="sc" id="sb"></span></div>
      <div class="line" id="line"></div>
      <button class="back" id="back" style="${isLight(ca)?'color:var(--night)':''}">← BACK</button>
      <div class="flipped d hidden" id="flipped"></div>
    </div>
    <div class="pricebox" id="price" aria-live="polite"></div>
    <div id="warn"></div>
    <div class="dials">${DIALS.filter(d=>d.big).map(dial).join('')}</div>
    <button class="more" id="more">${S.more?'− fewer dials':'+ '+(DIALS.length-4)+' more dials'}</button>
    <div class="dials ${S.more?'':'hidden'}" id="moreDials" style="margin-top:0">
      ${DIALS.filter(d=>!d.big).map(dial).join('')}
      <label class="dial"><span class="r"><span>Minimum minutes</span><b id="thrv">${S.thr}</b></span>
        <input type="range" min="90" max="900" step="45" value="${S.thr}" id="thr" style="--v:${(S.thr-90)/810*100}%" aria-label="Minimum minutes">
        <small>Below this a player is stamped SMALL SAMPLE and left out of Top 5s.</small></label>
    </div>
    <div class="flipfoot">
      <button class="pill white d" id="lock">LOCK IT IN</button>
      <button class="reset" id="savedraft">Save as a draft</button>
      <button class="reset" id="reset">Reset the dials</button>
    </div>
  </div>`;
  const root = $app;
  root.querySelectorAll('input[data-k]').forEach(inp => inp.oninput = () => {
    const k = inp.dataset.k; S.w[k] = parseFloat(inp.value); inp.style.setProperty('--v', S.w[k]/WMAX*100+'%');
    root.querySelector(`[data-val="${k}"]`).textContent = S.w[k].toFixed(1)+'×'; update();
  });
  document.getElementById('thr').oninput = e => { S.thr = +e.target.value; e.target.style.setProperty('--v',(S.thr-90)/810*100+'%'); document.getElementById('thrv').textContent=S.thr; update(); };
  document.getElementById('more').onclick = () => { S.more = !S.more; document.getElementById('moreDials').classList.toggle('hidden', !S.more); document.getElementById('more').textContent = S.more?'− fewer dials':'+ '+(DIALS.length-4)+' more dials'; };
  document.getElementById('back').onclick = () => setScreen(S.backTo || 'pair');
  document.getElementById('reset').onclick = () => { S.w = defaults(); S.thr = DEF_THR; S.flipped=false; renderFlip(); };
  document.getElementById('lock').onclick = () => setScreen('lock');
  document.getElementById('savedraft').onclick = () => { saveDraft(); toast('Saved. Find it in My takes › Drafts.'); };
  update(true);
}

function update(first) {
  const a = BYID.get(S.a), b = BYID.get(S.b);
  const sa = score(a,S.w), sb = score(b,S.w);
  const leader = sa >= sb ? 'a' : 'b';
  const flipped = leader !== S.startLeader;
  const share = (sa+sb) ? Math.min(.8, Math.max(.2, sa/(sa+sb))) : .5;
  const q = id => document.getElementById(id);
  q('line').style.left = share*100+'%';
  $app.querySelector('.side.a').style.width = share*100+'%';
  $app.querySelector('.side.b').style.width = (1-share)*100+'%';
  q('sa').textContent = sa.toFixed(2); q('sb').textContent = sb.toFixed(2);
  const fl = q('flipped');
  if (flipped) {
    fl.textContent = `FLIPPED · ${(leader==='a'?a:b).n.toUpperCase()} TAKES IT`;
    fl.classList.remove('hidden');
    if (!S.flipped) { fl.classList.remove('go'); void fl.offsetWidth; fl.classList.add('go'); if (navigator.vibrate) navigator.vibrate(30); }
    q('price').innerHTML = priceText(a,b);
  } else {
    fl.classList.add('hidden');
    q('price').innerHTML = `<b>${esc((leader==='a'?a:b).n)}</b> leads, ${Math.abs(sa-sb).toFixed(2)} clear. Drag the dials to see what you'd have to believe to flip it.`;
  }
  S.flipped = flipped;
  const smalls = [a,b].filter(isSmall);
  q('warn').innerHTML = smalls.length ? `<div class="warn">SMALL SAMPLE: ${smalls.map(p=>esc(p.n)+' ('+p.m+' min)').join(', ')}. Salt, please.</div>` : '';
}

// ---------- picker ----------
function openPicker(which, onPick) {
  const base = ranked(defaults(), 0).map(x => x[0]);
  base.sort((x,y) => (x.m >= DEF_THR ? 0 : 1) - (y.m >= DEF_THR ? 0 : 1));
  const el = document.createElement('div'); el.className = 'sheet';
  el.innerHTML = `<div class="in" role="dialog" aria-label="Pick a player"><div class="grab"></div>
    <input type="search" placeholder="Search a player or club" autocomplete="off" aria-label="Search players"><div class="plist"></div></div>`;
  document.body.append(el);
  const inp = el.querySelector('input'), list = el.querySelector('.plist');
  const draw = () => {
    const q = norm(inp.value.trim());
    const rows = base.filter(p => !q || norm(p.n+' '+p.fn+' '+p.ln+' '+DATA.teams[p.t].n).includes(q)).slice(0, 60);
    list.innerHTML = rows.length ? rows.map(p => `<button class="prow ${p.m<DEF_THR?'small':''}" data-id="${p.id}"><i style="background:${DATA.teams[p.t].c}"></i><span class="n">${esc(p.n)}${p.m<DEF_THR?'<span class="ss">SMALL SAMPLE</span>':''}</span><span class="m">${esc(DATA.teams[p.t].s)} · ${POS[p.p].slice(0,3).toUpperCase()}</span></button>`).join('')
      : `<p class="sub" style="padding:14px 4px">Nobody by that name in the Stat Sheet. Check the spelling, pundit.</p>`;
  };
  draw(); inp.oninput = draw;
  const close = () => el.remove();
  el.onclick = e => { if (e.target === el) close(); };
  el.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
  list.onclick = e => {
    const r = e.target.closest('[data-id]'); if (!r) return;
    const id = +r.dataset.id, other = which === 'a' ? 'b' : 'a';
    if (onPick) { close(); onPick(id); return; }
    if (id === S[other]) { toast('Pick two different players. Even Route One needs a pair.'); return; }
    S[which] = id; close(); render();
  };
  setTimeout(() => inp.focus(), 50);
}

// ---------- lock ----------
const lockOutcome = w => S.counter ? S.counter.outcome : Grade.suggestOutcome(w);  // a duel is graded exactly like the take it answers
function renderLock() {
  const cred = credibility(S.w, S.thr);
  const claim = claimOf(S.w);
  const nm = S.draftName || nameOf(S.w);
  S.draftName = nm;
  $app.innerHTML = `
  <div class="screen" id="lock">
    <div class="lockwrap">
      <div class="top"><span class="d" style="font-size:22px;letter-spacing:.02em">LOCK IT IN</span><button id="lback" style="color:var(--mute)">← back to the dials</button></div>
      <label class="namel">NAME YOUR TAKE<input type="text" id="nm" value="${esc(nm)}" maxlength="28" autocomplete="off"></label>
      <div class="chips">
        <span>${esc(claim)}</span><span>${seasonLabel(DATA.season)} · MW${DATA.gw}</span><span>${S.thr} min+</span>
        <span>Graded on ${OUT_SHORT[lockOutcome(S.w)]}, 4 MWs</span><span class="hl">vs ${Grade.BASELINES[lockOutcome(S.w)].label.toLowerCase()}</span>${S.counter ? `<span class="hl">DUEL vs @${esc(S.counter.by)}</span>` : ''}${S.remix ? `<span class="hl">REMIX OF @${esc(S.remix.by)}</span>` : ''}
        <span class="${cred.ok?'hl':'bad'}" title="${esc(cred.why)}">${cred.ok?'CREDIBLE':'SUSPICIOUS'}</span>
      </div>
      <div style="font-size:12px;color:var(--mute)">${esc(cred.why)}</div>
      <div class="bolt" id="bolt"><div class="fill" id="bfill"></div><span class="lbl d">LOCK IT IN</span>
        <button class="knob" id="knob" aria-label="Slide to lock it in. Or press Enter."><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#07101F" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg></button></div>
      <div class="center lime" style="font-size:12px;letter-spacing:.14em">SLIDE ALL THE WAY. NO TAKE-BACKS.</div>
      <div class="center" style="font-size:13px;color:var(--mute);line-height:1.5">Changes after this make a v2.<br>Bold. Let's see if it ages well.</div>
    </div></div>`;
  document.getElementById('nm').oninput = e => S.draftName = e.target.value;
  document.getElementById('lback').onclick = () => setScreen('flip');
  const bolt = document.getElementById('bolt'), knob = document.getElementById('knob'), fill = document.getElementById('bfill');
  let drag = null, x = 0;
  const maxX = () => bolt.clientWidth - 64 - 12;
  const set = v => { x = Math.max(0, Math.min(maxX(), v)); knob.style.transform = `translateX(${x}px)`; fill.style.width = (64 + x) + 'px'; };
  knob.onpointerdown = e => { drag = { sx: e.clientX, x0: x }; knob.setPointerCapture(e.pointerId); };
  knob.onpointermove = e => { if (drag) set(drag.x0 + e.clientX - drag.sx); };
  const end = () => { if (!drag) return; const moved = Math.abs(x - drag.x0); drag = null;
    if (x >= maxX() * .92) { set(maxX()); confirmLock(); } else { knob.style.transition = 'transform .25s'; fill.style.transition='width .25s'; set(0); setTimeout(()=>{knob.style.transition='';fill.style.transition='';},300); if (!moved) toast('Slide it across. Or press Enter.'); } };
  knob.onpointerup = end; knob.onpointercancel = end;
  knob.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); set(maxX()); confirmLock(); } };
}

async function confirmLock() {
  let handle = localStorage.getItem('sl_handle');
  if (Cloud.on) {
    try { handle = await Cloud.handle(); if (handle) localStorage.setItem('sl_handle', handle); }
    catch { toast("Couldn't reach the server. Saving this take on this device only."); return doLock(handle || 'anon', true); }
  }
  if (handle) return doLock(handle);
  const el = document.createElement('div'); el.className = 'sheet';
  el.innerHTML = `<div class="in" role="dialog" aria-label="Put your name on it"><div class="grab"></div>
    <p class="sub">Put a name on it. Pick a handle. Nobody needs your email.</p>
    <input type="text" id="hd" placeholder="yourhandle" maxlength="20" autocomplete="off" autocapitalize="none" aria-label="Handle">
    <button class="pill lime d" id="hgo">LOCK IT IN</button>
    <p style="font-size:11px;margin:10px 0 0;color:#46506a">${Cloud.on ? 'Your handle is yours for good, and every take you lock is saved for anyone with the link. Keep using this browser to stay signed in.' : 'Accounts come later. For now your handle lives on this device and in the Receipt link.'}</p></div>`;
  document.body.append(el);
  let busy = false;
  const go = async () => { if (busy) return; const h = document.getElementById('hd').value.trim().replace(/^@+/,'').replace(/[^\w.]/g,'').slice(0,20); if (!h) { toast('A handle, please. Even a pundit has a name.'); return; }
    if (Cloud.on) { busy = true; try { if (await Cloud.claim(h) === 'taken') { busy = false; toast(`@${h} is taken. Pick another.`); return; } } catch { busy = false; toast("Couldn't reach the server. Try again in a moment."); return; } }
    localStorage.setItem('sl_handle', h); el.remove(); doLock(h); };
  document.getElementById('hgo').onclick = go;
  document.getElementById('hd').onkeydown = e => { if (e.key==='Enter') go(); };
  el.onclick = e => { if (e.target === el) { el.remove(); renderLock(); } };
  setTimeout(() => document.getElementById('hd').focus(), 80);
}

async function doLock(handle, localOnly) {
  const r = ranked(S.w, S.thr);
  const top = r.slice(0,5);
  const [c1, c2] = kitPair(top[0][0].t, top[1][0].t);
  const w = {}; DIALS.forEach(d => { if (S.w[d.k] > 0) w[d.k] = +S.w[d.k].toFixed(1); });
  const rc = { v:1, name:(S.draftName||nameOf(S.w)).trim() || nameOf(S.w), by:handle, at:new Date().toISOString(),
    season:DATA.season, gw:DATA.gw, upd:DATA.updated, thr:S.thr, w, claim:claimOf(S.w), cred:credibility(S.w,S.thr).ok,
    cols:[c1,c2], top: top.map(([p,s]) => [p.n, p.t, +s.toFixed(2)]), cmp:[S.a,S.b], outcome:lockOutcome(w) };
  if (S.counter) rc.counterOf = S.counter.sid;
  if (S.remix) rc.remix = S.remix;
  let saved = rc;
  if (Cloud.on && !localOnly) {
    try { saved = await Cloud.save(rc); }
    catch { saved = rc; toast("Couldn't save to the server. This take lives on this device and in its link."); }
  }
  saved.id = hash(JSON.stringify([saved.name, saved.by, saved.at, saved.w]));
  const enc = b64e(saved);
  try { const k = JSON.parse(localStorage.getItem('sl_takes')||'[]'); k.unshift(enc); localStorage.setItem('sl_takes', JSON.stringify(k.slice(0,50))); } catch {}
  dropDraft(S.draftId); S.draftId = null; S.remix = null; if (saved.sid) S.justLocked = { sid: saved.sid, t: Date.now() }; feed = null;
  S.draftName = null; S.counter = null; S.receipt = saved;
  history.pushState(null, '', linkHash(saved));
  setScreen('receipt');
}

// ---------- receipt ----------
const OUT_SHORT = { gc90:'G+A per 90', xgxa90:'xG+xA per 90', cs90:'clean sheets per 90', minutes:'minutes' };
const outOf = rc => rc.outcome || 'gc90';           // receipts locked before this existed were graded on G+A
const baseName = rc => Grade.BASELINES[outOf(rc)].label.toLowerCase();  // e.g. "plain clean sheets"
const idStr = id => String(id).padStart(6, '0');
const linkHash = rc => rc.sid ? '#t=' + rc.sid : '#r=' + b64e(rc);
const shareUrl = rc => location.origin + location.pathname + linkHash(rc);

function renderReceipt() {
  S.counter = null;
  const rc = S.receipt;
  const [c1, c2] = rc.cols;
  const graded = Math.max(0, DATA.gw - rc.gw);
  const formula = Object.entries(rc.w).map(([k,v]) => `${v.toFixed(1)}× ${DIALS.find(d=>d.k===k).label.toLowerCase()}`).join(' + ');
  const mine = !!rc.by && rc.by === localStorage.getItem('sl_handle');
  $app.innerHTML = `
  <div class="screen" id="receipt"><div class="rwrap">
    <article class="rcard">
      <div class="rhead" style="background:linear-gradient(115deg,${c1} 0 62%,${c2} 62% 100%);color:${isLight(c1)?'#07101F':'#fff'}">
        <div class="t"><span>${esc(rc.name.toUpperCase())}</span><span style="color:#07101F">No. ${idStr(rc.id)}</span></div>
        <div><div style="font-size:11px;letter-spacing:.14em">#1 ON THIS FORMULA</div><div class="nm d">${plink(rc.top[0][0], rc.top[0][1])}</div></div>
        </div>
      <div class="rbody">
        <span class="badge">LOCKED IN ${fmtDate(rc.at)}</span><span id="archb"></span>${rc.remix ? `<div class="remixof">REMIX OF ${rc.remix.sid ? `<a href="#t=${esc(rc.remix.sid)}">@${esc(rc.remix.by)}</a>` : `@${esc(rc.remix.by)}`}</div>` : ''}
        <div class="claim d">${esc(rc.claim)}</div>
        ${rc.top.slice(1).map((t,i) => `<div class="row"><b>${i+2}</b><span>${plink(t[0], t[1])}</span><span style="color:var(--mute)">${esc(t[1])}</span><span>${t[2].toFixed(2)}</span></div>`).join('')}
      </div>
      <details class="rformula"><summary>Show the formula</summary>${esc(formula)}. Players need ${rc.thr}+ minutes. Scored per 90 on ${seasonLabel(rc.season)} data up to GW${rc.gw}.</details>
      <div class="rfoot"><span id="rec"><b>TRACK RECORD</b><br>Too early · ${Math.min(graded,3)} of 3 weeks in<br>vs ${baseName(rc)}</span>
        <span style="text-align:right">@${esc(rc.by)}<br><b>${esc(location.host||'statlab.fc')}</b></span></div>
    </article>
    <div id="undo"></div>
    <section class="replay"><button class="d o" id="rpb">REPLAY ON PAST WEEKS</button><div id="rpo"></div></section>
    <section class="duels" id="duel"></section>
    <div class="center" style="font-size:12px;color:var(--mute)">Saves as 1080×1350. ${rc.sid ? 'Saved for good. The link opens this card anywhere.' : 'The link rebuilds this card anywhere.'}</div>
    <div class="sharegrid"><button class="d" id="wa">WHATSAPP</button><button class="d" id="sh">SHARE</button><button class="d o" id="sv">SAVE</button></div>
    <div class="links"><button id="counter">${rc.sid && mine ? 'Dare a mate to counter it →' : 'Counter it →'}</button><button id="remix">Remix it</button><button id="own">${mine?'Done':'Make your own take'}</button>${mine ? '<button id="mytakes">My takes</button>' : ''}</div>
  </div><div class="foot">Stat Sheet: Fantasy Premier League data via vaastav/Fantasy-Premier-League, ${esc(rc.upd)}. Hobby project, not affiliated with the Premier League.</div></div>`;
  fillRecord(rc); fillDuel(rc); fillUndo(rc); fillArchived(rc);
  document.getElementById('rpb').onclick = () => replayView(rc);
  document.getElementById('wa').onclick = () => { endUndo(rc); window.open('https://wa.me/?text=' + encodeURIComponent(`${rc.name}: ${rc.claim}. #1 is ${rc.top[0][0]}. Locked in ${fmtDate(rc.at)}. Counter it: ${shareUrl(rc)}`), '_blank', 'noopener'); };
  document.getElementById('sh').onclick = () => { endUndo(rc); shareCard(rc); };
  document.getElementById('sv').onclick = async () => { endUndo(rc); const blob = await cardBlob(rc); download(blob, `statlab-${idStr(rc.id)}.png`); };
  document.getElementById('counter').onclick = () => counterIt(rc);
  document.getElementById('remix').onclick = () => remixIt(rc);
  document.getElementById('own').onclick = () => { S.counter = null; history.pushState(null,'',location.pathname); S.receipt = null; setScreen('home'); };
  document.getElementById('mytakes')?.addEventListener('click', () => { history.pushState(null, '', location.pathname); S.tab = 'locked'; setScreen('takes'); });
}

// Undo bar (SPEC 4.2): 5 minutes after locking in, owner only, ended at once by sharing. The database enforces all of it.
async function endUndo(rc) {
  const bar = document.getElementById('undo'); if (bar) bar.innerHTML = '';
  clearInterval(S.tick);
  if (rc.sid && Cloud.on) { try { await Cloud.markShared(rc.sid); } catch {} }
}
async function fillUndo(rc) {
  const bar = document.getElementById('undo'); if (!bar || !rc.sid || !Cloud.on) return;
  try {
    const just = S.justLocked && S.justLocked.sid === rc.sid;
    const born = just ? S.justLocked.t : Date.parse(rc.at);       // a take just locked uses this device's clock, so skew can't shrink the bar
    const until = born + UNDO_MS; if (Date.now() >= until) return;
    const u = await Cloud.me(); if (!u || rc.uid !== u || await Cloud.isShared(rc.sid) || S.receipt !== rc) return;
    bar.innerHTML = `<div class="undobar"><span>Changed your mind? You have <b id="uleft">${mmss(until - Date.now())}</b> to undo. Sharing it ends the window.</span><button id="undob" class="d">UNDO</button></div>`;
    S.tick = setInterval(() => { const l = until - Date.now(); if (l <= 0) { clearInterval(S.tick); bar.innerHTML = ''; } else { const n = document.getElementById('uleft'); if (n) n.textContent = mmss(l); } }, 1000);
    document.getElementById('undob').onclick = async () => {
      try { await Cloud.undo(rc.sid); clearInterval(S.tick); const d = doUndoLocal(rc); S.receipt = null; openDraft(d); toast('Back in your drafts. Nothing was posted.'); }
      catch (e) { toast(e && e.message ? e.message : 'Could not undo that.'); }
    };
  } catch {}
}
async function fillArchived(rc) {
  const el = document.getElementById('archb'); if (!el || !rc.sid || !Cloud.on) return;
  try { if (await Cloud.isArchived(rc.sid)) el.innerHTML = ' <span class="badge arch">ARCHIVED</span>'; } catch {}
}

function download(blob, name) { const u = URL.createObjectURL(blob), a = document.createElement('a'); a.href=u; a.download=name; document.body.append(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(u),2000); }

async function shareCard(rc) {
  const blob = await cardBlob(rc), file = new File([blob], `statlab-${idStr(rc.id)}.png`, { type:'image/png' });
  const data = { title: rc.name, text: `${rc.name}: ${rc.claim}. Counter it:`, url: shareUrl(rc) };
  try {
    if (navigator.canShare && navigator.canShare({ files:[file] })) await navigator.share({ ...data, files:[file] });
    else if (navigator.share) await navigator.share(data);
    else { download(blob, file.name); try { await navigator.clipboard.writeText(data.url); toast('Card saved. Link copied.'); } catch { toast('Card saved.'); } }
  } catch (e) { if (e.name !== 'AbortError') toast('Sharing failed. Use Save instead.'); }
}

async function cardBlob(rc) {
  await Promise.all(['900 100px "Big Shoulders Display"','600 30px "Azeret Mono"','400 30px "Azeret Mono"'].map(f => document.fonts.load(f)));
  const W = 1080, H = 1350, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'), D = '"Big Shoulders Display","Arial Narrow",sans-serif', M = '"Azeret Mono",monospace';
  g.fillStyle = '#07101F'; g.fillRect(0,0,W,H);
  // pitch stripes + floodlights
  for (let i=0;i<12;i++){ g.fillStyle = i%2?'#0c2a1a':'#0f3220'; g.fillRect(i*90, H*.74, 90, H*.26); }
  for (const [x,dir] of [[0,1],[W,-1]]) { const gr = g.createRadialGradient(x,0,0,x,0,900); gr.addColorStop(0,'rgba(244,241,201,.2)'); gr.addColorStop(1,'rgba(244,241,201,0)'); g.fillStyle = gr; g.fillRect(0,0,W,900); }
  // header split
  const hx = 70, hy = 70, hw = W - 140, hh = 420;
  g.save(); g.beginPath(); g.roundRect(hx,hy,hw,hh,40); g.clip();
  const [c1,c2] = rc.cols; const split = hx + hw*.62, sk = 60;
  g.fillStyle = c1; g.fillRect(hx,hy,hw,hh);
  g.fillStyle = c2; g.beginPath(); g.moveTo(split+sk,hy); g.lineTo(hx+hw,hy); g.lineTo(hx+hw,hy+hh); g.lineTo(split-sk,hy+hh); g.closePath(); g.fill();
  g.restore();
  const tc = isLight(c1) ? '#07101F' : '#fff';
  g.fillStyle = tc; g.font = `600 26px ${M}`; g.textBaseline = 'alphabetic';
  g.fillText(rc.name.toUpperCase(), hx+36, hy+64);
  g.textAlign = 'right'; g.fillStyle = '#07101F'; g.fillText('No. ' + idStr(rc.id), hx+hw-36, hy+64);
  g.textAlign = 'left'; g.fillStyle = tc; g.font = `400 24px ${M}`; g.fillText('#1 ON THIS FORMULA', hx+36, hy+hh-218);
  g.font = `900 190px ${D}`; fitText(g, rc.top[0][0].toUpperCase(), hx+36, hy+hh-40, hw-72, 190, D);
  // badge
  const bt = 'LOCKED IN ' + fmtDate(rc.at); g.font = `600 24px ${M}`; const bw = g.measureText(bt).width + 40;
  g.fillStyle = '#C6FF3D'; g.beginPath(); g.roundRect(hx+hw-bw-30, hy+hh+22, bw, 52, 26); g.fill();
  g.fillStyle = '#07101F'; g.fillText(bt, hx+hw-bw-10, hy+hh+57);
  // claim
  g.fillStyle = '#F4F1C9'; g.font = `900 92px ${D}`; wrap(g, rc.claim.toUpperCase(), hx, hy+hh+170, hw, 88, 3);
  // list
  let y = 875; g.font = `600 36px ${M}`;
  rc.top.slice(1).forEach((t,i) => {
    g.fillStyle = '#C6FF3D'; g.textAlign='left'; g.fillText(String(i+2), hx, y);
    g.fillStyle = '#fff'; g.fillText(trunc(g, t[0], 520), hx+60, y);
    g.fillStyle = '#D8DEE8'; g.font = `400 30px ${M}`; g.fillText(t[1], hx+640, y);
    g.textAlign='right'; g.font = `600 36px ${M}`; g.fillStyle = '#fff'; g.fillText(t[2].toFixed(2), hx+hw, y); g.textAlign='left'; y += 70;
  });
  // footer
  g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(hx, 1160, hw, 2);
  g.fillStyle = '#fff'; g.font = `600 28px ${M}`; g.fillText('TRACK RECORD', hx, 1212);
  g.fillStyle = '#D8DEE8'; g.font = `400 26px ${M}`; g.fillText('Too early · vs ' + baseName(rc), hx, 1254);
  g.textAlign = 'right'; g.fillStyle = '#fff'; g.font = `600 28px ${M}`; g.fillText('@' + rc.by, hx+hw, 1212);
  g.fillStyle = '#C6FF3D'; g.font = `900 44px ${D}`; g.fillText('STATLAB FC', hx+hw, 1262); g.textAlign = 'left';
  return new Promise(res => c.toBlob(res, 'image/png'));
}
function fitText(g, t, x, y, maxW, size, fam) { let s = size; while (s > 40) { g.font = `900 ${s}px ${fam}`; if (g.measureText(t).width <= maxW) break; s -= 6; } g.fillText(t, x, y); }
function trunc(g, t, maxW) { while (g.measureText(t).width > maxW && t.length > 3) t = t.slice(0,-2); return t; }
function wrap(g, text, x, y, maxW, lh, maxLines) {
  const words = text.split(' '); let line = '', n = 0;
  for (const w of words) { const test = line ? line + ' ' + w : w;
    if (g.measureText(test).width > maxW && line) { g.fillText(line, x, y + n*lh); line = w; if (++n >= maxLines) return; } else line = test; }
  g.fillText(line, x, y + n*lh);
}

// ---------- replay (hindsight only: never counted, never ranked) ----------
const OUT_NAMES = { gc90:'Goals + assists per 90', xgxa90:'xG + xA per 90', cs90:'Clean sheets per 90 (GK and defenders)' };
async function replayView(rc, pick) {
  const outcome = pick || rc.outcome || Grade.suggestOutcome(rc.w), auto = !pick && !rc.outcome;
  rc = { ...rc, outcome };
  const el = document.getElementById('rpo'); el.innerHTML = '<p class="rpn">Rewinding the tape…</p>';
  try {
    const dir = `snapshots/${rc.season}/`, idx = await (await fetch(dir + 'index.json', { cache:'no-cache' })).json();
    const snaps = (await Promise.all(idx.snapshots.map(n => fetch(dir + n + '.json').then(r => r.json())))).sort((a,b) => a.gw - b.gw);
    const rows = Grade.replay(DIALS, rc, snaps);
    el.innerHTML = `<div class="rpbox"><div class="rpstamp d">HINDSIGHT · NOT COUNTED</div>
      <details class="rpwhy" open><summary>What is this?</summary>
        <p>We re-ran your formula as if you had locked it in at an earlier week, then checked how its Top 10 did over the next few weeks.</p>
        <p><b>Your formula</b> = how many of your Top 10 beat the median player. <b>The plain list</b> = the same test for a simple list with no formula (goals + assists, or clean sheets for defensive formulas). It picks as many players from each position as you did, so nobody gains from an easier position. Higher is better.</p>
        <p><b>Outcome</b> = the scoreboard that decides if a pick did well: <select id="rpo-sel" aria-label="Outcome">${Object.entries(OUT_NAMES).map(([k,v]) => `<option value="${k}"${k===outcome?' selected':''}>${v}${auto&&k===outcome?' (auto)':''}</option>`).join('')}</select> Defensive formulas are auto-matched to clean sheets, since goals and assists are unfair to defenders.</p>
        <p>You could already see this data, so it is for fun. It never counts toward your record and is never ranked.</p></details>
      ${rows.length ? `<div class="rpt"><div class="rph"><span>Locked at → checked at</span><span>Your formula</span><span>${esc(rows[0].baselineLabel)}</span></div>${rows.map(r => { const nm = ids => ids.map((id,i) => `${i+1}. ${esc(BYID.get(id)?.n || '#'+id)}${r.oracle.hitIds.includes(id) || r.baseline.hitIds.includes(id) ? ' ✓' : ''}`).join('<br>');
        return `<details class="rpd"><summary class="rpr"><span>MW${r.lockGw} → MW${r.endGw}</span><span class="${r.beats > 0 ? 'win' : ''}">${r.oracleText}</span><span>${r.baselineText}</span></summary>
        <div class="rpl"><div><b>Your Top 10</b><br>${nm(r.top)}</div><div><b>${esc(r.baselineLabel)}, same positions</b><br>${nm(r.baseTop)}</div></div></details>`; }).join('')}</div>
      <p class="rpn">Lime = your formula beat the plain list that week. "6 of 10" means 6 of 10 picks beat the median. Tap a row to see the names (✓ = beat the median).</p>` : '<p class="rpn">Too early. Not enough backfilled weeks for a fair replay.</p>'}</div>`;
  document.getElementById('rpo-sel').onchange = e => replayView(rc, e.target.value);
  } catch { el.innerHTML = '<p class="rpn">Could not load the past weeks. Try again.</p>'; }
}

// ---------- local state: drafts and club (this device only, free) ----------
const lsGet = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
const drafts = () => lsGet('sl_drafts', []);
function saveDraft() {
  const list = drafts(), w = {}; DIALS.forEach(d => { if (S.w[d.k] > 0) w[d.k] = +S.w[d.k].toFixed(1); });
  const id = S.draftId || ('d' + Date.now().toString(36));
  const d = { id, name: S.draftName || nameOf(S.w), w, thr: S.thr, a: S.a, b: S.b, remix: S.remix || null, at: new Date().toISOString() };
  const i = list.findIndex(x => x.id === id); if (i >= 0) list[i] = d; else list.unshift(d);
  lsSet('sl_drafts', list.slice(0, 30)); S.draftId = id; return d;
}
const dropDraft = id => { if (id) lsSet('sl_drafts', drafts().filter(d => d.id !== id)); };
const rcToDraft = rc => ({ id: 'd' + Date.now().toString(36), name: rc.name, w: { ...rc.w }, thr: rc.thr, a: rc.cmp && rc.cmp[0], b: rc.cmp && rc.cmp[1], remix: rc.remix || null, at: new Date().toISOString() });
function openDraft(d) {
  S.w = defaults(); DIALS.forEach(x => { if (d.w[x.k] != null) S.w[x.k] = d.w[x.k]; }); S.thr = d.thr || DEF_THR;
  if (BYID.get(d.a) && BYID.get(d.b)) { S.a = d.a; S.b = d.b; }
  S.draftId = d.id; S.draftName = d.name; S.remix = d.remix || null; S.counter = null; S.more = true; S.flipped = false;
  S.startLeader = score(BYID.get(S.a), defaults()) >= score(BYID.get(S.b), defaults()) ? 'a' : 'b';
  S.backTo = S.screen === 'receipt' ? 'home' : S.screen; history.replaceState(null, '', location.pathname); setScreen('flip');
}
const mmss = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const UNDO_MS = 5 * 60 * 1000;
const idByName = (n, t) => BYNAME.get(n + '|' + t);
const plink = (n, t) => { const id = idByName(n, t); return id ? `<a class="pl" href="#p=${id}">${esc(n)}</a>` : esc(n); };

function confirmSheet(title, body, ok) {
  return new Promise(res => {
    const el = document.createElement('div'); el.className = 'sheet';
    el.innerHTML = `<div class="in" role="dialog" aria-label="${esc(title)}"><div class="grab"></div><p class="sub">${esc(title)}</p><p class="cbody">${esc(body)}</p>
      <button class="pill lime d" id="cok">${esc(ok)}</button><button class="reset" id="cno" style="color:#46506a;align-self:center">Never mind</button></div>`;
    document.body.append(el);
    const done = v => { el.remove(); res(v); };
    el.onclick = e => { if (e.target === el) done(false); };
    el.querySelector('#cok').onclick = () => done(true); el.querySelector('#cno').onclick = () => done(false); el.querySelector('#cok').focus();
  });
}
function pickClub(then) {
  const el = document.createElement('div'); el.className = 'sheet';
  const teams = Object.values(DATA.teams).sort((x, y) => x.n.localeCompare(y.n));
  el.innerHTML = `<div class="in" role="dialog" aria-label="Pick your club"><div class="grab"></div><p class="sub">Which club is yours?</p><div class="plist">${teams.map(t => `<button class="prow" data-c="${t.s}"><i style="background:${t.c}"></i><span class="n">${esc(t.n)}</span></button>`).join('')}</div></div>`;
  document.body.append(el);
  el.onclick = e => { if (e.target === el) el.remove(); const r = e.target.closest('[data-c]'); if (r) { localStorage.setItem('sl_club', r.dataset.c); el.remove(); then(); } };
}

// ---------- feed (recent takes + duels), cached for a minute ----------
let feed = null;
function loadFeed(force) {
  if (!Cloud.on) return Promise.resolve(null);
  if (feed && !force && Date.now() - feed.at < 60000) return feed.p;
  const p = Promise.all([Cloud.recent(40), Cloud.duels(20)]).then(([recent, duels]) => ({ recent, duels }));
  feed = { at: Date.now(), p }; p.catch(() => { if (feed && feed.p === p) feed = null; }); return p;
}

// ---------- HOME (SPEC 8) ----------
// data.json is only rebuilt once a day, so the next fixture is picked here, by the clock, from every fixture still to come.
function nextFixture(now = Date.now()) {
  const u = (DATA.up || []).find(f => Date.parse(f[3]) > now);
  if (u) return { gw:u[0], h:u[1], a:u[2], ko:u[3] };
  const f = DATA.fx;
  return f && (f.fin || Date.parse(f.ko) > now) ? f : null;
}
const mwNow = () => { const f = nextFixture(); return f ? f.gw : DATA.fx ? DATA.fx.gw : DATA.gw + 1; };
function fixtureLine() {
  const f = nextFixture(), n = s => (DATA.teams[s] || {}).n || s;
  if (!f) return `MW${DATA.gw} is in the books`;
  if (f.fin) return `FULL TIME · ${n(f.h)} ${f.hs}–${f.as} ${n(f.a)}`;
  const d = new Date(f.ko);
  return `NEXT UP · ${n(f.h)} v ${n(f.a)} · ${d.toLocaleDateString('en-GB', { weekday:'short', day:'numeric', month:'short' })}, ${d.toLocaleTimeString('en-GB', { hour:'2-digit', minute:'2-digit' })}`;
}
// The front page (guess.js). Everything else sits behind More, on Home.
function renderGuess() {
  Guess.mount($app, {
    load: () => lsGet('sl_guess', null), save: v => lsSet('sl_guess', v),
    go: s => { history.pushState(null, '', '#' + s); setScreen(s); },
    vote: (id, g) => Cloud.on ? Cloud.vote(id, g) : Promise.resolve(),
    counts: () => Cloud.on ? Cloud.hunchCounts() : Promise.reject(new Error('cloud off')),
  });
}
function renderHome() {
  const [ha, hb] = newPair();
  const nd = drafts().length;
  const returning = !!(localStorage.getItem('sl_handle') || nd);
  const door = (go, title, sub, cls = '') => `<button class="door ${cls}" data-go="${go}"><span class="d dn">${title}</span><span class="ds" id="ds-${go}">${sub}</span><span class="arr" aria-hidden="true">→</span></button>`;
  const settle = door('settle', 'SETTLE A DEBATE', `${esc(ha.n)} or ${esc(hb.n)}?`, returning ? 'sm' : 'lead');
  const hot = door('hot', 'HOT TAKES', Cloud.on ? 'Fresh locked takes. Counter them or remix them.' : 'Needs the server, which isn’t set up yet.');
  const mineSub = nl => [nl && `${nl} locked`, nd && `${nd} draft${nd > 1 ? 's' : ''}`].filter(Boolean).join(' · ') || 'Drafts, locked and archived';
  const mine = door('takes', 'MY TAKES', mineSub(0), returning ? 'lead' : '');   // the locked count is filled in below, from the same list My takes shows
  const lab = door('metrics', 'THE METRIC LAB', 'Invent a stat. The season tests it. See if yours beats xG+xA.', returning ? 'sm' : '');
  const guess = door('guess', 'TRUE OR FALSE?', 'Football fans say a lot of things. Find out which are true.', 'sm');
  const doors = returning ? [mine, lab, settle, hot, '<div id="duelslot"></div>'] : [settle, lab, hot, '<div id="duelslot"></div>', mine];
  $app.innerHTML = `
  <div class="screen" id="homev">
    <div class="hh"><span class="d brand">STATLAB FC</span><span class="mw d">MW${mwNow()}</span></div>
    <div class="fx">${esc(fixtureLine())}</div>
    <button class="srch" id="find" aria-label="Find a player"><span aria-hidden="true">⌕</span> Find a player</button>
    <nav class="doors" aria-label="Where to?">${guess}${doors.join('')}</nav>
    <div class="homefoot2"><button id="how2">How it works</button> · Stat Sheet updated ${esc(DATA.updated)}</div>
  </div>`;
  $app.querySelector('.doors').onclick = e => {
    const b = e.target.closest('[data-go]'); if (!b) return;
    if (b.dataset.go === 'settle') { S.a = ha.id; S.b = hb.id; setScreen('pair'); }
    else { if (b.dataset.go === 'guess') history.pushState(null, '', location.pathname); setScreen(b.dataset.go); }
  };
  document.getElementById('find').onclick = () => openPicker(null, openPlayer);
  document.getElementById('how2').onclick = openGuide;
  myTakes().then(({ list, arch }) => {
    const m = document.getElementById('ds-takes'); if (m && S.screen === 'home') m.textContent = mineSub(list.filter(t => !arch.has(t.sid)).length);
  });
  loadFeed().then(f => {
    if (!f || S.screen !== 'home') return;
    const h = document.getElementById('ds-hot'); if (h) h.textContent = f.recent.length ? `${f.recent.length} recent takes. Counter them or remix them.` : 'Nothing locked yet. Be the first.';
    const slot = document.getElementById('duelslot');
    if (slot && f.duels.length) { slot.outerHTML = door('duels', 'DUELS', `${f.duels.length} live head-to-head${f.duels.length > 1 ? 's' : ''}`); }
  }).catch(() => {});
}
function topbar(title, back) { return `<div class="tb"><button class="tback" id="tback">← ${back || 'HOME'}</button><span class="d tt">${title}</span></div>`; }
const backHome = () => { history.replaceState(null, '', '#home'); setScreen('home'); };

// ---------- rows (Hot takes, player pages) ----------
const ROWS = new Map(), GR = new Map();
function isFlipped(rc) {
  const a = BYID.get(rc.cmp && rc.cmp[0]), b = BYID.get(rc.cmp && rc.cmp[1]); if (!a || !b) return false;
  const d0 = defaults(); return (score(a, d0) >= score(b, d0)) !== (score(a, rc.w) >= score(b, rc.w));
}
function gradeOf(rc) {
  if (!GR.has(rc.sid)) GR.set(rc.sid, loadSnaps(rc.season).then(sn => Grade.grade(DIALS, rc, sn)).catch(() => null));
  return GR.get(rc.sid);
}
async function verdictOf(rc) {
  const r = await gradeOf(rc);
  if (!r || r.error) return '';
  if (!r.endGw) return 'Too early · 0 of 3 weeks in';
  if (r.tooEarly) return `Too early · ${Math.min(r.weeks, 3)} of 3 weeks in`;
  return `${r.oracleText} hit vs plain ${r.baselineText}${r.hindsight ? ' · hindsight, not counted' : ''}`;
}
function takeRow(rc, tag) {
  ROWS.set(rc.sid, rc);
  const t = rc.top[0];
  return `<article class="trow"><a class="tmain" href="#t=${esc(rc.sid)}"><b class="d">${esc(rc.name)}</b><span>${esc(rc.claim)}</span></a>
    <div class="tmeta"><span>@${esc(rc.by)}</span><span>${fmtDate(rc.at)}</span><span>#1 ${plink(t[0], t[1])}</span>${tag || ''}${rc.remix ? `<span>REMIX OF @${esc(rc.remix.by)}</span>` : ''}</div>
    <div class="tverd" data-v="${esc(rc.sid)}">Checking the record…</div>
    <div class="tact"><button data-counter="${esc(rc.sid)}">Counter it</button><button data-remix="${esc(rc.sid)}">Remix</button></div></article>`;
}
function bindRows(root) {
  root.onclick = e => {
    const c = e.target.closest('[data-counter]'), r = e.target.closest('[data-remix]');
    if (c) counterIt(ROWS.get(c.dataset.counter)); else if (r) remixIt(ROWS.get(r.dataset.remix));
  };
  root.querySelectorAll('[data-v]').forEach(n => { const rc = ROWS.get(n.dataset.v); verdictOf(rc).then(v => { n.textContent = v; }); });
}
async function counterIt(rc) {
  let own = !!rc.by && rc.by === localStorage.getItem('sl_handle');
  if (rc.sid && Cloud.on) { try { const u = await Cloud.me(); if (rc.uid && u) own = rc.uid === u; } catch {} }
  S.w = defaults(); DIALS.forEach(d => { if (rc.w[d.k] != null) S.w[d.k] = rc.w[d.k]; }); S.thr = rc.thr;
  if (rc.cmp && BYID.get(rc.cmp[0]) && BYID.get(rc.cmp[1])) { S.a = rc.cmp[0]; S.b = rc.cmp[1]; }
  S.startLeader = score(BYID.get(S.a), S.w) >= score(BYID.get(S.b), S.w) ? 'a' : 'b'; S.flipped = false; S.more = true; S.draftName = null; S.draftId = null; S.remix = null;
  S.counter = rc.sid && !own && Cloud.on ? { sid: rc.sid, by: rc.by, outcome: outOf(rc) } : null;
  S.backTo = S.screen === 'receipt' ? 'home' : S.screen;
  history.pushState(null, '', location.pathname); setScreen('flip'); toast(S.counter ? `Duel with @${rc.by}. Their formula, your dials.` : 'Their formula, your dials. Counter away.');
}
// Remix: their formula becomes a new draft of yours, credited, no Duel.
function remixIt(rc) {
  const d = rcToDraft(rc); d.remix = { by: rc.by, sid: rc.sid || null }; d.name = ('Remix of ' + rc.name).slice(0, 28);
  const list = drafts(); list.unshift(d); lsSet('sl_drafts', list.slice(0, 30));
  openDraft(d); toast(`Remix of @${rc.by}. It’s saved in your drafts, credited to them.`);
}

// ---------- HOT TAKES ----------
async function renderHot() {
  const club = localStorage.getItem('sl_club');
  const chip = (k, l) => `<button class="chip ${S.filter === k ? 'on' : ''}" data-f="${k}">${l}</button>`;
  $app.innerHTML = `<div class="screen" id="hotv">${topbar('HOT TAKES')}
    <div class="chips2">${chip('all', 'All')}${chip('flipped', 'Flipped')}${chip('called', 'Called it')}${chip('club', club ? 'My club · ' + esc(club) : 'My club')}</div>
    ${club && S.filter === 'club' ? '<button class="reset" id="chg" style="align-self:flex-start;margin-left:14px">Change club</button>' : ''}
    <div class="tlist" id="hl"><p class="sub2">Loading the takes…</p></div></div>`;
  document.getElementById('tback').onclick = backHome;
  $app.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { if (b.dataset.f === 'club' && !club) return pickClub(() => { S.filter = 'club'; renderHot(); }); S.filter = b.dataset.f; renderHot(); });
  document.getElementById('chg')?.addEventListener('click', () => pickClub(renderHot));
  const box = document.getElementById('hl');
  if (!Cloud.on) { box.innerHTML = '<p class="sub2">Hot takes live on the server, which isn’t set up yet.</p>'; return; }
  let f; try { f = await loadFeed(); } catch { box.innerHTML = '<p class="sub2">Couldn’t reach the server. Try again in a moment.</p>'; return; }
  if (S.screen !== 'hot') return;
  const duelIds = new Set(f.duels.flatMap(([p, c]) => [p.sid, c.sid]));
  let rows = f.recent;
  if (S.filter === 'flipped') rows = rows.filter(isFlipped);
  if (S.filter === 'club' && club) rows = rows.filter(rc => (rc.cmp || []).some(id => (BYID.get(id) || {}).t === club) || rc.top.some(t => t[1] === club));
  if (S.filter === 'called') { const gs = await Promise.all(rows.map(gradeOf)); if (S.screen !== 'hot' || S.filter !== 'called') return; rows = rows.filter((rc, i) => gs[i] && gs[i].counts && gs[i].beats > 0); }
  const empty = { all: 'Nothing locked yet. Be the first to say something bold.', flipped: 'No flipped takes yet. Nobody has overturned the obvious.', called: 'Nobody has called it yet. A take is graded once 3 Matchweeks of live data arrive after it was locked in.', club: 'No takes about your club yet. Somebody should say something.' }[S.filter];
  box.innerHTML = rows.length ? rows.map(rc => takeRow(rc, duelIds.has(rc.sid) ? '<span class="duelt">DUEL</span>' : '')).join('') : `<p class="sub2">${empty}</p>`;
  bindRows(box);
}

// ---------- DUELS ----------
function duelCards(pairs, snaps) {
  const side = t => { const g = Grade.grade(DIALS, t, snaps); const done = g.endGw && !g.tooEarly;
    return { t, g, done, sc: done && g.beats != null ? g.beats : null, line: g.error ? 'No data' : !g.endGw ? 'Too early' : `${g.oracleText} vs ${g.baselineText}` }; };
  const cell = (x, win) => `<a class="dside${win ? ' win' : ''}" href="#t=${esc(x.t.sid)}"><b class="d">${esc(x.t.name.toUpperCase())}</b><span>@${esc(x.t.by)}</span><span>#1 ${esc(x.t.top[0][0])}</span><span>${esc(x.line)}</span>${x.g.hindsight && x.done ? '<i>Hindsight, not counted</i>' : ''}</a>`;
  return pairs.map(([p, c]) => {
    const a = side(p), b = side(c), both = a.sc != null && b.sc != null && a.g.counts && b.g.counts;
    const win = both && a.sc !== b.sc ? (a.sc > b.sc ? 'a' : 'b') : null;
    const state = !both ? (a.done && b.done ? 'Graded on past weeks, so no winner' : 'Open. Settles when both have 3+ weeks of live data') : win ? `@${esc((win === 'a' ? a : b).t.by)} is ahead` : 'Level';
    return `<div class="duelc"><div class="dgrid">${cell(a, win === 'a')}<span class="vs d">VS</span>${cell(b, win === 'b')}</div><div class="dst">${state}. Hit rate is shown next to each one's plain baseline.</div></div>`;
  }).join('');
}
async function renderDuels() {
  $app.innerHTML = `<div class="screen" id="duelsv">${topbar('DUELS')}<div class="tlist" id="dl"><p class="sub2">Loading the duels…</p></div></div>`;
  document.getElementById('tback').onclick = backHome;
  const box = document.getElementById('dl');
  try {
    const f = await loadFeed(); if (S.screen !== 'duels') return;
    if (!f || !f.duels.length) { box.innerHTML = '<p class="sub2">No duels yet. Counter a take in Hot takes and start one.</p>'; return; }
    box.innerHTML = duelCards(f.duels, await loadSnaps(f.duels[0][0].season));
  } catch { box.innerHTML = '<p class="sub2">Couldn’t load the duels. Try again in a moment.</p>'; }
}

// ---------- MY TAKES (SPEC 4.2) ----------
function localTakes() { return lsGet('sl_takes', []).map(e => { try { return b64d(e); } catch { return null; } }).filter(Boolean); }
// Your takes and which are archived: the account's when the server answers, otherwise the ones saved on this device.
async function myTakes() {
  if (Cloud.on) { try { const [list, arch] = await Promise.all([Cloud.mine(), Cloud.archivedIds()]); return { list, arch, offline: false }; } catch {} }
  return { list: localTakes(), arch: new Set(), offline: true };
}
async function renderTakes() {
  const tab = (k, l) => `<button class="chip ${S.tab === k ? 'on' : ''}" data-t="${k}" role="tab" aria-selected="${S.tab === k}">${l}</button>`;
  $app.innerHTML = `<div class="screen" id="takesv">${topbar('MY TAKES')}
    <div class="chips2" role="tablist">${tab('drafts', 'Drafts')}${tab('locked', 'Locked')}${tab('archived', 'Archived')}</div>
    <div class="tlist" id="tl"><p class="sub2">Loading…</p></div></div>`;
  document.getElementById('tback').onclick = backHome;
  $app.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { S.tab = b.dataset.t; renderTakes(); });
  const box = document.getElementById('tl');
  if (S.tab === 'drafts') {
    const ds = drafts();
    box.innerHTML = ds.length ? ds.map(d => `<article class="trow"><b class="d">${esc(d.name)}</b><span class="tc">${esc(claimOf(d.w))}${d.remix ? ' · remix of @' + esc(d.remix.by) : ''}</span>
      <div class="tmeta"><span>DRAFT</span><span>${fmtDate(d.at)}</span></div><div class="tact"><button data-open="${d.id}">Continue</button><button data-del="${d.id}">Delete</button></div></article>`).join('')
      : '<p class="sub2">No drafts. Every pundit starts with a blank page.</p>';
    box.onclick = e => { const o = e.target.closest('[data-open]'), x = e.target.closest('[data-del]');
      if (o) openDraft(drafts().find(d => d.id === o.dataset.open)); else if (x) { dropDraft(x.dataset.del); toast('Draft deleted.'); renderTakes(); } };
    return;
  }
  const { list, arch, offline } = await myTakes();
  if (S.screen !== 'takes' || S.tab === 'drafts') return;
  const want = S.tab === 'archived';
  const rows = list.filter(t => !want ? !arch.has(t.sid) : arch.has(t.sid));
  const shared = new Map(); await Promise.all(rows.filter(t => t.sid && Date.now() - Date.parse(t.at) < UNDO_MS && !want).map(async t => shared.set(t.sid, await Cloud.isShared(t.sid))));
  if (S.screen !== 'takes') return;
  const act = t => {
    if (offline || !t.sid) return '';
    if (want) return `<button data-unarch="${t.sid}">Un-archive</button>`;
    const left = UNDO_MS - (Date.now() - Date.parse(t.at));
    if (left > 0) return shared.get(t.sid) ? `<span class="tnote">Shared, so locked for good. Archive opens in <b data-until="${Date.parse(t.at) + UNDO_MS}">${mmss(left)}</b></span>` : `<button data-undo="${t.sid}">Undo · <b data-until="${Date.parse(t.at) + UNDO_MS}">${mmss(left)}</b></button>`;
    return `<button data-arch="${t.sid}">Archive</button>`;
  };
  box.innerHTML = (offline ? '<p class="sub2">Showing takes saved on this device only.</p>' : '') + (rows.length ? rows.map(t => { ROWS.set(t.sid || t.id, t); return `<article class="trow"><a class="tmain" href="${t.sid ? '#t=' + esc(t.sid) : linkHash(t)}"><b class="d">${esc(t.name)}</b><span>${esc(t.claim)}</span></a>
      <div class="tmeta"><span>${want ? 'ARCHIVED' : 'LOCKED IN'}</span><span>${fmtDate(t.at)}</span>${t.counterOf ? '<span class="duelt">DUEL</span>' : ''}${t.remix ? `<span>REMIX OF @${esc(t.remix.by)}</span>` : ''}</div>
      ${want ? '<div class="tverd">Still counts in your record. Its link still works.</div>' : ''}<div class="tact">${act(t)}</div></article>`; }).join('')
    : `<p class="sub2">${want ? 'Nothing archived. Archiving hides a take from this list but never from your record.' : 'Nothing locked in yet. Go settle a debate.'}</p>`);
  const tick = () => { let live = false; box.querySelectorAll('[data-until]').forEach(n => { const l = +n.dataset.until - Date.now(); if (l <= 0) live = true; else n.textContent = mmss(l); }); if (live) { clearInterval(S.tick); renderTakes(); } };
  if (box.querySelector('[data-until]')) S.tick = setInterval(tick, 1000);
  box.onclick = async e => {
    const u = e.target.closest('[data-undo]'), a = e.target.closest('[data-arch]'), n = e.target.closest('[data-unarch]');
    try {
      if (u) { const rc = ROWS.get(u.dataset.undo); await Cloud.undo(rc.sid); doUndoLocal(rc); S.tab = 'drafts'; toast('Back in your drafts. Nothing was posted.'); renderTakes(); }
      else if (a) { if (await confirmSheet('Archive this take?', 'It leaves this list, but it still counts in your track record and on leaderboards, its link keeps working (marked ARCHIVED) and any Duel stays. You can un-archive it any time. Locked takes are never deleted.', 'ARCHIVE IT')) { await Cloud.archive(a.dataset.arch); feed = null; toast('Archived. Still on the record.'); renderTakes(); } }
      else if (n) { await Cloud.unarchive(n.dataset.unarch); feed = null; toast('Back on your list.'); renderTakes(); }
    } catch (err) { toast(err && err.message ? err.message : 'That did not go through. Try again.'); }
  };
}
// After a server Undo: forget the take on this device and keep its formula as a draft.
function doUndoLocal(rc) {
  lsSet('sl_takes', lsGet('sl_takes', []).filter(e => { try { return b64d(e).sid !== rc.sid; } catch { return true; } }));
  const d = rcToDraft(rc); const list = drafts(); list.unshift(d); lsSet('sl_drafts', list.slice(0, 30)); feed = null; return d;
}

// ---------- PLAYER PAGES ----------
function openPlayer(id) { S.pid = id; S.backTo = S.screen === 'player' ? S.backTo : S.screen; history.pushState(null, '', '#p=' + id); setScreen('player'); }
function stance(rc, p) {
  if (rc.cmp && rc.cmp.includes(p.id)) { const o = BYID.get(rc.cmp.find(i => i !== p.id)); return !o || score(p, rc.w) >= score(o, rc.w) ? 1 : -1; }
  return rc.top.some(t => t[0] === p.n && t[1] === p.t) ? 1 : 0;
}
async function renderPlayer() {
  const p = BYID.get(S.pid); if (!p) { backHome(); return; }
  const team = DATA.teams[p.t], c = team.c;
  $app.innerHTML = `<div class="screen" id="plv">
    <div class="kit plhead ${isLight(c) ? 'dark' : ''}" style="${kitStyle(c)}"><button class="tback" id="tback" style="${isLight(c) ? 'color:var(--night)' : ''}">← BACK</button>
      <span><span class="tag">${esc(team.n.toUpperCase())} · ${POS[p.p].toUpperCase()}</span><span class="nm d" style="${nmFs(p.n, 1)}">${esc(p.n)}</span></span></div>
    <div class="plstats"><span><b>${p.m}</b> min</span>${p.m < DEF_THR ? '<span class="ss2">SMALL SAMPLE</span>' : ''}<span id="plrate"></span></div>
    <div class="plact"><button class="pill white d" id="start">START A TAKE ON HIM</button></div>
    <div class="tlist" id="plt"><p class="sub2">Loading the takes…</p></div></div>`;
  document.getElementById('tback').onclick = () => { history.replaceState(null, '', location.pathname); setScreen(S.backTo && S.backTo !== 'player' ? S.backTo : 'home'); };
  document.getElementById('start').onclick = () => {
    const base = ranked(defaults(), DEF_THR).map(x => x[0]), i = base.findIndex(x => x.id === p.id);
    const rival = base.filter(x => x.id !== p.id && x.p === p.p).sort((x, y) => Math.abs(base.indexOf(x) - i) - Math.abs(base.indexOf(y) - i))[0] || base.find(x => x.id !== p.id);
    S.a = p.id; S.b = rival.id; history.replaceState(null, '', location.pathname); setScreen('pair');
  };
  const box = document.getElementById('plt');
  if (!Cloud.on) { box.innerHTML = '<p class="sub2">Takes live on the server, which isn’t set up yet.</p>'; return; }
  let rows; try { rows = await Cloud.about(p.id, p.n); } catch { box.innerHTML = '<p class="sub2">Couldn’t reach the server. Try again in a moment.</p>'; return; }
  if (S.screen !== 'player' || S.pid !== p.id) return;
  const yes = [], no = []; rows.forEach(rc => { const s = stance(rc, p); if (s > 0) yes.push(rc); else if (s < 0) no.push(rc); });
  const top = rows.filter(rc => rc.top[0][0] === p.n && rc.top[0][1] === p.t).length;
  document.getElementById('plrate').innerHTML = `<b>${top}</b> take${top === 1 ? '' : 's'} rate him #1`;
  const sec = (h, l, e) => `<h3 class="d sech">${h} <small>${l.length}</small></h3>${l.length ? l.map(rc => takeRow(rc)).join('') : `<p class="sub2">${e}</p>`}`;
  box.innerHTML = sec('BACKING HIM', yes, 'Nobody has gone to bat for him yet.') + sec('AGAINST', no, 'Nobody has taken him on yet.');
  bindRows(box);
}

// ---------- METRICS (SPEC §3-5): list of metrics, Try your own, and the Metric page with its five tests ----------
let MDB = null;
function loadMetricData() {
  return MDB ||= (async () => {
    const [m, idx] = await Promise.all([fetch(`matches/${DATA.season}.json`, { cache:'no-cache' }).then(r => r.json()), fetch(`snapshots/${DATA.season}/index.json`, { cache:'no-cache' }).then(r => r.json())]);
    return { db: Metric.prep(m, DATA), meta: idx.meta || [] };
  })().catch(e => { MDB = null; throw e; });
}
const RUNS = new Map();
async function runMetric(mt) {
  const key = JSON.stringify([mt.formula, mt.pos, mt.target, mt.thr, mt.published]);
  if (!RUNS.has(key)) { const { db, meta } = await loadMetricData(); RUNS.set(key, Metric.run(db, mt, meta)); }
  return RUNS.get(key);
}
const pct = x => x == null ? '–' : Math.round(x * 100) + '%';
const posText = ps => !ps || ps.length === 4 ? 'ALL' : ps.map(p => Metric.POS[p]).join('+');
const isShare = mt => /^\s*share\s*\(/i.test(mt.formula);
const fmtV = (v, mt) => isShare(mt) ? Math.round(v * 100) + '%' : Math.abs(v) >= 100 ? v.toFixed(0) : Math.abs(v) >= 10 ? v.toFixed(1) : Math.abs(v) >= 1 ? v.toFixed(2) : v.toFixed(3);
const metricHash = mt => mt.house ? '#m=' + mt.id : mt.sid ? '#u=' + mt.sid : '#f=' + b64e({ n:mt.name, c:mt.claim, f:mt.formula, p:mt.pos, t:mt.target, fk:mt.forkOf || null, fi:mt.forkId || null, fh:mt.forkHouse || null });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, HOUSE_ID = /^[a-z0-9-]{1,30}$/;
const metricLink = mt => mt.house ? '#m=' + mt.id : '#u=' + mt.sid;
function recordOf(r) { return r.live.batches ? { rec:r.live, live:true } : { rec:r.hindsight, live:false }; }
const stampH = (t, c) => `<span class="stamp" style="color:${c}">${t}</span>`;

function renderMetrics() {
  const draft = S.mdraft || { name:'', claim:'', formula:'per90(tackles + recoveries) where away', pos:[2, 3], target:'pts90' };
  $app.innerHTML = `<div class="screen" id="mxl">${topbar('METRICS')}
    <p class="sub2" style="margin:4px 22px 0">Invent a stat. The season tests it. Every metric is graded on what happens <b>after</b> it was made, next to plain xG+xA.</p>
    <div class="tlist" id="mxrows">${Metric.HOUSE.map(m => `<a class="trow mxrow" href="#m=${m.id}"><b class="d">${esc(m.name)}</b><span>${esc(m.claim)}</span><code>${esc(m.formula)}</code><span class="mxv" data-v="${m.id}">Checking the record…</span></a>`).join('')}</div>
    <section class="mxbd" aria-labelledby="bdh"><h2 class="d" id="bdh">LEADERBOARDS</h2>
      <p class="mxsub">Metrics are ranked, never players. The record boards only take metrics whose record counted real data and cleared “Too early”.</p>
      <div class="mxtabs" role="tablist" id="bdtabs">${BOARDS.map(([k, t]) => `<button role="tab" data-b="${k}" aria-selected="${k === S.board}">${t}</button>`).join('')}</div>
      <div id="bdbody"><p class="sub2">Loading the published metrics…</p></div></section>
    <section class="mxtry" aria-labelledby="tryh"><h2 class="d" id="tryh">TRY YOUR OWN</h2>
      <label>Name<input id="tn" maxlength="40" value="${esc(draft.name)}" placeholder="Road Warrior"></label>
      <label>Claim, one line<input id="tc" maxlength="120" value="${esc(draft.claim)}" placeholder="What does it measure?"></label>
      <label>Formula<textarea id="tf" rows="3" maxlength="400" spellcheck="false" autocapitalize="off">${esc(draft.formula)}</textarea></label>
      <div id="tok" class="mxok" aria-live="polite"></div>
      <fieldset class="mxpos"><legend>Positions</legend>${[1, 2, 3, 4].map(p => `<label><input type="checkbox" value="${p}" ${draft.pos.includes(p) ? 'checked' : ''}> ${Metric.POS[p]}</label>`).join('')}</fieldset>
      <label>Judged on<select id="tt">${Object.entries(Metric.TARGETS).map(([k, t]) => `<option value="${k}" ${k === draft.target ? 'selected' : ''}>${esc(t.label)}</option>`).join('')}</select></label>
      <button class="pill white d" id="tgo" style="font-size:26px">SEE ITS PAGE</button>
      <details class="mxhelp"><summary>What can a formula use?</summary>
        <p><b>Stats</b> (totals over his matches): ${Object.keys(Formula.STATS).join(', ')}, xgi, ga. <b>Inputs</b>: price, ownership, price_change, ownership_change (last 4 Matchweeks).</p><p><b>Two sides at once</b>: <code>per90(xgi) where vs bottom_half - per90(xgi) where vs top_half</code>.</p>
        <p><b>Rates</b>: per90(x), per_start(x), per_match(x), per_million(x). <b>Maths</b>: + − × ÷, max(a, b), min(a, b), abs(x).</p>
        <p><b>Only some matches</b>: <code>… where away</code>, home, started, sub, win, draw, loss, <code>result = loss</code>, <code>vs top_half</code> / <code>vs bottom_half</code> (league position going into the match), decisive (scored or assisted in a draw, or in a win by no more than his involvements: a guess from the final score), <code>vs ARS</code>, <code>margin &lt;= 1</code>, <code>team_scored = 0</code>, joined with and / or / not.</p>
        <p><b>How often</b>: <code>share(matches where goals + assists &gt;= 1)</code>. <b>Form</b>: <code>last(5, per90(points))</code>.</p>
        <p>FPL data has the final score only: nothing inside the match, and no passes, shots or dribbles.</p></details>
    </section></div>`;
  document.getElementById('tback').onclick = backHome;
  const f = document.getElementById('tf'), okEl = document.getElementById('tok'), go = document.getElementById('tgo');
  const read = () => ({ name: document.getElementById('tn').value.trim() || 'Untitled metric', claim: document.getElementById('tc').value.trim(), formula: f.value.trim(),
    pos: [...document.querySelectorAll('.mxpos input:checked')].map(x => +x.value), target: document.getElementById('tt').value, forkOf: draft.forkOf || null, forkId: draft.forkId || null, forkHouse: draft.forkHouse || null });
  const check = () => { const c = Formula.check(f.value); okEl.className = 'mxok ' + (c.ok ? 'good' : 'bad'); okEl.textContent = c.ok ? c.text : c.error; go.disabled = !c.ok; S.mdraft = { ...draft, ...read() }; };
  f.oninput = check; document.getElementById('mxl').addEventListener('change', check); check();
  go.onclick = () => { const mt = read(); if (!mt.pos.length) mt.pos = [1, 2, 3, 4]; S.mdraft = mt; location.hash = metricHash(mt); };
  fillBoards();
  // verdicts, one metric at a time so the page stays responsive
  (async () => { for (const m of Metric.HOUSE) { await new Promise(r => setTimeout(r, 0)); if (S.screen !== 'metrics') return;
    const el = document.querySelector(`[data-v="${m.id}"]`); try { const r = await runMetric(m), { rec, live } = recordOf(r);
      el.textContent = rec.tooEarly ? 'Too early' : `${rec.verdict}: ${rec.hits} of ${rec.graded} came good vs ${rec.bhits} of ${rec.bgraded}${live ? '' : ' · HINDSIGHT'}`; } catch { el.textContent = 'Record unavailable'; } } })();
}

async function renderMetric() {
  const mt = S.metric; if (!mt) { backHome(); return; }
  const pub = mt.published;
  $app.innerHTML = `<div class="screen mx">
    <div class="mxbar"><button class="tback" id="tback">← METRICS</button><button class="mxshare" id="mshare">SHARE</button></div>
    <div class="mxid">
      <div class="mxstamps">${pub ? stampH('Published MW' + pub.gw, 'var(--lime)') : stampH('Draft · not published', 'var(--mute)')}${stampH('v' + (mt.version || 1), 'var(--mute)')}<span id="twinst"></span></div>
      <h1 class="d mxname">${esc(mt.name)}</h1>
      ${mt.claim ? `<p class="mxclaim">“${esc(mt.claim)}”</p>` : ''}
      <div class="mxby">by ${mt.sid ? `<a href="#a=${encodeURIComponent(mt.by)}">@${esc(mt.by)}</a>` : `@${esc(mt.by || 'you')}`}<span id="mxfk">${mt.forkOf && !mt.forkId ? ` · fork of ${esc(mt.forkOf)}` : ''}</span></div>
      <div id="mxfv" class="mxnote"></div>
      <div class="mxbtns"><button class="mxfork" id="mfork">FORK</button>${mt.sid ? `<button class="mxfork" id="madopt" disabled>ADOPT</button>` : !mt.house ? `<button class="mxpub" id="mpub">PUBLISH THIS METRIC</button>` : ''}</div>
    </div>
    <div id="mxbody"><p class="sub2" style="margin:24px 20px">Running the five tests on ${DATA.gw} Matchweeks of real data…</p></div></div>`;
  document.getElementById('tback').onclick = () => { history.replaceState(null, '', location.pathname); setScreen('metrics'); };
  document.getElementById('mfork').onclick = () => { S.mdraft = { name: (mt.name + ' (fork)').slice(0, 40), claim: mt.claim, formula: mt.formula, pos: mt.pos || [1, 2, 3, 4], target: mt.target, forkOf: '@' + (mt.by || 'you') + ' / ' + mt.name, forkId: mt.sid || null, forkHouse: mt.house ? mt.id : null }; history.replaceState(null, '', location.pathname); setScreen('metrics'); setTimeout(() => document.getElementById('tf')?.focus(), 50); };
  document.getElementById('mshare').onclick = async () => { const url = location.origin + location.pathname + metricHash(mt);
    try { if (navigator.share) await navigator.share({ title: mt.name, text: mt.claim, url }); else { await navigator.clipboard.writeText(url); toast('Link copied.'); } } catch {} };
  const pubBtn = document.getElementById('mpub'); if (pubBtn) pubBtn.onclick = () => publishFlow(mt);
  fillMetricExtras(mt);
  let r; try { r = await runMetric(mt); } catch (e) { document.getElementById('mxbody').innerHTML = `<p class="sub2" style="margin:24px 20px">Couldn’t run the tests: ${esc(e.message || 'the match data didn’t load')}. Try again in a minute.</p>`; return; }
  if (S.screen !== 'metric' || S.metric !== mt) return;
  const { rec, live } = recordOf(r), o = r.original, st = r.stable, sn = r.sane;
  if (o.twin) document.getElementById('twinst').innerHTML = stampH('Twin', '#FFB347');
  const hEnd = r.gw - r.window, run = r.running;
  const bar = (lab, v, c) => `<div class="mxbarrow"><span style="color:${c}">${lab}</span><div class="mxtrack"><div style="width:${Math.round((v || 0) * 100)}%;background:${c}"></div></div><b style="color:${c}">${pct(v)}</b></div>`;
  const pick = rec.tooEarly ? 'Too early' : rec.diff > 0.02 ? 'Pass' : rec.diff < -0.02 ? 'Fail' : 'Level';
  const finds = rec.fpicks === 0 ? ['None', 'No hidden picks', 'var(--mute)'] : rec.findsTooEarly ? ['Too early', `${rec.fhits} of ${rec.fgraded} paid off`, 'var(--mute)'] : rec.fhits / rec.fgraded >= .5 ? ['Scout', `${rec.fhits} of ${rec.fgraded} paid off`, 'var(--lime)'] : ['Missed', `${rec.fhits} of ${rec.fgraded} paid off`, '#FFB347'];
  const stCol = st.label === 'Real' ? 'var(--lime)' : st.label === 'Noise' ? '#FFB347' : 'var(--mute)';
  const row = (name, main, sub, stamp, last) => `<div class="mxrow2${last ? ' end' : ''}"><div class="d mxtn">${name}</div><div>${main}<div class="mxsub">${sub}</div></div>${stamp}</div>`;
  const P = n => BYID.get(n);
  document.getElementById('mxbody').innerHTML = `
    <section class="mxverdict">
      <div class="mxlbl">${live ? `The record · ${rec.batches} graded Matchweek${rec.batches === 1 ? '' : 's'} since publish` : `Backtest · Top 10s from MW1–MW${hEnd}`}</div>
      <div class="d mxbig" style="color:${rec.tooEarly ? 'var(--mute)' : rec.diff < -0.02 ? '#FFB347' : 'var(--lime)'}">${rec.verdict}</div>
      ${rec.tooEarly ? `<div>Under 3 graded Matchweeks or 8 graded picks. ${rec.hits} of ${rec.graded} so far.</div>` : `<div class="mxline">${pct(rec.rate)} of its picks came good. xGI: ${pct(rec.brate)}.</div>
      ${bar('This metric', rec.rate, 'var(--lime)')}${bar('xGI (base)', rec.brate, 'var(--sky)')}
      <div class="mxsmall">${rec.hits} of ${rec.graded} picks did better than a typical player in their position over the <b>next 4 Matchweeks</b>. xGI: ${rec.bhits} of ${rec.bgraded}. Judged on ${esc(r.targetShort)}${pub ? ', locked at publish' : ''}.</div>`}
      ${live ? '' : `<div class="mxnote">${stampH('Hindsight', 'var(--mute)')} ${pub ? `Made after these matches were played, so none of this counts. Its real record starts with the Top 10 frozen at MW${pub.gw}.` : 'Not published, so none of this counts. Shown to help you tune it.'}</div>`}
      ${run.picks ? `<div class="mxnote">${stampH('Running', 'var(--glow)')} ${run.picks} more picks, last ones graded after MW${run.lastGw}${pub && !live && run.firstLive !== run.lastGw ? `. First counted grade after MW${run.firstLive}` : ''}.</div>` : ''}
    </section>
    <section class="mxsec"><div class="mxhead"><h2 class="d">Top 10 now</h2><span class="mxlbl">MW${r.gw} · ${posText(r.scope.pos)} · ${r.scope.thr}+ min</span></div>
      <div class="mxtr hd"><span>#</span><span>Player</span><span>Club</span><span>Score</span></div>
      ${r.top10.map(p => `<div class="mxtr"><span>${p.rank}</span><span><a class="pl" href="#p=${p.id}">${esc(P(p.id)?.n || '#' + p.id)}</a>${p.hidden ? ` <span class="stamp mini">Hidden ${p.own.toFixed(1)}%</span>` : ''}</span><span>${esc(p.team)}</span><b>${fmtV(p.v, mt)}</b></div>`).join('')}
      <p class="mxsub">Score is the formula’s output. ${r.eligible} players qualify. Hidden = under 5% owned and outside xGI’s Top 30.</p></section>
    <section class="mxsec"><h2 class="d">Five tests</h2><div class="mxlbl">Each one next to xGI, same target${live ? '' : ' · Predicts and Finds are hindsight'}</div>
      ${row('Predicts', rec.tooEarly ? 'Too early' : `<b>${pct(rec.rate)}</b> vs ${pct(rec.brate)}`, `Top 10 each Matchweek: better than a typical player over the next 4? ${rec.graded} picks graded.`, stampH(pick, pick === 'Pass' ? 'var(--lime)' : pick === 'Fail' ? '#FFB347' : 'var(--mute)'))}
      ${row('Stable', `<b>${st.text}</b>`, st.r == null ? 'Needs two full 4-Matchweek blocks.' : `Consistency ${st.r.toFixed(2)} out of 1. xGI: ${st.base == null ? '–' : st.base.toFixed(2)}${st.base != null ? st.base > st.r + .05 ? ', steadier' : st.base < st.r - .05 ? ', less steady' : ', about the same' : ''}.`, stampH(st.label, stCol))}
      ${row('Finds', `<b>${finds[1]}</b>`, 'Hidden picks: Top 10 here, outside xGI’s Top 30, under 5% owned at the time.', stampH(finds[0], finds[2]))}
      ${row('Original?', o.tooEarly ? 'Too few players yet' : o.twin ? `<b style="color:#FFB347">${o.sim}% twin</b> of ${esc(o.name)}` : `<b>${o.sim}% similar</b> to ${esc(o.name || '–')}`, o.twin ? 'Mostly an existing stat. Can’t top the Original board.' : `Closest of ${Metric.PANEL.length} panel stats${o.negative ? ' (in reverse)' : ''}. Twin starts at 90%.`, stampH(o.twin ? 'Twin' : 'New', o.twin ? '#FFB347' : 'var(--lime)'))}
      ${row('Sane?', `<b>${sn.ok ? 'Looks like football' : 'Suspicious'}</b>`, esc(sn.text), stampH(sn.ok ? 'OK' : 'Suspicious', sn.ok ? 'var(--lime)' : '#FFB347'), true)}
    </section>
    <section class="mxsec"><h2 class="d">The formula</h2><pre class="mxcode">${esc(mt.formula)}</pre><p class="mxeng">${esc(Formula.check(mt.formula).text)}</p>
      <p class="mxsub">Positions: ${posText(r.scope.pos)} · ${r.scope.thr}+ minutes (less early in the season) · Judged on ${esc(r.targetLabel)}.<br>Data: FPL. ${pub ? `Published MW${pub.gw} (${fmtDate(pub.shown || pub.date)}), can’t be edited. To change it, fork it.` : 'Draft: change it any time with Fork.'}</p></section>
    <section class="mxsec" id="mxfam"></section>
    <section class="mxsec" style="padding-bottom:40px"><h2 class="d" style="font-size:24px">How it’s graded</h2>
      <p class="mxsmall">Every Matchweek the Top 10 is frozen. Each pick then has <b>4 Matchweeks</b> to beat the median player at his position (90+ minutes needed to be graded). xGI goes through the same test, picking as many players from each position as this metric did, so nobody gains from an easier position. Only weeks that arrive after publishing count; anything earlier is HINDSIGHT. Under 3 graded weeks or 8 graded picks shows Too early.</p></section>`;
}

// ---------- PUBLISHING, LEADERBOARDS, FORKS (SPEC §6) ----------
const BOARDS = [['predict', 'Best predictors'], ['stable', 'Most stable'], ['finds', 'Best finders'], ['adopted', 'Most adopted'], ['newest', 'Newest']];
S.board = 'predict';
let ENTRIES = null;   // [{ m, r, adopts }] for the board and author pages
// Resolve a handle: signed in already, or ask once. Resolves to the handle, or null if cancelled.
async function needHandle() {
  let h = null; try { h = await Cloud.handle(); } catch { toast("Couldn't reach the server. Try again in a moment."); return null; }
  if (h) { localStorage.setItem('sl_handle', h); return h; }
  return new Promise(done => {
    const el = document.createElement('div'); el.className = 'sheet';
    el.innerHTML = `<div class="in" role="dialog" aria-label="Pick a handle"><div class="grab"></div>
      <p class="sub">Publishing puts your handle on the metric. Pick one. Nobody needs your email.</p>
      <input type="text" id="hd2" placeholder="yourhandle" maxlength="20" autocomplete="off" autocapitalize="none" aria-label="Handle">
      <button class="pill lime d" id="hgo2">PICK IT</button>
      <p style="font-size:11px;margin:10px 0 0;color:#46506a">Your handle is yours for good. Keep using this browser to stay signed in.</p></div>`;
    document.body.append(el); let busy = false;
    const go = async () => { if (busy) return; const v = document.getElementById('hd2').value.trim().replace(/^@+/, '').replace(/[^\w.]/g, '').slice(0, 20); if (!v) { toast('A handle, please.'); return; }
      busy = true; try { if (await Cloud.claim(v) === 'taken') { busy = false; toast(`@${v} is taken. Pick another.`); return; } } catch { busy = false; toast("Couldn't reach the server. Try again in a moment."); return; }
      localStorage.setItem('sl_handle', v); el.remove(); done(v); };
    document.getElementById('hgo2').onclick = go; document.getElementById('hd2').onkeydown = e => { if (e.key === 'Enter') go(); };
    el.onclick = e => { if (e.target === el) { el.remove(); done(null); } };
    setTimeout(() => document.getElementById('hd2').focus(), 80);
  });
}
async function publishFlow(mt) {
  if (!Cloud.on) { toast('Publishing needs the server, which isn’t set up yet.'); return; }
  if (!mt.claim || mt.name === 'Untitled metric') { toast('Give it a name and a one-line claim first.'); return; }
  if (!Formula.check(mt.formula).ok) { toast('That formula doesn’t run yet.'); return; }
  const h = await needHandle(); if (!h) return;
  const { db } = await loadMetricData().catch(() => ({})); if (!db) { toast('The match data didn’t load. Try again.'); return; }
  const tl = (Metric.TARGETS[mt.target] || {}).short || mt.target;
  const el = document.createElement('div'); el.className = 'sheet';
  el.innerHTML = `<div class="in" role="dialog" aria-label="Publish this metric"><div class="grab"></div>
    <p class="sub"><b>Publish “${esc(mt.name)}” as @${esc(h)}?</b></p>
    <p class="sub" style="margin-top:6px">The name, claim, formula, positions and what it’s judged on (${esc(tl)}) are locked for good. You can’t edit or delete it. To change it later, fork it.</p>
    <p class="sub" style="margin-top:6px">Its record starts with the Top 10 frozen at MW${db.gw}. Everything before that stays HINDSIGHT and never counts.</p>
    <button class="pill lime d" id="pgo">PUBLISH</button><button class="pill white d" id="pno" style="margin-top:8px">NOT YET</button></div>`;
  document.body.append(el);
  document.getElementById('pno').onclick = () => el.remove(); el.onclick = e => { if (e.target === el) el.remove(); };
  document.getElementById('pgo').onclick = async e => { e.target.disabled = true;
    try { const m = await Cloud.publishMetric({ ...mt, season: DATA.season, gw: db.gw }); el.remove(); ENTRIES = null; S.metric = m; history.replaceState(null, '', '#u=' + m.sid); setScreen('metric'); toast('Published. The season starts testing it now.'); }
    catch (err) { e.target.disabled = false; const msg = (err && err.message) || ''; toast(/duplicate key/.test(msg) ? 'You already have a metric with that name.' : msg && !/fetch|network/i.test(msg) ? msg : "Couldn't reach the server. Try again in a moment."); } };
}
const houseById = id => Metric.HOUSE.find(x => x.id === id);
// Parent credit, adopt button, forks and "beats its parent" lines. Never blocks the five tests.
async function fillMetricExtras(mt) {
  const live = () => S.screen === 'metric' && S.metric === mt;
  try {
    if (mt.forkHouse && houseById(mt.forkHouse)) { const h = houseById(mt.forkHouse); document.getElementById('mxfk').innerHTML = ` · fork of <a href="${metricLink(h)}">@statlab / ${esc(h.name)}</a>`; }
    const parent = mt.forkId ? await Cloud.getMetric(mt.forkId) : null;
    if (parent && live()) document.getElementById('mxfk').innerHTML = ` · fork of <a href="${metricLink(parent)}">@${esc(parent.by)} / ${esc(parent.name)}</a>`;
    if (!mt.sid) return;
    const [counts, mine, forks] = await Promise.all([Cloud.adoptions(), Cloud.adoptedByMe(), Cloud.forksOf(mt.sid)]);
    if (!live()) return;
    const b = document.getElementById('madopt'); let n = counts[mt.sid] || 0, on = mine.has(mt.sid), me = await Cloud.me();
    const paint = () => { b.textContent = (on ? 'ADOPTED' : 'ADOPT') + ` · ${n}`; b.setAttribute('aria-pressed', on); b.disabled = !!me && me === mt.uid; if (b.disabled) b.title = 'It’s yours'; };
    paint();
    b.onclick = async () => { b.disabled = true; try { if (on) { await Cloud.unadopt(mt.sid); on = false; n--; } else { await Cloud.adopt(mt.sid); on = true; n++; } } catch { toast("Couldn't save that. Try again in a moment."); } paint(); };
    // family: parent verdict and forks (each tested, newest family members last)
    const fam = document.getElementById('mxfam'); if (!fam) return;
    const mine_r = await runMetric(mt), items = [];
    if (parent) { const pr = await runMetric(parent), v = Metric.forkVerdict(mine_r, pr);
      if (v === 'child') document.getElementById('mxfv').innerHTML = `${stampH('Beats its parent', 'var(--lime)')} Its record is ahead of @${esc(parent.by)}’s ${esc(parent.name)}.`;
      else if (v === 'parent') document.getElementById('mxfv').innerHTML = `${stampH('Trails its parent', '#FFB347')} @${esc(parent.by)}’s ${esc(parent.name)} has the better record.`; }
    for (const f of forks.slice(0, 8)) { if (!Formula.check(f.formula).ok) continue; const fr = await runMetric(f); if (!live()) return;
      items.push(`<a class="trow mxrow" href="#u=${f.sid}"><b class="d">${esc(f.name)}</b><span>by @${esc(f.by)}</span><span class="mxv">${esc(recLine(fr))}${Metric.forkVerdict(fr, mine_r) === 'child' ? ' · <b style="color:var(--lime)">beats this one</b>' : Metric.forkVerdict(fr, mine_r) === 'parent' ? ' · trails this one' : ''}</span></a>`); }
    if (items.length) fam.innerHTML = `<h2 class="d">Forks <small>${forks.length}</small></h2><div class="tlist" style="padding:6px 0 0">${items.join('')}</div>`;
  } catch {}
}
function recLine(r) { const { rec, live } = recordOf(r); return rec.tooEarly ? 'Too early' : `${rec.verdict}: ${rec.hits} of ${rec.graded} vs ${rec.bhits} of ${rec.bgraded}${live ? '' : ' · HINDSIGHT'}`; }
// Run a list of metrics a few at a time so the page keeps responding. onStep is called after each.
async function runAll(list, onStep) {
  const out = [];
  for (const m of list) { await new Promise(r => setTimeout(r, 0)); if (!Formula.check(m.formula).ok) continue;
    try { out.push({ m, r: await runMetric(m) }); } catch { continue; } if (onStep) onStep(out.length, list.length); }
  return out;
}
async function loadEntries(extra) {
  const fans = Cloud.on ? (await Cloud.recentMetrics(60).catch(() => [])).filter(m => m.season === DATA.season) : [];
  const adopts = Cloud.on ? await Cloud.adoptions().catch(() => ({})) : {};
  return { fans, adopts, runs: await runAll([...Metric.HOUSE, ...fans, ...(extra || [])], extra && extra.onStep) };
}
async function fillBoards() {
  const box = document.getElementById('bdbody'); if (!box) return;
  const tabs = document.getElementById('bdtabs');
  try {
    if (!ENTRIES) { const { adopts, runs } = await loadEntries();
      ENTRIES = runs.map(x => ({ ...x, adopts: adopts[x.m.sid] || 0 })); }
    if (S.screen !== 'metrics') return;
    const paint = () => {
      const bd = Metric.boards(ENTRIES), list = bd[S.board], waiting = ENTRIES.filter(e => !e.r.live.batches || e.r.live.tooEarly).length;
      const firsts = ENTRIES.filter(e => e.m.published).map(e => e.m.published.gw + Metric.CONST.W + 2), first = firsts.length ? Math.min(...firsts) : null;
      const rec = e => { const l = e.r.live, tw = e.r.original.twin ? ` ${stampH('Twin', '#FFB347')}` : '';
        if (S.board === 'stable') return `Consistency ${e.r.stable.r.toFixed(2)} · ${esc(e.r.stable.label)}${tw}`;
        if (S.board === 'finds') return `${l.fhits} of ${l.fgraded} hidden picks paid off${tw}`;
        if (S.board === 'adopted') return `${e.adopts} adopted${tw}`;
        if (S.board === 'newest') return `${e.m.published ? 'MW' + e.m.published.gw : ''} · ${esc(recLine(e.r))}${tw}`;
        return `${esc(l.verdict)}: ${l.hits} of ${l.graded} vs ${l.bhits} of ${l.bgraded} for xGI${tw}`; };
      const empty = { predict:'Nobody has a counted record yet.', stable:'Not enough Matchweeks yet.', finds:'Nobody has three graded hidden picks yet.', adopted:'Nothing adopted yet. Open a metric and hit Adopt.', newest:'Nothing here yet.' }[S.board];
      box.innerHTML = (list.length ? `<div class="tlist" style="padding:6px 0 0">${list.map((e, i) => `<a class="trow mxrow" href="${metricLink(e.m)}"><span class="mxbr"><span class="d mxrk">${S.board === 'newest' ? '' : i + 1}</span><b class="d">${esc(e.m.name)}</b></span><span>@${esc(e.m.by)}${e.m.forkId || e.m.forkHouse ? ' · fork' : ''}</span><span class="mxv">${rec(e)}</span></a>`).join('')}</div>`
        : `<p class="sub2">${empty}${['predict', 'finds'].includes(S.board) && first ? ` The first records can count after MW${first}: a metric needs 3 graded Matchweeks, and only data that arrives after publishing counts.` : ''}</p>`)
        + (['predict', 'finds'].includes(S.board) && waiting ? `<p class="mxsub">${waiting} metric${waiting === 1 ? ' is' : 's are'} waiting for a counted record. Backtests (HINDSIGHT) never rank.</p>` : '');
      tabs.querySelectorAll('button').forEach(b => b.setAttribute('aria-selected', b.dataset.b === S.board));
    };
    tabs.onclick = e => { const b = e.target.closest('[data-b]'); if (b) { S.board = b.dataset.b; paint(); } };
    paint();
  } catch { box.innerHTML = '<p class="sub2">Couldn’t load the leaderboards. Try again in a minute.</p>'; }
}
async function renderAuthor() {
  const h = S.author;
  $app.innerHTML = `<div class="screen" id="mxl">${topbar('@' + esc(h).toUpperCase(), 'METRICS')}
    <p class="sub2" style="margin:4px 22px 0">Every metric by @${esc(h)} with its record, not just the best one.</p><div class="tlist" id="auth"><p class="sub2">Loading…</p></div></div>`;
  document.getElementById('tback').onclick = () => { history.replaceState(null, '', location.pathname); setScreen('metrics'); };
  const box = document.getElementById('auth');
  try {
    if (!Cloud.on) throw 0;
    const list = (await Cloud.metricsBy(h)).filter(m => m.season === DATA.season);
    if (!list.length) { box.innerHTML = '<p class="sub2">No published metrics from this handle yet.</p>'; return; }
    box.innerHTML = list.map(m => `<a class="trow mxrow" href="#u=${m.sid}" id="au${m.sid}"><b class="d">${esc(m.name)}</b><span>${esc(m.claim)}</span><span class="mxv">Checking the record…</span></a>`).join('');
    for (const m of list) { await new Promise(r => setTimeout(r, 0)); if (S.screen !== 'author') return; const el = document.getElementById('au' + m.sid).querySelector('.mxv');
      try { el.textContent = Formula.check(m.formula).ok ? recLine(await runMetric(m)) : 'Can’t run'; } catch { el.textContent = 'Record unavailable'; } }
  } catch { box.innerHTML = '<p class="sub2">Couldn’t reach the server. Try again in a minute.</p>'; }
}

// ---------- boot ----------
const snapCache = {};
function loadSnaps(season) {
  return snapCache[season] ||= (async () => {
    const dir = `snapshots/${season}/`, idx = await (await fetch(dir + 'index.json', { cache:'no-cache' })).json();
    return (await Promise.all(idx.snapshots.map(n => fetch(dir + n + '.json').then(r => r.json())))).sort((a,b) => a.gw - b.gw);
  })().catch(e => { delete snapCache[season]; throw e; });
}
// Duels: a counter is graded exactly like the take it answers (same outcome, same 4-week window, each against its own plain baseline).
async function fillDuel(rc) {
  const el = document.getElementById('duel'); if (!el || !rc.sid || !Cloud.on) return;
  try {
    const pairs = rc.counterOf ? [[await Cloud.get(rc.counterOf), rc]] : (await Cloud.counters(rc.sid)).map(c => [rc, c]);
    if (S.receipt !== rc) return;
    if (!pairs.length || !pairs[0][0]) { el.innerHTML = rc.counterOf ? '' : '<div class="d dh">DUELS</div><p class="dn">No rivals yet. Hit Counter it and take them on.</p>'; return; }
    el.innerHTML = '<div class="d dh">' + (rc.counterOf ? 'DUEL' : 'DUELS') + '</div>' + duelCards(pairs.slice(0, 5), await loadSnaps(rc.season));
  } catch { el.innerHTML = ''; }
}
async function fillRecord(rc) {
  const el = document.getElementById('rec'); if (!el || !window.Grade) return;
  try {
    const snaps = await loadSnaps(rc.season);
    const r = Grade.grade(DIALS, rc, snaps); if (r.error) return;
    const wk = `${Math.min(r.weeks, 3)} of 3 weeks in`;
    if (!r.endGw) { el.innerHTML = `<b>TRACK RECORD</b><br>Too early · 0 of 3 weeks in<br>vs ${baseName(rc)}`; return; }
    el.innerHTML = `<b>TRACK RECORD${r.hindsight ? ' · HINDSIGHT' : ''}</b><br>Oracle: ${r.oracleText}${r.tooEarly ? ' · ' + wk : ' hit'}<br>vs ${baseName(rc)}: ${r.baselineText}<br>Scout: ${r.scoutText}${r.hindsight ? '<br><i>Not counted</i>' : ''}`;
  } catch {}
}
async function route() {
  const t = location.hash.match(/^#t=([0-9a-f-]{36})$/i);
  if (t) {
    if (!Cloud.on) toast("This Receipt lives on the server, which isn't set up yet.");
    else { try { const rc = await Cloud.get(t[1]); if (rc) { rc.id = hash(JSON.stringify([rc.name, rc.by, rc.at, rc.w])); S.receipt = rc; setScreen('receipt'); return; } toast("Can't find that Receipt."); } catch { toast("Couldn't reach the server. Try the link again in a moment."); } }
  }
  const m = location.hash.match(/^#r=(.+)$/);
  if (m) { try { S.receipt = b64d(m[1]); setScreen('receipt'); return; } catch { toast("That Receipt link is mangled. Even Route One football doesn't do that."); } }
  const mm = location.hash.match(/^#m=([a-z0-9-]+)$/);
  if (mm) { const h = Metric.HOUSE.find(x => x.id === mm[1]); if (h) { S.metric = h; setScreen('metric'); return; } toast("Can't find that metric."); }
  const um = location.hash.match(/^#u=([0-9a-f-]{36})$/i);
  if (um) {
    if (!Cloud.on) toast("Published metrics live on the server, which isn't set up yet.");
    else { try { const mt = await Cloud.getMetric(um[1]);
      if (!mt) toast("Can't find that metric.");
      else if (mt.season !== DATA.season || !Formula.check(mt.formula).ok) toast("This metric can't be run on this season's data.");
      else { S.metric = mt; setScreen('metric'); return; } } catch { toast("Couldn't reach the server. Try the link again in a moment."); } }
  }
  const am = location.hash.match(/^#a=([\w.]{1,20})$/);
  if (am) { S.author = am[1]; setScreen('author'); return; }
  const fm = location.hash.match(/^#f=(.+)$/);
  if (fm) { try { const o = b64d(fm[1]); if (typeof o.f !== 'string' || !Formula.check(o.f).ok) throw 0;
      const pos = Array.isArray(o.p) ? o.p.filter(x => [1, 2, 3, 4].includes(x)) : [1, 2, 3, 4];
      S.metric = { name: String(o.n || 'Untitled metric').slice(0, 40), claim: String(o.c || '').slice(0, 120), formula: o.f, pos: pos.length ? pos : [1, 2, 3, 4], target: Metric.TARGETS[o.t] ? o.t : 'pts90', thr: 450, forkOf: o.fk ? String(o.fk).slice(0, 80) : null, forkId: UUID.test(o.fi || '') ? o.fi : null, forkHouse: HOUSE_ID.test(o.fh || '') ? o.fh : null, by: 'you' };
      setScreen('metric'); return; } catch { toast("That metric link is mangled."); } }
  if (location.hash === '#metrics') { setScreen('metrics'); return; }
  if (location.hash === '#home') { S.receipt = null; setScreen('home'); return; }
  const pm = location.hash.match(/^#p=(\d+)$/);
  if (pm && BYID.get(+pm[1])) { S.pid = +pm[1]; S.backTo = S.backTo || 'home'; setScreen('player'); return; }
  if (['home', 'metrics', 'receipt', 'player', 'metric', 'author'].includes(S.screen)) { S.receipt = null; S.screen = 'guess'; }   // a bare address is the front page
  render();
}
async function boot() {
  try {
    DATA = await (await fetch('data.json', { cache:'no-cache' })).json();
  } catch { $app.innerHTML = '<div class="screen center" style="justify-content:center;padding:24px"><div class="d" style="font-size:44px">STAT SHEET MISSING</div><p>The data would not load. Refresh, or try again in a minute.</p></div>'; return; }
  DATA.players.forEach(p => { BYID.set(p.id, p); BYNAME.set(p.n + '|' + p.t, p.id); });
  buildScales();
  [S.a, S.b] = (Debate.pick(DATA.players) || DATA.players).slice(0, 2).map(p => p.id);  // a starting point; Home draws its own
  window.addEventListener('hashchange', route);
  window.addEventListener('popstate', route);
  route();
}
boot();
})();
