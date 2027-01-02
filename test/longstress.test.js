// Long-term stress (longstress.js) and the body clock (bodyclock.js), on made-up nights. Run: node test/longstress.test.js
'use strict';
const L = require('../assets/web/js/longstress.js'), B = require('../assets/web/js/bodyclock.js');
let n = 0, bad = 0; const ok = (name, v, more) => { n++; if (!v) { bad++; console.log('FAIL ' + name, more === undefined ? '' : JSON.stringify(more)); } };
const add = (d, k) => { const t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + k); return t.toISOString().slice(0, 10); };
const END = '2026-08-15'; // a Saturday
let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, gauss = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(6.283 * rnd());
// days: 211 made-up days to END; now: what the last 31 add to each signal.
function read(now, o) { o = o || {}; const D = {}; for (let i = 0; i < (o.days || 211); i++) { const m = i < 31 ? now : {}; D[add(END, -i)] = { night: 58 + 2.5 * gauss() + (m.night || 0), hrv: Math.log(40) + 0.18 * gauss() + (m.hrv || 0), tense: 60 + 25 * gauss() + (m.tense || 0) }; }
  const R = {}; (o.keys || ['night', 'hrv', 'tense']).forEach(k => { R[k] = d => D[d] && !(o.gap && o.gap(d)) ? D[d][k] : null; }); return R; }
ok('a week is read once it is over', L.weekEnd('2026-08-15') === '2026-08-08' && L.weekEnd('2026-08-16') === END);
let x = L.at(read({}), END); ok('a month like the others is low', x.level === 0, x);
x = L.at(read({ night: 2.5, hrv: -0.13 }), END); ok('heart rate up and HRV down is moderate', x.level === 1, x);
x = L.at(read({ night: 6, hrv: -0.4, tense: 60 }), END); ok('all of them far off is high', x.level === 2, x);
x = L.at(read({ night: 30 }, { keys: ['night'] }), END); ok('one signal alone is never high', x.level === 1, x);
x = L.at(read({ night: -6, hrv: 0.4 }), END); ok('a calm month is low', x.level === 0 && x.value < 0, x);
x = L.at(read({}, { days: 50 }), END); ok('without months before it says nothing', x.level === null && x.nights === 31 && x.before === 19, x);
x = L.at(read({}, { gap: d => d > add(END, -14) }), END); ok('two weeks without the ring say nothing', x.level === null, x);
x = L.at({ tense: read({}).tense }, END); ok('stressed minutes alone say nothing', x.level === null, x);
ok('twelve weeks, oldest first', L.weeks(read({}), '2026-08-16', 12).map(w => w.end).join() === Array.from({ length: 12 }, (_, i) => add(END, -7 * (11 - i))).join());

// Nights: weekday bed and wake, weekend bed and wake, in minutes after midnight (bed may be negative).
const hm = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
const nights = (wb, ww, fb, fw, k) => { const D = {}; for (let i = 0; i < (k || 90); i++) { const d = add('2026-08-20', -i), w = new Date(d + 'T12:00Z').getUTCDay(), f = w === 0 || w === 6, b = f ? fb : wb, e = f ? fw : ww; D[d] = { bedStart: b < 0 ? add(d, -1) + 'T' + hm(b + 1440) : d + 'T' + hm(b), bedEnd: d + 'T' + hm(e), total: 1 }; } return D; };
let c = B.read(nights(-60, 420, -60, 420), '2026-08-20', null, null); ok('the same night every day is the natural one', c.ok && c.start === 1380 && c.end === 420 && c.jet === 0 && c.type === 0, c);
c = B.read(nights(-30, 360, 60, 570), '2026-08-20', null, null); ok('late weekends: middle of sleep later, and the sleep caught up on comes off', c.ok && c.jet === 150 && c.mid < 315 && c.mid > 270 && c.type === 1, c);
c = B.read(nights(-180, 300, -180, 300), '2026-08-20', null, null); ok('asleep at 9 is an early bird', c.ok && c.type === -1, c);
c = B.read(nights(-60, 420, -60, 420, 20), '2026-08-20', null, null); ok('too few nights say how far along it is', !c.ok && c.have === 20 && c.need === 30, c);
c = B.read(nights(-60, 420, -60, 420), '2026-08-20', d => new Date(d + 'T12:00Z').getUTCDay() % 6 === 0, null); ok('weekends left out: nothing to go by', !c.ok && c.free === 0, c);
c = B.read(nights(540, 1020, 540, 1020), '2026-08-20', null, null); ok('day sleep of a night shift is not read', !c.ok && c.have === 0, c);
ok('weekends at the wake anchor are said', B.read(nights(-60, 420, -60, 420), '2026-08-20', null, 420).alarm && !B.read(nights(-60, 420, -60, 420), '2026-08-20', null, 360).alarm);
console.log(bad ? bad + ' failed' : n + ' long-term stress and body clock tests passed'); if (bad) process.exit(1);
