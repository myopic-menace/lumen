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
    ['Potato chips', 1, 'oz', 152, 1.8, 14.9, 9.8, 1.2, 0.1, 147, 0, 'crisps lays ruffles pringles'],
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
    ['Sports drink', 1, 'bottle (20 fl oz)', 140, 0, 36, 0, 0, 34, 270, 0, 'electrolyte gatorade powerade'],
    ['Sparkling water', 1, 'can (12 fl oz)', 0, 0, 0, 0, 0, 0, 0, 0, 'seltzer'],
    ['Beer', 1, 'can (12 fl oz)', 153, 1.6, 12.6, 0, 0, 0, 14, 0, ''],
    ['Wine, red', 1, 'glass (5 fl oz)', 125, 0.1, 3.8, 0, 0, 0.9, 6, 0, '']
  ];
  var K = ['kcal', 'protein', 'carbs', 'fat', 'fiber', 'sugar', 'sodium', 'caffeine'];
  // The longer list (foodlist.js): takeout, restaurants, dishes. est marks one whose recipe varies, always shown as "about".
  var LIST = root.LumenFoodList || (typeof require === 'function' ? require('./foodlist.js') : []);
  var BASICS = B.map(function (r, i) {
    var o = { id: 'b' + i, name: r[0], qty: r[1], unit: r[2], db: 'Lumen basics', words: (r[0] + ' ' + (r[11] || '')).toLowerCase() };
    K.forEach(function (k, j) { var v = r[3 + j]; if (k === 'caffeine' ? v > 0 : true) o[k] = v; });
    return o;
  });
  LIST.forEach(function (r) {
    var o = { id: 'b' + BASICS.length, name: r[0], qty: r[1], unit: r[2], db: r[10] ? 'Lumen estimate' : 'Lumen basics', words: (r[0].replace(/['’]/g, '') + ' ' + r[13]).toLowerCase(), alt: {} };
    K.slice(0, 7).forEach(function (k, j) { if (r[3 + j] !== null) o[k] = r[3 + j]; });
    if (r[10]) o.est = true;
    if (r[11]) o.grams = r[11];
    String(r[12] || '').split(' ').forEach(function (x) { var y = x.split('='); if (y[1]) { var v = +y[1], part = 1 / Math.round(1 / v); o.alt[y[0]] = Math.abs(v - part) < .004 ? part : v; } });
    BASICS.push(o);
  });
  BASICS.forEach(function (x) { if (!x.alt && /^Pizza/.test(x.name)) x.alt = { pizza: 8, pie: 8, whole: 8 }; });
  // Standard drinks in one helping: a beer logged as food counts as alcohol too.
  BASICS.forEach(function (x) { if (/^(?:Beer|Light beer|IPA or strong beer|Long Island iced tea|Irish coffee|Hard seltzer|Hard cider|Wine, |Cocktail$|Liquor|Cream liqueur|Soju|Drink, any alcohol)/.test(x.name)) { x.drinks = /^Long Island/.test(x.name) ? 2.5 : /^(?:Cream|Soju)/.test(x.name) ? .5 : 1; if (/^Irish/.test(x.name)) x.caffeine = 95; if (!x.alt) x.alt = /^Wine/.test(x.name) ? { bottle: 5, cup: 1.6 } : { pint: 1.33, bottle: 1, glass: 1.33 }; } });

  // Typical caffeine by drink name, for a food or label that doesn't give it. Sizes in fl oz where the name says.
  var CAF = [
    [/\bdecaf|\bcaffeine[- ]free\b/, 0], [/\bcoffee ?(cake|mate)\b|\bghost (pepper|chili)|^(?!.*\b(with|and)\b).*\bcreamer\b/, 0], [/\b(herbal|chamomile|peppermint|rooibos|sleepytime)\b/, 0], [/\b(vanilla bean|strawberry|creme)\b.*\bfrapp/, 0], [/\bdirty chai\b/, 158], [/\bchai latte\b/, 95], [/\bfrapp(uccino|e)?s?\b/, 95], [/\bmatcha\b/, 70], [/\bgreen tea\b/, 28], [/\btea latte|\blondon fog\b/, 47],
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
    // "2 slices of toast": the amount is not part of the name, unless a name really starts with it ("2% milk").
    var am = amount(q); if (am.rest && am.rest !== norm(q) && !(mine || []).concat(BASICS).some(function (x) { return score(q, x.name, x.words); })) q = am.rest;
    if (norm(q).length < 2) return out;
    var close = find(am.rest || q);
    (mine || []).map(function (x) { var s = score(q, x.name, Array.isArray(x.was) ? x.was.join(' ') : ''); return { x: x, s: s ? s + 40 + Math.min(30, (x.uses || 0) * 3) + (x.fav ? 20 : 0) : 0 }; })
      .filter(function (o) { return o.s > 0; }).sort(function (a, b) { return b.s - a.s; }).slice(0, n)
      .forEach(function (o) { seen[norm(o.x.name)] = 1; out.mine.push(o.x); });
    BASICS.map(function (x) { return { x: x, s: score(q, x.name, x.words) }; })
      .filter(function (o) { return o.s > 0 && !seen[norm(o.x.name)]; }).sort(function (a, b) { return b.s - a.s; })
      .forEach(function (o) { out.basics.push(o.x); });
    // The food the words mean leads; one that is only near comes in when nothing else answers.
    if (close && !seen[norm(close.x.name)] && (!close.near || !out.basics.length && !out.mine.length)) out.basics = [close.x].concat(out.basics.filter(function (x) { return x !== close.x; }));
    out.basics = out.basics.slice(0, Math.max(out.mine.length < n ? 1 : 0, n - out.mine.length));
    return out;
  }

  /* ---------- foods the way people say them ----------
     amount() reads how much ("two and a half cups of", "large", "8 oz") and leaves the food; find() names the closest built-in
     food; share() turns the amount into that food's own helping. An answer that is only near is marked, never passed off as exact. */
  var NUMS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
    fifteen: 15, sixteen: 16, twenty: 20, half: .5, quarter: .25, third: .33, couple: 2, few: 3, several: 4, dozen: 12, another: 1, single: 1, double: 2 };
  var UNITRE = 'slices? pieces? counts? ct pcs? rolls? bowls? cups? plates? platefuls? glass(?:es)? mugs? bottles? cans? cartons? orders? servings? helpings? portions? sides? scoops? handfuls? spoonfuls? spoons? bites? sips? bags? packs? packets? packages? box(?:es)? baskets? buckets? sticks? strips? wedges? squares? bars? stacks? loa(?:f|ves) pints? tablespoons? tbsps? teaspoons? tsps? ounces? oz fl\\.?\\s?oz lbs? pounds?(?!\\s+cakes?\\b) grams? g kgs? ml milliliters? liters? racks? pats? dollops? ears? stalks? spears? links? patt(?:y|ies)(?!\\s+melt) fillets? cones? cobs? balls? bunch(?:es)? sheets? inch(?:es)? foot'.split(' ').join('|').replace('fl\\.?|\\s?oz', 'fl\\.?\\s?oz');
  var SAME = { count: 'piece', ct: 'piece', pc: 'piece', pcs: 'piece', plateful: 'plate', spoon: 'spoonful', spoons: 'spoonful', tablespoon: 'tbsp', teaspoon: 'tsp', ounce: 'oz', 'fl oz': 'floz', 'fl. oz': 'floz', floz: 'floz', lb: 'lb', pound: 'lb', gram: 'g', milliliter: 'ml',
    patties: 'patty', loaves: 'loaf', portion: 'serving', helping: 'serving', packet: 'pack', package: 'pack', boxe: 'box', bunche: 'bunch', inche: 'inch', glasse: 'glass', ball: 'scoop', dollop: 'tbsp', pat: 'tbsp', platefuls: 'plate' };
  var G = { g: 1, kg: 1000, oz: 28.35, lb: 453.6 }, ML = { ml: 1, liter: 1000, cup: 240, tbsp: 15, tsp: 5, floz: 29.57, pint: 473, glass: 300, mug: 300, bowl: 360, can: 355, bottle: 480, scoop: 120, handful: 60, spoonful: 20 };
  // Units that are an exact measure; a bowl, a handful or a glass is a helping.
  var MEASURE = { ml: 1, liter: 1, cup: 1, tbsp: 1, tsp: 1, floz: 1, pint: 1 };
  var WET = /\b(?:milk|juice|coffee|tea|soda|cola|water|smoothie|shake|latte|mocha|cocoa|beer|wine|lemonade|broth|soup|kombucha|kefir|drink|creamer|cream|oil|sauce|syrup|dressing)\b/i;
  // What a cup of it weighs in grams (USDA SR28 household weights), so "200 g rice" and "a cup of chicken" can be worked out.
  var CUPG = { 'Egg whites': 243, 'Greek yogurt, plain nonfat': 245, 'Greek yogurt, plain whole milk': 245, 'Yogurt, vanilla low fat': 245, 'Cottage cheese, 2%': 226, 'Cheddar cheese': 113, 'Mozzarella, part skim': 112,
    'Butter': 227, 'Cream cheese': 232, 'Ice cream, vanilla': 132, 'Rice, white, cooked': 158, 'Rice, brown, cooked': 202, 'Pasta, cooked': 140, 'Oatmeal, cooked with water': 234, 'Oats, rolled, dry': 80, 'Quinoa, cooked': 185,
    'Cereal, corn flakes': 28, 'Popcorn, air-popped': 8, 'Chicken breast, cooked': 140, 'Chicken thigh, cooked': 140, 'Turkey, roasted': 140, 'Tofu, firm': 252, 'Black beans, cooked': 172, 'Chickpeas, cooked': 164, 'Lentils, cooked': 198,
    'Peanut butter': 258, 'Almonds': 143, 'Walnuts': 117, 'Cashews': 137, 'Peanuts': 146, 'Hummus': 246, 'Strawberries': 152, 'Blueberries': 148, 'Raspberries': 123, 'Grapes': 151, 'Pineapple': 165, 'Watermelon': 152, 'Mango': 165,
    'Broccoli, cooked': 156, 'Spinach, raw': 30, 'Romaine lettuce': 47, 'Green beans, cooked': 125, 'Cucumber': 104, 'Chicken noodle soup': 248, 'Honey': 339, 'Olive oil': 216, 'Mayonnaise': 220, 'Milk, 2%': 244, 'Milk, whole': 244, 'Milk, skim': 245, 'Orange juice': 248, 'Apple juice': 248, 'Tuna salad': 205 };
  function fluid(unit) { return +(/([\d.]+) fl oz/.exec(unit) || [])[1] || 0; }
  var PARTS = /^(?:scoop|slice|piece|spoonful|strip|wedge|square|serving|cracker|chip|stick|link|patty)$/;
  // The amount a saved food had before it followed what you log (store.js keeps it in portions as ^amount).
  function setQty(x) { var p = String(x.portions || ''), m = /,\^([\d.]+)/.exec(p); return m && parseFloat(p) === +x.qty ? +m[1] : +x.qty || 1; }
  // Part of an ordinary helping, when the food has no better answer for the unit.
  var PART = { bite: .1, sip: .06, spoonful: .1, handful: .4, side: .6 };
  var SIZES = { tiny: .5, little: .7, small: .7, mini: .5, junior: .6, kids: .6, light: .7, medium: 1, regular: 1, normal: 1, usual: 1, average: 1, large: 1.4, big: 1.4, tall: .75, grande: 1, venti: 1.25, huge: 1.8, giant: 1.8, xl: 1.6, footlong: 2 };
  // A number or a size that is part of the name, not an amount.
  var NAMED = /^(five guys|7 ?-?up|seven up|(3|three) musketeers|5 ?-?hour|a1\b|v8\b|7 layer|seven layer|half and half|8th|big mac|big kahuna|little caesars?|little debbie|small plates?|mini wheats|light beer|double double|double-double|quarter pounder|half pounder|kids meals?|7 ?-?eleven)/;
  function fraction(s) {
    return s.replace(/½/g, ' 1/2').replace(/¼/g, ' 1/4').replace(/¾/g, ' 3/4').replace(/(\d)\s+(\d)\/(\d)\b/g, function (m, a, b, c) { return String(+a + b / c); })
      .replace(/\b(?:(?:three|3)[ -]quarters?)\b(?: of)?(?: an?\b)?/g, '0.75').replace(/\b(?:two|2)[ -]thirds?\b(?: of)?(?: an?\b)?/g, '0.67').replace(/\b(?:a |one |1 )?(quarter|third)(?: of)? (?:an?|the)\b/g, function (m, a) { return a === 'third' ? '0.33' : '0.25'; })
      .replace(/\b(?:a |one )?half (?:of )?a dozen\b/g, '6').replace(/\b(?:a )?half (?:of )?(?:an?|the|my)\b/g, '0.5');
  }
  function sing(u) { u = u.replace(/\s+/g, ' '); if (SAME[u]) return SAME[u]; if (!/ss$/.test(u)) u = u.replace(/s$/, ''); return SAME[u] || u; }
  function numOf(w) { return /^\d+\/\d+$/.test(w) ? w.split('/')[0] / w.split('/')[1] : /^[\d.]+$/.test(w) ? +w : NUMS.hasOwnProperty(w) ? NUMS[w] : null; }
  // { q, unit, size, k, rest }: q and unit are null when not said, k is what the size word does to an ordinary helping.
  function amount(text) {
    var s = fraction(' ' + String(text || '').toLowerCase().replace(/[’']/g, '').replace(/[()]/g, ' ')).replace(/\s+/g, ' ').trim().replace(/^(?:(?:a|an|the|my|one) )?(?:whole|entire|full) (?=(?:[a-z]+ ){0,3}pizza$)/, '1 '), a = { q: null, unit: null, size: null, k: 1, rest: s }, m;
    s = s.replace(/^(?:(?:about|around|like|maybe|roughly|probably|approximately|just|only|almost|nearly|some|the|my|her|his|their|our|other|a whole(?= [a-z])|an entire(?= [a-z])|whole|entire|a bit of|a little bit of|little bit of|a little|some of the|most of|rest of|first|second|third|last|usual|another|one more|extra|leftover|this|that|these|those)\s+)+(?=\S)/, function (x) { if (/a (little )?bit of|a little/.test(x)) a.k = .5; else if (/most of/.test(x)) a.k = .8; return ''; });
    for (var i = 0; i < 6 && !NAMED.test(s); i++) {
      if ((m = /^(\d+(?:\.\d+)?|\.\d+|\d+\/\d+)\s*x?\s*-?\s*(?=[a-z(])/.exec(s)) && !/^\d+%/.test(s)) { a.q = (a.q || 1) * numOf(m[1]); s = s.slice(m[0].length); }
      else if ((m = /^([a-z]+)(?: of)?(?:\s+|$)/.exec(s)) && NUMS.hasOwnProperty(m[1]) && !(m[1] === 'double' || m[1] === 'single') && s.length > m[0].length) { if (m[1] === 'few' || m[1] === 'several') a.few = true; if (m[1] === 'couple') a.pair = true; a.q = m[1] === 'a' || m[1] === 'an' ? a.q || 1 : (a.q === null || a.q === 1 ? 1 : a.q) * NUMS[m[1]]; s = s.slice(m[0].length); }
      else if ((m = /^(?:really |pretty |very |nice )?([a-z]+)(?:[ -]sized?)?\s+(?:order of |orders of )?(?=\S)/.exec(s)) && SIZES.hasOwnProperty(m[1])) { a.size = m[1]; s = s.slice(m[0].length); }
      else if (!a.unit && (m = new RegExp('^(' + UNITRE + ')(?: and a half)?\\.?(?:\\s+(of)(?: the| my| some)?\\s+|[\\s-]+|$)').exec(s)) && (m[2] || a.q !== null || s.length === m[0].length) &&
          !(/^rolls?$|^bars?$|^sticks?$|^sides?$|^balls?$|^links?$/.test(m[1]) && !m[2])) { a.unit = sing(m[1]); s = s.slice(m[0].length); }
      else break;
    }
    // Said after the food: "chicken 8 oz", "pizza, 2 slices", "fries large", "sushi x 2".
    if (a.q === null && (m = new RegExp('[\\s(-]+(\\d+(?:\\.\\d+)?|\\d+/\\d+|two|three|four|five|six)\\s*(' + UNITRE + ')\\)?$').exec(s))) { a.q = numOf(m[1]); a.unit = sing(m[2]); s = s.slice(0, m.index); }
    else if (a.q === null && (m = /\s+x\s?(\d+)$/.exec(s))) { a.q = +m[1]; s = s.slice(0, m.index); }
    if (a.q === null && /\(\d+\)\s*$/.test(text) && (m = /\s+(\d+)$/.exec(s))) { a.q = +m[1]; s = s.slice(0, m.index); }
    if (!a.size && (m = /\s+\(?(small|medium|regular|large|grande|venti|tall)\)?$/.exec(s))) { a.size = m[1]; s = s.slice(0, m.index); }
    if (!a.size && (m = /\b(small|medium|large|footlong)\b/.exec(s) || /jersey mike/.test(s) && /\b(mini|giant)\b/.exec(s))) { a.size = m[1]; s = s.replace(m[0], ' '); }
    if (a.q && a.unit === 'foot') { a.unit = 'inch'; a.q *= 12; }
    a.rest = s.replace(/^of /, '').replace(/^(?:those|these|the|my) /, '').replace(/\s+/g, ' ').trim();
    if (a.rest === '' && a.unit === null) a.rest = String(text || '').toLowerCase().trim();
    if (a.size) a.k *= SIZES[a.size];
    return a;
  }

  var ALIKE = { veggy: 'vegetable', avo: 'avocado', guac: 'guacamole', veg: 'vegetable', veggie: 'vegetable', barbecue: 'bbq', barbeque: 'bbq', choc: 'chocolate', macaroni: 'mac', spag: 'spaghetti', parm: 'parmesan', parmigiana: 'parmesan', doughnut: 'donut', omelette: 'omelet', yoghurt: 'yogurt',
    sammy: 'sandwich', sammich: 'sandwich', sando: 'sandwich', sammie: 'sandwich', hoagie: 'sub', hero: 'sub', grinder: 'sub', submarine: 'sub', hotdog: 'hot dog', cheesesteak: 'cheesesteak', tater: 'tater', spud: 'potato', 'pop-tart': 'poptart', prawn: 'shrimp',
    hamburger: 'burger', cheeseburger: 'cheeseburger', quesadila: 'quesadilla', chilli: 'chili', soda: 'soda', coke: 'cola', pepsi: 'cola', mayo: 'mayonnaise', catsup: 'ketchup', porridge: 'oatmeal', burritos: 'burrito', chickfila: 'chickfila', mcd: 'mcdonald', mcds: 'mcdonald', starbuck: 'starbucks', costcos: 'costco', wingstop: 'wing', crisp: 'chip', oatmeals: 'oatmeal' };
  var SKIP = {}; ('those these a an the of my some with and in on from at for or out it by to was were had is homemade leftover fresh good nice yummy delicious great organic whole kind type style regular extra plus little few just made own store bought frozen warm hot cold spicy crispy small medium large share split n meal side order serving piece slice cup bowl plate topped served food meal special usual' ).split(' ').forEach(function (w) { SKIP[w] = 1; });
  // How it was cooked says little about which food it is.
  var MILD = { grilled: 1, baked: 1, roasted: 1, steamed: 1, sauteed: 1, seared: 1, sliced: 1, chopped: 1, shredded: 1, scrambled: 1, boiled: 1, toasted: 1, stuffed: 1, loaded: 1, cheesy: 1, creamy: 1, saucy: 1, mixed: 1, bbq: 1, over: 1, easy: 1, sunny: 1, poached: 1 };
  function stem(w) {
    if (w.length > 3) w = w.replace(/ies$/, 'ie').replace(/(ch|sh|ss|x|o)es$/, '$1').replace(/([^su])s$/, '$1');
    if (w.length > 4) w = w.replace(/ie$/, 'y');
    return ALIKE[w] || w;
  }
  function toks(s) { return String(s || '').toLowerCase().replace(/['’]/g, '').replace(/chick[- ]?fil[- ]?a\b/g, 'chickfila').replace(/\bpop[- ]tart/g, 'poptart').replace(/\bin[- ]n[- ]out\b/g, 'innout').replace(/[^a-z0-9& ]+/g, ' ').split(/\s+/).filter(Boolean).map(stem).join(' ').split(' ').filter(Boolean); }
  var CHAIN = /^(Firehouse Subs|Jersey Mike's|Subway|Chipotle|Chick-fil-A|McDonald's|Burger King|Wendy's|Taco Bell|KFC|Popeyes|Domino's|Pizza Hut|Papa John's|Little Caesars|Panda Express|In-N-Out|Five Guys|Jimmy John's|Costco|Panera|Starbucks)\b/;
  // What has to be said for a chain's item to be the first answer.
  var CHAINS = { 'Firehouse Subs': ['firehouse'], "Jersey Mike's": ['jersey'], 'Burger King': ['king', 'bk'], 'Taco Bell': ['bell'], 'Pizza Hut': ['hut'], "Papa John's": ['papa'], 'Little Caesars': ['caesar', 'little'], 'Panda Express': ['panda'], 'In-N-Out': ['innout'], 'Five Guys': ['guy'] };
  var DF = {}, IDX = BASICS.map(function (x) {
    var cut = x.name.split(/[,(]/), head = toks(cut[0]), tail = toks(x.name).slice(head.length), more = toks(x.words), c = CHAIN.exec(x.name), all = {};
    head.concat(tail, more).forEach(function (w) { all[w] = 1; }); Object.keys(all).forEach(function (w) { DF[w] = (DF[w] || 0) + 1; });
    return { x: x, head: head, tail: tail, all: all, chain: c ? CHAINS[c[1]] || toks(c[1]) : null };
  });
  // The plain word on its own, or a common way to say it: which food it means, and sometimes how much of it.
  var MEANS = { 'hershey kiss': 'Milk chocolate bar', 'hersheys kiss': 'Milk chocolate bar', 'chocolate kiss': 'Milk chocolate bar', footlong: 'Sub sandwich, Italian cold cut', skittle: 'Gummy candy', 'greek yogurt granola': 'Granola and yogurt parfait', nutella: 'Chocolate hazelnut spread', starbucks: 'Latte, 2% milk', starbuck: 'Latte, 2% milk', sushi: 'Sushi roll', sandwich: 'Sandwich, deli turkey', sub: 'Sub sandwich, Italian cold cut', burger: 'Hamburger, large with toppings', 'hamburger': 'Hamburger, large with toppings', pizza: ['Pizza, any kind', 2], 'pepperoni pizza': ['Pizza, pepperoni', 2], 'cheese pizza': ['Pizza, cheese', 2],
    'frozen waffle': 'Waffle, frozen', 'toaster waffle': 'Waffle, frozen', 'cookie dough': 'Cookie dough', salad: 'Side salad with dressing', 'grilled chicken salad': 'Salad with chicken and dressing', 'chicken green salad': 'Salad with chicken and dressing', 'steak salad': 'Salad with chicken and dressing', 'salmon salad': 'Salad with chicken and dressing', 'shrimp salad': 'Salad with chicken and dressing', 'steak green salad': 'Salad with chicken and dressing', 'salmon green salad': 'Salad with chicken and dressing', 'shrimp green salad': 'Salad with chicken and dressing', 'grilled salmon salad': 'Salad with chicken and dressing', 'grilled steak salad': 'Salad with chicken and dressing', 'grilled shrimp salad': 'Salad with chicken and dressing', 'entree salad': 'Salad with chicken and dressing', 'dinner salad': 'Salad with chicken and dressing', 'sweetgreen salad': 'Salad with chicken and dressing', 'big salad': 'Salad with chicken and dressing', 'southwest salad': 'Salad with chicken and dressing', 'bbq chicken salad': 'Salad with chicken and dressing', 'buffalo chicken salad': 'Salad with chicken and dressing', 'crispy chicken salad': 'Salad with chicken and dressing', 'chicken salad sandwich': 'Sandwich, chicken salad', soup: 'Vegetable soup', pasta: 'Pasta with tomato sauce', spaghetti: 'Spaghetti with meat sauce', noodle: 'Lo mein', taco: 'Taco, soft, beef', burrito: 'Burrito, chicken', 'burrito bowl': 'Burrito bowl, chicken', 'steak burrito': 'Burrito, beef', 'chicken burrito': 'Burrito, chicken', 'chicken bowl': 'Burrito bowl, chicken', 'rice bowl': 'Burrito bowl, chicken',
    curry: 'Curry with rice', wing: 'Chicken wings, fried with sauce', 'chicken wing': 'Chicken wings, fried with sauce', 'fry': 'French fries', roll: 'Bread roll', cream: 'Half and half', 'cheese stick': 'String cheese', domino: ["Domino's pizza", 2], 'papa john': ["Papa John's pizza", 2], 'pizza hut': ['Pizza Hut pizza', 2], 'little caesar': ['Little Caesars pizza', 2], cooky: 'Chocolate chip cookie', cake: 'Cake with frosting', pie: 'Pie, any kind', chip: 'Potato chips', cereal: 'Cereal with milk', toast: 'Toast, plain', egg: 'Egg, large', steak: 'Steak, sirloin, cooked', chicken: 'Chicken breast, cooked', 'grilled chicken': 'Chicken breast, cooked',
    'chicken breast': 'Chicken breast, cooked', fish: 'Fish, white, baked', rice: 'Rice, white, cooked', bread: 'Bread, white', 'ice cream': ['Ice cream, any flavor', 2], candy: 'Candy bar', chocolate: 'Milk chocolate bar', nut: 'Mixed nuts', popcorn: ['Popcorn, buttered, microwave', .5], smoothy: 'Smoothie, fruit', milkshake: 'Milkshake', 'protein shake': 'Protein shake, ready to drink', 'protein bar': 'Protein bar', beer: 'Beer', wine: 'Wine, red',
    ramen: 'Ramen, restaurant', 'fried chicken': ['Fried chicken, thigh or breast', 2], 'chinese food': 'Chinese takeout plate', 'chinese takeout': 'Chinese takeout plate', 'chinese': 'Chinese takeout plate', 'mexican food': 'Burrito, chicken', mexican: 'Burrito, chicken', thai: 'Pad thai', indian: 'Chicken tikka masala with rice', 'italian food': 'Spaghetti with meat sauce', 'japanese food': 'Sushi roll', bacon: 'Bacon', 'egg bacon plate': 'Eggs and bacon', 'indian food': 'Chicken tikka masala with rice', 'thai food': 'Pad thai', 'stir fry': 'Stir fry with rice', oatmeal: 'Oatmeal, cooked with water', pancake: 'Pancakes with butter and syrup', waffle: 'Waffle, Belgian, with butter and syrup',
    'french toast': 'French toast with butter and syrup', omelet: 'Omelet, cheese', bagel: 'Bagel, plain', muffin: 'Muffin', donut: 'Donut, glazed', yogurt: 'Yogurt, vanilla low fat', milk: 'Milk, 2%', cheese: 'Cheddar cheese', turkey: 'Turkey, roasted', beef: 'Ground beef, 85% lean, cooked', ham: 'Ham, sliced', pork: 'Pork chop', rib: 'BBQ ribs', brisket: 'BBQ brisket', bbq: 'Barbecue plate', potato: 'Potato, baked', vegetable: 'Vegetables, steamed', fruit: 'Fruit salad', berry: 'Mixed berries',
    nacho: 'Nachos, loaded', quesadilla: 'Quesadilla, chicken', enchilada: 'Enchiladas', wrap: 'Wrap, chicken', panini: 'Panini', stew: 'Beef stew', chili: 'Chili with beans', dumpling: 'Dumplings', cola: 'Cola', soda: 'Cola', shrimp: 'Shrimp, cooked', 'breakfast sandwich': 'Breakfast sandwich, bacon egg and cheese', 'breakfast': 'Breakfast plate, eggs bacon and toast', 'egg sandwich': 'Breakfast sandwich, egg and cheese', casserole: 'Casserole', 'granola bar': 'Granola bar',
    'wendy': 'Burger meal, with fries and a drink', 'burger king': 'Burger meal, with fries and a drink', mcdonald: 'Burger meal, with fries and a drink', 'fast food': 'Burger meal, with fries and a drink', 'burger meal': 'Burger meal, with fries and a drink', 'big mac meal': 'Big Mac meal, with fries and a drink', 'chickfila meal': 'Chicken sandwich meal, with fries and a drink', dessert: 'Cake with frosting', appetizer: 'Appetizer, fried', app: 'Appetizer, fried', takeout: 'Restaurant meal, any kind', buffet: 'Restaurant meal, any kind', 'whopper': 'Burger King Whopper', 'big mac': "McDonald's Big Mac", 'quarter pounder': "McDonald's Quarter Pounder with cheese", mcnugget: "McDonald's McNuggets", 'gravy': 'Gravy', 'butter chicken': 'Chicken tikka masala', 'alfredo': 'Fettuccine Alfredo', 'chicken sandwich': 'Grilled chicken sandwich', 'tuna sandwich': 'Sandwich, tuna salad', 'lunch meat sandwich': 'Sandwich, deli turkey', 'bacon egg': 'Eggs and bacon', 'egg bacon': 'Eggs and bacon', 'rice bean': 'Rice and beans', 'bean': 'Black beans, cooked', 'sweet potato': 'Sweet potato, baked', 'salmon': 'Salmon, cooked', 'subway': 'Subway, any sub', 'firehouse': 'Firehouse Subs, any sub', 'firehouse sub': 'Firehouse Subs, any sub', 'chipotle': 'Chipotle chicken bowl', 'chickfila': 'Chick-fil-A chicken sandwich', 'taco bell': 'Taco Bell Crunchwrap Supreme', 'panda express': 'Panda Express plate', 'kfc': 'KFC fried chicken', 'cooky dough': 'Cookie, large bakery', 'cracker': 'Crackers, saltine', 'macncheese': 'Mac and cheese', 'mac cheese': 'Mac and cheese' };
  function named(n) { for (var i = 0; i < IDX.length; i++) if (IDX[i].x.name === n) return IDX[i].x; return null; }
  function near1(a, b) { // one letter wrong, missing, extra or swapped
    if (a.charAt(0) !== b.charAt(0) || Math.abs(a.length - b.length) > 1) return false;
    for (var i = 0; i < a.length && a.charAt(i) === b.charAt(i); i++);
    var x = a.slice(i), y = b.slice(i);
    return a.length > 5 && x.slice(1) === y.slice(1) || x === y.slice(1) || x.slice(1) === y || x.charAt(0) === y.charAt(1) && x.charAt(1) === y.charAt(0) && x.slice(2) === y.slice(2);
  }
  var FIXED = {};
  // Real words a letter away from a food: "friend" is not fried, "better" is not butter.
  var REAL = / (?:better|friends?|started|starting|starts?|trials?|filed|shared|sharing|proper|properly|launch|launche[ds]|threats?|diary|beast|rising|raising|raised|partly|sealed|finder|buffer|salon|packet|packets|spider|butler|staffing|breeds?|backed|collar|burner|hitachi|coated|weddings?|welding|scared|stared|fired|tired|bears?|stripes?|stripe|create[ds]?|cheers?|cheese[dy]?|crash(?:ed)?|stock|stack|stick|plane|plank|later|latter|matter|bitter|batter|litter|letter|quiet|quite|chose|chase|chess|check|choke|shake[ns]?|shape|sharp|shirt|short|shorts|skirt|spoke|smoke[dr]?|bread|broad|dread|tread|beard|board|toast|coast|roast|boast|steal|steam|steel|stake|snake|sneak|speak|break|brake|clean|cream|dream|clear|beach|bench|peace|piece|place|plate|plant|plain|paint|point|print|price|pride|prize|wheel|wheat|sweat|sweet|swear|sweep|sleep|slept|sheep|sheet|shower|flower|flour|floor|honey|money|monkey|hockey|turkey|jersey|kidney|barely|barley|parsley|pasta|paste|pasted|taste[ds]?|tested|toasted|roasted) /;
  function spelled(w) {
    if (DF[w] || w.length < 5 || SKIP[w] || REAL.test(' ' + w + ' ')) return w;
    if (!FIXED.hasOwnProperty(w)) { FIXED[w] = w; for (var v in DF) if (v.length > 4 && near1(w, v)) { FIXED[w] = v; break; } }
    return FIXED[w];
  }
  /* The built-in food closest to the words, or null: { x, cov, near, q }. near: something said is not in the food, so the numbers are the
     closest thing's; q: helpings meant by the bare word ("pizza" is two slices). */
  // "Drink" alone, or with a word that leaves it one, is alcohol. "Hot drink" or "kids drink" is not in the list, and no alcohol is counted for it.
  var TIPPLE = /^(?:an?|the|any|one|two|three|four|five|\d+|of|drinks?|alcohol|alcoholic|mixed|stiff|strong|weak|couple|few|some|my|bar|happy|hour|free|work|office|birthday|holiday|party|cocktail|adult|tropical|fruity|frozen|first|last|late|night|another|more|with|at|after|friends?|dinner|lunch|glass|single|double|club|wedding|vodka|rum|gin|tequila|whiske?y|bourbon)$/;
  // Words that only describe a food say nothing by themselves: "a friend's house" is no house salad, "the news" no clam chowder.
  var BARE = / (?:free|news?|health|healthy|numbers?|links?|general|full|parts?|long|black|sports?|house|houses|homes?|county|countries|country|power|powers|personal|individual|individuals|white|john|values?|york|english|servers?|serves?|carts?|streets?|part(?:y|ies)|papers?|single|singles|hard|court|courts|light|lights|stars?|child|children|gardens?|bab(?:y|ies)|energy|original|green|drives?|drivers?|short|five|islands?|fast|india|holidays?|yellow|near|french|king|queen|western|double|samples?|england|choices?|mode|summer|asian|spring|springs|chicago|ready|animals?|strong|ground|express|ways?|grand|cool|chinese|indian|indiana|ring|rings|match|matches|deep|plants?|mini|boards?|mission|boston|dark|martin|jersey|mike|eyes?|beyond|spanish|firms?|balls?|root|patch(?:es)?|soft|italian|pick|picks|guys?|drops?|smart|ones?|corners?|quarters?|recipes?|aids?|sweet|dave|bears?|frank|alaska|replacement|korea|birthdays?|famous|instant|dogs?|combination|planets?|holes?|irish|mixed|wheels?|bell|greek|spread|kits?|plain|keys?|trail|crafts?|denver|filled|specialty|engineer|slides?|supreme|friends?|fingers?|stickers?|impossible|awesome|packets?|strips?) /;
  function bare(text) { var w = String(text || '').toLowerCase().replace(/[’']s?\b/g, '').split(/[^a-z]+/).filter(Boolean).filter(function (x) { return !/^(?:an?|the|my|our|at|to|in|of|on|went|was|is|some|had|ate)$/.test(x); }); return w.length > 0 && w.every(function (x) { return BARE.test(' ' + x + ' '); }); }
  function find(text) {
    if (bare(text) && !/double.double|sweet green|half and half/i.test(text)) return null;
    var r = find0(text);
    return r && /^Drink, any alcohol/.test(r.x.name) && !String(text).toLowerCase().split(/[^a-z\d]+/).filter(Boolean).every(function (w) { return TIPPLE.test(w); }) ? null : r;
  }
  function find0(text) {
    var full = toks(text).map(spelled), pt = full.filter(function (w) { return !SKIP[w]; }), N = BASICS.length, best = null, bs = 0;
    if (!pt.length || pt.every(function (w) { return /^\d+$/.test(w); })) pt = [];
    var key = pt.join(' '), whole = full.join(' '), M = MEANS.hasOwnProperty(whole) ? MEANS[whole] : null;
    if (!M) for (var j = 0; j < IDX.length; j++) if (whole && (IDX[j].head.join(' ') === whole || IDX[j].head.concat(IDX[j].tail).join(' ') === whole)) return { x: IDX[j].x, cov: 1, near: false, q: null };
    if (!pt.length && !M) return null;
    if (!M) M = MEANS.hasOwnProperty(key) ? MEANS[key] : null;
    if (M) { var it = named([].concat(M)[0]); if (it) return { x: it, cov: 1, near: /^Salad with chicken/.test(it.name) && /steak|salmon|shrimp|sweetgreen|southwest/.test(key), q: typeof M === 'string' ? null : M[1] }; }
    function wt(w) { return (DF[w] ? Math.log(1 + N / DF[w]) : 4) * (MILD[w] ? .15 : 1); }
    var sum = 0, last = toks(String(text).split(/ (?:from|at|with|in) /)[0]).map(spelled).filter(function (w) { return !SKIP[w]; }).pop() || pt[pt.length - 1]; pt.forEach(function (w) { sum += wt(w); });
    IDX.forEach(function (e) {
      var hit = 0, own = 0;
      pt.forEach(function (w) { if (e.head.indexOf(w) >= 0 || e.tail.indexOf(w) >= 0) hit += wt(w); else if (e.all[w]) hit += wt(w) * .97; else return; if (!e.chain || e.chain.indexOf(w) < 0) own++; });
      if (e.chain && !own && pt.length > e.chain.filter(function (w) { return pt.indexOf(w) >= 0; }).length && !/ sub$/.test(e.x.name)) hit *= .3; // the right place, the wrong food
      if (!hit) return;
      var miss = function (l) { return l.filter(function (w) { return pt.indexOf(w) < 0 && !SKIP[w]; }).length; };
      var cov = hit / sum, sc = cov - Math.min(.2, miss(e.head) * .04 + miss(e.tail) * .012);
      if (e.chain && !e.chain.some(function (w) { return pt.indexOf(w) >= 0; })) sc -= .1;
      full.forEach(function (w) { if (SKIP[w] && w.length > 2 && e.all[w]) sc += .02; });
      if (!e.all[last]) sc -= .12;
      if (sc > bs) { bs = sc; best = { x: e.x, cov: cov, head: !!e.all[last], sc: sc, word: pt.some(function (w) { return !/^\d+$/.test(w) && (e.all[w] || e.head.indexOf(w) >= 0 || e.tail.indexOf(w) >= 0); }) }; }
    });
    if (!best) return null;
    var ok = best.cov >= .96; if (!ok && !best.word) return null; // "lap 4" shares only its number with a "Number 4" sub
    if (!ok && pt.length > 2 && !/ (?:with|and|on) /i.test(text)) { // "mocha ice cream" is ice cream first: the last two words name the food
      var two = pt.slice(-2).join(' '), tx = IDX.filter(function (e) { return e.head.join(' ') === two; })[0];
      if (tx) return { x: tx.x, cov: best.cov, near: true, q: null };
    }
    if (!ok && (best.cov < .6 || !best.head)) { // nothing close: fall back to the plain kind of food it is
      var g = MEANS.hasOwnProperty(last) && [].concat(MEANS[last]), gx = g && named(g[0]);
      if (gx) return { x: gx, cov: best.cov, near: true, q: g[1] || null };
      if (best.cov < (best.head ? .3 : .6)) return null;
    }
    return { x: best.x, cov: best.cov, near: !ok, q: null };
  }
  function unitWord(u) { var w = String(u || '').toLowerCase().replace(/\(.*$/, '').replace(/^(?:\d+-inch|small|medium|large|regular|grande|tall|half|bone-in)\s*/, '').trim().split(' ')[0]; return sing(w); }
  /* Small things kept by the ounce, the cup or the order, counted one by one: how many of them make the listed helping. "15 fries" are
     fifteen fries, never fifteen orders. The second number is the fewest that are pieces: "2 fries" are two orders. */
  var PIECES = { 'Sushi roll': [8, 3], 'Nachos, loaded': [30, 3], 'Nachos with cheese': [30, 3], 'Cheese fries': [40, 3], 'Chick-fil-A waffle fries': [20, 3], 'Cheese curds, fried': [20, 3], 'Pretzel bites with cheese': [15, 3], 'Egg whites': [3.7, 1], 'Almonds': [23, 1], 'Walnuts': [7, 1], 'Cashews': [18, 1], 'Peanuts': [28, 1], 'Pistachios': [49, 1], 'Pecans': [19, 1], 'Macadamia nuts': [11, 1], 'Mixed nuts': [20, 3], 'Strawberries': [12, 1], 'Blueberries': [105, 1], 'Raspberries': [65, 1],
    'Blackberries': [30, 1], 'Grapes': [30, 1], 'Cherries': [17, 1], 'Raisins': [85, 5], 'Potato chips': [15, 3], 'Tortilla chips': [10, 3], 'Nacho cheese tortilla chips': [11, 3], 'Corn chips': [32, 3], 'Pretzels': [17, 3], 'Shrimp, cooked': [16, 1], 'French fries': [40, 3], 'McDonald\'s fries': [45, 3],
    'Curly fries': [25, 3], 'Sweet potato fries': [25, 3], 'Ravioli': [12, 2], 'Falafel wrap': [9, 2], 'M&M\'s': [55, 3], 'Peanut M&M\'s': [21, 3], 'Jelly beans': [10, 2], 'Green beans, cooked': [23, 3], 'Brussels sprouts, roasted': [8, 1], 'Dried fruit': [6, 1], 'Edamame, in the pod': [31, 5], 'Milk chocolate bar': [10, 1], 'Mushrooms, cooked': [4, 1], 'Celery sticks': [25, 2], 'Wheat Thins': [16, 1], 'Triscuits': [6, 1], 'Fig bars': [2, 1], 'Asparagus': [6, 2] };
  function pieceOf(name, nouns) {
    if (nouns.indexOf('baby') >= 0 && /^Carrot/.test(name)) return [6, 1]; if (nouns.indexOf('cherry') >= 0 && /^Tomato/.test(name) || nouns.indexOf('grape') >= 0 && /^Tomato/.test(name)) return [7, 1];
    if (name === 'Cheese crackers') return nouns.indexOf('goldfish') >= 0 ? [54, 3] : [27, 3]; if (name === 'Gummy candy') return nouns.indexOf('skittle') >= 0 ? [26, 3] : null;
    if (name === 'Milk chocolate bar') return nouns.indexOf('kiss') >= 0 ? [10, 1] : null;
    return PIECES.hasOwnProperty(name) ? PIECES[name] : null;
  }
  /* How much of food x an amount is: { qty, unit, f } with f times the food's listed helping, or null when a weight can't be worked out.
     x: a built-in food, or one of your own (its built-in twin, by name, lends its other units). */
  function share(x, a, words) {
    var t = x.alt ? x : null, bq = +x.qty || 1, bu = unitWord(x.unit), nouns = toks(words === undefined ? a.rest : words), q = a.q, u = a.unit, f = null, unit = x.unit, sz = a.size;
    if (!t) for (var i = 0; i < BASICS.length; i++) if (BASICS[i].name === x.name && BASICS[i].unit === x.unit) { t = BASICS[i]; break; }
    var alt = t && t.alt || {}, scale = t ? (+t.qty || 1) / bq : 1, own = false;
    function by(k) { return alt.hasOwnProperty(k) ? alt[k] * scale : null; }
    function round(v) { return Math.round(v * 100) / 100; }
    if (u) {
      var one = by(u), n = q === null ? 1 : q;
      if (u === 'slice' && /^Cucumber$/.test(x.name) && ML[bu]) return { qty: n, unit: n === 1 ? 'slice' : 'slices', f: n / 15 / bq * a.k };
      if (u === 'square' && bu === 'oz' && /chocolate/i.test(x.name)) return { qty: n, unit: n === 1 ? 'square' : 'squares', f: n / 3 / bq * a.k }; // a square off a bar is a third of an ounce
      if (u === 'inch' && one === null) { f = /6-inch/.test(x.unit) ? n / 6 : 1; }
      else if (G[u]) {
        var cup = CUPG.hasOwnProperty(x.name) ? CUPG[x.name] : 0;
        // A helping that says its own size goes by that: "glass (5 fl oz)", "bar (1.5 oz)".
        var fl = +(/([\d.]+) fl oz/.exec(x.unit) || [])[1] || 0, solid = fl ? 0 : +(/([\d.]+) oz\)$/.exec(x.unit) || [])[1] || 0;
        if (u === 'oz' && one) f = n * one;
        else if (fl && !G[bu]) f = u !== 'oz' && t && t.grams ? n * G[u] / t.grams * scale : n * (u === 'oz' ? 1 : G[u] / 29.57) / fl / bq;
        else if (solid && !G[bu]) f = n * G[u] / 28.35 / solid / bq;
        else if (cup && ML[bu] && (u !== 'oz' || !WET.test(x.name))) f = n * G[u] / (cup * ML[bu] / 240) / bq;
        else if (u === 'oz' && ML[bu] && !G[bu] && !(t && t.grams)) {
          // Ounces of a drink are fluid; ounces of anything else are a weight, and a cup of it without one says nothing.
          if (!/^(?:glass|mug|can|bottle)$/.test(bu) && !WET.test(x.name)) return null;
          f = n * 29.57 / ML[bu] / bq;
        }
        else if (G[bu]) f = n * G[u] / G[bu] / bq;
        else if (t && t.grams) f = n * G[u] / t.grams * scale;
        else return null;
        own = !G[bu] || u !== bu; // grams stay grams: "200 g chicken" is not shown as 7.05 oz
      }
      else if (u === bu || bu === 'slice' && /^(?:strip|rasher|piece)$/.test(u) && one === null) f = n / bq;
      else if (one !== null) { f = n * one; own = true; }
      else if (MEASURE[u] && fluid(x.unit)) { f = n * ML[u] / 29.57 / fluid(x.unit) / bq; own = true; }
      else if (ML[u] && ML[bu]) { f = n * ML[u] / ML[bu] / bq; own = true; }
      else if (ML[u] && /fl oz/.test(x.unit)) { f = n * ML[u] / 29.57 / (+(/([\d.]+) fl oz/.exec(x.unit) || [])[1] || 12); own = true; }
      else if (MEASURE[u] && G[bu] && CUPG.hasOwnProperty(x.name)) { f = n * ML[u] / 240 * CUPG[x.name] / G[bu] / bq; own = true; }
      else if (MEASURE[u]) return null; // a cup of something kept by weight or by the piece: not known, and never one whole helping
      else { f = n * (u === 'handful' && bu === 'oz' ? 1 : PART[u] || 1); own = true; }
      if (own) { unit = u === 'floz' ? 'fl oz' : u; }
      return end(own ? round(n) : null);
    }
    if (q === null && sz && alt.pizza && nouns.indexOf('pizza') >= 0 && !/^(?:big|extra)/.test(sz)) q = 1;
    if (q === null) { f = 1; // "Tacos", "cookies": more than one
      var lastw = String(words === undefined ? a.rest : words).toLowerCase().split(' ').pop();
      if (x.alt || t) if (bq === 1 && /[^s]s$/.test(lastw) && stem(lastw) === stem(bu)) { f = bu === 'taco' ? 3 : 2; a.many = true; }
      return end(null); }
    // "A large pizza" is the whole pizza; its size is how many ordinary slices it holds.
    if (sz && alt.pizza && nouns.indexOf('pizza') >= 0 && /^(?:small|medium|regular|large)$/.test(sz)) return { qty: q, unit: sz + ' pizza', f: q * by('pizza') * { small: .5, medium: .75, regular: .75, large: 1 }[sz] };
    var kind = '', pc = !sz && t && !(x.id && !x.words && !G[bu] && !ML[bu]) && !(/^(?:wrap|sandwich|bowl|burrito|sub|plate|taco)$/.test(bu) && nouns.indexOf(bu) >= 0) && pieceOf(t.name, nouns);
    // "A few fries", "a couple chips": some of the pieces, never that many orders or bags.
    if (pc && pc[1] >= 3 && a.pair && q === 2) { a.many = true; return { qty: q, unit: 'pieces', f: q / pc[0] * scale * a.k }; }
    if (a.few && !G[bu] && !ML[bu] && (pc && (pc[1] >= 3 || bu === 'cracker') || /^(?:order|plate|bowl|basket|bag|box|share|meal)$/.test(bu) && nouns.indexOf(bu) < 0)) { a.many = true; f = pc ? q * 2 / pc[0] * scale * a.k : .25; return pc ? { qty: q * 2, unit: 'pieces', f: f } : end(null); }
    if (pc && (!a.few || !G[bu] && !ML[bu]) && q >= pc[1]) { f = q / pc[0] * scale * a.k; return { qty: q, unit: q === 1 ? 'piece' : 'pieces', f: f }; }
    if (a.few && (G[bu] || ML[bu])) { f = .5; a.many = true; } // "a few chips" is half a bag, not three ounces
    else if (nouns.indexOf(stem(bu)) >= 0) f = q / bq * (/^half /.test(x.unit) ? 2 : 1);
    else {
      // "2 pie", "2 pizza": slices. A whole one is said as "a whole pie", "half a pie" or "2 pizzas".
      var said = String(words === undefined ? a.rest : words).toLowerCase(); if (q >= 1 && bu === 'slice' && !/whole|entire/.test(said) && (alt.pie && nouns.indexOf('pie') >= 0 || alt.pizza && q > 1 && /pizza$/.test(said))) f = q / bq;
      else Object.keys(alt).some(function (k) { if (nouns.indexOf(stem(k)) >= 0 && !SIZES[k]) { f = q * by(k); kind = k; return true; } return false; });
      // One of your own: "2 shakes" is two bottles, however many the usual is.
      // Scoops, slices and spoons are parts of a helping: "2 shakes" of 2 scoops each is 4, by the amount you set, not one Lumen moved to.
      if (f === null && x.id && !x.words && bu) f = PARTS.test(bu) || (G[bu] || ML[bu]) && !/^(?:bowl|glass|mug|can|bottle)$/.test(bu) ? q * setQty(x) / bq : q / bq;
      if (f === null) f = !G[bu] && !ML[bu] && bq > 1 && (q >= bq || /^(?:piece|nugget|half|slice|stick|strip|ring|tot|bite|roll|wing|tender)$/.test(bu)) && /s$/.test(String(x.unit).replace(/ \(.*/, '')) ? q / bq : q;
      // Six or more of something kept by the ounce, cup, order or plate were counted one by one, and how big one is isn't known here.
      if (f === q && q > 5 && x.words && (G[bu] || ML[bu] || /^(?:order|plate|bowl|basket|bag|box|share|meal)$/.test(bu)) && !/^(?:glass|mug|can|bottle|cup of)$/.test(bu) && !WET.test(x.name)) return null;
    }
    return end(null);
    function end(n) { var r = ends(n); if (r && r.qty === 1 && /^(?:slice|link|strip|spear|piece|wing|nugget|cookie|cracker|pancake|egg|date|olive|tot|bite|rib|sheet|stalk|ring|tender|meatball|dumpling|stick|marshmallow|donut hole|hole|halve)s$/.test(r.unit)) r.unit = r.unit.slice(0, -1).replace('halve', 'half'); return r; }
    function ends(n) {
      var k = a.k;
      if (sz && by(sz) !== null) k = k / SIZES[sz] * by(sz) * (scale === 1 ? 1 : 1 / scale);
      else if (sz && /\((?:.*\D)?(\d+) fl oz/.test(x.unit) && /^(tall|grande|venti)$/.test(sz)) k = a.k;
      f *= k;
      if (sz && k !== 1 && n === null) { // "2 large": count helpings of that size, so the amount still reads the way it was said
        var c = G[bu] ? null : q === null ? 1 : q;
        if (c !== null) return { qty: c, unit: sz + (kind ? ' ' + kind : /^(small|medium|regular|large|grande|tall|venti|)$/.test(bu) ? '' : ' ' + bu), f: f };
      }
      return { qty: n !== null && k === 1 ? n : n !== null ? n : round(f * bq), unit: (sz && k !== 1 && n !== null ? sz + ' ' : '') + (unit || ''), f: f };
    }
  }
  // A listed food at its ordinary helping ("pizza" is two slices), or null: what a first log of any amount leaves as the usual.
  function usual(name) {
    var x = null, q = 1; for (var i = 0; i < BASICS.length && !x; i++) if (BASICS[i].name === name) x = BASICS[i];
    if (!x) return null;
    Object.keys(MEANS).some(function (k) { var m = MEANS[k]; return typeof m !== 'string' && m[0] === name && (q = m[1]); });
    return Object.assign({ name: x.name, qty: Math.round((x.qty || 1) * q * 100) / 100, unit: x.unit, db: x.db }, scaled(x, q));
  }
  // Every number of a food for f helpings.
  function scaled(x, f) {
    var o = {};
    ['kcal', 'protein', 'carbs', 'fat', 'fiber', 'sugar', 'sodium', 'satFat', 'chol', 'potassium', 'calcium', 'iron', 'vitC', 'vitD', 'caffeine', 'drinks'].forEach(function (k) {
      if (x[k] === undefined || x[k] === null) return;
      var v = x[k] * f; o[k] = ['kcal', 'sodium', 'chol', 'potassium', 'calcium', 'caffeine'].indexOf(k) >= 0 ? Math.round(v) : k === 'drinks' ? Math.round(v * 100) / 100 : Math.round(v * 10) / 10;
    });
    if (x.est && o.kcal >= 50) o.kcal = Math.round(o.kcal / 10) * 10;
    return o;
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

  // Every word the list goes by, for telling a slip of the thumb from a food.
  function allWords() { var out = Object.create(null); BASICS.forEach(function (x) { String(x.words || x.name).toLowerCase().split(/[^a-z]+/).forEach(function (w) { if (w.length > 2) out[w] = 1; }); }); return Object.keys(out); }
  // Foods whose own name holds "with" or "and" are one thing when said in full: "teriyaki chicken with rice" has its rice already.
  var JOINED = BASICS.map(function (x) { return String(x.name).toLowerCase().replace(/[’']/g, '').replace(/&/g, 'and'); }).filter(function (n) { return / (?:with|and) /.test(n) && !/,/.test(n); });
  var api = { allWords: allWords, JOINED: JOINED, BASICS: BASICS, amount: amount, find: find, share: share, scaled: scaled, usual: usual, toks: toks, fraction: fraction, UNITRE: UNITRE, suggest: suggest, rankOnline: rankOnline, score: score, cafGuess: cafGuess };
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.LumenFoods = api;
})(this);
