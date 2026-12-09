#!/usr/bin/env node
/* OpenStax-style equation check (shared games/brand/mathfmt.v1.js, display only).
   Loads index.html in jsdom (borrowed from labpractical/tools/check/node_modules, as run-checks.js does), generates questions in every
   Learn Trail level and every Practice Quest for CHEM 3A and CHEM 1A, and runs the page's own MATHFMT helpers (mT, mD, mEq) on what a
   student reads: prompts, ideas, hints (after the page's formula subscripts), choices, step asks/setups/explanations, solution extras,
   the "All together" chain and wrong-choice notes. Fails if the wording changes (ddMath.verify), a centered line is empty, a choice holds
   a centered line, or anything but a variable (P V n R T M) is italic: never a unit after a number, a phase label or an element in a formula.
   Usage: node tools/check-mathfmt.js [rounds]   (default 25 rounds of every level and quest per course) */
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), SIB = path.join(ROOT, '..');
let jsdom; try { jsdom = require('jsdom'); } catch (e) { jsdom = require(path.join(SIB, 'labpractical', 'tools', 'check', 'node_modules', 'jsdom')); }
const M = require('../../games/brand/mathfmt.v1.js');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
let checks = 0, fails = 0, eqs = 0, its = 0, frs = 0; const seen = new Set();
const ok = (c, m) => { checks++; if (!c) { fails++; if (!seen.has(m.slice(0, 120)) && seen.size < 30) { seen.add(m.slice(0, 120)); console.log('FAIL  ' + m.slice(0, 400)); } } };
ok(html.includes('games/brand/mathfmt.v1.js'), 'index.html does not load mathfmt.v1.js');
const vc = new jsdom.VirtualConsole(); const errs = []; vc.on('jsdomError', e => errs.push(e.message));
const dom = new jsdom.JSDOM(html, { runScripts: 'dangerously', url: 'https://itsdrdan.github.io/stoichiometry/', virtualConsole: vc, pretendToBeVisual: true,
  beforeParse(w) { w.ddMath = M; w.eval(fs.readFileSync(path.join(SIB, 'games', 'brand', 'chemparse.v2.js'), 'utf8')); w.scrollTo = () => {}; w.HTMLElement.prototype.scrollIntoView = function () {}; } });
const w = dom.window, G = n => w.eval(n);
ok(G('!!MATH'), 'the page did not pick up ddMath');
const mT = G('mT'), mD = G('mD'), mEq = G('mEq');
const VARS = new Set(['P', 'V', 'n', 'R', 'T', 'M']);
function test(before, after, where, block) {
  if (!before || typeof before !== 'string') return;
  const a = String(after).replace(/⁠/g, '');
  const v = M.verify(before, a); ok(!v.length, `${where}: ${v.join('; ')} :: ${before.slice(0, 120)}`);
  for (const m of a.matchAll(/<i class="dd-v">([^<]*)<\/i>/g)) {
    its++;
    const pre = a.slice(0, m.index), post = a.slice(m.index + m[0].length, m.index + m[0].length + 14);
    ok(VARS.has(m[1]), `${where}: italic "${m[1]}" is not a variable :: ${before.slice(0, 100)}`);
    ok(!/\d ?$/.test(pre.replace(/<[^>]*>/g, '')), `${where}: italic unit after a number :: ${before.slice(0, 100)}`);
    ok(!(/\($/.test(pre) && /^\)/.test(post) && /^(s|l|g|aq)$/.test(m[1])), `${where}: phase label in italic`);
    ok(!/^<sub>\d/.test(post) && !/^[a-z]/.test(post), `${where}: italic element or letter inside a formula/word: [${m[1]}]${post}`);
    const open = (pre.match(/<span class="formula">/g) || []).length, closeF = pre.split('<span class="formula">').pop();
    ok(!(open && !/<\/span>/.test(closeF)), `${where}: italic inside a formula span`);
  }
  for (const seg of a.split('<span class="dd-eq">').slice(1)) {
    eqs++;
    ok(block, `${where}: centered line where only inline math belongs :: ${before.slice(0, 100)}`);
    ok(seg.replace(/<[^>]+>/g, '').trim().length > 0, `${where}: empty centered line`);
  }
  frs += (a.match(/class="dd-fr"/g) || []).length;
}
const hintHTML = h => G('escape')(h).replace(/\b([A-Z][a-z]?\d*(?:[A-Z][a-z]?\d*)*)\b/g, s => /\d/.test(s) ? G('fhtml')(s) : s);
function take(q, tag) {
  if (!q) return;
  test(q.prompt, mT(q.prompt), tag + ' prompt');
  if (q.equationHTML) test(q.equationHTML, mT(q.equationHTML), tag + ' equation');
  test(G('finalText')(q), mT(G('finalText')(q)), tag + ' final');
  if (q.solutionExtra) test(q.solutionExtra, (q.lab ? mT : mD)(q.solutionExtra), tag + ' extra', !q.lab);
  for (const h of q.hints || []) { const b = hintHTML(h); test(b, mT(b), tag + ' hint'); }
  for (const o of q.options || []) test(o.html, mT(o.html), tag + ' choice');
  if (q.wrongWhy) for (const x of Object.values(q.wrongWhy)) test(x, mT(x), tag + ' wrong why');
  let g = q.guide; try { if (!g || !g.length) g = G('buildGuide')(q); } catch (e) { g = []; }
  for (const s of g || []) {
    test(s.ask, mT(s.ask), tag + ' step ask'); test(s.explain, mD(s.explain), tag + ' step explain', true); if (s.setup) test(s.setup, mT(s.setup), tag + ' step setup');
    for (const o of s.options || []) test(o.html, mT(o.html), tag + ' step choice');
  }
  if (q.steps && q.steps.length && q.given) {
    const chain = G('amount')(q.given) + q.steps.map(f => ' × ' + G('factHTML')(f)).join('') + ' = ' + G('escape')(G('fmt')(q.chainAnswer ?? q.answer, q.chainAnswer != null ? 4 : q.sf || 4)) + ' ' + G('unitHTML')(q.chainUnit || q.unit);
    test(chain, mEq(chain), tag + ' chain', true);
  }
}
const N = +process.argv[2] || 25;
for (const course of ['3A', '1A']) {
  G('state').course = course;
  for (let r = 0; r < N; r++) {
    for (const l of G('LEVELS')) { G('state').noLab = r % 2 === 0; try { take(l.gen(), course + ' level ' + l.id); } catch (e) { ok(false, course + ' level ' + l.id + ' threw ' + e.message); } G('state').noLab = false; }
    for (const m of ['mass', 'solution', 'gas', 'limiting', 'yield', 'reaction', 'challenge']) { G('state').mode = m; try { take(G('practiceQuestion')(), course + ' quest ' + m); } catch (e) { ok(false, course + ' quest ' + m + ' threw ' + e.message); } }
  }
}
for (const l of G('LEVELS')) test(l.idea, mT(l.idea), 'level idea');
ok(!errs.length, 'page errors in jsdom: ' + errs.slice(0, 3).join(' | '));
console.log(`mathfmt: ${checks.toLocaleString()} checks, ${eqs.toLocaleString()} centered lines, ${frs.toLocaleString()} stacked fractions, ${its.toLocaleString()} italic variables, ${fails} failing`);
process.exit(fails ? 1 : 0);
