/* Lumen safety: the few moments where the right next step is a person, not an app. Plain JS, no DOM, so Node tests
   can run it. From the guardrails in the research notes (docs: "Lumen optimal health features").

   selfHarm(text): does something the person wrote speak of ending their life or hurting themselves on purpose?
     When it does, the app shows crisis support at once, ahead of everything else. It errs toward showing it: a
     support screen nobody needed costs a tap, and the other mistake is not one to make. The few phrases that
     mean something else in a training log ("suicide sprints", "hurt myself deadlifting") are left alone.

   statinName(items): the statin on the person's list, by its generic or brand name, or null.
   muscleWatch(log, today): muscle pain or weakness and dark urine logged over the last 7 days.
   statinPrompt(items, log, today): when both are true, the words for a "tell your clinician" prompt. Lumen never
     says what causes a symptom and never suggests starting, stopping or changing a medicine. */
(function (root) {
  'use strict';

  /* ---------- crisis first ---------- */
  function lower(t) { return String(t == null ? '' : t).toLowerCase().replace(/[\u2018\u2019\u02bc`]/g, '\''); }
  function norm(t) { return ' ' + t.replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim() + ' '; }
  function rx(list) { return list.map(function (x) { return new RegExp(x, 'g'); }); }
  var SELF = '(?:myself|my self)';
  /* Said plainly, these mean it wherever they are written. An injury ("I hurt myself deadlifting", "think I hurt
     myself") is not in here: hurting or cutting oneself only counts with wanting, thinking of it, or "on purpose".
     "Killing myself at work" and "cut myself some slack" are the everyday sayings, and are left out by name. */
  var CORE = rx([
    ' (?:kill|killed|unalive|unaliving|hang|hanging|drown|drowning) ' + SELF + ' ',
    ' killing ' + SELF + ' (?!at work|at the gym|in the gym|in the weight room|on the bike|on the treadmill|trying|to get|to make|to finish|to hit|to keep up|over this|over that|for this|for that|for nothing)',
    ' harm(?:ing|ed)? ' + SELF + ' ',
    ' shoot(?:ing)? ' + SELF + ' (?!in the foot)',
    ' (?:to|just|gonna|could|should|might|wanna|and) off ' + SELF + ' ',
    ' (?:want|wants|wanted|wanting|tempted|urge|urges|ready|plan|planning|planned) to (?:hurt|cut) ' + SELF + ' (?!some slack|a break|loose )',
    ' (?:thinking|thought|thoughts|think|urge|urges|feel like|felt like|feeling like|keep|kept|considering|imagining) (?:of |about |on )?(?:hurting|cutting) ' + SELF + ' ',
    ' (?:hurt|hurting|cut|cutting|burn|burning|burned) ' + SELF + ' on purpose ',
    ' (?:end|ending|ended|take|taking|took) (?:my|my own) life (?!back |insurance |in a |into |in my own |seriously |one day at |to the next )',
    ' suicidal ',
    ' (?:commit|committing|committed|attempt|attempting|attempted|consider|considering|considered|contemplate|contemplating|plan|planning) suicide ',
    ' (?:thoughts|thought|thinking|think|dream|dreams|dreaming|fantasize|fantasizing) (?:of|about) (?:suicide|ending it|ending things) ',
    ' better off (?:dead|without me) ',
    ' self ?harm(?:ing|ed)? ',
    ' (?:end|ending) (?:it all|it for good|things for good|everything for good) ',
    ' not worth living ',
    ' (?:life|living) (?:isn\'t|isnt|is not|doesn\'t feel|does not feel|no longer feels) worth ',
    ' (?:no|zero) (?:reason|point) (?:to|in) (?:live|living|go on living|be alive|being alive|keep living|stay alive|staying alive) ',
    ' (?:want|wanted|wanting|plan|planning|planned|tempted|ready) to (?:overdose|od) ',
    ' take all (?:of )?(?:my|the|these|those) (?:pills|meds|tablets) '
  ]);
  /* Said about a hard workout these are a figure of speech ("leg day made me want to die"), and the bare word is also a
     drill, a grip and a plate of wings. So they count in a journal, a check-in or an old habit note, and not in a workout or
     food entry. Only the person's own wish counts ("hope my plants don't die" is about the plants), and "die of
     embarrassment" is never one. */
  var MID = '(?:(?:i|to|just|that|could|would|can|i\'d|i\'ll|will|really|only|so|simply|sometimes|often) ){0,4}';
  var SOFT = rx([
    ' suicide (?!(?:sprint|sprints|run|runs|drill|drills|grip|squeeze|squeezes|push|pushup|pushups|burpee|burpees|plank|planks|set|sets|wing|wings|sauce|hot|burger|chili|salsa|pepper|peppers|soda|drink|squad|door|doors|prevention|awareness) )',
    ' (?:want|wants|wanted|wanting|wish|wished|wishing|ready|rather|hope|hoping) ' + MID + '(?:die|be dead|was dead|were dead|disappear forever) (?!of |from |laughing|than |my hair )',
    ' (?:wish|want|wanted|hope|hoping) (?:i|to) (?:[a-z\']+ ){0,5}never wake up ',
    // "Hope I don't wake up at 3 again" is about the night, so the plain "not wake up" needs its sentence to end there.
    ' (?:wish|want|wanted|hope|hoping) (?:i|to) (?:[a-z\']+ ){0,5}(?:not|don\'t|dont|didn\'t|didnt) wake up (?:tomorrow |in the morning |this morning |today |at all |ever |anymore |$)',
    ' (?:don\'t|dont|do not|didn\'t|didnt) want to (?:live|be alive|exist|wake up|be here anymore|be here any more|go on living|go on) ',
    ' wish (?:i|i\'d|i had) (?:had )?never been born '
  ]);
  /* "No thoughts of suicide", "not suicidal", "I would never kill myself": said to rule it out. It only counts when
     the "no" sits right before the words, with nothing between but the small words such a sentence is made of, so
     "not good, I want to kill myself" and "I can not stop thinking about it" are not ruled out. And not when the
     "no" is itself turned around or only reported: "no reason not to", "can't promise I won't", "told them I'm not". */
  var NEG = '(?:no|not|never|zero|nor|wasn\'t|wasnt|isn\'t|isnt|aren\'t|arent|weren\'t|werent|don\'t|dont|didn\'t|didnt|doesn\'t|doesnt|won\'t|wont|wouldn\'t|wouldnt|haven\'t|havent|hasn\'t|hasnt|hadn\'t|hadnt)';
  var FILL = '(?:any|more|longer|real|actual|serious|the|a|my|of|about|to|or|and|nor|been|being|be|have|had|having|feel|feeling|felt|am|i\'m|thoughts|thought|thinking|think|urge|urges|desire|wish|plan|plans|intention|ideation|suicide|suicidal|self|harm|harming|ever|really|actually|want|wanted|wanting|going|trying|tried)';
  var DENY = new RegExp(' ' + NEG + ' (?:' + FILL + ' ){0,6}$');
  var UNDENY = / (?:no reason|why|can't|cant|cannot|can not|couldn't|couldnt|not sure|unsure|if|whether|nothing|promise|promised|pretend|pretending|lie|lied|lying|say|said|says|saying|told|tell|telling) (?:[a-z']+ ){0,3}$/;
  function denied(before) {
    var d = DENY.exec(before);
    return !!d && !UNDENY.test(before.slice(0, d.index + 1));
  }
  function found(list, s) {
    for (var i = 0; i < list.length; i++) {
      var re = list[i], m; re.lastIndex = 0;
      while ((m = re.exec(s))) {
        if (!denied(s.slice(0, m.index + 1))) return true;
        re.lastIndex = m.index + 1;
      }
    }
    return false;
  }
  function scan(list, parts) { return parts.some(function (x) { var s = norm(x); return s.length >= 8 && found(list, s); }); }
  /* workout: the text is a note on a workout or a food, where only the plain phrases count.
     One sentence at a time, so a "No." belongs to its own sentence. A line break is read both ways, as a space
     ("I want to / kill myself") and as the end of a sentence ("Mood: no / Suicidal thoughts"): either reading is enough. */
  function selfHarm(text, workout) {
    var t = lower(text), list = workout ? CORE : CORE.concat(SOFT);
    if (t.length < 6) return false;
    return scan(list, t.replace(/[\n\r]+/g, ' ').split(/[.!?;:]+/)) || (/[\n\r]/.test(t) && scan(list, t.split(/[.!?;:\n\r]+/)));
  }
  // Every piece of text the person typed into one saved entry (notes, names, journal text, tags they named).
  function textOf(e) {
    var out = [];
    Object.keys(e || {}).forEach(function (k) {
      if (k === 'id' || k === 'type' || k === 'at' || k === 'day' || k === 'src' || k === 'unit') return;
      var v = e[k];
      if (typeof v === 'string') out.push(v);
      else if (Array.isArray(v)) v.forEach(function (x) { if (typeof x === 'string') out.push(x); });
    });
    return out.join(' . ');
  }

  /* ---------- a statin and muscle symptoms ---------- */
  var STATIN = /\b(atorvastatin|rosuvastatin|simvastatin|pravastatin|lovastatin|fluvastatin|pitavastatin|statin|statins|lipitor|crestor|zocor|pravachol|mevacor|altoprev|lescol|livalo|zypitamag|ezallor|atorvaliq|flolipid|vytorin|caduet|roszet)\b/i;
  function statinName(items) {
    var hit = null;
    (items || []).forEach(function (x) { if (!hit && x && !x.del && !x.archived && x.name && STATIN.test(x.name)) hit = String(x.name).trim(); });
    return hit;
  }
  // Pain, aching, cramping, tenderness or weakness in muscles. Soreness is its own, weaker, kind: it is what training does.
  var SORE = /\bsore muscles?\b|\bmuscle soreness\b|\bdoms\b/i;
  var MUSCLE = /\bmuscle\b.{0,12}\b(ache|aches|aching|pain|pains|weak|weakness|cramp|cramps|cramping|tender|tenderness)\b|\b(aching|achy|painful|weak|tender|cramping) muscles?\b|\bmyalgia\b|^\s*weakness\s*$|\b(leg|legs|calf|calves|thigh|thighs)\b.{0,4}\b(cramp|cramps|cramping|weakness|ache|aches|aching)\b/i;
  // score.js steps a plain date with arithmetic, to the same answer; on its own, through Date.
  function addDays(day, k) { if (root.LumenScore) return root.LumenScore.addDays(day, k); var t = new Date(day + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + k); return t.toISOString().slice(0, 10); }
  /* What the last 7 days hold. A symptom counts from a symptom entry or a daily tag answered yes; dark urine from a
     urination logged at the darkest shade or flagged reddish or brown.
     { pain (days), sore (days), strong (a pain entry marked Strong), dark (times), last (newest day with any), from } */
  function muscleWatch(log, today) {
    var from = addDays(today, -6), pain = {}, sore = {}, strong = false, dark = 0, last = null;
    (log || []).forEach(function (e) {
      if (!e || e.del || !e.day || e.day < from || e.day > today) return;
      var name = e.type === 'symptom' ? e.name : e.type === 'dailyTag' && e.status === 'yes' ? e.name : null, hit = false;
      if (name) {
        if (MUSCLE.test(name)) { pain[e.day] = 1; hit = true; if (+e.severity >= 3) strong = true; }
        else if (SORE.test(name)) { sore[e.day] = 1; hit = true; }
      }
      if (e.type === 'urine' && (+e.color >= 8 || (e.flags || []).indexOf('Reddish or brown') >= 0)) { dark++; hit = true; }
      if (hit && (!last || e.day > last)) last = e.day;
    });
    return { pain: Object.keys(pain).length, sore: Object.keys(sore).length, strong: strong, dark: dark, last: last, from: from };
  }
  /* The prompt, or null. It needs a statin on the list and one of: muscle pain or weakness on 2 of the last 7 days;
     one entry of it marked Strong; soreness on 5 of the 7 (more than training explains); dark urine twice; or dark
     urine once together with any of the muscle symptoms, which is the one that should not wait.
     { key (the newest day it is about, so it can be put away until something new is logged), title, text, today
       (call today), note (a line for the appointment summary) } */
  function statinPrompt(items, log, today) {
    var name = statinName(items); if (!name) return null;
    var w = muscleWatch(log, today), muscle = w.pain + w.sore > 0;
    var urgent = w.dark > 0 && muscle;
    if (!(urgent || w.pain >= 2 || w.strong || w.sore >= 5 || w.dark >= 2)) return null;
    var what = [];
    if (w.pain) what.push(w.strong && w.pain === 1 ? 'strong muscle pain or weakness' : 'muscle pain or weakness on ' + w.pain + ' of the last 7 days');
    else if (w.sore) what.push('sore muscles on ' + w.sore + ' of the last 7 days');
    if (w.dark) what.push('dark urine' + (w.dark > 1 ? ' ' + w.dark + ' times' : ''));
    var said = what.join(' and ');
    return { key: w.last, today: urgent, title: urgent ? 'Call your clinician today' : 'Worth telling your clinician',
      text: 'You take ' + name + ' and logged ' + said + '. ' +
        (urgent ? 'Muscle symptoms together with dark urine should be checked the same day: call the clinician who prescribes it, or an after-hours line.'
          : 'Muscle pain, tenderness or weakness that you can\'t explain, or that doesn\'t pass, is worth telling the clinician who prescribes it. If your urine turns dark as well, call the same day.') +
        ' Lumen can\'t tell what is causing it and doesn\'t advise on medicines: what to do about yours is for you and them to decide.',
      note: 'While taking ' + name + ': ' + said + ' (week to ' + today + ').' };
  }

  var api = { selfHarm: selfHarm, textOf: textOf, statinName: statinName, muscleWatch: muscleWatch, statinPrompt: statinPrompt };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LumenSafety = api;
})(this);
