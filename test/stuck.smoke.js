// Getting stuck. Every switch in Settings turns, stays turned after Lumen is closed and opened, and turns back. And from
// every page a few taps can reach, the phone's Back button leads out: never to the same page over and over, never past
// one it should have stopped at with words still typed.
// Run: TZ=America/Denver node test/stuck.smoke.js
'use strict';
const app = require('./page.fixture.js'), fs = require('fs'), path = require('path'), vm = require('vm');
let n = 0, bad = 0; const check = (name, ok, more) => { n++; console.log((ok ? '  ok ' : 'FAIL ') + name); if (!ok) { bad++; if (more) console.log(String(more).slice(0, 3000)); } };
const NOW = new Date(2026, 11, 21, 8, 15).getTime();
const seed = (() => { const A = app(null, { clock: { now: NOW } }); A.ctx.window = A.ctx; const s = vm.runInContext(fs.readFileSync(path.join(__dirname, 'look.seed.js'), 'utf8'), A.ctx); return typeof s === 'string' ? s : JSON.stringify(s); })();
const HC = ['READ_EXERCISE', 'READ_STEPS', 'READ_SLEEP', 'READ_HEART_RATE', 'READ_HEART_RATE_VARIABILITY'];
const phone = {}; // what the phone itself keeps
const open = state => { const A = app(JSON.parse(state || seed), { native: true, clock: { now: NOW }, hc: true, ring: { paired: true, battery: 70, lastSync: NOW - 6e5 }, answer: (m, a) => {
  if (m === 'hcStatus') return { available: true, granted: HC, missing: [], history: true, sdk: 36, writeKinds: ['weight', 'food', 'sleep', 'hr', 'steps', 'temp'], writeSex: true };
  if (/^(get|is|has)/.test(m) && phone[m.replace(/^(get|is|has)/, 'set')]) return phone[m.replace(/^(get|is|has)/, 'set')];
} }); A.ctx.fetch = () => Promise.reject(new Error('no file')); A.flush(); return A; };
const buttons = h => (h.match(/<button\b[^>]*>/g) || []).filter(b => !/\bdisabled\b/.test(b)).map(b => { const g = k => (new RegExp(' ' + k + '="([^"]*)"').exec(b) || [])[1]; return { act: g('data-act'), id: g('data-id'), cls: g('class') || '', tab: g('data-tab'), aria: g('aria-checked') }; }).filter(b => b.act);
const key = b => b.act + (b.id === undefined ? '' : ':' + b.id), find = (A, k) => buttons(A.html()).filter(b => key(b) === k)[0], isOn = b => b.aria ? b.aria === 'true' : / on\b/.test(b.cls);

/* Switches. */
const settings = A => { A.click('settings'); }, PAGES = [null].concat([...new Set((fs.readFileSync(path.join(__dirname, '../assets/web/js/app.js'), 'utf8').match(/var SETPAGES = \{([^}]*)\}/)[1].match(/(\w+): '/g) || []).map(x => x.slice(0, -3)))]);
// These ask the phone first (a permission, or a setting the phone keeps), so a tap alone doesn't turn them.
const ASKS = ['you xfit', 'hc xhcall', 'hc xhcsex', 'food xfoodnet'];
const dead = [], forgot = [], stuck = [], errs = []; let turned = 0;
const goPage = (A, k) => { settings(A); if (k) A.click('xset', k); };
PAGES.forEach(k => {
  const A0 = open(); goPage(A0, k); const sw = buttons(A0.html()).filter(b => /\btgl2?\b/.test(b.cls)).map(key);
  sw.filter(s => ASKS.indexOf(k + ' ' + s) < 0).forEach(s => {
    const A = open(); goPage(A, k); const was = isOn(find(A, s)); A.click.apply(A, s.split(/:(.*)/).slice(0, 2).filter(x => x !== undefined && x !== '')); let b = find(A, s);
    if (A.errors.length) errs.push(k + ' ' + s + ' ' + A.errors);
    if (!b || isOn(b) === was) { dead.push(k + ' ' + s); return; }
    turned++; const B = open(A.state); goPage(B, k); b = find(B, s); if (!b || isOn(b) === was) { forgot.push(k + ' ' + s); return; }
    B.click.apply(B, s.split(/:(.*)/).slice(0, 2).filter(x => x !== undefined && x !== '')); b = find(B, s); if (!b || isOn(b) !== was) stuck.push(k + ' ' + s);
  });
});
check('every switch in Settings turns (' + turned + ' on ' + PAGES.length + ' pages)', turned >= 18 && !dead.length && !errs.length, dead.concat(errs).join('\n'));
check('it stays turned after Lumen is closed and opened', !forgot.length, forgot.join('\n'));
check('and a second tap turns it back', !stuck.length, stuck.join('\n'));

/* Back. Breadth first over what a page offers; a tap is not repeated once that button was tried. */
const LEAVE = /^(xerase|import|sample|xshare|voice|xvoice|ringcard|open)/, tried = new Set(), loops = [], pages = new Set(), oops = [];
const run = p => { const A = open(); ['lf-name', 'lf-unit', 'lf-value'].forEach(i => { A.field(i, ''); A.fields.pop(); }); p.forEach(s => s[0] === '@' ? A.tab(s.slice(1)) : A.click.apply(A, s.split(/:(.*)/).slice(0, 2).filter(x => x !== undefined && x !== ''))); return A; };
const queue = ['today', 'log', 'habits', 'trends'].map(t => ['@' + t]).concat([['settings']]), MOST = +process.env.MOST || 120; let looked = 0;
while (queue.length && looked < MOST) {
  const p = queue.shift(); let A; try { A = run(p); } catch (e) { oops.push(p.join(' > ') + ' ' + e.message); continue; }
  looked++; if (A.errors.length) oops.push(p.join(' > ') + ' ' + A.errors.join('|'));
  const sig = A.text().slice(0, 4000); 
  const next = buttons(A.html()).map(key);
  let i = 0, trail = []; for (; i < p.length + 6; i++) { let r; try { r = A.back(); } catch (e) { oops.push(p.join(' > ') + ' back ' + e.message); break; } trail.push(A.text().slice(0, 60)); if (r === false || r === undefined || r === null) break; }
  if (i >= p.length + 6) loops.push(p.join(' > ') + '\n      ' + trail.slice(-3).join(' | '));
  if (pages.has(sig)) continue; pages.add(sig);
  if (p.length < 5) next.forEach(s => { const a = s.split(':')[0]; if (LEAVE.test(a)) return; const t = p[0] + a + (/^(mopen|flow|fopen|xset|vopen|bsheet|vtab|lpane|mroad)/.test(a) ? s : ''); if (tried.has(t)) return; tried.add(t); queue.push(p.concat(s)); });
}
check('Back leads out of every page looked at (' + pages.size + ')', pages.size > 70 && !loops.length, loops.join('\n'));
check('and nothing on the way there fails', !oops.length, [...new Set(oops)].slice(0, 20).join('\n'));
console.log(n - bad + ' of ' + n + ' passed' + (queue.length ? ', ' + queue.length + ' deeper pages not opened (MOST=600 opens more)' : '')); process.exit(bad ? 1 : 0);
