/* Recurring tags, set up and changed from Log, and the plain words that go with them. Made-up data. Run: TZ=America/Denver node test/recurring.smoke.js */
'use strict';
const app = require('./page.fixture.js'), LS = global.LumenStore;
let n = 0; const check = (name, ok, A) => { n++; if (!ok) { console.error('FAIL ' + name); if (A) console.error(A.errors, A.text().slice(0, 1200), JSON.stringify(A.st().tagRules), JSON.stringify(A.st().log.slice(-3))); process.exit(1); } };
const DAY = '2026-03-18', base = f => { const S = LS.migrate({ days: {}, imports: [], sample: false, units: 'us', profile: { setupAt: '2026-01-01T08:00', wake: '07:00', bed: '22:30' } }); if (f) f(S); return S; };
const open = f => { const A = app(JSON.parse(JSON.stringify(base(f))), { clock: { now: new Date(2026, 2, 18, 17, 0).getTime() } }); A.tab('log'); return A; };
const live = A => A.st().log.filter(e => !e.del), has = (A, act, id) => A.html().includes('data-act="' + act + '"' + (id !== undefined ? ' data-id="' + id + '"' : ''));
const box = (A, k) => { A.els[k] = Object.assign({}, A.els.toast, { innerHTML: '' }); };
const type = (A, id, v) => { box(A, id === 'll-rq' ? 'll-rfound' : 'event-options'); A.els.view.handlers.input({ target: { id, value: v, getAttribute: () => null, closest: () => null } }); };
const rule = (A, k, d) => LS.tagRules(A.st(), d || DAY, true).get(k);

// Set up: three dots, Recurring tags, Add, the tag.
let A = open(); A.click('llopen', 'tools'); check('the three dots lead to them', has(A, 'llopen', 'rtags'), A);
A.click('llopen', 'rtags'); check('with none, one line says what they are', /Recurring tags/.test(A.text()) && /every night/.test(A.text()) && has(A, 'llopen', 'rtadd'), A);
A.click('llopen', 'rtadd'); check('a few to pick from, and a box for the rest', has(A, 'llrtadd', 'Mouth tape') && /id="ll-rq"/.test(A.html()), A);
A.click('llrtadd', 'Mouth tape'); check('one tap sets it, from today', rule(A, 'mouth tape').mode === 'recurring' && rule(A, 'mouth tape').from === DAY && !live(A).length, A);
check('and its choices open', has(A, 'llrtskip') && has(A, 'llrthome') && has(A, 'llrtmin', '30') && has(A, 'llrtstop'), A);
A.undo(); check('Undo takes it back, to the list', !rule(A, 'mouth tape') && has(A, 'llopen', 'rtadd'), A);

// Changed.
const two = S => { LS.setTagRule(S, 'Earplugs', 'recurring', '2026-01-05', { home: true }); LS.setTagRule(S, 'White noise', 'recurring', '2026-01-05', { min: 20, note: 'before bed' }); LS.setTagRule(S, 'Nap', 'occasional', '2026-01-05'); };
A = open(two); A.click('llkind', 'tag'); check('the Tag sheet leads to them too', has(A, 'llopen', 'rtags') && has(A, 'llpage', 'ltag'), A);
A.click('llopen', 'rtags'); check('one line each, with how it repeats', has(A, 'llopen', 'rtag|Earplugs') && /Not on nights away/.test(A.text()) && /20 min before bed/.test(A.text()) && !has(A, 'llopen', 'rtag|Nap'), A);
A.click('llopen', 'rtag|White noise'); A.click('llrthome'); let r = rule(A, 'white noise'); check('a change keeps the rest', r.home && r.min === 20 && r.note === 'before bed' && r.from === DAY, A);
check('and nights before today keep what they had', !rule(A, 'white noise', '2026-03-17').home, A);
A.click('llrtmin', '45'); r = rule(A, 'white noise'); check('a new length drops the old words', r.min === 45 && !r.note && r.home, A); A.undo(); check('Undo', rule(A, 'white noise').min === 20, A);
A.click('llrtown'); A.field('ll-rmin', '0'); A.click('llrtmin', 'own'); check('no minutes is refused', rule(A, 'white noise').min === 20, A);
A.field('ll-rmin', '90'); A.click('llrtmin', 'own'); check('any length can be typed', rule(A, 'white noise').min === 90 && /1 h 30 min/.test(A.text()), A);
A.click('llrtmin', '0'); check('or none', !rule(A, 'white noise').min, A);
A.click('llrtskip'); check('skipped for tonight only', live(A).length === 1 && live(A)[0].status === 'no' && LS.tagRules(A.st(), '2026-03-19').get('white noise').mode === 'recurring', A);
A.click('llback'); check('the list says so', /Skipped tonight/.test(A.text()), A); A.click('llopen', 'rtag|White noise'); A.click('llrtskip'); check('and back on', !live(A).length, A); A.undo(); check('Undo skips it again', live(A).length === 1, A);
A.click('llrtstop'); check('stopped, with the list again', !rule(A, 'white noise') && has(A, 'llopen', 'rtag|Earplugs') && rule(A, 'white noise', '2026-03-17'), A); A.undo(); check('Undo', rule(A, 'white noise'), A);

// A night that is logged or away has nothing to skip.
A = open(S => { two(S); LS.setDayTag(S, 'White noise', 'yes', DAY, DAY + 'T09:00'); S.nightsAway = [{ from: DAY, to: DAY }]; }); A.click('llopen', 'rtags'); check('away says off', /Off tonight, not on nights away/.test(A.text()), A);
A.click('llopen', 'rtag|Earplugs'); check('nothing to skip away', !has(A, 'llrtskip') && has(A, 'llrthome'), A); A.click('llback'); A.click('llopen', 'rtag|White noise'); check('or once logged', !has(A, 'llrtskip'), A);

// Found by typing.
const opts = (A, q) => { type(A, 'event-search', q); return A.els['event-options'].innerHTML; }, plus = f => { const A = open(f); A.click('fopen', 'events'); return A; };
A = plus(two); check('the plus finds them', ['recurring', 'recurring tags', 'nightly tags', 'repeat'].every(q => opts(A, q).includes('data-id="rtags"')), A);
check('"every night" offers to repeat it', opts(A, 'mouth tape every night').includes('data-act="llrtadd" data-id="Mouth tape"') && !/data-act="llrtadd"/.test(opts(A, 'earplugs every night')) && !/llrtadd/.test(opts(A, 'coffee every day')), A);
check('a new name can repeat too, and "stop" finds the tag', opts(A, 'read every night').includes('data-act="llrtadd" data-id="Read"') && opts(A, 'stop repeating earplugs').includes('rtag|Earplugs') && !/xguess/.test(opts(A, 'stop earplugs')), A);
check('"no earplugs" offers to skip them', opts(A, 'no earplugs tonight').includes('data-act="llrtnot" data-id="Earplugs"') && !/llrtnot/.test(opts(A, 'skip lunch')) && !/llrtnot/.test(opts(A, 'no nap')), A);
{ const B = plus(); opts(B, 'mouth tape every night'); B.click('llrtadd', 'Mouth tape'); check('tapped there, it repeats and the plus closes without an error', rule(B, 'mouth tape').mode === 'recurring' && /Mouth tape repeats every night/.test(B.els.toast.innerHTML) && !B.errors.length && !/Cannot/.test(B.els.toast.innerHTML), B); }
A.click('llrtnot', 'Earplugs'); check('and does', live(A).some(e => e.name === 'Earplugs' && e.status === 'no'), A); A.undo(); check('with Undo', !live(A).length, A);
A = plus(S => { two(S); LS.setDayTag(S, 'Earplugs', 'yes', DAY, DAY + 'T09:00', { timed: true, min: 15 }); }); A.click('llrtnot', 'Earplugs'); A.undo(); check('Undo brings back what was logged', live(A).length === 1 && live(A)[0].status === 'yes' && live(A)[0].min === 15, A);

// A tag with its minutes starts that long ago, and how someone feels is never a meal.
A = plus(); A.click('xhearlog', 'nap 30 min'); let e = live(A)[0]; check('a nap with its minutes', e.type === 'dailyTag' && e.name === 'Nap' && e.timed && e.min === 30 && e.at === DAY + 'T16:30', A);
A = plus(); check('no meal is offered for these', ['started my period', 'good mood', 'slept badly', 'traveling tomorrow', 'meditated 10 min', 'tired'].every(q => !/xguess/.test(opts(A, q))), A);
A.click('xhearlog', 'tired'); check('tired is a check-in', live(A)[0].type === 'mood' && live(A)[0].energy === 2, A);
A = open(); A.click('llkind', 'tag'); A.click('llopen', 'rtags'); A.click('llopen', 'rtadd'); type(A, 'll-rq', 'fan in the window'); check('a tag of your own', A.els['ll-rfound'].innerHTML.includes('data-id="fan in the window"'), A);
A.click('llrtadd', 'fan in the window'); check('can repeat too', LS.tagRules(A.st(), DAY).has('fan in the window'), A);
check('no errors', !A.errors.length, A);
console.log(n + ' recurring tag checks passed');
