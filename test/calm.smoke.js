// Calmer screens (Jan 2027), on the real page: one Movement page, explanations folded, nothing said twice, nothing lost.
// Run: TZ=America/Denver node test/calm.smoke.js
'use strict';
const app = require('./page.fixture.js'), fs = require('fs'), path = require('path'), vm = require('vm');
let n = 0, bad = 0; const check = (name, ok, more) => { n++; console.log((ok ? '  ok ' : 'FAIL ') + name); if (!ok) { bad++; if (more !== undefined) console.log(String(more).slice(0, 1500)); } };
const at = (d, h) => new Date(Date.UTC(2026, 11, d, h + 7)).getTime();
const seed = (() => { const A = app(null, { clock: { now: at(21, 18) } }); A.ctx.window = A.ctx; return vm.runInContext(fs.readFileSync(path.join(__dirname, 'look.seed.js'), 'utf8'), A.ctx); })();
const open = f => { const s = JSON.parse(seed); s.longPlan = { seen: true }; if (f) f(s); return app(s, { clock: { now: at(21, 18) } }); };
const count = (h, re) => (h.match(re) || []).length;
// What stands outside every fold: the words someone sees before tapping anything.
const seen = h => { let x = h, y; do { y = x; x = x.replace(/<details(?![^>]* open)[^>]*>(<summary[\s\S]*?<\/summary>)(?:(?!<details)[\s\S])*?<\/details>/g, '$1'); } while (x !== y); return x; };
const all = [];

let A = open(); all.push(A); A.tab('today'); A.ring('activity'); let h = A.html(), B = open(); all.push(B); B.tab('today'); B.click('bsheet', 'move');
check('Movement is one page, whichever way it is opened', /What 100 takes/.test(h) && B.text() === A.text() && !/data-act="bsheet" data-id="move"/.test(h), B.text());
check('the score is the one number, with the day\'s calories and steps folded', !/kcal/.test(seen(h).split('class="parts"')[1]) && /Last 7 days/.test(h) && count(h, /<b>Active calories today<\/b>/g) === 1 && count(h, /<b>Steps today<\/b><i>/g) === 1, A.text());
check('the week, the recap and the day mode wait in one fold', !/Cardio this week|Workout recap|Day mode/.test(seen(h)) && /Cardio this week/.test(h) && /data-act="au-week"/.test(h) && /data-act="bsheet" data-id="mode"/.test(h), seen(h).slice(-900));
for (const k of ['readiness', 'sleep', 'activity']) { A.ring(k); check(k + ': one thing to try shows at most, the rest under What 100 takes', count(seen(A.html()), /<details class="pt-help"/g) <= 1, A.text()); }

A = open(s => { s.gymPlan = { on: true }; }); all.push(A); A.click('mopen', 'gym'); h = A.html();
check('the gym week is there once', !/class="gym-week"/.test(h) && count(h, /class="gym-days"/g) === 1 && !/A pace you can talk at|Weights come from/.test(A.text()), A.text());

A = open(); all.push(A); A.click('mopen', 'tonight'); h = A.html();
check('each step tonight is one line, with its reason folded', !/<i>(?!Caffeine logged after this)/.test((/<h2>Tonight.s plan<\/h2>([\s\S]*?)<details/.exec(h) || [])[1]) && /Why each step/.test(h), h.slice(-2500));
check('the reminders are folded with how many are on, and still there', /Remind me · \d on/.test(h) && !/data-act="xwind"/.test(seen(h)) && /data-act="xwind"/.test(h) && /data-act="xevcard"/.test(h), h.slice(-2500));
const on = +/Remind me · (\d)/.exec(h)[1]; A.click('xwind'); check('and the count follows a tap', +/Remind me · (\d)/.exec(A.html())[1] === on - 1, A.text());

A = open(); all.push(A); A.tab('trends');
for (const k of ['sleep', 'heart', 'move']) { A.click('vtopic', k); h = A.html();
  const top = /class="hl-big"><span class="kicker">([^<·]+)/.exec(h)[1].trim(), rows = seen(h).split('class="hl-read"').slice(1);
  check(k + ': the number on top is not listed again, and five readings show at most', rows.length <= 5 && !rows.some(r => r.split('</button>')[0].includes('<b>' + top + '</b>')), top + ' ' + rows.length);
}
A.click('mopen', 'whole') ; h = A.html(); check('Whole health has one card when its next step is about the area shown', !/wh-one/.test(h) || !/class="glass card lr-big wh-next"/.test(h), A.text());
check('no stray words anywhere', all.every(x => !x.errors.length && !/undefined|NaN|\[object/.test(x.text())), all.map(x => x.errors.join()).join());
console.log(n - bad + ' of ' + n + ' passed'); process.exit(bad ? 1 : 0);
