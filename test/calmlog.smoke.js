/* The calmer sheets on Log: one thing at a time, nothing lost. Made-up data. Run: TZ=America/Denver node test/calmlog.smoke.js */
'use strict';
const app = require('./page.fixture.js'), LS = global.LumenStore;
let n = 0; const check = (name, ok, A) => { n++; if (!ok) { console.error('FAIL ' + name); if (A) console.error(A.errors, A.text().slice(0, 1200), JSON.stringify(A.st().log.slice(-3))); process.exit(1); } };
const DAY = '2026-03-18', base = () => LS.migrate({ days: {}, imports: [], sample: false, units: 'us', profile: { setupAt: '2026-01-01T08:00', wake: '07:00', bed: '22:30' } });
const open = S => { const A = app(JSON.parse(JSON.stringify(S || base())), { clock: { now: new Date(2026, 2, 18, 17, 0).getTime() } }); A.tab('log'); return A; };
const live = (A, t) => A.st().log.filter(e => !e.del && (!t || e.type === t)), toast = A => (A.els.toast.innerHTML + '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const sheet = A => /class="[^"]*ll-sheet/.test(A.html()), has = (A, act, id) => A.html().includes('data-act="' + act + '"' + (id ? ' data-id="' + id + '"' : ''));
const fix = A => A.els.toast.onclick({ target: { getAttribute: k => k === 'data-fix' ? '1' : null } });

// Exercise.
let A = open(); A.click('llkind', 'move');
check('exercise opens with a few names and no extras', has(A, 'llopen', 'acts') && !has(A, 'llmus') && !/id="ll-km"/.test(A.html()) && has(A, 'lltimes') && !has(A, 'llago'), A);
A.click('llopen', 'acts'); check('More has what isn’t the gym', has(A, 'llact', 'Yard work') && has(A, 'llact', 'Climbing') && /id="ll-act"/.test(A.html()), A);
A.click('llact', 'Yard work'); check('picking one goes back with it picked', has(A, 'llmove') && /class="chip on"[^>]*data-id="Yard work"/.test(A.html()), A);
A.click('lldet'); check('its muscles are filled in from the name, and it asks no distance', /class="chip on" data-act="llmus" data-id="1"/.test(A.html()) && !/id="ll-km"/.test(A.html()) && /id="ll-eff"/.test(A.html()), A);
A.field('ll-min', '60'); A.click('llmove'); A.flush(); let e = live(A, 'workout')[0]; check('a guess is never saved as a choice', e && e.name === 'Yard work' && e.min === 60 && e.muscle === undefined && e.at === DAY + 'T16:00', A);
A.click('llkind', 'move'); A.click('llact', 'Yard work'); A.click('lldet'); A.click('llmus', '2'); A.field('ll-min', '30'); A.field('ll-eff', '7'); A.click('llmove'); A.flush(); e = live(A, 'workout')[1]; check('a choice is', e.muscle === 2 && e.effort === 7, A);
A.click('llkind', 'move'); A.click('llopen', 'acts'); A.click('llact', 'Run'); A.click('lldet'); A.field('ll-min', '30'); A.field('ll-km', '3'); A.field('ll-eff', '11'); A.click('llmove'); check('an effort of 11 is refused', !live(A, 'cardio').length && /1 to 10/.test(toast(A) + A.els.toast.textContent), A);
A.field('ll-min', '30'); A.field('ll-km', '3'); A.field('ll-eff', '6'); A.click('llmove'); A.flush(); e = live(A, 'cardio')[0]; check('distance is saved in kilometers', e.activity === 'Run' && Math.abs(e.km - 4.83) < .01 && e.effort === 6, A);
A.click('llkind', 'move'); A.click('llopen', 'acts'); A.field('ll-act', 'chopping wood'); A.click('llactown'); A.field('ll-min', '20'); A.click('llmove'); A.flush(); check('anything typed goes by its usual name', live(A, 'workout').some(x => x.name === 'Chopping wood'), A);
A.click('llkind', 'move'); A.click('llopen', 'acts'); A.field('ll-act', 'hula hoop'); A.click('llactown'); A.field('ll-min', '20'); A.click('llmove'); A.flush(); check('also a name nobody knows', live(A).some(x => (x.name || x.activity) === 'Hula hoop'), A);
A.click('llkind', 'move'); A.click('llopen', 'acts'); A.back(); check('Back leaves the names, not the sheet', has(A, 'llmove'), A);

// Fitness results.
A = open(); A.click('llkind', 'move'); A.click('lldet'); A.click('llopen', 'fits'); check('four results first', A.html().split('class="ll-ntile"').length === 5 && /Push-ups in one set/.test(A.text()), A); A.click('llall'); check('then all', /Seated row/.test(A.text()), A);
A.click('llnum', 'Push-ups in one set|reps'); A.field('ll-val', '24'); A.click('llnumsave'); A.flush(); check('one number saves it', live(A, 'metric')[0].name === 'Push-ups in one set' && live(A, 'metric')[0].value === 24, A);
A.click('llkind', 'move'); A.click('lldet'); A.click('llopen', 'fits'); check('the last one shows', /24 reps/.test(A.text()), A); A.click('llnum', 'Mile time|min'); A.field('ll-mm', '8'); A.field('ll-ss', '75'); A.click('llmile'); check('75 seconds is refused', live(A, 'metric').length === 1, A);
A.field('ll-mm', '8'); A.field('ll-ss', '30'); A.click('llmile'); A.flush(); e = live(A, 'metric')[1]; check('a mile takes minutes and seconds', e.value === 8.5 && e.entered === '8:30' && /8:30 min/.test(toast(A)), A);

// Journal.
A = open(); A.click('llkind', 'note'); A.els.view.handlers.input({ target: { id: 'll-text', value: 'Half a thought', getAttribute: () => null, closest: () => null } }); A.click('llshut'); A.click('llkind', 'note'); check('what was written waits', /Half a thought<\/textarea>/.test(A.html()), A);
A.click('lltimes'); A.click('llago', '30'); check('the time closes again and says what was picked', has(A, 'lltimes') && !has(A, 'llago') && /30 min ago/.test(A.text()), A);
A.field('ll-text', 'A whole thought'); A.click('llnote'); A.flush(); e = live(A, 'note')[0]; check('and is saved at its time', e.text === 'A whole thought' && e.at === DAY + 'T16:30', A); A.click('llkind', 'note'); check('then the box is empty', /aria-label="Journal"><\/textarea>/.test(A.html()), A);
A.field('ll-text', 'With friends'); A.click('llnotemore'); check('Details carries it over', /id="lf-text"[^>]*>With friends</.test(A.html()) && /id="lf-people"/.test(A.html()), A);

// Any amount.
A = open(); A.click('llkind', 'drink'); A.click('llamts', 'water'); check('water starts at the usual', /id="ll-amt"[^>]*value="12"/.test(A.html()), A); A.field('ll-amt', '12'); A.click('llamt'); A.flush(); check('an amount not touched is not rounded', live(A, 'water')[0].ml === 355, A);
A.click('llkind', 'drink'); A.click('llamts', 'caffeine'); A.click('llall'); A.click('llamtof', 'Espresso'); check('a name brings its amount', /id="ll-amt"[^>]*value="64"/.test(A.html()), A); A.field('ll-amt', '128'); A.click('llamt'); A.flush(); check('caffeine', live(A, 'caffeine')[0].name === 'Espresso' && live(A, 'caffeine')[0].mg === 128, A);
A.click('llkind', 'drink'); A.click('llamts', 'alcohol'); A.click('llamtof', 'Cocktail'); A.field('ll-amt', '1.5'); A.click('llamt'); A.flush(); check('alcohol', live(A, 'alcohol')[0].name === 'Cocktail' && live(A, 'alcohol')[0].drinks === 1.5, A);

// Change beside Undo.
check('Change sits beside Undo, without the time', /^Cocktail logged Change Undo/.test(toast(A).trim()), A); fix(A); check('it opens the entry', sheet(A) && /id="ll-q"[^>]*value="1.5"/.test(A.html()), A);
A = open(); A.tab('today'); A.tab('log'); A.click('llkind', 'bp'); A.field('ll-sys', '120'); A.field('ll-dia', '80'); A.click('llbp'); A.flush(); fix(A); check('also both blood pressure numbers', /id="ll-sys"[^>]*value="120"/.test(A.html()) && /id="ll-dia"[^>]*value="80"/.test(A.html()), A);

// Several foods.
const F = base(), f1 = LS.saveItem(F, 'food', { name: 'Soup', qty: 1, unit: 'bowl', kcal: 200 }), f2 = LS.saveItem(F, 'food', { name: 'Bread', qty: 1, unit: 'slice', kcal: 100 });
A = open(F); A.click('llkind', 'food'); check('no Done before anything', !/Done/.test(A.text()), A); A.click('llfood', f1.id); A.click('llfood', f2.id); A.click('llfood', f2.id); A.flush();
check('the sheet stays and counts', sheet(A) && live(A, 'food').length === 3 && /×2/.test(A.text()) && /Done · 400 kcal/.test(A.text()), A); A.undo(); check('Undo takes the last one off the count', live(A, 'food').length === 2 && /Done · 300 kcal/.test(A.text()), A);
A.click('llshut'); check('Done closes it', !sheet(A) && live(A, 'food').length === 2, A); A.click('llkind', 'food'); check('the next time starts at none', !/Done/.test(A.text()), A);
check('no errors', !A.errors.length, A);

// Labs: a gym best isn't a blood test.
const L = base(); [['LDL cholesterol', 96, 'mg/dL'], ['Grip strength', 44, 'kg'], ['Caffeinated drinks', 2, 'drinks']].forEach(x => LS.add(L, 'metric', { name: x[0], value: x[1], unit: x[2] }, { at: '2026-03-10T09:00' }));
A = open(L); A.click('fopen', 'care'); A.click('fkgo', 'labs'); { const t = A.html().split('<b>Other numbers</b><i>2</i>'); check('other numbers wait in a fold under the lab results', t.length === 2 && /LDL/.test(t[0]) && !/Grip|Caffeinated/.test(t[0]) && /Grip/.test(t[1]) && /Caffeinated/.test(t[1]), A); }
A.click('fklabadd'); check('and aren’t offered as results', !/quickpick[\s\S]*(?:Grip|Caffeinated)[\s\S]*lf-preset/.test(A.html().split('<select')[0] + 'lf-preset') && /LDL cholesterol<\/button>/.test(A.html()), A);
console.log(n + ' calmer Log checks passed');
