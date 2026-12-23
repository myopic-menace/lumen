/* Lumen checkups (docs/CHECKUPS.md): which routine visits, screenings and vaccines fit a person's age and sex, and which
   are due. Plain JS, no DOM, so Node tests can run it.

   No record is unknown, never "due": Lumen can't tell a shot nobody logged from one nobody had. A rough answer ("2 to 5
   years ago") is kept as a range, and only says due or up to date when the whole range agrees. Cholesterol, blood sugar
   and other blood tests keep their own intervals in care.js. A date the clinic gave always wins. Nothing here is advice
   to have or skip something: the doctor decides.

   list(x) -> [{ k, name, kind, say, state: 'due' | 'soon' | 'ok' | 'unsure', next, last, ask }], the most pressing first.
     x: { today, age, sex: 'm' | 'f' | null, log, answers: { key: { none: true } | { from, to } | { doses, from, to } | { no: true } }, smoked }
     An item set aside by the person (no: true), or already covered by a surgery or a doctor's word, is left out.
   range(choice, today) -> the days a rough answer spans. */
(function (root) {
  'use strict';
  var SOON = 60;
  /* every: months. doses: how many finish it for life. once: one is enough. season: flu, from September.
     ask: the interval or the need depends on something Lumen doesn't know, so it is worded as a question for the doctor. */
  var ITEMS = [
    { k: 'dental', name: 'Dental visit', kind: 'dental', every: 12, say: 'At least once a year' },
    { k: 'eye', name: 'Eye exam', kind: 'eye exam', every: 24, say: 'Every 1 to 2 years', ask: true },
    { k: 'flu', name: 'Flu shot', kind: 'vaccination', re: /\b(flu|influenza)\b/i, season: true, say: 'Every fall' },
    { k: 'td', name: 'Tetanus booster', kind: 'vaccination', re: /\b(tdap|td|tetanus)\b/i, every: 120, say: 'Every 10 years' },
    { k: 'hepb', name: 'Hepatitis B shots', kind: 'vaccination', re: /\bhep(atitis)?\.? ?b\b|heplisav|engerix|recombivax/i, series: true, max: 59, say: 'One series, ages 19 to 59' },
    { k: 'zoster', name: 'Shingles shots', kind: 'vaccination', re: /\b(shingles|zoster|shingrix)\b/i, doses: 2, min: 50, say: 'Two doses from age 50' },
    { k: 'pneumo', name: 'Pneumonia shot', kind: 'vaccination', re: /pneumo|prevnar|capvaxive|\bpcv ?\d+/i, once: true, min: 50, say: 'Once from age 50' },
    { k: 'rsv', name: 'RSV shot', kind: 'vaccination', re: /\b(rsv|arexvy|abrysvo|mresvia)\b/i, once: true, min: 75, say: 'Once from age 75' },
    { k: 'bp', name: 'Blood pressure check', kind: 'bp', every: 12, young: 36, say: 'Every year from 40, every 3 to 5 years before' },
    { k: 'colon', name: 'Colon cancer screening', kind: 'screening', re: /colon|colorectal|\bfit\b|cologuard|stool test/i, min: 45, max: 75, say: 'Ages 45 to 75, timing by the test',
      by: [[/colonoscopy/i, 120], [/cologuard|dna/i, 36], [/\bfit\b|stool/i, 12]] },
    { k: 'breast', name: 'Mammogram', kind: 'screening', re: /mammo/i, sex: 'f', min: 40, max: 74, every: 24, say: 'Every 2 years, ages 40 to 74' },
    { k: 'cervix', name: 'Cervical screening', kind: 'screening', re: /\bpap\b|cervical|\bhpv test/i, sex: 'f', min: 21, max: 65, say: 'Every 3 to 5 years, by the test', by: [[/hpv|co-?test/i, 60], [/\bpap\b/i, 36]], least: 36, most: 60, youngMost: 36 },
    { k: 'bone', name: 'Bone density scan', kind: 'screening', re: /bone density|dexa|dxa/i, sex: 'f', min: 65, once: true, say: 'From age 65', ask: true },
    { k: 'lung', name: 'Lung cancer scan', kind: 'screening', re: /lung/i, smoked: true, min: 50, max: 80, every: 12, say: 'Yearly for some people who smoked', ask: true },
    { k: 'aorta', name: 'Belly artery ultrasound', kind: 'screening', re: /\baaa\b|aort/i, smoked: true, sex: 'm', min: 65, max: 75, once: true, say: 'Once, ages 65 to 75, for men who smoked' },
    { k: 'hepc', name: 'Hepatitis C test', kind: 'screening', re: /\bhep(atitis)?\.? ?c\b|\bhcv\b/i, max: 79, once: true, say: 'Once for most adults' },
    { k: 'hiv', name: 'HIV test', kind: 'screening', re: /\bhiv\b/i, max: 65, once: true, say: 'At least once' }
  ];
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function days(d, n) { var t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); }
  // Months on from a day; the 31st lands on a shorter month's last day.
  function months(d, n) {
    var y = +d.slice(0, 4), m = +d.slice(5, 7) - 1 + n, last; y += Math.floor(m / 12); m = (m % 12 + 12) % 12;
    last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate(); return y + '-' + pad(m + 1) + '-' + pad(Math.min(+d.slice(8), last));
  }
  function range(c, today) {
    var y = +today.slice(0, 4);
    return { year: { from: y + '-01-01', to: today }, last: { from: y - 1 + '-01-01', to: y - 1 + '-12-31' }, mid: { from: months(today, -60), to: months(today, -24) }, long: { from: '1900-01-01', to: months(today, -60) }, never: { none: true } }[c] || null;
  }
  function fits(I, x) { return x.age >= Math.max(19, I.min || 0) && x.age <= (I.max || 200) && (!I.sex || I.sex === x.sex) && (!I.smoked || x.smoked === true); }
  // Every record of an item, oldest first. A home blood pressure reading is not a clinic's, but it does the same job.
  function records(I, x) {
    return (x.log || []).filter(function (e) {
      if (!e || e.del || e.day > x.today) return false;
      if (I.kind === 'bp') return e.type === 'metric' && /systolic/i.test(e.name || '') && +e.value > 0 || e.type === 'exam' && e.kind === 'checkup';
      return e.type === 'exam' && (I.re ? I.re.test((e.title || '') + ' ' + (e.result || '')) && (e.kind === I.kind || e.kind === 'other' || e.kind === 'checkup') : e.kind === I.kind);
    }).sort(function (a, b) { return a.day < b.day ? -1 : a.day > b.day ? 1 : 0; });
  }
  // How long the last one lasts, in months: [shortest, longest]. They differ while the kind of test isn't known.
  function lasts(I, x, e) {
    if (I.by) {
      var text = e ? (e.title || '') + ' ' + (e.result || '') : '', hit = I.by.filter(function (b) { return b[0].test(text); })[0];
      // Under 30, cervical screening is every 3 years whatever the test.
      if (hit) { var n = I.youngMost && x.age < 30 ? I.youngMost : hit[1]; return [n, n]; }
      var all = I.by.map(function (b) { return b[1]; }), most = I.youngMost && x.age < 30 ? I.youngMost : Math.max.apply(null, all); return [Math.min(most, Math.min.apply(null, all)), most];
    }
    return I.young && x.age < 40 ? [I.young, 60] : [I.every, I.every];
  }
  function state(I, x) {
    var R = records(I, x), e = R[R.length - 1] || null, a = (x.answers || {})[I.k] || null, T = x.today, span = null, none = false;
    if (a && a.no) return null;
    // The newest thing known wins: a dated record over an older rough answer.
    if (e && !(a && a.from && a.from > e.day)) span = { from: e.day, to: e.day }; else if (a && a.from) { span = { from: a.from, to: a.to }; e = null; } else if (a && a.none) none = true;
    var out = function (s, next) { return { state: s, next: next || null, last: span }; };
    if (e && /^\d{4}-\d\d-\d\d$/.test(e.next || '')) return out(e.next <= T ? 'due' : e.next <= days(T, SOON) ? 'soon' : 'ok', e.next);
    if (I.season) {
      // A season runs from September. From April there is nothing to do until the next one.
      var y = +T.slice(0, 4), m = +T.slice(5, 7), start = (m >= 9 ? y : y - 1) + '-09-01', on = m >= 9 || m <= 3, nx = (m >= 9 ? y + 1 : y) + '-09-01';
      if (span && span.from >= days(start, -31)) return out('ok', nx);
      if (!on) return span || none ? out('ok', nx) : out('unsure');
      return none || span && span.to < days(start, -31) ? out('due', start) : out('unsure');
    }
    if (I.series) return a && a.done || R.length >= 3 ? out('ok') : none ? out('due') : out('unsure');
    if (I.doses) { var n = Math.max(R.length, a && a.doses || 0); return n >= I.doses ? out('ok') : n || none ? out('due') : out('unsure'); }
    if (I.once) return span ? out('ok') : none ? out('due') : out('unsure');
    if (!span) return none ? out('due') : out('unsure');
    var L = lasts(I, x, e), first = months(span.from, L[0]), latest = months(span.to, L[1]);
    if (latest <= T) return out('due', latest);
    if (first > T) return out(first <= days(T, SOON) ? 'soon' : 'ok', first);
    return out('unsure', first);
  }
  var ORDER = { due: 0, soon: 1, unsure: 2, ok: 3 };
  function list(x) {
    if (!(x.age >= 19)) return [];
    return ITEMS.filter(function (I) { return fits(I, x); }).map(function (I) { var s = state(I, x); return s && Object.assign({ k: I.k, name: I.name, kind: I.kind, say: I.say, ask: !!I.ask }, s); }).filter(Boolean)
      .sort(function (a, b) { return ORDER[a.state] - ORDER[b.state] || (a.next || '9') .localeCompare(b.next || '9') || 0; });
  }
  var api = { ITEMS: ITEMS, list: list, range: range, months: months, SOON: SOON };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LumenCheckups = api;
})(this);
