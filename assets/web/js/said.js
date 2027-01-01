/* Everything that isn't food, read from plain words (0.138, asked for by Everett Dec 24 2026): "waist 34", "temp 99.1",
   "headache", "brushed and flossed", "bench 3x10 at 135", "stress 4". voice.js asks this first, so these words are never
   mistaken for something to eat. A match is the whole phrase, so "no headache" and "headache pills" are left alone.
   Returns entries to check, never saves. Plain JS, no DOM. */
(function (root) {
  'use strict';
  function cap(w) { return w.charAt(0).toUpperCase() + w.slice(1); }
  var IS = '(?: (?:is|was|of|at|reading|level|came back|came in at))*:? *', N = '(\\d+(?:\\.\\d+)?)';
  // "glucose 140 2 hours after dinner": when it was, not part of the number.
  var AFTER = '(?: (?:\\d+(?:\\.\\d+)?|an?|half an) (?:hours?|hrs?|minutes?|mins?))? (?:after|before) (?:a |my |the )?(?:breakfast|brunch|lunch|dinner|supper|snack|eating|meals?|food|coffee|bed|bedtime|sleep|exercise|workout|work|running|a run|a walk)';
  /* [the words, the saved name, unit, lowest, highest sensible value, other unit: [unit, low, high]] */
  var NUMS = [
    ['fasting (?:blood )?(?:glucose|sugar)', 'Fasting glucose', 'mg/dL', 30, 600, ['mmol/L', 1.7, 29]],
    ['(?:blood ?)?glucose|blood sugar|bg', 'Glucose', 'mg/dL', 30, 600, ['mmol/L', 1.7, 29]],
    ['(?:hb ?)?a1c|hemoglobin a1c', 'HbA1c', '%', 3, 20],
    ['ldl(?:[ -]c)?(?: cholesterol)?', 'LDL-C', 'mg/dL', 10, 500], ['hdl(?:[ -]c)?(?: cholesterol)?', 'HDL-C', 'mg/dL', 5, 200],
    ['triglycerides?', 'Triglycerides', 'mg/dL', 20, 2000], ['(?:total )?cholesterol', 'Total cholesterol', 'mg/dL', 50, 600], ['apo ?b', 'ApoB', 'mg/dL', 10, 300],
    ['(?:body )?temp(?:erature)?|fever', 'Body temperature', '°F', 93, 110, ['°C', 34, 43]],
    ['(?:resting )?(?:pulse|heart rate|hr)', 'Pulse at rest (manual)', 'bpm', 25, 220],
    ['blood oxygen|oxygen(?: level)?|sp?o2|o2(?: sat)?', 'Blood oxygen', '%', 60, 100],
    ['ketones?', 'Ketones', 'mmol/L', 0, 15], ['(?:peak ?flow)', 'Peak flow', 'L/min', 50, 900], ['grip(?: strength)?', 'Grip strength', 'kg', 5, 100],
    ['(?:measured|tested|lab) vo2 ?(?:max)?', 'VO₂ max · measured', 'mL/kg/min', 10, 95], ['(?:estimated )?vo2 ?(?:max)?', 'VO₂ max · estimated', 'mL/kg/min', 10, 95], ['mile time', 'Mile time', 'min', 3.5, 30],
    ['pain(?: level)?', 'Pain', '/10', 0, 10]
  ].map(function (r) { return { re: new RegExp('^(?:my )?(?:' + r[0] + ')' + IS + N + ' ?(%|°? ?[fc]|degrees(?: [fc])?|bpm|mg\\/?dl|mmol(?:\\/l)?|percent|kgs?|lbs?|(?:\\/|out of) ?10)?( fasting)?(?:' + AFTER + ')?$'), name: r[1], unit: r[2], lo: r[3], hi: r[4], alt: r[5] }; });
  var TIMED = [[/\bsauna\b/, 'Sauna'], [/\b(?:cold plunge|ice bath|cold shower)\b/, 'Cold exposure'], [/\bmorning (?:daylight|sun(?:light)?)\b/, 'Morning daylight']];
  var SITES = { waist: 'waist', hip: 'hips', hips: 'hips', chest: 'chest', neck: 'neck', arm: 'upper arm', arms: 'upper arm', bicep: 'upper arm', biceps: 'upper arm', 'upper arm': 'upper arm', thigh: 'thigh', thighs: 'thigh', calf: 'calf', calves: 'calf' };
  var SYMPTOMS = [['headaches?', 'Headache'], ['migraines?', 'Migraine'], ['sore throat|throat hurts', 'Sore throat'], ['congest(?:ion|ed)|stuffy(?: nose)?|runny nose', 'Congestion'], ['cough(?:ing)?', 'Cough'],
    ['nausea|nauseous|nauseated|queasy', 'Nausea'], ['heartburn|acid reflux', 'Heartburn'], ['dizz(?:y|iness)|light ?headed(?:ness)?', 'Dizziness'], ['fatigued?', 'Fatigue'],
    ['joint pain', 'Joint pain'], ['skin irritation', 'Skin irritation'], ['rash', 'Rash'], ['(?:stomach|tummy|belly) ?(?:ache|pain|hurts)|upset stomach', 'Stomach ache'], ['back ?(?:ache|pain|hurts)', 'Back pain'],
    ['neck (?:pain|hurts)', 'Neck pain'], ['knee (?:pain|hurts)', 'Knee pain'], ['(?:tooth ?ache|tooth hurts)', 'Toothache'], ['cramps', 'Cramps'], ['bloat(?:ed|ing)', 'Bloating'], ['diarrhea', 'Diarrhea'], ['constipat(?:ed|ion)', 'Constipation'],
    ['fever', 'Fever'], ['chills', 'Chills'], ['chest (?:pain|pressure|tightness)', 'Chest pain'], ['short(?:ness)? of breath', 'Shortness of breath'], ['faint(?:ed|ing)|passed out', 'Fainted'], ['vomit(?:ed|ing)|threw up|throwing up', 'Vomiting']
  ].map(function (r) { return { re: new RegExp('^(?:' + r[0] + ')$'), name: r[1] }; });
  var EYES = [[/^(?:(?:my )?(?:eyes are )?dry eyes?|(?:my )?eyes are dry)$/, 'Dryness'], [/^eye ?strain$/, 'Eye strain'], [/^blurry vision$/, 'Blurry vision']];
  var STRONG = { mild: 1, slight: 1, light: 1, little: 1, moderate: 2, bad: 3, strong: 3, severe: 3, terrible: 3, awful: 3, horrible: 3, intense: 3 };
  var ORAL = [[/\bwater ?(?:floss(?:ed|er|ing)?|pik(?:ed)?)\b/g, 'waterfloss', 'water flosser'], [/\bbrush(?:ed|ing)?(?: my)?(?: teeth)?\b/g, 'brush', 'brushing'], [/\bfloss(?:ed|ing)?(?: my teeth)?\b/g, 'floss', 'floss'], [/\b(?:used )?mouth ?wash(?:ed)?\b/g, 'mouthwash', 'mouthwash'], [/\b(?:scraped (?:my )?tongue|tongue scrap(?:er|ed|ing))\b/g, 'tongue', 'tongue scraper']];
  /* Exercise by name and minutes, in the gym or not: the words, and the name it is saved under. The fuller ones come first.
     How hard each works the muscles is muscle.js. */
  var OBJ = '(?: (?:the|my|our|a|some|his|her|their))?', GAMES = [
    ['(?:heavy |hard )?(?:yard ?work(?:ing)?|(?:worked|working) in (?:the|my|our) yard)', 'Yard work'], ['(?:heavy )?garden(?:ing|ed)|weeding|pulled weeds', 'Gardening'], ['(?:snow )?shovel(?:ing|ed|led|ling)?' + OBJ + '(?: (?:snow|driveway|walk|dirt|gravel))?', 'Shoveling'],
    ['mow(?:ing|ed)?' + OBJ + '(?: (?:lawn|grass|yard))?|cut(?:ting)?' + OBJ + ' (?:lawn|grass)', 'Mowing'], ['(?:did |some )?stretch(?:ing|ed|es)?(?: routine| session)?', 'Stretching'], ['rak(?:ing|ed)' + OBJ + '(?: (?:leaves|yard))?', 'Raking leaves'], ['(?:digging|dug)' + OBJ + '(?: (?:holes?|trench|garden))?', 'Digging'],
    ['(?:chop(?:ping|ped)?|split(?:ting)?|stack(?:ing|ed)?)' + OBJ + ' (?:fire)?wood|(?:fire)?wood (?:chopping|splitting)', 'Chopping wood'],
    ['(?:mov(?:ing|ed)|carr(?:ying|ied)|haul(?:ing|ed)|lift(?:ing|ed))' + OBJ + '(?: heavy)? (?:furniture|couch|sofa|boxes|stuff|things|loads?|apartments?|house|bricks?|rocks?|lumber|bags|groceries)(?: (?:up|down)(?: the)? stairs)?|help(?:ing|ed)?(?: (?:a|my|our))?(?: \\w+)? (?:move|moving)(?: (?:house|furniture|boxes|out|in|apartments?))?', 'Moving heavy things'],
    ['heavy lifting(?: at work)?|(?:construction|manual|physical) (?:work|labor|job)|(?:worked|working) construction', 'Physical work'],
    ['(?:deep )?clean(?:ing|ed)' + OBJ + ' (?:house|apartment|garage|kitchen|home|bathrooms?)|house ?work|vacuum(?:ing|ed)?' + OBJ + '(?: house)?|mopp(?:ing|ed)' + OBJ + '(?: floors?)?', 'Housework'],
    ['ruck(?:ing|ed)?|(?:weighted vest|weighted) (?:walk|hike)|(?:walk|hike|walked|hiked) with (?:a )?(?:weighted vest|heavy pack)', 'Rucking'],
    ['(?:lift(?:ing|ed)?(?: weights)?|weight ?(?:lifting|training)|weights|strength(?: training| workout)?|(?:went )?to (?:the )?gym and lifted)(?: at (?:the )?gym)?', 'Strength training'],
    ['(?:resistance )?bands?(?: workout| training)?|resistance (?:workout|training)', 'Resistance bands'], ['(?:calisthenics|body ?weight)(?: workout| exercises?| training| circuit)?', 'Calisthenics'], ['kettlebells?(?: workout)?', 'Kettlebells'], ['cross ?fit', 'CrossFit'], ['circuits?(?: training| workout)?', 'Circuit training'],
    ['(?:core|abs?)(?: workout| exercises?)|core|abs', 'Core workout'], ['(?:arm|leg|chest|back|push|pull|shoulder|upper body|lower body|full body) (?:day|workout)', 'Strength training'], ['barre', 'Barre'],
    ['rock ?climb(?:ing|ed)?|climb(?:ing|ed) (?:gym|wall)|boulder(?:ing|ed)?', 'Climbing'], ['wrestl(?:ing|ed)', 'Wrestling'], ['martial arts|karate|judo|taekwondo|kick ?boxing|muay thai|bjj|jiu ?-?jitsu', 'Martial arts'],
    ['physical therapy|pt exercises|physio', 'Physical therapy'], ['play(?:ing|ed)?(?: outside)? (?:with )?(?:the |my |our )?(?:kids?|dog|nieces?|nephews?)(?: outside)?|play(?:ed|ing)(?: outside)?', 'Active play'], ['(?:went to |at )?(?:the )?gym(?: workout| session)?', 'Workout'],
    ['jump(?:ing|ed)? ?rope', 'Jump rope'], ['volley ?ball', 'Volleyball'], ['frisbee|disc golf', 'Disc golf'], ['(?:ice |roller )?skat(?:ing|ed)', 'Skating'], ['surf(?:ing|ed)', 'Surfing'], ['(?:kayak|paddle ?board|cano)(?:e|ing|ed|eing)?', 'Paddling'], ['tai ?chi', 'Tai chi'], ['bowl(?:ing|ed)', 'Bowling'], ['sledd(?:ing|ed)', 'Sledding'],
    ['(?:hot )?yoga', 'Yoga'], ['pilates', 'Pilates'], ['tennis', 'Tennis'], ['pickle ?ball', 'Pickleball'], ['basketball', 'Basketball'], ['soccer', 'Soccer'], ['golf(?:ing)?', 'Golf'], ['danc(?:e|ed|ing)', 'Dancing'], ['ski(?:ing|ed)?', 'Skiing'], ['snow ?board(?:ing|ed)?', 'Snowboarding'], ['snow ?shoe(?:ing|d)?', 'Snowshoeing'], ['climb(?:ing|ed)', 'Climbing'], ['box(?:ing|ed)', 'Boxing'], ['work(?:ed)? ?out', 'Workout'], ['hiit', 'HIIT']];
  var LIFTS = [['(?:barbell )?bench(?: ?press(?:ed)?)?|benched', 'Bench press'], ['(?:back )?squats?|squatted', 'Squat'], ['dead ?lifts?|dead ?lifted', 'Deadlift'], ['ohp|overhead press', 'Overhead press'], ['shoulder press', 'Shoulder press'],
    ['leg press', 'Leg press'], ['chest press', 'Chest press'], ['lat pull ?downs?|pull ?downs?', 'Lat pulldown'], ['seated rows?', 'Seated row'], ['(?:barbell |bent over )?rows?', 'Row'], ['(?:bicep |dumbbell )?curls?', 'Biceps curl'], ['leg curls?', 'Leg curl'], ['leg extensions?', 'Leg extension'],
    ['kettlebell swings?|kb swings?', 'Kettlebell swing', 1], ['goblet squats?', 'Goblet squat'], ['(?:body ?weight|air) squats?', 'Bodyweight squat', 1], ['(?:romanian dead ?lifts?|rdls?)', 'Romanian deadlift'], ['(?:dumbbell|db) (?:bench )?press(?:es)?', 'Dumbbell bench press'], ['(?:dumbbell|db) rows?', 'One-arm dumbbell row'],
    ['farmers?(?: (?:carry|carries|walks?))', 'Farmer’s carry'], ['face pulls?', 'Face pull'], ['hammer curls?', 'Hammer curl'], ['step ?-?ups?', 'Step-up', 1], ['glute bridges?', 'Glute bridge', 1], ['(?:mountain climbers?)', 'Mountain climber', 1], ['jumping jacks?', 'Jumping jack', 1], ['leg raises?', 'Leg raise', 1], ['inverted rows?', 'Inverted row', 1], ['russian twists?', 'Russian twist', 1], ['box jumps?', 'Box jump', 1],
    ['tricep(?:s)? (?:extensions?|push ?downs?)', 'Triceps extension'], ['hip thrusts?', 'Hip thrust'], ['calf raises?', 'Calf raise'], ['lateral raises?', 'Lateral raise'], ['lunges?', 'Lunge', 1], ['push ?-?ups?', 'Push-up', 1], ['pull ?-?ups?', 'Pull-up', 1], ['chin ?-?ups?', 'Chin-up', 1], ['sit ?-?ups?', 'Sit-up', 1], ['crunches', 'Crunch', 1], ['dips?', 'Dip', 1], ['burpees?', 'Burpee', 1]
  ].map(function (r) { return { re: new RegExp('^(?:' + r[0] + ')$'), name: r[1], body: !!r[2] }; });

  function mins(p) {
    var h = /(\d+(?:\.\d+)?|half an?|an?) ?-?(?:hours?|hrs?)\b/.exec(p), m = /(\d+(?:\.\d+)?) ?-?(?:minutes?|mins?)\b/.exec(p);
    return Math.round((h ? (/^half/.test(h[1]) ? .5 : /^an?$/.test(h[1]) ? 1 : +h[1]) * 60 : 0) + (m ? +m[1] : 0));
  }
  // The name this number already goes by in the log, so a new one lands in the same history.
  function known(S, re, name, unit) {
    var L = S && S.log || [];
    for (var i = L.length - 1; i >= 0; i--) { var e = L[i]; if (e.type === 'metric' && !e.del && e.src !== 'review' && String(e.unit || '').toLowerCase() === unit.toLowerCase() && (e.name === name || re.test(String(e.name).toLowerCase() + ' 1'))) return e.name; }
    return name;
  }
  function number(p, S) {
    for (var i = 0; i < NUMS.length; i++) {
      var r = NUMS[i], m = r.re.exec(p); if (!m) continue;
      var v = +m[1], said = m[2] || '', name = m[3] && r.name === 'Glucose' ? 'Fasting glucose' : r.name, unit = r.unit;
      if (/lb/.test(said) && r.name === 'Grip strength') { v = Math.round(v / 2.20462 * 10) / 10; }
      if (!(v >= r.lo && v <= r.hi) || /mmol/.test(said) && r.alt) { if (r.alt && v >= r.alt[1] && v <= r.alt[2]) unit = r.alt[0]; else return []; }
      // The unit said has to be the unit saved: "temp 99 c" is not 99 °F, and "hdl 5 mmol/L" is not 5 mg/dL.
      var su = /mmol/.test(said) ? 'mmol/L' : /^mg/.test(said) ? 'mg/dL' : /^(?:°|degrees)? ?c$/.test(said) ? '°C' : /^(?:°|degrees)? ?f$/.test(said) ? '°F' : '';
      if (su && su !== unit) return [];
      if (r.name === 'Pain' && unit === '/10' && /^mg|bpm/.test(said)) return [];
      name = known(S, r.re, name, unit);
      return [{ type: 'metric', fields: { name: name, value: v, unit: unit }, label: name, detail: v + (/^[/%]/.test(unit) ? '' : ' ') + unit }];
    }
    return null;
  }
  function strength(p, S, us) {
    var t = p.replace(/^(?:i )?(?:did|do|done|had) /, '').replace(/\b(\d+) sets? (?:of|x) (\d+)(?: reps?)?\b/, '$1x$2').replace(/\b(\d+) ?[x×*] ?(\d+)(?: reps?)?\b/, '$1x$2'), sets = /\b(\d{1,3}(?:\.\d+)?)x(\d{1,3})\b/.exec(t), n = 1, reps = null, load = null, unit = '';
    var each = /\bfor (\d{1,3}(?:\+\d{1,3})+)\b/.exec(t); if (each) { t = t.replace(each[0], ' '); each = each[1].split('+').map(Number); sets = null; n = each.length; reps = each[0]; }
    if (each) { /* "for 8, 8 and 6": one set each */ }
    else if (sets) { n = +sets[1]; reps = +sets[2]; t = t.replace(sets[0], ' '); if (n > 20) { load = n; n = 1; } } // "135x8" is a load and its reps
    else { var fr = /\b(?:for|x) ?(\d{1,3})(?: reps?)?\b|\b(\d{1,3}) reps?\b/.exec(t); if (fr) { reps = +(fr[1] || fr[2]); t = t.replace(fr[0], ' '); } }
    var w = /(?:\b(?:at|with|x)|@)? ?(?:\b|\bload)(\d{1,3}(?:\.\d+)?) ?(lbs?|pounds?|kgs?|kilos?)?\b/.exec(t);
    if (w && load === null) { load = +w[1]; unit = w[2] || ''; t = t.replace(w[0], ' '); }
    t = t.replace(/\b(?:at|with|of)\b|@/g, ' ').replace(/\s+/g, ' ').trim(); if (!t) return null;
    // "50 squats" with nothing said about a load is the bodyweight kind, even for someone who squats a bar.
    // A number that comes after is the load ("squat 225"), unless it is plural and small ("squats 30").
    if (!sets && load > 0 && reps === null && !unit && (/^squats?$/.test(t) && /^(?:(?:did|do|done|had) )?\d/.test(p) || t === 'squats' && load <= 40)) t = 'bodyweight squats';
    var past = (S && S.log || []).filter(function (e) { return e.type === 'strength' && !e.del && String(e.exercise).toLowerCase() === t; }).pop();
    var L = LIFTS.filter(function (x) { return x.re.test(t); })[0]; if (!past && !L) return null;
    var name = past ? past.exercise : L.name, body = L && L.body && !unit && !(sets && load);
    if (!past) { var own = (S && S.log || []).filter(function (e) { return e.type === 'strength' && !e.del && L.re.test(String(e.exercise).toLowerCase()); }).pop(); if (own) name = own.exercise; past = own; }
    // "20 push-ups": the lone number is the reps.
    if (reps === null && body && load) { reps = load; load = null; }
    if (!(reps > 0 && reps <= 500) || !(n >= 1 && n <= 20)) return [];
    var kg = load === null ? undefined : /^k/.test(unit) || !unit && !us ? load : load / 2.20462, one = function () { var o = { reps: reps }; if (kg !== undefined) o.kg = Math.round(kg * 1000) / 1000; return o; }, list = [];
    for (var i = 0; i < n; i++) { if (each) reps = each[i]; if (!(reps > 0 && reps <= 500)) return []; list.push(one()); }
    var f = { exercise: name, sets: list, mode: load === null && L && L.body ? 'bodyweight' : past && past.mode && past.mode !== 'bodyweight' ? past.mode : 'total' }; if (past && past.variant) f.variant = past.variant;
    return [{ type: 'strength', fields: f, label: name + (f.variant ? ' (' + f.variant + ')' : ''), detail: (each ? each.join(', ') : n + ' × ' + reps) + (load === null ? '' : ' at ' + load + ' ' + (/^k/.test(unit) || !unit && !us ? 'kg' : 'lb') + (f.mode === 'perHand' ? ' each hand' : '')) }];
  }
  // "Plank 1 minute", "3x45 second planks": sets held for a time, each a set of one.
  var HOLDS = [['side planks?', 'Side plank'], ['planks?|planked', 'Plank'], ['wall ?-?sits?', 'Wall sit'], ['dead ?-?hangs?|hang(?:ing|s)?', 'Dead hang'], ['hollow holds?', 'Hollow hold'], ['l-?sits?', 'L-sit']];
  function hold(p) {
    var t = p.replace(/-/g, ' '), h = HOLDS.filter(function (r) { return new RegExp('\\b(?:' + r[0].replace(/-\?/g, '') + ')\\b').test(t); })[0]; if (!h) return null;
    var m = /\b(?:(\d{1,2}) ?(?:x|×|sets? of|times) ?)?(?:(\d{1,2}):(\d\d)|(\d+(?:\.\d+)?|an?|half a) ?(seconds?|secs?|s|minutes?|mins?|m)\b)/.exec(t), rest = (m ? t.replace(m[0], ' ') : t).replace(new RegExp('\\b(?:' + h[0].replace(/-\?/g, '') + ')\\b'), ' ').replace(/\b(?:did|held|hold|a|an|for|each|of|my|the|i)\b/g, ' ').trim();
    if (rest) return null; if (!m) return [];
    var n = +(m[1] || 1), secs = m[2] ? +m[2] * 60 + +m[3] : (/^an?$/.test(m[4]) ? 1 : /^half/.test(m[4]) ? .5 : +m[4]) * (/^m/.test(m[5]) ? 60 : 1); if (!(secs >= 3 && secs <= 3600 && n >= 1 && n <= 20)) return [];
    var list = []; for (var i = 0; i < n; i++) list.push({ reps: 1, secs: Math.round(secs) });
    return [{ type: 'strength', fields: { exercise: h[1], sets: list, mode: 'bodyweight' }, label: h[1], detail: (n > 1 ? n + ' × ' : '') + held(Math.round(secs)) }];
  }
  function held(s) { return s < 60 ? s + ' sec' : Math.floor(s / 60) + ':' + ('0' + s % 60).slice(-2); }
  /* How it feels, in the check-in's own words: "tired" is Energy, Low. "Sore back" is a sore place, which training then eases
     off. Only the whole phrase counts, so "tired of pizza" is left alone. */
  var FELT = [['drained|exhausted|wiped(?: out)?|worn out|no energy|dead tired', 'energy', 1, 'drained'], ['tired|sleepy|sluggish|low energy', 'energy', 2, 'low'], ['energi[sz]ed|energetic|full of energy|lots of energy|high energy', 'energy', 4, 'energized'], ['wired', 'energy', 5, 'wired'],
    ['calm|relaxed|no stress', 'stress', 1, 'calm'], ['stressed(?: out)?', 'stress', 4, 'stressed'], ['overwhelmed', 'stress', 5, 'overwhelmed'],
    ['(?:barely|hardly) slept|slept (?:terribl[ey]|awful|horribl[ey])', 'sleepFeel', 1, 'barely slept'], ['slept (?:badly|bad|poorly|rough)|(?:bad|poor|rough|restless) (?:night(?:s)? ?(?:sleep)?|sleep)|restless', 'sleepFeel', 2, 'restless'], ['slept (?:ok|okay|alright|fine)', 'sleepFeel', 3, 'partly rested'],
    ['slept (?:well|good)|good (?:night(?:s)? )?sleep|rested|well rested', 'sleepFeel', 4, 'rested'], ['slept (?:great|amazing(?:ly)?|like a (?:baby|rock|log))|great (?:night(?:s)? )?sleep|refreshed', 'sleepFeel', 5, 'refreshed']
  ].map(function (r) { return { re: new RegExp('^(?:' + r[0] + ')$'), k: r[1], v: r[2], word: r[3] }; });
  var KNAME = { energy: 'energy', stress: 'stress', sleepFeel: 'sleep' }, SPOT = { back: 'back', leg: 'legs', thigh: 'legs', quad: 'legs', hamstring: 'legs', calf: 'legs', calve: 'legs', glute: 'legs', arm: 'arms', bicep: 'arms', tricep: 'arms', forearm: 'arms', shoulder: 'arms' };
  function felt(p) {
    var t = p.replace(/^(?:am |was |feel |feeling |felt )+/, '').replace(/^(?:(?:really|very|so|pretty|super|kind of|a bit|a little|extremely) )+/, ''), f = {}, m, x = FELT.filter(function (r) { return r.re.test(t); })[0];
    if (x) { f[x.k] = x.v; return { type: 'mood', fields: f, label: 'Check-in', detail: KNAME[x.k] + ': ' + x.word }; }
    if (/^(?:sore|sore all over|all sore|achy)$/.test(t)) return { type: 'mood', fields: { sore: 4 }, label: 'Check-in', detail: 'sore' };
    m = /^(?:sore|aching|achy) (?:(?:left|right|lower|upper|both) )?([a-z]+?)s?$/.exec(t) || /^(?:(?:left|right|lower|upper|both) )?([a-z]+?)s? (?:is|are|feels?) (?:(?:really|very|so|pretty|a little|a bit) )?(?:sore|achy)$/.exec(t);
    if (!m) return null;
    if (/^(?:neck|knee)$/.test(m[1])) return { type: 'symptom', fields: { name: cap(m[1]) + ' pain', area: 'general' }, label: cap(m[1]) + ' pain', detail: 'symptom' };
    return SPOT[m[1]] ? { type: 'mood', fields: { soreAt: [SPOT[m[1]]] }, label: 'Check-in', detail: 'sore ' + SPOT[m[1]] } : null;
  }
  /* One phrase, times already taken out. An array of entries; [] when it is one of these things but the numbers can't be
     right (so it is still never food); null when it is something else. */
  var BODY = 'knee|back|neck|joint|chest|shoulder|hip|foot|ankle|wrist|elbow|leg|arm|hand|ear|eye|tooth|muscle|jaw|side|heel|toe|finger',
    NEVER = new RegExp('^(?:(?:glucose|blood sugar)(?! ?(?:tab|gel|syrup|drink|shot|chew)).*\\d|(?:(?:hb ?)?a1c|hemoglobin|ldl|hdl|triglycerides?|apo ?b|temp(?:erature)?|fever|heart rate|resting (?:pulse|hr)|blood oxygen|sp?o2|peak ?flow|grip strength|body ?fat)\\b.*\\d|(?:pulse|ketones?|oxygen|cholesterol)' + IS + '\\d|(?:(?:left|right|lower|upper) )?(?:' + BODY + ')s? ?(?:pain|aches?|hurts?|is sore)\\b(?! (?:pill|med|reliev))|(?:pooped|peed|brushed|flossed|vomited|threw up|passed out|fainted)\\b)');
  function read(p, S, us) { var x = read1(p, S, us); return x || !NEVER.test(String(p || '').toLowerCase().replace(/^(?:i |my |log |logged )+/, '')) ? x : []; }
  function read1(p, S, us) {
    var m, x; p = String(p || '').toLowerCase().replace(/^(?:and |so |also |just |i |ive |im |log |logged |add |my |we )+/, '').replace(/ (?:today|tonight|this morning|just now|now)$/, '').replace(/\s+/g, ' ').trim();
    if (!p) return null;
    if ((x = number(p, S))) return x;
    if ((m = /^(\d{2,3}(?:\.\d+)?) ?(?:degrees? ?)?([fc])?(?: fever| temp(?:erature)?)$/.exec(p)) || (m = /^(\d{2,3}(?:\.\d+)?) degrees?(?: ([fc]))?$/.exec(p))) return number('temp ' + m[1], S);
    if ((m = /^(?:left |right |both )?([a-z]+(?: arm)?)(?: size| measurement| circumference)?(?: (?:is|was|at|of))?:? (\d{1,3}(?:\.\d+)?) ?(in|inch|inches|cm|centimeters?|")?$/.exec(p)) && SITES[m[1]]) {
      var cm = /^c/.test(m[3] || '') || !m[3] && !us ? +m[2] : +m[2] * 2.54; if (cm < 10 || cm > 250) return [];
      return [{ type: 'measure', fields: { site: SITES[m[1]], cm: Math.round(cm * 1000) / 1000 }, label: cap(SITES[m[1]]), detail: m[2] + (cm === +m[2] ? ' cm' : ' in') }];
    }
    if ((m = /^(\d{2,3}(?:\.\d+)?) ?(lbs?|pounds?|kgs?|kilos?)$/.exec(p))) {
      var kg = /^k/.test(m[2]) ? +m[1] : +m[1] / 2.20462; if (kg < 30 || kg > 300) return null;
      return [{ type: 'weight', fields: { kg: Math.round(kg * 1000) / 1000 }, label: 'Weight', detail: m[1] + ' ' + (/^k/.test(m[2]) ? 'kg' : 'lb') }];
    }
    if ((m = /^(?:body ?fat|bf)(?: (?:is|was|at|of))?:? (\d{1,2}(?:\.\d+)?) ?(?:%|percent)?$/.exec(p) || /^(\d{1,2}(?:\.\d+)?) ?(?:%|percent) body ?fat$/.exec(p))) return [{ type: 'weight', fields: { fatPct: +m[1] }, label: 'Body fat', detail: m[1] + '%, with your weight', needs: 'kg', ask: 'Add your weight' }];
    if ((m = /^(energy|stress|mood|sore(?:ness)?)(?: level)?(?: (?:is|was|at|of))?:? ([1-9]\d?)(?: ?(?:\/|out of) ?(5|10))?$/.exec(p))) {
      var k = { energy: 'energy', stress: 'stress', mood: 'score' }[m[1]] || 'sore', v = +m[2]; if (m[3] === '10' || v > 5) return [];
      x = { type: 'mood', fields: {}, label: 'Check-in', detail: m[1] + ' ' + v + ' of 5' }; x.fields[k] = v; return [x];
    }
    var sev = null, s = p.replace(/^(?:have|got|had|having|feel|feeling|felt)(?: (?:a|an|some))? /, '').replace(/^(?:a |an |some )/, '').replace(/^(?:(?:really|very|pretty|kind of|a) )*(mild|slight|light|little|moderate|bad|strong|severe|terrible|awful|horrible|intense) /, function (a, w) { sev = STRONG[w]; return ''; }).replace(/^(?:really|very|kind of) /, '');
    // "Stomach ache 3/10" is how strong it is; "headache after coffee" is the headache, with the rest left off.
    s = s.replace(/ (10|[1-9])(?: ?(?:\/|out of) ?10)?$/, function (a, v) { sev = +v <= 3 ? 1 : +v <= 6 ? 2 : 3; return ''; }).replace(/ (?:(?:after|since|before|from|during|while)(?: .+)?|all (?:day|night|morning|afternoon|evening)|for (?:\d+|an?|a few|a couple(?: of)?|half an) (?:minutes?|mins?|hours?|hrs?|days?))$/, '');
    if ((x = SYMPTOMS.filter(function (r) { return r.re.test(s); })[0])) return [{ type: 'symptom', fields: { name: x.name, area: 'general', severity: sev || undefined }, label: x.name, detail: 'symptom' + (sev ? ', ' + ['', 'mild', 'moderate', 'strong'][sev] : '') }];
    if ((x = EYES.filter(function (r) { return r[0].test(s); })[0])) return [{ type: 'symptom', fields: { name: x[1], area: 'eye', side: 'both', severity: sev || undefined }, label: x[1], detail: 'symptom, eyes' }];
    if (/^(?:used |put in |took )?(?:my )?eye ?drops?$/.test(p)) return [{ type: 'eye', fields: { care: 'drops', side: 'both' }, label: 'Eye drops', detail: 'both eyes' }];
    if (/^(?:did |used )?(?:a )?warm compress(?:es)?$/.test(p)) return [{ type: 'eye', fields: { care: 'compress', side: 'both' }, label: 'Warm compress', detail: 'both eyes' }];
    var t = p, steps = [], names = []; ORAL.forEach(function (o) { var u = t.replace(o[0], ' '); if (u !== t) { steps.push(o[1]); names.push(o[2]); t = u; } });
    if (steps.length && !t.replace(/\b(?:and|used|my|teeth|did)\b/g, '').trim()) return [{ type: 'oral', fields: { steps: steps }, label: 'Oral care', detail: names.join(', ') }];
    if (/^(?:(?:went|had|took) )?(?:a )?(?:poop(?:ed)?|bowel movement|bm|number (?:two|2))$/.test(p)) return [{ type: 'stool', fields: { via: 'tap' }, label: 'Bowel movement', detail: 'no type' }];
    if ((m = /^(?:(?:went|had|took) )?(?:a )?(?:type ([1-7]) (?:poop|stool|bowel movement|bm)|(?:poop|stool|bowel movement|bm) type ([1-7]))$/.exec(p))) return [{ type: 'stool', fields: { bristol: +(m[1] || m[2]) }, label: 'Bowel movement', detail: 'type ' + (m[1] || m[2]) }];
    if (/^(?:(?:went|had|took) )?(?:a )?(?:pee(?:d)?|urinat(?:ed|ion)|number (?:one|1))$/.test(p)) return [{ type: 'urine', fields: { via: 'tap' }, label: 'Urination', detail: 'no shade' }];
    // Said often, and kept somewhere else in Lumen: never a food, and nothing to guess the size of.
    if ((x = felt(p))) return [x];
    if (/^(?:(?:took|had) )?(?:a |an |my )?(?:(?:quick|short|long|little|afternoon|power|cat) )*(?:nap|napped|napping)(?:[ -](?:for |of )?(?:about |around )?(?:\d+(?:\.\d+)?|an?|half an?)[ -]?(?:hours?|hrs?|minutes?|mins?))?$/.test(p) || /^(?:took |had )?(?:a |an )?\d+[ -]?(?:hours?|hrs?|minutes?|mins?) nap$/.test(p)) {
      var nm = mins(p); return [{ type: 'dailyTag', fields: { name: 'Nap', status: 'yes' }, label: 'Nap', detail: nm ? 'tag, without the ' + nm + ' min' : 'tag' }];
    }
    if (/^sore (?!throat)/.test(p)) return []; // a sore place with no name here is still never ribs
    if (/^(?:traveled|travelled|traveling|travelling)$/.test(p)) return [{ type: 'dailyTag', fields: { name: 'Travel', status: 'yes' }, label: 'Travel', detail: 'tag' }];
    if (/^(?:height \d|period (?:started|ended|came)|meditat(?:ed|ing)|breathing|breathwork|slept|napped|(?:very |so |really )?anxious$)/.test(p)) return [];
    var min = mins(p);
    x = TIMED.filter(function (r) { return r[0].test(p) && !p.replace(r[0], ' ').replace(/\d+(?:\.\d+)?|\b(?:half|an?|for|in|the|of|did|had|took|minutes?|mins?|hours?|hrs?)\b|-/g, ' ').trim(); })[0];
    if (x) return min >= 1 && min <= 600 ? [{ type: 'metric', fields: { name: x[1], value: min, unit: 'min' }, label: x[1], detail: min + ' min' }] : [{ type: 'metric', fields: { name: x[1], unit: 'min' }, label: x[1], detail: 'how long?', needs: 'value', ask: 'Add the minutes' }];
    x = GAMES.filter(function (r) { var re = new RegExp('\\b(?:' + r[0] + ')(?![\\w-])'); return re.test(p) && !p.replace(re, ' ').replace(/\d+(?:\.\d+)?|\b(?:half|an?|for|in|the|of|did|had|went|played|some|class|session|minutes?|mins?|hours?|hrs?|my|our|at|about|around|like|hard|quick|long|outside|doing|with)\b|-/g, ' ').trim(); })[0];
    if (x) {
      // "Yoga 30": a number alone after an exercise is its minutes.
      if (!min) { var lone = /^[^\d]+ (\d{1,3})$/.exec(p); if (lone && +lone[1] >= 5) min = +lone[1]; }
      return min >= 1 && min <= 900 ? [{ type: 'workout', fields: { name: x[1], min: min }, label: x[1], detail: min + ' min' }] : [{ type: 'workout', fields: { name: x[1] }, label: x[1], detail: 'how long?', needs: 'min', ask: 'Add the minutes' }];
    }
    if ((x = hold(p))) return x;
    return strength(p, S, us);
  }
  /* Put right before the clock times are read: "at 135" after a lift is the weight, not 1:35, and "waist 34 hips 40" or "mood 4
     stress 2" are two things. */
  var LIFT = '(?:bench(?:ed)?|press|squats?|squatted|dead ?lifts?|rows?|curls?|pull ?downs?|lunges?|thrusts?|raises?|\\d{1,2} ?(?:x|×|sets? (?:of|x)) ?\\d{1,3}(?: reps?)?|for \\d{1,3}(?: reps?)?|\\d+ reps)',
    PARTS = '(?:mood|energy|stress|soreness|waist|hips?|chest|neck|thighs?|cal(?:f|ves)|biceps?|upper arms?|body ?fat|bp|pulse|temp(?:erature)?|oxygen|spo2|ldl|hdl|triglycerides|a1c|glucose|weight)';
  function mark(raw) {
    // "Yard work from 2 to 3:30" is when it started and how long it took.
    raw = raw.replace(/\b(?:from )(\d{1,2})(?::([0-5]\d))? ?([ap]m)? ?(?:to|until|till|-) ?(\d{1,2})(?::([0-5]\d))? ?([ap]m)?(?= *(?:$|[,;.]|today|yesterday|this |and ))/g, function (m, a, am, ap, b, bm, bp) {
      var s0 = +a % 12 * 60 + (+am || 0), e0 = +b % 12 * 60 + (+bm || 0), x = ap || bp && (e0 > s0 ? bp : bp === 'pm' ? 'am' : 'pm') || '', len = (e0 - s0 + 720) % 720;
      return a < 1 || a > 12 || b < 1 || b > 12 || !len ? m : 'for ' + len + ' minutes at ' + a + ':' + (am || '00') + (x ? ' ' + x : '');
    });
    // "Went for a run, 3 miles in 28 minutes" is one run, and "bench 135 for 8, 8, 6" one lift.
    raw = raw.replace(/\b(run|ran|jog(?:ged)?|walk(?:ed)?|hiked?|bike ride|biked|rode|swam|swim|treadmill|elliptical|row(?:ed)?|ruck(?:ed)?)\b((?: [a-z]+){0,3}),? *[,:-]? (?=(?:about |for )?\d+(?:\.\d+)? ?(?:miles?|mi|km|k|minutes?|mins?)\b)/g, '$1$2 ')
      .replace(/(\d ?(?:miles?|mi|km|k)),? (?:in|,)? ?(?=\d+(?:\.\d+)? ?(?:minutes?|mins?|hours?|hrs?)\b)/g, '$1 ').replace(/(\d ?(?:minutes?|mins?)), (?=\d+(?:\.\d+)? ?(?:miles?|mi|km)\b)/g, '$1 ');
    if (new RegExp('\\b' + LIFT.split('|\\d{1,2}')[0] + ')\\b').test(raw)) raw = raw.replace(/\bfor ((?:\d{1,3}(?:,? and |, ?|\/|-| ))+\d{1,3})(?= *(?:reps?)?(?: at | @|$|[.;]))(?: *reps?)?/g, function (m, a) { return 'for ' + a.split(/\D+/).join('+'); });
    // "Plank 1:30" too.
    raw = raw.replace(/\b(planks?|planked|wall ?-?sits?|dead ?-?hangs?|hollow holds?|l-?sits?)( for| held| hold| at)? (\d{1,2}):([0-5]\d)\b(?! ?[ap]m)/g, function (m, a, x, b, c) { return a + ' ' + (+b * 60 + +c) + ' seconds'; });
    // A mile time is a length, not a time of day; "34 1/2" is one number.
    raw = raw.replace(/\b(?:timed |ran (?:a |my )?|my |a )?mile (?:time |run |in |was |of |at )*(\d{1,2}):([0-5]\d)\b(?! ?[ap]m)/g, function (m, a, b) { return 'mile time ' + Math.round((+a + b / 60) * 100) / 100; })
      .replace(new RegExp('\\b(' + PARTS + '(?: (?:is|was|of))?) (\\d+) (1/2|1/4|3/4)\\b', 'g'), function (m, a, b, f) { return a + ' ' + (+b + { '1/2': .5, '1/4': .25, '3/4': .75 }[f]); });
    return raw.replace(new RegExp('\\b(' + LIFT + ') (?:at|@|with) ?(\\d{2,3}(?:\\.\\d+)?)\\b(?! ?(?:am\\b|pm\\b|a\\.m|p\\.m|:|minutes?|mins?))', 'g'), function (m, a, b) { return +b > 12 ? a + ' load' + b : m; })
      .replace(new RegExp('(\\b' + PARTS + '(?: (?:is|was|of))? \\d+(?:\\.\\d+)?(?: ?(?:in|inches|cm|%|lbs?|kg))?) (?=' + PARTS + ' (?:(?:is|was|of) )?\\d)', 'g'), '$1, ').replace(new RegExp('(bpread\\d+x\\d+) +(?=' + PARTS + ' )', 'g'), '$1, ');
  }
  // A whole line for the journal, kept as it was typed.
  function journal(text) {
    var t = String(text || '').trim(), m = /^(?:journal|diary|note)(?: entry| that)?(?:\s*[:,-]\s*|\s+)(.{3,})$/is.exec(t);
    if (m) return { type: 'note', fields: { kind: 'note', text: cap(m[1]) }, label: 'Journal', detail: m[1].slice(0, 80) };
    m = /^(?:gratitude\s*[:,-]?\s*|(?:i['’]?m |i am |im )?(?:feeling )?(?:so )?(?:grateful|thankful) (?:for |that )?)(.{2,})$/is.exec(t);
    return m ? { type: 'note', fields: { kind: 'gratitude', text: cap(m[1]) }, label: 'Gratitude', detail: m[1].slice(0, 80) } : null;
  }
  /* A medicine that isn't on the list, for a headache or a cold: its name as said, and the amount. A small number is how many,
     a larger one the milligrams. Nothing here is advice, and nothing is added to the list. */
  var PILLS = /^(?:ibuprofen|advil|motrin|tylenol|acetaminophen|aspirin|aleve|naproxen|excedrin|benadryl|zyrtec|claritin|allegra|pepto|tums|sudafed|mucinex|dayquil|nyquil|melatonin|pepcid|imodium|dramamine)$/;
  // The same for a vitamin or supplement that isn't on the list. A number with no unit is left alone: 400 of what?
  var EXTRA = [['multi ?-?vitamins?|daily vitamins?', 'Multivitamin'], ['vitamin d ?3?|d3', 'Vitamin D'], ['vitamin c', 'Vitamin C'], ['vitamin e', 'Vitamin E'], ['vitamin k ?2?', 'Vitamin K'], ['(?:vitamin )?b ?-?12', 'Vitamin B12'], ['(?:vitamin )?b ?-?complex', 'B complex'],
    ['(?:magnesium|mag)(?: glycinate| citrate| threonate)?', 'Magnesium'], ['zinc', 'Zinc'], ['iron(?: pills?)?', 'Iron'], ['calcium', 'Calcium'], ['potassium', 'Potassium'], ['creatine(?: monohydrate)?', 'Creatine'], ['fish oil', 'Fish oil'], ['omega ?-?3s?', 'Omega-3'], ['probiotics?', 'Probiotic'],
    ['ashwagandha', 'Ashwagandha'], ['l-? ?theanine', 'L-theanine'], ['collagen(?: peptides)?', 'Collagen'], ['coq ?10', 'CoQ10'], ['biotin', 'Biotin'], ['folate|folic acid', 'Folate'], ['electrolytes', 'Electrolytes'], ['psyllium(?: husk)?|metamucil', 'Psyllium']
  ].map(function (r) { return { re: new RegExp('^(?:' + r[0] + ')$'), name: r[1] }; });
  function extra(p) {
    var t = String(p || '').toLowerCase().trim().replace(/^(?:(?:i |ive )?(?:just )?(?:took|take|taken|had) )?(?:my |some |the )?/, ''), f, x, d = /(?:^|\s)(\d+(?:\.\d+)?) ?(mg|mcg|g|iu|grams?)(?= |$)/.exec(t), n = null, m, N = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4 };
    if (d) t = (t.slice(0, d.index) + ' ' + t.slice(d.index + d[0].length)).trim();
    m = /^(\d{1,2}|an?|one|two|three|four) (?:(pills?|capsules?|tablets?|softgels?|gumm(?:y|ies)|scoops?) )?(?:of )?(.+)$/.exec(t); if (m) { n = N[m[1]] || +m[1]; t = m[3]; }
    t = t.replace(/^of /, '').replace(/ (?:pills?|capsules?|tablets?|softgels?|gumm(?:y|ies)|powder|supplements?)$/, '').trim(); x = EXTRA.filter(function (r) { return r.re.test(t); })[0]; if (!x) return null;
    f = { name: x.name }; if (d) { f.dose = +d[1] * (n || 1); f.unit = { iu: 'IU', gram: 'g', grams: 'g' }[d[2]] || d[2]; } else if (n) { f.dose = n; f.unit = (m[2] || 'capsule').replace(/ies$/, 'y').replace(/s$/, ''); }
    return { type: 'supplement', once: true, fields: f, label: f.name, detail: f.dose ? f.dose + ' ' + f.unit + (!d && f.dose > 1 && !/y$/.test(f.unit) ? 's' : '') : 'no amount' };
  }
  function pill(p) { return pill1(p) || extra(p); }
  function pill1(p) {
    var m = /^(?:(?:i |ive )?(?:just )?(?:took|take|taken|had|popped) )?(?:(\d{1,2}(?:\.\d)?|an?|one|two|three|four|half an?) )?(?:(\d{1,4}) ?mg (?:of )?)?(?:(?:pills?|tablets?|capsules?|doses?) (?:of )?)?([a-z]+)(?: (?:pills?|tablets?|capsules?|gummy|gummies|pm))?(?: (\d{1,4}(?:\.\d)?) ?(mg)?)?$/.exec(String(p || '').toLowerCase().trim()); if (!m || !PILLS.test(m[3])) return null;
    var f = { name: cap(m[3]) }, n = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, half: .5, 'half a': .5, 'half an': .5 }[m[1]] || +m[1] || 0, mg = +m[2] || (m[5] ? +m[4] : 0);
    if (!mg && +m[4] > 0) { if (+m[4] <= 6 && m[3] !== 'melatonin') n = +m[4]; else mg = +m[4]; }
    if (mg) { f.dose = mg * (n || 1); f.unit = 'mg'; } else if (n) { f.dose = n; f.unit = m[3] === 'pepto' || /quil$/.test(m[3]) ? 'dose' : 'tablet'; }
    return { type: 'supplement', once: true, fields: f, label: f.name, detail: mg ? f.dose + ' mg' : n ? n + ' ' + f.unit + (n > 1 ? 's' : '') : 'no amount' };
  }
  // "took all my meds", "took my morning supplements": which list, and which time of day. null for anything else.
  function doses(p) {
    var m = /^(?:i |ive )?(?:just )?(?:took|take|taken|had) (?:all )?(?:of )?(?:my |the )?(morning|midday|noon|afternoon|evening|night|nighttime|bedtime)? ?(meds?|medications?|medicines?|pills|supplements?|vitamins|supps)(?: and (?:my )?(meds?|medications?|medicines?|supplements?|vitamins|supps))?(?: (?:this |for the )?(morning|afternoon|evening|tonight))?$/.exec(String(p || '').trim()); if (!m) return null;
    var med = function (w) { return /^med/.test(w); };
    return { slot: m[1] || m[4] || '', kind: m[2] === 'pills' || m[3] && med(m[3]) !== med(m[2]) ? 'all' : med(m[2]) ? 'med' : 'supp' };
  }

  var api = { held: held, read: read, felt: felt, mark: mark, journal: journal, pill: pill, doses: doses };
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.LumenSaid = api;
})(this);
