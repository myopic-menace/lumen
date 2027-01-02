// What helps, through the real app.js: the Points page, both score sheets, a reminder for tonight, a test. Made-up data.
// Run: TZ=America/Denver node test/helps.smoke.js
'use strict';
const app = require('./page.fixture.js'), LS = require('../assets/web/js/store.js');
let n = 0, bad = 0; const check = (name, ok, more) => { n++; console.log((ok ? '  ok ' : 'FAIL ') + name); if (!ok) { bad++; if (more !== undefined) console.log(String(more).slice(0, 1500)); } };
const add = (d, k) => new Date(Date.parse(d + 'T12:00:00Z') + k * 864e5).toISOString().slice(0, 10), T = '2026-12-10';
const person = (hr, n = 40, more) => {
  const S = Object.assign(LS.migrate({ days: {}, imports: [], sample: false, goals: { steps: 8000, cal: 400 }, log: [] }), { units: 'us', profile: { setupAt: '2026-08-01T08:00', wake: '06:40', bed: '22:45' }, gymPlan: { on: false } }, more);
  for (let i = 0; i < n; i++) { const d = add(T, -i), wob = [0, 1, -1, 2, -2][i % 5]; S.days[d] = { src: 'ring', total: 27000 + wob * 300, timeInBed: 28800, efficiency: 94, latency: 600, bedStart: add(d, -1) + 'T22:40:00-07:00', bedEnd: d + 'T06:40:00-07:00', sleepSource: 'ring', hrvSource: 'ring', hrSource: 'ring', hrvCount: 90, hrCount: 90, hrv: 45 + wob, hrAvg: hr(i) + wob * 0.4, resp: 14, tempDev: 0, steps: 6000, stepsSrc: 'hc' }; }
  return S;
};
const S0 = A => /sample/i.test(A.text());
const open = (S, at) => { const A = app(S, { native: true, hc: false, clock: { now: new Date(at || T + 'T18:00:00').getTime() }, ring: {} }); A.flush(); return A; };
const sheet = (A, k) => { A.tab('trends'); A.click('vpts', k || 'readiness'); return A.text().split('of 100 points')[1] || ''; }, helps = A => (A.html().match(/<details class="pt-help[\s\S]*?<\/details>/g) || []);

{ const A = open(person(i => i < 7 ? 66 : 63)), t = sheet(A), H = helps(A);
  check('the part that lost the most says what to try, and what that rests on', /Heart rate asleep[^]*?Last meal by 7:30 PM [^]*?Studied, not sure yet for you/.test(t) && /<em class="pt-tag" role="img" aria-label="Studied">/.test(H[0]), t);
  check('and what is measured, and when', /Latest: \d+ bpm, all night/.test(t) && /Measured all night, not before bed/.test(t), t);
  check('no line is said twice on a page', new Set(H.map(h => /<b>(.*?)<\/b>/.exec(h)[1])).size === H.length && H.length >= 1, H.map(h => /<b>(.*?)<\/b>/.exec(h)[1]));
  const m = /data-act="vhelp" data-id="([^"]+)" aria-label="([^"]+)"/.exec(A.html()); check('one tap sets it for tonight', m && m[2] === 'Remind me tonight at 7:00 PM', m);
  A.click('vhelp', m[1]); let rem = A.st().helpRem; check('as a reminder at that time, today', rem.length === 1 && rem[0].at === T + 'T19:00' && /Reminder set/.test(A.text()), JSON.stringify(rem));
  A.undo(); check('undone, it is gone', !A.st().helpRem.length && /Tonight, 7:00 PM/.test(A.text()));
  A.click('vhelp', m[1]); A.click('vhelpoff', A.st().helpRem[0].id); check('or taken off with a second tap', !A.st().helpRem.length);
const te = /data-act="vhelptry" data-id="(\w+)"/.exec(A.html()); check('an idea can be tested on their own nights', te && te[1] === 'breathe' && /aria-label="Test it for 3 weeks"/.test(A.html()), A.text());
  if (te) { A.click('vhelptry', te[1]); check('which starts that very experiment, and Undo ends it', A.st().tryout.now.id === 'breathe' && /Testing this now/.test(A.text()) && (A.undo(), !A.st().tryout.now), JSON.stringify(A.st().tryout)); }
  A.back(); check('back closes the sheet', !/class="sheetwrap/.test(A.html()));
  A.click('vtab', 'help');
  check('the card under What would help gives the same thing to try, not “no clear pattern”', /Last meal by 7:30 PM [^]*?Most points lost: heart rate asleep\. Studied, not sure yet for you\./.test(A.text()) && !/No clear pattern yet/.test(A.text()), A.text());
}
{ const S = person(i => i < 7 ? 66 : 63); for (let i = 1; i < 15; i++) LS.add(S, 'food', { name: 'Supper', meal: 'dinner', qty: 1, unit: 'plate', kcal: 600 }, { at: add(T, -i) + 'T17:00' }); for (let i = 0; i < 7; i++) Object.assign(S.days[add(T, -i)], { total: 19800, hrv: 30, bedStart: add(T, -i - 1) + 'T' + (i % 2 ? '21:10' : '23:59') + ':00-07:00' });
  const A = open(S); A.tab('trends'); A.click('vtab', 'help'); const titles = (A.html().match(/data-fold="point:[^"]*"><summary><b>([^<]+)/g) || []).map(x => x.split('<b>')[1]);
  check('under What would help one thing to do is one line, with every score it helps', titles.some(x => /Lights out/.test(x)) && new Set(titles).size === titles.length && (A.html().match(/data-act="vpts"/g) || []).length > titles.length, titles.join(' | ') + A.text());
  ['readiness', 'sleep'].forEach(k => { sheet(A, k); const ideas = helps(A).join('').match(/<summary>.*?<b>.*?<\/b>|<li>.*?<\/li>/g).map(x => x.replace(/<[^>]+>/g, '').trim()); check('and no idea is given twice on the ' + k + ' sheet', ideas.length > 1 && new Set(ideas).size === ideas.length, ideas.join(' | ')); A.back(); }); }
{ const A = open(person(i => i < 7 ? 66 : 63), T + 'T21:30:00'); sheet(A); check('past the time, it is for tomorrow', /Tomorrow, 7:00 PM/.test(A.text()), A.text()); }
{ const S = person(i => i < 7 ? 66 : 63); S.tryout = { past: [{ id: 'breathe', start: '2026-10-01', end: '2026-10-25', verdict: 'helps', diff: 5 }, { id: 'meal', start: '2026-11-01', end: '2026-11-25', verdict: 'no', diff: 0.1 }] };
  const A = open(S), t = sheet(A); check('a test that found nothing takes the idea off that part', !/Last meal[^.]*Studied/.test(t.split('HRV')[0]), t);
  S.tryout.past[1] = { id: 'meal', start: '2026-11-01', end: '2026-11-25', verdict: 'helps', diff: -3.2 }; const B = open(S), u = sheet(B); check('a test that helped leads, with its own number', /Last meal by 7:30 PM In your own test, your heart rate asleep was 3\.2 bpm lower with it\./.test(u) && !/Not sure yet/.test(u.split('HRV')[0]), u); }
{ const A = open(person(i => i < 7 ? 76 : 60)), t = sheet(A); check('far above their own normal all week: a doctor first', /Heart rate asleep[^]*?Tell your doctor this week/.test(t) && /call 911/.test(t), t); }
{ const S = person(i => i < 7 ? 66 : 63); LS.saveItem(S, 'supplement', { name: 'Sudafed', tod: 'morning', dose: 1, unit: 'tablet', daily: true, med: true }); S.glp = { on: true, name: 'Secretname', dose: '5 mg', every: 7 };
  const A = open(S), t = sheet(A); check('a medicine that can raise it is named, and left to the doctor', /Sudafed, Your GLP-1 medicine can raise it\. Ask your doctor, and don’t change it on your own\./.test(t) && !/Secretname/.test(t), t); }
{ const S = person(i => i < 7 ? 66 : 63), A = open(S); A.tab('today'); A.ring('readiness'); check('the score sheet on Today says it too', helps(A).length >= 1 && /Last meal/.test(A.text()), A.text());
  const C = open(person(() => 47)), t = sheet(C, 'sleep'); check('a part that lost almost nothing has no line', helps(C).length <= 1, t);
  const M = sheet(open(person(() => 47)), 'activity'); check('movement parts say the next realistic step', /Aerobic minutes[^]*?Today: \d+ easy minutes/.test(M) && /Build easy minutes first/.test(M), M); }
{ const S = person(i => i < 7 ? 66 : 63, 40, { profile: {} }); Object.values(S.days).forEach(r => { delete r.bedStart; delete r.bedEnd; }); const A = open(S), t = sheet(A); check('no bedtime known: no clock time and no reminder is made up', !/by \d+:\d\d/.test(t) && !/Tonight|Tomorrow/.test(t), t); }
{ const A = app(null, { clock: { now: new Date(T + 'T18:00:00').getTime() } }); A.flush(); A.click('sample'); A.tab('trends'); A.click('vpts', 'readiness'); check('sample data sets nothing', S0(A) && !/data-act="vhelp/.test(A.html()) && !A.errors.length); }
console.log(n - bad + ' of ' + n + ' passed'); process.exit(bad ? 1 : 0);
