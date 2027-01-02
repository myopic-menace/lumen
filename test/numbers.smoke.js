// The numbers, held against each other. Six made-up weeks through the real page: work days, a drill weekend, four sick
// days, a nap, a flat ring, nine days without opening Lumen, a night that arrives in two syncs. The same reading must be
// the same on Today, its sheets, All metrics, the charts, the lists and the widgets, averages are worked out again by
// hand, and a sentence about tomorrow has to fit tomorrow.
// Run: TZ=America/Denver node test/numbers.smoke.js
'use strict';
const { Ring, Phone, LS, app, iso, at, addDay, rng } = require('./life.fixture.js');
const QZ = require('../assets/web/js/quiz.js'), LD = require('../assets/web/js/longday.js'), SC = require('../assets/web/js/score.js');
let n = 0, bad = 0; const check = (name, ok, more) => { n++; console.log((ok ? '  ok ' : 'FAIL ') + name); if (!ok) { bad++; if (more !== undefined) console.log(String(more).slice(0, 1800)); } };
const START = '2026-10-05', DAYS = 43, R = rng(8), MIN = 6e4, day = i => addDay(START, i); // a Monday
const dow = d => new Date(d + 'T12:00:00Z').getUTCDay(), off = d => dow(d) === 0 || dow(d) === 6;

const plan = {};
for (let i = 0; i < DAYS; i++) plan[i] = { bed: off(day(i)) ? -10 : -75, wake: (off(day(i)) ? 480 : 400) + Math.round(R() * 8 - 4), steps: off(day(i)) ? 7000 : 5600, hr: 54, rm: 48 };
[12, 13].forEach(i => Object.assign(plan[i], { bed: -60, wake: 285, steps: 14000 }));            // drill weekend
[14, 15, 16, 17].forEach(i => Object.assign(plan[i], { wake: 500, steps: 1200, hr: 66, rm: 24, temp: 35.8, br: 17, ill: true })); // sick, Monday to Thursday
plan[20].nap = [840, 900];
[23, 24].forEach(i => { plan[i].flat = true; });
for (let i = 27; i < 36; i++) plan[i].shut = true;                                              // nine days without opening Lumen
plan[42].split = true;                                                                          // synced at 3:50 AM, then in the morning

const ring = new Ring(at(day(-1), 720)), S = [];
Object.keys(plan).forEach(i => {
  const p = plan[i], d = day(+i), b = { hr: p.hr, rm: p.rm, temp: p.temp, br: p.br };
  S.push(Object.assign({ s: at(d, p.bed), e: at(d, p.wake) }, b)); if (p.nap) S.push(Object.assign({ s: at(d, p.nap[0]), e: at(d, p.nap[1]), fall: 5 }, b));
  if (p.flat) ring.off.push([at(d, -120), at(d, 1300)]);
});
S.sort((a, b) => a.s - b.s).forEach(x => ring.sleep(x));
const walking = t => { const m = (t - at(iso(t), 0)) / MIN; return m >= 725 && m < 745 && !(plan[Math.round((at(iso(t), 720) - at(START, 720)) / 864e5)] || {}).ill; };
{ let i = 0; // Up for a drill day at 4:45: getting ready is moving about, which is how Lumen tells an early start from a look at 3 AM.
  const ready = t => [12, 13].some(k => t >= at(day(k), plan[k].wake) && t < at(day(k), plan[k].wake + 25));
  ring.minutes(at(day(-1), 720), at(day(DAYS), 0), t => { while (i < S.length && t >= S[i].e) i++; return i < S.length && t >= S[i].s ? .9 : walking(t) ? 4.4 : ready(t) ? 1.9 : R() < .04 ? 2.4 : 1.2; }); }
for (let t = at(day(-1), 720); t < at(day(DAYS), 0); t += 216e5) ring.clock(t);

// The first number a pattern finds, thousands separators taken out. '6h 50m' comes back as minutes.
const num = (t, re) => { const m = re.exec(t); if (!m) return null; if (m[2] !== undefined) return +m[1] * 60 + +m[2]; return +String(m[1]).replace(/,/g, ''); };
const avg = l => l.length ? l.reduce((a, b) => a + b, 0) / l.length : null;

(async () => {
  const s = LS.migrate({ days: {}, imports: [], sample: false, goals: { steps: 6500, cal: 400 } }); s.units = 'us'; s.hrAge = 38; s.sex = 'm';
  s.profile = { setupAt: '2026-10-04T08:00', wake: '06:40', bed: '22:45', remind: {} }; s.hcBackfill = { at: 'x', history: true, days: 0 };
  const clock = { now: at(START, 440) }, P = new Phone(s, clock, ring, (d, now) => { const p = plan[Math.round((at(d, 720) - at(START, 720)) / 864e5)]; return p && Math.round(p.steps * Math.max(0, Math.min(1, (now - at(d, 420)) / (14 * 60 * MIN)))) || null; });
  await P.settle();
  const page = f => { f(P.A); P.A.flush(); return P.A.text(); }, odd = [], nights = {}, wake = {}, asked = {};

  /* One moment, every place that shows the reading. */
  function agree(label) {
    const d = iso(clock.now), r = P.st().days[d] || {}, off = [], say = (what, l) => { const v = l.filter(x => x[1] !== null); if (v.some(x => x[1] !== v[0][1])) off.push(what + ': ' + v.map(x => x.join(' ')).join(', ')); return v.length; };
    const today = page(A => A.tab('today')), sh = k => page(A => { A.tab('today'); A.ring(k); }), rd = sh('readiness').slice(today.length - 20), sl = sh('sleep').slice(today.length - 20), mv = sh('activity').slice(today.length - 20);
    const move = page(A => { A.tab('today'); A.ring('activity'); A.click('bsheet', 'move'); }).slice(today.length - 20), all = page(A => { A.tab('today'); A.click('mopen', 'all'); });
    const chart = k => page(A => { A.tab('today'); A.click('vopen', k); A.range(7); }), last = (k, re) => num((/Each (?:night|day) .*/.exec(chart(k)) || [''])[0], re), w = P.widget, cell = l => { const c = w.health.cells.filter(x => x.l === l)[0]; return c ? c.v : ''; }, sc = l => { const c = w.scores.cells.filter(x => x.l === l)[0]; return c && c.v !== '–' ? +c.v : null; };
    const here = w.health.day === d && /^Last night/.test(w.health.asof), D = MONS[+d.slice(5, 7) - 1] + ' ' + +d.slice(8), at0 = '(?:' + D + ')(?: [a-z ]+)? ';
    let seen = 0;
    seen += say('time asleep', [['saved', r.total > 0 ? Math.round(r.total / 60) : null], ['Today', num(today, /Sleep \d+ (?:About )?(\d+)h (\d\d)m asleep/)], ['Sleep sheet', num(sl, /Total sleep (\d+)h (\d\d)m/)], ['All metrics', num(all, /Time asleep (\d+)h (\d\d)m/)], ['chart', last('sleep:total', new RegExp(at0 + '(\\d+)h (\\d\\d)m'))], ['widget', here ? num(cell('Sleep'), /(\d+)h (\d\d)m/) : null]]);
    seen += say('HRV', [['saved', r.hrv > 0 && r.total > 0 ? Math.round(r.hrv) : null], ['Today', r.total > 0 ? num(today, /HRV (\d+) ms/) : null], ['Readiness sheet', num(rd, /HRV last night (\d+) ms/)], ['chart', last('recovery:hrv', new RegExp(at0 + '(\\d+) ms'))], ['widget', here ? num(cell('HRV'), /(\d+)/) : null]]);
    seen += say('readiness', [['All metrics', r.total > 0 ? num(all, /Readiness (\d+)/) : null], ['chart', last('recovery:readiness', new RegExp(at0 + '(\\d+)'))], ['widget', r.total > 0 ? sc('Readiness') : null]]);
    seen += say('sleep score', [['Today', r.total > 0 ? num(today, /Sleep (\d+) (?:About )?\d+h/) : null], ['All metrics', r.total > 0 ? num(all, /Sleep score (\d+)/) : null], ['chart', last('sleep:sleep', new RegExp(at0 + '(\\d+)'))], ['widget', r.total > 0 ? sc('Sleep') : null]]);
    seen += say('steps', [['saved', r.steps || null], ['Movement', num(move, /([\d,]+) steps/)], ['its row', num(move, /Steps ([\d,]+) of/)], ['All metrics', num(all, /Steps ([\d,]+) /)], ['widget', num(((w.activity.rows || []).filter(x => x.l === 'Steps')[0] || { v: '' }).v, /^([\d,]+) of/)]]);
    seen += say('steps target', [['Movement', num(move, /Steps [\d,]+ of ([\d,]+)/)], ['widget', num(((w.activity.rows || []).filter(x => x.l === 'Steps')[0] || { v: '' }).v, /of ([\d,]+)/)]]);
    seen += say('active calories', [['Today', num(today, /([\d,]+) \/ \d+ kcal/)], ['Movement', num(move, /([\d,]+) \/ \d+ kcal today/)], ['its row', num(move, /Active calories ([\d,]+) of/)], ['widget', num(((w.activity.rows || []).filter(x => x.l === 'Active')[0] || { v: '' }).v, /^([\d,]+) of/)]]);
    seen += say('movement score', [['Movement', num(move, /Movement score · last 7 days (\d+)/)], ['widget', w.activity.score === '–' ? null : +w.activity.score], ['scores widget', sc('Movement')]]);
    if (off.length || P.A.errors.length) odd.push(label + ' ' + d + '\n   ' + off.concat(P.A.errors).join('\n   '));
    return seen;
  }
  const MONS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  let seen = 0;
  for (let i = 0; i < DAYS; i++) {
    const p = plan[i], d = day(i); if (p.shut) continue;
    if (p.split) { await P.at(at(d, 230), true); }
    await P.at(at(d, p.wake + 25), true); P.A.flush();
    wake[i] = P.widget; asked[i] = num(((P.widget.activity.rows || []).filter(x => x.l === 'Steps')[0] || { v: '' }).v, /of ([\d,]+)/);
    if (P.has('qstart', 'morning')) P.click('naskip', 'qstart:morning');
    if (i >= 7 && (i % 6 === 0 || p.split || p.flat || p.nap || i === 36)) seen += agree('morning');
    await P.at(at(d, 1290), false);
    if (i >= 7 && (i % 6 === 0 || p.nap || i === 36 || i === DAYS - 1)) seen += agree('evening');
    nights[i] = (P.rem || []).filter(r => /wind down/.test(r.title) && r.at > at(d, 0)).sort((a, b) => a.at - b.at);
  }
  check('every place that shows a reading shows the same one (' + seen + ' compared)', !odd.length && seen > 250, seen + '\n' + odd.join('\n'));

  const D = P.st().days, last = day(DAYS - 1);
  const gone = Object.keys(plan).filter(i => plan[i].shut).map(i => day(+i));
  check('after nine days away the steps of every one of them come in', gone.every(d => D[d] && D[d].steps === plan[Math.round((at(d, 720) - at(START, 720)) / 864e5)].steps), gone.map(d => d + ' ' + (D[d] || {}).steps).join('\n'));
  const walks = d => P.st().log.filter(e => !e.del && e.type === 'cardio' && e.at.slice(0, 10) === d).length;
  check('and so do the walks the ring saw', gone.every(d => walks(d) === 1), gone.map(d => d + ' ' + walks(d)).join('\n'));
  const lengths = Object.keys(plan).filter(i => { const p = plan[i], r = D[day(+i)] || {}, t = (at(day(+i), p.wake) - at(day(+i), p.bed)) / MIN - 12; return p.flat ? r.total : !(Math.abs(r.total / 60 - t) <= 25); }).map(i => day(+i) + ' ' + ((D[day(+i)] || {}).total / 60) + ' for ' + (plan[i].wake - plan[i].bed));
  check('every night is saved as long as it was, one read in two syncs included', !lengths.length, lengths.join('\n'));

  /* Averages, worked out again from the saved days. */
  const wrong = [], span = (e, k) => Array.from({ length: k }, (_, i) => addDay(e, -i));
  [7, 30].forEach(k => {
    [['sleep:total', last, d => D[d].total > 0 && !D[d].sleepEstimated ? /* time in bed alone is not time asleep */ D[d].total / 60 : null, /Average (\d+)h (\d\d)m over/, 1], ['recovery:hrv', last, d => D[d].total > 0 ? D[d].hrv : null, /Average (\d+) ms over/, .6],
      ['activity:steps', addDay(last, -1), d => D[d].steps || null, /Average ([\d,]+) steps over/, .6]].forEach(([key, end, get, re, by]) => {
      const t = page(A => { A.tab('today'); A.click('vopen', key); A.click('vrange', String(k)); }), mine = avg(span(end, k).map(d => D[d] ? get(d) : null).filter(v => v !== null && v !== undefined)), got = num(t, re);
      if (got === null || Math.abs(got - mine) > by) wrong.push(key + ' ' + k + ' days: shows ' + got + ', worked out ' + mine);
    });
  });
  check('averages over 7 and 30 days are the averages of the saved days', !wrong.length, wrong.join('\n'));

  /* Words about tomorrow. */
  const promise = [], eff = 0.94, // the reminder names the sleep, so the morning it counts to is the bedtime plus that sleep
    hm2 = t => { const m = /by (\d+):(\d\d) (AM|PM) for about (\d+)h (\d\d)m/.exec(t); return m ? ((m[1] % 12 * 60 + +m[2] + (m[3] === 'PM' ? 720 : 1440) + (+m[4] * 60 + +m[5]) / eff) % 1440) : null; };
  Object.keys(nights).forEach(i => { if (+i < 14) return; nights[i].slice(0, 7).forEach(r => { const e = iso(r.at), w = hm2(r.text), t = off(addDay(e, 1)) ? 480 : 400; if (t === 480 && +i < 20) return; if (w === null || Math.abs(w - t) > 45) promise.push('on ' + day(+i) + ' for the evening of ' + e + ': ' + r.text); }); });
  check('the wind-down reminder counts to the morning that follows it, sick week and drill weekend included', !promise.length, promise.slice(0, 8).join('\n'));
  check('being sick never raises the step target', [15, 16, 17].every(i => asked[i] <= asked[14]), [13, 14, 15, 16, 17, 18].map(i => day(i) + ' ' + asked[i]).join('\n'));
  const late = Object.keys(wake).filter(i => +i && !plan[i].flat).filter(i => { const m = /synced (\d+):(\d\d) (AM|PM)/.exec(wake[i].health.asof); return !m || m[3] !== 'AM' || Math.abs(+m[1] * 60 + +m[2] - plan[i].wake - 25) > 3; }).map(i => day(+i) + ' ' + wake[i].health.asof);
  check('right after the morning sync the widget gives that sync’s time', !late.length, late.slice(0, 6).join('\n'));

  /* The rules on their own. */
  const nightsOf = (from, k, w) => { const o = {}; for (let i = 0; i < k; i++) { const d = addDay(from, i); o[d] = { bedStart: addDay(d, -1) + 'T22:45:00-07:00', bedEnd: d + 'T' + w(d) + ':00-07:00', total: 7.2 * 3600, efficiency: 94 }; } return o; };
  const PS = { days: nightsOf('2026-10-19', 21, d => off(d) ? '08:30' : '06:40'), profile: { setupAt: '2026-10-01T08:00', wake: '06:40', bed: '22:45' } };
  check('a Sunday evening leads to a workday, a Friday evening to a weekend', QZ.windDown(PS, '2026-11-08').wake === 400 && QZ.windDown(PS, '2026-11-06').wake === 510, QZ.windDown(PS, '2026-11-08').wake + ' ' + QZ.windDown(PS, '2026-11-06').wake);
  PS.bedPlan = { day: '2026-11-08', target: 1410 };
  const wt = QZ.windText(QZ.windDown(PS, '2026-11-08'));
  check('a bedtime too late for the sleep goal says how far under and what would meet it', /^Bed by 11:30 PM for about 6h 44m of sleep, 28 min short of your need\. 11:00 PM would meet it\.$/.test(wt), wt);
  check('steps: a sick day is never asked to make up for the others', LD.stepsToday(6000, 8000, 2, 2, true) === 6000 && LD.stepsToday(6000, 8000, 2, 2) === 6800);
  const wk = k => { const o = {}; for (let i = 0; i < k; i++) o[addDay('2026-11-10', -i)] = { steps: 8000, activeCal: 300 }; return o; }, G = days => ({ train: d => days[d] ? { mod: 30, vig: 0, str: 0 } : null }), full = wk(8), four = wk(5);
  const a = SC.activityLive(full, '2026-11-10', G(full), .5), b = SC.activityLive(four, '2026-11-10', G(four), .5);
  check('movement: days before the first reading are unknown, not idle, and it says so', Math.abs(a.score - b.score) <= 6 && /early estimate/.test(b.notes.join(' ')) && !/early estimate/.test(a.notes.join(' ')), JSON.stringify([a.score, b.score, b.notes]));

  console.log(n - bad + ' of ' + n + ' passed'); process.exit(bad ? 1 : 0);
})();
