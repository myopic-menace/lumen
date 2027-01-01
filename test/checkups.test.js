/* Checkups and vaccines: who each one is for, and that nothing unknown is ever called due. */
'use strict';
const assert = require('assert'), CK = require('../assets/web/js/checkups.js');
let n = 0; const t = (name, f) => { f(); n++; console.log('✓ ' + name); };
const T = '2026-12-23', X = o => Object.assign({ today: T, age: 36, sex: 'm', log: [], answers: {} }, o);
const exam = (kind, title, day, more) => Object.assign({ type: 'exam', kind, title, day }, more);
const get = (k, o) => CK.list(X(o)).find(i => i.k === k), st = (k, o) => (get(k, o) || {}).state;

t('nothing on file means not sure, for everyone at every age', () => {
  for (const sex of ['m', 'f', null]) for (let age = 19; age < 100; age++) for (const i of CK.list(X({ age, sex }))) assert.equal(i.state, 'unsure', i.k + age);
  assert.deepEqual(CK.list(X({ age: null })), []); assert.deepEqual(CK.list(X({ age: 12 })), []);
});
t('each one only shows for the people it is for', () => {
  const on = (k, sex, ages) => { for (let a = 19; a < 95; a++) assert.equal(!!get(k, { age: a, sex }), a >= ages[0] && a <= ages[1], k + ' ' + sex + a); };
  on('breast', 'f', [40, 74]); on('breast', 'm', [99, 0]); on('cervix', 'f', [21, 65]); on('colon', 'm', [45, 75]); on('zoster', 'm', [50, 200]); on('rsv', 'f', [75, 200]); on('hepb', 'm', [19, 59]); on('hepc', 'm', [19, 79]);
  on('breast', null, [99, 0]); on('lung', 'm', [99, 0]);
  assert.ok(get('lung', { age: 60, heavy: true })); assert.ok(!get('lung', { age: 60, smoked: true })); assert.ok(get('aorta', { age: 70, smoked: true })); assert.ok(!get('aorta', { age: 70, sex: 'f', smoked: true }));
});
t('a dated record is counted from its day, and the clinic\'s own date wins', () => {
  const td = d => ({ log: [exam('vaccination', 'Tdap', d)] });
  assert.equal(st('td', td('2016-12-23')), 'due'); assert.equal(st('td', td('2017-01-20')), 'soon'); assert.equal(st('td', td('2020-01-01')), 'ok');
  assert.equal(get('dental', { log: [exam('dental', '', '2026-09-01', { next: '2026-12-01' })] }).state, 'due');
  assert.equal(st('dental', { log: [exam('dental', '', '2025-01-01'), exam('dental', '', '2026-09-01')] }), 'ok');
  assert.equal(CK.months('2024-08-31', 6), '2025-02-28');
});
t('a rough answer only decides when the whole range agrees', () => {
  const r = c => ({ answers: { td: CK.range(c, T) } });
  assert.equal(st('td', r('mid')), 'ok'); assert.equal(st('td', r('long')), 'unsure'); assert.equal(st('td', r('never')), 'due');
  assert.equal(st('dental', { answers: { dental: CK.range('mid', T) } }), 'due'); assert.equal(st('dental', { answers: { dental: CK.range('last', T) } }), 'unsure');
  assert.equal(st('td', { answers: { td: CK.range('long', T) }, log: [exam('vaccination', 'Tetanus', '2024-05-01')] }), 'ok', 'a later record beats an old guess');
  assert.equal(get('td', { answers: { td: { no: true } } }), undefined);
});
t('flu follows the season', () => {
  const flu = (d, today) => st('flu', { today, log: [exam('vaccination', 'Flu shot', d)] });
  assert.equal(flu('2026-10-01', T), 'ok'); assert.equal(flu('2025-10-01', T), 'due'); assert.equal(flu('2025-10-01', '2026-02-01'), 'ok');
  assert.equal(flu('2024-10-01', '2026-06-01'), 'ok', 'nothing to do in summer'); assert.equal(flu('2025-10-01', '2026-09-01'), 'due');
});
t('doses, once-only shots and tests with their own timing', () => {
  const z = [exam('vaccination', 'Shingrix', '2025-01-01')];
  assert.equal(st('zoster', { age: 60, log: z }), 'due'); assert.equal(st('zoster', { age: 60, log: z.concat(exam('vaccination', 'Shingrix', '2025-04-01')) }), 'ok');
  assert.equal(st('pneumo', { age: 60, log: [exam('vaccination', 'Prevnar 20', '2021-01-01')] }), 'ok');
  const colon = (title, day) => st('colon', { age: 60, log: [exam('screening', title, day)] });
  assert.equal(colon('Colonoscopy', '2018-01-01'), 'ok'); assert.equal(colon('FIT stool test', '2025-01-01'), 'due'); assert.equal(colon('Colon screening', '2023-01-01'), 'unsure', 'the kind of test is not known');
  const cx = (title, age) => st('cervix', { sex: 'f', age, log: [exam('screening', title, '2022-06-01')] });
  assert.equal(cx('Pap', 42), 'due'); assert.equal(cx('HPV test', 42), 'ok'); assert.equal(cx('HPV test', 28), 'due'); assert.equal(cx('Cervical screening', 42), 'unsure');
});
t('home blood pressure readings count', () => {
  const l = [{ type: 'metric', name: 'Blood pressure systolic', value: 118, day: '2026-10-01' }];
  assert.equal(st('bp', { age: 45, log: l }), 'ok'); assert.equal(st('bp', { log: [{ ...l[0], day: '2024-06-01' }] }), 'ok');
});
t('every question has answers, and every answer is one the rules can read', () => {
  for (const I of CK.ITEMS) {
    const q = CK.question(I.k), x = { age: Math.max(30, I.min || 0), sex: I.sex || 'f', smoked: true, heavy: true }; assert.ok(q.title && q.opts.length > 1, I.k);
    for (const [c] of q.opts) { const a = CK.answer(I.k, c, T), i = get(I.k, { ...x, answers: { [I.k]: a } }); assert.ok(i, I.k + c); if (c === 'never') assert.equal(i.state, 'due', I.k); if (/^(year|season|two|yes)$/.test(c) && I.k !== 'colon' && I.k !== 'cervix') assert.ok(/ok|soon|unsure/.test(i.state), I.k + c); assert.ok(typeof CK.lastSay(i) === 'string'); }
    assert.equal(get(I.k, { ...x, answers: { [I.k]: CK.answer(I.k, 'unsure', T) } }).state, 'unsure', I.k);
  }
});
t('only what Lumen can\'t tell is asked, and never twice', () => {
  let x = X({ log: [exam('dental', '', '2026-09-01'), exam('vaccination', 'Tdap', '2020-01-01')] }), q = CK.questions(x);
  assert.deepEqual(q, ['eye', 'flu', 'hepb', 'bp', 'hepc', 'hiv']);
  q.forEach(k => { x.answers[k] = CK.answer(k, 'unsure', T); }); assert.deepEqual(CK.questions(x), []);
  assert.deepEqual(CK.questions(X({ age: 60 }))[0], 'smoke'); assert.ok(!CK.questions(X({ age: 60, smoked: false })).includes('smoke'));
});
t('the kind of test is asked when it decides', () => {
  const x = X({ age: 60, smoked: false, answers: { colon: CK.answer('colon', 'mid', T) } }); assert.equal(CK.list(x).find(i => i.k === 'colon').state, 'unsure'); assert.ok(CK.questions(x).includes('colon:test'));
  const s = c => { const y = { ...x, answers: { colon: CK.answer('colon:test', c, T, x.answers.colon) } }; assert.ok(!CK.questions(y).includes('colon:test')); return CK.list(y).find(i => i.k === 'colon').state; };
  assert.equal(s('Colonoscopy'), 'ok'); assert.equal(s('FIT'), 'due'); assert.equal(s('unsure'), 'unsure');
});
t('flu answers follow the season, not the calendar year', () => {
  const f = (c, d) => st('flu', { today: d, answers: { flu: CK.answer('flu', c, d) } });
  assert.equal(f('season', T), 'ok'); assert.equal(f('before', T), 'due'); assert.equal(f('season', '2026-02-01'), 'ok'); assert.equal(f('before', '2026-06-01'), 'ok');
});
t('"last year" and "2 to 5 years ago" leave no gap between them, whatever the month', () => {
  for (const d of ['2026-01-02', '2026-06-15', T]) { const a = CK.range('last', d), b = CK.range('mid', d), g = (Date.parse(a.from) - Date.parse(b.to)) / 864e5; assert.equal(g, 1, d); }
});
t('the steps leave no gap, and every rough answer about a yearly visit says when, in January too', () => {
  for (const d of ['2027-01-01', T, '2026-08-31']) for (const I of CK.ITEMS) { const R = CK.question(I.k).opts.map(o => /^\d+-/.test(o[0]) && CK.range(o[0], d)).filter(Boolean); R.slice(1).forEach((b, i) => assert.equal((Date.parse(R[i].from) - Date.parse(b.to)) / 864e5, 1, I.k + d)); }
  const g = (k, c, d = '2027-01-01') => { const i = get(k, { today: d, answers: { [k]: CK.answer(k, c, d) } }); return [i.state, i.next, i.by]; };
  assert.deepEqual(g('dental', '0-6'), ['ok', '2027-07-02', false]); assert.deepEqual(g('dental', '6-12'), ['soon', '2027-07-01', true]); assert.equal(g('dental', '12-24')[0], 'due');
  assert.deepEqual(g('eye', '12-24'), ['soon', '2028-01-01', true]); assert.deepEqual(g('td', '60-120'), ['ok', '2032-01-01', true]); assert.equal(g('td', '120-')[0], 'due');
  assert.equal(g("dental", "never")[0], "due"); assert.equal(CK.list(X({ age: 60, smoked: false, today: "2027-01-01", answers: { colon: CK.answer("colon", "0-12", "2027-01-01") } })).find(i => i.k === "colon").state, "unsure", "which test decides");
  const old = { answers: { dental: { from: '2026-01-01', to: '2026-12-31' } } }; assert.equal(get('dental', { today: '2026-12-31', ...old }).by, true, 'an older "this year" is no longer due the next day');
});
t('news gives each day something newly comes due, once', () => {
  const log = [exam('dental', '', '2026-01-10'), exam('vaccination', 'Td', '2017-01-10'), exam('eye exam', '', '2024-06-01')];
  assert.deepEqual(CK.news(X({ log }), 28), ['2027-01-10']); assert.deepEqual(CK.news(X({ log, today: '2027-01-10' }), 28), [], 'already due is not news');
  assert.deepEqual(CK.news(X({ today: '2026-08-20', answers: { flu: { none: true } } }), 28), ['2026-09-01']);
});
t('two shingles shots: one said, one had', () => {
  assert.equal(st('zoster', { age: 60, answers: { zoster: { doses: 1 } } }), 'due'); assert.equal(st('zoster', { age: 60, answers: { zoster: { doses: 2 } } }), 'ok');
  assert.equal(CK.lastSay(get('zoster', { age: 60, answers: { zoster: { doses: 1 } } })), '1 of 2 doses so far');
});
console.log('\n' + n + ' checkups tests passed');
