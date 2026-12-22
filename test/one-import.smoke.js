/* The real app over a fake DOM: one file with supplements, skincare on weekdays, habits and nightly tags. Made-up products. */
process.env.TZ = process.env.TZ || 'America/Denver';
const assert = require('assert'), app = require('./page.fixture.js'), LS = require('../assets/web/js/store.js');
let n = 0; const ok = (name, v, A) => { n++; if (!v) console.log(A && A.text().slice(0, 1800)); assert.ok(v, name); };
const FILE = JSON.stringify({ lumenImport: 1,
  supplements: [{ name: 'Example tablet', form: 'tablet', usual: 1, when: 'morning', ingredients: [{ name: 'Example', amount: 5, unit: 'mg' }] }],
  skincare: [{ name: 'Example sunscreen', kind: 'sunscreen', spf: 30, when: ['morning'], addToRoutine: true }, { name: 'Example clay', kind: 'treatment', when: ['evening'] }],
  rotation: { evening: [{ name: 'Clay night', days: ['mon', 'wed', 'fri'], steps: ['Example clay', 'Cream'] }, { name: 'Oat night', days: ['tue', 'thu'], steps: ['Oat serum', 'Cream'] }, { name: 'Plain night', steps: ['Cream'] }] },
  habits: [{ name: 'Stretch', when: 'morning' }, { name: 'Evening stroll', same: ['Evening walk'], when: 'evening' }],
  tags: [{ name: 'Fan on', from: '2030-03-01' }] });
(async () => {
  const S = LS.migrate({ days: {} }); LS.saveItem(S, 'habit', { name: 'Evening walk' });
  const A = app(S, { native: true, clock: { now: new Date('2030-03-04T20:00:00').getTime() } }), was = JSON.stringify(A.st().items.habit); // a Monday
  A.tab('log'); A.click('fopen', 'supp'); A.click('figpick'); await A.cb(A.openCb, { ok: true, text: FILE, name: 'all.json' });
  ok('one page shows every part', ['Look over your import', 'Example tablet', 'Example sunscreen', 'Clay night \\(Mon, Wed, Fri\\), Oat night \\(Tue, Thu\\), Plain night', 'Stretch', 'every day · morning', 'your habit is kept', 'Fan on', 'Add 6'].every(x => new RegExp(x).test(A.text())) && !/undefined|NaN/.test(A.text()), A);
  A.click('figok');
  const st = A.st();
  ok('every part is added and nothing is logged', LS.items(st, 'supplement').length === 1 && LS.items(st, 'skincare').length === 2 && LS.items(st, 'habit').length === 2 && st.tagRules.length === 1 && !st.log.length, A);
  A.undo();
  ok('Undo takes all of it back', JSON.stringify(A.st().items.habit) === was && !LS.items(A.st(), 'supplement').length && !LS.items(A.st(), 'skincare').length && !(A.st().tagRules || []).length && !(A.st().care.skin || {}).rot, A);
  A.click('figpick'); await A.cb(A.openCb, { ok: true, text: FILE, name: 'all.json' }); A.click('figok');
  A.tab('log'); A.click('fopen', 'care'); A.click('fkgo', 'skin');
  ok('Monday evening opens on the Monday night', /steps from your rotation, on Mon, Wed, Fri\./.test(A.text()) && /Example clay/.test(A.text()), A);
  A.click('fksave'); A.click('fkgo', 'skin');
  ok('once logged it names tomorrow', /Tomorrow is oat night/.test(A.text()), A);
  A.click('fkrotedit'); A.click('fkrotday', '1:0');
  A.click('fkrotsave');
  const rot = A.st().care.skin.rot.evening;
  ok('a weekday moves from one night to the other', rot[0].days === 20 && rot[1].days === 11 && !rot[2].days, A);
  // Leaving out a product drops its step, and a row can start left out.
  const F = JSON.parse(FILE); F.habits.push({ name: 'Cold rinse', add: false }); F.nightsAway = [{ from: '2030-06-05' }, { from: '2030-06-04', add: false }];
  const B = app(S, { native: true, clock: { now: new Date('2030-03-04T20:00:00').getTime() } });
  B.tab('log'); B.click('fopen', 'supp'); B.click('figpick'); await B.cb(B.openCb, { ok: true, text: JSON.stringify(F), name: 'all.json' });
  const chip = n => new RegExp('aria-pressed="(\\w+)" aria-label="Add ' + n + '" data-act="figskip" data-id="(\\d+)"').exec(B.html());
  ok('rows can start as left out', chip('Cold rinse')[1] === 'false' && chip('Jun 4')[1] === 'false' && chip('Jun 5')[1] === 'true', B);
  B.click('figskip', chip('Example clay')[2]); B.click('figok');
  const b = B.st();
  ok('what is left out stays out, its step too', !LS.items(b, 'habit').some(h => h.name === 'Cold rinse') && !LS.items(b, 'skincare').some(p => p.name === 'Example clay') &&
    b.care.skin.rot.evening[0].steps.join() === 'Cream' && b.nightsAway.length === 1 && b.nightsAway[0].from === '2030-06-05', B);
  assert.deepStrictEqual(B.errors, []);
  assert.deepStrictEqual(A.errors, []);
  console.log(n + ' one-file import checks passed');
})().catch(e => { console.error(e); process.exitCode = 1; });
