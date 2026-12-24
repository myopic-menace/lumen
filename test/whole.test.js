/* whole.js: what each area is rated on, and when it says nothing. All numbers are made up. */
'use strict';
var WH = require('../assets/web/js/whole.js'), BW = require('../assets/web/js/longlabs.js'), WA = require('../assets/web/js/watch.js'), SC = require('../assets/web/js/score.js');
var n = 0; function check(name, ok, x) { n++; if (!ok) { console.error('FAIL ' + name + (x === undefined ? '' : ' ' + JSON.stringify(x))); process.exit(1); } }
var T = '2026-12-17', ago = function (k) { return SC.addDays(T, -k); }, id = 0;
function E(type, k, o) { return Object.assign({ id: 'e' + (id++), type: type, day: ago(k), at: ago(k) + 'T20:00' }, o); }
// o: { nights: k -> day record or null, train: k -> {mod,vig,str}, log, ... }
function X(o) {
  var days = {}, back = function (d) { return Math.round((Date.parse(T) - Date.parse(d)) / 864e5); }; for (var k = 0; k < 120; k++) { var r = o.nights && o.nights(k); if (r) days[ago(k)] = r; }
  var log = o.log || [];
  return Object.assign({ today: T, days: days, log: log, sex: 'm', age: 40, heightCm: null, watch: [], labsDue: 0, train: function (d) { return o.tr ? o.tr(back(d)) : null; }, bed: function (d) { return o.bed ? o.bed(back(d)) : 1350; }, pulse: function () { return null; }, fit: function () { return null; }, pct: function (v) { return v; },
    food: function () { return null; }, plan: function () { return { protein: 100, fiber: 30 }; }, checkin: function () { return null; }, no: function () { return []; }, labs: function (d) { return BW.read(BW.fromLog(log.filter(function (e) { return e.type === 'metric'; }), d), 0, 'm').rows; }, due: function (d) { return WA.due(log, d, function (e) { return e.title || e.kind; }); }, len: String, nice: String }, o.x);
}
function st(o, k) { return WH.page(X(o))[k]; }
function night(h, e) { return { total: h * 3600, efficiency: e === undefined ? 92 : e }; }

/* nothing logged: nothing is rated, and every area says what it needs */
var P = WH.page(X({})); check('no data, no ratings', WH.KEYS.length === 12 && WH.KEYS.every(function (k) { return P[k].state === null && P[k].pts === null && P[k].so && P[k].move === 0; }), P);
check('and no words that broke', !/undefined|NaN|Infinity/.test(JSON.stringify(P)));

/* sleep */
check('13 nights are not enough', st({ nights: function (k) { return k < 13 ? night(8) : null; } }, 'sleep').state === null);
check('long steady nights are good', st({ nights: function () { return night(7.6); } }, 'sleep').state === 2);
check('under 6 hours needs work', st({ nights: function () { return night(5.8); } }, 'sleep').state === 0);
check('6 and a half is in between', st({ nights: function () { return night(6.5); } }, 'sleep').state === 1);
check('estimated nights never count', st({ nights: function () { return Object.assign(night(8), { sleepEstimated: true }); } }, 'sleep').state === null);
check('good length does not hide a bedtime all over the place', st({ nights: function () { return night(8); }, bed: function (k) { return 1350 + (k % 2 ? 100 : -100); } }, 'sleep').state === 0);
check('very long nights are not full marks', st({ nights: function () { return night(10.2); } }, 'sleep').state === 1);
var s = st({ nights: function (k) { return night(k < 28 ? 7.5 : 6); } }, 'sleep'); check('better than last month', s.move === 1 && s.day === T, s);
check('a small wobble is not a change', st({ nights: function (k) { return night(k < 28 ? 7.1 : 7); } }, 'sleep').move === 0);
check('no earlier rating, no arrow', st({ nights: function (k) { return k < 30 ? night(8) : null; } }, 'sleep').move === 0);

/* fitness */
var fit = function (v) { return { x: { fit: function () { return { v: v, day: ago(30) }; } } }; };
check('fitness needs a test', st({ x: { pulse: function () { return 50; } } }, 'fit').state === null);
check('top quarter is good, bottom quarter needs work', st(fit(80), 'fit').state === 2 && st(fit(50), 'fit').state === 1 && st(fit(20), 'fit').state === 0);
check('a test without age or sex is not compared', st({ x: { fit: fit(80).x.fit, pct: function () { return null; } } }, 'fit').state === null);
check('a high pulse asleep holds it down', st({ x: { fit: fit(80).x.fit, pulse: function () { return 74; } } }, 'fit').state === 0);

/* movement: today is still going */
var walk = function (a, b) { return { nights: function (k) { return { steps: k ? a : 100 }; }, tr: function () { return { mod: b / 7, vig: 0, str: 0 }; } }; };
check('8,500 steps and 170 minutes are good', st(walk(8500, 170), 'move').state === 2 && st(walk(8500, 170), 'move').day === ago(1));
check('steps without active minutes are not', st(walk(8500, 80), 'move').state === 1);
check('3,000 steps need work', st(walk(3000, 200), 'move').state === 0);
check('fewer steps are enough past 60', st(Object.assign(walk(6500, 200), { x: { age: 66 } }), 'move').state === 2);

/* strength: nothing logged is unknown, stopping is not */
check('never logged is unknown', st({ tr: function () { return { mod: 30, vig: 0, str: 0 }; } }, 'str').state === null);
check('twice a week, 50 minutes', st({ tr: function (k) { return { mod: 0, vig: 0, str: k % 7 === 1 || k % 7 === 4 ? 25 : 0 }; } }, 'str').state === 2);
check('once a week, 25 minutes', st({ tr: function (k) { return { mod: 0, vig: 0, str: k % 7 === 1 ? 25 : 0 }; } }, 'str').state === 1);
check('stopped five weeks ago while still logging walks', st({ tr: function (k) { return { mod: 20, vig: 0, str: k > 35 && k % 7 === 1 ? 30 : 0 }; } }, 'str').state === 0);
check('one first session is not a rating', st({ tr: function (k) { return { mod: 0, vig: 0, str: k === 2 ? 30 : 0 }; } }, 'str').state === null);
var fell = st({ tr: function (k) { return { mod: 0, vig: 0, str: k % 7 === 1 || k > 28 && k % 7 === 4 ? 25 : 0 }; } }, 'str');
check('less strength says how much, now and then', fell.move === -1 && fell.say === '25 minutes over 1 day a week' && fell.was === '50 minutes over 2 days a week', fell);

/* blood pressure */
var bp = function (s, d, days, from) { var L = []; for (var k = from || 0; k < (from || 0) + days; k++) L.push(E('metric', k, { name: 'Systolic BP', value: s, unit: 'mmHg' }), E('metric', k, { name: 'Diastolic BP', value: d, unit: 'mmHg' })); return { log: L }; };
check('two days are not a rating', st(bp(118, 76, 2), 'bp').state === null);
check('normal, raised, high', st(bp(118, 76, 4), 'bp').state === 2 && st(bp(120, 76, 4), 'bp').state === 1 && st(bp(129, 79, 4), 'bp').state === 1 && st(bp(130, 76, 4), 'bp').state === 0 && st(bp(118, 80, 4), 'bp').state === 0);
check('the edge just under normal is good', st(bp(119, 79, 4), 'bp').state === 2);
check('readings from two months ago do not count', st(bp(118, 76, 5, 40), 'bp').state === null);

/* blood work */
var lab = function (name, v, u, k) { return E('metric', k || 20, { name: name, value: v, unit: u }); };
check('cholesterol alone is not a rating', st({ log: [lab('LDL-C', 80, 'mg/dL')] }, 'blood').state === null);
check('both fine', st({ log: [lab('LDL-C', 80, 'mg/dL'), lab('HbA1c', 5.2, '%')] }, 'blood').state === 2);
check('one to watch', st({ log: [lab('LDL-C', 130, 'mg/dL'), lab('HbA1c', 5.2, '%')] }, 'blood').state === 1);
check('one for the doctor', st({ log: [lab('LDL-C', 80, 'mg/dL'), lab('HbA1c', 7, '%')] }, 'blood').state === 0);
check('over a year old is no longer a rating', st({ log: [lab('LDL-C', 80, 'mg/dL', 400), lab('HbA1c', 5.2, '%', 400)] }, 'blood').state === null);
check('two tests a hair apart are not a change', st({ log: [lab('LDL-C', 101, 'mg/dL', 100), lab('HbA1c', 5.2, '%', 100), lab('LDL-C', 99, 'mg/dL', 5)] }, 'blood').move === 0);
check('a real drop is', st({ log: [lab('LDL-C', 160, 'mg/dL', 100), lab('HbA1c', 5.2, '%', 100), lab('LDL-C', 95, 'mg/dL', 5)] }, 'blood').move === 1);

/* food */
var eat = function (days, f) { return { x: { food: function (d) { var k = Math.round((Date.parse(T) - Date.parse(d)) / 864e5); return k >= 1 && k <= days ? f : null; } } }; };
check('six full days are not enough', st(eat(6, { protein: 110, fiber: 31, sodium: 2000, satFat: 15 }), 'food').state === null);
check('enough protein and fiber', st(eat(8, { protein: 110, fiber: 31, sodium: 2000, satFat: 15 }), 'food').state === 2);
check('half the fiber needs work', st(eat(8, { protein: 110, fiber: 14, sodium: 2000, satFat: 15 }), 'food').state === 0);
check('too much salt holds it at getting there', st(eat(8, { protein: 110, fiber: 31, sodium: 3300, satFat: 15 }), 'food').state === 1);
check('a food with no fiber on its label is unknown, not zero', st(eat(8, { protein: 110, fiber: null, sodium: 2000, satFat: 15 }), 'food').state === null);

/* weight */
var body = function (waist, h, kg) { return { log: [E('weight', 3, { kg: kg || 80 }), E('weight', 9, { kg: kg || 80 }), E('measure', 5, { site: 'waist', cm: waist })], x: { heightCm: h } }; };
check('no height, no rating', st(body(85, null), 'weight').state === null && /your height/.test(st(body(85, null), 'weight').so));
check('waist under half your height', st(body(85, 180), 'weight').state === 2 && st(body(90, 180), 'weight').state === 1 && st(body(108, 180), 'weight').state === 0);
check('underweight is never good', st(body(65, 180, 55), 'weight').state === 0 && st(body(65, 180, 55), 'weight').thin);

/* mood */
var feel = function (days, m, s2) { return { x: { checkin: function (d) { var k = Math.round((Date.parse(T) - Date.parse(d)) / 864e5); return k < days ? { score: m(k), stress: s2 } : null; } } }; };
check('nine days are not enough', st(feel(9, function () { return 4; }), 'mood').state === null);
check('mostly good days', st(feel(20, function () { return 4; }), 'mood').state === 2);
check('always middling is not good', st(feel(20, function () { return 3; }), 'mood').state === 1);
check('half low days', st(feel(20, function (k) { return k % 2 ? 4 : 2; }), 'mood').state === 0);
check('high stress every day holds it down', st(feel(20, function () { return 4; }, 5), 'mood').state === 1);

/* digestion, teeth */
var stool = function (days, b, flags) { var L = []; for (var k = 0; k < days; k++) L.push(E('stool', k, { bristol: b(k), flags: flags || [] })); return { log: L }; };
check('digestion', st(stool(6, function () { return 4; }), 'gut').state === null && st(stool(12, function () { return 4; }), 'gut').state === 2 && st(stool(12, function (k) { return k % 2 ? 4 : 1; }), 'gut').state === 1 && st(stool(12, function () { return 1; }), 'gut').state === 0);
check('straining every time is not good', st(stool(12, function () { return 4; }, ['Strained']), 'gut').state < 2);
var brush = function (days, both, floss, no) { var L = []; for (var k = 1; k <= days; k++) { L.push(E('oral', k, { steps: floss ? ['brush', 'floss'] : ['brush'] })); if (both) L.push(E('oral', k, { at: ago(k) + 'T07:30', steps: ['brush'] })); } return { log: L, x: { no: function () { return no || []; } } }; };
check('brushing twice and flossing', st(brush(10, true, true), 'teeth').state === 2);
check('without floss it is getting there', st(brush(10, true, false), 'teeth').state === 1);
check('a morning nobody answered is unknown', st(brush(10, false, true), 'teeth').state === null);
check('a morning answered no counts', st(brush(10, false, true, ['morning']), 'teeth').state === 1);

/* checkups */
var visit = function (kind, k, next) { return E('exam', k, { kind: kind, next: next }); };
check('visits', st({ log: [visit('eye exam', 50)] }, 'check').state === null && st({ log: [visit('dental', 100), visit('checkup', 200)] }, 'check').state === 2 && st({ log: [visit('checkup', 200)] }, 'check').state === 1 && st({ log: [visit('dental', 300, ago(20)), visit('checkup', 200)] }, 'check').state === 0);

/* the health watch wins */
P = WH.page(X(Object.assign(stool(12, function () { return 4; }), { x: { watch: [{ id: 'blood', level: 'visit', key: ago(2), title: 'Tell your doctor about the blood', text: '' }] } })));
check('something to show a doctor needs work, whatever the average', P.gut.state === 0 && P.gut.cap && P.gut.move === 0);
P = WH.page(X({ x: { watch: [{ id: 'mood', level: 'visit', key: ago(1), title: 'Two low weeks', text: '' }] } })); check('even with too few readings to rate', P.mood.state === 0 && P.mood.day === ago(1));
P = WH.page(X({ x: { watch: [{ id: 'bp', level: 'now', key: 'x', title: 'Take it again', text: '' }] } })); check('one reading to repeat is not a rating', P.bp.state === null);

/* one next step */
var mk = function (o) { var q = {}; WH.KEYS.forEach(function (k) { q[k] = { state: k in o ? o[k] : null, move: 0 }; }); return q; }, all = function (v, o) { var q = {}; WH.KEYS.forEach(function (k) { q[k] = v; }); return mk(Object.assign(q, o)); };
check('safety first', WH.next(all(0), { now: { id: 'labs' }, step: 'easy' }).why === 'watch' && WH.next(all(0), { now: { id: 'bp-week' } }).k === 'bp');
check('then an overdue visit', WH.next(all(0), { step: 'easy' }).k === 'check');
check('then rest', WH.next(all(0, { check: 2 }), { rest: true, step: 'easy' }).why === 'rest');
check('the roadmap leads where it has a say', WH.next(all(2, { sleep: 0, food: 0 }), { step: 'easy' }).k === 'fit');
check('another area that needs work', WH.next(all(2, { food: 0 }), { step: 'easy' }).k === 'food');
check('with little known, the easiest reading', WH.next(mk({ move: 1 }), { step: 'easy' }).k === 'sleep' && WH.next(mk({ move: 1 }), { step: 'easy' }).why === 'ask');
check('all good and nothing to do', WH.next(all(2), {}).why === 'keep');
/* with the checkups page answered, its list decides */
var CL2 = function (L) { return st({ x: { checks: function () { return L; } } }, 'check'); }, I = function (s) { return { name: 'Flu shot', state: s }; };
check('one due needs some work', CL2([I('due'), I('ok')]).state === 1 && /Flu shot is due/.test(CL2([I('due'), I('ok')]).say)); check('nothing due and most known is good', CL2([I('ok'), I('unsure')]).state === 2);
check('mostly unknown is not rated', CL2([I('ok'), I('unsure'), I('unsure')]).state === null); check('not used yet: the visits on file decide', /no visits/.test(CL2(null).so));
console.log('whole.test.js: ' + n + ' checks passed');
