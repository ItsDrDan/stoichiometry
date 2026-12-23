#!/usr/bin/env node
/* Limiting-reactant checks (class method: product from each reactant, less product = limiting, leftover = start − used).
   Loads index.html in jsdom, draws many limiting questions of every kind (Practice mass, solution and gas variants,
   Challenge limiting stages, Learn level 8) for CHEM 3A and CHEM 1A, and checks the game's limiting reactant, theoretical
   yield, leftover, percent yield, guide steps and factor-card stages against a calculation written here from the numbers
   in the prompt (atomic masses from the page's own table). Also checks the CHEM 3A "First step: BALANCE!" step: the right
   choice balances by an atom count made here, every wrong choice does not (or is not in lowest terms) and has a reason,
   and that no student-facing text uses the old "reaction extent / divide by coefficient" method.
   Usage: node tools/check-limiting.js [rounds]   (default 400 per kind and course) */
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), SIB = path.join(ROOT, '..');
let jsdom; try { jsdom = require('jsdom'); } catch (e) { jsdom = require(path.join(SIB, 'labpractical', 'tools', 'check', 'node_modules', 'jsdom')); }
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
let checks = 0, fails = 0; const seen = new Set();
const ok = (c, m) => { checks++; if (!c) { fails++; const k = m.slice(0, 90); if (!seen.has(k) && seen.size < 40) { seen.add(k); console.log('FAIL  ' + m.slice(0, 400)); } } };
const vc = new jsdom.VirtualConsole(); const errs = []; vc.on('jsdomError', e => errs.push(e.message));
let mathfmt = null; try { mathfmt = require(path.join(SIB, 'games', 'brand', 'mathfmt.v1.js')); } catch (e) {}
const dom = new jsdom.JSDOM(html, { runScripts: 'dangerously', url: 'https://itsdrdan.github.io/stoichiometry/', virtualConsole: vc, pretendToBeVisual: true,
  beforeParse(w) { if (mathfmt) w.ddMath = mathfmt; w.eval(fs.readFileSync(path.join(SIB, 'games', 'brand', 'chemparse.v2.js'), 'utf8')); w.scrollTo = () => {}; w.HTMLElement.prototype.scrollIntoView = function () {}; } });
const w = dom.window, G = n => w.eval(n);
const state = G('state'), formulas = G('formulas'), masses = G('masses'), R = G('R');

/* independent molar mass (sum of count × atomic mass, rounded like the Yellow Sheet sums) and atom counts */
const molar = f => { const a = formulas[f]; const dp = Math.min(...Object.keys(a).map(e => (masses[e].split('.')[1] || '').length)); return Number(Object.entries(a).reduce((s, [e, n]) => s + Number(masses[e]) * n, 0).toFixed(dp)); };
const co = (e, f) => [...e.lhs, ...e.rhs].find(x => x[0] === f)[1];
const close = (x, y, t = 1e-6) => Number.isFinite(x) && Number.isFinite(y) && Math.abs(x - y) <= Math.abs(y) * t + 1e-12;
const text = h => String(h || '').replace(/<[^>]+>/g, '').replace(/&rarr;/g, '→');
const SUP = { '⁰': 0, '¹': 1, '²': 2, '³': 3, '⁴': 4, '⁵': 5, '⁶': 6, '⁷': 7, '⁸': 8, '⁹': 9 };
/* numbers a student reads in the measured amounts (<span class="measure">), with "× 10ⁿ" read too */
const nums = h => [...String(h).matchAll(/<span class="measure">([^<]*)<\/span>/g)].flatMap(m => [...m[1].matchAll(/(\d+(?:\.\d*)?)(?:\s*×\s*10([⁻]?)([⁰¹²³⁴⁵⁶⁷⁸⁹]+))?/g)].map(x => Number(x[1]) * (x[3] ? Math.pow(10, (x[2] ? -1 : 1) * Number([...x[3]].map(c => SUP[c]).join(''))) : 1)));
const BAD = /extent|÷ *coefficient|by (its|the|each)[a-z ]*coefficient|mol reaction|n\/coefficient|moles\/coefficient/i;
function noOldMethod(q, g, tag) {
  const all = [q.prompt, q.solutionExtra, q.finalExplain, ...(q.hints || []), ...(g || []).flatMap(s => [s.title, s.ask, s.explain, s.setup, ...Object.values(s.why || {})]), ...((q.alts || q.traps || []).map(t => t.msg))].join(' ');
  ok(!BAD.test(all), tag + ': old "reaction extent / ÷ coefficient" wording: ' + (all.match(BAD) || [''])[0]);
}
/* independent answer for two given reactants */
function solve(e, prod, amtA, amtB, kind, cond) {
  const [[a, ca], [b, cb]] = e.lhs, cp = co(e, prod);
  const toMol = (f, v) => kind === 'mass' ? v / molar(f) : kind === 'soln' ? v / 1000 * (f === a ? cond.MA : cond.MB) : cond.P * v / (R * cond.T);
  const fromMol = (f, n) => kind === 'gas' ? n * R * cond.T / cond.P : n * molar(f);
  const nA = toMol(a, amtA), nB = toMol(b, amtB);
  const prodA = fromMol(prod, nA * cp / ca), prodB = fromMol(prod, nB * cp / cb);   // "Assuming A is limiting", "Assuming B is limiting"
  const lim = prodA < prodB ? a : b, ex = lim === a ? b : a, nLim = lim === a ? nA : nB, nEx = lim === a ? nB : nA;
  const usedMol = nLim * co(e, ex) / co(e, lim);                                   // chain from the limiting reactant
  const leftover = kind === 'mass' ? (lim === a ? amtB : amtA) - usedMol * molar(ex) : kind === 'gas' ? (lim === a ? amtB : amtA) - usedMol * R * cond.T / cond.P : (nEx - usedMol) * molar(ex);
  return { lim, ex, theory: Math.min(prodA, prodB), more: Math.max(prodA, prodB), leftover, prodA, prodB };
}
function checkGuideAndBuilder(q, want, tag) {
  const g = G('buildGuide')(q), cmp = g.find(s => s.title === 'Compare');
  ok(!!cmp && cmp.answer === want.lim, tag + ': guide Compare answer ' + (cmp && cmp.answer) + ' vs ' + want.lim);
  ok(cmp && cmp.why && Object.keys(cmp.why).length === 1 && cmp.why[want.ex], tag + ': Compare step has a why-wrong for the excess reactant');
  const chains = g.filter(s => /^Assuming /.test(s.title));
  ok(chains.length === 2 && close(Math.min(chains[0].answer, chains[1].answer), want.theory) && close(Math.max(chains[0].answer, chains[1].answer), want.more), tag + ': guide product-from-each values');
  const last = g[g.length - 1];
  if (q.unit !== '%' && last.kind === 'numeric') ok(close(last.answer, q.answer), tag + ': last guide step equals the final answer');
  const stages = G('buildStages')(q);
  for (const st of stages) { let v = st.given.v, u = st.given.u; for (const f of st.steps) { ok(f.inU === u, tag + ': factor-card units do not cancel in ' + st.title); u = f.outU; v *= f.value; } ok(u === st.unit && close(v, st.value), tag + ': factor-card stage ' + st.title + ' value'); }
  ok(stages.length >= 2 && stages.every(st => !/reaction/.test(st.unit)), tag + ': stages present, no "mol reaction" unit');
  ok(close(Math.min(stages[0].value, stages[1].value), want.theory), tag + ': factor-card stages compare product');
  noOldMethod(q, g, tag);
  return g;
}
/* addition/subtraction rule: the leftover keeps the fewest decimal places of start and used (3 sig figs each); that sets the answer's sig figs */
const lastPlace = (v, n = 3) => n - 1 - Number((v * (1 + 1e-12)).toExponential(n - 1).split('e')[1]);
const sfLeft = (start, used) => { const dp = Math.min(lastPlace(start), lastPlace(used)), r = Math.round((start - used) * (1 + 1e-12) * 10 ** dp) / 10 ** dp; return dp + 1 + Number(r.toExponential(9).split('e')[1]); };
const N = +process.argv[2] || 400;
const counts = { mass: 0, soln: 0, gas: 0, challenge: 0, learn: 0, balance: 0 };
for (const course of ['3A', '1A']) {
  state.course = course;
  for (let r = 0; r < N; r++) {
    /* Practice: mass (Limiting Reactants quest, Mass Quest, Mixed) */
    { const q = G('makeLimiting')(course), tag = course + ' mass ' + text(q.prompt);
      const m = nums(q.prompt), [[a], [b]] = q.e.lhs, prod = q.builderData.prod; const want = solve(q.e, prod, m[0], m[1], 'mass');
      q.guide = null; const isLeft = /remain/.test(q.prompt);
      ok(close(q.answer, isLeft ? want.leftover : want.theory), tag + ': answer ' + q.answer + ' vs ' + (isLeft ? want.leftover : want.theory));
      ok(q.unit === 'g ' + (isLeft ? want.ex : prod), tag + ': unit ' + q.unit);
      ok(text(q.solutionExtra).includes(want.lim + ' makes less'), tag + ': solution names the limiting reactant');
      ok(!isLeft || want.leftover > 0, tag + ': leftover is positive');
      const st = want.lim === a ? m[1] : m[0]; ok(q.sf === (isLeft ? sfLeft(st, st - want.leftover) : 3) && q.sf >= 2, tag + ': sig figs ' + q.sf);
      checkGuideAndBuilder(q, want, tag); counts.mass++; }
    /* CHEM 1A Solution Lab and Gas Explorer two-reactant variants (shown to 1A; checked for both) */
    { const q = G('solutionVariant')(), tag = course + ' soln ' + text(q.prompt), m = nums(q.prompt), d = q.builderData;
      const want = solve(q.e, d.prod, m[0], m[2], 'soln', { MA: m[1], MB: m[3] });
      if (q.unit === '%') ok(close(q.answer, m[4] / want.theory * 100), tag + ': % yield'); else { ok(close(q.answer, want.leftover), tag + ': leftover ' + q.answer + ' vs ' + want.leftover); const [[a]] = q.e.lhs, s0 = want.lim === a ? m[2] * m[3] / 1000 : m[0] * m[1] / 1000; ok(q.sf === Math.min(3, sfLeft(s0, s0 - want.leftover / molar(want.ex))) && q.sf >= 2, tag + ': sig figs ' + q.sf); }
      checkGuideAndBuilder(q, want, tag); counts.soln++; }
    { const q = G('gasVariant')(), tag = course + ' gas ' + text(q.prompt), m = nums(q.prompt), d = q.builderData;
      const left = !/percent yield/.test(q.prompt), want = solve(q.e, d.prod, m[2], m[3], 'gas', { P: m[0], T: m[1] });
      if (!left) ok(close(q.answer, m[4] / want.theory * 100), tag + ': % yield'); else { ok(close(q.answer, want.leftover), tag + ': leftover ' + q.answer + ' vs ' + want.leftover); const s0 = want.lim === q.e.lhs[0][0] ? m[3] : m[2]; ok(q.sf === sfLeft(s0, s0 - want.leftover) && q.sf >= 2, tag + ': sig figs ' + q.sf); }
      checkGuideAndBuilder(q, want, tag); counts.gas++; }
    /* CHEM 1A Challenge Mode limiting stages */
    { let q; for (let t = 0; t < 30; t++) { q = G('makeChallenge')(); if (/limiting/.test(q.mode)) break; }
      if (/limiting/.test(q.mode)) { const c = q.challenge, st = c.stages, tag = course + ' challenge ' + text(c.overview), m = nums(c.overview);
        const pick = st[2].answer, prods = [st[0].answer, st[1].answer], [[a], [b]] = q.e.lhs;
        ok(pick === (prods[0] < prods[1] ? a : b), tag + ': limiting = less product');
        const solnCase = /mL/.test(c.overview);
        const want = solnCase ? solve(q.e, st[0].unit.slice(2), m[0], m[2], 'soln', { MA: m[1], MB: m[3] }) : solve(q.e, st[0].unit.slice(2), m[0], m[1], 'mass');
        ok(pick === want.lim, tag + ': limiting vs independent');
        if (solnCase) ok(close(st[3].answer, want.leftover / molar(want.ex) / ((m[0] + m[2]) / 1000)), tag + ': leftover M');
        else ok(close(st[3].answer, want.leftover, 1e-3), tag + ': leftover g ' + st[3].answer + ' vs ' + want.leftover);
        ok(!BAD.test(st.map(s => [s.solutionExtra, ...(s.hints || [])].join(' ')).join(' ')), tag + ': old method wording'); counts.challenge++; } }
    /* Learn level 8 (already the class method): limiting = less product, yield = smaller amount */
    { state.noLab = true; const q = G('makeLimitLearn')(); state.noLab = false; const [[a, ca], [b, cb]] = q.e.lhs, prod = q.barUnit.slice(4);
      const m = nums(q.prompt), grams = /\d\.? g\b/.test(text(q.prompt));
      const nA = grams ? m[0] / molar(a) : m[0], nB = grams ? m[1] / molar(b) : m[1], yA = nA * co(q.e, prod) / ca, yB = nB * co(q.e, prod) / cb;
      const lim = yA < yB ? a : b; ok(q.kind === 'choice' ? q.answer === lim : close(q.answer, Math.min(yA, yB)), course + ' learn8 ' + text(q.prompt)); counts.learn++; }
    /* CHEM 3A balance step */
    if (course === '3A') { for (const e of G('eqs').filter(x => G('canBalance')(x))) {
      const s = G('balanceStep')(e), tag = '3A balance ' + e.name;
      const parse = h => { const t = text(h); const [L, Rr] = t.split('→'); const side = str => str.split('+').map(x => x.trim()).map(x => { const mm = x.match(/^(\d+)\s+(.*)$/); return mm ? [mm[2].replace(/\s/g, ''), +mm[1]] : [x.replace(/\s/g, ''), 1]; }); return [side(L), side(Rr)]; };
      const tally = list => list.reduce((o, [f, n]) => { for (const [el, k] of Object.entries(formulas[f] || { '?': 1 })) o[el] = (o[el] || 0) + k * n; return o; }, {});
      const balanced = h => { const [L, Rr] = parse(h), tl = tally(L), tr = tally(Rr); return Object.keys({ ...tl, ...tr }).every(k => tl[k] === tr[k]); };
      const gcd = h => parse(h).flat().map(x => x[1]).reduce((x, y) => { while (y) [x, y] = [y, x % y]; return x; });
      ok(s.options.length >= 3 && s.options.filter(o => o.key === s.answer).length === 1, tag + ': option count');
      for (const o of s.options) { const good = balanced(o.html) && gcd(o.html) === 1;
        ok(o.key === s.answer ? good : !good, tag + ': ' + text(o.html) + (o.key === s.answer ? ' should balance' : ' should not be the answer'));
        if (o.key !== s.answer) ok(!!(s.why[o.key] && s.why[o.key].length > 20), tag + ': wrong choice has no reason'); }
      counts.balance++; } }
  }
}
/* share of CHEM 3A practice problems that start unbalanced (target about 1 in 3 of those with a balanceable equation) */
{ state.course = '3A'; let n = 0, bal = 0; for (const m of ['mass', 'solution', 'gas', 'limiting', 'yield']) { state.mode = m; for (let i = 0; i < 300; i++) { const q = G('practiceQuestion')(); if (q.lab || !G('canBalance')(q.e)) continue; n++; if (q.balanceStep) { bal++; const g = G('buildGuide')(q); ok(g[0].balance && g.filter(s => s.balance).length === 1, '3A practice: balance step is step 1, once'); } } }
  ok(bal / n > .25 && bal / n < .42, '3A practice unbalanced share ' + (bal / n).toFixed(2));
  state.course = '1A'; let b1 = 0; for (const m of ['mass', 'solution', 'gas', 'limiting', 'yield']) { state.mode = m; for (let i = 0; i < 100; i++) if (G('practiceQuestion')().balanceStep) b1++; } ok(b1 === 0, '1A practice never adds the 3A balance step');
  console.log('3A practice starting unbalanced: ' + Math.round(100 * bal / n) + '% of ' + n); }
ok(!errs.length, 'page errors in jsdom: ' + errs.slice(0, 3).join(' | '));
console.log(`limiting: ${checks.toLocaleString()} checks (${Object.entries(counts).map(([k, v]) => v + ' ' + k).join(', ')}), ${fails} failing`);
process.exit(fails ? 1 : 0);
