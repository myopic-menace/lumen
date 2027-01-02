/* Backups that can't be lost by accident: the folder's copy survives a delete or a restore, automatic saving comes back
   after a restore, the encrypted backup opens also when the records can't, and a failed sealed copy is said. Made-up data. */
'use strict';
process.env.TZ = process.env.TZ || 'America/Denver';
const fs = require('fs'), path = require('path'), assert = require('assert'), app = require('./page.fixture.js'), LS = require('../assets/web/js/store.js');
let n = 0; const ok = (name, v, x) => { n++; if (!v) console.error(x === undefined ? '' : x); assert.ok(v, name); console.log('  ok ' + name); };
const NOW = new Date(2030, 2, 4, 20, 0).getTime();
const state = o => LS.migrate(Object.assign({ days: { '2030-03-03': { src: 'ring', total: 27000, hrv: 40 } }, log: [{ id: 'w1', type: 'water', ml: 200, at: '2030-03-03T09:00', day: '2030-03-03', mod: 1 }] }, o));
// A phone that answers: folder chosen, and what it was asked, in order.
function phone(s, o) {
  const P = { said: [], vault: false, reply: {} };
  const A = P.A = app(s, { native: true, clock: { now: NOW }, ring: o && o.ring, answer: (m, a) => {
    P.said.push(m); if (a.cb) P.reply[m] = a.cb;
    if (o && o.broken && m === 'getState') return A && A.state !== '{' ? undefined : { state: '{' };
    if (m === 'githubGet') return { net: true, owner: 'a', repo: 'b', branch: 'main', dir: '', hasToken: true, folder: 'Documents' };
    if (m === 'vaultStatus') return { set: P.vault };
    if (m === 'preserveState' || m === 'keepExport') return { ok: true };
    if (/^(exportFolder|vaultOpen|githubPush|ringSync)$/.test(m)) return { pending: true };
  } });
  P.toast = () => A.els.toast.textContent;
  P.exportPage = () => { A.tab('data'); A.click('xset', 'export'); return A.text(); };
  P.restore = async text => { P.exportPage(); A.click('restore'); P.said.length = 0; await A.cb(A.openCb, { ok: true, text }); };
  return P;
}
const file = s => JSON.stringify({ lumenBackup: 1, at: '2030-03-01', state: s });

(async () => {
  let P = phone(state());
  P.exportPage(); P.said.length = 0; P.A.click('wipe');
  ok('deleting the records first asks for a copy of what the folder holds', P.said.includes('keepExport') && P.A.st().log.length === 0, P.said);
  ok('and takes shared and half-imported files away too', P.said.includes('shareFileClear') && P.said.includes('clearImport'));

  P = phone(state());
  await P.restore(file(state({ exportAuto: true, ghAuto: true })));
  ok('so does restoring', P.said.includes('keepExport') && /restored/.test(P.toast()), P.toast());
  ok('automatic copies pause, and the page says how they come back', P.A.st().exportAuto === false && P.A.st().ghAuto === false && /paused since the restore/.test(P.exportPage()));
  P.A.click('exfolder'); await P.A.cb(P.reply.exportFolder, { ok: true, folder: 'Documents' });
  ok('saving once turns the folder back on, GitHub still waits', P.A.st().exportAuto === true && P.A.st().ghAuto === false && /is on again/.test(P.toast()) && !/paused since/.test(P.exportPage()), P.toast());
  P.A.click('ghpush'); await P.A.cb(P.reply.githubPush, { ok: true, repo: 'a/b' });
  ok('a push turns GitHub back on', P.A.st().ghAuto === true && !P.A.st().copiesPaused, P.A.st().copiesPaused);

  P = phone(state());
  await P.restore(file(state({ exportAuto: false })));
  P.exportPage(); P.A.click('exfolder'); await P.A.cb(P.reply.exportFolder, { ok: true, folder: 'Documents' });
  ok('a folder that was off before the backup stays off', P.A.st().exportAuto === false && !P.A.st().copiesPaused);
  await P.restore(file(state({ exportAuto: false, copiesPaused: { f: true, g: false } })));
  P.exportPage(); P.A.click('exauto');
  ok('the switch itself works while paused', P.A.st().exportAuto === true && !P.A.st().copiesPaused);

  P = phone(state(), { ring: { paired: true, lastSync: NOW - 60e3 } });
  await P.restore(file(state()));
  ok('the ring is read again right after, so the days since the backup come back', P.said.includes('ringSync'), P.said);
  P = phone(state(), { ring: { paired: false } }); await P.restore(file(state()));
  ok('no ring, no reading', !P.said.includes('ringSync'));

  P = phone(state());
  await P.restore('LUMENVAULT1\n{}\nAAAA\n');
  ok('an encrypted file under plain Restore says where it opens', /encrypted/.test(P.toast()) && P.A.st().log.length === 1, P.toast());

  P = phone(state({ vaultOn: true }));
  ok('encryption that did not come along to this phone is said', /doesn't have the passphrase/.test(P.exportPage()));
  P.vault = true; P.A.click('exfolder'); await P.A.cb(P.reply.exportFolder, { ok: true, folder: 'Documents', vaultError: 'No <space> left' });
  ok('a sealed copy that failed is said', /The last sealed copy failed: No <space> left/.test(P.exportPage()) && /No &lt;space&gt;/.test(P.A.html()));
  P.A.click('exfolder'); await P.A.cb(P.reply.exportFolder, { ok: true, folder: 'Documents', vault: true });
  ok('until one works', !/sealed copy failed/.test(P.exportPage()) && !('vaultError' in P.A.st()));

  P = phone(null, { broken: true }); P.A.state = '{';
  P.A.ctx.__lumenBoot('T'); P.A.flush();
  const shown = P.A.html();
  P.A.field('vb-open', 'correct horse'); P.A.click('recover-vault');
  await P.A.cb(P.reply.vaultOpen, { ok: true, ring: 'kept', food: 'none', at: '2030-03-01', text: JSON.stringify(state()) });
  ok('records that can\'t be read: the encrypted backup opens there too', /Couldn’t open your records/.test(shown) && /recover-vault/.test(shown) && P.said.includes('preserveState') && P.A.st().log.length === 1, P.toast());

  // Ids and names come from files: none of them is ever drawn as markup.
  const X = '"><b id=pwn>';
  P = phone(state({ glp: { on: true }, log: [{ id: 'g' + X, type: 'glp', dose: X, site: 'belly-left', at: '2030-03-03T09:00', day: '2030-03-03', mod: 1 }] }));
  P.A.tab('log'); P.A.click('fopen', 'glp');
  ok('an id from a file stays text', /pwn/.test(P.A.html()) && !/<b id=pwn>/.test(P.A.html()));
  const csp = /Content-Security-Policy" content="([^"]+)/.exec(fs.readFileSync(path.join(__dirname, '../assets/web/index.html'), 'utf8'))[1];
  ok('the page runs only its own scripts, sends no forms and holds no frames', ["script-src 'self'", "form-action 'none'", "base-uri 'none'", "frame-src 'none'", "object-src 'none'"].every(x => csp.split(/; */).includes(x)) && !/script-src[^;]*unsafe/.test(csp));
  console.log(n + ' backup safety checks passed');
})().catch(e => { console.error(e); process.exitCode = 1; });
