/* Log as one list: what is due on top, one line each, everything else in a sheet. Counts the taps too. Made-up data. Run: TZ=America/Denver node test/onelist.smoke.js */
'use strict';
const app = require('./page.fixture.js'), LS = global.LumenStore, SC = require('../assets/web/js/score.js');
let n = 0; const check = (name, ok, A) => { n++; if (!ok) { console.error('FAIL ' + name); if (A) console.error(A.errors, A.text().slice(0, 1500), JSON.stringify(A.st().log.slice(-4))); process.exit(1); } };
const DAY = '2026-03-18', ago = i => SC.addDays(DAY, -i), base = () => LS.migrate({ days: {}, imports: [], sample: false, units: 'us', profile: { setupAt: '2026-01-01T08:00', wake: '07:00', bed: '22:30' } });
const open = (S, h = 10, m = 0) => { const A = app(JSON.parse(JSON.stringify(S)), { clock: { now: new Date(2026, 2, 18, h, m).getTime() } }); A.tab('log'); let taps = 0; A.tap = (...a) => { taps++; A.click(...a); A.flush(); }; A.taps = () => { const t = taps; taps = 0; return t; }; return A; };
const live = (A, type) => A.st().log.filter(e => !e.del && (!type || e.type === type)), has = (A, act, id) => A.html().includes('data-act="' + act + '" data-id="' + id + '"'), sheet = A => /class="[^"]*ll-sheet/.test(A.html());
const words = A => (A.els.toast.innerHTML + A.els.toast.textContent).replace(/<[^>]+>/g, ' ');

// What is due, from what was logged before.
const S = base(); [['Alpha', 'morning'], ['Beta', 'morning'], ['Gamma', 'bedtime']].forEach(x => LS.saveItem(S, 'supplement', { name: x[0], dose: 1, unit: 'capsule', tod: x[1], daily: true }));
for (let i = 1; i < 15; i++) { LS.add(S, 'weight', { kg: 80 }, { at: ago(i) + 'T07:10' }); if (i % 2 === 0) { LS.add(S, 'cardio', { activity: 'Walk', min: 30 }, { at: ago(i) + 'T07:30' }); LS.add(S, 'metric', { name: 'Systolic BP', value: 120, unit: 'mmHg' }, { at: ago(i) + 'T08:00' }); LS.add(S, 'metric', { name: 'Diastolic BP', value: 78, unit: 'mmHg' }, { at: ago(i) + 'T08:00' }); } LS.add(S, 'sexual', { with: 'partner' }, { at: ago(i) + 'T22:00' }); }
let A = open(S);
check('morning doses, weight and blood pressure are due; the evening dose waits', has(A, 'lldo', 'supp:morning') && has(A, 'lldo', 'weight') && has(A, 'lldo', 'bp') && !has(A, 'lldo', 'supp:bedtime') && /class="ll-later"/.test(A.html()), A);
check('private things are never in what is due, the symbols or the quick taps', !/[Ss]exual/.test(A.html()), A); A.click('fopen', 'events'); check('nor among the first eight', !/Sexual/.test(A.html()) && A.html().split('class="ll-tile"').length === 9, A); A.click('llkinds'); check('only among the kinds', has(A, 'llkind', 'sex') && !/Sexual/.test(A.html().split('ll-tiles')[0]), A); A.back();
A.click('lllater'); check('later opens in place', has(A, 'lldo', 'supp:bedtime'), A);
A.taps(); A.tap('lldo', 'supp:morning'); check('one tap takes both morning doses', live(A, 'supplement').map(e => e.name).join() === 'Alpha,Beta' && A.taps() === 1 && !has(A, 'lldo', 'supp:morning'), A); A.undo(); check('and Undo puts them back on the list', !live(A, 'supplement').length && has(A, 'lldo', 'supp:morning'), A);
A.tap('lldo', 'weight'); check('weight opens with the last one in it', /id="ll-kg"[^>]*value="176.4"/.test(A.html()), A); A.field('ll-kg', '175.5'); A.tap('llweight'); check('weight is two taps from Log', A.taps() === 2 && Math.abs(live(A, 'weight').pop().kg - 79.605) < .01 && live(A, 'weight').pop().at === DAY + 'T10:00' && !has(A, 'lldo', 'weight') && !sheet(A), A);
A.tap('llkind', 'bp'); A.field('ll-sys', '121'); A.field('ll-dia', '77'); A.tap('llbp'); const bpTaps = A.taps(); A.click('lldone'); check('so is blood pressure, from its symbol', bpTaps === 2 && /Blood pressure 121\/77/.test(A.text()), A);
check('every symbol at the foot has a spoken name', Array.from(A.html().split('class="ll-foot"')[1].matchAll(/<button([^>]*)>/g)).slice(0, 5).every(m => /aria-label="[^"]+"/.test(m[1])), A);

A = open(S, 0, 20); check('after midnight a missed bedtime dose is due, not later', has(A, 'lldo', 'supp:bedtime') && !/class="ll-later"/.test(A.html()), A);

// Folding, and fixing one of several.
A = open(base()); [350, 250, 400].forEach((ml, i) => { A.click('lldrink', 'water|' + ml); A.flush(); A.clock.now += 6e5; }); A.click('ltoday'); A.click('lldone'); check('three waters are one line with their total', /Water ×3 33.8 fl oz/.test(A.text()), A);
const w = live(A, 'water'); A.taps(); A.tap('llmany', 'water|water'); A.tap('llfix', w[1].id); check('two taps open the one to fix', A.taps() === 2 && /id="ll-q"[^>]*value="8.5"/.test(A.html()), A);
A.field('ll-day', DAY); A.field('ll-at', '10:10'); A.field('ll-q', '8.5'); A.els.view.handlers.change({ target: { id: 'll-at' } }); A.flush(); check('an amount not touched is not rounded', live(A, 'water')[1].ml === 250 && live(A, 'water')[1].at.slice(0, 16) === w[1].at.slice(0, 16), A);
{ const was = A.html(); A.field('ll-day', DAY); A.field('ll-at', '10:10'); A.field('ll-q', '9'); A.els.view.handlers.change({ target: { id: 'll-q', value: '9' } }); A.flush(); check('typing a fix saves without drawing the page again, so the next tap lands', A.html() === was && Math.round(live(A, 'water')[1].ml) === 266, A); A.undo(); A.field('ll-q', '8.5'); A.field('ll-day', DAY); A.field('ll-at', '10:10'); }
A.click('llstep', 'll-q|1'); A.flush(); check('a step saves at once', Math.round(live(A, 'water')[1].ml) === 281, A); A.undo(); check('Undo goes back to how it was when opened', live(A, 'water')[1].ml === 250, A);
A.field('ll-day', DAY); A.field('ll-at', '10:10'); A.field('ll-q', '99999'); A.els.view.handlers.change({ target: { id: 'll-q' } }); A.flush(); check('a number that can’t be right is not saved, and it says so', live(A, 'water')[1].ml === 250 && /Check/.test(words(A)), A);
A.field('ll-q', '8.5'); A.field('ll-at', '23:00'); A.els.view.handlers.change({ target: { id: 'll-at' } }); A.flush(); check('nor a time still to come', live(A, 'water')[1].at === w[1].at && /hasn’t come yet/.test(words(A)), A);
A.back(); check('Back goes to the three, then to Log', has(A, 'llfix', w[0].id) && (A.back(), !sheet(A)), A);

// Times: chips, a past day, and a workout logged when it ended.
A = open(base()); A.click('llkind', 'drink'); A.click('llago', '30'); A.click('lldrink', 'caffeine|Coffee|95'); A.flush(); check('30 minutes ago', live(A)[0].at === DAY + 'T09:30' && live(A)[0].mg === 95, A);
A.click('llkind', 'move'); A.click('llact', 'Run'); A.field('ll-min', '45'); A.click('llmove'); A.flush(); check('a workout that just ended starts its length ago', live(A, 'cardio')[0].at === DAY + 'T09:15' && live(A, 'cardio')[0].min === 45 && live(A, 'cardio')[0].activity === 'Run', A);
A.click('llkind', 'move'); A.click('llact', 'Treadmill'); A.click('llpage', 'fmstart|Treadmill'); A.flush(); check('Start now starts the one picked', A.st().workout && A.st().workout.activity === 'Treadmill', A);
A = open(base()); A.click('llstepday', '-1'); A.click('fopen', 'events'); A.click('llkind', 'bath'); check('an earlier day asks for the time', /id="ll-day"[^>]*value="2026-03-17"/.test(A.html()) && /id="ll-at"/.test(A.html()) && !/data-act="llago"/.test(A.html()), A); A.field('ll-day', ago(1)); A.field('ll-at', '19:20'); A.click('llstool', '4'); A.flush(); check('and logs it there', live(A, 'stool')[0].at === ago(1) + 'T19:20', A);
A = open(base(), 0, 20); A.click('llkind', 'drink'); A.click('lldrink', 'water|350'); A.flush(); check('after midnight it still counts for the evening before', live(A)[0].day === ago(1), A);

// The rest of the sheets.
A = open(base()); A.click('fopen', 'events'); A.click('llkind', 'num'); check('blood pressure and weight lead the numbers, fitness results are not there', A.html().indexOf('data-id="bp"><b>') > 0 && !/Grip strength|Plank/.test(A.html()), A);
A.click('llnum', 'Fasting glucose|mg/dL'); A.field('ll-val', '92'); A.click('llnumsave', 'more'); A.flush(); check('Save and next goes back to the numbers', live(A)[0].value === 92 && live(A)[0].unit === 'mg/dL' && /id="ll-nq"/.test(A.html()), A);
A.back(); check('Back from there is the plus', /id="event-search"/.test(A.html()), A); A.click('llkind', 'size'); A.field('ll-size-waist', '34'); A.click('llsize'); A.flush(); check('a size saves and the list stays for the next', live(A, 'measure')[0].site === 'waist' && Math.abs(live(A, 'measure')[0].cm - 86.36) < .01 && has(A, 'llsite', 'hips'), A);
A.click('llshut'); check('the X closes it all', !sheet(A), A); A.click('llkind', 'symptom'); check('nothing to save until one is picked', /data-act="llsymgo" disabled/.test(A.html()), A); A.click('llsym', 'Headache'); A.click('llsev', '2'); A.click('llsymgo'); A.flush(); check('a symptom with how strong', live(A, 'symptom')[0].name === 'Headache' && live(A, 'symptom')[0].severity === 2, A);
A.click('llkind', 'num'); A.click('llnum', 'Mood today|/5'); check('a rating is one tap', /data-act="llrate" data-id="5"/.test(A.html()), A); A.click('llrate', '4'); A.flush(); check('and is kept out of its scale', live(A, 'metric').pop().value === 4 && live(A, 'metric').pop().unit === '/5', A);
A = open(S); A.click('llkind', 'supp'); const id = A.st().items.supplement[0].id + '|morning'; A.click('llsupp', id); A.flush(); check('a dose is one tap in the list', live(A, 'supplement').length === 1, A); A.click('llsupp', id); A.flush(); check('a second takes it off', !live(A, 'supplement').length && /removed/.test(words(A)), A); A.undo(); check('and Undo brings it back', live(A, 'supplement').length === 1, A);
S.items.supplement.length = 0; S.log = []; LS.add(S, 'dailyTag', { name: 'Sauna', status: 'no' }, { at: DAY + 'T08:00' }); A = open(S); A.click('lldone'); check('a tag that did not happen says so', /Sauna Didn’t happen/.test(A.text()), A);
check('no errors', !A.errors.length, A);
console.log(n + ' one-list checks passed');
