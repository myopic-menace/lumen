// Prints a saved Lumen with 40 days of made-up data that end today. Used by seed.sh.
const js = '../../assets/web/js/', LS = global.LumenStore = require(js + 'store.js'), P = require(js + 'parse.js'), Sample = require(js + 'sample.js'), SC = require(js + 'score.js');
const now = new Date(), day = LS.localStamp(now).slice(0, 10), ago = n => SC.addDays(day, -n);
const S = LS.migrate({ days: {}, imports: [], sample: false, goals: { steps: 8000, cal: 400 } });
P.ingestFile(S.days, 'sample.json', JSON.stringify(Sample.make(day, 40)));
S.profile = { setupAt: now.toISOString(), wake: '07:00', bed: '22:30', floor: ['meal', 'walk', 'breathe'] };
LS.saveItem(S, 'food', { name: 'Overnight oats', qty: 1, unit: 'serving', kcal: 380, protein: 24, fav: true });
LS.saveItem(S, 'supplement', { name: 'Example supplement', tod: 'morning', dose: 1, unit: 'tablet' });
LS.saveItem(S, 'habit', { name: 'Evening walk' });
LS.saveItem(S, 'todo', { name: 'Water plants', due: day, repeat: 'days', every: 1 });
for (let i = 1; i < 20; i++) {
  LS.add(S, 'food', { name: 'Example lunch', kcal: 400 + i * 10, protein: 25 }, { at: ago(i) + 'T12:00' });
  LS.add(S, 'caffeine', { name: 'Coffee', mg: 80 }, { at: ago(i) + 'T09:00' });
  LS.add(S, 'water', { ml: 350 }, { at: ago(i) + 'T09:01' });
}
S.hcw = { on: false, v: 2, ask: 2, done: {}, days: {} }; // the phone's Health Connect question has been answered
process.stdout.write(JSON.stringify(S));
