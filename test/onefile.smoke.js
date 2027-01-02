/* The one file (0.150), all the way round through the real app: save, restore on an empty phone, and compare every record,
   every spreadsheet and every score. Then a file and a folder from an older Lumen. All of it is made up. */
'use strict';
process.env.TZ = process.env.TZ || 'America/Denver';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert'), app = require('./page.fixture.js'), LS = require('../assets/web/js/store.js');
let n = 0; const ok = (name, v, x) => { n++; if (!v) console.error(x === undefined ? '' : x); assert.ok(v, name); console.log('  ok ' + name); };
const clock = () => ({ now: new Date(2030, 2, 4, 20, 0).getTime() }), plain = x => JSON.parse(JSON.stringify(x));

// A made-up person's 120 days, then one entry of every kind Lumen knows with every field filled in, and what older versions left behind.
function full() {
  const P = app(null, { clock: clock() }), made = vm.runInContext(fs.readFileSync(path.join(__dirname, 'look.seed.js'), 'utf8'), P.ctx);
  const S = JSON.parse(made), value = f => f.kind === 'n' ? Math.min(f.max === undefined ? 3 : f.max, Math.max(f.min || 0, 3.3)) : f.kind === 'o' ? f.opts[0] : f.kind === 'l' ? ['one', 'two; three'] : f.kind === 'b' ? true : f.kind === 'j' ? [{ n: 'Example', a: 2, u: 'mg' }] : 'Word "quoted", and\na second line; é 😀';
  Object.keys(LS.TYPES).forEach((t, i) => {
    const e = { id: 'every-' + t, type: t, at: '2030-02-20T0' + i % 10 + ':15', day: '2030-02-20', mod: 1900000000000 + i, src: 'lumen' };
    LS.TYPES[t].fields.forEach(f => { e[f.k] = value(f); });
    if (t === 'strength') e.sets = [{ reps: 8, kg: 40.5 }, { reps: 1, secs: 45, side: 'left' }];
    S.log.push(e);
  });
  S.log.push({ id: 'gone', type: 'water', at: '2030-02-20T09:00', day: '2030-02-20', del: true, mod: 1900000000000 });
  S.log.push({ id: 'late', type: 'water', ml: 200, at: '2030-02-21T01:30', day: '2030-02-20', mod: 1900000000001 });
  S.past = { habit: [{ id: 'h1', name: 'Stretch', mod: 1 }], todo: [{ id: 't1', name: 'Water plants', due: '2030-03-09', mod: 1 }, { id: 't2', name: 'Send a card', done: true, doneAt: '2030-01-02T10:00', mod: 1 }], list: [{ id: 'l1', name: 'Home', mod: 1 }] };
  S.habitsApp = { file: 'old.json', readAt: '2026-12-12', habits: [{ name: 'Read', avoid: false, values: { '2029-12-30': 2 } }], todos: [{ name: 'Old one', due: '', checked: false }], done: [{ name: 'Old done', day: '2029-12-30' }], moods: { '2029-12-30': { score: 4, tags: ['calm'] } }, food: { '2029-12-30': { lunch: 'Soup' } } };
  S.somethingNewer = { kept: [1, 2, { deep: 'yes' }] }; // a part this test has never heard of
  return S;
}
// What restoring changes on purpose: automatic copies pause. Health Connect's own marks belong to the phone, not the file.
const body = s => { s = plain(s); ['exportAuto', 'ghAuto', 'copiesPaused', 'hcw'].forEach(k => delete s[k]); return s; };
const byName = fs => Object.assign({}, ...fs.map(f => ({ [f.name]: f.text })));
const fresh = () => app(LS.migrate({ days: {} }), { native: true, clock: clock() });
async function restore(B, text) { B.tab('data'); B.click('xset', 'export'); B.click('restore'); await B.cb(B.openCb, { ok: true, text }); return B; }
// An older Lumen's files: the same state under the same name, spread over lines, with no date, beside the separate ones.
const older = S => JSON.stringify({ lumenBackup: 1, app: 'Lumen', version: '0.149.0', schema: LS.SCHEMA, state: S }, null, 1);

(async () => {
  const start = full(), A = app(start, { native: true, clock: clock() }), L = A.ctx.Lumen;
  A.tab('log'); A.tab('today');
  const out = L.exportFiles(), one = out[0], f = JSON.parse(one.text);
  ok('one file is saved, under the name the full file always had', out.length === 1 && one.name === 'lumen-data.json' && /^\{"lumenBackup":1/.test(one.text));
  ok('nothing in the app is missing from it', start.log.every(e => f.state.log.some(x => x.id === e.id)) && Object.keys(start).every(k => k in f.state) && f.state.somethingNewer.kept[2].deep === 'yes');
  ok('it says which day it is from, and has the day table with the scores', f.at === '2030-03-04' && f.daily.length >= 120 && f.daily.some(d => d.readiness > 0 && d.sleep_score > 0 && d.kcal_in > 0));

  const B = await restore(fresh(), one.text);
  assert.deepStrictEqual(body(B.st()), body(f.state)); ok('an empty phone ends up with every record the same', true);
  const a = byName(L.sheetFiles()), b = byName(B.ctx.Lumen.sheetFiles());
  ok('all twelve separate files can be made from it', Object.keys(a).length === 12 && a['lumen-log.csv'].split('\n').length > 300, Object.keys(a));
  Object.keys(a).forEach(k => assert.strictEqual(b[k], a[k], k)); ok('and come out letter for letter the same, scores and journal too', true);
  ok('a second save from the restored phone is the same file again', JSON.stringify(body(JSON.parse(B.ctx.Lumen.exportFiles()[0].text).state)) === JSON.stringify(body(f.state)) && JSON.stringify(JSON.parse(B.ctx.Lumen.exportFiles()[0].text).daily) === JSON.stringify(f.daily));

  A.tab('data'); A.click('xset', 'export');
  ok('the page says one file, and where the spreadsheets went', /Everything in one file, lumen-data\.json/.test(A.text()) && /data-act="exsheets"/.test(A.html()), A.text());
  A.click('backup'); const sb = JSON.parse(A.backup);
  ok('Save backup writes the same thing', sb.lumenBackup === 1 && JSON.stringify(body(sb.state)) === JSON.stringify(body(f.state)) && sb.daily.length === f.daily.length);

  /* ---------- from an older Lumen ---------- */
  const C = await restore(fresh(), older(start));
  ok('the full file an older Lumen wrote restores', start.log.every(e => C.st().log.some(x => x.id === e.id && JSON.stringify(x) === JSON.stringify(e))) && C.st().past.todo.length === 2);
  const was = { days: { '2026-12-20': { total: 27000, hrv: 40 } }, imports: [], sample: false, v: 2, log: [{ id: 'e1', type: 'habit', item: 'h1', name: 'Stretch', value: 1, day: '2026-12-20', at: '2026-12-20T12:00', mod: 5 }, { id: 'e2', type: 'todo', item: 't1', name: 'Renew card', day: '2026-12-20', at: '2026-12-20T09:00', mod: 5 }],
    items: { supplement: [], food: [], habit: [{ id: 'h1', name: 'Stretch', mod: 1 }], todo: [{ id: 't1', name: 'Renew card', done: true, mod: 1 }], list: [{ id: 'l1', name: 'Home', mod: 1 }] } };
  const D = await restore(fresh(), JSON.stringify({ lumenBackup: 1, at: '2026-12-21T09:00:00.000Z', state: was })), d = D.st();
  ok('a backup from when there were to-dos and habits keeps them', d.log.length === 2 && d.past.habit[0].name === 'Stretch' && d.past.todo[0].name === 'Renew card' && d.past.list.length === 1 && d.days['2026-12-20'].hrv === 40);

  // Under Import, the whole old folder at once: the full file among them is the one that counts.
  const E = fresh(), files = L.sheetFiles().concat([{ name: 'lumen-days.json', text: '{"app":"Lumen","days":[]}' }, { name: 'lumen-data.json', text: older(start) }]);
  E.ctx.fetch = u => Promise.resolve({ text: () => Promise.resolve(files[+u].text) });
  await importAll(E, files);
  ok('the whole old folder, picked at once under Import, restores too', E.st().log.length === C.st().log.length && JSON.stringify(E.st().days) === JSON.stringify(C.st().days), E.els.toast.textContent);
  console.log(n + ' one-file checks passed');
})().catch(e => { console.error(e); process.exitCode = 1; });
async function importAll(E, files) {
  E.tab('data'); E.click('xset', 'ring'); E.click('import');
  await E.cb(E.importCb, { ok: true, files: files.map((f, i) => ({ name: f.name, url: String(i) })) });
  for (let i = 0; i < 5; i++) { await new Promise(r => setImmediate(r)); E.flush(); }
}
