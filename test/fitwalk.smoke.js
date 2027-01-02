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
  let state = JSON.stringify(o.state || S); A.st = () => JSON.parse(state);
  const Real = Date; function Clock(...a) { return a.length ? new Real(...a) : new Real(now.t); }
  Object.assign(Clock, { now: () => now.t, parse: Real.parse, UTC: Real.UTC, prototype: Real.prototype });
  const els = {}; ['view', 'tabs', 'toast', 'filein', 'app'].forEach(i => { els[i] = el(i); }); els.view.querySelectorAll = () => [];
  const ctx = { document: { getElementById: i => els[i] || null, querySelectorAll: () => [], documentElement: el('html'), createElement: () => el('x'), addEventListener() {}, visibilityState: 'visible' }, console, Promise, JSON, Math, Date: Clock,
    requestAnimationFrame: f => f(), setTimeout: (f, ms) => { if (!(ms >= 6000)) f(); return 1; }, clearTimeout() {}, setInterval: () => 1, clearInterval() {}, addEventListener() {}, confirm: () => true, Blob: function () {}, URL: { createObjectURL: () => '' },
    LumenNative: { call(tok, m, json) {
      const a = JSON.parse(json); A.calls.push(m); if (m === 'screenOn') A.awake = a.on; if (m === 'liveGoal') A.goal = a.m;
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
  A.els = els; A.tick = () => ctx.Lumen._wTick();
  // One timed mile at `speed` metres a second and `bpm`, as far as `metres`, looked at every 20 seconds.
  A.mile = (speed, bpm, metres, grade, each) => {
    const from = now.t; A.walked = { hr: [[from, 80]], fix: [[from, 3, 100]] }; now.t += 1000; A.tick(); A.click('fwmstart');
    const t0 = now.t, walked = A.walked;
    for (let s = 1; s * speed <= metres + 2 * speed && !A.st().workout.endAt; s++) {
      now.t = t0 + s * 1000; if (s % 2 === 0) walked.hr.push([now.t, Math.round(bpm - 30 * Math.exp(-s / 40))]); if (s % 5 === 0) walked.fix.push([now.t, 3 + s * speed, 100 + s * speed * (grade || 0)]);
      if (s % 20 === 0) { A.tick(); A.click('fwshow'); if (each) each(s, A.html()); }
    }
    return t0;
  };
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

  // The timed mile: from Cardio fitness, through getting ready and the walk, to the result.
  A = phone({ altFt: 7000 }); A.page(); check('Cardio fitness offers the timed mile', /data-act="bmile"/.test(A.html()));
  A.click('bmile'); check('it asks for what it does not know', /id="mile-kg"/.test(A.html()) && !/id="mile-age"/.test(A.html()) && /chest pain/.test(A.html()));
  A.click('fwmgo'); await tick(); check('and does not start without it', !A.st().workout && /weight/.test(A.toast()));
  const box = el('mile-kg'); box.value = '176'; A.els['mile-kg'] = box; A.says = false; A.click('fwmgo'); await tick();
  check('nor without precise location', !A.st().workout && /precise location/.test(A.toast())); delete A.els['mile-kg'];
  A.says = true; A.click('fwmgo'); await tick();
  check('then GPS and the ring get ready, screen on', A.live.gps === true && A.st().workout.hold === true && /Getting ready/.test(A.html()) && /data-act="fwmstart" disabled/.test(A.html()) && A.awake === true);
  check('the main setting for ordinary walks is left alone', A.st().fitAuto !== true);
  A.click('fwmstart'); check('it waits for both', A.st().workout.hold === true);
  const seen = new Set(); let half = '';
  A.now.t += 60000;
  A.mile(1.75, 140, 1700, 0, (s, h) => { const w = (h.match(/id="mile-word"[^>]*>([^<]*)/) || [])[1]; if (w) seen.add(w); if (s === 460) half = h; });
  check('the coach says how it is going', seen.has('Good pace') && seen.has('Hold it to the end') && !seen.has('A little quicker'), [...seen].join());
  check('with pace, heart rate and distance left', /<b>15:[12]\d<\/b> a mile, <b>120<\/b> bpm/.test(half) && /0\.5\d miles left/.test(half), (half.match(/id="mile-line">.*?<\/p>/) || [''])[0]);
  check('the phone is told where the mile ends', Math.abs(A.goal - 1609.344 - 3 - 8.75) < 1, A.goal);
  const w = A.st().workout; check('it ends by itself at the mile', w.endAt && Math.abs((w.endAt - w.t0) / 1000 - 1609.344 / 1.75) < 12 && A.awake === false);
  check('the result is a range for their age at their altitude', /At your altitude/.test(A.html()) && /people your age/.test(A.html()) && /most likely is, \d+ to \d+\./.test(A.html()) && /One mile<\/span><b>15:[12]\d/.test(A.html()) && /140 bpm/.test(A.html()), A.html().replace(/<[^>]*>/g, ' ').slice(0, 400));
  const v0 = (A.html().match(/aria-label="([\d.]+), most likely/) || [])[1]; A.click('fwsave');
  const kept = A.st().fitWalks; check('saving keeps one result and one walk', Object.keys(kept).length === 1 && Object.values(kept)[0].kind === 'mile' && A.st().log.filter(e => e.type === 'cardio').length === 1 && !A.st().workout, Object.keys(A.st()).join());
  A.page(); check('Cardio fitness shows the same number and where it came from', A.html().includes('At 7,000 ft</div><div class="n">' + v0) && /your timed mile on/.test(A.html()), v0);
  const again = async (...x) => { A.now.t += 7200000; A.click('bmile'); A.click('fwmgo'); await tick(); return A.mile(...x); };
  const slow = new Set(); await again(1.2, 120, 500, 0, (s, h) => { const m = (h.match(/id="mile-word"[^>]*>([^<]*)/) || [])[1]; slow.add(m); });
  check('a slow start is told to speed up', slow.has('A little quicker'), [...slow].join());
  A.click('fwmstop'); check('stopping early gives no number but keeps the walk', /No result this time/.test(A.html()) && /It was too short/.test(A.html()) && /Save as a walk/.test(A.html())); A.click('fwsave');
  check('and nothing is kept for cardio fitness', Object.keys(A.st().fitWalks).length === 1);
  await again(1.75, 140, 1700, 0.02); check('a hilly mile says so', /The route was too hilly/.test(A.html())); A.click('fwdrop'); check('discarding leaves nothing', !A.st().workout && Object.keys(A.st().fitWalks).length === 1);
  await again(2.9, 165, 1700, 0); check('a run says so', /fast enough to be a run/.test(A.html())); A.click('fwdrop');
  // The mile's time is corrected, then the walk is deleted: its result follows both times.
  const M = A.st(), e = M.log.filter(x => x.type === 'cardio' && x.hr === 'lumen-' + Object.keys(kept)[0].slice(1))[0];
  LS.update(M, e.id, { at: '2026-06-18T09:00' }); let B = phone({ altFt: 7000, state: M }); B.page();
  check('a mile moved to another day is dated that day', /your timed mile on [^,.]*(June|Jun) 18/.test(B.html()), (B.html().match(/your timed mile on[^.]*/) || [''])[0]);
  LS.remove(M, e.id); B = phone({ altFt: 7000, state: M }); B.page(); check('and a deleted one gives no number', !/your timed mile on/.test(B.html()));
  console.log(n + ' walking fitness screen checks');
})();
