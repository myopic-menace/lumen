// Outside the app: Health Connect, the microphone, files. What another part of the phone fails to do is said, not
// swallowed; nothing said twice; and records saved by an older Lumen open on every page.
// Run: TZ=America/Denver node test/outside.smoke.js
'use strict';
const app = require('./page.fixture.js'), fs = require('fs'), path = require('path'), vm = require('vm');
let n = 0, bad = 0; const check = (name, ok, more) => { n++; console.log((ok ? '  ok ' : 'FAIL ') + name); if (!ok) { bad++; if (more !== undefined) console.log(typeof more === 'string' ? more.slice(0, 1500) : JSON.stringify(more).slice(0, 1500)); } };
const NOW = new Date(2026, 11, 21, 8, 15).getTime(), DAY = 864e5, GOOD = '2026-12-18';
const seed = (() => { const A = app(null, { clock: { now: NOW } }); A.ctx.window = A.ctx; return vm.runInContext(fs.readFileSync(path.join(__dirname, 'look.seed.js'), 'utf8'), A.ctx); })();
const HC = ['READ_EXERCISE', 'READ_STEPS', 'READ_SLEEP', 'READ_HEART_RATE'];
const st = o => Object.assign(JSON.parse(seed), { hcGood: GOOD, hcBackfill: { at: '2026-11-01T08:00:00Z', history: true, days: 90 } }, o);
const rej = []; process.on('unhandledRejection', e => rej.push(String(e && e.message)));
function open(state, o = {}) {
  const calls = [], A = app(state, { native: true, clock: { now: o.now || NOW }, hc: true, ring: { paired: true, battery: 70, lastSync: NOW - 6e5 }, answer: (m, a) => {
    if (a.cb !== undefined) { calls.push({ m, cb: a.cb, a }); return { pending: true }; }
    if (m === 'hcStatus') return { available: true, granted: HC, missing: [], history: true, sdk: 36, writeKinds: o.write || [], writeSex: false };
  } });
  A.ctx.fetch = () => Promise.reject(new Error('no file')); A.flush(); A.calls = calls;
  A.toast = () => { const t = A.els.toast, s = (t.innerHTML || t.textContent || '').replace(/<[^>]+>/g, ' '); t.innerHTML = t.textContent = ''; return s; };
  A.say = async (m, r) => { const c = calls.filter(x => x.m === m).pop(); if (!c) throw new Error('never asked for ' + m); calls.splice(calls.indexOf(c), 1); await A.cb(c.cb, r); A.flush(); };
  A.set = k => { A.click('settings'); A.click('xset', k); return A.text(); };
  return A;
}
(async () => {
  /* Health Connect reads that keep failing. */
  let A = open(st()); await A.say('hcRead', { ok: false, error: 'busy' });
  check('two days without a good read are said, with the day', /hasn.{1,5}t handed over steps and workouts since .*Dec 18/.test(A.toast()), A.st().hcGap);
  check('Settings says the last read failed', /Could not read steps and workouts last time/.test(A.set('hc')));
  let B = open(A.st()); B.toast(); await B.say('hcRead', { ok: false, error: 'busy' }); check('it is not said again at the next opening', !/handed over/.test(B.toast()));
  B = open(A.st()); await B.say('hcRead', { ok: true, days: [], failed: [] }); check('a good read clears it', !B.st().hcGap && !/last time/.test(B.set('hc')), B.st().hcGap);
  A = open(st({ hcGood: '2026-12-20' })); A.toast(); await A.say('hcRead', { ok: true, failed: ['steps'] });
  check('one missed read says nothing out loud, and Settings names what is missing', A.toast() === '' && /Could not read steps last time/.test(A.set('hc')));
  /* Sharing. */
  const share = { hcw: { on: true, ask: 2, done: { x: 1 }, days: {} } };
  A = open(st(share)); check('sharing that is no longer allowed says so', /nothing is being shared/.test(A.set('hc')));
  A.click('xhcall'); check('and a tap on the switch asks again, not "off"', A.calls.some(c => c.m === 'hcWriteAllAsk') && !/No longer writing/.test(A.toast()));
  A = open(st(share), { write: ['weight'] }); if (A.calls.some(c => c.m === 'hcRead')) await A.say('hcRead', { ok: true, failed: [] });
  await A.say('hcWriteAll', { ok: false, error: 'full' }); check('records Health Connect did not take are said', /did not take the newest records/.test(A.set('hc')));
  check('and it does not try forever on its own', A.calls.filter(c => c.m === 'hcWriteAll').length <= 1, A.calls.map(c => c.m));
  /* Microphone and files. */
  A = open(st()); A.tab('log'); A.toast(); A.click('xvoice'); await A.say('voiceListen', { ok: true, text: '' }); check('a microphone that heard nothing says so', /No words came through/.test(A.toast()));
  A.click('xvoice'); await A.say('voiceListen', { ok: true, text: 'How much water today?' }); check('a question said aloud is answered on the sheet', /value="How much water today"/.test(A.html()) && /Water/.test(A.text()) && !/Lumen heard/.test(A.text()));
  A.click('llshut'); A.click('xvoice'); await A.say('voiceListen', { ok: true, text: 'a coffee' }); check('what is said to log is still checked first', /Lumen heard/.test(A.text()));
  A.click('xvoice'); await A.say('voiceListen', { ok: false, cancelled: true }); check('backing out of it says nothing', A.toast() === '');
  for (const [page, act, m] of [['export', 'restore', 'openBackup'], ['export', 'backup', 'saveBackup'], ['export', 'exfolder', 'exportFolder'], ['ring', 'import', 'pickImport']]) {
    A = open(st()); A.set(page); A.toast(); A.click(act); const was = A.state; await A.say(m, { ok: false, error: 'The phone is out of space' }); check(m + ' that fails says why and changes no records', /out of space/.test(A.toast()) && JSON.stringify(JSON.parse(was).log) === JSON.stringify(A.st().log));
  }
  /* Older records: leave out one thing at a time and open every page. */
  const visit = s => { const A = open(s), out = []; const look = (k, f) => { try { f(); A.flush(); const t = A.text(); if (t.length < 60 || /undefined|NaN|\[object|Couldn.t open your records/.test(t)) out.push(k + ': ' + (/.{0,40}(undefined|NaN|\[object).{0,20}/.exec(t) || [t.slice(0, 80)])[0]); } catch (e) { out.push(k + ': ' + e.message); } };
    ['today', 'log', 'trends'].forEach(t => look(t, () => A.tab(t))); ['sleep', 'activity', 'heart', 'targets', 'longevity', 'patterns'].forEach(v => look(v, () => { A.tab('trends'); A.click('vtab', v); })); ['ring', 'hc', 'you', 'food', 'export'].forEach(k => look(k, () => A.set(k)));
    return out.concat(A.errors); };
  const wrong = []; let shapes = 0; const try1 = (name, f) => { const s = JSON.parse(seed); f(s); shapes++; const w = visit(s); if (w.length) wrong.push(name + ' > ' + w[0]); }, S = JSON.parse(seed);
  Object.keys(S).filter(k => k !== 'days').forEach(k => try1('no ' + k, s => { delete s[k]; }));
  new Set(Object.values(S.days).flatMap(d => Object.keys(d))).forEach(k => try1('days without ' + k, s => Object.values(s.days).forEach(d => { delete d[k]; })));
  const NEED = { id: 1, type: 1, at: 1, day: 1, name: 1, sets: 1, activity: 1, value: 1 }; // never saved without these
  new Set(S.log.flatMap(e => Object.keys(e).filter(k => !NEED[k]))).forEach(k => try1('entries without ' + k, s => s.log.forEach(e => { delete e[k]; })));
  check('records from an older Lumen open on every page (' + shapes + ' shapes)', shapes > 60 && !wrong.length, wrong.join('\n'));
  check('no promise was left broken', !rej.length, rej.join('\n'));
  console.log(n - bad + ' of ' + n + ' passed'); process.exit(bad ? 1 : 0);
})();
