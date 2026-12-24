// Food logged roughly: typed in one line, guessed when unknown, put on the right day, and set times left in one tap. Made-up data.
// Run: TZ=America/Denver node test/rough.smoke.js
'use strict';
const app = require('./page.fixture.js'), LS = global.LumenStore;
let n = 0, bad = 0; const check = (name, ok, more) => { n++; console.log((ok ? '  ok ' : 'FAIL ') + name); if (!ok) { bad++; if (more) console.log(String(more).slice(0, 900)); } };
const seed = (now, times) => {
  const s = LS.migrate({ days: { '2026-12-08': { steps: 4000 } }, imports: [], sample: false, goals: { steps: 8000, cal: 400 } }); s.units = 'us'; s.profile = { setupAt: '2026-12-01T08:00' };
  const f = LS.saveItem(s, 'food', { name: 'Shake', qty: 1, unit: 'bottle', kcal: 300 });
  if (times) s.foodDay = { mode: 'times', routines: [{ id: 'r1', food: f.id, name: 'Shake', times: ['07:00', '09:00', '11:00', '13:00'], remind: true }] };
  const A = app(s, { clock: { now: now.getTime() } }); A.foods = () => A.st().log.filter(e => !e.del && e.type === 'food'); A.food = f.id;
  A.type = q => { A.els['lf-q'] = Object.assign({}, A.els.toast, { value: q }); };
  A.last = () => A.foods().slice(-1)[0]; return A;
};
{ // one line, one tap
  const A = seed(new Date(2026, 11, 9, 12, 40)); A.tab('log'); A.click('lpane', 'food'); A.click('lzfind');
  A.click('xhearlog', '2 bananas'); let e = A.last();
  check('two bananas log in one tap, exact', A.foods().length === 1 && e.qty === 2 && e.kcal === 210 && e.at === '2026-12-09T12:40' && e.db !== 'Lumen estimate', JSON.stringify(e));
  check('a food just logged can be moved back', /Had it earlier\?/.test(A.text()));
  A.click('lzearly', '60'); e = A.last(); check('an hour ago', e.at === '2026-12-09T11:40'); A.click('lzearly', '120'); check('counted from when it was logged, not twice', A.last().at === '2026-12-09T10:40');
  A.click('lzjhalf'); check('and halved', A.last().qty === 1 && A.last().kcal === 105); A.undo(); check('undo takes it off', A.foods().length === 0);
  A.click('xhearlog', 'a slice and a half of pizza last night'); e = A.last();
  check('last night lands on yesterday at dinner', e.day === '2026-12-08' && e.at === '2026-12-08T18:30' && e.meal === 'dinner' && e.qty === 1.5, JSON.stringify(e));
  check('an estimate is saved as one', e.db === 'Lumen estimate' && Math.abs(e.kcal - 470) < 15);
  A.click('xhear', 'pad thai'); check('an estimate offers three sizes', /An estimate/.test(A.text()) && /Small/.test(A.text()) && /Large/.test(A.text()));
  const was = +A.st().log.length; A.click('lvsize', '0:large'); A.click('lvsave'); check('large is saved bigger', A.st().log.length === was + 1 && A.last().kcal > 1000 && /^large/.test(A.last().unit), JSON.stringify(A.last()));
  A.click('ledit', A.last().id); const ed = A.last(); ['name', 'meal', 'unit', 'kcal', 'protein', 'carbs', 'fat'].forEach(k => A.field('lf-' + k, String(ed[k]))); A.field('lf-day', ed.day); A.field('lf-at', ed.at.slice(11)); A.field('lf-qty', String(ed.qty * 2)); const k2 = A.last().kcal; A.click('lsave'); check('a changed amount changes the calories', Math.abs(A.last().kcal - k2 * 2) <= 1, k2 + ' ' + JSON.stringify(A.last()));
  A.tab('log'); A.click('lpane', 'food'); A.click('lzfind'); A.click('xhearlog', 'nachos'); const nk = A.last().kcal; check('a guess just logged can be made larger', /data-act="lzjsize"/.test(A.html()));
  A.click('lzjsize', 'large'); check('larger', A.last().kcal === Math.round(nk * .14) * 10); A.click('lzjsize', 'small'); check('then smaller, not both', Math.abs(A.last().kcal - nk * .7) <= 5, A.last().kcal); A.click('lzjsize', 'small'); check('and back', Math.abs(A.last().kcal - nk) <= 2); A.click('ldel', A.last().id);
  A.tab('log'); A.click('lpane', 'food'); A.click('lzfind');
  A.click('xhear', 'took a nap'); check('what is not food is not logged', A.foods().length === 2);
  A.click('xhear', 'oatmeal and zorbly'); A.click('lvest', '0:200'); check('a size can be picked for a word Lumen does not know', /about 200 kcal/.test(A.text())); A.click('lvcancel'); A.type('zorbly'); A.click('xguess', '600'); check('an unknown food logs as a guess in one tap', A.last().name === 'Zorbly' && A.last().kcal === 600 && A.last().db === 'Lumen estimate', JSON.stringify(A.last()));
}
{ // the next morning
  const A = seed(new Date(2026, 11, 9, 7, 10)); A.ctx.Lumen._openLogDay('2026-12-08'); A.click('fopen', 'food');
  check('a past day opens on the meal it is missing', /Add dinner/i.test(A.text()) && /Yesterday, 6:30 PM/.test(A.text()), A.text());
  A.click('ffmeal', 'lunch'); check('another meal moves the time', /Yesterday, 12:30 PM/.test(A.text()), A.text());
  A.click('xhearlog', 'turkey sandwich'); check('and that is where it is saved', A.last().at === '2026-12-08T12:30' && A.last().meal === 'lunch', JSON.stringify(A.last()));
}
{ // set times: nothing overdue, one tap out, nothing lost
  const A = seed(new Date(2026, 11, 9, 11, 40), true); A.tab('today');
  check('Today has no due food, only the usuals', /Log what you had|Had something/.test(A.text()) && !/overdue|Due now ·|missed/i.test(A.text()), A.text());
  A.click('lzhadall'); check('the earlier ones go in at their own times', A.foods().length === 3 && A.foods().map(e => e.at.slice(11)).join() === '07:00,09:00,11:00', JSON.stringify(A.foods().map(e => e.at)));
  A.undo(); A.tab('log'); A.click('lpane', 'food'); A.click('lzleave');
  check('set times go off in one tap, times kept', A.st().foodDay.mode === 'timeline' && A.st().foodDay.routines[0].times.length === 4); A.undo();
  check('and come back', A.st().foodDay.mode === 'times');
  check('no errors', !A.errors.length, A.errors.join());
}
{ // a usual gets another name, and the old one still finds it
  const A = seed(new Date(2026, 11, 9, 12, 40), true); A.tab('log'); A.click('lpane', 'food'); A.click('lzfind'); A.click('ffedit'); check('Edit offers every usual a new name', /data-act="ffname"/.test(A.html()));
  A.click('ffname', A.food); A.field('ff-name', 'Lunch bottle'); A.click('ffnamed', A.food);
  const it = () => A.st().items.food.filter(f => f.id === A.food)[0];
  check('it is renamed everywhere it is used', it().name === 'Lunch bottle' && A.st().foodDay.routines[0].name === 'Lunch bottle' && /Lunch bottle/.test(A.text()));
  A.click('ffedit'); A.click('xhearlog', '2 shake'); check('the old name logs it under the new one, and makes no second usual', A.last().name === 'Lunch bottle' && A.last().kcal === 600 && A.st().items.food.length === 1, JSON.stringify(A.last()));
  A.tab('today'); const n0 = A.foods().length; A.click('ltfood', A.food); check('on Today one tap logs a usual, by its new name, and the kcal follow', /Lunch bottle/.test(A.html()) && A.foods().length === n0 + 1 && /900 kcal so far/.test(A.text()), A.text().slice(0, 600)); A.undo(); A.tab('log'); A.click('lpane', 'food'); A.click('lzfind');
  A.click('ffname', A.food); A.field('ff-name', ' '); A.click('ffnamed', A.food); check('an empty name changes nothing', it().name === 'Lunch bottle');
  A.field('ff-name', 'Bottle'); A.click('ffnamed', A.food); A.undo(); check('Undo gives the name back', it().name === 'Lunch bottle');
}
{ // what is due on Today, folded
  const s = LS.migrate({ days: {}, imports: [], sample: false }); s.profile = { setupAt: '2026-12-01T08:00' }; s.quizDone = { morning: '2026-12-09' };
  LS.saveItem(s, 'habit', { name: 'Stretch', tod: 'morning', created: '2026-12-01' }); LS.saveItem(s, 'habit', { name: 'No scrolling in bed', tod: 'evening', created: '2026-12-01' }); LS.saveItem(s, 'todo', { name: 'Call the dentist', due: '2026-12-07', created: '2026-12-01' });
  const at = h => { const A = app(JSON.parse(JSON.stringify(s)), { clock: { now: new Date(2026, 11, 9, h, 20).getTime() } }); A.tab('today'); return A; }, B = at(17);
  check('Due now is one closed line that counts', /<details class="glass card duenow due-fold" data-fold="due"><summary>/.test(B.html()) && / left<\/span>/.test(B.html()));
  check('after 5 PM a morning habit is no longer the next step', !/Stretch/.test((B.text().split('One next step')[1] || '').slice(0, 60)), B.text().slice(0, 500)); check('a habit for the evening waits for it', !/No scrolling/.test(B.html()) && /No scrolling/.test(at(18).html())); check('a late to-do does not lead the evening, and stays in the fold', !/One next step<\/small><b>Call the dentist/.test(B.html()) && /Call the dentist/.test(B.html()));
}
console.log(n - bad + ' of ' + n + ' checks passed'); process.exit(bad ? 1 : 0);
