/* Lumen ingredients: products with several ingredients (a multivitamin, gummies, a hair supplement), the
   day's ingredient totals, and the import file that adds supplements and skincare products.

   A saved supplement keeps ings = what ONE unit holds ([{ n, a, u }]). A logged dose copies them, and the
   day's totals are each amount times the dose. Vitamins and minerals that foods also carry count toward the
   day's nutrient totals too, marked as from supplements.

   The import (lumenImport: 1) is merge-only: it adds items that are not there, and fills in only what an
   existing item is missing. It never logs, deletes, or changes a dose, a time, a reminder or a count. */
(function (root) {
  'use strict';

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
  var FORMS = ['gummy', 'capsule', 'tablet', 'softgel', 'scoop', 'drop', 'spray', 'pill', 'ml', 'chewable', 'lozenge', 'packet'];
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
      var m = /^(.*?)[\s:,=-]+(\d+(?:[.,]\d+)?)\s*(mcg dfe|mcg rae|mg ne|mg dfe|mg|mcg|µg|μg|ug|g|iu|%|ml|cfu)?\.?$/i.exec(l);
      if (!m || !m[1].trim()) { bad.push(l); return; }
      raw.push({ n: m[1].trim().replace(/[\s:,=-]+$/, ''), a: +m[2].replace(',', '.'), u: m[3] || 'mg' });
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

  // Read the file into a clean list of supplements and skincare products. Throws with a plain reason when the
  // file is not an import file. Rows that can't be used are listed in skipped with why.
  function parse(text) {
    var j;
    try { j = typeof text === 'string' ? JSON.parse(text) : text; } catch (err) { throw new Error('That file is not valid JSON'); }
    if (!j || typeof j !== 'object' || Array.isArray(j)) throw new Error('That is not a Lumen import file');
    if (j.lumenImport !== 1) throw new Error(j.lumenImport ? 'This import file is from a newer Lumen. Update the app first.' : 'That is not a Lumen import file (it needs "lumenImport": 1)');
    var out = { supplements: [], skincare: [], skipped: [] };
    (Array.isArray(j.supplements) ? j.supplements : []).forEach(function (x, i) {
      var name = x && str(x.name, 80);
      if (!name) { out.skipped.push('Supplement ' + (i + 1) + ': no name'); return; }
      var serving = +x.serving > 0 && +x.serving <= 1000 ? +x.serving : 1, usual = +x.usual > 0 && +x.usual <= 1000 ? +x.usual : serving;
      var form = str(x.form, 20).toLowerCase(), s = { name: name, serving: serving, usual: usual, form: form, ings: cleanIngs(x.ingredients, serving) };
      if (x.brand) s.brand = str(x.brand, 60);
      if (x.note) s.note = str(x.note, 200);
      if (x.med === true) s.med = true;
      s.when = slots(x.when);
      out.supplements.push(s);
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
      out.skincare.push(p);
    });
    // A rotating routine: { evening: [{ name, steps: [...] }, ...], morning: [...] }, 2 to 8 nights each.
    out.rotation = {};
    if (j.rotation && typeof j.rotation === 'object') ['morning', 'evening'].forEach(function (w) {
      var L = (Array.isArray(j.rotation[w]) ? j.rotation[w] : []).map(function (n, i) {
        return { name: str(n && n.name, 30) || 'Night ' + (i + 1), steps: (Array.isArray(n && n.steps) ? n.steps : []).map(function (t) { return str(t, 40); }).filter(Boolean).slice(0, 12) };
      }).filter(function (n) { return n.steps.length; }).slice(0, 8);
      if (L.length >= 2) out.rotation[w] = L; else if (j.rotation[w]) out.skipped.push('The ' + w + ' rotation needs at least two nights with steps');
    });
    if (!out.supplements.length && !out.skincare.length && !Object.keys(out.rotation).length) throw new Error('The file has no supplements, skincare products or routines in it');
    return out;
  }

  function findByName(list, name) {
    var k = String(name).toLowerCase();
    for (var i = 0; i < (list || []).length; i++) if (!list[i].del && String(list[i].name).toLowerCase() === k) return list[i];
    return null;
  }
  function blank(v) { return v === undefined || v === null || v === '' || Array.isArray(v) && !v.length; }

  // What the import would do, without changing anything: rows of { kind, name, act: 'add'|'fill'|'same', what: [...] }.
  function plan(S, data) {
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
      rows.push({ kind: 'rotation', name: (w === 'evening' ? 'Evening' : 'Morning') + ' rotation', act: have ? 'same' : 'add', what: have ? ['your rotation is kept'] : [L.map(function (n) { return n.name; }).join(', then ')], src: { when: w, nights: L } });
    });
    var n = function (a) { return rows.filter(function (r) { return r.act === a; }).length; };
    return { rows: rows, adds: n('add'), fills: n('fill'), same: n('same'), skipped: data.skipped || [] };
  }

  // Apply a plan through the store. LS is the store module (saveItem). Returns the counts done.
  function apply(S, P, LS, opts) {
    var now = (opts && opts.now) || Date.now(), done = { added: 0, filled: 0 };
    S.items.skincare = S.items.skincare || [];
    P.rows.forEach(function (r) {
      if (r.act === 'same') return;
      var s = r.src, f;
      if (r.kind === 'rotation') {
        S.care = S.care || {}; S.care.skin = S.care.skin || {}; S.care.skin.rot = S.care.skin.rot || {};
        if (!(Array.isArray(S.care.skin.rot[s.when]) && S.care.skin.rot[s.when].length >= 2)) { S.care.skin.rot[s.when] = s.nights; done.added++; }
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
  function strip(o) { Object.keys(o).forEach(function (k) { if (o[k] === undefined) delete o[k]; }); return o; }

  var api = { parseLines: parseLines, toLines: toLines, asNutrient: asNutrient, cleanIngs: cleanIngs, dayTotals: dayTotals, countText: countText, fmtAmt: fmtAmt, parse: parse, plan: plan, apply: apply,
    UNITS: UNITS, FORMS: FORMS, PLURAL: PLURAL, SKIN_KINDS: SKIN_KINDS };
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.LumenIngredients = api;
})(this);
