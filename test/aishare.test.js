/* Share with AI: the file has every kind of record, says what it summarized, fits its budget and never carries a secret.
   Made-up data only. */
'use strict';
var AI = require('../assets/web/js/aishare.js'), LS = require('../assets/web/js/store.js'), SC = require('../assets/web/js/score.js'), P = require('../assets/web/js/parse.js'), SM = require('../assets/web/js/sample.js');
var app = require('./page.fixture.js');
var n = 0;
function check(name, ok, more) { n++; if (ok) console.log('  ok ' + name); else { console.error('FAIL ' + name + (more ? '\n' + String(more).slice(0, 1500) : '')); process.exitCode = 1; } }
var day = '2026-12-16';
function fresh(nights) {
  var S = LS.migrate({ days: {}, imports: [], sample: false, goals: { steps: 8000, cal: 400 } });
  P.ingestFile(S.days, 'sample.json', JSON.stringify(SM.make(day, nights))); return S;
}
function ctx(S, more) {
  return Object.assign({ S: S, today: day, now: day + ' 20:00', zone: 'America/Denver', scores: function (d) { var s = SC.day(S.days, d, S.goals), z = { score: null, parts: [] }; return { sleep: s.sleep || z, readiness: s.readiness || z, activity: s.activity || z }; }, targets: S.goals, plans: [], fresh: { ring: 'last read ' + day + ' 19:58.' } }, more || {});
}
function rich(S, d, i) {
  function at(t) { return { at: d + 'T' + t }; }
  LS.add(S, 'food', { name: 'Example shake', qty: 2, unit: 'scoop', kcal: 400, protein: 30, barcode: '5012345678900' }, at('08:00'));
  LS.add(S, 'supplement', { name: 'Example tablet', dose: 1, unit: 'tablet' }, at('06:50'));
  LS.add(S, 'supplement', { name: 'Example capsule', dose: 2, unit: 'capsule' }, at('06:50'));
  LS.add(S, 'mood', { score: 4, energy: 3, note: 'Felt "fine", mostly' }, at('07:00'));
  LS.add(S, 'dailyTag', { name: 'Late meal', status: i % 2 ? 'yes' : 'no' }, at('21:00'));
  LS.add(S, 'habit', { item: 'h1', name: 'Stretch' }, at('07:10'));
}

/* ---------- a full record ---------- */
var S = fresh(60);
LS.saveItem(S, 'supplement', { name: 'Example tablet', dose: 1, unit: 'tablet', med: true, tod: 'morning', ings: [{ n: 'Example', a: 5, u: 'mg' }] });
for (var i = 0; i < 40; i++) rich(S, SC.addDays(day, -i), i);
var A = { at: day + 'T12:00' };
LS.add(S, 'weight', { kg: 80, fatPct: 20 }, A); LS.add(S, 'measure', { site: 'waist', cm: 90 }, A);
LS.add(S, 'strength', { exercise: 'Leg press', mode: 'total', sets: [{ reps: 8, kg: 100, feel: 'ok' }, { reps: 8, kg: 100 }] }, A);
LS.add(S, 'cardio', { activity: 'Walk', min: 30, km: 2 }, A); LS.add(S, 'workout', { name: 'Yoga', min: 20 }, A);
LS.add(S, 'note', { kind: 'gratitude', text: '1. Sun\n2. Coffee' }, A); LS.add(S, 'stool', { bristol: 4 }, A); LS.add(S, 'urine', { color: 3 }, A);
LS.add(S, 'sexual', { with: 'partner' }, A); LS.add(S, 'libido', { libido: 3 }, A); LS.add(S, 'cycle', { flow: 'light' }, A); LS.add(S, 'glp', { dose: '5 mg', site: 'belly-left' }, A);
LS.add(S, 'oral', { steps: ['brush'] }, A); LS.add(S, 'eye', { care: 'drops' }, A); LS.add(S, 'symptom', { name: 'Headache', severity: 2 }, A); LS.add(S, 'skin', { routine: 'evening', steps: ['Cleanser'] }, A);
LS.add(S, 'exam', { kind: 'dental', title: 'Cleaning', result: 'No cavities' }, A); LS.add(S, 'breath', { pattern: 'slow', min: 5 }, A); LS.add(S, 'water', { ml: 500 }, A); LS.add(S, 'caffeine', { name: 'Coffee', mg: 90 }, A); LS.add(S, 'alcohol', { drinks: 1, name: 'Wine' }, A);
LS.add(S, 'todo', { name: 'Book the dentist' }, A); LS.add(S, 'metric', { name: 'LDL cholesterol', value: 90, unit: 'mg/dL', reference: 'under 100' }, A);
var gone = LS.add(S, 'note', { kind: 'note', text: 'deleted secret note' }, A); LS.remove(S, gone.id);
LS.add(S, 'metric', { name: 'HbA1c', value: 5.4, unit: '%', entered: '5.40' }, { at: '2026-01-05T09:00' });
S.days[day].hrDay = [[600, 70, 40, 12, 12], [610, 80, 40, 12, 12]]; S.days[day].hrNight = [[0, 60], [500, 50], [1000, 55]]; S.days[day].newReading = 7.5;
S.visit = { note: 'Ask about sleep' };
var out = AI.build(ctx(S)), T = out.text;
// 0.145: the words are checked against the scores themselves, so they can't fall behind again.
[['readiness_score', 'readiness'], ['sleep_score', 'sleep'], ['movement_score', 'activity']].forEach(function (x) {
  var said = (new RegExp('- ' + x[0] + ':[^\\n]*').exec(T) || [''])[0], parts = SC.day(S.days, day, { train: function () { return { mod: 20, vig: 5, str: 10 }; } })[x[1]].parts, on = parts.filter(function (p) { return !p.off; }).map(function (p) { return p.w; }).sort().join();
  check(x[0] + ' is described with the shares it really has', (said.match(/\d+(?=%)/g) || []).sort().join() === on && parts.filter(function (p) { return p.off; }).every(function (p) { return said.indexOf('up to ' + p.w + ' each') > 0; }), said + ' ' + on);
});
Object.keys(LS.TYPES).filter(function (k) { return k !== 'habit' && k !== 'todo'; }).forEach(function (k) {
  var label = { dailyTag: 'Tags, happened: Late meal', supplement: 'Supplements and meds: Example tablet 1 tablet; Example capsule 2 capsules' }[k] || LS.TYPES[k].label;
  check('a logged ' + k + ' is in the file', T.indexOf('- 12:00 ' + label) >= 0 || T.indexOf(' ' + label) >= 0, T.slice(T.indexOf('## Everything logged'), T.indexOf('## Everything logged') + 2500));
});
check('sections in order, the overview before the detail', ['Read this first', 'What the numbers mean', 'Overview', 'Medications and supplements', 'Plans', 'What was summarized', 'Every day', 'Heart rate', 'Everything logged'].map(function (t) { return T.indexOf('\n## ' + t); }).every(function (v, j, a) { return v > 0 && (!j || v > a[j - 1]); }));
check('weight and distance are in US units and say so', /weight 176\.4 lb/.test(T) && /distance 1\.2 mi/.test(T) && /8 x 220\.5 lb \(ok\)/.test(T));
check('a lab keeps its value as written, its unit and its date', /2026-01-05 Health number: HbA1c \(5\.40 %\)/.test(T), T.match(/.*HbA1c.*/));
check('a medication, its dose and what is in it', /Example tablet, MEDICATION, 1 tablet, morning\. Logged on 30 of the last 30 days\. One tablet holds: Example 5 mg\./.test(T), T.match(/.*MEDICATION.*/));
check('habits and to-dos from older versions are left out, and the file says so', T.indexOf('Stretch') < 0 && T.indexOf('Book the dentist') < 0 && /Ticked habits and to-dos from older versions of Lumen are left out\./.test(T));
check('the ring maker\'s scores are only explained when there are any', T.indexOf('other_maker') < 0);
(function () {
  var P = fresh(40); P.tagRules = [{ id: 'a', name: 'Earplugs', mode: 'recurring', from: '2026-12-10', home: true }, { id: 'b', name: 'Eye mask', mode: 'recurring', from: '2026-12-01' }, { id: 'c', name: 'Earplugs', mode: 'recurring', from: '2026-11-01', to: '2026-12-09', est: true }];
  LS.addNightsAway ? LS.addNightsAway(P, '2026-12-05', '2026-12-06') : P.nightsAway = [{ from: '2026-12-05', to: '2026-12-06' }];
  LS.saveItem(P, 'supplement', { name: 'New tablet', dose: 1, unit: 'tablet' }); LS.saveItem(P, 'supplement', { name: 'Shelf tablet', dose: 1, unit: 'tablet' });
  ['2026-12-14', '2026-12-16'].forEach(function (d) { LS.add(P, 'supplement', { name: 'New tablet', dose: 1, unit: 'tablet' }, { at: d + 'T08:00' }); });
  LS.add(P, 'metric', { name: 'Systolic BP', value: 121, unit: 'mmHg', pair: 'abc123' }, { at: '2026-12-16T09:00' });
  var t = AI.build(ctx(P)).text;
  check('a thing assumed every night is one entry with its stretches in order', (t.match(/Earplugs/g) || []).length === 1 && /Earplugs \(2026-11-01 to 2026-12-09, estimated; since 2026-12-10, only at home\)\. Eye mask \(since 2026-12-01\)\./.test(t), t.match(/.*Earplugs.*/g));
  check('a supplement logged for three days is not one missed for a month', /New tablet.*First logged 2026-12-14, on 2 of the 3 days since\./.test(t) && /Shelf tablet.*Never logged\./.test(t) && /They don't show that a dose was missed/.test(t), t.match(/.*tablet.*/g));
  check('the tie between two blood pressure numbers stays inside', /Systolic BP \(121 mmHg\)/.test(t) && t.indexOf('abc123') < 0, t.match(/.*Systolic.*/));
})();
check('a reading Lumen adds later still gets a column', /other_new_reading/.test(T));
check('heart rate by hour is an average', /\n2026-12-16,,,,,,,,,,,75,/.test(T), T.match(/Awake, average[^]{0,300}/));
check('a deleted entry stays out, and internals do too', T.indexOf('deleted secret note') < 0 && T.indexOf('5012345678900') < 0 && !/undefined|\[object|NaN/.test(T), T.match(/.*(undefined|\[object|NaN).*/));
var rows = T.split('\n## Every day')[1].split('\n## ')[0].trim().split('\n').slice(1), cols = rows[0].split(',').length;
check('every daily row has as many cells as the header', rows.length === 61 && rows.every(function (r) { return r.replace(/"[^"]*"/g, '').split(',').length === cols; }), rows.length);
check('a day with no food log has a blank, not a zero', (function () { var h = rows[0].split(','), r = rows[55].split(','); return r[h.indexOf('kcal_eaten')] === ''; })());

/* ---------- secrets and unknown settings ---------- */
S.fdcKey = 'SECRETKEY1'; S.settings = { token: 'SECRETKEY2' }; S.gh = { token: 'SECRETKEY3' }; S.care = { apiKey: 'SECRETKEY4' };
check('nothing in the saved state is copied unless it is named', !/SECRETKEY/.test(AI.build(ctx(S)).text));

/* ---------- metric, and an empty Lumen ---------- */
S.units = 'metric'; T = AI.build(ctx(S)).text;
check('metric units when they are chosen', /weight 80 kg/.test(T) && /weight_kg/.test(T) && !/ lb\b/.test(T.split('## Overview')[1]));
var E = LS.migrate({ days: {}, imports: [], sample: false, goals: {} });
check('an empty Lumen still makes a readable file', /^# Health data/.test(AI.build(ctx(E)).text) && !/undefined|NaN/.test(AI.build(ctx(E)).text));

/* ---------- years of heavy logging stay within the budget ---------- */
var B = fresh(60), long = 'word '.repeat(300), base = JSON.parse(JSON.stringify(B.days)), keys = Object.keys(base);
for (i = 0; i < 1200; i++) { var d = SC.addDays(day, -i); B.days[d] = B.days[d] || base[keys[i % keys.length]]; rich(B, d, i); if (i % 2) LS.add(B, 'note', { kind: 'note', text: long }, { at: d + 'T13:00' }); LS.add(B, 'cardio', { activity: 'Walk', min: 30 }, { at: d + 'T17:00' }); }
LS.add(B, 'metric', { name: 'LDL cholesterol', value: 101, unit: 'mg/dL' }, { at: '2024-02-01T09:00' });
var t0 = Date.now(), big = AI.build(ctx(B));
check('three heavy years fit (' + big.text.length + ' characters in ' + (Date.now() - t0) + ' ms)', big.text.length <= AI.BUDGET && big.text.length > AI.BUDGET * 0.3);
check('it says what was left out or summarized', /## What was summarized\n/.test(big.text) && /weekly averages/.test(big.text) && (!big.left.length || /Left out because the file was too long/.test(big.text)), big.left);
check('older days are weekly, then monthly', /\n## Older days as weekly averages/.test(big.text) && /\n## More than a year ago as monthly averages/.test(big.text) && /\n2024-0\d,/.test(big.text));
check('the newest day is always there in full', new RegExp('### ' + day + ' Wed\n').test(big.text));

/* ---------- the button ---------- */
(async function () {
  var S2 = fresh(40), sent = [], cleared = 0, sync = null, clock = { now: new Date(2026, 11, 16, 20, 0).getTime() };
  function native(o) {
    sent = []; sync = null; o = o || {};
    return app(o.state || S2, { native: true, hc: o.hc, clock: clock, ring: Object.assign({ paired: true, keySaved: true, lastSync: clock.now - 60000, battery: 80 }, o.ring), answer: function (m, a) {
      if (m === 'shareFile') { sent.push(a); return { ok: true }; } if (m === 'shareFileClear') { cleared++; return { ok: true }; } if (m === 'ringSync') { sync = a.cb; return { pending: true }; }
    } });
  }
  S2.hrAge = 38; S2.sex = 'm'; S2.checks = { list: true, a: { td: { from: '1900-01-01', to: '2016-12-16' }, hepb: { skip: true } } };
  var X = native(); X.tab('data');
  check('off by default, in More', /data-id="aishare"[^]*?<b>Share with AI<\/b><i>Off/.test(X.html()) && X.html().indexOf('data-id="aishare"') > X.html().indexOf('id="setmore"'));
  X.click('xset', 'aishare');
  check('no share button until it is switched on', !/data-act="aishare"/.test(X.html()) && /data-act="aishareon"/.test(X.html()));
  X.click('aishareon'); check('switched on and saved', /data-act="aishare"/.test(X.html()) && X.st().aiShare === true);
  X.click('aishare'); check('a tap reads the ring first', sync !== null && !sent.length && /data-act="aisharenow"/.test(X.html()), X.text());
  await X.cb(sync, { ok: false, error: 'The ring did not answer.' }); X.flush();
  check('a ring out of reach still shares, and the file says so', sent.length === 1 && sent[0].name === 'lumen-health-2026-12-16.txt' && /could not be read just now \(/.test(sent[0].text), X.text());
  check('checkups they answered about are in it, unsure ones are not', /Checkups, from their own answers[^\n]*Tetanus booster due \(last in 2016 or before\)/.test(sent[0].text) && !/Hepatitis B/.test(sent[0].text), (sent[0].text.match(/Checkups.*/) || [''])[0]);
  check('the real app fills in scores and longevity', /Readiness today: \d+/.test(sent[0].text) && /Longevity: /.test(sent[0].text) && !/undefined|NaN|\[object/.test(sent[0].text), (sent[0].text.match(/.*(undefined|NaN|\[object).*/) || [''])[0]);
  X.click('aishare'); X.click('aisharenow'); check('Share now does not wait', sent.length === 2);
  await X.cb(sync, { ok: false }); check('the late answer does not share twice', sent.length === 2);
  X.click('aishare'); X.tab('today'); await X.cb(sync, { ok: false }); check('leaving the page never opens a share sheet elsewhere', sent.length === 2);
  X.tab('data'); X.click('xset', 'aishare'); check('the file waits on its page', /Open the share sheet/.test(X.html())); X.click('aishare'); check('and opens with one tap', sent.length === 3);
  X.click('aishareon'); check('switching it off removes the button and the file', !/data-act="aishare"/.test(X.html()) && cleared === 1);
  var Y = native({ ring: { paired: false }, hc: true, state: Object.assign(JSON.parse(JSON.stringify(S2)), { aiShare: true }) });
  await Y.cb(Y.readId, { ok: true, ex: [], days: {} });
  Y.tab('data'); Y.click('xset', 'aishare'); Y.click('aishare');
  check('without a ring it waits for Health Connect', !sent.length && /Checking Health Connect/.test(Y.text()), Y.text()); await Y.cb(Y.readId, { ok: false });
  check('then shares, and says that read failed', sent.length === 1 && /Health Connect: not read just now/.test(sent[0].text), Y.text());
  Y.click('aishare'); await Y.cb(Y.readId, { ok: true, ex: [], days: {} }); check('a read that worked is said too', sent.length === 2 && /Health Connect: read just now/.test(sent[1].text), sent[1] && sent[1].text.slice(300, 900));
  var Z = native({ state: Object.assign(JSON.parse(JSON.stringify(S2)), { aiShare: true, sample: true }) }); Z.tab('data'); Z.click('xset', 'aishare');
  check('sample data is never shared', !/data-act="aishare"/.test(Z.html()));
  check('no errors on the page', !X.errors.length && !Y.errors.length);
  /* ---------- 0.147.1: wake-ups are a count, and the two heart rates asleep are told apart ---------- */
var W = fresh(3); W.days[day].wakes = [{ at: day + 'T03:10', min: 4, moved: true }, { at: day + 'T05:00', min: 3, moved: true }]; W.days[SC.addDays(day, -1)].nightCut = true;
var wt = AI.build(ctx(W)).text, rows = wt.split('\n'), head = rows.filter(function (l) { return /^date,weekday/.test(l); })[0].split(','), own = rows.filter(function (l) { return l.indexOf(day + ',') === 0 && l.split(',').length === head.length; })[0];
check('wake-ups are a number', own && own.split(',')[head.indexOf('wakeups')] === '2' && !/\[object/.test(wt), own);
check('a night the ring stopped in says so', /ring stopped in the night/.test(wt) === true, wt);
check('average and lowest asleep are told apart', /Compare each only with itself/.test(wt));

console.log(n + ' Share with AI checks' + (process.exitCode ? ' (failures above)' : ' pass'));
})();
