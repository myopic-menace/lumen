/* What a day's entries look like as rows on Log and the Daily timeline (0.119, asked for by Everett Dec 22 2026).
   Supplements and meds taken together share one row, and the morning's gratitude sits inside its check-in. Nothing
   saved changes: rows are worked out on each draw, so earlier days fold the same way. Pure logic: app.js draws them. */
(function (root) {
  'use strict';
  var need = typeof require === 'function', LS = root.LumenStore || (need ? require('./store.js') : null), BP = root.LumenBP || (need ? require('./bp.js') : null), QZ = root.LumenQuiz || (need ? require('./quiz.js') : null);
  var TOGETHER = 15; // minutes from the first one that still count as "all at once"

  // The gratitude shown inside this entry: only the day's first morning check-in has one.
  function gratitude(S, e) {
    if (!e || e.del || e.type !== 'mood' || e.src !== 'morning') return null;
    var first = LS.forDay(S, e.day).filter(function (x) { return x.type === 'mood' && x.src === 'morning'; })[0];
    return first && first.id === e.id ? QZ.morningNote(S, e.day, e) : null;
  }
  /* es: one day's entries, oldest first. Returns rows in the same order, each { e, note? }, { group: [entries] } or { bp: { s, d } }.
     Taken, skipped and still-to-review doses never share a row. A lone supplement stays an ordinary row. */
  function rows(S, es) {
    var out = [], open = {}, hide = {}, notes = {};
    es.forEach(function (e) { var n = gratitude(S, e); if (n) { notes[e.id] = n; hide[n.id] = 1; } });
    var bp = {}; BP.pairs(es).forEach(function (p) { var a = es.indexOf(p.s) < es.indexOf(p.d) ? p.s : p.d; bp[a.id] = p; hide[(a === p.s ? p.d : p.s).id] = 1; });
    es.forEach(function (e) {
      if (hide[e.id]) return;
      if (bp[e.id]) { out.push({ bp: bp[e.id] }); return; }
      if (e.type !== 'supplement') { out.push(notes[e.id] ? { e: e, note: notes[e.id] } : { e: e }); return; }
      var k = e.backfilled ? 'review' : e.skipped ? 'skipped' : 'taken', r = open[k];
      if (r && Date.parse(e.at) - Date.parse(r.group[0].at) <= TOGETHER * 6e4) r.group.push(e);
      else out.push(open[k] = { group: [e] });
    });
    return out.map(function (r) { return r.group && r.group.length === 1 ? { e: r.group[0] } : r; });
  }
  // "6 supplements", "2 medications" or "6 supplements and meds".
  function title(S, group) {
    var meds = {}, n = group.length;
    LS.items(S, 'supplement').forEach(function (x) { if (x.med) meds[String(x.name).toLowerCase()] = 1; });
    var m = group.filter(function (e) { return meds[String(e.name).toLowerCase()]; }).length;
    return n + (m === n ? ' medications' : m ? ' supplements and meds' : ' supplements') + (group[0].skipped ? ' skipped' : '');
  }
  function names(group) { return group.map(function (e) { return e.name; }).join(', '); }

  var api = { rows: rows, gratitude: gratitude, title: title, names: names };
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.LumenLogRows = api;
})(this);
