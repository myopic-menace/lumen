/* Care (0.29): oral-care sessions, quick eye care, skincare routines, symptoms, labs and the care history, through
   the real app.js over a fake DOM with a clock the test controls. Covers what these screens must never get wrong:
   a day with no entry is unknown, values stay as entered, like is compared with like, and nothing lands on Today.
   Also the past, midnight, no network, a state saved by the version before, exports, and backup and restore.
   Synthetic data only. */
'use strict';
var fs = require('fs'), path = require('path'), vm = require('vm');
var LS = require('../assets/web/js/store.js');
global.LumenStore = LS;
var HB = require('../assets/web/js/habits.js'), P = require('../assets/web/js/parse.js'), SM = require('../assets/web/js/sample.js'), CR = require('../assets/web/js/care.js');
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
function of(A, type) { return A.st().log.filter(function (e) { return e.type === type && !e.del; }); }

// A fixed Sunday late morning, so nothing here depends on when the test runs.
var DAY = '2026-12-13', NOON = new Date(2026, 11, 13, 10, 42).getTime();
function ago(k) { return HB.addDays(DAY, -k); }
function fresh() { return LS.migrate({ days: {}, imports: [], sample: false, goals: { steps: 8000, cal: 400 } }); }
function nights(S, end, len) { P.ingestFile(S.days, 'sample.json', JSON.stringify(SM.make(end, len))); return S; }
// Words that would turn "nothing logged" into a claim about the day.
var CLAIMS = /not done|didn.t|skipped today|missed|symptom-free today|no symptoms|0 sessions|0 times/i;

/* ---------- Log: one row, and nothing on Today ---------- */
var A = app(nights(fresh(), DAY, 30), { native: true, clock: { now: NOON } });
check('Today has nothing about care', !/Oral care|Vision care|Skincare|Care history/.test(A.text()) && clean(A), A);
A.tab('log');
A.click('fopen','events'); A.click('fopen','other');
check('Other has one Care row', (A.html().match(/data-act="fopen" data-id="care"/g) || []).length === 1 && /Care Teeth, eyes, skin, symptoms, labs/.test(A.text()), A);
A.click('fopen', 'care');
check('Care lists the four logs and the two kinds of record', ['Oral care', 'Vision care', 'Skincare', 'Symptom', 'Labs and measurements', 'Care history'].every(function (w) { return A.text().indexOf(w) >= 0; }) && clean(A), A);
check('an empty day is called unknown, and nothing claims it did not happen', /A day with no entry is unknown/.test(A.text()) && !CLAIMS.test(A.text()), A);

/* ---------- oral care: one session, several steps ---------- */
A.click('fkgo', 'oral');
check('a first session starts with brushing on', /aria-pressed="true" data-act="fkostep" data-id="brush"/.test(A.html()) && (A.html().match(/aria-pressed="true" data-act="fkostep"/g) || []).length === 1, A);
check('all five steps are offered', ['Brushing', 'String floss', 'Water flosser', 'Mouthwash', 'Tongue scraper'].every(function (w) { return A.text().indexOf(w) >= 0; }), A);
A.click('fkostep', 'mouthwash'); A.click('fkostep', 'floss');
A.field('ck-note', 'New floss'); A.click('fksave');
var oral = of(A, 'oral');
check('one tap on Save makes one entry with every step, in their usual order', oral.length === 1 && oral[0].steps.join() === 'brush,floss,mouthwash' && oral[0].note === 'New floss' && oral[0].at === DAY + 'T10:42', A);
check('and Care now says what was logged and when', /Oral care Logged 10:42 AM · brushing, string floss, mouthwash/.test(A.text()), A);
A.undo();
check('Undo takes the session back', of(A, 'oral').length === 0, A);
A.click('fkgo', 'oral'); A.click('fkostep', 'floss'); A.click('fksave');
A.click('fkgo', 'oral');
check('the next session starts from the last one', (A.html().match(/aria-pressed="true" data-act="fkostep" data-id="(\w+)"/g) || []).length === 2 && /Starts from your last session/.test(A.text()), A);
check('with today\'s sessions listed under it', /Logged today/.test(A.text()) && /Brushing, String floss/.test(A.text()), A);
A.click('fkostep', 'brush'); A.click('fkostep', 'floss');
check('a session with no step cannot be saved', /data-act="fksave" disabled/.test(A.html()), A);
A.click('fksave');
check('and saving it anyway adds nothing', of(A, 'oral').length === 1, A);
// logged for yesterday evening
A.click('fkostep', 'tongue'); A.click('fwhen');
A.field('lf-day', ago(1)); A.field('lf-at', '21:30'); A.click('fwhenok');
A.click('fksave');
check('a session can be logged for an earlier time', of(A, 'oral').length === 2 && of(A, 'oral').some(function (e) { return e.at === ago(1) + 'T21:30' && e.steps.join() === 'tongue'; }), A);

/* ---------- eyes: one tap, optional symptoms, exams kept apart ---------- */
A.click('fkgo', 'eye');
check('eye care is two one-tap buttons', /data-act="fkeye" data-id="drops"/.test(A.html()) && /data-act="fkeye" data-id="compress"/.test(A.html()) && /Tap to log/.test(A.text()), A);
check('with no score and no diagnosis', /no vision score and no diagnosis/.test(A.text()) && !/\d+\s*\/\s*100|vision score of/i.test(A.text()), A);
A.click('fkeye', 'drops');
check('one tap logs eye drops for both eyes, now', of(A, 'eye').length === 1 && of(A, 'eye')[0].care === 'drops' && of(A, 'eye')[0].side === 'both' && of(A, 'eye')[0].at === DAY + 'T10:42', A);
check('and the screen stays, with the count', /Eye drops Logged 1 time today/.test(A.text()) && /data-act="fkeye"/.test(A.html()), A);
A.click('fkside', 'left'); A.click('fkeye', 'compress'); A.click('fkeye', 'drops');
check('a side can be picked first', of(A, 'eye').length === 3 && of(A, 'eye').filter(function (e) { return e.side === 'left'; }).length === 2 && /Eye drops Logged 2 times today/.test(A.text()), A);
A.undo();
check('Undo takes back only the last tap', of(A, 'eye').length === 2, A);
A.click('fkeyesym', 'Dryness');
var dry = of(A, 'symptom')[0];
check('an eye symptom is one tap', !!dry && dry.name === 'Dryness' && dry.area === 'eye' && dry.side === 'left' && dry.severity === undefined, A);
check('the three eye symptoms are offered', ['Dryness', 'Eye strain', 'Blurry vision'].every(function (w) { return A.html().indexOf('data-act="fkeyesym" data-id="' + w + '"') >= 0; }), A);
A.click('ledit', dry.id);
check('opening it offers how strong it was, optional', /How strong optional/.test(A.text()) && /Which eye/.test(A.text()) && /Change entry/.test(A.text()), A);
A.click('fksev', 2); A.field('ck-note', 'After screen work'); A.click('fksave');
dry = of(A, 'symptom')[0];
check('strength and a note are added to the same entry', of(A, 'symptom').length === 1 && dry.severity === 2 && dry.note === 'After screen work' && dry.at === DAY + 'T10:42', A);
check('and it comes back to Vision care', /Vision care/.test(A.text()) && /data-act="fkeye"/.test(A.html()) && /Dryness/.test(A.text()), A);
A.click('fkgo', 'exams');
check('exams and prescriptions are a separate history', /Care history/.test(A.text()) && /No records yet/.test(A.text()), A);
A.click('fback');
check('back from there returns to Vision care', /data-act="fkeye"/.test(A.html()), A);
A.click('fback');
check('and back again to Care', /Labs and measurements/.test(A.text()) && /Vision care Eye drops · Warm compress today/.test(A.text()), A);

/* ---------- skincare: a routine kept for next time, exceptions on the day ---------- */
A.click('fkgo', 'skin');
check('late morning opens the morning routine with a starting list', /class="on" aria-pressed="true" data-act="fkskwhen" data-id="morning"/.test(A.html()) && /A starting point/.test(A.text()) && (A.html().match(/aria-pressed="true" data-act="fkskstep"/g) || []).length === 3, A);
A.click('fkskedit');
A.field('ck-step', 'Vitamin C'); A.click('fkskadd');
A.click('fkskdrop', 1);
A.field('ck-step', 'Moisturizer'); A.click('fksksave');
check('the routine is saved as edited', A.st().care.skin.morning.join() === 'Cleanser,Sunscreen,Vitamin C,Moisturizer' && !A.st().care.skin.evening, A);
check('and every step is on to begin with', (A.html().match(/aria-pressed="true" data-act="fkskstep"/g) || []).length === 4 && /Every step is on/.test(A.text()), A);
A.click('fkskstep', 2);
A.field('ck-note', 'Mild redness on the cheeks'); A.click('fksave');
var skin = of(A, 'skin')[0];
check('a session keeps what was done, what was left out this time, and the note', !!skin && skin.routine === 'morning' && skin.steps.join() === 'Cleanser,Sunscreen,Moisturizer' && skin.skipped.join() === 'Vitamin C' && skin.note === 'Mild redness on the cheeks', A);
check('no score or photo is asked for', !/photo is required|rate your skin/i.test(A.text()), A);
A.click('fkgo', 'skin');
check('the exception was for that day only', (A.html().match(/aria-pressed="true" data-act="fkskstep"/g) || []).length === 4, A);
A.click('fkskwhen', 'evening');
check('evening has its own routine', /Evening routine/.test(A.text()) && /Treatment/.test(A.text()), A);
A.click('fkskstep', 0); A.click('fkskstep', 1); A.click('fkskstep', 2);
check('with every step left out there is nothing to save', /data-act="fksave" disabled/.test(A.html()), A);
A.click('fback');
// a later change to the routine does not rewrite the past
A.click('ledit', skin.id);
check('an old session opens with its own steps', /Change entry/.test(A.text()) && /Vitamin C/.test(A.text()), A);
A.click('fkskstep', 2); A.click('fksave');
skin = of(A, 'skin')[0];
check('and a left-out step can be put back', skin.steps.join() === 'Cleanser,Sunscreen,Vitamin C,Moisturizer' && skin.skipped === undefined, A);

/* ---------- symptoms: what, when, optionally how strong ---------- */
A.click('fkgo', 'symptom');
var hadSym = of(A, 'symptom').length;
A.click('fksave');
check('a symptom needs only what it is, and Save says so when it is missing', of(A, 'symptom').length === hadSym && /Pick or type what it is/.test(A.els.toast.textContent) && /How strong optional/.test(A.text()) && /Lumen does not diagnose/.test(A.text()), A);
A.click('fksym', 'Headache'); A.click('fksave');
check('saved with no strength when none is given', of(A, 'symptom').some(function (e) { return e.name === 'Headache' && e.severity === undefined && !e.area; }), A);
A.click('fkgo', 'symptom');
A.field('ck-name', 'Jaw tightness'); A.click('fksev', 1);
A.click('fksave');
check('anything else can be typed', of(A, 'symptom').some(function (e) { return e.name === 'Jaw tightness' && e.severity === 1; }), A);
A.click('fkgo', 'symptom');
check('and what was typed before is offered next time', /data-act="fksym" data-id="Jaw tightness"/.test(A.html()), A);
check('the check-in\'s own symptom flag is untouched', !A.st().log.some(function (e) { return e.type === 'mood'; }), A);
A.click('fback');

/* ---------- labs: as written, like with like ---------- */
A.click('fkgo', 'labs');
check('Labs starts empty and says what to add', /No results yet/.test(A.text()) && /data-act="fklabadd"/.test(A.html()), A);
function addLab(B, f, day) {
  B.click('fklabadd');
  Object.keys(f).forEach(function (k) { B.field('lf-' + k, f[k]); });
  B.field('lf-day', day); B.field('lf-at', '08:00');
  B.click('lsave');
}
addLab(A, { name: 'ApoB', value: '91', unit: 'mg/dL', reference: '<90', method: 'Lab A, fasting' }, ago(120));
addLab(A, { name: 'ApoB', value: '82.0', unit: 'mg/dL', reference: '<90', method: 'Lab A, fasting' }, ago(10));
var apo = of(A, 'metric').filter(function (e) { return e.name === 'ApoB'; });
check('a result keeps its value as typed, its unit, range, source and date', apo.length === 2 && apo[1].value === 82 && apo[1].entered === '82.0' && apo[1].unit === 'mg/dL' && apo[1].reference === '<90' && apo[1].method === 'Lab A, fasting' && apo[1].day === ago(10) && apo[0].entered === undefined, A);
check('saving comes back to Labs with the newest result as written', /ApoB 82\.0 mg\/dL Dec 3 · lab reference <90 · Lab A, fasting/.test(A.text()), A);
check('the change is against the earlier result in the same unit', /Before that: 91 mg\/dL on Aug 15 \(−9 mg\/dL\)\./.test(A.text()) && !/different sources/.test(A.text()), A);
addLab(A, { name: 'LDL-C', value: '2.9', unit: 'mmol/L', reference: '<3.0', method: 'Lab B' }, ago(5));
addLab(A, { name: 'LDL-C', value: '118', unit: 'mg/dL', reference: '<100', method: 'Lab A' }, ago(200));
check('results in different units are shown as written and not compared', /LDL-C 2\.9 mmol\/L/.test(A.text()) && /Recorded in mmol\/L and mg\/dL\. Results in different units are shown as written and not compared\./.test(A.text()) && !/Before that: 118/.test(A.text()), A);
addLab(A, { name: 'hs-CRP', value: '<0.3', unit: 'mg/L', method: 'Lab A' }, ago(10));
addLab(A, { name: 'hs-CRP', value: '0.8', unit: 'mg/L', method: 'Home kit' }, ago(100));
var crp = of(A, 'metric').filter(function (e) { return e.name === 'hs-CRP' && e.day === ago(10); })[0];
check('a result written as a limit is kept as a limit', crp.entered === '<0.3' && /hs-CRP <0\.3 mg\/L/.test(A.text()), A);
check('and is never subtracted from; a different source is pointed out', /Before that: 0\.8 mg\/L on Sep 4\. The two list different sources or conditions/.test(A.text()), A);
A.click('fklabadd'); A.field('lf-name', 'ApoB'); A.field('lf-value', 'low'); A.click('lsave');
check('a value with no number in it is not saved', of(A, 'metric').length === 6, A);
A.click('lcancel');
check('Cancel returns to Labs', /Labs and measurements/.test(A.text()) && /data-act="fklabadd"/.test(A.html()), A);
A.click('ledit', apo[1].id);
check('a result opens in the form with the value as it was written', /Edit/.test(A.text()) && /id="lf-value"[^>]*value="82\.0"/.test(A.html()), A);
A.field('lf-name', 'ApoB'); A.field('lf-value', '84'); A.field('lf-unit', 'mg/dL'); A.field('lf-reference', '<90'); A.field('lf-method', 'Lab A, fasting'); A.field('lf-day', ago(10)); A.field('lf-at', '08:00');
A.click('lsave');
apo = of(A, 'metric').filter(function (e) { return e.name === 'ApoB'; });
check('correcting it replaces the written value too', apo[1].value === 84 && apo[1].entered === undefined && /ApoB 84 mg\/dL/.test(A.text()), A);
A.click('fback'); A.click('fback');
A.tab('today'); A.click('mopen', 'roadmap'); A.click('mroadfold', 'blood');
check('the roadmap reads ApoB against the range typed with it', /ApoB [^·]{0,160}84 mg\/dL/.test(A.text()), A);
check('and compares the mmol/L result with nothing: it says so and keeps the older mg/dL one', /LDL-C .*118 mg\/dL/.test(A.text()) && /Not compared: LDL-C 2\.9 mmol\/L \(Dec 8\)/.test(A.text()), A);

/* ---------- care history: dated records, apart from the daily log ---------- */
A.tab('log'); A.click('fopen', 'care'); A.click('fkgo', 'exams'); A.click('fkexamadd');
check('a record cannot be saved without its kind', /data-act="fksave" disabled/.test(A.html()), A);
A.field('ck-day', ago(40)); A.field('ck-title', 'Annual eye exam'); A.field('ck-provider', 'Example Eye Clinic'); A.click('fkexkind', 'prescription');
check('what was typed survives picking the kind', /value="Annual eye exam"/.test(A.html()) && /value="Example Eye Clinic"/.test(A.html()) && new RegExp('id="ck-day"[^>]*value="' + ago(40) + '"').test(A.html()), A);
check('a prescription has fields for each eye', /id="ck-rx-right-sph"/.test(A.html()) && /id="ck-rx-left-axis"/.test(A.html()) && /id="ck-rx-pd"/.test(A.html()), A);
A.field('ck-rx-right-sph', '-1.25'); A.field('ck-rx-right-cyl', '-0.50'); A.field('ck-rx-right-axis', '090'); A.field('ck-rx-right-add', '');
A.field('ck-rx-left-sph', '-1.00'); A.field('ck-rx-left-cyl', ''); A.field('ck-rx-left-axis', ''); A.field('ck-rx-left-add', ''); A.field('ck-rx-pd', '63');
A.field('ck-result', 'Eye pressure 15 and 16 mmHg. No change advised.'); A.field('ck-next', '2027-11-01'); A.field('ck-note', '');
A.click('fksave');
var ex = of(A, 'exam')[0];
check('the record is dated by the visit and kept exactly as typed', !!ex && ex.day === ago(40) && ex.at === ago(40) + 'T12:00' && ex.kind === 'prescription' && ex.title === 'Annual eye exam' && ex.provider === 'Example Eye Clinic' &&
  ex.rx.right.sph === '-1.25' && ex.rx.right.cyl === '-0.50' && ex.rx.right.axis === '090' && ex.rx.left.sph === '-1.00' && ex.rx.left.cyl === undefined && ex.rx.pd === '63' && ex.next === '2027-11-01' && /15 and 16 mmHg/.test(ex.result), A);
check('Care history lists it newest first with the prescription as written', /Nov 3 2026 · Glasses or contacts prescription Annual eye exam Example Eye Clinic Right: sphere -1\.25, cylinder -0\.50, axis 090 Left: sphere -1\.00 PD 63 As reported: Eye pressure 15 and 16 mmHg/.test(A.text()), A);
A.click('fkexamadd'); A.click('fkexkind', 'vaccination'); A.field('ck-day', ago(3)); A.field('ck-title', 'Flu shot'); A.click('fksave');
check('a vaccination or screening goes in the same history', of(A, 'exam').length === 2 && A.text().indexOf('Flu shot') < A.text().indexOf('Annual eye exam'), A);
A.click('ledit', ex.id);
A.field('ck-day', ago(40)); A.field('ck-title', 'Annual eye exam'); A.field('ck-provider', 'Example Eye Clinic'); A.field('ck-result', ex.result); A.field('ck-next', ''); A.field('ck-note', 'Bring old glasses');
A.field('ck-rx-right-sph', '-1.25'); A.field('ck-rx-right-cyl', '-0.50'); A.field('ck-rx-right-axis', '090'); A.field('ck-rx-right-add', ''); A.field('ck-rx-left-sph', '-1.00'); A.field('ck-rx-left-cyl', ''); A.field('ck-rx-left-axis', ''); A.field('ck-rx-left-add', ''); A.field('ck-rx-pd', '63');
A.click('fksave');
ex = of(A, 'exam').filter(function (e) { return e.kind === 'prescription'; })[0];
check('a record can be changed, and a cleared field is cleared', ex.note === 'Bring old glasses' && ex.next === undefined && ex.rx.right.axis === '090' && ex.at === ago(40) + 'T12:00' && /Care history/.test(A.text()), A);
A.click('fback'); A.click('fback');
A.click('lday', ago(3));
check('records stay out of the daily log', !/Flu shot/.test(A.text()), A);
A.click('ltoday'); A.click('lall');

/* ---------- the daily log, Today and Trends ---------- */
check('today\'s Log lists the care entries, each under its own name', /Oral care Brushing, String floss/.test(A.text()) && /Eye drops Both eyes/.test(A.text()) && /Skincare Morning routine · 4 steps/.test(A.text()) && /Headache/.test(A.text()), A);
A.click('fopen','events'); A.click('fopen','other');
check('and the Care row sums up the day', /Care Oral care · Eye care ×2 · Skincare · 3 symptoms/.test(A.text()), A);
A.tab('log');
var one = of(A, 'oral').filter(function (e) { return e.day === DAY; })[0];
A.click('ledit', one.id);
check('a care entry opens from the Log list', /Change session/.test(A.text()) && /Remove this entry/.test(A.text()), A);
A.click('fkostep', 'waterfloss'); A.click('fksave');
check('and saving returns to the Log, with the entry changed in place', of(A, 'oral').filter(function (e) { return e.id === one.id; })[0].steps.join() === 'brush,floss,waterfloss' && /<h1>Log<\/h1>/.test(A.html()), A);
A.click('ledit', one.id); A.click('fkdel');
check('removing it leaves a tombstone, not a hole', A.st().log.some(function (e) { return e.id === one.id && e.del; }) && of(A, 'oral').length === 1, A);
A.tab('today');
check('Today still shows nothing about care', !/Oral care|Eye drops|Skincare|Headache|Flu shot/.test(A.text()) && clean(A), A);
check('and Today has no second way into the Log', !/Today.s log/.test(A.text()) && !/data-act="tolog"/.test(A.html()), A);
A.tab('trends');
check('Health says when the newest lab result came, and its page opens it', /Blood work<\/b><small>[^<]*(<em[^>]*>[^<]+<\/em>|Dec 8)/.test(A.html()) && (A.click('vtopic', 'labs'), /LDL-C/.test(A.text())) && /data-act="vopen" data-id="labs:[^"]*ldl/i.test(A.html()), A);
A.click('vtab','metrics'); A.click('vall');
check('Trends opens, and the labs that were logged are metrics there', /id="tlist"/.test(A.html()) && /data-act="vgrp" data-id="labs"/.test(A.html()) && (A.click('vgrp', 'labs'), /ApoB/.test(A.text())) && clean(A), A);

/* ---------- a day with no entry is unknown ---------- */
var mid = { now: new Date(2026, 11, 13, 23, 58).getTime() };
var M = app(nights(fresh(), DAY, 10), { native: true, clock: mid });
M.tab('log'); M.click('fopen', 'care'); M.click('fkgo', 'oral'); M.click('fksave');
M.click('fkgo', 'eye'); M.click('fkeye', 'drops'); M.click('fback');
check('late at night the entries land on that day', of(M, 'oral')[0].at === DAY + 'T23:58' && of(M, 'eye')[0].day === DAY, M);
mid.now = new Date(2026, 11, 14, 3, 6).getTime();
M.tab('today'); M.tab('log'); M.click('fopen', 'care');
check('after the day turns at 3 AM Care says when each was last logged, and nothing about the new day', /Oral care Last logged Dec 13/.test(M.text()) && /Vision care Last logged Dec 13/.test(M.text()) && !CLAIMS.test(M.text()) && clean(M), M);
M.click('fkgo', 'eye');
check('the eye screen makes no claim about the new day either', /Tap to log/.test(M.text()) && /unknown, not symptom-free/.test(M.text()) && !/Logged today/.test(M.text()), M);
M.click('fkeye', 'compress'); M.click('fback');
check('an entry after 3 AM is on the new date', of(M, 'eye').some(function (e) { return e.at === '2026-12-14T03:06' && e.day === '2026-12-14' && e.care === 'compress'; }), M);
check('no entry was written for anything that was not logged', M.st().log.filter(function (e) { return CR.isCare(e); }).length === 3 && !M.st().log.some(function (e) { return e.type === 'skin' || e.type === 'symptom'; }), M);

/* ---------- exports ---------- */
var F = {}; LS.files(A.st()).forEach(function (f) { F[f.name] = f.text; });
var careRows = F['lumen-care.csv'].trim().split('\n');
check('lumen-care.csv has one row an entry and none for empty days', careRows[0] === CR.EXPORT_HEAD.join(',') && careRows.length - 1 === A.st().log.filter(function (e) { return CR.isCare(e) && !e.del; }).length, A);
check('it carries the session steps, what was left out and the prescription as written', /oral,,tongue/.test(F['lumen-care.csv']) && /skin,morning,"Cleanser; Sunscreen; Vitamin C; Moisturizer"/.test(F['lumen-care.csv']) && /"Right: sphere -1\.25, cylinder -0\.50, axis 090 \| Left: sphere -1\.00 \| PD 63"/.test(F['lumen-care.csv']), A);
check('lumen-labs.csv keeps the value as written, the unit, the range and the source', new RegExp(ago(10) + ',08:00,hs-CRP,0\\.3,<0\\.3,mg/L,,Lab A').test(F['lumen-labs.csv']) && /LDL-C,2\.9,2\.9,mmol\/L,<3\.0,Lab B/.test(F['lumen-labs.csv']) && /LDL-C,118,118,mg\/dL,<100,Lab A/.test(F['lumen-labs.csv']), A);
check('the long log and the JSON hold them too', /,oral,/.test(F['lumen-log.csv']) && /,exam,/.test(F['lumen-log.csv']) && JSON.parse(F['lumen-data.json']).state.care.skin.morning.length === 4, A);

(async function () {
  /* ---------- upgrade: a state saved by 0.28 ---------- */
  var old = nights(fresh(), DAY, 40);
  LS.add(old, 'food', { name: 'Example lunch', kcal: 400 }, { at: ago(1) + 'T12:00' });
  LS.add(old, 'metric', { name: 'ApoB', value: 82, unit: 'mg/dL', method: 'lab', reference: '<90' }, { at: ago(20) + 'T09:00' });
  LS.add(old, 'metric', { name: 'Day demand', value: 4, unit: '/5' }, { at: ago(1) + 'T21:00', src: 'review' });
  LS.add(old, 'mood', { energy: 3, stress: 2, issue: 'illness' }, { at: ago(1) + 'T08:00' });
  var U = app(JSON.parse(JSON.stringify(old)), { native: true, clock: { now: NOON } });
  U.tab('log'); U.click('fopen', 'care');
  check('a 0.28 state opens Care with nothing logged and nothing claimed', /Brushing, floss and the rest in one session/.test(U.text()) && !CLAIMS.test(U.text()) && clean(U), U);
  U.click('fkgo', 'labs');
  check('its lab result is in Labs as it was; a day rating from the evening review is not a lab', /ApoB 82 mg\/dL/.test(U.text()) && /lab reference <90 · lab/.test(U.text()) && !/Day demand/.test(U.text()), U);
  U.click('fback'); U.click('fkgo', 'eye'); U.click('fkeye', 'drops');
  var now = U.st();
  check('logging care adds one entry and changes none of the old ones', now.log.length === old.log.length + 1 && JSON.stringify(now.log.slice(0, old.log.length)) === JSON.stringify(old.log) && JSON.stringify(now.days) === JSON.stringify(old.days) && now.v === old.v, U);

  /* ---------- backup and restore ---------- */
  var src = A.st();
  var B = app(JSON.parse(JSON.stringify(src)), { native: true, clock: { now: NOON } });
  B.click('settings'); B.click('xset', 'export'); B.click('backup');
  check('a backup holds the care log, the records and the routine', !!B.backup && JSON.stringify(JSON.parse(B.backup).state.log) === JSON.stringify(src.log) && JSON.parse(B.backup).state.care.skin.morning.join() === src.care.skin.morning.join(), B);
  await B.cb(B.backupCb, { ok: true });
  var C = app(nights(fresh(), DAY, 3), { native: true, clock: { now: NOON } });
  C.click('settings'); C.click('xset', 'export'); C.click('restore');
  await C.cb(C.openCb, { ok: true, text: B.backup });
  var got = C.st();
  check('restoring on another phone brings every entry back, tombstones included', JSON.stringify(got.log) === JSON.stringify(src.log) && got.care.skin.morning.join() === src.care.skin.morning.join(), C);
  C.tab('log'); C.click('fopen', 'care'); C.click('fkgo', 'exams');
  check('the restored history reads the same', /Annual eye exam/.test(C.text()) && /Right: sphere -1\.25, cylinder -0\.50, axis 090/.test(C.text()) && /Flu shot/.test(C.text()), C);
  C.click('fback'); C.click('fkgo', 'labs');
  check('and so do the labs', /hs-CRP <0\.3 mg\/L/.test(C.text()) && /LDL-C 2\.9 mmol\/L/.test(C.text()), C);
  C.click('fback'); C.click('fkgo', 'skin');
  check('and the saved routine', (C.html().match(/data-act="fkskstep"/g) || []).length === 4 && /Every step is on/.test(C.text()), C);
  await C.cb(-1, {});
  C.click('settings'); C.click('xset', 'export'); C.click('restore');
  var bad = JSON.parse(B.backup); bad.state.log.push({ id: 'x1', type: 'oral-surgery', at: DAY + 'T09:00', day: DAY, mod: 1 });
  await C.cb(C.openCb, { ok: true, text: JSON.stringify(bad) });
  check('a backup with an entry of an unknown kind is refused whole', /not a readable Lumen backup/.test(C.els.toast.textContent) && JSON.stringify(C.st().log) === JSON.stringify(src.log), C);

  console.log(n + ' care checks run');
})().catch(function (e) { console.error(e); process.exit(1); });
