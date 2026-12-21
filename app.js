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

let DATA, BYID = new Map(), SCALE = {};
const S = { screen:'home', a:null, b:null, w:defaults(), thr:DEF_THR, startLeader:null, flipped:false, more:false, receipt:null };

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

// ---------- hot pair ----------
function hotPair() {
  const r = ranked(defaults(), DEF_THR).slice(0, 16);
  let best = null;
  for (let i = 1; i < r.length - 1; i++) {
    const [x, y] = [r[i], r[i+1]];
    if (x[0].t === y[0].t) continue;
    const gap = x[1] - y[1];
    if (!best || gap < best.gap) best = { gap, a:x[0], b:y[0] };
  }
  return best ? [best.a, best.b] : [r[0][0], r[1][0]];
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
  ({ home:renderHome, flip:renderFlip, lock:renderLock, receipt:renderReceipt })[S.screen]();
}

function kitStyle(c) { return `background-color:${c};`; }

function renderHome() {
  const a = BYID.get(S.a), b = BYID.get(S.b);
  const [ca, cb] = kitPair(a.t, b.t);
  $app.innerHTML = `
  <div class="screen" id="home">
    <button class="kit half ${isLight(ca)?'dark':''}" style="${kitStyle(ca)}" data-pick="a" aria-label="Change first player: ${esc(a.n)}">
      <span class="top"><span class="d brand">STATLAB FC</span><span>HOT PAIR · MW${DATA.gw}</span></span>
      <span><span class="tag">${esc(DATA.teams[a.t].n.toUpperCase())} · ${POS[a.p].toUpperCase()} ⌄</span><span class="nm d" style="${nmFs(a.n,1)}">${esc(a.n)}</span></span>
    </button>
    <button class="kit half ${isLight(cb)?'dark':''}" style="${kitStyle(cb)};padding:104px 24px 116px" data-pick="b" aria-label="Change second player: ${esc(b.n)}">
      <span><span class="nm d" style="${nmFs(b.n,1)}">${esc(b.n)}</span><span class="tag">${esc(DATA.teams[b.t].n.toUpperCase())} · ${POS[b.p].toUpperCase()} ⌄</span></span>
    </button>
    <div class="stampv d" style="top:50%">WHO'S BETTER?</div>
    <div class="actions"><button class="howbtn" id="how" aria-haspopup="dialog"><b>?</b> HOW IT WORKS · 4 STEPS</button><button class="pill lime d" id="settle" style="background:var(--night)">SETTLE IT <span style="font-family:system-ui">→</span></button></div>
  </div>`;
  $app.querySelectorAll('[data-pick]').forEach(el => el.onclick = () => openPicker(el.dataset.pick));
  document.getElementById('settle').onclick = startFlip;
  document.getElementById('how').onclick = openGuide;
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
  S.w = defaults(); S.more = false;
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
  document.getElementById('back').onclick = () => setScreen('home');
  document.getElementById('reset').onclick = () => { S.w = defaults(); S.thr = DEF_THR; S.flipped=false; renderFlip(); };
  document.getElementById('lock').onclick = () => setScreen('lock');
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
function openPicker(which) {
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
        <span>Graded on ${OUT_SHORT[lockOutcome(S.w)]}, 4 MWs</span><span class="hl">vs ${Grade.BASELINES[lockOutcome(S.w)].label.toLowerCase()}</span>${S.counter ? `<span class="hl">DUEL vs @${esc(S.counter.by)}</span>` : ''}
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
  let saved = rc;
  if (Cloud.on && !localOnly) {
    try { saved = await Cloud.save(rc); }
    catch { saved = rc; toast("Couldn't save to the server. This take lives on this device and in its link."); }
  }
  saved.id = hash(JSON.stringify([saved.name, saved.by, saved.at, saved.w]));
  const enc = b64e(saved);
  try { const k = JSON.parse(localStorage.getItem('sl_takes')||'[]'); k.unshift(enc); localStorage.setItem('sl_takes', JSON.stringify(k.slice(0,50))); } catch {}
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
        <div><div style="font-size:11px;letter-spacing:.14em">#1 ON THIS FORMULA</div><div class="nm d">${esc(rc.top[0][0])}</div></div>
        </div>
      <div class="rbody">
        <span class="badge">LOCKED IN ${fmtDate(rc.at)}</span>
        <div class="claim d">${esc(rc.claim)}</div>
        ${rc.top.slice(1).map((t,i) => `<div class="row"><b>${i+2}</b><span>${esc(t[0])}</span><span style="color:var(--mute)">${esc(t[1])}</span><span>${t[2].toFixed(2)}</span></div>`).join('')}
      </div>
      <details class="rformula"><summary>Show the formula</summary>${esc(formula)}. Players need ${rc.thr}+ minutes. Scored per 90 on ${seasonLabel(rc.season)} data up to GW${rc.gw}.</details>
      <div class="rfoot"><span id="rec"><b>TRACK RECORD</b><br>Too early · ${Math.min(graded,3)} of 3 weeks in<br>vs ${baseName(rc)}</span>
        <span style="text-align:right">@${esc(rc.by)}<br><b>${esc(location.host||'statlab.fc')}</b></span></div>
    </article>
    <section class="replay"><button class="d o" id="rpb">REPLAY ON PAST WEEKS</button><div id="rpo"></div></section>
    <section class="duels" id="duel"></section>
    <div class="center" style="font-size:12px;color:var(--mute)">Saves as 1080×1350. ${rc.sid ? 'Saved for good. The link opens this card anywhere.' : 'The link rebuilds this card anywhere.'}</div>
    <div class="sharegrid"><button class="d" id="wa">WHATSAPP</button><button class="d" id="sh">SHARE</button><button class="d o" id="sv">SAVE</button></div>
    <div class="links"><button id="counter">${rc.sid && mine ? 'Dare a mate to counter it →' : 'Counter it →'}</button><button id="own">${mine?'Make another take':'Make your own take'}</button>${Cloud.on && mine ? '<button id="mytakes">My takes</button>' : ''}</div>
  </div><div class="foot">Stat Sheet: Fantasy Premier League data via vaastav/Fantasy-Premier-League, ${esc(rc.upd)}. Hobby project, not affiliated with the Premier League.</div></div>`;
  fillRecord(rc); fillDuel(rc);
  document.getElementById('rpb').onclick = () => replayView(rc);
  document.getElementById('wa').onclick = () => window.open('https://wa.me/?text=' + encodeURIComponent(`${rc.name}: ${rc.claim}. #1 is ${rc.top[0][0]}. Locked in ${fmtDate(rc.at)}. Counter it: ${shareUrl(rc)}`), '_blank', 'noopener');
  document.getElementById('sh').onclick = () => shareCard(rc);
  document.getElementById('sv').onclick = async () => { const blob = await cardBlob(rc); download(blob, `statlab-${idStr(rc.id)}.png`); };
  document.getElementById('counter').onclick = async () => {
    // Ownership is the account, not the handle remembered in localStorage (which can go stale).
    let own = mine; if (rc.sid && Cloud.on) { try { const u = await Cloud.me(); if (rc.uid && u) own = rc.uid === u; } catch {} }
    S.w = defaults(); DIALS.forEach(d => { if (rc.w[d.k] != null) S.w[d.k] = rc.w[d.k]; }); S.thr = rc.thr;
    const [a,b] = rc.cmp && BYID.get(rc.cmp[0]) && BYID.get(rc.cmp[1]) ? rc.cmp : [S.a,S.b]; S.a=a; S.b=b;
    S.startLeader = score(BYID.get(S.a),S.w) >= score(BYID.get(S.b),S.w) ? 'a' : 'b'; S.flipped=false; S.more=true; S.draftName=null;
    S.counter = rc.sid && !own && Cloud.on ? { sid: rc.sid, by: rc.by, outcome: outOf(rc) } : null;
    history.pushState(null,'',location.pathname); setScreen('flip'); toast(S.counter ? `Duel with @${rc.by}. Their formula, your dials.` : 'Their formula, your dials. Counter away.');
  };
  document.getElementById('own').onclick = () => { S.counter = null; history.pushState(null,'',location.pathname); S.receipt = null; setScreen('home'); };
  document.getElementById('mytakes')?.addEventListener('click', openMine);
}

async function openMine() {
  const el = document.createElement('div'); el.className = 'sheet';
  el.innerHTML = `<div class="in" role="dialog" aria-label="My takes"><div class="grab"></div><div class="d mth">MY TAKES</div><div id="mtl" class="mtl">Loading…</div></div>`;
  document.body.append(el);
  el.onclick = e => { if (e.target === el) el.remove(); };
  const box = el.querySelector('#mtl');
  try {
    const list = await Cloud.mine();
    if (!list.length) { box.textContent = 'Nothing locked in yet on this browser.'; return; }
    box.innerHTML = list.map(t => `<a class="mtr" href="#t=${esc(t.sid)}"><b>${esc(t.name)}</b><span>${t.counterOf ? 'Duel · ' : ''}${esc(t.claim)}</span><time>${fmtDate(t.at)}</time></a>`).join('');
    box.querySelectorAll('a').forEach(a => a.addEventListener('click', () => el.remove()));
  } catch { box.textContent = "Couldn't reach the server. Try again in a moment."; }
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
        <p><b>Your formula</b> = how many of your Top 10 beat the median player. <b>The plain list</b> = the same test for a simple list with no formula (goals + assists, or clean sheets for defensive formulas). Higher is better.</p>
        <p><b>Outcome</b> = the scoreboard that decides if a pick did well: <select id="rpo-sel" aria-label="Outcome">${Object.entries(OUT_NAMES).map(([k,v]) => `<option value="${k}"${k===outcome?' selected':''}>${v}${auto&&k===outcome?' (auto)':''}</option>`).join('')}</select> Defensive formulas are auto-matched to clean sheets, since goals and assists are unfair to defenders.</p>
        <p>You could already see this data, so it is for fun. It never counts toward your record and is never ranked.</p></details>
      ${rows.length ? `<div class="rpt"><div class="rph"><span>Locked at → checked at</span><span>Your formula</span><span>${esc(rows[0].baselineLabel)}</span></div>${rows.map(r => { const nm = ids => ids.map((id,i) => `${i+1}. ${esc(BYID.get(id)?.n || '#'+id)}${r.oracle.hitIds.includes(id) || r.baseline.hitIds.includes(id) ? ' ✓' : ''}`).join('<br>');
        return `<details class="rpd"><summary class="rpr"><span>MW${r.lockGw} → MW${r.endGw}</span><span class="${r.beats > 0 ? 'win' : ''}">${r.oracleText}</span><span>${r.baselineText}</span></summary>
        <div class="rpl"><div><b>Your Top 10</b><br>${nm(r.top)}</div><div><b>${esc(r.baselineLabel)} Top 10</b><br>${nm(r.baseTop)}</div></div></details>`; }).join('')}</div>
      <p class="rpn">Lime = your formula beat the plain list that week. "6 of 10" means 6 of 10 picks beat the median. Tap a row to see the names (✓ = beat the median).</p>` : '<p class="rpn">Too early. Not enough backfilled weeks for a fair replay.</p>'}</div>`;
  document.getElementById('rpo-sel').onchange = e => replayView(rc, e.target.value);
  } catch { el.innerHTML = '<p class="rpn">Could not load the past weeks. Try again.</p>'; }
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
    const snaps = await loadSnaps(rc.season);
    const side = t => { const g = Grade.grade(DIALS, t, snaps); const done = g.endGw && !g.tooEarly;
      return { t, g, done, sc: done && g.beats != null ? g.beats : null, line: g.error ? 'No data' : !g.endGw ? 'Too early' : `${g.oracleText} vs ${g.baselineText}` }; };
    const cell = (x, win) => `<a class="dside${win ? ' win' : ''}" href="#t=${esc(x.t.sid)}"><b class="d">${esc(x.t.name.toUpperCase())}</b><span>@${esc(x.t.by)}</span><span>#1 ${esc(x.t.top[0][0])}</span><span>${esc(x.line)}</span>${x.g.hindsight && x.done ? '<i>Hindsight, not counted</i>' : ''}</a>`;
    el.innerHTML = '<div class="d dh">' + (rc.counterOf ? 'DUEL' : 'DUELS') + '</div>' + pairs.slice(0, 5).map(([p, c]) => {
      const a = side(p), b = side(c), both = a.sc != null && b.sc != null && a.g.counts && b.g.counts;
      const win = both && a.sc !== b.sc ? (a.sc > b.sc ? 'a' : 'b') : null;
      const state = !both ? (a.done && b.done ? 'Graded on past weeks, so no winner' : 'Open. Settles when both have 3+ weeks of live data') : win ? `@${esc((win === 'a' ? a : b).t.by)} is ahead` : 'Level';
      return `<div class="duelc"><div class="dgrid">${cell(a, win === 'a')}<span class="vs d">VS</span>${cell(b, win === 'b')}</div><div class="dst">${state}. Hit rate is shown next to each one's plain baseline.</div></div>`;
    }).join('');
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
  if (S.screen === 'receipt') { S.receipt = null; S.screen = 'home'; }
  render();
}
async function boot() {
  try {
    DATA = await (await fetch('data.json', { cache:'no-cache' })).json();
  } catch { $app.innerHTML = '<div class="screen center" style="justify-content:center;padding:24px"><div class="d" style="font-size:44px">STAT SHEET MISSING</div><p>The data would not load. Refresh, or try again in a minute.</p></div>'; return; }
  DATA.players.forEach(p => BYID.set(p.id, p));
  buildScales();
  [S.a, S.b] = hotPair().map(p => p.id);
  window.addEventListener('hashchange', route);
  window.addEventListener('popstate', route);
  route();
}
boot();
})();
