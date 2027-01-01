/* Lumen menopause insights (0.51): for someone in perimenopause or after menopause, on top of cycle tracking
   (cycle.js). The stage is chosen in Settings (S.cycle.stage: 'cycling', 'peri' or 'post'); nothing here diagnoses it.

   What it reads, all from your own log and ring:
   - cycle signs: how much cycle length varies (a change of 7 days or more between cycles, again and again, is the
     usual early sign of the menopause transition; a gap of 60 days or more is a later one) and the time since the
     last period (twelve months without one is how menopause is defined);
   - symptoms: how often each one came up in the last 30 days against the 30 before;
   - nights: sleep, temperature and HRV on nights after you logged night sweats or hot flashes, against other nights.
   It never suggests a treatment, a supplement or a dose; it points to a clinician and to The Menopause Society's
   and the NHS pages. Pure functions, no DOM. */
(function (root) {
  'use strict';

  var STAGES = [['cycling', 'Regular cycles'], ['peri', 'Perimenopause'], ['post', 'After menopause']];
  // Logged with the cycle symptoms while a menopause stage is chosen.
  var SYMPTOMS = ['Hot flashes', 'Night sweats', 'Trouble sleeping', 'Brain fog', 'Low mood', 'Anxious', 'Irritable', 'Joint pain', 'Fatigue',
    'Headache', 'Palpitations', 'Vaginal dryness', 'Low libido', 'Urinary urgency', 'Itchy skin', 'Breast tenderness', 'Bloating'];
  var VASO = { 'Hot flashes': 1, 'Night sweats': 1 };

  function dnum(d) { return Math.floor(Date.parse(d + 'T12:00:00Z') / 864e5); }
  function dstr(n) { return new Date(n * 864e5).toISOString().slice(0, 10); }
  function mean(a) { return a.length ? a.reduce(function (s, x) { return s + x; }, 0) / a.length : null; }
  function stage(S) { var s = S && S.cycle && S.cycle.stage; return s === 'peri' || s === 'post' ? s : 'cycling'; }
  function cycleEntries(log, from, to) {
    return (log || []).filter(function (e) { return e && !e.del && e.type === 'cycle' && e.day >= from && e.day <= to; });
  }

  /* Cycle signs from the period starts (periods() from cycle.js). { lengths, swings, longGaps, sinceLast, lastStart,
     year: true once 365 days have passed with no period, text: [plain lines] } or null with no periods. */
  function signs(periods, today) {
    if (!periods || !periods.length) return null;
    var starts = periods.map(function (p) { return p.start; }), lengths = [];
    for (var i = 1; i < starts.length; i++) lengths.push(dnum(starts[i]) - dnum(starts[i - 1]));
    var recent = lengths.slice(-10), swings = 0, longGaps = 0;
    for (var j = 1; j < recent.length; j++) if (Math.abs(recent[j] - recent[j - 1]) >= 7) swings++;
    lengths.forEach(function (L, k) { if (L >= 60 && dnum(today) - dnum(starts[k + 1]) <= 365) longGaps++; });
    var last = periods[periods.length - 1], since = dnum(today) - dnum(last.end), text = [];
    if (recent.length >= 3) {
      var lo = Math.min.apply(null, recent), hi = Math.max.apply(null, recent);
      text.push('Your last ' + recent.length + ' cycles ran ' + (lo === hi ? lo : lo + ' to ' + hi) + ' days.' + (swings >= 2 ? ' Lengths changed by a week or more ' + swings + ' times, which is common early in the menopause transition.' : ''));
    }
    if (longGaps) text.push(longGaps === 1 ? 'One gap of 60 days or more between periods in the last year.' : longGaps + ' gaps of 60 days or more between periods in the last year.');
    if (since >= 365) text.push('No period logged for ' + Math.floor(since / 30.4) + ' months. Twelve months without one is how menopause is defined; a clinician can confirm it.');
    else if (since >= 60) text.push(since + ' days since your last logged period.');
    return { lengths: lengths, swings: swings, longGaps: longGaps, sinceLast: since, lastStart: last.start, year: since >= 365, text: text };
  }

  /* Days with each symptom in the last 30 days and the 30 before: [{ name, now, before, trend: 'more'|'fewer'|'same' }],
     most frequent first. */
  function symptomTrend(log, today) {
    var t = dnum(today), now = {}, before = {};
    cycleEntries(log, dstr(t - 59), today).forEach(function (e) {
      var into = dnum(e.day) > t - 30 ? now : before;
      (e.symptoms || []).forEach(function (s) { (into[s] = into[s] || {})[e.day] = 1; });
    });
    var names = {}; Object.keys(now).concat(Object.keys(before)).forEach(function (n) { names[n] = 1; });
    return Object.keys(names).map(function (n) {
      var a = Object.keys(now[n] || {}).length, b = Object.keys(before[n] || {}).length;
      return { name: n, now: a, before: b, trend: a >= b + 3 && a >= b * 1.5 ? 'more' : b >= a + 3 && b >= a * 1.5 ? 'fewer' : 'same' };
    }).sort(function (x, y) { return y.now - x.now || y.before - x.before || x.name.localeCompare(y.name); });
  }

  /* Nights after a logged hot flash or night sweat (logged on the morning of the wake day, or the evening before)
     against other nights, over the last 90 days. Needs 4 of each. { n, others, sleep, tempDev, hrv, wake } with each
     metric { with, without } or null. Sleep is in minutes. */
  function nights(log, days, today) {
    var t = dnum(today), flagged = {};
    cycleEntries(log, dstr(t - 91), today).forEach(function (e) {
      if (!(e.symptoms || []).some(function (s) { return VASO[s]; })) return;
      // Logged by day, it was the night just over; from 6 in the evening on, the night that is starting.
      var at = String(e.at || e.day + 'T12:00'), on = at.slice(0, 10), h = +at.slice(11, 13);
      flagged[h >= 18 ? dstr(dnum(on) + 1) : on] = 1;
    });
    var a = { sleep: [[], []], tempDev: [[], []], hrv: [[], []], wake: [[], []] }, n = [0, 0];
    var SC = root.LumenScore || (typeof require === 'function' ? require('./score.js') : null), list = [];
    for (var i = 89; i >= 0; i--) list.push(dstr(t - i));
    SC.alike(days, list).forEach(function (d) { // nights read the same way only
      var r = days[d];
      var k = flagged[d] ? 0 : 1; n[k]++;
      a.sleep[k].push(r.total / 60);
      if (typeof r.tempDev === 'number') a.tempDev[k].push(r.tempDev);
      if (SC.signal(r, 'hrv') !== null) a.hrv[k].push(r.hrv);
      if (typeof r.awake === 'number') a.wake[k].push(r.awake / 60);
    });
    if (n[0] < 4 || n[1] < 4) return null;
    var out = { n: n[0], others: n[1] };
    Object.keys(a).forEach(function (m) {
      out[m] = a[m][0].length >= 3 && a[m][1].length >= 3 ? { with: Math.round(mean(a[m][0]) * 100) / 100, without: Math.round(mean(a[m][1]) * 100) / 100 } : null;
    });
    return out;
  }
  // us: the person reads US units, so the temperature difference (kept in °C) is said in °F.
  function nightText(x, us) {
    if (!x) return null;
    var bits = [];
    if (x.sleep) { var d = Math.round(x.sleep.without - x.sleep.with); if (Math.abs(d) >= 10) bits.push('about ' + Math.abs(d) + ' min ' + (d > 0 ? 'less' : 'more') + ' sleep'); }
    if (x.wake) { var w = Math.round(x.wake.with - x.wake.without); if (Math.abs(w) >= 5) bits.push(Math.abs(w) + ' min ' + (w > 0 ? 'more' : 'less') + ' time awake'); }
    if (x.tempDev) { var c = Math.round((x.tempDev.with - x.tempDev.without) * 100) / 100; if (Math.abs(c) >= 0.1) { if (us) c = Math.round(c * 180) / 100; bits.push('temperature ' + (c > 0 ? '+' : '') + c + (us ? ' °F' : ' °C')); } }
    if (x.hrv) { var h = Math.round(x.hrv.with - x.hrv.without); if (Math.abs(h) >= 3) bits.push('HRV ' + (h > 0 ? '+' : '') + h + ' ms'); }
    return bits.length ? 'On ' + x.n + ' nights with hot flashes or night sweats: ' + bits.join(', ') + ', against ' + x.others + ' other nights.'
      : 'Nights with hot flashes or night sweats (' + x.n + ') look about the same as other nights so far.';
  }

  var READ = [['The Menopause Society', 'https://www.menopause.org/for-women'], ['NHS: menopause', 'https://www.nhs.uk/conditions/menopause/']];
  var api = { STAGES: STAGES, SYMPTOMS: SYMPTOMS, stage: stage, signs: signs, symptomTrend: symptomTrend, nights: nights, nightText: nightText, READ: READ };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LumenMeno = api;
})(this);
