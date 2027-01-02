// Other people's phones: no ring at all, a dose stepped up on the log, cycles that can't be dated, a first morning, a
// short night, two weeks away. Every page is read through the real app.js. Made-up data.
// Run: TZ=America/Denver node test/people.smoke.js
'use strict';
const app = require('./page.fixture.js'), LS = require('../assets/web/js/store.js'), CY = require('../assets/web/js/cycle.js');
let n = 0, bad = 0; const check = (name, ok, more) => { n++; console.log((ok ? '  ok ' : 'FAIL ') + name); if (!ok) { bad++; if (more !== undefined) console.log(String(more).slice(0, 1200)); } };
const add = (d, k) => new Date(Date.parse(d + 'T12:00:00Z') + k * 864e5).toISOString().slice(0, 10);
const person = more => Object.assign(LS.migrate({ days: {}, imports: [], sample: false, goals: { steps: 8000, cal: 400 }, log: [] }), { units: 'us', profile: { setupAt: '2026-08-01T08:00', wake: '06:40', bed: '22:45' }, gymPlan: { on: false } }, more);
const open = (S, at, o) => { const A = app(S, Object.assign({ native: true, hc: false, clock: { now: new Date(at).getTime() }, ring: {} }, o)); A.flush(); return A; };
const nights = (S, from, k, r) => { for (let i = 0; i < k; i++) { const d = add(from, i); S.days[d] = Object.assign({ src: 'ring', total: 27000, timeInBed: 28800, efficiency: 94, latency: 600, bedStart: add(d, -1) + 'T22:40:00-07:00', bedEnd: d + 'T06:40:00-07:00', sleepSource: 'ring', hrvSource: 'ring', hrSource: 'ring', hrv: 48 + i % 3, hrAvg: 54 + i % 2, hrLow: 48, steps: 7000, activeCal: 250 }, r && r(d, i)); } return S; };
const periods = (S, starts) => { starts.forEach(s => { for (let k = 0; k < 5; k++) LS.add(S, 'cycle', { flow: 'medium' }, { at: add(s, k) + 'T09:00' }); }); return S; };

{ // A dose stepped up on the log.
  const S = person({ glp: { on: true, name: 'Example', dose: '2.5 mg', every: 7 } }); ['2026-11-19', '2026-11-26'].forEach(d => LS.add(S, 'glp', { dose: '2.5 mg' }, { at: d + 'T09:00' })); LS.add(S, 'glp', { dose: '7.5 mg' }, { at: '2026-12-03T09:00' });
  const A = open(S, '2026-12-10T09:30:00'); A.click('flow', 'glp'); const page = A.text(); A.click('fgdose');
  check('the next dose starts from the last one logged', /Next Dose .*?7\.5 mg Log dose/.test(page) && /id="gl-d"[^>]*value="7\.5 mg"/.test(A.html()), page);
  check('a dose due today is not “Today, today”', !/Today today/i.test(page), page);
  S.glp.at = '2026-12-08T10:00'; S.glp.dose = '5 mg'; const B = open(S, '2026-12-10T09:30:00'); B.click('flow', 'glp');
  check('a schedule changed after the last dose is what counts', /Next Dose .*?5 mg Log dose/.test(B.text()), B.text());
}
{ // Reminders on dose days, through the page and out to the phone.
  const S = person({ glp: { on: true, name: 'Secretname', dose: '5 mg', every: 7 } }); LS.add(S, 'glp', { dose: '5 mg' }, { at: '2026-12-03T09:00' }); let sent = null;
  const A = open(S, '2026-12-08T10:00:00', { answer: (m, a) => { if (m === 'setReminders') { sent = a.items; return { ok: true }; } } }), mine = () => sent.filter(r => /^glp:/.test(r.key)); A.click('flow', 'glp');
  check('no dose reminder until it is asked for, and the page offers one', !mine().length && /Dose, schedule and reminder/.test(A.text()) && (A.click('fgsetup'), /Remind me on dose days/.test(A.text())), A.text());
  A.click('fgremind'); A.ctx.Lumen.resume && A.ctx.Lumen.resume(); A.flush(); const R = mine();
  check('asked for, the phone gets every dose day at 9', R.length === 4 && new Date(R[0].at).toString().startsWith('Thu Dec 10 2026 09:00') && /class="tgl on" data-act="fgremind"|aria-checked="true"/.test(A.html()), R);
  check('and it never names the medicine or the dose', !/Secretname|5 mg/i.test(JSON.stringify(R)), R);
  A.click('fgsetup'); check('the switch is with the schedule, with its time', /aria-checked="true"[^>]*|class="tgl2? on"/.test(A.html()) && /id="gl-at" type="time" value="09:00"/.test(A.html()), A.html().slice(-1500));
}
{ // Setup asks the four things the scores need, once, and takes no for an answer.
  const start = S => { const A = open(S, '2026-12-08T10:00:00'); A.click('qstart', 'setup'); A.click('qnext'); A.click('qnext'); A.click('qnext'); return A; }, type = (A, o) => Object.keys(o).forEach(k => A.field(k, o[k])), last = A => { for (let i = 0; i < 3; i++) A.click('qnext'); };
  let A = start(person()); check('setup asks age, sex, height and weight', /About you/.test(A.text()) && ['q-age', 'q-ft', 'q-in', 'q-kg'].every(k => A.html().includes('id="' + k + '"')), A.text());
  type(A, { 'q-age': '34', 'q-ft': '5', 'q-in': '14', 'q-kg': '150' }); A.click('qnext'); check('a height that can\'t be right is asked again', /About you/.test(A.text()) && /Check your height/.test(A.els.toast.innerHTML + A.els.toast.textContent));
  type(A, { 'q-age': '34', 'q-ft': '5', 'q-in': '6', 'q-kg': '150' }); A.click('qset', 'sex:f'); type(A, { 'q-age': '34', 'q-ft': '5', 'q-in': '6', 'q-kg': '150' }); last(A); let s = A.st(), w = s.log.filter(e => e.type === 'weight');
  check('what is typed is what is kept', s.hrAge === 34 && s.sex === 'f' && Math.abs(s.heightCm - 167.6) < 0.1 && w.length === 1 && Math.abs(w[0].kg - 68.04) < 0.02, [s.hrAge, s.sex, s.heightCm, w]);
  A = start(s); type(A, { 'q-age': '34', 'q-ft': '5', 'q-in': '6', 'q-kg': '150' }); last(A); check('running it again logs no second weight', A.st().log.filter(e => e.type === 'weight').length === 1 && A.st().heightCm === s.heightCm);
  A = start(person()); type(A, { 'q-age': '', 'q-ft': '', 'q-in': '', 'q-kg': '' }); last(A); s = A.st(); check('left blank, nothing is made up', !s.hrAge && !s.sex && !s.heightCm && !s.log.some(e => e.type === 'weight') && !!s.profile.setupAt, [s.hrAge, s.sex, s.heightCm]);
}
{ // No ring, no steps.
  const S = periods(person({ cycle: { on: true, asked: true }, glp: { on: true, name: 'Example', dose: '5 mg', every: 7 } }), ['2026-09-14', '2026-10-13', '2026-11-11']); LS.add(S, 'glp', { dose: '5 mg' }, { at: '2026-12-03T09:00' }); LS.add(S, 'food', { name: 'Soup', kcal: 300 }, { at: '2026-12-01T12:00' });
  const A = open(S, '2026-12-01T10:00:00'); A.tab('today');
  check('without a ring, Today still shows the cycle', /Cycle Day 21/.test(A.text()), A.text()); A.tab('log'); A.click('fopen', 'events'); A.click('llkinds'); check('and the GLP-1 log is one of the kinds', /data-act="llkind" data-id="glp"/.test(A.html()), A.text());
  const N = open(person(), '2026-12-01T10:00:00'), t = N.text();
  check('a new phone shows the way to a ring before any empty box', /Connect your ring/.test(t) && !/Awaiting data/.test(t.split('Connect your ring')[0]), t);
}
{ // Cycles of 29, 49 and 21 days; and a late period after steady ones.
  const S = periods(person({ cycle: { on: true, asked: true } }), ['2026-08-03', '2026-09-01', '2026-10-20', '2026-11-10']), A = open(S, '2026-12-10T10:00:00'); A.tab('today'); const today = A.text(); A.click('flow', 'cycle'); const page = A.text();
  check('cycles that vary by two weeks get a range, no fertile days and no phase', /Next period est\. Today to |Next period est\. Dec 1\d/.test(today) && !/Dec 9/.test(today + page) && !/Luteal|Fertile window (Until|[A-Z][a-z]{2} \d)|Dec 21/.test(today + page) && /Your cycles vary too much/.test(page), today.slice(0, 500) + '\n' + page);
  check('and none on the calendar', !Object.values(CY.marks(S.log, '2026-12-10', '2026-12-11', '2027-02-28')).length);
  const L = periods(person({ cycle: { on: true, asked: true } }), ['2026-08-12', '2026-09-10', '2026-10-08', '2026-11-06']), B = open(L, '2026-12-10T10:00:00'); B.click('flow', 'cycle');
  check('a late period holds the fertile days back until it comes', /later than usual/i.test(B.text()) && /After your period starts/.test(B.text()) && !/Fertile, est\. (Dec|Jan)/.test(B.text()), B.text());
}
{ // Four hours of sleep with a calm heart; then no sleep at all.
  const S = nights(person(), '2026-11-01', 40, d => d === '2026-12-10' ? { total: 14400, timeInBed: 15000, bedStart: '2026-12-10T02:30:00-07:00' } : null), A = open(S, '2026-12-10T10:00:00'); A.tab('today');
  check('a calm heart after four hours still gives a low Readiness, and says why', /Only 4h 00m of sleep, so readiness stops at 45/.test(A.text()), A.text());
  const T = nights(person(), '2026-11-01', 40, (d, i) => i > 26 ? { total: 19800 } : null); T.days['2026-12-10'] = { src: 'ring', steps: 900, stepsSrc: 'hc' }; const B = open(T, '2026-12-10T12:30:00'); B.tab('today'); B.ring('sleep');
  check('sleep debt says when last night is not in it', /over two weeks, last night not counted/.test(B.text()), B.text());
}
{ // Two weeks away, and a first morning.
  let w = null; const S = nights(person(), '2026-10-20', 41); open(S, '2026-12-13T10:00:00', { ring: { paired: true, battery: 60, lastSync: new Date('2026-11-29T21:00:00').getTime() }, answer: (m, a) => { if (m === 'setWidget') w = a.data; } });
  check('a widget read two weeks ago gives the day, not a time', w && w.scores.asof === 'Synced Nov 29' && !/PM/.test(w.activity.asof), JSON.stringify(w && [w.scores.asof, w.activity.asof]));
  const F = person({ profile: { setupAt: '2026-12-10T08:00', wake: '06:40', bed: '22:45' } }), A = open(F, '2026-12-10T10:00:00'); A.tab('trends'); A.click('vtab', 'targets');
  check('nobody is behind on a week that began before Lumen did', !/Behind/i.test(A.text()), A.text());
}
console.log(n - bad + ' of ' + n + ' passed'); process.exit(bad ? 1 : 0);
