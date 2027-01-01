// Works out every row of foods.txt from USDA SR28 and writes assets/web/js/foodlist.js. See README.md.
// node tools/food-list/build.cjs <folder with ABBREV.txt and FOOD_DES.txt>
'use strict';
const fs = require('fs'), path = require('path'), dir = process.argv[2], clean = s => s.replace(/^~|~$/g, '');
const read = f => fs.readFileSync(path.join(dir, f), 'latin1').split(/\r?\n/).filter(Boolean).map(l => l.split('^').map(clean));
const names = Object.fromEntries(read('FOOD_DES.txt').map(c => [c[0], c[2]]));
const usda = Object.fromEntries(read('ABBREV.txt').map(c => [c[0], [3, 4, 7, 5, 8, 9, 15].map(i => c[i] === '' || c[i] === undefined ? null : +c[i])])); // kcal protein carbs fat fiber sugar sodium
const out = [], bad = [], used = {};
fs.readFileSync(path.join(__dirname, 'foods.txt'), 'utf8').split('\n').forEach((line, i) => {
  if (!line.trim() || line.startsWith('#')) return;
  const [name, qty, unit, src, alt, words] = line.split('|').map(s => s.trim()), est = name.startsWith('~') ? 1 : 0;
  let n = [0, 0, 0, 0, 0, 0, 0], g = 0;
  if (src.startsWith('=')) { const v = src.slice(1).split(',').map(Number); n = [v[0], v[1], v[2], v[3], null, null, v[4] === undefined ? null : v[4]]; }
  else src.split('+').forEach(p => {
    const [id, w] = p.split('*'); if (!+w) return;
    if (!usda[id]) { bad.push('line ' + (i + 1) + ': no USDA food ' + id); return; }
    // USDA leaves out what it never measured: unknown, not zero
    usda[id].forEach((v, j) => { n[j] = v === null || n[j] === null ? null : n[j] + v * w / 100; }); g += +w; (used[id] = used[id] || []).push(name);
  });
  const r = n.map((v, j) => v === null ? null : j === 0 || j === 6 ? Math.round(v) : Math.round(v * 10) / 10);
  if (est && r[0] >= 50) r[0] = Math.round(r[0] / 10) * 10; // no false precision
  out.push([name.replace(/^~/, ''), +qty, unit, ...r, est, Math.round(g) || null, alt, words]);
});
if (bad.length) { console.error(bad.join('\n')); process.exit(1); }
const list = '  ' + out.map(r => JSON.stringify(r)).join(',\n  ');
fs.writeFileSync(path.join(__dirname, '../../assets/web/js/foodlist.js'), `/* Everyday, takeout and restaurant foods (0.134). Made by tools/food-list/build.cjs from foods.txt; edit that, not this.
   [name, amount, unit, kcal, protein, carbs, fat, fiber, sugar, sodium, estimate, grams, other units, other words]
   estimate: 1 when kitchens differ, so it is always shown as "about". */
(function (root) {
  'use strict';
  var LIST = [
${list}
  ];
  if (typeof module === 'object' && module.exports) module.exports = LIST;
  root.LumenFoodList = LIST;
})(this);
`);
if (process.argv[3]) for (const id in used) console.log(id, names[id], '<-', used[id].join('; '));
console.log(out.length + ' foods');
