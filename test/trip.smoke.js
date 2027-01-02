// A trip and two late nights through the real page: two weeks at home, five days in Tokyo, home again. Lumen knows he is
// away from the landing on and home again once home, past midnight a sync a minute ago is not a past day, and the morning
// check-in ends a night. Run: TZ=America/Denver node test/trip.smoke.js
'use strict';
const { Ring, Phone, LS, at, addDay } = require('./life.fixture.js');
let n = 0, bad = 0; const check = (name, ok, more) => { n++; console.log((ok ? '  ok ' : 'FAIL ') + name); if (!ok) { bad++; if (more) console.log(String(more).slice(0, 900)); } };
const HOME = 'America/Denver', AWAY = 'Asia/Tokyo', zone = z => { process.env.TZ = z; new Date().getTimezoneOffset(); }, D0 = '2026-11-01', day = i => addDay(D0, i), GO = 14, BACK = 19, DAYS = 23;
const on = (i, m) => { zone(i >= GO && i < BACK ? AWAY : HOME); return at(day(i), m); };
// Asleep 22:45 to 6:40 by the clock of the place; the first night in Tokyo follows an evening landing the day before.
const S = []; for (let i = 0; i < DAYS; i++) S.push({ s: i === 21 ? on(i, 90) : on(i, -75), e: on(i, i === 21 ? 560 : 400), hr: 54, rm: 48 });
zone(HOME); const ring = new Ring(at(day(-1), 720)); S.sort((a, b) => a.s - b.s).forEach(x => ring.sleep(x));
ring.minutes(at(day(-1), 720), at(day(DAYS), 0), t => S.some(x => t >= x.s && t < x.e) ? .9 : 1.3);
for (let t = at(day(-1), 720); t < at(day(DAYS), 0); t += 216e5) ring.clock(t);

(async () => {
  const s = LS.migrate({ days: {}, imports: [], sample: false, goals: { steps: 8000, cal: 400 } }); s.units = 'us'; s.hrAge = 38; s.sex = 'm';
  s.profile = { setupAt: '2026-10-01T08:00', wake: '06:40', bed: '22:45', heightCm: 180, weightKg: 80 }; s.longPlan = { on: true };
  const clock = { now: at(D0, 420) }, P = new Phone(s, clock, ring, () => null), look = {}; await P.settle();
  const road = () => { P.A.tab('today'); P.click('mopen', 'roadmap'); const t = P.A.text(); P.A.tab('today'); return t; }, away = t => /You’re away/.test(t);
  for (let i = 0; i < 21; i++) {
    await P.at(on(i, 430), true); look[i] = road();
    if (i === GO - 1) { zone(AWAY); await P.at(at(day(GO - 1), 1380), true); look.landed = road(); } // on the ground there, before any night
    if (i === BACK - 1) { zone(HOME); await P.at(at(day(BACK - 1), 1300), true); look.home = road(); }
  }
  check('at home he is not away', !away(look[GO - 1]), look[GO - 1]);
  check('away from the landing on, before a night there', away(look.landed), look.landed);
  check('away all through the trip', [GO + 1, GO + 2, GO + 4].every(i => away(look[i])), look[GO + 1]);
  check('home the evening he lands, not days later', !away(look.home) && !away(look[BACK]) && !away(look[20]), look.home);
  zone(HOME);
  await P.at(at(day(20), 1470), false); // half past midnight
  P.A.tab('today'); const late = P.A.text(), html = P.A.html();
  check('past midnight a sync a minute ago is not a past day', !/last synced (Nov|Sat|Sun|Mon|on)|Synced (Sun|Mon|Tue|Wed|Thu|Fri|Sat),? /.test(late) && !/Ring last synced/.test(html), late);
  await P.at(at(day(21), 300), false); // 5 AM, asleep since 1:30
  check('looked at in the night: nothing saved yet', P.st().nightOpen && /isn't over yet/.test(P.A.text()), P.A.text());
  P.ringNear = false; await P.at(at(day(21), 405), false); // up, the ring out of reach
  check('the check-in can be done', P.has('qstart', 'morning'), P.A.text());
  P.click('qstart', 'morning'); P.click('qpick', 'energy:3'); P.click('qpick', 'stress:2'); for (let i = 0; i < 9 && P.has('qnext'); i++) P.click('qnext');
  check('the morning check-in ends the night', !P.st().nightOpen && P.st().days[day(21)].total >= 3 * 3600, JSON.stringify(P.st().nightOpen));
  check('no page error', !P.A.errors.length, P.A.errors.join('\n'));
  console.log(bad ? bad + ' of ' + n + ' failed' : 'trip.smoke.js: ' + n + ' checks passed'); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
