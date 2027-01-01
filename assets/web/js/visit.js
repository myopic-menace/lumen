/* Lumen appointment summary, and the low-key caffeine and alcohol cards.
   build(): a plain-text summary to bring to a doctor's visit, in sections the app fills in: medications and
   supplements (dose, times, what is in them, how often taken), questions and notes, symptoms, a few numbers against
   the month before, recent labs and recent care. Text only: the person shares or copies it, nothing is sent.
   A day without an entry is a day nothing was logged, never a missed dose.
   caffeineLeft(): how much of the day's caffeine is still active at a time, from a 5-hour half-life (people vary
   from about 3 to 7 hours). nightsAfter(): the person's own nights after a drink (or late caffeine) against their
   other nights, only once there are a few of each. Plain JS, no DOM. */
(function (root) {
  'use strict';
  var HALF = 5;
  function mins(at) { var m = /(\d{4}-\d\d-\d\d)T(\d\d):(\d\d)/.exec(at || ''); return m ? Date.UTC(+m[1].slice(0, 4), +m[1].slice(5, 7) - 1, +m[1].slice(8, 10)) / 60000 + +m[2] * 60 + +m[3] : null; }
  // doses: [{ at: 'YYYY-MM-DDTHH:MM', mg }]; at: the time to ask about.
  function caffeineLeft(doses, at) {
    var t = mins(at), left = 0, total = 0;
    (doses || []).forEach(function (d) { var m = mins(d.at); if (m === null || t === null || m > t || !(d.mg > 0)) return; total += d.mg; left += d.mg * Math.pow(0.5, (t - m) / 60 / HALF); });
    return { mg: Math.round(left), of: Math.round(total) };
  }
  function mean(a) { return a.length ? a.reduce(function (x, y) { return x + y; }, 0) / a.length : null; }
  // How far apart two averages land by chance: three standard errors, since three things are looked at from few nights.
  function chance(a, b) {
    function v(l) { var m = mean(l); return l.length > 1 ? l.reduce(function (t, x) { return t + (x - m) * (x - m); }, 0) / (l.length - 1) / l.length : null; }
    var p = v(a), q = v(b); return p === null || q === null || !(p + q > 0) ? null : 3 * Math.sqrt(p + q);
  }
  /* nights: [{ yes: bool, hrv, rhr, sleep }] (null for not measured). need: nights needed on the yes side. */
  function nightsAfter(nights, need) {
    var Y = nights.filter(function (n) { return n.yes; }), N = nights.filter(function (n) { return !n.yes; }), out = { yes: Y.length, no: N.length, rows: [] };
    if (Y.length < (need || 2) || N.length < 5) return out;
    [['hrv', 'HRV', ' ms', 1], ['rhr', 'Resting heart rate', ' bpm', -1], ['sleep', 'Sleep score', '', 1]].forEach(function (k) {
      var a = Y.map(function (n) { return n[k[0]]; }).filter(function (v) { return v !== null && v !== undefined && isFinite(v); });
      var b = N.map(function (n) { return n[k[0]]; }).filter(function (v) { return v !== null && v !== undefined && isFinite(v); });
      if (a.length < (need || 2) || b.length < 5) return;
      var x = mean(a) - mean(b), gap = chance(a, b);
      out.rows.push({ k: k[0], label: k[1], diff: Math.round(x), unit: k[2], worse: Math.round(x) !== 0 && (x > 0) !== (k[3] > 0), n: a.length, clear: gap !== null && Math.abs(x) > gap });
    });
    return out;
  }
  /* x: { date, items, note, checks (lines ready to print), symptoms, numbers, labs, care } as the app gathers them. */
  function build(x) {
    var S = [];
    if (x.items && x.items.length) S.push({ t: 'Medications and supplements', lines: x.items.map(function (i) {
      return i.name + (i.med ? ' (medication)' : '') + (i.dose ? ', ' + i.dose : '') + (i.times ? ', ' + i.times : '') +
        (i.of ? (i.taken ? '. ' + (i.since ? 'Logged on ' + i.taken + (i.taken === 1 ? ' day' : ' days') + ' since ' + i.since : 'Logged on ' + i.taken + ' of the last ' + i.of + ' days') : '. Not logged in the last ' + i.of + ' days') : '') + '.' + (i.ings ? ' Contains: ' + i.ings + '.' : '') + (i.doc ? ' Ask: ' + i.doc : '');
    }) });
    var q = String(x.note || '').trim();
    if (q) S.push({ t: 'Questions and notes', lines: q.split(/\n+/).map(function (l) { return l.trim(); }).filter(Boolean) });
    if (x.checks && x.checks.length) S.push({ t: 'Checkups to ask about', lines: x.checks });
    if (x.symptoms && x.symptoms.length) S.push({ t: 'Symptoms, last 30 days', lines: x.symptoms.map(function (s) { return s.name + ': ' + s.n + (s.n === 1 ? ' day' : ' days') + (s.last ? ', last ' + s.last : ''); }) });
    if (x.numbers && x.numbers.length) S.push({ t: 'Numbers, last 30 days', lines: x.numbers.map(function (n) { return n.label + ': ' + n.now + (n.before ? ' (the 30 days before: ' + n.before + ')' : ''); }) });
    if (x.labs && x.labs.length) S.push({ t: 'Recent labs', lines: x.labs.map(function (l) { return l.name + ': ' + l.value + ' (' + l.day + ')' + (l.flag ? ', ' + l.flag : ''); }) });
    if (x.care && x.care.length) S.push({ t: 'Recent care', lines: x.care.map(function (c) { return c.title + ' (' + c.day + ')'; }) });
    var text = 'Health summary for my appointment' + (x.date ? ', ' + x.date : '') + '\n' + S.map(function (s) { return '\n' + s.t.toUpperCase() + '\n' + s.lines.map(function (l) { return '- ' + l; }).join('\n'); }).join('\n') +
      '\n\nFrom my own logs and ring. Not a medical record.';
    return { sections: S, text: text };
  }
  var api = { HALF: HALF, caffeineLeft: caffeineLeft, nightsAfter: nightsAfter, build: build };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LumenVisit = api;
})(this);
