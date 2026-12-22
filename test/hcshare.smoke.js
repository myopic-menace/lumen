// Sharing to Health Connect from the page: one prompt after an update, a look at what other apps have, then the past goes out.
// Run: TZ=America/Denver node test/hcshare.smoke.js
'use strict';
const assert = require('assert'), app = require('./page.fixture.js'), LS = require('../assets/web/js/store.js');
let n = 0; function check(name, ok) { assert.ok(ok, name); n++; console.log('  ok ' + name); }
const clock = { now: new Date(2026, 11, 14, 15, 0).getTime() }, OLD = '2026-08-03', DAY = '2026-12-13';
const WK = ['weight', 'water', 'food', 'exercise', 'distance', 'sleep', 'hr', 'rhr', 'hrv'], RD = ['READ_SLEEP', 'READ_STEPS', 'READ_EXERCISE', 'READ_HEART_RATE', 'READ_RESTING_HEART_RATE', 'READ_HEART_RATE_VARIABILITY'];
const night = d => ({ src: 'ring', bedStart: d + 'T00:30:00-07:00', bedEnd: d + 'T07:00:00-07:00', timeInBed: 23400, total: 21600, sleepSource: 'ring', hrv: 50, hrvSource: 'ring' });
function state() {
  const S = LS.migrate({ days: { [OLD]: night(OLD), [DAY]: night(DAY) } });
  LS.add(S, 'water', { ml: 300 }, { at: OLD + 'T09:00' }); LS.add(S, 'cardio', { activity: 'Run', min: 30, km: 5 }, { at: DAY + 'T17:00' });
  S.hcBackfill = { at: 'x', history: true };
  return S;
}
function phone(S, allow, sleep, wk) {
  const log = { asks: 0, reads: [], writes: [], wk: wk || [] };
  const status = () => ({ ok: true, available: true, sdk: 36, granted: RD, missing: [], history: true, writeKinds: log.wk });
  const a = app(S, { native: true, clock, answer(m, x) {
    if (m === 'hcStatus') return status();
    if (m === 'hcWriteAllAsk') { log.asks++; log.askCb = x.cb; return { pending: true }; }
    if (m === 'hcRead') { log.reads.push(x); return { pending: true }; }
    if (m === 'hcWriteAll') { log.writes.push(x); return { pending: true }; }
  } });
  log.run = async () => {
    for (let i = 0, r = 0, w = 0; i < 30; i++) {
      if (log.askCb) { const cb = log.askCb; log.askCb = 0; if (allow) log.wk = WK; await a.cb(cb, status()); }
      while (r < log.reads.length) { const x = log.reads[r++]; await a.cb(x.cb, { ok: true, from: clock.now - (x.days || 366 * x.years) * 864e5, sleep: sleep || [], ex: [], status: status() }); }
      while (w < log.writes.length) await a.cb(log.writes[w++].cb, { ok: true, skipped: [] });
      a.flush();
    }
  };
  return Object.assign(log, { a });
}
(async () => {
  let p = phone(state(), true); await p.run();
  const put = [].concat(...p.writes.map(w => w.items)), ids = put.map(x => x.id);
  check('the phone asks once, with no visit to Settings', p.asks === 1 && p.a.st().hcw.on);
  check('nights, the run with its distance, and water from months ago all go out', put.filter(x => x.kind === 'sleep').length === 2 && ['exercise', 'distance', 'water'].every(k => put.some(x => x.kind === k)));
  check('each record goes out once', new Set(ids).size === ids.length);
  check('it reads back as far as the oldest day, once', p.reads.filter(x => (x.days || 0) > 100 || x.years).length === 1);
  const w = p.writes.length; p.a.ctx.Lumen.resume(); p.a.flush(); await p.run();
  check('coming back sends nothing twice and asks nothing', p.writes.length === w && p.asks === 1);
  const S2 = p.a.st(); p = phone(S2, true, null, WK); await p.run();
  check('nor does the next start', p.writes.length === 0 && p.asks === 0);

  p = phone(state(), true, [{ d: OLD, s: Date.parse(OLD + 'T07:30:00Z'), e: Date.parse(OLD + 'T14:00:00Z'), off: -25200, o: 'com.other', stages: 0, deep: 0, rem: 0, light: 0, asleep: 0, awake: 0, out: 0 }]); await p.run();
  check('a night another app has is left to it', [].concat(...p.writes.map(x => x.items)).filter(x => x.kind === 'sleep').map(x => x.day).join() === DAY);

  p = phone(state(), false); await p.run(); p.a.ctx.Lumen.resume(); p.a.flush(); await p.run();
  check('a no is kept: nothing sent, not asked again', p.asks === 1 && !p.a.st().hcw.on && !p.writes.length);
  const off = state(); off.hcw = { on: false, done: { x: 1 } }; p = phone(off, true); await p.run();
  check('someone who switched sharing off is not asked', p.asks === 0 && !p.writes.length);
  p = phone(LS.migrate({ days: {} }), true); await p.run();
  check('a new, empty Lumen does not ask', p.asks === 0);
  console.log(n + ' Health Connect sharing checks passed');
})().catch(e => { console.error(e); process.exit(1); });
