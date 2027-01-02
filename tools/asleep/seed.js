// Made-up records for the test phone: two weeks of nights, the last one only in the ring's readings. No real data.
//   TZ=America/Denver node tools/asleep/seed.js <the phone's clock, unix ms> <folder>
'use strict';
const fs = require('fs'), path = require('path');
const { Ring, Phone, LS, iso, at, addDay } = require('../../test/life.fixture.js');
const now = +process.argv[2], out = process.argv[3], today = iso(now), N = 9, start = addDay(today, -N);
const ring = new Ring(at(addDay(start, -1), 720)), S = [];
for (let i = 0; i <= N; i++) { const d = addDay(start, i); S.push({ s: at(d, -75), e: at(d, 395), hr: 54, rm: 48 }); }
S.forEach(x => ring.sleep(x));
{ let i = 0; ring.minutes(at(addDay(start, -1), 720), now, t => { while (i < S.length && t >= S[i].e) i++; return i < S.length && t >= S[i].s ? .9 : 1.3; }); }
for (let t = at(addDay(start, -1), 720); t < now; t += 216e5) ring.clock(t);
(async () => {
  const s = LS.migrate({ days: {}, imports: [], sample: false, goals: { steps: 8000, cal: 400 } });
  s.profile = { setupAt: start + 'T08:00', wake: '06:40', bed: '22:45' };
  s.bg = { move: { on: true, after: 60, from: 0, to: 1439, steps: 50 }, morning: { on: true, at: 450, summary: true }, hr: { on: true, from: 0, to: 1439 }, bundle: 5 };
  const P = new Phone(s, { now: at(start, 440) }, ring); await P.settle();
  for (let i = 1; i < N; i++) await P.at(at(addDay(start, i), 440), false);
  const st = P.st(); if (!(st.days[addDay(today, -1)] || {}).total || (st.days[today] || {}).total) throw new Error('the made-up nights are not as planned');
  fs.mkdirSync(path.join(out, 'ring'), { recursive: true });
  fs.writeFileSync(path.join(out, 'state.json'), JSON.stringify(st));
  fs.writeFileSync(path.join(out, 'widget.json'), JSON.stringify(P.widget));
  fs.writeFileSync(path.join(out, 'ring/events.txt'), ring.text(now).text);
  console.log('seeded ' + today);
})().catch(e => { console.error(e); process.exit(1); });
