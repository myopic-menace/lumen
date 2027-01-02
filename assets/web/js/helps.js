/* Lumen "what helps" (docs/WHAT-HELPS.md): for a part of a score that lost points, one thing worth doing about it.
   What the person's own nights show comes first, then research, and every idea says which of the two it is.
   An idea whose own test did nothing, or that is already being done, is left out. Nothing here suggests a supplement, or
   starting, stopping or changing a medicine. Plain JS, no DOM: it returns words, and any page may draw them.
   Minutes count from midnight and past midnight past 1440, as in bedtime.js. */
(function (root) {
  'use strict';
  function median(a) { var s = a.slice().sort(function (x, y) { return x - y; }), h = s.length >> 1; return s.length ? (s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2) : null; }
  function mean(a) { return a.length ? a.reduce(function (t, v) { return t + v; }, 0) / a.length : null; }
  function num(v) { return typeof v === 'number' && isFinite(v); }
  function clock(m) { m = ((Math.round(m) % 1440) + 1440) % 1440; var h = Math.floor(m / 60), n = m % 60; return (h % 12 || 12) + ':' + (n < 10 ? '0' : '') + n + (h < 12 ? ' AM' : ' PM'); }
  function down(m, q) { return Math.floor(m / q) * q; }

  var MEAL = ['Grimaldi, 2026', 'https://pubmed.ncbi.nlm.nih.gov/41674465/'], DRINK = ['Pietilä, 2018', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC5878366/'], LATE = ['Leota, 2025', 'https://doi.org/10.1038/s41467-025-58271-x'],
    BED = ['Faust, 2020', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC7090013/'], COOL = ['BMC Medicine, 2025', 'https://doi.org/10.1186/s12916-025-04513-0'], CAF = ['Gardiner, 2023', 'https://pubmed.ncbi.nlm.nih.gov/36870101/'],
    CBT = ['AASM guideline, 2021', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC7853203/'], TRAIN = ['Reimers, 2018', 'https://pubmed.ncbi.nlm.nih.gov/30513777/'], PHONE = ['He, 2020', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC7010281/'], SLOW = ['Laborde, 2019', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC6406675/'];

  /* What each idea is. ic: its symbol in app.js. x is what Lumen knows (see tips). say: the short line. at: when to be reminded, or null.
     on: whether it fits this person at all. known: Lumen saw them do the opposite lately, so it goes ahead of the rest.
     basis and why depend on the part: g lists the parts where it is only a sensible guess. */
  var IDEAS = {
    meal: { ic: 'food', say: function (x) { return x.loose ? 'Last meal 3 hours before bed' : 'Last meal by ' + clock(down(x.bed - 180, 30)); }, at: function (x) { return down(x.bed - 180, 30) - 30; }, todo: function (x) { return 'Finish eating by ' + clock(down(x.bed - 180, 30)); },
      on: function (x) { return !num(x.lastFood) || x.lastFood > x.bed - 165; }, known: function (x) { return num(x.lastFood); },
      why: '39 adults did this for 7 weeks. Their heart rate dropped more at night.', src: MEAL, care: 'Same amount, just earlier. If you take medicine with food or for blood sugar, ask your doctor first.' },
    drink: { ic: 'glass', say: function () { return 'No alcohol tonight'; }, at: function () { return 1020; }, todo: function () { return 'An evening without alcohol'; }, on: function (x) { return x.drinks > 0; }, known: function () { return true; },
      why: 'Light drinking added about 1 beat early in the night, heavy about 9.', src: DRINK },
    late: { ic: 'lift', say: function (x) { return x.loose ? 'Workouts done 4 hours before bed' : 'Workouts done by ' + clock(down(x.bed - 240, 30)); }, at: function () { return null; }, on: function (x) { return x.lateWork > 1; }, known: function () { return true; },
      why: 'Hard workouts within 4 hours of sleep went with a faster heart. Easy ones are fine.', src: LATE },
    steady: { ic: 'moon', say: function (x) { return x.loose ? 'Keep a steady bedtime' : 'Lights out by ' + clock(x.bed); }, at: function (x) { return x.bed - 30; }, on: function (x) { return !x.program; },
      why: 'Going to bed 30 minutes late raised heart rate asleep a little.', src: BED },
    early: { ic: 'moon', say: function (x) { return x.loose ? 'Keep a steady bedtime' : 'Lights out by ' + clock(x.bed); }, at: function (x) { return x.bed - 30; }, on: function (x) { return !x.program; }, why: 'Leaves room for the sleep you need.' },
    breathe: { ic: 'wind', say: function () { return 'Slow breathing before bed'; }, at: function (x) { return x.breathe || x.bed - 30; }, todo: function () { return 'Slow breathing before bed'; }, on: function (x) { return !x.breathes; },
      why: '15 minutes a night raised a signal close to HRV. Less time is a guess.', src: SLOW },
    cool: { ic: 'temp', say: function (x) { return 'Bedroom under ' + (x.us ? '75 °F' : '24 °C'); }, at: function (x) { return x.bed - 60; }, todo: function () { return 'Cool the bedroom'; },
      // The heart finding is from people over 65, and a warm night while unwell is a fever, not the room.
      on: function (x, k) { return !x.unwell && (x.age >= 60 || !/^H/.test(k)); },
      why: 'Cooler rooms went with calmer hearts in people over 65.', src: COOL, guess: true },
    train: { ic: 'run', say: function (x) { return x.aerobic >= 150 ? 'Keep up your cardio' : 'More easy cardio'; }, at: function () { return null; }, on: function (x) { return !x.unwell; },
      why: 'Lowered resting heart rate about 3 beats. It takes weeks, not nights.', src: TRAIN },
    coffee: { ic: 'cup', say: function (x) { return x.loose ? 'Last coffee 9 hours before bed' : 'Last coffee by ' + clock(down(x.bed - 530, 30)); }, at: function (x) { return down(x.bed - 530, 30) - 30; }, on: function (x) { return num(x.lastCaf) && x.lastCaf > x.bed - 530; }, known: function () { return true; },
      why: 'Caffeine took 45 minutes off sleep. A cup matters for about 9 hours.', src: CAF },
    phone: { ic: 'phone', say: function (x) { return x.loose ? 'Phone away before bed' : 'Phone away by ' + clock(x.away || x.bed - 30); }, at: function (x) { return x.away || x.bed - 30; }, todo: function () { return 'Put your phone away'; },
      why: 'Without one for the last half hour, students fell asleep 12 minutes faster.', src: PHONE },
    up: { ic: 'eye', say: function () { return 'Wide awake? Get up'; }, at: function () { return null; },
      why: 'After 20 minutes, do something calm in dim light until you’re sleepy.', src: CBT },
    rest: { ic: 'bed', say: function () { return 'Take it easy today'; }, at: function () { return null; }, why: 'This often passes by itself. Watch for symptoms.', guess: true }
  };
  // Which ideas each part gets, in the order to say them, and where one is only a guess for that part.
  var PARTS = {
    'Heart rate asleep': ['meal', 'late', 'steady', 'breathe', 'cool', 'train', 'rest'], 'HRV last night': ['breathe', 'late', 'steady', 'meal', 'cool', 'rest'], 'HRV over 7 days': ['breathe', 'late', 'steady', 'meal', 'cool', 'rest'],
    'Body temperature': ['rest', 'cool'], 'Breathing rate': ['rest'],
    'Total sleep': ['early', 'coffee', 'phone'], 'Usual time': ['early', 'phone'], 'Efficiency': ['coffee', 'up', 'cool'],
    'Aerobic minutes': [], 'Strength': [], 'Steps': [], 'Hard minutes': []
  };
  ['Heart rate asleep', 'HRV last night', 'HRV over 7 days', 'Body temperature', 'Breathing rate', 'Efficiency'].forEach(function (k) { PARTS[k].splice(1, 0, 'drink'); });
  var GUESS = { 'Heart rate asleep': { breathe: 1 }, 'HRV last night': { meal: 1, steady: 1 }, 'HRV over 7 days': { meal: 1, steady: 1 }, 'Body temperature': { drink: 1 }, 'Breathing rate': { drink: 1 }, 'Efficiency': { drink: 1 } };
  var GUESS_WHY = { 'Body temperature drink': 'Alcohol often makes a night warmer.', 'Breathing rate drink': 'Alcohol can change breathing at night.', 'Efficiency drink': 'Alcohol makes the second half of the night lighter.', 'Efficiency cool': 'A warm room wakes people more.', 'Body temperature cool': 'A warm room warms the skin the ring reads.' };

  /* What to say about one part, best first, or [].
     x: { bed: tonight's lights out, away: when the phone goes away, lastFood and lastCaf: their usual last times, drinks: evenings
          with alcohol in two weeks, lateWork: workouts in two weeks that ended within 4 hours of bed, settle: 'late' | 'early' | null,
          aerobic: minutes in 7 days, breathes: does a session most evenings, program: a sleep program sets the bedtime,
          unwell, age, us, loose: no bedtime is known, so no clock times, own: { idea: { v: 'helps' | 'no' | 'worse', text, say, at and bars when it has its own, basis: 'test' | 'nights' } } }
     Each: { id, ic (its symbol, always the same one), say, tag, sure, why, src, care, at, todo }. tag is the one or two words that say what it rests on:
     Worked for you (their own test), From your nights (a pattern that held up), Studied, or Best guess. */
  function tips(k, x) {
    if (!PARTS[k] || !num(x.bed)) return [];
    var own = x.own || {}, heart = /^H/.test(k) && k !== 'Hard minutes', ids = PARTS[k].concat(Object.keys(own).filter(function (id) { return IDEAS[id] && own[id].v === 'helps' && PARTS[k].indexOf(id) < 0; }));
    return ids.map(function (id, i) {
      var d = IDEAS[id], o = own[id], mine = o && o.v === 'helps', rank = i;
      if (o && (o.v === 'no' || o.v === 'worse') || !mine && d.on && !d.on(x, k) || heart && id === 'rest' && !x.unwell) return null;
      if (heart && id === 'rest') rank -= 300; else if (mine) rank -= o.basis === 'test' ? 200 : 100; else if (d.known && d.known(x)) rank -= 20;
      var guess = d.guess || GUESS[k] && GUESS[k][id];
      return { id: id, ic: mine && o.ic || d.ic, rank: rank, say: mine && o.say || d.say(x), tag: mine ? (o.basis === 'test' ? 'Worked for you' : 'From your nights') : guess ? 'Best guess' : id === 'early' ? '' : 'Studied', sure: !!mine,
        why: heart && id === 'rest' ? 'You may be fighting something off.' : mine ? o.text : GUESS_WHY[k + ' ' + id] || d.why, src: mine || GUESS_WHY[k + ' ' + id] ? null : d.src || null, care: d.care || '', bars: mine && o.bars || '', at: x.loose ? null : mine && num(o.at) ? o.at : d.at(x), todo: mine && o.say ? o.say : d.todo ? d.todo(x) : d.say(x) };
    }).filter(Boolean).sort(function (a, b) { return a.rank - b.rank; });
  }

  /* Where in the night the heart was slowest, over the last nights with a curve. at: shares of the night, 0 to 1.
     Early means it settled soon after bed; late often follows a late meal, drinks or a hard evening workout. */
  function settle(at) { var a = (at || []).filter(num); if (a.length < 4) return null; var m = median(a); return m >= 0.6 ? 'late' : m <= 0.4 ? 'early' : null; }

  /* A reading that needs a person. r: { hr, resp, temp }: the last 7 nights, oldest first, null where there is none; hrUsual and
     respUsual: the average before those nights; age. The limits: Cleveland Clinic calls a sleeping heart rate over 100
     outside the normal range, and 12 to 20 breaths usual (to 28 past 60). The rest is Lumen's own careful judgment. */
  var WARN = ' With chest pain, fainting or trouble breathing, call 911.';
  function doctor(k, r) {
    var l = function (a) { return (a || []).filter(num); }, last = function (a, n) { return (a || []).slice(-n).filter(num); }, over = function (a, v) { return a.filter(function (q) { return q >= v; }).length; };
    if (k === 'Heart rate asleep') {
      var h = l(r.hr), h3 = last(r.hr, 3);
      if (over(h3, 100) >= 2) return { say: 'Call your doctor today', why: 'Your heart averaged over 100 on ' + over(h3, 100) + ' of the last 3 nights. That is above the normal range for sleep.' + WARN };
      if (h.length >= 4 && mean(h) >= 90) return { say: 'Show your doctor this week', why: 'Your heart averaged ' + Math.round(mean(h)) + ' asleep this week. Most adults are between 50 and 75.' + WARN };
      // Back to usual for two nights: whatever it was has passed.
      if (num(r.hrUsual) && h.length >= 4 && over(h, r.hrUsual + 10) >= 4 && over(last(r.hr, 2), r.hrUsual + 10)) return { say: 'Tell your doctor this week', why: 'Your heart ran 10 beats or more above your usual ' + Math.round(r.hrUsual) + ' on ' + over(h, r.hrUsual + 10) + ' nights this week. An illness can do that, but it is worth asking.' + WARN };
    }
    if (k === 'Breathing rate') {
      var b3 = last(r.resp, 3), top = r.age >= 60 ? 29 : 25;
      if (over(b3, top) >= 2 || num(r.respUsual) && b3.length === 3 && over(b3, r.respUsual + 4) === 3) return { say: 'Call your doctor today', why: 'You breathed faster than usual on most of the last 3 nights, ' + Math.round(mean(b3)) + ' a minute.' + WARN };
    }
    if (k === 'Body temperature') {
      var t3 = last(r.temp, 3);
      if (t3.length === 3 && over(t3, 1) === 3) return { say: 'Take your temperature', why: 'Three warm nights in a row can be a fever. If it is 103 °F (39.4 °C) or more, or you feel worse, call your doctor today.' };
    }
    return null;
  }

  /* A logged medicine or supplement known to raise heart rate, by the names on the person's list. It says "can", never
     that it did. From GoodRx's list of heart rate raising drugs, checked December 2026. */
  var RAISES = /\b(semaglutide|ozempic|wegovy|rybelsus|tirzepatide|mounjaro|zepbound|liraglutide|saxenda|victoza|dulaglutide|trulicity|exenatide|glp-?1|adderall|amphetamine|dextroamphetamine|vyvanse|lisdexamfetamine|ritalin|concerta|methylphenidate|modafinil|provigil|armodafinil|nuvigil|phentermine|pseudoephedrine|sudafed|albuterol|ventolin|proair|levalbuterol|xopenex|salmeterol|serevent|formoterol|levothyroxine|synthroid|levoxyl|liothyronine|venlafaxine|effexor|duloxetine|cymbalta|amitriptyline|doxepin|clozapine|quetiapine|seroquel|caffeine|nicotine|pre-?workout|yohimbine|yohimbe|synephrine|ephedrine|guarana)\b/i;
  function raises(names) { var out = []; (names || []).forEach(function (n) { n = String(n || '').trim(); if (n && RAISES.test(n) && !/\bdecaf|caffeine[- ]free/i.test(n) && out.indexOf(n) < 0) out.push(n); }); return out; }

  /* ---------- reminders set from these ideas ----------
     S.helpRem: [{ id, name, at: 'YYYY-MM-DDTHH:MM' }], each for once. S.keepRem: { meal: minute of the day, walk: ... }, kept
     from an experiment that helped, every day until it is switched off (Settings, Reminders and nudges). */
  var KEEP = { meal: 'Finish eating for the night', walk: 'Walk 10 minutes after your last meal' };
  function reminders(S, now, days) {
    var out = [], stamp = function (s) { return new Date(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10), +s.slice(11, 13), +s.slice(14, 16)).getTime(); };
    (Array.isArray(S.helpRem) ? S.helpRem : []).forEach(function (r) { var at = r && stamp(String(r.at)); if (at > now) out.push({ at: at, key: 'n:' + r.id, title: r.name, text: 'Your reminder' }); });
    Object.keys(KEEP).forEach(function (k) {
      var m = (S.keepRem || {})[k]; if (!num(m)) return;
      for (var i = 0, d = new Date(now); i < (days || 28); i++) {
        var at = new Date(d.getFullYear(), d.getMonth(), d.getDate() + i, 0, m).getTime();
        if (at > now) out.push({ at: at, key: 'n:keep-' + k + ':' + at, title: KEEP[k], text: 'Kept from your experiment' });
      }
    });
    return out;
  }

  var api = { reminders: reminders, KEEP: KEEP, tips: tips, doctor: doctor, raises: raises, settle: settle, median: median, PARTS: PARTS, IDEAS: IDEAS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LumenHelps = api;
})(this);
