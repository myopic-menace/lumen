'use strict';
const assert = require('assert');
const LS = require('../assets/web/js/store.js');
const IN = require('../assets/web/js/insights.js');
const S = LS.migrate({ days: {} });
function day(i) { return '2026-11-' + String(i).padStart(2, '0'); }
function set(i, name, status) { LS.setDayTag(S, name, status, day(i), day(i) + 'T16:00'); }
set(1, '  Sample   tag ', 'yes');
set(1, 'sample tag', 'no');
assert.equal(LS.forDay(S, day(1)).length, 1);
assert.equal(LS.dayTag(S, day(1), 'sample tag').status, 'no');
set(1, 'Sample tag', 'clear');
assert.equal(LS.dayTag(S, day(1), 'sample tag'), undefined);
assert.throws(() => LS.setDayTag(S, 'Sample tag', 'yes', day(2), day(1)+'T20:00'), /date/);
for (let i = 2; i <= 16; i++) if (i !== 4) set(i, i % 2 ? 'Sample tag' : 'SAMPLE TAG', i <= 9 ? 'yes' : 'no');
assert.equal(LS.tagNames(S).filter(n => n.toLowerCase() === 'sample tag').length, 1);
const V = {};
for (let i = 2; i <= 17; i++) V[day(i)] = i === 5 ? 1000 : i <= 10 ? 64 : 48;
function report(state, end, range) { return IN.compare(state, { hrv: d => V[d], sleep: d => d === day(9) ? null : V[d] }, end, range); }
const data = LS.migrate(JSON.parse(JSON.stringify(S)));
let r = report(data, day(17), 17).find(r => r.id === 'tagHrv:sample tag');
assert.deepStrictEqual(r.groups.map(x => [x.n, x.mean]), [[7, 64], [7, 48]]);
assert.equal(r.diff, 16);
assert.match(r.note, /not a cause/);
assert.ok(report(data, day(17), 17).find(r => r.id === 'tagSleep:sample tag').suppressed);
assert.ok(report(data, day(17), 7).find(r => r.id === 'tagHrv:sample tag').suppressed);
assert.ok(LS.files(data).find(x => x.name === 'lumen-log.csv').text.includes('dailyTag'));
console.log('Tag edit, clear, round trip, export, period, and overnight matching passed');
const P = LS.migrate({ days: {} });
assert.equal(LS.toggleUsualTag(P, 'Sample setup'), true);
assert.equal(LS.toggleUsualTag(P, 'Sample routine'), true);
assert.equal(LS.forDay(P, day(1)).length, 0); // pinning doesn't invent an observation
LS.setDayTag(P, 'Sample setup', 'no', day(1), day(1)+'T22:00');
assert.equal(LS.confirmUsualTags(P, day(1), day(1)+'T22:00'), 1);
assert.equal(LS.dayTag(P, day(1), 'sample setup').status, 'no');
assert.equal(LS.dayTag(P, day(1), 'sample routine').status, 'yes');
assert.equal(LS.confirmUsualTags(P, day(1), day(1)+'T23:00'), 0);
assert.equal(LS.forDay(P, day(2)).length, 0);
assert.equal(LS.toggleUsualTag(P, 'sample setup'), false);
assert.equal(LS.dayTag(P, day(1), 'sample setup').status, 'no');
assert.deepStrictEqual(LS.usualTags(JSON.parse(JSON.stringify(P))), ['Sample routine']);
console.log('Usual tags persist; confirmation fills only unanswered tags and preserves exceptions');
{
  const Q = LS.migrate({ days: {} });
  LS.setDayTag(Q, 'zz my own tag', 'yes', day(3), day(3) + 'T10:00');
  const all = LS.allTags(Q), names = all.map(t => t.name);
  assert.ok(all.length >= 150, 'a big built-in list');
  assert.deepStrictEqual(names, names.slice().sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase())), 'A to Z');
  assert.equal(new Set(names.map(n => n.toLowerCase())).size, names.length, 'each once');
  assert.equal(all.find(t => t.name === 'zz my own tag').group, 'Yours');
  assert.deepStrictEqual(LS.tagNames(Q), ['zz my own tag']);
  console.log('Tag library is large, alphabetized, deduplicated and includes your own tags');
}
