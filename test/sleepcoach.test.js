// Sleep coach: anchor suggestion and stats, CBT-I window setting and weekly review.
const assert = require('assert');
const SL = require('../assets/web/js/sleepcoach.js');
let pass = 0; function t(name, fn) { fn(); pass++; }
function night(d, bed, wake, totalH, tibH) {
  const prev = SL.addDays(d, -1);
  return { bedStart: (bed >= 1440 ? d : prev) + 'T' + String(Math.floor(bed % 1440 / 60)).padStart(2, '0') + ':' + String(bed % 60).padStart(2, '0') + ':00',
    bedEnd: d + 'T' + String(Math.floor(wake / 60)).padStart(2, '0') + ':' + String(wake % 60).padStart(2, '0') + ':00', total: totalH * 3600, timeInBed: tibH * 3600 };
}
const today = '2026-12-14'; // a Monday
function build(fn) { const D = {}; for (let i = 0; i < 28; i++) { const d = SL.addDays(today, -i); D[d] = fn(d, new Date(d + 'T12:00:00Z').getUTCDay()); } return D; }

t('suggest takes the weekday wake-up, rounded to 15 min', () => {
  const D = build((d, wd) => night(d, 1380, wd === 0 || wd === 6 ? 510 : 392, 7, 8));
  assert.strictEqual(SL.suggest(D, today, 420), 390);
  assert.strictEqual(SL.suggest({}, today, 412), 405);
});
t('stats count on-time mornings and the weekend gap', () => {
  const D = build((d, wd) => night(d, 1380, wd === 0 || wd === 6 ? 480 : 390, 7, 8));
  const st = SL.stats(D, today, 390);
  assert.strictEqual(st.n, 14); assert.strictEqual(st.hit, 10); assert.strictEqual(st.late, 4); assert.strictEqual(st.gap, 90);
  assert.strictEqual(SL.tip(st).k, 'weekend');
  const steady = SL.stats(build(d => night(d, 1380, 395, 7, 8)), today, 390);
  assert.strictEqual(SL.tip(steady).k, 'steady');
});
t('first window is the average sleep, rounded up, never under 5.5 h', () => {
  const D = build(d => night(d, 1380, 390, 6.1, 8.5));
  const fw = SL.firstWindow(D, {}, SL.addDays(today, -7), today);
  assert.strictEqual(fw.win, 375); assert.strictEqual(fw.eff, 72);
  const short = SL.firstWindow(build(d => night(d, 1380, 390, 4, 8)), {}, SL.addDays(today, -7), today);
  assert.strictEqual(short.win, SL.FLOOR);
  assert.strictEqual(SL.firstWindow({}, {}, SL.addDays(today, -7), today), null);
});
t('diary answers win over the ring and drive the review', () => {
  const D = build(d => night(d, 1380, 390, 6.8, 7));
  const C = { start: SL.addDays(today, -14), win: 420, hist: [{ day: SL.addDays(today, -7), win: 420 }] };
  assert.strictEqual(SL.review(C, D, {}, today).change, 15); // ring: 97%
  const diary = {}; for (let i = 0; i < 7; i++) diary[SL.addDays(today, -i)] = { sol: 45, waso: 30 };
  const rv = SL.review(C, D, diary, today); // 345 of 420 = 82%
  assert.strictEqual(rv.eff, 82); assert.strictEqual(rv.change, -15);
  assert.strictEqual(SL.review(Object.assign({ sleepy: true }, C), D, diary, today).change, 0);
  assert.strictEqual(SL.review(Object.assign({}, C, { win: SL.FLOOR }), D, diary, today).change, 0);
});
t('due walks through diary, set, review and finish', () => {
  const D = build(d => night(d, 1380, 390, 7, 8));
  assert.strictEqual(SL.due({ start: SL.addDays(today, -3) }, D, {}, today), 'diary');
  assert.strictEqual(SL.due({ start: SL.addDays(today, -8) }, D, {}, today), 'set');
  assert.strictEqual(SL.due({ start: SL.addDays(today, -20), win: 400, hist: [{ day: SL.addDays(today, -7) }] }, D, {}, today), 'review');
  assert.strictEqual(SL.due({ start: SL.addDays(today, -20), win: 400, hist: [{ day: SL.addDays(today, -2) }] }, D, {}, today), null);
  assert.strictEqual(SL.due({ start: SL.addDays(today, -43), win: 400, hist: [{ day: SL.addDays(today, -2) }] }, D, {}, today), 'finish');
  assert.strictEqual(SL.due({ start: SL.addDays(today, -3), stopped: today }, D, {}, today), null);
  assert.deepStrictEqual(SL.windowOf({ win: 420 }, 390), { start: 1410, end: 1830, len: 420 });
});
t('the wind-down follows the anchor and the CBT-I window', () => {
  const QZ = require('../assets/web/js/quiz.js');
  const D = build(d => night(d, 1380, 450, 7, 8));
  const S = { days: D, profile: { setupAt: 1 } };
  assert.strictEqual(QZ.windDown(S, today).wake, 450);
  S.wakeAnchor = 390; assert.strictEqual(QZ.windDown(S, today).wake, 390);
  S.cbti = { start: SL.addDays(today, -10), win: 360 };
  const w = QZ.windDown(S, today); assert.strictEqual(w.target, 390 + 1440 - 360);
  S.cbti.stopped = today; assert.notStrictEqual(QZ.windDown(S, today).target, 390 + 1440 - 360);
});
console.log('sleep coach tests: ' + pass + ' passed');
