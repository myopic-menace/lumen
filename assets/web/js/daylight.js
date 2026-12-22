/* Lumen daylight: which two pictures of Today's sky show at a time of day, and how far along the blend is.
   The hours are fixed on the phone's clock on purpose: Everett likes Far Off from late afternoon through the night, and
   a real summer sunset would push it to almost 9 PM. This is only the picture behind Today. The greeting, the evening
   cards and Night mode keep their own hours (app.js sky() and S.nightHour) and nothing here reads them.
   The pictures come from tools/today-sky/sky.py. Plain JS, no DOM, so Node tests can run it. */
(function (root) {
  'use strict';
  // [minute of the day, picture]. Far Off holds from 4 PM until 5 AM.
  var KEYS = [[300, 'far'], [390, 'sunrise'], [540, 'morning'], [780, 'midday'], [960, 'far']];

  /* minute: minutes since midnight, 0 to 1440. Returns { under, over, t }: under is fully opaque, over lies on top of it
     at opacity t. They never both fade, so the page behind never shows through. over is null when one picture is all. */
  function at(minute) {
    var last = KEYS.length - 1, i = 0;
    if (!(minute >= KEYS[0][0] && minute < KEYS[last][0])) return { under: 'far', over: null, t: 0 };
    while (minute >= KEYS[i + 1][0]) i++;
    var t = (minute - KEYS[i][0]) / (KEYS[i + 1][0] - KEYS[i][0]);
    t = t * t * (3 - 2 * t);
    return t > 0 ? { under: KEYS[i][1], over: KEYS[i + 1][1], t: t } : { under: KEYS[i][1], over: null, t: 0 };
  }

  var api = { KEYS: KEYS, at: at };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LumenDaylight = api;
})(this);
