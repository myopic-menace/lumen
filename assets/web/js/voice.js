/* Lumen voice and quick text logging: "two eggs and toast, a coffee and a glass of water" becomes
   entries you check before they save. Works on the words alone, on the phone: the phone's own
   speech input (or the keyboard's mic) turns speech into words, and this file never sends them
   anywhere. Foods are matched to the foods you have saved; anything it doesn't know is left for a
   search or saved by name only. It never guesses calories for a food you haven't saved.
   Plain JS, no DOM. */
(function (root) {
  'use strict';
  var LS = root.LumenStore || (typeof require === 'function' ? require('./store.js') : null);

  var NUM = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
    eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, ninety: 90,
    half: 0.5, couple: 2, dozen: 12 };
  // Phrases with "and" or "with" inside that are one food, not two.
  var KEEP = ['mac and cheese', 'macaroni and cheese', 'peanut butter and jelly', 'fish and chips', 'biscuits and gravy', 'chips and salsa',
    'rice and beans', 'beans and rice', 'chicken and rice', 'bread and butter', 'salt and pepper', 'pb and j', 'eggs and bacon', 'cookies and cream',
    'surf and turf', 'franks and beans', 'half and half', 'gin and tonic', 'vodka and tonic', 'rum and coke', 'jack and coke', 'whiskey and coke', 'vodka and soda'];
  // Name, mg in one ordinary drink, and how many fl oz that drink is, so "16 oz coffee" is one bigger coffee and not sixteen.
  var CAFF = [[/\bespresso|\bshots? of espresso/, 'Espresso', 63, 1], [/\bcold brew/, 'Cold brew', 200, 16], [/\blatte|\bcappuccino|\bflat white|\bmocha|\bamericano/, 'Espresso drink', 126, 12],
    [/\bcoffees?\b/, 'Coffee', 95, 8], [/\bgreen tea/, 'Green tea', 28, 8], [/\bmatcha/, 'Matcha', 70, 8], [/\b(black )?teas?\b/, 'Tea', 47, 8],
    [/\bred bull/, 'Red Bull', 80, 8.4], [/\bcelsius/, 'Celsius', 200, 12], [/\bmonster|\benergy drinks?/, 'Energy drink', 160, 16], [/\bpre.?workout/, 'Pre-workout', 200, 0],
    [/\bdiet (coke|cola)|\bcoke zero/, 'Diet cola', 46, 12], [/\b(coke|cola|pepsi|dr\.? pepper|mountain dew)\b/, 'Cola', 34, 12]];
  var BOOZE = /\b(beers?|ipas?|lagers?|wines?|ciders?|seltzers?|shots?|whiske?y|bourbon|vodka|tequila|rum|gin|cocktails?|margaritas?|mimosas?|martinis?|drinks?)\b/;
  // Something to eat that is named after a drink: rum cake, coffee ice cream, beer bread.
  var EATEN = /\b(cakes?|ice cream|gelato|cookies?|bread|batter|battered|gums?|gummies|gummy|muffins?|brownies?|yogurt|sauce|chicken|brats?|cheese|extract|creamer|tiramisu|pudding|candy|glazed?|beans|donuts?|doughnuts?|vinaigrette|popsicles?)\b/;
  // Said not to have happened. Never logged as if it had.
  var NOT = /\b(didnt|did not|havent|have not|hasnt|wasnt|was not|isnt|wont|will not|never|no|without|skipped|skip|instead of|zero|stopped)\b/;
  // Words that sound like a drink and hold no alcohol: a flu shot, a root beer, a soft drink, vinegar.
  var DRY = /\b(flu|allergy|b-? ?12|vitamin|vaccine|covid|booster|tetanus|shingles|pneumonia|hepatitis|cortisone|steroid|insulin|testosterone|semaglutide|ozempic|wegovy|zepbound|mounjaro|ginger|turmeric|wellness|immunity|energy|protein|espresso|coffee) shots?\b|\bshots? of (espresso|coffee|ginger|turmeric|insulin|b-? ?12|vitamin)|\b(energy|protein|sports?|soft|electrolyte|recovery|hydration|collagen|coffee|chocolate|yogurt|probiotic|fruit|juice|malt) drinks?\b|\bdrinks? of (water|milk|juice)\b|\b(root|ginger|birch) beers?\b|\b(non|zero)[- ]?alcohol(ic)?\b|\balcohol[- ]free\b|\b(cider|wine) vinegar\b/;
  // No caffeine to speak of: decaf and herbal teas are logged as what they are, not as a coffee or a black tea.
  var NOCAF = /\bdecaf|\bcaffeine[- ]free\b|\b(herbal|chamomile|camomile|peppermint|spearmint|mint|rooibos|hibiscus|ginger|turmeric|lemon balm|valerian|sleepytime) (herbal )?teas?\b/;
  var CARDIO = [[/\b(ran|run|running|jog|jogged|jogging)\b/, 'Run'], [/\b(walk|walked|walking)\b/, 'Walk'], [/\b(bike|biked|biking|cycling|cycled|bike ride|spin)\b/, 'Bike'],
    [/\b(swim|swam|swimming)\b/, 'Swim'], [/\b(hike|hiked|hiking)\b/, 'Hike'], [/\b(row|rowed|rowing)\b/, 'Row'], [/\belliptical\b/, 'Elliptical'],
    [/\btreadmill\b/, 'Treadmill'], [/\b(stairs|stair ?master|stair climber)\b/, 'Stairs']];
  var FEEL = { awful: 1, terrible: 1, rough: 2, bad: 2, low: 2, meh: 3, okay: 3, ok: 3, fine: 3, alright: 3, good: 4, great: 5, amazing: 5, fantastic: 5, excellent: 5 };
  var MEALS = { breakfast: 'breakfast', brunch: 'breakfast', lunch: 'lunch', dinner: 'dinner', supper: 'dinner', snack: 'snack' };

  function num(w) {
    if (w === undefined || w === null) return null;
    if (/^\d+(\.\d+)?$/.test(w)) return +w;
    if (/^\d+\/\d+$/.test(w)) { var p = w.split('/'); return +p[0] / +p[1]; }
    return NUM.hasOwnProperty(w) ? NUM[w] : null;
  }
  // "two and a half", "1.5", "a couple of", "half a"
  function leadQty(s) {
    var m = s.match(/^(\d+(?:\.\d+)?|\d+\/\d+|[a-z]+)(?:\s+and\s+a\s+half)?(?:\s+of)?\s+/);
    if (!m) return { q: null, rest: s };
    var q = num(m[1]);
    if (q === null) return { q: null, rest: s };
    if (/and a half/.test(m[0])) q += 0.5;
    var rest = s.slice(m[0].length);
    if (m[1] === 'half') rest = rest.replace(/^(a|an)\s+/, '');
    if (m[1] === 'couple' || m[1] === 'a' && /^couple\b/.test(rest)) { q = 2; rest = rest.replace(/^couple\s+(of\s+)?/, ''); }
    return { q: q, rest: rest };
  }
  function anyNum(s, re) { var m = s.match(re); return m ? num(m[1]) : null; }
  function stem(w) { return w.length > 3 ? w.replace(/(ies)$/, 'y').replace(/(ches|shes|sses|xes|oes)$/, function (x) { return x.slice(0, -2); }).replace(/([^s])s$/, '$1') : w; }
  function toks(s) { return String(s).toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(function (w) { return w && ['a', 'an', 'the', 'of', 'my', 'some', 'with'].indexOf(w) < 0; }).map(stem); }

  function matchItem(list, phrase) {
    var pt = toks(phrase), best = null, bs = 0;
    if (!pt.length) return null;
    list.forEach(function (it) {
      var nt = toks(it.name), joined = nt.join(' '), pj = pt.join(' '), sc = 0;
      if (!nt.length) return;
      if (joined === pj) sc = 1;
      else if ((' ' + pj + ' ').indexOf(' ' + joined + ' ') >= 0) sc = 0.92;
      else if (pj.length >= 4 && (' ' + joined + ' ').indexOf(' ' + pj + ' ') >= 0) sc = 0.85;
      else {
        var hit = pt.filter(function (w) { return nt.indexOf(w) >= 0; }).length;
        sc = hit / Math.max(pt.length, nt.length) * 0.9;
      }
      if (it.fav) sc += 0.01;
      if (sc > bs) { bs = sc; best = it; }
    });
    return bs >= 0.6 ? best : null;
  }

  function unitName(u) {
    u = u.replace(/glasses$/, 'glass').replace(/(ounces|ounce)$/, 'oz');
    if (u !== 'glass') u = u.replace(/s$/, '');
    return u.replace(/^(milliliter|millilitre)$/, 'ml').replace(/^(liter|litre)$/, 'l');
  }
  function waterMl(q, unit, units) {
    var per = { ml: 1, milliliter: 1, millilitre: 1, l: 1000, liter: 1000, litre: 1000, oz: 29.57, ounce: 29.57, cup: 240, glass: 250, bottle: 500, can: 355, mug: 300, jug: 1000, pint: 473, quart: 946, gallon: 3785 }[unit];
    if (per) return Math.round((q || 1) * per);
    if (q === null) return 250;
    if (units === 'us' && q <= 100) return Math.round(q * 29.57);
    return q >= 50 ? Math.round(q) : Math.round(q * 250);
  }

  // A size in the words: "16 oz", "500 ml", "a 20-ounce". Returns { ml, rest } with the size taken out, or null.
  var SIZE = /\b(\d+(?:\.\d+)?)\s*-?\s*(fl\.? oz|fluid ounces?|oz|ounces?|ml|milliliters?|millilitres?)\b/;
  function sized(p) {
    var m = SIZE.exec(p); if (!m) return null;
    return { ml: +m[1] * (/^m/.test(m[2]) ? 1 : 29.57), rest: (p.slice(0, m.index) + ' ' + p.slice(m.index + m[0].length)).replace(/\s+/g, ' ').trim() };
  }
  // The same amount in another unit of its kind (g and oz, cups and ml), or null when one does not turn into the other.
  var MASS = { g: 1, gram: 1, kg: 1000, oz: 28.35, ounce: 28.35, lb: 453.6, pound: 453.6 }, VOL = { ml: 1, l: 1000, liter: 1000, cup: 240, tbsp: 15, tablespoon: 15, tsp: 5, teaspoon: 5 };
  function convert(q, from, to) {
    from = from.replace(/s$/, ''); to = to.replace(/s$/, '');
    if (from === to) return q;
    var T = MASS[from] && MASS[to] ? MASS : VOL[from] && VOL[to] ? VOL : null;
    return T ? q * T[from] / T[to] : null;
  }

  /* ---------- when it happened ----------
     "at 7am", "yesterday evening", "2 hours ago", "last night at 11". Lumen's day runs from its start (3 AM unless changed),
     so 1 AM belongs to the evening before. o: { now: 'YYYY-MM-DDTHH:MM', day: the day being logged }.
     Returns { rest, at, about }: at is null when the words give no time; about marks one worked out from "this morning". */
  var DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'], PART = { morning: 480, afternoon: 840, evening: 1140, night: 1200 };
  function two(n) { return (n < 10 ? '0' : '') + n; }
  function shiftDay(d, n) { return new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10); }
  function stampMs(a) { return Date.parse(a + ':00Z'); }
  function when(p, S, o) {
    var s = ' ' + p + ' ', m, day = null, part = '', mins = null, ap = '', now = o.now, isNow = o.day === LS.dayOf(S, now);
    function take(re) { var x = re.exec(s); if (x) s = s.slice(0, x.index) + ' ' + s.slice(x.index + x[0].length); return x; }
    function done(at, about) { return { rest: s.replace(/\s+/g, ' ').trim(), at: at, about: !!about }; }
    if ((m = take(/\s(?:about |around )?(\d+(?:\.\d+)?|half an?|an?|one|two|three|four|five|six|couple(?: of)?|a couple(?: of)?)\s*(hours?|hrs?|minutes?|mins?)\s+ago(?=\s)/))) {
      var n = /^half/.test(m[1]) ? .5 : /couple/.test(m[1]) ? 2 : num(m[1]), back = n * (/^h/.test(m[2]) ? 60 : 1);
      return done(isNow && back <= 2880 ? new Date(stampMs(now) - Math.round(back) * 6e4).toISOString().slice(0, 16) : null, true);
    }
    if ((m = take(/\s(?:from )?last night(?=\s)/))) { day = -1; part = 'night'; }
    else if ((m = take(/\s(?:from )?yesterday(?: (morning|afternoon|evening|night))?(?=\s)/))) { day = -1; part = m[1] || ''; }
    else if ((m = take(/\s(?:in )?this (morning|afternoon|evening)(?=\s)/))) part = m[1];
    else if ((m = take(/\stonight(?=\s)/))) part = 'tonight';
    else if ((m = take(/\s(?:on |last )?(sunday|monday|tuesday|wednesday|thursday|friday|saturday)(?: (morning|afternoon|evening|night))?(?=\s)/))) {
      day = -((new Date(o.day + 'T12:00:00Z').getUTCDay() - DAYS.indexOf(m[1]) + 7) % 7 || 7); part = m[2] || '';
    }
    if ((m = take(/\s(?:at |around |about |@ ?)?(1[0-2]|0?[1-9])(?::([0-5]\d))?\s*([ap])m(?=\s)/))) { mins = (+m[1] % 12) * 60 + (+m[2] || 0); ap = m[3]; if (ap === 'p') mins += 720; }
    else if ((m = take(/\s(?:at |around |about )?(noon|midday|midnight)(?=\s)/))) { mins = m[1] === 'midnight' ? 0 : 720; ap = 'x'; }
    else if ((m = take(/\s(?:at |around |about |@ ?)([01]?\d|2[0-3]):([0-5]\d)(?=\s)/))) { mins = +m[1] * 60 + +m[2]; if (+m[1] > 12 || m[1] === '0' || m[1].length === 2 && m[1].charAt(0) === '0') ap = 'x'; }
    else if ((m = take(/\s(?:at |@ ?)(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)(?=\s*$)/)) && num(m[1]) <= 23) { mins = num(m[1]) * 60; if (num(m[1]) > 12 || m[1] === '0') ap = 'x'; }
    if (mins === null && day === null && !part) return { rest: p, at: null, about: false };
    var base = day === null ? o.day : shiftDay(o.day, day), today = isNow && day === null, about = mins === null;
    function st(d, t) { return LS.stampFor(S, d, two(Math.floor(t / 60) % 24) + ':' + two(t % 60)); }
    if (about) {
      if (part === 'tonight') return done(null);
      var guess = st(base, part ? PART[part] : 720);
      var T = done(guess > now ? null : guess, true); T.bare = !part; return T;
    }
    // No am or pm said: a part of the day decides; else, today, whichever was last; else ordinary waking hours.
    var opts = ap ? [mins] : [mins % 720, mins % 720 + 720];
    if (!ap && part) opts = [part === 'morning' ? opts[0] : part === 'afternoon' ? opts[1] : mins % 720 < 240 && part !== 'evening' ? opts[0] : opts[1]];
    else if (!ap && !today) opts = [mins % 720 >= 420 ? opts[0] : opts[1]];
    var L = [];
    opts.forEach(function (t) { L.push(st(base, t)); if (today) L.push(st(shiftDay(base, -1), t)); });
    L = L.filter(function (a) { return a <= now && (!today || a.slice(0, 10) === now.slice(0, 10) || stampMs(now) - stampMs(a) <= 12 * 36e5); }).sort();
    return done(L.length ? L[L.length - 1] : null);
  }

  // "an hour and a half" is one length of time and "two and a half eggs" one amount: put in figures before "and" splits the words.
  function figures(s) {
    var N = '(\\d+(?:\\.\\d+)?|an?|one|two|three|four|five|six|seven|eight|nine|ten)';
    return s.replace(/\b([ap])\.\s?m\b\.?/g, '$1m')
      .replace(new RegExp('\\b' + N + '\\s*(?:hours?|hrs?)\\s+and\\s+(?:a\\s+)?half\\b', 'g'), function (m, a) { return Math.round((num(a) + .5) * 60) + ' minutes'; })
      .replace(new RegExp('\\b' + N + '\\s*(?:hours?|hrs?)\\s+and\\s+(\\d+|five|ten|fifteen|twenty|thirty|forty|fifty)\\s*(?:minutes?|mins?)\\b', 'g'), function (m, a, b) { return Math.round(num(a) * 60 + num(b)) + ' minutes'; })
      .replace(new RegExp('\\b' + N + '\\s+and\\s+a\\s+half\\b', 'g'), function (m, a) { return String(num(a) + .5); });
  }

  // Split the words into pieces, one thing each.
  function pieces(text, keep) {
    var s = ' ' + figures(String(text || '').toLowerCase()).replace(/[’']/g, '').replace(/&/g, ' and ').replace(/\b[1-9]\d{0,2}(?:,\d{3})+\b/g, function (n) { return n.replace(/,/g, ''); }).replace(/\s+/g, ' ') + ' ', saved = [];
    keep.slice().sort(function (a, b) { return b.length - a.length; }).forEach(function (k) {
      if (!/ (and|with|n) /.test(' ' + k + ' ')) return;
      var re = new RegExp('\\b' + k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'g');
      s = s.replace(re, function (m) { saved.push(m); return ' §' + (saved.length - 1) + '§ '; });
    });
    return s.split(/\s*(?:[,;!?]|\.(?!\d)|\band then\b|\bthen\b|\balso\b|\bplus\b|\bwith\b|\band\b)\s*/).map(function (p) {
      return p.replace(/§(\d+)§/g, function (m, i) { return saved[+i]; }).replace(/\s+/g, ' ').trim();
    }).filter(Boolean);
  }
  function tidy(p) {
    return p.replace(/^(so |um |uh |okay |ok |well |today |this morning |tonight |earlier )+/, '')
      .replace(/^(i |i've |ive |i have |i just |just |we )?(also )?(had|have|ate|eaten|drank|drunk|drink|took|take|taken|did|done|went for|went on|went|got|grabbed|finished|log|logged)\s+/, '')
      .replace(/\b(for|at) (breakfast|brunch|lunch|dinner|supper|snack)\b/, '').replace(/\b(today|this morning|tonight|earlier|just now)\b/, '').replace(/\s+/g, ' ').trim();
  }

  /* Returns { items: [{ type, fields, label, detail, itemId?, guess? }], unknown: [phrase], meal }.
     opts.hour picks the meal when the words don't name one. opts.now and opts.day (LS stamps) let it read times: an entry
     then carries at, and about when the time is a guess. left: words said not to have happened, or that it can't log. */
  function parse(text, S, opts) {
    opts = opts || {};
    var raw = String(text || '').toLowerCase(), units = S && S.units === 'us' ? 'us' : 'metric';
    var foods = (S && S.items && S.items.food || []).filter(function (x) { return !x.del; }),
      sups = (S && S.items && S.items.supplement || []).filter(function (x) { return !x.del; });
    var mm = raw.match(/\b(breakfast|brunch|lunch|dinner|supper|snack)\b/), meal = mm ? MEALS[mm[1]] : LS.mealFor(opts.hour !== undefined ? opts.hour : new Date().getHours());
    var keep = KEEP.concat(foods.map(function (f) { return String(f.name).toLowerCase(); }));
    var out = [], unknown = [], left = [], cur = null, seenAt = [];
    var clock = opts.now ? { now: opts.now, day: opts.day || LS.dayOf(S, opts.now) } : null;
    function put(x) { x.piece = cur; out.push(x); }

    // Whole-sentence things first: weight and how you feel.
    var w = raw.match(/\b(?:weigh|weighed|weight(?: is| was)?)\s*(?:in at\s*)?(\d{2,3}(?:\.\d+)?)(?![\d.]*\d)\s*(lbs?|pounds?|kgs?|kilos?|kilograms?)?/);
    if (w) {
      var wv = +w[1], kg = /^k/.test(w[2] || '') ? wv : /^(lb|pound)/.test(w[2] || '') || units === 'us' ? wv / 2.20462 : wv;
      // Kept as finely as the weight form keeps it: rounded to 0.1 kg, 184.6 lb came back as 184.5.
      if (kg >= 20 && kg <= 400) out.push({ type: 'weight', fields: { kg: Math.round(kg * 1000) / 1000 }, label: 'Weight', detail: w[1] + ' ' + (w[2] || (units === 'us' ? 'lb' : 'kg')) });
      else left.push(w[0]);
    } else if (/\bweigh(?:t|ed)?\b/.test(raw) && /\d{4}/.test(raw)) left.push(raw.trim());
    var fm = raw.match(/\b(?:feel|feeling|felt|mood(?: is| was)?)\s+(?:like\s+(?:a\s+)?)?(?:(\d)(?:\s*(?:\/|out of)\s*(?:5|five))?|([a-z]+))/);
    if (fm && /\b(not|n'?t|n’t|never|hardly|dont|didnt|isnt)\s+(?:\w+\s+)?$/.test(raw.slice(0, fm.index)) || fm && /^not?$/.test(fm[2] || '')) { left.push(fm[2] === 'not' || fm[2] === 'no' ? raw.slice(fm.index).split(/[,.;]| and /)[0].trim() : ('not ' + fm[0])); fm = null; }
    if (fm) {
      var sc = fm[1] ? +fm[1] : FEEL[fm[2]];
      if (sc >= 1 && sc <= 5) out.push({ type: 'mood', fields: { score: sc }, label: 'Check-in', detail: 'feel ' + sc + '/5' });
      else left.push(fm[0]);
    }

    pieces(raw, keep).forEach(function (p0, pi) {
      cur = pi;
      if (clock) { var wh = when(p0, S, clock); p0 = wh.rest; seenAt[pi] = wh.at ? { at: wh.at, about: wh.about, bare: wh.bare } : null; }
      var p = tidy(p0);
      if (!p || /^(?:(?:i|im|my|not|am|do|dont|didnt)\s+)*(weigh|weighed|weight|feel|feeling|felt|mood)\b/.test(p) || /^(i'?m|im|i am|it was|that'?s|that is|thats|nothing|no)\b/.test(p) && !/\bno (alcohol|drinks?|booze)\b/.test(p)) { if (/^no\b/.test(p)) left.push(p); return; }
      if (/\b(breakfast|brunch|lunch|dinner|supper|snack)$/.test(p) && p.split(' ').length <= 2) return;
      if (/^(bp|blood pressure)\b|\b\d{2,3}\s*(\/|over)\s*\d{2,3}\b/.test(p)) { left.push(p); return; } // needs its own page: two numbers, never a food
      if (/\b(didnt|did not|havent|have not) (drink|drank|drunk)( any)?( alcohol| at all)?$/.test(p)) p = 'no alcohol';
      if (NOT.test(p) && !/\bno (alcohol|drinks?|booze)\b/.test(p) && !/\b(no|zero|without) (sugar|added|fat|salt|pulp|bun|cal|calorie|carb|ice)\b/.test(p)) { left.push(p); return; }
      var lq = leadQty(p), q = lq.q, rest = lq.rest, eaten = EATEN.test(p);

      // Water
      if (/\bwaters?\b/.test(p) && !/\b(sparkling|coconut|vitamin|tonic|chestnuts?|crackers?|ice)\b/.test(p)) {
        var um = p.match(/(\d+\/\d+|\d+(?:\.\d+)?|half(?: an?)?)?\s*\b(ml|milliliters?|millilitres?|l|liters?|litres?|oz|ounces?|cups?|glass(?:es)?|bottles?|cans?|mugs?|jugs?|pints?|quarts?|gallons?)\b/) ||
            p.match(/(\d+(?:\.\d+)?)\s*(ml|l|oz)\b/),
          unit = um ? unitName(um[2]) : null,
          wq = um && um[1] ? num(um[1].replace(/^(half).*/, '$1')) : q;
        var ml = waterMl(wq, unit, units), z = sized(p), many = z && leadQty(z.rest).q; // "two 16 oz waters"
        if (many) ml = Math.round(z.ml * many);
        if (!(ml >= 1 && ml <= 10000)) { left.push(p); return; }
        put({ type: 'water', fields: { ml: ml }, label: 'Water', detail: (units === 'us' ? Math.round(ml / 29.57) + ' oz' : ml + ' ml') });
        return;
      }
      // Alcohol
      if (/\bno (alcohol|drinks?|booze)\b/.test(p)) { put({ type: 'alcohol', fields: { drinks: 0 }, label: 'Alcohol', detail: 'none today' }); return; }
      if (BOOZE.test(rest) && !DRY.test(rest) && !eaten) {
        var bz = sized(p), bl = bz ? leadQty(bz.rest) : lq, full = /\bbottles? of (\w+ )*wine\b/.test(rest), // a bottle of wine is about 5 standard drinks
          bn = bl.rest.replace(/\b(glass|glasses|pint|pints|bottle|bottles|can|cans|pack|of)\b/g, '').replace(/\s+/g, ' ').trim(), dr = Math.round((bl.q || 1) * (full ? 5 : 1) * 100) / 100;
        if (dr > 50) { left.push(p); return; }
        put({ type: 'alcohol', fields: { drinks: dr, name: bn }, label: 'Alcohol', detail: full ? 'about ' + dr + ' drinks, ' + rest : dr + ' ' + bn });
        return;
      }
      // Caffeine
      var cm = p.match(/(\d+)\s*mg\b(?:\s+(?:of\s+)?caffeine)?/);
      if (!cm && /\bcaffeine\b/.test(p)) cm = p.match(/^(\d{2,3}) caffeine\b|^caffeine (\d{2,3})$/);
      for (var i = 0; i < CAFF.length; i++) if (CAFF[i][0].test(rest) && (cm || !NOCAF.test(rest) && !eaten) || cm && /caffeine/.test(p)) {
        var nm = cm && /caffeine/.test(p) && !CAFF[i][0].test(rest) ? 'Caffeine' : CAFF[i][1], cz = sized(p), cq = (cz ? leadQty(cz.rest).q : q) || 1,
          mg = cm ? +(cm[1] || cm[2]) : Math.round(cq * CAFF[i][2] * (cz && CAFF[i][3] ? cz.ml / 29.57 / CAFF[i][3] : 1));
        var sf = matchItem(foods, rest);
        if (sf && toks(sf.name).join(' ') === toks(rest).join(' ')) break; // a coffee you saved as a food logs as that food
        if (!(mg >= 1 && mg <= 2000)) { left.push(p); return; }
        put({ type: 'caffeine', fields: { mg: mg, name: nm }, label: 'Caffeine', detail: mg + ' mg, ' + nm.toLowerCase() + (cm ? '' : ' (typical)'), guess: !cm });
        return;
      }
      // Cardio
      for (var j = 0; j < CARDIO.length; j++) if (CARDIO[j][0].test(p) && /\b(\d|minute|min|hour|hr|mile|km|kilomet)/.test(p) || CARDIO[j][0].test(p) && /^(went |a )?(for )?(a )?(run|walk|jog|bike ride|swim|hike)\b/.test(p0.replace(/^(i |i've |i )?(went|did|had)\s+/, ''))) {
        var min = anyNum(p, /(\d+(?:\.\d+)?|[a-z]+)\s*(?:-\s*)?(?:minutes?|mins?)\b/), hrs = anyNum(p, /(\d+(?:\.\d+)?|[a-z]+|half an?)\s*(?:hours?|hrs?)\b/);
        if (/half an hour/.test(p)) hrs = 0.5;
        var mi = anyNum(p, /(\d+(?:\.\d+)?|[a-z]+)\s*(?:miles?|mi)\b/), km = anyNum(p, /(\d+(?:\.\d+)?|[a-z]+)\s*(?:km|kilomet(?:er|re)s?|k)\b(?! steps)/);
        var f = { activity: CARDIO[j][1] }, mins = (min || 0) + (hrs || 0) * 60;
        if (mins) f.min = Math.round(mins);
        if (mi) f.km = Math.round(mi * 1.609 * 100) / 100; else if (km) f.km = km;
        put({ type: 'cardio', fields: f, label: 'Cardio', detail: CARDIO[j][1] + (f.min ? ', ' + f.min + ' min' : '') + (mi ? ', ' + mi + ' mi' : km ? ', ' + km + ' km' : ''), needs: f.min ? null : 'min' });
        return;
      }
      // Supplements you saved
      var sp = matchItem(sups, rest.replace(/\b(pills?|capsules?|tablets?|gummies|gummy|softgels?)\b/g, ''));
      if (sp && (/\b(took|take|taken)\b/.test(p0) || toks(sp.name).join(' ') === toks(rest).join(' ') || matchItem(foods, rest) === null)) {
        var sfld = { name: sp.name }; if (sp.dose !== undefined) sfld.dose = sp.dose; if (sp.unit) sfld.unit = sp.unit;
        // An amount said out loud is the amount taken: "2 magnesium" is two of them, "magnesium 400 mg" is 400 mg.
        var sm = p.match(/\b(\d[\d.]*)\s*(mg|mcg|g|iu|ml)\b/), sq = sm ? leadQty(p.replace(sm[0], ' ').replace(/\s+/g, ' ').trim()).q : q;
        if (/^\d/.test(sp.name) && matchItem([sp], p) && toks(p).join(' ').indexOf(toks(sp.name).join(' ')) === 0) sq = null; // 5-HTP: the number is its name
        if (sm && toks(sp.name).join(' ').indexOf(toks(sm[0]).join(' ')) < 0) { sfld.dose = +sm[1] * (sq || 1); sfld.unit = { iu: 'IU', ml: 'mL' }[sm[2]] || sm[2]; }
        else if (sq !== null && sp.dose !== undefined) sfld.dose = /^(mg|mcg|g|iu|ml)$/i.test(sp.unit || '') ? sq * sp.dose : sq;
        put({ type: 'supplement', fields: sfld, label: 'Supplement', detail: sp.name + (sp.dose !== undefined ? ', ' + LS.doseWords(sfld.dose, sfld.unit) : ''), itemId: sp.id });
        return;
      }
      // Foods you saved
      // "200 g of Huel" is 200 g, not 200 helpings; an amount that can't be turned into the saved unit is left to a search.
      var am = p.match(/\b(\d+\/\d+|\d+(?:\.\d+)?|half|an?|one|two|three|four)\s*(g|grams?|kg|oz|ounces?|lbs?|pounds?|ml|l|liters?|cups?|tbsp|tablespoons?|tsp|teaspoons?)\b/),
        it = matchItem(foods, rest) || am && matchItem(foods, p.replace(am[0], ' '));
      if (it) {
        var bq = +it.qty || 1, unitTxt = String(it.unit || 'serving'), massy = /^(g|gram|grams|ml|oz|ounce|ounces|kg|lb|cup|cups|tbsp|tsp)\b/.test(unitTxt);
        var nq = q === null ? bq : massy ? q * bq : q;
        if (am && toks(it.name).join(' ').indexOf(toks(am[0]).join(' ')) < 0) { nq = convert(num(am[1]), am[2], unitTxt.toLowerCase().replace(/ .*$/, '')); if (nq === null) { unknown.push({ phrase: p, qty: null }); return; } }
        var fct = nq / bq, fd = { name: it.name, meal: mm ? meal : seenAt[pi] ? LS.mealFor(+seenAt[pi].at.slice(11, 13)) : meal, qty: Math.round(nq * 100) / 100, unit: it.unit || 'serving' };
        (LS.FOOD_NUTR || []).forEach(function (k) { if (it[k] !== undefined) fd[k] = ['kcal', 'sodium', 'chol', 'potassium', 'calcium'].indexOf(k) >= 0 ? Math.round(it[k] * fct) : Math.round(it[k] * fct * 10) / 10; });
        if (it.barcode) fd.barcode = it.barcode; if (it.db) fd.db = it.db;
        put({ type: 'food', fields: fd, label: it.name, detail: fd.qty + ' ' + String(fd.unit).replace(/ \(.*\)$/, '') + (fd.kcal !== undefined ? ' · ' + fd.kcal + ' kcal' : ''), itemId: it.id });
        return;
      }
      // Something to eat it doesn't know: left for a search, or saved by name only.
      var name = rest.replace(/\b(a|an|some|the|my)\b/g, '').replace(/\s+/g, ' ').trim();
      if (name.length >= 2 && !/^(and|then|it|that|this|so|too)$/.test(name)) unknown.push({ phrase: name, qty: q });
    });
    // One time said for several things covers them all. With several times, a thing without one takes the next, else the last.
    var said = seenAt.filter(Boolean);
    if (said.length) out.forEach(function (x) {
      var i = x.piece || 0, t = null, j;
      for (j = i; j < seenAt.length && !t; j++) t = seenAt[j];
      for (j = i - 1; j >= 0 && !t; j--) t = seenAt[j];
      if (!t) return;
      // "Two beers yesterday" says no hour: the evening for a drink, midday for anything else.
      x.at = t.bare && x.type === 'alcohol' && x.fields.drinks ? t.at.slice(0, 11) + '20:00' : t.at; if (t.about) x.about = true;
      if (x.type === 'food' && !mm) x.fields.meal = LS.mealFor(+t.at.slice(11, 13));
    });
    out.forEach(function (x) { delete x.piece; });
    return { items: out, unknown: unknown, left: left, meal: meal };
  }

  var api = { parse: parse, pieces: pieces, matchItem: matchItem, leadQty: leadQty };
  root.LumenVoice = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
