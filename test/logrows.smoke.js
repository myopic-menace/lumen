/* The Log and Daily timeline draw the folded rows, and every entry can still be reached. Made-up data. */
'use strict';
const app = require('./page.fixture.js'), LS = require('../assets/web/js/store.js'), QZ = require('../assets/web/js/quiz.js');
let n = 0; const check = (name, ok, A) => { n++; if (!ok) { console.error('FAIL ' + name); if (A) console.error(A.errors, A.text().slice(0, 1500)); process.exit(1); } };
const DAY = '2026-03-18', OLD = '2026-03-17', S = LS.migrate({ days: {}, imports: [], sample: false, units: 'us', profile: { setupAt: '2026-01-01T08:00', wake: '07:00', bed: '22:30' } });
for (const d of [OLD, DAY]) {
  QZ.saveMorning(S, { energy: 3, good: ['Sun', 'Tea'] }, d, d + 'T07:07');
  ['Alpha', 'Beta', 'Gamma'].forEach(name => LS.add(S, 'supplement', { name, dose: 1, unit: 'capsule' }, { at: d + 'T08:00' }));
}
const open = () => { const A = app(JSON.parse(JSON.stringify(S)), { clock: { now: new Date(2026, 2, 18, 10, 0).getTime() } }); A.tab('log'); return A; };
const html = A => A.els.view.innerHTML, count = (A, re) => (html(A).match(re) || []).length, live = A => A.st().log.filter(e => !e.del);
const of = (d, f) => S.log.find(e => e.day === d && f(e)), mood = d => of(d, e => e.type === 'mood').id, ids = S.log.filter(e => e.day === DAY && e.type === 'supplement').map(e => e.id);

let A = open(); check('what is logged is folded to its number', count(A, /class="ll-row/g) === 0 && /2 logged/.test(A.text()), A); A.click('lldone');
check('a day of five entries is two rows', count(A, /class="ll-row/g) === 2, A);
check('the group names what is in it', /3 supplements/.test(A.text()), A);
check('gratitude is part of the check-in, not a line of its own', count(A, /Sun/g) === 0 && count(A, /Check-in/g) === 1, A);
A.click('llfix', ids.join(' ')); const opened = ids.map(i => new RegExp('data-act="llfix" data-id="' + i + '"')); check('a tap opens it to each entry', /Alpha/.test(A.text()) && opened.every(r => r.test(html(A))), A);
A.click('lldel', ids[0]); check('one can be deleted alone, and the rest stay open', live(A).length === 9 && /2 supplements/.test(A.text()) && !opened[0].test(html(A)) && opened[1].test(html(A)) && opened[2].test(html(A)), A);
A.click('llfix', ids[1]); check('one opens to its own time', /id="ll-at"[^>]*value="08:00"/.test(html(A)), A); A.field('ll-day', DAY); A.field('ll-at', '08:30'); A.field('ll-q', '1'); A.els.view.handlers.change({ target: { id: 'll-at' } }); A.flush(); check('and moves alone', live(A).filter(e => e.at === DAY + 'T08:30').map(e => e.name).join() === 'Beta', A); A.back();
A.click('ledit', ids[1]); check('one can be edited alone', /id="logform"/.test(html(A)) && /Beta/.test(html(A)), A);
A = open(); A.click('lldone'); A.click('llfix', ids.join(' ')); A.back(); check('Back closes it', !/sheetwrap/.test(html(A)) && count(A, /class="ll-row/g) === 2, A);
A.click('lbulk'); check('moving entries still lists every one', count(A, /data-act="lbulkpick"/g) === 5, A);

A = open(); A.click('ledit', mood(DAY)); check('today\'s check-in opens with its gratitude', /good thing/i.test(html(A)) && /value="Sun"/.test(html(A)), A);
A = open(); A.tab('today'); A.click('au-time'); A.click('au-prev');
check('the Daily timeline folds the same way', /3 supplements/.test(A.text()) && /Good things: Sun · Tea/.test(A.text()) && count(A, /Alpha/g) === 1, A);
A.click('au-log'); check('an earlier day folds too', count(A, /class="ll-row/g) === 0 && /2 logged/.test(A.text()), A); A.click('lldone'); check('and opens the same way', count(A, /class="ll-row/g) === 2 && /3 supplements/.test(A.text()), A);
const save = good => { const B = open(); B.tab('today'); B.click('au-time'); B.click('au-prev'); B.click('au-log'); B.click('ledit', mood(OLD));
  check('an earlier check-in is edited with its gratitude', /id="lf-good"/.test(B.html()) && /Tea/.test(B.html()), B);
  B.field('lf-good', good); B.field('lf-energy', '3'); B.field('lf-day', OLD); B.field('lf-at', '07:20'); B.click('lsave'); return B; };
const note = B => live(B).find(e => e.day === OLD && e.type === 'note');
A = save('1. Sun\n2. Rain'); check('its gratitude saves and moves with it', /Rain/.test(note(A).text) && note(A).at === OLD + 'T07:20' && live(A).find(e => e.id === mood(OLD)).at === OLD + 'T07:20', A);
A = save(' '); check('emptied gratitude is removed', !note(A) && live(A).some(e => e.id === mood(OLD)), A);
check('no errors', !A.errors.length, A);
console.log('logrows.smoke.js: ' + n + ' checks passed');
