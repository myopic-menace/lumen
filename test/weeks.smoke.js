// Two made-up weeks through the real page: work, broken nights, an illness the ring sees first, a night without the ring,
// a nap, days Lumen was not opened, a trip two time zones east. Every saved night is held against what was slept.
// Run: TZ=America/Denver node test/weeks.smoke.js
'use strict';
const { Ring, Phone, LS, iso, at, addDay, rng } = require('./life.fixture.js');
let n = 0, bad = 0; const check = (name, ok, more) => { n++; console.log((ok ? '  ok ' : 'FAIL ') + name); if (!ok) { bad++; if (more) console.log(String(more).slice(0, 1500)); } };
const START = '2026-11-02', DAYS = 17, HOME = 'America/Denver', R = rng(3), MIN = 6e4; // a Monday
const day = i => addDay(START, i);
// What was slept, as minutes from midnight of the waking day.
const plan = {}; for (let i = 0; i < DAYS; i++) plan[i] = { sleep: [[-75 + Math.round(R() * 16), 395 + Math.round(R() * 10)]] };
plan[8].sleep = [[-75, 105], [200, 400]];                 // awake 1:45 to 3:20
plan[9].sleep = [[-70, 70], [260, 400]];                  // two parts, both under 3 hours
plan[10].off = true;                                      // the ring stayed off
plan[11].nap = [840, 900];
plan[12].shut = plan[13].shut = true;                     // Lumen stayed closed
plan[14].z = 120;                                         // New York
plan[15].ill = true;                                      // a fever nobody has logged
const ring = new Ring(at(day(-1), 720)), S = [];
Object.keys(plan).forEach(i => {
  const p = plan[i], d = day(+i), b = p.ill ? { hr: 66, rm: 24, temp: 35.8, br: 17 } : { hr: 54, rm: 48 };
  p.sleep.forEach(x => S.push(Object.assign({ s: at(d, x[0]), e: at(d, x[1]) }, b)));
  if (p.nap) S.push(Object.assign({ s: at(d, p.nap[0]), e: at(d, p.nap[1]), fall: 5 }, b));
  if (p.off) ring.off.push([at(d, -120), at(d, 600)]);
  p.true = p.off ? null : p.sleep.reduce((t, x) => t + x[1] - x[0] - 12, 0);
});
S.sort((a, b) => a.s - b.s).forEach(x => ring.sleep(x));
const walk = t => { const m = (t - at(iso(t), 0)) / MIN; return m >= 725 && m < 745; };
{ let i = 0; ring.minutes(at(day(-1), 720), at(day(DAYS), 0), t => { while (i < S.length && t >= S[i].e) i++; return i < S.length && t >= S[i].s ? .9 : walk(t) ? 4.4 : R() < .04 ? 2.4 : 1.2; }); }
for (let t = at(day(-1), 720); t < at(day(DAYS), 0); t += 216e5) ring.clock(t);

(async () => {
  const s = LS.migrate({ days: {}, imports: [], sample: false, goals: { steps: 8000, cal: 400 } }); s.units = 'us'; s.hrAge = 38; s.sex = 'm';
  s.profile = { setupAt: '2026-11-01T08:00', wake: '06:40', bed: '22:45' }; s.gymPlan = { on: true };
  LS.saveItem(s, 'food', { name: 'Shake', qty: 1, unit: 'bottle', kcal: 400, fav: true });
  s.foodDay = { mode: 'times', routines: [{ id: 'r1', food: s.items.food[0].id, name: 'Shake', times: ['07:00', '13:00'] }] };
  LS.saveItem(s, 'habit', { name: 'Stretch', tod: 'morning', sched: 'daily', created: START });
  const clock = { now: at(START, 420) }, P = new Phone(s, clock, ring, (d, now) => Math.round(6000 * Math.max(0, Math.min(1, (now - at(d, 420)) / (14 * 60 * MIN)))) || null), seen = {}, odd = [];
  await P.settle();
  for (let i = 0; i < DAYS; i++) {
    const p = plan[i], d = day(i); if (p.shut) continue;
    if (p.z) process.env.TZ = 'America/New_York'; new Date().getTimezoneOffset();
    for (const [m, k] of [[425, 'wake'], [790, 'noon'], [1300, 'night']]) {
      await P.at(at(d, m), m === 425);
      if (P.has('qstart', 'morning')) { P.click('naskip', 'qstart:morning'); }
      const t = seen[i + k] = P.A.text(); if (/undefined|NaN|null|\[object/.test(t) || P.A.errors.length) odd.push(d + ' ' + k + ' ' + P.A.errors);
      if (P.has('mopen', 'gym')) { P.click('mopen', 'gym'); seen[i + k + 'gym'] = P.A.text(); P.A.tab('today'); }
    }
    process.env.TZ = HOME; new Date().getTimezoneOffset();
  }
  const D = P.st().days, off = Object.keys(plan).filter(i => { const r = D[day(+i)] || {}, t = plan[i].true; return t === null ? r.total : !(Math.abs(r.total / 60 - t) <= 25); }).map(i => day(+i) + ' ' + (D[day(+i)] || {}).total / 60 + ' for ' + plan[i].true);
  check('no page showed an error or a missing value', !odd.length, odd.join('\n'));
  check('every night is saved as long as it was, broken ones and unopened days included', !off.length, off.join('\n'));
  check('a night without the ring stays empty', !(D[day(10)] || {}).total);
  check('the nap is a nap', D[day(11)].napMin > 40 && D[day(11)].napMin < 75, JSON.stringify(D[day(11)].naps));
  check('the broken night lists the spell awake', D[day(8)].wakes.some(w => w.min > 80 && w.min < 110), JSON.stringify(D[day(8)].wakes));
  check('the headline is the day’s news, not how a night was measured', !Object.keys(seen).some(k => /Readiness Estimated from/.test(seen[k])));
  check('in the morning a missing night may still come', /Ring sent no night yet/.test(seen['10wake']), seen['10wake']);
  check('by night it is a night that was not recorded', /No sleep was recorded last night/.test(seen['10night']) && !/no night yet|not on this phone yet/.test(seen['10night']), seen['10night']);
  check('food at set times is not offered a second time', !Object.keys(seen).some(k => /Log Shake/.test(seen[k])));
  check('stress says nothing just after waking', !Object.keys(seen).some(k => /wake$/.test(k) && /min stressed/.test(seen[k])));
  check('signs of illness are one readable list', /illness: temperature [^,.]+(\.\d)? °F, [^.]*(\.\d)?[^.]* and HRV well below normal\./.test(seen['15wake']), seen['15wake']);
  check('and the gym rests with the roadmap', /Resting today/.test(seen['15wake']) && /start of an illness/.test(seen['15wakegym']) && !/One next step Easy treadmill|One next step Full body/.test(seen['15wake']), seen['15wakegym']);
  check('a walk on an easy day is not called a treadmill session', /Easy cardio Done today/.test(seen['1noon']) && !/Easy treadmill/.test(seen['1noon']), seen['1noon']);
  check('and nobody is warm from the gym after it', !Object.keys(seen).some(k => /warm from the gym/.test(seen[k])));
  check('hours later nobody is warm at all', !Object.keys(seen).some(k => /night$/.test(k) && /You’re warm/.test(seen[k])));
  const next = Object.keys(seen).filter(k => { const m = /One next step Stretch /.exec(seen[k]); return m && (seen[k].match(/Stretch/g) || []).length > 1; });
  check('the next step is not listed again under Due now', !next.length, next.map(k => seen[k])[0]);
  // Nights saved before 0.133.1 kept only the longest part. One sync corrects them, and nothing else of a saved day.
  const s2 = P.A.st(), NIGHT = /^(total|timeInBed|bed|sleep|stages|window|eff|lat|wakes|ringSent|hr[A-Z]|hrv|spo2|bdi|resp|temp|stress|restore|src)/, rest = r => JSON.stringify(Object.keys(r).filter(k => k === 'hrDay' || !NIGHT.test(k)).sort().map(k => [k, r[k]]));
  s2.ringRead = 126; const a = s2.days[day(8)], b = s2.days[day(9)], kept = {};
  Object.assign(a, { total: 190 * 60, timeInBed: 200 * 60, bedStart: day(8) + 'T03:20:00-07:00' }); delete a.wakes; Object.keys(b).forEach(k => { if (NIGHT.test(k) && k !== 'hrDay' && k !== 'src') delete b[k]; });
  Object.keys(s2.days).forEach(d => { kept[d] = rest(s2.days[d]); });
  P.state = s2; clock.now += 45 * MIN; await P.open(); const E = P.st().days, late = day(DAYS - 2);
  const wrong = Object.keys(plan).filter(i => { const t = plan[i].true, r = E[day(+i)] || {}; return t === null ? r.total : !(Math.abs(r.total / 60 - t) <= 25); }).map(i => day(+i) + ' ' + (E[day(+i)] || {}).total / 60 + ' for ' + plan[i].true);
  check('nights saved too short are corrected by one sync', !wrong.length && P.st().ringRead > 126, wrong.join('\n'));
  const moved = Object.keys(kept).filter(d => d < late && rest(E[d]) !== kept[d]); check('and the rest of those days stays as saved', !moved.length, moved.map(d => d + '\n' + kept[d].slice(0, 300) + '\n' + rest(E[d]).slice(0, 300)).join('\n'));
  console.log(n - bad + ' of ' + n + ' checks passed'); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
