// About 330 ordinary ways of saying what was eaten, with takeout, restaurants, amounts and times, each against the entry it should make.
// The expected lines live in food-phrases.txt: phrase, then the entry. After a deliberate change to the list or the reading,
// run with UPDATE=1 and read the difference line by line before keeping it.
const fs = require('fs'), path = require('path'), J = '../assets/web/js/', file = path.join(__dirname, 'food-phrases.txt');
global.LumenStore = require(J + 'store.js');
const LS = global.LumenStore, V = require(J + 'voice.js'), S = LS.migrate({ days: {} });
S.units = 'us'; LS.saveItem(S, 'food', { name: 'Vanilla Shake Mix', qty: 1, unit: 'bottle', kcal: 400, protein: 35, carbs: 40, fat: 15 });
const say = q => {
  const r = V.parse(q, S, { now: '2026-12-09T20:10', day: '2026-12-09', hour: 20 });
  return (r.items.map(x => x.label + ' [' + x.detail + ']' + (x.like ? ' like ' + x.like : '') + (x.at ? ' @' + x.at.slice(5) + (x.about ? '~' : '') : '') + ' ' + (x.fields.meal || '')).join(' + ') || '-').trim() +
    (r.unknown.length ? ' UNKNOWN ' + r.unknown.map(u => u.phrase).join(', ') : '') + ((r.left || []).length ? ' LEFT ' + r.left.join(', ') : '');
};
const rows = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map(l => l.split(' => '));
if (process.env.UPDATE) { fs.writeFileSync(file, rows.map(r => r[0] + ' => ' + say(r[0])).join('\n') + '\n'); console.log('Updated ' + rows.length); process.exit(0); }
const bad = rows.filter(r => say(r[0]) !== r[1]);
bad.forEach(r => console.log('FAIL “' + r[0] + '”\n   wanted ' + r[1] + '\n   got    ' + say(r[0])));
const real = rows.filter(r => / kcal\]/.test(r[1])).length;
if (real < 200) { console.log('FAIL only ' + real + ' phrases make a food with calories'); bad.push(0); }
console.log(rows.length - bad.length + ' of ' + rows.length + ' food phrases read as expected'); process.exit(bad.length ? 1 : 0);
