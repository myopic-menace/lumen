// Polish round of Jan 2027, on the real page: numbers that agree, blood work that is blood work, calm score sheets.
// Run: TZ=America/Denver node test/polish.smoke.js
'use strict';
const app = require('./page.fixture.js'), fs = require('fs'), path = require('path'), vm = require('vm');
let n = 0, bad = 0; const check = (name, ok, more) => { n++; console.log((ok ? '  ok ' : 'FAIL ') + name); if (!ok) { bad++; if (more !== undefined) console.log(String(more).slice(0, 1500)); } };
const DAY = '2026-12-21', at = (d, h) => new Date(Date.UTC(2026, 11, d, h + 7)).getTime();
const seed = (() => { const A = app(null, { clock: { now: at(21, 18) } }); A.ctx.window = A.ctx; return vm.runInContext(fs.readFileSync(path.join(__dirname, 'look.seed.js'), 'utf8'), A.ctx); })();
const open = (f, d = 21, h = 18) => { const s = JSON.parse(seed); s.longPlan = { seen: true }; if (f) f(s); return app(s, { clock: { now: at(d, h) } }); };
const metric = (s, name, value, unit, day) => s.log.push({ id: 'm' + name + day, type: 'metric', at: day + 'T12:00', day: day, mod: 1, c: 1, name, value, unit });

let A = open(s => { metric(s, 'Leg press · 8 reps', 200, 'lb', DAY); metric(s, 'Day demand', 2, '/5', DAY); metric(s, 'Made-up drinks', 1, 'drinks', DAY); metric(s, 'Ferritin', 80, 'ng/mL', DAY); });
const page = k => { A.tab('trends'); A.click('vtopic', k); return A.text(); };
let t = page('labs');
check('blood work lists the blood test and nothing else', /Ferritin/.test(t) && !/Leg press|Day demand|drinks/.test(t), t);
t = page('fit'); check('a gym mark is under Fitness', /Leg press · 8 reps/.test(t), t);
t = page('mind'); check('how demanding a day was is under Mood', /Day demand/.test(t), t);
t = page('food'); check('drinks are under Food, and one is not "1 drinks"', /Made-up drinks/.test(t) && !/\b1 drinks/.test(t), t);

// Three days without the phone or the ring: the last week is shown with its dates, not as the last seven days.
A = open(s => { Object.keys(s.days).forEach(d => { if (d > DAY) delete s.days[d]; }); s.log = s.log.filter(e => e.day <= DAY); }, 25, 9); t = page('sleep');
check('after days away the page names the week it shows', /Time asleep · Dec 15–21/.test(t) && !/(– [A-Z][a-z]{2} ){4}/.test(t), t);

// Score sheets.
A = open(); A.ring('sleep'); t = A.text(); let h = A.html();
check('where the night came from is folded', /data-fold="[^"]*"><summary><b>What made it[\s\S]*Where this comes from/.test(h) && t.indexOf('Measured by') > t.indexOf('Where this comes from'), t);
check('the change in scoring is said until it is opened', /Scoring has changed/.test(t), t);
A.click('xscorecmp'); A.click('go', 'today'); A.back && A.back();
const seen = JSON.parse(A.state); A = app(Object.assign(seen), { clock: { now: at(21, 18) } }); A.ring('sleep');
check('and not again after that', /Where this comes from/.test(A.text()) && !/Scoring has changed/.test(A.text()), A.text());

// The gym plan is the next session everywhere.
A = open(s => { s.gymPlan = { on: true }; }); A.click('bsheet', 'move'); t = A.text();
check('Movement names the gym plan\'s session', /Full body/.test(t) && !/Next session/.test(t), t);

// Tonight never picks a bedtime too late for the goal.
const late = s => { s.goals = Object.assign({}, s.goals, { sleep: 8 }); delete s.roadmap; s.plans = {}; for (let i = 0; i < 40; i++) { const d = new Date(Date.parse(DAY + 'T12:00:00Z') - i * 864e5).toISOString().slice(0, 10), p = new Date(Date.parse(d + 'T12:00:00Z') - 864e5).toISOString().slice(0, 10), b = i % 2; s.days[d] = { src: 'ring', bedStart: p + (b ? 'T22:40:00' : 'T21:40:00'), bedEnd: d + 'T06:40:00', total: b ? 7.7 * 3600 : 7.9 * 3600, timeInBed: (b ? 8 : 9) * 3600, efficiency: 96 }; } };
A = open(late); A.click('mopen', 'tonight'); t = A.text();
check('Tonight\'s bedtime leaves time for the goal', /Ideal bedtime 9:25–9:55 PM/.test(t), t);
check('no stray words anywhere', !A.errors.length && !/undefined|NaN|\[object/.test(t), t);
console.log(n - bad + ' of ' + n + ' passed'); process.exit(bad ? 1 : 0);
