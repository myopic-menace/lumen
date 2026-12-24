/* Blood pressure as one reading of two numbers (0.137.3, asked for by Everett Dec 24 2026).
   It is stored the way it always was, as two health numbers at the same moment, so Trends, the health watch, exports and
   readings logged before keep working. New readings carry a shared `pair`; older ones are matched by time.
   Reads "120/80", "bp 120 80" and "one twenty over eighty". Plain JS, no DOM. */
(function (root) {
  'use strict';
  var need = typeof require === 'function', LS = root.LumenStore || (need ? require('./store.js') : null);
  var TOP = 'Systolic BP', LOW = 'Diastolic BP', UNIT = 'mmHg', APART = 30; // minutes two older numbers can be apart
  var TOPS = /systolic|^sbp$/i, LOWS = /diastolic|^dbp$/i;

  // 's' for a top number, 'd' for a bottom one, '' for anything else.
  function side(e) {
    if (!e || e.del || e.type !== 'metric' || e.src === 'review' || e.src === 'habits' || !/^(mm\s*hg)?$/i.test(String(e.unit || '').trim())) return '';
    var n = String(e.name || '').trim(); return LOWS.test(n) ? 'd' : TOPS.test(n) ? 's' : '';
  }
  function minOf(at) { return Date.parse(String(at).slice(0, 16) + ':00Z') / 60000; }
  /* Older numbers have no link. In time order, as many as possible are joined, and of those ways the one with the least
     time between the two numbers, so two readings a few minutes apart never swap halves. */
  function byTime(S, D) {
    var n = S.length, m = D.length, best = [], i, j;
    for (i = 0; i <= n; i++) { best[i] = []; for (j = 0; j <= m; j++) best[i][j] = [0, 0, '']; }
    function better(a, b) { return a[0] > b[0] || a[0] === b[0] && a[1] < b[1]; }
    for (i = n - 1; i >= 0; i--) for (j = m - 1; j >= 0; j--) {
      var g = Math.abs(minOf(S[i].at) - minOf(D[j].at)), a = best[i + 1][j], b = best[i][j + 1], o = better(b, a) ? [b[0], b[1], 'd'] : [a[0], a[1], 's'];
      if (g <= APART && +S[i].value > +D[j].value) { var c = best[i + 1][j + 1], t = [c[0] + 1, c[1] + g, 'x']; if (!better(o, t)) o = t; }
      best[i][j] = o;
    }
    var out = []; i = j = 0;
    while (i < n && j < m) { var w = best[i][j][2]; if (w === 'x') out.push({ s: S[i++], d: D[j++] }); else if (w === 'd') j++; else i++; }
    return out;
  }
  // The full readings in a list of entries: [{ s, d }]. Each number is in one reading at most.
  function pairs(log) {
    var linked = {}, days = {}, out = [];
    (log || []).forEach(function (e) {
      var k = side(e); if (!k) return;
      if (e.pair) { var p = linked[e.pair] = linked[e.pair] || {}; if (!p[k]) { p[k] = e; return; } }
      var o = days[e.day] = days[e.day] || { s: [], d: [] }; o[k].push(e);
    });
    Object.keys(linked).forEach(function (k) { var p = linked[k]; if (p.s && p.d) out.push(p); else { var e = p.s || p.d, o = days[e.day] = days[e.day] || { s: [], d: [] }; o[side(e)].push(e); } });
    var order = function (a, b) { return a.at < b.at ? -1 : a.at > b.at ? 1 : 0; };
    Object.keys(days).forEach(function (d) { var o = days[d]; if (o.s.length && o.d.length) out = out.concat(byTime(o.s.sort(order), o.d.sort(order))); });
    return out.sort(function (a, b) { return order(a.s, b.s); });
  }
  // The reading an entry belongs to: { s, d }, with one of them missing when only one number was logged. null for anything else.
  function of(S, e) {
    var k = side(e); if (!k) return null;
    var p = pairs(LS.forDay(S, e.day).concat(e.pair ? S.log.filter(function (x) { return x.pair === e.pair && x.day !== e.day; }) : [])).filter(function (x) { return x[k].id === e.id; })[0];
    if (p) return p;
    var one = {}; one[k] = e; return one;
  }
  // Every id of the readings these ids are part of.
  function whole(S, ids) {
    var out = []; (ids || []).forEach(function (id) { var e = LS.find(S, id), p = e && of(S, e); (p ? [p.s, p.d] : [{ id: id }]).forEach(function (x) { if (x && out.indexOf(x.id) < 0) out.push(x.id); }); });
    return out;
  }
  // What is wrong with two numbers, in words, or ''.
  function wrong(s, d) {
    if (!(s > 0) || !(d > 0)) return 'Type both numbers, such as 120 and 80';
    if (s < 50 || s > 300) return 'Check the top number';
    if (d < 20 || d > 200) return 'Check the bottom number';
    return s > d ? '' : 'The top number should be the higher one';
  }
  function check(f) { var w = wrong(+f.sys, +f.dia); if (w) throw new Error(w); }
  function add(S, f, opts) {
    check(f); opts = opts || {};
    var a = LS.add(S, 'metric', { name: TOP, value: f.sys, unit: UNIT, method: f.method || '' }, opts), id = a.id;
    var b = LS.add(S, 'metric', { name: LOW, value: f.dia, unit: UNIT, method: f.method || '', pair: id }, Object.assign({}, opts, { at: a.at }));
    LS.update(S, id, { pair: id }); return [a, b];
  }
  /* Changes a reading. A number that was never logged is added; an old single one can also be saved as it is.
     Names, reference ranges and targets stay as they were. */
  function save(S, p, f, at) {
    var one = p.s && p.d ? null : p.s || p.d, base = p.s || p.d, has = one && (p.s ? !f.dia : !f.sys);
    if (!has) check(f);
    else if (!(+(p.s ? f.sys : f.dia) > 0)) throw new Error('Type both numbers, such as 120 and 80');
    var link = (p.s && p.s.pair) || base.id;
    function put(e, v, name) {
      var o = { value: v, method: f.method || '', at: at }; if (!has) o.pair = link;
      if (e) { if (+e.value !== +v) o.entered = ''; LS.update(S, e.id, o); }
      else if (!has) LS.add(S, 'metric', { name: name, value: v, unit: UNIT, method: f.method || '', pair: link }, { at: at });
    }
    if (p.s || !has) put(p.s, f.sys, TOP);
    if (p.d || !has) put(p.d, f.dia, LOW);
  }
  function words(s, d) { return s + ' over ' + d; }
  function text(p) { return words(p.s.value, p.d.value); }

  /* ---------- reading it from words ---------- */
  var ONES = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 },
    TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
  var NW = '(?:' + Object.keys(ONES).concat(Object.keys(TENS)).sort(function (a, b) { return b.length - a.length; }).join('|') + '|hundred|oh)', SAID = '(?:a )?' + NW + '(?:[ -](?:and )?' + NW + ')*';
  // "one twenty", "one oh five", "a hundred and eighteen", "seventy six"
  function spoken(t) {
    var w = t.replace(/-/g, ' ').replace(/\b(?:a|and)\b/g, ' ').trim().split(/\s+/), n = 0, h = false;
    if (w[0] === 'hundred') w.unshift('one');
    if (w.length > 1 && ONES[w[0]] < 4 && w[1] !== 'hundred') { n = ONES[w[0]] * 100; h = true; w.shift(); }
    w.forEach(function (x) { if (x === 'hundred' && !h) { n *= 100; h = true; } else n += ONES[x] || TENS[x] || 0; });
    return n;
  }
  function sane(s, d) { return s >= 70 && s <= 260 && d >= 35 && d <= 160 && s > d; }
  /* Readings in a sentence become one word each ("bpread120x80"), so nothing after this takes the numbers for food, calories or
     a time. With "bp" said, or nothing else typed, a space or a dash between the numbers is enough. */
  var CALL = '(?:(?:my |the )?(?:bp|b\\.p\\.|blood ?pressure)(?: reading)?(?: (?:is|was|of|at|today))*:? *)';
  function mark(raw) {
    var t = raw.replace(new RegExp('\\b(' + SAID + ') over (' + SAID + ')\\b', 'g'), function (m, a, b) { var s = spoken(a), d = spoken(b); return sane(s, d) ? s + ' over ' + d : m; });
    if (/\b(?:bp|b\.p\.|blood ?pressure)\b/.test(t)) t = t.replace(new RegExp('(' + CALL + ')(' + SAID + ')(?= ?$)'), function (m, a, b) { var n = spoken(b); return n ? a + n : m; });
    t = t.replace(/\b(?:systolic|top)(?: number)?(?: (?:is|was|of))? (\d{2,3})(?:,? and|,)? (?:diastolic|bottom)(?: number)?(?: (?:is|was|of))? (\d{2,3})\b/g, '$1/$2');
    var TAIL = '(?![\\d.]*\\d)(?: ?mm ?hg)?';
    t = t.replace(new RegExp('\\b' + CALL + '(\\d{2,3})(?: ?(?:\\/|over|-|,|and|by) ?| )(\\d{2,3})' + TAIL + '(?! ?(?:am|pm|:))', 'g'), function (m, a, b) { return wrong(+a, +b) ? m : ' bpread' + a + 'x' + b + ' '; });
    t = t.replace(new RegExp('(^|[^\\d./])(\\d{2,3}) ?(?:\\/|over) ?(\\d{2,3})' + TAIL + '(?!\\/)', 'g'), function (m, x, a, b) { return sane(+a, +b) ? x + ' bpread' + a + 'x' + b + ' ' : m; });
    var two = /^ *(\d{2,3})[ -]+(\d{2,3}) *$/.exec(t); if (two && sane(+two[1], +two[2])) t = ' bpread' + two[1] + 'x' + two[2] + ' ';
    return t;
  }
  var READ = /\bbpread(\d+)x(\d+)\b/;
  // A piece of the sentence as an entry to log, or null. One number alone still needs the other.
  function item(piece) {
    var m = READ.exec(piece); if (m) return { type: 'bp', fields: { sys: +m[1], dia: +m[2] }, label: 'Blood pressure', detail: words(+m[1], +m[2]) };
    m = new RegExp('^' + CALL + '(\\d{2,3})(?: over)?$').exec(piece);
    return m && +m[1] >= 50 && +m[1] <= 300 ? { type: 'bp', fields: { sys: +m[1] }, label: 'Blood pressure', detail: m[1] + ' over ?', needs: 'dia', ask: 'Add the bottom number' } : null;
  }
  // Two numbers typed in one box: "120/80", "120 80".
  function two(t) { var m = /^\s*(\d{2,3})\s*(?:\/|over|-|,|\s)\s*(\d{2,3})\s*$/i.exec(String(t || '')); return m ? { sys: +m[1], dia: +m[2] } : null; }

  var api = { TOP: TOP, LOW: LOW, side: side, pairs: pairs, of: of, whole: whole, wrong: wrong, add: add, save: save, words: words, text: text, mark: mark, item: item, two: two };
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.LumenBP = api;
})(this);
