/* Lumen altitude: what overnight blood oxygen usually looks like at your home altitude, and a cardio fitness
   (VO2 max) estimate from your heart rates, with how altitude changes it.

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
  // A night's reading against that range: 'low' (under flag), 'below' (under lo), 'ok'.
  function spo2Read(v, ft) { var r = spo2Range(ft); return v < r.flag ? 'low' : v < r.lo ? 'below' : 'ok'; }

  // Cardio fitness estimate (Uth et al., 2004): 15.3 x max heart rate / resting heart rate, in mL/kg/min.
  // That method was built on resting heart rate awake and lying down. Lumen's resting rate is the lowest asleep, which
  // runs about 20 to 30% under it, so it is raised by ASLEEP first, the careful end. Without that every estimate ran high.
  // Only with a resting heart rate from at least 5 nights (the median), and a max heart rate.
  var ASLEEP = 1.2;
  function vo2Estimate(hrMax, restList) {
    var rs = (restList || []).filter(function (x) { return x >= 30 && x <= 120; }).sort(function (a, b) { return a - b; });
    if (!(hrMax >= 120 && hrMax <= 230) || rs.length < 5) return null;
    var rest = rs[rs.length >> 1];
    return Math.round(15.3 * hrMax / (rest * ASLEEP) * 10) / 10;
  }
  // How much lower a maximal test at this altitude reads than at sea level: about 6% per 1,000 m above 300 m
  // (Wehrlin and Hallén, 2006). As a share, 0 to 0.3.
  function vo2Drop(ft) { var k = km(ft); return k > 0.3 ? Math.min(0.3, Math.round(0.063 * (k - 0.3) * 1000) / 1000) : 0; }

  var api = { spo2Range: spo2Range, spo2Read: spo2Read, vo2Estimate: vo2Estimate, vo2Drop: vo2Drop };
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.LumenAltitude = api;
})(this);
