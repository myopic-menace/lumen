/* Tests for ring.js: decoders against the reference project's known answers, then a made-up night and day. Run with TZ=America/Denver. */
'use strict';
var R = require('../assets/web/js/ring.js');
var n = 0;
function eq(name, want, got) {
  if (JSON.stringify(want) !== JSON.stringify(got)) { console.log('FAIL ' + name + ': want ' + JSON.stringify(want) + ' got ' + JSON.stringify(got)); process.exit(1); }
  n++;
}
function near(name, want, got, tol) { if (!(Math.abs(want - got) <= tol)) { console.log('FAIL ' + name + ': want ~' + want + ' got ' + got); process.exit(1); } n++; }
function b(hex) { var o = []; for (var i = 0; i < hex.length; i += 2) o.push(parseInt(hex.substr(i, 2), 16)); return o; }
function hx(arr) { return arr.map(function (x) { return (x < 16 ? '0' : '') + x.toString(16); }).join(''); }
function le32(v) { return hx([v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >>> 24) & 255]); }

// reference project events.rs test vectors
eq('time_sync', 1782043215, R.decode[0x42](b('4fd2376a0000000000')).unix);
var t = R.decode[0x46](b('1c0dec0b8d0aa90e1f0dae0c9c0c')).temps;
eq('temps count', 7, t.length); eq('temp 0', 33.56, t[0]); eq('temp 3', 37.53, t[3]);
eq('temp single', 34.36, R.decode[0x75](b('6c0d')).temps[0]);
eq('temp out of range', null, R.decode[0x46]([0xff, 0x7f]));
var h = R.decode[0x5d]([60, 40, 62, 45, 58, 50]); eq('hrv hr', [60, 62, 58], h.hr); eq('hrv rmssd', [40, 45, 50], h.rmssd);
var m = R.decode[0x50]([3, 10, 0x80, 0x90]).met; near('met 0', 1.0, m[0], 1e-9); near('met 1', 12.8, m[1], 1e-9); near('met 2', 16.0, m[2], 1e-9);
eq('phases', ['deep', 'light', 'rem', 'awake'], R.decode[0x5a]([0x00, 0x1b]).phases);
var bt = R.decode[0x76](b('74376100e6366500')); eq('bedtime start', 6371188, bt.start); eq('bedtime end', 6633190, bt.end);
var sp = R.decode[0x6a]([104, 0xFD, 16, 8, 112, 100, 3, 1, 0x00, 0x80]); eq('sleep period hr', 52, sp.hr); eq('breath', 14, sp.breath);
eq('sleep period bad state', null, R.decode[0x6a]([104, 0, 0, 0, 112, 0, 3, 5, 0, 0]));

var FX = require('./ring.fixture.js'), text = FX.text, S = FX.S;
var out = R.build(text, 80);
eq('dated', true, out.dated);
var d = out.days['2026-12-11'];
eq('night lands on wake day', true, !!d);
eq('time in bed', 8 * 3600, d.timeInBed);
eq('bed start local', '2026-12-10T22:30:00-07:00', d.bedStart);
eq('bed end local', '2026-12-11T06:30:00-07:00', d.bedEnd);
near('deep', 0.2 * 940 * 30, d.deep, 60);
near('rem', 0.2 * 940 * 30, d.rem, 60);
near('light', 0.6 * 940 * 30, d.light, 60);
near('total', 940 * 30, d.total, 60);
eq('latency 10 min', 600, d.latency);
near('efficiency', 98, d.efficiency, 1);
eq('hrv mean', 44, d.hrv);
eq('lowest hr', 50, d.hrLow);
eq('breathing', 15, d.resp);
eq('temp mean', 34, d.tempC);
// 64 events x 2 minutes at MET 3: (3-1) x 80 kg x 128/60 h = 341 kcal; MET 1.2 doesn't count
near('active calories', 341, d.activeCal, 2);

// a night that began before the oldest kept event is left alone
eq('window skips old night', undefined, R.build('W ' + (S + 10) + '\n' + text, 80).days['2026-12-11'] && R.build('W ' + (S + 10) + '\n' + text, 80).days['2026-12-11'].timeInBed);
eq('no anchors means undated', false, R.build('E 5d 100 3728\n', 75).dated);

// merge: ring fields replace export fields; temperature deviation needs 3 earlier nights
var days = { '2026-12-08': { tempC: 33.8, tempHow: 'probe' }, '2026-12-09': { tempC: 33.9, tempHow: 'probe' }, '2026-12-10': { tempC: 34.0, tempHow: 'probe', steps: 9000 }, '2026-12-11': { hrv: 30, steps: 7000 } };
eq('merged', 1, R.merge(days, out.days));
eq('ring hrv replaces', 44, days['2026-12-11'].hrv);
eq('steps kept', 7000, days['2026-12-11'].steps);
near('temp deviation', 0.1, days['2026-12-11'].tempDev, 0.001);
eq('source', 'ring', days['2026-12-11'].src);

// the score engine accepts a ring day
var SC = require('../assets/web/js/score.js');
var sc = SC.day(days, '2026-12-11', { steps: 8000, cal: 400 });
eq('sleep score exists', true, typeof sc.sleep.score === 'number');
eq('partial wear is not a day score', null, sc.activity.score);


// --- rings that leave sleep staging to the phone ---
// 1. A bedtime period but no hypnogram: the night is kept, its total is only an estimate.
var noStage = text.split('\n').filter(function (l) { return !/^E 5a /.test(l); }).join('\n');
var ns1 = R.build(noStage, 80).days['2026-12-11'];
eq('no stages: time in bed kept', 8 * 3600, ns1.timeInBed);
eq('no stages: total is time in bed', 8 * 3600, ns1.total);
eq('no stages: flagged', [true, true, undefined], [ns1.sleepEstimated, ns1.stagesMissing, ns1.windowEstimated]);
eq('no stages: no stage split', undefined, ns1.deep);
eq('no stages: hrv still read', 44, ns1.hrv);
// 2. No bedtime period at all: a long run of 5-minute HRV blocks dates the night instead.
var L2 = ['A ' + S + ' ' + (Date.UTC(2026, 11, 11, 5, 30) / 1000)];
for (var q = 1; q <= 30; q++) L2.push('E 5d ' + (S + q * 9000) + ' ' + hx([52, 40, 50, 44, 51, 48]));  // 7.5 h, three blocks every 15 min
L2.push('E 75 ' + (S + 90000) + ' ' + hx([0x48, 0x0d]));
L2.push('E 5d ' + (S + 600000) + ' ' + hx([70, 30]));  // a lone daytime block is not a night
var fb = R.build(L2.join('\n') + '\n', 80).days;
eq('fallback: one night', ['2026-12-11'], Object.keys(fb));
// 0.65: the heart blocks cover the whole window, so time asleep comes from them instead of staying unknown.
eq('fallback: flags', [undefined, true, true, 'heart'], [fb['2026-12-11'].sleepEstimated, fb['2026-12-11'].stagesMissing, fb['2026-12-11'].windowEstimated, fb['2026-12-11'].sleepFrom]);
eq('fallback: no latency for a window taken from the heart blocks', undefined, fb['2026-12-11'].latency);
near('fallback: about 7.5 h in bed', 7.5 * 3600, fb['2026-12-11'].timeInBed, 600);
eq('fallback: hrv', 44, fb['2026-12-11'].hrv);
eq('fallback: lowest hr', 50, fb['2026-12-11'].hrLow);
eq('fallback: temp', 34, fb['2026-12-11'].tempC);
// a real bedtime period for the same day wins over the estimate
var both = R.build(L2.concat(['E 76 ' + (S + 280000) + ' ' + le32(S + 3000) + le32(S + 270000)]).join('\n') + '\n', 80).days['2026-12-11'];
eq('bedtime period beats the fallback', undefined, both.windowEstimated);
eq('bedtime period window used', 26700, both.timeInBed);
// short runs are ignored
eq('short hrv run is no night', 0, Object.keys(R.build(L2.slice(0, 8).join('\n') + '\n', 80).days).length);
// 3. A later sync with real stages clears the estimate flags.
var md = { '2026-12-11': {} }; R.merge(md, { '2026-12-11': ns1 }); R.merge(md, out.days);
eq('stages replace the estimate', [undefined, undefined, true], [md['2026-12-11'].sleepEstimated, md['2026-12-11'].stagesMissing, md['2026-12-11'].deep > 0]);
// 4. Readiness: stage-less ring nights still score from the ring's heart readings, as partial; no sleep score.
var rd = {};
for (var z = 1; z <= 9; z++) rd['2026-12-' + (z < 10 ? '0' : '') + z] = { src: 'ring', hrv: 44 + (z % 3), hrvSource: 'ring', hrvCount: 60, hrAvg: 52 + (z % 2), hrSource: 'ring', hrCount: 60, timeInBed: 28800, total: 28800, sleepEstimated: true, stagesMissing: true, bedStart: '2026-12-0' + z + 'T22:30:00-07:00', bedEnd: '2026-12-0' + z + 'T06:30:00-07:00' };
var rs = SC.day(rd, '2026-12-09', {});
eq('stage-less night: readiness is a number', true, typeof rs.readiness.score === 'number');
eq('stage-less night: readiness is whole, since sleep is scored on its own', false, rs.readiness.partial);
eq('stage-less night: no sleep score', null, rs.sleep.score);
var hcEst = JSON.parse(JSON.stringify(rd)); Object.keys(hcEst).forEach(function (k) { delete hcEst[k].stagesMissing; });
eq('other estimated nights still give no readiness', null, SC.day(hcEst, '2026-12-09', {}).readiness.score);

// 5. 0.65: a ring night with a bedtime period and heart blocks but no stages. Asleep = minutes covered by heart
// blocks with no movement; latency = first 10 such minutes in a row. Sleep then scores.
var L5 = ['A ' + S + ' ' + (Date.UTC(2026, 11, 11, 5, 30) / 1000), 'E 76 ' + (S + 8 * 36000 + 50) + ' ' + le32(S) + le32(S + 8 * 36000)];
// heart blocks from 30 min in (bed at 10:30, asleep about 11:00) to the end, one block per event
for (var b5 = S + 18000 + 3000; b5 <= S + 8 * 36000; b5 += 3000) L5.push('E 5d ' + b5 + ' ' + hx([52, 40]));
// a 20-minute gap at 3 AM (awake) and 4 minutes of movement inside covered time
var L5b = L5.filter(function (l) { var m = /^E 5d (\d+)/.exec(l); return !m || +m[1] < S + 4.5 * 36000 || +m[1] > S + 4.5 * 36000 + 12000; });
L5b.push('E 50 ' + (S + 6 * 36000) + ' ' + hx([1, 30, 30, 30, 30, 12, 12]));
var hn = R.build(L5b.join('\n') + '\n', 80).days['2026-12-11'];
eq('heart night: flagged as from heart, not estimated', ['heart', true, undefined], [hn.sleepFrom, hn.stagesMissing, hn.sleepEstimated]);
near('heart night: about 7 h 6 min asleep (8 h - 30 min - 20 min gap - 4 min moving)', 7 * 3600 + 6 * 60, hn.total, 360);
near('heart night: latency about 30 min', 30 * 60, hn.latency, 120);
near('heart night: efficiency', Math.round(100 * hn.total / hn.timeInBed), hn.efficiency, 0.5);
var hd = {}; hd['2026-12-11'] = hn;
eq('heart night: sleep scores', true, typeof SC.sleepScore(hd, '2026-12-11', {}).score === 'number');
eq('heart night: the score says it is an estimate', true, SC.sleepScore(hd, '2026-12-11', {}).notes.some(function (x) { return /heart readings and movement/.test(x); }));
// too little heart data: still only time in bed
eq('sparse heart blocks stay unscored', true, R.build(L5.slice(0, 20).join('\n') + '\n', 80).days['2026-12-11'].sleepEstimated);
// a later sync that brings stages clears sleepFrom
var mh = { '2026-12-11': {} }; R.merge(mh, { '2026-12-11': hn }); R.merge(mh, out.days);
eq('stages replace the heart estimate', undefined, mh['2026-12-11'].sleepFrom);

// 6. 0.65: a blank readiness says why, with how many baseline nights it has.
var rw = {}; for (var z6 = 1; z6 <= 4; z6++) rw['2026-12-0' + z6] = JSON.parse(JSON.stringify(rd['2026-12-0' + z6]));
var r6 = SC.readiness(rw, '2026-12-04', {});
eq('short baseline: no score, why and count', [null, 'baseline', 3], [r6.score, r6.why, r6.have]);
eq('short baseline: note names the count', true, r6.notes.some(function (x) { return /has 3 so far/.test(x); }));
var rn = { '2026-12-04': { steps: 4000 } };
eq('no night: why', 'night', SC.readiness(rn, '2026-12-04', {}).why);

// 7. 0.65: an incremental build (since) gives the same days as reading the whole file, for every day after the cut.
var many = require('./ring-days.fixture.js')(6, false), full = R.build(many, 80);
var lastDay = Object.keys(full.days).sort().pop(), pl = lastDay.split('-');
var cut = new Date(+pl[0], +pl[1] - 1, +pl[2] - 2).getTime() / 1000, part = R.build(many, 80, cut);
var after = Object.keys(full.days).filter(function (d) { return d > R.localDay(cut); }).sort();
eq('incremental: same later days', after, Object.keys(part.days).filter(function (d) { return d > R.localDay(cut); }).sort());
after.forEach(function (d) { eq('incremental: ' + d + ' matches', JSON.stringify(full.days[d]), JSON.stringify(part.days[d])); });
eq('incremental: nothing before the cut day', [], Object.keys(part.days).filter(function (d) { return d < R.localDay(cut); }));
eq('incremental: newest reading is reported', true, part.newest > cut && Math.abs(part.newest - full.newest) < 1);

// 8. 0.67: real nights are messier. No bedtime period, heart blocks with a 35-minute hole in the middle (awake, or
// failed HRV readings): one night is still found, not two short runs that are each thrown away.
var A8 = 'A ' + S + ' ' + (Date.UTC(2026, 11, 11, 5, 30) / 1000), L8 = [A8];
for (var t8 = S + 3000; t8 <= S + 8 * 36000; t8 += 3000) if (t8 < S + 4 * 36000 || t8 > S + 4 * 36000 + 21000) L8.push('E 5d ' + t8 + ' ' + hx([52, 40]));
var n8 = R.build(L8.join('\n') + '\n', 80).days['2026-12-11'];
eq('gappy heart blocks: one night found', true, !!n8 && n8.windowEstimated === true);
near('gappy heart blocks: about 8 h window', 8 * 3600, n8.timeInBed, 900);
eq('gappy heart blocks: what the ring sent is kept', [true, 'estimated'], [n8.ringSent.heart > 80, n8.ringSent.window]);

// 9. 0.67: a bedtime period, too few heart blocks, but the ring's activity bins cover the night: time asleep from
// stillness, flagged 'motion', and it scores.
var L9 = ['A ' + S + ' ' + (Date.UTC(2026, 11, 11, 5, 30) / 1000), 'E 76 ' + (S + 8 * 36000 + 50) + ' ' + le32(S) + le32(S + 8 * 36000)];
for (var b9 = S + 3000; b9 <= S + 36000; b9 += 3000) L9.push('E 5d ' + b9 + ' ' + hx([52, 40]));  // only the first hour
for (var a9 = S + 13 * 600; a9 <= S + 8 * 36000; a9 += 13 * 600) {
  var mets = []; for (var k9 = 0; k9 < 13; k9++) mets.push(a9 < S + 20 * 600 ? 30 : 9);  // moving the first 20 min, then still
  L9.push('E 50 ' + a9 + ' ' + hx([1].concat(mets)));
}
var n9 = R.build(L9.join('\n') + '\n', 80).days['2026-12-11'];
eq('still night: from motion', ['motion', true, undefined], [n9.sleepFrom, n9.stagesMissing, n9.sleepEstimated]);
near('still night: about 7 h 40 min asleep', 7 * 3600 + 40 * 60, n9.total, 15 * 60);
var SC9 = require('../assets/web/js/score.js'), d9 = { '2026-12-11': n9 };
eq('still night: sleep scores and says how', [true, true], [typeof SC9.sleepScore(d9, '2026-12-11', {}).score === 'number', SC9.sleepScore(d9, '2026-12-11', {}).notes.some(function (x) { return /how still you were/.test(x); })]);
var m9 = { '2026-12-11': { sleepFrom: 'motion', ringSent: {} } }; R.merge(m9, out.days);
eq('stages replace the motion estimate', [undefined, true], [m9['2026-12-11'].sleepFrom, m9['2026-12-11'].ringSent.stages]);

// 10. 0.67: no heart blocks at all, but sleep-period samples (0x6a) carry the heart rate: the night has a heart rate.
var L10 = [A8];
for (var t10 = S + 3000; t10 <= S + 7 * 36000; t10 += 3000) L10.push('E 6a ' + t10 + ' ' + hx([108, 0, 0, 0, 112, 0, 3, 1, 0, 0]));
var n10 = R.build(L10.join('\n') + '\n', 80).days['2026-12-11'];
eq('sleep samples only: night found with a heart rate', [true, 54, 'ring'], [!!n10, n10 && n10.hrAvg, n10 && n10.hrSource]);

// 11. 0.68: Everett's real night: the ring sent a 1 h 16 m afternoon window with one heart block. That is a rest, not
// the night: no night for the day (it shows as a nap), and a fuller saved night is never replaced by it.
var A11 = 'A ' + S + ' ' + (Date.UTC(2026, 11, 16, 20, 0) / 1000);  // 1 PM MST
var L11 = [A11, 'E 76 ' + (S + 46000) + ' ' + le32(S) + le32(S + 45600), 'E 5d ' + (S + 20000) + ' ' + hx([112, 20])];
var o11 = R.build(L11.join('\n') + '\n', 80).days['2026-12-16'];
eq('short afternoon window: not a night', true, !o11 || o11.total === undefined);
var sum11 = R.summary(L11.join('\n') + '\n', 48);
eq('summary lists the window and its heart block', true, /Sleep windows sent by the ring:\n  2026-12-16T13:00 to 2026-12-16T14:16 \(76 min\) · heart blocks 1, median HR 112/.test(sum11));
var keep = { '2026-12-11': { src: 'ring', sleepSource: 'ring', total: 25000, timeInBed: 28000, stagesMissing: true, sleepFrom: 'heart' } };
R.merge(keep, { '2026-12-11': { total: 4560, timeInBed: 4560, stagesMissing: true, sleepEstimated: true, hrAvg: 112, activeCal: 300 } });
eq('a shorter night never replaces a fuller one', [25000, 'heart', undefined, 300], [keep['2026-12-11'].total, keep['2026-12-11'].sleepFrom, keep['2026-12-11'].hrAvg, keep['2026-12-11'].activeCal]);
var LS11 = require('../assets/web/js/store.js'), st = LS11.migrate({ days: { '2026-12-16': { src: 'ring', sleepSource: 'ring', total: 4560, timeInBed: 4560, stagesMissing: true, sleepEstimated: true, hrAvg: 112, activeCal: 120 } } });
eq('a saved short ring night is taken back out on load', [undefined, undefined, 120], [st.days['2026-12-16'].total, st.days['2026-12-16'].hrAvg, st.days['2026-12-16'].activeCal]);

// 12. 0.126: every reading sits at its own time.
var U12 = Date.UTC(2026, 11, 11, 5, 30) / 1000, E12 = S + 8 * 36000, A12 = 'A ' + S + ' ' + U12, W12 = 'E 76 ' + (E12 + 50) + ' ' + le32(S) + le32(E12);
function night12(lines) { return R.build([A12, W12].concat(lines).join('\n') + '\n', 80).days['2026-12-11']; }
var L12 = [];
// 7 readings to an event; one of them has the lowest 5 minutes of the night, 46 among 58s
for (var t12 = S + 7 * 3000, i12 = 0; t12 <= E12 - 3000; t12 += 7 * 3000, i12++) { var p12 = []; for (var q12 = 0; q12 < 7; q12++) p12.push(i12 === 5 && q12 === 2 ? 46 : 58, 40); L12.push('E 5d ' + t12 + ' ' + hx(p12)); }
var n12 = night12(L12), low12 = n12.hrNight.filter(function (p) { return p[1] === 46; });
eq('lowest 5 minutes are kept, not averaged with the 35 around them', 1, low12.length);
near('and it sits at its own time', 1000 * (38 * 3000) / (E12 - S), low12[0][0], 1);
// an event that ends after the window: only the readings inside the night count
var e12 = night12(L12.concat(['E 5d ' + (E12 + 6000) + ' ' + hx([50, 60, 90, 20, 95, 20])]));
eq('readings after waking stay out, the last one asleep stays in', [n12.hrCount + 1, 58], [e12.hrCount, Math.max.apply(null, e12.hrNight.map(function (p) { return p[1]; }))]);
// an event that ends just after the start: its first readings were before bed
var b12 = night12(L12.concat(['E 5d ' + (S + 1500) + ' ' + hx([99, 20, 98, 20, 57, 41])]));
eq('readings before bed stay out', [n12.hrCount + 1, 58], [b12.hrCount, Math.max.apply(null, b12.hrNight.map(function (p) { return p[1]; }))]);

// skin temperature: the sleep series wins over the several sensors of 0x46, by the second warmest steady stretch
function c12(c) { var v = Math.round(c * 100); return [v & 255, v >> 8]; }
var T12 = [];
for (var k12 = 1; k12 <= 240; k12++) T12.push('E 75 ' + (S + k12 * 300) + ' ' + hx(c12(k12 > 60 && k12 <= 90 ? 35.4 : k12 > 120 && k12 <= 150 ? 35.2 : 34.8)));
T12.push('E 46 ' + (S + 30000) + ' ' + hx(c12(31).concat(c12(38), c12(39))));
var tn = night12(L12.concat(T12));
eq('temperature: second warmest steady stretch', [35.4, 'peak'], [R.nightTemp([].concat(Array(60).fill(34.8), Array(60).fill(35.4), Array(60).fill(34.8))), tn.tempHow]);
near('temperature: 0x46 sensors stay out of it', 35.4, tn.tempC, 0.001);
eq('temperature: only the first 0x46 sensor without the series', [34.36, 'probe'], [night12(L12.concat(['E 46 ' + (S + 30000) + ' ' + hx(c12(34.36).concat(c12(38), c12(39)))])).tempC, night12(L12.concat(['E 46 ' + (S + 30000) + ' ' + hx(c12(34.36))])).tempHow]);
eq('temperature: too few stretches', null, R.nightTemp(Array(100).fill(35)));
var md12 = { '2026-12-08': { tempC: 33.8 }, '2026-12-09': { tempC: 33.9 }, '2026-12-10': { tempC: 34 } };
R.merge(md12, { '2026-12-11': tn });
eq('temperature: no change against nights read another way', undefined, md12['2026-12-11'].tempDev);

// breathing: a few restless samples don't move the night
var B12 = []; for (var m12 = 1; m12 <= 90; m12++) B12.push('E 6a ' + (S + m12 * 3000) + ' ' + hx([110, 0, 0, 0, m12 % 10 ? 112 : 240, 0, 3, 1, 0, 0]));
eq('breathing is the middle sample', 14, night12(L12.concat(B12)).resp);

// blood oxygen: dips only inside unbroken readings, per hour of readings
function ox12(f, gapAfter) { var o = []; for (var s = 0; s < 3 * 3600; s += 30) { var v = [0]; for (var z = 0; z < 30; z++) v.push(f(s + z)); o.push('E 6f ' + (S + 6000 + (s + 29 + (gapAfter && s >= gapAfter ? 3600 : 0)) * 10) + ' ' + hx(v)); } return o; }
var o1 = night12(L12.concat(ox12(function (s) { return s % 600 >= 400 && s % 600 < 430 ? 90 : 96; })));
near('oxygen: 6 dips an hour are counted', 6, o1.ringDips, 0.3); eq('oxygen: the ring gave the number', undefined, o1.spo2Est);
var o2 = night12(L12.concat(ox12(function (s) { return s < 5400 ? 96 : 92; }, 5400)));
eq('oxygen: a lower stretch after a gap is no dip', 0, o2.ringDips);
var o3 = night12(L12.concat(ox12(function (s) { return s % 40 === 0 ? 85 : 96; })));
eq('oxygen: single odd seconds are no dips', 0, o3.ringDips);
var SC12 = require('../assets/web/js/score.js');
near('oxygen: a dip every minute is kept whole', 60, night12(L12.concat(ox12(function (s) { return s % 60 < 25 ? 88 : 96; }))).ringDips, 2);
// The light readings wobble by 2 points all the time. Made here as noise smoothed over a few seconds and over half a minute.
function wob12(swing, seed) {
  var x = seed, u = function () { x = x * 16807 % 2147483647; return x / 2147483647; }, g = function () { return Math.sqrt(-2 * Math.log(u())) * Math.cos(2 * Math.PI * u()); };
  var a = 0, b = 0, l = []; for (var t = 0; t < 4 * 3600; t += 4) { var row = [0]; for (var j = 0; j < 4; j++) {
    a = a * 0.8 + g() * 0.6; b = b * 0.85 + g() * 0.6; var pct = 94 + a + b - (swing && (t + j) % 45 < 22 ? swing : 0), r = (-5.1 + Math.sqrt(5.1 * 5.1 + 4 * 13.4 * (105.2 - pct))) / 26.8, v = Math.round(r * 16384);
    row.push(v >> 8, v & 255, 200); } l.push('E 8b ' + (S + 6000 + (t + 3) * 10) + ' ' + hx(row)); }
  return night12(L12.concat(l)).ringDips;
}
near('oxygen: a wobbling light signal alone is few dips', 0, Math.max(wob12(0, 7), wob12(0, 99)), 4); near('oxygen: breathing that keeps stopping shows through the wobble', 60, Math.min(wob12(5, 7), wob12(5, 99)), 20);
eq('oxygen: nights from the older counts stand beside no newer one', [null, null, 3, 6, null], [{ bdi: 8, bdiSource: 'ring' }, { bdi: 3, bdiSource: 'ring', bdiHow: 2 }, { ringDips: 3 }, { bdi: 6, bdiSource: 'export' }, {}].map(SC12.dips));
function month(list, src) { var D = {}; list.forEach(function (x, i) { D[SC12.addDays('2026-12-30', -i)] = src ? { bdi: x, bdiSource: src } : { ringDips: x }; }); return SC12.breathing(D, '2026-12-30'); }
eq('breathing at night: 10 nights, the middle one, a word by 5 and 15', [[9, null], [10, 'Few'], [30, 'Some'], [12, 'Many'], null], [month(Array(9).fill(3)), month([40, 2, 3, 2, 3, 2, 3, 2, 3, 2]), month(Array(40).fill(7)), month(Array(12).fill(15)), month([])].map(function (x) { return x && [x.n, x.word]; }));
// oxygen: a weak light signal reads high, so the strong readings set the level; weak ones alone still give one
function sig12(f) { var l = []; for (var i = 0; i < 1500; i++) { var b = [0]; for (var j = 0; j < 4; j++) { var x = f(i); b.push(x[0] >> 8, x[0] & 255, x[1]); } l.push('E 8b ' + (S + 6000 + i * 40) + ' ' + hx(b)); } return night12(L12.concat(l)).spo2; }
var HI12 = 9000, LO12 = 13000;
eq('oxygen: the level comes from strong readings', sig12(function () { return [LO12, 200]; }), sig12(function (i) { return i % 2 ? [LO12, 200] : [HI12, 40]; }));
eq('oxygen: a night of weak readings still has one', true, sig12(function () { return [HI12, 40]; }) > sig12(function () { return [LO12, 200]; }));
// motion period: the last of the 2-bit levels is at the event's time
eq('motion levels', [0, 1, 2, 3, 3, 0, 0, 1], R.decode[0x6b]([9, 0x1b, 0xc1]).level);
var R3 = []; for (var r3 = 0; r3 < 900; r3++) R3.push('E 8b ' + (S + 6000 + r3 * 10) + ' ' + hx([0, 0x52, 0, 9]));
eq('oxygen: from the light ratio is marked an estimate', true, night12(L12.concat(R3)).spo2Est);

// 13. 0.126: clock. The phone's anchor pairs "now" with an older reading; the ring's own time wins.
var ck = R.clock([{ ds: 1000000, unix: U12 }, { ds: 1036000, unix: U12 + 3600 + 900, phone: true }], []);
eq('the ring\'s own time beats the phone\'s late one', U12 + 3000, ck(1030000));
ck = R.clock([{ ds: 1000000, unix: U12 }, { ds: 1100000, unix: U12 + 10000 + 11000, phone: true }, { ds: 1200000, unix: U12 + 20000 }], []);
eq('a phone anchor from a read that stopped halfway moves nothing', U12 + 10000, ck(1100000));
ck = R.clock([{ ds: 1000000, unix: U12 }, { ds: 1100000, unix: U12 + 10000 + 11000, phone: true }], [1050000]);
eq('after a restart the phone\'s anchor is used', U12 + 21000, ck(1100000));
eq('the phone\'s anchor alone still dates readings', U12 + 10, R.clock([{ ds: 0, unix: U12, phone: true }], [])(100));
// flat battery: 10 hours passed on the clock, 1 hour on the counter, one restart in between
var two = [{ ds: 0, unix: U12 }, { ds: 36000, unix: U12 + 36000 }];
eq('before the restart: the earlier time', U12 + 2500, R.clock(two, [30000])(25000));
eq('after the restart: the later time', U12 + 36000 - 500, R.clock(two, [30000])(31000));
eq('between two restarts: not known', null, R.clock(two, [10000, 30000])(20000));
eq('a restart that was never read: the earlier clock holds until the later one', U12 + 2500, R.clock(two, [])(25000));
var F13 = parse13(); function parse13() { return R.parse('A 5000 ' + U12 + '\nE 41 4000 0400000032020c03010001020100\n'); }
eq('restart events are read', [4000], F13.boots);

// 14. 0.126: a daytime window with no sleep reading in it is a rest on the sofa, not a nap.
var D14 = 'A ' + S + ' ' + (Date.UTC(2026, 11, 16, 20, 0) / 1000), W14 = 'E 76 ' + (S + 19000) + ' ' + le32(S) + le32(S + 18000);
function nap14(l) { var d = R.build([D14, W14].concat(l).join('\n') + '\n', 80).days['2026-12-16']; return d && d.ringNaps ? d.ringNaps.length : 0; }
eq('nap needs a sleep reading', [0, 1], [nap14([]), nap14(['E 5d ' + (S + 9000) + ' ' + hx([60, 40])])]);

// 0.133.1: a night broken by a long spell awake is one night, whether the ring sends windows or only heart blocks.
// spans: [[from, to]] in minutes from midnight of Dec 11, 2026 (local). sent: also send a bedtime period for each.
function broken(spans, sent) {
  var ds = function (m) { return S + 60000 + m * 600; }, L = ['A ' + ds(0) + ' ' + Date.UTC(2026, 11, 11, 7) / 1000];
  spans.forEach(function (p) {
    for (var m = p[0] + 5; m <= p[1]; m += 5) L.push('E 5d ' + ds(m) + ' ' + hx([52, 40]));
    if (sent) L.push('E 76 ' + (ds(p[1]) + 60) + ' ' + le32(ds(p[0])) + le32(ds(p[1])));
  });
  return R.build(L.join('\n') + '\n', 80).days;
}
[true, false].forEach(function (sent) {
  var how = sent ? ', from bedtime periods' : ', from heart blocks', b1 = broken([[-75, 105], [200, 400]], sent), n1 = b1['2026-12-11'];
  eq('broken night: one night' + how, ['2026-12-11'], Object.keys(b1));
  near('broken night: both parts count as asleep' + how, 380 * 60, n1.total, 600);
  near('broken night: in bed from the first part to the last' + how, 475 * 60, n1.timeInBed, 600);
  eq('broken night: the spell awake is listed' + how, ['2026-12-11T01:45', 95], [n1.wakes[0].at, n1.wakes[0].min]);
  var b2 = broken([[-90, 70], [235, 385]], sent)['2026-12-11'];
  near('broken night: two parts under 3 hours still make a night' + how, 310 * 60, b2.total, 600);
  var b3 = broken([[-60, 400], [780, 840]], sent);
  near('broken night: an afternoon nap stays a nap' + how, 460 * 60, b3['2026-12-11'].timeInBed, 600);
  eq('broken night: and is listed as one' + how, 1, b3['2026-12-11'].ringNaps.length);
  var b4 = broken([[-160, -130], [-60, 400]], sent)['2026-12-11'];
  near('broken night: dozing before bed does not move the bedtime' + how, 460 * 60, b4.timeInBed, 600);
  eq('broken night: an hour or two alone is not a night' + how, undefined, (broken([[60, 180]], sent)['2026-12-11'] || {}).total);
});

near('broken night: awake from midnight to 4 is still one night', 270 * 60, broken([[-85, 15], [230, 400]], true)['2026-12-11'].total, 600);
// A later sync that starts reading at midnight sees only the second part. The fuller night stays.
var whole = {}, tailOnly = broken([[200, 400]], true); R.merge(whole, broken([[-75, 105], [200, 400]], true)); var was = whole['2026-12-11'].total;
R.merge(whole, tailOnly); eq('broken night: its second part alone does not replace it', was, whole['2026-12-11'].total);

// 15. 0.147.1: an awake morning isn't sleep, a night the ring missed the end of isn't short, and a ten minute rest isn't a nap.
var S15 = 1000000, U15 = Date.UTC(2026, 11, 11, 4, 0) / 1000; // 9 PM MST
function night15(hours, bpm, more, now) {
  var L = ['E 42 ' + (S15 - 100) + ' ' + le32(U15 - 10) + '0000000000', 'E 76 ' + (S15 + hours * 36000 + 50) + ' ' + le32(S15) + le32(S15 + hours * 36000)];
  for (var t = S15 + 3000; t <= S15 + hours * 36000; t += 3000) { var v = bpm((t - S15) / 36000); if (v) L.push('E 5d ' + t + ' ' + hx([v, 40])); }
  return R.build(L.concat(more || []).join('\n') + '\n', 80).days['2026-12-11'];
}
var flat15 = night15(9, function () { return 60; }), up15 = night15(12, function (h) { return h <= 9 ? 60 : 80; });
eq('awake morning: same night, same heart rate', [flat15.timeInBed, flat15.total, 60, 60], [up15.timeInBed, up15.total, up15.hrAvg, up15.hrLow]);
eq('awake morning: up when the heart rate rose', '06:00', up15.bedEnd.slice(11, 16));
eq('a restless end that comes back down stays', 11 * 3600, night15(11, function (h) { return h > 9 && h < 10 ? 80 : 60; }).timeInBed);
eq('a few beats higher by morning stays', 11 * 3600, night15(11, function (h) { return h > 9 ? 68 : 60; }).timeInBed);
eq('20 minutes higher at the end stays', 9 * 3600, night15(9, function (h) { return h > 8.7 ? 80 : 60; }).timeInBed);
eq('a fever at 3 AM stays', 7.9 * 3600, night15(7.9, function (h) { return h > 5.5 ? 76 : 60; }).timeInBed);
var SC15 = require('../assets/web/js/score.js'), E15 = S15 + 5 * 36000, beat15 = function (h) { return 'E 80 ' + (S15 + h * 36000) + ' ' + hx([100, 8, 100, 8, 100, 8]); };
var cut15 = night15(5, function () { return 60; }, [beat15(5.2), beat15(16)]), sl15 = SC15.sleepScore({ '2026-12-11': cut15 }, '2026-12-11', {});
eq('ring off at 2 AM: the night is not known, so no score', [true, true, null, true], [cut15.nightCut, cut15.sleepEstimated, sl15.score, /may have slept longer/.test(sl15.notes.join(' '))]);
eq('ring off at 2 AM: the heart readings it has still count', 60, cut15.hrAvg);
eq('up at 2 AM with the ring on: a short night', undefined, night15(5, function () { return 60; }, [5.3, 6.5, 8, 9.5, 11].map(beat15)).nightCut);
eq('nothing newer yet: not called cut short', undefined, night15(5, function () { return 60; }, [beat15(5.2)]).nightCut);
eq('a whole night, then the charger', undefined, night15(8, function () { return 60; }, [beat15(12)]).nightCut);
function nap15(min) { var a = S15 + 17 * 36000, l = [beat15(12), beat15(20)]; for (var t = a + 3000; t <= a + min * 600; t += 3000) l.push('E 5d ' + t + ' ' + hx([60, 40])); var d = night15(8, function () { return 60; }, l); return d.ringNaps.length; }
eq('a rest of 15 minutes is no nap, 25 is', [0, 1], [nap15(15), nap15(25)]);
// 40 minutes the ring took for sleep, with beats all day: a nap only when the heart is slower than it is awake and still
function sofa15(bpm, hours) {
  var l = [], a = S15 + 17 * 36000, v = function (b) { var i = Math.round(60000 / b); return hx([i >> 3, i & 7 | 8, i >> 3, i & 7 | 8, i >> 3, i & 7 | 8, i >> 3, i & 7 | 8]); };
  for (var t = S15 + 9 * 36000; t < S15 + (9 + hours) * 36000; t += 300) l.push('E 80 ' + t + ' ' + v(t > a && t <= a + 24000 ? bpm : 80));
  for (var m = S15 + 9 * 36000; m < S15 + (9 + hours) * 36000; m += 3000) l.push('E 50 ' + m + ' ' + hx([0, 11, 11, 11, 11, 11]));
  for (var h = a + 3000; h <= a + 24000; h += 3000) l.push('E 5d ' + h + ' ' + hx([60, 40]));
  return night15(8, function () { return 60; }, l).ringNaps.length;
}
eq('a sofa spell with the heart as fast as awake is no nap; a slower one is; too little of the day to tell stays', [0, 0, 1, 1], [sofa15(80, 12), sofa15(92, 12), sofa15(68, 12), sofa15(80, 0)]);
// 40 minutes the ring took for sleep with a slow heart: the hand tells a chair from a bed
// Asleep again after the ring closed its window at 7 hours: counted before the ring sends the longer one.
function again15(b) { var l = [], a = S15 + 7 * 36000, h; for (h = a + 3000; h <= a + 54000; h += 3000) l.push('E 5d ' + h + ' ' + hx([60, 40])); if (b !== null) for (h = a; h <= a + 54000; h += 6000) l.push('E 6b ' + h + ' ' + hx([1, b, b, b, b, b])); return night15(7, function () { return 60; }, l).timeInBed / 3600; }
eq('asleep again after the window closed: the night goes on', 8.5, again15(0)); eq('awake in bed after it, the hand moving: it does not', 7, again15(0x55)); eq('and not without movement readings', 7, again15(null));
// No window from the ring yet: 70 minutes of heart blocks on the sofa with a busy hand, an hour and a half up, then 7 hours of sleep with 40 busy minutes at its end.
function unsent15(b) { var l = ['E 42 ' + (S15 - 100) + ' ' + le32(U15 - 10) + '0000000000'], h, m = function (h) { return h < 2.7 * 36000 || h > 9 * 36000 ? b : 0; };
  for (h = 3000; h <= 9.67 * 36000; h += 3000) if (h <= 42000 || h > 2.7 * 36000) l.push('E 5d ' + (S15 + h) + ' ' + hx([60, 40]));
  for (h = 6000; h <= 9.7 * 36000; h += 6000) l.push('E 6b ' + (S15 + h) + ' ' + hx([1, m(h), m(h), m(h), m(h), m(h)])); return R.build(l.join('\n') + '\n', 80).days['2026-12-11'].timeInBed / 3600; }
near('no window from the ring: the sofa and the time up are not the night', 6.5, unsent15(0x55), 0.35); near('a still hand all along: both belong to it', 9.6, unsent15(0), 0.2);
function hand15(b) { var l = [beat15(12), beat15(20)], a = S15 + 17 * 36000, h; for (h = a + 3000; h <= a + 24000; h += 3000) l.push('E 5d ' + h + ' ' + hx([60, 40])); for (h = a + 6000; h <= a + 24000; h += 6000) l.push('E 6b ' + h + ' ' + hx([1, b, b, b, b, b])); return night15(8, function () { return 60; }, l).ringNaps.length; }
eq('a nap with a still hand stays, one with a busy hand does not', [1, 1, 0], [hand15(0), hand15(0x40), hand15(0x50)]);
var m15 = { '2026-12-11': { src: 'ring', naps: [{ start: '2026-12-11T14:00', end: '2026-12-11T14:12', min: 12, src: 'ring' }, { start: '2026-12-11T17:00', end: '2026-12-11T17:40', min: 40, src: 'export' }], napMin: 52 } };
R.merge(m15, { '2026-12-11': flat15 }); eq('read again, a rest once taken for a nap is gone', 40, m15['2026-12-11'].napMin);
eq('ring log: each night three ways', true, /2026-12-11 {2}21:00 to 06:00 {2}60 \(108\) \/ – \/ –/.test(R.summary(['E 42 ' + (S15 - 100) + ' ' + le32(U15 - 10) + '0000000000', 'E 76 ' + (S15 + 9 * 36000) + ' ' + le32(S15) + le32(S15 + 9 * 36000)].concat(Array.from({ length: 108 }, function (_, i) { return 'E 5d ' + (S15 + (i + 1) * 3000) + ' ' + hx([60, 40]); })).join('\n'), 48)));

// 0.159: the breathing rate from the beats, when the ring sent no sleep samples
function beats16(rate, rsa, slow, size) {
  var seed = 5, t = S15 / 10 + 60, end = S15 / 10 + 8 * 3600, ph = 0, lf = 0, l = [], six = [], big = [];
  var rnd = function () { seed = (seed + 0x6D2B79F5) | 0; var x = Math.imul(seed ^ seed >>> 15, 1 | seed); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; };
  while (t < end) {
    var v = Math.round(760 + rsa * Math.sin(ph) + slow * Math.sin(lf) + 8 * (rnd() + rnd() + rnd() - 1.5)); t += v / 1000;
    ph += 2 * Math.PI * rate / 60 * v / 1000; lf += 2 * Math.PI * 0.09 * (0.7 + 0.6 * rnd()) * v / 1000; six.push(v); big.push(Math.round(60 * Math.exp(size * Math.sin(ph + 0.8) + 0.1 * (rnd() + rnd() - 1))));
    if (six.length < 6) continue;
    var lo = six.map(function (x) { return (x >> 1) & 3; });
    l.push('E 60 ' + Math.round(t * 10) + ' ' + hx(six.map(function (x) { return x >> 3; }).concat(six.map(function (x, i) { return x & 1 | big[i] << 1; }), [lo[0] << 6 | lo[1] << 4 | lo[2] << 2 | lo[3], lo[4] << 6 | lo[5] << 4 | 1])));
    six = []; big = [];
  }
  return l;
}
var still16 = function () { return 60; };
[13, 15, 18, 22].forEach(function (r) { near('breathing from the beats, ' + r + ' a minute', r, night15(8, still16, beats16(r, 9, 10, 0.12)).resp, 0.5); });
eq('beats with no breathing in them: no number', undefined, night15(8, still16, beats16(15, 0, 20, 0)).resp);
eq('breathing in the timing but not in the pulse size: no number', undefined, night15(8, still16, beats16(15, 9, 10, 0)).resp);
eq('pulse size, scaled back up', [180, 146, 100, 80, 178, 182], R.decode[0x60]([90, 93, 96, 98, 96, 93, 180, 146, 100, 80, 178, 182, 0, 1]).amp);
var est16 = night15(8, still16, beats16(15, 9, 10, 0.12)), d16 = {};
for (var i16 = 1; i16 <= 12; i16++) d16['2026-11-' + (10 + i16)] = { src: 'ring', total: 28800, timeInBed: 30600, hrAvg: 60, hrSource: 'ring', hrv: 40, hrvSource: 'ring', resp: 12, respSource: 'ring' };
var two16 = function (how) { var o = Object.assign({}, d16, { '2026-11-23': { src: 'ring', total: 28800, timeInBed: 30600, hrAvg: 60, hrSource: 'ring', hrv: 40, hrvSource: 'ring', resp: 15, respSource: 'ring', respHow: how } }); return SC15.readiness(o, '2026-11-23', {}).score; };
eq('an estimated rate is marked', ['beats', true, null], [est16.respHow, SC15.breathEst(est16), SC15.respRate(est16)]);
eq('fast breathing lowers Readiness, an estimate of it does not', true, two16(undefined) < two16('beats'));
eq("the ring's own sleep samples come first", 14, night15(8, still16, beats16(18, 9, 10, 0.12).concat(['E 6a ' + (S15 + 36000) + ' ' + hx([104, 0, 16, 8, 112, 100, 3, 1, 0, 128])])).resp);

// 0.160: steps by the ring. Ten minutes of a clear rhythm at 110 a minute is 1,100 steps; no rhythm, a slow one and a still hand are none.
(function () {
  var S9 = 9000000, A9 = ['A ' + S9 + ' ' + Date.UTC(2026, 11, 11, 15) / 1000], win = function (w) { return w.concat([0, 50, 20, 40, 60]); };
  for (var m = S9 + 3000; m <= S9 + 6 * 36000; m += 3000) A9.push('E 50 ' + m + ' ' + hx([0, 11, 11, 11, 11, 11]));
  var put = function (from, w) { for (var i = 0; i < 20; i++) { var x = win(w).concat(win(w), win(w), [200, 90, 90, 0]), t = from + i * 300; A9.push('E 7e ' + t + ' ' + hx(x.slice(0, 14)), 'E 7f ' + (t + 1) + ' ' + hx(x.slice(14))); } };
  put(S9 + 36000, [190, 110, 200]); put(S9 + 72000, [190, 110, 60]); put(S9 + 108000, [190, 20, 200]); put(S9 + 144000, [80, 110, 200]); put(S9 + 180000, [190, 160, 120]);
  var txt = A9.join('\n') + '\n', d = R.build(txt, 80).days['2026-12-11'];
  eq('steps by the ring: only a clear walking rhythm counts', 1100, d.stepsRing); eq('and they are never the day\'s steps', undefined, d.steps);
  put(S9 + 200000, [200, 160, 210]); eq('a run counts when its rhythm is very clear', 2700, R.build(A9.join('\n') + '\n', 80).days['2026-12-11'].stepsRing);
  eq('a file without them says nothing', undefined, R.build(txt.replace(/E 7[ef].*\n/g, ''), 80).days['2026-12-11'].stepsRing);
})();
// The ring off the finger for hours: the phone paired "now" with an old reading, and every reading near it moved by as much.
(function () {
  var le = function (v) { return hx([v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255]); }, U = Date.UTC(2026, 11, 11, 15) / 1000, S = 8000000;
  var own = function (h) { return 'E 42 ' + (S + h * 36000) + ' ' + le(U + h * 3600) + '0000000000'; }, late = 'A ' + (S + 2 * 36000) + ' ' + (U + 5 * 3600);
  var at = function (lines, h) { var P = R.parse(lines.join('\n') + '\n'); return (R.clock(P.anchors, P.boots)(S + h * 36000) - U) / 3600; };
  eq('a late anchor moves nothing before or after it', [1.9, 2.1], [at([own(0), late, own(8)], 1.9), at([own(0), late, own(8)], 2.1)]);
  eq('nor when it is the newest thing in the file', 2, at([own(0), late], 2));
  eq('without the ring\'s own clock a later anchor shows it', 2, at(['A ' + S + ' ' + U, late, 'A ' + (S + 8 * 36000) + ' ' + (U + 8 * 3600)], 2));
  eq('after a flat battery the anchor is the truth', 5, at([own(0), 'E 41 ' + (S + 36000) + ' 00', late], 2));
  var since = R.parse([own(0), late, own(8), 'E 5d ' + (S + 4 * 36000) + ' 3728'].join('\n') + '\n', U + 4.5 * 3600); eq('the cut for a short sync goes by the same clock', S + 4.5 * 36000, since.windowDs);
})();
console.log(n + ' ring tests passed');
