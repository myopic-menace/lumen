/* Ordinary things to log that used to go wrong (0.148): muscle work outside the gym, planks, a one-off medicine, and a line on
   Log that can wait. Made-up data. Run: TZ=America/Denver node test/everyday.smoke.js */
'use strict';
const app = require('./page.fixture.js'), LS = global.LumenStore, SC = require('../assets/web/js/score.js'), MU = require('../assets/web/js/muscle.js');
let n = 0; const check = (name, ok, A) => { n++; if (!ok) { console.error('FAIL ' + name); if (A) console.error(A.errors, A.text().slice(0, 1500), JSON.stringify(A.st().log.slice(-3))); process.exit(1); } };
const DAY = '2026-03-18', ago = i => SC.addDays(DAY, -i), base = () => LS.migrate({ days: {}, imports: [], sample: false, units: 'us', profile: { setupAt: '2026-01-01T08:00', wake: '07:00', bed: '22:30' } });
const open = (S, h = 20, m = 0) => { const A = app(JSON.parse(JSON.stringify(S)), { clock: { now: new Date(2026, 2, 18, h, m).getTime() } }); A.tab('log'); return A; };
const live = (A, type) => A.st().log.filter(e => !e.del && (!type || e.type === type));
const search = (A, q) => { A.click('fopen', 'events'); A.els['event-options'] = Object.assign({}, A.els.toast, { innerHTML: '' }); A.els.view.handlers.input({ target: { id: 'event-search', value: q } }); return A.els['event-options'].innerHTML; };
const typed = (q, act = 'xhearlog', S = base()) => { const A = open(S), h = search(A, q); check('"' + q + '" has a row to log', h.includes('data-act="' + act + '"'), A); A.click(act, q); A.flush(); return A; };

// Muscle work that isn't a gym session.
[['yard work 1 hour', 'Yard work', 60, 1], ['shoveled snow for 40 minutes', 'Shoveling', 40, 2], ['gardening 45 min', 'Gardening', 45, 1], ['lifted weights 45 min', 'Strength training', 45, 2], ['rock climbing 90 min', 'Climbing', 90, 2], ['helped a friend move 3 hours', 'Moving heavy things', 180, 2], ['yoga 30', 'Yoga', 30, 1], ['yard work from 2 to 3:30', 'Yard work', 90, 1]].forEach(x => {
  const A = typed(x[0]), e = live(A)[0]; check(x[0] + ' is saved as exercise', live(A).length === 1 && e.type === 'workout' && e.name === x[1] && e.min === x[2] && e.muscle === undefined, A); check(x[0] + ' works the muscles ' + x[3], MU.level(e) === x[3], A); });
let A = typed('yard work 1 hour'); check('said with no time, it started its length ago', live(A)[0].at === DAY + 'T19:00', A);
A = typed('yard work from 2 to 3:30'); check('from 2 to 3:30 starts at 2', live(A)[0].at === DAY + 'T14:00', A);
// What a level means: his own choice first, then the name.
[[{ type: 'cardio', activity: 'Walk' }, 0], [{ type: 'cardio', activity: 'Walk', muscle: 2 }, 2], [{ type: 'workout', name: 'Climbing', muscle: 0 }, 0], [{ type: 'strength', exercise: 'Push-up' }, 2], [{ type: 'cardio', activity: 'StairMaster' }, 1], [{ type: 'cardio', activity: 'Stair climber' }, 1], [{ type: 'cardio', activity: 'Row' }, 1], [{ type: 'workout', name: 'Pilates' }, 1], [{ type: 'workout', name: 'Stretching' }, 0], [{ type: 'cardio', activity: 'Rucking' }, 2], [{ type: 'food', name: 'Strength shake' }, 0], [{ type: 'cardio', activity: 'Run' }, 0], [null, 0]].forEach(x => check('level ' + JSON.stringify(x[0]), MU.level(x[0]) === x[1]));
{ const S = base(), e = LS.add(S, 'cardio', { activity: 'Hike', min: 60, muscle: 2 }, { at: DAY + 'T10:00' }); check('a level he set is kept', e.muscle === 2 && LS.migrate(JSON.parse(JSON.stringify(S))).log[0].muscle === 2); }

// With no length said, the exercise sheet asks, and what he typed once is there to tap the next time.
A = open(base()); search(A, 'mowed the lawn'); A.click('xhear', 'mowed the lawn'); check('the sheet opens on it', /ll-sheet/.test(A.html()) && /class="chip on" data-act="llact" data-id="Mowing"/.test(A.html()) && !/Lumen heard/.test(A.text()), A);
A.field('ll-min', '35'); A.click('llmove'); A.flush(); check('and saves it', live(A)[0].type === 'workout' && live(A)[0].name === 'Mowing' && live(A)[0].min === 35, A);
A.click('llkind', 'move'); check('it is in the sheet from then on, at the same minutes', /class="chip on" data-act="llact" data-id="Mowing"/.test(A.html()) && /id="ll-min"[^>]*value="35"/.test(A.html()), A); A.click('llshut'); A.click('lldone'); A.click('llfix', live(A)[0].id); check('a tap on it changes the minutes', /id="ll-q"[^>]*value="35"/.test(A.html()), A);
A = open(base()); search(A, 'mowed the lawn at 2pm'); A.click('xhear', 'mowed the lawn at 2pm'); A.field('ll-min', '30'); A.field('ll-day', DAY); A.field('ll-at', '14:00'); A.click('llmove'); A.flush(); check('the time said is kept', live(A)[0].at === DAY + 'T14:00', A);

// Something that took a while is never offered as a meal.
A = open(base()); let h = search(A, 'built a fence 2 hours'); check('no meal sizes', !/xguess"/.test(h) && /xguessmove/.test(h) && /Built a fence/.test(h), A); A.click('xguessmove', 'built a fence 2 hours'); A.flush(); check('it goes in as exercise', live(A)[0].name === 'Built a fence' && live(A)[0].min === 120 && live(A)[0].type === 'workout' && live(A)[0].at === DAY + 'T18:00', A);
['watched tv 2 hours', 'drove 2 hours', 'reading 30 min'].forEach(q => { const A = open(base()), h = search(A, q); check(q + ' offers neither', !/xguess/.test(h) && /No matching/.test(h), A); });
// A nap said with its length is the Nap tag at that length, started that long ago or at the time said.
A = open(base()); search(A, 'nap 20 min'); A.click('xhearlog', 'nap 20 min'); A.flush(); check('a nap keeps its minutes', live(A).length === 1 && live(A)[0].type === 'dailyTag' && live(A)[0].name === 'Nap' && live(A)[0].timed && live(A)[0].min === 20 && live(A)[0].at < DAY + 'T20:00', A);
A = open(base()); search(A, 'took a nap at 2 for 45 minutes'); A.click('xhearlog', 'took a nap at 2 for 45 minutes'); A.flush(); check('and the time said', live(A)[0].min === 45 && live(A)[0].at === DAY + 'T14:00', A);
check('a food it doesn’t know still asks how big', /xguess"/.test(search(open(base()), 'zorbleflarg casserole')) || /xhear/.test(search(open(base()), 'zorbleflarg casserole')));

// Sets without a bar.
A = typed('50 squats'); check('50 squats are bodyweight', live(A)[0].exercise === 'Bodyweight squat' && live(A)[0].sets[0].reps === 50 && live(A)[0].mode === 'bodyweight', A);
A = typed('planks 3x45 seconds'); check('a plank keeps its seconds', live(A)[0].exercise === 'Plank' && live(A)[0].sets.length === 3 && live(A)[0].sets[0].secs === 45, A);
A.click('lldone'); check('and says them', /3 × 45 sec/.test(A.text()), A);
A = typed('plank 1:30'); check('1:30 is a length here', live(A)[0].sets[0].secs === 90, A); A.click('ledit', live(A)[0].id); check('its page asks for seconds', /Seconds/.test(A.text()) && /id="lf-r0"[^>]*value="90"/.test(A.html()), A);

// A medicine that isn't on his list.
[['ibuprofen 400', 400, 'mg'], ['2 advil', 2, 'tablet'], ['took 2 tylenol at 3pm', 2, 'tablet']].forEach(x => { const A = typed(x[0]), e = live(A)[0]; check(x[0], e.type === 'supplement' && e.dose === x[1] && e.unit === x[2] && !(A.st().items.supplement || []).length, A); });

// A line on Log that can wait.
const BP = require('../assets/web/js/bp.js');
const S = base(); for (let i = 1; i < 15; i++) LS.add(S, 'weight', { kg: 80 }, { at: ago(i) + 'T07:10' });
A = open(S); const due = A => A.html().includes('data-act="lldo" data-id="weight"'); check('weight is due', due(A), A); A.click('llmore', 'weight'); check('its time opens the choices', /Not today/.test(A.text()), A);
A.click('llnot', 'weight'); check('Not today takes it off', !due(A) && !/ll-sheet/.test(A.html()), A); A.undo(); check('and Undo puts it back', due(A), A); A.click('llmore', 'weight'); A.click('llnot', 'weight'); A.tab('today'); check('Today leaves it alone too', !/data-id="weight"/.test(A.html()), A);
A.clock.now += 864e5; A.tab('log'); A.click('ltoday'); check('tomorrow it is back', due(A), A);
A = open(S); A.click('llmore', 'weight'); A.click('lldo', 'weight'); check('Log it opens the sheet', /id="ll-kg"/.test(A.html()), A);
check('no errors', !A.errors.length, A);

// Shakes that went by are one line.
const F = base(), item = LS.saveItem(F, 'food', { name: 'Huel Cookies & Cream Drink - Black Edition', qty: 1, unit: 'bottle', kcal: 400 }); F.foodDay = { mode: 'times', routines: [{ id: 'r1', food: item.id, name: item.name, times: ['07:00', '09:00', '11:00', '13:00', '19:30'] }] };
A = open(F); const rows = A => (A.html().split('class="glass ll-list"')[1] || '').split('class="ll-item').length - 1; check('four missed and one due are two lines', rows(A) === 2 && /Huel ×4/.test(A.text()) && /Huel 7:30 PM/.test(A.text()) && !/Edition/.test(A.text()), A);
A.click('lldo', 'missed:r1'); check('it opens the times', /7:00 AM/.test(A.text()) && /Had all 4/.test(A.text()), A); A.click('llslotat', 'r1@09:00'); A.flush(); check('a tap logs one at its time and the sheet stays', live(A).length === 1 && live(A)[0].at === DAY + 'T09:00' && /Had all 3/.test(A.text()), A);
check('the time is said once', /Huel logged at 9:00 AM/.test(A.els.toast.innerHTML.replace(/<[^>]+>/g, '')) && !/9:00 Huel/.test(A.els.toast.innerHTML), A);
A.click('llslotall', 'skip'); check('the rest can be let go together', rows(A) === 1 && !/ll-sheet/.test(A.html()), A); A.undo(); check('and brought back', /Huel ×3/.test(A.text()), A); A.click('llmore', 'missed:r1'); A.click('llslotall', 'had'); A.flush(); check('or logged together, each at its time', live(A).length === 4 && live(A).some(e => e.at === DAY + 'T13:00') && rows(A) === 1, A); A.undo(); check('with one Undo', live(A).length === 1, A);

// Typed in the plus, a saved food or a dose is one tap, and each Huel logs itself.
const two = base(), huels = ['Huel Cookies & Cream Drink - Black Edition', 'Huel Black Edition Ready-to-drink Strawberry Banana'].map((name, i) => LS.saveItem(two, 'food', { name, qty: 1, unit: 'bottle', kcal: 400 + i }));
LS.saveItem(two, 'supplement', { name: 'Example complex with one thing and another', dose: 2, unit: 'capsule', tod: 'morning', daily: true });
A = open(two); h = search(A, 'huel'); check('both are there by short name and kind', /<b>Huel<\/b><i>Cookies &amp; Cream/.test(h) && /<b>Huel<\/b><i>Strawberry Banana/.test(h) && !/Black Edition/.test(h), A);
A.click('llfood', huels[1].id); A.flush(); check('a tap logs the one tapped, whole name kept', live(A).length === 1 && live(A)[0].name === huels[1].name && live(A)[0].kcal === 401 && !/ll-sheet/.test(A.html()), A);
A.undo(); check('with Undo', !live(A).length, A);
h = search(A, 'example com'); check('a dose too', /data-act="llsuppgo"/.test(h) && /<b>Example complex<\/b>/.test(h), A); A.click('llsuppgo', (h.match(/data-act="llsuppgo" data-id="([^"]+)"/) || [])[1]); A.flush();
check('it is taken, whole name kept', live(A).length === 1 && live(A)[0].name === 'Example complex with one thing and another', A); check('and not offered twice', !/llsuppgo/.test(search(A, 'example com')), A);
huels.forEach((f, i) => LS.logSaved(two, 'food', f.id, { at: DAY + 'T0' + (6 + i) + ':00' })); A = open(two); A.click('lldone'); A.click('llmany', (A.html().match(/data-act="llmany" data-id="([^"]+)"/) || [])[1]);
check('two kinds in one line leave Log again to each of them', /ll-sheet/.test(A.html()) && /Strawberry Banana/.test(A.html()) && !/data-act="llagain"/.test(A.html()), A);
check('no meal names', !/breakfast|lunch|dinner/i.test(A.text()), A);

// Ways of saying things that were read wrong.
{ const V = require('../assets/web/js/voice.js'), P = base(); huels.forEach((f, i) => LS.saveItem(P, 'food', { name: f.name, qty: 1, unit: 'bottle', kcal: 400 + i })); LS.add(P, 'weight', { kg: 80 }, { at: ago(2) + 'T08:00' });
  const now = DAY + 'T17:20', read = q => V.parse(q, P, { now, day: DAY, hour: 17, water: 500 }), names = q => read(q).items.map(x => x.fields.name || x.fields.exercise || x.label).join('+'), B = huels[1].name;
  P.units = 'us'; const same = (q, got, want) => check(q, JSON.stringify(got) === JSON.stringify(want), JSON.stringify(got));
  check('huel and a banana are two things', /^Huel .*\+Banana$/.test(names('huel and a banana')), names('huel and a banana')); check('a banana is a banana', names('banana') === 'Banana', names('banana'));
  ['huel strawberry', 'strawberry banana huel'].forEach(q => same(q, names(q), B)); ['huel chocolate', 'huel drink'].forEach(q => check(q + ' is a Huel of his', /^Huel .*Edition|^Huel .*Banana$/.test(names(q)) && !read(q).items[0].fields.drinks, names(q)));
  same('times without a pause', read('coffee at 8 huel at 9').items.map(x => x.at), [DAY + 'T08:00', DAY + 'T09:00']); same('three times', read('huel at 7 9 and 11').items.map(x => x.at.slice(11)), ['07:00', '09:00', '11:00']);
  same('the hour said wins over the meal', read('huel at 9 for breakfast').items.map(x => x.at.slice(11)), ['09:00']); same('and over the part of the day', read('walked at 7 this morning 20 min').items.map(x => [x.at.slice(11), x.fields.min]), [['07:00', 20]]);
  same('water is the usual glass', ['water', '2 waters', '8 oz water'].map(q => read(q).items[0].fields.ml), [500, 1000, 237]); same('a bare number near the last weight', read('176.4').items.map(x => x.type), ['weight']); same('and not any number', read('95').items.length, 0);
  same('30s are thirties', read('curls 30s 3x10').items[0].fields.sets.length, 3); same('a flight is travel', names('flew to denver'), 'Travel'); }
A = open(two); h = search(A, 'hot tub'); check('words Lumen doesn’t know can be a tag, and are no meal', /data-act="llastag"/.test(h) && !/xguess"/.test(h), A); A.click('llastag', 'hot tub'); A.flush(); check('one tap tags it', live(A).some(e => e.type === 'dailyTag' && /hot tub/i.test(e.name) && e.status === 'yes'), A); A.undo(); check('Undo takes it off', !live(A).some(e => e.type === 'dailyTag' && e.status === 'yes'), A);
h = search(A, 'skipped example complex'); check('a dose can be skipped in words', /data-act="llsuppskip"/.test(h), A); A.click('llsuppskip', h.match(/data-act="llsuppskip" data-id="([^"]+)"/)[1]); A.flush(); check('and is', live(A).some(e => e.type === 'supplement' && e.skipped), A);
{ const P = base(); LS.add(P, 'strength', { exercise: 'Push-up', sets: [{ reps: 20 }, { reps: 20 }], mode: 'bodyweight' }, { at: ago(2) + 'T08:00' }); A = open(P); h = search(A, 'pushups'); check('a lift alone offers last time', /data-act="llagain"/.test(h) && /as last time/.test(h), A); A.click('llagain', h.match(/data-act="llagain" data-id="([^"]+)"/)[1]); A.flush(); check('and logs it', live(A).filter(e => e.day === DAY && e.sets.length === 2).length === 1, A); }
A = open(two); A.click('llstepday', '-1'); A.click('llkind', 'food'); check('an earlier day offers the usual times', (A.html().match(/data-act="llusual"/g) || []).length >= 4 && !/id="ll-at"/.test(A.html()), A); A.click('llusual', '12:30'); A.click('llfood', huels[0].id); A.flush(); check('and logs at the one picked', A.st().log.some(e => !e.del && e.day === ago(1) && e.at.slice(11) === '12:30'), A);
A.click('llusual', 'own'); check('the clock asks for any other', /id="ll-at"/.test(A.html()), A);

// The symbols at the bottom: what is used most, in one order.
const dock = A => A.html().split('class="ll-foot"')[1].match(/data-act="llkind" data-id="\w+"/g).map(x => x.match(/id="(\w+)/)[1]).join(), D1 = base();
for (let i = 1; i < 20; i++) LS.add(D1, 'water', { ml: 500 }, { at: ago(i) + 'T09:00' }); LS.add(D1, 'weight', { kg: 80 }, { at: ago(3) + 'T08:00' }); BP.add(D1, { sys: 120, dia: 80 }, { at: ago(4) + 'T08:00' }); BP.add(D1, { sys: 120, dia: 80 }, { at: ago(6) + 'T08:00' });
check('drinks most days, one weight', dock(open(D1)) === 'food,drink,bp,weight', dock(open(D1)));
LS.saveItem(D1, 'food', { name: 'Oats', qty: 1, unit: 'bowl', kcal: 300 }); for (let i = 1; i < 20; i++) ['food', 'supplement'].forEach(t => LS.add(D1, t, { name: 'Oats' }, { at: ago(i) + 'T08:00' }));
check('the one measured least gives way', dock(open(D1)) === 'food,drink,supp,bp', dock(open(D1)));

// After midnight the evening comes before the morning.
const M = base(); [['Alpha', 'morning'], ['Gamma', 'bedtime']].forEach(x => LS.saveItem(M, 'supplement', { name: x[0], dose: 1, unit: 'capsule', tod: x[1], daily: true })); A = app(JSON.parse(JSON.stringify(M)), { clock: { now: new Date(2026, 2, 19, 1, 30).getTime() } }); A.tab('log');
check('at 1:30 AM the bedtime dose is first', A.html().indexOf('supp:bedtime') > 0 && A.html().indexOf('supp:bedtime') < A.html().indexOf('supp:morning'), A);
check('no errors at night', !A.errors.length, A);
// The same push-ups count whether they were sets or minutes.
['Push-ups', 'pull ups', 'Sit-ups', 'Squats', 'Lunges', 'Plank', 'Burpees'].forEach(w => check(w + ' as minutes work the muscles', MU.level({ type: 'workout', name: w, min: 10 }) === 2, A)); ['Squash', 'Walk'].forEach(w => check(w + ' does not', MU.level({ type: 'cardio', activity: w, min: 30 }) === 0, A));
// 0.151.2: what the ring notices by itself is never due on Log, and its Walking is the Walk already offered.
const W = base(); for (let i = 1; i < 15; i++) LS.add(W, 'cardio', { activity: 'Walking', min: 12, source: 'device' }, { at: ago(i) + 'T11:20' }); LS.add(W, 'cardio', { activity: 'Walk', min: 30 }, { at: ago(2) + 'T18:00' });
A = open(W, 12); check('a walk the ring logs is never due', !/Walk/.test((A.html().split('ll-list')[1] || '').split('ll-plus')[0]), A); A.click('llkind', 'move'); check('walking is offered once', (A.html().match(/data-act="llact" data-id="Walk/g) || []).length === 1, A);
// One dose due has its own few choices: now, its usual time, skip. Several open the list, and a dose can be skipped there.
{ const M = base(); LS.saveItem(M, 'supplement', { name: 'Example medicine 10 mg tablet', med: true, dose: 1, unit: 'tablet', tod: 'morning', daily: true }); LS.saveItem(M, 'supplement', { name: 'Other', dose: 1, unit: 'capsule', tod: 'bedtime', daily: true });
  const go = h => { const A = open(M, h); A.click('llmore', 'supp:morning'); return A; };
  A = go(17); check('the time word opens the one dose', /Took it now/.test(A.text()) && /Took it at 8:00 AM/.test(A.text()) && /Skip today/.test(A.text()) && /Example medicine 10 mg(?! tablet)/.test(A.text()), A);
  A.click('lldose', 'then'); A.flush(); check('at its usual time', live(A)[0].at === DAY + 'T08:00' && live(A)[0].name === 'Example medicine 10 mg tablet' && !/ll-sheet/.test(A.html()), A); A.undo(); check('with Undo', !live(A).length, A);
  A = go(17); A.click('lldose', 'now'); A.flush(); check('or now', live(A)[0].at.slice(0, 13) === DAY + 'T17', A);
  A = go(17); A.click('lldose', 'skip'); A.flush(); check('or skipped', live(A)[0].skipped && !/supp:morning/.test(A.html()), A); A.undo(); check('and back', !live(A).length && /supp:morning/.test(A.html()), A);
  A = go(7); check('before its time there is only now', /Took it now/.test(A.text()) && !/Took it at/.test(A.text()), A); A.click('llopen', 'supp'); check('the list is one press away', /Morning/.test(A.text()) && /Bedtime/.test(A.text()), A);
  A.click('llskip'); check('skipping asks which', /Skip which\?/.test(A.text()), A); const id = A.html().match(/data-act="llsupp" data-id="([^"]+morning)"/)[1]; A.click('llsupp', id); A.flush(); check('and a tap skips it', live(A).length === 1 && live(A)[0].skipped, A); check('once', !/Skip which/.test(A.text()), A); check('no errors', !A.errors.length, A); }
// Several at one time of day: all of them now, at their time, or none, and the list for only some.
{ const M = base(); ['Alpha', 'Beta', 'Gamma'].forEach(w => LS.saveItem(M, 'supplement', { name: w, dose: 1, unit: 'capsule', tod: 'morning', daily: true })); const go = () => { const A = open(M, 17); A.click('llmore', 'supp:morning'); return A; };
  A = go(); check('the three are one choice', /Took all 3 now/.test(A.text()) && /Took all 3 at 8:00 AM/.test(A.text()) && /Skip all 3/.test(A.text()), A);
  A.click('lldose', 'then'); A.flush(); check('all at their time', live(A).length === 3 && live(A).every(e => e.at === DAY + 'T08:00' && !e.skipped), A); A.undo(); check('one Undo takes them all back', !live(A).length, A);
  A = go(); A.click('lldose', 'skip'); A.flush(); check('all skipped', live(A).length === 3 && live(A).every(e => e.skipped), A); A.undo(); check('and back', !live(A).length, A);
  A = go(); A.click('llopen', 'supp'); A.click('llsupp', A.html().match(/data-act="llsupp" data-id="([^"]+morning)"/)[1]); A.click('llclose'); A.flush(); A.click('llmore', 'supp:morning'); check('two left are both', /Took both now/.test(A.text()) && !A.errors.length, A); }
// Drinks say what they were, and none says none.
{ A = open(base(), 20); A.click('llkind', 'drink'); A.click('lldrink', 'alcohol||0'); A.flush(); check('none is not "Alcohol logged"', /No alcohol logged/.test(A.toast ? A.toast() : A.els.toast.innerHTML + A.els.toast.textContent), A);
  A.click('llkind', 'drink'); check('and is not asked twice', !/>None</.test(A.html()), A); A.click('lldrink', 'alcohol|Beer|1'); A.flush(); A.click('lldone'); const t = A.text(); check('a beer later is a beer, and takes the place of none', /Beer 1 drink/.test(t) && !/No alcohol/.test(t.split('1 logged')[1] || 'No alcohol'), A); }
// Typed questions are answered and log nothing. "Move coffee to 9" and "make that 2" change what is there, with Undo.
{ const M = base(); LS.saveItem(M, 'supplement', { name: 'Magnesium', dose: 1, unit: 'capsule', tod: 'bedtime', daily: true }); LS.add(M, 'supplement', { name: 'Magnesium', dose: 1, unit: 'capsule' }, { at: ago(1) + 'T21:05' });
  LS.add(M, 'caffeine', { name: 'Coffee', mg: 95 }, { at: DAY + 'T07:30' }); LS.add(M, 'food', { name: 'Shake', qty: 1, unit: 'bottle', kcal: 400, protein: 35 }, { at: DAY + 'T12:00' });
  const open1 = () => open(M, 17), q = (w, re) => { const B = open1(), h = search(B, w), t = h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '); check(w, re.test(t) && live(B).length === live(open1()).length && !B.errors.length, { html: () => h, text: () => t, st: B.st, errors: B.errors }); return B; };
  q('did i take my magnesium?', /Not today\. Last yesterday, 9:05 PM.*Log Magnesium now/); q('did i take my meds', /0 of 1 taken/); q('when did i last have coffee', /Coffee Today, 7:30 AM/); q('how much protein today', /Protein 35 g/); q('when did i last take ibuprofen', /Nothing logged by that name/);
  A = q('coffee was at 8', /Move Coffee 7:30 AM to 8:00 AM/); A.click('llmoveto', search(A, 'move coffee to 8').match(/data-act="llmoveto" data-id="([^"]+)"/)[1]); A.flush(); const c = () => live(A).filter(e => e.type === 'caffeine'); check('moved, not logged twice', c().length === 1 && c()[0].at === DAY + 'T08:00', A); A.undo(); check('and back', c()[0].at === DAY + 'T07:30', A);
  LS.add(M, 'weight', { kg: 82 }, { at: DAY + 'T06:50' }); A = q('change my weight to 181', /Change weight 180\.8 to 181 lb/); A.click('llqto', search(A, 'change my weight to 181').match(/data-act="llqto" data-id="([^"]+)"/)[1]); A.flush(); check('the weight itself', live(A).filter(e => e.type === 'weight').length === 1 && Math.abs(live(A).filter(e => e.type === 'weight')[0].kg - 82.1) < .05, A);
  A = q('change shake to 2', /Make Shake 2 bottles/); A.click('llqto', search(A, 'change shake to 2').match(/data-act="llqto" data-id="([^"]+)"/)[1]); A.flush(); const f = () => live(A).filter(e => e.type === 'food')[0]; check('two of them, with their numbers', f().qty === 2 && f().kcal === 800 && f().protein === 70, A); A.undo(); check('and one again', f().qty === 1 && f().kcal === 400 && !A.errors.length, A); }
// Questions about the day, the night the ring has, and a symptom that is over: none of them logs a guess.
{ const M = base(); LS.add(M, 'symptom', { name: 'Headache', area: 'general' }, { at: DAY + 'T12:00' }); LS.add(M, 'food', { name: 'Shake', qty: 1, unit: 'bottle', kcal: 400 }, { at: DAY + 'T12:30' }); LS.add(M, 'cardio', { activity: 'Run', min: 30 }, { at: DAY + 'T07:00' });
  const text = w => { const B = open(M, 17); return search(B, w).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '); }, has = (w, re) => check(w, re.test(text(w)) && !/Meal, about/.test(text(w)), { html: () => text(w), text: () => text(w), st: M, errors: [] });
  has('what did i eat today', /Food 400 kcal/); has('what have i logged', /Logged 3/); has('when did i last work out', /Run Today, 7:00 AM/); has('tag last night', /Tag last night/); has('went to bed at 11', /Last night|Your ring fills in the night/); has('migraine gone', /No migraine logged today|No headache logged today/);
  has('nap from 2 to 245', /Nap 45 min · 2:00 PM/); has('nap 130-215', /Nap 45 min · 1:30 PM/); has('sauna 15 and cold plunge 3', /Sauna · 15 min, Cold exposure · 3 min/);
  const A = open(M, 17), id = search(A, 'headache gone').match(/data-act="llover" data-id="([^"]+)"/)[1]; A.click('llover', id); A.flush(); const h = () => live(A).filter(e => e.type === 'symptom'); check('the headache says when it was gone', h().length === 1 && /^Gone by 5:\d\d PM$/.test(h()[0].note) && !A.errors.length, A); A.undo(); check('and back', !h()[0].note, A);
  const B = open(M, 17); search(B, 'what did i eat'); B.click('llsee', DAY + '|food'); check('the question opens the Food page', /fd-list|Shake/.test(B.html()) && !B.errors.length, B); }
// Typed words about a medicine open its own page, or a new one with the name, amount and time of day filled in.
{ const M = base(); M.log = []; const mg = LS.saveItem(M, 'supplement', { name: 'Magnesium glycinate', dose: 2, unit: 'capsules', doses: ['bedtime'] }); LS.add(M, 'cardio', { activity: 'Run', min: 30 }, { at: DAY + 'T07:00' }); LS.add(M, 'caffeine', { name: 'Coffee', mg: 95 }, { at: DAY + 'T07:30' });
  const row = w => search(open(M, 17), w), id = (h, act) => (h.match(new RegExp('data-act="' + act + '" data-id="([^"]+)"')) || [])[1], ok = (w, yes) => check(w, yes, { html: () => row(w), text: () => row(w), st: M, errors: [] });
  ['stop taking magnesium', 'stopped magnesium', 'remind me to take magnesium at 9', 'refill magnesium', 'change magnesium to 200 mg', 'delete magnesium from my list', 'add magnesium to my list'].forEach(w => ok(w, id(row(w), 'llmed') === mg.id));
  ['took magnesium', 'skip magnesium tonight'].forEach(w => ok(w + ' still logs', !/llmed/.test(row(w))));
  let A = open(M, 17); search(A, 'stop taking magnesium'); A.click('llmed', mg.id); check('its page, with Pause', /Edit Magnesium glycinate/.test(A.html()) && /fppause/.test(A.html()) && !A.errors.length, A);
  A = open(M, 17); A.click('llmednew', id(search(A, 'start taking vitamin b12 1000 mcg at bedtime'), 'llmednew')); const h = A.html(); check('a new one, filled in', /value="Vitamin B12"/.test(h) && /value="1000"/.test(h) && /chip on" data-act="fptod" data-id="bedtime"/.test(h) && live(A, 'supplement').length === 0 && !A.errors.length, A);
  ok('coffee was decaf', /Change Coffee/.test(row('coffee was decaf'))); ok('run was 4 miles', /Change Run/.test(row('run was 4 miles'))); ok('lunch was at 1', /No lunch logged today/.test(row('lunch was at 1'))); ok('dinner was pizza still logs', /Pizza/.test(row('dinner was pizza'))); ok('yesterday', /llsee/.test(row('log yesterday'))); ok('every night i use earplugs', /llrtadd/.test(row('every night i use earplugs'))); }
// Once more of something, several feelings in one go, and words that are no food are not asked how big they were.
{ const M = base(); LS.add(M, 'cardio', { activity: 'Run', min: 32 }, { at: ago(1) + 'T17:30' }); LS.add(M, 'strength', { exercise: 'Leg press', sets: [{ reps: 10, kg: 80 }] }, { at: ago(3) + 'T17:30' });
  const text = w => search(open(M, 17), w).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '), has = (w, re) => check(w, re.test(text(w)) && !/Meal, about/.test(text(w)), { html: () => text(w), text: () => text(w), st: M, errors: [] });
  has('another run', /Run 32 min/); has('same workout as yesterday', /Run 32 min/); has('leg press again', /Leg press/); has('mood good energy low stress 3', /mood 4 of 5, energy 2 of 5, stress 3 of 5/); has('mood good and energy high', /mood 4 of 5, energy 4 of 5/); has('throat hurts a little', /Sore throat symptom/); has('one more beer', /^ ?\S* ?Beer|Beer 1 can/); has('im fine', /mood 3 of 5/); has('snored', /Snored Add as a tag/); has('woke up 3 times', /No matching events/); has('7000 steps', /Your phone fills in the steps/); has('morning skincare', /Skincare/); has('another advil', /Advil/);
  const A = open(M, 17); A.click('llagain', search(A, 'another run').match(/data-act="llagain" data-id="([^"]+)"/)[1]); A.flush(); check('one tap logs the run again today', live(A, 'cardio').filter(e => e.day === DAY && e.min === 32).length === 1 && !A.errors.length, A);
  const B = open(M, 17); search(B, 'skincare'); B.click('llskin', ''); check('skincare opens its page', /Skincare/.test(B.html()) && /fksk/.test(B.html()) && !B.errors.length, B); }
// A food undone right away leaves the saved foods as they were; one deleted later, one starred or one logged twice stays.
{ const A = open(base(), 17), foods = () => LS.items(A.st(), 'food').length; search(A, 'bowl of cereal'); A.click('xhearlog', 'bowl of cereal'); A.flush(); check('logged and saved', foods() === 1, A); A.undo(); check('undone, and not saved either', foods() === 0 && live(A).length === 0, A);
  const S = base(), t0 = Date.now(), add = (m = 0) => LS.add(S, 'food', { name: 'Test stew', qty: 1, unit: 'bowl', kcal: 300 }, { at: DAY + 'T12:0' + m, now: t0 }), n = () => LS.items(S, 'food').length; let e = add(), copy = JSON.parse(JSON.stringify(e));
  LS.remove(S, e.id, { now: t0 + 5000 }); check('taken back', n() === 0); LS.undelete(S, copy, { now: t0 + 9000 }); check('put back, and saved again', n() === 1 && LS.find(S, copy.id).kcal === 300);
  const two = base(), a = LS.add(two, 'food', { name: 'Test stew', qty: 1, unit: 'bowl', kcal: 300 }, { at: DAY + 'T12:00', now: t0 }); LS.remove(two, a.id, { now: t0 + 36e5 }); check('an hour later it stays saved', LS.items(two, 'food').length === 1); }
// Dictated in one breath: every part lands, at its own time.
{ const say = (q, want, h = 17) => { const A = open((() => { const S = base(); LS.saveItem(S, 'food', { name: 'Huel', qty: 1, unit: 'bottle', kcal: 400 }); LS.saveItem(S, 'supplement', { name: 'Magnesium glycinate', dose: 2, unit: 'capsules', doses: ['bedtime'] }); return S; })(), h); search(A, q); A.click('xhearlog', q); A.flush();
    const got = live(A).map(e => (e.type === 'food' ? e.name.split(/[ ,]/)[0] + (e.kcal >= 1000 ? ' ' + e.kcal : '') : e.type === 'supplement' ? e.name.split(' ')[0] : e.type === 'measure' ? e.name.split(' ')[0] : e.type) + '@' + (e.day === DAY ? '' : '-') + e.at.slice(11)).join(' '); check(q + ' → ' + got, got === want && !A.errors.length, A); return A; };
  const A = say('i had a huel at 7 a coffee at 8 and a salad for lunch', 'Huel@07:00 caffeine@08:00 Side@12:15'.replace('12:15', (() => { const B = open(base(), 17); search(B, 'salad for lunch'); B.click('xhearlog', 'salad for lunch'); B.flush(); return live(B)[0].at.slice(11); })())); check('each under its own meal', live(A, 'food').map(e => e.meal).join() === 'breakfast,lunch', A);
  say('i had a protein bar around 3 and another huel at 5', 'Protein@15:00 Huel@17:00'); say('took two ibuprofen for my headache', 'Ibuprofen@17:00'); say('ate out at a mexican place around 1200 calories', 'Meal 1200@17:00');
  const night = w => live(w).every(e => e.day === ago(1)); let B = say('took my magnesium and melatonin before bed last night', 'Magnesium@-20:00 Melatonin@-20:00', 8); check('both the night before', night(B), B); B = say('melatonin before bed', 'Melatonin@22:00', 22); }
// A question is answered from the log or not at all. It never turns into something to log.
{ const M = base(); LS.add(M, 'weight', { kg: 82 }, { at: ago(1) + 'T06:50' }); LS.add(M, 'weight', { kg: 83 }, { at: ago(8) + 'T06:50' }); [0, 1, 2, 9].forEach(i => LS.add(M, 'caffeine', { name: 'Coffee', mg: 95 }, { at: ago(i) + 'T07:30' })); LS.add(M, 'food', { name: 'Shake', meal: 'lunch', qty: 1, unit: 'bottle', kcal: 400 }, { at: DAY + 'T12:30' });
  [['Blood pressure · systolic', 121], ['Blood pressure · diastolic', 79]].forEach(x => LS.add(M, 'metric', { name: x[0], value: x[1], unit: 'mmHg' }, { at: ago(1) + 'T08:00' })); LS.add(M, 'alcohol', { drinks: 2, name: 'Beer' }, { at: ago(2) + 'T20:00' }); LS.add(M, 'cardio', { activity: 'Run', min: 30 }, { at: ago(1) + 'T17:00' }); LS.saveItem(M, 'supplement', { name: 'Magnesium glycinate', dose: 2, unit: 'capsules', doses: ['bedtime'] });
  const text = w => search(open(M, 17), w).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '), has = (w, re) => check(w + ' → ' + text(w).slice(0, 120), re.test(text(w)) && !/xhearlog|xguess|llastag/.test(search(open(M, 17), w)));
  has('how many coffees this week', /Coffee Last 7 days 3/); has('how many coffees today', /Coffee Today 1/); has('how many drinks this week', /Drink Last 7 days 2/); has('how many workouts this week', /Days with a workout Last 7 days 1/); has('did i log lunch', /Lunch Shake/); has('did i eat dinner', /No dinner logged today/); has('what did i weigh last week', /Weight 183 lb/); has('last weight', /Weight 180\.8 lb/); has('last blood pressure', /Blood pressure 121 over 79/); has('when do i take magnesium', /Bedtime/); has('how long did i sleep', /No night from your ring yet/);
  has('huel tomorrow', /Log it when it’s done/); ['what should i eat', 'is it raining', 'how am i doing today', 'how many drinks are in wine', 'why am i tired'].forEach(w => has(w, /./)); }
// A medicine typed again without its amount takes the last one, and says so.
{ const M = base(); LS.add(M, 'supplement', { name: 'Ibuprofen', dose: 400, unit: 'mg' }, { at: ago(3) + 'T09:00', once: true }); A = open(M); h = search(A, 'ibuprofen'); check('as last time', /400 mg, as last time/.test(h), A); A.click('xhearlog', 'ibuprofen'); A.flush(); check('and saved so', live(A).slice(-1)[0].dose === 400 && live(A).slice(-1)[0].unit === 'mg', A); }
// On the Food page a row opens the small sheet, and the same food twice says when.
{ const M = base(), f = LS.saveItem(M, 'food', { name: 'Oats', qty: 1, unit: 'bowl', kcal: 300 }); ['07:00', '12:00'].forEach(t => LS.logSaved(M, 'food', f.id, { at: DAY + 'T' + t })); A = open(M); A.click('lpane', 'food'); check('the time tells them apart', /7:00 AM · 300 kcal/.test(A.text()) && /12:00 PM · 300 kcal/.test(A.text()), A);
  const e = live(A)[0]; A.click('llfix', e.id); check('the small sheet opens there', /ll-sheet/.test(A.html()) && /data-act="llx" data-id="0.5"/.test(A.html()), A); A.field('ll-day', DAY); A.field('ll-at', '07:00'); A.click('llx', '0.5'); A.flush(); check('half is half', live(A)[0].kcal === 150, A); }
// The type of a bowel movement is changed in place.
{ const M = base(), e = LS.add(M, 'stool', { bristol: 4 }, { at: DAY + 'T07:40' }); A = open(M); A.click('lldone'); A.click('llfix', e.id); A.field('ll-day', DAY); A.field('ll-at', '07:40'); A.click('llbris', '6'); A.flush(); check('type 6', live(A)[0].bristol === 6, A); A.undo(); check('with Undo', live(A)[0].bristol === 4, A); }
// What was typed is called by its own name, and a dose still to take is there once.
{ const T = q => search(open(base()), q).replace(/<[^>]+>/g, '|').replace(/\|+/g, '|'); check('coffee is called coffee', /\|Coffee\|about 95 mg caffeine\|/.test(T('coffee'))); check('a walk asks how long', /\|Walk\|how long\?\|/.test(T('went for a walk'))); check('a run is called a run', /\|Run\|30 min\|/.test(T('ran 30 min')));
  const M = base(); LS.saveItem(M, 'supplement', { name: 'Magnesium glycinate', dose: 2, unit: 'capsule', tod: 'morning', daily: true }); const h = search(open(M), 'magnesium'); check('one row for one dose', (h.match(/Magnesium glycinate/g) || []).length === 1 && /llsuppgo/.test(h)); }
// The card of what Lumen heard says one time once, lights no time that isn't it, and a time picked there moves everything said with it.
{ const q = 'this morning i had oatmeal and a coffee'; A = open(base(), 11); search(A, q); A.click('xhear', q); const t = () => A.text().replace(/\s+/g, ' ');
  check('the time is said once', (t().match(/8:00 AM/g) || []).length === 1 && !/typical amount/.test(t()), A); A.click('lvmeal', 'breakfast'); A.click('lvsave'); A.flush();
  check('both move', live(A).length === 2 && live(A)[0].at === live(A)[1].at, A); check('no errors', !A.errors.length, A); }
// "Undo", "delete last oats" and "change my coffee" find what was logged, newest first.
{ const M = base(); ['07:00', '12:00'].forEach((t, i) => { const e = LS.add(M, 'food', { name: 'Oats', qty: 1, unit: 'bowl', kcal: 300 }, { at: DAY + 'T' + t }); e.mod = 1000 + i; }); LS.add(M, 'caffeine', { name: 'Coffee', mg: 95 }, { at: DAY + 'T07:30' }).mod = 2000;
  A = open(M); let h = search(A, 'undo'); check('undo is the last one logged', (h.match(/llgone/g) || []).length === 1 && /Delete Coffee/.test(h), A); h = search(A, 'delete last oats'); check('by name, newest first', /Delete Oats.*12:00 PM.*7:00 AM/.test(h) && !/Coffee/.test(h), A);
  A.click('llgone', h.match(/data-act="llgone" data-id="([^"]+)"/)[1]); A.flush(); check('a tap deletes it', live(A).length === 2 && !live(A).some(e => e.at === DAY + 'T12:00') && !/ll-sheet/.test(A.html()), A); A.undo(); check('with Undo', live(A).length === 3, A);
  h = search(A, 'change my coffee'); check('change opens it', /data-act="llfix"/.test(h) && /Change Coffee/.test(h), A); A.click('llfix', h.match(/data-act="llfix" data-id="([^"]+)"/)[1]); check('in the small sheet', /id="ll-q"/.test(A.html()), A); check('no errors', !A.errors.length, A); }
// What is private opens its own page and is never offered as a tag.
check('private words open their page', /data-act="llkind" data-id="sex"/.test(search(open(base()), 'had sex')) && !/llastag/.test(search(open(base()), 'had sex')));
// A journal entry is called that once saved, not by its whole text.
A = open(base()); A.click('fopen', 'events'); A.click('llkind', 'note'); A.field('ll-text', 'Quiet day.'); A.click('llnote'); check('the journal says it is logged', /Journal logged/.test(A.els.toast.innerHTML) && live(A, 'note').length === 1, A);
// 0.151.3: the one search knows the Health pages, and never answers a page's name with a food that sounds like it.
{ const F = base(), J = (S, q) => { const A = open(S); A.click('au-jump'); A.els.jlist = { innerHTML: '' }; A.els.view.handlers.input({ target: { id: 'jq', value: q } }); A.flush(); return A.els.jlist.innerHTML.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '); };
  ['Systolic BP', 'Diastolic BP'].forEach(name => LS.add(F, 'metric', { name, value: 80, unit: 'mmHg' }, { at: ago(1) + 'T08:00' }));
  [['bp', 'Blood pressure Health page'], ['cholesterol', 'Blood work Health page'], ['recipe', 'Saved foods and recipes'], ['doctor', 'Appointment summary'], ['sleep goal', 'Goals and units'], ['privacy', 'Export and backup']].forEach(x => { const t = J(F, x[0]); check('searching "' + x[0] + '" finds ' + x[1] + ' :: ' + t, t.includes(x[1])); });
  ['recipe', 'health connect', 'dark mode', 'why is my readiness low'].forEach(q => check('"' + q + '" is no food', !/kcal/.test(J(F, q)))); ['steps', 'calories'].forEach(q => check('"' + q + '" has no message in the way', !/can’t log/.test(J(F, q))));
  check('a food is still found', /Banana.*kcal/.test(J(F, 'banana')) && /kcal/.test(J(F, 'chicken soup'))); }
console.log(n + ' everyday logging checks passed');
