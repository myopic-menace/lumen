/* Sleep stages estimated from heartbeats and movement (stages.js), on one real lab night that is free to use. */
'use strict';
const assert = require('assert'), fs = require('fs'), path = require('path');
const ST = require('../assets/web/js/stages.js'), RG = require('../assets/web/js/ring.js');
const lab = JSON.parse(fs.readFileSync(path.join(__dirname, 'stages.night.json'), 'utf8'));
const u16 = s => { const b = Buffer.from(s, 'base64'), o = []; for (let i = 0; i < b.length; i += 2) o.push(b.readUInt16LE(i)); return o; };
const ibi = u16(lab.ibi), move = u16(lab.move), K = lab.stages.length, START = 1000000, n = { start: START, end: START + K * 300 };

// The night as the ring would send it: six beats a group, each stamped up to two seconds off, and motion every half minute.
function night(o) {
  const ev = []; let t = lab.first, g = [], k = 0;
  ibi.forEach(v => { t += v / 1000; g.push(v >= 300 && v <= 2000 ? v : 0); if (g.length === 6) { ev.push({ tag: 0x60, ts: START + Math.round(t * 10) + [0, 14, -9, 20, -16][k++ % 5], ibi: g }); g = []; } });
  move.forEach((v, i) => { if (!o.noAcm) ev.push({ tag: 0x72, ts: START + (i + 1) * 300, acm: [v >> 1, v, v >> 1, 24, 30, 6] }); });
  if (o.level) for (let i = 0; i + 52 <= K; i += 52) ev.push({ tag: 0x6b, ts: START + (i + 52) * 300, level: move.slice(i, i + 52).map(v => v > 4000 ? 3 : v > 1500 ? 2 : v > 300 ? 1 : 0) });
  return ev.sort((a, b) => a.ts - b.ts);
}
const open = h => (h.match(/[aldr]\d+/g) || []).map(x => x[0].repeat(+x.slice(1))).join('');
function kappa(h, map) {
  const s = open(h), C = {}, A = {}, B = {}; let N = 0, same = 0;
  for (let i = 0; i < K; i++) { if (lab.stages[i] === '9') continue; const a = map('aldr'[+lab.stages[i]]), b = map(s[i]); N++; if (a === b) same++; A[a] = (A[a] || 0) + 1; B[b] = (B[b] || 0) + 1; }
  let pe = 0; Object.keys(A).forEach(k => { pe += A[k] * (B[k] || 0) / N / N; }); return (same / N - pe) / (1 - pe);
}

const r = ST.read(night({}), n);
assert(r, 'a night of beats gives an estimate');
assert.strictEqual(open(r.hyp).length, K, 'one stage for every half minute');
assert(Math.abs(r.awake + r.light + r.deep + r.rem - K * 30) <= 2, 'the parts add up to the night');
const all = kappa(r.hyp, x => x), wake = kappa(r.hyp, x => x === 'a' ? 'a' : 's');
assert(all > 0.55, 'agrees with the experts on the stages: ' + all.toFixed(2));
assert(wake > 0.55, 'and on lying awake: ' + wake.toFixed(2));

// Times a few seconds off don't break the line of beats: intervals still follow on.
const line = ST.beatLine(night({}), n); let off = 0;
for (let i = 1; i < line.length; i++) if (Math.abs(line[i][0] - line[i - 1][0] - line[i][1] / 1000) > 0.15) off++;
assert(off < line.length * 0.02, 'beats follow on: ' + off + ' breaks in ' + line.length);

// The ring's four movement levels do when its motion numbers are missing.
const lev = ST.read(night({ noAcm: true, level: true }), n);
assert(kappa(lev.hyp, x => x) > 0.5, 'movement levels alone: ' + kappa(lev.hyp, x => x).toFixed(2));

// A long stretch with no beats and a moving hand is awake.
const gapFrom = START + 300 * 300, gapTo = START + 380 * 300, gap = night({ noAcm: true, level: true }).filter(e => e.tag !== 0x60 || e.ts < gapFrom || e.ts > gapTo);
gap.forEach(e => { if (e.tag === 0x6b) e.level = e.level.map((v, j) => { const t = e.ts - (e.level.length - 1 - j) * 300; return t > gapFrom && t <= gapTo ? 2 : v; }); });
assert(/^a+$/.test(open(ST.read(gap, n).hyp).slice(303, 377)), 'no beats and a busy hand: awake');

// Too few beats, or under three hours: no estimate.
assert.strictEqual(ST.read(night({}).filter(e => e.tag !== 0x60 || e.ts < START + K * 100), n), null);
assert.strictEqual(ST.read(night({}), { start: START, end: START + 100 * 300 }), null);

// It stays out of everything measured, a re-read puts it on saved nights, and only there.
const saved = { '2026-12-11': { src: 'ring', sleepSource: 'ring', stagesMissing: true, total: 25000, bedStart: '2026-12-10T23:00:00', bedEnd: '2026-12-11T06:50:00' }, '2026-12-12': { sleepSource: 'healthconnect', total: 1, deep: 1, bedStart: '2026-12-11T23:00:00', bedEnd: '2026-12-12T06:50:00' } };
const built = { '2026-12-11': { stageEst: r, total: 1, bedStart: '2026-12-10T23:10:00', bedEnd: '2026-12-11T06:50:00' }, '2026-12-12': { stageEst: r, bedStart: '2026-12-11T23:00:00', bedEnd: '2026-12-12T06:50:00' } };
assert.strictEqual(RG.addStages(saved, built), 1);
assert.strictEqual(saved['2026-12-11'].total, 25000); assert.strictEqual(saved['2026-12-11'].deep, undefined); assert(saved['2026-12-11'].stageEst); assert(!saved['2026-12-12'].stageEst);
// Oxygen dips go on the same way, also on a night whose stages are left alone.
const dipN = (x) => Object.assign({ sleepSource: 'ring', bedStart: '2026-12-10T23:00:00', bedEnd: '2026-12-11T06:50:00', total: 25000 }, x), dipS = { '2026-12-11': dipN({ bdi: 2, bdiSource: 'ring' }), '2026-12-12': dipN({}) };
assert.strictEqual(RG.addStages(dipS, { '2026-12-11': dipN({ ringDips: 7 }), '2026-12-12': dipN({ ringDips: 4, bedStart: '2026-12-11T01:00:00' }) }), 0);
assert.deepStrictEqual([dipS['2026-12-11'].ringDips, dipS['2026-12-11'].bdi, dipS['2026-12-12'].ringDips], [7, 2, undefined]);
// A later reading of the night without an estimate doesn't leave the old one behind.
RG.merge(saved, { '2026-12-11': { total: 26000, timeInBed: 28000, stagesMissing: true, sleepSource: 'ring', bedStart: '2026-12-10T23:00:00', bedEnd: '2026-12-11T06:50:00' } });
assert(!saved['2026-12-11'].stageEst);
console.log('stages: ok (agreement with the experts ' + all.toFixed(2) + ', awake ' + wake.toFixed(2) + ')');
