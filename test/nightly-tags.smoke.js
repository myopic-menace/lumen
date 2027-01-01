/* The real app over a fake DOM: the look-over page for a nightly file, one night off and back, the choices on a repeating
   tag, removing the estimated past, and the list of nights away. Made-up dates and tags. */
process.env.TZ = process.env.TZ || 'America/Denver';
const assert = require('assert'), app = require('./page.fixture.js'), LS = require('../assets/web/js/store.js');
let n = 0; const ok = (name, v, A) => { n++; if (!v) console.log(A && A.text().slice(0, 1500)); assert.ok(v, name); };
const FILE = JSON.stringify({ lumenImport: 1, nightsAway: [{ from: '2030-02-08', to: '2030-02-09' }, { from: '2030-04-06' }],
  tags: [{ name: 'Fan on', from: '2030-03-01', home: true, past: { from: '2030-02-01' } }, { name: 'Heat pack', from: '2030-03-01', min: 15, note: 'before bed' }] });
(async () => {
  const S = LS.migrate({ days: {} });
  LS.setTagRule(S, 'Yoga', 'recurring', '2030-01-01');
  const A = app(S, { native: true, clock: { now: new Date('2030-03-01T20:00:00').getTime() } }), before = JSON.stringify(A.st().tagRules);
  const open = async () => { A.tab('log'); A.click('fopen', 'supp'); A.click('figpick'); await A.cb(A.openCb, { ok: true, text: FILE, name: 'nights.json' }); };
  await open();
  ok('a look-over page opens and nothing is saved yet', /Look over your nights/.test(A.text()) && /26 nights through Feb 28\. Off on Feb 8, Feb 9/.test(A.text()) && JSON.stringify(A.st().tagRules) === before, A);
  ok('it says what each night tag does', /15 min before bed/.test(A.text()) && /not on nights away/.test(A.text()) && !/undefined|NaN/.test(A.text()), A);
  const past = /data-act="figskip" data-id="(\d+)"/g; const ids = [...A.html().matchAll(past)].map(m => m[1]);
  A.click('figskip', ids[ids.length - 1]);
  ok('a row can be left out', /Left out/.test(A.text()) && /Add 4/.test(A.text()), A);
  A.click('figskip', ids[ids.length - 1]);
  const box = /id="(ig-from-\d+)"/.exec(A.html())[1];
  A.field(box, '2030-02-20'); A.click('figok');
  ok('the changed start date is the one used', A.st().tagRules.some(r => r.est && r.from === '2030-02-20' && r.to === '2030-02-28'), A);
  ok('it ends on the tag screen, with nothing logged', /Every day Edit/.test(A.text()) && /class="rck on" data-act="ltagexception"/.test(A.html()) && /15 min/.test(A.text()) && !A.st().log.length, A);
  A.undo();
  ok('Undo puts everything back', JSON.stringify(A.st().tagRules) === before && !(A.st().nightsAway || []).length, A);
  await open(); A.click('figok');
  A.click('ltagexception', 'Fan on');
  ok('one night off', A.st().log.filter(e => !e.del && e.status === 'no' && e.day === '2030-03-01').length === 1 && /class="rck off" data-act="ltagexception"/.test(A.html()), A);
  A.click('ltagexception', 'Fan on');
  ok('and back on', !A.st().log.some(e => !e.del), A);
  A.click('ltagfocus', 'Fan on');
  ok('the tag page shows the estimate', /Past nights are estimated from Feb 1 through Feb 28/.test(A.text()) && /Repeats Nights at home/.test(A.text()), A);
  A.click('ltagrules', 'Fan on'); ok('Repeats opens the tag on the recurring sheet', /data-act="llrthome"/.test(A.html()), A); A.click('llrtmin', '30'); A.click('llrthome');
  const r = LS.tagRules(A.st(), '2030-03-01', true).get('fan on');
  ok('length and nights away can be changed', r.min === 30 && !r.home, A);
  A.click('llshut'); A.click('ltag', 'Fan on'); A.click('ltagestdel');
  ok('the estimated past can be removed', !A.st().tagRules.some(x => x.est) && LS.tagRules(A.st(), '2030-03-01').has('fan on'), A);
  A.undo(); ok('with Undo', A.st().tagRules.some(x => x.est), A);
  // The Away page.
  const B = app(A.st(), { native: true, clock: { now: new Date('2030-04-06T20:00:00').getTime() } });
  B.click('settings'); B.click('xset', 'away');
  ok('planned nights away are listed, past ones are not', /Nights away ahead/.test(B.text()) && /Apr 6/.test(B.text()) && !/Feb 8/.test(B.text()), B);
  B.field('an-from', '2030-05-10'); B.field('an-to', '2030-05-11'); B.click('awnightadd');
  ok('a stay can be added', B.st().nightsAway.some(x => x.from === '2030-05-10' && x.to === '2030-05-11'), B);
  B.click('awnightdel', '2030-05-10'); ok('and removed', B.st().nightsAway.length === 2, B);
  B.undo(); ok('with Undo', B.st().nightsAway.length === 3, B);
  // Away turns on by itself on the first day, and off again.
  const C = app(B.st(), { native: true, clock: { now: new Date('2030-04-06T09:00:00').getTime() } });
  C.click('settings'); C.click('xset', 'away');
  ok('Away is on by itself on the first day', /Away now until Apr 7/.test(C.text()) && /back home/.test(C.text()), C);
  C.clock.now = new Date('2030-04-08T09:00:00').getTime(); C.click('settings'); C.click('settings'); C.click('xset', 'away');
  ok('and off after the day home, naming the next one', !/Away now/.test(C.text()) && /Turns on by itself May 10/.test(C.text()), C);
  C.clock.now = new Date('2030-05-11T09:00:00').getTime(); C.click('settings'); C.click('settings'); C.click('xset', 'away'); C.click('awback');
  ok('home early ends it, and keeps the night slept away', !LS.awayOn(C.st(), '2030-05-11') && LS.awayNight(C.st(), '2030-05-10') && !/Away now/.test(C.text()), C);
  assert.deepStrictEqual(C.errors, []);
  assert.deepStrictEqual(B.errors, []);
  console.log(n + ' nightly tag screen checks passed');
})().catch(e => { console.error(e); process.exitCode = 1; });
