// "Why this, why now" on the real page: it opens from the next step, agrees with it and with Today, and Back leads home.
// Run: TZ=America/Denver node test/whynow.smoke.js
'use strict';
const app = require('./page.fixture.js'), fs = require('fs'), path = require('path'), vm = require('vm');
let n = 0, bad = 0; const check = (name, ok, more) => { n++; console.log((ok ? '  ok ' : 'FAIL ') + name); if (!ok) { bad++; if (more !== undefined) console.log(String(more).slice(0, 1500)); } };
const T0 = new Date(2026, 11, 21, 8, 15).getTime();
const seed = (() => { const A = app(null, { clock: { now: T0 } }); A.ctx.window = A.ctx; return vm.runInContext(fs.readFileSync(path.join(__dirname, 'look.seed.js'), 'utf8'), A.ctx); })();
const open = (hour, f, day = 21) => { const s = JSON.parse(seed), d = '2026-12-' + day; s.quizDone = { morning: d }; s.longPlan = { seen: true }; s.hrAge = 38; s.sex = 'm'; s.items = Object.assign({}, s.items, { todo: [] }); s.log = s.log.filter(e => !(e.type === 'dailyTag')); if (f) f(s, d); const A = app(s, { native: true, clock: { now: new Date(2026, 11, day, hour, 15).getTime() } }); A.flush(); return A; };
const step = A => { const m = /One next step\s+(.{3,60}?) (You usually|About when|None|\d+ of|Outside|\d+ exercises|Push day|The small|Readiness|Short|A minimum)/.exec(A.text()); return m ? m[1] : A.text().slice(0, 400); };
let A = open(8); const said = step(A), had = /data-id="why"/.test(A.html());
check('the next step offers its reason', had, A.text().slice(0, 700));
check('and says when training usually starts', /You usually start around 5:10 PM/.test(A.text()));
A.click('mopen', 'why'); let t = A.text();
check('the page is about the same step', t.includes(said) && /Your body/.test(t) && /Your week/.test(t) && /The time/.test(t), said + '\n' + t);
check('it repeats what Readiness says, and never calls that fine', /Readiness 55/.test(t) && /HRV is \d+% below your normal\./.test(t) && !/Nothing in it says/.test(t), t);
check('no blanks or stray words', !/undefined|NaN|null|\[object/.test(t) && !A.errors.length, t);
A.click('mopen', 'roadmap'); check('the roadmap opens from it', /^\s*Roadmap /.test(A.text())); A.back(); check('and Back returns to it', /Why this, why now/.test(A.text()));
A.back(); check('and then to Today', /Good Morning/i.test(A.text()));
A = open(8, s => { s.gymPlan = { on: true }; }); A.click('mopen', 'why'); t = A.text(); check('with the gym plan it explains the lifting day', /Full body/.test(t) && /Last lifted 3 days ago/.test(t) && /Monday, Wednesday and Friday/.test(t), t);
A = open(21); check('late in the evening no training is offered', !/data-id="why"/.test(A.html())); A.click('mopen', 'why'); check('and an old link says so', /Nothing is waiting/.test(A.text()));
A = open(8, (s, d) => { s.gear = { day: d, mode: 'mvd' }; }); A.click('mopen', 'why'); check('a minimum viable day is named as the reason', /minimum viable day, so it is short/.test(A.text()), A.text());
let odd = []; for (let day = 14; day <= 21; day++) for (const h of [7, 12, 17]) for (const mode of ['push', 'focus', 'mvd']) for (const gym of [true, false]) { const B = open(h, (s, d) => { s.gear = { day: d, mode }; s.gymPlan = { on: gym }; }, day); if (!/data-id="why"/.test(B.html())) continue; B.click('mopen', 'why'); const x = B.text(); if (/undefined|NaN|null|\[object|\.\.|  \./.test(x) || B.errors.length || /Nothing is waiting/.test(x)) odd.push([day, h, mode, gym, x.slice(0, 600)].join(' ')); }
check('144 mornings, middays and evenings read right', !odd.length, odd[0]);
console.log(n - bad + ' of ' + n + ' passed'); process.exit(bad ? 1 : 0);
