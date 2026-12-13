/* Lumen sexual health log: activity (partnered or solo, protection), libido and morning erection.
   Plain JS, no DOM, so Node tests can run it. Entries are private: they show on Log and in Trends, never on Today. */
(function (root) {
  'use strict';

  var WITH = [['partner', 'With a partner'], ['solo', 'Solo']];
  var PROTECTION = [['condom', 'Condom'], ['barrier', 'Other barrier'], ['none', 'None']];
  var LIBIDO = ['Very low', 'Low', 'Usual', 'High', 'Very high'];
  var ERECTION = [['none', 'None'], ['partial', 'Partial'], ['full', 'Full']];
  var ERECTION_SCORE = { none: 0, partial: 1, full: 2 };

  function word(list, k) { for (var i = 0; i < list.length; i++) if (list[i][0] === k) return list[i][1]; return ''; }
  function withWord(k) { return word(WITH, k); }
  function protectionWord(k) { return word(PROTECTION, k); }
  function erectionWord(k) { return word(ERECTION, k); }
  function libidoWord(n) { return LIBIDO[n - 1] || ''; }
  function isSexual(e) { return !!e && (e.type === 'sexual' || e.type === 'libido'); }

  /* One day's numbers. Days without any entry give nulls (unknown, not zero).
     acts: times logged; partnered / solo: their share of acts; libido: average 1-5;
     erection: morning erection 0 none, 1 partial, 2 full (average when logged more than once);
     active: 1 when any activity was logged, 0 when only a libido check was, else null. */
  function dayStats(entries) {
    var acts = entries.filter(function (e) { return e.type === 'sexual'; }), checks = entries.filter(function (e) { return e.type === 'libido'; });
    function avg(list) { return list.length ? Math.round(list.reduce(function (a, b) { return a + b; }, 0) / list.length * 10) / 10 : null; }
    var lib = checks.filter(function (e) { return e.libido >= 1; }).map(function (e) { return e.libido; });
    var er = checks.filter(function (e) { return e.erection in ERECTION_SCORE; }).map(function (e) { return ERECTION_SCORE[e.erection]; });
    var partnered = acts.filter(function (e) { return e.with === 'partner'; }).length;
    return {
      acts: acts.length || null,
      partnered: acts.length ? partnered : null,
      solo: acts.length ? acts.length - partnered : null,
      libido: avg(lib),
      erection: avg(er),
      active: acts.length ? 1 : checks.length ? 0 : null
    };
  }

  // A short line for a log row.
  function detail(e) {
    if (e.type === 'sexual') return [withWord(e.with), e.with === 'partner' && e.protection ? 'protection: ' + protectionWord(e.protection).toLowerCase() : ''].filter(Boolean).join(' · ');
    return [e.libido ? 'Libido ' + libidoWord(e.libido).toLowerCase() : '', e.erection ? 'morning erection ' + erectionWord(e.erection).toLowerCase() : ''].filter(Boolean).join(' · ');
  }

  var api = { WITH: WITH, PROTECTION: PROTECTION, LIBIDO: LIBIDO, ERECTION: ERECTION, ERECTION_SCORE: ERECTION_SCORE,
    withWord: withWord, protectionWord: protectionWord, erectionWord: erectionWord, libidoWord: libidoWord,
    isSexual: isSexual, dayStats: dayStats, detail: detail };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LumenSexual = api;
})(this);
