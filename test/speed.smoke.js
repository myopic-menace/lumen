/* 0.163: the work that moved off the screen's way gives what it gave before. The ring's file read in a worker, and by the
   page where a worker can't; something logged while it is being read; a save that fails; and the copy's day table, worked
   out a little at a time, whatever pages were opened first. */
'use strict';
process.env.TZ = process.env.TZ || 'America/Denver';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert'), app = require('./page.fixture.js');
const LS = require('../assets/web/js/store.js'), WK = require('../assets/web/js/autowalk.js');
const JS = path.join(__dirname, '..', 'assets', 'web', 'js'), code = f => fs.readFileSync(path.join(JS, f), 'utf8');
let n = 0; const ok = (name, v, x) => { n++; if (!v && x !== undefined) console.error(x); assert.ok(v, name); console.log('  ok ' + name); };
const plain = x => JSON.parse(JSON.stringify(x)), tick = () => new Promise(r => setImmediate(() => setImmediate(() => setImmediate(r))));
const TEXT = require('./ring.fixture.js').text, NOW = new Date(2026, 11, 11, 21, 30).getTime();

// A worker that runs the real file, as the phone's would: its own bare world, and everything that crosses is copied.
function workers(kind) {
  const made = [];
  function W(url) {
    const w = this; made.push(w); w.url = url; w.over = false; w.terminate = () => { w.over = true; };
    if (kind === 'none') throw new Error('not allowed');
    const say = d => setImmediate(() => { if (!w.over) w.onmessage({ data: plain(d) }); });
    if (kind === 'silent') { w.postMessage = () => {}; return; }
    if (kind === 'broken') { setImmediate(() => w.onerror({})); return; }
    const c = { console, postMessage: say, importScripts: (...f) => f.forEach(x => vm.runInContext(code(x), c, { filename: x })) };
    vm.createContext(c); vm.runInContext(code('ringjob.js'), c, { filename: 'ringjob.js' });
    w.postMessage = d => setImmediate(() => { if (w.hold) w.hold(); w.hold = null; if (!w.over) c.onmessage({ data: plain(d) }); });
  }
  W.made = made; return W;
}
function open(state, W) {
  const o = { native: true, clock: { now: NOW }, ring: { paired: true, battery: 80, lastSync: NOW - 36e5, pendingTransfer: 't1' } }, calls = [];
  o.answer = (m, a) => { calls.push(m); if (m === 'ringSaved') { o.ring.pendingTransfer = undefined; return { ok: true }; } if (m === 'ringSync') return { pending: true }; };

  const A = app(state, o); A.calls = calls; A.o = o;
  A.ctx.fetch = () => Promise.resolve({ ok: true, text: () => Promise.resolve(TEXT) });
  if (W) { A.ctx.Worker = W; }
  return A;
}
const base = x => Object.assign(LS.migrate({ days: {}, imports: [], sample: false, profile: { setupAt: '2026-09-01T12:00:00.000Z', wake: '06:40', bed: '22:00', floor: ['meal'] } }), x);
async function read(A) { for (let i = 0; i < 40 && !A.calls.includes('ringSaved'); i++) { await tick(); A.flush(); } await tick(); return A; }
// The app starts reading a waiting transfer by itself when it comes to the front.
async function sync(state, W) { const A = open(state, W); A.o.clock.now += 40 * 6e4; A.ctx.Lumen.resume(); return read(A); }

(async () => {
  /* ---------- the reading itself ---------- */
  const job = { text: TEXT, kg: 80, since: 0, stages: true, paces: true, zones: [] };
  const page = () => { const c = { console, setTimeout, clearTimeout }; c.window = c; vm.createContext(c); ['parse.js', 'score.js', 'place.js', 'daytime.js', 'stagesnet.js', 'stages.js', 'ring.js', 'ringjob.js'].forEach(f => vm.runInContext(code(f), c, { filename: f })); return c; };
  const C = page(), want = plain(C.LumenRingJob.run(job)), same = (r, name) => { assert.deepStrictEqual(plain(r), want, name); ok(name, true); };
  ok('the made-up night is read', Object.keys(want.out.days).length > 0 && want.all && want.paced);
  C.Worker = workers(); same(await C.LumenRingJob.start(job), 'a worker gives the same days as the page');
  ok('it is asked for once, and closed after', C.Worker.made.length === 1 && C.Worker.made[0].url === 'js/ringjob.js' && C.Worker.made[0].over);
  C.Worker = workers('none'); same(await C.LumenRingJob.start(job), 'no worker allowed: the page reads it');
  C.Worker = workers('broken'); same(await C.LumenRingJob.start(job), 'a worker that fails to load: the page reads it');
  let waits = []; C.setTimeout = (f, ms) => { waits.push(ms); setImmediate(f); return 1; };
  C.Worker = workers('silent'); same(await C.LumenRingJob.start(job), 'a worker that never starts: the page reads it after a few seconds'); ok('within ten', waits[0] <= 10000);
  C.Worker = workers(); same(await C.LumenRingJob.start(Object.assign({ here: true }, job)), 'the background read stays where it is'); ok('with no worker', C.Worker.made.length === 0);

  /* ---------- the whole sync ---------- */
  const P = await sync(base()), W1 = workers(), Q = await sync(base(), W1);
  ok('a sync saves the night', Object.keys(P.st().days).length > 0 && P.calls.includes('ringSaved'));
  ok('through a worker too', W1.made.length === 1 && Q.calls.includes('ringSaved'));
  assert.deepStrictEqual(Q.st(), P.st()); ok('with the same records, letter for letter', true);

  const W2 = workers(), R = open(base(), W2), other = base({ log: [{ id: 'other', type: 'water', ml: 300, at: '2026-12-11T08:00', day: '2026-12-11', mod: 1 }] });
  R.o.clock.now += 40 * 6e4; R.ctx.Lumen.resume(); await tick();
  ok('a read is under way', W2.made.length === 1 && !R.calls.includes('ringSaved'));
  R.tab('log'); R.click('llkind', 'water'); R.click('lwset', '16');
  ok('something logged meanwhile is saved at once', R.st().log.length === 1 && !R.calls.includes('ringSaved'), R.text().slice(0, 400));
  R.tab('data'); R.click('xset', 'export'); R.click('restore'); R.ctx.__lumenCb(R.openCb, { ok: true, text: JSON.stringify({ lumenBackup: 1, at: '2026-12-11', state: other }) }); await Promise.resolve(); await Promise.resolve();
  ok('a backup waits its turn', !R.st().log.some(e => e.id === 'other'));
  await read(R); ok('and both it and the night are there when the read is done', R.calls.includes('ringSaved') && R.st().log.length === 1 && R.st().log[0].type === 'water' && Object.keys(R.st().days).length === Object.keys(P.st().days).length, R.st().log);

  const old = { '2026-11-02': { total: 27000, hrv: 44, sources: { total: 'ring' } }, '2026-12-11': { steps: 10 } }, F = open(base({ days: old }), workers()), was = F.state; let tries = 0;
  F.ctx.LumenNative.saveState = () => { tries++; return '{"ok":false,"error":"full"}'; };
  F.o.clock.now += 40 * 6e4; F.ctx.Lumen.resume(); for (let i = 0; i < 20; i++) { await tick(); F.flush(); }
  const now = JSON.parse(F.ctx.Lumen.exportFiles()[0].text).state;
  ok('a sync that cannot be saved leaves the records as they were', tries > 0 && F.state === was && JSON.stringify(now.days) === JSON.stringify(JSON.parse(was).days) && !F.calls.includes('ringSaved'), now.days);

  /* ---------- the copy's day table ---------- */
  const clock = () => ({ now: new Date(2030, 2, 4, 20, 0).getTime() }), seed = (() => { const p = app(null, { clock: clock() }); return JSON.parse(vm.runInContext(fs.readFileSync(path.join(__dirname, 'look.seed.js'), 'utf8'), p.ctx)); })();
  const copy = A => JSON.parse(A.ctx.Lumen.exportFiles()[0].text), D = () => app(seed, { native: true, clock: clock() }), d0 = copy(D()).daily;
  const V = D(); copy(V); V.tab('trends'); V.click('vpattern', 'x'); ok('Patterns opens', /pattern/i.test(V.text()), V.text().slice(0, 300));
  assert.deepStrictEqual(copy(V).daily, d0); ok('the day table is the same with Patterns opened first', d0.length >= 120 && d0.every(r => r.date));
  // Every key kept until the next save belongs to one thing: two that share one hand each other the wrong rows.
  const made = (code('app.js').match(/(?:cache\[|\bk ?= ?)'[a-z]+:'/gi) || []).map(x => x.match(/'([^']+)'/)[1]).filter((x, i, a) => a.indexOf(x) === i);
  ok('the copy and Patterns keep their rows apart', made.includes('copyrow:') && made.includes('row:'), made);

  // The roadmap's look ahead once wrote into the length of time Health shows.
  const H = s => { const A = app(Object.assign(plain(seed), { hrAge: 38, sex: 'm', heightCm: 180, longPlan: { seen: true } }), { native: true, clock: clock() }); A.tab('trends'); A.click('vtopic', 'move');
    if (s) { A.click('mwhopen', 'move'); A.click('mopen', 'roadmap'); A.click('mroadmore', 'look'); assert.ok(/Follow the plan and expect/.test(A.text()), A.text().slice(0, 300)); A.back(); A.tab('trends'); A.click('vtopic', 'move'); } return A.html(); };
  ok('Health is the same after the roadmap and its look ahead', H(true) === H(false));

  const auto = (idle, text) => {
    const A = app(Object.assign(plain(seed), { exportAuto: true }), { native: true, clock: clock(), answer: (m, a) => { if (m === 'githubGet') return { net: false, owner: '', repo: '', branch: 'main', dir: 'lumen', hasToken: false, folder: 'Lumen' }; if (m === 'exportFolder') { A.sent = a; return { pending: true }; } } });
    const late = []; A.ctx.setTimeout = (f, ms) => { (ms >= 6000 ? late : A.timers).push(f); return 1; }; A.late = late; A.idles = 0;
    if (idle) A.ctx.requestIdleCallback = f => { A.idles++; A.timers.push(() => f({ didTimeout: false, timeRemaining: () => 10 })); return 1; };
    if (text) A.ctx.LumenNative.callText = (tok, m, j, t) => { const a = JSON.parse(j); A.plain = a.files[0].text; a.files[0].text = t; return A.ctx.LumenNative.call(tok, m, JSON.stringify(a)); };
    A.ctx.performance = A.ctx.performance || { now: () => Date.now() };
    return A;
  };
  const go = A => { A.tab('log'); A.click('llkind', 'water'); A.click('lwset', '16'); for (let i = 0; i < 400 && !A.sent; i++) { A.late.splice(0).forEach(f => f()); A.flush(); } return A; };
  const X = auto(true, true), Y = auto(false, false); [X, Y].forEach(go);
  ok('the automatic copy is written', !!(X.sent && Y.sent), [!!X.sent, !!Y.sent]);
  ok('a few days at a time', X.idles > 1, X.idles);
  ok('its text goes over beside the call, whole', X.plain === '' && X.sent.files[0].text.length > 1e5 && X.sent.files[0].name === 'lumen-data.json');
  assert.deepStrictEqual(JSON.parse(X.sent.files[0].text).daily, JSON.parse(Y.sent.files[0].text).daily); ok('and holds the same day table as one worked out in one go', true);

  /* ---------- a day's own entries are enough ---------- */
  const S = { days: { '2030-01-01': { steps: 200 }, '2030-01-02': { steps: 9000 } }, log: [{ id: 'a', type: 'cardio', activity: 'Walk', min: 40, day: '2030-01-01', at: '2030-01-01T10:00' }, { id: 'b', type: 'cardio', activity: 'Walk', min: 40, day: '2030-01-02', at: '2030-01-02T10:00' }] };
  ok('too few steps for the walks: the same from the day as from the whole log', WK.stepsShort(S, '2030-01-01', [S.log[0]]) === true && WK.stepsShort(S, '2030-01-01') === true && WK.stepsShort(S, '2030-01-02', [S.log[1]]) === false);
  console.log('speed: ' + n + ' checks passed');
})().catch(e => { console.error('FAIL ' + (e.message || e).toString().slice(0, 600)); process.exitCode = 1; });
