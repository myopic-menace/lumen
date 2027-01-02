/* Lumen "Why this, why now" (docs/LONGEVITY-ROADMAP.md): the reasons behind Today's one next step, in plain words and from
   the person's own numbers. It decides nothing. longday.js and gymplan.js pick the step; this says what they looked at,
   what it adds and what waits. Where there is no reading it says so. Plain JS, no DOM. */
(function (root) {
  'use strict';
  function clock(m) { m = ((Math.round(m) % 1440) + 1440) % 1440; var h = Math.floor(m / 60), n = m % 60; return (h % 12 || 12) + ':' + (n < 10 ? '0' : '') + n + (h < 12 ? ' AM' : ' PM'); }
  function num(v) { return String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function hm(h) { var m = Math.round(h * 60); return Math.floor(m / 60) + 'h ' + (m % 60 < 10 ? '0' : '') + m % 60 + 'm'; }
  function wd(d) { return new Date(d + 'T12:00:00Z').getUTCDay(); }
  function gap(a, b) { return Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5); }

  /* When this kind of training usually starts on days like this one (Monday to Friday, or the weekend), over the last 42 days.
     strength: the day's first lifting. Anything else: the day's longest cardio of 20 minutes or more, so a short walk at
     noon never stands in for the gym at 5:30. Null under five such days, or when the middle half is over three hours wide. */
  function usual(log, today, k) {
    var we = wd(today) % 6 === 0, first = {}, long = {}, lift = k === 'strength';
    (log || []).forEach(function (e) {
      if (!e || e.del || !/^(cardio|strength|workout)$/.test(e.type) || !/T\d\d:\d\d/.test(e.at || '')) return;
      if ((e.type === 'strength' || e.type === 'workout' && /strength|lift|weights/i.test(e.name || '')) !== lift || !lift && !(e.min >= 20)) return;
      var d = e.at.slice(0, 10), n = gap(d, today); if (!(n >= 1 && n <= 42) || (wd(d) % 6 === 0) !== we) return;
      var m = +e.at.slice(11, 13) * 60 + +e.at.slice(14, 16); if (!(d in first) || (lift ? m < first[d] : e.min > long[d] || e.min === long[d] && m < first[d])) { first[d] = m; long[d] = e.min; }
    });
    var a = Object.keys(first).map(function (d) { return first[d]; }).sort(function (x, y) { return x - y; }), at = function (q) { var i = (a.length - 1) * q, l = Math.floor(i); return a[l] + (a[Math.min(a.length - 1, l + 1)] - a[l]) * (i - l); };
    if (a.length < 5 || at(0.75) - at(0.25) > 180) return null;
    return { from: at(0.25), mid: Math.round(at(0.5) / 5) * 5, to: at(0.75), n: a.length };
  }
  // The line above the step: when it usually happens, as long as that is still ahead or about now.
  function cue(u, now, end) {
    if (!u || u.mid > end) return '';
    return now < u.from - 45 ? 'You usually start around ' + clock(u.mid) : now <= u.to + 30 ? 'About when you usually start' : '';
  }
  function days(n) { return n <= 1 ? 'today is the last day' : n + ' days left, today included'; }
  // The week in one line. w: { done, ask, left: days left with today }.
  function week(w) {
    if (!w || !(w.ask > 0)) return '';
    if (w.done >= w.ask) return Math.round(w.done) + ' minutes this week, past the ' + Math.round(w.ask) + ' you needed';
    return (w.done >= 1 ? Math.round(w.done) + ' of ' + Math.round(w.ask) + ' minutes this week' : 'None of this week’s ' + Math.round(w.ask) + ' minutes yet') + (w.left >= 7 ? ', and the week has just started' : ', ' + days(w.left));
  }

  /* x: { k: easy | hard | strength | steps, gym, day: the pick from longday.js, readiness, slept (hours or null), low, care, mode,
          lifted: day of the last lifting before today, today, sore: ['legs', 'back'], hardYesterday, week, steps: { have, ask },
          early: Readiness is only a first estimate, life: true in a smaller week (ill, away, back), whose reason stands on the step itself, usual, now, end: the last minute that leaves sleep alone, worth, lab }
     Returns [[title, sentence]], the strongest reason first. */
  function reasons(x) {
    var out = [], small = x.day && x.day.kind === 'small', o = x.day || {};
    var got = [x.readiness === null || x.readiness === undefined ? '' : 'Readiness ' + Math.round(x.readiness) + (x.early ? ' (an estimate)' : ''), x.slept ? hm(x.slept) + ' asleep' : ''].filter(Boolean).join(', ');
    out.push(['Your body', x.care ? x.care : x.low ? x.low + ' That is why this is the small version.' : (got ? (got + '. ' + bodySay(x)).trim() : 'No reading from last night, so nothing was made bigger or smaller for it.') +
      (o.kind === 'push' ? ' You picked Push, so it is ' + (o.extra ? o.extra + ' minutes longer than usual.' : 'more than usual.') : small && o.why === 'mvd' ? ' You picked a minimum viable day, so it is short.' : '')]);
    if (x.k === 'strength') {
      var n = x.lifted ? gap(x.lifted, x.today) : null;
      out.push(['Your muscles', (n === null || n > 28 ? 'No lifting in the last four weeks, so it starts light.' : n === 1 ? 'You lifted yesterday.' + (o.pick === 'tight' ? ' A day between is better, but the week has no room for one.' : '') : 'Last lifted ' + n + ' days ago, so they have had time to rebuild.') + (o.pick === 'space' ? ' Lifting needs a day off between, so it goes first while the week still has room for that.' : '')]);
    } else if (o.pick === 'apart') out.push(['Your muscles', 'You lifted yesterday. They rebuild today, and easy minutes don’t get in the way.']);
    else if (x.hardYesterday && x.k === 'easy') out.push(['Your muscles', 'Yesterday was hard, so today is easy.']);
    else if ((x.sore || []).length) out.push(['Your muscles', 'You logged ' + (x.sore.length > 1 ? 'sore legs and back' : x.sore[0] === 'legs' ? 'sore legs' : 'a sore back') + '. Stop if it gets worse.']);
    if (x.k === 'steps' && x.steps) out.push(['Your day', num(x.steps.have) + ' of ' + num(x.steps.ask) + ' steps so far.']);
    else if (x.week && x.week.ask > 0 && !x.life) out.push(['Your week', week(x.week) + '.' + (x.week.done >= x.week.ask ? (x.gym ? ' This one comes from your gym plan, not from the goal, so skipping it costs the week nothing.' : ' More still helps, and skipping it costs the week nothing.') : o.reach ? ' It can still come to about ' + o.reach + '.' : '')]);
    var u = x.usual; if (x.now < x.end) out.push(['The time', (u && u.mid <= x.end && x.now <= u.mid ? 'On ' + (wd(x.today) % 6 === 0 ? 'weekends' : 'workdays') + ' you usually start around ' + clock(u.mid) + '. ' : '') + 'Before ' + clock(x.end) + ' it leaves your sleep alone.']);
    if (x.worth) out.push(['What it adds', x.worth + ' to your Longevity score if you keep it up for 3 months.' + (x.lab ? ' Your ' + (x.lab === true ? 'blood work' : x.lab) + (/ and /.test(x.lab) ? ' lean' : ' leans') + ' this way too.' : '')]);
    return out;
  }
  // Never "nothing says to hold back" beside a Readiness that says otherwise. flag: Readiness's own first note, when it has one.
  function bodySay(x) {
    var r = x.readiness, known = r !== null && r !== undefined;
    if (/take it easier/.test(x.flag) && r >= 70) return x.flag;
    if (known && r < 70 || x.flag) return (x.flag ? x.flag.replace(/\.?$/, '. ') : 'Lower than a good day. ') + (x.k === 'strength' ? 'Not low enough to skip it, so stop each set with a few reps left.' : x.k === 'hard' ? 'Swap it for an easy session if the first round feels heavy.' : 'Easy movement still fits, so keep the pace gentle.');
    if (known && x.early) return 'Lumen doesn’t know your normal yet, so go by how you feel.';
    return !known ? 'Readiness has no reading yet.' : x.life ? '' : 'Nothing in it says to hold back.';
  }
  var api = { usual: usual, cue: cue, week: week, reasons: reasons, clock: clock };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LumenWhyNow = api;
})(this);
