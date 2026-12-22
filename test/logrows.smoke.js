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

let A = open();
check('a day of five entries is two rows', count(A, /class="tl-row/g) === 2 && /2 entries/.test(A.text()), A);
check('the group names what is in it', /3 supplements/.test(A.text()) && /Alpha, Beta, Gamma/.test(A.text()), A);
check('gratitude is part of the check-in', /Good things: Sun · Tea/.test(A.text()) && count(A, /Sun/g) === 1, A);
A.click('lgroup', ids.join(' ')); check('a tap opens it to each entry', count(A, /data-act="ledit"/g) === 4 && /aria-expanded="true"/.test(html(A)), A);
A.click('ldelu', ids[0]); check('one can be deleted alone, and the rest stay open', live(A).length === 9 && /2 supplements/.test(A.text()) && count(A, /data-act="ledit"/g) === 3, A);
A.click('ledit', ids[1]); check('one can be edited alone', /id="logform"/.test(html(A)) && /Beta/.test(html(A)), A);
A = open(); A.click('lgroup', ids.join(' ')); A.click('lgroup', ids.join(' ')); check('a second tap closes it', count(A, /data-act="ledit"/g) === 1, A);
A.click('lbulk'); check('moving entries still lists every one', count(A, /data-act="lbulkpick"/g) === 5, A);

A = open(); A.click('ledit', mood(DAY)); check('today\'s check-in opens with its gratitude', /good thing/i.test(html(A)) && /value="Sun"/.test(html(A)), A);
A = open(); A.tab('today'); A.click('au-time'); A.click('au-prev');
check('the Daily timeline folds the same way', /3 supplements/.test(A.text()) && /Good things: Sun · Tea/.test(A.text()) && count(A, /Alpha/g) === 1, A);
A.click('au-log'); check('an earlier day folds too', /2 entries/.test(A.text()) && /3 supplements/.test(A.text()), A);
const save = good => { const B = open(); B.tab('today'); B.click('au-time'); B.click('au-prev'); B.click('au-log'); B.click('ledit', mood(OLD));
  check('an earlier check-in is edited with its gratitude', /id="lf-good"/.test(B.html()) && /Tea/.test(B.html()), B);
  B.field('lf-good', good); B.field('lf-energy', '3'); B.field('lf-day', OLD); B.field('lf-at', '07:20'); B.click('lsave'); return B; };
const note = B => live(B).find(e => e.day === OLD && e.type === 'note');
A = save('1. Sun\n2. Rain'); check('its gratitude saves and moves with it', /Rain/.test(note(A).text) && note(A).at === OLD + 'T07:20' && live(A).find(e => e.id === mood(OLD)).at === OLD + 'T07:20', A);
A = save(' '); check('emptied gratitude is removed', !note(A) && live(A).some(e => e.id === mood(OLD)), A);
check('no errors', !A.errors.length, A);
console.log('logrows.smoke.js: ' + n + ' checks passed');
