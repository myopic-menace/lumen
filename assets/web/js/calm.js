/* Lumen stress and time outside (docs/STRESS-AND-OUTSIDE.md): when either one should shape the one next step on Today.
   Plain JS, no DOM, so Node tests can run it.

   Only what is known counts. A rating the person gave comes before the ring, and a day with nothing logged outside is
   unknown: the words say "nothing is logged", never "you haven't been outside".

   high(x) -> { from: 'said' | 'tag' | 'ring', why } or null.
     x: { rating: { v: 1 to 5, min } the newest stress rating of the day, tag: true when "Stressful day" is logged,
          ring: the day's record (daytime.js), min: minutes into the day now }
   isOutside(entry) -> does this log entry show time outside?
   fits(min) -> is there daylight enough to go out now?
   step(x) -> { k: 'breathe' | 'outside', ... } or null; adds to x: { breathed, small, today, yesterday: known time
     outside, habit: a daylight habit already asks }. x.last: only the lowest-priority offer is wanted. */
(function (root) {
  'use strict';
  // A calm rating speaks for the next four hours; after that the ring's readings may say something newer.
  var FRESH = 240;
  // Set on purpose for a December day in the US, so twenty minutes started at the end still finish in daylight.
  var FROM = 540, TO = 960;
  var TAGS = /^((morning|afternoon|late) sunlight|morning daylight|beach|time in nature|time outside|hike|yard work)$/i;

  function high(x) {
    var r = x.rating, R = x.ring || {};
    if (r && r.v >= 4) return { from: 'said', why: r.v >= 5 ? 'You checked in as overwhelmed.' : 'You checked in as stressed.' };
    if (r && r.v <= 2 && x.min - r.min <= FRESH) return null;
    if (x.tag) return { from: 'tag', why: 'You logged a stressful day.' };
    // The ring's own word for the day needs six hours of readings (daytime.js). A maker's import is not today's news.
    if (R.stressDay === 'stressful' && R.stressSource === 'ring') return { from: 'ring', why: 'About ' + R.stressMin + ' minutes of your day looked like stress to the ring.' };
    return null;
  }
  function isOutside(e) {
    if (!e || e.del) return false;
    if (e.type === 'dailyTag') return e.status === 'yes' && TAGS.test(String(e.name || '').trim());
    return e.type === 'cardio' && (e.out === true || /\b(hik(e|ing)|trail|outdoors?|outside)\b/i.test(e.activity || ''));
  }
  function fits(min) { return min >= FROM && min < TO; }
  function step(x) {
    var h = high(x), n = x.small ? 10 : 20;
    if (!x.last && h && !x.breathed) return { k: 'breathe', min: 5, title: 'Breathe slowly for 5 minutes', sub: h.why + ' Two short breaths in, one long breath out.' };
    if (!fits(x.min) || x.today) return null;
    if (h) return { k: 'outside', min: n, title: 'Get outside for ' + n + ' minutes', sub: h.why + ' A quiet walk or just sitting outside both help.' };
    if (!x.last || x.yesterday || x.habit) return null;
    return { k: 'outside', min: n, title: 'Get outside for ' + n + ' minutes', sub: 'Nothing outside is logged today or yesterday. Cloudy days count too.' };
  }
  var api = { high: high, isOutside: isOutside, fits: fits, step: step, FROM: FROM, TO: TO, FRESH: FRESH };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LumenCalm = api;
})(this);
