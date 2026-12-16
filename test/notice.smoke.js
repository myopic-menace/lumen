/* Patterns, the one thing worth repeating and the forecast (0.30), through the real app.js over a fake DOM with a
   clock the test controls. The nights are made up with an effect planted in them, or with none, so the test knows
   what the screens should and should not say. Covers: observed, forecast and planned target kept apart; nothing
   shown when nothing held; "Not now"; sample mode; missing and stale nights; midnight; a state saved by the version
   before; backup and restore. No network exists in this harness. */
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
function check(name, cond, A) { n++; if (!cond) { console.error('FAIL ' + name); if (A && process.env.DBG) console.error('     ' + A.text().slice(0, +process.env.DBG)); process.exit(1); } else if (process.env.V) console.log('  ok ' + name); }
function clean(A) { return !/undefined|NaN|\[object/.test(A.text()); }
function pad(x) { return (x < 10 ? '0' : '') + x; }

// A fixed Sunday late morning, so nothing here depends on when the test runs.
var DAY = '2026-12-13', NOON = new Date(2026, 11, 13, 10, 42).getTime(), EVENING = new Date(2026, 11, 13, 21, 30).getTime();
function ago(k) { return HB.addDays(DAY, -k); }
function fresh() { return LS.migrate({ days: {}, imports: [], sample: false, goals: { steps: 8000, cal: 400 } }); }
function rng(seed) { var s = seed >>> 0; return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
function weekendNight(d) { var w = new Date(d + 'T12:00:00Z').getUTCDay(); return w === 0 || w === 6; }
/* Made-up nights from the sample generator, with the sleep and bedtime rewritten so the test knows what is in them:
   o.steady: hours lost on a night that starts 80 minutes late; o.weekend: hours gained on a night before a weekend day. */
function nights(end, len, o) {
  var S = fresh(), r = rng(o.seed || 7);
  P.ingestFile(S.days, 'sample.json', JSON.stringify(SM.make(end, len)));
  Object.keys(S.days).sort().forEach(function (d) {
    var off = r() < 0.27, bed = 23 * 60 + (off ? 80 : 0) + Math.round((r() - 0.5) * 12), prev = HB.addDays(d, -1), late = bed >= 1440;
    var h = 6.9 + (weekendNight(d) ? (o.weekend || 0) : 0) - (off ? (o.steady || 0) : 0) + (r() + r() + r() - 1.5) * 2 * (o.noise === undefined ? 0.15 : o.noise);
    S.days[d].bedStart = (late ? d : prev) + 'T' + pad(Math.floor((bed % 1440) / 60)) + ':' + pad(bed % 60) + ':00';
    S.days[d].total = Math.round(h * 3600);
  });
  return S;
}
// Words these screens must not use about a pattern: it is something that was seen, not a cause, a diagnosis or an order.
var STRONG = /\bcauses?\b|\bbecause of\b|\bproves?\b|\bguarantee|\bdiagnos|\btreatment\b|\byou should\b|\byou must\b|\byou need to\b|\bwill sleep\b/i;

/* ---------- a pattern that held up: Trends, then the evidence ---------- */
var S1 = nights(DAY, 120, { steady: 0.6, weekend: 1.3 });
var want = NT.patterns(S1.days, DAY).list.find(function (p) { return p.k === 'steady-sleep'; });
check('the made-up history has the planted pattern in it', want.status === 'held' && want.good);
var A = app(JSON.parse(JSON.stringify(S1)), { native: true, clock: { now: NOON } });
A.tab('trends'); A.click('vtab','metrics');
check('Metrics shows the metric list', /id="tlist"/.test(A.html()) && A.html().indexOf('data-act="vgrp"') < A.html().indexOf('class="glass card ntc"') && clean(A), A);
check('under it, one pattern that held up, labelled as observed', /class="glass card ntc" data-act="vmoves"/.test(A.html()) && /Observed a pattern that held up On nights when your bedtime was within 30 minutes of your usual, you tended to sleep longer\./.test(A.text()), A);
check('with its size as a range, and the one thing worth repeating', /About \d+ min longer, somewhere between \d+ min and \d+ min\. Worth repeating: bed between 10:\d\d and 11:\d\d PM tonight\./.test(A.text()), A);
A.click('vmoves');
check('a held pattern has both real comparison groups and more evidence', /See comparison/.test(A.text()) && /Steady bedtime · \d+ nights/.test(A.text()) && /More patterns/.test(A.text()),A);
check('the evidence page leads with patterns that held up', /data-id="patterns" class="on"/.test(A.html()) && A.text().indexOf('Patterns that held up') < A.text().indexOf('Every comparison · exploratory') && clean(A), A);
check('a pattern says what was seen, on how many later nights, and that it is not proof', /Observed \d+ later nights A steady bedtime and time asleep On nights when your bedtime was within 30 minutes of your usual, you tended to sleep longer\./.test(A.text()) &&
  /First seen in your nights from \w+ \d+ to \w+ \d+, then checked on later nights it was not picked from/.test(A.text()) && /not proof of what caused it/.test(A.text()), A);
check('Patterns shows your ranges, best days and sleep against your plan', /Your ranges/.test(A.text()) && /Your best days/.test(A.text()) && /Sleep against your plan/.test(A.text()) && /data-act="vpout"/.test(A.html()), A);
A.click('vpout', 'hrv');
check('and switches the outcome', /data-id="hrv"/.test(A.html()) && /overnight HRV|Overnight HRV/.test(A.text()), A);
check('nothing is worded as a cause, a diagnosis or an order', !STRONG.test(A.text().split('Every comparison · exploratory')[0].replace(/not proof of cause|not proof of what caused it/g, '')), A);
check('one thing worth repeating, marked optional, naming what the person already does', (A.html().match(/class="glass card nttip"/g) || []).length === 1 && /Worth repeating optional Bed between 10:\d\d and 11:\d\d PM tonight\. You already did on \d of your last 7 nights\. On nights like that, you tended to sleep about \d+ min longer\./.test(A.text()), A);
check('it asks for no logging and no experiment', /Nothing to log and nothing to test/.test(A.text()) && !/data-act="(ladd|fopen|qstart)"/.test(A.html().split('Every comparison')[0]), A);
check('the nudge is offered only when it is off', !/data-act="vtipwind"/.test(A.html()), A);

/* ---------- observed, forecast and planned target stay apart ---------- */
check('the forecast is shown with its range and how it was checked', /Forecast tonight About \dh \d\dm asleep tonight Likely between \dh \d\dm and \dh \d\dm\. Four nights in five landed inside a range this wide\./.test(A.text()) &&
  /An estimate, not a measurement\..*Checked on \d+ nights it had not seen, it missed by \d+ min on average, against \d+ min for your plain four-week average\./.test(A.text()), A);
check('next to it: what was measured, what is estimated, and what the plan asks for, each labelled', /class="tagk obs">Observed<\/em><b>\dh \d\dm<\/b><i>last night, measured<\/i>/.test(A.html()) &&
  /class="tagk fc">Forecast<\/em><b>\dh \d\dm<\/b><i>tonight, an estimate<\/i>/.test(A.html()) && /class="tagk plan">Planned<\/em><b>\dh \d\dm<\/b><i>target, (this week on your roadmap|your sleep goal)<\/i>/.test(A.html()), A);
var F1 = NT.forecast(S1.days, DAY);
check('the forecast on screen is the checked one, and it did beat the plain average', F1.status === 'ok' && F1.mae < 0.95 * F1.baseMae && A.text().indexOf('About ' + NT.hm(F1.value) + ' asleep tonight') >= 0, A);
check('the measured value on screen is last night\'s own', A.html().indexOf('<b>' + NT.hm(S1.days[DAY].total / 3600) + '</b><i>last night, measured') >= 0, A);
check('the things that did not hold are listed as nothing to report', /Checked, nothing to report · 3/.test(A.text()) && /No clear pattern\./.test(A.text()), A);
check('the older comparisons are still there, under their own heading', /Every comparison · exploratory/.test(A.text()) && /How comparisons work/.test(A.text()), A);

/* ---------- "Not now" ---------- */
A.click('vtipoff');
check('Not now puts the suggestion away for two weeks', A.st().noticeOff.until === HB.addDays(DAY, 14) && A.st().noticeOff.k === 'steady-sleep' && !/class="glass card nttip"/.test(A.html()) && /Hidden for two weeks/.test(A.els.toast.innerHTML) && />Never suggest</.test(A.els.toast.innerHTML), A);
check('the observation itself stays', /A steady bedtime and time asleep/.test(A.text()), A);
A.click('vtab', 'metrics');
check('and Trends no longer repeats it', /class="glass card ntc"/.test(A.html()) && !/Worth repeating/.test(A.text()), A);
var later = app(A.st(), { native: true, clock: { now: new Date(2026, 11, 28, 10, 0).getTime() } });
later.tab('trends'); later.click('vmoves');
check('two weeks on with no new nights, the patterns have too few recent nights to say anything', clean(later) && /Patterns that held up/.test(later.text()), later);
// 37.4: the message after Not now can hide that one suggestion for good; Settings lists it and can bring it back.
var NV = app(A.st(), { native: true, clock: { now: new Date(2026, 11, 13, 10, 0).getTime() } });
NV.tab('trends'); NV.click('vmoves'); NV.click('vtipoff');
check('with the two weeks still running there is no card to hide again', !NV.st().neverSuggest, NV);
var Sn = A.st(); delete Sn.noticeOff;
NV = app(Sn, { native: true, clock: { now: new Date(2026, 11, 13, 10, 0).getTime() } });
NV.tab('trends'); NV.click('vmoves');
check('without Not now the suggestion card is back', /class="glass card nttip"/.test(NV.html()), NV);
NV.click('vtipoff'); NV.els.toast.onclick({ target: { getAttribute: function () { return '1'; } } }); NV.flush();
check('Never suggest saves that one suggestion under its own name', NV.st().neverSuggest['tip:steady-sleep'].label === 'A steady bedtime and time asleep', NV);
Sn = NV.st(); delete Sn.noticeOff;
NV = app(Sn, { native: true, clock: { now: new Date(2026, 11, 13, 10, 0).getTime() } });
NV.tab('trends'); NV.click('vmoves');
check('it stays away after the two weeks would have ended, and the observation stays', !/class="glass card nttip"/.test(NV.html()) && /A steady bedtime and time asleep/.test(NV.text()), NV);
NV.click('xset', 'hidden');
check('Settings, Hidden suggestions lists it', /Hidden suggestions/.test(NV.text()) && /A steady bedtime and time asleep Health, Patterns · hidden/.test(NV.text()), NV);
NV.click('xunhide', 'tip:steady-sleep'); NV.tab('trends'); NV.click('vmoves');
check('Show again brings the suggestion back', /class="glass card nttip"/.test(NV.html()), NV);

/* ---------- Today: the reason, in one line, only when it fits the step shown ---------- */
// Put away whatever setup or check-in Today offers first ("Not today"), so the plain next step shows.
function settle(B) { for (var i = 0; i < 8; i++) { var m = /data-act="naskip" data-id="([^"]*)"/.exec(B.html()); if (!m) break; B.click('naskip', m[1]); } return B; }
var T = settle(app(JSON.parse(JSON.stringify(S1)), { native: true, clock: { now: EVENING } }));
check('in the evening the next step is winding down, with what was seen under it', /One next step Start winding down at \d+:\d\d PM\. Bed by \d+:\d\d PM tonight\. Seen in your own nights: on nights like that, you tended to sleep about \d+ min longer\./.test(T.text()), T);
check('that line opens the evidence', /<button class="linkbtn why" data-act="vmoves">/.test(T.html()), T);
T.click('vmoves');
check('and comes back to Today', /Patterns that held up/.test(T.text()) && /aria-label="Back to Today"/.test(T.html()), T);
var Tm = settle(app(JSON.parse(JSON.stringify(S1)), { native: true, clock: { now: NOON } }));
check('in the morning the step is about something else, so the line is not there', /One next step/.test(Tm.text()) && !/Seen in your own nights/.test(Tm.text()) && clean(Tm), Tm);
var off = JSON.parse(JSON.stringify(S1)); off.noticeOff = { k: 'steady-sleep', until: HB.addDays(DAY, 5) };
var To = settle(app(off, { native: true, clock: { now: EVENING } }));
check('after Not now, Today drops the line too', /Start winding down/.test(To.text()) && !/Seen in your own nights/.test(To.text()), To);

/* ---------- nothing held: nothing claimed, nothing suggested, no forecast ---------- */
var S0 = nights(DAY, 120, { steady: 0, weekend: 0, noise: 0.5, seed: 3 });
check('the made-up history with no effect has no pattern and no earned forecast', NT.patterns(S0.days, DAY).held.length === 0 && NT.forecast(S0.days, DAY).status === 'abstain');
var Z = settle(app(JSON.parse(JSON.stringify(S0)), { native: true, clock: { now: EVENING } }));
check('Today gives the step with no reason attached', /Start winding down/.test(Z.text()) && !/Seen in your own nights/.test(Z.text()), Z);
Z.tab('trends'); Z.click('vtab','metrics');
check('Trends shows no pattern card', !/class="glass card ntc"/.test(Z.html()) && /id="tlist"/.test(Z.html()), Z);
Z.click('vmoves');
check('the page says none has held up, and that there is nothing to do', /Patterns that held up None yet/.test(Z.text()) && /There is nothing to do\. It keeps checking as nights arrive\./.test(Z.text()) && !/class="glass card nttip"/.test(Z.html()), Z);
check('and that there is no forecast, with both misses shown', /Forecast tonight No forecast Checked on \d+ nights it had not seen, Lumen’s estimate missed by \d+ min on average and your plain four-week average by \d+ min\. That is not better, so Lumen shows no forecast\./.test(Z.text()), Z);
check('with no forecast there is no forecast number: only measured and planned', !/tonight, an estimate/.test(Z.html()) && /last night, measured/.test(Z.html()) && /Planned \dh \d\dm target,/.test(Z.text()), Z);

/* ---------- missing and stale data ---------- */
var S2 = nights(DAY, 20, { steady: 0.6, weekend: 1.3 });
var Y = app(JSON.parse(JSON.stringify(S2)), { native: true, clock: { now: NOON } });
Y.tab('trends'); Y.click('vmoves');
check('with three weeks of nights nothing is reported yet, and it says what is missing', /None yet/.test(Y.text()) && /Not enough nights to compare yet\. Needs 6 nights of each kind/.test(Y.text()) && /No forecast yet/.test(Y.text()) && clean(Y), Y);
var S3 = JSON.parse(JSON.stringify(S1)); delete S3.days[DAY]; delete S3.days[ago(1)];
var X = app(S3, { native: true, clock: { now: NOON } });
X.tab('trends'); X.click('vmoves');
check('when last night has not arrived, the measured value is a dash and not a guess', /class="tagk obs">Observed<\/em><b>—<\/b><i>last night is not in yet<\/i>/.test(X.html()) && clean(X), X);
check('the forecast is still an estimate for tonight, kept apart from it', /class="tagk fc">Forecast<\/em>/.test(X.html()) && /Planned \dh \d\dm target,/.test(X.text()), X);
var E = app(fresh(), { native: true, clock: { now: NOON } });
check('with no nights at all the app opens and offers no pattern', clean(E) && !/Seen in your own nights|pattern that held up/.test(E.text()), E);
var sm = JSON.parse(JSON.stringify(S1)); sm.sample = true;
var Sm = app(sm, { native: true, clock: { now: EVENING } });
Sm.tab('trends');
check('sample data never produces a personal pattern', !/class="glass card ntc"/.test(Sm.html()) && clean(Sm), Sm);
Sm.click('vmoves');
check('or a forecast', /Personal comparisons stay off in sample mode/.test(Sm.text()) && !/Forecast/.test(Sm.text()), Sm);

/* ---------- midnight ---------- */
var mid = { now: new Date(2026, 11, 13, 23, 58).getTime() };
var M = app(JSON.parse(JSON.stringify(S1)), { native: true, clock: mid });
M.tab('trends'); M.click('vmoves');
var before = /About (\dh \d\dm) asleep tonight/.exec(M.text());
check('before midnight the forecast is for the night ending Monday', !!before && NT.forecast(S1.days, DAY).target === '2026-12-14', M);
mid.now = new Date(2026, 11, 14, 0, 6).getTime();
M.tab('today'); M.tab('trends'); M.click('vmoves');
var after = /About (\dh \d\dm) asleep tonight/.exec(M.text());
check('after midnight "tonight" is still that same night, not the one after', !!after && after[1] === before[1], M);
check('and it is still the same day until 3 AM, with nothing invented', clean(M) && !/last night is not in yet/.test(M.text()) && /Patterns that held up/.test(M.text()), M);

(async function () {
  /* ---------- upgrade: a state saved by 0.29 ---------- */
  var old = JSON.parse(JSON.stringify(S1));
  LS.add(old, 'oral', { steps: ['brush', 'floss'] }, { at: ago(1) + 'T22:00' });
  LS.add(old, 'metric', { name: 'ApoB', value: 82, unit: 'mg/dL' }, { at: ago(20) + 'T09:00' });
  var U = app(JSON.parse(JSON.stringify(old)), { native: true, clock: { now: NOON } });
  U.tab('trends'); U.click('vmoves');
  check('a 0.29 state opens the new page', /Patterns that held up/.test(U.text()) && /A steady bedtime and time asleep/.test(U.text()) && clean(U), U);
  U.click('vback'); U.tab('today'); U.click('bsheet', 'mode'); U.click('mmode', 'mvd'); // any change, so the app saves
  var now = U.st();
  check('looking at patterns writes nothing: every night and entry is as it was', JSON.stringify(now.days) === JSON.stringify(old.days) && JSON.stringify(now.log) === JSON.stringify(old.log) && now.noticeOff === undefined && now.v === old.v, U);

  /* ---------- backup and restore ---------- */
  var src = JSON.parse(JSON.stringify(S1)); src.noticeOff = { k: 'steady-sleep', until: HB.addDays(DAY, 9) };
  var B = app(JSON.parse(JSON.stringify(src)), { native: true, clock: { now: NOON } });
  B.click('settings'); B.click('xset', 'export'); B.click('backup');
  check('a backup holds the nights and the "not now"', !!B.backup && JSON.parse(B.backup).state.noticeOff.until === src.noticeOff.until && JSON.stringify(JSON.parse(B.backup).state.days) === JSON.stringify(src.days), B);
  await B.cb(B.backupCb, { ok: true });
  var C = app(fresh(), { native: true, clock: { now: NOON } });
  C.click('settings'); C.click('xset', 'export'); C.click('restore');
  await C.cb(C.openCb, { ok: true, text: B.backup });
  C.tab('trends'); C.click('vmoves');
  check('restored on another phone, the same pattern is found again from the nights', /A steady bedtime and time asleep/.test(C.text()) && /About \dh \d\dm asleep tonight/.test(C.text()) && clean(C), C);
  check('and the suggestion stays put away until its date', !/class="glass card nttip"/.test(C.html()) && C.st().noticeOff.until === src.noticeOff.until, C);
  check('nothing derived is stored: patterns and forecasts are worked out from the nights each time', !/"patterns"|"forecast"/.test(JSON.stringify(C.st())), C);

  console.log(n + ' notice checks run');
})().catch(function (e) { console.error(e); process.exit(1); });
