// While Lumen's page was hidden, its page in the background saved a night and a glass of water. The hidden page must go on
// from those records, never write its older ones over them.
// Run: TZ=America/Denver node test/behind.smoke.js
'use strict';
const app = require('./page.fixture.js'), fs = require('fs'), path = require('path'), vm = require('vm');
let n = 0, bad = 0; const check = (name, ok, more) => { n++; console.log((ok ? '  ok ' : 'FAIL ') + name); if (!ok) { bad++; if (more !== undefined) console.log(String(more).slice(0, 900)); } };
const NOW = new Date(2026, 11, 21, 8, 15).getTime();
const seed = (() => { const A = app(null, { clock: { now: NOW } }); A.ctx.window = A.ctx; return vm.runInContext(fs.readFileSync(path.join(__dirname, 'look.seed.js'), 'utf8'), A.ctx); })();
function open() {
  let saw = 0, saved = 0; // as MainActivity keeps them
  const A = app(JSON.parse(seed), { native: true, clock: { now: NOW }, answer: (m, a) => { if (a && a.cb !== undefined) return { pending: true }; if (m === 'getState') saw = saved; } });
  A.ctx.LumenNative.saveState = (t, s) => { if (saved > saw) return '{"ok":false,"behind":true,"error":"Lumen has newer records"}'; A.state = s; return '{"ok":true}'; };
  A.ctx.fetch = () => Promise.reject(new Error('no file')); A.flush();
  A.background = f => { const s = JSON.parse(A.state); f(s); A.state = JSON.stringify(s); saved++; };
  return A;
}
const glass = { id: 'bgw', type: 'water', ml: 333, at: '2026-12-21T08:10', day: '2026-12-21' }, has = A => JSON.parse(A.state).log.some(e => e.id === 'bgw');
let A = open(); A.click('settings'); A.click('xset', 'alerts'); A.click('xalbundle', '10');
const bundle = () => JSON.parse(A.state).bg.bundle;
check('this page saves as ever while nothing else did', bundle() === 10, A.state.slice(0, 300));
A.background(s => { s.log.push(glass); }); A.els.toast.innerHTML = '';
A.click('xalbundle', '15');
check('a save with older records is not made', has(A) && bundle() === 10);
check('and no error is shown for it', !/Could not save/.test(A.els.toast.innerHTML + A.els.toast.textContent));
A.click('xalbundle', '0'); check('the next one goes on from the newer records', has(A) && bundle() === 0);
console.log(n - bad + ' of ' + n + ' passed'); process.exit(bad ? 1 : 0);
