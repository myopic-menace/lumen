/* Lumen quizzes and breathing: the setup quiz, the morning and evening quizzes, the daily floor
   and the breathing patterns. Plain JS, no DOM, so Node tests can run it. The screens are in app.js.
   See docs/SPEC.md, sections 4 to 6. */
(function (root) {
  'use strict';
  var LS = root.LumenStore || (typeof require === 'function' ? require('./store.js') : null);
  var CA = root.LumenCalm || (typeof require === 'function' ? require('./calm.js') : null);
  var LD = root.LumenDay || (typeof require === 'function' ? require('./dayshift.js') : null);

  function SC() { return root.LumenScore || require('./score.js'); }

  var GOALS = [['sleep', 'Sleep better'], ['energy', 'More energy'], ['fitness', 'Get fitter'], ['food', 'Eat better'], ['calm', 'Less stress'], ['focus', 'Better focus']];
  // The daily floor: the few things that count as a win on a hard day.
  var FLOOR = [['meal', 'Log one meal'], ['supps', 'Take supplements'], ['walk', '10-minute walk'], ['gratitude', 'Gratitude'],
    ['breathe', 'A breathing session'], ['checkin', 'Check in']];
  var FACTORS = ['Late caffeine', 'Alcohol', 'Ate late', 'Screens late', 'Stressful day', 'Late workout', 'Nap'];
  // The evening's one-tap question. Each is an ordinary daily tag, so it is compared with sleep and the scores like any other.
  var HELPED = [['Late caffeine', 'Late caffeine'], ['Sat most of the day', 'Long sitting'], ['Walk', 'A walk'], ['Time outside', 'Time outside'], ['Stressful day', 'Stress']];
  var NIGHTS = [['neither', 'No, slept through'], ['falling asleep', 'Falling asleep'], ['staying asleep', 'Staying asleep'], ['both', 'Both']];
  var SORE = [['none', 'No'], ['back', 'Back'], ['legs', 'Legs'], ['arms', 'Arms']];
  var GEARS = { push: 'Push', focus: 'Normal', mvd: 'Minimum viable day' }; // 'focus' is the normal day (its old name)

  // Each phase: what to do, seconds, and the circle's size at the end of it (0.55 small, 1 full).
  var PATTERNS = [
    { k: 'slow', name: 'Slow breathing', sub: 'About 5.5 breaths a minute. Calms and steadies.', phases: [['Breathe in', 5.45, 1], ['Breathe out', 5.45, 0.55]] },
    { k: 'box', name: 'Box breathing', sub: 'In, hold, out, hold, 4 seconds each. Focus under pressure.', phases: [['Breathe in', 4, 1], ['Hold', 4, 1], ['Breathe out', 4, 0.55], ['Hold', 4, 0.55]] },
    { k: '4-7-8', name: '4-7-8', sub: 'In 4, hold 7, out 8. Winding down for sleep.', phases: [['Breathe in', 4, 1], ['Hold', 7, 1], ['Breathe out', 8, 0.55]] },
    { k: 'sigh', name: 'Sighing', sub: 'Two breaths in through the nose, one long breath out. A fast reset.', phases: [['Breathe in', 2, 0.85], ['A little more', 1, 1], ['Long breath out', 6, 0.55]] }
  ];
  function pattern(k) { for (var i = 0; i < PATTERNS.length; i++) if (PATTERNS[i].k === k) return PATTERNS[i]; return PATTERNS[0]; }
  function cycle(p) { return p.phases.reduce(function (a, x) { return a + x[1]; }, 0); }
  /* Where a session is t seconds in: the phase, whole seconds left in it, and the circle's size,
     so the screen and the tests agree. */
  function phaseAt(k, t) {
    var p = pattern(k), c = cycle(p), x = ((t % c) + c) % c, from = p.phases[p.phases.length - 1][2];
    for (var i = 0; i < p.phases.length; i++) {
      var ph = p.phases[i];
      if (x < ph[1] || i === p.phases.length - 1) {
        var f = Math.min(1, x / ph[1]);
        return { i: i, label: ph[0], left: Math.max(1, Math.ceil(ph[1] - x)), len: ph[1], from: from, to: ph[2], size: from + (ph[2] - from) * f, cycles: Math.floor(t / c) };
      }
      x -= ph[1]; from = ph[2];
    }
  }

  function profile(S) { if (!S.profile || typeof S.profile !== 'object') S.profile = {}; return S.profile; }
  function done(S) { if (!S.quizDone || typeof S.quizDone !== 'object') S.quizDone = {}; return S.quizDone; }
  function setupDone(S) { return !!profile(S).setupAt; }
  function hm(s, dflt) { var m = /^(\d\d):(\d\d)$/.exec(s || ''); return m ? +m[1] * 60 + +m[2] : dflt; }

  /* Which quiz is due now, if any: setup first, then morning (from an hour before wake-up until noon),
     then evening (from two hours before bedtime, and not before 6 PM). day: Lumen's day (starts 3 AM). */
  function due(S, day, now) {
    if (!setupDone(S)) return S.dismissedQuiz?.setup===day?null:'setup';
    var P = profile(S), D = done(S), d = new Date(now || Date.now()), m = d.getHours() * 60 + d.getMinutes();
    var wake = hm(P.wake, 420), bed = hm(P.bed, 1350);
    if (S.dismissedQuiz?.morning!==day && D.morning !== day && m >= Math.max(180, wake - 60) && m < 720) return 'morning';
    var eve = Math.max(1080, (bed < 360 ? bed + 1440 : bed) - 120);
    if (S.dismissedQuiz?.evening!==day && D.evening !== day && (m >= eve || m < 180)) return 'evening';
    return null;
  }

  function saveSetup(S, a, now) {
    var P = profile(S);
    P.goals = (a.goals || []).filter(function (g) { return GOALS.some(function (x) { return x[0] === g; }); });
    P.floor = (a.floor || []).filter(function (g) { return FLOOR.some(function (x) { return x[0] === g; }); });
    if (/^\d\d:\d\d$/.test(a.wake || '')) P.wake = a.wake;
    if (/^\d\d:\d\d$/.test(a.bed || '')) P.bed = a.bed;
    P.remind = { morning: !!a.remindMorning, evening: !!a.remindEvening };
    P.setupAt = new Date(now || Date.now()).toISOString();
    return P;
  }

  function lines(v) { return (Array.isArray(v) ? v : String(v || '').split('\n')).map(function (x) { return String(x).trim(); }).filter(Boolean); }

  /* Morning: how you slept, feel and energy as a check-in, three good things as gratitude, the gear. */
  function saveMorning(S, a, day, at) {
    var out = [];
    if (a.mood || a.energy || a.slept || a.stress || a.night || a.soreAt?.length || a.tags?.length) {
      var f = {}; if (a.mood) f.score = a.mood;
      if (a.energy) f.energy = a.energy;
      if (a.stress) f.stress=a.stress;
      if (a.tags?.length) f.tags=a.tags;
      if (a.slept) f.sleepFeel = a.slept;
      if (a.night) f.night = a.night;
      if (a.soreAt?.length) f.soreAt = a.soreAt;
      const old=a.editId && LS.find(S,a.editId);
      if (a.editId) {
        if (!old || old.del || old.day!==day || old.type!=='mood' || old.src!=='morning')
          throw new Error('That morning entry changed. Reopen the check-in.');
        out.push(LS.update(S,old.id,{score:null,energy:null,stress:null,sleepFeel:null,night:null,soreAt:null,tags:null,...f}));
      } else out.push(LS.add(S, 'mood', f, { at: at, src: 'morning' }));
    }
    var g = lines(a.good), text = g.map(function (x, i) { return (i + 1) + '. ' + x; }).join('\n');
    if (a.goodId) {
      var note = LS.find(S, a.goodId);
      if (!note || note.del || note.day !== day || note.kind !== 'gratitude') throw new Error('That gratitude entry changed. Reopen the check-in.');
      // Untouched lines leave the entry exactly as it was written, whatever its numbering.
      if (!g.length) LS.remove(S, note.id);
      else if (g.join('\n') !== lines(a.goodWas).join('\n')) out.push(LS.update(S, note.id, { text: text }));
    } else if (g.length) out.push(LS.add(S, 'note', { kind: 'gratitude', text: text }, { at: at, src: 'morning' }));
    if (a.gear && GEARS[a.gear]) setGear(S, day, a.gear);
    done(S).morning = day;
    return out;
  }

  /* The gratitude entry that belongs to a day's morning check-in. Before 0.101.1 it carried no source, so one
     saved at the same minute as the morning answers counts too. A gratitude note added from Log never does. */
  function morningNote(S, day, mood) {
    return LS.forDay(S, day).filter(function (e) { return e.type === 'note' && e.kind === 'gratitude' && (e.src === 'morning' || (mood && e.at === mood.at)); })[0] || null;
  }
  // The entry's text as three lines for the form. Anything past the third stays with it, so an edit never drops text.
  function goodLines(text) {
    var g = lines(text).map(function (x) { return x.replace(/^\d+\.\s*/, ''); }).filter(Boolean);
    return g.length > 3 ? g.slice(0, 2).concat(g.slice(2).join('; ')) : g;
  }

  /* One good thing from an earlier morning to show again. The same one all day, a different one tomorrow, and nothing
     from the last two days while there is anything older. */
  function pastGood(S, day) {
    var all = [];
    LS.ofType(S, 'note').forEach(function (e) {
      if (e.kind === 'gratitude' && e.day < day) lines(e.text).forEach(function (x) { x = x.replace(/^\d+\.\s*/, ''); if (x) all.push({ day: e.day, text: x.length > 120 ? x.slice(0, 119) + '…' : x }); });
    });
    var gap = function (x) { return Math.round((Date.parse(day) - Date.parse(x.day)) / 864e5); };
    var old = all.filter(function (x) { return gap(x) > 2; }), from = old.length ? old : all;
    from.sort(function (a, b) { return a.day < b.day ? -1 : a.day > b.day ? 1 : 0; });
    // Seven on each day, one where the list is a multiple of seven: that would be the same one every day.
    return from.length ? from[Math.round(Date.parse(day) / 864e5) * (from.length % 7 ? 7 : 1) % from.length] : null;
  }
  /* What helped or hurt today. helped() gives each of them 'yes', 'no' or null: what was tapped, then what is saved,
     then what Lumen can see for itself (caffeine at 2 PM or later, a logged walk, sunlight or a workout outside), then a tag's own assumed answer. */
  function helped(S, answers, day) {
    var log = LS.forDay(S, day), rules = LS.tagRules(S, day), out = {};
    HELPED.forEach(function (h) {
      var k = h[0], v = (answers || {})[k];
      if (v === undefined) v = (LS.dayTag(S, day, low(k)) || {}).status;
      if (v !== 'yes' && v !== 'no') {
        v = k === 'Late caffeine' && log.some(function (e) { return e.type === 'caffeine' && (e.at.slice(0, 10) > day || e.at.slice(11, 13) >= '14'); }) ||
          k === 'Walk' && log.some(function (e) { return e.type === 'cardio' && /\bwalk/i.test(e.activity); }) ||
          k === 'Time outside' && log.some(CA.isOutside) ? 'yes' : null;
        if (!v && rules.has(low(k))) v = rules.get(low(k)).mode === 'recurring' ? 'yes' : 'no';
      }
      out[k] = v;
    });
    return out;
  }
  /* One tap. Answering makes the others "no", so days with and without can be compared. Taking back the only pick
     takes the whole answer back. id: a tag name, or 'none'. */
  function setHelped(S, answers, id, day) {
    var was = helped(S, answers, day), keys = HELPED.map(function (h) { return h[0]; }), rules = LS.tagRules(S, day), off = was[id] === 'yes';
    if (id === 'none') {
      var undo = keys.every(function (k) { return was[k] === 'no'; });
      keys.forEach(function (k) { answers[k] = undo ? 'clear' : 'no'; });
      return answers;
    }
    if (keys.indexOf(id) < 0) return answers;
    answers[id] = off ? 'no' : 'yes';
    var now = helped(S, answers, day);
    if (off && !keys.some(function (k) { return now[k] === 'yes'; })) {
      delete answers[id];
      var seen = helped(S, Object.assign({}, answers, { [id]: 'clear' }), day)[id] === 'yes'; // logged, so "no" has to be said
      if (!seen) { keys.forEach(function (k) { answers[k] = 'clear'; }); return answers; }
      answers[id] = 'no';
    }
    keys.forEach(function (k) { if (k !== id && now[k] !== null && !rules.has(low(k))) answers[k] = now[k]; else if (now[k] === null) answers[k] = 'no'; });
    return answers;
  }

  // Pinning controls display order only. Never infer attendance from a favorite.
  function names(list) {
    const seen=new Set(), out=[];
    for (const raw of Array.isArray(list)?list:[list]) {
      for (const part of String(raw || '').split(/[,\n]/)) {
        const name=part.trim().replace(/\s+/g,' ').slice(0,40);
        if (name && !seen.has(low(name))) { seen.add(low(name)); out.push(name); }
      }
    }
    return out;
  }
  function saveEvening(S, a, day, at) {
    const start=S.log.length;
    const people=names(a.people);
    if (people.length>20) throw new Error('Choose up to 20 people for one evening.');
    const minutes=a.socialMin==null || a.socialMin==='' ? null : Number(a.socialMin);
    if (minutes!==null && (!Number.isInteger(minutes) || minutes<0 || minutes>1440))
      throw new Error('Enter whole minutes from 0 to 1440.');
    if (minutes===0 && people.length) throw new Error('Clear the names or change the time from zero.');
    if (a.pinnedPeople) profile(S).pinnedPeople=names(a.pinnedPeople);
    var tags = (a.tags || []).map(LS.tagName).filter(function (t) { return FACTORS.indexOf(t) >= 0; });
    var text = String(a.line || '').trim(), out = [];
    const prior=LS.forDay(S,day).find(e=>e.type==='note' && e.kind==='evening' && e.src==='review');
    if (text || people.length || tags.length || minutes!==null) {
      var f = { kind: 'evening', text: text || 'Evening check-in' };
      if (people.length) f.people = people;
      if (minutes!==null) f.socialMin=minutes;
      if (tags.length) f.tags = tags;
      if (prior) out.push(LS.update(S,prior.id,{...f,people:people.length?people:null,socialMin:minutes}));
      else out.push(LS.add(S,'note',f,{at,src:'review'}));
    } else if (prior && a.editNote) LS.remove(S,prior.id);
    // An evening answer is distinct from waking and daytime observations.
    // Merely opening the panel does not create a check-in.
    if (a.feeling?.changed) {
      const x=a.feeling;
      const old=LS.forDay(S,day).find(e=>e.type==='mood' && e.src==='evening');
      if (x.mood || x.stress || x.energy || x.tags?.length) {
        const fields={score:x.mood,stress:x.stress,energy:x.energy,tags:x.tags?.length?x.tags:null};
        out.push(old?LS.update(S,old.id,fields):LS.add(S,'mood',fields,{at,src:'evening'}));
      } else if (old) LS.remove(S,old.id);
    }
    if (a.load !== undefined) {
      const prev=LS.forDay(S,day).find(e=>e.src==='review' && e.type==='metric' && e.name==='Day demand');
      if (a.load===null) {
        if (prev) LS.remove(S,prev.id);
      } else if (Number.isInteger(a.load) && a.load>=1 && a.load<=5) {
        const fields={name:'Day demand',value:a.load,unit:'/5'};
        out.push(prev ? LS.update(S,prev.id,fields) : LS.add(S,'metric',fields,{at,src:'review'}));
      }
    }
    if (people.length) {
      const P=profile(S);
      P.people=names(people.concat(P.people||[])).slice(0,30);
    }
    for (const [name,status] of Object.entries(a.answers||{})) LS.setDayTag(S,name,status,day,at);
    if (typeof a.complete==='boolean' && LS.summary(S,day).foods) (S.foodComplete ||= {})[day]=a.complete;
    // The single reminder marker always belongs to the live day. Preserve older
    // completions too, including reviews where every optional field was skipped.
    if (a.historical) for (const e of S.log.slice(start)) e.backfilled=true;
    const last=done(S).evening;
    S.eveningReviews={...S.eveningReviews,[day]:true};
    if (last) S.eveningReviews[last]=true;
    if (!a.historical) done(S).evening = day;
    return out;
  }
  function low(s) { return String(s).toLowerCase(); }

  function setGear(S, day, g) {
    var history = S.gearHistory || (S.gearHistory = {});
    if (S.gear && S.gear.day) history[S.gear.day] = S.gear.mode;
    history[day] = g;
    S.gear = { day: day, mode: g };
  }
  function gear(S, day) { return S.gear && S.gear.day === day ? S.gear.mode : (S.gearHistory || {})[day] || null; }

  /* The daily floor for a day: each item, and whether the log shows it done. */
  function floor(S, day) {
    var es = LS.forDay(S, day), has = function (fn) { return es.some(fn); };
    var chk = {
      meal: has(function (e) { return e.type === 'food'; }),
      supps: has(function (e) { return e.type === 'supplement' && !e.skipped; }),
      walk: has(function (e) { return (e.type === 'cardio' || e.type === 'workout') && (e.min || 0) >= 10; }) || ((S.days[day] || {}).steps || 0) >= 3000,
      gratitude: has(function (e) { return e.type === 'note' && e.kind === 'gratitude'; }),
      breathe: has(function (e) { return e.type === 'breath'; }),
      checkin: has(function (e) { return e.type === 'mood'; })
    };
    return (profile(S).floor || []).map(function (k) {
      var f = FLOOR.filter(function (x) { return x[0] === k; })[0];
      return f ? { k: k, label: f[1], done: !!chk[k] } : null;
    }).filter(Boolean);
  }

  /* Reminders to start the morning and evening quizzes, for the phone to schedule. */
  /* The wind-down nudge, from the person's own nights. Usual sleep and wake times are the medians of
     the last 14 nights with ring data (5 at least), else the times from setup. Sleep need is the
     sleep goal when one is set, else the median of the longer half of the last 30 nights (what they get on a
     good night), between 7 and 9 hours. Bed target: early enough for that need before the usual wake-up, but
     never more than an hour earlier than usual, so it moves bedtime gently. The nudge comes at the
     evening plan's breathing time (S.bedPlan, evening.js), or 45 minutes before bed without one; W.own is
     the lead the person chose instead. Minutes count from midnight; past midnight counts as late. */
  function clockMin(iso) { var m = /T(\d\d):(\d\d)/.exec(iso || ''); return m ? +m[1] * 60 + +m[2] : null; }
  function med(a) { var s = a.slice().sort(function (x, y) { return x - y; }), h = s.length >> 1; return s.length ? (s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2) : null; }
  /* When the coming morning starts. A workday after a weekend in bed is still a workday, so the wake time comes from
     mornings of the same kind: the last 7 of them when they agree within 45 minutes (new hours at work), else the last
     28 nights when 3 are of that kind, else every recent night. Four sick days in there don't move the middle. */
  function wakeFor(D, keys, today, all) {
    if (!today) return all;
    var next = new Date(today + 'T12:00:00Z'), off = function (t) { var w = t.getUTCDay(); return w === 0 || w === 6; };
    next.setUTCDate(next.getUTCDate() + 1);
    var kind = off(next), like = function (n) { return keys.slice(-n).filter(function (d) { return D[d].bedStart && D[d].bedEnd && off(new Date(d + 'T12:00:00Z')) === kind; }).map(function (d) { return clockMin(D[d].bedEnd); }); };
    var l = like(28), n = l.slice(-7);
    if (n.length === 7 && Math.max.apply(null, n) - Math.min.apply(null, n) <= 45) return med(n);
    return l.length >= 3 ? med(l) : all;
  }
  // The sleep goal the rest of the app shows, in seconds: this week's step on the roadmap, else the one the person set. 0 when none is set.
  function sleepGoal(S, today) {
    var r = S.roadmap, h = r && r.on && r.daily && r.daily.sleep > 0 && (!today || !r.start || r.start <= today) ? r.daily.sleep : 0;
    return h ? h * 3600 : (profile(S).wind || {}).need || (S.goals && S.goals.sleep > 0 ? S.goals.sleep * 3600 : 0);
  }
  function windDown(S, today, raw) {
    var P = profile(S), D = S.days || {}, W = P.wind || {};
    var keys = Object.keys(D).filter(function (d) { return /^\d{4}-\d\d-\d\d$/.test(d) && (!today || d <= today); }).sort(), ruled = SC().rhythm(D, keys);
    if (ruled !== keys) keys = ruled; // one rhythm at a time after a week of nights at work
    var recent = keys.slice(-14).filter(function (d) { return D[d].bedStart && D[d].bedEnd; });
    var onsets = recent.map(function (d) { var m = clockMin(D[d].bedStart); return m < 720 ? m + 1440 : m; });
    var wakes = recent.map(function (d) { return clockMin(D[d].bedEnd); });
    var fromRing = recent.length >= 5;
    var bed = fromRing ? Math.round(med(onsets)) : (function (b) { return b < 720 ? b + 1440 : b; })(hm(P.bed, 1350));
    var wake = fromRing ? Math.round(wakeFor(D, keys, today, med(wakes))) : hm(P.wake, 420);
    // A wake anchor from the sleep coach wins: bedtime is planned back from it.
    if (S.wakeAnchor > 0) wake = S.wakeAnchor;
    // Sleep need and efficiency from nights read the same way as the newest: see sleepHow in score.js.
    var alike = SC().alike(D, keys.slice(-30));
    // Long nights while ill are not the need (0.167). sick is set by app.js, which knows the days logged as ill.
    var totals = alike.filter(function (d) { return !(api.sick && api.sick(d)); }).map(function (d) { return D[d].sleepEstimated ? 0 : D[d].total; }).filter(function (v) { return v > 3 * 3600; }).sort(function (a, b) { return a - b; });
    var effs = alike.map(function (d) { return D[d].efficiency; }).filter(function (v) { return v >= 50 && v <= 100; });
    var goal = sleepGoal(S, today), need = goal ? goal : totals.length >= 5 ? med(totals.slice(totals.length >> 1)) : 8 * 3600;
    need = Math.max(7 * 3600, Math.min(9 * 3600, need));
    var eff = effs.length >= 5 ? med(effs) / 100 : 0.9;
    var forNeed = wake + 1440 - Math.round(need / eff / 60); // in bed by this time to sleep `need`
    var target = Math.max(bed - 60, Math.min(bed, forNeed));
    // The ideal bedtime Lumen worked out from the person's best nights (app.js keeps S.bedPlan current) wins when set.
    var bp = S.bedPlan;
    if (!raw && bp && bp.target > 0 && (!today || bp.day <= today)) target = bp.target;
    // During the CBT-I program the sleep window sets bedtime: never earlier than the window allows.
    var C = S.cbti;
    if (!raw && C && C.start && C.win > 0 && !C.done && !C.stopped) target = wake + 1440 - C.win;
    var own = [30, 45, 60, 90].indexOf(W.own) >= 0 ? W.own : 0, lead = own || (!raw && bp && bp.breathe > 0 && bp.target === target ? target - bp.breathe : 45);
    var cbt = !raw && !!(C && C.start && C.win > 0 && !C.done && !C.stopped);
    // The earlier of the usual workday and weekend wake times, so the window doesn't move later for one free morning.
    var early = wake;
    if (fromRing && !(S.wakeAnchor > 0)) [1, 0].forEach(function (off) {
      var l = keys.slice(-28).filter(function (d) { var w = new Date(d + 'T12:00:00Z').getUTCDay(); return D[d].bedStart && D[d].bedEnd && (w === 0 || w === 6) === !!off; }).map(function (d) { return clockMin(D[d].bedEnd); });
      if (l.length >= 3) early = Math.min(early, Math.round(med(l)));
    });
    return { goal: goal, early: early, on: W.on !== false && (fromRing || setupDone(S)), forNeed: forNeed, cbt: cbt, fromRing: fromRing, nights: recent.length, bed: bed, wake: wake, need: Math.round(need), eff: eff,
      windowSec: (wake + 1440 - target) * 60, expected: Math.round((wake + 1440 - target) * 60 * eff), target: target, at: target - lead, lead: lead, own: own, short: forNeed < bed };
  }
  // The nudge's words. When the best-scoring bedtime leaves too little for the sleep goal, it says so and says what would do.
  function windText(w) {
    var h = 'Bed by ' + clock12(w.target) + ' for about ' + hmLen(w.expected) + ' of sleep', under = Math.round((w.need - w.expected) / 60), meet = Math.floor(w.forNeed / 5) * 5;
    if (w.cbt || under < 15 || meet >= w.target) return h + '.';
    return h + ', ' + (under < 60 ? under + ' min' : hmLen(under * 60)) + ' short of your ' + (w.goal ? 'goal' : 'need') + '.' + (meet > w.at ? ' ' + clock12(meet) + ' would meet it.' : ''); // never a time the nudge itself is past
  }
  function clock12(m) { m = ((Math.round(m) % 1440) + 1440) % 1440; var h = Math.floor(m / 60), mm = m % 60; return (h % 12 || 12) + ':' + (mm < 10 ? '0' : '') + mm + ' ' + (h >= 12 ? 'PM' : 'AM'); }
  function hmLen(sec) { var m = Math.round(sec / 60); return Math.floor(m / 60) + 'h ' + (m % 60 < 10 ? '0' : '') + m % 60 + 'm'; }

  // When the two check-ins remind: half an hour after waking, and an hour before bed but never before 6 PM.
  function checkTimes(S) { var P = profile(S), bed = hm(P.bed, 1350); return { morning: hm(P.wake, 420) + 30, evening: Math.max(1080, bed + (bed < 360 ? 1440 : 0) - 60) }; }
  function reminders(S, now, days, dayStart) {
    var P = profile(S), out = [], R = P.remind || {};
    now = now || Date.now();
    var w = windDown(S), W = P.wind || {}, bp = S.bedPlan, winds = {};
    // The evening's other times, each off until it is turned on. Warm and gray stay quiet once the phone does them itself.
    if (bp && bp.away > 0) [['warm', bp.auto ? 0 : bp.warm, 'Warm and dim your screen'], ['grey', bp.auto ? 0 : bp.grey, 'Turn on grayscale'], ['away', bp.away, 'Put your phone away']].forEach(function (x) {
      if (!W[x[0]] || !x[1]) return;
      for (var j = -1; j < (days || 7); j++) {
        var e = new Date(now); e.setHours(0, 0, 0, 0); e.setDate(e.getDate() + j);
        var k = e.getFullYear() + '-' + (e.getMonth() < 9 ? '0' : '') + (e.getMonth() + 1) + '-' + (e.getDate() < 10 ? '0' : '') + e.getDate(); e.setHours(0, x[1], 0, 0);
        if (e.getTime() > now) out.push({ at: e.getTime(), key: 'e' + x[0] + ':' + k, act: 'tonight', title: x[2], text: x[0] === 'away' ? 'Lights out at ' + clock12(bp.bed) + '.' : 'Phone away at ' + clock12(bp.away) + '.' });
      }
    });
    if (w.on) {
      var wb = new Date(now); wb.setHours(0, 0, 0, 0);
      for (var j = -1; j < (days || 7); j++) { // from yesterday: its nudge can fall after midnight
        var wd = new Date(wb.getTime()); wd.setDate(wd.getDate() + j);
        var wk = wd.getFullYear() + '-' + (wd.getMonth() < 9 ? '0' : '') + (wd.getMonth() + 1) + '-' + (wd.getDate() < 10 ? '0' : '') + wd.getDate();
        // Each evening has its own morning: a weekend's wake time says nothing about a workday's.
        var wx = (j < 0 ? 'y' : '') + (wd.getDay() === 5 || wd.getDay() === 6 ? 'off' : 'work'); w = winds[wx] || (winds[wx] = windDown(S, wk));
        wd.setHours(0, w.at, 0, 0); // the evening's date, even when the nudge falls after midnight
        if (wd.getTime() > now) out.push({ at: wd.getTime(), key: 'w:' + wk, act: 'breathe', title: 'Time to wind down',
          text: windText(w) });
      }
    }
    if (!setupDone(S) || (!R.morning && !R.evening)) return out;
    var base = new Date(now), T = checkTimes(S); base.setHours(0, 0, 0, 0);
    for (var i = -1; i < (days || 7); i++) {
      var d = new Date(base.getTime()); d.setDate(d.getDate() + i);
      var key = d.getFullYear() + '-' + (d.getMonth() < 9 ? '0' : '') + (d.getMonth() + 1) + '-' + (d.getDate() < 10 ? '0' : '') + d.getDate();
      if (S.dismissedQuiz?.morning!==key && R.morning && done(S).morning !== key) {
        var mm = LD.move(S, key, T.morning), at = new Date(d.getTime()); at.setHours(0, mm, 0, 0);
        if (at.getTime() > now) out.push({ at: at.getTime(), key: 'q:m:' + key, act:'morning', title: 'Morning check-in', text: 'How do you feel this morning?' });
      }
      if (S.dismissedQuiz?.evening!==key && R.evening && done(S).evening !== key) {
        var em = T.evening, at2 = new Date(d.getTime()); at2.setHours(0, em, 0, 0);
        if (at2.getTime() > now) out.push({ at: at2.getTime(), key: 'q:e:' + key, act:'evening', title: 'Evening review', text: 'Check your log and wrap up your day' });
      }
    }
    return out;
  }

  var api = { names, GOALS: GOALS, FLOOR: FLOOR, FACTORS: FACTORS, HELPED, NIGHTS, SORE, helped, setHelped, GEARS: GEARS, PATTERNS: PATTERNS, pattern: pattern, cycle: cycle, phaseAt: phaseAt,
    profile: profile, setupDone: setupDone, due: due, saveSetup: saveSetup, saveMorning: saveMorning, morningNote: morningNote, goodLines: goodLines, pastGood: pastGood, saveEvening: saveEvening,
    setGear: setGear, gear: gear, floor: floor, checkTimes: checkTimes, reminders: reminders, windDown: windDown, windText: windText, clock12: clock12, hmLen: hmLen };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LumenQuiz = api;
})(this);
