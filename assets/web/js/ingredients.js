/* Lumen ingredients: products with several ingredients (a multivitamin, gummies, a hair supplement), the
   day's ingredient totals, and the import file that adds supplements and skincare products.

   A saved supplement keeps ings = what ONE unit holds ([{ n, a, u }]). A logged dose copies them, and the
   day's totals are each amount times the dose. Vitamins and minerals that foods also carry count toward the
   day's nutrient totals too, marked as from supplements.

   The import (lumenImport: 1) is merge-only: it adds items that are not there, and fills in only what an
   existing item is missing. It never logs, deletes, or changes a dose, a time, a reminder or a count.

   It can also hold nights away and tags that repeat every night, with an estimated past:
     nightsAway: [{ from, to }]                     first and last night slept away
     tags: [{ name, same: [other names for it], from, min, note, home: true (not on nights away),
              past: { from, off: [days it did not happen] } }]
   And habits, and weekdays for the nights of a skincare rotation:
     habits: [{ name, same, when: 'morning'|'afternoon'|'evening', days: ['mon', ...] or perWeek: 3, avoid, cue, small }]
     rotation: { evening: [{ name, days: ['mon', 'wed'], steps: [...] }, ...] }
   Any row can start as left out in the preview with "add": false. A step named after a skincare product that is left
   out is dropped from the rotation too.
   A habit already on the list under its name or one of the names in same is left alone.
   A tag is only ever set to repeat (LS.tagRules). An answer already logged always wins over it. */
(function (root) {
  'use strict';
  var commas = (root.LumenParse || require('./parse.js')).commas; // "1,250" is 1250, "1,5" is 1.5

  // Ingredient names that match a food nutrient, with that nutrient's unit.
  var NUTR = [
    [/^(vitamin c|vit\.? c|ascorbic acid|ascorbate|sodium ascorbate|calcium ascorbate)\b/, 'vitC', 'mg'],
    [/^(vitamin d3?|vit\.? d3?|cholecalciferol|ergocalciferol|vitamin d2)\b/, 'vitD', 'mcg'],
    [/^(calcium)\b(?! ascorbate)/, 'calcium', 'mg'],
    [/^(iron|ferrous)\b/, 'iron', 'mg'],
    [/^(potassium)\b/, 'potassium', 'mg'],
    [/^(sodium)\b(?! ascorbate)/, 'sodium', 'mg']
  ];
  var MASS = { g: 1000, mg: 1, mcg: 0.001, 'µg': 0.001, ug: 0.001 };
  var UNITS = ['mg', 'mcg', 'g', 'IU', '%', 'ml', 'mcg DFE', 'mg NE', 'mcg RAE', 'mg DFE', 'CFU'];
  var PLURAL = { gummy: 'gummies', capsule: 'capsules', tablet: 'tablets', softgel: 'softgels', scoop: 'scoops', drop: 'drops', spray: 'sprays',
    pill: 'pills', ml: 'ml', chewable: 'chewables', lozenge: 'lozenges', packet: 'packets' };
  var SLOTS = ['morning', 'afternoon', 'evening', 'bedtime', 'anytime'];
  var SKIN_KINDS = ['cleanser', 'toner', 'serum', 'treatment', 'moisturizer', 'sunscreen', 'eye cream', 'mask', 'exfoliant', 'oil', 'other'];

  function r3(x) { return Math.round(x * 1000) / 1000; }
  function str(v, n) { return v === undefined || v === null ? '' : String(v).trim().slice(0, n || 80); }
  function unitOf(u) {
    var s = str(u, 12).replace(/μ|µ/g, 'mc').replace(/^ug$/i, 'mcg');
    for (var i = 0; i < UNITS.length; i++) if (UNITS[i].toLowerCase() === s.toLowerCase()) return UNITS[i];
    return s.toLowerCase();
  }

  // Which food nutrient an ingredient adds to, and how much of it, in that nutrient's unit. null when none.
  function asNutrient(n, a, u) {
    var name = String(n || '').toLowerCase().trim();
    for (var i = 0; i < NUTR.length; i++) if (NUTR[i][0].test(name)) {
      var key = NUTR[i][1], want = NUTR[i][2], unit = String(u || '').toLowerCase().replace(/μ|µ/g, 'mc');
      if (key === 'vitD' && unit === 'iu') return { key: key, v: a / 40 };
      var f = MASS[unit], t = MASS[want];
      return f && t ? { key: key, v: a * f / t } : null;
    }
    return null;
  }

  // Clean an ingredient list: [{ n, a, u }], amounts as numbers over 0. Accepts { name, amount, unit } too.
  function cleanIngs(list, div) {
    var out = [], seen = {};
    (Array.isArray(list) ? list : []).forEach(function (x) {
      if (!x || typeof x !== 'object') return;
      var n = str(x.n !== undefined ? x.n : x.name, 60), a = +(x.a !== undefined ? x.a : x.amount), u = unitOf(x.u !== undefined ? x.u : x.unit);
      if (!n || !isFinite(a) || a <= 0 || a > 1e9) return;
      var k = n.toLowerCase() + '|' + u;
      if (seen[k]) return;
      seen[k] = 1;
      out.push({ n: n, a: r3(a / (div > 0 ? div : 1)), u: u });
    });
    return out.slice(0, 40);
  }

  // The day's totals from the logged doses: [{ name, unit, total, from: [product names] }], and the amounts that
  // count toward food nutrients ({ vitC: mg, ... }). A skipped dose counts for nothing.
  function dayTotals(entries) {
    var by = {}, order = [], nutr = {};
    (entries || []).forEach(function (e) {
      if (!e || e.del || e.type !== 'supplement' || e.skipped || !Array.isArray(e.ings) || !e.ings.length) return;
      var times = +e.dose > 0 ? +e.dose : 1;
      e.ings.forEach(function (g) {
        var a = +g.a * times;
        if (!(a > 0)) return;
        var k = String(g.n).toLowerCase() + '|' + (g.u || '');
        if (!by[k]) { by[k] = { name: g.n, unit: g.u || '', total: 0, from: [] }; order.push(k); }
        by[k].total = r3(by[k].total + a);
        if (by[k].from.indexOf(e.name) < 0) by[k].from.push(e.name);
        var m = asNutrient(g.n, a, g.u);
        if (m) nutr[m.key] = r3((nutr[m.key] || 0) + m.v);
      });
    });
    return { list: order.map(function (k) { return by[k]; }), nutr: nutr };
  }

  // "3 gummies" / "1 capsule" from a dose and a form.
  function countText(n, form) {
    var f = String(form || '').toLowerCase();
    if (!f) return String(n);
    return n + ' ' + (n === 1 ? f : PLURAL[f] || f + 's');
  }
  // The form's text box: one ingredient a line, "Vitamin C 750 mg" or "Zinc: 8mg". Lines it can't read come back in bad.
  function parseLines(text, div) {
    var raw = [], bad = [];
    String(text || '').split(/\n|;/).forEach(function (l) {
      l = l.trim();
      if (!l) return;
      var m = /^(.*?)[\s:,=-]+([1-9]\d{0,2}(?:,\d{3})+(?:\.\d+)?|\d+(?:[.,]\d+)?)\s*(mcg dfe|mcg rae|mg ne|mg dfe|mg|mcg|µg|μg|ug|g|iu|%|ml|cfu)?\.?$/i.exec(l);
      if (!m || !m[1].trim()) { bad.push(l); return; }
      raw.push({ n: m[1].trim().replace(/[\s:,=-]+$/, ''), a: +commas(m[2]), u: m[3] || 'mg' });
    });
    return { ings: cleanIngs(raw, div), bad: bad };
  }
  // Back to text, per serving as on the label.
  function toLines(ings, times) {
    return (ings || []).map(function (g) { return g.n + ' ' + fmtAmt(g.a * (times > 0 ? times : 1)) + ' ' + g.u; }).join('\n');
  }
  function fmtAmt(a) { return a >= 100 ? String(Math.round(a)) : String(Math.round(a * 100) / 100); }

  /* ---------- import ---------- */
  function slots(w) {
    var a = (Array.isArray(w) ? w : w ? [w] : []).map(function (s) { return String(s).toLowerCase().trim(); }).filter(function (s) { return SLOTS.indexOf(s) >= 0; });
    return a.filter(function (s, i) { return a.indexOf(s) === i; });
  }

  var WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  // ['mon', 'Wednesday'] as a mask, bit 0 for Monday. 0 when there are none.
  function dayMask(list) {
    return (Array.isArray(list) ? list : []).reduce(function (m, d) {
      var i = WEEK.map(function (w) { return w.toLowerCase(); }).indexOf(String(d).toLowerCase().trim().slice(0, 3)); return i < 0 ? m : m | 1 << i;
    }, 0);
  }
  function dayText(mask) {
    return mask === 127 ? 'every day' : mask === 31 ? 'weekdays' : mask === 96 ? 'weekends' : WEEK.filter(function (w, i) { return mask & 1 << i; }).join(', ');
  }

  function ask(x, o) { if (x.add === false) o.ask = true; return o; }

  // Read the file into a clean list of supplements and skincare products. Throws with a plain reason when the
  // file is not an import file. Rows that can't be used are listed in skipped with why.
  function parse(text) {
    var j;
    try { j = typeof text === 'string' ? JSON.parse(text) : text; } catch (err) { throw new Error('That file is not valid JSON'); }
    if (!j || typeof j !== 'object' || Array.isArray(j)) throw new Error('That is not a Lumen import file');
    if (j.lumenImport !== 1) throw new Error(j.lumenImport ? 'This import file is from a newer Lumen. Update the app first.' : 'That is not a Lumen import file (it needs "lumenImport": 1)');
    var out = { supplements: [], skincare: [], skipped: [], nights: [], tags: [], habits: [] };
    parseNights(j, out);
    (Array.isArray(j.supplements) ? j.supplements : []).forEach(function (x, i) {
      var name = x && str(x.name, 80);
      if (!name) { out.skipped.push('Supplement ' + (i + 1) + ': no name'); return; }
      var serving = +x.serving > 0 && +x.serving <= 1000 ? +x.serving : 1, usual = +x.usual > 0 && +x.usual <= 1000 ? +x.usual : serving;
      var form = str(x.form, 20).toLowerCase(), s = { name: name, serving: serving, usual: usual, form: form, ings: cleanIngs(x.ingredients, serving) };
      if (x.brand) s.brand = str(x.brand, 60);
      if (x.note) s.note = str(x.note, 200);
      if (x.med === true) s.med = true;
      s.when = slots(x.when);
      out.supplements.push(ask(x, s));
    });
    (Array.isArray(j.skincare) ? j.skincare : []).forEach(function (x, i) {
      var name = x && str(x.name, 80);
      if (!name) { out.skipped.push('Skincare ' + (i + 1) + ': no name'); return; }
      var k = str(x.kind, 20).toLowerCase(), p = { name: name, when: slots(x.when).filter(function (w) { return w === 'morning' || w === 'evening'; }), actives: cleanIngs(x.actives) };
      if (k) p.kind = SKIN_KINDS.indexOf(k) >= 0 ? k : 'other';
      if (x.brand) p.brand = str(x.brand, 60);
      if (x.note) p.note = str(x.note, 200);
      if (+x.spf >= 1 && +x.spf <= 100) p.spf = Math.round(+x.spf);
      if (x.addToRoutine === true) p.addToRoutine = true;
      out.skincare.push(ask(x, p));
    });
    (Array.isArray(j.habits) ? j.habits : []).forEach(function (x, i) {
      var name = x && str(x.name, 80);
      if (!name) { out.skipped.push('Habit ' + (i + 1) + ': no name'); return; }
      var h = { name: name, same: (Array.isArray(x.same) ? x.same : []).map(function (n) { return str(n, 80); }).filter(Boolean), tod: slots(x.when)[0] || 'anytime', sched: 'daily' }, mask = dayMask(x.days);
      if (h.tod === 'bedtime') h.tod = 'evening';
      if (Array.isArray(x.days) && x.days.length && !mask) { out.skipped.push(name + ': check the days'); return; }
      if (x.avoid === true) h.avoid = true;
      else if (mask && mask !== 127) { h.sched = 'days'; h.days = mask; }
      else if (+x.perWeek >= 1 && +x.perWeek <= 7) { h.sched = 'perWeek'; h.perWeek = Math.round(+x.perWeek); }
      if (x.cue) h.cue = str(x.cue, 120);
      if (x.small) h.small = str(x.small, 160);
      out.habits.push(ask(x, h));
    });
    // A rotating routine: { evening: [{ name, steps: [...], days }, ...], morning: [...] }, 2 to 8 nights each.
    out.rotation = {};
    if (j.rotation && typeof j.rotation === 'object') ['morning', 'evening'].forEach(function (w) {
      var L = (Array.isArray(j.rotation[w]) ? j.rotation[w] : []).map(function (n, i) {
        return { name: str(n && n.name, 30) || 'Night ' + (i + 1), steps: (Array.isArray(n && n.steps) ? n.steps : []).map(function (t) { return str(t, 40); }).filter(Boolean).slice(0, 12), days: dayMask(n && n.days) || undefined };
      }).map(strip).filter(function (n) { return n.steps.length; }).slice(0, 8);
      if (L.length >= 2) out.rotation[w] = L; else if (j.rotation[w]) out.skipped.push('The ' + w + ' rotation needs at least two nights with steps');
    });
    if (!out.supplements.length && !out.skincare.length && !Object.keys(out.rotation).length && !out.nights.length && !out.tags.length && !out.habits.length)
      throw new Error('The file has nothing in it that Lumen can add');
    return out;
  }

  /* ---------- nights away and nightly tags ---------- */
  function isDay(d) { return typeof d === 'string' && /^\d{4}-\d\d-\d\d$/.test(d) && isFinite(Date.parse(d + 'T12:00:00Z')) && new Date(d + 'T12:00:00Z').toISOString().slice(0, 10) === d; }
  function addDay(d, n) { return new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10); }
  function parseNights(j, out) {
    (Array.isArray(j.nightsAway) ? j.nightsAway : []).forEach(function (x, i) {
      var to = x && (x.to || x.from);
      if (!x || !isDay(x.from) || !isDay(to) || to < x.from) { out.skipped.push('Nights away ' + (i + 1) + ': check the dates'); return; }
      out.nights.push(ask(x, { from: x.from, to: to }));
    });
    (Array.isArray(j.tags) ? j.tags : []).forEach(function (x, i) {
      var name = x && str(x.name, 40).replace(/\s+/g, ' ');
      if (!name) { out.skipped.push('Tag ' + (i + 1) + ': no name'); return; }
      if (!isDay(x.from)) { out.skipped.push(name + ': no start date'); return; }
      var t = { name: name, from: x.from, same: (Array.isArray(x.same) ? x.same : []).map(function (n) { return str(n, 40); }).filter(Boolean) };
      if (x.min >= 1 && x.min <= 1440) t.min = Math.round(x.min);
      if (t.min && x.note) t.note = str(x.note, 40);
      if (x.home === true) t.home = true;
      if (x.nightly === false) t.ask = true; // shown, but left out until the person taps it
      if (x.past) {
        if (isDay(x.past.from) && x.past.from < x.from) t.past = { from: x.past.from, off: (Array.isArray(x.past.off) ? x.past.off : []).filter(isDay) };
        else out.skipped.push(name + ', past nights: check the start date');
      }
      out.tags.push(t);
    });
  }
  // The tag to use: the one of these names already on the phone (the most logged, then one set up), else the file's.
  function tagFor(S, LS, t) {
    var names = [t.name].concat(t.same).map(function (n) { return n.toLowerCase(); }), n = {}, best = '';
    LS.ofType(S, 'dailyTag').forEach(function (e) {
      var k = LS.tagName(e.name).toLowerCase();
      if (names.indexOf(k) < 0) return;
      n[k] = n[k] || { name: LS.tagName(e.name), c: 0 }; n[k].c++;
      if (!best || n[k].c > n[best].c) best = k;
    });
    if (best) return n[best].name;
    var set = (Array.isArray(S.tagRules) ? S.tagRules : []).map(function (r) { return r && r.name; }).concat(Array.isArray(S.tagUsuals) ? S.tagUsuals : [])
      .filter(function (x) { return x && names.indexOf(LS.tagName(x).toLowerCase()) >= 0; });
    return set.length ? LS.tagName(set[0]) : t.name;
  }
  function planNights(S, data, LS, rows) {
    // Nights away are counted with the file's own stays added, as they will be once it is applied.
    var T = { away: S.away, nightsAway: LS.nightsAway(S).slice() };
    data.nights.forEach(function (a) {
      rows.push({ kind: 'nights', name: '', act: LS.addNightsAway(T, a.from, a.to) ? 'add' : 'same', what: [], src: a });
    });
    data.tags.forEach(function (t) {
      var name = tagFor(S, LS, t), key = name.toLowerCase();
      var all = (Array.isArray(S.tagRules) ? S.tagRules : []).filter(function (r) { return r && r.from && LS.tagName(r.name).toLowerCase() === key; })
        .sort(function (a, b) { return a.from < b.from ? -1 : 1; }), had = all.filter(function (r) { return !r.est; }), guessed = all.length > had.length;
      var last = had[had.length - 1], own = !!last && last.mode !== 'recurring', fill = {}, act = 'add';
      if (t.home) fill.home = true;
      if (t.min) { fill.min = t.min; if (t.note) fill.note = t.note; }
      if (last && !own) {
        if (last.min) { delete fill.min; delete fill.note; } // a length set by hand stays, with its own words
        if (last.home) delete fill.home;
        act = Object.keys(fill).length ? 'fill' : had[0].from <= t.from ? 'same' : 'fill';
      }
      if (own) act = 'same';
      var ask = !!t.ask && act !== 'same';
      rows.push({ kind: 'tag', name: name, act: act, own: own, what: [], src: t, fill: fill, last: own ? null : last, first: had[0] && had[0].from, skip: ask });
      if (!t.past) return;
      // The past stops where the first thing already set for this tag, or the nightly tag itself, begins.
      var first = had[0] && had[0].from < t.from ? had[0].from : t.from, to = addDay(first, -1);
      rows.push({ kind: 'past', name: name, act: !guessed && t.past.from <= to ? 'add' : 'same', what: [], src: t, from: t.past.from, to: to });
    });
  }
  // The past nights of a row, one by one: how many are on, the ones off, and the ones already answered (kept as they are).
  function pastNights(S, data, LS, row) {
    var T = { away: S.away, nightsAway: LS.nightsAway(S).slice() }, out = { on: 0, off: [], kept: 0 };
    data.nights.forEach(function (a) { LS.addNightsAway(T, a.from, a.to); });
    for (var d = row.from; d <= row.to; d = addDay(d, 1)) {
      if (LS.dayTag(S, d, row.name.toLowerCase())) out.kept++;
      else if (row.src.past.off.indexOf(d) >= 0 || row.src.home && LS.awayNight(T, d)) out.off.push(d);
      else out.on++;
    }
    return out;
  }
  function applyNights(S, r, LS, done) {
    var t = r.src;
    if (r.kind === 'nights') { if (LS.addNightsAway(S, t.from, t.to)) done.added++; return; }
    S.tagRules = Array.isArray(S.tagRules) ? S.tagRules.slice() : [];
    if (r.kind === 'past') {
      var p = { name: r.name, mode: 'recurring', from: r.from, to: r.to, est: true };
      ['home', 'min', 'note'].forEach(function (k) { if (t[k]) p[k] = t[k]; });
      if (t.past.off.length) p.off = t.past.off.slice();
      S.tagRules.push(p); done.added++; return;
    }
    // Already repeating since a later day: fill in what is missing there. Otherwise a new rule takes over on the day.
    if (r.last && r.last.from >= t.from) {
      S.tagRules = S.tagRules.map(function (x) { return x && x.from === r.last.from && !x.est && LS.tagName(x.name).toLowerCase() === r.name.toLowerCase() ? Object.assign({}, x, r.fill) : x; });
      if (r.first > t.from) S.tagRules.push(strip({ name: r.name, mode: 'recurring', from: t.from, to: addDay(r.first, -1), home: t.home, min: t.min, note: t.note }));
    } else {
      var L = r.last || {};
      S.tagRules.push(strip({ name: r.name, mode: 'recurring', from: t.from, home: L.home || t.home, min: L.min || t.min, note: L.min ? L.note : t.note }));
    }
    if (r.act === 'add') done.added++; else done.filled++;
  }

  function findByName(list, name) {
    var k = String(name).toLowerCase();
    for (var i = 0; i < (list || []).length; i++) if (!list[i].del && String(list[i].name).toLowerCase() === k) return list[i];
    return null;
  }
  function blank(v) { return v === undefined || v === null || v === '' || Array.isArray(v) && !v.length; }

  // What the import would do, without changing anything: rows of { kind, name, act: 'add'|'fill'|'same', what: [...] }.
  function plan(S, data, LS) {
    var rows = [], items = S.items || {}, routine = S.care && S.care.skin || {};
    data.supplements.forEach(function (s) {
      var it = findByName(items.supplement, s.name), what = [];
      if (!it) {
        what.push(countText(s.usual, s.form) || 'dose');
        if (s.ings.length) what.push(s.ings.length + (s.ings.length === 1 ? ' ingredient' : ' ingredients'));
        if (s.when.length) what.push(s.when.join(' and '));
        rows.push({ kind: 'supplement', name: s.name, act: 'add', what: what, src: s });
        return;
      }
      if (s.ings.length && blank(it.ings)) what.push(s.ings.length + (s.ings.length === 1 ? ' ingredient' : ' ingredients'));
      if (s.brand && blank(it.brand)) what.push('brand');
      if (s.form && blank(it.form)) what.push('form');
      if (s.note && blank(it.note)) what.push('note');
      rows.push({ kind: 'supplement', name: it.name, act: what.length ? 'fill' : 'same', what: what, src: s, id: it.id });
    });
    data.skincare.forEach(function (p) {
      var it = findByName(items.skincare, p.name), what = [];
      var steps = p.addToRoutine ? p.when.filter(function (w) { return !(routine[w] || []).some(function (x) { return String(x).toLowerCase() === p.name.toLowerCase(); }); }) : [];
      if (!it) {
        if (p.kind) what.push(p.kind);
        if (p.when.length) what.push(p.when.join(' and '));
      } else {
        if (p.kind && blank(it.kind)) what.push('type');
        if (p.actives.length && blank(it.actives)) what.push('actives');
        if (p.spf && blank(it.spf)) what.push('SPF');
        if (p.brand && blank(it.brand)) what.push('brand');
        if (p.note && blank(it.note)) what.push('note');
        if (p.when.length && blank(it.when)) what.push('times');
      }
      if (steps.length) what.push('added to your ' + steps.join(' and ') + (steps.length > 1 ? ' routines' : ' routine'));
      rows.push({ kind: 'skincare', name: it ? it.name : p.name, act: !it ? 'add' : what.length ? 'fill' : 'same', what: what, src: p, id: it && it.id, steps: steps });
    });
    Object.keys(data.rotation || {}).forEach(function (w) {
      var L = data.rotation[w], have = routine.rot && Array.isArray(routine.rot[w]) && routine.rot[w].length >= 2;
      rows.push({ kind: 'rotation', name: (w === 'evening' ? 'Evening' : 'Morning') + ' rotation', act: have ? 'same' : 'add', what: have ? ['your rotation is kept'] : [L.map(function (n) { return n.name + (n.days ? ' (' + dayText(n.days) + ')' : ''); }).join(L.some(function (n) { return n.days; }) ? ', ' : ', then ')], src: { when: w, nights: L } });
    });
    (data.habits || []).forEach(function (x) {
      var it = [x.name].concat(x.same).map(function (n) { return findByName(items.habit, n); }).filter(Boolean)[0];
      var when = x.tod === 'anytime' ? '' : x.tod, how = x.avoid ? 'to avoid' : x.sched === 'days' ? dayText(x.days) : x.sched === 'perWeek' ? x.perWeek + (x.perWeek === 1 ? ' day' : ' days') + ' a week' : 'every day';
      rows.push({ kind: 'habit', name: it ? it.name : x.name, act: it ? 'same' : 'add', what: it ? [it.archived ? 'archived, and kept that way' : 'your habit is kept'] : [how, when].filter(Boolean), src: x });
    });
    if (LS && data.tags) planNights(S, data, LS, rows);
    rows.forEach(function (r) { if (r.src.ask && r.act !== 'same' && r.kind !== 'past') r.skip = true; });
    var n = function (a) { return rows.filter(function (r) { return r.act === a; }).length; };
    return { rows: rows, adds: n('add'), fills: n('fill'), same: n('same'), skipped: data.skipped || [] };
  }

  // Apply a plan through the store. LS is the store module (saveItem). Returns the counts done.
  function apply(S, P, LS, opts) {
    var now = (opts && opts.now) || Date.now(), done = { added: 0, filled: 0 };
    S.items.skincare = S.items.skincare || [];
    var out = P.rows.filter(function (r) { return r.kind === 'skincare' && r.skip; }).map(function (r) { return r.src.name.slice(0, 40).toLowerCase(); });
    P.rows.forEach(function (r) {
      if (r.act === 'same' || r.skip) return;
      if (r.kind === 'nights' || r.kind === 'tag' || r.kind === 'past') { applyNights(S, r, LS, done); return; }
      var s = r.src, f;
      if (r.kind === 'rotation') {
        S.care = S.care || {}; S.care.skin = S.care.skin || {}; S.care.skin.rot = S.care.skin.rot || {};
        if (!(Array.isArray(S.care.skin.rot[s.when]) && S.care.skin.rot[s.when].length >= 2)) {
          var L = s.nights.map(function (n) { return Object.assign({}, n, { steps: n.steps.filter(function (t) { return out.indexOf(t.toLowerCase()) < 0; }) }); }).filter(function (n) { return n.steps.length; });
          if (L.length >= 2) { S.care.skin.rot[s.when] = L; done.added++; }
        }
        return;
      }
      if (r.kind === 'habit') {
        f = Object.assign({}, s, { created: (opts && opts.today) || localDay(now) }); delete f.same; delete f.ask;
        LS.saveItem(S, 'habit', f, { now: now }); done.added++;
        return;
      }
      if (r.kind === 'supplement') {
        if (r.act === 'add') {
          f = { name: s.name, dose: s.usual, unit: s.form ? (s.usual === 1 ? s.form : PLURAL[s.form] || s.form + 's') : undefined, ings: s.ings.length ? s.ings : undefined,
            serving: s.serving, brand: s.brand, form: s.form || undefined, note: s.note, med: s.med || undefined };
          if (s.when.length) { f.tod = s.when[0]; f.doses = s.when.slice(); }
          else { f.tod = 'anytime'; f.doses = ['anytime']; }
          LS.saveItem(S, 'supplement', strip(f), { now: now }); done.added++;
        } else {
          var it = findByName(S.items.supplement, s.name);
          f = { id: it.id };
          if (s.ings.length && blank(it.ings)) { f.ings = s.ings; f.serving = s.serving; }
          if (s.brand && blank(it.brand)) f.brand = s.brand;
          if (s.form && blank(it.form)) f.form = s.form;
          if (s.note && blank(it.note)) f.note = s.note;
          LS.saveItem(S, 'supplement', f, { now: now }); done.filled++;
        }
      } else {
        var cur = findByName(S.items.skincare, s.name);
        if (!cur) {
          LS.saveItem(S, 'skincare', strip({ name: s.name, brand: s.brand, kind: s.kind, when: s.when.length ? s.when : undefined, actives: s.actives.length ? s.actives : undefined, spf: s.spf, note: s.note }), { now: now });
          done.added++;
        } else {
          f = { id: cur.id };
          if (s.kind && blank(cur.kind)) f.kind = s.kind;
          if (s.actives.length && blank(cur.actives)) f.actives = s.actives;
          if (s.spf && blank(cur.spf)) f.spf = s.spf;
          if (s.brand && blank(cur.brand)) f.brand = s.brand;
          if (s.note && blank(cur.note)) f.note = s.note;
          if (s.when.length && blank(cur.when)) f.when = s.when;
          if (Object.keys(f).length > 1) { LS.saveItem(S, 'skincare', f, { now: now }); done.filled++; }
          else if (r.steps.length) done.filled++;
        }
        (r.steps || []).forEach(function (w) {
          S.care = S.care || {}; S.care.skin = S.care.skin || {};
          var list = (S.care.skin[w] || []).slice();
          if (list.length >= 12) return;
          if (!list.some(function (x) { return String(x).toLowerCase() === s.name.toLowerCase(); })) list.push(s.name.slice(0, 40));
          S.care.skin[w] = list;
        });
      }
    });
    return done;
  }
  function localDay(t) { var d = new Date(t), p = function (n) { return (n < 10 ? '0' : '') + n; }; return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); }
  function strip(o) { Object.keys(o).forEach(function (k) { if (o[k] === undefined) delete o[k]; }); return o; }

  var api = { parseLines: parseLines, toLines: toLines, asNutrient: asNutrient, cleanIngs: cleanIngs, dayTotals: dayTotals, countText: countText, fmtAmt: fmtAmt, parse: parse, plan: plan, apply: apply, pastNights: pastNights, isDay: isDay, dayText: dayText,
    UNITS: UNITS, PLURAL: PLURAL, SKIN_KINDS: SKIN_KINDS };
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.LumenIngredients = api;
})(this);
