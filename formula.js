/* StatLab FC · formula language (SPEC §4). Hand-written tokenizer + parser + evaluator. No eval, no Function, no user code runs.
   A formula is evaluated per player over a list of his matches (rows). A stat name means its total over the current matches;
   rates divide by minutes/starts/matches/price over the SAME matches; `where` narrows the matches for everything to its left.
   Works in browser (window.Formula) and node. */
(function (root) {
'use strict';
const MAX_LEN = 400, MAX_DEPTH = 40;
const dict = o => Object.freeze(Object.assign(Object.create(null), o));  // no prototype: "constructor" or "__proto__" are just unknown words
// per-match stats (match file columns) + friendly aliases
const STATS = dict({
  minutes:'minutes', starts:'starts', points:'FPL points', goals:'goals', assists:'assists', xg:'xG', xa:'xA', xgc:'xG conceded',
  goals_conceded:'goals conceded', clean_sheets:'clean sheets', saves:'saves', tackles:'tackles', cbi:'clearances, blocks and interceptions',
  recoveries:'recoveries', defcon:'defensive contributions', bonus:'bonus points', bps:'BPS', influence:'influence', creativity:'creativity',
  threat:'threat', ict:'ICT', yellow_cards:'yellow cards', red_cards:'red cards', own_goals:'own goals', pens_missed:'penalties missed',
  pens_saved:'penalties saved', apps:'matches played', team_scored:'team goals', team_conceded:'team goals conceded', margin:'winning or losing margin',
  goal_diff:'goal difference',
});
const ALIAS = dict({ goals_scored:'goals', expected_goals:'xg', expected_assists:'xa', clearances_blocks_interceptions:'cbi', defensive_contribution:'defcon',
  total_points:'points', matches:'apps', appearances:'apps', ict_index:'ict', expected_goals_conceded:'xgc' });
const COMBO = dict({ xgi:['xg','xa'], ga:['goals','assists'] });   // shorthand sums
const SCALARS = dict({ price:'price (£m)', ownership:'ownership (%)', price_change:'price change over the last 4 Matchweeks (£m)', ownership_change:'ownership change over the last 4 Matchweeks (points)' });  // player-level, as known at that Matchweek
const FUNCS = dict({ per90:1, per_start:1, per_match:1, per_million:1, max:2, min:2, abs:1, share:1, count:1, last:2 });
const CONDWORDS = dict({ home:1, away:1, started:1, sub:1, win:1, draw:1, loss:1, decisive:1 });
const CONDALIAS = dict({ won:'win', lost:'loss', drew:'draw', bench:'sub' });
// opponent strength = his league position going into that match (table after the previous Matchweek, no lookahead)
const HALVES = dict({ top_half:'top_half', bottom_half:'bottom_half', opponent_top_half:'top_half', opponent_bottom_half:'bottom_half', vs_top_half:'top_half', vs_bottom_half:'bottom_half' });
const KEYWORDS = new Set(['where','and','or','not','vs','result']);
// things people will try that FPL data can't do: explain in one line (SPEC §4 "what it can't do")
const NOPE = dict({
  passes:'FPL data has no passes. They unlock with the Extra data layer later.', shots:'FPL data has no shots. Try threat or xg.',
  dribbles:'FPL data has no dribbles. They unlock with the Extra data layer later.', key_passes:'FPL data has no key passes. Try creativity or xa.',
  touches:'FPL data has no touches.', carries:'FPL data has no carries.', possession:'No free possession data this season.',
  interceptions:'FPL lumps interceptions into cbi (clearances, blocks and interceptions).', clearances:'Use cbi (clearances, blocks and interceptions).',
  level:'FPL only has the final score, nothing inside the match. Closest honest version: where margin <= 1.',
  trailing:'FPL only has the final score. Try where result = loss, or where margin <= 1.', leading:'FPL only has the final score. Try where result = win.',
  minute:'Nothing inside the match timeline on FPL data. Try where margin <= 1 for close games.', xgi90:'Write it as per90(xgi).',
});
class FormulaError extends Error { constructor(msg, pos) { super(msg); this.pos = pos; } }

// ---------- tokenizer ----------
function tokenize(src) {
  if (typeof src !== 'string') throw new FormulaError('Formula must be text', 0);
  if (src.length > MAX_LEN) throw new FormulaError(`Keep it under ${MAX_LEN} characters`, MAX_LEN);
  const out = []; let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    if (/[0-9.]/.test(c)) { const m = /^(\d+\.?\d*|\.\d+)/.exec(src.slice(i)); if (!m) throw new FormulaError('Odd number', i); out.push({ t:'num', v:+m[1], pos:i }); i += m[1].length; continue; }
    if (/[A-Za-z_]/.test(c)) { const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(i)); out.push({ t:'id', v:m[0].toLowerCase(), raw:m[0], pos:i }); i += m[0].length; continue; }
    const two = src.slice(i, i + 2);
    if (['<=','>=','!=','=='].includes(two)) { out.push({ t:'op', v: two === '==' ? '=' : two, pos:i }); i += 2; continue; }
    const map = { '≤':'<=', '≥':'>=', '≠':'!=', '×':'*', '÷':'/', '−':'-' };
    if (map[c]) { out.push({ t:'op', v:map[c], pos:i }); i++; continue; }
    if ('+-*/(),<>='.includes(c)) { out.push({ t:'op', v:c, pos:i }); i++; continue; }
    throw new FormulaError(`Can't use "${c}" here`, i);
  }
  out.push({ t:'end', pos:src.length });
  return out;
}

// ---------- parser ----------
function parse(src) {
  const toks = tokenize(src); let p = 0, depth = 0;
  const peek = () => toks[p], next = () => toks[p++];
  const isOp = v => toks[p].t === 'op' && toks[p].v === v, isId = v => toks[p].t === 'id' && toks[p].v === v;
  const expect = v => { if (!isOp(v)) throw new FormulaError(`Expected "${v}"`, peek().pos); p++; };
  const deep = f => { if (++depth > MAX_DEPTH) throw new FormulaError('Too deeply nested', peek().pos); try { return f(); } finally { depth--; } };
  const CMP = ['<','<=','>','>=','=','!='];

  // `where` narrows the matches for everything to its left. After one, more terms can follow, each with its own where:
  // per90(xgi) where vs bottom_half - per90(xgi) where vs top_half  ==  (per90(xgi) where vs bottom_half) - (per90(xgi) where vs top_half)
  function expr() { return deep(() => {
    let e = sum(); if (!isId('where')) return e;
    p++; e = { k:'where', e, c: cond() };
    const factorW = () => { let f = unary(); if (isId('where')) { p++; f = { k:'where', e:f, c: cond() }; } return f; };
    const prodTail = f => { while (isOp('*') || isOp('/')) { const o = next().v; f = { k:'bin', o, a:f, b:factorW() }; } return f; };
    e = prodTail(e);
    while (isOp('+') || isOp('-')) { const o = next().v; e = { k:'bin', o, a:e, b:prodTail(factorW()) }; }
    return e; }); }
  function sum() { let e = prod(); while (isOp('+') || isOp('-')) { const o = next().v; e = { k:'bin', o, a:e, b:prod() }; } return e; }
  function prod() { let e = unary(); while (isOp('*') || isOp('/')) { const o = next().v; e = { k:'bin', o, a:e, b:unary() }; } return e; }
  function unary() { if (isOp('-')) { p++; return deep(() => ({ k:'neg', e:unary() })); } return atom(); }
  function atom() {
    const t = peek();
    if (t.t === 'num') { p++; return { k:'num', v:t.v }; }
    if (isOp('(')) { p++; const e = expr(); expect(')'); return e; }
    if (t.t !== 'id') throw new FormulaError(t.t === 'end' ? 'Formula ends too early' : `Didn't expect "${t.v}"`, t.pos);
    p++;
    const n = ALIAS[t.v] || t.v;
    if (FUNCS[n]) {
      if (!isOp('(')) throw new FormulaError(`${n} needs brackets, like ${n}(goals)`, t.pos);
      p++;
      let node;
      if (n === 'share' || n === 'count') { if (isId('matches') && toks[p + 1].t === 'id' && toks[p + 1].v === 'where') p += 2; node = { k:'fn', n, c: cond() }; }
      else if (n === 'last') {
        const nt = next(); if (nt.t !== 'num' || nt.v !== Math.floor(nt.v) || nt.v < 1 || nt.v > 38) throw new FormulaError('last needs a whole number of matches first, like last(5, per90(goals))', nt.pos);
        expect(','); node = { k:'fn', n, num: nt.v, args:[expr()] };
      } else { const args = [expr()]; while (isOp(',')) { p++; args.push(expr()); } if (args.length !== FUNCS[n]) throw new FormulaError(`${n} takes ${FUNCS[n]} input${FUNCS[n] > 1 ? 's' : ''}`, t.pos); node = { k:'fn', n, args }; }
      expect(')'); return node;
    }
    if (STATS[n]) return { k:'stat', n };
    if (COMBO[n]) return { k:'combo', n };
    if (SCALARS[n]) return { k:'scalar', n };
    if (CONDWORDS[n] || CONDALIAS[n] || HALVES[n] || KEYWORDS.has(n)) throw new FormulaError(`"${t.raw}" is a condition. Put it after where, like per90(goals) where ${n === 'vs' ? 'vs top_half' : n}`, t.pos);
    if (NOPE[n]) throw new FormulaError(NOPE[n], t.pos);
    throw new FormulaError(`Unknown stat "${t.raw}"`, t.pos);
  }
  function cond() { return deep(() => { let c = andc(); while (isId('or')) { p++; c = { k:'or', a:c, b:andc() }; } return c; }); }
  function andc() { let c = notc(); while (isId('and')) { p++; c = { k:'and', a:c, b:notc() }; } return c; }
  function notc() { if (isId('not')) { p++; return deep(() => ({ k:'not', c:notc() })); } return catom(); }
  function catom() {
    const t = peek();
    if (isOp('(')) { // either a bracketed condition or a bracketed number that gets compared: try condition first
      const save = p;
      try { p++; const c = cond(); expect(')'); if (!(peek().t === 'op' && CMP.includes(peek().v))) return c; } catch (e) { if (!(e instanceof FormulaError)) throw e; }
      p = save;
    }
    if (t.t === 'id' && (CONDWORDS[t.v] || CONDALIAS[t.v])) { p++; return { k:'flag', n: CONDALIAS[t.v] || t.v }; }
    if (t.t === 'id' && HALVES[t.v]) { p++; return { k:'vs', half: HALVES[t.v] }; }
    if (isId('vs')) {
      p++; const o = next();
      if (o.t === 'id' && HALVES[o.v]) return { k:'vs', half:HALVES[o.v] };
      if (o.t === 'id' && /^[a-z]{3}$/.test(o.v)) return { k:'vs', team:o.v.toUpperCase() };
      throw new FormulaError('After vs put top_half, bottom_half or a club code like ARS', o.pos);
    }
    if (isId('result')) {
      p++; const op = next(); if (op.t !== 'op' || (op.v !== '=' && op.v !== '!=')) throw new FormulaError('Write result = win, draw or loss', op.pos);
      const r = next(); if (r.t !== 'id' || !['win','draw','loss'].includes(r.v)) throw new FormulaError('result can be win, draw or loss', r.pos);
      const c = { k:'flag', n:r.v }; return op.v === '=' ? c : { k:'not', c };
    }
    const a = sum(), op = peek();
    if (op.t !== 'op' || !CMP.includes(op.v)) throw new FormulaError('A condition needs a comparison, like goals >= 1, or a word like home', op.pos);
    p++; return { k:'cmp', o:op.v, a, b:sum() };
  }
  const ast = expr();
  if (peek().t !== 'end') { const t = peek(); throw new FormulaError(t.t === 'id' && t.v === 'where' ? 'Only one where per bracket. Join conditions with and' : `Didn't expect "${t.raw || t.v}" here`, t.pos); }
  return ast;
}

// ---------- evaluator ----------
// rows: the player's match objects (per-match stat fields + home/started/result/opp...). env: { price, ownership, rankOf(team) -> 1..20 }
const div = (a, b) => (b ? a / b : 0);           // dividing by zero gives 0 (use max(1, x) to guard on purpose)
const fin = x => (Number.isFinite(x) ? x : 0);
const sumOf = (rows, k) => { let s = 0; for (const r of rows) s += r[k] || 0; return s; };
function ev(n, rows, env) {
  switch (n.k) {
    case 'num': return n.v;
    case 'stat': return n.n === 'apps' ? rows.length : sumOf(rows, n.n);
    case 'combo': return COMBO[n.n].reduce((s, k) => s + sumOf(rows, k), 0);
    case 'scalar': return env[n.n] || 0;
    case 'neg': return -ev(n.e, rows, env);
    case 'bin': { const a = ev(n.a, rows, env), b = ev(n.b, rows, env); return fin(n.o === '+' ? a + b : n.o === '-' ? a - b : n.o === '*' ? a * b : div(a, b)); }
    case 'where': return ev(n.e, rows.filter(r => test(n.c, r, env)), env);
    case 'fn': {
      switch (n.n) {
        case 'per90': return fin(div(ev(n.args[0], rows, env) * 90, sumOf(rows, 'minutes')));
        case 'per_start': return fin(div(ev(n.args[0], rows, env), sumOf(rows, 'starts')));
        case 'per_match': return fin(div(ev(n.args[0], rows, env), rows.length));
        case 'per_million': return fin(div(ev(n.args[0], rows, env), env.price || 0));
        case 'max': return Math.max(ev(n.args[0], rows, env), ev(n.args[1], rows, env));
        case 'min': return Math.min(ev(n.args[0], rows, env), ev(n.args[1], rows, env));
        case 'abs': return Math.abs(ev(n.args[0], rows, env));
        case 'share': return div(rows.filter(r => test(n.c, r, env)).length, rows.length);
        case 'count': return rows.filter(r => test(n.c, r, env)).length;
        case 'last': return ev(n.args[0], rows.slice(-n.num), env);
      }
    }
  }
  return 0;
}
function test(c, r, env) {
  switch (c.k) {
    case 'and': return test(c.a, r, env) && test(c.b, r, env);
    case 'or': return test(c.a, r, env) || test(c.b, r, env);
    case 'not': return !test(c.c, r, env);
    case 'flag': return c.n === 'home' ? r.home : c.n === 'away' ? !r.home : c.n === 'started' ? r.starts > 0 : c.n === 'sub' ? !(r.starts > 0) : c.n === 'decisive' ? isDecisive(r) : r.result === c.n;
    case 'vs': { if (c.team) return r.opp === c.team; const k = r.opp_rank !== undefined ? r.opp_rank : env.rankOf ? env.rankOf(r.opp) : null;
      if (k == null) return false;   // MW1: no table yet, so neither half
      return c.half === 'top_half' ? k <= 10 : k > 10; }
    case 'cmp': { const a = ev(c.a, [r], env), b = ev(c.b, [r], env), e = 1e-9;
      return c.o === '<' ? a < b - e : c.o === '<=' ? a <= b + e : c.o === '>' ? a > b + e : c.o === '>=' ? a >= b - e : c.o === '=' ? Math.abs(a - b) <= e : Math.abs(a - b) > e; }
  }
  return false;
}
// Decisive (final score only): he scored or assisted, his team didn't lose, and without his goals + assists the result would have been worse
// (a draw: any involvement; a win: involvements >= the winning margin). Assists count fully, so it's a generous proxy.
const isDecisive = r => { const gi = (r.goals || 0) + (r.assists || 0); return gi >= 1 && (r.result === 'draw' || (r.result === 'win' && gi >= r.margin)); };
const evaluate = (ast, rows, env) => fin(ev(ast, rows, env || {}));

// ---------- plain English (rule-based, no AI) ----------
const cap = s => (/^x[GA]/.test(s) ? s : s.charAt(0).toUpperCase() + s.slice(1));
function say(n, top) {
  switch (n.k) {
    case 'num': return String(n.v);
    case 'stat': return STATS[n.n];
    case 'combo': return n.n === 'xgi' ? 'xG plus xA' : 'goals plus assists';
    case 'scalar': return SCALARS[n.n];
    case 'neg': return 'minus ' + say(n.e);
    case 'bin': { const w = { '+':'plus', '-':'minus', '*':'times', '/':'divided by' }[n.o]; const s = `${say(n.a)} ${w} ${say(n.b)}`; return top ? s : (n.o === '+' || n.o === '-') && !top ? `(${s})` : s; }
    case 'where': return top ? `${say(n.e, true)}, only in matches where ${sayc(n.c)}` : `(${say(n.e, true)} in matches where ${sayc(n.c)})`;
    case 'fn': switch (n.n) {
      case 'per90': return `${say(n.args[0], true)} per 90`;
      case 'per_start': return `${say(n.args[0], true)} per start`;
      case 'per_match': return `${say(n.args[0], true)} per match`;
      case 'per_million': return `${say(n.args[0], true)} per £1m of price`;
      case 'max': return `the bigger of ${say(n.args[0], true)} and ${say(n.args[1], true)}`;
      case 'min': return `the smaller of ${say(n.args[0], true)} and ${say(n.args[1], true)}`;
      case 'abs': return `the size of ${say(n.args[0], true)}`;
      case 'share': return `how often ${sayc(n.c)}`;
      case 'count': return `the number of matches where ${sayc(n.c)}`;
      case 'last': return `${say(n.args[0], true)} over his last ${n.num} matches`;
    }
  }
  return '';
}
function sayc(c) {
  switch (c.k) {
    case 'and': { const w = x => (x.k === 'or' ? `(${sayc(x)})` : sayc(x)); return `${w(c.a)} and ${w(c.b)}`; }
    case 'or': return `${sayc(c.a)} or ${sayc(c.b)}`;
    case 'not': return c.c.k === 'flag' && ['win','draw','loss'].includes(c.c.n) ? `the result wasn't a ${c.c.n}` : `not (${sayc(c.c)})`;
    case 'flag': return { home:'he played at home', away:'he played away', started:'he started', sub:'he came off the bench', win:'his team won', draw:'it was a draw', loss:'his team lost', decisive:'his goals or assists could have swung the final score (a guess from the score: FPL has no goal times)' }[c.n];
    case 'vs': return c.team ? `the opponent was ${c.team}` : `the opponent was in the ${c.half === 'top_half' ? 'top' : 'bottom'} half`;
    case 'cmp': return `${say(c.a, true)} ${{ '<':'is under', '<=':'is at most', '>':'is over', '>=':'is at least', '=':'is', '!=':'is not' }[c.o]} ${say(c.b, true)}`;
  }
  return '';
}
const describe = ast => cap(say(ast, true)) + '.';

// Which stats a formula uses (for the page and the Sane check)
function uses(ast, acc = new Set()) {
  if (!ast || typeof ast !== 'object') return acc;
  if (ast.k === 'stat' || ast.k === 'scalar') acc.add(ast.n);
  if (ast.k === 'combo') COMBO[ast.n].forEach(k => acc.add(k));
  for (const v of Object.values(ast)) if (v && typeof v === 'object') Array.isArray(v) ? v.forEach(x => uses(x, acc)) : uses(v, acc);
  return acc;
}
function check(src) { try { const ast = parse(src); return { ok:true, ast, text: describe(ast) }; } catch (e) { if (e instanceof FormulaError) return { ok:false, error:e.message, pos:e.pos }; throw e; } }

const api = { parse, evaluate, describe, check, uses, FormulaError, STATS, SCALARS, FUNCS, CONDWORDS, COMBO };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Formula = api;
})(typeof window !== 'undefined' ? window : globalThis);
