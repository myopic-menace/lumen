// Typing what to log into the searches, the times it reads, going back to the spot you left, and forms that say what is wrong.
// Run: TZ=America/Denver node test/typed.smoke.js
'use strict';
const app = require('./page.fixture.js'), LS = global.LumenStore, FD = require('../assets/web/js/foods.js'), MX = require('../assets/web/js/mealplan.js');
let n = 0, bad = 0; const check = (name, ok, more) => { n++; console.log((ok ? '  ok ' : 'FAIL ') + name); if (!ok) { bad++; if (more) console.log(String(more).slice(0, 900)); } };
const s = LS.migrate({ days: { '2026-12-09': { steps: 4000 } }, imports: [], sample: false, goals: { steps: 8000, cal: 400 } }); s.units = 'us'; s.profile = { setupAt: '2026-12-01T08:00' };
LS.saveItem(s, 'supplement', { name: 'Zinc mix', dose: 1, unit: 'capsule', ings: [{ n: 'Zinc', a: 8, u: 'mg' }] });
for (let i = 0; i < 6; i++) LS.add(s, 'water', { ml: 300 }, { at: '2026-12-09T0' + (4 + i) + ':00' });
const A = app(s, { clock: { now: new Date(2026, 11, 9, 20, 10).getTime() } }), log = () => A.st().log.filter(e => !e.del);
const search = q => { A.tab('today'); A.tab('log'); A.click('fopen', 'events'); A.els['event-options'] = Object.assign({}, A.els.toast, { innerHTML: '' }); A.els.view.handlers.input({ target: { id: 'event-search', value: q } }); return A.els['event-options'].innerHTML; };

check('Today is called Today', />Today<\/h1>/.test(A.html()));
check('coffee finds caffeine', /data-act="llkind" data-id="drink"/.test(search('coffee')) && /data-act="xhear" data-id="coffee"/.test(search('coffee')));
[['beer', 'drink'], ['weigh', 'weight'], ['blood pressure', 'bp'], ['glucose', 'num'], ['waist', 'size'], ['gratitude', 'note']].forEach(x => check(x[0] + ' finds ' + x[1], search(x[0]).includes('data-act="llkind" data-id="' + x[1] + '"')));
check('headache is logged as a symptom from its own row, once', (h => /data-act="xhear" data-id="headache"/.test(h) && /symptom/i.test(h) && !/data-act="llkind" data-id="symptom"/.test(h))(search('headache')));
check('a saved supplement is found', /Zinc mix/.test(search('zinc')));
check('words with nothing to log bring no row', !/xhear/.test(search('xyzzy')) && /How big was it/.test(search('xyzzy')) && /data-act="llastag" data-id="xyzzy"/.test(search('xyzzy')));
let was = log().length;
check('typed words show the entry and its time', /2 cans · about 310 kcal · 2 drinks · yesterday, about 8:00 PM/.test(search('2 beers last night')));
A.click('xhear', '2 beers last night and 2 zinc mix at 7am and didn’t have coffee');
check('the card says each time and what is left out', /Lumen heard/.test(A.text()) && /7:00 AM/.test(A.text()) && /Not logged: “didnt have coffee”/.test(A.text()), A.text());
check('nothing is logged before a yes', log().length === was);
A.click('lvsave'); const got = log().slice(was);
check('each is saved at its own time', got.length === 3 && got[0].at === '2026-12-08T20:00' && got[1].type === 'alcohol' && got[1].drinks === 2 && got[1].at === got[0].at && got[2].at === '2026-12-09T07:00', JSON.stringify(got));
check('a supplement keeps what is in it', got[2] && got[2].dose === 2 && got[2].ings[0].n === 'Zinc');
A.undo(); check('undo takes them all back', log().length === was);
check('something you did not have says so', /Nothing to log/.test(search('skipped lunch')));
check('an unknown food can be sized from here', /data-act="xguess"/.test(search('zorbly stew thing')) || /xhear/.test(search('zorbly stew thing')));
A.click('xhear', 'ran 5k at 6pm'); A.click('lvopen', '0'); check('adding the minutes keeps the time said', /id="lf-at" type="time" value="18:00"/.test(A.html()));

A.tab('log'); A.els.view.scrollTop = 640; const id = log().filter(e => e.type === 'water')[0].id; A.click('ledit', id); check('an entry opens at its top', A.els.view.scrollTop === 0);
A.els.view.scrollTop = 90; A.back(); check('back returns to the spot in the Log', A.els.view.scrollTop === 640, A.els.view.scrollTop);
A.click('ledit', id); A.click('lcancel'); check('so does Cancel', A.els.view.scrollTop === 640);
A.tab('today'); check('a tab opens at the top', A.els.view.scrollTop === 0);
A.els.view.scrollTop = 900; A.click('mopen', 'tonight'); check('a page opens at the top', A.els.view.scrollTop === 0); A.back(); check('and gives Today back where it was', A.els.view.scrollTop === 900);
A.click('settings'); A.click('xset', 'you'); A.back(); A.back(); check('settings too', A.els.view.scrollTop === 900, A.els.view.scrollTop);
A.tab('log'); A.tab('today'); check('the tab bar still starts at the top', A.els.view.scrollTop === 0);

const say = (f, k) => { try { LS.add(s, f, k, { at: '2026-12-09T12:00' }); } catch (e) { return e.message; } };
check('a form says what is wrong', say('weight', { kg: 837 }) === 'Check Weight: 45 to 881 lb' && say('weight', { kg: '' }) === 'Check Weight: still empty' && say('cardio', { min: 10 }) === 'Check What: still empty', say('weight', { kg: 837 }) + say('cardio', { min: 10 }));
check('2 eggs finds eggs, 2% milk stays milk', FD.suggest('2 eggs', []).basics.some(x => /^Egg/.test(x.name)) && FD.suggest('2% milk', []).basics.every(x => /milk/i.test(x.words)));
check('a meal at 11 said after 11 is not planned for the night', MX.parse('burrito at 11', 750) === null && MX.parse('burrito at 11pm', 750).at === '23:00' && MX.parse('dinner at 6', 750).at === '18:00' && MX.parse('burrito at 11', 600).at === '11:00');
{ let m = ''; try { LS.addAll(s, [{ type: 'weight', fields: { kg: 837 }, at: '2026-12-09T12:00' }]); } catch (e) { m = e.message; } check('several at once say it too', m === 'Check Weight: 45 to 881 lb', m); }
[['2 eggs', 'scrambled', 2], ['3 bananas', 'Banana', 3], ['eggs', 'scrambled', 2], ['200 g chicken breast', 'Chicken breast', 7.1]].forEach(x => {
  A.tab('log'); A.click('lpane', 'food'); A.click('xfclear'); A.els['lf-q'] = Object.assign({}, A.els.toast, { value: x[0] }); A.click('xfsearch');
  if (/xfsearchanyway|Lumen heard/.test(A.html())) A.click('lvclear');
  const id = FD.BASICS.findIndex(b => b.name.includes(x[1])), b = FD.BASICS[id]; A.click('xfpick', 'b' + id);
  const was = log().length; A.click('lsave'); const e = log()[log().length - 1];
  check('“' + x[0] + '” opens at ' + (x[2] || b.qty) + ' ' + b.unit, log().length === was + 1 && e.qty === (x[2] || b.qty) && Math.abs(e.kcal - b.kcal * e.qty / b.qty) <= 1, JSON.stringify(e));
});
check('no errors', !A.errors.length, A.errors.join());
console.log(n - bad + ' of ' + n + ' checks passed'); process.exit(bad ? 1 : 0);
