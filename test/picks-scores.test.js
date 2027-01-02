// Everett's picks of Jan 2 2027 that change a score: time asleep from the stages, breathing rate, a ring that stopped, ring steps, days without the ring.
const assert = require('assert'), SC = require('../assets/web/js/score.js'), ST = require('../assets/web/js/store.js'), RG = require('../assets/web/js/ring.js'), SG = require('../assets/web/js/stages.js');
const D = '2027-03-20', at = n => SC.addDays(D, -n);

// 1. Time asleep from the stages
const night = x => Object.assign({ src: 'ring', sleepSource: 'ring', stagesMissing: true, sleepFrom: 'heart', bedStart: '2027-03-19T23:00:00', bedEnd: '2027-03-20T07:00:00', timeInBed: 28800, total: 26400, efficiency: 92, latency: 300, stageEst: { how: 2, hyp: 'a80l880', awake: 2400, light: 16400, deep: 5000, rem: 5000, latency: 900 } }, x);
let r = night(); r.stageEst.light = 15400;
assert(SC.stagesNight(r)); assert.deepStrictEqual([r.total, r.efficiency, r.latency, r.sleepFrom, r.sleepStill.total], [25400, 88, 900, 'stages', 26400]);
const once = JSON.stringify(r); SC.stagesNight(r); assert.strictEqual(JSON.stringify(r), once, 'twice changes nothing');
r.stageEst = Object.assign({}, r.stageEst, { light: 1000, deep: 1000, rem: 1000 }); SC.stagesNight(r); assert.deepStrictEqual([r.total, r.latency, r.sleepFrom, r.sleepStill], [26400, 300, 'heart', undefined], 'an estimate that makes no sense gives the night back');
[{ nightCut: true, sleepEstimated: true }, { sleepSource: 'healthconnect' }, { stagesMissing: undefined }, { stageEst: undefined }, { total: 20000 }].forEach(x => { const o = night(x), b = JSON.stringify(o); assert(!SC.stagesNight(o)); assert.strictEqual(JSON.stringify(o), b, JSON.stringify(x)); });
const S = { days: { '2027-03-20': night() } }; ST.migrate(S); assert.strictEqual(S.days[D].sleepFrom, 'stages', 'saved nights follow when Lumen opens');
assert.strictEqual(SC.sleepHow(S.days[D]), 'estimate', 'still an estimate: the limit of 90 and the averages stay');
const saved = { [D]: night({ stageEst: undefined }) }; RG.addStages(saved, { [D]: night() }); assert.strictEqual(saved[D].sleepFrom, 'stages');
// The spell between two parts of a night is awake, whatever the network makes of a gap.
const lab = require('./stages.night.json'); assert(lab); const ev = [], A = 1e7; for (let t = 0; t < 8 * 3600; t += 6) ev.push({ tag: 0x60, ts: A + t * 10 + 60, ibi: [1000, 1010, 990, 1005, 995, 1000] });
const broken = { start: A, end: A + 288000, parts: [{ start: A, end: A + 108000 }, { start: A + 144000, end: A + 288000 }] }, b = SG.read(ev, broken), open = b.hyp.match(/[aldr]\d+/g).map(x => x[0].repeat(+x.slice(1))).join('');
assert(/^a+$/.test(open.slice(360, 480)), 'awake between the parts');

// 2. Breathing rate, after a month of nights
const nights = (n, f) => { const o = {}; for (let i = 0; i <= n; i++) o[at(i)] = Object.assign({ src: 'ring', sleepSource: 'ring', stagesMissing: true, sleepFrom: 'stages', total: 27000, timeInBed: 29000, efficiency: 93, bedStart: at(i + 1) + 'T23:00:00', bedEnd: at(i) + 'T07:03:00', hrAvg: 55 + (i % 3) - 1, hrSource: 'ring', hrCount: 90, hrv: 40 + (i % 3) - 1, hrvSource: 'ring', hrvCount: 90 }, f ? f(i) : {}); return o; };
const br = (n, last, wob) => nights(n, i => ({ resp: i ? 14 + (i % 2 ? wob : -wob) : last, respSource: 'ring', respHow: 'beats' })), ready = d => SC.readiness(d, D, {}).score, part = d => SC.readiness(d, D, {}).parts.find(p => p.k === 'Breathing rate').score;
assert.strictEqual(part(br(27, 16, 0.2)), null, 'not before 28 nights'); assert(part(br(28, 16, 0.2)) < 30);
assert.strictEqual(part(br(28, 14.9, 0.7)), 100, 'the ordinary wobble of an estimate costs nothing'); assert(ready(br(28, 16, 0.2)) < ready(br(28, 14, 0.2)));
assert(ready(br(28, 14, 0.2)) - ready(br(28, 18, 0.2)) <= 13, 'about 12 points at most');
let ill = br(28, 15.5, 0.2); ill[D].tempDev = 0.8; assert(SC.illness(ill, D, {}).flag); assert(ready(ill) <= 40); ill = br(20, 15.5, 0.2); ill[D].tempDev = 0.8; assert(!SC.illness(ill, D, {}).flag);
const mixed = br(40, 14, 0.2); Object.keys(mixed).forEach((d, i) => { if (d < at(20)) { mixed[d].respHow = undefined; mixed[d].resp = 15; } }); assert.strictEqual(part(mixed), null, 'measured and estimated rates are never mixed');
assert.strictEqual(SC.respRate(br(28, 14, 0.2)[D]), null, 'doctor notes still take a measured rate only');

// 3. The ring stopped: the same hours of the other nights
const shape = i => ({ hrNight: Array.from({ length: 96 }, (_, k) => [Math.round(k * 1000 / 96), (k < 48 ? 58 : 52) + (i % 3) - 1]), hrvHalf: Array.from({ length: 16 }, (_, k) => (k < 8 ? 36 : 44) + (i % 3) - 1) });
const cut = nights(20, shape); cut[D] = Object.assign({}, cut[D], { nightCut: true, sleepEstimated: true, timeInBed: 14500, total: 14500, hrAvg: 58, hrv: 36, hrNight: undefined, hrvHalf: undefined });
const plain = JSON.parse(JSON.stringify(cut)); Object.keys(plain).forEach(d => { delete plain[d].hrNight; delete plain[d].hrvHalf; });
const fair = SC.readiness(cut, D, {}), was = SC.readiness(plain, D, {}); assert(fair.score > was.score + 20 && fair.score >= 70, fair.score + ' against ' + was.score);
assert(/same hours of your other nights/.test(fair.notes.join())); assert(!/same hours/.test(was.notes.join()), 'too few to go by: whole nights as before');
assert.strictEqual(SC.readiness(nights(20, shape), D, {}).score, SC.readiness(nights(20), D, {}).score, 'a whole night is untouched');

// 5 and 6. Steps of a day without the phone, and days without the ring
const week = {}; for (let i = 0; i < 30; i++) week[at(i)] = { src: 'ring', sleepSource: 'ring', total: 27000, steps: 8000, activityHours: 20 };
const g = { train: () => ({ mod: 30, vig: 0, str: 10 }) }, mv = (d, x) => SC.activity(d, D, Object.assign({}, g, x)), steps = a => a.parts.find(p => p.k === 'Steps').v;
const left = JSON.parse(JSON.stringify(week)); left[at(2)].steps = 300; left[at(2)].stepsRing = 9000;
assert.strictEqual(steps(mv(left, { stepsBy: d => d === at(2) ? 9000 : null, stepsShort: d => d === at(2) })), '8,143 a day'); assert(mv(left, { stepsBy: d => d === at(2) ? 9000 : null }).score > mv(left).score);
const off = JSON.parse(JSON.stringify(week)); [1, 2].forEach(i => { off[at(i)] = { steps: 900 }; });
const trained = { train: d => d === at(1) || d === at(2) ? null : { mod: 40, vig: 5, str: 12 } }, o = mv(off, trained);
assert.strictEqual(steps(o), '8,000 a day'); assert(/sent nothing for 2 of these 7 days, so they are left out/.test(o.notes.join())); assert(o.score > mv(off, Object.assign({ rules: 'before' }, trained)).score);
const all = {}; for (let i = 0; i < 30; i++) all[at(i)] = i < 7 ? { steps: 5000 } : week[at(i)]; const gone = mv(all, { train: () => null }); assert.strictEqual(gone.score, null); assert(/needs 4 days/.test(gone.notes.join()));
console.log('picks-scores: ok');
