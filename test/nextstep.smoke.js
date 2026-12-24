/* One next step and the sleep coach through the real app.js over a fake DOM (0.45): the morning daylight offer
   becomes the focus habit, the step switches between full and small, the small version counts as a full day, and
   the coach page shows regularity and lights-out. No network exists in this harness. */
'use strict';
var fs = require('fs'), path = require('path'), vm = require('vm');
var LS = require('../assets/web/js/store.js');
global.LumenStore = LS;
var HB = require('../assets/web/js/habits.js'), P = require('../assets/web/js/parse.js'), SM = require('../assets/web/js/sample.js'), NT = require('../assets/web/js/notice.js');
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
  ['view', 'tabs', 'toast', 'filein', 'app'].forEach(function (id) { A.els[id] = el(id); });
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
  A.fields = [];
  A.field = function (id, v) { A.els[id] = el(id); A.els[id].value = v; A.fields.push(id); };
  A.click = function (act, id) { var a = { 'data-act': act }; if (id !== undefined) a['data-id'] = String(id); A.els.view.handlers.click({ target: btn(a) }); A.flush(); A.fields.splice(0).forEach(function (k) { delete A.els[k]; }); };
  A.undo = function () { var t = A.els.toast; if (t.onclick) t.onclick({ target: { getAttribute: function () { return '1'; } } }); A.flush(); };
  A.ring = function (k) { A.els.view.handlers.click({ target: btn({ 'data-ring': k }) }); A.flush(); };
  A.range = function (k) { A.els.view.handlers.click({ target: btn({ 'data-range': String(k) }) }); A.flush(); };
  A.tab = function (t) { A.els.tabs.handlers.click({ target: btn({ 'data-tab': t }) }); A.flush(); };
  A.back = function () { var r = ctx.Lumen.back(); A.flush(); return r; };
  A.html = function () { return A.els.view.innerHTML; };
  A.text = function () { return A.html().replace(/<svg.*?<\/svg>/g, '').replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/\s+/g, ' '); };
  A.st = function () { return JSON.parse(A.state); };
  A.cb = async function (id, o2) { ctx.__lumenCb(id, o2); await new Promise(function (r) { setImmediate(r); }); A.flush(); };
  if (o.native) ctx.__lumenBoot('T');
  A.flush();
  return A;
}

var n = 0;
function check(name, cond, A) { n++; if (!cond) { console.error('FAIL ' + name); if (A) console.error('     ' + A.text().slice(0, 1500)); process.exit(1); } else if (process.env.V) console.log('  ok ' + name); }
function clean(A) { return !/undefined|NaN|\[object/.test(A.text()); }

var DAY = '2026-12-14', MORNING = new Date(2026, 11, 14, 7, 30).getTime();
var S = LS.migrate({ days: {}, imports: [], sample: false, goals: { steps: 8000, cal: 400 } });
P.ingestFile(S.days, 'sample.json', JSON.stringify(SM.make(DAY, 40)));
delete S.days[DAY].steps;
S.wakeAnchor = 400; // 6:40 AM
var A = app(S, { native: true, clock: { now: MORNING } });
check('with an anchor and no focus habit, the morning offers daylight', /One next step/.test(A.text()) && /Daylight within 30 minutes of waking/.test(A.text()) && /data-act="nalight"/.test(A.html()) && clean(A), A);
A.click('nalight');
var st = A.st(), H = st.items.habit.find(function (h) { return h.name === 'Morning daylight' && !h.del; });
check('it becomes the focus habit, with a cue, a small version and three ways to do it', H && st.focus.id === H.id && H.cue && H.small && H.menu.length === 3, A);
check('Today now shows its step, sized full, with the cue', /One next step .*Within 30 minutes of waking/.test(A.text()) && H.menu.some(function (m) { return A.text().indexOf(m) >= 0; }) && /Small version today/.test(A.text()), A);
A.click('nafsize', 'small');
check('switching to the small version shows it', /Two minutes at an open door or window/.test(A.text()) && /Do the full version/.test(A.text()) && /You picked the small version today/.test(A.text()), A);
A.click('nafocus', 'small');
st = A.st(); H = st.items.habit.find(function (h) { return h.id === st.focus.id; });
check('the small version is logged and counts as a full day', (H.minis || []).indexOf(DAY) >= 0 && !/Two minutes at an open door or window/.test(A.text()) && clean(A), A);
check('no streak wording on the step', !/streak/i.test(A.text().split('One next step')[1] || ''), A);
A.click('mopen', 'coach');
check('the coach page shows regularity and lights-out for 7 hours before the anchor', /Regularity/.test(A.text()) && /Regularity index \d+ of 100/.test(A.text()) && /Lights out by 10:\d\d PM/.test(A.text()) && /At the latest 11:\d\d PM for 7 hours asleep before 6:40 AM, allowing your usual \d+ min to fall asleep/.test(A.text()) && clean(A), A);

/* 0.75.1: suggestions keep to their time of day. The report: "One next step: Wind down before bed" at 10:30 in
   the morning, because the week's action was offered from 6 AM to 9 PM whatever it was. Since 0.105 the week's action is the
   Longevity roadmap's step for the day. */
var SAT = '2026-12-19';
function at(h, m) { return new Date(2026, 11, 19, h, m || 0).getTime(); }
// A set-up person on Saturday with the morning check-in done and the evening review put off, so neither takes the card.
function person() {
  var s = LS.migrate({ days: {}, imports: [], sample: false, goals: { steps: 8000, cal: 400 } });
  P.ingestFile(s.days, 'sample.json', JSON.stringify(SM.make(SAT, 40)));
  s.wakeAnchor = 400;
  s.profile = { setupAt: '2026-12-01T08:00', wake: '06:40', bed: '22:30' };
  s.quizDone = { morning: SAT }; s.dismissedQuiz = { evening: SAT };
  s.longPlan = { seen: true };
  return s;
}
function stepAt(s, h, m) { var a = app(s, { native: true, clock: { now: at(h, m) } }), t = a.text(), i = t.indexOf('One next step'); a.step = i < 0 ? '' : t.slice(i, i + 90); return a; }
var B = stepAt(person(), 10, 30), wd = B.ctx.LumenQuiz.windDown(B.st(), SAT);
check('the sample person winds down in the evening', wd.at >= 19 * 60 && wd.at <= 23 * 60, B);
check('at 10:30 AM the next step is not the wind-down', B.step && !/Wind down before bed|winding down/i.test(B.step) && clean(B), B);
check('it is the roadmap\'s step, with a small version that counts', /One next step \d+ easy minutes/.test(B.step) && /None of this week’s \d+ minutes yet, 2 days left, today included · 10 minutes at any pace counts too/.test(B.text()) && /data-act="mroadgo" data-id="easy"/.test(B.html()), B);
check('and Today has one row for the roadmap', (B.html().match(/class="line week-entry"/g) || []).length === 1 && /Longevity roadmap Easy cardio/.test(B.text()), B);
B = stepAt(person(), 5, 0);
check('training is not suggested before 6 AM', !/easy minutes/.test(B.step), B);
B = stepAt(person(), Math.floor((wd.at - 60) / 60), (wd.at - 60) % 60);
check('nor in the 90 minutes before the wind-down', !/easy minutes/.test(B.step) && clean(B), B);
(function () {
  var s = person(); s.gear = { day: SAT, mode: 'push' }; B = stepAt(s, 10, 30);
  check('a Push day asks for a bigger session and says by how much', /One next step \d+ easy minutes Push day · \d+ more than usual/.test(B.step), B);
  s = person(); s.gear = { day: SAT, mode: 'mvd' }; B = stepAt(s, 10, 30);
  check('a minimum viable day asks for the small version', /One next step 10 easy minutes The small version, and it counts/.test(B.step), B);
  s = person(); LS.add(s, 'cardio', { activity: 'Bike', min: 30 }, { at: SAT + 'T08:00' }); B = stepAt(s, 10, 30);
  check('once the day\'s training is logged, nothing asks for more', !/easy minutes|strength/i.test(B.step), B);
  s = person(); LS.add(s, 'mood', { issue: 'illness' }, { at: SAT + 'T07:00', src: 'morning' }); B = stepAt(s, 10, 30);
  check('feeling ill pauses it', !/easy minutes/.test(B.step), B);
})();
// An evening habit waits for the evening, as it already does under Due now. (The week's wind-down starts later still.)
var HS = person();
LS.add(HS, 'cardio', { activity: 'Bike', min: 30 }, { at: SAT + 'T08:00' }); // the day's training is done, so the habit is what is left
LS.saveItem(HS, 'habit', { name: 'Stretch on the mat', kind: 'check', tod: 'evening', created: '2026-12-01' });
B = stepAt(HS, 10, 30);
check('an evening habit is not the next step in the morning', !/Stretch on the mat/.test(B.step), B);
check('nor at 5 PM, with the evening still ahead', !/Stretch on the mat/.test(stepAt(HS, 17, 30).step), B);
B = stepAt(HS, 18, 5);
check('it is from 6 PM', /One next step Stretch on the mat/.test(B.step), B);
// The same for an evening focus habit.
var FS = person(), fh = LS.saveItem(FS, 'habit', { name: 'Read a paper book', kind: 'check', tod: 'evening', created: '2026-12-01' });
FS.focus = { id: fh.id, since: '2026-12-01', size: {} };
B = stepAt(FS, 10, 30);
check('an evening focus habit is not the next step in the morning', !/read a paper book/i.test(B.step) && !/data-act="nafocus"/.test(B.html()), B);
B = stepAt(FS, 17, 30);
check('it is in the evening', /One next step .*read a paper book/i.test(B.step) && /data-act="nafocus"/.test(B.html()), B);
/* Stress and time outside shape the step (calm.js). */
(function () {
  var s = person(); LS.add(s, 'mood', { stress: 4, energy: 3 }, { at: SAT + 'T09:00', src: 'morning' }); B = stepAt(s, 10, 30);
  check('a stressed check-in puts slow breathing before training', /One next step Breathe slowly for 5 minutes You checked in as stressed/.test(B.step) && !/easy minutes/.test(B.step) && clean(B), B);
  B.click('nacalm');
  check('its button opens the sighing pattern at five minutes', /Sighing/.test(B.text()) && /class="chip on" data-act="qbmin" data-id="5"/.test(B.html()), B);
  B = stepAt(s, 10, 30); B.click('naskip', 'nacalm:');
  check('Not today brings back the training, outside if it can be', /One next step \d+ easy minutes Outside if you can · None of this week’s/.test(B.text()), B);
  LS.add(s, 'breath', { pattern: 'sigh', min: 5 }, { at: SAT + 'T10:00' }); LS.add(s, 'cardio', { activity: 'Bike', min: 30 }, { at: SAT + 'T08:00' }); B = stepAt(s, 10, 30);
  check('with breathing and training done, the stressful day asks for time outside', /One next step Get outside for 20 minutes You checked in as stressed/.test(B.step), B);
  B.click('naoutside'); var E = B.st().log.filter(function (e) { return e.type === 'dailyTag' && e.name === 'Time outside' && !e.del; });
  check('Done logs it once and it is not asked again', E.length === 1 && E[0].status === 'yes' && !E[0].min && !/Get outside for/.test(B.text()), B);
  B.undo(); check('Undo takes it back', !B.st().log.some(function (e) { return e.name === 'Time outside' && !e.del; }), B);
  B = stepAt(s, 17, 0); check('outside is not asked for after dark', !/Get outside for/.test(B.text()), B);
  s = person(); LS.add(s, 'mood', { stress: 5, energy: 3 }, { at: SAT + 'T09:00', src: 'morning' }); B = stepAt(s, 10, 30);
  check('an overwhelmed morning offers a minimum viable day first', /One next step Overwhelmed this morning/.test(B.step), B);
  s = person(); LS.add(s, 'mood', { stress: 2, energy: 3 }, { at: SAT + 'T09:00', src: 'morning' }); LS.add(s, 'cardio', { activity: 'Bike', min: 30 }, { at: SAT + 'T08:00' }); B = stepAt(s, 13, 0);
  check('a calm day asks for time outside only after everything else', /One next step Get outside for 20 minutes Nothing outside is logged/.test(B.step), B);
  LS.setDayTag(s, 'Morning sunlight', 'yes', '2026-12-18', '2026-12-18T09:00'); B = stepAt(s, 13, 0);
  check('and not when yesterday had some', !/Get outside for/.test(B.text()), B);
})();
console.log('nextstep.smoke.js: ' + n + ' checks passed');
