/* The health watch (js/watch.js): what brings a card, what does not, and how training bends after an illness or injury. */
'use strict';
var W = require('../assets/web/js/watch.js'), BW = require('../assets/web/js/longlabs.js');
var bad = 0, n = 0; function check(name, ok, got) { n++; if (!ok) { bad++; console.log('FAIL ' + name, got === undefined ? '' : JSON.stringify(got)); } }
var T = '2026-06-30'; function ago(k) { var t = new Date(T + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() - k); return t.toISOString().slice(0, 10); }
var q = 0; function e(type, k, o) { return Object.assign({ id: 'e' + ++q, type: type, day: ago(k), at: ago(k) + 'T09:00' }, o); }
function m(name, v, unit, k, o) { return e('metric', k || 0, Object.assign({ name: name, value: v, unit: unit }, o)); }
function sy(name, k, o) { return e('symptom', k || 0, Object.assign({ name: name }, o)); }
function look(log, x) { var L = BW.read(BW.fromLog(log, T), 0, x && x.sex); return W.look(Object.assign({ log: log, today: T, days: {}, symptom: function (a) { return a.type === 'symptom' ? a.name : ''; }, rows: L.rows }, x)); }
function ids(log, x) { return look(log, x).map(function (p) { return p.id + ':' + p.level; }); }
function is(name, log, want, x) { var g = ids(log, x); check(name, JSON.stringify(g) === JSON.stringify(want), g); }
function rep(k, f) { var a = []; for (var i = 0; i < k; i++) a.push(f(i)); return a; }

/* ---- readings that should not wait, right at the line ---- */
is('nothing logged says nothing', [], []);
is('180 on top', [m('Systolic BP', 180, 'mmHg'), m('Diastolic BP', 85, 'mmHg')], ['bp:now']);
is('179 on top is a week of readings, not today', [m('Systolic BP', 179, 'mmHg')], ['bp-week:visit']);
is('120 underneath', [m('Diastolic BP', 120, 'mmHg')], ['bp:now']);
is('a very high reading from three days ago is no longer a "now"', [m('Systolic BP', 185, 'mmHg', 3)], ['bp-week:visit']);
is('a second, calmer reading the same day settles it', [m('Systolic BP', 185, 'mmHg'), Object.assign(m('Systolic BP', 124, 'mmHg'), { at: T + 'T09:10' })], ['bp-week:visit']);
is('118 over 76 is fine', [m('Systolic BP', 118, 'mmHg'), m('Diastolic BP', 76, 'mmHg')], []);
is('high on three days', rep(3, function (i) { return m('Systolic BP', 138, 'mmHg', i); }), ['bp-avg:visit']);
is('a low reading alone is fine', [m('Systolic BP', 88, 'mmHg')], []);
is('low and dizzy', [m('Systolic BP', 88, 'mmHg'), sy('Dizzy', 1)], ['bp-low:visit']);
is('glucose 69', [m('Fasting glucose', 69, 'mg/dL')], ['low-sugar:now', 'labs:visit']);
is('glucose 3.8 mmol/L is low too', [m('Glucose', 3.8, 'mmol/L')], ['low-sugar:now']);
is('glucose 5.5 mmol/L is fine', [m('Glucose', 5.5, 'mmol/L')], []);
is('glucose 300', [m('Glucose', 300, 'mg/dL')], ['high-sugar:now']);
is('glucose with no unit is not guessed at', [m('Glucose', 5, '')], []);
is('fever 103 F', [m('Body temperature', 103, '°F')], ['fever:now']);
is('fever 39.5 C', [m('Body temperature', 39.5, '°C')], ['fever:now']);
is('102 F is rest, not a call', [m('Body temperature', 102, '°F')], []);
is('oxygen 91', [m('Blood oxygen', 91, '%')], ['oxygen:now']);
is('oxygen 92', [m('Blood oxygen', 92, '%')], []);
is('oxygen 88 at 9,000 feet is expected', [m('Blood oxygen', 89, '%')], [], { altFt: 9000 });
is('oxygen 80 at 9,000 feet is not', [m('Blood oxygen', 80, '%')], ['oxygen:now'], { altFt: 9000 });
is('a reading said for a date to come is left out', [m('Systolic BP', 190, 'mmHg', -1)], []);
is('a deleted one too', [m('Systolic BP', 190, 'mmHg', 0, { del: true })], []);

/* ---- symptoms ---- */
['Chest pain', 'chest tightness', 'Tightness in chest', 'Slurred speech', 'Numb left arm'.replace('Numb left', 'Numbness in my'), 'Left-sided weakness', 'Worst headache ever', 'Coughing up blood', 'Loss of vision'].forEach(function (s) { is(s, [sy(s)], ['911:now']); });
['No chest pain', 'Headache', 'Heartburn', 'Chest congestion', 'Upper chest day', 'Without chest pain', 'Numb fingers', 'Faint headache'].forEach(function (s) { is(s + ' says nothing', [sy(s)], []); });
is('Fainted', [sy('Fainted')], ['faint:now']); is('Passed out at gym', [sy('Passed out at gym')], ['faint:now']);
is('Short of breath', [sy('Short of breath')], ['breath:now']); is('last week’s chest pain is past the "now"', [sy('Chest pain', 5)], []);
is('the same headache for over three weeks', rep(8, function (i) { return sy('Headache', i * 3); }), ['lasting:visit']);
is('eight days in a row is not three weeks', rep(8, function (i) { return sy('Headache', i); }), []);
is('one that stopped a week ago is left alone', rep(8, function (i) { return sy('Headache', 7 + i * 2.75 | 0); }), []);
is('sore muscles from training never count', rep(20, function (i) { return sy('Sore muscles', i); }), []);

/* ---- toilet ---- */
is('blood once, last week', [e('stool', 7, { flags: ['Saw blood'] })], ['blood:visit']);
is('blood two days, the last today', [e('stool', 1, { flags: ['Saw blood'] }), e('stool', 0, { flags: ['Saw blood'] })], ['blood:now']);
is('black, tarry stool today', [sy('Black tarry stool')], ['blood:now']);
is('burning once', [e('urine', 0, { flags: ['Burning'] })], []); is('burning twice', [e('urine', 0, { flags: ['Burning'] }), e('urine', 1, { flags: ['Burning'] })], ['burn:visit']);
is('red once could be beets', [e('urine', 0, { flags: ['Reddish or brown'] })], []); is('red twice', [e('urine', 0, { flags: ['Reddish or brown'] }), e('urine', 9, { flags: ['Reddish or brown'] })], ['urine:visit']);
is('three watery days', rep(3, function (i) { return e('stool', i, { bristol: 7 }); }), ['loose:visit']); is('two watery days', rep(2, function (i) { return e('stool', i, { bristol: 7 }); }), []);
is('loose for four weeks after normal ones', rep(24, function (i) { return e('stool', i, { bristol: 6 }); }).concat(rep(30, function (i) { return e('stool', 30 + i, { bristol: 4 }); })), ['stool:visit']);
is('always loose is not a change', rep(80, function (i) { return e('stool', i, { bristol: 6 }); }), []);

/* ---- mood, weight, nights ---- */
is('two low weeks', rep(12, function (i) { return e('mood', i, { score: 2 }); }), ['mood:visit']); check('it names 988', /988/.test(look(rep(12, function (i) { return e('mood', i, { score: 1 }); }))[0].text));
is('one low week', rep(6, function (i) { return e('mood', i, { score: 1 }); }), []); is('two mixed weeks', rep(12, function (i) { return e('mood', i, { score: i % 2 ? 2 : 4 }); }), []);
var fell = [e('weight', 150, { kg: 90 }), e('weight', 120, { kg: 90 }), e('weight', 1, { kg: 85 })];
is('5% down', fell, ['weight:visit']); is('not on a GLP-1', fell, [], { glp: true }); is('4% down', [fell[0], fell[1], e('weight', 1, { kg: 86.5 })], []);
function nights(k, v) { var d = {}; for (var i = 0; i < k; i++) d[ago(i)] = { spo2: i < v ? 88 : 96 }; return { days: d, altFt: 0 }; }
{ // A night that is low for the coast is ordinary a mile up: without an altitude only what is low anywhere counts.
  const at = (v, est) => ({ days: Object.fromEntries(Array.from({ length: 10 }, (_, i) => [ago(i), Object.assign({ spo2: v }, est ? { spo2Est: true } : {})])) });
  is('91% nights, altitude not known', [], [], at(91)); is('91% nights at the coast', [], ['night-oxygen:visit'], Object.assign({ altFt: 0 }, at(91)));
  is('91% nights a mile up', [], [], Object.assign({ altFt: 5280 }, at(91))); is('84% nights, altitude not known', [], ['night-oxygen:visit'], at(84));
  is('an estimate just under the line says nothing', [], [], Object.assign({ altFt: 0 }, at(92, true)));
}
is('six low nights of ten', [], ['night-oxygen:visit'], nights(10, 6)); is('three low nights of ten', [], [], nights(10, 3));

/* ---- blood work ---- */
is('LDL 190 with no range typed', [m('LDL-C', 190, 'mg/dL', 20)], ['labs:visit']); is('LDL 189', [m('LDL-C', 189, 'mg/dL', 20)], []);
is('typed as "LDL" in mg/dl', [m('LDL', 195, 'mg/dl', 20)], ['labs:visit']); is('A1c 6.5', [m('HbA1c', 6.5, '%', 20)], ['labs:visit']);
is('A1c 6.0', [m('HbA1c', 6, '%', 20)], []); is('hemoglobin 12.5 is low for a man', [m('Hemoglobin', 12.5, 'g/dL', 9)], ['labs:visit'], { sex: 'm' }); is('and not for a woman', [m('Hemoglobin', 12.5, 'g/dL', 9)], [], { sex: 'f' });
is('the lab’s own range wins', [m('LDL-C', 195, 'mg/dL', 20, { reference: '0-200' })], []);
is('any other test outside the range typed with it', [m('TSH', 9, 'mIU/L', 20, { reference: '0.4 - 4.5' })], ['labs:visit']); is('half a year later it has been said', [m('TSH', 9, 'mIU/L', 190, { reference: '0.4 - 4.5' })], []);
check('no medicine is ever suggested', look([m('LDL-C', 250, 'mg/dL'), m('Systolic BP', 190, 'mmHg'), sy('Chest pain'), m('Glucose', 400, 'mg/dL')]).concat(look(fell)).every(function (p) { return !/statin|insulin|metformin|aspirin|ibuprofen|supplement|dose/i.test(p.text); }));

/* ---- order and putting away ---- */
check('the one that cannot wait comes first', ids([m('LDL-C', 250, 'mg/dL', 3), sy('Chest pain')])[0] === '911:now');
var p = look([sy('Fainted')])[0], v = look(fell)[0];
check('put away until something new is logged', W.acked(p, { faint: { key: p.key, day: T, level: 'now' } }, T) && !W.acked(p, { faint: { key: 'older', day: T, level: 'now' } }, T) && !W.acked(p, {}, T));
check('a visit comes back after 30 days if it is still true', W.acked(v, { weight: { key: 'x', day: ago(29), level: 'visit' } }, T) && !W.acked(v, { weight: { key: 'x', day: ago(30), level: 'visit' } }, T));

/* ---- hard training held ---- */
var H = function (log) { return W.holdHard({ log: log, today: T, symptom: function (a) { return a.type === 'symptom' ? a.name : ''; } }); };
check('hard minutes wait after fainting, chest pain or very high pressure', H([sy('Fainted', 10)]) === 'symptoms' && H([m('Diastolic BP', 110, 'mmHg', 4)]) === 'pressure' && H([sy('Headache'), m('Systolic BP', 150, 'mmHg')]) === '' && H([sy('Fainted', 20)]) === '');

/* ---- how training bends ---- */
function body(issues, logs) { return function (k) { return W.bodyState({ issue: function (d) { for (var i in issues) if (ago(+i) === d) return issues[i]; return ''; }, entries: function (d) { return (logs || []).filter(function (a) { return a.day === d; }); }, symptom: function (a) { return a.type === 'symptom' ? a.name : ''; } }, ago(k)).k; }; }
var b = body({ 5: 'injury' }); check('one injury entry: rest that day and the next two, then normal', [6, 5, 4, 3, 2].map(b).join() === ',rest,rest,rest,', [6, 5, 4, 3, 2].map(b));
b = body({ 9: 'injury', 8: 'injury', 7: 'injury', 6: 'injury', 5: 'injury', 4: 'injury' }); check('logged daily: three days of rest, then easy movement, and two days after', [9, 8, 7, 6, 5, 4, 3, 2, 1].map(b).join() === 'rest,rest,rest,care,care,care,care,care,', [9, 8, 7, 6, 5, 4, 3, 2, 1].map(b));
b = body({ 3: 'illness' }); check('illness: rest, one easy day, normal', [3, 2, 1].map(b).join() === 'ill,care,', [3, 2, 1].map(b));
b = body({ 3: 'injury', 2: 'resolved' }); check('marked resolved ends it', b(2) === '' && b(1) === '');
b = body({}, [sy('Fever', 0)]); check('a fever or sick tag rests the day', b(0) === 'ill' && body({}, [m('Body temperature', 100.4, '°F')])(0) === 'ill' && body({}, [m('Body temperature', 99.5, '°F')])(0) === '' && body({}, [sy('Headache')])(0) === '');
check('“I feel fine” wins over the tag', body({ 0: 'resolved' }, [sy('Fever', 0)])(0) === '');

/* ---- visits due ---- */
function ex(kind, k, next, o) { return e('exam', k, Object.assign({ kind: kind, next: next }, o)); } var nm = function (x) { return x.title || x.kind; };
var D = W.due([ex('dental', 200, ago(5)), ex('eye exam', 300, ago(-20)), ex('eye exam', 700, ago(330)), ex('physical', 10, ago(-31)), ex('vaccination', 400, ago(30), { title: 'Flu' }), ex('vaccination', 300, '', { title: 'Tetanus' })], T, nm);
check('past or within 30 days, soonest first, replaced by a newer one of its kind', D.map(function (x) { return x.name + (x.late ? '!' : ''); }).join() === 'Flu!,dental!,eye exam', D);
console.log(n + ' watch checks run' + (bad ? ', ' + bad + ' failed' : '')); process.exit(bad ? 1 : 0);
