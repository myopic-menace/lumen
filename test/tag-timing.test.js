'use strict';
// Several tags at once and timed tags: when each happened and how long, two sessions on one day, didn't happen
// replacing them, an edit of one session, and an untimed answer leaving times alone.
const assert = require('assert');
const LS = require('../assets/web/js/store.js');
const S = LS.migrate({ days: {} });
const D = '2026-12-10';
['TENS machine use', 'Neuropod', 'Late meal'].forEach(n => LS.setDayTag(S, n, 'yes', D, D + 'T12:00'));
assert.equal(LS.forDay(S, D).length, 3);
const a = LS.setDayTag(S, 'TENS machine use', 'yes', D, D + 'T08:10', { timed: true, min: 25 });
assert.equal(a.at, D + 'T08:10'); assert.equal(a.min, 25); assert.equal(a.timed, true);
assert.equal(LS.forDay(S, D).filter(e => e.name === 'TENS machine use').length, 1, 'untimed answer becomes the timed one');
LS.setDayTag(S, 'TENS machine use', 'yes', D, D + 'T21:00', { timed: true, min: 20 });
assert.equal(LS.forDay(S, D).filter(e => e.name === 'TENS machine use').length, 2, 'second session kept');
assert.equal(LS.tagMinutes(S, D, 'tens machine use'), 45);
LS.setDayTag(S, 'TENS machine use', 'yes', D, D + 'T12:00');
assert.equal(LS.tagMinutes(S, D, 'TENS machine use'), 45, 'untimed yes keeps the sessions');
LS.setDayTag(S, 'TENS machine use', 'yes', D, D + 'T08:15', { timed: true, min: 30, id: a.id });
assert.equal(LS.find(S, a.id).at, D + 'T08:15'); assert.equal(LS.tagMinutes(S, D, 'TENS machine use'), 50);
assert.throws(() => LS.setDayTag(S, 'Neuropod', 'yes', D, D + 'T09:00', { timed: true, min: 0 }), /how long/);
LS.setDayTag(S, 'TENS machine use', 'no', D, D + 'T12:00');
const left = LS.forDay(S, D).filter(e => e.name === 'TENS machine use');
assert.equal(left.length, 1); assert.equal(left[0].status, 'no'); assert.equal(left[0].min, undefined); assert.equal(left[0].timed, undefined);
assert.equal(LS.tagMinutes(S, D, 'TENS machine use'), null);
const back = LS.migrate(JSON.parse(JSON.stringify(S)));
LS.setDayTag(back, 'Neuropod', 'yes', D, D + 'T19:30', { timed: true });
assert.equal(LS.dayTag(back, D, 'neuropod').at, D + 'T19:30');
console.log('6 tag timing checks passed');
// "Late meal" from the evening review and "Ate late" from the Log are one tag, with the days of both.
{ const T = LS.empty ? LS.empty() : { log: [], days: {} }; LS.add(T, 'dailyTag', { name: 'Late meal', status: 'yes' }, { at: '2026-12-01T21:00' }); LS.add(T, 'dailyTag', { name: 'Ate late', status: 'yes' }, { at: '2026-12-02T21:00' });
  require('assert').deepStrictEqual(LS.tagNames(T), ['Ate late']); require('assert').ok(LS.dayTag(T, '2026-12-01', 'ate late')); }
