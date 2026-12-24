/* 0.89 Food by your own day through the real app.js over a tiny fake DOM, with the clock at 11:24 AM:
   Ev's phone (a Huel shake at 7, 9, 11, 1 and 1:50) and a phone left on meals. Synthetic data only. */
'use strict';
var fs = require('fs'), path = require('path'), vm = require('vm');
var web = path.join(__dirname, '..', 'assets', 'web', 'js');
function p2(n) { return (n < 10 ? '0' : '') + n; }
var RealDate = Date, real = new RealDate(), FIX = new RealDate(real.getFullYear(), real.getMonth(), real.getDate(), 11, 24).getTime();
function FakeDate() { var a = Array.prototype.slice.call(arguments); return a.length ? new (Function.prototype.bind.apply(RealDate, [null].concat(a)))() : new RealDate(FIX); }
FakeDate.now = function () { return FIX; }; FakeDate.UTC = RealDate.UTC; FakeDate.parse = RealDate.parse; FakeDate.prototype = RealDate.prototype;
var t0 = new RealDate(FIX), TODAY = t0.getFullYear() + '-' + p2(t0.getMonth() + 1) + '-' + p2(t0.getDate());
var Y = new RealDate(FIX - 864e5), YDAY = Y.getFullYear() + '-' + p2(Y.getMonth() + 1) + '-' + p2(Y.getDate());

function run(state, body) {
  function el(id) {
    return { id: id, innerHTML: '', textContent: '', value: '', style: { setProperty: function () {} }, scrollTop: 0, offsetWidth: 1,
      classList: { add: function () {}, remove: function () {}, toggle: function () {} }, handlers: {},
      addEventListener: function (t, f) { this.handlers[t] = f; }, getAttribute: function () { return null; }, click: function () {} };
  }
  var els = { view: el('view'), tabs: el('tabs'), toast: el('toast'), filein: el('filein') };
  var store = { 'lumen.state': JSON.stringify(state) };
  var doc = { getElementById: function (id) { return els[id] || null; }, querySelectorAll: function () { return []; }, documentElement: el('html'), createElement: function () { return el('x'); } };
  els.view.querySelectorAll = function () { return []; };
  var ctx = { window: null, document: doc, localStorage: { getItem: function (k) { return store[k] || null; }, setItem: function (k, v) { store[k] = String(v); } },
    requestAnimationFrame: function (f) { f(); }, setTimeout: function (f, ms) { if (!(ms >= 6000)) f(); }, clearTimeout: function () {}, setInterval: function () { return 1; }, clearInterval: function () {}, console: console, Promise: Promise, JSON: JSON, Math: Math, Date: FakeDate,
    confirm: function () { return true; }, Blob: function () {}, URL: { createObjectURL: function () { return ''; } } };
  ctx.window = ctx; ctx.window.addEventListener = function () {};
  vm.createContext(ctx);
  require('./scripts.js').forEach(function (f) { vm.runInContext(fs.readFileSync(path.join(web, f), 'utf8'), ctx, { filename: f }); });
  function btn(attrs) { return { closest: function () { return this; }, hasAttribute: function (a) { return a in attrs; }, getAttribute: function (a) { return attrs[a]; } }; }
  var api = {
    click: function (act, id) { var a = { 'data-act': act }; if (id !== undefined) a['data-id'] = id; els.view.handlers.click({ target: btn(a) }); },
    tab: function (t) { els.tabs.handlers.click({ target: btn({ 'data-tab': t }) }); },
    html: function () { return els.view.innerHTML; },
    saved: function () { return JSON.parse(store['lumen.state']); },
    toast: function () { return els.toast.textContent || els.toast.innerHTML; },
    els: els
  };
  setTimeout(function () { body(api); }, 0);
}
var n = 0, bad = 0;
function check(name, cond) { n++; if (!cond) { console.error('FAIL ' + name); bad++; process.exitCode = 1; } else console.log('  ok ' + name); }
function count(re, s) { return (s.match(re) || []).length; }

var huel = { id: 'fhuel', name: 'Huel Shake', qty: 1, unit: 'serving', kcal: 400, protein: 30, fav: true };
var coffee = { id: 'fcof', name: 'Black Coffee', qty: 1, unit: 'cup', kcal: 5, fav: true };
var nights = {}; [TODAY, YDAY].forEach(function (d) { nights[d] = { day: d, total: 27000, hrv: 50, hrLow: 52 }; });
var evState = { days: nights, log: [
  { id: 'a1', type: 'food', name: 'Huel Shake', kcal: 400, protein: 30, qty: 1, unit: 'serving', meal: 'breakfast', day: TODAY, at: TODAY + 'T07:04', slot: 'r1@07:00', mod: 1, src: 'lumen' },
  { id: 'a2', type: 'food', name: 'Huel Shake', kcal: 400, protein: 30, qty: 1, unit: 'serving', meal: 'breakfast', day: TODAY, at: TODAY + 'T09:10', slot: 'r1@09:00', mod: 1, src: 'lumen' },
  { id: 'a3', type: 'food', name: 'Black Coffee', kcal: 5, meal: 'breakfast', day: TODAY, at: TODAY + 'T09:40', mod: 1, src: 'lumen' }],
  items: { food: [huel, coffee] },
  foodDay: { mode: 'times', routines: [{ id: 'r1', food: 'fhuel', name: 'Huel Shake', times: ['07:00', '09:00', '11:00', '13:00', '13:50'], remind: true }] } };

run(evState, function (A) {
  A.click('lzskip', 'r1@11:00');
  check('0.98: Skip on the Today card puts it away, and the unlogged 9:00 or 7:00 does not come back', !/data-act="lzhad"/.test(A.html()));
  A.tab('log'); A.click('lpane', 'food');
  check('0.98: the Food page shows it as skipped, and it still counts as not eaten', /class="fd-row skipped"/.test(A.html()) && /2 of 5 today/.test(A.html()));
});

run(evState, function (A) {
  check('Today has the Next Up card for the 11:00 shake with Had It', /class="glass card fd-next"/.test(A.html()) && /Food · Next Shake/.test(A.html()) && /<h2[^>]*>11:00 Shake<\/h2>/.test(A.html()) && />2 of 5 so far</.test(A.html()) && !/ ago</.test((A.html().match(/fd-next[\s\S]*?<\/div><\/div>/) || [''])[0]) && /data-act="lzhad" data-id="r1@11:00">Had It/.test(A.html()));
  A.tab('log'); A.click('lpane', 'food');
  var h = A.html();
  check('the Food page shows calories only up top', /<div class="logstats n1"[^>]*><div><b>805<\/b><span>kcal<\/span>/.test(h));
  check('no breakfast, lunch or dinner headings on Ev\'s phone', !/<h2>Breakfast<\/h2>/.test(h) && !/<h2>Lunch<\/h2>/.test(h));
  check('the Huel Shake checklist: 2 of 5 today, five rows, 11:00 due with Had It', /<h2[^>]*>Huel Shake<\/h2><small class="muted">2 of 5 today/.test(h) && count(/class="fd-row /g, h) === 5 && /class="fd-row due"/.test(h) && /data-act="lzhad" data-id="r1@11:00"/.test(h));
  check('done rows say when, later rows say their time', /<b>7:00 Shake<\/b><small>Had it 7:04 AM/.test(h) && /<b>1:50 Shake<\/b><small>1:50 PM/.test(h));
  check('Search and Scan lead the page, then favorites (not the shake itself), then the checklist', h.indexOf('data-act="lzfind"') >= 0 && h.indexOf('data-act="lzfind"') < h.indexOf('data-act="lzscan"') && h.indexOf('data-act="lzscan"') < h.indexOf('class="glass card fd-rt"') && /data-act="lfood" data-id="fcof"/.test(h) && !/data-act="lfood" data-id="fhuel"/.test(h) && h.indexOf('data-act="lzfind"') < h.indexOf('class="logstats'));
  check('Today so far is in time order', /Today so far/.test(h) && h.indexOf('7:04 AM') < h.indexOf('9:10 AM') && h.indexOf('9:10 AM') < h.indexOf('9:40 AM'));
  check('Arrange your day shows Set Times chosen', /Arrange your day/.test(h) && /data-act="lzmode" data-id="times" class="on"/.test(h));
  A.click('lzhad', 'r1@11:00');
  var s = A.saved(), e = s.log.filter(function (x) { return x.slot === 'r1@11:00' && !x.del; })[0];
  check('Had It logs the shake now, from the saved food, tied to its slot', e && e.at === TODAY + 'T11:24' && e.kcal === 400 && e.name === 'Huel Shake');
  check('now it says 3 of 5 and the Today card has nothing due', /3 of 5 today/.test(A.html()));
  A.click('lzopen', 'r1@13:00');
  check('tapping a row opens its chips in place', /class="chips fd-chips fd-in"/.test(A.html()) && /data-act="lznow" data-id="r1@13:00">Now/.test(A.html()) && /data-act="lzat" data-id="r1@13:00">At 1:00/.test(A.html()) && /data-act="lzhalf"/.test(A.html()) && /data-act="lzskip"/.test(A.html()) && /data-act="lzother"/.test(A.html()));
  A.click('lzskip', 'r1@13:00');
  check('Skip marks it skipped, saved, never missed', /<b>1:00 Shake<\/b><small>Skipped/.test(A.html()) && (A.saved().foodSkip[TODAY] || []).indexOf('r1@13:00') >= 0);
  A.click('lztick', 'r1@13:00');
  check('ticking a skipped one undoes the skip', !A.saved().foodSkip || !(A.saved().foodSkip[TODAY] || []).length);
  A.click('lzhalf', 'r1@13:50');
  var hf = A.saved().log.filter(function (x) { return x.slot === 'r1@13:50' && !x.del; })[0];
  check('Half logs half the calories and half a serving', hf && hf.kcal === 200 && hf.qty === 0.5);
  A.click('lztick', 'r1@13:50');
  check('ticking a done one takes it back', !A.saved().log.some(function (x) { return x.slot === 'r1@13:50' && !x.del; }));
  A.click('lzother', 'r1@13:00');
  check('Other Food opens the food search for that slot', /Add lunch/.test(A.html()));
  A.click('lfood', 'fcof');
  var oth = A.saved().log.filter(function (x) { return x.name === 'Black Coffee' && x.slot === 'r1@13:00' && !x.del; })[0];
  check('what you add there counts for that slot', !!oth);
  // Settings › Food › Your day
  A.click('xset', 'food');
  h = A.html();
  check('Settings › Food starts with Your day: the mode switch and the list of times', /Your day/.test(h) && /data-act="xfdmode" data-id="times" class="on"/.test(h) && /<b>7:00 AM<\/b><i>7:00 Shake<\/i>/.test(h) && /<b>1:50 PM<\/b><i>1:50 Shake<\/i>/.test(h) && /data-act="xfdtadd" data-id="r1">Add a Time/.test(h) && /class="tgl on" data-act="xfdrem" data-id="r1"/.test(h));
  A.click('xfdtdel', 'r1|13:50');
  check('a time can be removed', A.saved().foodDay.routines[0].times.join() === '07:00,09:00,11:00,13:00');
  A.click('xfdrem', 'r1');
  check('reminders can be turned off', A.saved().foodDay.routines[0].remind === false);
  A.click('xfdmode', 'timeline');
  check('switching to Timeline', A.saved().foodDay.mode === 'timeline' && !/xfdtadd/.test(A.html()));
  A.click('xfdmode', 'meals');
  check('and to Meals', A.saved().foodDay.mode === 'meals');
});

// 0.113.1: the 11:00 one logged with the normal Log (the food search), not the checklist.
run(evState, function (A) {
  A.tab('log'); A.click('lpane', 'food'); A.click('lzfind'); A.click('lfood', 'fhuel');
  var mine = A.saved().log.filter(function (x) { return x.name === 'Huel Shake' && x.at === TODAY + 'T11:24' && !x.del; });
  check('0.113.1: a shake logged through the food search is saved once, as a plain entry', mine.length === 1 && !mine[0].slot);
  A.tab('today');
  check('0.113.1: Today no longer asks for the 11:00 shake, nor for the 1:00 one ahead of time', !/fd-next/.test(A.html()));
  A.tab('log'); A.click('lpane', 'food');
  check('0.113.1: the checklist ticks it', /3 of 5 today/.test(A.html()) && /<b>11:00 Shake<\/b><small>Had it 11:24 AM/.test(A.html()));
  A.click('lzhad', 'r1@11:00');
  check('0.113.1: and it can not be logged twice from there', A.saved().log.filter(function (x) { return x.name === 'Huel Shake' && !x.del; }).length === 3);
});

// 0.115.1: another food at 11:05 stands in for the 11:00 shake.
var bowl = JSON.parse(JSON.stringify(evState));
bowl.log.push({ id: 'a4', type: 'food', name: 'Rice Bowl', kcal: 330, meal: 'lunch', day: TODAY, at: TODAY + 'T11:05', mod: 1, src: 'lumen' });
run(bowl, function (A) {
  check('0.115.1: Today does not ask for the 11:00 shake after a meal', !/fd-next/.test(A.html()));
  A.tab('log'); A.click('lpane', 'food');
  check('0.115.1: the checklist closes it, not missed, and counts 2 of 4', /2 of 4 today/.test(A.html()) && /<b>11:00 Shake<\/b><small>Covered by other food/.test(A.html()) && !/Not logged/.test(A.html()));
  A.click('lzopen', 'r1@11:00');
  check('0.115.1: it can still be logged, with nothing to skip', /data-act="lznow" data-id="r1@11:00"/.test(A.html()) && !/data-act="lzskip"/.test(A.html()));
});

// A phone that chose Meals: her day, with a usual lunch saved and yesterday's lunch logged.
var herState = { days: nights, log: [
  { id: 'b1', type: 'food', name: 'Greek Yogurt', kcal: 150, meal: 'breakfast', day: TODAY, at: TODAY + 'T07:30', mod: 1, src: 'lumen' },
  { id: 'b2', type: 'food', name: 'Chicken Salad', kcal: 420, meal: 'lunch', day: YDAY, at: YDAY + 'T12:10', mod: 1, src: 'lumen' }],
  items: { food: [{ id: 'fw', name: 'Turkey Wrap', kcal: 380, qty: 1, unit: 'wrap' }, { id: 'fa', name: 'Apple', kcal: 95, qty: 1, unit: 'apple' }] },
  combos: [{ id: 'c1', name: 'My usual lunch: Turkey Wrap + Apple', foods: ['fw', 'fa'], uses: 3 }], foodDay: { mode: 'meals', routines: [] } };
run(herState, function (A) {
  check('meals phone: Today offers her usual lunch at 11:24', /Food · Lunch Next/.test(A.html()) && /<h2[^>]*>Turkey Wrap \+ Apple<\/h2>/.test(A.html()) && /data-act="lcombo" data-id="c1">Log It/.test(A.html()));
  A.tab('log'); A.click('lpane', 'food');
  var h = A.html();
  check('meals phone keeps Breakfast, Lunch, Dinner and Snack', /<h2>Breakfast<\/h2>/.test(h) && /<h2>Lunch<\/h2>/.test(h) && /<h2>Dinner<\/h2>/.test(h) && /<h2>Snack<\/h2>/.test(h));
  check('Lunch is highlighted with My Usual, Same as Yesterday, Search and Skipped', /class="diary-meal glass fd-now"/.test(h) && /data-act="lcombo" data-id="c1">My Usual/.test(h) && /data-act="lzyest" data-id="lunch">Same as Yesterday/.test(h) && /data-act="lzmskip" data-id="lunch">Skipped/.test(h));
  A.click('lzyest', 'lunch');
  check('Same as Yesterday logs yesterday\'s lunch now', A.saved().log.some(function (x) { return x.name === 'Chicken Salad' && x.day === TODAY && x.meal === 'lunch' && !x.del; }));
  A.click('lzmskip', 'dinner');
  check('a meal can be marked skipped', /<h2>Dinner<\/h2>.*?Skipped/.test(A.html()));
});

// A phone that never chose (0.92): the plain list, with Search and Scan on top; meals and set times are one tap away.
var newState = JSON.parse(JSON.stringify(herState)); delete newState.foodDay;
run(newState, function (A) {
  check('a phone that never chose has no meal card on Today', !/class="glass card fd-next"/.test(A.html()));
  A.tab('log'); A.click('lpane', 'food');
  var h = A.html();
  check('no Breakfast, Lunch, Dinner or Snack sections until you opt in', !/<h2>Breakfast<\/h2>/.test(h) && !/<h2>Lunch<\/h2>/.test(h) && /class="diary-meal glass fd-list"/.test(h) && /Greek Yogurt/.test(h));
  check('Search and Scan are at the very top', h.indexOf('data-act="lzfind"') >= 0 && h.indexOf('data-act="lzfind"') < h.indexOf('Today so far') && /data-act="lzscan"/.test(h));
  check('Arrange your day has List chosen', /data-act="lzmode" data-id="timeline" class="on"/.test(h));
  A.click('lzmode', 'meals');
  check('choosing Meals brings the sections back, saved for this phone', A.saved().foodDay.mode === 'meals' && /<h2>Breakfast<\/h2>/.test(A.html()));
  A.click('lzmode', 'timeline');
  check('and List takes them away again', A.saved().foodDay.mode === 'timeline' && !/<h2>Breakfast<\/h2>/.test(A.html()));
  A.click('lzfind');
  check('Search foods opens the food search', /id="lf-q"/.test(A.html()));
  setTimeout(function () { console.log(n + ' checks, ' + bad + ' failed'); }, 0);
});
