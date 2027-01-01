/* Lumen muscle: how hard an exercise works the muscles, whatever it was. Building muscle doesn't only happen in a gym:
   shoveling snow, carrying loads, climbing and push-ups at home do it too. Lifting keeps its sets; everything else has
   minutes and one of three levels.
   level(entry): 0 no, 1 some, 2 hard (the big muscles against a real load). The entry's own `muscle` when the person
   set it, otherwise what its name usually means. The guess is never saved, so it can get better later without
   looking like something the person chose.
   Longevity and Movement read it (longevity.js train). Plain JS, no DOM. */
(function (root) {
  'use strict';
  var WORDS = ['No', 'Some', 'Hard'];
  var NONE = /\bstretch|\bmobility\b|\bbreath|\bmeditat|\bsauna\b|\bmassage\b|\bfoam roll/i,
    HARD = /\bstrength\b|\bweights?\b|\b(?:weight ?|power ?)?lift(?:ed|ing)\b|\bresistance\b|\bbands?\b|\bcrossfit\b|\bcalisthenic|\bbody ?weight\b|\bkettlebells?\b|\bcircuits?\b|\bcore\b|\babs?\b|\bclimb|\bboulder|\bruck|\bshovel|\bdigging\b|\b(?:chopp?|split)(?:ing|ped)? (?:fire)?wood\b|\bmoving (?:furniture|boxes|house)\b|\bheavy\b|\bhaul|\bcarry|\bconstruction\b|\bmanual (?:work|labor)\b|\bwrestl|\bjudo\b|\bjiu[ -]?jitsu\b|\bbjj\b|\bgymnastics\b|\bpush[ -]?ups?\b|\bpull[ -]?ups?\b|\bchin[ -]?ups?\b|\bsit[ -]?ups?\b|\bsquats?\b|\blunges?\b|\bplanks?\b|\bdips\b|\bburpees?\b|\bwall sits?\b|\bdead ?hangs?\b/i,
    SOME = /\byoga\b|\bpilates\b|\bbarre\b|\byard ?work\b|\bgarden|\brak(?:e|ing)\b|\bmow|\brow(?:ing|er)?\b|\bswim|\bhik|\bstair|\bhiit\b|\bbox(?:ing)?\b|\bmartial arts\b|\bski(?:ing)?\b|\bsnowboard|\bworkout\b|\bphysical therapy\b|\bhouse ?work\b|\btai chi\b/i;
  function level(e) {
    if (!e) return 0;
    if (e.muscle === 0 || e.muscle === 1 || e.muscle === 2) return e.muscle;
    if (e.type === 'strength') return 2;
    if (e.type !== 'cardio' && e.type !== 'workout') return 0;
    var n = String(e.activity || e.name || '');
    // "Stairs" climb nothing heavy: the machine is some, a rock wall is hard.
    return NONE.test(n) ? 0 : /\bstair/i.test(n) ? 1 : HARD.test(n) ? 2 : SOME.test(n) ? 1 : 0;
  }
  var api = { level: level, WORDS: WORDS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LumenMuscle = api;
})(this);
