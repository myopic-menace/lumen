/* The Clear Console (0.28): Today, Roadmap and Trends through the real app.js over a fake DOM, with a clock the test
   controls. Covers what the screens must never get wrong: missing and stale readings, no network, midnight, a state
   saved by the version before, and backup and restore. Synthetic data only (the sample generator and made-up entries). */
'use strict';
var fs = require('fs'), path = require('path'), vm = require('vm');
var SC = require('../assets/web/js/score.js'), LS = require('../assets/web/js/store.js');
global.LumenStore = LS;
var HB = require('../assets/web/js/habits.js'), P = require('../assets/web/js/parse.js'), SM = require('../assets/web/js/sample.js');
var web = path.join(__dirname, '..', 'assets', 'web'), FILES = require('./scripts.js');

function el(id) {
  return { id: id, innerHTML: '', textContent: '', value: '', style: { setProperty: function () {} }, scrollTop: 0, offsetWidth: 1,
    classList: { add: function () {}, remove: function () {}, toggle: function () {} }, handlers: {},
    addEventListener: function (t, f) { this.handlers[t] = f; }, getAttribute: function () { return null; }, click: function () {}, focus: function () {} };
}
function btn(attrs) { return { closest: function () { return this; }, hasAttribute: function (a) { return a in attrs; }, getAttribute: function (a) { return attrs[a]; } }; }
// A Date the test sets. new Date() and Date.now() read the clock; every other use is the real thing.
function fakeDate(clock) {
  var Real = Date;
  function Fake(a, b, c, d, e, f, g) {
    var k = arguments.length;
    return k === 0 ? new Real(clock.now) : k === 1 ? new Real(a) : new Real(a, b, c === undefined ? 1 : c, d || 0, e || 0, f || 0, g || 0);
  }
  Fake.now = function () { return clock.now; }; Fake.parse = Real.parse; Fake.UTC = Real.UTC; Fake.prototype = Real.prototype;
  return Fake;
}
/* One running copy of the app. o.native: run behind the phone bridge (else as a plain page with localStorage);
   o.ring: what the ring reports; o.hc: Health Connect is there; o.clock: { now }. */
function app(state, o) {
  o = o || {};
  var clock = o.clock || { now: Date.now() };
  var A = { els: {}, state: state ? JSON.stringify(state) : '', timers: [], errors: [], clock: clock, store: {} };
  ['view', 'tabs', 'toast', 'filein', 'app', 'tlist'].forEach(function (id) { A.els[id] = el(id); });
  A.els.view.querySelectorAll = function () { return []; };
  var doc = { getElementById: function (id) { return A.els[id] || null; }, querySelectorAll: function () { return []; }, documentElement: el('html'), createElement: function () { return el('x'); },
    addEventListener: function () {}, visibilityState: 'visible' };
  var bridge = { call: function (tok, m, json) {
    var a = JSON.parse(json);
    switch (m) {
      case 'getState': return JSON.stringify({ state: A.state });
      case 'saveState': A.state = a.state; return '{"ok":true}';
      case 'ringStatus': return JSON.stringify(Object.assign({ paired: false, pendingPair: false, keySaved: false, busy: false }, o.ring || {}));
      case 'githubGet': return JSON.stringify({ net: false, owner: '', repo: '', branch: 'main', dir: 'lumen', hasToken: false, folder: '' });
      case 'hcStatus': return JSON.stringify({ available: !!o.hc, granted: o.hc ? ['READ_STEPS'] : [] });
      case 'hcRead': A.readId = a.cb; return '{"pending":true}';
      case 'foodGet': return JSON.stringify({ net: false });
      case 'takeActions': return JSON.stringify({ items: [] });
      case 'setWidget': A.widget = a.data; return '{"ok":true}';
      case 'saveBackup': A.backup = a.text; A.backupCb = a.cb; return '{"pending":true}';
      case 'openBackup': A.openCb = a.cb; return '{"pending":true}';
      default: return null;
    }
  }, saveState: function (tok, s) { A.state = s; return '{"ok":true}'; } };
  var ctx = { window: null, document: doc, requestAnimationFrame: function (f) { A.timers.push(f); }, setTimeout: function (f, ms) { if (!(ms >= 6000)) A.timers.push(f); return 1; }, clearTimeout: function () {},
    setInterval: function () { return 1; }, clearInterval: function () {}, console: console, Promise: Promise, JSON: JSON, Math: Math, Date: fakeDate(clock), confirm: function () { return true; }, Blob: function () {},
    URL: { createObjectURL: function () { return ''; } } };
  // No network at all: there is no fetch to call, and anything that tried would throw.
  if (o.native) ctx.LumenNative = bridge;
  else ctx.localStorage = { getItem: function (k) { return k === 'lumen.state' ? A.state || null : A.store[k] || null; }, setItem: function (k, v) { if (k === 'lumen.state') A.state = String(v); else A.store[k] = String(v); }, removeItem: function () {} };
  ctx.window = ctx; ctx.addEventListener = function (t, f) { if (t === 'error') A.onerror = f; };
  vm.createContext(ctx);
  FILES.forEach(function (f) { vm.runInContext(fs.readFileSync(path.join(web, 'js', f), 'utf8'), ctx, { filename: f }); });
  A.ctx = ctx;
  A.flush = function () { for (var i = 0; i < 20 && A.timers.length; i++) A.timers.splice(0).forEach(function (f) { f(); }); };
  A.click = function (act, id) { var a = { 'data-act': act }; if (id !== undefined) a['data-id'] = String(id); A.els.view.handlers.click({ target: btn(a) }); A.flush(); };
  A.ring = function (k) { A.els.view.handlers.click({ target: btn({ 'data-ring': k }) }); A.flush(); };
  A.range = function (k) { A.els.view.handlers.click({ target: btn({ 'data-range': String(k) }) }); A.flush(); };
  A.tab = function (t) { A.els.tabs.handlers.click({ target: btn({ 'data-tab': t }) }); A.flush(); };
  A.type = function (id, v) { A.els.view.handlers.input({ target: { id: id, value: v } }); A.flush(); };
  A.back = function () { var r = ctx.Lumen.back(); A.flush(); return r; };
  A.html = function () { return A.els.view.innerHTML; };
  A.text = function () { return A.html().replace(/<svg.*?<\/svg>/g, '').replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' '); };
  A.st = function () { return JSON.parse(A.state); };
  A.cb = async function (id, o2) { ctx.__lumenCb(id, o2); await new Promise(function (r) { setImmediate(r); }); A.flush(); };
  if (o.native) ctx.__lumenBoot('T');
  A.flush();
  return A;
}
var n = 0;
function check(name, cond, A) { n++; if (!cond) { console.error('FAIL ' + name); if (A && process.env.DBG) console.error('     ' + A.text().slice(0, +process.env.DBG)); process.exit(1); } else if (process.env.V) console.log('  ok ' + name); }
function clean(A) { return !/undefined|NaN|\[object/.test(A.text()); }
function count(A, re) { return (A.html().match(re) || []).length; }
function pad(x) { return (x < 10 ? '0' : '') + x; }

// A fixed Sunday late morning, so nothing here depends on when the test runs.
var DAY = '2026-12-13', NOON = new Date(2026, 11, 13, 10, 42).getTime();
function ago(k) { return HB.addDays(DAY, -k); }
function fresh() { return LS.migrate({ days: {}, imports: [], sample: false, goals: { steps: 8000, cal: 400 } }); }
// Made-up nights from the sample generator, as the person's own data (not sample mode), ending on `end`.
function nights(S, end, len) { P.ingestFile(S.days, 'sample.json', JSON.stringify(SM.make(end, len))); return S; }
{
  const s=nights(fresh(),DAY,40);
  LS.add(s,'cardio',{activity:'Treadmill',min:22,km:2},{at:DAY+'T13:00'});
  LS.add(s,'cardio',{activity:'StairMaster',min:12},{at:'2026-12-04T13:00'});
  LS.add(s,'cardio',{activity:'StairMaster',min:10},{at:'2026-11-27T13:00'});
  LS.setTagRule(s,'Bath','occasional','2026-11-20');
  for(let i=1;i<=7;i++) {
    const d='2026-12-0'+i;
    LS.setDayTag(s,'Bath','yes',d,d+'T19:00');
  }
  const a=app(s,{clock:{now:NOON}});
  a.click('au-edit'); a.click('au-add','steps'); a.click('au-up',2); a.click('au-hour',21);
  check('Today saves custom order and night hour',a.st().homePins.join()==='total,steps,hrv' && a.st().nightHour===21,a);
  a.back(); a.click('au-time');
  check('timeline includes recorded activities without inferred tags',/Treadmill/.test(a.text()) && !/Bath/.test(a.text()),a);
  a.click('au-prev'); a.click('au-next'); a.back(); a.click('bsheet','move');
  check('movement shows logged workouts',/Treadmill/.test(a.text()) && /Workout recap/.test(a.text()),a);
  a.click('au-week');
  check('recap uses the last complete week',/12 min/.test(a.text()) && /Personal best/.test(a.text()) && clean(a),a);
  a.click('au-older'); check('prior week excludes later records',!/Personal best/.test(a.text()),a);
  a.tab('trends'); a.click('au-discover');
  check('Discoveries distinguishes defaults and explicit logs',/Happened · 7 nights/.test(a.text()) && /16 from tag defaults/.test(a.text()) && clean(a),a);
  a.click('au-metric','hrv'); a.click('au-period',30);
  check('tag comparisons never change log entries',a.st().log.length===s.log.length && clean(a),a);
  a.click('au-tags'); check('manage tags opens tag editor',/Add tags.*Occasional/.test(a.text()),a);
}
// The usual fixture: 70 nights up to today, a few of them missing, steps so far today, and a roadmap in week 3.
function usual() {
  var S = nights(fresh(), DAY, 70);
  [5, 6, 17, 29, 41].forEach(function (k) { delete S.days[ago(k)]; });
  S.days[DAY].steps = 5420; S.days[DAY].activeCal = 260; S.stepsAt = S.calAt = DAY + 'T10:40';
  S.roadmap = { on: true, start: ago(16), base: { sleep: 6.9, reg: 45, rhr: 58, hrv: 42, steps: 6000 }, nights: 54 };
  return S;
}

// Monday's mode must not be projected onto Tuesday through Sunday.
{
  const s = fresh(), mon = ago(6);
  s.days[mon] = { activeCal: 70, steps: 100 };
  s.gear = { day: mon, mode: 'push' };
  const entry = LS.add(s, 'metric', { name: 'Example', unit: 'mg', value: 82 }, { at: mon + 'T08:00' });
  const a = app(s, { clock: { now: NOON - 6 * 86400000 } });
  const store = a.ctx.LumenStore, read = store.ofType;
  let live;
  store.ofType = function (state, type) { live = state; return read(state, type); };
  a.tab('trends'); a.click('vtab', 'targets');
  store.ofType = read;
  check('Push affects only Monday', /70 kcal of 2,900/.test(a.text()) && /100 of 58,000/.test(a.text()), a);
  store.update(live, entry.id, { value: 66 });
  a.click('vopen', 'labs:x_example|mg');
  check('Trends reads an edited metric with the same ID and count', /66 mg average/.test(a.text()), a);
}
{
  const s = usual();
  s.weekFocus = { week: ago(6), k: 'steps' };
  const a = app(s, { clock: { now: NOON } });
  check('This week opens in one tap without showing the numeric target', /class="line week-entry" data-act="mopen" data-id="roadmap"/.test(a.html()) && !/Roadmap · Steps a day/.test(a.text()),a);
  check('no shortcut row is rendered', !/class="quick"/.test(a.html()), a);
}

{
  const s = usual();
  s.profile = { setupAt: 1 };
  s.quizDone = { morning: DAY, evening: DAY };
  const a = app(s, { clock: { now: NOON } });
  check('a completed review does not fall through to generic coaching', !/One next step/.test(a.text()), a);
  s.quizDone = { morning: DAY };
  s.restDays = { [DAY]: true };
  const b = app(s, { clock: { now: NOON } });
  check('rest days stay quiet after check-in', /Rest day/.test(b.text()) && !/One next step/.test(b.text()), b);
}

{
  const s=fresh(); s.goals.protein=80; s.goals.fiber=20;
  for (const i of [0,1,2]) LS.add(s,'food',{name:'Example',protein:i===2?80:2,fiber:20},{at:ago(i)+'T08:00'});
  LS.add(s,'food',{name:'Partial',fiber:0},{at:ago(1)+'T11:00'});
  s.foodComplete={[ago(1)]:true,[ago(2)]:true};
  const a=app(s,{clock:{now:NOON}}); a.tab('trends'); a.click('vtab','targets');
  check('targets exclude partial days and missing nutrient fields independently', /80 g a day of 80 g 1 complete day/.test(a.text()) && /20 g a day of 20 g 2 complete days/.test(a.text()),a);
}
// Morning and evening take precedence over a focus habit. Opening details must still allow edits.
{
  const s = usual();
  s.profile = { setupAt: new Date(NOON).toISOString(), wake: '07:00', bed: '22:30' };
  s.todayBtns = ['food', 'move', 'tag'];
  const habit = LS.saveItem(s, 'habit', { name: 'Walk for 10 minutes', small: 'Walk for two' });
  s.focus = { id: habit.id };
  const a = app(s, { clock: { now: NOON } });
  check('only the morning action leads', /class="today-action" data-act="qstart" data-id="morning"/.test(a.html()) &&
    !/class="quick"|class="nstep"/.test(a.html()), a);
  check('the tile says active calories against the goal, the Movement detail shows them without points, and steps stay in the Movement sheet', /260 \/ 400 kcal/.test(a.text()) &&
    !/width:65%/.test(a.html()) && (a.ring('activity'), /Active calories<\/b><i>260 kcal · shown without points/.test(a.html())) && (a.click('bclose'), true) && !/5,420 steps/.test(a.text()) && (a.click('bsheet', 'move'), /5,420 of/.test(a.text())) && (a.click('bclose'), true), a);
  check('there is no Day details fold and This week opens directly',count(a, /data-fold="day"/g) === 0 && !/Day details/.test(a.text()) && /class="line week-entry"/.test(a.html()),a);
  a.click('qstart', 'morning'); a.click('feelsleep', '3'); a.click('qquick');
  check('saving brings back the personalized step and Today offers no second check-in row', /One next step Walk for 10 minutes/.test(a.text()) &&
    !/Morning check-in/.test(a.text()), a);
  const evening = new Date(2026, 11, 13, 21).getTime();
  const b = app(a.st(), { clock: { now: evening } });
  check('the evening review replaces a pending step', /class="today-action" data-act="qstart" data-id="evening"/.test(b.html()) && !/class="nstep"/.test(b.html()), b);
  const reviewed = a.st();
  reviewed.quizDone.evening = DAY;
  const c = app(reviewed, { clock: { now: evening } });
  check('after review the primary slot says the day is done, with nothing to tap', !/class="today-action"/.test(c.html()) && /class="today-done"[^>]*>.*?Done for today/.test(c.html()), c);
  delete s.days[DAY].activeCal;
  const missing = app(s, { clock: { now: NOON } });
  check('a missing calorie count is not zero', /No active kcal yet/.test(missing.text()) &&
    !/width:|<span class="bar/.test(missing.html().split('data-ring="activity"')[1].split('</button>')[0]), missing);
  // The week on a tile: seven letters ending on the day shown, no bar where there is no score, and the same said aloud.
  const w = JSON.parse(JSON.stringify(s)), gap = SC.addDays(DAY, -2); delete w.days[gap];
  const t = app(w, { clock: { now: NOON } }), tile = t.html().split('data-ring="sleep"')[1].split('</button>')[0];
  const cols = tile.match(/<span(?: class="on")?>(?:<i style="height:[\d.]+px"><\/i>)?<em>\w<\/em><\/span>/g);
  check('the Sleep tile shows its week, and a night with no score is a gap', cols.length === 7 && cols.map(x => x.match(/<em>(\w)/)[1]).join('') === 'MTWTFSS' &&
    !/<i/.test(cols[4]) && cols.filter(x => /<i/.test(x)).length === 4 && /class="on"/.test(cols[6]) && /Last 7 days: Monday no score, [^"]*Friday no score, [^"]*Sunday \d+/.test(tile), t);
  const day = +tile.match(/class="sk-num">(\d+)</)[1], px = +cols[6].match(/height:([\d.]+)/)[1];
  check('a bar starts at 40', Math.abs(px - Math.max(4, (day - 40) / 60 * 46)) < .06, t);
}
/* ---------- Today: the first screen ---------- */
// Owner preference: the score summary scrolls with Today rather than remaining pinned.
{
  const css = fs.readFileSync(path.join(web, 'app.css'), 'utf8');
  const summaryRules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(m => /\.daily-summary\s*$/.test(m[1].trim()));
  if (!summaryRules.length || summaryRules.some(m => /position\s*:\s*(?:sticky|fixed)\b/.test(m[2]))) {
    throw new Error('Today score summary must scroll normally');
  }
}
var A = app(usual(), { clock: { now: NOON } });
check('Today opens without an error', /class="sk-tiles"/.test(A.html()) && clean(A), A);
check('the header says the day, and Settings is a small button in it', /class="hdr chdr"><h1><span class="sub ck">Sunday, Dec 13<\/span>Good (Morning|Afternoon|Evening)<\/h1>.*?<button class="iconbtn gear" data-act="settings" aria-label="Settings">/.test(A.html()), A);
check('the three score buttons stay ordered and show the weighted movement score', /data-ring="readiness".*?data-ring="sleep".*?data-ring="activity".*?Movement<\/span><span class="sk-tv"><b class="sk-num">\d+</.test(A.html()), A);
{
  // Movement counts the last 7 days, workouts included, so logging one today raises it at once.
  const mv = +A.html().match(/data-ring="activity".*?class="sk-num">(\d+)</)[1];
  const s = usual(); LS.add(s, 'cardio', { activity: 'Run', min: 60 }, { at: '2026-12-13T09:00' });
  const B = app(s, { clock: { now: NOON } }), more = +B.html().match(/data-ring="activity".*?class="sk-num">(\d+)</)[1];
  check('a workout logged today raises the 7-day movement score', mv > 0 && more > mv && more <= 100, A);
  B.ring('activity'); check('its sheet lists the four parts', ['Aerobic minutes', 'Strength', 'Steps', 'Hard minutes'].every(k => B.text().includes(k)), B);
}
check('time asleep is under the sleep score, not a headline of its own', /<span class="kicker">Sleep<\/span><span class="sk-tv"><b class="sk-num">\d+<\/b><span class="sk-sub">\d+h \d+m asleep<\/span><\/span><span class="sk-wk" aria-hidden="true">(?:<span(?: class="on")?>(?:<i style="height:[\d.]+px"><\/i>)?<em>[SMTWF]<\/em><\/span>){7}<\/span>/.test(A.html()), A);
check('the score keeps its calorie context and the goal row stays compact', /260 \/ 400 kcal/.test(A.text()) && !/kcal to go/.test(A.text()) && !/min walk/.test(A.text()), A);
A.ring('activity');
check('movement opens score components directly', /class="sheet"/.test(A.html()) && /Active calories 260 kcal/.test(A.text()), A);
A.click('bclose');
check('the target is this week\'s roadmap target, not the old default', !/8,000/.test(A.text()), A);
check('one next step and a single This week row', /One next step/.test(A.text()) && /This week Review ready/.test(A.text()) && !/Foundation/.test(A.text()),A);
check('0.37: fresh numbers need no sync line, so Today stays calm', !/class="syncline/.test(A.html()), A);
check('the first screen comes in this order', ['class="sk-hero sk-on-art', 'class="sk-tiles"', 'class="nstep"', 'class="line week-entry"'].every(function (k, i, a) { return A.html().indexOf(k) >= 0 && (!i || A.html().indexOf(a[i - 1]) < A.html().indexOf(k)); }), A);
check('Settings stays out of the four-tab dock', (function () { var h = fs.readFileSync(path.join(web, 'index.html'), 'utf8'), tabs = h.match(/data-tab="(\w+)"/g) || []; return tabs.join() === 'data-tab="today",data-tab="log",data-tab="habits",data-tab="trends"'; })());
A.ring('sleep');
check('a score tile opens what went into it', /class="sheet"/.test(A.html()) && /Total sleep/.test(A.text()), A);
A.click('bclose');
A.click('bsheet', 'move');
check('the movement card opens the targets and the week', /class="sheet"/.test(A.html()) && /Steps 5,420 of 7,000/.test(A.text()) && /min walk/.test(A.text()) && /Cardio this week/.test(A.text()) && /targets from this week of your roadmap/.test(A.text()), A);
A.click('bclose');

/* ---------- a day still under way: the ring's running total counts, and the widgets say which day they are ---------- */
{
  // 2 PM: the ring has covered 14 hours of today and counted 300 active kcal. Only the score waits for a fuller day.
  const s = nights(fresh(), DAY, 40);
  Object.assign(s.days[DAY], { steps: 6000, activeCal: 300, activityHours: 14, activeCalSource: 'ring', activityWeightKg: 80 });
  const a = app(s, { native: true, clock: { now: new Date(2026, 11, 13, 14, 0).getTime() } });
  check('ring calories so far show on Today instead of "No active calories yet"', /300 \/ [\d,]+ kcal/.test(a.text()) && !/No active kcal yet/.test(a.text()), a);
  check('and on the Activity widget', a.widget && a.widget.activity && /^300 of /.test(a.widget.activity.rows.filter(r => r.l === 'Active')[0].v), a);
  check('each health widget says which day its numbers are for', a.widget.activity.day === DAY && a.widget.scores.day === DAY && a.widget.health.day === DAY && /^From /.test(a.widget.health.later), a);
  // A night with a resting heart rate only in the overnight readings: the widget and Trends agree.
  const s2 = nights(fresh(), DAY, 40); delete s2.days[DAY].hrRest; s2.days[DAY].hrLow = 55; s2.days[DAY].hrNight = [['01:00', 51], ['01:05', 50], ['01:10', 52], ['01:15', 53], ['01:20', 54], ['01:25', 55]];
  const b = app(s2, { native: true, clock: { now: NOON } });
  check('the health widget\'s resting heart rate is the one Trends uses', b.widget.health.cells[3].v === '50 bpm', b);
  // 0.97.1: the scores widget read minutes as seconds, so a 9 hour night said "0h 09m" under its score.
  const slept = over => app((x => { Object.assign(x.days[DAY], over); return x; })(nights(fresh(), DAY, 40)), { native: true, clock: { now: NOON } });
  const long = slept({ total: 32700, timeInBed: 35000 }), nap = slept({ total: 28800, timeInBed: 31000, napMin: 25 }), est = slept({ total: 28800, sleepEstimated: true });
  const said = x => x.widget.scores.cells[1].w;
  check('the scores widget says the night in hours, the same as the health widget', said(long) === '9h 05m' && long.widget.health.cells[1].v === '9h 05m', long);
  check('and adds a nap to it', said(nap) === '8h 25m', nap);
  check('a night known only as a window says its length too', said(est) === '8h 00m', est);
}

/* ---------- missing data: unknown is said, never filled with zero ---------- */
var S = nights(fresh(), ago(1), 40); S.days[DAY] = { src: 'hc', steps: 500, stepsSrc: 'hc' };
A = app(S, { clock: { now: NOON } });
// 0.58: Movement is not a dash here: yesterday's steps and calories carry into today's rolling 24 hours.
check('no night yet today: Sleep is a dash and Readiness has no number, each with the reason', count(A, /<b class="sk-num none">–<\/b>/g) === 1 && /class="sk-hero sk-on-art none"/.test(A.html()) && !/sk-gnum/.test(A.html()) && /Movement<\/span><span class="sk-tv"><b class="sk-num">\d+</.test(A.html()) && (A.text().match(/No night yet today/g) || []).length === 2 && !/class="sk-num">0<|>0<\/text>/.test(A.html()) && clean(A), A);
check('and the newest night is offered by name instead of shown as today\'s', /class="cnote stale" data-act="vday" data-id="2026-12-12"/.test(A.html()) && /Last night is not on this phone yet\. The newest night is Yesterday: readiness \d+, sleep score \d+\./.test(A.text()), A);
check('steps that are there still count, in the Movement sheet', /No active kcal yet/.test(A.text()) && (A.click('bsheet', 'move'), /500 of/.test(A.text())) && (A.click('bclose'), true), A);
S = nights(fresh(), DAY, 40); delete S.days[DAY].steps; delete S.days[DAY].activeCal;
A = app(S, { clock: { now: NOON } });
check('no active calories yet: the week carries the score, not zero, and nothing "to go" worked out from nothing', /Movement<\/span><span class="sk-tv"><b class="sk-num">\d+<.*?No active kcal yet/.test(A.html()) && !/kcal to go|\d left/.test(A.text()) && !/width:/.test(A.html().split('data-ring="activity"')[1].split('</button>')[0]), A);
A.ring('activity');
check('the score opens an explanation', /Counts the last 7 days, so a rest day costs nothing/.test(A.text()) && /No workout is recorded in these 7 days/.test(A.text()), A);
A.click('bclose');
check('and Today says so once, in the movement card, with no extra sync line', (A.text().match(/No active kcal yet/g) || []).length === 1 && !/class="syncline/.test(A.html()), A);
A.click('bsheet', 'move');
check('the movement sheet says no reading, not 0 of the target', /Steps No reading yet · target [\d,]+/.test(A.text()) && !/Steps 0 of/.test(A.text()), A);
S = fresh(); S.days[DAY] = SM.make(DAY, 1) && nights(fresh(), DAY, 1).days[DAY];
A = app(S, { clock: { now: NOON } });
check('one night only: readiness is an early estimate and says so (0.67)', /<span class="sk-gnum" data-sk-num="\d+"><svg [^>]*>(?:(?!<svg).)*<\/svg><\/span><span class="sk-hx"><span class="kicker">Readiness<\/span><span class="sk-say">Estimate · baseline 0 of 7<\/span>/.test(A.html()) && /class="sk-hero sk-on-art estimate"[^>]*data-ring="readiness"/.test(A.html()) && clean(A), A);
A = app(fresh(), { clock: { now: NOON } });
check('nothing at all: the first screen offers the import and Settings, no made-up numbers', /Import ring export/.test(A.text()) && /data-act="settings"/.test(A.html()) && !/class="sk-num|class="skr"/.test(A.html()), A);
A = app(null, { clock: { now: NOON } }); A.click('sample');
check('sample data is labelled as sample on every number', /Sample data/.test(A.text()) && /Sample score/.test(A.text()) && /Sample data, not your numbers/.test(A.text()), A);

/* ---------- stale data: an old sync says it is old ---------- */
S = nights(fresh(), ago(3), 40);
A = app(S, { native: true, clock: { now: NOON }, ring: { paired: true, keySaved: true, lastSync: new Date(2026, 11, 10, 7, 15).getTime(), battery: 64 } });
check('a ring last synced three days ago: Today says when, and marks it', /class="syncline stale" data-act="ringcard">Ring last synced Dec 10 · battery 64% · no active calories yet today</.test(A.html()), A);
check('today\'s scores are dashes, not the numbers from three days ago', count(A, /<b class="sk-num none">–<\/b>/g) === 2 && /class="sk-hero sk-on-art none"/.test(A.html()) && !/sk-gnum/.test(A.html()) && /Sync to bring in last night/.test(A.text()) && /The newest night is Thursday, Dec 10/.test(A.text()), A);
// 0.65: synced after waking and still no night: say the ring sent none, not "after the next sync".
A = app(S, { native: true, clock: { now: NOON }, ring: { paired: true, keySaved: true, lastSync: NOON - 3600e3, battery: 64 } });
check('synced since waking with no night: the tiles say the ring sent none', (A.text().match(/Ring sent no night yet/g) || []).length === 2, A);
A = app(S, { native: true, clock: { now: NOON }, ring: { paired: true, keySaved: true, lastSync: new Date(2026, 11, 10, 7, 15).getTime(), battery: 64 } });
A.click('vday', ago(3));
check('the older night opens as its own day, with a way back to today', /Thursday/.test(A.text()) && /<b class="sk-num">\d+<\/b>/.test(A.html()) && /data-act="totoday"/.test(A.html()) && !/class="syncline/.test(A.html()), A);
A.click('totoday');
check('back to today', /Sunday, Dec 13/.test(A.text()) && /class="sk-hero sk-on-art none"/.test(A.html()) && count(A, /<b class="sk-num none">–<\/b>/g) === 2, A);
A = app(nights(fresh(), DAY, 40), { native: true, clock: { now: NOON }, ring: { paired: true, keySaved: true, lastSync: new Date(2026, 11, 13, 10, 31).getTime(), battery: 12 } });
check('synced this morning with a low battery', /Ring synced at 10:31 AM · ring battery 12%/.test(A.text()) && !/class="syncline stale"/.test(A.html()), A);

/* ---------- Roadmap: this week first ---------- */
A = app(usual(), { clock: { now: NOON } });
A.click('mopen', 'roadmap');
check('This week has a back button and settings', /<h1>This week<\/h1>/.test(A.html()) && /data-act="mback"/.test(A.html()) && /data-act="settings"/.test(A.html()) && clean(A), A);
check('one action is suggested from the walking target', /One focus Walk after lunch/.test(A.text()) && /Why this goal/.test(A.text()) && /data-act="mgoalstart"/.test(A.html()), A);
check('no scores, phase labels or projections on the action screen', !/Foundation|What changes next|Peak score|Next phase|tricols/.test(A.html()) && /Full plan/.test(A.text()), A);
A.click('mopen','rmfull');
check('Full plan still leads with the phase and week', /class="phpill"><b>Foundation<\/b><i>Week 3 of 6<\/i>/.test(A.html()),A);
check('measured, this week and next week are three labelled numbers', /class="tricols"><div><span>Last (7|14) days<\/span><b>[\d,]+<\/b><\/div><div class="now"><span>This week<\/span><b>7,000<\/b><\/div><div><span>Next week<\/span><b>[\d,]+<\/b><\/div>/.test(A.html()), A);
check('and the card says which is measured and which is planned', /Average measured · targets planned · this week is Dec 11–17/.test(A.text()), A);
check('what changes next is dated and called a plan, not a prediction', /What changes next (From Friday, Dec 18|Every target holds next week)/.test(A.text()) && /Planned targets, not predictions\./.test(A.text()), A);
check('the focus details are reachable in the full plan', /Steps a day/.test(A.text()),A);
check('the four phases can still be inspected', count(A,/data-act="mrmphase"/g)===4 && /chip on" data-act="mrmphase" data-id="0"/.test(A.html()),A);
A.click('mrmphase', 2);
check('a phase chip shows that phase\'s dates and what it is about', /Raise the ceiling · planned/.test(A.text()) && /One hard interval session a week/.test(A.text()), A);

check('the full plan keeps every target, the Peak score and Labs', /Full plan/.test(A.text()) && /Peak score/.test(A.text()) && /ApoB/.test(A.text()) && /next week/.test(A.text()) && /aria-label="Back to This week"/.test(A.html()), A);
check('back from the full plan is the Roadmap, and back again is Today', A.back() === true && /One focus/.test(A.text()) && A.back() === true && /class="sk-tiles"/.test(A.html()), A);
A.click('mopen', 'roadmap'); A.click('mopen', 'week');
check('the weekly review opens from the Roadmap', /Weekly review/.test(A.text()) && /One focus for the week/.test(A.text()), A);
A.click('mweekfocus', 'sleep');
var originalTrial = A.st().weekFocus.trial;
check('focus saves a specific experiment', originalTrial && originalTrial.text, A);
A.click('mopen','week');
check('review shows matched coverage', /matching weekdays out of 7/.test(A.text()), A);
A.click('mtrial','Keep');
check('keep preserves the experiment', A.st().weekFocus.trial.text === originalTrial.text, A);
A.click('mopen','roadmap');
check('the Roadmap asks whether the experiment happened today', /Did it today\?/.test(A.text()) && /data-act="mtrialdid"/.test(A.html()), A);
A.click('mtrialdid','yes');
check('a yes is saved for today only', A.st().weekFocus.trial.did && Object.values(A.st().weekFocus.trial.did).join() === '1' && /yes on 1 of 1 days answered/.test(A.text()), A);
A.click('mtrialdid','yes');
check('tapping it again clears the answer (unknown, not missed)', !Object.keys(A.st().weekFocus.trial.did).length, A);
A.click('mtrialdid','yes');
A.click('mopen','week'); A.click('mtrial','Adjust');
check('adjust chooses a different action', A.st().weekFocus.trial.text !== originalTrial.text, A);
A.click('mopen','week'); A.click('mtrial','Drop');
check('drop clears the experiment', !A.st().weekFocus.trial && !A.st().weekFocus.k, A);
check('the history keeps the adjusted and dropped trials, linked, with the keep review', A.st().trials.length === 2 && A.st().trials[0].status === 'adjusted' &&
  A.st().trials[0].reviews.length === 1 && A.st().trials[1].status === 'dropped' && A.st().trials[1].prev === A.st().trials[0].id, A);
A.click('mopen','week');
check('past experiments show in the weekly review', /Past experiments · 2/.test(A.text()), A);
A.click('mweekfocus','sleep'); A.click('mopen','week'); A.click('mtrial','Pause');
check('pause ends it without a restart', !A.st().weekFocus.trial && A.st().trials[2].status === 'paused', A);
A.click('mopen','week');
check('and offers Resume', /data-act="mtrialresume"/.test(A.html()), A);
A.click('mtrialresume', '2');
check('resume starts a linked trial', A.st().weekFocus.trial && A.st().weekFocus.trial.prev === A.st().trials[2].id && A.st().trials[2].status === 'resumed', A);
A.click('mopen','week'); A.click('mtrial','Drop');
A.click('mopen','week'); A.click('mweekfocus','sleep');
/* 38.2 and 38.4: the experiment is judged against a fixed week before it began, and re-picking it keeps it */
var running = A.st().weekFocus.trial;
check('a new experiment fixes its baseline week and review day', running.base.to === ago(1) && running.base.from === ago(7) && running.review === HB.addDays(DAY, 7), A);
A.click('mopen','roadmap'); A.click('mtrialdid','yes'); A.click('mopen','week');
check('in the first week the review says a full week is needed, and gives no advice yet', /A full week is needed before comparing\. The first one ends Dec 19\./.test(A.text()) && /Before: Dec 6–Dec 12 · now: Dec 6–Dec 12/.test(A.text()) && !/One adjustment/.test(A.text()), A);
A.click('mweekfocus','sleep');
check('picking the running focus again keeps its start, its answers and its id', A.st().weekFocus.trial.id === running.id && A.st().weekFocus.trial.start === DAY && A.st().weekFocus.trial.did[DAY] === 1 && A.st().trials.length === 4, A);
(function () {
  // Three weeks on: steadily longer nights since the experiment began, and it was done most days.
  var S3 = A.st(), later = HB.addDays(DAY, 21), noon3 = new Date(2027, 0, 3, 10, 42).getTime();
  nights(S3, later, 21);
  for (var k = 1; k <= 28; k++) { var dd = HB.addDays(later, -k), r3 = S3.days[dd]; if (r3) { r3.total = (k <= 21 ? 8.1 : 6.9) * 3600 + (k % 3) * 120; } }
  for (var j = 1; j <= 20; j++) S3.weekFocus.trial.did[HB.addDays(later, -j)] = j % 5 ? 1 : 0;
  S3.weekFocus.week = '2026-12-28';
  var B = app(S3, { clock: { now: noon3 } });
  B.click('mopen', 'roadmap'); B.click('mopen', 'week');
  check('after full weeks: the week before it began against the last 7 days, which never overlap', /the week before you started → 8h \d\dm in the last 7 days/.test(B.text()) && /Before: Dec 6–Dec 12 · now: Dec 27–Jan 2/.test(B.text()) && /The two weeks never overlap/.test(B.text()), B);
  check('a steady gain on the matching weekdays is called clear, with its size and a caution', /Clearly better than the week before you started, by about 7\d min on matching weekdays\. Other things changed too/.test(B.text()), B);
  check('adherence is counted from answers only', /You did it on 17 of 21 days you answered \(6 of 7 in the last 7 days\)/.test(B.text()), B);
  // The same weeks with no change in sleep, done almost every day: a plateau, and one adjustment.
  for (var k2 = 1; k2 <= 28; k2++) { var r4 = S3.days[HB.addDays(later, -k2)]; if (r4) r4.total = 7 * 3600 + (k2 % 3) * 300; }
  B = app(S3, { clock: { now: noon3 } });
  B.click('mopen', 'roadmap'); B.click('mopen', 'week');
  check('kept up and steady for weeks is named a plateau, with one adjustment', /inside your normal day-to-day spread/.test(B.text()) && /held steady for 3 weeks: a plateau for this change\. One adjustment: Adjust/.test(B.text()) && count(B, /One adjustment/g) === 1, B);
  // Mostly not done: the numbers are not blamed on the idea.
  Object.keys(S3.weekFocus.trial.did).forEach(function (d, i) { S3.weekFocus.trial.did[d] = i % 4 ? 0 : 1; });
  B = app(S3, { clock: { now: noon3 } });
  B.click('mopen', 'roadmap'); B.click('mopen', 'week');
  check('mostly not done: says so instead of judging the idea', /so the numbers can't say much about it yet\. One adjustment: make it smaller/.test(B.text()), B);
  // Nights missing: thin data, not a failed week.
  for (var k3 = 1; k3 <= 5; k3++) delete S3.days[HB.addDays(later, -k3)];
  B = app(S3, { clock: { now: noon3 } });
  B.click('mopen', 'roadmap'); B.click('mopen', 'week');
  check('missing nights are left out and called thin data', /Only 1 of 7 weekdays has a reading both before and now\. That is too little to compare, not a failed week\./.test(B.text()) && /1 matching weekday out of 7, 6 left out for a missing reading/.test(B.text()), B);
  // 38.4 A paused experiment stays paused across weeks until it is resumed by hand.
  B.click('mtrial', 'Pause');
  var S4 = B.st();
  B = app(S4, { clock: { now: noon3 + 9 * 864e5 } });
  B.click('mopen', 'roadmap');
  check('a paused experiment does not restart by itself in a later week', !B.st().weekFocus.trial && !/Did it today\?/.test(B.text()) && B.st().trials[B.st().trials.length - 1].status === 'paused', B);
})();
check('an experiment chosen in advanced review keeps its focus', /Wind down before bed/.test(A.text()) && A.st().weekFocus.k === 'sleep', A);
A.click('mback');
S = nights(fresh(), DAY, 9);
A = app(S, { clock: { now: NOON } });
check('This week is available while collecting night readings', /This week/.test(A.text()), A);
A.click('mopen', 'roadmap');
check('the starter goal needs no ring baseline', /Walk after lunch/.test(A.text()) && !/14 nights/.test(A.text()), A);
A.click('mopen','rmfull');
check('and the Roadmap invents no targets', /Lumen builds your roadmap from 14 nights or more\. It has 9\./.test(A.text()) && !/class="tricols"/.test(A.html()) && !A.st().roadmap, A);

/* ---------- Trends: one change and its chart ---------- */
A = app(usual(), { clock: { now: NOON } });
A.tab('trends');
check('Trends starts with Points and the four parts', /<h1>Health<\/h1>/.test(A.html()) && /data-act="settings"/.test(A.html()) && ['points','explore','targets','patterns'].every(k=>A.html().includes('data-act="vtab" data-id="'+k+'"')) && /Costing You Points/.test(A.text()) && clean(A), A);
check('0.97: the three tiles give the average of the scored days and the change from the week before', /Readiness 73 Up 20 Sleep 99 Up 10 Movement 14 Down 1/.test(A.text()), A);
check('0.97: with too few days either way a suggestion says so and shows no bars', /Help your heart rate settle at night No clear pattern yet\. Lumen keeps checking as days arrive\. \+11 Readiness/.test(A.text()) && /Add about 60 minutes of cardio this week You had 0 of 450 minutes in the last 7 days\. Hard minutes count twice\. \+8 Movement/.test(A.text()) && /Patterns are hints, not proof\./.test(A.text()), A);
(function () {
  var C = app(usual(), { clock: { now: NOON } }), had = JSON.stringify(C.st().days);
  C.click('settings'); C.click('xset', 'scorecmp');
  check('0.99: the last two weeks are shown under both scorings, from the same readings', /Last two weeks/i.test(C.text()) && (C.html().match(/class="sc-row"/g) || []).length >= 10 && /Readiness was/.test(C.text()) && clean(C), C);
  check('0.99: no ring maker scores says how to get them, and nothing is saved', /holds its own scores/.test(C.text()) && JSON.stringify(C.st().days) === had, C);
  var M = usual(); Object.keys(M.days).forEach(function (d) { M.days[d].makerSleep = 78; });
  C = app(M, { clock: { now: NOON } }); C.click('settings'); C.click('xset', 'scorecmp');
  check('0.99: ring maker scores are set beside both', /Sleep · ring maker 78 Lumen before \d+, now \d+ · average of the same \d+ days/.test(C.text()) && !/Movement · ring maker/.test(C.text()), C);
})();
check('Health lists the other areas and says plainly what has no readings yet', /Other areas/i.test(A.text()) &&
  /Cardio fitness/.test(A.text()) && /Strength No lifting logged yet/.test(A.text()) && /Nutrition No meals logged this week/.test(A.text()) &&
  /Bloodwork No lab results logged/.test(A.text()) && /data-act="measure-open"/.test(A.html()) && !/undefined|NaN/.test(A.text()), A);
check('0.73: areas with nothing yet share one folded row', /<details class="area-fold" data-fold="areas-idle">/.test(A.html()) && /Not started yet/.test(A.text()), A);
check('0.73: the page carries the one search, not a metrics-only one', /data-act="au-jump"/.test(A.html()) && !/data-act="vsearch"/.test(A.html()), A);
A.click('au-jump');
check('0.73: search opens empty with a hint', /id="jq"/.test(A.html()) && /Find something to log/.test(A.text()), A);
// Typing redraws only the list (#jlist), which this harness has to be handed.
A.els.jlist = { innerHTML: '' };
var jl = function () { return A.els.jlist.innerHTML; };
A.type('jq', 'sleep');
check('0.73: search finds screens and readings', /Go to/.test(jl()) && /Sleep score/.test(jl()) && /data-act="au-go"/.test(jl()) && !/undefined|NaN/.test(jl()), A);
A.type('jq', 'bathroom');
check('0.73: search never offers private charts', !/chart/.test(jl()), A);
A.type('jq', 'stool');
check('0.73: nor by their own names', !/data-act="au-go"/.test(jl()), A);
A.type('jq', 'wind-down');
check('0.73: search finds a Settings page', /Settings/.test(jl()) && /Wind-down nudge/.test(jl()), A);
A.click('au-go', '0');
check('0.73: picking it opens that page', /Wind-down nudge/.test(A.text()) && !/id="jq"/.test(A.html()), A);
delete A.els.jlist;
A.tab('trends'); A.click('vusual');
check('0.97: this week against your usual has its own page, under More', /This week against your usual/.test(A.text()) && /Last 7 days/i.test(A.text()) && /data-act="vweek"/.test(A.html()) && clean(A), A);
A.click('vweek','total');
check('Sleep distinguishes usual sleep from a goal', /Your usual, \d+h \d+m/.test(A.text()) && /Your target/.test(A.text()), A);
check('0.77: the week page says what is compared, in words, and draws the seven nights', /Your last 7 nights, compared with your usual\./.test(A.text()) && /(less|more) than your usual|About the same as your usual/.test(A.text()) && count(A, /class="wkb-plot"/g) === 1 && /Your usual is your average over the 4 weeks before\./.test(A.text()) && clean(A), A);
A.click('vopen','sleep:total');
check('back from the chart goes to sleep, then this week against your usual, then Points', A.back() && /Your usual, \d+h \d+m/.test(A.text()) && A.back() && /Last 7 days/i.test(A.text()) && A.back() && /Costing You Points/.test(A.text()),A);
A.click('vtab','metrics');
check('0.100: Explore opens on the topics, in their fixed order, with no list and no chart', (function () { var ids = (A.html().match(/data-act="vtopic" data-id="[a-z]+"/g) || []).map(function (x) { return x.replace(/.*data-id="|"/g, ''); }); return ids.length >= 3 && ids.join() === ['sleep', 'recovery', 'stress', 'activity', 'body', 'habits', 'food', 'gut', 'sexual', 'care', 'labs'].filter(function (k) { return ids.indexOf(k) >= 0; }).join(); })() && /About the same: /.test(A.text()) && !/class="tchart"/.test(A.html()) && !/id="tlist"/.test(A.html()) && clean(A), A);
A.click('vtopic', 'sleep');
check('0.100: a topic shows a card for each of its metrics, and its chart comes back to it', /<h2>Sleep<\/h2>/.test(A.html()) && count(A, /class="glass card tpcard"/g) >= 4 && clean(A), A);
A.click('vopen', 'sleep:deep');
check('0.100: Back goes chart, topic, topics', /<h2>Deep sleep<\/h2>/.test(A.html()) && A.back() && /<h2>Sleep<\/h2>/.test(A.html()) && A.back() && /data-act="vtopic"/.test(A.html()), A);
A.click('vall');
check('All metrics shows the starred ones, then the groups with none open', count(A, /class="ptile"/g) === 3 && ['sleep', 'recovery', 'activity', 'body', 'habits', 'food', 'gut', 'sexual'].every(function (k) { return A.html().indexOf('data-act="vgrp" data-id="' + k + '"') > 0; }) && !/id="metric-groups" hidden/.test(A.html()) && !/class="trow"/.test(A.html()), A);
A.click('vgrp', 'recovery');
check('a group opens to its metrics, each a row with its average', /data-act="vopen" data-id="recovery:hrv"><span class="tn">HRV<\/span>.*?<b class="tvv">\d+ <small>ms<\/small><\/b>/.test(A.html()) && /data-id="recovery:hrAvg"/.test(A.html()), A);
A.click('vlistoff'); A.click('vsearch');
A.type('tq', 'heart');
check('search narrows the list to the matches, across areas', /data-id="recovery:rhr"/.test(A.els.tlist.innerHTML) && !/data-id="sleep:total"/.test(A.els.tlist.innerHTML) && !/class="ptile"/.test(A.els.tlist.innerHTML), A);
A.type('tq', '');
A.click('vlistoff');
A.click('vopen', 'sleep:total');
check('the change names its dates and what it is compared with', /Last 30 days · Nov 14–Dec 13 \d+h \d+m average (↑|↓) \d+ min (more|less) than the 30 days before|Last 30 days · Nov 14–Dec 13 \d+h \d+m average \d+ min (more|less) than the 30 days before, within your normal range|Last 30 days · Nov 14–Dec 13 \d+h \d+m average About the same as the 30 days before\./.test(A.text()), A);
check('its chart is the first and only chart, with missing nights left as gaps', count(A, /class="tchart"/g) === 1 && count(A, /<path class="run"/g) >= 3 && /26 of 30 nights recorded · a gap is a night with no reading/.test(A.text()), A);
check('the comparison is spelled out, with the previous dates and how many nights', /Read the comparison Previous 30 days \(Oct 15–Nov 13\) averaged \d+h \d+m over 29 nights\./.test(A.text()) && /Nights with no reading are left out, not counted as zero\./.test(A.text()), A);
check('and it says which source both periods use', /Both periods use only nights from the ring export\./.test(A.text()), A);
check('the chart axis is in round hours down the left', /<text class="ax" x="0" y="[\d.]+">\dh<\/text>/.test(A.html()), A);
A.click('vopen', 'activity:steps');
check('Movement: yesterday is the last full day, and today is left out', /Last 30 days · Nov 13–Dec 12 [\d,]+ steps average/.test(A.text()) && /Today is left out until the day is over\./.test(A.text()), A);
A.click('vopen', 'recovery:hrv');
check('Recovery leads with HRV', /Last 30 days · Nov 14–Dec 13 \d+ ms average/.test(A.text()) && /Both periods use only nights from/.test(A.text()), A);
A.click('vopen', 'sleep:total'); A.range(7);
check('7 days: the same view over a week', /Last 7 days · Dec 7–13/.test(A.text()) && /than the 7 days before|the 7 days before|the previous 7 days/.test(A.text()), A);
A.range(30);
A.click('vopen', 'sleep:total');
check('More in Sleep offers its other measures', /More in Sleep/.test(A.text()) && /data-act="vmeasure" data-id="sleep"/.test(A.html()) && /data-act="vtab" data-id="points"/.test(A.html()), A);
A.click('vstar', 'total');
check('the star takes a metric off the top of Trends', A.st().trendPins.join() === 'hrv,activeCal' && /data-act="vstar" data-id="total" aria-pressed="false"/.test(A.html()), A);
A.click('vstar', 'total');
check('and puts it back', A.st().trendPins[0] === 'total', A);
A.click('vcmp'); A.click('vcmpset', 'hrv');
check('a second metric lays over the chart, dashed, and says it uses its own scale', count(A, /<path class="over"/g) >= 1 && /HRV · \d+ average, on its own scale/.test(A.text()) && /Compared with HRV/.test(A.text()), A);
check('back leaves the chart and its second metric for the topics, then goes to Points', A.back() === true && !/class="over"/.test(A.html()) && /data-act="vtopic"/.test(A.html()) && A.back() === true && /Costing You Points/.test(A.text()), A);
A.click('vtab', 'targets');
check('Targets: this week against each target, in plain words', /This week against your targets/.test(A.text()) && /Sleep (On target|Close|Behind) \d+h \d+m a night of \d+h( \d+m)? \d of \d nights?/.test(A.text()) && /Active calories ([\d,]+ to go|On target|Behind) [\d,]+ kcal of [\d,]+/.test(A.text()) && !/Optimization/.test(A.text()) && clean(A), A);
check('and the last four weeks against the four before', /Last 4 weeks, compared with the 4 before/.test(A.text()) && /data-act="vopen" data-id="recovery:hrv"/.test(A.html()), A);
A.click('vtab', 'patterns');
check('Patterns is what moves your numbers', /Patterns that held up|Everything Lumen compared/.test(A.text()) && clean(A), A);
A.click('vtab', 'metrics');
// Two sources: the last 30 nights from the ring, the 30 before from a phone app.
S = usual(); Object.keys(S.days).forEach(function (d) { if (d < ago(29)) { S.days[d].src = 'hc'; S.days[d].sleepSource = 'com.example.sleep'; } else S.days[d].sleepSource = 'ring'; });
A = app(S, { clock: { now: NOON } }); A.tab('trends'); A.click('vopen', 'sleep:total');
check('a change of source is not reported as a change in sleep', /Nothing recorded in the previous 30 days to compare with yet\./.test(A.text()) && !/than the 30 days before/.test(A.text()), A);
check('and the comparison says what was left out', /Both periods use only nights from the ring; \d+ from another source are left out\./.test(A.text()), A);
S = usual();
Object.values(S.days).forEach(r => { r.stepsSource='com.google.android.apps.fitness'; r.activeCalSource='ring'; r.activeCal=300; });
A = app(S, { clock: { now: NOON } }); A.tab('trends'); A.click('vopen','activity:activeCal');
check('calorie comparisons use the calorie source even when steps came from Fit', /Both periods use only days from the ring\./.test(A.text()), A);
// The overview and the opened chart must agree even after a change of source or a partial day.
{
  const s = usual();
  Object.keys(s.days).forEach(d => {
    const r = s.days[d], other = d === ago(1) || d === ago(2);
    r.activeCalSource = other ? 'hc' : 'ring';
    r.activeCal = d === DAY ? 20 : other ? 990 : 420;
  });
  const a = app(s, { clock: { now: NOON } });
  a.tab('trends');
  a.click('vusual');
  check('the week leaves out the partial day and other source', /420 active calories a day/.test(a.text()),a);
  a.click('vtab','metrics');
  a.click('vall');
  check('pinned calories omit today and other sources', /Active calories<b>420 kcal/.test(a.html()), a);
  a.click('vopen', 'activity:activeCal');
  check('the detailed average agrees', /420 kcal average/.test(a.text()), a);
  a.click('vcmp');
  check('Back dismisses comparison before leaving the chart', a.back() && /class="tchart"/.test(a.html()) && !/role="dialog"/.test(a.html()), a);
  s.trendPins = [];
  const b = app(s, { clock: { now: NOON } }); b.tab('trends'); b.click('vtab','metrics'); b.click('vall');
  check('removing every pin offers a way back without silently restoring defaults', /tap its star/.test(b.text()) && /data-act="vgrp"/.test(b.html()) && !/class="ptile"/.test(b.html()), b);
}
// Thin data.
A = app(nights(fresh(), DAY, 2), { clock: { now: NOON } }); A.tab('trends');
check('0.97: two scored days give no average and nothing to work on', /Readiness – 2 of 7 days/.test(A.text()) && /This fills in after 4 days with a score\. You have 2 in the last 7\./.test(A.text()) && !/class="pt-gain"/.test(A.html()) && clean(A), A);
A.click('vusual');
check('two readings do not produce a weekly change',/2 nights recorded so far\. An average needs 3\./.test(A.text()) && !/than usual/.test(A.text()),A);
A.click('vtab','metrics');
A.click('vall');
check('sparse readings are dated instead of charted as an average', /Latest ·/.test(A.text()) && !/class="pin-chart"/.test(A.html()), A);
A.click('vopen', 'sleep:total');
check('two nights are not a trend: it says so instead of drawing one', /Only 2 nights with time asleep recorded in these 30 days yet\. A chart needs at least 3\./.test(A.text()) && count(A, /class="tchart"/g) === 0 && clean(A), A);
// Logged days only, no ring.
S = fresh(); for (var i = 0; i < 6; i++) LS.add(S, 'food', { name: 'Oats', kcal: 300 }, { at: ago(i) + 'T08:00' });
A = app(S, { clock: { now: NOON } }); A.tab('trends'); A.click('vtab','metrics');
check('no ring at all: Explore has the topic that was logged and names the empty ones', /data-act="vtopic" data-id="food"/.test(A.html()) && !/data-act="vtopic" data-id="sleep"/.test(A.html()) && /Nothing recorded yet for sleep/.test(A.text()) && clean(A), A);
A.click('vall'); A.click('vgrp', 'food');
check('and what was logged has its numbers', /data-act="vopen" data-id="food:kcal"><span class="tn">Calories<\/span>.*?<b class="tvv">300/.test(A.html()), A);

/* ---------- 0.97: the new Trends ---------- */
{
  // Walks every third day, with clearly more steps on those days, and a week that falls short of the goal.
  const ws = usual();
  for (let i = 0; i < 56; i++) {
    const r = ws.days[ago(i)]; if (!r) continue;
    r.steps = (i % 3 === 1 ? 7600 : 3900) + (i % 4) * 100;
    if (i % 3 === 1) LS.add(ws, 'cardio', { activity: 'Walk', min: 30 }, { at: ago(i) + 'T17:00' });
    // Enough training that steps are what is left to gain.
    LS.add(ws, 'cardio', { activity: 'Bike', min: 35, effort: 9 }, { at: ago(i) + 'T07:00' }); LS.add(ws, 'workout', { name: 'Strength training', min: 20 }, { at: ago(i) + 'T07:40' });
  }
  const a = app(ws, { clock: { now: NOON } }); a.tab('trends');
  check('0.97: steps cost points, with the walk days against the others as bars', /Walk about [\d,]+ more steps a day Days with a logged walk go further\. \+\d+ Movement Walk logged 7,\d+ No walk 4,\d+ \d+ and \d+ days/.test(a.text()) && clean(a), a);
  check('0.97: at most one card for each score, the biggest gain first', (() => { const g = [...a.html().matchAll(/class="pt-gain"[^>]*data-id="(\w+)"[^>]*><b>\+(\d+)<\/b>/g)].map(m => [m[1], +m[2]]); return g.length > 0 && g.length <= 3 && new Set(g.map(x => x[0])).size === g.length && g.every((x, i) => !i || g[i - 1][1] >= x[1]) && g.every(x => x[1] >= 3); })(), a);
  // Today's Movement is not over: changing it changes nothing here.
  const tile = B => /<button[^>]*data-act="vpts" data-id="activity"[\s\S]*?<\/button>/.exec(B.html())[0];
  const later = JSON.parse(JSON.stringify(ws)); later.days[DAY].steps = 22000; later.days[DAY].activeCal = 1500;
  const b = app(later, { clock: { now: NOON } }); b.tab('trends');
  check('0.97: today\'s unfinished movement is left out of the Movement tile', tile(a) === tile(b), b);
  // The sheet lists every part, and they add up to the score.
  ['readiness', 'sleep', 'activity'].forEach(k => {
    a.click('vpts', k);
    const sheet = a.html().slice(a.html().indexOf('class="sheetwrap')), rows = [...sheet.matchAll(/<em><b>(\d+)<\/b> of (\d+)<\/em>/g)], cap = /class="pt-part cap"[\s\S]*?<b>−(\d+)<\/b>/.exec(sheet), total = +/(\d+) of 100 points/.exec(sheet)[1];
    check('0.97: the parts of ' + k + ' add up to its score and to 100', rows.length >= 2 && rows.reduce((t, m) => t + +m[2], 0) === 100 && rows.reduce((t, m) => t + +m[1], 0) - (cap ? +cap[1] : 0) === total, a);
    check('0.97: back closes the points of ' + k, a.back() === true && !/class="sheetwrap/.test(a.html()) && /Costing You Points/.test(a.text()), a);
  });
  // The reminder fills in a habit; nothing is saved until the person saves it, and then the card says it is set.
  const rem = /data-act="vrem" data-id="(\d+\|[^"]+)"/.exec(a.html())[1], before = a.st().habits ? a.st().habits.length : 0;
  a.click('vrem', rem);
  check('0.97: Remind me opens a habit filled in, and saves nothing yet', /id="hf-name"[^>]*value="Go for a walk"/.test(a.html()) && (a.st().habits ? a.st().habits.length : 0) === before, a);
  // Older links keep working.
  a.tab('trends');
  a.click('vtab', 'overview'); check('0.97: an old link to Overview opens Points', /Costing You Points/.test(a.text()), a);
  a.click('vtab', 'metrics'); check('0.97: an old link to Metrics opens Explore', /data-act="vtopic"/.test(a.html()), a);
  a.click('vbrowse'); a.click('vopen', 'sleep:total');
  check('0.98: picking from the list opens its chart and shows the goal', /<h2>Time asleep<\/h2>/.test(a.html()) && !/id="tlist"/.test(a.html()) && /data-act="vback"/.test(a.html()) && /goal/.test(a.text()) && count(a, /class="tchart"/g) === 1, a);
  a.click('vaffects', 'total');
  check('0.97: What affects it opens the comparisons for that metric', /What goes with time asleep/.test(a.text()) && /data-id="patterns" class="on"/.test(a.html()), a);
  check('0.97: and back returns to its chart', a.back() === true && /<h2>Time asleep<\/h2>/.test(a.html()) && /data-id="explore" class="on"/.test(a.html()), a);
  check('0.100: and back again to the full list it was picked from', a.back() === true && /id="tlist"/.test(a.html()), a);
  a.click('vtab', 'points'); a.click('vtab', 'explore');
  check('0.97: reading Trends saves nothing in the log', JSON.stringify(a.st().log) === JSON.stringify(ws.log), a);
  // Sample data has points, but never a comparison or a reminder.
  const smp = JSON.parse(JSON.stringify(ws)); smp.sample = true;
  const c = app(smp, { clock: { now: NOON } }); c.tab('trends');
  check('0.97: sample data shows no personal comparison and offers no reminder', /Personal comparisons stay off with sample data\./.test(c.text()) && !/data-act="vrem"/.test(c.html()) && !/Walk logged/.test(c.text()) && !/Working For You/.test(c.text()) && clean(c), c);
  // A phone that counts no steps.
  const ns = JSON.parse(JSON.stringify(ws)); Object.values(ns.days).forEach(r => { delete r.steps; delete r.stepsSource; });
  const d = app(ns, { clock: { now: NOON } }); d.tab('trends');
  check('0.97: with no steps from anywhere nothing suggests more of them', !/more steps/.test(d.text()) && clean(d), d);
  d.click('vpts', 'activity'); check('0.97: nor lists them as missing', !/steps/i.test(d.text().split('of 100 points')[1] || ''), d);
}

/* ---------- Settings: a header button, and back goes where you came from ---------- */
A = app(usual(), { clock: { now: NOON } });
A.click('settings');
check('the gear on Today opens Settings', /Settings/.test(A.text()) && /Goals and units/.test(A.text()), A);
A.click('setback');
check('its back button returns to Today', /class="sk-tiles"/.test(A.html()), A);
A.click('mopen', 'roadmap'); A.click('settings'); A.click('xset', 'you');
check('a Settings page opened from the Roadmap', /Goals and units/.test(A.text()), A);
check('Android back: the Settings list, then the Roadmap again', A.back() === true && /Export and backup/.test(A.text()) && A.back() === true && /One focus/.test(A.text()), A);
A.tab('trends'); A.click('settings');
check('from Settings, back returns to Trends', A.back() === true && /Costing You Points/.test(A.text()), A);
A.click('settings'); A.tab('today');
check('a tab tap from Settings just goes to that tab', /class="sk-tiles"/.test(A.html()), A);
A.click('ringcard');
check('the freshness line opens the ring page, and back returns to Today', /Ring/.test(A.text()) && A.back() === true && A.back() === true && /class="sk-tiles"/.test(A.html()), A);

/* ---------- offline: nothing here needs a network ---------- */
A = app(usual(), { native: true, clock: { now: NOON } });
['today', 'log', 'habits', 'trends', 'today'].forEach(function (t) { A.tab(t); check('with no network and no Health Connect, the ' + t + ' tab opens', A.html().length > 200 && clean(A), A); });
A.click('mopen', 'roadmap');
check('and the Roadmap', /One focus/.test(A.text()) && clean(A), A);
check('no script reaches for the network in these views', !/fetch\(|XMLHttpRequest|https?:\/\//.test(fs.readFileSync(path.join(web, 'js', 'clear.js'), 'utf8') + fs.readFileSync(path.join(web, 'js', 'roadmap.js'), 'utf8')));

/* ---------- 3 AM: a new day starts unknown (0.37: the day turns at 3 AM, as in Habits) ---------- */
var clock = { now: new Date(2026, 11, 13, 23, 58).getTime() };
S = usual(); S.days[DAY].steps = 9100; S.stepsAt = DAY + 'T21:15';
A = app(S, { clock: clock });
check('two minutes to midnight: today is still Dec 13', /Sunday, Dec 13/.test(A.text()) && (A.click('bsheet', 'move'), /9,100 of/.test(A.text())) && (A.click('bclose'), true) && /<b class="sk-num">\d+<\/b>/.test(A.html()), A);
clock.now = new Date(2026, 11, 14, 0, 2).getTime();
A.click('bsheet', 'mode'); A.click('bclose');
check('just after midnight it is still Dec 13, the same day as Habits', /Sunday, Dec 13/.test(A.text()) && (A.click('bsheet', 'move'), /9,100 of/.test(A.text())) && (A.click('bclose'), true), A);
clock.now = new Date(2026, 11, 14, 3, 2).getTime();
A.click('bsheet', 'mode'); A.click('bclose');
check('two minutes past 3 AM: Today is Dec 14', /Monday, Dec 14/.test(A.text()), A);
// 0.58: readiness and sleep wait for the night; Movement carries most of yesterday into the new day's rolling 24 hours.
check('the new day has no readiness or sleep score yet, and Movement starts from yesterday', /class="sk-hero sk-on-art none"/.test(A.html()) && count(A, /<b class="sk-num none">–<\/b>/g) === 1 && /Movement<\/span><span class="sk-tv"><b class="sk-num">\d+</.test(A.html()) && /The newest night is Yesterday/.test(A.text()), A);
check('and no steps yet, not yesterday\'s 9,100', /No active kcal yet/.test(A.text()) && !/9,100/.test(A.text()) && !/calories updated at/.test(A.text()), A);
A.click('prev');
check('yesterday is one step back, whole', /Yesterday/.test(A.text()) && /9,100 steps/.test(A.text()), A);
A.tab('trends'); A.click('vopen', 'activity:steps');
check('after midnight, yesterday counts as a full day in Trends', /Last 30 days · Nov 14–Dec 13/.test(A.text()) && !/Today is left out/.test(A.text()), A);
// The roadmap's week turns over on its own day.
clock = { now: new Date(2026, 11, 17, 23, 59).getTime() };
S = usual(); S.weekFocus = { week: '2026-12-14', k: 'steps' }; // the same measure on both sides of midnight
A = app(S, { clock: clock }); A.click('mopen', 'roadmap'); A.click('mopen','rmfull');
var nextWk = (A.html().match(/<span>Next week<\/span><b>([\d,]+)<\/b>/) || [])[1];
clock.now = new Date(2026, 11, 18, 3, 1).getTime();
A.click('mrmphase', 0);
check('at the end of the roadmap week, next week\'s planned target becomes this week\'s', !!nextWk && new RegExp('<span>This week</span><b>' + nextWk + '</b>').test(A.html()) && /this week is Dec 18–24/.test(A.text()) && /Week 4 of 6/.test(A.text()), A);

/* The Sunday review belongs to the ending week. Next week's choice is scheduled. */
{
  const s = usual(), start = ago(6), next = HB.addDays(DAY,1);
  s.weeklyGoals = {[start]:{key:'walk'},[ago(13)]:{key:'walk'}};
  for (const i of [1,2,7,8]) LS.add(s,'cardio',{activity:'Walk',min:15},{at:ago(i)+'T12:30'});
  const a=app(s,{clock:{now:NOON}});
  a.click('mopen','roadmap');
  check('two saved walking days, no competing projections',/2 of 3 walks done/.test(a.text()) && !/Peak|phase|Next week/.test(a.text()),a);
  a.click('mgoalsize','small');
  check('a lighter day offers five minutes with no workout logged',/Start 5-minute walk/.test(a.text()) && !a.st().workout,a);
  a.click('mgoalmark');
  check('manually finishing adds a day, not a workout',/Goal met for the week/.test(a.text()) && !LS.forDay(a.st(),DAY).length,a);
  a.click('mgoalmark');
  check('undo removes only the checkmark',/2 of 3/.test(a.text()),a);
  a.click('mgoalstart');
  check('the real walk timer opens with the selected goal',a.st().workout?.goalMin===5 && a.st().workout.activity==='Walk',a);
  a.ctx.Lumen._wShift(310000); a.click('fwend'); a.click('fwsave');
  a.tab('today'); a.click('mopen','roadmap');
  check('a completed short walk counts in full',/3 of 3 walks done/.test(a.text()) && /Counted from your log/.test(a.text()),a);
  a.click('mopen','week');
  check('review uses distinct days from the two calendar weeks', /You did all 3 walks/.test(a.text()) && /1 more than the week before/.test(a.text()) && /Keep the same goal/.test(a.text()),a);
  a.click('mgoalkeep');
  check('keep schedules the same focus for Monday',a.st().weeklyGoals[next].key==='walk' && !a.st().weeklyGoals[next].done,a);
  a.click('mgoalchange'); a.click('mgoalchoose','protein');
  check('switching next week leaves this week intact',a.st().weeklyGoals[next].key==='protein' && a.st().weeklyGoals[start].key==='walk' && /You did all 3 walks/.test(a.text()),a);
  const b=app(a.st(),{clock:{now:NOON+86400000}});
  b.click('mopen','roadmap');
  check('Monday brings the new goal and a fresh tally',/Add protein at breakfast/.test(b.text()) && /0 of 3 days done/.test(b.text()),b);
  b.click('mopen','week');
  check('Monday review still looks at Sunday and shows the scheduled choice',/You did all 3 walks/.test(b.text()) && /This week Add protein at breakfast/.test(b.text()),b);
  b.back(); b.click('mgoalstart');
  check('breakfast shortcut opens the diary for breakfast',/Add breakfast/.test(b.text()),b);
}
{
  const s=fresh();
  const a=app(s,{clock:{now:NOON}});
  a.click('mopen','roadmap'); a.click('mgoalchange');
  check('Back closes the chooser before leaving This week',a.back() && /One focus/.test(a.text()),a);
  a.click('mopen','week');
  check('missing readings produce no invented change',count(a,/More data needed/g)===2 && !/You did all/.test(a.text()),a);
  const light=usual(); light.gear={day:DAY,mode:'mvd'}; light.weeklyGoals={[ago(6)]:{key:'walk'}};
  const b=app(light,{clock:{now:NOON}}); b.click('mopen','roadmap');
  check('a low energy day defaults to the shorter version',/Start 5-minute walk/.test(b.text()),b);
  b.click('mgoalsize','full');
  check('choosing the full version still works',/Start 10-minute walk/.test(b.text()),b);
  // Already active: six 30-minute stair sessions in the last four weeks, and no saved week yet.
  const fit=usual(); for (const i of [2,5,9,12,16,20]) LS.add(fit,'cardio',{activity:'Stairs',min:30},{at:ago(i)+'T17:00'});
  const f=app(fit,{clock:{now:NOON}}); f.click('mopen','roadmap');
  check('an active person is not sent back to a 10-minute walk',/Keep your cardio going/.test(f.text()) && !/Walk after lunch/.test(f.text()) && /Choose a 30-minute session/.test(f.text()),f);
  f.click('mopen','week'); f.click('mgoallight');
  const nx=f.st().weeklyGoals[HB.addDays(DAY,1)] ;
  check('the review can choose a lighter week, saved with the same focus',!!nx && nx.light===true && nx.chosen===true,f);
  light.restDays={[DAY]:true};
  const c=app(light,{clock:{now:NOON}}); c.click('mopen','roadmap');
  check('a rest day never prompts a workout',/Taking a break/.test(c.text()) && !/mgoalstart/.test(c.html()),c);
}

/* ---------- upgrade: a state saved by 0.27 opens, and nothing in it is lost ---------- */
function old027() {
  var S = usual(); delete S.stepsAt; delete S.calAt;
  S.roadmap.daily = { steps: 6500, sleep: 7 }; S.weekFocus = { week: '2026-12-07', k: 'steps' }; S.gear = { day: ago(1), mode: 'push' }; S.restDays = {}; S.restDays[ago(4)] = true;
  S.goals.weightLb = 170; S.units = 'us';
  LS.saveItem(S, 'habit', { name: 'Evening walk' }); LS.saveItem(S, 'supplement', { name: 'Example supplement', tod: 'morning', dose: 1, unit: 'tablet' });
  LS.add(S, 'food', { name: 'Example lunch', kcal: 400, protein: 25 }, { at: ago(1) + 'T12:00' });
  LS.add(S, 'metric', { name: 'ApoB', value: 82, unit: 'mg/dL', method: 'lab', reference: '<90' }, { at: ago(20) + 'T09:00' });
  LS.add(S, 'weight', { kg: 77.1 }, { at: ago(2) + 'T07:00' });
  LS.add(S, 'mood', { energy: 3, stress: 2 }, { at: ago(1) + 'T08:00', src: 'morning' });
  LS.add(S, 'cardio', { activity: 'Walk', min: 30 }, { at: ago(3) + 'T17:00' });
  return S;
}
var before = old027();
A = app(JSON.parse(JSON.stringify(before)), { native: true, clock: { now: NOON } });
check('a 0.27 state opens on the new Today', /class=\"sk-tiles\"/.test(A.html()) && /\d+ \/ [\d,]+ kcal/.test(A.text()) && clean(A), A);
check('with no saved calorie time, nothing claims when calories were updated', !/calories updated at/.test(A.text()), A);
A.click('mopen', 'roadmap'); A.click('mopen','rmfull');
check('its roadmap carries on in the same week', /Week 3 of 6/.test(A.text()) && A.st().roadmap.start === before.roadmap.start, A);
A.click('mopen', 'rmfull');
check('and its lab result is still in Labs with its value and unit', /ApoB · 82 mg\/dL/.test(A.text()), A);
A.tab('trends'); A.tab('log'); A.tab('habits'); A.tab('today');
A.click('bsheet', 'mode'); A.click('mmode', 'mvd'); // any change, so the app saves
var after = A.st();
check('every log entry is exactly as it was', JSON.stringify(after.log) === JSON.stringify(before.log) && after.log.length === 5, A);
check('every day record is exactly as it was', JSON.stringify(after.days) === JSON.stringify(before.days), A);
check('items, goals, units and the roadmap baseline are untouched', JSON.stringify(after.items) === JSON.stringify(before.items) && JSON.stringify(after.goals) === JSON.stringify(before.goals) && after.units === 'us' && JSON.stringify(after.roadmap.base) === JSON.stringify(before.roadmap.base) && after.v === before.v, A);
check('the lab entry keeps its original value, unit, method and reference', (function () { var e = after.log.filter(function (x) { return x.type === 'metric'; })[0]; return e.value === 82 && e.unit === 'mg/dL' && e.method === 'lab' && e.reference === '<90' && e.day === ago(20); })(), A);
check('exports still carry the log', LS.files(after).some(function (f) { return /Example lunch/.test(f.text); }) && LS.files(after).some(function (f) { return /ApoB/.test(f.text); }));

/* ---------- backup and restore ---------- */
(async function () {
  var src = old027();
  src.gearHistory = {[ago(1)]:'push',[ago(3)]:'mvd'};
  src.weeklyGoals = {[ago(6)]:{key:"walk",done:{walk:{[ago(2)]:true}}}};
  src.foodComplete = {[ago(1)]:true};
  src.weekFocus.trial = {k:'steps',start:ago(6),text:'Walk after lunch'};
  const removed=LS.add(src,'water',{ml:123},{at:ago(2)+'T12:00'});
  LS.remove(src,removed.id);
  src.stepsAt = DAY + 'T10:40';
  // 34.3: the rest of what a backup must carry, synthetic only.
  src.units = 'us';
  src.combos = [{ id: 'c1', name: 'Example breakfast', items: ['f1'], portions: [{ id: 'f1', qty: 1 }] }];
  src.care = { skin: { morning: ['Cleanser'] }, remind: { morning: 450 } };
  src.widgetApplied = ['receipt-1', 'receipt-2'];
  src.away = { from: ago(30), to: ago(28), tags: ['Travel'], mute: [] };
  src.wTemplates = [{ id: 't1', name: 'Upper', ex: [{ exercise: 'Row', variant: 'Cable', mode: 'total' }] }];
  LS.add(src, 'sexual', { with: 'solo' }, { at: ago(4) + 'T22:00' });
  LS.add(src, 'stool', { bristol: 4 }, { at: ago(4) + 'T08:00' });
  const lift = LS.add(src, 'strength', { exercise: 'Row', variant: 'Cable', mode: 'total', sets: [{ reps: 8, kg: 40 }] }, { at: ago(5) + 'T18:00' });
  LS.update(src, lift.id, { sets: [{ reps: 8, kg: 42.5 }, { reps: 6, kg: 42.5 }] });
  var B = app(JSON.parse(JSON.stringify(src)), { native: true, clock: { now: NOON } });
  B.click('settings'); B.click('xset', 'export'); B.click('backup');
  check('a backup holds the whole state', !!B.backup && JSON.stringify(JSON.parse(B.backup).state.log) === JSON.stringify(src.log) && JSON.parse(B.backup).lumenBackup === 1, B);
  await B.cb(B.backupCb, { ok: true });
  var text = B.backup;
  var C = app(nights(fresh(), DAY, 3), { native: true, clock: { now: NOON } });
  C.click('settings'); C.click('xset', 'export'); C.click('restore');
  await C.cb(C.openCb, { ok: true, text: text });
  var got = C.st();
  check('restore retains trials, mode history, food confirmation and deletions', got.weekFocus.trial.text==='Walk after lunch' &&
    got.gearHistory[ago(3)]==='mvd' && got.foodComplete[ago(1)] && got.log.some(x=>x.id===removed.id && x.del), C);
  check('restoring it on another phone brings every entry and day back', JSON.stringify(got.log) === JSON.stringify(src.log) && JSON.stringify(got.days) === JSON.stringify(src.days) && JSON.stringify(got.items) === JSON.stringify(src.items), C);
  {
    const norm = x => { const o = JSON.parse(JSON.stringify(x)); delete o.exportAuto; delete o.ghAuto; return o; };
    const a = norm(got), b = norm(JSON.parse(text).state), diff = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(k => JSON.stringify(a[k]) !== JSON.stringify(b[k]));
    check('a restored backup equals the original except the automatic exports it pauses: ' + diff.join(','), !diff.length, C);
    check('and those exports are off after restoring', !got.exportAuto && !got.ghAuto, C);
  }
  check('with the roadmap, the week\'s focus and the step time', got.roadmap.start === src.roadmap.start && JSON.stringify(got.roadmap.base) === JSON.stringify(src.roadmap.base) && got.weekFocus.k === 'steps' && got.stepsAt === src.stepsAt, C);
  check('and lands on Today with the restored numbers', /class=\"sk-tiles\"/.test(C.html()) && /\d+ \/ [\d,]+ kcal/.test(C.text()) && clean(C), C);
  C.click('mopen', 'roadmap'); C.click('mopen','rmfull');
  check('the Roadmap is the restored one', /Foundation/.test(C.text()) && /Week 3 of 6/.test(C.text()), C);
  C.tab('trends');
  C.click('vopen', 'sleep:total');
  check('Trends reads the restored nights', /26 of 30 nights recorded/.test(C.text()), C);
  C.click('settings'); C.click('restore-undo');
  check('undo puts the three nights back', Object.keys(C.st().days).length === 3 && !C.st().roadmap, C);
  await C.cb(-1, {});
  C.click('settings'); C.click('xset', 'export'); C.click('restore');
  await C.cb(C.openCb, { ok: true, text: '{"lumenBackup":1,"state":{"days":{"not-a-day":{}}}}' });
  check('a broken backup is refused and nothing changes', Object.keys(C.st().days).length === 3 && /not a readable Lumen backup/.test(C.els.toast.textContent), C);

  /* ---------- sync: when the steps last changed ---------- */
  var s4 = nights(fresh(), DAY, 20); delete s4.days[DAY].steps;
  var D = app(s4, { native: true, hc: true, clock: { now: NOON } });
  check('Health Connect is asked for steps on opening', !!D.readId, D);
  var steps = {}; steps[DAY] = { phone: [4321, 2] };
  await D.cb(D.readId, { ok: true, steps: steps });
  check('new steps are saved with the time they arrived', D.st().days[DAY].steps === 4321 && D.st().stepsAt === DAY + 'T10:42', D);
  D.tab('today');
  check('and the Movement sheet on Today shows the new steps', (D.click('bsheet', 'move'), /4,321 of/.test(D.text())) && (D.click('bclose'), true), D);
  var s5 = nights(fresh(), DAY, 20); delete s5.days[DAY].activeCal; delete s5.days[DAY].steps;
  var E5 = app(s5, { native: true, hc: true, clock: { now: NOON } });
  var kc = {}; kc[DAY] = { 'com.ouraring.oura': [187.4, 3] };
  await E5.cb(E5.readId, { ok: true, activeCal: kc });
  E5.tab('today');
  check('active calories from Health Connect fill the Today bar and stamp their time', E5.st().days[DAY].activeCal === 187 && E5.st().calAt === DAY + 'T10:42' &&
    /187 \/ [\d,]+ kcal/.test(E5.html().split('data-ring="activity"')[1].split('</button>')[0]), E5);

  /* ---------- 37.2 repeat from another day ---------- */
  var sb = fresh(), yd = ago(1), tap = function (X) { X.els.toast.onclick({ target: { getAttribute: function () { return '1'; } } }); X.flush(); };
  var bf = LS.add(sb, 'food', { name: 'Oats', qty: 2, unit: 'bowl', kcal: 600, meal: 'breakfast' }, { at: yd + 'T07:30' });
  var bw = LS.add(sb, 'water', { ml: 350 }, { at: yd + 'T07:50' });
  var bd = LS.add(sb, 'food', { name: 'Rice bowl', qty: 1, unit: 'plate', kcal: 700, meal: 'dinner' }, { at: yd + 'T19:10' });
  LS.add(sb, 'water', { ml: 500 }, { at: yd + 'T15:00' });
  var bs = LS.add(sb, 'supplement', { name: 'Magnesium', dose: 200, unit: 'mg' }, { at: yd + 'T08:00' });
  LS.add(sb, 'supplement', { name: 'Zinc', dose: 15, unit: 'mg', skipped: true }, { at: yd + 'T08:00' });
  LS.add(sb, 'food', { name: 'Soup', qty: 1, unit: 'bowl', kcal: 250, meal: 'lunch' }, { at: ago(5) + 'T12:10' });
  var keep = LS.add(sb, 'water', { ml: 250 }, { at: DAY + 'T09:00' });
  var E = app(sb, { clock: { now: NOON } }); E.tab('log');
  var todays = function () { return E.st().log.filter(function (x) { return !x.del && x.day === DAY; }); };
  var ticked = function () { return count(E, /aria-checked="true"/g); };
  if (/data-act="lall"[^>]*aria-expanded="false"/.test(E.html())) E.click('lall');
  check('Log offers Repeat from another day', /data-act="lbun"/.test(E.html()), E);
  E.click('lbun');
  check('the preview lists that day by meal, water and supplements, and leaves out a skipped dose', /Repeat from another day/.test(E.text()) && /Yesterday/.test(E.text()) && /Breakfast Oats/.test(E.text()) &&
    /Dinner Rice bowl/.test(E.text()) && /Supplements and meds/.test(E.text()) && /Magnesium/.test(E.text()) && !/Zinc/.test(E.text()) && clean(E), E);
  check('for a copy made now, this meal and the water around it start ticked; nothing else', ticked() === 2 && /Add 2 entries/.test(E.text()), E);
  check('supplements and meds never start ticked', /Not ticked for you\. Tick a dose only if you took it\./.test(E.text()) && new RegExp('aria-checked="false" data-act="lbunpick" data-id="' + bs.id + '"').test(E.html()), E);
  check('opening the preview saves nothing', todays().length === 1, E);
  E.click('lbunpick', bs.id);
  check('each row has its own tick', ticked() === 3 && /Add 3 entries/.test(E.text()), E);
  E.click('lbungo');
  var got = todays().filter(function (x) { return x.id !== keep.id; });
  check('the ticked set is saved together at the current time, with its quantities and units', got.length === 3 && got.every(function (x) { return x.at === DAY + 'T10:42'; }) &&
    got.some(function (x) { return x.type === 'food' && x.name === 'Oats' && x.qty === 2 && x.unit === 'bowl' && x.kcal === 600 && x.meal === 'breakfast'; }) &&
    got.some(function (x) { return x.type === 'water' && x.ml === 350; }) && got.some(function (x) { return x.type === 'supplement' && x.name === 'Magnesium' && x.dose === 200 && !x.skipped; }), E);
  check('the copies are new entries and the originals stay', got.every(function (x) { return [bf.id, bw.id, bs.id].indexOf(x.id) < 0; }) && E.st().log.filter(function (x) { return !x.del && x.day === yd; }).length === 6, E);
  E.click('lbungo');
  check('a second tap adds nothing', todays().length === 4, E);
  tap(E);
  check('one Undo takes back exactly that set', todays().length === 1 && todays()[0].id === keep.id && E.st().log.filter(function (x) { return !x.del && x.day === yd; }).length === 6, E);
  E.click('lbun'); E.click('lbunmode', 'same');
  check('with the old clock times, anything later than now can\'t be ticked', /Rice bowl Later than now/.test(E.text()) && ticked() === 2, E);
  E.click('lbunpick', bd.id); E.click('lbungo');
  got = todays().filter(function (x) { return x.id !== keep.id; });
  check('and is not added', got.length === 2 && got.map(function (x) { return x.at.slice(11); }).sort().join() === '07:30,07:50', E);
  tap(E);
  E.click('lbun'); E.click('lbunno');
  check('cancel closes the preview and saves nothing', !/Repeat from another day Copies/.test(E.text()) && todays().length === 1, E);
  E.click('lbun'); E.back();
  check('the back button closes it too', /data-act="lbun"/.test(E.html()) && !/data-act="lbungo"/.test(E.html()), E);
  E.click('lday', ago(3)); E.click('lbun');
  check('on an earlier day each copy keeps its clock time', /Each copy keeps the clock time it had on/.test(E.text()) && /Lunch Soup/.test(E.text()) && ticked() === 1, E);
  E.click('lbungo');
  check('and lands on that day', E.st().log.filter(function (x) { return !x.del && x.day === ago(3) && x.name === 'Soup' && x.at === ago(3) + 'T12:10'; }).length === 1, E);
  // One entry that can't be saved: none of the set is.
  var sbad = JSON.parse(JSON.stringify(sb)); sbad.log.filter(function (x) { return x.id === bw.id; })[0].ml = 0;
  E = app(sbad, { clock: { now: NOON } }); E.tab('log'); E.click('lbun'); E.click('lbungo');
  check('if one of the set can\'t be saved, none is, and the preview stays open', todays().length === 1 && /data-act="lbungo"/.test(E.html()) && /Nothing was added/.test(E.els.toast.innerHTML + E.els.toast.textContent), E);

  /* ---------- 37.5 wrong-unit fix ---------- */
  var su = fresh(); su.units = 'us';
  var u1 = LS.add(su, 'weight', { kg: 80 / 2.2046226218 }, { at: DAY + 'T07:00' }), u2 = LS.add(su, 'water', { ml: 500 }, { at: DAY + 'T08:00' }), u3 = LS.add(su, 'weight', { kg: 81 / 2.2046226218 }, { at: DAY + 'T07:05' });
  var F = app(su, { clock: { now: NOON } }); F.tab('log');
  var kgOf = function (id) { return F.st().log.filter(function (x) { return x.id === id; })[0].kg; };
  F.click('lbulk', 'unit'); F.click('lbulkpick', u1.id); F.click('lbulkpick', u2.id); F.click('lbulkpick', u3.id);
  check('the fix offers only units the picked entries have', /kg, not lb/.test(F.text()) && /lb, not kg/.test(F.text()) && /ml, not fl oz/.test(F.text()) && !/cm, not in/.test(F.text()), F);
  F.click('lbulkunit', 'kg:metric');
  check('the preview shows each old and new value and what is left alone', /Was 80 lb\. Becomes 80 kg \(176\.4 lb\)/.test(F.text()) && /Was 81 lb\. Becomes 81 kg/.test(F.text()) &&
    /2 entries change; 1 picked entry has no value in that unit and stays as it is/.test(F.text()) && clean(F), F);
  check('the preview changes nothing', kgOf(u1.id) === u1.kg, F);
  F.click('lbulkfix');
  check('confirming fixes the weights and leaves the water alone', kgOf(u1.id) === 80 && kgOf(u3.id) === 81 && F.st().log.filter(function (x) { return x.id === u2.id; })[0].ml === 500, F);
  F.click('lbulkfix');
  check('a second tap changes nothing more', kgOf(u1.id) === 80, F);
  tap(F);
  check('Undo puts the old values back', kgOf(u1.id) === u1.kg && kgOf(u3.id) === u3.kg, F);
  var sbig = JSON.parse(JSON.stringify(su)); LS.add(sbig, 'weight', { kg: 190 }, { at: DAY + 'T07:10' });
  F = app(sbig, { clock: { now: NOON } }); F.tab('log'); F.click('lbulk', 'unit');
  F.st().log.forEach(function (x) { if (x.type === 'weight') F.click('lbulkpick', x.id); });
  F.click('lbulkunit', 'kg:metric');
  check('one value that would be out of range blocks the whole fix', /Weight would be out of range\. Nothing will change\./.test(F.text()) && !/data-act="lbulkfix"/.test(F.html()), F);
  F.click('lbulkfix');
  check('and nothing changed', kgOf(u1.id) === u1.kg, F);
  F.click('lbulkno');
  check('cancel leaves the Log as it was', !/The numbers were really in/.test(F.text()) && /data-act="lbulk"/.test(F.html()), F);

  /* ---------- 37.4 hiding a suggestion for good, and bringing it back ---------- */
  var sh = usual(); sh.items.habit.push({ id: 'hwalk', name: 'Evening walk', kind: 'check', days: 127, mod: 1 });
  var G = app(sh, { clock: { now: NOON } }); G.tab('today');
  var shownKey = function (X) { var m = /data-act="naskip" data-id="([^"]*)"/.exec(X.html()); return m ? m[1] : null; };
  var seenKeys = [], k1 = shownKey(G);
  check('Today has a next suggestion with Not today', !!k1, G);
  // Walk down the line with Not today until one that can be hidden for good shows up.
  while (k1 && (k1 === 'nacheck:' || k1 === 'qstart:setup') && seenKeys.length < 6) { seenKeys.push(k1); G.click('naskip', k1); k1 = shownKey(G); }
  check('a suggestion that can be hidden for good is in line', !!k1 && k1 !== 'nacheck:' && k1 !== 'qstart:setup', G);
  G.click('naskip', k1);
  check('Not today offers Never suggest in the message that follows', /Hidden until tomorrow/.test(G.els.toast.innerHTML) && />Never suggest</.test(G.els.toast.innerHTML) && shownKey(G) !== k1, G);
  tap(G);
  check('Never suggest saves it with a readable name', !!G.st().neverSuggest['next:' + k1] && G.st().neverSuggest['next:' + k1].label.length > 2 && G.st().neverSuggest['next:' + k1].at === DAY, G);
  var G2 = app(G.st(), { clock: { now: NOON + 864e5 } }); G2.tab('today');
  seenKeys.forEach(function (k) { if (shownKey(G2) === k) G2.click('naskip', k); });
  check('the next day it still does not come back', shownKey(G2) !== k1 && seenKeys.indexOf(shownKey(G2)) < 0, G2);
  G2.click('settings'); G2.click('xset', 'hidden');
  check('Settings lists what is hidden, with Show again', /Hidden suggestions/.test(G2.text()) && G2.text().indexOf(G.st().neverSuggest['next:' + k1].label) >= 0 && /data-act="xunhide"/.test(G2.html()) && clean(G2), G2);
  G2.click('xunhide', 'next:' + k1);
  check('Show again removes it from the list', !G2.st().neverSuggest['next:' + k1] && /Nothing is hidden/.test(G2.text()), G2);
  tap(G2);
  check('and its Undo hides it again', !!G2.st().neverSuggest['next:' + k1], G2);
  G2.click('xunhide', 'next:' + k1);
  G2.tab('today');
  check('once shown again, the suggestion is back in line', shownKey(G2) === k1, G2);
  // A safety prompt can't be hidden for good, even if an old state says so.
  var ssafe = usual(); LS.add(ssafe, 'mood', { energy: 3, stress: 3, issue: 'pain' }, { at: DAY + 'T08:00' }); ssafe.neverSuggest = { 'next:nacheck:': { label: 'x', at: DAY } };
  var G3 = app(ssafe, { clock: { now: NOON } }); G3.tab('today');
  check('a paused-progression prompt still shows', /progression is paused/.test(G3.text()), G3);

  /* ---------- 0.78: fixes and clearer wording ---------- */
  // Heart readings with a known spread: 44 to 56 ms, the same every five nights, so "normal range" is something the test controls.
  function steadyHeart(s, lastWeek) {
    for (var i = 0; i < 80; i++) { var r = s.days[ago(i)]; if (!r) continue; r.hrv = 50 + ((i % 5) - 2) * 3 + (i < 7 ? lastWeek : 0); }
    return s;
  }
  var W1 = app(steadyHeart(nights(fresh(), DAY, 80), -2), { clock: { now: NOON } }); W1.tab('trends'); W1.click('vusual');
  check('0.78: a dip of a few ms in HRV is not flagged on the week against your usual', !/Worth a look/.test(W1.text()) && !/HRV lower/.test(W1.text()) && clean(W1), W1);
  W1.click('vweek', 'hrv');
  check('0.78: the week page still says it, as within the normal range, in the neutral colour', /[2-4] ms lower than your usual, within your normal range/.test(W1.text()) && /class="verdict flat"/.test(W1.html()), W1);
  var W2 = app(steadyHeart(nights(fresh(), DAY, 80), -12), { clock: { now: NOON } }); W2.tab('trends');
  check('0.97: a drop of 12 ms or so costs Readiness points, and Points says so', /Help your HRV recover [^+]*\+\d+ Readiness/.test(W2.text()), W2);
  W2.click('vusual');
  check('0.78: it is outside the normal range, and leads the week against your usual', /Worth a look/i.test(W2.text()) && /HRV lower/.test(W2.text()), W2);
  W2.click('vweek', 'hrv');
  check('0.78: and its week page says so plainly', /1[2-4] ms lower than your usual(?!, within)/.test(W2.text()) && /class="verdict dn"/.test(W2.html()), W2);

  // Sleep debt against the person's own usual night, raised on Today only from 3 hours.
  function sleepOf(s, usualH, lastH) { for (var i = 0; i < 80; i++) { var r = s.days[ago(i)]; if (r) { r.total = (i < 14 ? lastH : usualH) * 3600; r.timeInBed = r.total + 1800; delete r.napMin; } } return s; }
  var D1 = app(sleepOf(nights(fresh(), DAY, 80), 7.5, 7.4), { clock: { now: NOON } }); D1.tab('today');
  check('0.78: two ordinary weeks are not a Sleep debt row on Today', !/Sleep debt/.test(D1.text()) && clean(D1), D1);
  var D2 = app(sleepOf(nights(fresh(), DAY, 80), 7.5, 6.5), { clock: { now: NOON } }); D2.tab('today');
  check('0.78: two short weeks are, in words that fit', /Sleep debt \d+h \d\dm short over two weeks · an earlier night or a nap pays it back/.test(D2.text()), D2);
  var D3s = sleepOf(nights(fresh(), DAY, 80), 8.6, 8.3); D3s.roadmap = undefined;
  var D3 = app(D3s, { clock: { now: NOON } }); D3.tab('today');
  check('0.78: a long sleeper a little under their usual is not in debt', !/Sleep debt/.test(D3.text()), D3);

  // The score sheets: Readiness keeps Movement's note out and both say where readings came from in words.
  var H1 = app(nights(fresh(), DAY, 40), { clock: { now: NOON } }); H1.tab('today');
  H1.ring('activity');
  check('0.78: the Movement sheet says which days it counts', /Counts the last 7 days/.test(H1.text()), H1);
  H1.ring('readiness');
  check('0.78: the Readiness sheet does not', !/Counts the last 7 days/.test(H1.text()) && /Heart readings HRV from the ring export\. Heart rate from the ring export\./.test(H1.text()) && !/unknown samples|source unknown/.test(H1.text()), H1);
  H1.ring('sleep');
  check('0.78: the Sleep sheet gives the goal and the source as two plain lines', /Sleep goal \d+h \d\dm/.test(H1.text()) && /Measured by The ring export/.test(H1.text()) && !/Personal plan/.test(H1.text()), H1);

  // Doses agree with the number wherever they are shown.
  check('0.78: doses agree with the number', LS.doseWords(2, 'capsule') === '2 capsules' && LS.doseWords(1, 'capsules') === '1 capsule' && LS.doseWords(1, 'tablet') === '1 tablet' && LS.doseWords(2, 'gummy') === '2 gummies' &&
    LS.doseWords(400, 'mg') === '400 mg' && LS.doseWords(2000, 'IU') === '2,000 IU' && LS.doseWords(undefined, 'mg') === '' && LS.doseWords(3, '') === '3');
  var P1s = nights(fresh(), DAY, 20); LS.saveItem(P1s, 'supplement', { name: 'Example capsules', tod: 'morning', dose: 2, unit: 'capsule' });
  var P1 = app(P1s, { clock: { now: NOON } }); P1.tab('log'); P1.click('fopen', 'events'); P1.click('fopen', 'supp');
  check('0.78: the supplement list says 2 capsules', /2 capsules/.test(P1.text()) && !/2 capsule(?!s)/.test(P1.text()), P1);

  /* ---------- 0.79: safety (crisis first, a statin with muscle symptoms, alcohol nights) ---------- */
  function fieldOf(A, id, v) { A.els[id] = el(id); A.els[id].value = v; }
  var K1 = app(nights(fresh(), DAY, 20), { clock: { now: NOON } });
  K1.tab('log'); K1.click('ladd', 'note'); fieldOf(K1, 'lf-text', 'Low again today. I keep thinking I want to end my life.'); K1.click('lsave');
  check('0.79: words about self-harm in a journal entry open the support page at once', /You don't have to carry this alone/.test(K1.text()) && /data-act="sf-call" data-id="988"/.test(K1.html()) && /data-act="sf-text" data-id="988"/.test(K1.html()) && /call 911/.test(K1.text()), K1);
  check('0.79: the entry is saved, and the page repeats none of it', K1.st().log.some(function (e) { return e.type === 'note' && /end my life/.test(e.text); }) && !/end my life/.test(K1.text()) && clean(K1), K1);
  check('0.79: no "logged · Undo" message repeats the words over it', !/end my life|Low again/.test(K1.els.toast.innerHTML + K1.els.toast.textContent), K1);
  check('0.79: that it showed is kept on this device only, never in the saved state', K1.store['lumen.support.v1'] === DAY && !/lumen\.support|supportDay|"support"/.test(K1.state), K1);
  K1.click('sf-close');
  check('0.79: closing it lands on Today with support first, ahead of the scores and the next step', /Support is here at any hour/.test(K1.text()) && K1.text().indexOf('Support is here at any hour') < K1.text().indexOf('Readiness') && !/carry this alone/.test(K1.text()), K1);
  K1.tab('log'); K1.click('ladd', 'caffeine'); fieldOf(K1, 'lf-mg', '80'); K1.click('lsave');
  check('0.79: a later, ordinary entry does not bring the page back', !/carry this alone/.test(K1.text()) && K1.st().log.some(function (e) { return e.type === 'caffeine'; }), K1);
  K1.tab('today'); K1.click('sf-hide');
  check('0.79: Hide puts the card away', !/Support is here at any hour/.test(K1.text()) && !K1.store['lumen.support.v1'], K1);
  K1.tab('log'); K1.click('ladd', 'note'); fieldOf(K1, 'lf-text', 'Still thinking about suicide tonight'); K1.click('lsave');
  check('0.79: and it shows again if it is written again', /You don't have to carry this alone/.test(K1.text()), K1);
  check('0.79: the back button closes it', K1.back() && !/carry this alone/.test(K1.text()), K1);
  var K2 = app(nights(fresh(), DAY, 20), { clock: { now: NOON } });
  K2.tab('log'); K2.click('ladd', 'cardio'); fieldOf(K2, 'lf-activity', 'Hill repeats'); fieldOf(K2, 'lf-min', '40'); fieldOf(K2, 'lf-note', 'that last climb made me want to die'); K2.click('lsave');
  check('0.79: a figure of speech in a workout note is left alone', !/carry this alone/.test(K2.text()) && !K2.store['lumen.support.v1'] && K2.st().log.some(function (e) { return e.type === 'cardio'; }), K2);
  K2.click('ladd', 'cardio'); fieldOf(K2, 'lf-activity', 'Walk'); fieldOf(K2, 'lf-min', '20'); fieldOf(K2, 'lf-note', 'honestly I want to kill myself'); K2.click('lsave');
  check('0.79: the plain words count there too', /You don't have to carry this alone/.test(K2.text()), K2);
  var K3 = app(nights(fresh(), DAY, 20), { native: true, clock: { now: NOON } });
  K3.tab('log'); K3.click('ladd', 'note'); fieldOf(K3, 'lf-text', 'no thoughts of suicide today, a better day'); K3.click('lsave');
  check('0.79: ruling it out is not saying it', !/carry this alone/.test(K3.text()), K3);
  check('0.79: an ordinary entry still gets its Undo message', /logged at/.test(K3.els.toast.innerHTML) && /data-undo/.test(K3.els.toast.innerHTML), K3);
  K3.click('ladd', 'note'); fieldOf(K3, 'lf-text', 'I have been thinking about ending my life'); K3.click('lsave');
  K3.click('sf-call', '988');
  check('0.79: when the phone cannot open the dialer, the page says how to call', /carry this alone/.test(K3.text()) && K3.els.toast.textContent === 'Dial 988 from your phone app', K3);

  // The other places a person writes to their doctor: the note on a medicine, and the appointment notes.
  var K4s = nights(fresh(), DAY, 20), k4med = LS.saveItem(K4s, 'supplement', { name: 'Example medicine', tod: 'morning', dose: 10, unit: 'mg', med: true }, { now: NOON - 864e5 });
  var K4 = app(K4s, { clock: { now: NOON } }); K4.tab('log'); K4.click('fopen', 'events'); K4.click('fopen', 'supp'); K4.click('fpedit', k4med.id);
  fieldOf(K4, 'sf-name', 'Example medicine'); fieldOf(K4, 'sf-dose', '10'); fieldOf(K4, 'sf-unit', 'mg'); fieldOf(K4, 'sf-stock', ''); fieldOf(K4, 'sf-at', '');
  fieldOf(K4, 'sf-doc', 'Since starting this I have had thoughts of suicide'); K4.click('fpsave');
  check('0.79: a "For my doctor" note on a medicine is read too', /You don't have to carry this alone/.test(K4.text()) && K4.st().items.supplement.some(function (x) { return /thoughts of suicide/.test(x.doc || ''); }), K4);
  K4.click('sf-close'); K4.tab('log'); K4.click('fopen', 'care'); K4.click('fkgo', 'visit');
  check('0.79: (the appointment summary opens)', /Appointment summary/.test(K4.text()) && /id="vs-note"/.test(K4.html()), K4);
  var leave = function (A, v) { A.type('vs-note', v); A.els.view.handlers.change({ target: { id: 'vs-note', value: v } }); A.flush(); };
  K4.type('vs-note', 'Ask about feeling suicidal on the new dose');
  check('0.79: the appointment notes are not interrupted while they are typed', !/carry this alone/.test(K4.text()) && /feeling suicidal/.test(K4.st().visit.note), K4);
  leave(K4, 'Ask about feeling suicidal on the new dose');
  check('0.79: they are read when the field is left', /You don't have to carry this alone/.test(K4.text()), K4);
  K4.click('sf-close'); K4.tab('log'); K4.click('fopen', 'care'); K4.click('fkgo', 'visit');
  leave(K4, 'Ask about feeling suicidal on the new dose\nAlso the knee');
  check('0.79: adding another line to notes that already say it does not bring the page back', !/carry this alone/.test(K4.text()) && /Also the knee/.test(K4.st().visit.note), K4);

  // A statin on the list and muscle symptoms on two days of the week.
  function onStatin(extra) {
    var s = nights(fresh(), DAY, 20);
    LS.saveItem(s, 'supplement', { name: 'Atorvastatin', tod: 'evening', dose: 20, unit: 'mg', med: true });
    LS.add(s, 'symptom', { name: 'Muscle aches', severity: 1 }, { at: DAY + 'T08:00' });
    (extra || []).forEach(function (f) { f(s); });
    return s;
  }
  var T0 = app(onStatin(), { clock: { now: NOON } }); T0.tab('today');
  check('0.79: one day of muscle aches is not a prompt', !/For your safety/.test(T0.text()), T0);
  var two = function (s) { LS.add(s, 'symptom', { name: 'Muscle aches', severity: 2 }, { at: ago(2) + 'T08:00' }); };
  var T1 = app(onStatin([two]), { clock: { now: NOON } }); T1.tab('today');
  check('0.79: two days of it while on a statin is, in words that leave the medicine alone', /For your safety/.test(T1.text()) && /Worth telling your clinician/.test(T1.text()) &&
    /You take Atorvastatin and logged muscle pain or weakness on 2 of the last 7 days\./.test(T1.text()) && /doesn't advise on medicines/.test(T1.text()) && !/\b(stop taking|lower the dose|skip)\b/i.test(T1.text()) && clean(T1), T1);
  check('0.79: it sits above the one next step', T1.text().indexOf('For your safety') < T1.text().search(/One next step|Morning check-in/), T1);
  T1.click('sf-note');
  check('0.79: one tap adds it to the appointment notes and puts the prompt away', /While taking Atorvastatin: muscle pain or weakness on 2 of the last 7 days/.test(T1.st().visit.note) && !/For your safety/.test(T1.text()), T1);
  var later = T1.st(); LS.add(later, 'symptom', { name: 'Muscle aches', severity: 1 }, { at: ago(-1) + 'T08:00' });
  var T2 = app(later, { clock: { now: NOON + 864e5 } }); T2.tab('today');
  check('0.79: a new day of it brings the prompt back: it cannot be hidden for good', /For your safety/.test(T2.text()) && /on 3 of the last 7 days/.test(T2.text()), T2);
  T2.click('sf-ack');
  check('0.79: Got it puts it away again', !/For your safety/.test(T2.text()) && T2.st().safetyAck.statin === ago(-1), T2);
  var dark = function (s) { LS.add(s, 'urine', { color: 8 }, { at: DAY + 'T07:00' }); };
  var T1b = app(onStatin([two]), { clock: { now: NOON } }); T1b.tab('today');
  var T3 = app(onStatin([dark]), { clock: { now: NOON } }); T3.tab('today');
  check('0.79: with dark urine it is a same-day call, and the detail stays inside the fold', /Call your clinician today/.test(T3.text()) && /should be checked the same day/.test(T3.text()) && /<details class="nstep sf-step now"/.test(T3.html()) && !/<details class="nstep sf-step now"[^>]*open/.test(T3.html()), T3);
  check('0.79: the lesser prompt is the quieter bar, so Today keeps one filled action', /<details class="nstep sf-step" /.test(T1b.html()) && /data-act="sf-note"/.test(T1b.html()) && /class="linkbtn" data-act="sf-ack"/.test(T1b.html()), T1b);
  var noStatin = nights(fresh(), DAY, 20); LS.add(noStatin, 'symptom', { name: 'Muscle aches' }, { at: DAY + 'T08:00' }); two(noStatin); dark(noStatin);
  var T4 = app(noStatin, { clock: { now: NOON } }); T4.tab('today');
  check('0.79: without a statin on the list there is no prompt', !/For your safety/.test(T4.text()), T4);

  // A night that looks like the start of an illness, with and without drinks logged the evening before.
  function roughNight() { var s = nights(fresh(), DAY, 40), r = s.days[DAY]; r.tempDev = 0.9; r.resp = (r.resp || 14) + 2.5; r.hrAvg = (r.hrAvg || 55) + 8; return s; }
  var I0 = app(roughNight(), { clock: { now: NOON } }); I0.tab('today'); I0.ring('readiness');
  check('0.79: a rough night with nothing logged reads as possible illness', /Possible early signs of illness/.test(I0.text()), I0);
  var drank = roughNight(); LS.add(drank, 'alcohol', { drinks: 3 }, { at: ago(1) + 'T20:30' });
  var I1 = app(drank, { clock: { now: NOON } }); I1.tab('today'); I1.ring('readiness');
  check('0.79: the same night after drinks does not, and says why', /You logged drinks the evening before, which usually does this/.test(I1.text()) && !/Possible early signs of illness/.test(I1.text()) && !/Signs your body is fighting something/.test(I1.text()), I1);

  /* ---------- 0.80: a difference smaller than chance is not called a change; units and names as the person reads them ---------- */
  // Sixty nights of HRV with the same night-to-night swings (they average out to 45), the newest thirty moved by `shift`.
  function hrvShift(shift) {
    var s = nights(fresh(), DAY, 62), W = [-6, 4, 0, 7, -3, -5, 3, 6, -4, -2];
    for (var i = 0; i < 60; i++) s.days[ago(i)].hrv = 45 + W[i % 10] + (i < 30 ? shift : 0);
    return s;
  }
  var hrvRow = function (A) { return (/<button class="trow" data-act="vopen" data-id="recovery:hrv">(?:(?!<\/button>).)*<\/button>/.exec(A.html()) || [''])[0]; };
  var C1 = app(hrvShift(-2), { clock: { now: NOON } }); C1.tab('trends'); C1.click('vtab', 'metrics'); C1.click('vall'); C1.click('vgrp', 'recovery');
  check('0.80: HRV 2 ms lower over a month, when single nights swing by more, reads steady on Metrics', /<b class="tvv">43 <small>ms<\/small><\/b><em class="dx flat">steady<\/em>/.test(hrvRow(C1)) && !/↓|↑/.test(hrvRow(C1)), C1);
  C1.click('vtab', 'explore');
  check('0.100: Explore names it among what stayed about the same', /About the same: [^.]*HRV/.test(C1.text()) && !/HRV [↓↑]/.test(C1.text()), C1);
  C1.click('vopen', 'recovery:hrv');
  check('0.80: its chart page gives the size and says it is within the normal range, with no arrow', /43 ms average 2 ms lower than the 30 days before, within your normal range/.test(C1.text()) && !/[↓↑] 2 ms/.test(C1.text()) && /class="chgline flat"/.test(C1.html()) && clean(C1), C1);
  var C2 = app(hrvShift(-6), { clock: { now: NOON } }); C2.tab('trends'); C2.click('vtab', 'metrics'); C2.click('vall'); C2.click('vgrp', 'recovery');
  check('0.80: a drop bigger than the nightly swings is still called a drop', /<em class="dx [a-z]+">↓ 6 ms<\/em>/.test(hrvRow(C2)), C2);
  C2.click('vtab', 'explore');
  check('0.100: Explore says the drop in words', /HRV ↓ 6 ms lower 39 ms/.test(C2.text()), C2);
  C2.click('vopen', 'recovery:hrv');
  check('0.80: and its chart page says so with the arrow', /39 ms average ↓ 6 ms lower than the 30 days before/.test(C2.text()) && !/within your normal range/.test(C2.text()), C2);

  // The weekly review: this week against the week before, with a focus saved for the week.
  function weekOf(hrv, pulse) {
    var s = nights(fresh(), DAY, 30), W = [-6, 4, 0, 7, -3, -5, 3], Q = [-2, 1, 0, 3, -1, -2, 1];
    for (var i = 0; i < 14; i++) { var r = s.days[ago(i)]; delete r.hrRest; delete r.hrNight; r.hrv = 45 + W[i % 7] + (i < 7 ? hrv : 0); r.hrLow = 55 + Q[i % 7] + (i < 7 ? pulse : 0); }
    s.weeklyGoals = {}; s.weeklyGoals[ago(6)] = { key: 'walk' };
    return s;
  }
  var W1 = app(weekOf(-2, 1), { clock: { now: NOON } }); W1.click('mopen', 'roadmap'); W1.click('mopen', 'week');
  check('0.80: a week 2 ms and 1 bpm off the last one, inside the nightly swings, is a steady week', /Weekly review/.test(W1.text()) && /Recovery Steady/.test(W1.text()) && !/HRV fell|HRV down|pulse up/.test(W1.text()) && !/<button class="btn" data-act="mgoallight"/.test(W1.html()) && clean(W1), W1);
  var W2 = app(weekOf(-9, 5), { clock: { now: NOON } }); W2.click('mopen', 'roadmap'); W2.click('mopen', 'week');
  check('0.80: a real dip is still named, and a lighter week is offered first', /Recovery HRV down, pulse up/.test(W2.text()) && /HRV fell and resting pulse rose this week\./.test(W2.text()) && /<button class="btn" data-act="mgoallight"/.test(W2.html()), W2);
  var W3 = app(weekOf(-9, 1), { clock: { now: NOON } }); W3.click('mopen', 'roadmap'); W3.click('mopen', 'week');
  check('0.80: HRV alone is reported but is not a reason to go lighter', /Recovery HRV down/.test(W3.text()) && !/pulse up/.test(W3.text()) && !/HRV fell and resting pulse rose/.test(W3.text()), W3);

  // Weight is kept in kilograms and read in pounds (the default units): the chart, its axis and its change all say pounds.
  function weighed(units) {
    var s = nights(fresh(), DAY, 62), W = [0.3, -0.2, 0, 0.2, -0.3];
    for (var i = 0; i < 60; i++) LS.add(s, 'weight', { kg: (i < 30 ? 81 : 82) + W[i % 5] }, { at: ago(i) + 'T07:00' });
    if (units) s.units = units;
    return s;
  }
  var axis = function (A) { var out = [], re = /<text class="ax" x="0" y="[\d.]+">([^<]*)<\/text>/g, m; while ((m = re.exec(A.html()))) out.push(m[1]); return out; };
  var G1 = app(weighed(), { clock: { now: NOON } }); G1.tab('trends'); G1.click('vopen', 'body:weight');
  check('0.80: the weight chart reads in pounds: the average and the change', /178\.6 lb average/.test(G1.text()) && /↓ 2\.2 lb lower than the 30 days before/.test(G1.text()) && !/\bkg\b/.test(G1.text()) && clean(G1), G1);
  check('0.80: and so does its axis, at round pounds with the same decimals on every line', axis(G1).length >= 2 && axis(G1).every(function (t) { return +t > 170 && +t < 190 && Math.abs(+t * 2 - Math.round(+t * 2)) < 1e-9; }) &&
    (axis(G1).every(function (t) { return /^\d+$/.test(t); }) || axis(G1).every(function (t) { return /^\d+\.\d$/.test(t); })), G1);
  var G2 = app(weighed('metric'), { clock: { now: NOON } }); G2.tab('trends'); G2.click('vopen', 'body:weight');
  check('0.80: in metric units it all stays in kilograms', /81 kg average/.test(G2.text()) && /↓ 1 kg lower than the 30 days before/.test(G2.text()) && !/\blb\b/.test(G2.text()) && axis(G2).every(function (t) { return +t > 79 && +t < 84; }), G2);

  // Food charts: protein carries its unit, and a chart of amounts never drops below zero.
  var fd = nights(fresh(), DAY, 20);
  [100, 2000, 1800, 1900, 2100, 1700].forEach(function (kc, i) { LS.add(fd, 'food', { name: 'Example meal', meal: 'dinner', kcal: kc, protein: 60 + i * 10 }, { at: ago(i + 1) + 'T18:00' }); });
  LS.add(fd, 'food', { name: 'Example yogurt', meal: 'breakfast', kcal: 120, qty: 170, unit: 'g' }, { at: DAY + 'T08:00' });
  var F1 = app(fd, { clock: { now: NOON } }); F1.tab('trends'); F1.click('vopen', 'food:protein');
  check('0.80: the protein average says grams', /Protein .*85 g average/.test(F1.text()) && clean(F1), F1);
  F1.click('vopen', 'food:kcal');
  check('0.80: the calories axis starts at a plain 0', axis(F1).length >= 2 && axis(F1)[axis(F1).length - 1] !== undefined && axis(F1).indexOf('0') >= 0 && !axis(F1).some(function (t) { return /^-/.test(t); }), F1);
  F1.tab('today'); F1.click('au-time');
  check('0.80: the Daily timeline shows a meal the way the Log does', /Example yogurt/.test(F1.text()) && /Breakfast · 120 kcal/.test(F1.text()) && !/170 · g/.test(F1.text()), F1);

  // Goals: the weight behind the ring's calorie estimates follows the log, in the person's units and with a readable date.
  var G3 = app(nights(fresh(), DAY, 20), { clock: { now: NOON } }); G3.tab('trends'); G3.click('plan-open');
  check('0.83: with no weight anywhere, Goals says the calorie estimates use a default', /Weight for ring calories 165 lb · a default until you log your weight/.test(G3.text()) && !/data-act="use-weight"/.test(G3.html()), G3);
  var gw = nights(fresh(), DAY, 20); LS.add(gw, 'weight', { kg: 81.36 }, { at: ago(1) + 'T07:00' });
  G3 = app(gw, { clock: { now: NOON } }); G3.tab('trends'); G3.click('plan-open');
  check('0.83: a logged weight is used without tapping anything, shown in pounds with a plain date', /Weight for ring calories 179\.4 lb · from your log, Dec 12/.test(G3.text()) && !/81\.36|2026-12-12/.test(G3.text()) && !/data-act="use-weight"/.test(G3.html()), G3);
  var gt = JSON.parse(JSON.stringify(gw)); gt.goals.weightLb = 185; gt.weightDate = DAY;
  G3 = app(gt, { clock: { now: NOON } }); G3.tab('trends'); G3.click('plan-open');
  check('0.83: a weight typed in ring settings after that wins', /Weight for ring calories 185 lb · typed in ring settings, Dec 13/.test(G3.text()), G3);
  gt.weightDate = ago(5);
  G3 = app(gt, { clock: { now: NOON } }); G3.tab('trends'); G3.click('plan-open');
  check('0.83: and a weight logged after the typed one takes over again', /Weight for ring calories 179\.4 lb · from your log, Dec 12/.test(G3.text()), G3);
  var gu = JSON.parse(JSON.stringify(gw)); gu.goals.weightLb = 179.37; gu.weightDate = ago(1);
  G3 = app(gu, { clock: { now: NOON } }); G3.tab('trends'); G3.click('plan-open');
  check('0.83: a weight taken from the log by the old button still reads as the log\'s', /179\.4 lb · from your log, Dec 12/.test(G3.text()), G3);

  // One name for the third score, and shares that add up.
  var M1 = app(usual(), { clock: { now: NOON } }); M1.click('bsheet', 'move');
  check('0.80: the movement sheet calls its score the Movement score', /Movement score \d+/.test(M1.text()) && !/Activity score/.test(M1.text()), M1);
  var shares = {}; M1.ctx.LumenScore.METHODS.forEach(function (m) { var x = /^(\w+) ([\d.]+)%$/.exec(m.w); if (x) shares[x[1]] = (shares[x[1]] || 0) + +x[2]; });
  check('0.80: the shares listed in How scores work add up to 100 for each score', Object.keys(shares).sort().join() === 'Movement,Readiness,Sleep' && Object.keys(shares).every(function (k) { return shares[k] === 100; }), M1);

  // Speed: Patterns keeps its day rows and comparisons until the next save. A save has to rebuild them.
  var ps = usual(); for (var pi = 1; pi < 60; pi += 2) LS.add(ps, 'cardio', { activity: 'Walk', min: 20 + (pi % 5) * 10 }, { at: ago(pi) + 'T17:00' });
  var P1 = app(ps, { clock: { now: NOON } }); P1.tab('trends'); P1.click('vtab', 'patterns');
  var firstDraw = P1.html();
  check('0.80: Patterns compares days by the movement logged on them', /Movement minutes · \d+ comparisons Above 40 min, compared with 40 min or below 12 days against 18/.test(P1.text()) && clean(P1), P1);
  P1.click('vtab', 'metrics'); P1.click('vtab', 'patterns');
  check('0.80: coming back to it draws the same page', P1.html() === firstDraw, P1);
  P1.tab('log'); P1.click('ladd', 'cardio'); fieldOf(P1, 'lf-activity', 'Walk'); fieldOf(P1, 'lf-min', '90'); fieldOf(P1, 'lf-day', ago(4)); fieldOf(P1, 'lf-at', '17:00'); P1.click('lsave');
  P1.tab('trends'); P1.click('vtab', 'patterns');
  var P2 = app(P1.st(), { clock: { now: NOON } }); P2.tab('trends'); P2.click('vtab', 'patterns');
  check('0.80: a workout logged since then is counted, exactly as a fresh start would count it', /13 days against 18/.test(P1.text()) && P1.html() !== firstDraw && P1.html() === P2.html(), P1);

  /* 0.82 small fixes. */
  // At night the evening habits are listed once, under Before bed, and Due now does not count them again.
  var es = usual(); es.profile = { setupAt: ago(30) + 'T08:00:00.000Z', wake: '06:40', bed: '22:00' }; es.quizDone = { morning: DAY };
  LS.saveItem(es, 'habit', { name: 'Stretch', tod: 'morning', created: ago(20) });
  LS.saveItem(es, 'habit', { name: 'Evening walk', tod: 'evening', created: ago(20) });
  LS.saveItem(es, 'habit', { name: 'No screens after 9', tod: 'evening', created: ago(20) });
  var E1 = app(es, { clock: { now: new Date(2026, 11, 13, 21, 5).getTime() } });
  var dueBox = (/class="glass card duenow">([\s\S]*?)<h2[^>]*>Before bed/.exec(E1.html()) || ['', ''])[1];
  check('0.82: at night an evening habit shows once, under Before bed, not also in Due now', /Before bed/.test(E1.text()) && (E1.text().match(/Evening walk/g) || []).length === 1 && /Stretch/.test(dueBox) && !/Evening walk|more in Habits/.test(dueBox), E1);
  var E2 = app(es, { clock: { now: new Date(2026, 11, 13, 18, 30).getTime() } });
  check('0.82: before night falls it is still in Due now, where one tap does it', !/Before bed/.test(E2.text()) && /class="glass card duenow">[\s\S]*Evening walk/.test(E2.html()), E2);
  // Habits: each part of the day counts all of its habits, so the parts add up to the total.
  var hs = JSON.parse(JSON.stringify(es)); LS.saveItem(hs, 'habit', { name: 'Morning daylight', tod: 'morning', created: ago(20) });
  var H1 = app(hs, { clock: { now: NOON } }); H1.tab('habits');
  check('0.82: the part-of-day counts include the habit shown as Up next and add up to the total', /0 of 4 done/.test(H1.text()) && /Up next/.test(H1.text()) && /Morning 0 of 2/.test(H1.text()) && /Evening 0 of 2/.test(H1.text()), H1);
  H1.click('htap', (/class="glass card dawn-hero[^"]*">[\s\S]*?data-act="htap" data-id="([^"]+)"/.exec(H1.html()) || [])[1]);
  check('0.82: and they still add up after the first one is done', /1 of 4 done/.test(H1.text()) && /Up next Stretch Morning · 1 of 2 /.test(H1.text()) && /Evening 0 of 2/.test(H1.text()) && /Completed · 1/.test(H1.text()), H1);
  // Workout recap: an empty day has no number over it.
  var R1 = app(usual(), { clock: { now: NOON } }); R1.tab('trends'); R1.click('au-week');
  check('0.82: the workout recap leaves days with nothing logged blank instead of printing 0', /class="au-bars"/.test(R1.html()) && /<span class="none"><i style="height:2px"><\/i>M<\/span>/.test(R1.html()) && !/<span[^>]*>0<i/.test(R1.html()), R1);
  // Patterns: the comparison list reads like the rest of the app.
  var P3 = app(ps, { clock: { now: NOON } }); P3.tab('trends'); P3.click('vtab', 'patterns');
  var pt = P3.text();
  check('0.82: the comparison list shows times as hours and minutes and rounds the rest', /Sleep · ([+−]\d+ min|no difference) \d+h \d\dm against \d+h \d\dm · \d+ pairs of similar days/.test(pt) && /Sleep midpoint · (\d+ min (earlier|later)|no difference) \d+:\d\d [AP]M against \d+:\d\d [AP]M/.test(pt) && /HRV · ([+−]\d+(\.\d)? ms|no difference) \d+(\.\d)? against \d+(\.\d)? ms/.test(pt), P3);
  check('0.82: no raw averages or lower-case names are left in it', !/\d\.\d\d+ against|against \d+\.\d\d+ ·|min after 18:00| · -\d/.test(pt.replace(/Temperature deviation[^·]*·[^·]*·/g, '')) && !/ (latency|awake|deep|light) · /.test(pt) && /Deep sleep · /.test(pt) && clean(P3), P3);

  // A ring paired directly sends no steps. With no step count from anywhere in two weeks, the step rows are left out.
  var ns = usual(); Object.keys(ns.days).forEach(function (d) { delete ns.days[d].steps; delete ns.days[d].stepsSource; }); ns.days[DAY].activeCal = 260; ns.days[DAY].activeCalSource = 'ring';
  var N1 = app(ns, { clock: { now: NOON } }); N1.click('bsheet', 'move');
  check('0.82: with no steps from anywhere, the Movement sheet leaves steps out instead of saying pending', /Active calories 260 of 400 kcal/.test(N1.text()) && !/Steps pending|No reading yet · target|Step goal:/.test(N1.text()) && /data-act="vopen" data-id="activity:activeCal"/.test(N1.html()) && clean(N1), N1);
  var N2 = app(ns, { clock: { now: NOON } }); N2.tab('trends'); N2.click('vtab', 'targets');
  check('0.82: and Targets has no empty Steps row', /Active calories/.test(N2.text()) && !/Steps (No data yet|–)/.test(N2.text()) && clean(N2), N2);
  var N3 = app(usual(), { clock: { now: NOON } }); N3.click('bsheet', 'move');
  check('0.82: steps stay wherever a step count exists', /Steps 5,420 of/.test(N3.text()) && /Step goal:/.test(N3.text()), N3);
  ns.days[ago(3)].steps = 4000;
  var N4 = app(ns, { clock: { now: NOON } }); N4.click('bsheet', 'move');
  check('0.82: one step count in the last two weeks is enough to keep the rows, with today still pending', /Steps pending/.test(N4.text()) && /Steps No reading yet · target/.test(N4.text()), N4);

  /* ---------- 0.83: after a change of device nothing recorded is hidden; short lengths of time and percents read plainly ---------- */
  // Sixty-two nights from the ring maker's export, then the ring read by Lumen itself for the last `k` nights: the
  // same shape as a person who pairs the ring with Lumen after months on the maker's app. No stages, no step count.
  function switched(k, hrv) {
    var s = nights(fresh(), DAY, 62), W = [-6, 4, 0, 7, -3, -5, 3, 6, -4, -2];
    for (var i = 0; i < 62; i++) s.days[ago(i)].hrv = 45 + W[i % 10];
    for (var j = 0; j < k; j++) {
      var r = s.days[ago(j)];
      ['deep', 'rem', 'light', 'steps', 'stepsSource'].forEach(function (f) { delete r[f]; });
      Object.assign(r, { src: 'ring', sleepSource: 'ring', hrvSource: 'ring', hrSource: 'ring', respSource: 'ring', tempDevSource: 'ring', activeCalSource: 'ring', hrvCount: 84, hrCount: 84,
        stagesMissing: true, sleepFrom: 'heart', activityHours: 18.5, ringSent: { window: 'ring', heart: 84, samples: 40, stages: false } });
      if (hrv) r.hrv = hrv;
    }
    return s;
  }
  var openSleep = function (A, k) { A.tab('trends'); A.click('vtab', 'metrics'); A.click('vall'); A.click('vgrp', 'sleep'); A.click('vopen', 'sleep:' + (k || 'total')); };
  var headline = function (A) { return (/<b class="chgv">(?:(?!<\/b>).)*<\/b>/.exec(A.html()) || [''])[0].replace(/<[^>]+>/g, ''); };
  var X1 = app(switched(4), { clock: { now: NOON } }); openSleep(X1);
  var only = switched(4); [0, 1, 2, 3].forEach(function (j) { delete only.days[ago(j)]; });
  var X0 = app(only, { clock: { now: new Date(2026, 11, 9, 10, 42).getTime() } }); openSleep(X0);
  check('0.83: after a change of device the chart says which nights the average uses and that the newer ones are drawn too',
    /26 of 30 nights are from the ring export, and the average uses those\. The 4 from the ring are drawn fainter and left out, because a different source measures a little differently\. Tap the chart/.test(X1.text()) && !/a gap is a night with no reading/.test(X1.text()) && clean(X1), X1);
  check('0.83: the four newer nights are on the chart as a fainter line of their own, and can be tapped', count(X1, /<path class="run oth"/g) === 1 && [0, 1, 2, 3].every(function (j) { return X1.html().indexOf('<rect class="hit" data-act="vpick" data-id="' + ago(j) + '"') >= 0; }), X1);
  check('0.83: the average is still the one source alone, like with like', headline(X1).length > 6 && /average/.test(headline(X1)) && /Both periods use only nights from the ring export; 4 from another source are left out/.test(X1.text()), X1);
  check('0.83: the list of nights shows them, newest first, marked with where they came from', count(X1, /<em class="dx ">ring<\/em>/g) === 4 && X1.html().indexOf('data-id="' + ago(0) + '"><span class="tn">Sun, Dec 13') > 0, X1);
  X1.click('vpick', ago(1));
  check('0.83: tapping one says it is from the ring and not in the average', /From the ring, so not in the average/.test(X1.text()) && /Saturday, Dec 12/i.test(X1.text()), X1);
  check('0.83: a chart with one source reads as before', /\d+ of 30 nights recorded/.test(X0.text()) && !/drawn fainter/.test(X0.text()) && count(X0, /class="run oth"/g) === 0 && count(X0, /<em class="dx ">ring<\/em>/g) === 0, X0);

  var X2 = app(switched(4), { clock: { now: NOON } }); X2.tab('trends'); X2.click('vweek', 'total');
  check('0.83: the Sleep week keeps the nights from before the change as fainter bars with their numbers', count(X2, /<i class="oth" style="height:\d+px;[^"]*;opacity:\.38"><\/i>/g) === 3 && count(X2, /<small>–<\/small>/g) === 0 &&
    /4 of 7 nights this week and 0 of 28 before are from the ring\. The 3 fainter bars are from the ring export: a different source measures a little differently, so they are left out of the average\./.test(X2.text()) && clean(X2), X2);
  X2.back(); X2.click('vweek', 'activeCal');
  check('0.83: the Movement week does the same for the days after it', count(X2, /<i class="oth"/g) === 3 && count(X2, /<small>–<\/small>/g) === 0 &&
    /4 of 7 days this week and 28 of 28 before are from the ring export\. The 3 fainter bars are from the ring: a different source/.test(X2.text()), X2);
  var X3 = app(switched(1), { clock: { now: NOON } }); X3.tab('trends'); X3.click('vweek', 'total');
  check('0.83: one night from another source is one fainter bar, in the singular', count(X3, /<i class="oth"/g) === 1 && /6 of 7 nights this week and 2[0-9] of 28 before are from the ring export\. The fainter bar is from the ring: a different source measures a little differently, so it is left out of the average\./.test(X3.text()), X3);
  openSleep(X3);
  check('0.83: and on the chart it is "the one from the ring is"', /29 of 30 nights are from the ring export, and the average uses those\. The one from the ring is drawn fainter and left out/.test(X3.text()) && count(X3, /<circle class="oth"/g) === 1 && count(X3, /class="run oth"/g) === 0, X3);
  X3.range(365);
  check('0.83: a year\'s span names both years, not "Dec 14–13"', /Last year · Dec 14, 2025–Dec 13, 2026/.test(X3.text()) && !/Dec 14–13/.test(X3.text()), X3);
  var X4 = app(usual(), { clock: { now: NOON } }); X4.tab('trends'); X4.click('vweek', 'total');
  check('0.83: a week from one source has no fainter bars and the old sentence', count(X4, /class="oth"/g) === 0 && /nights recorded this week and \d+ of 28 before, all from the ring export\./.test(X4.text()), X4);

  // Targets, "Last 4 weeks": four nights from another source with a very different HRV must not read as a change.
  var X5 = app(switched(4, 90), { clock: { now: NOON } }); X5.tab('trends'); X5.click('vtab', 'targets');
  var four = (/<button class="trow four" data-act="vopen" data-id="recovery:hrv">(?:(?!<\/button>).)*<\/button>/.exec(X5.html()) || [''])[0];
  check('0.83: the four-week rows on Targets compare like with like too', /<b class="tvv">4[45]<small>? ?<\/small>|<b class="tvv">4[45] <small>ms<\/small><\/b>/.test(four) && /steady/.test(four) && !/↑|↓/.test(four), X5);

  // Percent signs sit against their number.
  var X6 = app(usual(), { clock: { now: NOON } }); openSleep(X6, 'eff');
  check('0.83: sleep efficiency reads 88% and not 88 %', /<b class="chgv">\d\d<small>% average<\/small><\/b>/.test(X6.html()) && !/\d <small>%/.test(X6.html()) && count(X6, /<b class="tvv">\d\d<small>%<\/small><\/b>/g) >= 5, X6);
  check('0.83: and its comparison sentence does too', /averaged \d\d% over \d+ nights/.test(X6.text()), X6);
  X6.click('vbrowse'); X6.click('vgrp', 'recovery');
  check('0.83: a unit that is a word keeps its space', /<b class="tvv">\d\d <small>ms<\/small><\/b>/.test(X6.html()) && /<b class="tvv">\d\d <small>bpm<\/small><\/b>/.test(X6.html()), X6);

  // Sleep debt under an hour is said in minutes.
  var debtor = nights(fresh(), DAY, 70); for (var dq = 0; dq < 70; dq++) { debtor.days[ago(dq)].total = (dq < 14 && dq % 2 ? 7.25 : 7.5) * 3600; }
  var X7 = app(debtor, { clock: { now: NOON } }); openSleep(X7, 'debt');
  check('0.83: sleep debt under an hour is in minutes on its chart, never "0h 45m"', /<b class="chgv">\d\d? min <small>average<\/small><\/b>/.test(X7.html()) && !/\b0h \d\dm/.test(X7.text()) && !/min h\b/.test(X7.text()) && clean(X7), X7);

  // Water kept in millilitres, lifting volume in kilograms: both read in US units, and so do their axes.
  var wet = nights(fresh(), DAY, 40);
  [1200, 1900, 2600, 1500, 2200, 1800, 2400, 1300, 2000, 2800].forEach(function (ml, i) { LS.add(wet, 'water', { ml: ml }, { at: ago(i) + 'T09:00' }); });
  var X8 = app(wet, { clock: { now: NOON } }); X8.tab('trends'); X8.click('vtab', 'metrics'); X8.click('vall'); X8.click('vgrp', 'food'); X8.click('vopen', 'food:water');
  check('0.83: the water chart counts in fluid ounces', /\d\d(\.\d)? fl oz average/.test(headline(X8)), X8);
  check('0.83: and its axis has round fluid ounces with no unit repeated on every line', axis(X8).length >= 2 && axis(X8).every(function (t) { return /^\d+$/.test(t) && +t % 10 === 0 && +t >= 30 && +t <= 100; }), X8);
  wet.units = 'metric';
  var X9 = app(wet, { clock: { now: NOON } }); X9.tab('trends'); X9.click('vtab', 'metrics'); X9.click('vall'); X9.click('vgrp', 'food'); X9.click('vopen', 'food:water');
  check('0.83: in metric units the same chart stays in millilitres', /ml average/.test(headline(X9)) && axis(X9).length >= 2 && axis(X9).every(function (t) { return /^\d+$/.test(t.replace(/,/g, '')) && +t.replace(/,/g, '') % 500 === 0; }), X9);

  // A ring that sends no step count: the Movement sheet names only what it carries over, and the Sleep sheet explains
  // a night without stages once.
  var X10 = app(switched(8), { clock: { now: NOON } }); X10.tab('today'); X10.ring('activity');
  check('with no steps and no workouts there is no movement score, and it says why', /No steps and no workouts came in for these 7 days, so there is nothing to score\./.test(X10.text()), X10);
  X10.back(); X10.ring('sleep');
  check('0.83: a night without stages is explained once on the Sleep sheet', count(X10, /no sleep stages/g) === 1 && /Time asleep is worked out from when the ring recorded sleeping heart readings and no movement/.test(X10.text()) && clean(X10), X10);
  var X11 = app(usual(), { clock: { now: NOON } }); X11.tab('today'); X11.ring('activity');
  check('calories are shown beside the parts, without points', /Active calories [\d,]+ kcal · shown without points/.test(X11.text()), X11);

  // Skin temperature is kept in °C and read in °F with US units, like weight in pounds: the same nights, both ways.
  function warm(units) { var s = usual(); s.units = units; for (var i = 0; i < 70; i++) if (s.days[ago(i)]) s.days[ago(i)].tempDev = i === 0 ? 0.6 : i % 2 ? 0.1 : -0.1; return s; }
  var T1 = app(warm('us'), { clock: { now: NOON } }); T1.tab('today'); T1.ring('readiness');
  check('0.83: with US units a warm night reads in Fahrenheit on the Readiness sheet', /Body temperature is \+1\.1 °F from normal/.test(T1.text()) && /Body temperature \+1\.1 °F Breathing rate/.test(T1.text()) && !/°C/.test(T1.text()), T1);
  T1.back(); T1.tab('trends'); T1.click('vtab', 'metrics'); T1.click('vall'); T1.click('vgrp', 'body'); T1.click('vopen', 'body:tempDev');
  check('0.83: its chart does too: the average, the explanation and round lines down the side', /<b class="chgv">[+−]?0\.\d <small>°F average<\/small><\/b>/.test(T1.html()) && /A rise of about one degree or more can come before illness/.test(T1.text()) &&
    axis(T1).length >= 2 && axis(T1).every(function (t) { return /^[+−]?\d\.\d$/.test(t); }) && axis(T1).indexOf('0.0') >= 0 && !/°C/.test(T1.text()) && clean(T1), T1);
  T1.click('vpick', DAY);
  check('0.83: and the night picked on it, with its unit', /<b class="pv">\+1\.1 <small>°F<\/small><\/b>/.test(T1.html()), T1);
  var T2 = app(warm('metric'), { clock: { now: NOON } }); T2.tab('today'); T2.ring('readiness');
  check('0.83: in metric units the same night stays in Celsius', /Body temperature is \+0\.6 °C from normal/.test(T2.text()) && /Body temperature \+0\.6 °C Breathing rate/.test(T2.text()) && !/°F/.test(T2.text()), T2);
  T2.back(); T2.tab('trends'); T2.click('vtab', 'metrics'); T2.click('vall'); T2.click('vgrp', 'body'); T2.click('vopen', 'body:tempDev');
  check('0.83: and so does its chart', /<small>°C average<\/small>/.test(T2.html()) && /A rise of half a degree or more/.test(T2.text()) && !/°F/.test(T2.text()), T2);
  T2.tab('data'); T2.click('xset', 'about');
  check('0.83: How scores work gives the flag in both', /0\.5 °C \(0\.9 °F\) away earns 75 and is flagged/.test(T2.text()), T2);

  // Longevity: the card at the top of Health, its detail, and age and sex, which cardio fitness is compared by.
  function lived(len) { var s = nights(fresh(), DAY, len); for (var i = 0; i < len; i++) { var r = s.days[ago(i)]; if (!r) continue; r.steps = 9000; if (i % 7 === 2) LS.add(s, 'cardio', { activity: 'Bike', min: 45 }, { at: ago(i) + 'T17:00' }); } s.days[DAY].vo2maker = 44; return s; }
  var L1 = app(lived(120), { clock: { now: NOON } }); L1.tab('today');
  check('Today has no Longevity card', !/lg-card/.test(L1.html()), L1);
  L1.tab('trends');
  check('Health opens with Longevity above the three averages, with its line', /class="glass card lg-card"[\s\S]*class="lg-chart"[\s\S]*class="pt-tiles"/.test(L1.html()) && /Longevity Last 90 days · (up|down|steady)[^·]* \d+ /.test(L1.text()) && clean(L1), L1);
  L1.click('bsheet', 'longevity');
  check('its detail lists the four parts and asks for age and sex', count(L1, /class="pt-part"/g) === 4 && /Your age and sex/.test(L1.text()) && /stops at 90 without a cardio fitness reading/.test(L1.text()) && /not a prediction/.test(L1.text()) && clean(L1), L1);
  L1.click('bsex', 'f'); fieldOf(L1, 'lg-age', '7'); L1.click('bage');
  check('an age that cannot be right is not saved', !L1.st().hrAge && L1.st().sex === 'f', L1);
  fieldOf(L1, 'lg-age', '40'); L1.click('bage');
  check('with both, cardio fitness is compared with people of that age', L1.st().hrAge === 40 && !/Your age and sex/.test(L1.text()) && /% of people your age/.test(L1.text()) && /Cardio fitness is an estimate here, so the score stops at 90/.test(L1.text()), L1);
  check('Back closes the detail and stays on Health', L1.back() && !/class="sheetwrap/.test(L1.html()) && /lg-card/.test(L1.html()), L1);
  var L2 = app(lived(12), { clock: { now: NOON } }); L2.tab('trends');
  check('too few days: a dash and how far along it is', /<b class="sk-num none">–<\/b>/.test(L2.html()) && !/lg-chart/.test(L2.html()) && /has \d+ of \d+ (weeks|nights)/.test(L2.text()), L2);
  L2.click('bsheet', 'longevity');
  check('and the detail says what each part waits for', /This score needs a longer look\. Sleep has \d+ of 28 nights\./.test(L2.text()) && clean(L2), L2);

  console.log(n + ' clear console checks run');
})().catch(function (e) { console.error(e); process.exit(1); });
