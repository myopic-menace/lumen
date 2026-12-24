/* Lumen food basics: a small built-in list of everyday foods and drinks (rounded USDA averages for a common
   serving), suggestions while typing, a ranking that puts the plain food before branded variations, and
   typical caffeine for drinks found by name when a label doesn't give it.

   Nothing here goes online. Your own foods come first; the basics fill in when you haven't logged a food
   before; online search (USDA and Open Food Facts) is still one tap away for anything else. */
(function (root) {
  'use strict';

  // [name, qty, unit, kcal, protein g, carbs g, fat g, fiber g, sugar g, sodium mg, caffeine mg, other words to match]
  var B = [
    ['Egg, large', 1, 'egg', 72, 6.3, 0.4, 4.8, 0, 0.2, 71, 0, 'eggs boiled hard'],
    ['Eggs, scrambled', 2, 'eggs', 182, 12.2, 2, 13.4, 0, 1.6, 290, 0, 'egg'],
    ['Egg, fried', 1, 'egg', 90, 6.3, 0.4, 6.8, 0, 0.2, 95, 0, 'eggs'],
    ['Egg whites', 0.5, 'cup', 63, 13.2, 0.9, 0.2, 0, 0.9, 200, 0, 'egg white'],
    ['Milk, 2%', 1, 'cup', 122, 8.1, 11.7, 4.8, 0, 12.3, 115, 0, 'reduced fat'],
    ['Milk, whole', 1, 'cup', 149, 7.7, 11.7, 7.9, 0, 12.3, 105, 0, ''],
    ['Milk, skim', 1, 'cup', 83, 8.3, 12.2, 0.2, 0, 12.5, 103, 0, 'nonfat fat free'],
    ['Almond milk, unsweetened', 1, 'cup', 30, 1, 1, 2.5, 0.5, 0, 170, 0, ''],
    ['Oat milk', 1, 'cup', 120, 3, 16, 5, 2, 7, 100, 0, ''],
    ['Greek yogurt, plain nonfat', 170, 'g', 100, 17.3, 6.1, 0.7, 0, 5.5, 61, 0, 'yoghurt'],
    ['Greek yogurt, plain whole milk', 170, 'g', 165, 15.3, 6.7, 8.5, 0, 6.8, 60, 0, 'yoghurt full fat'],
    ['Yogurt, vanilla low fat', 170, 'g', 145, 8.4, 23.5, 2.1, 0, 23.5, 112, 0, 'yoghurt'],
    ['Cottage cheese, 2%', 0.5, 'cup', 92, 11.8, 4.8, 2.6, 0, 4, 348, 0, ''],
    ['Cheddar cheese', 1, 'oz', 113, 7, 0.4, 9.3, 0, 0.1, 174, 0, 'cheese'],
    ['Mozzarella, part skim', 1, 'oz', 71, 6.9, 0.8, 4.5, 0, 0.3, 175, 0, 'cheese'],
    ['String cheese', 1, 'stick', 80, 7, 1, 5.5, 0, 0, 200, 0, 'cheese'],
    ['Butter', 1, 'tbsp', 102, 0.1, 0, 11.5, 0, 0, 91, 0, ''],
    ['Cream cheese', 1, 'tbsp', 51, 0.9, 0.8, 5, 0, 0.5, 46, 0, ''],
    ['Half and half', 1, 'tbsp', 20, 0.5, 0.6, 1.7, 0, 0.6, 6, 0, 'creamer cream coffee'],
    ['Ice cream, vanilla', 0.5, 'cup', 137, 2.3, 15.6, 7.3, 0.5, 14, 53, 0, ''],
    ['Bread, white', 1, 'slice', 67, 1.9, 12.7, 0.8, 0.6, 1.4, 123, 0, 'toast'],
    ['Bread, whole wheat', 1, 'slice', 81, 4, 13.8, 1.1, 1.9, 1.4, 146, 0, 'toast wholemeal'],
    ['Bagel, plain', 1, 'bagel', 270, 10.5, 53, 1.6, 2.3, 5.4, 450, 0, ''],
    ['English muffin', 1, 'muffin', 134, 5.1, 26, 1, 1.5, 2, 242, 0, ''],
    ['Tortilla, flour', 1, 'tortilla (8 in)', 146, 3.9, 24, 3.6, 1.7, 0.9, 360, 0, 'wrap'],
    ['Tortilla, corn', 1, 'tortilla', 57, 1.5, 11.6, 0.7, 1.6, 0.2, 10, 0, ''],
    ['Rice, white, cooked', 1, 'cup', 205, 4.3, 44.5, 0.4, 0.6, 0.1, 2, 0, ''],
    ['Rice, brown, cooked', 1, 'cup', 218, 4.5, 45.8, 1.6, 3.5, 0.7, 10, 0, ''],
    ['Pasta, cooked', 1, 'cup', 220, 8.1, 43, 1.3, 2.5, 0.8, 1, 0, 'spaghetti noodles penne'],
    ['Oatmeal, cooked with water', 1, 'cup', 166, 5.9, 28, 3.6, 4, 0.6, 9, 0, 'porridge oats'],
    ['Oats, rolled, dry', 0.5, 'cup', 150, 5, 27, 2.5, 4, 1, 0, 0, 'oatmeal'],
    ['Quinoa, cooked', 1, 'cup', 222, 8.1, 39.4, 3.6, 5.2, 1.6, 13, 0, ''],
    ['Cereal, corn flakes', 1, 'cup', 100, 2, 24, 0.1, 0.9, 2.8, 200, 0, ''],
    ['Popcorn, air-popped', 3, 'cups', 93, 3, 18.6, 1.1, 3.5, 0.2, 2, 0, ''],
    ['Crackers, saltine', 5, 'crackers', 63, 1.4, 11, 1.3, 0.4, 0.2, 140, 0, ''],
    ['Pancake', 1, 'pancake (6 in)', 175, 4.9, 21.8, 7.5, 1.2, 4, 338, 0, 'pancakes'],
    ['Chicken breast, cooked', 4, 'oz', 187, 35, 0, 4, 0, 0, 83, 0, 'grilled'],
    ['Chicken thigh, cooked', 4, 'oz', 200, 27.8, 0, 9.2, 0, 0, 106, 0, ''],
    ['Ground beef, 85% lean, cooked', 4, 'oz', 280, 29, 0, 17.3, 0, 0, 81, 0, 'hamburger mince'],
    ['Ground turkey, 93% lean, cooked', 4, 'oz', 239, 30.4, 0, 13, 0, 0, 102, 0, ''],
    ['Steak, sirloin, cooked', 4, 'oz', 244, 34, 0, 11, 0, 0, 64, 0, 'beef'],
    ['Salmon, cooked', 4, 'oz', 233, 25, 0, 13.8, 0, 0, 68, 0, 'fish'],
    ['Tuna, canned in water', 3, 'oz', 99, 21.7, 0, 0.7, 0, 0, 287, 0, 'fish'],
    ['Shrimp, cooked', 4, 'oz', 112, 27, 0.2, 0.3, 0, 0, 126, 0, 'prawns'],
    ['Bacon', 2, 'slices', 87, 5.9, 0.2, 6.7, 0, 0, 275, 0, ''],
    ['Deli turkey', 2, 'oz', 60, 10, 2, 1, 0, 1, 500, 0, 'lunch meat sliced'],
    ['Tofu, firm', 0.5, 'cup', 181, 21.8, 3.5, 11, 2.9, 0.8, 18, 0, ''],
    ['Black beans, cooked', 0.5, 'cup', 114, 7.6, 20.4, 0.5, 7.5, 0.3, 1, 0, 'beans'],
    ['Chickpeas, cooked', 0.5, 'cup', 134, 7.3, 22.5, 2.1, 6.2, 3.9, 6, 0, 'garbanzo'],
    ['Lentils, cooked', 0.5, 'cup', 115, 8.9, 20, 0.4, 7.8, 1.8, 2, 0, ''],
    ['Peanut butter', 2, 'tbsp', 188, 7.7, 7, 16.1, 1.9, 3, 147, 0, ''],
    ['Almonds', 1, 'oz', 164, 6, 6.1, 14.2, 3.5, 1.2, 0, 0, 'nuts'],
    ['Walnuts', 1, 'oz', 185, 4.3, 3.9, 18.5, 1.9, 0.7, 1, 0, 'nuts'],
    ['Cashews', 1, 'oz', 157, 5.2, 8.6, 12.4, 0.9, 1.7, 3, 0, 'nuts'],
    ['Whey protein powder', 1, 'scoop', 120, 24, 3, 1.5, 0, 2, 100, 0, 'protein shake'],
    ['Hummus', 2, 'tbsp', 50, 2.4, 4.3, 2.9, 1.8, 0.1, 114, 0, ''],
    ['Apple', 1, 'medium', 95, 0.5, 25, 0.3, 4.4, 18.9, 2, 0, ''],
    ['Banana', 1, 'medium', 105, 1.3, 27, 0.4, 3.1, 14.4, 1, 0, ''],
    ['Orange', 1, 'medium', 62, 1.2, 15.4, 0.2, 3.1, 12.2, 0, 0, ''],
    ['Strawberries', 1, 'cup', 49, 1, 11.7, 0.5, 3, 7.4, 2, 0, 'berries'],
    ['Blueberries', 1, 'cup', 84, 1.1, 21.4, 0.5, 3.6, 14.7, 1, 0, 'berries'],
    ['Raspberries', 1, 'cup', 64, 1.5, 14.7, 0.8, 8, 5.4, 1, 0, 'berries'],
    ['Grapes', 1, 'cup', 104, 1.1, 27.3, 0.2, 1.4, 23.4, 3, 0, ''],
    ['Avocado', 0.5, 'avocado', 120, 1.5, 6.4, 11, 5, 0.5, 5, 0, ''],
    ['Pineapple', 1, 'cup', 82, 0.9, 21.6, 0.2, 2.3, 16.3, 2, 0, ''],
    ['Watermelon', 1, 'cup', 46, 0.9, 11.5, 0.2, 0.6, 9.4, 2, 0, ''],
    ['Mango', 1, 'cup', 99, 1.4, 24.7, 0.6, 2.6, 22.5, 2, 0, ''],
    ['Pear', 1, 'medium', 101, 0.6, 27, 0.2, 5.5, 17.4, 2, 0, ''],
    ['Raisins', 1, 'small box', 129, 1.3, 34, 0.2, 1.6, 25, 5, 0, ''],
    ['Broccoli, cooked', 1, 'cup', 55, 3.7, 11.2, 0.6, 5.1, 2.2, 64, 0, ''],
    ['Spinach, raw', 2, 'cups', 14, 1.7, 2.2, 0.2, 1.3, 0.3, 47, 0, 'salad greens'],
    ['Romaine lettuce', 2, 'cups', 16, 1.2, 3.1, 0.3, 2, 1.1, 8, 0, 'salad greens'],
    ['Carrot', 1, 'medium', 25, 0.6, 5.8, 0.1, 1.7, 2.9, 42, 0, 'carrots'],
    ['Sweet potato, baked', 1, 'medium', 103, 2.3, 23.6, 0.2, 3.8, 7.4, 41, 0, ''],
    ['Potato, baked', 1, 'medium', 161, 4.3, 36.6, 0.2, 3.8, 2, 17, 0, ''],
    ['French fries', 1, 'medium order', 365, 4, 48, 17, 4.4, 0.3, 246, 0, 'chips fries'],
    ['Green beans, cooked', 1, 'cup', 44, 2.4, 9.9, 0.4, 4, 4.5, 1, 0, ''],
    ['Bell pepper', 1, 'medium', 37, 1.2, 7.2, 0.4, 2.5, 5, 5, 0, 'peppers'],
    ['Tomato', 1, 'medium', 22, 1.1, 4.8, 0.2, 1.5, 3.2, 6, 0, ''],
    ['Cucumber', 1, 'cup', 16, 0.7, 3.8, 0.1, 0.5, 1.7, 2, 0, ''],
    ['Pizza, cheese', 1, 'slice (14 in)', 285, 12.2, 35.7, 10.4, 2.5, 3.8, 640, 0, ''],
    ['Pizza, pepperoni', 1, 'slice (14 in)', 313, 13, 35.5, 13.2, 2.5, 3.6, 700, 0, ''],
    ['Cheeseburger', 1, 'small burger', 300, 15, 33, 12, 2, 7, 720, 0, 'burger hamburger'],
    ['Chicken nuggets', 6, 'pieces', 270, 15, 16, 16, 1, 0, 520, 0, ''],
    ['Chicken noodle soup', 1, 'cup', 62, 3.2, 7.3, 2.4, 0.5, 0.7, 865, 0, ''],
    ['Potato chips', 1, 'oz', 152, 1.8, 14.9, 9.8, 1.2, 0.1, 147, 0, 'crisps'],
    ['Tortilla chips', 1, 'oz', 140, 2, 18, 7, 1.5, 0.2, 120, 0, ''],
    ['Dark chocolate, 70-85%', 1, 'oz', 170, 2.2, 13, 12.1, 3.1, 6.8, 6, 23, 'chocolate'],
    ['Milk chocolate bar', 1, 'bar (1.55 oz)', 235, 3.3, 25.6, 13.1, 1.5, 22.3, 34, 9, 'chocolate candy'],
    ['Chocolate chip cookie', 1, 'cookie', 78, 0.9, 10.4, 3.9, 0.3, 5.5, 58, 0, 'cookies'],
    ['Granola bar', 1, 'bar', 120, 2, 20, 4, 1, 7, 75, 0, ''],
    ['Pretzels', 1, 'oz', 108, 2.9, 22.5, 0.8, 0.9, 0.8, 350, 0, ''],
    ['Honey', 1, 'tbsp', 64, 0.1, 17.3, 0, 0, 17.2, 1, 0, ''],
    ['Sugar', 1, 'tsp', 16, 0, 4.2, 0, 0, 4.2, 0, 0, ''],
    ['Jam', 1, 'tbsp', 56, 0.1, 13.8, 0, 0.2, 9.7, 6, 0, 'jelly'],
    ['Olive oil', 1, 'tbsp', 119, 0, 0, 13.5, 0, 0, 0, 0, 'oil'],
    ['Mayonnaise', 1, 'tbsp', 94, 0.1, 0.1, 10.3, 0, 0.1, 88, 0, 'mayo'],
    ['Ketchup', 1, 'tbsp', 17, 0.2, 4.7, 0, 0.1, 3.6, 154, 0, ''],
    ['Ranch dressing', 2, 'tbsp', 129, 0.4, 1.8, 13.4, 0, 1.4, 270, 0, 'salad dressing'],
    ['Coffee, brewed', 1, 'cup (8 fl oz)', 2, 0.3, 0, 0, 0, 0, 5, 95, 'drip black'],
    ['Espresso', 1, 'shot', 3, 0.1, 0.5, 0.1, 0, 0, 4, 63, 'coffee'],
    ['Latte, 2% milk', 1, 'grande (16 fl oz)', 190, 13, 19, 7, 0, 17, 170, 150, 'coffee'],
    ['Cappuccino, 2% milk', 1, 'tall (12 fl oz)', 120, 8, 12, 4.5, 0, 10, 115, 130, 'coffee'],
    ['Cold brew', 1, 'grande (16 fl oz)', 5, 0.3, 0, 0, 0, 0, 15, 200, 'coffee iced'],
    ['Iced coffee, black', 1, 'grande (16 fl oz)', 5, 0.3, 1, 0, 0, 0, 10, 165, ''],
    ['Decaf coffee', 1, 'cup (8 fl oz)', 2, 0.2, 0, 0, 0, 0, 5, 2, 'decaffeinated'],
    ['Black tea', 1, 'cup (8 fl oz)', 2, 0, 0.7, 0, 0, 0, 7, 47, 'tea'],
    ['Green tea', 1, 'cup (8 fl oz)', 2, 0.5, 0, 0, 0, 0, 2, 28, 'tea'],
    ['Matcha', 1, 'tsp powder', 6, 0.6, 0.8, 0.1, 0.8, 0, 1, 70, 'tea'],
    ['Herbal tea', 1, 'cup (8 fl oz)', 2, 0, 0.5, 0, 0, 0, 2, 0, 'tea chamomile peppermint'],
    ['Cola', 1, 'can (12 fl oz)', 140, 0, 39, 0, 0, 39, 45, 34, 'soda coke pop'],
    ['Diet cola', 1, 'can (12 fl oz)', 0, 0, 0, 0, 0, 0, 40, 46, 'soda coke zero pop'],
    ['Energy drink', 1, 'can (16 fl oz)', 210, 0, 54, 0, 0, 54, 370, 160, ''],
    ['Energy drink, zero sugar', 1, 'can (12 fl oz)', 10, 0, 2, 0, 0, 0, 0, 200, 'sugar free'],
    ['Energy drink, small can', 1, 'can (8.4 fl oz)', 110, 0.7, 28, 0, 0, 27, 105, 80, ''],
    ['Orange juice', 1, 'cup', 112, 1.7, 25.8, 0.5, 0.5, 20.8, 2, 0, 'oj'],
    ['Apple juice', 1, 'cup', 114, 0.2, 28, 0.3, 0.5, 24, 10, 0, ''],
    ['Sports drink', 1, 'bottle (20 fl oz)', 140, 0, 36, 0, 0, 34, 270, 0, 'electrolyte'],
    ['Sparkling water', 1, 'can (12 fl oz)', 0, 0, 0, 0, 0, 0, 0, 0, 'seltzer'],
    ['Beer', 1, 'can (12 fl oz)', 153, 1.6, 12.6, 0, 0, 0, 14, 0, ''],
    ['Wine, red', 1, 'glass (5 fl oz)', 125, 0.1, 3.8, 0, 0, 0.9, 6, 0, '']
  ];
  var K = ['kcal', 'protein', 'carbs', 'fat', 'fiber', 'sugar', 'sodium', 'caffeine'];
  var BASICS = B.map(function (r, i) {
    var o = { id: 'b' + i, name: r[0], qty: r[1], unit: r[2], db: 'Lumen basics', words: (r[0] + ' ' + (r[11] || '')).toLowerCase() };
    K.forEach(function (k, j) { var v = r[3 + j]; if (k === 'caffeine' ? v > 0 : true) o[k] = v; });
    return o;
  });

  // Typical caffeine by drink name, for a food or label that doesn't give it. Sizes in fl oz where the name says.
  var CAF = [
    [/\bdecaf|\bcaffeine[- ]free\b/, 0], [/\bcoffee ?(cake|mate)\b|\bghost (pepper|chili)|^(?!.*\b(with|and)\b).*\bcreamer\b/, 0], [/\b(herbal|chamomile|peppermint|rooibos)\b/, 0],
    [/\b(bang|reign)\b/, 300], [/\b(celsius|ghost|c4|alani|prime energy|5.hour)\b/, 200],
    [/\bred ?bull\b/, 80], [/\b(monster|rockstar|nos|full throttle)\b/, 160],
    [/\benergy (drink|shot)\b/, 160], [/\bpre.?workout\b/, 200],
    [/\bcold brew\b/, 200], [/\bespresso|\bdoppio\b/, 63], [/\b(latte|cappuccino|americano|flat white|mocha|macchiato|cortado)\b/, 130],
    [/\b(iced )?coffee\b/, 95], [/\bmatcha\b/, 70], [/\bgreen tea\b/, 28], [/\b(black tea|chai|earl grey|english breakfast)\b/, 47], [/\biced tea\b/, 25],
    [/\b(mountain dew)\b/, 54], [/\b(diet coke|coke zero|diet cola)\b/, 46], [/\b(coke|cola|pepsi|dr\.? pepper)\b/, 34]
  ];
  // { mg, guess: true } when the name says caffeine is likely and how much; null when the name says nothing.
  function cafGuess(name) {
    var n = String(name || '').toLowerCase();
    for (var i = 0; i < CAF.length; i++) if (CAF[i][0].test(n)) return { mg: CAF[i][1], guess: true };
    return null;
  }

  function norm(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9%.\s-]/g, ' ').replace(/\s+/g, ' ').trim(); }
  function words(q) { return norm(q).split(' ').filter(Boolean); }
  // How well a name answers the typed words: 0 for no match. Every word must start a word of the name (or of its
  // extra words) for a match; the whole name, the start of it, and a short name score higher.
  function score(q, name, extra) {
    var w = words(q);
    if (!w.length) return 0;
    var n = norm(name), hay = (' ' + n + ' ' + norm(extra || '') + ' ').replace(/[,()-]/g, ' ');
    for (var i = 0; i < w.length; i++) {
      var stem = w[i].length > 3 ? w[i].replace(/(es|s)$/, '') : w[i];
      if (hay.indexOf(' ' + stem) < 0) return 0;
    }
    var qq = w.join(' '), s = 10;
    if (n === qq) s += 100;
    else if (n.indexOf(qq) === 0) s += 60;
    else if (n.indexOf(w[0]) === 0) s += 25;
    if (n.split(/[ ,]+/).every(function (x) { return !x || w.some(function (y) { return x.indexOf(y.replace(/(es|s)$/, '')) === 0; }); })) s += 30;  // nothing extra
    s -= Math.min(20, n.length / 4);
    return Math.max(1, s);   // any match beats no match, however long the name
  }

  // Suggestions while typing: your own foods (more weight the more you log them), then the basics, then
  // nothing else. mine: saved food items. Returns { mine: [...], basics: [...] }, at most n in all.
  function suggest(q, mine, n) {
    n = n || 8;
    var seen = {}, out = { mine: [], basics: [] };
    if (norm(q).length < 2) return out;
    // "2 eggs": the amount in front is not part of the name, unless a name really starts with it ("2% milk").
    var amt = /^(\d+(?:\.\d+)?|\d\/\d|an?|one|two|three|four|five|six|half an?)\s+(?:of\s+)?(\D.*)$/i.exec(String(q).trim());
    if (amt && !(mine || []).concat(BASICS).some(function (x) { return score(q, x.name, x.words); })) q = amt[2];
    if (norm(q).length < 2) return out;
    (mine || []).map(function (x) { var s = score(q, x.name); return { x: x, s: s ? s + 40 + Math.min(30, (x.uses || 0) * 3) + (x.fav ? 20 : 0) : 0 }; })
      .filter(function (o) { return o.s > 0; }).sort(function (a, b) { return b.s - a.s; }).slice(0, n)
      .forEach(function (o) { seen[norm(o.x.name)] = 1; out.mine.push(o.x); });
    BASICS.map(function (x) { return { x: x, s: score(q, x.name, x.words) }; })
      .filter(function (o) { return o.s > 0 && !seen[norm(o.x.name)]; }).sort(function (a, b) { return b.s - a.s; })
      .slice(0, Math.max(0, n - out.mine.length)).forEach(function (o) { out.basics.push(o.x); });
    return out;
  }

  // Online results, best answer first. Names that hold every typed word come first. Then:
  // - a plain food ("banana", "greek yogurt") puts the generic entry (USDA, FatSecret generic) first;
  // - a brand or chain in the words ("chobani", "mcdonalds big mac") puts that brand's current items first,
  //   ahead of USDA's 2019-era restaurant list (SR Legacy);
  // - FatSecret (current menus) and recent USDA branded labels get a small lift, Open Food Facts products by how
  //   often people scan them, US products over imported ones. Closer, shorter names beat long ones; ties keep order.
  function key(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]/g, ''); }
  function brandHit(qw, brand) {
    var b = key(brand);
    if (b.length < 3) return false;
    return qw.some(function (w) { w = key(w); return w.length >= 3 && (b.indexOf(w) === 0 || w.indexOf(b) === 0); });
  }
  // Branded items are scored on their name without the brand in front. When the words name the brand
  // ("taco bell crunchwrap"), the rest of the words are matched against the rest of the name; FatSecret's menu
  // items ("McDonald's Big Mac") are matched without the chain's name, so "big mac" finds them as exact answers.
  function nameScore(q, x) {
    var full = score(q, x.name, x.brand);
    if (!full) return 0;
    var n = String(x.name || ''), b = String(x.brand || '');
    if (!b || n.toLowerCase().indexOf(b.toLowerCase()) !== 0 || n.length <= b.length + 1) return full;
    var rest = n.slice(b.length).replace(/^[\s,:-]+/, ''), qw = words(q), left = qw.filter(function (w) { return !brandHit([w], b); });
    if (left.length < qw.length) return left.length ? Math.max(full, score(left.join(' '), rest, b) + 10) : full;
    return /fatsecret/i.test(x.db || '') ? Math.max(full, score(q, rest, b)) : full;
  }
  function rankOnline(q, list) {
    list = list || [];
    var qw = words(q), branded = list.some(function (x) { return x.brand && brandHit(qw, x.brand); });
    // A current branded or restaurant item that answers every word: then USDA's old named entries go after it.
    var current = list.some(function (x) {
      var now = x.brand && !/usda/i.test(x.db || '') || /fatsecret/i.test(x.db || '') && x.kind === 'Branded';
      return now && nameScore(q, x) > 0;
    });
    var newest = new Date().getFullYear();
    return list.map(function (x, i) {
      var s = nameScore(q, x), b = 0, db = String(x.db || ''), kind = String(x.kind || '');
      if (s) {
        var plain = /usda/i.test(db) && kind !== 'Branded' && !x.named && !/,.*\b(brand|inc\.?)\b/i.test(x.name) || /fatsecret/i.test(db) && kind === 'Generic';
        if (branded) {
          if (x.brand && brandHit(qw, x.brand)) b += 20;
          if (/usda/i.test(db) && kind === 'SR Legacy') b -= 10;
        } else if (plain) b += 15;
        if (/fatsecret/i.test(db)) b += 6;
        if (/usda/i.test(db) && kind === 'Branded' && x.year >= newest - 3) b += 4;
        if (/open food facts/i.test(db)) b += Math.min(8, Math.log(1 + (x.scans || 0)) / Math.LN2 * 1.5) + (x.us ? 4 : x.scans ? 0 : -4);
      }
      return { x: x, s: s ? Math.max(1, s + b + (x.kcal !== undefined ? 2 : 0)) : 0, old: x.named && current ? 1 : 0, i: i };
    }).sort(function (a, b) { return (b.s > 0) - (a.s > 0) || a.old - b.old || b.s - a.s || a.i - b.i; }).map(function (o) { return o.x; });
  }

  var api = { BASICS: BASICS, suggest: suggest, rankOnline: rankOnline, score: score, cafGuess: cafGuess };
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.LumenFoods = api;
})(this);
