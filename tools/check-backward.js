#!/usr/bin/env node
/* Backward and percent-yield checks (v: harder questions, 2026-12-16). For "work backward" mass, "actual yield" and
   "percent yield, work backward" questions, recompute the answer here from the numbers in the prompt, the balanced
   equation's coefficients and molar masses summed from the page's atomic-mass table; then check the step-by-step guide
   ends on the same answer, the common-mistake list catches an upside-down ratio and an upside-down / missing percent step,
   and that working backward at a yield below 100% needs MORE starting material.
   Usage: node tools/check-backward.js [rounds]   (default 2000 per kind and course) */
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
const N = Number(process.argv[2]) || 2000;
const kinds = { back: 'makeMassBack', actual: 'makeYieldActual', yback: 'makeYieldBack' };
const fOf = u => u.replace(/^g /, '').replace(/ actual$/, '');
for (const course of ['3A', '1A']) { G(`state.course='${course}'`);
 for (const [k, fn] of Object.entries(kinds)) for (let i = 0; i < N; i++) {
  const q = G(fn + '()'); q.kind = q.kind || 'numeric'; /* the page sets this in newQuestion */ const e = q.e, from = fOf(q.given.u), to = fOf(q.unit), [n1, n2] = nums(q.prompt);
  ok(q.sf === 3 && q.steps.length >= 3, k + ' sf/steps');
  ok(!/undefined|\bNaN\b|Infinity/.test(q.prompt + q.hints.join('')), k + ' text: ' + text(q.prompt));
  let want;
  if (k === 'back') { ok(e.rhs.some(x => x[0] === from) && e.lhs.some(x => x[0] === to), 'back: product → reactant ' + from + '→' + to);
   want = n1 / molar(from) * co(e, to) / co(e, from) * molar(to); }
  else if (k === 'actual') { ok(/ actual$/.test(q.unit), 'actual unit ' + q.unit); ok(n2 > 0 && n2 < 100, 'pct range ' + n2);
   want = n1 / molar(from) * co(e, to) / co(e, from) * molar(to) * n2 / 100;
   const theory = want * 100 / n2; ok(want < theory, 'actual < theoretical'); }
  else { ok(/ actual$/.test(q.given.u), 'yback given ' + q.given.u); const theory = n1 * 100 / n2;
   want = theory / molar(from) * co(e, to) / co(e, from) * molar(to);
   const at100 = n1 / molar(from) * co(e, to) / co(e, from) * molar(to); ok(want > at100, 'backward at <100% needs more'); }
  ok(close(q.answer, want, 1e-9), `${course} ${k} answer ${q.answer} vs ${want}: ${text(q.prompt)}`);
  const g = G('buildGuide')(q); ok(g.length >= 3 && close(g[g.length - 1].answer, q.answer, 1e-9), k + ' guide end');
  ok(g.every(s => s.ask && !/undefined/.test(s.ask + s.title)), k + ' guide text');
  if (k !== 'back') { const ps = g.find(s => /yield/i.test(s.title)), pc = fmt => text(ps ? ps.ask : '');
   ok(ps && text(ps.ask).includes(String(n2)) && !/\b100\.?%/.test(text(ps.ask)), `${k} percent step names ${n2}%: ${pc()}`);
   ok(ps && ps.title === (k === 'actual' ? 'Actual yield' : 'Theoretical yield'), k + ' percent step title ' + (ps && ps.title)); }
  const alt = G('mistakeAlternatives')(q), msgs = alt.map(a => a.msg).join(' ');
  if (co(e, from) !== co(e, to)) ok(/mole ratio looks upside down/.test(msgs), k + ' flipped-ratio trap');
  if (k !== 'back') { ok(/percent-yield step is upside down/.test(msgs), k + ' upside-down % trap'); ok(/left out the percent yield/.test(msgs), k + ' missing % trap'); }
 } }
/* routing: Mass Quest and Yield Quest draw the new kinds */
const modes = new Set(); for (const m of ['mass', 'yield']) { G(`state.mode='${m}'`); for (let i = 0; i < 1500; i++) modes.add(G('practiceQuestion()').mode); }
for (const m of ['Mass stoichiometry • work backward', 'Percent yield • actual yield', 'Percent yield • work backward']) ok(modes.has(m), 'never drawn: ' + m);
if (errs.length) ok(false, 'page errors: ' + errs.slice(0, 3).join(' | '));
console.log(`backward + percent yield: ${checks.toLocaleString()} checks, ${fails} failing`); process.exit(fails ? 1 : 0);
