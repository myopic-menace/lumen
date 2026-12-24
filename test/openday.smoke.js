// Readings taken at the wrong moment (0.137): Lumen opened at 3 AM, a morning read while someone sleeps in, a flight to
// another time zone, a workout nobody ended. A made-up ring and phone, the real page. TZ=America/Denver.
'use strict';
const assert = require('assert'), app = require('./page.fixture.js'), { Ring, Phone, LS, at, addDay, iso } = require('./life.fixture.js');
const RG = require('../assets/web/js/ring.js'), PL = require('../assets/web/js/place.js'), FT = require('../assets/web/js/fitness.js'), LB = require('../assets/web/js/lookback.js');
let n = 0; const ok = m => { n++; console.log('  ok ' + m); };
const D0 = '2026-11-10', N = 12, last = addDay(D0, N - 1);
const state = () => { const s = LS.migrate({ days: {}, imports: [], sample: false, goals: { steps: 6500, cal: 400 } }); s.units = 'us'; s.profile = { setupAt: '2026-10-04T08:00', wake: '06:40', bed: '22:45', remind: {} }; s.morningRead = { on: true, at: 450, summary: true }; return s; };
// Eleven nights from 22:45 to 6:40, then one from 0:30 to 9:30.
function life(end, met) {
  const ring = new Ring(at(addDay(D0, -1), 720)), S = [];
  for (let i = 0; i < N; i++) S.push({ s: at(addDay(D0, i), i === N - 1 ? 30 : -75), e: at(addDay(D0, i), i === N - 1 ? end : 400), hr: 54, rm: 48 });
  S.forEach(x => ring.sleep(x));
  ring.minutes(at(addDay(D0, -1), 720), at(last, 1300), t => S.some(x => t >= x.s && t < x.e) ? .9 : met && met(t) || 1.3);
  for (let t = at(D0, -600); t < at(last, 1300); t += 216e5) ring.clock(t);
  return ring;
}
async function upTo(ring) {
  const clock = { now: at(D0, 440) }, P = new Phone(state(), clock, ring, () => null); await P.settle();
  for (let i = 0; i < N - 1; i++) await P.at(at(addDay(D0, i), 440), false);
  return P;
}
// The page run with Lumen closed, the way the morning read does it. Answers { done, widget, st }.
async function closed(st, ring, now, lastSync) {
  const clock = { now }, blob = ring.text(now).text, rs = { paired: true, battery: 80, lastSync: lastSync || now - 864e5, pendingTransfer: 't' + now, eventsUrl: '/ring/events' }, got = {};
  const A = app(st, { native: true, clock, ring: rs, hc: true, answer: (m, a) => {
    if (m === 'summaryDone') { got.done = a; return { ok: true }; }
    if (m === 'setWidget') { got.widget = a.data; return { ok: true }; }
    if (m === 'ringSaved') { delete rs.pendingTransfer; return { ok: true }; }
    if (m === 'setReminders') return { ok: true };
  } });
  A.ctx.fetch = () => Promise.resolve({ ok: true, text: () => Promise.resolve(blob) });
  A.ctx.__lumenBg('T'); for (let k = 0; k < 30; k++) { await new Promise(r => setImmediate(r)); A.flush(); }
  got.st = A.st(); return got;
}

(async () => {
  { // Opened in the night.
    const ring = life(570), P = await upTo(ring);
    await P.at(at(last, 230), false);
    let t = P.A.text(), st = P.st();
    assert(/Your night isn't over yet About 3h 00m asleep up to 3:4\d AM/.test(t), t.slice(0, 300));
    assert(!(st.days[last] || {}).total && st.nightOpen.rec.total === 3 * 3600, 'half a night is not saved as one');
    assert(!/Last night/.test(P.widget.health.asof) && P.widget.health.cells[1].v === '7h 40m', JSON.stringify(P.widget.health));
    assert(P.widget.scores.cells[1].v === '–', 'no score for half a night');
    await P.at(at(last, 330), false); assert(/About 4h 30m asleep/.test(P.A.text()), 'it follows the night');
    await P.at(at(last, 600), false); st = P.st(); t = P.A.text();
    assert(st.days[last].total > 8.5 * 3600 && !st.nightOpen && !/isn't over/.test(t), 'the whole night replaces it');
    ok('opened at 3:50 AM: the night so far, no scores, and the whole night at the next sync');
  }
  { // Up early: a tap says so, and it stays said.
    const ring = life(570), P = await upTo(ring);
    await P.at(at(last, 230), false); P.A.click('vnightup'); let st = P.st();
    assert(st.days[last].total === 3 * 3600 && !st.nightOpen && !/isn't over/.test(P.A.text()));
    await P.at(at(last, 270), true); assert(!P.st().nightOpen && P.st().days[last].total > 3 * 3600, 'later readings still count');
    // The ring left at home from then on: the night on hold is taken as it is before noon, never lost.
    const Q = await upTo(life(570)); await Q.at(at(last, 230), false); Q.ringNear = false;
    await Q.at(at(last, 660), true); assert(Q.st().nightOpen); await Q.at(at(last, 705), true);
    assert(!Q.st().nightOpen && Q.st().days[last].total === 3 * 3600);
    ok('"I\'m up for the day" keeps the night as it is, and so does noon when no sync comes');
  }
  { // An early start is not a look at the clock: moving about since then ends the night.
    const ring = life(270, t => t >= at(last, 270) && t < at(last, 300) ? 2 : 0), P = await upTo(ring);
    await P.at(at(last, 300), false); assert(P.st().days[last].total > 3.5 * 3600 && !P.st().nightOpen, JSON.stringify(P.st().nightOpen));
    ok('up and about at 4:30: the night is done, nothing to tap');
  }
  { // The morning read while sleeping in.
    const ring = life(570), P = await upTo(ring);
    let g = await closed(P.st(), ring, at(last, 450));
    assert.deepStrictEqual([g.done.skip, g.done.wait], [true, true], 'nothing is said and it looks again');
    assert(!(g.st.days[last] || {}).total && g.st.nightOpen.rec.total > 6 * 3600);
    g = await closed(g.st, ring, at(last, 580)); assert(g.done.wait, 'just up: the newest reading is still sleep');
    g = await closed(g.st, ring, at(last, 610));
    assert(!g.done.wait && !g.done.skip && /8h 45m asleep/.test(g.done.text) && g.st.days[last].total > 8.5 * 3600, JSON.stringify(g.done));
    // Up at 6, a look at Lumen, then back to sleep: the night stays, grows, and the summary still waits.
    const R2 = new Ring(at(addDay(D0, -1), 720)), nights = []; for (let i = 0; i < N; i++) nights.push({ s: at(addDay(D0, i), -75), e: at(addDay(D0, i), i === N - 1 ? 350 : 400), hr: 54, rm: 48 });
    nights.push({ s: at(last, 380), e: at(last, 540), hr: 54, rm: 48 }); nights.forEach(x => R2.sleep(x)); R2.minutes(at(addDay(D0, -1), 720), at(last, 1300), t => nights.some(x => t >= x.s && t < x.e) ? .9 : 1.6); for (let t = at(D0, -600); t < at(last, 1300); t += 216e5) R2.clock(t);
    const B = await upTo(R2); await B.at(at(last, 372), false); const first = B.st().days[last].total; assert(first > 6 * 3600);
    g = await closed(B.st(), R2, at(last, 450)); assert(g.done.wait && g.st.days[last].total >= first && !g.st.nightOpen); g = await closed(g.st, R2, at(last, 570)); assert(!g.done.wait && g.st.days[last].total > first + 7200, JSON.stringify(g.done));
    // In bed until noon: said at the last look, with what there is.
    const late = life(780), L = await upTo(late); g = await closed(L.st(), late, at(last, 690)); assert(g.done.wait); g = await closed(g.st, late, at(last, 710));
    assert(!g.done.wait && g.st.days[last].total > 10 * 3600 && /asleep/.test(g.done.text), JSON.stringify(g.done));
    ok('sleeping in: the morning summary waits until the night is over, noon at the latest');
  }

  { // Sleep by day, looked at in the middle.
    const day = i => ({ s: at(addDay(D0, i), 540), e: at(addDay(D0, i), 990), hr: 54, rm: 48 }), ring = new Ring(at(addDay(D0, -1), 720)), S = []; for (let i = 0; i < N; i++) S.push(day(i));
    S.forEach(x => ring.sleep(x)); ring.minutes(at(addDay(D0, -1), 720), at(last, 1300), t => S.some(x => t >= x.s && t < x.e) ? .9 : 1.7); for (let t = at(D0, -600); t < at(last, 1300); t += 216e5) ring.clock(t);
    const st = state(); st.profile.wake = '16:30'; st.profile.bed = '09:00'; const clock = { now: at(D0, 1020) }, P = new Phone(st, clock, ring, () => null); await P.settle();
    for (let i = 0; i < N - 1; i++) await P.at(at(addDay(D0, i), 1020), false);
    await P.at(at(last, 735), false); assert(/Your night isn't over yet/.test(P.A.text()) && !(P.st().days[last] || {}).total, P.A.text().slice(0, 300));
    await P.at(at(last, 1020), false); assert(P.st().days[last].total > 7 * 3600 && !P.st().nightOpen);
    // Fell asleep at 8 PM, a look at 11:50 PM: still the same night after midnight, and the day before keeps its own.
    const R = life(400), E = new Ring(at(addDay(D0, -1), 720)); E.ev = R.ev.filter(e => e[0] < at(last, -240) || e[0] > at(last, 0)); const n0 = { s: at(last, -240), e: at(last, 400), hr: 54, rm: 48 }; E.ev = E.ev.filter(e => e[0] < n0.s || !/^E (5d|6a|75|8b|76) /.test(e[1])); E.sleep(n0);
    const Q = await upTo(E); await Q.at(at(last, -10), false); const was = Q.st().days[addDay(last, -1)].total; assert(was > 7 * 3600); await Q.at(at(last, 5), true); assert.strictEqual(Q.st().days[addDay(last, -1)].total, was);
    await Q.at(at(last, 430), false); assert(Q.st().days[last].total > 10 * 3600, Q.st().days[last].total / 3600);
    ok('sleep by day waits too, and a night begun at 8 PM never lands on the day before');
  }

  /* A flight. Days before it stay on the clock they were lived on. */
  const walks = st => st.log.filter(e => !e.del && e.type === 'cardio').map(e => e.at + ' ' + e.min), noon = t => { const m = (t - at(iso(t), 0)) / 6e4; return m >= 725 && m < 750; };
  const days = st => Object.keys(st.days).filter(d => d < last).map(d => { const r = st.days[d]; return [d, r.bedStart, r.bedEnd, r.total, r.activeCal, r.activityHours, (r.moves || []).map(m => m.start).join()].join(' '); });
  const setZone = z => { process.env.TZ = z; new Date().getTimezoneOffset(); };
  for (const zone of ['America/New_York', 'America/Los_Angeles', 'Asia/Tokyo', 'Europe/London', 'Asia/Kolkata']) {
    setZone('America/Denver');
    const ring = life(400, null), walkAt = [at(last, 725), at(last, 750)];
    ring.ev = ring.ev.filter(e => !/^E 50 /.test(e[1])); ring.sorted = 0;
    ring.minutes(at(addDay(D0, -1), 720), at(last, 1300), (Z => t => Z(t) ? 4.4 : 1.2)(noonIn('America/Denver')));
    const P = await upTo(ring); await P.at(at(last, 820), false);
    const before = P.st(), land = at(last, 1290);
    setZone(zone); await P.at(land, true); await P.at(land + 36e5, true);
    const after = P.st();
    assert.deepStrictEqual(walks(after), walks(before), zone + ': the same walk is logged once');
    assert.deepStrictEqual(days(after), days(before), zone + ': saved days stay as they were');
    assert.strictEqual(after.days[last].bedStart, before.days[last].bedStart, zone + ': last night keeps its bedtime');
    assert(!P.A.errors.length, P.A.errors.join());
  }
  function noonIn(tz) { const f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', hour: 'numeric', minute: 'numeric' }), c = {}; return t => { const k = Math.floor(t / 6e4); if (c[k] === undefined) { const p = f.format(t).split(':'); const m = +p[0] * 60 + +p[1]; c[k] = m >= 725 && m < 750; } return c[k]; }; }
  ok('a flight to five time zones: no walk twice, no saved night moved');
  setZone('America/Denver');
  { // place.js on its own.
    const t0 = Date.UTC(2026, 10, 12, 19, 5) / 1000, zones = [];
    assert.strictEqual(PL.note(zones, t0), false); assert.deepStrictEqual(zones, [{ at: 0, tz: 'America/Denver' }]);
    PL.use(zones); assert.strictEqual(PL.wall(t0), '2026-11-12T12:05'); const plain = PL.iso(t0);
    setZone('Asia/Tokyo');
    assert.strictEqual(PL.note(zones, t0 + 9e4, { tz: 'Japan', at: t0 + 5e4 }), true); assert.strictEqual(zones[1].at, t0 + 5e4, 'the phone knows when it changed');
    PL.use(zones); assert.strictEqual(PL.iso(t0), plain); assert.strictEqual(PL.wall(t0 + 6e4).slice(0, 10), '2026-11-13');
    assert.strictEqual(new Date(PL.dayBefore(t0) * 1000).toISOString(), '2026-11-11T07:00:00.000Z', 'midnight the day before, in Denver');
    PL.note(zones, t0 + 40 * 864e2); assert.strictEqual(zones.length, 1, 'old changes go');
    // The clocks changing at home is not a flight.
    setZone('America/Denver'); const z2 = []; PL.note(z2, 1); PL.use(z2); assert.strictEqual(PL.moved(), false);
    assert.strictEqual(PL.iso(Date.UTC(2026, 9, 31, 18) / 1000), '2026-10-31T12:00:00-06:00'); assert.strictEqual(PL.iso(Date.UTC(2026, 10, 2, 19) / 1000), '2026-11-02T12:00:00-07:00');
    PL.use([]);
    ok('each reading keeps the clock of the place it was taken in');
  }

  { // A workout nobody ended.
    const st = state(); st.fitGps = false; const clock = { now: new Date(2026, 11, 10, 17, 28).getTime() };
    const o = { native: true, clock, ring: { paired: true, battery: 80, lastSync: clock.now - 6e5 }, hc: true, answer: m => /^live/.test(m) ? { state: 'ended', bpm: 0, n: 0, samples: [] } : null };
    const go = () => { clock.now = new Date(2026, 11, 10, 17, 28).getTime(); const A = app(JSON.parse(JSON.stringify(st)), o); A.tab('log'); A.click('fopen', 'move'); A.click('fmstart', 'Treadmill'); for (let i = 0; i < 6; i++) { clock.now += 1000; A.ticks.forEach(f => f()); A.flush(); } return A; };
    let A = go(); clock.now = new Date(2026, 11, 11, 6, 50).getTime(); A.click('fwend');
    assert(/When did it end\?/.test(A.text()) && !/data-act="fwsave"/.test(A.html()), 'nothing to save yet');
    A.field('wf-ended', '18:01'); A.click('fwended');
    assert(/data-act="fwsave"/.test(A.html())); A.click('fwsave');
    let e = A.st().log.filter(x => x.activity === 'Treadmill'); assert.strictEqual(e.length, 1); assert.strictEqual(e[0].min, 33); assert.strictEqual(e[0].at, '2026-12-10T17:28');
    // It can really have been that long, and an ordinary one is never asked about.
    A = go(); clock.now = new Date(2026, 11, 10, 21, 0).getTime(); A.click('fwend'); A.click('fwsure'); A.click('fwsave'); e = A.st().log.filter(x => x.activity === 'Treadmill'); assert(e[0].min >= 210 && e[0].min <= 213, e[0].min);
    A = go(); clock.now = new Date(2026, 11, 10, 18, 40).getTime(); A.click('fwend'); assert(!/When did it end/.test(A.text()));
    ok('a workout left running asks when it ended before it can be saved');
  }
  { // Numbers beside each other.
    const S = { days: {}, log: [] }, end = '2026-12-13'; for (let i = 0; i < 14; i++) S.days[addDay(end, -i)] = { total: i < 7 ? 28638 : 30088, hrLow: i < 7 ? 55.6 : 54.4 };
    const W = LB.week(LS.migrate(S), end, { sleep: () => null, readiness: d => d > addDay(end, -7) ? 46.6 : 67.4 }), r = k => W.rows.filter(x => x.k === k)[0];
    assert.deepStrictEqual([r('readiness').now, r('readiness').before, r('readiness').change], ['47', '67', 'down 20 points']);
    assert.deepStrictEqual([r('total').now, r('total').before, r('total').change], ['7h 57m', '8h 21m', 'down 24 min']);
    assert.deepStrictEqual([r('hrLow').now, r('hrLow').before], ['56 bpm', '54 bpm']); assert(/^up 2 bpm$|about the same/.test(r('hrLow').change), r('hrLow').change);
    const m = FT.marks([{ name: 'Leg press · 8 reps', unit: 'kg', value: 100, at: 'a', day: 'a' }, { name: 'Leg press · 8 reps', unit: 'lb', value: 230, at: 'b', day: 'b' }]).filter(x => x.k === 'leg')[0];
    assert.deepStrictEqual([m.first.v, m.last.v], [220.5, 230]);
    ok('a change is the difference between the two numbers shown, and a mark in kilograms counts');
  }
  console.log(n + ' parts passed');
})().catch(e => { console.error(e); process.exit(1); });
