/* Walks through the cardio fitness estimate in the real app.js behind a fake phone: turning it on, five walks with GPS
   distance and the ring's heart rate, the number they give, Undo, and a phone that says no. Made-up readings only. */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const web = path.join(__dirname, '..', 'assets', 'web', 'js');
const SM = require('../assets/web/js/sample.js'), P = require('../assets/web/js/parse.js'), LS = require('../assets/web/js/store.js'), AL = require('../assets/web/js/altitude.js'), FW = require('../assets/web/js/fitwalk.js');
function el(id) { return { id, innerHTML: '', textContent: '', value: '', style: { setProperty() {} }, scrollTop: 0, offsetWidth: 1, classList: { add() {}, remove() {}, toggle() {} }, handlers: {}, addEventListener(t, f) { this.handlers[t] = f; }, getAttribute() { return null; }, click() {}, focus() {} }; }
const btn = a => ({ closest() { return this; }, hasAttribute: k => k in a, getAttribute: k => a[k] });
let n = 0; const check = (name, ok, more) => { n++; if (ok) console.log('  ok ' + name); else { process.exitCode = 1; console.error('FAIL ' + name + (more ? ': ' + more : '')); } };
const tick = () => new Promise(r => setImmediate(() => setImmediate(r)));

function phone(o) {
  const now = { t: new Date(2026, 5, 20, 12, 0).getTime() }, A = { now, calls: [], allowed: false, says: true, live: null, timers: [] };
  const S = LS.migrate({ days: {}, imports: [], sample: false, goals: { steps: 8000, cal: 400 }, hrAge: 40, sex: 'm', altFt: o.altFt });
  P.ingestFile(S.days, 'sample.json', JSON.stringify(SM.make('2026-06-20', 40)));
  let state = JSON.stringify(S); A.st = () => JSON.parse(state);
  const Real = Date; function Clock(...a) { return a.length ? new Real(...a) : new Real(now.t); }
  Object.assign(Clock, { now: () => now.t, parse: Real.parse, UTC: Real.UTC, prototype: Real.prototype });
  const els = {}; ['view', 'tabs', 'toast', 'filein', 'app'].forEach(i => { els[i] = el(i); }); els.view.querySelectorAll = () => [];
  const ctx = { document: { getElementById: i => els[i] || null, querySelectorAll: () => [], documentElement: el('html'), createElement: () => el('x'), addEventListener() {}, visibilityState: 'visible' }, console, Promise, JSON, Math, Date: Clock,
    requestAnimationFrame: f => f(), setTimeout: (f, ms) => { if (!(ms >= 6000)) f(); return 1; }, clearTimeout() {}, setInterval: () => 1, clearInterval() {}, addEventListener() {}, confirm: () => true, Blob: function () {}, URL: { createObjectURL: () => '' },
    LumenNative: { call(tok, m, json) {
      const a = JSON.parse(json); A.calls.push(m);
      if (m === 'getState') return JSON.stringify({ state });
      if (m === 'saveState') { state = a.state; return '{"ok":true}'; }
      if (m === 'ringStatus') return JSON.stringify({ paired: true, busy: false });
      if (m === 'locAsk') { A.allowed = A.says; Promise.resolve().then(() => ctx.__lumenCb(a.cb, { ok: true, allowed: A.allowed })); return '{"pending":true}'; }
      if (m === 'liveStart') { A.live = { t0: a.t0, gps: a.gps }; return JSON.stringify({ state: 'connecting', bpm: 0, n: 0, samples: [], gps: a.gps ? 'looking' : 'off', fixN: 0, fix: [] }); }
      if (m === 'liveTake' || m === 'liveEnd') { const w = A.walked || { hr: [], fix: [] }; return JSON.stringify({ state: 'live', bpm: 120, n: w.hr.length, samples: w.hr.slice(a.from || 0), gps: A.live && A.live.gps ? 'live' : 'off', fixN: w.fix.length, fix: w.fix.slice(a.fromFix || 0), altM: Math.round(o.altFt / 3.28084) }); }
      if (m === 'githubGet' || m === 'foodGet') return '{"net":false}';
      if (m === 'takeActions') return '{"items":[]}';
      if (m === 'hcStatus') return '{"available":false,"granted":[]}';
      return null;
    } } };
  ctx.window = ctx; vm.createContext(ctx);
  require('./scripts.js').forEach(f => vm.runInContext(fs.readFileSync(path.join(web, f), 'utf8'), ctx, { filename: f }));
  ctx.__lumenBoot('T');
  A.html = () => els.view.innerHTML; A.toast = () => els.toast.textContent;
  A.click = (act, id) => els.view.handlers.click({ target: btn({ 'data-act': act, 'data-id': id }) });
  A.page = () => { els.tabs.handlers.click({ target: btn({ 'data-tab': 'trends' }) }); A.click('vopen', 'activity:vo2est'); };
  // A 20-minute walk by someone whose sea-level VO2 max is `sea`.
  A.walk = (sea, grade, activity) => {
    A.walked = null; els.tabs.handlers.click({ target: btn({ 'data-tab': 'log' }) }); A.click('fmstart', activity || 'Walk');
    if (!A.st().workout) return false;
    const w = A.st().workout, rs = Object.keys(S.days).sort().slice(-14).map(d => S.days[d].rhr || S.days[d].hrLow).filter(Boolean).sort((a, b) => a - b), rest = FW.restAwake(rs[rs.length >> 1]);
    const share = (FW.cost(100, grade || 0) - 3.5) / (sea * (1 - AL.vo2Drop(o.altFt)) - 3.5), goal = rest + share * (180 - rest), hr = [], fix = [];
    for (let s = 0; s <= 1200; s += 2) hr.push([w.t0 + s * 1000, Math.round(goal - 30 * Math.exp(-s / 40))]);
    for (let s = 0; s <= 1200; s += 5) fix.push([w.t0 + s * 1000, s * 100 / 60, 100 + s * 100 / 60 * (grade || 0)]);
    A.walked = { hr, fix }; now.t = w.t0 + 1200000;
    A.gps = A.live.gps; A.click('fwpause'); A.click('fwgo'); ctx.Lumen.live && ctx.Lumen.live();
    return true;
  };
  return A;
}

(async () => {
  let A = phone({ altFt: 7000 });
  A.page();
  check('the page offers it, off, and says what it uses', /From your walks and runs/.test(A.html()) && /data-act="xfit"[^>]*aria-checked="false"/.test(A.html()) && /never saved/.test(A.html()));
  A.walk(42); check('off means no GPS', A.live.gps === false && !A.st().workout.gps); A.click('fwend'); A.click('fwsave');
  check('and nothing is worked out', !A.st().fitWalks);
  A.says = false; A.page(); A.click('xfit'); await tick();
  check('a phone that says no leaves it off and says how to allow it', A.st().fitAuto !== true && /precise location/.test(A.toast()));
  A.says = true; A.click('xfit'); await tick();
  check('turning it on asks the phone first', A.st().fitAuto === true && A.calls.includes('locAsk') && /0 of 5 walks so far/.test(A.html()), A.toast());
  for (let i = 0; i < 5; i++) {
    A.now.t += 7200000; A.walk(42); if (!i) check('a walk now measures distance', A.gps === true && /id="wgps"/.test(A.html()));
    A.click('fwend');
    if (!i) check('the finished walk says how far and that it counts', /1\.2\d mi · 1 of 5 for cardio fitness/.test(A.html()), (A.html().match(/Heart rate[^<]*<[^<]*<[^<]*/) || [''])[0]);
    A.click('fwsave');
  }
  A.page();
  const v = 42 * (1 - AL.vo2Drop(7000)), got = (A.html().match(/At 7,000 ft<\/div><div class="n">([\d.]+)/) || [])[1], sea = (A.html().match(/At sea level<\/div><div class="n">([\d.]+)/) || [])[1];
  check('five walks give one number at home and one at sea level', Math.abs(got - v) < 1.5 && Math.abs(sea - 42) < 1.5, got + ' and ' + sea);
  check('with a range, called an estimate', /Most likely \d+ to \d+ at your altitude\. It is an estimate/.test(A.html()));
  A.click('vopen', 'activity:vo2walk'); check('it has its own chart', /Cardio fitness from walks/.test(A.html()));
  check('the state keeps no route', !/"fix"|"lat"|"lon"/.test(JSON.stringify(A.st())) && Object.values(A.st().fitWalks).every(o => Object.keys(o).sort().join() === 'altFt,d,kind,sea'));
  A.now.t += 7200000; A.walk(42, 0.06); A.click('fwend');
  check('a hilly walk says why it is left out', /not used for cardio fitness<br>The route was too hilly\./.test(A.html())); A.click('fwsave');
  check('and is', Object.keys(A.st().fitWalks).length === 5);
  A.now.t += 7200000; A.walk(42, 0, 'Yoga'); check('other workouts never use GPS', A.live.gps === false); A.click('fwend'); A.click('fwsave');
  A.page(); A.click('xfit'); await tick(); check('turning it off keeps the number', A.st().fitAuto === false && /At 7,000 ft/.test(A.html()));
  console.log(n + ' walking fitness screen checks');
})();
