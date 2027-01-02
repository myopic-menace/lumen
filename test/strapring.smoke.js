// Long-term stress, body clock, chest strap and find my ring, on the real page. Run: TZ=America/Denver node test/strapring.smoke.js
'use strict';
const app = require('./page.fixture.js'), fs = require('fs'), path = require('path'), vm = require('vm');
let n = 0, bad = 0; const check = (name, ok, more) => { n++; console.log((ok ? '  ok ' : 'FAIL ') + name); if (!ok) { bad++; if (more !== undefined) console.log(String(more).slice(0, 1200)); } };
const at = (d, h) => new Date(Date.UTC(2026, 11, d, h + 7)).getTime();
const seed = (() => { const A = app(null, { clock: { now: at(21, 18) } }); A.ctx.window = A.ctx; return vm.runInContext(fs.readFileSync(path.join(__dirname, 'look.seed.js'), 'utf8'), A.ctx); })();
const all = [], calls = [];
let phone = {};
function open(f, o) { const s = JSON.parse(seed); s.longPlan = { seen: true }; if (f) f(s); calls.length = 0; phone = { near: { ok: true, on: true, list: [] }, live: null };
  const A = app(s, Object.assign({ native: true, clock: { now: at(21, 18) }, answer: (m, a) => { calls.push([m, a]); return m === 'ringSync' ? { ok: false, error: 'Ring not in range' } : m === 'nearStart' ? { pending: true } : m === 'nearTake' ? phone.near : m === 'nearStop' || m === 'liveEnd' ? { ok: true } : m === 'liveStart' || m === 'liveTake' ? phone.live : undefined; } }, o)); all.push(A); return A; }
const last = m => (calls.filter(c => c[0] === m).pop() || [])[1];
const tick = A => { A.ticks.slice().forEach(f => f()); A.flush(); };
(async () => {
  let A = open(); A.tab('trends'); A.click('vtopic', 'heart'); check('Heart has long-term stress on one line', /data-id="strain"><b>Long-term stress<\/b><i>(<em class="dn">)?(Low|Moderate|High|Learning)/.test(A.html()), A.text());
  const before = JSON.stringify(A.st().days); A.click('mopen', 'strain'); check('its page says the word, twelve weeks and what it is made of', /(Low|Moderate|High)/.test(A.text()) && (A.html().match(/<i class="l[n012]/g) || []).length === 12 && /Resting heart rate/.test(A.text()) && /not a diagnosis/.test(A.text()), A.text());
  A.click('mback'); check('back goes to Health', /Long-term stress/.test(A.text()), A.text());
  A.tab('trends'); A.click('vtopic', 'sleep'); check('Sleep has the body clock on one line', /data-id="clock"><b>Body clock<\/b><i>[\d:]+ [AP]M to/.test(A.html()), A.text());
  A.click('mopen', 'clock'); check('its page says natural sleep once, and how far weekdays and weekends are from it', /Natural/.test(A.text()) && /Weekdays/.test(A.text()) && /Weekends (\d.*?(later|earlier)|The same)/.test(A.text()) && /Give or take \d+ min/.test(A.text()), A.text());
  check('neither writes anything into the days', JSON.stringify(A.st().days) === before);
  A = open(s => { const k = Object.keys(s.days).sort().slice(-12), d = {}; k.forEach(x => { d[x] = s.days[x]; }); s.days = d; }); A.tab('trends'); A.click('mopen', 'strain'); check('twelve nights in: still learning, and how many more', /Learning/.test(A.text()) && /Needs \d+ more nights/.test(A.text()), A.text());
  A.click('mback'); A.click('mopen', 'clock'); check('the body clock too', /Learning/.test(A.text()) && /of 30 nights so far/.test(A.text()), A.text());

  A = open(s => { const r = s.days['2026-12-20']; r.steps = 5; r.stepsRing = 2410; r.moves = [{ start: '2026-12-20T10:00', end: '2026-12-20T10:30', min: 30, kind: 'walk', met: 4 }]; }); A.tab('trends'); A.click('vtopic', 'move'); check('steps by the ring are a reading of their own', /Steps by the ring/.test(A.text()), A.text());

  // The strap, with no ring paired.
  A = open(); A.click('settings'); A.click('xset', 'strap'); check('no search before it is asked for', !last('nearStart') && /Find my strap/.test(A.text()), A.text());
  A.click('nearfind'); check('it looks for straps only', last('nearStart').ring === false && /Looking/.test(A.text()), A.text());
  phone.near = { ok: true, on: true, list: [{ id: 'AA:BB:CC:DD:EE:01', name: 'Polar <H10>', rssi: -60, ago: 500, mine: false }] }; A.els.near = { innerHTML: '' }; await A.cb(last('nearStart').cb, { ok: true }); tick(A);
  check('a strap in reach is listed, its name as text', /data-act="nearpick" data-id="AA:BB:CC:DD:EE:01"/.test(A.els.near.innerHTML) && /Polar &lt;H10&gt;/.test(A.els.near.innerHTML), A.els.near.innerHTML);
  A.click('nearpick', 'AA:BB:CC:DD:EE:01'); check('picked and saved, and the search ends', A.st().strap.id === 'AA:BB:CC:DD:EE:01' && !!last('nearStop') && /Used in your workouts/.test(A.text()), A.text());
  const strap = s => { s.strap = { id: 'AA:BB:CC:DD:EE:01', name: 'H10' }; };
  const lift = s => { strap(s); s.workout = { kind: 'strength', t0: at(21, 18) - 60000, i: 0, ex: [{ exercise: 'Squat', variant: '', mode: 'total', target: [{ reps: 8, kg: 50 }], done: [{ reps: 8, kg: 50 }], cur: { reps: 8, kg: 50 } }] }; };
  const walk = s => { s.workout = { kind: 'cardio', activity: 'Walking', t0: at(21, 18) - 60000 }; };
  A = open(s => { lift(s); }, { ring: { paired: true, keySaved: true } }); A.tab('log'); A.click('fopen', 'move'); tick(A);
  check('lifting asks for the strap and never the ring', last('liveStart') && last('liveStart').hr === true && last('liveStart').ring === false && last('liveStart').strap === 'AA:BB:CC:DD:EE:01', JSON.stringify(last('liveStart')));
  A = open(s => { lift(s); delete s.strap; }, { ring: { paired: true, keySaved: true } }); A.tab('log'); A.click('fopen', 'move'); tick(A); check('lifting without a strap stays as it was: no heart rate', last('liveStart') && last('liveStart').hr === false, JSON.stringify(last('liveStart')));
  A = open(s => { strap(s); walk(s); }); phone.live = { state: 'off', bpm: 0, n: 0, samples: [] }; A.tab('log'); A.click('fopen', 'move'); tick(A); phone.live = { state: 'nostrap', bpm: 0, n: 0, samples: [], ex: true }; A.clock.now += 1500; tick(A); A.click('fwpause');
  check('a walk with a strap and no ring: says what it is waiting for, never the ring', last('liveStart').hr === true && last('liveStart').ring === false && /Strap not found/.test(A.text()) && !/\bring\b/i.test(A.text().split('Walking')[1] || ''), A.text());
  // Started the ordinary way, with a ring paired too: the strap has to be asked for from the first call (it never was before 0.163).
  for (const name of ['Treadmill', 'Run']) { A = open(strap, { ring: { paired: true, keySaved: true } }); A.tab('log'); A.click('fmstart', name); check(name + ' asks for the strap first, with the ring behind it', last('liveStart').strap === 'AA:BB:CC:DD:EE:01' && last('liveStart').ring === true && last('liveStart').hr === true, JSON.stringify(last('liveStart'))); }
  // Swiped away and opened again while the phone kept measuring: what it read is taken, and nothing starts over.
  A = open(s => { strap(s); walk(s); }, { ring: { paired: true, keySaved: true } }); phone.live = { state: 'live', bpm: 120, n: 2, samples: [[at(21, 18) - 9000, 118], [at(21, 18) - 5000, 120]], ex: true, strap: true }; A.tab('log'); A.click('fopen', 'move'); A.ctx.Lumen._wTick(); A.tab('log');
  check('a workout the phone kept going is picked up, not started again', !last('liveStart') && !!last('liveTake') && A.st().workout && /120/.test(A.text()), JSON.stringify(calls.map(c => c[0])));
  A.click('fwend'); check('the phone is told it ended, not only paused', last('livePause').ended === true, JSON.stringify(last('livePause')));
  phone.live = Object.assign({}, phone.live, { state: 'ended' }); A.click('fwresume'); check('Keep going after the phone let go asks for heart rate again', last('liveStart') && last('liveStart').strap && last('livePause').ended === false, JSON.stringify(calls.slice(-4)));
  // A lifting session's heart rate is kept and counts for nothing.
  const t0 = at(21, 18) - 600000, hr = Array.from({ length: 200 }, (_, i) => [t0 + 2000 + i * 2000, 150]);
  const save = (kind, f) => { const B = open(s => { s.hrAge = 40; f(s); s.workout.t0 = t0; }, { ring: { paired: true, keySaved: true } }); phone.live = { state: 'live', bpm: 150, n: 200, samples: hr, ex: true, strap: true }; B.tab('log'); B.click('fopen', 'move'); B.click('fwend'); B.click('fwsave'); const id = 'lumen-' + t0; B.ctx.S0 = B.st(); return [B.st().hrz && B.st().hrz[id], vm.runInContext('LumenZones.span(S0, "2026-12-21", "2026-12-21").sessions', B.ctx), B]; };
  let r = save('strength', lift); check('lifting: average kept, no zone minutes', r[0] && r[0].avg === 150 && r[0].strap === 1 && !r[0].ex && r[1] === 0, JSON.stringify(r.slice(0, 2)) + r[2].text());
  r = save('cardio', s => { strap(s); walk(s); }); check('a walk with the strap counts', r[0] && r[0].ex === 1 && r[1] === 1, JSON.stringify(r.slice(0, 2)) + r[2].text());

  // The lost ring.
  A = open(null, { ring: { paired: true, keySaved: true, address: 'x' } }); await new Promise(r => setImmediate(r)); A.flush(); A.click('settings'); A.click('xset', 'ring'); check('Ring has both on one line each', /Find my ring/.test(A.text()) && /Chest strap/.test(A.text()), A.text());
  A.click('xset', 'findring'); check('opening it starts looking', last('nearStart') && last('nearStart').ring === true && /Looking/.test(A.text()), A.text());
  A.els.near = { innerHTML: '' }; await A.cb(last('nearStart').cb, { ok: true });
  for (const [v, w] of [[-90, 'Far'], [-75, 'Nearer'], [-64, 'Close'], [-45, 'Very close']]) { phone.near = { ok: true, on: true, list: [{ id: 'x', name: '', rssi: v, ago: 300, mine: true }] }; tick(A); check(v + ' is ' + w, A.els.near.innerHTML.includes('>' + w + '<'), A.els.near.innerHTML); }
  phone.near = { ok: true, on: true, list: [{ id: 'y', name: '', rssi: -50, ago: 300, mine: false }] }; A.clock.now += 20000; tick(A); check('somebody else’s ring is never called this one', /Out of reach/.test(A.els.near.innerHTML) && /not this one/.test(A.els.near.innerHTML), A.els.near.innerHTML);
  phone.near = { ok: false, error: 'Bluetooth is off', on: false, list: [] }; tick(A); check('Bluetooth off says so', /Bluetooth is off/.test(A.els.near.innerHTML) && /Look again/.test(A.els.near.innerHTML));
  A.click('setback'); check('back goes to Ring, and nothing keeps listening', !!last('nearStop') && /Chest strap/.test(A.text()), A.text());
  check('no page error', all.every(x => !x.errors.length), all.map(x => x.errors.join()).join());
  console.log(bad ? bad + ' failed of ' + n : n + ' strap, find my ring, long-term stress and body clock page checks passed'); if (bad) process.exit(1);
})();
