// "Why this, why now" on the real page: it opens from the next step, agrees with it and with Today, and Back leads home.
// Run: TZ=America/Denver node test/whynow.smoke.js
'use strict';
const app = require('./page.fixture.js'), fs = require('fs'), path = require('path'), vm = require('vm');
let n = 0, bad = 0; const check = (name, ok, more) => { n++; console.log((ok ? '  ok ' : 'FAIL ') + name); if (!ok) { bad++; if (more !== undefined) console.log(String(more).slice(0, 1500)); } };
const T0 = new Date(2026, 11, 21, 8, 15).getTime();
const seed = (() => { const A = app(null, { clock: { now: T0 } }); A.ctx.window = A.ctx; return vm.runInContext(fs.readFileSync(path.join(__dirname, 'look.seed.js'), 'utf8'), A.ctx); })();
const open = (hour, f, day = 21) => { const s = JSON.parse(seed), d = '2026-12-' + day; s.quizDone = { morning: d }; s.longPlan = { seen: true }; s.nextSkip = { day: d, keys: ['nalight:'] }; s.hrAge = 38; s.sex = 'm'; s.log = s.log.filter(e => !(e.type === 'dailyTag')); if (f) f(s, d); const A = app(s, { native: true, clock: { now: new Date(2026, 11, day, hour, 15).getTime() } }); A.flush(); return A; };
const step = A => { const m = /class="dl-step"/.test(A.html()) && new RegExp(/aria-label="One next step: ([^"]+)"/.exec(A.html())[1].replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/^(.*)$/, '($1)')).exec(A.text()) || /(?!)(You usually|About when|None|\d+ of|Outside|\d+ exercises|Push day|The small|Readiness|Short|A minimum)/.exec(A.text()); return m ? m[1] : A.text().slice(0, 400); };
let A = open(8); const said = step(A), had = /data-id="why"/.test(A.html());
check('the next step offers its reason', had, A.text().slice(0, 700));
A.click('mopen', 'why'); let t = A.text();
check('the page is about the same step', t.includes(said) && /Your body/.test(t) && /Your week/.test(t) && /The time/.test(t), said + '\n' + t);
check('it repeats what Readiness says, and never calls that fine', /Readiness 4\d/.test(t) && /HRV is \d+% below your normal\./.test(t) && !/Nothing in it says/.test(t), t);
check('no blanks or stray words', !/undefined|NaN|null|\[object/.test(t) && !A.errors.length, t);
A.click('mopen', 'roadmap'); check('the roadmap opens from it', /^\s*Roadmap /.test(A.text())); A.back(); check('and Back returns to it', /Why this, why now/.test(A.text()));
A.back(); check('and then to Today', />Today<\/h1>/.test(A.html()));
A = open(8, s => { s.gymPlan = { on: true }; }); A.click('mopen', 'why'); t = A.text(); check('with the gym plan it explains the lifting day', /Full body/.test(t) && /Last lifted 3 days ago/.test(t) && /three times a week, never two days in a row/.test(t), t);
const more = (s, type, d, h, m, f) => s.log.push(Object.assign({ id: 'x' + type + d, type, at: d + 'T' + h, day: d, mod: 1, c: 1, min: m }, f)), back = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') - n * 864e5).toISOString().slice(0, 10);
const noon = (s, d) => { s.gymPlan = { on: true }; for (let i = 1; i <= 40; i++) if (![0, 6].includes(new Date(back(d, i) + 'T12:00:00Z').getUTCDay())) more(s, 'cardio', back(d, i), '12:05', 18, { activity: 'Walk' }); };
A = open(8, noon); check('lifting has its own hour, whatever walks there are at noon', /You usually start around 5:10 PM/.test(A.text()) && !/12:05 PM/.test((A.click('mopen', 'why'), A.text())), A.text());
A = open(8, (s, d) => { s.gymPlan = { on: true }; more(s, 'strength', back(d, 1), '16:00', undefined, { exercise: 'Deadlift', mode: 'total', sets: [1, 2, 3, 4, 5].map(() => ({ reps: 8, kg: 60 })) }); }); A.click('mopen', 'why'); t = A.text(); check('a lift the day before turns today easy, and is not called a day off', /You lifted yesterday, so your gym plan keeps today easy/.test(t) && !/always a day off/.test(t), t);
const notes = {}; for (const [k, f] of Object.entries({ good: r => { r.hrv *= 1.25; }, hrv: r => { r.hrv *= .7; }, hr: r => { r.hrAvg = (r.hrAvg || 55) + 8; }, warm: r => { r.tempDev = 1.1; } })) { const B = open(8, (s, d) => { f(s.days[d]); }); B.click('mopen', 'why'); notes[k] = B.text().split('What waits')[0]; }
check('a higher HRV is no warning; a low one, a fast heart and a fever are never called fine', !/HRV is \d+% above[^.]*\. (Not low|Easy|Swap)/.test(notes.good) && !/HRV is \d+% above/.test(notes.good) && ['hrv', 'hr', 'warm'].every(k => !/Nothing in it says/.test(notes[k])), JSON.stringify(notes));
A = open(21); check('late in the evening no training is offered', !/data-id="why"/.test(A.html())); A.click('mopen', 'why'); check('and an old link says so', /Nothing is waiting/.test(A.text()));
A = open(8, (s, d) => { s.gear = { day: d, mode: 'mvd' }; }); A.click('mopen', 'why'); check('a minimum viable day is named as the reason', /minimum viable day, so it is short/.test(A.text()), A.text());
let odd = []; for (let day = 14; day <= 21; day++) for (const h of [7, 12, 17]) for (const mode of ['push', 'focus', 'mvd']) for (const gym of [true, false]) { const B = open(h, (s, d) => { s.gear = { day: d, mode }; s.gymPlan = { on: gym }; }, day); if (!/data-id="why"/.test(B.html())) continue; B.click('mopen', 'why'); const x = B.text(); if (/undefined|NaN|null|\[object|\.\.|  \./.test(x) || B.errors.length || /Nothing is waiting/.test(x)) odd.push([day, h, mode, gym, x.slice(0, 600)].join(' ')); }
check('144 mornings, middays and evenings read right', !odd.length, odd[0]);
console.log(n - bad + ' of ' + n + ' passed'); process.exit(bad ? 1 : 0);
