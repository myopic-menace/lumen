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
check('each step tonight is one line, with its reason folded', !/<i>(?!Caffeine logged after this|About \d+ mg still active at bedtime)/.test((/Tonight.s plan<\/h2>([\s\S]*?)<details/.exec(h) || [])[1]) && /Why each step/.test(h), h.slice(-2500));
check('the reminders are folded with how many are on, and still there', /<b>Reminders<\/b><i>\d on/.test(h) && !/data-act="xwind"/.test(seen(h)) && /data-act="xwind"/.test(h) && /data-act="xevcard"/.test(h), h.slice(-2500));
const on = +/<b>Reminders<\/b><i>(\d)/.exec(h)[1]; A.click('xwind'); check('and the count follows a tap', +/<b>Reminders<\/b><i>(\d)/.exec(A.html())[1] === on - 1, A.text());

A = open(); all.push(A); A.tab('trends');
for (const k of ['sleep', 'heart', 'move']) { A.click('vtopic', k); h = A.html();
  const top = /class="hl-big"><span class="kicker">([^<·]+)/.exec(h)[1].trim(), rows = seen(h).split('class="hl-read"').slice(1);
  check(k + ': the number on top is not listed again, and five readings show at most', rows.length <= 5 && !rows.some(r => r.split('</button>')[0].includes('<b>' + top + '</b>')), top + ' ' + rows.length);
}
A.click('mopen', 'whole') ; h = A.html(); check('Whole health has one card when its next step is about the area shown', !/wh-one/.test(h) || !/class="glass card lr-big wh-next"/.test(h), A.text());
/* The nine quieter screens (Jan 2027): what left a screen is still there, one press away. */
const has = (x, list) => list.filter(k => !new RegExp('data-act="' + k.split(':')[0] + '"' + (k.includes(':') ? ' data-id="' + k.split(':')[1] + '"' : '')).test(x));
A = open(); all.push(A); A.tab('trends');
for (const k of ['sleep', 'heart', 'move', 'fit', 'food', 'body']) { A.click('vtopic', k); h = A.html(); const s = seen(h);
  check(k + ': readings, rating and the rest are on folded lines', !/class="hl-read"/.test(s) && (k === 'heart' || /class="hl-ways/.test(s)) && /data-act="vaffects"/.test(h) && (k === 'heart' || /data-act="mwhopen"/.test(h)) && /class="glass card ql/.test(h), s.slice(-900)); }

A = open(s => { s.items = s.items || {}; s.items.supplement = [{ id: 'sa', name: 'Creatine', dose: 5, unit: 'g', tod: 'morning' }, { id: 'sb', name: 'Metformin', dose: 500, unit: 'mg', tod: 'morning', med: true }]; }); all.push(A);
A.tab('log'); A.click('fopen', 'supp'); h = A.html();
check('supplements: one box each, and nothing to do is lost', count(h, /role="checkbox"/g) === 2 && !has(h, ['fsuppall:morning', 'fsupp:sa\\|morning', 'fsuppskip:sa\\|morning', 'fpedit:sa', 'fpnew', 'fsuppedit', 'ladd:supplement', 'fwhen']).length && /medication/.test(h) && !/medication|>Skip</.test(seen(h)), has(h, ['fsuppall:morning', 'fsupp:sa\\|morning', 'fsuppskip:sa\\|morning', 'fpedit:sa', 'fpnew', 'fsuppedit', 'ladd:supplement', 'fwhen']).join() + seen(h));
A.click('fwhen'); check('and the time it counts for opens from the header', !has(A.html(), ['fwhenok', 'fwhennow']).length && /id="wh-|type="time"/.test(A.html()), A.html());
const took = () => A.st().log.filter(e => e.type === 'supplement' && !e.del).length, was = took(); A.click('fwhen'); A.click('fsupp', 'sa|morning'); check('one press takes one', took() === was + 1 && /aria-checked="true"/.test(A.html()), A.html());
A.click('fsuppedit'); check('managing the list can also bring one in from a file', !has(A.html(), ['figpick', 'fpedit:sa', 'fsuppedit']).length, A.html());

A = open(s => { s.gymPlan = { on: true }; }); all.push(A); A.tab('log'); A.click('lldo', 'lift'); h = A.html();
check('lifting: at most one Start in sight, every other way to begin still there', count(seen(h), />Start</g) <= 1 && !has(h, ['mopen:gym', 'fsprog:push', 'fsprog:pull', 'fsprog:legs', 'fsprog:full', 'fsequip:bodyweight', 'fsadd', 'fsgo', 'ladd:strength']).length, has(h, ['mopen:gym', 'fsprog:push', 'fsprog:full', 'fsequip:bodyweight', 'fsadd', 'fsgo', 'ladd:strength']).join() + seen(h));
A.click('fsprog', 'push'); h = A.html(); check('the workout shows the exercise you are on; the others and the extras wait', !/data-act="fsjump"|data-act="fsmode"|data-act="fwhide"/.test(seen(h)) && !has(h, ['fsjump:1', 'fsnext', 'fsaddopen', 'fsmode', 'fwhide', 'fwend', 'fsdone']).length, seen(h));

A = open(); all.push(A); A.tab('today'); A.click('settings'); A.click('xset', 'alerts'); h = A.html();
check('reminders: switches first, every explanation and time behind a press', count(h, /role="switch"/g) >= 5 && !/One nudge|Bluetooth|xalbundle/.test(seen(h)) && /One nudge/.test(h) && /data-act="xalbundle"/.test(h), seen(h));
A.click('xalmove'); check('a switch still switches, and its hours come with it', /class="tgl on"[^>]*data-act="xalmove"/.test(A.html()) && !has(A.html(), ['xalafter', 'xalhours']).length, A.html());
A.click('setback'); A.click('xset', 'you'); h = A.html(); check('goals: the targets in sight, the rest folded', /id="goal-sleep"/.test(seen(h)) && !/id="goal-protein"/.test(seen(h)) && /id="goal-protein"/.test(h) && !has(h, ['plan-save', 'units', 'xcycle', 'xglp', 'qstart:setup', 'xalt', 'xhrmax']).length, seen(h));

/* Sixteen more (Everett's picks, Jan 2 2027; docs/TRENDS.md): what is in sight, and that the rest is still one press away. */
A = open(); all.push(A); A.tab('trends'); A.click('vtopic', 'heart'); A.click('vopen', 'recovery:hrv'); h = A.html();
check('a number\'s history: the chart, then lines; its key, ends and each night are folded', !/class="cfoot"|class="trow day|class="ex-stats"|data-act="vmeasure"/.test(seen(h)) && /class="cfoot/.test(h) && /class="ex-stats"/.test(h) && /data-fold="hist:each"/.test(h) && !has(h, ['vpick', 'vaffects:hrv', 'vcmp', 'vmeasure', 'vstar:hrv']).length, seen(h));
A.click('vcmp'); h = A.html(); check('compare: at most four lines, and every number under All numbers', count(seen(h), /data-act="vcmpset" data-id="\w+"/g) === 4 && count(h, /data-act="vcmpset" data-id="\w+"/g) > 12, seen(h));
A.click('vcmpset', 'total'); check('the picked one is drawn, said in sight, and can be taken off', /ovkey/.test(seen(A.html())) && /With Time asleep/.test(seen(A.html())) && (A.click('vcmp'), !has(A.html(), ['vcmpset:none']).length), A.html());
A = open(); all.push(A); A.tab('trends'); A.click('vtab', 'help'); h = A.html();
check('what would help: a line each with what it adds, its reminder and points under it', /class="qf" data-fold="point:/.test(h) && !/data-act="vhelprem"|data-act="vpts"|not proof/.test(seen(h)) && /<em class="up">\+\d+/.test(seen(h)) && !has(h, ['vpts']).length && /not proof/.test(h), seen(h));
A.click('mopen', 'strain'); h = A.html(); check('long-term stress: numbers at their usual wait under one line', !/as usual<\/i><\/div>/.test(seen(h)), seen(h));
A = open(); all.push(A); A.click('mopen', 'coach'); h = A.html();
check('sleep coach: the wake time, one button, and the six weeks', /id="sc-anchor"/.test(seen(h)) && !has(seen(h), ['mscsave', 'mopen:cbti']).length && !/CBT-I/.test(seen(h)) && /CBT-I/.test(h), seen(h));
A = open(s => { s.wakeAnchor = 405; }); all.push(A); A.click('mopen', 'coach'); h = A.html(); check('once set, two weeks and regularity are lines, and it can be stopped', /data-fold="sc:weeks"/.test(h) && /data-fold="sc:regular"/.test(h) && !has(h, ['mscclear', 'mscsave']).length, h);
A = open(); all.push(A); A.click('au-discover'); h = A.html(); check('discoveries: a line per tag, the explanation behind the i', !/Small differences/.test(seen(h)) && /Small differences/.test(h) && !has(h, ['au-tags', 'au-metric', 'au-period']).length && !/class="bar/.test(seen(h)), seen(h));
A = open(); all.push(A); A.click('au-week'); h = A.html(); check('workout recap: the week; zones and eight weeks folded', /class="au-bars"/.test(seen(h)) && !/class="au-map"|class="zbar"/.test(seen(h)) && /class="au-map"/.test(h) && /data-fold="recap:zones"/.test(h), seen(h));
A = open(); all.push(A); A.tab('trends'); A.click('vmoves'); h = A.html(); check('more patterns: five lines', ['ranges', 'later', 'best', 'short', 'all'].every(k => count(h, new RegExp('data-fold="more:' + k + '"', 'g')) === 1) && !has(h, ['vpout']).length, h.slice(-2000));
A = open(); all.push(A); A.click('mopen', 'whole'); A.click('mwhopen', 'move'); h = A.html(); check('a rating: readings and what raises it, how it is rated behind the i', !/decides\./.test(seen(h)) && /decides\./.test(h) && /data-fold="raise:move"/.test(h) && !has(seen(h), ['mopen:roadmap']).length, seen(h));
A = open(); all.push(A); A.tab('trends'); A.click('bsheet', 'more'); A.click('vtopic', 'priv'); h = A.html(); check('care: the newest of each, the rest folded', !/data-range|class="hl-read"/.test(h) && /data-fold="care:rate"/.test(h) && !has(h, ['mwhopen:gut', 'mwhopen:teeth']).length, seen(h));
A = open(); all.push(A); A.tab('today'); A.click('mopen', 'tonight'); A.click('bquick', 'breathe'); h = A.html(); check('breathing: a play button each, minutes on one line', count(seen(h), /data-act="qbgo" data-id="/g) === 4 && !/data-act="qbmin"/.test(seen(h)) && !has(h, ['qbmin:10', 'qbclose']).length, seen(h));
A.click('qbgo', 'box'); check('and one press starts that one', /Box breathing/.test(A.html()) && /id="bcirc"/.test(A.html()), A.html()); A.click('qbstop');
A = open(s => { s.cycle = { on: true, asked: true }; s.glp = { on: true, name: 'Example', dose: '5 mg', every: 7 }; s.log.push({ id: 'cy1', type: 'cycle', flow: 'medium', day: '2026-12-15', at: '2026-12-15T12:00' }, { id: 'gl1', type: 'glp', dose: '5 mg', site: 'thighR', day: '2026-12-18', at: '2026-12-18T09:00' }); }); all.push(A); A.click('flow', 'cycle'); h = A.html();
check('cycle: the day, two buttons and lines; not birth control stays in sight', /class="cy-day"/.test(h) && /not birth control/.test(seen(h)) && !has(seen(h), ['fypage:period', 'fypage:sym', 'fypage:cal', 'fypage:temp', 'fyhist:0', 'fglpopen:cycle']).length, seen(h));
A.click('fglpopen', 'cycle'); h = A.html(); check('medicine: the next dose and Log dose; feelings and past doses folded', /5 mg/.test(seen(h)) && /Ask your prescriber/.test(seen(h)) && !/data-act="fgsym"|data-act="fgedit"/.test(seen(h)) && !has(h, ['fgdose', 'fgsetup', 'fgsym:Nausea', 'fgedit:gl1']).length, seen(h));
A = open(s => { delete s.longPlan; }); all.push(A); A.click('mopen', 'roadmap'); A.click('mroadmore'); const stp = (/data-act="mroadstep" data-id="(\w+)"/.exec(A.html()) || [])[1]; A.click('mroadstep', stp); h = A.html();
check('a roadmap step: the goal and the week; why, a rough day and more are folded', !!stp && ['why', 'rough', 'more'].every(k => h.includes('data-fold="step:' + k + '"')) && !/It changes every week|It still counts|target="_blank"/.test(seen(h)) && /It changes every week/.test(h) && !/lr-hint/.test(h), seen(h));

// A subject with nothing in it yet: one line and one button, said once; Sleep and Heart say what they wait for.
A = app({ days: {}, imports: [], log: [], goals: { steps: 8000, cal: 400 } }, { native: true, clock: { now: at(21, 18) } }); all.push(A); A.tab('trends'); A.click('vtopic', 'labs'); h = A.html();
check('Labs with no results: one Add results in all, and nothing stands as a warning', count(h, />Add results</g) === 1 && count(h, /No results yet/g) === 1, A.text());
for (const k of ['sleep', 'heart']) { A.tab('today'); A.tab('trends'); A.click('vtopic', k); h = A.html(); check(k + ' before the first night says so, with the way to set up the ring', count(h, /No nights yet/g) === 1 && !has(h, ['xset:ring']).length, A.text()); }

check('no stray words anywhere', all.every(x => !x.errors.length && !/undefined|NaN|\[object/.test(x.text())), all.map(x => x.errors.join()).join());
console.log(n - bad + ' of ' + n + ' passed'); process.exit(bad ? 1 : 0);
