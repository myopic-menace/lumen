// What stops working while Lumen is closed is said once, with the way to fix it, and nothing is said when all is well.
// Run: TZ=America/Denver node test/stopped.smoke.js
'use strict';
const app = require('./page.fixture.js'), fs = require('fs'), path = require('path'), vm = require('vm');
let n = 0, bad = 0; const check = (name, ok, more) => { n++; console.log((ok ? '  ok ' : 'FAIL ') + name); if (!ok) { bad++; if (more !== undefined) console.log(String(more).slice(0, 900)); } };
const NOW = new Date(2026, 11, 21, 8, 15).getTime();
const seed = (() => { const A = app(null, { clock: { now: NOW } }); A.ctx.window = A.ctx; return vm.runInContext(fs.readFileSync(path.join(__dirname, 'look.seed.js'), 'utf8'), A.ctx); })();
const FINE = { reminders: 3, notes: true, remindersMuted: false, restricted: false };
function open(st, more, o = {}) {
  const calls = [], A = app(Object.assign(JSON.parse(seed), { exportError: '', ghError: '', exportAuto: false, ghAuto: false }, more), { native: true, clock: { now: o.now || NOW }, ring: { paired: true, battery: 70, lastSync: NOW - 6e5 }, answer: (m, a) => {
    calls.push([m, a]);
    if (m === 'bgStatus') return Object.assign({}, FINE, st);
    if (m === 'githubGet') return { net: true, hasToken: true, owner: 'a', repo: 'b', branch: 'main', dir: 'lumen', folder: o.folder === undefined ? 'Backups' : o.folder };
    if (a && a.cb !== undefined) return { pending: true };
  } });
  A.ctx.fetch = () => Promise.reject(new Error('no file')); A.flush(); A.calls = calls;
  A.note = () => { const m = A.html().match(/<div class="rnote warn ringnote".*?<\/div><\/div>/); return m ? m[0].replace(/<[^>]+>/g, ' ') : ''; };
  return A;
}
const asked = (A, m) => A.calls.filter(c => c[0] === m).map(c => c[1]);
let A = open({}); check('all well: Today says nothing', A.note() === '', A.note());
A = open({ notes: false }); check('notifications off with reminders set is said on Today', /Notifications are off, so reminders can't show/.test(A.note().replace(/&#39;/g, "'")), A.html().slice(0, 400));
A.click('stopnotes'); check('and its button opens the phone\'s own switch', asked(A, 'notifyOpen').length === 1 && asked(A, 'notifyOpen')[0].kind === '');
A.click('stopleave', 'notes'); check('Leave it puts it away', A.note() === '');
const later = JSON.parse(A.state); check('and it stays away at the next opening', open({ notes: false }, { stopSeen: later.stopSeen }).note() === '');
check('but is asked again after a month', /Notifications are off/.test(open({ notes: false }, { stopSeen: later.stopSeen }, { now: NOW + 32 * 864e5 }).note()));
A.click('settings'); A.click('xset', 'alerts'); check('the Reminders page keeps saying it', /Notifications are off/.test(A.text()), A.text());
check('no reminders and no nudges: notifications off is nobody\'s business', open({ notes: false, reminders: 0 }, { bg: {} }).note() === '');
A = open({ remindersMuted: true }); A.click('stopmuted'); check('muted reminders lead to that one switch', /Reminders are off/.test(A.note()) && asked(A, 'notifyOpen')[0].kind === 'reminders');
A = open({ restricted: true }); A.click('stopheld'); check('a phone that holds Lumen back is said', /holds Lumen back/.test(A.note()) && asked(A, 'openAppInfo').length === 1);
const fail = { exportAuto: true, exportError: 'The folder is gone', backedUp: '2026-12-17' };
A = open({}, fail); check('copies that stopped days ago are said, with the day', /No copy saved to Backups since .*Dec 17/.test(A.note()), A.note());
A.click('stopcopy'); check('and its button opens the page that fixes it', /The folder is gone/.test(A.text()), A.text());
check('one missed day is not worth a word', open({}, Object.assign({}, fail, { backedUp: '2026-12-20' })).note() === '');
check('a folder Lumen can no longer reach is said', /no folder to save copies/.test(open({}, { exportAuto: true, backedUp: '2026-12-17' }, { folder: '' }).note()));
check('GitHub that stopped is said', /No copy on GitHub since .*Dec 16/.test(open({}, { ghAuto: true, ghError: 'GitHub push failed', ghLast: '2026-12-16' }).note()));
check('and so is an encrypted copy that keeps failing', /No encrypted copy saved since .*Dec 17/.test(open({}, { vaultOn: true, vaultError: 'x', vaultBad: '2026-12-17' }).note()));
A = open({ notes: false }, fail); check('two things wrong: one at a time', (A.html().match(/ringnote/g) || []).length === 1);
console.log(n - bad + ' of ' + n + ' passed'); process.exit(bad ? 1 : 0);
