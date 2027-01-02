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
  var SYMPTOMS = [['headaches?|head ?(?:hurts|ache|is pounding)', 'Headache'], ['nose ?bleed|bloody nose', 'Nosebleed'], ['(?:heart )?palpitations|(?:racing heart|heart (?:is )?racing)', 'Palpitations'], ['(?:my )?jaw (?:hurts|aches?|is (?:tight|sore)|tight(?:ness)?|pain)|tight jaw|clenched jaw|tmj', 'Jaw tightness'], ['migraines?', 'Migraine'], ['sore throat|throat hurts', 'Sore throat'], ['congest(?:ion|ed)|stuffy(?: nose)?|runny nose', 'Congestion'], ['cough(?:ing)?', 'Cough'],
    ['nausea|nauseous|nauseated|queasy', 'Nausea'], ['heartburn|acid reflux', 'Heartburn'], ['dizz(?:y|iness)|light ?headed(?:ness)?', 'Dizziness'], ['fatigued?', 'Fatigue'],
    ['joint pain', 'Joint pain'], ['skin irritation', 'Skin irritation'], ['rash', 'Rash'], ['(?:stomach|tummy|belly) ?(?:ache|pain|hurts)|upset stomach', 'Stomach ache'], ['back ?(?:ache|pain|hurts)', 'Back pain'],
    ['neck (?:pain|hurts)', 'Neck pain'], ['knee (?:pain|hurts)', 'Knee pain'], ['(?:tooth ?ache|tooth hurts)', 'Toothache'], ['cramps', 'Cramps'], ['bloat(?:ed|ing)', 'Bloating'], ['diarrhea', 'Diarrhea'], ['constipat(?:ed|ion)', 'Constipation'],
    ['sneez(?:e|es|ed|ing)', 'Sneezing'], ['hung ?over|hangover', 'Hangover'], ['sun ?burn(?:ed|t)?', 'Sunburn'], ['eye(?:lid)? twitch(?:ing|es)?|twitchy eye', 'Eye twitch'], ['cold symptoms|head cold|the flu|flu(?: symptoms)?', 'Cold or flu'], ['sick|ill|unwell|under the weather', 'Feeling sick'],
    ['(?:cant|couldnt|could not|cannot|trouble|hard to) (?:fall |falling |stay |staying )?(?:a)?sleep(?:ing)?|insomnia', 'Trouble sleeping'], ['fever', 'Fever'], ['chills', 'Chills'], ['chest (?:pain|pressure|tightness)', 'Chest pain'], ['short(?:ness)? of breath', 'Shortness of breath'], ['faint(?:ed|ing)|passed out', 'Fainted'], ['vomit(?:ed|ing)|threw up|throwing up', 'Vomiting'],
    ['gas(?:sy| pains?)?|flatulence', 'Gas'], ['burp(?:ing|s|y)|belching', 'Burping'], ['indigestion', 'Indigestion'], ['(?:my )?ears? (?:is |are )?ringing|ringing in (?:my )?ears?|tinnitus', 'Ringing ears'], ['hives', 'Hives'], ['itch(?:y|ing|iness)(?: skin)?', 'Itching'], ['(?:my )?(?:itchy|watery|burning|red) eyes?|eyes? (?:are |is )?(?:itchy|watery|burning|red|itch|burn)', 'Irritated eyes'], ['hiccups?', 'Hiccups'], ['hot flash(?:es)?', 'Hot flash'], ['night sweats|sweat(?:y|ed|ing) (?:at night|all night|in my sleep)', 'Night sweats'], ['acne|pimples?|(?:my )?skin (?:broke|breaking) out|breakout', 'Acne'],
    ['stiff neck|(?:my )?neck (?:is )?stiff', 'Stiff neck'], ['lost (?:my )?voice|hoarse(?: voice)?', 'Hoarse voice'], ['sinus (?:pressure|pain|headache|infection)|sinuses hurt', 'Sinus pressure'], ['dry mouth|cotton mouth', 'Dry mouth'], ['cold sore', 'Cold sore'], ['canker sore', 'Canker sore'], ['(?:dry|chapped) lips', 'Chapped lips'], ['tight chest|(?:my )?chest (?:is |feels )?tight', 'Chest pain'], ['panic attack', 'Panic attack'], ['anxiety(?: attack)?', 'Anxiety'], ['shaky|shakes|trembling|tremors?', 'Shakiness'], ['muscle (?:spasms?|cramps?)|charley horse|(?:leg|calf|foot) cramps?', 'Muscle cramp'], ['restless legs?', 'Restless legs'], ['brain fog|foggy(?: head(?:ed)?)?', 'Brain fog'], ['(?:no|lost my|low) appetite', 'Low appetite'], ['(?:my )?feet hurt', 'Foot pain'], ['numb(?:ness)?|tingling|pins and needles|(?:numb|tingly|tingling) (?:head|face|lip|tongue|throat|neck|shoulder|arm|elbow|wrist|hand|finger|thumb|back|hip|leg|thigh|knee|shin|calf|ankle|foot|feet|toe)s?|(?:my )?(?:head|face|lip|tongue|throat|neck|shoulder|arm|elbow|wrist|hand|finger|thumb|back|hip|leg|thigh|knee|shin|calf|ankle|foot|feet|toe)s? (?:is |are |feels? |went )?(?:numb|tingly|tingling)|(?:tingling|numbness) in (?:my |the )?(?:head|face|lip|tongue|throat|neck|shoulder|arm|elbow|wrist|hand|finger|thumb|back|hip|leg|thigh|knee|shin|calf|ankle|foot|feet|toe)s?', 'Numbness'], ['swelling|swollen (?:head|face|lip|tongue|throat|neck|shoulder|arm|elbow|wrist|hand|finger|thumb|back|hip|leg|thigh|knee|shin|calf|ankle|foot|feet|toe)s?|(?:my )?(?:head|face|lip|tongue|throat|neck|shoulder|arm|elbow|wrist|hand|finger|thumb|back|hip|leg|thigh|knee|shin|calf|ankle|foot|feet|toe)s? (?:is |are )?swollen', 'Swelling']
  ].map(function (r) { return { re: new RegExp('^(?:' + r[0] + ')$'), name: r[1] }; });
  var EYES = [[/^(?:(?:my )?(?:eyes are )?dry eyes?|(?:my )?eyes are dry)$/, 'Dryness'], [/^eye ?strain$/, 'Eye strain'], [/^blurry vision$/, 'Blurry vision']];
  var STRONG = { mild: 1, slight: 1, light: 1, little: 1, dull: 1, sharp: 3, moderate: 2, bad: 3, strong: 3, severe: 3, terrible: 3, awful: 3, horrible: 3, intense: 3 };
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
    ['(?:physical therapy|pt|rehab) exercises|physical therapy|physio', 'Physical therapy'], ['play(?:ing|ed)?(?: outside)? (?:with )?(?:the |my |our )?(?:kids?|dog|nieces?|nephews?)(?: outside)?|play(?:ed|ing)(?: outside)?', 'Active play'], ['(?:went to |at )?(?:the )?gym(?: workout| session)?', 'Workout'],
    ['jump(?:ing|ed)? ?rope', 'Jump rope'], ['volley ?ball', 'Volleyball'], ['frisbee|disc golf', 'Disc golf'], ['(?:ice |roller )?skat(?:ing|ed)', 'Skating'], ['surf(?:ing|ed)', 'Surfing'], ['(?:kayak|paddle ?board|cano)(?:e|ing|ed|eing)?', 'Paddling'], ['tai ?chi', 'Tai chi'], ['bowl(?:ing|ed)', 'Bowling'], ['sledd(?:ing|ed)', 'Sledding'],
    ['(?:hot )?yoga', 'Yoga'], ['pilates', 'Pilates'], ['tennis', 'Tennis'], ['pickle ?ball', 'Pickleball'], ['basketball', 'Basketball'], ['soccer', 'Soccer'], ['golf(?:ing)?', 'Golf'], ['danc(?:e|ed|ing)', 'Dancing'], ['ski(?:ing|ed)?', 'Skiing'], ['snow ?board(?:ing|ed)?', 'Snowboarding'], ['snow ?shoe(?:ing|d)?', 'Snowshoeing'], ['climb(?:ing|ed)', 'Climbing'], ['box(?:ing|ed)', 'Boxing'], ['work(?:ed)? ?out|exercis(?:e|ed|ing)|work(?:ed|ing) out', 'Workout'], ['(?:hiit|intervals?|sprints?)(?: training| workout)?', 'HIIT']];
  var LIFTS = [['(?:barbell )?bench(?: ?press(?:ed)?)?|benched', 'Bench press'], ['(?:back )?squats?|squatted', 'Squat'], ['dead ?lifts?|dead ?lifted', 'Deadlift'], ['ohp|overhead press', 'Overhead press'], ['shoulder press', 'Shoulder press'],
    ['leg press', 'Leg press'], ['chest press', 'Chest press'], ['lat pull ?downs?|pull ?downs?', 'Lat pulldown'], ['seated rows?', 'Seated row'], ['(?:barbell |bent over )?rows?', 'Row'], ['(?:bicep |dumbbell )?curls?', 'Biceps curl'], ['leg curls?', 'Leg curl'], ['leg extensions?', 'Leg extension'],
    ['kettlebell swings?|kb swings?', 'Kettlebell swing', 1], ['goblet squats?', 'Goblet squat'], ['(?:body ?weight|air) squats?', 'Bodyweight squat', 1], ['(?:romanian dead ?lifts?|rdls?)', 'Romanian deadlift'], ['(?:dumbbell|db) (?:bench )?press(?:es)?', 'Dumbbell bench press'], ['(?:dumbbell|db) rows?', 'One-arm dumbbell row'],
    ['farmers?(?: (?:carry|carries|walks?))', 'Farmer’s carry'], ['face pulls?', 'Face pull'], ['hammer curls?', 'Hammer curl'], ['step ?-?ups?', 'Step-up', 1], ['glute bridges?', 'Glute bridge', 1], ['(?:mountain climbers?)', 'Mountain climber', 1], ['jumping jacks?', 'Jumping jack', 1], ['ab (?:wheel|roller)(?: roll ?-?outs?)?|(?:ab )?roll ?-?outs?', 'Ab wheel', 1], ['cable crunch(?:es)?', 'Cable crunch'], ['(?:hip )?abduct(?:ion|or)s?(?: machine)?', 'Hip abduction'], ['(?:hip )?adduct(?:ion|or)s?(?: machine)?', 'Hip adduction'], ['back extensions?|hyper ?-?extensions?', 'Back extension', 1], ['good mornings', 'Good morning'], ['pull ?-?overs?', 'Pullover'], ['upright rows?', 'Upright row'], ['(?:arnold )press(?:es)?', 'Arnold press'], ['clean and press(?:es)?', 'Clean and press'], ['thrusters?', 'Thruster'], ['leg raises?', 'Leg raise', 1], ['inverted rows?', 'Inverted row', 1], ['(?:chest |pec )?fl(?:y|ies|yes)|pec deck|cable cross ?overs?', 'Chest fly'], ['(?:reverse|rear delt) (?:fl(?:y|ies|yes)|raises?)', 'Reverse fly'], ['shrugs?', 'Shrug'], ['skull ?crushers?', 'Skull crusher'], ['front raises?', 'Front raise'], ['(?:bulgarian )?split squats?', 'Split squat'], ['russian twists?', 'Russian twist', 1], ['box jumps?', 'Box jump', 1],
    ['tricep(?:s)? (?:extensions?|push ?downs?)', 'Triceps extension'], ['hip thrusts?', 'Hip thrust'], ['calf raises?', 'Calf raise'], ['lateral raises?', 'Lateral raise'], ['lunges?', 'Lunge', 1], ['push ?-?ups?', 'Push-up', 1], ['pull ?-?ups?', 'Pull-up', 1], ['chin ?-?ups?', 'Chin-up', 1], ['sit ?-?ups?', 'Sit-up', 1], ['crunch(?:es)?', 'Crunch', 1], ['dips?', 'Dip', 1], ['burpees?', 'Burpee', 1]
  ].map(function (r) { return { re: new RegExp('^(?:' + r[0] + ')$'), name: r[1], body: !!r[2] }; });

  var NIGHT = [['(?:barely|hardly) slept|slept (?:terribl[ey]|awful(?:ly)?|horribl[ey])', 1, 'barely slept'], ['slept (?:badly|bad|poorly|rough)|(?:bad|poor|rough|restless) (?:night(?:s)? )?sleep|(?:bad|rough|restless) night', 2, 'restless'], ['slept (?:ok|okay|alright|fine)', 3, 'partly rested'],
    ['slept (?:(?:really|pretty|very) )?(?:well|good)|good (?:night(?:s)? )?sleep', 4, 'rested'], ['slept (?:great|amazing(?:ly)?|like a (?:baby|rock|log))|great (?:night(?:s)? )?sleep', 5, 'refreshed']].map(function (r) { return { re: new RegExp('^(?:' + r[0] + ')$'), v: r[1], word: r[2] }; });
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
      var f = { name: name, value: v, unit: unit }, clockd = r.name === 'Mile time' && Math.floor(v) + ':' + ('0' + Math.round(v % 1 * 60)).slice(-2); if (clockd) f.entered = clockd; // a mile reads 12:30, as its own sheet saves it
      return [{ type: 'metric', fields: f, label: name, detail: (/lb/.test(said) && r.name === 'Grip strength' ? m[1] + ' lb, ' : '') + (clockd || v) + (/^[/%]/.test(unit) ? '' : ' ') + unit }];
    }
    return null;
  }
  // "Incline db press", "cable curls": a lift on the list, done another way, keeps the words that say so.
  var WAYS = { db: 'dumbbell', 'smith machine': 'smith', 'one arm': 'single-arm', 'single arm': 'single-arm', 'single leg': 'single-leg' };
  function liftOf(t) {
    var L = LIFTS.filter(function (x) { return x.re.test(t); })[0]; if (L) return L;
    var m = /^((?:(?:incline|decline|flat|close grip|wide grip|seated|standing|front|hack|sumo|preacher|concentration|cable|machine|smith(?: machine)?|barbell|dumbbell|db|kettlebell|single arm|one arm|single leg|assisted|weighted|paused?|trap bar|hex bar) )+)(.+)$/.exec(t.replace(/-/g, ' ')); if (!m) return null;
    var base = m[2] === 'press' || m[2] === 'presses' ? 'bench press' : m[2], B = LIFTS.filter(function (x) { return x.re.test(base); })[0]; if (!B) return null;
    var w = m[1].trim().replace(/smith machine|one arm|single arm|single leg|\bdb\b/g, function (x) { return WAYS[x]; }), n = cap(w) + ' ' + B.name.toLowerCase();
    return { re: new RegExp('^' + n.replace(/[-’]/g, '.') + '$', 'i'), name: n, body: B.body && !/weighted|dumbbell|barbell|kettlebell/.test(w) };
  }
  // "Bench 135 for 10 155 for 8": each set at its own load.
  function ladder(p, S, us) {
    var m = /^(.*?[a-z]) ((?:\d{2,3}(?:\.\d+)? ?(?:lbs?|kgs?)? ?(?:for|x|×) ?\d{1,2}(?: reps?)?(?:,? (?:then |and )?|$)){2,})$/.exec(p.trim()); if (!m) return null;
    var list = (m[2].match(/\d{2,3}(?:\.\d+)? ?(?:lbs?|kgs?)? ?(?:for|x|×) ?\d{1,2}/g) || []).map(function (x) { var k = /^([\d.]+) ?(lbs?|kgs?)? ?(?:for|x|×) ?(\d+)$/.exec(x); return { load: +k[1], unit: k[2] || '', reps: +k[3] }; });
    var one = strength(m[1] + ' ' + list[0].load + ' ' + list[0].unit + ' for ' + list[0].reps, S, us); if (!one || !one.length || !list.every(function (x) { return x.reps > 0 && x.load > 0; })) return one && [];
    one[0].fields.sets = list.map(function (x) { return { reps: x.reps, kg: Math.round((/^k/.test(x.unit) || !x.unit && !us ? x.load : x.load / 2.20462) * 1000) / 1000 }; });
    one[0].detail = list.map(function (x) { return x.reps + ' at ' + x.load; }).join(', ') + ' ' + (/^k/.test(list[0].unit) || !list[0].unit && !us ? 'kg' : 'lb'); return one;
  }
  function strength(p, S, us) {
    var t = p.replace(/^(?:i )?(?:did|do|done|had) /, '').replace(/\b(\d{1,3})s\b/, '$1').replace(/\b(\d+) sets? (?:of|x) (\d+)(?: reps?)?\b/, '$1x$2').replace(/\b(\d+) ?[x×*] ?(\d+)(?: reps?)?\b/, '$1x$2'), sets = /\b(\d{1,3}(?:\.\d+)?)x(\d{1,3})\b/.exec(t), n = 1, reps = null, load = null, unit = '';
    var row = /\bsetsof([\d_]+)/.exec(t); if (row) { t = t.replace(row[0], ' '); row = row[1].split('_').map(Number); reps = row[0]; n = row.length; }
    if (sets) { n = +sets[1]; reps = +sets[2]; t = t.replace(sets[0], ' '); if (n > 20) { load = n; n = 1; } } // "135x8" is a load and its reps
    else if (!row) { var fr = /\b(?:for|x) ?(\d{1,3})(?: reps?)?\b|\b(\d{1,3}) reps?\b/.exec(t); if (fr) { reps = +(fr[1] || fr[2]); t = t.replace(fr[0], ' '); } }
    var w = /(?:\b(?:at|with|x)|@)? ?(?:\b|\bload)(\d{1,3}(?:\.\d+)?) ?(lbs?|pounds?|kgs?|kilos?)?\b/.exec(t);
    if (w && load === null) { load = +w[1]; unit = w[2] || ''; t = t.replace(w[0], ' '); }
    t = t.replace(/\b(?:at|with|of)\b|@/g, ' ').replace(/\s+/g, ' ').trim(); if (!t) return null;
    // "50 squats" with nothing said about a load is the bodyweight kind, even for someone who squats a bar.
    // A number that comes after is the load ("squat 225"), unless it is plural and small ("squats 30").
    if (!sets && load > 0 && reps === null && !unit && (/^squats?$/.test(t) && /^(?:(?:did|do|done|had) )?\d/.test(p) || t === 'squats' && load <= 40)) t = 'bodyweight squats';
    var past = (S && S.log || []).filter(function (e) { return e.type === 'strength' && !e.del && String(e.exercise).toLowerCase() === t; }).pop();
    var L = liftOf(t); if (!past && !L) return null;
    var name = past ? past.exercise : L.name, body = L && L.body && !unit && !(sets && load);
    if (!past) { var own = (S && S.log || []).filter(function (e) { return e.type === 'strength' && !e.del && L.re.test(String(e.exercise).toLowerCase()); }).pop(); if (own) name = own.exercise; past = own; }
    // "20 push-ups": the lone number is the reps.
    if (reps === null && body && load) { reps = load; load = null; }
    if (!(reps > 0 && reps <= 500) || !(n >= 1 && n <= 20)) return [];
    var kg = load === null ? undefined : /^k/.test(unit) || !unit && !us ? load : load / 2.20462, one = function (i) { var o = { reps: row ? row[i] : reps }; if (kg !== undefined) o.kg = Math.round(kg * 1000) / 1000; return o; }, list = [];
    for (var i = 0; i < n; i++) list.push(one(i));
    var f = { exercise: name, sets: list, mode: load === null && L && L.body ? 'bodyweight' : past && past.mode && past.mode !== 'bodyweight' ? past.mode : 'total' }; if (past && past.variant) f.variant = past.variant;
    return [{ type: 'strength', fields: f, label: name + (f.variant ? ' (' + f.variant + ')' : ''), detail: (row ? row.join(', ') + ' reps' : n + ' × ' + reps) + (load === null ? '' : ' at ' + load + ' ' + (/^k/.test(unit) || !unit && !us ? 'kg' : 'lb') + (f.mode === 'perHand' ? ' each hand' : '')) }];
  }
  // "Plank 1 minute", "3x45 second planks": sets held for a time, each a set of one.
  var HOLDS = [['side planks?', 'Side plank'], ['planks?|planked', 'Plank'], ['wall ?-?sits?', 'Wall sit'], ['dead ?-?hangs?|hang(?:ing|s)?', 'Dead hang'], ['hollow holds?', 'Hollow hold'], ['farmers? (?:carry|carries|walks?)', 'Farmer’s carry'], ['(?:suitcase|sandbag) (?:carry|carries)', 'Suitcase carry'], ['l-?sits?', 'L-sit']];
  function hold(p, us) {
    var t = p.replace(/-/g, ' ').replace(/[’']/g, ''), h = HOLDS.filter(function (r) { return new RegExp('\\b(?:' + r[0].replace(/-\?/g, '') + ')\\b').test(t); })[0]; if (!h) return null;
    // A carry holds a weight in each hand.
    var kg = null, w = /carr|walk/.test(h[0]) && /(?:\b2 ?x ?|\bwith |\bat |\b)(\d{1,3}) ?(s\b(?! )|s(?= )|lbs?\b|pounds?\b|kgs?\b|kilos?\b)(?: each(?: hand)?| per hand| dumbbells?)*/.exec(t); if (w) { kg = /^k/.test(w[2]) || w[2] === 's' && !us ? +w[1] : +w[1] / 2.20462; t = t.replace(w[0], ' '); }
    var m = /\b(?:(\d{1,2}) ?(?:x|×|sets? of|times) ?)?(?:(\d{1,2}):(\d\d)|(\d+(?:\.\d+)?|an?|half a) ?(seconds?|secs?|s|minutes?|mins?|m)\b)/.exec(t), rest = (m ? t.replace(m[0], ' ') : t).replace(new RegExp('\\b(?:' + h[0].replace(/-\?/g, '') + ')\\b'), ' ').replace(/\b(?:did|held|hold|a|an|for|each|of|my|the|i)\b/g, ' ').trim();
    if (rest) return null; if (!m) return [];
    var n = +(m[1] || 1), secs = m[2] ? +m[2] * 60 + +m[3] : (/^an?$/.test(m[4]) ? 1 : /^half/.test(m[4]) ? .5 : +m[4]) * (/^m/.test(m[5]) ? 60 : 1); if (m[5] === 'm' && +m[4] > 5 && /carr|walk/.test(h[0])) return []; /* "4x40m" is metres */ if (!(secs >= 3 && secs <= 3600 && n >= 1 && n <= 20)) return [];
    var list = []; for (var i = 0; i < n; i++) list.push(kg ? { reps: 1, secs: Math.round(secs), kg: Math.round(kg * 1000) / 1000 } : { reps: 1, secs: Math.round(secs) });
    return [{ type: 'strength', fields: { exercise: h[1], sets: list, mode: kg ? (/^F/.test(h[1]) ? 'perHand' : 'total') : 'bodyweight' }, label: h[1], detail: (n > 1 ? n + ' × ' : '') + held(Math.round(secs)) + (kg ? ' at ' + w[1] + (/^k/.test(w[2]) || w[2] === 's' && !us ? ' kg' : ' lb') + (/^F/.test(h[1]) ? ' each hand' : '') : '') }];
  }
  function held(s) { return s < 60 ? s + ' sec' : Math.floor(s / 60) + ':' + ('0' + s % 60).slice(-2); }
  /* One phrase, times already taken out. An array of entries; [] when it is one of these things but the numbers can't be
     right (so it is still never food); null when it is something else. */
  var BODY = 'knee|back|neck|joint|chest|shoulder|hip|foot|ankle|wrist|elbow|leg|arm|hand|ear|eye|tooth|muscle|jaw|side|heel|toe|finger',
    NEVER = new RegExp('^(?:(?:glucose|blood sugar)(?! ?(?:tab|gel|syrup|drink|shot|chew)).*\\d|(?:(?:hb ?)?a1c|hemoglobin|ldl|hdl|triglycerides?|apo ?b|temp(?:erature)?|fever|heart rate|resting (?:pulse|hr)|blood oxygen|sp?o2|peak ?flow|grip strength|body ?fat)\\b.*\\d|(?:pulse|ketones?|oxygen|cholesterol)' + IS + '\\d|(?:(?:left|right|lower|upper) )?(?:' + BODY + ')s? ?(?:pain|aches?|hurts?|is sore)\\b(?! (?:pill|med|reliev))|(?:pooped|peed|brushed|flossed|vomited|threw up|passed out|fainted)\\b)');
  function read(p, S, us) { var x = read1(p, S, us); return x || !NEVER.test(String(p || '').toLowerCase().replace(/^(?:i |my |log |logged )+/, '')) ? x : []; }
  function read1(p, S, us) {
    var m, x; p = String(p || '').toLowerCase().replace(/^(?:and |so |also |just |i |ive |im |log |logged |add |my |we )+/, '').replace(/ (?:today|tonight|this morning|just now|now)$/, '').replace(/\s+/g, ' ').trim();
    if (!p) return null;
    if ((x = number(p, S))) return x;
    // "180.4" alone is a weight when it is near the last one.
    if (/^\d{2,3}(?:\.\d)?$/.test(p)) {
      var lw = (S && S.log || []).filter(function (e) { return e.type === 'weight' && !e.del && e.kg > 0; }).sort(function (a, b) { return a.at < b.at ? 1 : -1; })[0], k1 = us ? +p / 2.20462 : +p;
      if (lw && Math.abs(k1 - lw.kg) <= lw.kg * .05) return [{ type: 'weight', fields: { kg: Math.round(k1 * 1000) / 1000 }, label: 'Weight', detail: p + (us ? ' lb' : ' kg') }];
    }
    if (/^(?:9[6-9]\.\d|10[0-4]\.\d)$/.test(p)) return number('temp ' + p, S); // no weight near it: a temperature
    if (/^(?:flew|flying|trip|road ?trip)(?: (?:to|home|back|from)(?: .+)?)?$/.test(p)) return [{ type: 'dailyTag', fields: { name: 'Travel', status: 'yes' }, label: 'Travel', detail: 'tag' }];
    if (/^(?:(?:ate|had) )?(?:a )?late (?:dinner|supper|meal)$/.test(p)) return [{ type: 'dailyTag', fields: { name: 'Ate late', status: 'yes' }, label: 'Ate late', detail: 'tag' }];
    if (/^(?:(?:got|some|in|the|was|sat) )*(?:sun(?:light|shine)?|outside|outdoors|time outside)\b/.test(p) && mins(p) >= 1 && mins(p) <= 900 && !p.replace(/\d+(?:\.\d+)?|\b(?:got|some|in|the|was|sat|sun(?:light|shine)?|outside|outdoors|time|for|half|an?|minutes?|mins?|hours?|hrs?)\b|-/g, '').trim()) return [{ type: 'dailyTag', fields: { name: 'Time outside', status: 'yes', timed: true, min: mins(p) }, label: 'Time outside', detail: mins(p) + ' min' }];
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
      var k = { energy: 'energy', stress: 'stress', mood: 'score' }[m[1]] || 'sore', v = +m[2]; if (v > 10) return []; if (m[3] === '10' || v > 5) v = Math.max(1, Math.round(v / 2)); // out of ten, shown as its place out of five
      x = { type: 'mood', fields: {}, label: 'Check-in', detail: m[1] + ' ' + v + ' of 5' }; x.fields[k] = v; return [x];
    }
    // "Good day", "rough day so far": how the day is going.
    if ((m = /^(?:(?:having|had|its|it was|today (?:is|was)) )?(?:been )?(?:a |an )?(?:(?:really|very|pretty|so) )?(awful|terrible|horrible|rough|bad|hard|okay|ok|decent|good|great|amazing|fantastic) day(?: so far| overall)?$/.exec(p))) {
      var g = { awful: 1, terrible: 1, horrible: 1, rough: 2, bad: 2, hard: 2, okay: 3, ok: 3, decent: 3, good: 4, great: 5, amazing: 5, fantastic: 5 }[m[1]];
      return [{ type: 'mood', fields: { score: g }, label: 'Check-in', detail: 'mood ' + g + ' of 5' }];
    }
    if ((m = /^(?:(?:very|really|super|pretty) )?(low|high|no|lots of|great|good|bad) (energy|stress|mood)(?: (?:day|today))?$/.exec(p) || (m = /^(energy|stress|mood)(?: (?:is|was))? (?:(?:very|really|super|pretty) )?(low|high|great|good|bad)(?: today)?$/.exec(p)) && [0, m[2], m[1]])) {
      var lv = { low: 2, no: 1, high: 4, 'lots of': 5, great: 5, good: 4, bad: 2 }[m[1]], hi = {}; if (m[2] === 'stress') lv = { low: 2, no: 1, high: 4, 'lots of': 5 }[m[1]]; if (!lv) return [];
      hi[m[2] === 'mood' ? 'score' : m[2]] = lv; return [{ type: 'mood', fields: hi, label: 'Check-in', detail: m[2] + ' ' + lv + ' of 5' }];
    }
    if ((m = /^(loose|watery|runny|hard) (?:stools?|poop|bm)$/.exec(p))) { var bt = { loose: 6, watery: 7, runny: 7, hard: 1 }[m[1]]; return [{ type: 'stool', fields: { bristol: bt }, label: 'Bowel movement', detail: 'type ' + bt }]; }
    // "Sore legs", "quads are sore": a symptom by that name.
    if ((m = /^(?:(?:have|got|had|my|feel|feeling|really|very|pretty|super|still|a bit|a little) )*(?:sore|achy|aching) ((?:lower |upper |whole )?(?:legs?|quads?|hamstrings?|calves|calf|thighs?|glutes?|butt|arms?|biceps?|triceps?|shoulders?|chest|back|abs|core|neck|knees?|feet|foot|ankles?|hips?|wrists?|elbows?|hands?|muscles|body))(?: (?:after|from|since) .+)?$/.exec(p) || /^(?:my )?((?:lower |upper |whole )?(?:legs?|quads?|hamstrings?|calves|calf|thighs?|glutes?|butt|arms?|biceps?|triceps?|shoulders?|chest|back|abs|core|neck|knees?|feet|foot|ankles?|hips?|wrists?|elbows?|hands?|muscles|body)) (?:(?:is|are|feel|feels|still|really|very|pretty|super|so|a bit|a little) )*(?:sore|achy|aching)(?: (?:after|from|since) .+)?$/.exec(p))) return [{ type: 'symptom', fields: { name: 'Sore ' + m[1], area: 'general' }, label: 'Sore ' + m[1], detail: 'symptom' }];
    var sev = null, s = p.replace(/^(?:have|got|had|having|feel|feeling|felt)(?: (?:a|an|some))? /, '').replace(/^(?:a |an |some )/, '').replace(/^(?:(?:really|very|pretty|kind of|a) )*(mild|slight|light|little|dull|moderate|bad|strong|sharp|severe|terrible|awful|horrible|intense) /, function (a, w) { sev = STRONG[w]; return ''; }).replace(/^(?:really|very|kind of) /, '');
    // "Stomach ache 3/10" is how strong it is; "headache after coffee" is the headache, with the rest left off.
    s = s.replace(/ (10|[1-9])(?: ?(?:\/|out of) ?10)?$/, function (a, v) { sev = +v <= 3 ? 1 : +v <= 6 ? 2 : 3; return ''; }).replace(/ (?:(?:after|since|before|from|during|while)(?: .+)?|all (?:day|night|morning|afternoon|evening)|for (?:\d+|an?|a few|a couple(?: of)?|half an) (?:minutes?|mins?|hours?|hrs?|days?))$/, '');
    if ((x = SYMPTOMS.filter(function (r) { return r.re.test(s); })[0]) && /^(?:Swelling|Numbness)$/.test(x.name) && (m = /\b(head|face|lip|tongue|throat|neck|shoulder|arm|elbow|wrist|hand|finger|thumb|back|hip|leg|thigh|knee|shin|calf|ankle|foot|feet|toe)(s?)\b/.exec(s))) x = { name: (x.name === 'Swelling' ? 'Swollen ' : 'Numb ') + m[0] };
    if (x) return [{ type: 'symptom', fields: { name: x.name, area: 'general', severity: sev || undefined }, label: x.name, detail: 'symptom' + (sev ? ', ' + ['', 'mild', 'moderate', 'strong'][sev] : '') }];
    if ((m = /^(?:my )?((?:left |right |lower |upper )?(?:shoulder|hip|foot|ankle|wrist|elbow|leg|arm|hand|finger|thumb|heel|toe|ear|rib|side|shin|calf|hamstring|quad|groin|muscle)) ?(?:pain|aches?|hurts?)$/.exec(s))) return [{ type: 'symptom', fields: { name: cap(m[1]) + ' pain', area: 'general', severity: sev || undefined }, label: cap(m[1]) + ' pain', detail: 'symptom' + (sev ? ', ' + ['', 'mild', 'moderate', 'strong'][sev] : '') }];
    if ((x = EYES.filter(function (r) { return r[0].test(s); })[0])) return [{ type: 'symptom', fields: { name: x[1], area: 'eye', side: 'both', severity: sev || undefined }, label: x[1], detail: 'symptom, eyes' }];
    if (/^(?:used |put in |took )?(?:my )?eye ?drops?$/.test(p)) return [{ type: 'eye', fields: { care: 'drops', side: 'both' }, label: 'Eye drops', detail: 'both eyes' }];
    if (/^(?:did |used )?(?:a )?warm compress(?:es)?$/.test(p)) return [{ type: 'eye', fields: { care: 'compress', side: 'both' }, label: 'Warm compress', detail: 'both eyes' }];
    var t = p, steps = [], names = []; ORAL.forEach(function (o) { var u = t.replace(o[0], ' '); if (u !== t) { steps.push(o[1]); names.push(o[2]); t = u; } });
    if (steps.length && !t.replace(/\b(?:and|used|my|teeth|did)\b/g, '').trim()) return [{ type: 'oral', fields: { steps: steps }, label: 'Oral care', detail: names.join(', ') }];
    if (/^(?:(?:went|had|took) )?(?:a )?(?:poop(?:ed)?|bowel movement|bm|number (?:two|2))$/.test(p)) return [{ type: 'stool', fields: { via: 'tap' }, label: 'Bowel movement', detail: 'no type' }];
    if ((m = /^(?:(?:went|had|took) )?(?:a )?(?:type ([1-7])(?: (?:poop|stool|bowel movement|bm))?|(?:poop|stool|bowel movement|bm) type ([1-7]))$/.exec(p))) return [{ type: 'stool', fields: { bristol: +(m[1] || m[2]) }, label: 'Bowel movement', detail: 'type ' + (m[1] || m[2]) }];
    if ((m = /^(clear|(?:pale|light|dark)(?: yellow)?|yellow|amber) (?:pee|urine)$/.exec(p))) { var sh = { clear: 1, pale: 2, 'pale yellow': 2, light: 2, 'light yellow': 2, yellow: 4, 'dark yellow': 6, dark: 7, amber: 7 }[m[1]]; return [{ type: 'urine', fields: { color: sh }, label: 'Urination', detail: 'shade ' + sh + ' of 8' }]; }
    if (/^(?:(?:went|had|took) )?(?:a )?(?:pee(?:d)?|urinat(?:ed|ion)|number (?:one|1))$/.test(p)) return [{ type: 'urine', fields: { via: 'tap' }, label: 'Urination', detail: 'no shade' }];
    if ((m = /^(?:(?:did|some) )?(?:(box|slow|4[- ]7[- ]8|sigh) (?:breathing|breaths?|breathwork)|(4[- ]7[- ]8))\b/.exec(p)) && mins(p) >= 0.1 && mins(p) <= 120) return [{ type: 'breath', fields: { pattern: (m[1] || m[2]).replace(/ /g, '-'), min: mins(p) }, label: 'Breathing', detail: (m[1] || m[2]).replace(/ /g, '-') + ', ' + mins(p) + ' min' }];
    // "Good mood" is "feeling good". A feeling in one word is read in voice.js.
    if ((m = /^(?:(?:very|so|really|pretty|super) )*(great|good|ok|okay|bad|awful|terrible) mood$/.exec(p))) { var mv = { great: 5, good: 4, ok: 3, okay: 3, bad: 2, awful: 1, terrible: 1 }[m[1]]; return [{ type: 'mood', fields: { score: mv }, label: 'Check-in', detail: 'mood ' + mv + ' of 5' }]; }
    // How the night was, in the check-in's own five words.
    if ((x = NIGHT.filter(function (r) { return r.re.test(p); })[0])) return [{ type: 'mood', fields: { sleepFeel: x.v }, label: 'Check-in', detail: 'sleep: ' + x.word }];
    if (/^(?:traveled|travelled|traveling|travelling)$/.test(p)) return [{ type: 'dailyTag', fields: { name: 'Travel', status: 'yes' }, label: 'Travel', detail: 'tag' }];
    if (/^sore ribs?$/.test(p)) return [{ type: 'symptom', fields: { name: 'Sore ribs', area: 'general' }, label: 'Sore ribs', detail: 'symptom' }]; // never a plate of ribs
    // Said often, and kept somewhere else in Lumen: never a food, and nothing to guess the size of.
    if (/^(?:(?:used |put on |applied )?(?:my )?(?:moisturi[sz]er?|moisturi[sz]ed|lotion|sunscreen|skin ?care(?: routine)?)|vap(?:e|ed|ing)|fast(?:ed|ing)(?: .*)?|(?:movie|game|date|poker|trivia|girls|guys) night(?: (?:with|at) .+)?|(?:army |my )?(?:pt|fitness) test|acft|hrv .*|(?:in bed|asleep|went to bed|woke up|up|lights out|phone (?:off|away|down))(?: (?:at|by) .*)?|(?:took |had )?(?:a )?(?:(?:hot|quick|long) )?(?:shower|bath)(?:ed)?|foam ?roll(?:ed|ing|er)?(?: .*)?|(?:did |my )*red ?light(?: therapy)?(?: .*)?|(?:read|reading)(?: (?:a |my )?book)?|(?:late|early) (?:dinner|lunch|breakfast)(?: at .*)?|(?:great|good|bad|hard|easy|tough) workout|took the stairs|(?:delete|undo|remove|cancel|erase|change|edit) .+|(?:did |done )?\d+ sets? of [a-z -]+(?: (?:at |load)\d+)?)$/.test(p)) return [];
    if (/^(?:height \d|(?:(?:started|start|got|getting|having|on|ended|finished) )?(?:my |the |a )?period(?: (?:started|ended|came|today|is .*))?$|meditat(?:ed|ing)|breathing|breathwork|slept|napped|4[- ]7[- ]8|(?:very |so |really )?(?:tired|exhausted|stressed|anxious)$)/.test(p)) return [];
    var min = mins(p);
    x = TIMED.filter(function (r) { return r[0].test(p) && !p.replace(r[0], ' ').replace(/\d+(?:\.\d+)?|\b(?:half|an?|for|in|the|of|did|had|took|minutes?|mins?|hours?|hrs?)\b|-/g, ' ').trim(); })[0];
    if (x) return min >= 1 && min <= 600 ? [{ type: 'metric', fields: { name: x[1], value: min, unit: 'min' }, label: x[1], detail: min + ' min' }] : [{ type: 'metric', fields: { name: x[1], unit: 'min' }, label: x[1], detail: 'how long?', needs: 'value', ask: 'Add the minutes' }];
    x = GAMES.filter(function (r) { var re = new RegExp('\\b(?:' + r[0] + ')(?![\\w-])'); return re.test(p) && !p.replace(re, ' ').replace(/\d+(?:\.\d+)?|\b(?:half|an?|for|in|the|of|did|had|went|played|some|class|session|minutes?|mins?|hours?|hrs?|my|our|at|about|around|like|hard|quick|long|outside|doing|with)\b|-/g, ' ').trim(); })[0];
    if (x) {
      // "Yoga 30": a number alone after an exercise is its minutes.
      if (!min) { var lone = /^[^\d]+ (\d{1,3})$/.exec(p); if (lone && +lone[1] >= 5) min = +lone[1]; }
      return min >= 1 && min <= 900 ? [{ type: 'workout', fields: { name: x[1], min: min }, label: x[1], detail: min + ' min' }] : [{ type: 'workout', fields: { name: x[1] }, label: x[1], detail: 'how long?', needs: 'min', ask: 'Add the minutes' }];
    }
    if ((x = hold(p, us))) return x;
    return ladder(p, S, us) || strength(p, S, us);
  }
  /* Put right before the clock times are read: "at 135" after a lift is the weight, not 1:35, and "waist 34 hips 40" or "mood 4
     stress 2" are two things. */
  var LIFT = '(?:bench(?:ed)?|press|squats?|squatted|dead ?lifts?|rows?|curls?|pull ?downs?|lunges?|thrusts?|raises?|\\d{1,2} ?(?:x|×|sets? (?:of|x)) ?\\d{1,3}(?: reps?)?|for \\d{1,3}(?: reps?)?|\\d+ reps)',
    PARTS = '(?:mood|energy|stress|soreness|waist|hips?|chest|neck|thighs?|cal(?:f|ves)|biceps?|upper arms?|body ?fat|bp|pulse|temp(?:erature)?|oxygen|spo2|ldl|hdl|triglycerides|a1c|glucose|weight)';
  // "Push-ups 20, 10, 8", "leg press 180 lb 10 10 8": the sets one after another, kept together as one word.
  var NAMES = LIFTS.map(function (l) { return l.re.source.slice(4, -2); }).join('|'),
    ROW = new RegExp('\\b(' + NAMES + ')(?: of|:)?((?: (?:at )?\\d{1,3}(?:\\.\\d+)? ?(?:lbs?|pounds?|kgs?|kilos?),?)?) (\\d{1,3}(?:(?: ?, ?and | and | ?[,/] ?| )\\d{1,3})+)(?: reps?)?(?: (?:at|@|with) ?(\\d{2,3}(?:\\.\\d+)?)(?: ?(lbs?|pounds?|kgs?|kilos?))?)?(?= *(?:$|[.;]|, ?[a-z]|and [a-z]|at \\d|yesterday|this |last ))', 'g');
  function rowOf(m, name, load, list, at, unit) {
    var r = list.match(/\d+/g).map(Number), l = load.replace(/at |,/g, '').trim(), body = LIFTS.some(function (x) { return x.body && x.re.test(name); });
    if (at && !(+at > 12 && (unit || !body))) return m;
    if (at) l = at + ' ' + (unit || ''); else if (!l && !body && r[0] >= 45 && r.length > 2) l = String(r.shift());
    if (!body && r.some(function (n) { return n > 50; }) || r.length < 2 || r.length > 20 || r.some(function (n) { return !n; })) return m;
    return name + ' setsof' + r.join('_') + (l ? ' load' + l.trim() : '');
  }
  // "Bench press 135 for 10, 10, 8": the weight first, then the sets one after another.
  var ROW2 = new RegExp('\\b(' + NAMES + ')(?: (?:at|@|with))? (\\d{2,3}(?:\\.\\d+)?) ?(lbs?|pounds?|kgs?|kilos?)?,? (?:for|x|×) ?(\\d{1,3}(?:(?: ?, ?and | and | ?[,/] ?| )\\d{1,3})+)(?: reps?)?(?= *(?:$|[.;]|, ?[a-z]|and [a-z]|at \\d|yesterday|this |last ))', 'g');
  function rows(raw) {
    return raw.replace(ROW2, function (m, name, at, unit, list) { var r = list.match(/\d+/g).map(Number); return +at > 12 && r.length <= 20 && r.every(function (n) { return n > 0 && n <= 50; }) ? name + ' setsof' + r.join('_') + ' load' + at + (unit ? ' ' + unit : '') : m; }).replace(ROW, rowOf);
  }
  function mark(raw) {
    // "Yard work from 2 to 3:30" is when it started and how long it took.
    raw = raw.replace(/\b(?:from )(\d{1,2})(?::([0-5]\d))? ?([ap]m)? ?(?:to|until|till|-) ?(\d{1,2})(?::([0-5]\d))? ?([ap]m)?(?= *(?:$|[,;.]|today|yesterday|this |and ))/g, function (m, a, am, ap, b, bm, bp) {
      var s0 = +a % 12 * 60 + (+am || 0), e0 = +b % 12 * 60 + (+bm || 0), x = ap || bp && (e0 > s0 ? bp : bp === 'pm' ? 'am' : 'pm') || '', len = (e0 - s0 + 720) % 720;
      return a < 1 || a > 12 || b < 1 || b > 12 || !len ? m : 'for ' + len + ' minutes at ' + a + ':' + (am || '00') + (x ? ' ' + x : '');
    });
    // "Went for a run, 3 miles in 28 minutes" is one run.
    raw = raw.replace(/\b(run|ran|jog(?:ged)?|walk(?:ed)?|hiked?|bike ride|biked|rode|swam|swim|treadmill|elliptical|row(?:ed)?|ruck(?:ed)?)\b((?: [a-z]+){0,3}),? *[,:-]? (?=(?:about |for )?\d+(?:\.\d+)? ?(?:miles?|mi|km|k|minutes?|mins?)\b)/g, '$1$2 ')
      .replace(/(\d ?(?:miles?|mi|km|k)),? (?:in|,)? ?(?=\d+(?:\.\d+)? ?(?:minutes?|mins?|hours?|hrs?)\b)/g, '$1 ').replace(/(\d ?(?:minutes?|mins?)), (?=\d+(?:\.\d+)? ?(?:miles?|mi|km)\b)/g, '$1 ');
    // "Weight this morning 182.4" is "weight 182.4 this morning"; "two 10 minute walks" are 20 minutes of it.
    raw = raw.replace(/\b(weigh(?:t|ed)?)(?: in)? (this morning|today|tonight|yesterday(?: morning)?|last night)(?: was| is| at|:)? (\d{2,3}(?:\.\d+)?)( ?(?:lbs?|pounds?|kgs?|kilos?))?\b(?! ?(?:\/|over|[ap]m))/g, '$1 $3$4 $2')
      .replace(/\b(two|three|four|[2-4]) (\d{1,3})[ -]?(?:minutes?|mins?) (walk|run|jog|hike|swim|ride|bike ride)s\b/g, function (m, a, b, w) { return ({ two: 2, three: 3, four: 4 }[a] || +a) * b + ' minute ' + w; })
      // "5k run 28:30", "ran 3 miles in 27:15": how long it took, not a time of day.
      .replace(/\b((?:ran |walked |jogged )?(?:a )?(\d+(?:\.\d+)?) ?(k|km|kilometers?|mi|miles?)(?: (?:run|walk|jog|race))?)( in| time)?:? (\d{1,3}):([0-5]\d)\b(?! ?[ap]m)/g, function (m, a, n, u, w, x, y) { var t = +x + y / 60, per = t / (/^k/.test(u) ? n / 1.609 : n); return (w || +x > 12) && per >= 4 && per <= 40 ? a + ' ' + Math.round(t) + ' minutes' : m; });
    // "Pulse 58 bp 118/76" is two readings. "Down to 180.5" is a weight.
    raw = raw.replace(/\b(pulse|heart rate|oxygen|spo2|temp) (\d{2,3}(?:\.\d)?) (?=bpread)/g, '$1 $2, ').replace(/^ ?(?:im |i am )?(?:back )?(?:down|up) to (\d{3}(?:\.\d+)?)(?: ?(lbs?|pounds?|kgs?|kilos?))?(?= *$| (?:today|this morning))/, function (m, a, u) { return 'weight ' + a + (u ? ' ' + u : ''); });
    // "A nap at 2 for 45 minutes": how long first, so the hour is read as the time of day.
    raw = raw.replace(/ (at (?:1[0-2]|0?[1-9])(?::[0-5]\d)?(?: ?[ap]m)?) for ((?:about |around )?(?:half an hour|an hour|\d+(?:\.\d+)? ?(?:hours?|hrs?|minutes?|mins?)))(?= *(?:$|[,;.]|and |with ))/g, ' for $2 $1');
    // Who was there is not something to log.
    raw = raw.replace(/\b((?:movie|game|date|poker|trivia) night) with (?:my )?[a-z]+(?: and [a-z]+)?(?= *(?:$|[,;.]))/g, '$1').replace(/^(?:me and [a-z]+|[a-z]+ and (?:i|me)) (?=(?:went|ran|swam|walked|hiked|biked|jogged|played|lifted)\b)/, 'i ');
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
    var t = String(text || '').trim(), m = /^(?:journal|diary|note)(?: entry| that| to (?:my)?self)?(?:\s*[:,-]\s*|\s+)(.{3,})$/is.exec(t);
    if (m) return { type: 'note', fields: { kind: 'note', text: cap(m[1]) }, label: 'Journal', detail: m[1].slice(0, 80) };
    m = /^(?:gratitude\s*[:,-]?\s*|(?:i['’]?m |i am |im )?(?:feeling )?(?:so )?(?:grateful|thankful) (?:for |that )?)(.{2,})$/is.exec(t);
    return m ? { type: 'note', fields: { kind: 'gratitude', text: cap(m[1]) }, label: 'Gratitude', detail: m[1].slice(0, 80) } : null;
  }
  /* A lab report in one go: "blood work Dec 3: LDL 104, HDL 52, A1c 5.3". Two results or more, or one with a date or
     after the words "blood work". Every word has to be understood, a name, a number, a unit or the date, or the line is read the usual way.
     The names and units are the ones the Labs page knows; a number that can't be that test is left alone too. */
  var LAB = [
    ['(?:serum |random )?(?:blood )?(?:glucose|sugar)', 'Glucose', 'mg/dL', 30, 600, ['mmol/L', 1.7, 29]], ['fasting (?:blood )?(?:glucose|sugar)|fbg', 'Fasting glucose', 'mg/dL', 30, 600, ['mmol/L', 1.7, 29]], ['(?:fasting )?insulin', 'Fasting insulin', 'µIU/mL', 0.2, 300],
    ['(?:hemoglobin |hb ?|hgb ?)?a1c', 'HbA1c', '%', 3, 20], ['non[- ]?hdl(?:[- ]c)?(?: cholesterol)?', 'Non-HDL cholesterol', 'mg/dL', 20, 500, ['mmol/L', 0.5, 13]], ['ldl(?:[- ]c)?(?: cholesterol| chol)?', 'LDL-C', 'mg/dL', 10, 500, ['mmol/L', 0.3, 9.9]], ['hdl(?:[- ]c)?(?: cholesterol| chol)?', 'HDL-C', 'mg/dL', 5, 200, ['mmol/L', 0.2, 4.9]],
    ['triglycerides?|trigs?|tg', 'Triglycerides', 'mg/dL', 20, 2000, ['mmol/L', 0.2, 19]], ['(?:total )?(?:cholesterol|chol)', 'Total cholesterol', 'mg/dL', 50, 600, ['mmol/L', 1, 15]], ['apo ?-?b', 'ApoB', 'mg/dL', 10, 300], ['lp ?\\(?a\\)?|lipoprotein ?\\(?a\\)?', 'Lp(a)', 'nmol/L', 1, 600],
    ['(?:hs-?|hs )?crp', 'hs-CRP', 'mg/L', 0.1, 300], ['e?gfr', 'eGFR', 'mL/min/1.73m²', 5, 150], ['creatinine', 'Creatinine', 'mg/dL', 0.2, 15], ['alt', 'ALT', 'U/L', 3, 2000], ['ast', 'AST', 'U/L', 3, 2000], ['tsh', 'TSH', 'mIU/L', 0.01, 150],
    ['(?:vitamin |vit )d(?: ?3)?(?: 25[- ]?oh)?', 'Vitamin D (25-OH)', 'ng/mL', 4, 200], ['(?:vitamin |vit )?b ?-?12', 'Vitamin B12', 'pg/mL', 80, 3000], ['ferritin', 'Ferritin', 'ng/mL', 2, 3000], ['ha?emoglobin|hgb|hb', 'Hemoglobin', 'g/dL', 4, 25], ['(?:total )?testosterone', 'Testosterone, total', 'ng/dL', 5, 2000]
  ].map(function (r) { return { re: new RegExp('^(?:' + r[0] + ')(?= |:|=|$)'), name: r[1], unit: r[2], lo: r[3], hi: r[4], alt: r[5] }; });
  var MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'], MNAME = '(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?';
  // The day printed on the report, never one still to come: without a year, the latest one that has been.
  function labDay(s, today) {
    var m, mo, d, y; if (!today) return null;
    if ((m = new RegExp('^' + MNAME + ' (\\d{1,2})(?:st|nd|rd|th)?(?:,? (20\\d\\d))?(?=$|[ ,:;])').exec(s))) { mo = MON.indexOf(m[1]) + 1; d = +m[2]; y = m[3]; }
    else if ((m = new RegExp('^(\\d{1,2})(?:st|nd|rd|th)? (?:of )?' + MNAME + '(?: (20\\d\\d))?(?=$|[ ,:;])').exec(s))) { mo = MON.indexOf(m[2]) + 1; d = +m[1]; y = m[3]; }
    else if ((m = /^(\d{1,2})\/(\d{1,2})(?:\/(20)?(\d\d))?(?=$|[ ,:;])/.exec(s))) { mo = +m[1]; d = +m[2]; y = m[4] && '20' + m[4]; }
    else if ((m = /^(yesterday|today)(?=$|[ ,:;])/.exec(s))) return { n: m[0].length, day: m[1] === 'today' ? today : new Date(Date.parse(today + 'T00:00:00Z') - 864e5).toISOString().slice(0, 10) };
    else return null;
    var of = function (yy) { var t = yy + '-' + ('0' + mo).slice(-2) + '-' + ('0' + d).slice(-2), x = new Date(t + 'T00:00:00Z'); return isFinite(x) && x.toISOString().slice(0, 10) === t ? t : ''; };
    var day = of(y || today.slice(0, 4)); if (!y && (!day || day > today)) day = of(today.slice(0, 4) - 1);
    return day && day <= today ? { n: m[0].length, day: day } : null;
  }
  function panel(text, S, now) {
    var s = String(text || '').toLowerCase().replace(/[’']/g, '').replace(/\s+/g, ' ').trim().replace(/[.!]$/, ''), today = now ? String(now).slice(0, 10) : '', m, out = [], day = '', fasting = false, said = false, i, r, x, hit, v, unit, su, raw;
    if (!/\d/.test(s)) return null;
    while (s) {
      if ((m = /^(?:[,;:.&+-]|and(?= )|my(?= )|(?:from|on|for|the|results?|were|was|got|back|i|a|showed?|says?)(?=[ :,]))+ */.exec(s)) && m[0]) { s = s.slice(m[0].length); continue; }
      if ((m = /^(?:blood ?(?:work|test|panel|tests)|labs?(?: results?| work)?|lipid panel|lipids|cholesterol (?:panel|test))(?=$|[ :,])/.exec(s))) { said = true; s = s.slice(m[0].length).trim(); continue; }
      if ((m = /^fasting(?= (?:blood ?work|labs?|blood test|results?|lipid))|^\(?fast(?:ing|ed)\)?(?=$|,)/.exec(s))) { fasting = true; s = s.slice(m[0].length).trim(); continue; }
      if ((x = labDay(s, today))) { if (day && day !== x.day) return null; day = x.day; s = s.slice(x.n).trim(); continue; }
      hit = null; for (i = 0; i < LAB.length && !hit; i++) if ((m = LAB[i].re.exec(s)) && (!hit || m[0].length > hit[1].length)) hit = [LAB[i], m[0]];
      if (!hit) return null;
      r = hit[0]; raw = s.slice(hit[1].length); m = /^ ?[:=]? ?(?:(?:is|was|of|at|level|came back(?: at)?) ?)*(\d+(?:\.\d+)?)(?: ?(%|percent|mg\/?dl|mmol(?:\/l)?|nmol(?:\/l)?|ng\/?(?:ml|dl)|pg\/?ml|mg\/?l|g\/?dl|[mµu]?i?u\/?m?l))?(?=$|[ ,;:.)])/.exec(raw); if (!m) return null;
      v = +m[1]; unit = r.unit; su = m[2] || '';
      if (/^mmol/.test(su) || !(v >= r.lo && v <= r.hi)) { if (r.alt && v >= r.alt[1] && v <= r.alt[2] && (!su || /^mmol/.test(su))) unit = r.alt[0]; else return null; }
      else if (su && su !== 'percent' && su.replace(/\W/g, '') !== unit.toLowerCase().replace(/\W/g, '') && !/^[mµu]?i?u/.test(su)) return null;
      if (out.some(function (o) { return o.fields.name === r.name; })) return null;
      out.push({ type: 'metric', fields: { name: r.name, value: v, unit: unit }, label: r.name, detail: v + (unit === '%' ? '' : ' ') + unit }); s = raw.slice(m[0].length).trim();
    }
    if (!out.length || out.length < 2 && !said && (!day || /\b(?:yesterday|today)\b/.test(text.toLowerCase()))) return null;
    out.forEach(function (o) { if (fasting && o.fields.name === 'Glucose') o.fields.name = o.label = 'Fasting glucose'; if (day && day !== today) { o.at = day + 'T12:00'; o.about = true; } });
    return out;
  }
  /* A medicine that isn't on the list, for a headache or a cold: its name as said, and the amount. A small number is how many,
     a larger one the milligrams. Nothing here is advice, and nothing is added to the list. */
  var PILLS = /^(?:ibuprofen|advil|motrin|tylenol|acetaminophen|aspirin|aleve|naproxen|excedrin|benadryl|zyrtec|claritin|allegra|pepto|tums|sudafed|mucinex|dayquil|nyquil|melatonin|pepcid|imodium|dramamine|amoxicillin|azithromycin|prednisone|flonase|nasacort|afrin|xyzal|robitussin|theraflu|lactaid|miralax|unisom|zzzquil|dulcolax|famotidine|omeprazole|prilosec|nexium|loratadine|cetirizine|diphenhydramine|pseudoephedrine|loperamide|guaifenesin|lexapro|escitalopram|zoloft|sertraline|prozac|fluoxetine|celexa|citalopram|paxil|paroxetine|wellbutrin|bupropion|cymbalta|duloxetine|effexor|venlafaxine|trazodone|buspirone|buspar|hydroxyzine|mirtazapine|remeron|abilify|aripiprazole|seroquel|quetiapine|lamictal|lamotrigine|lithium|gabapentin|neurontin|pregabalin|lyrica|topiramate|topamax|xanax|ativan|klonopin|valium|ambien|lunesta|zolpidem|adderall|vyvanse|ritalin|concerta|strattera|atomoxetine|methylphenidate|modafinil|guanfacine|clonidine|metformin|glipizide|insulin|jardiance|farxiga|januvia|levothyroxine|synthroid|liothyronine|lipitor|crestor|zocor|amlodipine|norvasc|hydrochlorothiazide|hctz|furosemide|lasix|spironolactone|eliquis|xarelto|warfarin|plavix|clopidogrel|singulair|montelukast|albuterol|ventolin|symbicort|advair|breo|finasteride|propecia|dutasteride|minoxidil|tamsulosin|flomax|viagra|sildenafil|cialis|tadalafil|doxycycline|keflex|cephalexin|augmentin|cipro|bactrim|valtrex|valacyclovir|acyclovir|paxlovid|tamiflu|meloxicam|mobic|celebrex|diclofenac|voltaren|cyclobenzaprine|flexeril|methocarbamol|robaxin|tizanidine|tramadol|oxycodone|percocet|hydrocodone|vicodin|norco|codeine|colchicine|allopurinol|methotrexate|humira|naltrexone|estradiol|progesterone|testosterone|medrol|methylprednisolone|dexamethasone|zofran|ondansetron|imitrex|nurtec|ubrelvy|midol|rolaids|gaviscon|protonix|zantac|colace|senna|benefiber|simethicone|beano|bonine|meclizine|nicorette|dimetapp|coricidin|delsym|vicks|sucralfate|gasx|[a-z]{3,}(?:pril|sartan|statin|olol|prazole|cillin|mycin|oxetine|triptan|cycline|conazole|floxacin|gliptin|flozin|azepam|azolam|tadine|tidine|caine))$/;
  var OTC = /^(?:ibuprofen|advil|motrin|tylenol|acetaminophen|aspirin|aleve|naproxen|excedrin|benadryl|zyrtec|claritin|allegra|pepto|tums|sudafed|mucinex|dayquil|nyquil|pepcid|imodium|dramamine|unisom|lactaid|rolaids|midol|albuterol|insulin|gasx|beano)$/;
  // The same for a vitamin or supplement that isn't on the list. A number with no unit is left alone: 400 of what?
  var EXTRA = [['(?:vitamin )?b ?-?12 (?:shot|injection)', 'B12 shot', 'shot'], ['bcaas?|branched[- ]chain aminos?', 'BCAA', 'scoop'], ['multi ?-?vitamins?|daily vitamins?', 'Multivitamin'], ['vitamin d ?3?|d3', 'Vitamin D'], ['vitamin c', 'Vitamin C'], ['vitamin e', 'Vitamin E'], ['vitamin k ?2?', 'Vitamin K'], ['(?:vitamin )?b ?-?12', 'Vitamin B12'], ['(?:vitamin )?b ?-?complex', 'B complex'],
    ['(?:magnesium|mag)(?: glycinate| citrate| threonate)?', 'Magnesium'], ['zinc', 'Zinc'], ['iron(?: pills?)?', 'Iron'], ['calcium', 'Calcium'], ['potassium', 'Potassium'], ['creatine(?: monohydrate)?', 'Creatine'], ['fish oil', 'Fish oil'], ['omega ?-?3s?', 'Omega-3'], ['probiotics?', 'Probiotic'],
    ['liquid ?iv|lmnt|nuun|drip ?drop', 'Electrolytes'], ['(?:allergy|allergies) (?:pills?|med|meds|medicine)|antihistamine', 'Allergy pill'], ['eye ?drops?(?: (?:in )?(?:both|left|right|my|each) eyes?)?|artificial tears', 'Eye drops', 'drop'], ['(?:sleeping|sleep) (?:pills?|aids?|med|meds|medicine)', 'Sleep aid'], ['electrolyte (?:packets?|drinks?|powder|mix|tabs?|tablets?)', 'Electrolytes', 'packet'], ['fiber (?:gumm(?:y|ies)|supplements?|pills?|powder)', 'Fiber'], ['antacids?', 'Antacid'], ['antibiotics?', 'Antibiotic'], ['(?:cough|throat) (?:drops?|lozenges?)|(?:(?:honey|mint|menthol|lemon|cherry|ginger) )*lozenges?', 'Cough drop', 'piece'], ['cough syrup|(?:cold|cough|flu) (?:med|meds|medicine)', 'Cold medicine', 'dose'], ['pepto ?-?bismol', 'Pepto', 'dose'], ['birth control', 'Birth control', 'tablet'], ['diuretic', 'Water pill', 'tablet'], ['alkaseltzer(?: plus)?', 'Alka-Seltzer', 'tablet'], ['cod liver oil', 'Cod liver oil'], ['oil of oregano|oregano oil', 'Oregano oil'], ['green tea extract', 'Green tea extract'], ['elderberry syrup', 'Elderberry', 'dose'], ['(?:thc|weed|cannabis|pot) (?:gumm(?:y|ies)|edibles?)|edibles?', 'Edible', 'gummy'], ['nicotine (?:gum|patch|patches|pouch|pouches|lozenges?)', 'Nicotine', 'piece'], ['zyns?', 'Nicotine pouch', 'piece'], ['(?:pain|arnica|icy ?hot|muscle|eczema|antifungal|itch) (?:cream|gel|rub|patch)|icy ?hot|bengay|tiger balm|biofreeze', 'Pain cream', 'dose'], ['(?:hair,? skin(?: and|,)? nails)', 'Hair, skin and nails', 'gummy'], ['pain ?killers?|pain (?:med|meds|pills?|relievers?)', 'Pain reliever'],
    ['(?:rescue )?inhaler|puffs', 'Inhaler', 'puff'], ['ear drops?', 'Ear drops', 'drop'], ['(?:[a-z]+ )?(?:ointment|cortisone cream)', 'Ointment', 'dose'], ['hydrocortisone(?: cream)?', 'Hydrocortisone', 'dose'], ['claritin d', 'Claritin-D', 'tablet'], ['zyrtec d', 'Zyrtec-D', 'tablet'], ['allegra d', 'Allegra-D', 'tablet'], ['(?:nose|nasal|allergy) sprays?', 'Nose spray', 'spray'], ['emergen ?-?c', 'Emergen-C', 'packet'], ['airborne', 'Airborne', 'tablet'], ['cbd(?: oil)?', 'CBD', 'dose'], ['ashwagandha', 'Ashwagandha'], ['l-? ?theanine', 'L-theanine'], ['collagen(?: peptides)?', 'Collagen'], ['coq ?10', 'CoQ10'], ['biotin', 'Biotin'], ['folate|folic acid', 'Folate'], ['electrolytes', 'Electrolytes'], ['psyllium(?: husk)?|metamucil', 'Psyllium']
  ].map(function (r) { return { re: new RegExp('^(?:' + r[0] + ')$'), name: r[1], unit: r[2] }; });
  function many(u, n) { return n > 1 ? u.replace(/y$/, 'ie') + 's' : u; }
  function extra(p) {
    var t = String(p || '').toLowerCase().trim().replace(/^(?:(?:i |ive )?(?:just )?(?:took|take|taken|had) )?(?:my |some |the )?/, ''), f, x, d = /(?:^|\s)(\d+(?:\.\d+)?) ?(mg|mcg|g|iu|grams?)(?= |$)/.exec(t), n = null, m, N = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, half: .5, 'half a': .5, 'half an': .5 };
    if (d) t = (t.slice(0, d.index) + ' ' + t.slice(d.index + d[0].length)).trim();
    m = /^(\d{1,2}(?:\.\d)?|half(?: an?)?|an?|one|two|three|four) (?:(pills?|capsules?|tablets?|softgels?|gumm(?:y|ies)|scoops?) )?(?:of )?(.+)$/.exec(t); if (m) { n = N[m[1]] || +m[1]; t = m[3]; }
    t = t.replace(/^of /, '').trim(); var t0 = t; t = t.replace(/ (?:pills?|capsules?|tablets?|softgels?|gumm(?:y|ies)|powder|supplements?)$/, '').trim(); x = EXTRA.filter(function (r) { return r.re.test(t0) || r.re.test(t); })[0]; if (!x) return null;
    f = { name: x.name }; if (d) { f.dose = +d[1] * (n || 1); f.unit = { iu: 'IU', gram: 'g', grams: 'g' }[d[2]] || d[2]; } else if (n) { f.dose = n; f.unit = (m[2] || (/ (capsules?|tablets?|softgels?|gumm(?:y|ies))$/.exec(t0) || [])[1] || x.unit || 'capsule').replace(/ies$/, 'y').replace(/s$/, ''); }
    return { type: 'supplement', once: true, fields: f, label: f.name, detail: f.dose ? f.dose + ' ' + (d ? f.unit : many(f.unit, f.dose)) : 'no amount' };
  }
  // Any other name with milligrams after it: "foobarol 20 mg". Salt and the like are in food, and so not this.
  function drug(p) {
    var t = String(p || '').toLowerCase().trim(), m = /^(?:(?:i |ive )?(?:just )?(?:took|take|taken|had) )?(?:my )?([a-z][a-z-]{3,}(?: (?:xr|er|sr|xl|cr|odt))?) (\d{1,4}(?:\.\d+)?) ?(mg|mcg)$/.exec(t) || (m = /^(?:(?:i |ive )?(?:just )?(?:took|take|taken|had) )?(?:my )?(\d{1,4}(?:\.\d+)?) ?(mg|mcg)(?: of)? ([a-z][a-z-]{3,})$/.exec(t)) && [0, m[3], m[1], m[2]];
    if (!m || /^(?:sodium|salt|cholesterol|caffeine|potassium|calcium|coffee|fiber|sugar|thc|cbd|nicotine|water|about|some)$/.test(m[1])) return null;
    return { type: 'supplement', once: true, fields: { name: cap(m[1]), dose: +m[2], unit: m[3] }, label: cap(m[1]), detail: +m[2] + ' ' + m[3] };
  }
  // "Another advil", "ibuprofen again": one more of it.
  function pill(p) { p = String(p || '').replace(/\bdosex([\d.]+) /, '$1 ').replace(/\ba couple(?: of)?(?: (?:my|the|those))? /i, '2 ').replace(/\b(one|two|three|four|[1-4]) of (?:my|the|those) (?=[a-z])/i, '$1 ').replace(/^(.*[a-z]) x ?([1-9])$/i, '$2 $1').replace(/^(?:another|one more|more) (?=[a-z]+$)/, '').replace(/^([a-z]+) again$/, '$1'); return liquid(p) || pill1(p) || extra(p) || form(p); }
  // "2 tsp cough syrup", "30 ml nyquil": spoons of a medicine are milliliters; of a powder they stay spoons.
  function liquid(p) {
    var m = /^(?:(?:i |ive )?(?:just )?(?:took|take|taken|had) )?(\d+(?:\.\d+)?|half an?|an?|one|two|three|four) ?(ml|milliliters?|tbsps?|tablespoons?|tsps?|teaspoons?|capfuls?|droppers?(?:fuls?)?) (?:of )?(?:my |the |some )?(.+)$/.exec(String(p || '').toLowerCase().trim()), x = m && (pill1(m[3]) || extra(m[3])); if (!x || x.fields.dose) return null;
    var n = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, 'half a': .5, 'half an': .5 }[m[1]] || +m[1], u = m[2].charAt(0) === 'm' ? 'mL' : /^tb|^ta/.test(m[2]) ? 'tbsp' : /^t/.test(m[2]) ? 'tsp' : /^c/.test(m[2]) ? 'capful' : 'dropper';
    if (/^t/.test(u) && !/^(?:Psyllium|Creatine|Collagen|Miralax|Fiber|BCAA|Electrolytes|Benefiber)$/.test(x.label)) { n *= u === 'tbsp' ? 15 : 5; u = 'mL'; }
    x.fields.dose = n; x.fields.unit = u; x.detail = n + ' ' + u + (n > 1 && /^[cd]/.test(u) ? 's' : ''); return x;
  }
  // Anything said to come as a pill is one, whatever it is made of: "2 garlic capsules", "turmeric pills".
  function form(p) {
    var t = String(p || '').toLowerCase().trim().replace(/^(?:(?:i |ive )?(?:just )?(?:took|take|taken|had) )?(?:my |some |the )?/, ''), d = / ?\b(\d+(?:\.\d+)?) ?(mg|mcg|g|iu)\b/.exec(t); if (d) t = t.replace(d[0], ' ').replace(/\s+/g, ' ').trim();
    var m = /^(?:(\d{1,2}(?:\.\d)?|half an?|an?|one|two|three|four) )?((?:[a-z][a-z-]* ){1,3})(pills?|capsules?|tablets?|caplets?|softgels?|gumm(?:y|ies))$/.exec(t); if (!m || /^(?:my|the|of|some|more|other|all|morning|evening|night|daily|birth control|diet|water|caffeine) $/.test(m[2])) return null;
    if (/^g/.test(m[3]) && !/^(?:elderberry|acv|apple cider vinegar|vinegar|mushroom|sleep|immunity|immune|ashwagandha|beet|collagen|prenatal|turmeric|energy|stress|digestive|cranberry|ginger|lions mane|adult|womens|mens|super ?greens?|greens?|potency|hemp|delta) $/.test(m[2])) return null;
    var n = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, 'half a': .5, 'half an': .5 }[m[1]] || +m[1] || 0, f = { name: cap(m[2].trim()) }, u = m[3].replace(/ies$/, 'y').replace(/s$/, '').replace(/^(?:pill|caplet)$/, 'tablet');
    if (d) { f.dose = +d[1] * (n || 1); f.unit = d[2] === 'iu' ? 'IU' : d[2]; } else if (n) { f.dose = n; f.unit = u; }
    return { type: 'supplement', once: true, fields: f, label: f.name, detail: f.dose ? f.dose + ' ' + (d ? f.unit : many(f.unit, n)) : 'no amount' };
  }
  function pill1(p) {
    var d = / ?\b(\d{1,3}) (units?|puffs?|drops?|sprays?)(?: of)?\b/i.exec(p = String(p || '')); if (d) p = p.replace(d[0], '').trim();
    var m = /^(?:(?:i |ive )?(?:just )?(?:took|take|taken|had|popped) )?(?:my )?(?:(\d{1,2}(?:\.\d)?|an?|one|two|three|four|half an?) )?(?:(\d{1,4}) ?mg (?:of )?)?(?:(?:pills?|tablets?|capsules?|doses?) (?:of )?)?([a-z]+)(?: (?:pills?|tablets?|capsules?|gummy|gummies|pm))?(?: (\d{1,4}(?:\.\d)?) ?(mg)?)?$/.exec(String(p || '').toLowerCase().trim()); if (!m || !PILLS.test(m[3])) return null;
    if (d) { d = { name: cap(m[3]), dose: +d[1], unit: d[2].replace(/s$/, '') }; return { type: 'supplement', once: true, fields: d, label: d.name, detail: d.dose + ' ' + d.unit + (d.dose > 1 ? 's' : '') }; }
    var f = { name: cap(m[3]) }, n = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, half: .5, 'half a': .5, 'half an': .5 }[m[1]] || +m[1] || 0, mg = +m[2] || (m[5] ? +m[4] : 0);
    if (!mg && +m[4] > 0) { if (+m[4] <= 6 && m[3] !== 'melatonin') n = +m[4]; else mg = +m[4]; }
    if (mg) { f.dose = mg * (n || 1); f.unit = 'mg'; } else if (n) { f.dose = n; f.unit = /^(?:flonase|nasacort|afrin)$/.test(m[3]) ? 'spray' : /^(?:pepto|robitussin|theraflu|miralax)$|quil$/.test(m[3]) ? 'dose' : 'tablet'; }
    return { type: 'supplement', once: true, fields: f, label: f.name, detail: mg ? f.dose + ' mg' : n ? n + ' ' + f.unit + (n > 1 ? 's' : '') : 'no amount' };
  }
  // "took all my meds", "took my morning supplements": which list, and which time of day. null for anything else.
  function doses(p) {
    if (/^(?:(?:i |ive )?(?:just )?(?:took|take|taken) )?(?:(?:all|everything)(?: of them)?|all (?:of )?(?:my |the )?(?:meds?|pills|supplements|vitamins|supps))$/.test(String(p || '').trim()) && !/^(?:all|everything)$/.test(String(p).trim())) return { slot: '', kind: /meds?$/.test(p) ? 'med' : /supp|vit/.test(p) ? 'supp' : 'all' };
    var m = /^(?:i |ive )?(?:just )?(?:took|take|taken|had) (?:all )?(?:of )?(?:my |the )?(morning|midday|noon|afternoon|evening|night|nighttime|bedtime)? ?(meds?|medications?|medicines?|pills|supplements?|vitamins|supps)(?: and (?:my )?(meds?|medications?|medicines?|supplements?|vitamins|supps))?(?: (?:this |for the )?(morning|afternoon|evening|tonight))?$/.exec(String(p || '').trim()); if (!m) return null;
    var med = function (w) { return /^med/.test(w); };
    return { slot: m[1] || m[4] || '', kind: m[2] === 'pills' || m[3] && med(m[3]) !== med(m[2]) ? 'all' : med(m[2]) ? 'med' : 'supp' };
  }

  /* Everyday ways of putting it, turned into the words the rest already reads. One line for each kind of thing, and only when the
     whole phrase (or the named part) says it. us: a bare number of water is ounces. */
  var T1 = '(1[0-2]|0?[1-9])(?::([0-5]\\d))?', KC = '\\d{2,4} ?-?(?:k?cals?|calories?)';
  /* Dictation that writes its numbers out: "one eighty one" on a scale is 181, "nine thirty" is a time, "sixteen ounces" is 16 oz.
     A lone one to nine stays a word unless a unit, a rating or a set follows or leads it: the rest already reads those. */
  var ONES = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9 }, TEENS = { ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 },
    TENS = { twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 }, O1 = Object.keys(ONES).join('|'), T1S = Object.keys(TEENS).join('|'), T2S = Object.keys(TENS).join('|');
  var UNIT = '(?:fl(?:uid)? ?)?(?:oz|ounces?|grams?|milligrams?|mgs?|micrograms?|mcg|milliliters?|ml|liters?|litres?|iu|minutes?|mins?|hours?|hrs?|miles?|kilometers?|km|pounds?|lbs?|kilos?|kgs?|calories?|cals?|reps?|sets?|percent|pills?|capsules?|tablets?|softgels?|gummies|drops|sprays|puffs)';
  function figs(text) {
    var s = String(text || '').replace(/\bmilligrams?\b/gi, 'mg').replace(/\bmicrograms?\b/gi, 'mcg').replace(/\b(?:7|seven)[- ]eleven(?:[’']?s)?(?= [a-z])(?! (?:am|pm))/gi, '').replace(/\b(?:(?:7|9|12|seven|nine|twelve)[- ]|multi[- ]?)grain (?=bread|toast|bagel)/gi, 'whole wheat ');
    if (!new RegExp('\\b(?:' + O1 + '|' + T1S + '|' + T2S + '|hundred|too?|for)\\b', 'i').test(s)) return s;
    s = s.replace(/\b(twenty|thirty|fou?rty|fifty|sixty|seventy|eighty|ninety)-(?=[a-z])/gi, '$1 ');
    var low = function (w) { w = String(w).toLowerCase(); return ONES[w] || TEENS[w] || TENS[w] || 0; }, load = /\b(?:weigh\w*|weight|scale|wait|bench\w*|squat\w*|dead ?lift\w*|press|curls?|rows?|pull ?downs?|thrusts?|lbs?|pounds?|bp|blood pressure|over|ldl|hdl|cholesterol|triglycerides|glucose|sugar)\b/i.test(s);
    s = s.replace(new RegExp('\\b(' + O1 + ') by (' + O1 + ')\\b', 'gi'), function (x, a, b) { return low(a) + 'x' + low(b); });
    // Hundreds and thousands as they are written out.
    s = s.replace(new RegExp('\\b(?:(' + O1 + '|an?) thousand(?! island)(?: and)? ?)?(?:(' + O1 + '|an?) hundred(?! grand)(?: and)? ?)?(?:(?:(' + T2S + ')(?: (' + O1 + '))?|(' + T1S + ')|(' + O1 + '))\\b)?', 'gi'), function (x, th, hu, te, on, tn, o2) {
      if (!th && !hu) return x; var sp = / $/.test(x) ? ' ' : '', v = function (w) { return /^an?$/i.test(w) ? 1 : low(w); }; return (th ? v(th) * 1000 : 0) + (hu ? v(hu) * 100 : 0) + (te ? low(te) : 0) + (on ? low(on) : 0) + (tn ? low(tn) : 0) + (o2 ? low(o2) : 0) + sp;
    });
    // "One eighty one", "two twenty five", "one eighteen over": hundreds said short. "Nine thirty" is a time unless a load or a weight is meant.
    s = s.replace(new RegExp('\\b(' + O1 + '|ten|eleven|twelve) (?:(' + T2S + ')(?: (' + O1 + '))?|(' + T1S + ')|(?:oh|o) (' + O1 + '))\\b', 'gi'), function (x, a, te, on, tn, oh) {
      var h = low(a), r = te ? low(te) + low(on || '') : tn ? low(tn) : low(oh); if (oh) return load ? h * 100 + r : h + ':0' + r;
      var clock = r < 60 && r % 5 === 0 && !(tn && r !== 15); if (h > 9) return clock ? h + ':' + r : x;
      if (load || te && r >= 60 && h < 4) return h * 100 + r; return clock ? h + ':' + r : x;
    });
    // Tens and teens on their own. A name keeps its words: "twelve grain bread".
    s = s.replace(new RegExp('\\b(' + T2S + ')(?: (' + O1 + '))?\\b(?! ?-?(?:grain|layer|bean))', 'gi'), function (x, t, o) { return low(t) + low(o || ''); }).replace(new RegExp('\\b(' + T1S + ')\\b(?! ?-?(?:grain|layer|bean))', 'gi'), function (x) { return low(x); });
    s = s.replace(new RegExp('\\b(\\d+|' + O1 + '|zero) point (' + O1 + '|\\d)\\b', 'gi'), function (x, a, b) { return (/^\d/.test(a) ? a : low(a)) + '.' + (/^\d/.test(b) ? b : low(b)); });
    s = s.replace(new RegExp('\\b(' + O1 + ') (?=(?:' + UNIT + '|[ap]\\.?m|o[’\']?clock)\\b)', 'gi'), function (x, a) { return low(a) + ' '; }).replace(new RegExp('\\b((?:sets?|reps?) of|energy|stress|mood|pain|for) (' + O1 + ')(?=$|[,.]| and | reps?)', 'gi'), function (x, a, b) { return a + ' ' + low(b); })
      .replace(new RegExp('\\b(' + O1 + '|\\d{1,2}) by (' + O1 + '|\\d{1,2})\\b', 'gi'), function (x, a, b) { return (low(a) || a) + 'x' + (low(b) || b); });
    // Heard as another word.
    s = s.replace(/\btoo (?=(?:beers|eggs|coffees|capsules|pills|cups|glasses|huels|miles|hours|slices|pieces|scoops|tablets|tacos|bananas|waters|advil|tylenol)\b)/gi, '2 ').replace(/^((?:my )?(?:energy|stress|mood|pain)(?: is)?) (?:too|to)$/i, '$1 2').replace(/^((?:my )?(?:energy|stress|mood|pain)(?: is)?) for$/i, '$1 4').replace(/\bat too?$/i, 'at 2').replace(/\b(ran|walked|biked|hiked|ran about) for (?=(?:miles|km)\b)/i, '$1 4 ');
    return s.replace(/\b(\d+) fluid (?=ounces?)/gi, '$1 ');
  }
  var A_FOOD = /\b(?:almonds|nuts|cashews|peanuts|pistachios|trail mix|chips|crackers|pretzels|popcorn|candy|chocolate|cookies|grapes|berries|fruit|cheese|carrots|jerky|coffee|tea|snacks?)$/i;
  function plain(text, us) {
    text = figs(text); var s = String(text || ''), t = s.toLowerCase().replace(/[’']/g, '').replace(/[.!]+$/, '').replace(/\s+/g, ' ').trim(), m;
    // A "drink" that isn't alcohol: "oat drink", "coffee drink", "protein shake ready to drink".
    s = s.replace(/^((?!.*\b(?:something|anything|nothing|lots?|much|enough|more)\b).*[a-z]{3,}),? (?:\(?ready[- ])?to drink\)?$/i, '$1').replace(/\b(oat|almond|soy|rice|coconut)(?: milk)? drinks?\b/gi, '$1 milk').replace(/\bsoft drink(s?)\b/gi, 'soda$1').replace(/\b(?:fruit|juice) drinks?\b/gi, 'juice')
      .replace(/\b(coffee|tea|matcha|cocoa|chocolate|huel|milk|soda|yogh?urt|kefir|kombucha|lemonade|probiotic|prebiotic|collagen|whey|(?:protein )?shake|smoothie|pre[- ]?workout|celsius|red bull|monster|ginger|(?<=(?:celsius|ghost|alani|reign|bang|c4|prime|red bull|monster) )energy) drink(?!s? (?:with|of) (?:vodka|rum|gin|whiske?y|alcohol))s?\b/gi, '$1').replace(/^(?:an? )?0 ?(?:%|percent)(?: alcohol)? (beer|wine)\b/i, 'non alcoholic $1');
    s = s.replace(/,? with (?:my |the |our )?(?:dogs?|pupp(?:y|ies)|pup|cats?)\b(?! food)/gi, '');
    // "Did bench 3 sets 10 reps 135 pounds", "squat: 3x5 @225", "ohp".
    s = s.replace(/\bohp\b/gi, 'overhead press').replace(/^([a-z][a-z -]{2,40}): ?(?=\d{1,2} ?(?:x|sets?\b))/i, '$1 ')
      .replace(/\b(\d{1,2}) sets?,? (?:of )?(\d{1,3}) reps?(?:,? (?:at |with |@ ?)?(\d{1,4}(?:\.\d)?) ?(lbs?|pounds?|kgs?|kilos?)\b)?/gi, function (x, n, r, w, u) { return n + ' sets of ' + r + (w ? ' at ' + w + ' ' + (/^k/i.test(u) ? 'kg' : 'lb') : ''); });
    s = s.replace(/^(?:i )?did (?=leg (?:press|curls?|extensions?|raises?)\b)/i, '').replace(/\b(\d{1,2} sets of \d{1,3} [a-z][a-z -]{2,40}) at (\d{2,3})(?= *$| *[,;])/gi, function (x, a, w) { return a + ' ' + w + (us ? ' lb' : ' kg'); });
    // "Bench 135x10, 155x8, 175x5": each pair is a set of its own, heavier or lighter.
    s = s.replace(/^((?:i )?(?:did )?)([a-z][a-z -]{2,40}?) ((?:\d{2,3}(?:\.5)? ?x ?\d{1,2}(?:,? and |, ?| )?){2,8})$/i, function (x, d, n, l) { var p = l.match(/\d{2,3}(?:\.5)? ?x ?\d{1,2}/g); return p.every(function (y) { return +y.split(/ ?x ?/)[0] >= 20; }) ? p.map(function (y) { return n + ' ' + y.replace(/ /g, ''); }).join(', ') : x; });
    s = s.replace(/\b(?:honey|lemon)(?:,? and | |, ?)ginger (?=tea\b)/gi, 'ginger ').replace(/\b(\d+|an?|one|two) drops? (?:of )?(?:visine|refresh|systane|clear eyes)\b|^(?:visine|systane|clear eyes)(?: drops)?$/gi, function (x, n) { return (n ? n + ' ' : '') + 'eye drops'; }).replace(/\bglucose tabs?\b/gi, 'glucose tablets');
    s = s.replace(/\b(?:red|white|rice|champagne) (?:wine )?vinegar\b/gi, 'vinegar').replace(/\b(?:0\.0%?|zero|na|n\/a) (heineken|budweiser|bud|stella|corona|guinness|modelo|peroni|sam adams|blue moon)s?\b|\b(heineken|budweiser|bud|stella|corona|guinness|modelo|peroni|sam adams|blue moon) (?:0\.0%?|zero|na|n\/a)(?= *$| *[,;]| and| with| at)/gi, 'non-alcoholic beer');
    s = s.replace(/\b(?<!alcoholic |hard |spiked )ginger beers?\b/gi, 'ginger ale').replace(/\b(lemon|lime) (wedge|slice)(s?)\b/gi, '$2$3 of $1').replace(/\b(?:a )?(?:squeeze|splash) of (lemon|lime)\b(?! juice)/gi, 'a squeeze of $1 juice');
    s = s.replace(/\bhalf[- ]?caff?(?:e|eine)?(?: coffees?)?\b/gi, 'halfcaf coffee').replace(/\bmushroom coffees?\b/gi, 'ryze').replace(/( with|, with)? ?\b(a few|some|couple|a couple)? ?(?:of )?(?:a )?(?:sips?|gulps?) of water\b/gi, function (x, w, n, i) { return (w ? ', ' : i ? ' ' : '') + (n ? '3' : '1') + ' oz water'; }).replace(/\b(creatine|electrolytes?|collagen|miralax|metamucil|psyllium|fiber|lmnt|liquid iv|greens|bcaas?|magnesium|vitamin c|powder|scoops?) (?:mixed )?(?:in|into|with) (?:a |some |my )?((?:big |small |tall )?(?:glass|cup|bottle) of )?(water|juice|orange juice)\b/gi, function (x, a, g, w) { return a + ', ' + (g ? 'a ' + g : '') + w; }).replace(/ with (?:some |a little )?food(?= *$| *[,;]| and )/gi, '').replace(/\bmtn\.? ?dew\b/gi, 'mountain dew').replace(/\bprime hydration\b/gi, 'zero sugar sports drink').replace(/\bsleepytime(?: tea)?\b|\bcaffeine[- ]free (?:herbal )?tea\b|\brooibos(?: tea)?\b|\bdecaf tea\b/gi, 'herbal tea').replace(/\bquad(?:ruple)? (?:shots? (?:of )?)?espresso\b/gi, '4 shots of espresso').replace(/\bcaf[eé] con leche\b/gi, 'latte').replace(/\b(dirty )?chai(?= *$| *[,;]| (?:and|with|at|this|yesterday|before|after) )/gi, '$1chai latte');
    s = s.replace(/\b(hour|mile) and half (an? )(?=[a-z]{3})(?!mile|hour)/gi, '$1, half $2');
    s = s.replace(/^((?:i )?(?:had |ate )?)((?!and\b)[a-z][a-z -]{2,30}?) (half|quarter|1\/2|1\/4|a half|a quarter) (?:of )?(?:an? )?(cup|tbsp|tablespoon|tsp|teaspoon|pound|lb|slice|bowl|plate|scoop)$/i, '$1$3 $4 of $2')
      .replace(/\b(burrito|bowl|quesadilla|tacos?|salad|wrap|fajitas|enchiladas|nachos|sandwich|sub) with (chicken|steak|carnitas|barbacoa|beef|shrimp|sofritas|tofu|turkey|ham|fish|tuna)(?= *$| *[,;]| (?:and|for|at) )/gi, function (x, d, m, i, all) { return /\b(?:chicken|steak|carnitas|barbacoa|beef|shrimp|pork|salmon|huel|smoothie|acai|oat|side|cava|poke|rice|breakfast|veggie|ham|turkey|tuna|cheese|egg|blt|club|fish|bean|soft|hard|street|caesar|greek|cobb|house|garden|fruit) *$/i.test(all.slice(0, i)) || !/burrito|quesadilla|wrap|taco|fajita|enchilada|nachos|sandwich|sub|chipotle/i.test(all.slice(0, i) + d) ? x : m + ' ' + d; })
    s = s.replace(/\b(?:extra[- ]large|large|jumbo|medium) (eggs?)\b(?! rolls?| plant| noodle| mc)/gi, '$1').replace(/\b(a few|few|some|a couple|couple) (?:of )?(?:sips|gulps) of (?!water)/gi, '2 oz of ').replace(/\b(?:a |one )?(?:sip|gulp|taste) of (?!water)/gi, '1 oz of ')
      .replace(/\b(\d+ [a-z]+(?: [a-z]+)?) ?\/ ?(?=\d+ [a-z]{3})/gi, '$1, ').replace(/^([a-z][a-z ]{2,30}): (\d{1,2})$/i, '$1 $2').replace(/\b(?:1\/4|1\/3|quarter|third)[- ](?:lb|pound) ((?:cheese)?burger)/gi, '$1').replace(/\b(?:1\/2|half)(?: a)?[- ](?:lb|pound) (?:cheese)?burger/gi, 'restaurant cheeseburger').replace(/\b(?:(\d+) ?oz )?gatorade zero\b/gi, 'zero sugar sports drink');
    // Two or more waffles are the toaster kind, hash browns that are counted are patties.
    s = s.replace(/\b([2-9]|two|three|four|a couple|a few|a couple of) (?!frozen)(?:eggo )?waffles\b(?! fries)/gi, '$1 frozen waffles').replace(/\b([1-9]|an?|one|two|three|four|a couple) hash ?browns?\b(?! casserole)/gi, '$1 hash brown patty').replace(/\b(frozen waffles) (?:with|and) (?:butter and )?(?:maple )?syrup\b/gi, '$1, 2 tbsp maple syrup').replace(/^((?:i )?(?:had |ate )?)waffles(?= *$| *[,;]| (?:and|for|at|this) )/i, '$1waffles with syrup').replace(/\bsandwich cookies\b/gi, 'oreos');
    // A part of a whole fruit that is counted in cups: a quarter of a watermelon is seven of them.
    s = s.replace(/\b(half|quarter|third|(?:one|a|1) (?:half|quarter|third)|whole|entire|1|one) ?(?:of )?(?:an? |the |my )?(?:whole )?(watermelon|cantaloupe|honeydew|pineapple|cucumber)(?= *$| *[,;]| (?:and|with|at|for|after|before|this|today|yesterday) )/gi, function (x, n, f) { var k = /half/i.test(n) ? .5 : /quarter/i.test(n) ? .25 : /third/i.test(n) ? 1 / 3 : 1, c = { watermelon: 28, cantaloupe: 3.5, honeydew: 7.5, pineapple: 5.5, cucumber: 2.9 }[f.toLowerCase()]; return Math.round(k * c * 10) / 10 + ' cups of ' + f; })
      .replace(/\braisin bran(?! muffin)\b/gi, 'cheerios').replace(/\bcereal (?:with|and) (?:some |a little )?(?:oat|almond|soy|skim|whole|2%|1%|cashew|coconut) ?milk\b/gi, 'cereal with milk').replace(/\b(cheerios|frosted flakes|raisin bran|lucky charms|special k|cinnamon toast crunch|froot loops|rice krispies) (?:with|and) (?:some |a little )?(?:(?:oat|almond|soy|skim|whole|2%|1%|cashew|coconut) ?)?milk\b/gi, '$1').replace(/\bsweetgreen (?:salad|bowl)\b/gi, 'harvest bowl').replace(/\b(?:a |one |1 )?pineapple rings?\b/gi, 'half a cup of pineapple').replace(/\bhalf an? block of tofu\b/gi, '7 oz tofu').replace(/\b(?:a |one |1 )?block of tofu\b/gi, '14 oz tofu').replace(/\b(?:a |one |1 )?tub of hummus\b/gi, '19 tbsp hummus').replace(/\bmaruchan\b(?: ramen)?/gi, 'instant ramen').replace(/\b(packs?|packets?|bricks?) of ramen\b/gi, 'pack of instant ramen').replace(/\bdouble scoop(?: of)? ice cream\b/gi, '2 scoops of ice cream').replace(/^((?:i )?(?:had |ate )?)(?:an? |one |1 )?(?:chobani|oikos(?: triple zero)?|fage)(?: (?:greek )?yogh?urt)?(?= *$| *[,;]| (?:and|with|at|for) )/gi, '$15.3 oz greek yogurt').replace(/\b(?:chobani|oikos(?: triple zero)?|fage)(?: (?:greek )?yogh?urt)?\b/gi, 'greek yogurt').replace(/\b(?:a )?quarter chicken\b/gi, 'rotisserie chicken')
      .replace(/\b(\d{1,3}) ?ish (?=[a-z]{3})/gi, 'about $1 ').replace(/\b(\d{1,2}) or \d{1,2} (?=[a-z]{3})(?!(?:am|pm|so|more)\b)/gi, '$1 ').replace(/^(?:i )?(?:only |just )(?:ate|had|finished) (?=half|a |an |\d|some)/i, '');
    s = s.replace(/\balka[ -]?seltzer\b/gi, 'alkaseltzer').replace(/\b(?:honey|mint|menthol|lemon|cherry|ginger)((?: (?:and )?(?:honey|mint|lemon))*) (?=lozenges?\b)/gi, '').replace(/\bgreen tea (?:pills?|capsules?)\b/gi, 'green tea extract').replace(/\bwater pills?\b/gi, 'diuretic').replace(/\bginger (?:chew|cand(?=y|ies)|mint)(?:y|ies|s)?\b/gi, 'hard candy').replace(/\b(\d{2,3}) ?mg caffeine gum\b/gi, '$1 mg caffeine');
    // Lengths and distances said in words: "half a mile", "a mile and a half", "2 and a half miles", "an hour 10", "1h 15m", "three quarters of an hour".
    var NUM = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 }, num = function (w) { return NUM[String(w).toLowerCase()] || +w; }, FR = { half: .5, quarter: .25, third: .33, 'three quarters': .75, 'three quarter': .75 };
    s = s.replace(/\b(\d+|an?|one|two|three|four|five|six|seven|eight|nine|ten) (miles?|kilometers?|km|hours?|hrs?) and (?:a |one )?(half|quarter|three quarters)\b/gi, function (x, n, u, f) { return num(n) + FR[f.toLowerCase()] + ' ' + u.replace(/^(mile|hour|hr)$/i, '$1s'); })
      .replace(/\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten) and (?:a |one )?(half|quarter) (miles?|kilometers?|km|hours?|hrs?)\b/gi, function (x, n, f, u) { return num(n) + FR[f.toLowerCase()] + ' ' + u; })
      .replace(/\b(?:an? |one )?(three[- ]quarters?|half|quarter)(?: of)?(?: an?)? (mile|kilometer|km)\b/gi, function (x, f, u) { return FR[f.toLowerCase().replace('-', ' ')] + ' ' + u + (/mile$/i.test(u) ? 's' : ''); })
      .replace(/\bthree[- ]quarters of an hour\b/gi, '45 minutes').replace(/\b(?:a )?quarter of an hour\b|\ba quarter hour\b/gi, '15 minutes')
      .replace(/\b(\d+|an?|one|two|three|four|five) ?(?:h|hrs?|hours?)(?: and)? ?(\d{1,2}|five|ten)(?: ?(?:m|mins?|minutes?))?\b(?! ?(?:miles?|mi|km|k|kcal|cal|oz|mg|ml|g|am|pm|to|eggs?|reps|sets|laps|push|sit|[a-z]+s\b)|[:.\d])/gi, function (x, h, m) { m = num(m); return m < 60 ? num(h) * 60 + m + ' minutes' : x; })
      .replace(/\b(\d+(?:\.\d+)?)h\b/gi, '$1 hours')
      .replace(/\b((?:ran|run|jog(?:ged)?|walk(?:ed)?|biked?|ride|cycled|swam|swim|hiked?|rowed|rode|nap(?:ped)?|yoga|slept|played|went)\b[^,;]*) for (\d):([0-5]\d)\b(?! ?[ap]m)/gi, function (x, a, h, m) { return a + ' for ' + (+h * 60 + +m) + ' minutes'; });
    // Who was there is not what was had: "my friend and I ran 20 min".
    s = s.replace(/\b(?:me and |i and )?(?:my|our|the|a) (?:best |old )?(?:wife|husband|kids?|friends?|family|mom|dad|mother|father|girlfriend|boyfriend|partner|co-?workers?|parents|brother|sister|son|daughter|buddy|boss|neighbou?r|roommate|dog)(?: and (?:i|me|myself)\b| (?=(?:went|ran|walked|had|ate) together))/gi, 'i').replace(/\bme and (?:my|our|the|a) (?:best |old )?(?:wife|husband|kids?|friends?|family|mom|dad|mother|father|girlfriend|boyfriend|partner|co-?workers?|parents|brother|sister|son|daughter|buddy|boss|neighbou?r|roommate|dog)\b/gi, 'i').replace(/,? (?:while |and )?(?:listening|listened) to (?:an? |the |some |my )?(?:music|podcasts?|audiobooks?|radio|book)\b/gi, '');
    s = s.replace(/\b(?:an?|one|1|the|an entire)? ?(?:whole|entire) ((?:[a-z]+ )?pie)\b/gi, '8 slices of $1').replace(/\bhalf (?:of )?(?:an? |the )(pound cake)/gi, '3 slices of $1');
    s = s.replace(/\bready[- ]to[- ]drink (?=[a-z])/gi, '').replace(/\b(?:12|twelve)[- ]?inch(?:es)?(?: subs? of)? (?=(?:[a-z']+ ){1,5}subs?\b)/gi, 'footlong ').replace(/\b(?:6|six)[- ]?inch(?:es)?(?: subs? of)? (?=(?:[a-z']+ ){1,5}subs?\b|subway |jersey |firehouse |jimmy )/gi, '');
    s = s.replace(/\b(?:(an?|one|half an?|half|the) )?(\d{1,2}|twelve|ten)[- ]?inch ((?:[a-z]+ ){0,3}pizzas?)\b/gi, function (x, a, n, p) { n = +n || { ten: 10, twelve: 12 }[n.toLowerCase()]; return n >= 8 ? (a || 'a').replace(/an$/i, 'a') + (n < 11 ? ' small ' : n < 14 ? ' medium ' : ' large ') + p : x; });
    // Foods and exercise in one breath, with no commas: "huel walked 20 min coffee" is three things.
    s = s.replace(/\b(walked|ran|jogged|biked|cycled|swam|rowed|stretched|meditated|napped)((?: the dog)? (?:for )?\d{1,3} ?(?:minutes?|mins?)) (?!(?:for|with|on|in|at|to|by|of|before|after|around|about|today|tonight|yesterday|this|last|and|then|later|ago|now|slow\w*|fast|easy|hard|outside|inside|uphill|downhill|home|up|down|total|straight|zone|moderate\w*|\d)\b)(?=[a-z]{3})/gi, '$1$2, ')
      .replace(/([a-z]{3}) (?=(?:walked|ran|jogged|biked|cycled|swam|rowed|stretched|meditated|napped)(?: the dog)? (?:for )?\d{1,3} ?(?:minutes?|mins?)\b)/gi, function (x, w, at, all) { var b = (all.slice(0, at + w.length).match(/[a-z']+$/i) || [''])[0]; return /^(?:i|ive|we|and|then|just|also|only|have|dog|she|he|they|even|later|today|yesterday|this|that|morning|afternoon|evening|night|noon|tonight|lunch|dinner|breakfast|after|before|work|finally|slowly|plus)$/i.test(b) ? x : w + ', '; });
    // "5k in 28 min": the pace says whether it was a run or a walk; anything faster or slower is asked about.
    s = s.replace(/^(?:an? )?(\d[\d.]*)\s?(k|km|kilometers?|mi|miles?) in (\d{1,3})(?::[0-5]\d)?(?: ?(?:min|mins|minutes))?$/i, function (x, d, u, t) { var pace = t / ((+d || 1) * (/^k/i.test(u) ? .621 : 1)); return pace >= 5 && pace <= 30 ? (pace < 13.5 ? 'ran ' : 'walked ') + (d || 1) + (/^k/i.test(u) ? ' km' : ' miles') + x.slice(x.toLowerCase().indexOf(' in ')) : x; })
      .replace(/^((?:i )?(?:did )?\d{1,3} (?:push|sit|pull|chin)[- ]?ups|(?:i )?(?:did )?\d{1,3} (?:squats|burpees|lunges)) in \d{1,3} ?(?:min|mins|minutes|sec|seconds)$/i, '$1')
      .replace(/\bcaesar salad with (?:grilled |some )?chicken\b/gi, 'chicken caesar salad').replace(/(^|, |\band |\bhad |\bate )((?:an? )?)(?:big |green |garden |house |dinner |large )?salad with (?:grilled |some |baked )?(chicken|steak|salmon|shrimp)\b/gi, '$1$2$3 green salad');
    // Said as it happens: "having a coffee", "I'm taking a nap". What is still to come is left to the plus to decline.
    s = s.replace(/^(?:(?:i[’']?m|i am|im) )?(?:currently |just |now |still )?(eating|having|drinking|taking) (?!out\b|disorder|problem|(?:it|care|time|off|part)\b|(?:more|less|enough|too|healthy|better|well|clean|worse|late|early|like|badly|only|at|in|on|while|before|after|again)\b)(?=\S)/i, function (x, w) { return { eating: 'had ', having: 'had ', drinking: 'had ', taking: 'took ' }[w.toLowerCase()]; });
    s = s.replace(/^(?:i )?(?:forgot to|didn[’']?t|did not|need to|have to|never) (?:log|add|record|write down|enter|track) (?:that i (?:had|ate|took|drank) )?/i, '').replace(/^(?:oh,? |and |also |plus |then |oh and |and then |i also (?:had|ate|took|drank) )+(?=[a-z\d])/i, '').replace(/^power nap\b/i, 'nap').replace(/^((?:i )?(?:meditated|meditation|napped|nap|stretched|sauna|foam rolled)) (?:for )?(\d{1,2})$/i, '$1 $2 minutes')
      .replace(/^(\d) rounds?(?: of)?:? (?=\d+ [a-z])(.+)$/i, function (x, r, l) { return l.split(/,? and |, ?| (?=\d+ [a-z])/).map(function (p) { return p.replace(/^(\d+) /, r + 'x$1 '); }).join(', '); })
      .replace(/^((?:i )?(?:had |ate |drank )?(?:an? )?(?:glass|cup|bowl|slice|piece|handful|scoop|few|some|snack|[a-z]+)(?: of)?(?: [a-z]+){0,3}) (?:right |just )?before (?:bed|going to bed|sleep)$/i, function (x, a) { return /screen|phone|stretch|meditat|read|brush|floss|walk|shower|tv|melatonin|magnesium|no\b/i.test(a) ? x : a; });
    // The short ways of writing it down.
    s = s.replace(/\bw\/o ?/gi, 'without ').replace(/\bw\/ ?/gi, 'with ').replace(/([a-z]) w (?=[a-z])/gi, '$1 with ').replace(/\bbfast\b/gi, 'breakfast').replace(/\bchx\b/gi, 'chicken').replace(/\bgr(?:k)? (?=yogurt)/gi, 'greek ').replace(/\bsand(?:w|ie)?(?=$|[,;]| (?:and|with|at)\b)/gi, 'sandwich').replace(/\bo\.j\.?/gi, 'oj').replace(/\b(with|and) pb(?=$|[,;]| (?:and|on|at)\b)(?! and j)/gi, '$1 peanut butter').replace(/\bchoc\b/gi, 'chocolate').replace(/\bveg(?:gie)? (?=burger|wrap|soup)/gi, 'veggie ')
      .replace(/^(.*\b(?:yoga|walk|walked|run|ran|workout|gym|stretch\w*|lifted|bike|biked|swim|swam)\b.*?)((?: this morning| this evening| tonight| today)?) (?:before|after) (?:work|school)$/i, '$1$2')
      .replace(/^(.*\b(?:protein|shake|huel|smoothie|snack|bar|creatine|banana|eggs?|water)) (?:before|after|post|pre) (?:the |my )?(?:gym|workout|lifting|run|running|training)$/i, '$1');
    s = s.replace(/^([a-z][a-z &'’-]*?),? (?:(?:a|one|1) )?(handful|glass)$/i, function (x, n, u) { return /^(?:a|an|one|big|small|large|little|my|the|half|half a|salad|poke|burrito|rice|acai|smoothie|taco|chipotle|protein|breakfast|chicken|teriyaki|buddha|grain|noodle|fruit|cheese|snack|mixed|another|super)$/i.test(n.split(' ').pop()) ? x : 'a ' + u + ' of ' + n; });
    // The way it is said aloud: what comes before the thing itself, and what is put right halfway through.
    s = s.replace(/^(?:(?:okay|ok|alright|all right|so|well|um+|uh+|er|hey|hi|lumen|hey lumen|please|can you|could you|would you|i want to|i need to|i[’']?d like to|let[’']?s)[ ,]+)+(?=[a-z\d])/i, '').replace(/^(?:log|add|record|note|put down|write down|track|save|enter)(?: (?:that|in|down|for me))+ (?=[a-z\d])/i, '').replace(/^(?:i (?:think|guess|believe) |(?:i )?(?:probably|maybe) )(?=i |had |ate |\d)/i, '').replace(/^((?:log |add |record )?(?:my )?(?:weight|blood pressure|bp)) as (?=\d)/i, '$1 ')
      .replace(/^(?:log|record|add) (?=(?:my )?(?:weight|blood pressure|bp) \d)/i, '').replace(/\b(and|,) (?:a little(?: bit)?|a bit|kind of|kinda|pretty|really|very|somewhat) (?=(?:stressed|tired|anxious|sad|happy|sleepy|sore|nauseous|dizzy|hungry)\b)/gi, '$1 ')
      .replace(/^((?:(?:i |we )?(?:just )?(?:had|ate|drank|took) )?(?:(?:an?|one|two|three|four|five|six|\d) )?|.*?\b(?:an?|one|1) )([a-z][a-z ]*?),? (?:(?:oh |no |wait |actually |sorry |i mean )+)(?:make (?:that|it) |it was |that was )?(\d|one|two|three|four|five|six|half)$/i, function (x, a, n, k) { return (a || '').replace(/\b(?:an?|one|two|three|four|five|six|\d) $/i, '') + ({ one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 }[k.toLowerCase()] || k) + ' ' + n; })
      .replace(/^((?:i )?(?:had |ate |drank )?)(?:an?|one|1|my|the) ([a-z][a-z ]*?),? (?:but |and )(?:i )?(?:only )?(?:drank|ate|had|finished)(?: only| just| about)? (half|a third|a quarter)(?: of it)?$/i, '$1$3 of a $2')
      .replace(/^(.*?\b(?:an?|one|1|my) )([a-z]{3,})\b(.*?),? (?:and then |then |and )(?:i had |had )?(?:another(?: one)?|one more|a second one|1 more)(?=$|,| (?:at|around|about|and|then)\b)/i, function (x, a, n, r) { return a + n + r + ', one ' + n; })
      .replace(/\bi(?:[’']m| am)? (?:went|been) to the gym (?:and )?(?:did|do|for) (legs?|arms?|chest|back|shoulders?|push|pull|upper body|lower body|abs|core)/i, 'did $1').replace(/^(?:went|been) to the gym,? (?:and )?(?:did|for) (legs?|arms?|chest|back|shoulders?|push|pull|upper body|lower body|abs|core)/i, 'did $1')
      .replace(/^(?:i )?(?:woke up|was up|awake|been awake) (?:at|since) (?:around )?(\d{1,2})(?::\d\d)?(?: ?[ap]m)?(?: and)?,? (?:i )?(?=(?:couldn[’']?t|could not|can[’']?t) (?:get back to |fall back |go back to )?sleep)/i, '').replace(/^((?:couldn[’']?t|could not|can[’']?t)) (?:get back to|go back to|fall back to|fall back) sleep/i, '$1 sleep')
      .replace(/^(?:i )?slept like (?:crap|garbage|shit|trash)$/i, 'slept badly').replace(/^(?:i )?slept like a (?:baby|rock|log)$/i, 'slept great')
      .replace(/(\d{1,3}) ?(min(?:ute)?s?|miles?|km) each way/i, function (x, n, u) { return 2 * n + ' ' + u; }).replace(/^(?:i )?walked to ([a-z]+) and back(?= \d)/i, 'walked')
      .replace(/^(?:my )?(breakfast|lunch|dinner) was (an? |some |the |two |three |\d)(.+) at (noon|\d{1,2}(?::\d\d)?(?: ?[ap]m)?)$/i, '$2$3 at $4')
      .replace(/^(?:my )?(head|back|neck|knee|stomach|shoulder|hip|foot|ankle|wrist|elbow|leg|arm|hand|jaw|throat|tooth)(?:[’']?s| has| is| was)?(?: been)? (?:hurting|aching|killing me|bothering me|sore|acting up)/i, '$1 hurts')
      .replace(/^(?:scratch|cancel|undo|forget|delete|never ?mind) (?:that|it|the last one)$/i, 'undo').replace(/\b(\d{2,3}) (?:for|at) (?=\d+ ?(?:x|sets?|by) ?)/i, '$1 ').replace(/^like (?=\d)/i, '');
    var HOUR = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
    s = s.replace(/\b(?:ran|run|running|jog(?:ged)?|walk(?:ed|ing)?|did|went) on (?:the |a |my )?(treadmill|elliptical|stair ?master|rower|bike|peloton)\b/gi, '$1');
    s = s.replace(/^(?:i )?(?:did|had|went|took) (?:a )?(?=number (?:1|2)$)/i, '');
    // "Ran 3", "ran 3 in 28", "walk 2 miles 40", "run 5k 27": miles first, then minutes.
    s = s.replace(/\b(ran|run|jog(?:ged)?|walk(?:ed)?|hiked?|biked?|rode) (\d(?:\.\d+)?)(?:(?: in|,)? (\d\d)(?: ?min(?:ute)?s?)?)?(?=$|[,;]| (?:at|this|yesterday|today|and|in the|last|before|after|with)\b)/gi, function (x, w, n, t) { return +n < .5 || +n >= (/^(?:ran|run|jog)/i.test(w) ? 10 : 5) ? x : w + ' ' + n + (us ? ' miles' : ' km') + (t ? ' ' + t + ' minutes' : ''); })
      .replace(/\b((?:ran|run|jog(?:ged)?|walk(?:ed)?|hiked?|biked?|rode)(?: a)? \d+(?:\.\d+)? ?(?:miles?|mi|km|k)),? (\d\d)(?=$|[,;]| (?:at|this|yesterday|today|and)\b)/gi, '$1 $2 minutes');
    // "Just finished a 45 minute workout", "scale said 180.6", "headache started at 2": what it was, without the telling.
    s = s.replace(/^(?:i )?(?:just )?(?:finished|completed|did|got back from|back from|done with) (?:an? |my )?(?=\d+(?:\.\d+)? ?-?(?:min|hour|hr|mi\b|miles?\b|k\b))/i, '')
      .replace(/^(?:i )?(?:just )?(?:weighed (?:myself|in)(?: and| at)?(?: it was| i was| it said)?|(?:the |my )?scale (?:said|says|read|reads|showed|shows|was(?: at)?)),? (?=\d)/i, 'weight ')
      .replace(/^((?:(?:my|a|the|bad|slight) )*(?:headache|migraine|nausea|cramps|cough(?:ing)?|fever|heartburn|sore throat|[a-z]+ (?:pain|ache))) (?:started|began|came on|hit|kicked in) (?=at|around|about|this|after|last|yesterday|when|since)/i, '$1 ')
      .replace(/\b(\d+(?:\.\d+)?) (miles?|km|k)\b([^,;]*?),? (?:and|then) (\d+(?:\.\d+)?) (?:miles?|km|k) back\b/i, function (x, a, u, mid, b) { return Math.round((+a + +b) * 100) / 100 + ' ' + u; })
      .replace(/^((?:i )?(?:had |ate |drank )?)(?:an?|one) (?!hour|mile|minute|half|pound|cup)([a-z]+) and a half\b/i, '$11.5 $2')
      .replace(/^(?:i )?did (?:my )?(?:chest|back|legs?|arms?|shoulders?|abs|core|upper body|lower body|push|pull)(?: day)?(?: and (?:chest|back|legs?|arms?|shoulders?|abs|core))?(?: today)?[,:]? (?=[a-z -]+ \d)/i, '')
      .replace(/\b(no|without) ([a-z]+) and (?=(?:fries|chips|an? |some |one |coke|soda|coffee|tea|water|salad|soup|onion rings)\b)/gi, '$1 $2, ')
      .replace(/\b(?:zero|0|no|free of)[- ]alcohol (beer|wine)\b/gi, 'non alcoholic $1').replace(/\balcohol[- ]free (beer|wine)\b/gi, 'non alcoholic $1')
      .replace(/^(?:i am |im |i[’']m |feeling |so |really |very )+stressed out\b/i, 'stressed').replace(/^(?:my )?sleep was (?=[a-z]+$)/i, 'slept ')
      .replace(/^((?:i )?took (?:all )?(?:my )?(?:vitamins|supplements|meds|pills)),? (?:but )?(?:i )?(?:forgot|skipped|missed) (?:the |my )?(?=[a-z])/i, '$1 except ')
      .replace(/^(?:i )?(?:just )?(?:had |did |drank )?my (morning|afternoon|evening) (coffee|tea|huel|shake|smoothie|walk|run|water)$/i, '$2 this $1');
    // Sore places the way people put it, and words taken back.
    s = s.replace(/^(?:i )?(?:threw|put) (?:my )?back out$/i, 'back pain').replace(/^my ([a-z]+?)s? (?:is|are) (?:killing me|acting up|bothering me)$/i, '$1 pain')
      .replace(/^(?:i )?(?:rolled|twisted|sprained|hurt|tweaked|strained|pulled|jammed|stubbed|banged) my ((?:left |right )?[a-z]+)$/i, '$1 pain')
      .replace(/^.*\b(?:couldn?[’']?t|could not) (?:fall|get|go) back (?:asleep|to sleep)$/i, 'cant sleep').replace(/^(?:i[’']?m |i am |stayed )?sober(?: today| tonight)?$/i, 'no alcohol')
      .replace(/^(?:(?:no wait|wait|sorry|i meant|i mean)[, ]+|no, ?)(?=(?:an? |\d|one |two |three |half )|(?:coffee|decaf|tea|huel|water|beer|wine)\b)/i, '').replace(/^(.*\b(?:coffee|decaf|tea|huel|water|beer|wine|shake))s?,? not (?:an? |the )?[a-z]+$/i, '$1')
      .replace(/^((?:i )?(?:had |ate |drank ))(?:like|maybe|probably|about|around|roughly) (?=\d|an? |one |two |three )/i, '$1').replace(/^((?:my )?(?:waist|hips?|neck|chest|weight)) (?:is |was )?(?:down|up|back) to (?=\d)/i, '$1 ')
      .replace(/^(?:i )?(?:just )?(?:re ?fill?ed|finished|drank) my (?:water )?bottle (twice|two times|three times|3 times|2 times)$/i, function (x, n) { return (/^(?:tw|2)/i.test(n) ? 2 : 3) + ' bottles of water'; }).replace(/^another (\d{1,3} ?(?:oz|ounces|ml))$/i, '$1 water');
    s = s.replace(/^((?:an? |\d |had )*)(?:no|zero)[- ]sugar (?=(?:coffee|tea|latte|espresso|cappuccino)\b)/i, '$1');
    s = s.replace(/\bb ?12 (?=shot|injection)/gi, 'b-12 ').replace(/\b(\d) puffs? (?:of |from |on )?(?:my |the )?inhaler\b/gi, '$1 inhaler').replace(/\binhaler (\d) puffs?\b/gi, '$1 inhaler');
    s = s.replace(/^(?:i )?did (?:them|it) all$/i, 'all done');
    // Names with a number of their own: "5 guys burger" is one burger, "3 bean salad" one salad, "4 cheese pizza" no 32 slices.
    s = s.replace(/\b(?:from |at )?5 guys(?:['’]s?)? (?=[a-z])/gi, '').replace(/\b7 ?-?eleven (?=[a-z])/gi, '').replace(/\b(?:\d )?(?:cans? of )?7 ?-?up\b/gi, function (x) { return (/^(\d) (?=.*7)/.exec(x) || ['1 '])[0] + 'sprite'; }).replace(/\b(?:3 musketeers|100 grand)(?: bar)?\b/gi, 'candy bar').replace(/\b(?:2|two) good yogurt\b/gi, 'greek yogurt').replace(/\b(?:1 pot|one pot|57) (?=pasta|sauce)/gi, '')
      .replace(/\b(?:[3-9]|1[0-6]|three|four|five|six|seven) ?-?(layer (?:dip|cake|salad|burrito|bars?)|bean (?:salad|chili|soup)|alarm chili|berry (?:smoothie|blend|pie)|ingredient [a-z]+|grain (?:bread|toast|cereal|bagel)|(?:cheese|meat) (?:pizza|ziti|lasagna|pasta|ravioli|blend|mac(?: and cheese)?|sub|calzone))(?! slices?)(?=$|[ ,;])/gi, function (x, r) { return r.replace(/^(?:alarm|ingredient) /i, ''); });
    s = s.replace(/^([a-z ]*pizza) (\d{1,2}) slices?$/i, '$2 slices of $1').replace(/(^|, ?| and )((?:black |green |iced |hot |red |white |light )?(?:coffee|tea|wine|beer|latte|water|soda|espresso)) (\d{1,2}) (cups?|glass(?:es)?|mugs?|cans?|bottles?|pints?|shots?)(?=$|,| (?:and|at|this|yesterday)\b)/gi, '$1$3 $4 of $2');
    // The usual meal is the last one; "double huel" and "huel twice" are two.
    s = s.replace(/^(?:my |the )?(?:usual|regular|normal) (breakfast|lunch|dinner)$/i, 'same $1 as yesterday').replace(/^(breakfast|lunch|dinner) (?:as usual|same as (?:always|usual|yesterday))$/i, 'same $1 as yesterday').replace(/^((?:i )?(?:had )?)(?:a )?double (huel|shake|protein shake|portion of|serving of) ?/i, function (x, a, n) { return a + '2 ' + (/of$/i.test(n) ? '' : n + ' '); }).replace(/^((?:i )?(?:had )?)([a-z][a-z ]{2,}) (twice|(\d|two|three|four) times)$/i, function (x, a, n, t, k) { return /^(?:peed|pooped|ran|run|walked|lifted|napped|woke|up|brush\w*|floss\w*|took|nasal|nose)/i.test(n) ? x : a + ({ two: 2, three: 3, four: 4 }[k] || +k || 2) + ' ' + n; })
      .replace(/^(?:a )?home ?-?(?:cooked|made) meal$|^(?:my )?moms cooking$|^home meal$/i, 'homemade meal').replace(/^(breakfast|lunch|dinner|snack) was (?:about |around )?(\d{3,4})(?: ?k?cal(?:ories)?)?$/i, '$1 $2 cal');
    // Lifts the way they are written down at the gym.
    s = s.replace(/\b(plank|side plank|wall sit|dead hang|hang)s? (\d+) ?(s|secs?|seconds?|mins?|minutes?) ?[x×] ?(\d)\b/gi, '$4x$2 $3 $1').replace(/^([a-z][a-z -]+?) (?:at )?(?:body ?weight|bw) (?:x ?)?(\d{1,3})$/i, '$2 $1').replace(/^([a-z][a-z -]+?) (?:1 ?rm|(?:1|one) rep max|max(?:ed)?(?: out)?)(?: (?:at|of|was))? (\d{2,3})$/i, '$1 $2 x 1')
      .replace(/^([a-z][a-z -]+?) x ?(\d{1,2})((?:,? x ?\d{1,2})+)$/i, function (x, n, a, r) { return n + ' ' + a + r.replace(/,? x ?/gi, ', '); }).replace(/^((?:the |my )?(?:workout|gym|lifting|cardio|run|walk|yoga)) (?:is )?(?:done|finished|complete)$/i, 'did $1').replace(/^foam rolled$/i, 'foam rolling');
    s = s.replace(/^(?:add )?(?:an? )?tag:? (?=[a-z]{3})(?!last|that)/i, '').replace(/^(?:repeat|redo|copy) (?:my |the )?(?:last |yesterdays? |yesterday[’']s )(breakfast|lunch|dinner)$/i, 'same $1 as yesterday');
    // "Did bench 185 3x5 squats 225 3x5 then a shake": one lift after another with nothing between them. "Took 2 advil for it", "almonds all afternoon".
    s = s.replace(/((?:\d{2,3} )?(?:for )?\d{1,2} ?x ?\d{1,3}(?: (?:at |@ ?)?\d{2,3}(?! ?x)(?: ?(?:lbs?|pounds|kgs?))?)?) (?=([a-z]+(?: [a-z]+){0,2}) (?:at )?\d)/gi, function (x, a, n, i, all) { var w = /^(?:did )?[a-z]{3}/i.test(all) ? n.split(' ') : []; while (w.length && !lift(w.join(' '))) w.pop(); return w.length ? a + ', ' : x; }).replace(/^((?:i )?(?:went to|hit|was at) the gym(?: (?:at|around) [\d:]+(?: ?[ap]m)?)?),? (?:and )?(?:did |then )+/i, '$1, ')
      .replace(/^((?:i )?(?:took|had) .+) for (?:it|that|this)$/i, '$1').replace(/^(?:i )?(?:been )?(?:snack(?:ed|ing)|graz(?:ed|ing)|munch(?:ed|ing)|nibbl(?:ed|ing)) (?:on )?/i, 'had ').replace(/^((?:had )?[a-z][a-z ]+) all (?:day|morning|afternoon|evening|night)$/i, function (x, a) { return A_FOOD.test(a) ? a : x; });
    s = s.replace(/\bchicken burrito bowl\b/gi, 'burrito bowl').replace(/\b(?:steak|beef|barbacoa|carnitas) burrito bowl\b/gi, 'chipotle steak bowl').replace(/\b(energy|stress|mood|pain)( level)? (is|was) (one|two|three|four|five|six|seven|eight|nine|ten)\b/gi, function (x, a, b, c, n) { return a + ' ' + ('one two three four five six seven eight nine ten'.split(' ').indexOf(n.toLowerCase()) + 1); });
    // "Two coffees this morning and one this afternoon", "we had tacos, I had three", "two scoops of protein".
    s = s.replace(/^((?:i )?(?:just )?(?:had |drank |ate |took )?)((?:an?|one|two|three|four|five|six|\d+(?:\.\d+)?) )?([a-z][a-z ]*?)( (?:this morning|this afternoon|at (?:noon|lunch|\d{1,2}(?::\d\d)?(?: ?[ap]m)?)|with (?:breakfast|lunch)|after (?:breakfast|lunch)|earlier))(?:,? and|,)(?: then)? (one|two|three|four|another|\d)(?: more| one)? (?=(?:this|with|after|tonight|later|just now|at (?:noon|\d))\b)/i, function (x, a, q, n, t, k) { return a + (q || '') + n + t + ', ' + (/^another$/i.test(k) ? '1' : k) + ' ' + n + ' '; })
      .replace(/^((?:i |we )?(?:had |ate )?[a-z ]*[a-z]s),? (?:and )?i (?:had|ate) (one|two|three|four|five|six|\d{1,2})$/i, function (x, n, k) { return k + ' ' + n.replace(/^(?:i |we )?(?:just )?(?:had|ate|got) /i, ''); }).replace(/\b(scoops?|servings?) of protein\b(?! [a-z])/gi, '$1 of protein powder');
    s = s.replace(/^[a-z0-9 ]{3,40}?,? (?:no,? wait|wait,? no|scratch that|no,? i mean|i mean)[, ]+(?:i (?:had|meant) |it was |that was )?(?=(?:an? |the |some |\d+ )?[a-z]{3,}(?: [a-z]+){0,3}$)(?!make|cancel|never|not|that)/i, '');
    s = s.replace(/\b(?:a )?few (hours|minutes|days) ago\b/gi, function (x, u) { return (/^m/i.test(u) ? '5 ' : '3 ') + u + ' ago'; }).replace(/\b(?:a )?(?:little )?while ago\b/gi, '2 hours ago');
    // "I had a huel a banana and 2 eggs": after a food, "a" or a count begins the next thing.
    if (/^(?:(?:so |today |yesterday |this morning )?(?:i |we )?(?:just )?(?:had|ate|drank) )?(?:an?|some|one|two|three|four|five|six|\d) [a-z]/i.test(s)) s = s.replace(/\b([a-z]{3,}) (?=(?:an? (?!day|week|month|night|half|bit|lot|little|(?:few|couple)(?: of)? (?:days?|hours?|minutes?|bites?|sips?|times|weeks?|more)|side|minute|hour|while|quarter|third|time|la\b|friend|serving|per)|some (?!of|more|time)|(?:two|three|four|five|six|[2-9]) (?!slices?|cups?|pieces?|scoops?|servings?|ounces|grams|bottles? of them|cans of them|bites|tablespoons|teaspoons|sticks|squares|sets|reps|miles|minutes|hours|days|weeks|times|more|of|per|calories|percent|halves|large|small|oz|ml)[a-z]+s\b)[a-z]*)/gi, function (x, a) { return /^(?:had|ate|drank|have|has|with|and|for|from|the|plus|then|than|not|was|about|like|just|got|half|without|into|over|maybe|another|only|around|log|add|took|split|shared|one|two|three|four|five|six|all|both|such|also|too|later|last|type|these|those|least|most)$/i.test(a) ? x : a + ', '; });
    s = s.replace(/^(?:i )?(?:just )?(?:had|ate|drank) (?=[a-z][a-z ]* \d{1,2}$)(?!.*\b(?:at|around|by|about|type|number|level|for)\b)/i, '');
    // "At 11 last night I had a beer": the time goes behind what it belongs to, where it is read whole.
    s = s.replace(/\b(\d{1,2}) ?o[’']? ?clock\b/gi, '$1').replace(/^((?:at |around |about )?\d{1,2}(?::\d\d)? (?:this (?:morning|afternoon|evening)|in the (?:morning|afternoon|evening)|last night|tonight)),? (?:(?:i|we) )?(?:had |ate |drank |took )?(.+)$/i, function (x, t, r) { return /\bat \d|\bnoon\b|\bago\b|\b(?:this (?:morning|afternoon|evening)|last night|tonight|yesterday)\b/i.test(r) ? x : r + ' ' + (/^\d/.test(t) ? 'at ' + t : t); });
    s = s.replace(/^((?:my |morning )?(?:weight|bp|blood pressure|pulse|temp|waist|mood|energy|stress|water|coffee|breakfast|lunch|dinner)) ?[:=] ?(?=\d)/i, '$1 ');
    // Dictated with no commas: "eggs for breakfast a salad for lunch", "coffee at seven huel at nine", "slept great feeling good energy is four".
    var MEAL = '(?:breakfast|brunch|lunch|dinner)'; if ((s.match(new RegExp('\\bfor ' + MEAL + '\\b', 'gi')) || []).length > 1) s = /^(?:(?:today |yesterday )?i (?:had |ate )|today |yesterday )?for /i.test(s) ? s.replace(new RegExp('([a-z\\d]) (?:and )?(?=for ' + MEAL + '\\b)', 'gi'), function (x, a, i, all) { return /\bhad$|\bate$|^today$|^yesterday$/i.test(all.slice(0, i + 1)) ? x : a + ', '; }) : s.replace(new RegExp('(\\bfor ' + MEAL + ') (?:and )?(?=[a-z\\d])(?!at |around |today|yesterday|this |last )', 'gi'), '$1, ');
    s = s.replace(/\b(at|around) (one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b(?! (?:oh|o|hundred|point|five|ten|fifteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|pounds|kilos|percent|of))/gi, function (x, a, n) { return a + ' ' + ('one two three four five six seven eight nine ten eleven twelve'.split(' ').indexOf(n.toLowerCase()) + 1); })
      .replace(/ (?:has )?(?:started|began|came on|kicked in) (?:at|around|about) (?=\d)/gi, ' at ').replace(/ around (\d{1,2}(?::\d\d)?),? (?:so |and )?(?:i )?(?=took )/gi, ' at $1, ').replace(/\b(?:an? )?snack (?=(?:some|an?) [a-z])/gi, '');
    if (/^(?:i )?(?:slept|feeling|feel|energy|mood|stress)\b/i.test(s)) s = s.replace(/([a-z\d]) (?:and )?(?=(?:feeling|energy|mood|stress)(?: level)?(?: is| was)? (?:\d|one\b|two\b|three\b|four\b|five\b|good|great|ok|okay|bad|low|high|tired|calm|fine))/gi, '$1, ');
    // "Chicken 6oz rice 1 cup", "4 oz beef 1/2 cup beans", "eggs 3 bacon 2 toast 1": an amount for each, and nothing between them. "Huel + banana", "huel/banana".
    s = s.replace(/([a-z)]) ?\+ ?(?=[a-z\d])/gi, '$1, ').replace(/\b(?!mac\b|half\b)([a-z]{3,}) ?\/ ?(?=[a-z]{3,})(?!hr|hour|min|day|week|or\b)/gi, function (x, a) { return /^(?:and|her|his|yes|per)$/i.test(a) ? x : a + ', '; });
    s = s.replace(/^([a-z]{3,}(?: [a-z]{3,}){0,2}) (1\/2|1\/4|3\/4|0?\.\d+)$/i, function (x, a, n) { return /weight|temp|a1c|creatinine|ratio|tsh|at$/i.test(a) || pill(a) || PILLS.test(a.split(' ')[0]) ? x : n + ' ' + a; });
    var U = '(?:oz|ounces?|g|grams?|cups?|tbsps?|tsps?|slices?|pieces?|scoops?)', AM = '\\d+(?:[./]\\d+)? ?' + U, WD = '[a-z]{3,}(?: [a-z]{3,}){0,3}';
    if (new RegExp('^(?:(?:i )?(?:had|ate) )?' + WD + ' ' + AM + '(?: (?:and )?' + WD + ' ' + AM + ')+$', 'i').test(s)) s = s.replace(new RegExp('(' + AM + ') (?:and )?(?=[a-z]{3})', 'gi'), '$1, ');
    else if (new RegExp('^(?:(?:i )?(?:had|ate) )?' + AM + ' ' + WD + '(?: ' + AM + ' ' + WD + ')+$', 'i').test(s)) s = s.replace(new RegExp('([a-z]{3,}) (?=' + AM + '\\b)', 'gi'), function (x, a) { return /^(?:had|ate)$/i.test(a) ? x : a + ', '; });
    else if (/^(?:(?:i )?(?:had|ate) )?(?:[a-z]{3,}(?: [a-z]{3,})? [1-9] ?){2,}$/i.test(s) && !/\b(?:mood|energy|stress|pain|level|bench|squats?|rows?|curls?|sore\w*|sleep|type|at|for|than|bm)\b/i.test(s)) s = s.replace(/([a-z]{3,}(?: [a-z]{3,})?) ([1-9])(?= [a-z])/gi, '$1 $2,');
    // A shake beside a burger is a milkshake.
    s = s.replace(/^((?=.*\b(?:burgers?|cheeseburger|fries)\b).+?\b(?:and|,) ?(?:a )?)shake$/i, '$1milkshake').replace(/^(?:the )?same (breakfast|lunch|dinner)$/i, 'same $1 as yesterday');
    // "Chicken sandwich large fry" is two things; "popcorn bag" and "pad thai half" say how much at the end.
    s = s.replace(/^((?:[a-z'-]+ )*(?:sandwich|burger|cheeseburger|hamburger|nuggets|tenders|wrap|hot dog|double double|mcdouble|big mac|whopper|sub|cheesesteak)),? (?:and )?(?=(?:(?:small|medium|large|animal|waffle|curly|cajun) )?(?:style )?(?:fry|fries|onion rings|tots)(?:$|,| and | with ))/i, '$1, ').replace(/^(popcorn|chips|pretzels|candy|almonds|nuts|jerky|trail mix) (bag|bowl|handful)$/i, '$2 of $1').replace(/^((?:[a-z]+ ){0,3}(?!and |a |ate |had |slept|only|about)[a-z]{3,}) half$/i, 'half $1');
    // The machine's own settings aren't the minutes: "elliptical 30 level 8", "incline walk 30 3.5 mph". "Swings 50 53 lb" is reps, then the weight.
    s = s.replace(/^((?=.*\b(?:walk\w*|treadmill|elliptical|stair\w*|bike\w*|peloton|run|ran|row\w*|cardio|spin)\b).+?\d.*?),? (?:(?:at |on )?(?:level|lvl|incline|resistance|speed) \d{1,2}(?:\.\d)?%?|(?:at )?\d{1,2}(?:\.\d)? ?mph)(?:,? (?:at |on )?(?:(?:level|lvl|incline|resistance|speed) \d{1,2}(?:\.\d)?%?|\d{1,2}(?:\.\d)? ?mph))?$/i, '$1').replace(/^([a-z][a-z -]+?) (\d{1,3}) (\d{2,3}) ?(lbs?|kgs?)$/i, function (x, a, n, w, u) { return lift(a) ? a + ' ' + w + ' ' + u + ' 1x' + n : x; });
    // "Pain in my lower back 4", "normal poop".
    s = s.replace(/^((?:i have |have |got )?(?:a |an |some |really |very )*(?:bad |sharp |dull |mild |slight |severe |terrible |intense )?)pains? (?:in|on) (?:my |the )?((?:left |right |lower |upper )?[a-z]+)(?= ?$| \d{1,2}(?: ?\/ ?10)?$| (?:after|since|when|while|from|today|this|all|for) )/i, '$1$2 pain').replace(/\b(?:lower|upper|mid|middle) back (?=(?:pain|aches?|hurts?)\b)/i, 'back ')
      .replace(/^(?:a |an |had a )?(?:normal|regular|good) (?:bm|poop|stool|bowel movement)$|^(?:my )?(?:bm|poop|stool)(?: (?:was|is))? (?:normal|regular|good|fine)$/i, 'type 4');
    // "Dizzy when standing", "pain 6 in my knee", "bm 4", "dark pee", "8/10 day".
    s = s.replace(/^((?:i |im |i[’']m |feel(?:ing)? |a bit |a little |so |really )*)(dizzy|light ?headed|nauseous|nausea|headache|shaky|short of breath|numb|anxious) (?:when(?:ever)?|while|before|during|every time|from) (?:(?! and | then )[^,;])+$/i, '$2').replace(/^pain (\d{1,2})(?: ?\/ ?10)?(?: in)? (?:my |the )?(?:left |right |lower |upper )?([a-z]+)$/i, '$2 pain $1/10')
      .replace(/^(?:bm|poop|stool|bowel movement)[ :]+(?:was )?(?:a )?([1-7])$/i, 'type $1').replace(/^(?:a |an )?(\d{1,2}) ?(?:\/|out of) ?10 day$/i, function (x, n) { return +n <= 10 ? 'mood ' + Math.max(1, Math.round(+n / 2)) : x; })
      .replace(/^(?:my )?(?:pee|urine) (?:is |was |looks? )?(clear|pale|light|light yellow|pale yellow|yellow|dark|dark yellow|amber)$/i, '$1 pee');
    // The short ways to say a dose: "vit d", "mag and d", "took an extra magnesium", "everything but zinc", "headache took advil", "advil for my back".
    s = s.replace(/\bvit\.? ?(?=[a-ek](?:\d{1,2})?\b)/gi, 'vitamin ').replace(/\bmag(?= (?:and|,)|,|$)/gi, 'magnesium').replace(/\b(magnesium|zinc|iron|calcium|creatine|vitamin [a-z]\d*)((?:,| and|, and) )([cdek]\d?|b12)(?=$|,| and)/gi, '$1$2vitamin $3')
      .replace(/^(?:i )?(?:only |just )?took half (?:of )?(?:my |the |a dose of )(?=[a-z]{3})(?!hour|walk)/i, 'took dosex0.5 ').replace(/^(?:i )?(?:took|had) (?:an? )?(?:extra|another|one more) (?=[a-z]{3})/i, 'took ')
      .replace(/^(?:i )?(?:took )?(?:everything|all(?: of them)?) (?:but|except|minus|besides)(?: for)? (?:the |my )?(?=[a-z]{3})/i, 'took all my pills except ')
      .replace(/^(?:i )?(?:(?:had |have )?(?:an? |my )?)(headache|migraine|heartburn|nausea|cramps|cough|cold|allergies|fever|backache),? (?:so )?(?:i )?(?:took|and took) (.+)$/i, '$1, took $2')
      .replace(/^(?:i )?((?:took |had )?)(.+?) (?:because(?: of)?|for|since i had|due to|cuz)(?: (?:an?|my|the|this))* (headache|migraine|heartburn|nausea|cramps|cough|cold|allergies|fever|back(?: pain|ache)?|neck|knee|sleep|pain|tooth(?:ache)?|throat|stomach|shoulder|hip|foot)(?=$| (?:at|this|last|yesterday|an? |\d))/i, function (x, a, n, w) { return PILLS.test(n.toLowerCase().replace(/^(?:\d+|an?|some) /, '').split(' ')[0]) || pill(n) ? a + n : x; })
      .replace(/^(?:i )?((?:took |had )?)(.+?) (after|before) (?=(?:breakfast|lunch|dinner|supper|bed)$)/i, function (x, a, n, w) { return pill(n.toLowerCase()) ? a + n + ' at ' : x; })
      .replace(/^(?:i )?(?:took |had )?([a-z]+) twice$/i, function (x, n) { return PILLS.test(n.toLowerCase()) ? 'took 2 ' + n : x; }).replace(/^(?:i )?(?:used|took) (?:my |the )?(?=inhaler|ear drops|nasal spray|nose spray)/i, '')
      .replace(/\b(vitamin c|magnesium(?: glycinate| citrate| threonate)?|zinc|calcium|fish oil|omega ?-?3|ashwagandha|l-? ?theanine|turmeric|potassium) (\d{2,4})(?! ?(?:mc?g|g|\d|%|:|am\b|pm\b|kcal|cal))\b/gi, function (x, n, v) { return +v >= (/^zinc/i.test(n) ? 15 : 50) && !/^(?:[1-9]|1[0-2])(?:15|30|45)$/.test(v) ? n + ' ' + v + ' mg' : x; }).replace(/\bvitamin d ?3? (\d{3,5})(?! ?(?:iu|mc?g|\d))\b/gi, function (x, n) { return +n >= 400 ? 'vitamin d ' + n + ' iu' : x; });
    // "Gabapentin 300", "amlodipine 5": the strength. Two of something is two tablets; insulin is units and an inhaler puffs.
    s = s.replace(/(^|[^\d])\.(\d+ ?(?:mg|mcg))\b/gi, '$10.$2').replace(/\b([a-z]+) (\d{0,4}(?:\.\d+)?)(?=$|[,;]| (?:and|at|this|yesterday|today|tonight|last|with|before|after)\b)/gi, function (x, n, v) { return v && PILLS.test(n.toLowerCase()) && (+v % 1 || +v >= (OTC.test(n.toLowerCase()) ? 25 : 3)) ? n + ' ' + (+v) + ' mg' : OTC.test(n.toLowerCase()) && +v > 6 && +v < 13 ? n + ' at ' + v : x; });
    // A medicine with its strength said another way: "tylenol 500 x2", "2 extra strength tylenol", "ibuprofen 400 every 6 hours", "d3 5000".
    s = s.replace(/\bextra[- ]strength (tylenol|acetaminophen)\b/gi, '500 mg $1').replace(/^((?:i )?(?:took )?)([a-z]+) (\d{2,4}) ?(?:mg)?,? ?(?:x|×|times) ?(\d)$/i, function (x, a, n, mg, k) { return PILLS.test(n.toLowerCase()) ? a + k + ' ' + mg + ' mg ' + n : x; })
      .replace(/^((?:i )?(?:took |taking )?([a-z]+)(?: \d{1,4}(?: ?mg)?)?) every (?:\d{1,2}|four|six|eight|twelve)(?: to \d{1,2})? hours$/i, function (x, a, n) { return PILLS.test(n.toLowerCase()) ? a : x; })
      .replace(/^((?:i )?(?:took )?)d ?-?3 (\d{3,5})$/i, '$1vitamin d $2 iu').replace(/^((?:i )?(?:took )?)half (?:a |my )?(?:usual )?dose of (?=[a-z])/i, '$1dosex0.5 ').replace(/^((?:i )?(?:took |had |having |taking |eating |drinking )?(?!(?:better|gone|over|ok|okay|fine|good|sick|awake|home|up|in|out|at|until|till)\b).*?[a-z\d]),? (?:just |right )?now$/i, '$1').replace(/^((?:i )?(?:accidentally )?(?:took )?)(?:(?:a )?double dose(?: of)?|doubled(?: up on)?|2 doses of|two doses of) (?:my )?(?=[a-z]{4,}$)/i, 'took dosex2 ').replace(/^((?:i )?(?:took )?)(?:(?:a )?double dose(?: of)?|2 doses of|two doses of) (?=[a-z])/i, '$1dosex2 ').replace(/^((?:i )?(?:took )?)(?:(?:a )?triple dose(?: of)?|3 doses of|three doses of) (?=[a-z])/i, '$1dosex3 ').replace(/\b(\d) sprays? of (?=[a-z]+$)/i, '$1 ');
    s = s.replace(/\bchicken fries\b/gi, 'chicken strips');
    // A whole bird is four quarters. "Frozen pizza half" and "ribs half rack" say the amount last.
    s = s.replace(/\b(?:an? |one )?(half (?:an? |of an? )?|whole |entire |quarter (?:of an? )?)(?:costco )?rotisserie chicken\b/gi, function (x, h) { return (/^h/i.test(h) ? 2 : /^q/i.test(h) ? 1 : 4) + ' quarters of rotisserie chicken'; }).replace(/^((?:i )?(?:had |ate )?)(?:an? |one )?chicken wing$/i, '$11 chicken wing')
      .replace(/^(?:a |baby back )?ribs,? (half|full|whole) rack$/i, function (x, h) { return (/^h/i.test(h) ? 'half a' : '1') + ' rack of ribs'; }).replace(/^((?:frozen |cheese |pepperoni )*(?:pizza|sandwich|burrito|burger|sub|bagel|salad|wrap)),? half$/i, 'half a $1')
      .replace(/\b(pancakes|waffles|eggs|tacos|cookies|wings|meatballs|enchiladas|tamales) (\d{1,2}) (?=with )/gi, '$2 $1 ');
    // How much of it, in kitchen words.
    s = s.replace(/\b(?:an? )?(two|three|four|five|[2-5])[- ]eggs? omelet(te)?s?\b/gi, function (x, n) { n = { two: 2, three: 3, four: 4, five: 5 }[n.toLowerCase()] || +n; return n < 3 ? 'small omelet' : n > 3 ? 'large omelet' : 'omelet'; })
      .replace(/\b(?:extra[- ]large|xl|jumbo|big|huge) (?:pizza slice|slice of pizza)\b/gi, '1.5 slices of pizza').replace(/\bkids?[- ]size /gi, 'small ').replace(/\bben (?:and|&|n) jerry[’']?s?\b(?: ice cream)?/gi, 'ice cream')
      .replace(/\b(?:an? |one )?sticks? of butter\b/gi, '8 tbsp butter').replace(/\b(?:an? |one )?pats? of butter\b/gi, '1 tsp butter').replace(/\b(strips?|rashers?|pieces?) of (turkey )?bacon\b/gi, function (x, u, t) { return (/s$/.test(u) ? 'slices' : 'slice') + ' of ' + (t || '') + 'bacon'; })
      .replace(/\b(?:an? |the |whole |one |entire )*loaf of (?=(?:[a-z]+ )?bread\b)/gi, '16 slices of ').replace(/\bdouble (?:portion|helping|serving|order) of (?=[a-z])/gi, '2 servings of ')
      .replace(/\b(?:an? )?(?:splash|dash|dollop|bit) of (?=(?:[a-z]+ )?(?:milk|cream|creamer|half and half|ketchup|mayo|ranch|sour cream|whipped cream)\b)/gi, '1 tbsp ').replace(/\b(?:an? )?(?:drizzle|squeeze) of (?=(?:honey|syrup|maple syrup|olive oil|ranch|ketchup|sriracha)\b)/gi, '1 tsp ').replace(/\b(?:an? )?sprinkle of (?=(?:[a-z]+ )?cheese\b)/gi, '0.25 oz ')
      .replace(/\b(?:(\d|an?|one|two|three|four|five) )?fun[- ]size (?:bars? of )?(snickers|twix|kit ?kats?|milky ways?|butterfingers?|reese[’']?s|candy bars?|candy|3 musketeers|baby ruths?)\b/gi, function (x, n) { return Math.round(({ two: 2, three: 3, four: 4, five: 5 }[String(n).toLowerCase()] || +n || 1) * 2) + ' mini candy bars'; }).replace(/\bking[- ]size (?=snickers|twix|kit ?kat|milky way|butterfinger|reese|candy bar)/gi, '1.8 ');
    s = s.replace(/\b(?:an? )?(?:5|five)[- ]hour energy(?: shot| drink)?\b/gi, '200 mg caffeine');
    // Drinks by the names they go by: a pot is six cups, a red eye a coffee with a shot in it, a double two shots.
    s = s.replace(/\b(?:an? |one )?(half (?:an? |of an? )?)?(?:an? )?(?:full |whole )?pot of coffee\b/gi, function (x, h) { return h ? '3 cups of coffee' : '6 cups of coffee'; }).replace(/^((?:i )?(?:had |drank )?)(?:an? )?(?:red eye|shot in the dark)(?: coffee)?(?= at | this |$)/i, '$1158 mg caffeine')
      .replace(/\btriple(?:[- ]shot)? (latte|cappuccino)\b/gi, 'venti $1').replace(/\b(?:an? )?double (whiske?y|vodka|bourbon|scotch|tequila|rum|gin)(?! and| ?coke| ?tonic| ?soda)\b/gi, '2 shots of $1').replace(/\b(whiske?y|vodka|rum|jack) (coke|soda|sprite|ginger ale)\b/gi, '$1 and $2')
      .replace(/\b(?:an? )?tall ?boys?(?: of (?:beer|[a-z]+))?\b/gi, '16 oz beer').replace(/\b(?:an? )?nip of (?=[a-z])/gi, '1 shot of ').replace(/\bliquid death\b/gi, 'sparkling water').replace(/\b(?:a |my )?(?:hydro ?flask|yeti|nalgene|stanley)(?: cup| bottle)?(?: of water)? (\d{2,3}) ?(?:oz|ounces)\b/gi, '$1 oz water').replace(/\b(\d{2,3}) ?(?:oz|ounce) (?:hydro ?flask|yeti|nalgene|stanley)(?: cup| bottle)?(?: of water)?\b/gi, '$1 oz water');
    // "Magnesium 2 capsules" is two capsules of it, and "9:30 huel" is a Huel at 9:30.
    s = s.replace(/(^|, ?| and )((?:i )?(?:took |had )?)((?:(?!and\b)[a-z][a-z-]*)(?: (?!and\b)[a-z][a-z-]*)*?) (\d{1,2}|an?|one|two|three) (capsules?|pills?|tablets?|softgels?|gumm(?:y|ies)|scoops?)(?=$|,| and | at | this | last | yesterday)/gi, function (x, a, v, n, q, u) { return / and |^and |\b(?:with|of|plus|then|at)\b/i.test(n) ? x : a + v + q + ' ' + u + ' of ' + n; });
    s = s.replace(/^((?:1[0-2]|0?[1-9]):[0-5]\d(?: ?[ap]\.?m\.?)?),? (?=[a-z])(?!(?:am|pm|a\.m|p\.m)\b)([^:]+)$/i, function (x, c, r) { return /\b(?:mile|run|ran|row\w*|plank\w*|pace|swim|\d ?k|at \d|am|pm|last|yesterday|hold|hang|sit|min\w*)\b/i.test(r) ? x : r + ' at ' + c; }).replace(/^((?:1[0-2]|0?[1-9]):[0-5]\d(?: ?[ap]m)?),? ([a-z][a-z ]*) yesterday$/i, '$2 yesterday at $1');
    s = s.replace(/^((?:\d+ ?-?min(?:ute)?s? (?:of )?)?)(?:did )?(?:deep breathing|breathing exercises?)(?=$| \d| for \d)/i, '$1breathwork').replace(/^(?:i )?(?:broke|broke) my fast\b/i, 'meal').replace(/^(?:i )?(?:ate|had (?:lunch|dinner|food)) at an? restaurant\b/i, 'ate out')
      .replace(/\bwedding (?:food|meal|dinner)\b/gi, 'restaurant meal').replace(/\b(?:an? )?sleeve of (?=oreos|cookies)/gi, '12 ').replace(/\b(?:an? )?sleeve of (?=(?:saltines|ritz|crackers))/gi, '35 ').replace(/\brx ?bar\b/gi, 'protein bar').replace(/\bcore power(?: elite)?(?: 42| 26)?\b/gi, 'fairlife shake');
    // Everyday names for what Lumen has under another.
    s = s.replace(/\b(?:club soda|soda water|seltzer water|carbonated water)\b/gi, 'sparkling water').replace(/\b(?:iced?|cold|hot|warm|lemon|tap|filtered|bottled|plain|cucumber) water\b(?! bottle)/gi, 'water').replace(/\b(teas?|water)((?: with honey)?)(?:,| and| with) (?:a )?(?:squeeze of |slice of |some )?lemon\b(?!-| ?lime| bar| cake| loaf)/gi, '$1$2')
      .replace(/\b(vodka|tequila|gin|whiske?y|rum)(?: and| with)? (?:club )?(?:soda|sparkling water)(s?)\b/gi, '$1$2').replace(/\b(?:an? )?double (vodka|rum|gin|whiske?y|tequila|bourbon|scotch) (and |& )?(coke|tonic|soda|ginger|ginger ale|cranberry|sprite|diet coke|cola)\b/gi, '$1 $2$3, 1 shot of $1').replace(/\b(two|three|2|3) double (vodka|rum|gin|whiskey|whisky|tequila|bourbon|scotch)s?\b/gi, function (x, n, d) { return ({ two: 4, three: 6 }[n.toLowerCase()] || n * 2) + ' shots of ' + d; }).replace(/\b(?:an? )?double (vodka|rum|gin|whiske?y|tequila|bourbon|scotch)(?= *$| *[,;]| (?:at|with|before|after|last) )/gi, '2 shots of $1').replace(/\bmike[’']?s(?: hard(?: lemonades?)?)\b/gi, 'hard lemonade').replace(/\b(glass(?:es)?|bottles?) of (red|white|ros[eé]|cab|port|pinot|vino)(?= *$| *[,;.&+]| (?:and|with|at|last|before|after|for|plus|then|on|this|today|around|tonight|yesterday)\b)/gi, function (x, g, c) { return g + ' of ' + ({ cab: 'cabernet', vino: '', 'rosé': 'rose wine', rose: 'rose wine', pinot: 'pinot noir' }[c.toLowerCase()] || c + ' wine').replace(/^$/, 'wine'); }).replace(/\bmichelob(?: ultra)?s?\b/gi, 'light beer').replace(/\b(?:high noon|nutrl|topo chico hard seltzer)s?\b/gi, 'hard seltzer').replace(/\barnold palmers?\b/gi, 'sweet tea').replace(/\bkool[- ]?aid\b/gi, 'lemonade');
    s = s.replace(/\b(?:la ?croix|topo ?chico|bubly|perrier|(?:san )?pellegrino|spindrift|waterloo sparkling(?: water)?)\b/gi, 'sparkling water').replace(/\bbody ?armou?r\b(?! lite)/gi, 'gatorade')
      .replace(/\beggs (?:over easy|over medium|over hard|sunny[- ]side[- ]up)\b/gi, 'fried eggs').replace(/\b(tuna|salmon|turkey|ham|chicken|eggs?) on (toast|sourdough|rye|a bagel)\b/gi, '$1 and $2')
      .replace(/\b(banana|spinach|kale|mango|oats) (?=(?:banana|spinach|kale|mango|oats)\b)/gi, '$1, ').replace(/^taco tuesday,? (?=\S)/i, '')
      .replace(/^(.*?)\b(\d|one|two|three) ([a-z][a-z ]*?) (at \d{1,2}(?::\d\d)?(?: ?[ap]m)?),? and (?:then )?(\d|one|two|three) more (?=at \d)/i, '$1$2 $3 $4, $5 $3 ')
      .replace(/^(grip(?: strength)?(?: is| was)? 1\d\d)$/i, us ? '$1 lb' : '$1');
    // "Woke up at 7 had a huel at 7:30": the night is the ring's, the rest is logged. "Took my temperature 98.4" is the reading.
    s = s.replace(/^(?:i )?(?:woke up|got up|was up)(?: (?:at|around|about) \d{1,2}(?::?\d\d)?(?: ?[ap]m)?),? (?:and |then )*(?:i )?(?=(?:had|ate|took|drank|weighed|went|did|ran|walked)\b)/i, '')
      .replace(/^(?:i )?(?:just )?(?:took|checked) my (?=(?:temperature|temp|blood pressure|bp|pulse|weight|oxygen|blood sugar)\b.*\d)/i, '');
    // Dictated in one breath: "a huel at 7 a coffee at 8 and a salad", "protein bar around 3 and another at 5", "two eggs toast and a coffee".
    s = s.replace(/([a-z]{3,}) (?:around|about) ((?:1[0-2]|[1-9])(?::[0-5]\d)?)(?= ?(?:and|then|,)|(?<=:\d\d)$)/gi, function (x, a, h) { return /^(?:ran|run|walk(?:ed)?|biked?|swam|swim|drank|had|ate|for|was|slept|mile|miles|time|did|took|weigh\w*|energy|stress|mood|pain)$/i.test(a) ? x : a + ' at ' + h; })
      .replace(/( at (?:1[0-2]|[1-9])(?::[0-5]\d)?(?: ?[ap]m)?) (?=(?:a|an|another|one|two|some) [a-z]{3,})/gi, '$1, ')
      .replace(/\b(\d|two|three|four) eggs (?=(?:toast|bacon|sausage|hash browns?|oatmeal|coffee)\b)/gi, '$1 eggs, ')
      .replace(/^((?:my )?(?:bp|blood pressure)\b.*?\d),? (?:with |and )?(?:a |my )?(?:pulse|heart rate)(?: (?:of|was|at|is))? (?=\d)/i, '$1, pulse ')
      .replace(/^((?:i )?(?:just )?(?:took|take|had) .+?|(?:\d |two |one )?[a-z]+(?: \d+ ?(?:mg)?)?) for (?:my |a |the |this |some )?(?:bad |slight )?(?:head|tooth|stomach|back|neck|knee|body)? ?-?(?:aches?|pains?|headaches?|migraines?|fever|cramps|allerg(?:y|ies)|heartburn|sore throat|cold|sleep)$/i, '$1')
      .replace(/^(?:i )?(?:just )?(?:had |ate )?(?:my |the )usual (breakfast|lunch|dinner)$/i, 'same $1');
    s = s.replace(/^check-in\b/i, 'check in').replace(/^(?:one|1) more (?=[a-z])/i, '').replace(/^(two|three|2|3) more (?=[a-z])/i, '$1 ').replace(/^(?:im |i am |i feel |feel |feeling )?fine$/i, 'feeling ok')
      .replace(/^((?:my )?(?:[a-z]+ )?(?:head|throat|back|neck|knee|stomach|tummy|belly|jaw|shoulder|hip|foot|ankle|wrist|elbow|leg|arm|hand|finger|ear)s? (?:hurts?|aches?)|sneezing|coughing|nauseous|dizzy) (?:a little(?: bit)?|a bit|a lot|so much|really bad(?:ly)?)$/i, '$1');
    // "Mood good energy low stress 3": each feeling on its own.
    if ((s.match(/\b(?:mood|energy|stress)\b/gi) || []).length > 1) s = s.replace(/(\S) (?:and )?(?=(?:mood|energy|stress) (?:is |was )?(?:\d|very|really|pretty|so|good|great|ok|okay|fine|bad|low|high|awful|terrible|medium))/gi, function (x, a) { return /[,;]/.test(a) ? x : a + ', '; });
    s = s.replace(/\b(weigh(?:t|ed)?|energy|stress|mood|pulse|temp(?:erature)?)( is| was| at)? (?:about|around|roughly) (?=\d)/gi, '$1 ');
    // "Around 8ish", "half past nine", "quarter to 7": clock times.
    s = s.replace(/\b(?:at |around |about )?(\d{1,2}(?::\d\d)?) ?ish\b/gi, 'at $1').replace(/^(.*[a-z]) (?:around|about) (\d{1,2})$/i, function (x, a, h) { return +h <= 12 && !/\b(?:ran|run|walk(?:ed)?|biked?|swam|swim|drank|had|ate|for|of|is|was)$/i.test(a) ? a + ' at ' + h : x; }).replace(/\b(?:at )?(half|quarter) (past|to|after|till) (one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|1[0-2]|[1-9])\b/gi, function (x, a, b, h) { h = HOUR[h.toLowerCase()] || +h; var back = /^t/i.test(b); return 'at ' + (back ? h === 1 ? 12 : h - 1 : h) + (/^h/i.test(a) ? ':30' : back ? ':45' : ':15'); });
    // Sets and reps the other way round, and a total in sets.
    s = s.replace(/\b(\d{1,2}) reps?,? (?:x |for )?(\d{1,2}) sets?\b/gi, '$2x$1').replace(/\b(\d{1,2}) ?x ?(\d{1,2}) ?x ?(\d{3})\b/gi, '$1x$2 $3').replace(/\b(\d{2,3}) ?x ?(\d{1,2}) ?x ?(\d{1,2})\b/gi, function (x, a, b, c) { return +a > 40 ? a + ' ' + c + 'x' + b : x; })
      .replace(/^(?:did )?(\d{2,3}) ([a-z][a-z -]+?) in sets of (\d{1,2})$/i, function (x, n, l, k) { return n % k || !liftOf(l.toLowerCase()) ? x : n / k + ' sets of ' + k + ' ' + l; }).replace(/^(\d{1,2}) sets of ([a-z][a-z -]+?) (?:at|with) (\d{2,3}) for (\d{1,2})$/i, '$2 $3 $1x$4');
    s = s.replace(/\b(\d{1,2}) sets?,? (?:of )?(\d{1,2})(?: reps?)?$/i, '$1x$2').replace(/\b(\d{1,3}) ?(?:lbs?|pounds?)? (?:each|per) (?:arm|hand|side|leg)\b/i, '$1');
    // Plates on a bar: two a side is 225.
    s = s.replace(/^((?:did )?(?:barbell )?(?:bench(?:ed)?(?: press)?|squat(?:s|ted)?|dead ?lift(?:s|ed)?)) (?:at |with )?(1|2|3|4|one|two|three|four) plates?\b/i, function (x, l, n) { return l + ' ' + (45 + 90 * ({ one: 1, two: 2, three: 3, four: 4 }[n.toLowerCase()] || +n)); });
    s = s.replace(/^(?:played |a round of )?(disc golf|golf) (?:(?:18|9|nine|eighteen) holes)$/i, 'played $1').replace(/^(?:foam roll(?:ed|ing|er)?|rolled out)\b(?=.*\d)/i, 'stretching').replace(/^rode (?:the )?(?:peloton|stationary bike|exercise bike)\b/i, 'bike');
    // Metres and yards, said of a row, a swim or a run.
    if (/^(?:i )?(?:row|swim|swam|ran|run|erg)/i.test(s)) s = s.replace(/\b(\d{3,5}) ?(m|meters?|metres?|yards?|yds?)\b/i, function (x, n, u) { return Math.round(n * (/^y/i.test(u) ? .9144 : 1)) / 1000 + ' km'; });
    t = s.toLowerCase().replace(/[’']/g, '').replace(/[.!]+$/, '').replace(/\s+/g, ' ').trim();
    if ((m = /^(?:bp |blood pressure )?(\d{2,3})(?: ?\/ ?| over | )(\d{2,3}),? (\d{2,3})$/.exec(t)) && +m[1] > +m[2] + 10 && +m[1] >= 80 && +m[2] >= 40 && +m[3] >= 35 && +m[3] <= 150 && (/^b/.test(t) || /\/|over/.test(t))) return 'bp ' + m[1] + '/' + m[2] + ' pulse ' + m[3];
    if ((m = /^(\d{2,3}(?:\.\d+)?) ?(lbs?|pounds?|kgs?)?,? (?:and |at )?(\d{1,2}(?:\.\d+)?) ?% ?(?:body ?)?fat$/.exec(t))) return 'weight ' + m[1] + ' ' + (m[2] || '') + ' body fat ' + m[3];
    var WHOLE = [
      [/^(?:i )?(?:just )?(?:re ?fill?ed|filled|finished|drank|emptied) (?:my |the |a )?(\d{2,3}) ?(?:oz|ounces?) bottle$/, '$1 oz water'],
      [/^(?:took )?(?:an? |one |1 )?caffeine (?:pill|tablet|capsule)$/, '200 mg caffeine'], [/^(?:took )?half a caffeine (?:pill|tablet|capsule)$/, '100 mg caffeine'], [/^(?:took )?(?:2|two) caffeine (?:pill|tablet|capsule)s$/, '400 mg caffeine'],
      [/^(\d+(?:\.\d+)? ?(?:k|km)) (?:in )?(\d{1,3}:\d\d)$/, 'ran $1 $2'],
      [/^((?:lifted|lifting|gym|worked out)(?: for)? \d+ ?(?:min|mins|minutes|hours?)),? (?:push|pull|leg|legs|upper|lower|chest|back|arm|full body)(?: day)?$/, '$1'],
      [/^(\d{2,4}) ?(ml|oz|ounces?)$/, '$1 $2 water'],
      [/^(?:i )?(?:just )?(?:re ?fill?ed|filled(?: up)?|finished|drank|emptied) (?:my|the|a|another) (?:water )?bottle$/, 'bottle of water'],
      [/^(?:doppio|double (?:shot )?(?:of )?espresso|espresso double)$/, '2 espressos'],
      [/^(?:(?:i )?(?:did|had|took|went to)(?: an?| the)? )?(?:peloton|spin(?:ning)?|cycling) (?:class|ride|workout|session)$|^(?:did )?(?:the |my )?peloton$/, 'bike ride'],
      [/^(?:(?:did|trained|hit|worked(?: on)?) )?(?:(?:upper|lower|full) ?body|(?:chest|back|legs?|shoulders?|arms|biceps|triceps|push|pull)(?=(?: and | & |, )(?:chest|back|legs?|shoulders?|arms|biceps|triceps|core|abs)))(?:(?: and | & |, )(?:chest|back|legs?|shoulders?|arms|biceps|triceps|core|abs))*(?: day| workout)?((?: for)? \d+ ?(?:min|mins|minutes|hours?|hrs?))?$/, 'strength training$1'],
      [/^(?:did )?(?:legs|arms|shoulders|glutes|biceps|triceps)(?: day| workout)?$/, 'strength training'],
      [/^(?:i )?(?:just )?(took .+) (?:late|early)$/, '$1'],
      [/^(?:played )?(?:(?:9|18|nine|eighteen) holes(?: of golf)?|golf,? (?:9|18|nine|eighteen)(?: holes)?)$/, 'golf'],
      [/^(?:so |totally |completely |really )?(?:wiped(?: out)?|worn out|burn(?:ed|t) out|beat|spent|dead tired|no energy)$/, 'exhausted'],
      [/^(?:so |really |very |super )?stressed(?: out)?(?: (?:about|from|by|over|at(?! \d| noon| midnight| \(?(?:lunch|dinner|breakfast))) [^,]+)?$/, 'stressed'],
      [/^(?:a )?(mild |slight |bad |terrible |awful |severe )?(?:sinus|tension|stress|caffeine) headache$/, '$1headache'],
      [/^(?:my )?(meds?|medications?|medicines?|pills|supplements|supps|vitamins)$/, 'took my $1'],
      [/^(?:my )?(morning|midday|noon|afternoon|evening|night|nighttime|bedtime) (meds?|medications?|medicines?|pills|supplements|supps|vitamins)$/, 'took my $1 $2']
    ];
    for (var i = 0; i < WHOLE.length; i++) if (WHOLE[i][0].test(t)) return t.replace(WHOLE[i][0], function () { var a = arguments; return WHOLE[i][1].replace(/\$(\d)/g, function (x, n) { return a[n] || ''; }); });
    if ((m = /^([a-z][a-z -]+?) x ?([2-4])$/.exec(t))) return m[2] + ' ' + m[1];
    if (us && (m = /^water (\d{1,2})$/.exec(t)) && +m[1] >= 6) return m[1] + ' oz water';
    // "Lunch 700 at 1": a meal and a bare number is its calories.
    if ((m = /^(breakfast|brunch|lunch|dinner|supper|snack) (\d{3,4}) ((?:at|around) .+|yesterday|last night|this morning)$/.exec(t)) && +m[2] >= 100 && +m[2] <= 3000) return m[1] + ' ' + m[2] + ' calories ' + m[3];
    // "Nap 1 to 1:30", "nap from 2 to 245": how long, and when it began.
    if (/\bnap(?:ped)?\b/.test(t)) t = t.replace(/\b(1[0-2]|[1-9])([0-5]\d)(?= ?(?:-|to|until|til|till)\b| ?[ap]m\b| ?-|$)/g, function (x, h, mi, i, all) { return (/\b(?:to|until|til|till|from|at) ?$|- ?$/.test(all.slice(0, i)) || /^ ?(?:-|to|until|til|till)/.test(all.slice(i + x.length))) && /(?:to|until|til|till|-) ?\d/.test(all) ? h + ':' + mi : x; });
    if ((m = new RegExp('^(?:(?:i )?(?:took |had )?(?:a )?)?nap(?:ped)?(?: from| at)? ' + T1 + ' ?([ap]m)? ?(?:-|to|until|til|till) ?' + T1 + ' ?([ap]m)?$').exec(t))) {
      var a = m[1] % 12 * 60 + +(m[2] || 0), b = m[4] % 12 * 60 + +(m[5] || 0), d = (b - a + 720) % 720, ap = m[3] || (m[6] ? (a < b ? m[6] : m[6] === 'pm' ? 'am' : 'pm') : '');
      if (d >= 5 && d <= 300) return 'nap ' + d + ' min at ' + m[1] + (m[2] ? ':' + m[2] : '') + ap;
    }
    // "Sauna 15 and cold plunge 3": both are minutes.
    if (/\bsauna\b/.test(t) && /\b(?:cold plunge|ice bath|cold shower)\b/.test(t)) s = t = t.replace(/\b(sauna|cold plunge|ice bath|cold shower) (\d{1,2})(?= (?:and|then)\b| ?[,+&]|$)/g, '$1 $2 min');
    // "15 min sauna at 180": how hot it was is no time of day and no amount.
    if (/\bsauna\b/.test(t)) s = t = t.replace(/ (?:at|@) 1[3-9]\d(?: ?(?:degrees?|f))?\b/, '').replace(/^(.*\bsauna) (\d{1,2})$/, function (x, a, n) { return +n >= 5 ? a + ' ' + n + ' min' : x; });
    // "Dinner at 7 900 cal": the time and the calories the other way round.
    if ((m = new RegExp('^(.*?[a-z]{3}.*?) (at ' + T1 + '(?: ?[ap]m)?|last night|yesterday|this morning),? (?:about |around )?(' + KC + ')$').exec(t))) return m[1] + ' ' + m[5] + ' ' + m[2];
    // "Woke up with a headache took 2 advil": what came first, then what was done about it.
    s = s.replace(/^((?:i )?(?:have|had|woke up with|got) (?:a |an )?(?:[a-z]+ )?(?:headache|migraine|heartburn|stomach ache|back pain)),? (?:so )?(?:and )?(?:i )?(took .+)$/i, '$1, $2').replace(/^(?:i )?woke up with (?=(?:a |an )?[a-z ]*(?:ache|pain|throat|nose|cramps|heartburn|migraine|hangover)\b)/i, 'had ')
      .replace(/^(?:please )?(?:put (?:down|in)|write down|mark down|enter|record) (?=\d|an? |some )/i, '').replace(/\b(?:ran )?(?:a |the |my )?half[- ]marathon\b/i, 'ran 13.1 miles').replace(/^(?:ran )?(?:a |the |my )?marathon\b/i, 'ran 26.2 miles')
      .replace(/\b(cold plunge|ice bath|sauna) for (\d{1,2})$/i, '$1 $2 min');
    // "20 squats 20 pushups 20 situps": one after another.
    if (/^\d{1,3} [a-z]/.test(t) && (m = t.match(/\d{1,3} [a-z][a-z -]*[a-z](?= \d|$)/g)) && m.length > 1 && m.join(' ') === t && m.every(function (x) { return liftOf(x.replace(/^\d+ /, '')); })) return m.join(', ');
    return s.replace(/\bpeloton(?: ride| class)?(?= |$)(?! (?:instructor|class))/i, 'bike').replace(/^(bike) (\d{2})$/i, '$1 $2 min').replace(/\bdouble espresso\b/i, '2 espressos');
  }

  /* One of the tags, with its minutes when they were said: "nap 30 min", "meditated 10 minutes". tags is every name there is. */
  var DID = { napped: 'nap', naps: 'nap', meditated: 'meditation', meditating: 'meditation', meditate: 'meditation', stretched: 'stretching', stretch: 'stretching' };
  function tag(p, tags) {
    var t = String(p || '').toLowerCase().trim(), flat = function (x) { return x.toLowerCase().replace(/-/g, ' '); }, find = function (n) { n = flat(DID.hasOwnProperty(n) ? DID[n] : n); return (tags || []).filter(function (x) { return flat(x) === n; })[0]; }, lead = /^(?:i |ive |just )*(?:(?:did|had|took|used|wore|some|an?|my|the) )*/, min = mins(t);
    var name = find(t) || find(t.replace(lead, ''));
    var lone = !name && /^(.*(?:\bnap(?:ped)?|\bmeditat\w+|\bstretch\w*|\bmassage)) (\d{1,3})$/.exec(t); if (lone && +lone[2] >= 5) { t = lone[1] + ' ' + lone[2] + ' min'; min = +lone[2]; } // "nap 20"
    if (!name && min >= 1 && min <= 1440) { t = t.replace(/\b(?:for |about |around )*(?:\d+(?:\.\d+)?|half an?|an?) ?-?(?:hours?|hrs?|minutes?|mins?)\b(?: of\b)?/g, ' ').replace(/\s+/g, ' ').trim(); name = find(t) || find(t.replace(lead, '')); } else min = 0;
    if (!name) return null;
    return [{ type: 'dailyTag', fields: min ? { name: name, status: 'yes', timed: true, min: min } : { name: name, status: 'yes' }, label: name, detail: min ? min + ' min' : 'tag' }];
  }

  function lift(q) { q = String(q || '').toLowerCase().trim(); var l = liftOf(q); return l ? l.name : ''; }

  var api = { plain: plain, lift: lift, tag: tag, held: held, read: read, rows: rows, mark: mark, journal: journal, panel: panel, pill: pill, isMed: function (n) { return PILLS.test(String(n || '').toLowerCase().split(' ')[0]) && !/^melatonin/i.test(n); }, drug: drug, doses: doses };
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.LumenSaid = api;
})(this);
