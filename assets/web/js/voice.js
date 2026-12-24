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
    'surf and turf', 'franks and beans', 'half and half'];
  var CAFF = [[/\bespresso|\bshots? of espresso/, 'Espresso', 63], [/\bcold brew/, 'Cold brew', 200], [/\blatte|\bcappuccino|\bflat white|\bmocha|\bamericano/, 'Espresso drink', 126],
    [/\bcoffees?\b/, 'Coffee', 95], [/\bgreen tea/, 'Green tea', 28], [/\bmatcha/, 'Matcha', 70], [/\b(black )?teas?\b/, 'Tea', 47],
    [/\bred bull/, 'Red Bull', 80], [/\bcelsius/, 'Celsius', 200], [/\bmonster|\benergy drinks?/, 'Energy drink', 160], [/\bpre.?workout/, 'Pre-workout', 200],
    [/\bdiet (coke|cola)|\bcoke zero/, 'Diet cola', 46], [/\b(coke|cola|pepsi|dr\.? pepper|mountain dew)\b/, 'Cola', 34]];
  var BOOZE = /\b(beers?|ipas?|lagers?|wines?|ciders?|seltzers?|shots?|whiske?y|bourbon|vodka|tequila|rum|gin|cocktails?|margaritas?|mimosas?|martinis?|drinks?)\b/;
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
    var per = { ml: 1, milliliter: 1, millilitre: 1, l: 1000, liter: 1000, litre: 1000, oz: 29.57, ounce: 29.57, cup: 240, glass: 250, bottle: 500, can: 355, mug: 300, jug: 1000 }[unit];
    if (per) return Math.round((q || 1) * per);
    if (q === null) return 250;
    if (units === 'us' && q <= 100) return Math.round(q * 29.57);
    return q >= 50 ? Math.round(q) : Math.round(q * 250);
  }

  // Split the words into pieces, one thing each.
  function pieces(text, keep) {
    var s = ' ' + String(text || '').toLowerCase().replace(/[’']/g, '').replace(/&/g, ' and ').replace(/\b[1-9]\d{0,2}(?:,\d{3})+\b/g, function (n) { return n.replace(/,/g, ''); }).replace(/\s+/g, ' ') + ' ', saved = [];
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
     opts.hour picks the meal when the words don't name one. */
  function parse(text, S, opts) {
    opts = opts || {};
    var raw = String(text || '').toLowerCase(), units = S && S.units === 'us' ? 'us' : 'metric';
    var foods = (S && S.items && S.items.food || []).filter(function (x) { return !x.del; }),
      sups = (S && S.items && S.items.supplement || []).filter(function (x) { return !x.del; });
    var mm = raw.match(/\b(breakfast|brunch|lunch|dinner|supper|snack)\b/), meal = mm ? MEALS[mm[1]] : LS.mealFor(opts.hour !== undefined ? opts.hour : new Date().getHours());
    var keep = KEEP.concat(foods.map(function (f) { return String(f.name).toLowerCase(); }));
    var out = [], unknown = [];

    // Whole-sentence things first: weight and how you feel.
    var w = raw.match(/\b(?:weigh|weighed|weight(?: is| was)?)\s*(?:in at\s*)?(\d{2,3}(?:\.\d+)?)\s*(lbs?|pounds?|kgs?|kilos?|kilograms?)?/);
    if (w) {
      var wv = +w[1], kg = /^k/.test(w[2] || '') ? wv : /^(lb|pound)/.test(w[2] || '') || units === 'us' ? wv / 2.20462 : wv;
      out.push({ type: 'weight', fields: { kg: Math.round(kg * 10) / 10 }, label: 'Weight', detail: w[1] + ' ' + (w[2] || (units === 'us' ? 'lb' : 'kg')) });
    }
    var fm = raw.match(/\b(?:feel|feeling|felt|mood(?: is| was)?)\s+(?:like\s+(?:a\s+)?)?(?:(\d)(?:\s*(?:\/|out of)\s*(?:5|five))?|([a-z]+))/);
    if (fm) {
      var sc = fm[1] ? +fm[1] : FEEL[fm[2]];
      if (sc >= 1 && sc <= 5) out.push({ type: 'mood', fields: { score: sc }, label: 'Check-in', detail: 'feel ' + sc + '/5' });
    }

    pieces(raw, keep).forEach(function (p0) {
      var p = tidy(p0);
      if (!p || /^(weigh|weighed|weight|feel|feeling|felt|mood)\b/.test(p) || /^(i'?m|im|i am|it was|that'?s|that is|thats|nothing|no)\b/.test(p) && !/\bno (alcohol|drinks?|booze)\b/.test(p)) return;
      if (/\b(breakfast|brunch|lunch|dinner|supper|snack)$/.test(p) && p.split(' ').length <= 2) return;
      var lq = leadQty(p), q = lq.q, rest = lq.rest;

      // Water
      if (/\bwaters?\b/.test(p) && !/\b(sparkling|coconut|vitamin|tonic)\b/.test(p)) {
        var um = p.match(/(\d+(?:\.\d+)?)?\s*(ml|milliliters?|millilitres?|l|liters?|litres?|oz|ounces?|cups?|glass(?:es)?|bottles?|cans?|mugs?|jugs?)\b/),
          unit = um ? unitName(um[2]) : null,
          wq = um && um[1] ? +um[1] : q;
        var ml = waterMl(wq, unit, units);
        out.push({ type: 'water', fields: { ml: ml }, label: 'Water', detail: (units === 'us' ? Math.round(ml / 29.57) + ' oz' : ml + ' ml') });
        return;
      }
      // Alcohol
      if (/\bno (alcohol|drinks?|booze)\b/.test(p)) { out.push({ type: 'alcohol', fields: { drinks: 0 }, label: 'Alcohol', detail: 'none today' }); return; }
      if (BOOZE.test(rest) && !DRY.test(rest)) {
        var bn = rest.replace(/\b(glass|glasses|pint|pints|bottle|bottles|can|cans|of)\b/g, '').replace(/\s+/g, ' ').trim();
        out.push({ type: 'alcohol', fields: { drinks: q || 1, name: bn }, label: 'Alcohol', detail: (q || 1) + ' ' + bn });
        return;
      }
      // Caffeine
      var cm = p.match(/(\d+)\s*mg\b(?:\s+(?:of\s+)?caffeine)?/);
      for (var i = 0; i < CAFF.length; i++) if (CAFF[i][0].test(rest) && (cm || !NOCAF.test(rest)) || cm && /caffeine/.test(p)) {
        var nm = cm && /caffeine/.test(p) && !CAFF[i][0].test(rest) ? 'Caffeine' : CAFF[i][1], mg = cm ? +cm[1] : Math.round((q || 1) * CAFF[i][2]);
        var sf = matchItem(foods, rest);
        if (sf && toks(sf.name).join(' ') === toks(rest).join(' ')) break; // a coffee you saved as a food logs as that food
        out.push({ type: 'caffeine', fields: { mg: mg, name: nm }, label: 'Caffeine', detail: mg + ' mg, ' + nm.toLowerCase() + (cm ? '' : ' (typical)'), guess: !cm });
        return;
      }
      // Cardio
      for (var j = 0; j < CARDIO.length; j++) if (CARDIO[j][0].test(p) && /\b(\d|minute|min|hour|hr|mile|km|kilomet)/.test(p) || CARDIO[j][0].test(p) && /^(went |a )?(for )?(a )?(run|walk|jog|bike ride|swim|hike)\b/.test(p0.replace(/^(i |i've |i )?(went|did|had)\s+/, ''))) {
        var min = anyNum(p, /(\d+(?:\.\d+)?|[a-z]+)\s*(?:-\s*)?(?:minutes?|mins?)\b/), hrs = anyNum(p, /(\d+(?:\.\d+)?|[a-z]+|half an?)\s*(?:hours?|hrs?)\b/);
        if (/half an hour/.test(p)) hrs = 0.5;
        var mi = anyNum(p, /(\d+(?:\.\d+)?|[a-z]+)\s*(?:miles?|mi)\b/), km = anyNum(p, /(\d+(?:\.\d+)?|[a-z]+)\s*(?:km|kilomet(?:er|re)s?|k)\b/);
        var f = { activity: CARDIO[j][1] }, mins = (min || 0) + (hrs || 0) * 60;
        if (mins) f.min = Math.round(mins);
        if (mi) f.km = Math.round(mi * 1.609 * 100) / 100; else if (km) f.km = km;
        out.push({ type: 'cardio', fields: f, label: 'Cardio', detail: CARDIO[j][1] + (f.min ? ', ' + f.min + ' min' : '') + (mi ? ', ' + mi + ' mi' : km ? ', ' + km + ' km' : ''), needs: f.min ? null : 'min' });
        return;
      }
      // Supplements you saved
      var sp = matchItem(sups, rest.replace(/\b(pills?|capsules?|tablets?|gummies|gummy|softgels?)\b/g, ''));
      if (sp && (/\b(took|take|taken)\b/.test(p0) || toks(sp.name).join(' ') === toks(rest).join(' ') || matchItem(foods, rest) === null)) {
        var sfld = { name: sp.name }; if (sp.dose !== undefined) sfld.dose = sp.dose; if (sp.unit) sfld.unit = sp.unit;
        out.push({ type: 'supplement', fields: sfld, label: 'Supplement', detail: sp.name + (sp.dose !== undefined ? ', ' + LS.doseWords(sp.dose, sp.unit) : ''), itemId: sp.id });
        return;
      }
      // Foods you saved
      var it = matchItem(foods, rest);
      if (it) {
        var bq = +it.qty || 1, unitTxt = String(it.unit || 'serving'), massy = /^(g|gram|grams|ml|oz|ounce|ounces|kg|lb|cup|cups|tbsp|tsp)\b/.test(unitTxt);
        var nq = q === null ? bq : massy ? q * bq : q, fct = nq / bq, fd = { name: it.name, meal: meal, qty: Math.round(nq * 100) / 100, unit: it.unit || 'serving' };
        (LS.FOOD_NUTR || []).forEach(function (k) { if (it[k] !== undefined) fd[k] = ['kcal', 'sodium', 'chol', 'potassium', 'calcium'].indexOf(k) >= 0 ? Math.round(it[k] * fct) : Math.round(it[k] * fct * 10) / 10; });
        if (it.barcode) fd.barcode = it.barcode; if (it.db) fd.db = it.db;
        out.push({ type: 'food', fields: fd, label: it.name, detail: fd.qty + ' ' + String(fd.unit).replace(/ \(.*\)$/, '') + (fd.kcal !== undefined ? ' · ' + fd.kcal + ' kcal' : ''), itemId: it.id });
        return;
      }
      // Something to eat it doesn't know: left for a search, or saved by name only.
      var name = rest.replace(/\b(a|an|some|the|my)\b/g, '').replace(/\s+/g, ' ').trim();
      if (name.length >= 2 && !/^(and|then|it|that|this|so|too)$/.test(name)) unknown.push({ phrase: name, qty: q });
    });
    return { items: out, unknown: unknown, meal: meal };
  }

  var api = { parse: parse, pieces: pieces, matchItem: matchItem };
  root.LumenVoice = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
