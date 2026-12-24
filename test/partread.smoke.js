// One part that fails doesn't end the rest: a Health Connect read with a gap, an import with a file that can't be read,
// and a Lumen backup opened from another app. Run: TZ=America/Denver node test/partread.smoke.js
'use strict';
const assert = require('assert'), app = require('./page.fixture.js'), LS = require('../assets/web/js/store.js');
let n = 0; function check(name, ok, A) { assert.ok(ok, name + (A ? '\n' + A.els.toast.innerHTML + A.els.toast.textContent : '')); n++; console.log('  ok ' + name); }
const DAY = '2026-12-13', noon = new Date(2026, 11, 14, 12, 0).getTime();
const status = { ok: true, available: true, sdk: 36, granted: ['READ_STEPS', 'READ_EXERCISE', 'READ_SLEEP'], missing: [], history: true, writeKinds: [] };
function phone(S, clock) {
  const log = { reads: [] };
  log.a = app(S, { native: true, clock, answer(m, x) {
    if (m === 'hcStatus') return status;
    if (m === 'hcWriteAllAsk') return { pending: true };
    if (m === 'hcRead') { log.reads.push(x); return { pending: true }; }
  } });
  log.say = () => log.a.els.toast.innerHTML + log.a.els.toast.textContent;
  return log;
}
const read = (over) => Object.assign({ ok: true, from: noon - 3660 * 864e5, sleep: [], ex: [], steps: { [DAY]: { 'com.other': [4321, 9] } }, status }, over);
(async () => {
  const clock = { now: noon };
  let p = phone(LS.migrate({ days: {} }), clock);
  check('the first opening reads every year', p.reads.length === 1 && p.reads[0].years === 10);
  await p.a.cb(p.reads[0].cb, read({ failed: ['ex', 'hrv'] }));
  check('what came through is kept', p.a.st().days[DAY].steps === 4321);
  check('a read with a gap does not count as the look at every year', !p.a.st().hcBackfill);
  clock.now += 2 * 60e3; p.a.ctx.Lumen.resume(); p.a.flush();
  check('the next opening reads it all again', p.reads.length === 2 && p.reads[1].years === 10);
  await p.a.cb(p.reads[1].cb, read({ failed: [] }));
  check('a whole one does count', !!p.a.st().hcBackfill);
  clock.now += 2 * 60e3; p.a.ctx.Lumen.resume(); p.a.flush();
  check('and is not repeated minutes later', p.reads.length === 2);

  // Read by hand: what is missing is named.
  p.a.tab('data'); p.a.click('xset', 'hc'); p.a.click('xhcread');
  await p.a.cb(p.reads[2].cb, read({ steps: { '2026-12-10': { 'com.other': [100, 1] } }, failed: ['rhr', 'steps'] }));
  check('reading by hand names what is missing', /Could not read resting heart rate, steps this time/.test(p.say()), p.a);

  // Files.
  const S = LS.migrate({ days: { [DAY]: { src: 'ring', total: 21600 } } });
  const back = JSON.stringify({ lumenBackup: 1, at: '2026-12-01T00:00:00Z', state: LS.migrate({ days: { '2026-12-01': { src: 'ring', total: 20000 } } }) });
  const csv = 'date,steps\n2026-12-12,5000\n';
  const text = { '/import/0': csv, '/import/1': null, '/import/2': back };
  p = phone(S, { now: noon });
  p.a.ctx.fetch = u => text[u] === null ? Promise.reject(new Error('gone')) : Promise.resolve({ text: () => Promise.resolve(text[u]) });
  const settle = async () => { for (let i = 0; i < 8; i++) await new Promise(r => setImmediate(r)); p.a.flush(); };
  p.a.ctx.Lumen.afterImport({ ok: true, files: [{ name: 'a.csv', url: '/import/0' }, { name: 'b.csv', url: '/import/1' }], unread: ['c.zip'] });
  await settle();
  check('the file that opens comes in', p.a.st().days['2026-12-12'] && p.a.st().days['2026-12-12'].steps === 5000, p.a);
  check('the two that do not are named', /Could not read c\.zip, b\.csv/.test(p.say()), p.a);
  let asked = '';
  p.a.ctx.confirm = q => { asked = q; return false; };
  p.a.ctx.Lumen.afterImport({ ok: true, files: [{ name: 'lumen-backup.json', url: '/import/2' }] });
  await settle();
  check('a backup opened from another app is asked about first', /Replace current records with backup 2026-12-01/.test(asked), p.a);
  check('and a no leaves everything as it was', !!p.a.st().days[DAY] && !p.a.st().days['2026-12-01']);
  assert.deepStrictEqual(p.a.errors, []);
  console.log(n + ' partial read and import checks passed');
})().catch(e => { console.error(e); process.exit(1); });
