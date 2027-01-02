/* The name a food goes by on screen (Everett, Jan 1 2027: "food names are too long ... just Huel"). The saved name, its
   numbers and the log never change; only what is drawn does.
     short(x)        "Huel Cookies & Cream Drink - Black Edition" -> "Huel"
     kind(x, foods)  what tells it from your other foods of that short name -> "Cookies & Cream"
     amount(qty, unit)  "1 serving (1 bottle (500 ml))" -> "1 bottle"
   A name someone gave a food (renamed, a recipe) is theirs and is never cut. Pure logic only: app.js draws it. */
(function (root) {
  'use strict';
  var FY = root.LumenFoodDay || (typeof require === 'function' ? require('./foodday.js') : null);
  var FIT = 22; // what fits on one line beside a number
  // The shop, not the food.
  var SHOP = /\b(?:kirkland(?: signature)?|great value|trader joe['’]?s|good (?:&|and) gather|market pantry|365(?: by)?(?: whole foods(?: market)?| everyday value)?|whole foods(?: market)?|member['’]?s mark|simple truth(?: organic)?|kroger|safeway|signature select|o organics|happy belly|amazon fresh|archer farms|favorite day|equate|up ?(?:&|and) ?up|aldi|publix|wegmans|h-?e-?b|meijer|sprouts)\b/gi;
  // Words on the package that say nothing about which food it is.
  var PACK = /^(?:organic|natural|naturally|all-natural|original|classic|premium|gourmet|authentic|traditional|homestyle|artisan|signature|select|choice|grade|grande|venti|tall|large|medium|small|extra|jumbo|size|family|value|pack|packs|package|packaged|edition|ready-to-drink|ready-to-eat|ready|to|drink|rtd|bottle|bottled|can|canned|nutrition|nutritional|nutritionally|complete|flavor|flavour|flavored|flavoured|artificially|improved|gluten-free|gluten|free|non-gmo|gmo|vegan|nonfat|non-fat|lowfat|low-fat|low|fat|fat-free|reduced|reduced-fat|lite|light|unsweetened|sweetened|unsalted|lightly|salted|boneless|skinless|fresh|frozen|cooked|uncooked|raw|roasted|baked|broilers|fryers|broiler|fryer|only|prepared|commercially|enriched|unenriched|fortified|plain|any|kind|brand|inc|llc|usda|meat|creamy|crunchy|smooth|thick|thin|sliced|shredded|style|whole|grains?|multigrain|seeds?|boxed|homemade)$/i;
  var LINK = /^(?:with|w\/|and|&|or|in|of|from|for|the|a|an|by|plus|\+|-|–|—|\/|\|)$/i, NUMBER = /^[~≈]?\d[\d.,/]*(?:%|g|mg|kg|oz|fl|ml|l|lb|lbs|ct|cal|kcal|x\d+)?$/i, UNIT = /^(?:g|mg|oz|fl|ml|lb|lbs|ct|count|cal|calories|kcal|servings?)$/i;
  var TASTE = /^(?:chocolate|vanilla|strawberry|banana|blueberry|raspberry|blackberry|berry|berries|mixed|cherry|peach|mango|pineapple|coconut|caramel|mocha|coffee|espresso|latte|mint|cookies|cookie|cream|dough|brownie|fudge|birthday|cinnamon|maple|lemon|lime|orange|citrus|watermelon|grape|apple|pumpkin|spice|salted|dark|milk|white|double|triple|rich|swirl|chip|chips|crunch|sea|salt|honey|unflavored|unflavoured|tropical|fruit|punch)$/i;
  function tidy(n) { return String(n || '').replace(/[®™©]/g, '').replace(/\s+/g, ' ').trim(); }
  function bare(n) { // the words that could be the food, in order
    return tidy(tidy(n).replace(/\([^()]*(?:\([^()]*\)[^()]*)*\)/g, ' ').replace(SHOP, ' ')).replace(/\b(ice|sour|whipped) (cream)\b/gi, '$1_$2').replace(/\bcream cheese\b/gi, function (t) { return t.replace(' ', '_'); }).split(/[\s,;|]+|\s+[-–—]\s+/).filter(function (w) { return w && !/^[-–—/|]+$/.test(w); });
  }
  function mine(x) { return !!(x && (x.recipe || Array.isArray(x.was) && x.was.length)); } // a name the person chose
  function cap(w) { return w.charAt(0).toUpperCase() + w.slice(1); }
  function cutAt(list, max) {
    var out = [], len = 0; for (var i = 0; i < list.length && out.length < 4; i++) { if (out.length && len + 1 + list[i].length > max) break; len += (out.length ? 1 : 0) + list[i].length; out.push(list[i]); }
    while (out.length > 1 && LINK.test(out[out.length - 1])) out.pop();
    return out.join(' ');
  }
  var KNOWN = new Map(); // drawn in long lists, so each name is worked out once
  function short(x) {
    var n = typeof x === 'string' ? x : x && x.name; if (x && typeof x === 'object' && mine(x)) return tidy(n);
    if (!KNOWN.has(n)) { if (KNOWN.size > 3000) KNOWN.clear(); KNOWN.set(n, work(n)); } return KNOWN.get(n);
  }
  function work(x) {
    var name = tidy(x).replace(/ meal replacement(?= \S)/i, '').replace(/, (?:small|medium|large|plain|raw|cooked)$/i, ''); if (!name) return name;
    if (FY.huelDrink(FY.words(name))) return 'Huel';
    if (name.length <= FIT) return name;
    // "Chicken, broilers or fryers, breast, cooked" is how a food table writes chicken breast.
    var seg = tidy(name.replace(/\([^()]*\)/g, ' ').replace(SHOP, ' ')).split(/\s*,\s*/).filter(Boolean), table = seg.length > 2 && seg[0].split(' ').length < 3 && pick(bare(seg[0]), true).join(' ');
    if (table) {
      var add = seg.slice(1).filter(function (t) { return !LINK.test(t.split(' ')[0]); }).map(function (t) { return pick(bare(t), true); }).filter(function (l) { return l.length === 1 && !LINK.test(l[0]) && !/^(?:regular|farmed|wild|fluid|heat|dry|moist|lean|boiled|fried|broiled|grilled|boxed|homemade|added|without|skin|bone|all|usual|average|milkfat)$/i.test(l[0]) && table.toLowerCase().indexOf(l[0].toLowerCase()) < 0; })[0];
      return cap(!add ? table.toLowerCase() : CUT.test(add[0]) ? table + ' ' + add[0].toLowerCase() : add[0] + ' ' + table.toLowerCase());
    }
    var keep = pick(bare(name)), plain;
    // The flavor goes unless it is most of what there is ("chocolate chip cookies"), and a stray "&" goes with it.
    plain = keep.filter(function (t, k) { return k === 0 && !LINK.test(t) || !TASTE.test(t) && !(LINK.test(t) && (!keep[k + 1] || TASTE.test(keep[k + 1]) || TASTE.test(keep[k - 1]))); });
    if (plain.length > 1) keep = plain; while (keep.length && LINK.test(keep[0])) keep.shift();
    if (!keep.length) keep = bare(name).length ? bare(name) : name.split(' ');
    var out = keep.join(' ').length <= 30 && keep.length < 6 ? keep.join(' ') : cutAt(keep, 25); while (LINK.test(out.split(' ').pop()) && out.indexOf(' ') > 0) out = out.slice(0, out.lastIndexOf(' '));
    return cap((out.length > 30 ? out.slice(0, 29).trim() + '…' : out).replace(/_/g, ' '));
  }
  var CUT = /^(?:breast|breasts|thighs?|wings?|legs?|drumsticks?|loin|tenderloin|chops?|ribs?|patty|patties|fillets?|yolks?|juice|sauce|salad|sausage|bacon)$/i;
  function pick(all, table) { // without the package, the amounts and what comes "with" it
    var keep = [], i, w;
    for (i = 0; i < all.length; i++) {
      w = all[i]; if (/^(?:with|w\/|or)$/i.test(w) && keep.length) break;
      if (NUMBER.test(w) || UNIT.test(w) && i && NUMBER.test(all[i - 1]) || PACK.test(w)) continue;
      if (LINK.test(w) && !(!table && /^(?:and|&)$/i.test(w) && keep.length)) continue;
      keep.push(w);
    }
    return keep;
  }
  /* Your other foods with the same short name, and the words only this one has. Nothing when it is alone. */
  function kind(x, foods) {
    if (!x) return ''; var s = short(x), k = s.toLowerCase(), name = tidy(x.name), twins = (foods || []).filter(function (o) { return o && !o.del && o.id !== x.id && tidy(o.name).toLowerCase() !== name.toLowerCase() && short(o).toLowerCase() === k; });
    if (!twins.length) return '';
    var low = function (n) { return bare(n).map(function (w) { return w.toLowerCase(); }); }, others = twins.map(function (o) { return low(o.name); }), own = low(s), list = bare(name);
    var left = list.filter(function (w) { var l = w.toLowerCase(); return LINK.test(w) || own.indexOf(l) < 0 && !others.every(function (o) { return o.indexOf(l) >= 0; }); }), fine = left.filter(function (w) { return !PACK.test(w) && !NUMBER.test(w); });
    var trim = function (l) { l = l.slice(); while (l.length && LINK.test(l[0])) l.shift(); while (l.length && LINK.test(l[l.length - 1])) l.pop(); return l.join(' ').replace(/_/g, ' '); }, out = trim(fine);
    // Two that differ only in the package ("bottle", "500 ml") say that; the plain one of the two says its full name.
    var clash = function (t) { return twins.some(function (o) { var h = ' ' + low(o.name).join(' ').replace(/_/g, ' ') + ' '; return h.indexOf(' ' + t.toLowerCase() + ' ') >= 0; }); };
    if (!out || clash(out)) out = trim(left); if (!out || clash(out)) out = name.toLowerCase().indexOf(s.toLowerCase() + ' ') === 0 ? name.slice(s.length + 1) : name;
    return out.length > 34 && out !== name ? out.slice(0, 33).trim() + '…' : out;
  }
  // The short name with its kind, for a place that has room for one line only: a message, a spoken label.
  function foodName(x) { return x && x.name; }
  function whole(x, foods) { var k = kind(x, foods), s = short(x); return !k ? s : k === tidy(foodName(x)) ? k : s + ', ' + k; }
  // How a package says its serving, in the words on the front: [amount, unit].
  function amount(qty, unit) {
    var u = tidy(unit), m = /^servings? ?\((.+)\)$/i.exec(u), q = qty == null || qty === '' ? null : +qty; if (!m) return [q, u];
    var in1 = /^(\d+(?:\.\d+)?|one|a|an) +([a-z][a-z -]*?)(?: ?\(.*\))?$/i.exec(m[1].trim()); if (!in1) return [q, u.replace(/ ?\(.*$/, '')];
    var n = /^\d/.test(in1[1]) ? +in1[1] : 1, t = in1[2].trim().replace(/s$/, function () { return n > 1 && !/ss$/i.test(in1[2].trim()) ? '' : 's'; });
    return [q == null ? n : Math.round(q * n * 100) / 100, t];
  }
  // One of the thing itself is not worth a word beside its name.
  function one(qty, unit) { var a = amount(qty, unit); return (a[0] == null || a[0] === 1) && (!a[1] || /^(?:serving|bottle|can|bar|shake|pack|packet|package|pouch|container|carton|item|piece|meal|snack|big meal|each|unit|burger|sandwich|taco|cookie|muffin|bowl|wrap|dish|plate)s?(?: \(.*)?$/i.test(a[1])); }

  // A supplement or medicine keeps its name and strength, and loses what comes with it. Two that would read the same stay whole.
  // The form goes too ("10 mg tablet"): the dose beside it says it.
  function pillCut(n) {
    var t = noForm(tidy(n)); if (t.length <= 24) return t;
    var c = tidy(t.replace(/[®™]/g, '').replace(/\([^()]*\)/g, ' ').replace(/\s(?:with|w\/|plus)\s.*$/i, '').replace(/(?:,| [-–|])\s.*$/, ''));
    c = noForm(c); return c.length > 3 ? c : t;
  }
  function noForm(t) { var c = t.replace(/[\s,]+(?:oral\s+)?(?:tablets?|tabs?|capsules?|caps?|softgels?|caplets?)$/i, ''); return c.length > 3 ? c : t; }
  function pill(n, all) {
    var c = pillCut(n), t = tidy(n).toLowerCase();
    return (all || []).some(function (o) { return o && tidy(o.name).toLowerCase() !== t && pillCut(o.name).toLowerCase() === c.toLowerCase(); }) ? tidy(n) : c;
  }

  var api = { pill: pill,  short: short, kind: kind, whole: whole, amount: amount, one: one };
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.LumenFoodName = api;
})(typeof window !== 'undefined' ? window : globalThis);
