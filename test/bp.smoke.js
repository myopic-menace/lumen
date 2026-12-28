/* Logging, editing and deleting blood pressure on the pages. Made-up numbers. Run: TZ=America/Denver node test/bp.smoke.js */
'use strict';
const app = require('./page.fixture.js'), LS = global.LumenStore, BP = require('../assets/web/js/bp.js');
let n = 0; const check = (name, ok, A) => { n++; if (!ok) { console.error('FAIL ' + name); if (A) console.error(A.errors, A.text().slice(0, 1500), JSON.stringify(A.st().log)); process.exit(1); } };
const DAY = '2026-03-18', NOW = new Date(2026, 2, 18, 10, 0).getTime(), base = () => LS.migrate({ days: {}, imports: [], sample: false, units: 'us', profile: { setupAt: '2026-01-01T08:00' } });
const open = S => { const A = app(JSON.parse(JSON.stringify(S)), { clock: { now: NOW } }); A.tab('log'); return A; }, live = A => A.st().log.filter(e => !e.del), read = A => BP.pairs(A.st().log).map(BP.text);
const type = (A, s, d, o = {}) => { A.field('lf-sys', s); A.field('lf-dia', d); A.field('lf-method', o.m || ''); A.field('lf-day', o.day || DAY); A.field('lf-at', o.at || '08:15'); };
const metric = (S, name, value, hm) => LS.add(S, 'metric', { name, value, unit: 'mmHg' }, { at: DAY + 'T' + hm });

let A = open(base()); check('someone who never logs it gets no symbol for it on Log', !/data-id="bp"/.test(A.html()), A);
A.click('fopen', 'events'); check('it is one of the kinds behind the plus', /data-act="llkind" data-id="bp"/.test(A.html()), A);
A.click('llkind', 'bp'); check('its sheet asks for both numbers', /id="ll-sys"/.test(A.html()) && /id="ll-dia"/.test(A.html()), A);
const two = (s, d) => { A.field('ll-sys', s); A.field('ll-dia', d); };
two('121', ''); A.click('llbp'); check('one number alone is not saved from the sheet', !live(A).length && /id="ll-sys"/.test(A.html()), A);
two('121', '79'); A.click('llbp'); check('the sheet saves both together, now', read(A).join() === '121 over 79' && live(A).every(e => e.at === DAY + 'T10:00') && !/id="ll-sys"/.test(A.html()), A); A.undo(); check('and takes both back', !live(A).length, A);
A.click('llkind', 'bp'); two('118/76', ''); A.click('llbp'); check('both typed in one box of the sheet', read(A).join() === '118 over 76', A);
A.click('llfix', live(A)[0].id); two('119', '77'); A.field('ll-day', DAY); A.field('ll-at', '09:00'); A.els.view.handlers.change({ target: { id: 'll-sys' } }); A.flush(); check('a fix saves by itself and moves both', read(A).join() === '119 over 77' && live(A).every(e => e.at === DAY + 'T09:00'), A);
A.undo(); check('and Undo puts both back', read(A).join() === '118 over 76' && live(A).every(e => e.at === DAY + 'T10:00'), A);
A.click('lldel', live(A)[0].id); check('delete there takes both', !live(A).length, A);
A.click('ladd', 'bp'); check('one form with both numbers', /id="lf-sys"/.test(A.html()) && /id="lf-dia"/.test(A.html()) && !/id="lf-unit"/.test(A.html()), A);
type(A, '121', ''); A.click('lsave'); check('one number is not saved as a reading', live(A).length === 0 && /id="lf-sys"/.test(A.html()), A);
type(A, '121', '79'); A.click('lsave'); check('both are saved together', read(A).join() === '121 over 79' && live(A).every(e => e.at === DAY + 'T08:15'), A);
A.click('lldone'); check('one row, and it is on Log from now on', (A.html().match(/class="ll-row/g) || []).length === 1 && /Blood pressure 121\/79/.test(A.text()) && /data-act="llkind" data-id="bp"/.test(A.html()), A);
A.undo(); check('undo takes both back', live(A).length === 0, A);
A.click('ladd', 'bp'); type(A, '118/76', ''); A.click('lsave'); check('both numbers typed in one box', read(A).join() === '118 over 76', A);
A.click('ladd', 'bp'); check('the last reading is shown', /Last time: 118 over 76/.test(A.text()), A); A.click('lcancel');

const S = base(), s1 = metric(S, 'Blood pressure systolic', 130, '08:00'), d1 = metric(S, 'Blood pressure diastolic', 85, '08:02'), s2 = metric(S, 'Systolic BP', 125, '20:00');
A = open(S); A.click('lldone'); check('older numbers pair up on one row, a lone one stays itself', /Blood pressure 130\/85/.test(A.text()) && /Systolic BP 125 mmHg/.test(A.text()), A);
A.click('ledit', d1.id); check('either half opens the reading', /value="130"/.test(A.html()) && /value="85"/.test(A.html()), A);
type(A, '131', '85', { at: '07:50' }); A.click('lsave'); check('an edit changes and moves both', read(A).join() === '131 over 85' && live(A).filter(e => e.at === DAY + 'T07:50').length === 2 && live(A).length === 3, A);
A.click('ledit', s2.id); type(A, '125', '81', { at: '20:00' }); A.click('lsave'); check('a lone number can be completed', read(A).join() === '131 over 85,125 over 81', A);
A.click('lldel', s1.id); check('delete takes both', read(A).join() === '125 over 81' && live(A).length === 2, A); A.undo(); check('and undo brings both back', read(A).length === 2, A);
A.click('ledit', s1.id); A.click('ldel', s1.id); check('delete on the form takes both', live(A).length === 2, A);
A.click('lbulk'); A.click('lbulkpick', s2.id); check('moving to another day picks both', /2 entries move/.test(A.text()), A); A.field('lb-day', '2026-03-17'); A.click('lbulkgo'); check('and moves both', live(A).every(e => e.day === '2026-03-17') && read(A).join() === '125 over 81', A);

A = open(base()); A.click('ladd', 'metric'); check('the list of measurements has it as one', /<option value="bp">/.test(A.html()) && !/Systolic BP/.test(A.html()), A);
A.field('lf-name', 'Blood pressure'); A.field('lf-value', '122/81'); A.field('lf-day', DAY); A.field('lf-at', '08:00'); A.click('lsave'); check('typed as a health number it opens the right form', /value="122"/.test(A.html()) && /value="81"/.test(A.html()) && live(A).length === 0, A);
A = open(base()); A.click('xhearlog', 'bp 122/81 at 7am'); check('typed words log it in one tap', read(A).join() === '122 over 81' && live(A)[0].at === DAY + 'T07:00' && /Blood pressure 122 over 81 logged at 7:00 AM/.test(A.els.toast.innerHTML + A.els.toast.textContent), A);
A.undo(); check('undo after typed words', live(A).length === 0, A);
A.click('xhear', 'bp 118'); A.click('lvopen', '0'); check('one number said opens the form for the other', /value="118"/.test(A.html()) && /id="lf-dia"/.test(A.html()), A);
A = open(S); A.tab('today'); A.click('au-time'); check('the timeline shows one reading', /130 over 85/.test(A.text()), A);
console.log(n + ' blood pressure page checks passed');
