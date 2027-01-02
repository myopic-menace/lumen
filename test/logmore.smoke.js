/* The check-in sheet, Lifting, the treadmill, one Undo a change, and the day in a message. Made-up data. Run: TZ=America/Denver node test/logmore.smoke.js */
'use strict';
const app = require('./page.fixture.js'), LS = global.LumenStore, SC = require('../assets/web/js/score.js');
let n = 0; const check = (name, ok, A) => { n++; if (!ok) { console.error('FAIL ' + name); if (A) console.error(A.errors, A.text().slice(0, 1200), JSON.stringify(A.st().log.slice(-3))); process.exit(1); } };
const DAY = '2026-03-18', ago = i => SC.addDays(DAY, -i), base = () => LS.migrate({ days: {}, imports: [], sample: false, units: 'us', profile: { setupAt: '2026-01-01T08:00', wake: '07:00', bed: '22:30' } });
const open = (S, h = 13) => { const A = app(JSON.parse(JSON.stringify(S)), { clock: { now: new Date(2026, 2, 18, h, 0).getTime() } }); A.tab('log'); return A; };
const live = (A, type) => A.st().log.filter(e => !e.del && (!type || e.type === type)), words = A => (A.els.toast.innerHTML + A.els.toast.textContent).replace(/<[^>]+>/g, ' ');
const slide = (A, k, v, on) => { const t = { id: 'ci-' + k, value: String(v), classList: { contains: () => !!on, remove: () => {} } }; const H = A.els.view.handlers; on ? H.pointerup({ target: t }) : (H.input({ target: t }), H.change({ target: t })); A.flush(); };
const change = (A, id, v) => { A.field(id, v); A.els.view.handlers.change({ target: { id, value: v } }); A.flush(); };

// A time that can't be read says so and saves nothing.
{ const B = open(base()); B.click('llstepday', '-1'); B.click('llkind', 'checkin'); B.field('ll-day', ago(1)); B.field('ll-at', 'abc'); slide(B, 'energy', 3); check('an unreadable time says so', !live(B).length && /Check the time/.test(words(B)), B); }
// Check-in: every answer is saved as it is given, in one entry.
let A = open(base()); A.click('fopen', 'events'); A.click('llkind', 'checkin');
check('nothing is saved before an answer', /ci-energy/.test(A.html()) && !live(A).length, A);
slide(A, 'energy', 3, true); check('a finger on the middle of an unset slider counts', live(A, 'mood').length === 1 && live(A, 'mood')[0].energy === 3 && /Check-in logged/.test(words(A)), A);
slide(A, 'stress', 2); check('the next answer joins the same entry', live(A, 'mood').length === 1 && live(A, 'mood')[0].stress === 2 && live(A, 'mood')[0].energy === 3, A);
A.undo(); check('Undo takes back only the last answer', live(A, 'mood').length === 1 && live(A, 'mood')[0].stress === undefined && live(A, 'mood')[0].energy === 3 && /Not set/.test(A.html()), A);
A.click('feelmood', '4'); check('a mood saves too', live(A, 'mood')[0].score === 4 && /ll-sheet/.test(A.html()), A);
A.click('llago', '30'); check('a new time moves it', live(A, 'mood')[0].at === DAY + 'T12:30', A);
A.click('llcimore'); check('the whole page goes on with it', /data-act="fcisave"/.test(A.html()) && /Steady/.test(A.html()), A);
A.click('fcisore', '2'); A.click('fcisave'); check('and saves the same entry', live(A, 'mood').length === 1 && live(A, 'mood')[0].sore === 2 && live(A, 'mood')[0].energy === 3 && live(A, 'mood')[0].at === DAY + 'T12:30', A);
A = open(base()); A.click('fopen', 'events'); A.click('llkind', 'checkin'); slide(A, 'energy', 4); A.click('feelclear', 'energy'); check('clearing the only answer removes the entry', !live(A).length, A); A.undo(); check('and Undo brings it back', live(A, 'mood')[0].energy === 4, A);
A.click('llshut'); A.click('fopen', 'events'); A.click('llkind', 'checkin'); check('a new check-in starts empty', (A.html().match(/Not set/g) || []).length >= 2, A); slide(A, 'stress', 5); check('and is its own entry', live(A, 'mood').length === 2, A);

// What is usual is on the list.
let S = base(); for (let i = 1; i < 12; i++) LS.add(S, 'mood', { energy: 3 }, { at: ago(i) + 'T12:00' }); [7, 14, 21].forEach(i => LS.add(S, 'measure', { site: 'waist', cm: 90 }, { at: ago(i) + 'T08:00' }));
A = open(S); check('a usual check-in and a weekly size are due', /data-act="lldo" data-id="checkin"/.test(A.html()) && /data-act="lldo" data-id="size"/.test(A.html()), A);
A.click('lldo', 'size'); check('the size opens ready to save', /id="ll-size-waist"/.test(A.html()), A);

// Lifting opens lifting, and Back leaves it.
A = open(base()); A.click('fopen', 'events'); A.click('llkind', 'lift'); check('no treadmill on Lifting', /data-act="fsprog"/.test(A.html()) && !/Treadmill|Movement/.test(A.html()), A);
A.back(); check('Back goes to Log', /ll-foot/.test(A.html()), A); A.click('fopen', 'events'); A.click('llkind', 'lift'); A.click('fback'); check('so does the arrow', /ll-foot/.test(A.html()), A);
A.click('fopen', 'move'); A.click('fstr'); A.click('fback'); check('from Movement it still goes back to Movement', /data-act="fmstart"/.test(A.html()), A);
A = open(base()); A.click('llstepday', '-1'); A.click('fopen', 'events'); A.click('llkind', 'lift'); check('on an earlier day it opens the form', /id="logform"/.test(A.html()) && /id="lf-day"[^>]*value="2026-03-17"/.test(A.html()), A);

// The treadmill, for someone who uses it.
S = base(); A = open(S); A.click('fopen', 'events'); check('not offered before it was ever used', !/data-act="llstart"/.test(A.html()), A);
LS.add(S, 'cardio', { activity: 'Treadmill', min: 25 }, { at: ago(2) + 'T18:00' }); A = open(S); A.click('fopen', 'events'); A.click('llstart', 'Treadmill'); check('one tap starts it with its goal', A.st().workout.activity === 'Treadmill' && A.st().workout.goalMin === 25, A);
A = open(S); A.click('llkind', 'move'); A.click('llact', 'Walk'); A.field('ll-min', '30'); A.click('llstart'); check('a walk starts without one', A.st().workout.activity === 'Walk' && !A.st().workout.goalMin, A);

// Undo, one change at a time.
S = base(); LS.add(S, 'caffeine', { name: 'Coffee', mg: 95 }, { at: DAY + 'T07:30' }); A = open(S); const id = live(A)[0].id, now = () => live(A)[0];
A.click('llfix', id); const keep = (mg, t) => { A.field('ll-day', DAY); A.field('ll-at', t); A.field('ll-q', mg); };
keep('95', '07:30'); A.click('llstep', 'll-q|5'); keep('100', '07:30'); A.click('llstep', 'll-q|5'); A.field('ll-day', DAY); A.field('ll-q', '105'); change(A, 'll-at', '06:10');
check('both changes are saved', now().mg === 105 && now().at.slice(11, 16) === '06:10', A);
A.undo(); check('the first Undo takes back the time', now().mg === 105 && now().at.slice(11, 16) === '07:30' && /Undo one more/.test(words(A)), A);
A.undo(); check('the next one the amount, both taps of it', now().mg === 95 && now().at.slice(11, 16) === '07:30', A);

// A message names the day when it isn't today.
S = base(); const f = LS.saveItem(S, 'food', { name: 'Soup', kcal: 200 }); LS.saveItem(S, 'supplement', { name: 'Alpha', dose: 1, unit: 'capsule', tod: 'morning', daily: true });
A = open(S); A.click('llstepday', '-1'); A.click('llkind', 'food'); A.field('ll-day', ago(1)); A.field('ll-at', '12:15'); A.click('llfood', f.id); check('a food names its day', live(A, 'food')[0].day === ago(1) && /Soup logged for Mar 17, 12:15 PM/.test(words(A)), A);
A = open(S); A.click('llkind', 'food'); A.click('llfood', f.id); check('today needs no day', /Soup logged at 1:00 PM/.test(words(A)), A);

// Health: weight opens where there is a chart.
S = base(); for (let i = 3; i < 60; i += 9) LS.add(S, 'weight', { kg: 80 + i / 30 }, { at: ago(i) + 'T07:00' });
A = open(S); A.tab('trends'); A.click('vtopic', 'body'); check('weight starts at 30 days and says so', /Weight · 30 days/.test(A.text()) && !/data-range="7"/.test(A.html()) && /hl-chart/.test(A.html()) && /Mar 15/.test(A.text()), A);
A.range('90'); check('90 days still works', /data-range="90" aria-pressed="true"/.test(A.html()), A); A.range('30'); A.click('vopen', 'body:weight'); check('so does its chart', /data-id="30" class="on" aria-pressed="true"/.test(A.html()), A);
check('no errors', !A.errors.length, A);
console.log(n + ' checks passed: logmore');
