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
    if (i === GO - 1) { zone(AWAY); await P.at(at(day(GO - 1), 960), true); look.landed = road(); } // on the ground there in the afternoon, before any night (past 11 PM the roadmap says bedtime first)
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
  // Only the time of an entry is changed: it stays on its day, past midnight too, and Undo brings back a deleted one.
  await P.at(at(day(21), 900), false); P.A.tab('log'); const S0 = P.st(); LS.add(S0, 'food', { name: 'Burrito', qty: 1, unit: 'item', kcal: 900 }, { at: day(20) + 'T23:10' }); P.state = S0; await P.open(); await P.settle();
  const e = () => P.st().log.find(x => x.name === 'Burrito' && !x.del), set = (d, t) => { P.A.tab('log'); P.click('llday', day(20)); P.click('llfix', e().id); P.A.field('ll-day', d); P.A.field('ll-at', t); P.A.els.view.handlers.change({ target: { id: 'll-at' } }); P.A.flush(); };
  set(day(20), '00:20'); check('11:10 PM set to 12:20 AM is later that night', e().at === day(21) + 'T00:20' && e().day === day(20), JSON.stringify(e()));
  set(day(21), '22:45'); check('and back to 10:45 PM is that evening', e().at === day(20) + 'T22:45' && e().day === day(20), JSON.stringify(e()));
  set(day(19), '08:00'); check('another date is taken as it is typed', e().at === day(19) + 'T08:00', JSON.stringify(e()));
  const id = e().id; P.click('ledit', id); P.click('ldel', id); check('deleted from its page', !e()); P.A.undo(); check('and Undo brings it back', !!e() && e().id === id);
  // A night of ten hours loses points for being long: an earlier bedtime is no help for that.
  const S1 = P.st(); S1.days[day(21)].total = 10 * 3600; P.state = S1; P.ringNear = false; await P.open(); await P.settle(); P.A.tab('today'); P.A.ring('sleep');
  check('a long night is not answered with an earlier bedtime', /Total sleep 10h 00m (?!Lights out|Phone away|Last coffee)/.test(P.A.text()), P.A.text().slice(0, 900));
  { // Two hours after an all-nighter is a night, and still there when Lumen is opened again. With the ring silent for the rest of it, nobody knows.
    for (const quiet of [false, true]) {
      const D = '2026-11-02', L = addDay(D, 9), r = new Ring(at(addDay(D, -1), 720)), N = []; for (let i = 0; i < 10; i++) N.push({ s: at(addDay(D, i), i === 9 ? 360 : -75), e: at(addDay(D, i), i === 9 ? 480 : 400), hr: 54, rm: 48 });
      N.forEach(x => r.sleep(x)); if (quiet) r.off.push([at(L, -60), at(L, 300)]); r.minutes(at(addDay(D, -1), 720), at(L, 1300), t => N.some(x => t >= x.s && t < x.e) ? .9 : 1.6); for (let t = at(D, -600); t < at(L, 1300); t += 216e5) r.clock(t);
      const st = LS.migrate({ days: {}, imports: [], sample: false, goals: { steps: 8000, cal: 400 } }); st.profile = { setupAt: '2026-10-01T08:00', wake: '06:40', bed: '22:45' };
      const c = { now: at(D, 440) }, Q = new Phone(st, c, r, () => null); await Q.settle(); for (let i = 0; i < 9; i += 4) await Q.at(at(addDay(D, i), 440), false);
      await Q.at(at(L, 600), false); await Q.at(at(L, 900), true); await Q.at(at(L, 910), true); const got = Q.st().days[L] || {};
      if (quiet) check('two hours seen and the rest of the night not: no night', got.total === undefined, got.total); else check('two hours after an all-nighter are saved as that night', got.total > 5400 && got.total < 7500 && /About 1h 4\dm asleep/.test(Q.A.text()), got.total + Q.A.text().slice(0, 300));
    }
  }
  check('no page error', !P.A.errors.length, P.A.errors.join('\n'));
  console.log(bad ? bad + ' of ' + n + ' failed' : 'trip.smoke.js: ' + n + ' checks passed'); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
