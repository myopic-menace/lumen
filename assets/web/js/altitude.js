/* Lumen altitude: what overnight blood oxygen usually looks like at your home altitude, and a cardio fitness
   (VO2 max) estimate for someone who has not taken a test, with how altitude changes it.

   Blood oxygen falls with altitude: a healthy reading at 7,000 ft is lower than one at sea level, so a sea-level
   cut-off would flag every normal night. These ranges are rounded from population studies of people living at
   altitude and are a guide, not a diagnosis. */
(function (root) {
  'use strict';

  function km(ft) { return Math.max(0, (+ft || 0) * 0.3048 / 1000); }
  // Overnight SpO2 at a home altitude: { mid, lo, hi, flag } in %. Awake values run about 1.5 points higher.
  function spo2Range(ft) {
    var k = km(ft), awake = k > 0.5 ? 98 - 2.3 * (k - 0.5) : 98;
    awake = Math.max(86, awake);
    var mid = Math.round((awake - 1.5) * 10) / 10;
    return { mid: mid, lo: Math.round(mid - 2), hi: Math.min(99, Math.round(mid + 2)), flag: Math.round(mid - 4), altitude: !!(k > 0.5) };
  }
  /* Under what a ring's nights are low enough to speak up about. est: the percent is worked out from the light readings,
     which can be a few points off. Altitude not known (ft null or undefined): what would still be low at 8,000 ft, about
     as high as most people live, because low for sea level is an ordinary night in Denver. */
  function spo2Low(ft, est) { return spo2Range(typeof ft === 'number' ? ft : 8000).flag - (est ? 2 : 0); }
  // A night's reading against that range: 'low' (under flag), 'below' (under lo), 'ok'.
  function spo2Read(v, ft) { var r = spo2Range(ft); return v < r.flag ? 'low' : v < r.lo ? 'below' : 'ok'; }

  /* Cardio fitness without a test (Jurca et al., 2005, the NASA model: 1,863 adults with a maximal treadmill test):
     METs from sex, age, body mass index, resting heart rate and weekly aerobic minutes, times 3.5 for mL/kg/min.
     It is a sea-level figure and about two people in three fall within PLUS of a real test.
     Until 0.133 this was 15.3 x max / resting heart rate (Uth et al., 2004). That comes from well-trained men and agreed
     poorly with a real test in middle-aged and older adults (2021), and it turned a few beats of resting heart rate, a
     number this app has to convert from sleep to waking, into several points of fitness. Here 10 beats move it by 1.
     The paper has five steps of activity; the line runs through the middle of each, so one more walk never jumps a step.
     x: { age, sex, kg, cm, rest: lowest heart rate asleep on recent nights, min: aerobic minutes a week }.
     Null without all of them and at least 5 nights: not sure beats a wrong number. */
  // The lowest heart rate asleep runs about 20 to 30% under the resting rate awake and lying down: the careful end.
  var ASLEEP = 1.2, PLUS = 5, ACTIVE = [[0, 0], [10, 0.32], [40, 1.06], [120, 1.76], [240, 3.03]];
  function active(m) {
    for (var i = 1; i < ACTIVE.length; i++) if (m < ACTIVE[i][0]) { var a = ACTIVE[i - 1], b = ACTIVE[i]; return a[1] + (b[1] - a[1]) * (m - a[0]) / (b[0] - a[0]); }
    return ACTIVE[ACTIVE.length - 1][1];
  }
  function vo2Estimate(x) {
    var rs = (x.rest || []).filter(function (v) { return v >= 30 && v <= 120; }).sort(function (a, b) { return a - b; }), bmi = x.kg / (x.cm * x.cm / 1e4);
    if (rs.length < 5 || !(x.age >= 18 && x.age <= 90) || (x.sex !== 'm' && x.sex !== 'f') || !(bmi >= 15 && bmi <= 60) || !(x.min >= 0)) return null;
    var met = 18.07 + (x.sex === 'm' ? 2.77 : 0) - 0.10 * x.age - 0.17 * bmi - 0.03 * rs[rs.length >> 1] * ASLEEP + active(x.min);
    return met > 3 ? Math.round(met * 35) / 10 : null;
  }
  // How much lower a maximal test at this altitude reads than at sea level: about 6% per 1,000 m above 300 m
  // (Wehrlin and Hallén, 2006). As a share, 0 to 0.3.
  function vo2Drop(ft) { var k = km(ft); return k > 0.3 ? Math.min(0.3, Math.round(0.063 * (k - 0.3) * 1000) / 1000) : 0; }

  var api = { spo2Range: spo2Range, spo2Read: spo2Read, spo2Low: spo2Low, vo2Estimate: vo2Estimate, VO2_PLUS: PLUS, vo2Drop: vo2Drop };
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.LumenAltitude = api;
})(this);
