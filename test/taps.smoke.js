// Random taps. Opens Lumen on made-up records at random times, then taps whatever is on the screen, types odd things into
// boxes, goes Back, leaves and returns. Nothing may throw, log an error, or show a word like undefined, NaN or null.
// The same taps every time. Run: TZ=America/Denver node test/taps.smoke.js [first seed] [runs] [taps each]
'use strict';
const app = require('./page.fixture.js'), fs = require('fs'), path_ = require('path'), vm = require('vm');
const S0 = +process.argv[2] || 0, N = +process.argv[3] || 24, TAPS = +process.argv[4] || 100;
let taps = 0, bad = 0; const say = x => { bad++; console.log('FAIL ' + x); };
const seedOf = NOW => { const A = app(null, { clock: { now: NOW } }); A.ctx.window = A.ctx; return vm.runInContext(fs.readFileSync(path_.join(__dirname, 'look.seed.js'), 'utf8'), A.ctx); };
const rej = []; process.on('unhandledRejection', e => rej.push('REJ ' + (e && e.stack || e).toString().split('\n').slice(0, 3).join(' ')));
const VALS = ['', '0', '1', '12', '-3', '9999', '1e9', 'abc', '3.5', 'oats & <b>eggs</b>', '😀', '2026-12-20', '07:30', '2026-12-20T07:30', '100', '45'];
const seen = {};
(async () => { for (let s = S0; s < S0 + N; s++) {
  let q = s * 7919 + 13; const R = n => { q = (q * 1664525 + 1013904223) % 4294967296; return Math.floor(q / 4294967296 * n); };
  const NOW = new Date(2026, 11, 14 + R(9), R(24), R(60)).getTime(), clock = { now: NOW }, errs = []; let A, path = [];
  try { const st = JSON.parse(seedOf(NOW)); if (s % 2) delete st.pastSeen; if (R(2)) st.gymPlan = { on: true }; if (R(2)) st.glp = { on: true, name: 'GLP-1', dose: '5 mg', every: 7 }; if (R(3) === 0) st.units = 'metric'; if (R(2)) { st.hrAge = 38; st.sex = 'm'; st.heightCm = 180; st.longPlan = { seen: true }; }
    if (R(5) === 0) st.days = {}; if (R(5) === 0) st.log = [];
    A = app(st, { native: true, clock, hc: !!R(2), ring: { paired: !!R(2), battery: R(100), lastSync: NOW - R(9e7) }, answer: (m, a) => { if (m === 'logError') errs.push('LOG ' + a.msg); if (m === 'liveTake') return { state: 'live', ex: true, bpm: 120, n: 2, samples: [[clock.now, 120], [clock.now + 2000, 122]] }; if (a.cb !== undefined) { setTimeout(() => A.cb(a.cb, R(2) ? { ok: false, error: 'No' } : R(2) ? null : { ok: true, files: 3, folder: 'Lumen', text: 'two eggs and coffee', results: [], items: [] }), 0); return { pending: true }; } } });
    A.ctx.fetch = () => Promise.reject(new Error('x')); A.flush();
    for (let t = 0; t < TAPS; t++) { taps++;
      const h = A.html(), B = (h.match(/<(?:button|rect|span|div|label|summary)\b[^>]*data-(?:act|ring|range)="[^>]*>/g) || []).filter(b => !/\bdisabled\b/.test(b)).map(b => { const g = k => (new RegExp(' ' + k + '="([^"]*)"').exec(b) || [])[1]; return { act: g('data-act'), id: g('data-id') }; }).filter(b => b.act && !/^(xerase|xvdrop)/.test(b.act));
      (h.match(/<(?:input|textarea|select)\b[^>]*id="[^"]+"[^>]*>/g) || []).forEach(x => { const id = / id="([^"]+)"/.exec(x)[1]; if (!A.els[id] || R(3) === 0) { A.field(id, R(3) ? (/ value="([^"]*)"/.exec(x) || ['', ''])[1] : VALS[R(VALS.length)]); } });
      const r = R(20); clock.now += R(4) ? R(30000) : R(36e5);
      try { if (r === 0) { path.push('BACK'); A.back(); } else if (r === 1 || !B.length) { const T = ['today', 'log', 'trends'][R(3)]; path.push('@' + T); A.tab(T); } else if (r === 2) { path.push('REOPEN'); A.ctx.Lumen.resume(); A.flush(); } else { const b = B[R(B.length)], id = b.id && b.id.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;/g, "'").replace(/&quot;/g, '"'); path.push(b.act + (id === undefined ? '' : ':' + id)); id === undefined ? A.click(b.act) : A.click(b.act, id); } }
      catch (e) { errs.push('THROW ' + e.stack.split('\n').slice(0, 3).join(' ')); }
      if (r % 5 === 0) await new Promise(f => setImmediate(f));
      const x = A.text(), m = /.{0,50}(\bundefined\b|\bNaN\b|\[object|Infinity|\bnull\b).{0,30}/.exec(x); if (m) errs.push('TEXT ' + m[0]);
      const ts = (A.els.toast.innerHTML || '') + (A.els.toast.textContent || ''); if (/undefined|NaN|\[object|Cannot read|is not a function|of null/.test(ts)) errs.push('TOAST ' + ts.slice(0, 200));
      A.errors.splice(0).forEach(e => errs.push('ERR ' + e)); rej.splice(0).forEach(e => errs.push(e));
      if (errs.length) { errs.forEach(e => { const k = e.replace(/\d+/g, '#').slice(0, 170); if (!seen[k]) { seen[k] = 1; say('seed ' + s + ' ' + new Date(NOW).toString().slice(0, 21) + '\n  ' + e.slice(0, 420) + '\n  ' + path.slice(-7).join(' > ')); } }); break; }
    }
    const st2 = A.state; try { const C = app(JSON.parse(st2), { native: true, clock, ring: {} }); C.flush(); if (/Couldn.t open/.test(C.text())) say('seed ' + s + ' STATE UNREADABLE ' + path.slice(-8).join(' > ')); } catch (e) { say('seed ' + s + ' reopen ' + e.message); }
  } catch (e) { say('seed ' + s + ' outer ' + e.stack.slice(0, 300)); }
}
  console.log(bad ? bad + ' problems in ' + taps + ' random taps' : taps + ' random taps: nothing broke'); process.exit(bad ? 1 : 0); })();
