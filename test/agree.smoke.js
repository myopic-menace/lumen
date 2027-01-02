// Health's comparisons, held against each other. The same sleep reads differently over a week, a month and a calendar
// week, so every page that compares two stretches of time has to name both, print a change that is the difference of the
// two averages it shows, and match the averages worked out here by hand. A day opened from a chart leads back to it.
// Run: TZ=America/Denver node test/agree.smoke.js
'use strict';
const app = require('./page.fixture.js'), LS = global.LumenStore, W = '../assets/web/js/';
const SC = global.LumenScore = require(W + 'score.js'), SM = require(W + 'sample.js'), P = require(W + 'parse.js');
let n = 0, bad = 0; const check = (name, ok, more) => { n++; console.log((ok ? '  ok ' : 'FAIL ') + name); if (!ok) { bad++; if (more !== undefined) console.log(String(more).slice(0, 1500)); } };
const span = (e, k) => Array.from({ length: k }, (_, i) => SC.addDays(e, -i)), avg = l => l.reduce((a, b) => a + b, 0) / l.length;
const mins = t => { const m = /(?:(\d+)h )?(\d+) ?m/.exec(t); return m ? +(m[1] || 0) * 60 + +m[2] : null; }, num = t => +String(t).replace(/,/g, '');

// Several shifts and weekdays, so the rounding falls every way and the last calendar week isn't always the last 7 days.
[['2026-12-25', 1800, 4], ['2026-12-21', 1333, 5], ['2026-12-27', 2507, 3], ['2026-12-23', -1511, -4]].forEach(([day, less, hrv]) => {
  const S = LS.migrate({ days: {}, imports: [], sample: false, goals: { steps: 8000, cal: 400 } });
  P.ingestFile(S.days, 'sample.json', JSON.stringify(SM.make(day, 120)));
  for (let i = 0; i < 9; i++) { const r = S.days[SC.addDays(day, -i)]; if (r && r.total) { r.total -= less + i * 97; if (r.hrv) r.hrv -= hrv; } }
  Object.assign(S.days[day], { activeCal: 60, steps: 700 }); // this morning's running totals: never part of an average
  S.profile = { setupAt: '2026-08-01T08:00', wake: '06:40', bed: '22:00' }; S.hrAge = 38; S.sex = 'm'; S.units = 'us';
  const A = app(S, { clock: { now: new Date(day + 'T09:30:00').getTime() } }), D = S.days;
  const page = f => { A.tab('today'); A.tab('trends'); f(); A.flush(); return A.text(); }, open = (...c) => page(() => c.forEach(x => A.click(...x)));
  // What one measure is over a run of days, as minutes or whole numbers.
  const get = { sleep: d => D[d] && D[d].total > 0 ? D[d].total / 60 : null, hrv: d => D[d] && D[d].total > 0 && D[d].hrv > 0 ? D[d].hrv : null, steps: d => D[d] && D[d].steps || null };
  const over = (k, e, len) => Math.round(avg(span(e, len).map(get[k]).filter(v => v !== null)));
  const say = (what, page, period, now, was, gap, mine) => {
    check(day + ' ' + what + ': names what it compares', page.includes(period), page.slice(0, 900));
    const want = [mine(0), mine(1)], got = [now, was, gap];
    check(day + ' ' + what + ': the averages and the change between them are right', (now === null || now === want[0]) && (was === null || was === want[1]) && gap === Math.abs(want[0] - want[1]), 'shows ' + got + ', worked out ' + want + '\n' + page.slice(0, 900));
  };

  // A subject's page and its chart. Seven days are held against the 4 weeks before them, longer ranges against their own length.
  [7, 30, 90].forEach(len => {
    const than = len === 7 ? 'your usual' : 'the ' + len + ' days before', mine = i => i ? over('sleep', SC.addDays(day, -len), len === 7 ? 28 : len) : over('sleep', day, len), gap = Math.abs(mine(0) - mine(1));
    const t = page(() => { A.click('vtopic', 'sleep'); A.range(len); }), m = /Time asleep (\d+h \d\dm) (?:[↓↑] (\d+h \d\dm|\d+ min) vs (your usual|the \d+ days before)|About the same|Still learning)/.exec(t);
    check(day + ' Sleep, ' + len + ' days: the average is right, and so is the change it shows', m && mins(m[1]) === mine(0) && (!m[2] || mins(m[2]) === gap && m[3] === than), (m && m[0]) + ', worked out ' + mine(0) + ' and ' + gap);
    const spoke = /aria-label="(\d+h \d\dm|\d+ min) (less|more) than (your usual|the \d+ days before)"/.exec(A.html());
    check(day + ' Sleep, ' + len + ' days: the arrow is spoken as a whole sentence', !(m && m[2]) || spoke && mins(spoke[1]) === gap && spoke[2] === (mine(0) < mine(1) ? 'less' : 'more') && spoke[3] === than, spoke && spoke[0]);
    const c = page(() => { A.click('vopen', 'sleep:total'); A.range(len); }), x = /(\d+h \d\dm) average [↓↑] (\d+h \d\dm|\d+ min) vs (your usual|the \d+ days before)/.exec(c), b = /averaged (\d+h \d\dm) over/.exec(c);
    if (x && b) say('chart, ' + len + ' days', c, 'vs ' + than, mins(x[1]), mins(b[1]), mins(x[2]), mine);
    else check(day + ' chart, ' + len + ' days: names what it compares', len === 90 || /About the same as/.test(c), c.slice(0, 700));
  });
  // The rings on the first page say what Whole health says, and the Sleep page has the week's average.
  const ring = (page(() => {}), /data-id="sleep" aria-label="Sleep, ([^"]+)"/.exec(A.html())), hero = /Time asleep (\d+h \d\dm)/.exec(open(['vtopic', 'sleep']));
  check(day + ' the Sleep page shows the average of the week', hero && mins(hero[1]) === over('sleep', day, 7), hero && hero[0]);
  open(['mopen', 'whole']); const petal = /aria-label="Sleep: ([^"]+)"/.exec(A.html());
  check(day + ' the ring on the first page and the wheel agree on sleep', ring && petal && ring[1] === petal[1].toLowerCase(), (ring && ring[1]) + ' / ' + (petal && petal[1]));
  const wk = open(['vusual']), w = /You slept (.*?) (?:less|more) than usual (\d+h \d\dm) a night .*?Your usual, (\d+h \d\dm)/.exec(wk), base = (k, i) => i ? over(k, SC.addDays(day, -7), 28) : over(k, day, 7);
  if (/Your sleep is about the same as usual/.test(wk)) check(day + ' this week: names what it compares', wk.includes('7 days vs the 4 weeks before') && Math.abs(base('sleep', 0) - base('sleep', 1)) < 30, wk.slice(0, 900));
  else say('this week', wk, '7 days vs the 4 weeks before', w && mins(w[2]), w && mins(w[3]), w && mins(w[1]), i => base('sleep', i));
  const h = /HRV (\d+) ms, (\d+) ms (?:lower|higher)/.exec(wk);
  if (h) say('this week, HRV', wk, 'vs the 4 weeks before', +h[1], null, +h[2], i => base('hrv', i));
  const tg = open(['vtab', 'targets']), four = '4 weeks vs the 4 before';
  const t = /Time asleep (\d+h \d\dm) → (\d+h \d\dm) (?:↓|↑) (\d+h \d\dm|\d+ min)/.exec(tg), s = /Steps ([\d,]+) → ([\d,]+) steps/.exec(tg);
  if (t) say('four weeks', tg, four, mins(t[2]), mins(t[1]), mins(t[3]), i => over('sleep', SC.addDays(day, -28 * i), 28));
  check(day + ' four weeks: this morning’s steps are not counted as a day', s && num(s[2]) === over('steps', SC.addDays(day, -1), 28) && num(s[1]) === over('steps', SC.addDays(day, -29), 28), s && s[0] + ' ' + over('steps', SC.addDays(day, -1), 28));
  const lw = open(['vlastweek']), l = /Sleep a night (?:\d of 7 days )?(?:up|down) (\d+) min (\d+h \d\dm) before (\d+h \d\dm)/.exec(lw), sun = SC.addDays(day, -((new Date(day + 'T12:00:00Z').getUTCDay()) || 7));
  if (l) say('last week', lw, 'Monday to Sunday, compared with the week before.', mins(l[2]), mins(l[3]), +l[1], i => over('sleep', SC.addDays(sun, -7 * i), 7));
  else check(day + ' last week: names what it compares', lw.includes('Monday to Sunday, compared with the week before.'), lw.slice(0, 600));

  // Open a day from a chart, then go back.
  const past = SC.addDays(day, -3), chart = page(() => { A.click('vopen', 'sleep:total'); A.range(30); A.click('vpick', past); });
  A.click('vday', past); const opened = A.text(); A.back();
  check(day + ' a day opened from a chart leads back to that chart', opened !== chart && A.text() === chart, A.text().slice(0, 400));
  A.click('vday', past); A.tab('today'); check(day + ' after a tap on the tab bar, Back no longer goes there', A.back() === false);
  check(day + ' no errors', !A.errors.length, A.errors.join('\n'));
});
console.log(n - bad + ' of ' + n + ' passed'); process.exit(bad ? 1 : 0);
