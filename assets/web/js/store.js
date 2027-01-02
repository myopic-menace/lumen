/* Lumen log store: everything you log by hand (food, supplements, water, caffeine, weight, body
   measurements, mood, notes, workouts, any custom number, habits and to-dos), plus a read-only copy
   of the Habits app's backup. Plain JS, no DOM, so Node tests can run it. See docs/BACKEND.md.

   Values are kept in metric (kg, cm, ml, mg) and shown in US units when the person picks them.
   Entries are never deleted in place: a deletion sets del=true and a new mod time, so two copies
   of the data (phone and a backup, later another device) can be merged entry by entry. */
(function (root) {
  'use strict';
  var commas = (root.LumenParse || require('./parse.js')).commas; // "1,250" is 1250, "1,5" is 1.5
  // Thousands separators from score.js when it is loaded (the app), or the plain call it stands for (a Node test).
  var fmtNum = (root.LumenScore && root.LumenScore.fmtNum) || function (v) { return v.toLocaleString('en-US'); };
  // Products with several ingredients (optional: the day's totals leave them out if it isn't loaded).
  var IG = root.LumenIngredients || (typeof require === 'function' ? require('./ingredients.js') : null);
  // score.js steps a plain date with arithmetic (the same answer, much sooner); without it, the route through Date.
  var SCD = root.LumenScore || (typeof require === 'function' ? require('./score.js') : null);
  var addDaysIso = SCD && SCD.addDays || function (d, n) { var t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };

  var SCHEMA = 2;

  // Field kinds: n = number, t = short text, x = long text, o = one of opts, l = list of short texts.
  var TYPES = {
    food: { label: 'Food', title: 'name', fields: [
      { k: 'name', label: 'What', kind: 't', req: true },
      { k: 'meal', label: 'Meal', kind: 'o', opts: ['breakfast', 'lunch', 'dinner', 'snack'] },
      { k: 'qty', label: 'Amount', kind: 'n', min: 0, max: 10000 },
      { k: 'unit', label: 'Unit', kind: 't', pick: 'serving' },
      { k: 'kcal', label: 'Calories', kind: 'n', min: 0, max: 20000, unit: 'kcal' },
      { k: 'protein', label: 'Protein', kind: 'n', min: 0, max: 2000, unit: 'g' },
      { k: 'carbs', label: 'Carbs', kind: 'n', min: 0, max: 2000, unit: 'g' },
      { k: 'fat', label: 'Fat', kind: 'n', min: 0, max: 2000, unit: 'g' },
      { k: 'fiber', label: 'Fiber', kind: 'n', min: 0, max: 500, unit: 'g' },
      { k: 'sugar', label: 'Sugar', kind: 'n', min: 0, max: 2000, unit: 'g' },
      { k: 'sodium', label: 'Sodium', kind: 'n', min: 0, max: 50000, unit: 'mg' },
      { k: 'satFat', label: 'Saturated fat', kind: 'n', min: 0, max: 2000, unit: 'g', more: true },
      { k: 'chol', label: 'Cholesterol', kind: 'n', min: 0, max: 20000, unit: 'mg', more: true },
      { k: 'potassium', label: 'Potassium', kind: 'n', min: 0, max: 50000, unit: 'mg', more: true },
      { k: 'calcium', label: 'Calcium', kind: 'n', min: 0, max: 50000, unit: 'mg', more: true },
      { k: 'iron', label: 'Iron', kind: 'n', min: 0, max: 5000, unit: 'mg', more: true },
      { k: 'vitC', label: 'Vitamin C', kind: 'n', min: 0, max: 50000, unit: 'mg', more: true },
      { k: 'vitD', label: 'Vitamin D', kind: 'n', min: 0, max: 5000, unit: 'mcg', more: true },
      // Caffeine in this amount of the food or drink. Logging it also logs a caffeine entry tied to it (see cafSync).
      { k: 'caffeine', label: 'Caffeine', kind: 'n', min: 0, max: 2000, unit: 'mg', more: true },
      // Standard drinks of alcohol in it. Logging it also logs an alcohol entry tied to it, the same way.
      { k: 'drinks', label: 'Alcoholic drinks', kind: 'n', min: 0, max: 50, hide: true },
      { k: 'barcode', label: 'Barcode', kind: 't', hide: true },
      { k: 'db', label: 'Nutrition from', kind: 't', hide: true }] },
    supplement: { label: 'Supplement', title: 'name', fields: [
      { k: 'name', label: 'What', kind: 't', req: true },
      { k: 'dose', label: 'Dose', kind: 'n', min: 0, max: 1e6 },
      { k: 'unit', label: 'Unit', kind: 't', pick: 'dose' },
      // Which of the day's doses this is (a time of day), when the item is taken more than once a day.
      { k: 'slot', label: 'Dose', kind: 'o', opts: ['morning', 'afternoon', 'evening', 'bedtime', 'anytime'], hide: true },
      // A dose left out on purpose. Kept apart from "not logged": it never counts as taken.
      { k: 'skipped', label: 'Skipped', kind: 'b', hide: true },
      // What one unit (one gummy, one capsule) holds, copied from the saved item when the dose is logged:
      // [{ n: name, a: amount, u: unit }]. The day's totals are these times the dose.
      { k: 'ings', label: 'Ingredients', kind: 'j', hide: true }] },
    water: { label: 'Water', fields: [{ k: 'ml', label: 'Amount', kind: 'n', req: true, min: 1, max: 10000, unit: 'ml' }] },
    caffeine: { label: 'Caffeine', fields: [
      { k: 'name', label: 'From', kind: 't', pick: 'caffeine' },
      { k: 'mg', label: 'Caffeine', kind: 'n', req: true, min: 1, max: 2000, unit: 'mg' },
      // The food entry this caffeine came from (a scanned energy drink, say). It follows that entry's time and amount.
      { k: 'food', label: 'From food', kind: 't', hide: true }] },
    alcohol: { label: 'Alcohol', fields: [
      { k: 'drinks', label: 'Standard drinks (0 = none today)', kind: 'n', req: true, min: 0, max: 50 },
      { k: 'name', label: 'What', kind: 't', pick: 'alcohol' },
      // The food entry these drinks came from, when their calories were logged too.
      { k: 'food', label: 'From food', kind: 't', hide: true }] },
    weight: { label: 'Weight', fields: [
      { k: 'kg', label: 'Weight', kind: 'n', req: true, min: 20, max: 400, unit: 'kg' },
      { k: 'fatPct', label: 'Body fat', kind: 'n', min: 2, max: 75, unit: '%' }] },
    measure: { label: 'Measurement', title: 'site', fields: [
      { k: 'site', label: 'Where', kind: 'o', req: true, opts: ['waist', 'hips', 'chest', 'neck', 'upper arm', 'thigh', 'calf', 'other'] },
      { k: 'cm', label: 'Size', kind: 'n', req: true, min: 1, max: 300, unit: 'cm' },
      { k: 'note', label: 'Note', kind: 't' }] },
    workout: { label: 'Workout', title: 'name', fields: [
      { k: 'name', label: 'What', kind: 't', req: true },
      { k: 'min', label: 'Minutes', kind: 'n', min: 1, max: 1440, unit: 'min' },
      { k: 'kcal', label: 'Calories', kind: 'n', min: 0, max: 10000, unit: 'kcal' },
      { k: 'effort', label: 'Effort (1 to 10)', kind: 'n', min: 1, max: 10 },
      { k: 'muscle', label: 'Muscles (0 no, 1 some, 2 hard)', kind: 'n', min: 0, max: 2, hide: true }] }, // only when the person set it: muscle.js
    cardio: { label: 'Cardio', title: 'activity', fields: [
      { k: 'activity', label: 'What', kind: 't', req: true, pick: 'cardio' },
      { k: 'min', label: 'Minutes', kind: 'n', req: true, min: 1, max: 1440, unit: 'min' },
      { k: 'km', label: 'Distance', kind: 'n', min: 0, max: 1000, unit: 'km' },
      { k: 'effort', label: 'Effort (1 easy to 10 all out)', kind: 'n', min: 1, max: 10 },
      { k: 'source', label: 'Source', kind: 'o', opts: ['manual', 'device'], hide: true },
      { k: 'out', label: 'Outside', kind: 'b', hide: true },
      { k: 'muscle', label: 'Muscles (0 no, 1 some, 2 hard)', kind: 'n', min: 0, max: 2, hide: true },
      { k: 'note', label: 'Note', kind: 't' }] },
    // Sets: [{ reps, kg, side }]. mode: total (the whole external load), perHand (each dumbbell or
    // hand), bodyweight (no external load: reps and variant only, no volume).
    strength: { label: 'Strength', title: 'exercise', custom: true, fields: [
      { k: 'exercise', label: 'Exercise', kind: 't', req: true },
      { k: 'variant', label: 'Variant (incline, wide...)', kind: 't' },
      { k: 'mode', label: 'Load counted', kind: 'o', opts: ['total', 'perHand', 'bodyweight'] },
      { k: 'sets', label: 'Sets', kind: 'j', req: true },
      { k: 'effort', label: 'Effort (1 easy to 10 nothing left)', kind: 'n', min: 1, max: 10 },
      { k: 'note', label: 'Note', kind: 't' }] },
    mood: { label: 'Check-in', fields: [
      { k: 'score', label: 'How you feel (1 to 5)', kind: 'n', min: 1, max: 5 },
      { k: 'energy', label: 'Energy (1 to 5)', kind: 'n', min: 1, max: 5 },
      { k: 'stress', label: 'Stress (1 to 5)', kind: 'n', min: 1, max: 5 },
      { k: 'sore', label: 'Soreness (1 none to 5 a lot)', kind: 'n', min: 1, max: 5 },
      { k: 'sleepFeel', label: 'How you slept (1 to 5)', kind: 'n', min: 1, max: 5 },
      { k: 'night', label: 'Trouble sleeping', kind: 'o', opts: ['neither', 'falling asleep', 'staying asleep', 'both'] },
      { k: 'soreAt', label: 'Sore places (back, legs, arms, or none)', kind: 'l' },
      { k: 'issue', label: 'Anything wrong?', kind: 'o', opts: ['pain', 'illness', 'injury', 'resolved'] },
      { k: 'tags', label: 'Context (travel, late night...)', kind: 'l' },
      { k: 'note', label: 'Note', kind: 'x' }] },
    note: { label: 'Journal', fields: [
      { k: 'kind', label: 'Kind', kind: 'o', opts: ['note', 'gratitude', 'evening', 'win'] },
      { k: 'text', label: 'Text', kind: 'x', req: true },
      { k: 'people', label: 'With', kind: 'l' },
      { k: 'socialMin', label: 'Total time with others', kind: 'n', unit: 'min', min: 0, max: 1440 },
      { k: 'tags', label: 'Sleep factors', kind: 'l' },
      // habit: the habit this note is about (a note written on a habit's own page).
      { k: 'habit', label: 'Habit', kind: 't', hide: true }] },
    dailyTag: { label: 'Tag', title: 'name', hide: true, fields: [
      { k: 'name', label: 'Tag name', kind: 't', req: true },
      { k: 'status', label: 'Did it happen?', kind: 'o', req: true, opts: ['yes', 'no'] },
      // Timed tags: timed means the entry's time is when it happened (not just the day); min is how long it lasted.
      { k: 'timed', label: 'At a set time', kind: 'b', hide: true },
      { k: 'min', label: 'How long', kind: 'n', unit: 'min', min: 1, max: 1440 }] },
    // Bathroom log (Log > Bathroom). Kept off Today. via: 'photo' when the type or color came from the photo helper.
    stool: { label: 'Bowel movement', fields: [
      // No type or shade: logged without looking (a night trip, a run). Counted as a visit, never as a type or shade.
      { k: 'bristol', label: 'Type (1 hard lumps to 7 watery)', kind: 'n', min: 1, max: 7 },
      { k: 'flags', label: 'Also', kind: 'l' },
      { k: 'via', label: 'From', kind: 'o', opts: ['tap', 'photo'], hide: true },
      { k: 'note', label: 'Note', kind: 't' }] },
    urine: { label: 'Urination', fields: [
      { k: 'color', label: 'Color (1 almost clear to 8 dark amber)', kind: 'n', min: 1, max: 8 },
      { k: 'flags', label: 'Also', kind: 'l' },
      { k: 'via', label: 'From', kind: 'o', opts: ['tap', 'photo'], hide: true },
      { k: 'note', label: 'Note', kind: 't' }] },
    // Sexual health log (Log > Sexual health). Kept off Today like the bathroom log.
    // Cycle tracking (only when S.cycle.on): a bleeding day, symptoms and an ovulation test, any of them. See cycle.js.
    cycle: { label: 'Cycle', fields: [
      { k: 'flow', label: 'Flow', kind: 'o', opts: ['spotting', 'light', 'medium', 'heavy'] },
      { k: 'symptoms', label: 'Symptoms', kind: 'l' },
      { k: 'ovTest', label: 'Ovulation test', kind: 'o', opts: ['positive', 'negative'] },
      { k: 'note', label: 'Note', kind: 't' }] },
    // 0.87 GLP-1 log (only when S.glp.on): a dose as typed, with the injection site, or a day's symptoms. See glp.js.
    glp: { label: 'GLP-1', fields: [
      { k: 'dose', label: 'Dose', kind: 't' },
      { k: 'site', label: 'Site', kind: 'o', opts: ['belly-left', 'belly-right', 'thigh-left', 'thigh-right', 'arm-left', 'arm-right'] },
      { k: 'symptoms', label: 'Symptoms', kind: 'l' },
      { k: 'note', label: 'Note', kind: 't' }] },
    sexual: { label: 'Sexual activity', fields: [
      { k: 'with', label: 'With', kind: 'o', req: true, opts: ['partner', 'solo'] },
      { k: 'protection', label: 'Protection', kind: 'o', opts: ['condom', 'barrier', 'none'] },
      { k: 'note', label: 'Note', kind: 't' }] },
    libido: { label: 'Libido check', fields: [
      { k: 'libido', label: 'Libido (1 very low to 5 very high)', kind: 'n', min: 1, max: 5 },
      { k: 'erection', label: 'Morning erection', kind: 'o', opts: ['none', 'partial', 'full'] },
      { k: 'note', label: 'Note', kind: 't' }] },
    /* Care log (Log > Care): oral-care sessions, quick eye care, symptoms, skincare routines and a dated care
       history. Kept off Today. A day with no entry is unknown: nothing here means "did not happen". Text is kept
       as typed; see care.js. */
    oral: { label: 'Oral care', fields: [
      { k: 'steps', label: 'Steps', kind: 'l', req: true },
      { k: 'note', label: 'Note', kind: 't' }] },
    eye: { label: 'Eye care', fields: [
      { k: 'care', label: 'Care', kind: 'o', req: true, opts: ['drops', 'compress'] },
      { k: 'side', label: 'Eye', kind: 'o', opts: ['both', 'left', 'right'] },
      { k: 'note', label: 'Note', kind: 't' }] },
    symptom: { label: 'Symptom', title: 'name', fields: [
      { k: 'name', label: 'What', kind: 't', req: true },
      { k: 'area', label: 'Area', kind: 'o', opts: ['eye', 'mouth', 'skin', 'general'] },
      { k: 'side', label: 'Side', kind: 'o', opts: ['both', 'left', 'right'] },
      { k: 'severity', label: 'How strong (1 mild to 3 strong)', kind: 'n', min: 1, max: 3 },
      { k: 'note', label: 'Note', kind: 't' }] },
    skin: { label: 'Skincare', fields: [
      { k: 'routine', label: 'Routine', kind: 'o', req: true, opts: ['morning', 'evening'] },
      { k: 'steps', label: 'Steps done', kind: 'l' },
      { k: 'skipped', label: 'Left out', kind: 'l' },
      // night: which night of a rotating routine it was (retinol night, peptide night).
      { k: 'night', label: 'Night', kind: 't' },
      { k: 'note', label: 'Note', kind: 't' }] },
    // A dated record from a clinic or a prescription. Its date is the date of the visit, not when it was typed in.
    exam: { label: 'Care record', title: 'title', fields: [
      { k: 'kind', label: 'Kind', kind: 'o', req: true, opts: ['eye exam', 'prescription', 'dental', 'checkup', 'vaccination', 'screening', 'other'] },
      { k: 'title', label: 'What', kind: 't' },
      { k: 'provider', label: 'Clinic or clinician', kind: 't' },
      { k: 'rx', label: 'Prescription', kind: 'j' },
      { k: 'result', label: 'What was reported', kind: 'x' },
      { k: 'next', label: 'Next due', kind: 'd' },
      { k: 'note', label: 'Note', kind: 't' }] },
    breath: { label: 'Breathing', title: 'pattern', fields: [
      { k: 'pattern', label: 'Pattern', kind: 'o', req: true, opts: ['slow', 'box', '4-7-8', 'sigh'] },
      { k: 'min', label: 'Minutes', kind: 'n', req: true, min: 0.1, max: 120, unit: 'min' }] },
    metric: { label: 'Health number', title: 'name', fields: [
      { k: 'name', label: 'What', kind: 't', req: true },
      { k: 'value', label: 'Value', kind: 'n', req: true, min: -1e9, max: 1e9 },
      { k: 'unit', label: 'Unit', kind: 't' },
      { k:'reference', label:'Reference range on the report', kind:'t', more: true },
      { k:'method', label:'Source or conditions (lab, fasting, home cuff…)', kind:'t', more: true },
      { k:'target', label:'Your target', kind:'t', more: true },
      // The value exactly as it was typed or printed ("5.40", "<0.3"), when that differs from the stored number.
      { k: 'entered', label: 'As written', kind: 't', hide: true },
      // The two numbers of one blood pressure reading share this (bp.js).
      { k: 'pair', label: 'Reading', kind: 't', hide: true }] },
    habit: { label: 'Habit done', title: 'name', hide: true, fields: [
      { k: 'item', label: 'Habit', kind: 't', req: true },
      { k: 'name', label: 'Name', kind: 't' },
      { k: 'value', label: 'Value', kind: 'n', min: 0, max: 1e6 }] },
    todo: { label: 'To-do done', title: 'name', hide: true, fields: [
      { k: 'item', label: 'To-do', kind: 't' },
      { k: 'name', label: 'Name', kind: 't', req: true },
      { k: 'list', label: 'List', kind: 't' }] }
  };

  // Things you set up once and then pick from a list.
  var ITEM_KINDS = {
    supplement: [{ k: 'name', kind: 't', req: true }, { k: 'dose', kind: 'n', min: 0, max: 1e6 }, { k: 'unit', kind: 't' }, { k: 'daily', kind: 'b' },
      { k: 'tod', kind: 'o', opts: ['morning', 'afternoon', 'evening', 'bedtime', 'anytime'] }, { k: 'med', kind: 'b' }, { k: 'uses', kind: 'n', min: 0, max: 1e9 }, { k: 'lastUsed', kind: 't' },
      // was: names it had before, so doses logged under them still count as its own ([name, ...]).
      { k: 'was', kind: 'j' },
      // doses: times of day it is taken (two or more = a dose each); paused: off the list for now, nothing deleted;
      // stock: doses on hand when counted at stockAt; remind: a notification at each dose's time.
      { k: 'doses', kind: 'j' }, { k: 'paused', kind: 'b' }, { k: 'stock', kind: 'n', min: 0, max: 1e6 }, { k: 'stockAt', kind: 't' }, { k: 'remind', kind: 'b' }, { k: 'lead', kind: 'n', min: 0, max: 240 },
      // A product with several ingredients: ings is what ONE unit holds ([{ n, a, u }]); serving is the label's
      // serving size in units, kept so the label can be shown as printed. brand, form and note come from an import or the form.
      { k: 'ings', kind: 'j' }, { k: 'serving', kind: 'n', min: 0.01, max: 1000 }, { k: 'brand', kind: 't' }, { k: 'form', kind: 't' }, { k: 'note', kind: 't' },
      // doc: a question or note for the doctor, shown in the appointment summary.
      { k: 'doc', kind: 't' }],
    // Skincare products: what each routine step is. when: ['morning', 'evening']; actives: [{ n, a, u }].
    skincare: [{ k: 'name', kind: 't', req: true }, { k: 'brand', kind: 't' },
      { k: 'kind', kind: 'o', opts: ['cleanser', 'toner', 'serum', 'treatment', 'moisturizer', 'sunscreen', 'eye cream', 'mask', 'exfoliant', 'oil', 'other'] },
      { k: 'when', kind: 'j' }, { k: 'actives', kind: 'j' }, { k: 'spf', kind: 'n', min: 1, max: 100 }, { k: 'note', kind: 't' }],
    food: [{ k: 'name', kind: 't', req: true }, { k: 'qty', kind: 'n', min: 0, max: 10000 }, { k: 'unit', kind: 't' }, { k: 'kcal', kind: 'n', min: 0, max: 20000 },
      { k: 'protein', kind: 'n', min: 0, max: 2000 }, { k: 'carbs', kind: 'n', min: 0, max: 2000 }, { k: 'fat', kind: 'n', min: 0, max: 2000 },
      { k: 'fiber', kind: 'n', min: 0, max: 500 }, { k: 'sugar', kind: 'n', min: 0, max: 2000 }, { k: 'sodium', kind: 'n', min: 0, max: 50000 }, { k: 'meal', kind: 't' },
      { k: 'satFat', kind: 'n', min: 0, max: 2000 }, { k: 'chol', kind: 'n', min: 0, max: 20000 }, { k: 'potassium', kind: 'n', min: 0, max: 50000 },
      { k: 'calcium', kind: 'n', min: 0, max: 50000 }, { k: 'iron', kind: 'n', min: 0, max: 5000 }, { k: 'vitC', kind: 'n', min: 0, max: 50000 }, { k: 'vitD', kind: 'n', min: 0, max: 5000 },
      { k: 'caffeine', kind: 'n', min: 0, max: 2000 }, { k: 'drinks', kind: 'n', min: 0, max: 50 }, { k: 'db', kind: 't' }, { k: 'barcode', kind: 't' }, { k: 'fav', kind: 'b' }, { k: 'uses', kind: 'n', min: 0, max: 1e9 }, { k: 'lastUsed', kind: 't' },
      { k: 'portions', kind: 't' },
      // Names it had before (lower case), so entries, search and speech with an old name still find it.
      { k: 'was', kind: 'j' },
      // A household recipe: { ings: [{ name, qty, unit, f (share of that food's saved amount) }], yield, at }.
      // The food's numbers are one serving of it, so it logs like any other food.
      { k: 'recipe', kind: 'j' }]
  };
  var FOOD_NUTR = ['kcal', 'protein', 'carbs', 'fat', 'fiber', 'sugar', 'sodium', 'satFat', 'chol', 'potassium', 'calcium', 'iron', 'vitC', 'vitD', 'caffeine', 'drinks'];

  // Metric unit -> US unit and factor (US = metric * f).
  var US = { kg: ['lb', 2.2046226218], cm: ['in', 1 / 2.54], ml: ['fl oz', 1 / 29.5735295625], km: ['mi', 0.6213711922] };
  function toUS(v, unit) { var u = US[unit]; return u ? v * u[1] : v; }
  function fromUS(v, unit) { var u = US[unit]; return u ? v / u[1] : v; }
  function shownUnit(unit, units) { return units === 'us' && US[unit] ? US[unit][0] : unit; }

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function localStamp(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes()); }
  var seq = 0;
  function uid(now) { seq = (seq + 1) % 1296; return (now || Date.now()).toString(36) + seq.toString(36) + Math.random().toString(36).slice(2, 7); }

  function blankLog() { return { log: [], items: { supplement: [], food: [], skincare: [] }, habitsApp: null, units: 'us', exportAuto: true }; }

  /* 0.146: Lumen no longer has habits, to-dos or lists. What a phone or a backup still holds moves out of S.items into
     S.past, whole, so every backup keeps it and nothing in the app reads it but past.js and the exports. */
  var PAST = ['habit', 'todo', 'list'];
  function retire(S) {
    PAST.forEach(function (k) {
      var l = S.items[k]; if (!Array.isArray(l)) return;
      delete S.items[k]; if (!l.length) return;
      if (!S.past || typeof S.past !== 'object') S.past = {};
      S.past[k] = mergeList(Array.isArray(S.past[k]) ? S.past[k] : [], l).list;
    });
    ['focus', 'tomorrowPick', 'htimer', 'diceNudgeAt'].forEach(function (k) { delete S[k]; }); // where the old screens were, not records
  }

  /* Bring an older state (v1: ring days only) up to this schema. Safe to call more than once. */
  function migrate(S) {
    var b = blankLog();
    if (!Array.isArray(S.log)) S.log = b.log;
    if (!S.items || typeof S.items !== 'object') S.items = b.items;
    Object.keys(b.items).forEach(function (k) { if (!Array.isArray(S.items[k])) S.items[k] = []; });
    retire(S);
    // 0.147: the numbers pinned on Today moved to the starred ones on Every number, which holds six.
    if (Array.isArray(S.homePins)) {
      S.trendPins = (Array.isArray(S.trendPins) ? S.trendPins : ['hrv', 'total', 'activeCal']).concat(S.homePins).filter(function (k, i, a) { return a.indexOf(k) === i; }).slice(0, 6);
      delete S.homePins;
    }
    if (S.habitsApp === undefined) S.habitsApp = null;
    if (S.units !== 'us' && S.units !== 'metric') S.units = b.units;
    if (typeof S.exportAuto !== 'boolean') S.exportAuto = b.exportAuto;
    if (!Array.isArray(S.combos)) S.combos = [];
    // 0.68: before 0.68 a ring sleep window under 3 hours (an afternoon rest) could be saved as the night. Take those
    // nights back out, so the day shows no night instead of a wrong one; the ring's next sync fills it in if it can.
    if (S.days && typeof S.days === 'object') Object.keys(S.days).forEach(function (d) {
      var r = S.days[d];
      if (r && r.src === 'ring' && r.sleepSource === 'ring' && r.stagesMissing && !r.nightFew && r.timeInBed > 0 && r.timeInBed < 3 * 3600)
        ['total','timeInBed','bedStart','bedEnd','unclassified','sleepEstimated','stagesMissing','windowEstimated','sleepFrom','sleepStill','ringSent','nightCut','deep','rem','light','latency','efficiency','awake','hyp','stageEst','wakes','hrv','hrvCount','hrvSource','hrvHalf','hrAvg','hrLow','hrCount','hrSource','hrNight','spo2','spo2Source','spo2Est','bdi','bdiSource','bdiHow','ringDips','resp','respSource','respHow','tempC','tempHow','tempDev','tempDevSource','sleepSource'].forEach(function (k) { delete r[k]; });
    });
    // 0.167: nights that already have Lumen's own stage estimate take their time asleep from it (score.js, stagesNight).
    var SC = root.LumenScore || (typeof require === 'function' ? require('./score.js') : null);
    if (SC && S.days && typeof S.days === 'object') Object.keys(S.days).forEach(function (d) { SC.stagesNight(S.days[d]); });
    // 0.151.1: a saved food without a unit could be logged, and saved again, with the word "undefined" as its unit.
    S.log.concat(S.items.food).forEach(function (e) { if (e && e.unit === 'undefined') { if (e.type === 'food') e.unit = 'serving'; else delete e.unit; } });
    S.v = SCHEMA;
    return S;
  }

  /* ---------- validation ---------- */
  function clean(defs, input, partial) {
    var out = {}, errs = [];
    defs.forEach(function (f) {
      if (!(f.k in input)) { if (f.req && !partial) errs.push(f.label || f.k); return; }
      var v = input[f.k];
      if (v === '' || v === null || v === undefined) { if (f.req) errs.push(f.label || f.k); else if (partial) out[f.k] = undefined; return; }
      if (f.kind === 'n') {
        v = typeof v === 'number' ? v : parseFloat(commas(v));
        if (!isFinite(v) || (f.min !== undefined && v < f.min) || (f.max !== undefined && v > f.max)) { errs.push(f.label || f.k); return; }
        v = Math.round(v * 1000) / 1000;
      } else if (f.kind === 'b') v = !!v;
      else if (f.kind === 'j') v = JSON.parse(JSON.stringify(v));
      else if (f.kind === 'l') {
        v = (Array.isArray(v) ? v : String(v).split(',')).map(function (s) { return String(s).trim().slice(0, 40); }).filter(Boolean).slice(0, 20);
        if (!v.length) { if (f.req) errs.push(f.label || f.k); return; }
      } else if (f.kind === 'd') {
        v = String(v).trim();
        if (!/^\d{4}-\d\d-\d\d$/.test(v)) { errs.push(f.label || f.k); return; }
      } else {
        v = String(v).replace(/\s+$/, '').replace(/^\s+/, '').slice(0, f.kind === 'x' ? 20000 : 200);
        if (!v) { if (f.req) errs.push(f.label || f.k); return; }
        if (f.opts && f.opts.indexOf(v) < 0) { errs.push(f.label || f.k); return; }
      }
      out[f.k] = v;
    });
    return { value: out, errors: errs };
  }

  // What to say when a form can't be saved: which fields, and what is wrong with them. Limits read in the units shown.
  function complaint(defs, input, errs, units) {
    var say = 'Check ' + errs.join(', '), bad = defs.filter(function (f) { return errs.indexOf(f.label || f.k) >= 0; });
    var blank = function (f) { var v = (input || {})[f.k]; return v === undefined || v === null || String(v).trim() === '' || Array.isArray(v) && !v.length; };
    if (bad.length && bad.every(blank)) return say + ': still empty';
    var f = bad[0]; if (bad.length !== 1 || f.kind !== 'n' || f.min === undefined || f.max === undefined) return say;
    var show = function (v, up) { return units === 'us' && US[f.unit] ? (up ? Math.ceil : Math.floor)(toUS(v, f.unit) + (up ? -1e-6 : 1e-6)) : v; }, u = shownUnit(f.unit, units);
    return say + ': ' + fmtNum(show(f.min, true)) + ' to ' + fmtNum(show(f.max, false)) + (u ? ' ' + u : '');
  }

  /* One pass over the log, kept until the log changes: the live entries of each day in time order, and each habit's
     value per day. Every screen asks for these many times over (a day's summary, a habit's streak, the export), and with
     years of history a fresh scan each time is what made a tap feel slow. add, update, remove, merge and purge all end
     here; anything else that edits an entry in place must call touch(). Treat what these return as read-only. */
  var IX = null, rev = 0;
  function touch() { rev++; }
  function index(S) {
    if (IX && IX.log === S.log && IX.n === S.log.length && IX.rev === rev) return IX;
    var byDay = {}, kinds = Object.create(null);
    for (var i = 0; i < S.log.length; i++) {
      var e = S.log[i];
      if (!e || e.del) continue;
      (byDay[e.day] || (byDay[e.day] = [])).push(e);
      (kinds[e.type] || (kinds[e.type] = [])).push(e);
    }
    Object.keys(byDay).forEach(function (d) { byDay[d].sort(byTime); });
    IX = { log: S.log, n: S.log.length, rev: rev, byDay: byDay, kinds: kinds };
    return IX;
  }

  /* 0.37: one day boundary for the whole app. A Lumen day starts at S.plan.dayStart minutes after midnight (3 AM by
     default, the same as Habits), so a snack at 1 AM belongs to the evening before. Stamps stay true wall-clock times;
     only the day an entry counts for moves. */
  function dayStartOf(S) { var p = S && S.plan; return p && typeof p.dayStart === 'number' && p.dayStart >= 0 && p.dayStart < 720 ? p.dayStart : 180; }
  function dayOf(S, at) {
    var d = String(at).slice(0, 10), m = +String(at).slice(11, 13) * 60 + +String(at).slice(14, 16);
    return m < dayStartOf(S) ? addDaysIso(d, -1) : d;
  }
  // The stamp for a clock time on a Lumen day: 1:30 AM on Monday's day is early Tuesday by the calendar.
  function stampFor(S, day, time) {
    var m = +String(time).slice(0, 2) * 60 + +String(time).slice(3, 5);
    return (m < dayStartOf(S) ? addDaysIso(day, 1) : day) + 'T' + String(time).slice(0, 5);
  }
  function stampOk(at) {
    if (typeof at !== 'string' || !/^\d{4}-\d\d-\d\dT[0-2]\d:[0-5]\d$/.test(at) || +at.slice(11, 13) > 23) return false;
    // Round-trip as wall time, independent of the phone's current time zone.
    var d = new Date(at + ':00Z');
    return isFinite(d.getTime()) && d.toISOString().slice(0, 16) === at;
  }

  /* ---------- log entries ---------- */
  // opts.once: a supplement or medicine taken this time only. It does not join the list, which would ask for it every day.
  function add(S, type, fields, opts) {
    opts = opts || {};
    var T = TYPES[type];
    if (!T) throw new Error('Unknown kind of entry: ' + type);
    var c = clean(T.fields, fields || {}, false);
    if (c.errors.length) throw new Error(complaint(T.fields, fields, c.errors, S.units));
    if (type === 'strength') c.value.sets = cleanSets(c.value.sets, c.value.mode);
    var now = opts.now || Date.now();
    var at = opts.at || localStamp(new Date(now));
    if (!stampOk(at)) throw new Error('Check the time');
    var e = { id: opts.id || uid(now), type: type, at: at, day: dayOf(S, at), mod: now, src: opts.src || 'lumen' };
    Object.keys(c.value).forEach(function (k) { e[k] = c.value[k]; });
    if (type === 'food' && e.name) { var known = foodCalled(S, e.name); if (known && String(known.name).toLowerCase() !== e.name.toLowerCase()) e.name = known.name; } // renamed since
    if (type==='food' && S.foodComplete) delete S.foodComplete[e.day];
    S.log.push(e); touch();
    if (type === 'food' || type === 'supplement' && !e.skipped && !opts.once) remember(S, type, e, now);
    if (type === 'food') cafSync(S, e, now);
    return e;
  }
  /* A food or drink with caffeine (a scanned energy drink, a coffee from the basics list) gets a caffeine entry of
     its own, tied to it by `food`, so every caffeine view (last caffeine, the bedtime cut-off, Trends) sees it. A beer or a margarita gets an alcohol entry.
     Changing the food's time or amount moves it along; deleting the food deletes it; no caffeine, no entry. */
  function cafSync(S, food, now) {
    tied(S, food, now, 'caffeine', 'mg', Math.min(Math.round(+food.caffeine || 0), 2000), 1);
    tied(S, food, now, 'alcohol', 'drinks', Math.min(Math.round((+food.drinks || 0) * 100) / 100, 50), .01);
  }
  function tied(S, food, now, type, key, amount, least) {
    var link = null, name = String(food.name || 'Food').slice(0, 200), f;
    for (var i = 0; i < S.log.length; i++) { var x = S.log[i]; if (x.type === type && !x.del && x.food === food.id) { link = x; break; } }
    if (food.del || !(amount >= least)) { if (link) remove(S, link.id, { now: now }); return; }
    if (!link) { f = { name: name, food: food.id }; f[key] = amount; add(S, type, f, { at: food.at, now: now, src: food.src }); return; }
    link[key] = amount; link.at = food.at; link.day = food.day; link.name = name; link.mod = now || Date.now();
    touch();
  }

  function cleanSets(sets, mode) {
    if (!Array.isArray(sets)) throw new Error('Check Sets');
    var out = sets.map(function (x) {
      var reps = Math.round(+x.reps), o = { reps: reps };
      if (!(reps >= 0 && reps <= 1000)) throw new Error('Check the reps');
      if (mode !== 'bodyweight' && x.kg !== undefined && x.kg !== '' && x.kg !== null) { var kg = +x.kg; if (!(kg >= 0 && kg <= 1000)) throw new Error('Check the load'); o.kg = Math.round(kg * 1000) / 1000; }
      if (x.side === 'L' || x.side === 'R') o.side = x.side;
      if (x.secs > 0 && x.secs <= 7200) o.secs = Math.round(x.secs); // a hold, such as a plank
      // What the set was meant to be, and how it felt: the gym plan sizes the next session from both (gymplan.js).
      if (x.goal > 0 && x.goal <= 1000) o.goal = Math.round(x.goal);
      if (x.feel === 'easy' || x.feel === 'ok' || x.feel === 'hard') o.feel = x.feel;
      return o;
    }).filter(function (x) { return x.reps > 0; });
    if (!out.length || out.length > 50) throw new Error('Add at least one set with reps');
    return out;
  }
  // Volume = sum of reps x external load, in the counting convention of the entry (per hand or
  // total). Bodyweight work has no volume: Lumen doesn't invent a weight moved.
  function volume(e) {
    if (e.type !== 'strength' || e.mode === 'bodyweight') return null;
    var v = 0, any = false;
    (e.sets || []).forEach(function (x) { if (typeof x.kg === 'number') { v += x.reps * x.kg; any = true; } });
    return any ? Math.round(v * 10) / 10 : null;
  }

  /* One tap on a saved food: log it now with its saved serving. Time, serving and meal can be
     changed afterwards; the caller shows Undo (remove the returned entry). */
  function logSaved(S, kind, id, opts) {
    opts = opts || {};
    var it = null;
    (S.items[kind] || []).forEach(function (x) { if (x.id === id && !x.del) it = x; });
    if (!it) throw new Error('That item is gone');
    var f = {};
    TYPES[kind].fields.forEach(function (d) { if (it[d.k] !== undefined && d.k !== 'barcode' || d.k === 'barcode' && it.barcode) f[d.k] = it[d.k]; });
    if (kind === 'food') f.meal = opts.meal || mealFor(opts.at ? +opts.at.slice(11, 13) : new Date(opts.now || Date.now()).getHours());
    return add(S, kind, f, opts);
  }
  function mealFor(h) { return h < 4 || h >= 21 ? 'snack' : h < 11 ? 'breakfast' : h < 15 ? 'lunch' : h < 17 ? 'snack' : 'dinner'; }

  // Favorites first, then the most recently used.
  function recent(S, kind, n) {
    return live(S.items[kind] || []).sort(function (a, b) {
      return (b.fav ? 1 : 0) - (a.fav ? 1 : 0) || String(b.lastUsed || '').localeCompare(String(a.lastUsed || '')) || (b.uses || 0) - (a.uses || 0) || String(a.name).localeCompare(String(b.name));
    }).slice(0, n || 24);
  }

  // Quick picks: favorites, then what you log often and lately. Anything not logged within `days` (30 unless set)
  // drops out of quick picks but stays in your saved foods and in search.
  function quick(S, kind, n, opts) {
    opts = opts || {};
    var days = +(opts.days || S.quickDays || 30), now = opts.today || localStamp(new Date()).slice(0, 10);
    var cut = addDaysIso(now, -days), counts = {};
    S.log.forEach(function (e) { if (e.type === kind && !e.del && e.day >= cut && e.name) { var k = String(e.name).toLowerCase(); counts[k] = (counts[k] || 0) + 1; } });
    return live(S.items[kind] || []).filter(function (x) { return x.fav || String(x.lastUsed || '').slice(0, 10) >= cut; }).map(function (x) {
      var last = String(x.lastUsed || '').slice(0, 10), age = last ? Math.max(0, (Date.parse(now) - Date.parse(last)) / 864e5) : days;
      return { x: x, score: [String(x.name).toLowerCase()].concat(kind === 'food' && Array.isArray(x.was) ? x.was : []).reduce(function (n, k) { return n + (counts[k] || 0); }, 0) + Math.max(0, 1 - age / days) * 2 };
    }).sort(function (a, b) { return (b.x.fav ? 1 : 0) - (a.x.fav ? 1 : 0) || b.score - a.score || String(a.x.name).localeCompare(String(b.x.name)); })
      .slice(0, n || 12).map(function (o) { return o.x; });
  }

  function find(S, id) { for (var i = 0; i < S.log.length; i++) if (S.log[i].id === id) return S.log[i]; return null; }

  /* A workout's own heart rate (S.hrz, zones.js) is found by its start. From the first change on, the workout names it, so a
     corrected time or date takes its heart rate along and a deleted workout takes it out of the count. */
  function hrLink(S, e) {
    if (e.hr || !S.hrz || e.src === 'hc' || e.type !== 'cardio' && e.type !== 'strength' && e.type !== 'workout') return;
    var at = String(e.at).slice(0, 16), k = Object.keys(S.hrz).filter(function (x) { return x.indexOf('lumen-') === 0 && S.hrz[x] && String(S.hrz[x].at).slice(0, 16) === at; })[0];
    if (k) e.hr = k;
  }
  function update(S, id, fields, opts) {
    opts = opts || {};
    var e = find(S, id);
    if (!e || e.del) throw new Error('That entry is gone');
    if (fields && fields.at !== undefined && !stampOk(fields.at)) throw new Error('Check the time');
    hrLink(S, e);
    var was = e.meal, c = clean(TYPES[e.type].fields, fields || {}, true);
    if (c.errors.length) throw new Error(complaint(TYPES[e.type].fields, fields, c.errors, S.units));
    if (e.type === 'strength' && c.value.sets) c.value.sets = cleanSets(c.value.sets, 'mode' in c.value ? c.value.mode : e.mode);
    // A workout cut short by hand ended that much earlier, so what came after it is not part of it (autowalk.js exact).
    if (e.type === 'cardio' && e.timed > 0 && e.min > 0 && c.value.min > 0 && c.value.min < e.min) e.timed = Math.max(c.value.min, e.timed - (e.min - c.value.min));
    Object.keys(c.value).forEach(function (k) { if (c.value[k] === undefined) delete e[k]; else e[k] = c.value[k]; });
    if (e.type==='food' && S.foodComplete) delete S.foodComplete[e.day];
    // A food moved to another time of day goes with it, unless another meal was chosen for it.
    if (e.type === 'food' && fields && fields.at && (c.value.meal === undefined || c.value.meal === was) && was === mealFor(+String(e.at).slice(11, 13))) e.meal = mealFor(+fields.at.slice(11, 13));
    if (fields && fields.at) { e.at = fields.at; e.day = dayOf(S, fields.at); }
    if (e.type==='food' && S.foodComplete) delete S.foodComplete[e.day];
    e.mod = opts.now || Date.now(); touch();
    if (e.type === 'food') cafSync(S, e, e.mod);
    return e;
  }

  /* 37.5 Move several entries to another date, keeping each one's clock time. Every entry is checked before any is
     changed; one bad entry changes nothing. Returns the old stamps, so the caller can undo with moveBack. */
  function moveDay(S, ids, toDay, opts) {
    if (!/^\d{4}-\d\d-\d\d$/.test(toDay || '')) throw new Error('Check the date');
    var list = (ids || []).map(function (id) { var e = find(S, id); if (!e || e.del) throw new Error('An entry is gone'); return e; });
    if (!list.length) throw new Error('Pick at least one entry');
    var plan = list.map(function (e) { var at = stampFor(S, toDay, e.at.slice(11, 16)); if (!stampOk(at)) throw new Error('Check the date'); return { e: e, at: at, from: e.at }; });
    var now = (opts && opts.now) || Date.now();
    plan.forEach(function (p) { update(S, p.e.id, { at: p.at }, { now: now }); });
    return plan.map(function (p) { return { id: p.e.id, from: p.from }; });
  }
  function moveBack(S, moved) { (moved || []).forEach(function (m) { var e = find(S, m.id); if (e && !e.del) update(S, m.id, { at: m.from }); }); }
  /* 37.2 Save several new entries together, or none of them. Every row is checked before anything is added; if
     a later step still fails, the log, the saved items and the day's food-complete marks go back to what they
     were. rows: [{ type, fields, at }]. opts.notAfter refuses a stamp later than that (a copy that would land
     in the future). */
  function addAll(S, rows, opts) {
    opts = opts || {};
    if (!Array.isArray(rows) || !rows.length) throw new Error('Pick at least one entry');
    if (rows.length > 60) throw new Error('That is too many at once');
    rows.forEach(function (r) {
      var T = TYPES[r && r.type];
      if (!T) throw new Error('Unknown kind of entry');
      var c = clean(T.fields, r.fields || {}, false);
      if (c.errors.length) throw new Error(complaint(T.fields, r.fields, c.errors, S.units));
      if (!stampOk(r.at)) throw new Error('Check the time');
      if (opts.notAfter && r.at > opts.notAfter) throw new Error('One of these would be later than now');
    });
    var n = S.log.length, items = JSON.stringify(S.items), fc = S.foodComplete ? JSON.stringify(S.foodComplete) : null, out = [];
    try {
      rows.forEach(function (r) { out.push(add(S, r.type, JSON.parse(JSON.stringify(r.fields || {})), { at: r.at, now: opts.now, src: opts.src })); });
    } catch (err) {
      S.log.length = n; S.items = JSON.parse(items);
      if (fc) S.foodComplete = JSON.parse(fc);
      touch();
      throw err;
    }
    return out;
  }

  /* 37.5 Entries typed in the wrong unit. `meant` says what the numbers really were: 'metric' (typed kg, cm, ml
     or km while Lumen was reading lb, in, fl oz or mi) or 'us' (the other way round). Every picked entry is
     checked first; one value out of range changes nothing. Entries with no value in that unit are left alone.
     Returns the plan [{ id, k, old, val }]; opts.dry only returns it. reunitBack(plan) undoes it, also after
     a restart, since the plan is plain data. */
  function reunit(S, ids, unit, meant, opts) {
    opts = opts || {};
    var u = US[unit];
    if (!u || (meant !== 'metric' && meant !== 'us')) throw new Error('Pick the unit to fix');
    var f = meant === 'metric' ? u[1] : 1 / u[1], plan = [], r2 = function (v) { return Math.round(v * 100) / 100; }; // stored values carry 3 decimals, so 2 recovers what was typed
    (ids || []).forEach(function (id) {
      var e = find(S, id);
      if (!e || e.del) throw new Error('An entry is gone');
      if (e.type === 'strength') {
        if (unit !== 'kg' || e.mode === 'bodyweight' || !Array.isArray(e.sets) || !e.sets.some(function (x) { return x.kg > 0; })) return;
        var sets = e.sets.map(function (x) { var o = {}; Object.keys(x).forEach(function (k) { o[k] = x[k]; }); if (o.kg > 0) o.kg = r2(o.kg * f); return o; });
        plan.push({ id: id, k: 'sets', old: JSON.parse(JSON.stringify(e.sets)), val: cleanSets(sets, e.mode) });
        return;
      }
      TYPES[e.type].fields.forEach(function (d) {
        if (d.kind !== 'n' || d.unit !== unit || !(e[d.k] > 0)) return;
        var v = r2(e[d.k] * f);
        if (v < d.min || v > d.max) throw new Error(d.label + ' would be out of range');
        plan.push({ id: id, k: d.k, old: e[d.k], val: v });
      });
    });
    if (!plan.length) throw new Error('Nothing picked has a value in that unit');
    if (opts.dry) return plan;
    var now = opts.now || Date.now();
    plan.forEach(function (p) { var e = find(S, p.id); e[p.k] = p.val; e.mod = now; });
    touch();
    return plan;
  }
  function reunitBack(S, plan, opts) {
    var now = (opts && opts.now) || Date.now(), n = 0;
    (plan || []).forEach(function (p) { var e = find(S, p.id); if (e && !e.del) { e[p.k] = JSON.parse(JSON.stringify(p.old)); e.mod = now; n++; } });
    touch();
    return n;
  }
  // Undo a delete: put the entry back as it was, in place of its tombstone, with a newer mod so syncs keep it.
  function undelete(S, copy, opts) {
    var e = copy && find(S, copy.id);
    if (!e || !e.del || copy.del) return false;
    Object.keys(e).forEach(function (k) { delete e[k]; });
    Object.keys(copy).forEach(function (k) { e[k] = copy[k]; });
    e.mod = (opts && opts.now) || Date.now();
    touch();
    if (e.type === 'food') { cafSync(S, e, e.mod); if (e.name && !foodCalled(S, e.name)) remember(S, 'food', e, e.mod); }
    return true;
  }
  // A food taken back minutes after it was first logged was a slip: it doesn't stay among the saved ones.
  function forget(S, e, now) {
    var it = foodCalled(S, e.name); if (!it || it.fav || it.uses !== 1 || it.id.slice(0, 8) !== e.id.slice(0, 8) || !(now - parseInt(e.id.slice(0, 8), 36) < 6e5)) return;
    if (S.log.some(function (x) { return x !== e && !x.del && x.type === 'food' && foodCalled(S, x.name) === it; }) || combos(S).some(function (c) { return (c.foods || []).indexOf(it.id) >= 0; })) return;
    dropItem(S, 'food', it.id, { now: now });
  }
  function remove(S, id, opts) {
    var e = find(S, id);
    if (!e || e.del) return false;
    if (e.type==='food' && S.foodComplete) delete S.foodComplete[e.day];
    if (e.type === 'food') { unportion(S, e); forget(S, e, (opts && opts.now) || Date.now()); }
    var keep = { id: e.id, type: e.type, at: e.at, day: e.day, src: e.src, del: true, mod: (opts && opts.now) || Date.now() };
    if (e.hr) keep.hr = e.hr;
    Object.keys(e).forEach(function (k) { delete e[k]; });
    Object.keys(keep).forEach(function (k) { e[k] = keep[k]; });
    touch();
    if (keep.type === 'food') cafSync(S, e, keep.mod);
    return true;
  }

  function live(list) { return list.filter(function (e) { return !e.del; }); }
  function byTime(a, b) { return a.at < b.at ? -1 : a.at > b.at ? 1 : 0; }
  // The evening review said "Late meal" and the Log "Ate late" for the same thing, so its days were counted apart.
  function tagName(v) { var n = String(v || '').trim().replace(/\s+/g, ' ').slice(0, 40).trim(); return n.toLowerCase() === 'late meal' ? 'Ate late' : n; }
  /* A dose in words: "2 capsules", "1 tablet", "2,000 IU". Counted units agree with the number, whichever form was
     saved (the form offers "capsule", an imported list says "capsules"); measures like mg never change. */
  var COUNTED = { capsule: 'capsules', tablet: 'tablets', softgel: 'softgels', gummy: 'gummies', scoop: 'scoops', drop: 'drops', spray: 'sprays', puff: 'puffs', patch: 'patches', pill: 'pills', serving: 'servings', packet: 'packets', lozenge: 'lozenges', unit: 'units', piece: 'pieces', dose: 'doses', shot: 'shots' };
  var ONE_OF = {}; Object.keys(COUNTED).forEach(function (k) { ONE_OF[COUNTED[k]] = k; });
  function doseUnit(dose, unit) {
    var u = String(unit || ''), low = u.toLowerCase(), one = +dose === 1;
    if (!u || dose === undefined || dose === null || dose === '' || !isFinite(+dose)) return u;
    return one ? (ONE_OF[low] || u) : (COUNTED[low] || u);
  }
  function doseWords(dose, unit) {
    if (dose === undefined || dose === null || dose === '') return '';
    var n = +dose, shown = isFinite(n) && n >= 1000 ? fmtNum(n) : String(dose);
    return shown + (unit ? ' ' + doseUnit(dose, unit) : '');
  }
  /* Built-in tag library for Log > Add tag, by group. Shown A to Z or by group, and searchable. Your own tags
     (anything you have typed) join the list. A tag is only ever recorded when you answer it for a day. */
  var TAG_LIB = {
    'Food and drink': ['Alcohol', 'Ate dessert', 'Ate late', 'Big dinner', 'Big lunch', 'Caffeine after 2 PM', 'Dairy', 'Decaf only', 'Eating out', 'Energy drink',
      'Fasting day', 'Fried food', 'Gluten', 'Heavy carbs', 'Herbal tea', 'High-protein day', 'Late snack', 'Lots of sugar', 'Plant-based day', 'Red meat',
      'Salty food', 'Second coffee', 'Skipped a meal', 'Skipped breakfast', 'Spicy food', 'Takeout', 'Under-hydrated'],
    'Sleep and bedroom': ['AC on', 'Bath before bed', 'Bedroom too cold', 'Bedroom too warm', 'Early bedtime', 'Fan on',
      'Hot shower before bed', 'Humidifier on', 'Late bedtime', 'Late nap', 'Nap', 'New pillow or bedding', 'No alarm', 'Noise at night',
      'Partner in bed', 'Pet in bed', 'Reading before bed', 'Screens in bed', 'Slept alone', 'Slept in',
      'Window open', 'Woke to an alarm'],
    'Movement': ['Balance and mobility', 'Evening walk', 'Hard workout', 'Hike', 'Late workout', 'Long run', 'Mobility work', 'Morning walk', 'Rest day', 'Sat most of the day',
      'Sports', 'Stood most of the day', 'Stretching', 'Swim', 'Yard work', 'Yoga'],
    'Mind and mood': ['Anxious', 'Big deadline', 'Bored', 'Busy day', 'Calm day', 'Creative work', 'Deep work', 'Frustrated', 'Grateful', 'Happy', 'Irritable',
      'Journaling', 'Lonely', 'Overwhelmed', 'Productive', 'Racing thoughts at bedtime', 'Sad', 'Stressful day', 'Therapy'],
    'People': ['Argument', 'Celebration', 'Date night', 'Family time', 'Friends over', 'Hosted guests', 'Kids up at night', 'Long phone call', 'Party',
      'Social event', 'Time alone', 'Visited family'],
    'Light and outdoors': ['Afternoon sunlight', 'Beach', 'Cold day', 'Hot day', 'Late sunlight', 'Morning sunlight', 'Poor air quality',
      'Pollen high', 'Rainy day', 'Snow', 'Thunderstorm', 'Time in nature', 'Time outside'],
    'Screens': ['Doomscrolling', 'Gaming', 'Late screen time', 'Night mode on', 'Phone out of bedroom', 'TV in the evening'],
    // Symptoms and interventions are kept by kind (body area, type of help), so they can be seen together on their own.
    'Symptoms': {
      'Head': ['Brain fog', 'Dizzy', 'Eye strain', 'Headache', 'Migraine'],
      'Nose, throat and chest': ['Allergies', 'Cold or flu', 'Congestion', 'Cough', 'Short of breath', 'Sore throat'],
      'Stomach and gut': ['Bloated', 'Constipated', 'Diarrhea', 'Heartburn', 'Nausea', 'Upset stomach'],
      'Pelvis': ['Cramps', 'Cyst pain', 'Pelvic pain'],
      'Muscles and joints': ['Back pain', 'Joint pain', 'Muscle aches', 'Neck pain', 'Sore muscles', 'Stiffness'],
      'Skin': ['Breakout', 'Itchy skin', 'Rash'],
      'Whole body': ['Chills', 'Fatigue', 'Fever', 'Hangover', 'Hot flashes', 'Injury', 'Night sweats', 'Pain', 'Sick']
    },
    'Interventions': {
      'Devices': ['Heating pad', 'Massage gun', 'Neuropod (vagus nerve stimulation)', 'Red light therapy', 'TENS machine use'],
      'Sleep aids': ['Blackout curtains', 'Blue-light glasses', 'Earplugs', 'Mouth tape', 'Sleep mask', 'Weighted blanket', 'White noise'],
      'Medicine': ['Antihistamine', 'Pain reliever', 'Sleep aid'],
      'Hands-on and recovery': ['Acupuncture', 'Chiropractor', 'Cold plunge', 'Ice pack', 'Massage', 'Physical therapy', 'Sauna'],
      'Mind': ['Breathwork', 'Meditation']
    },
    'Care visits': ['Dental visit', 'Doctor visit', 'Vaccine'],
    'Work and routine': ['Chores', 'Day off', 'Drill weekend', 'Early start', 'Errands', 'Holiday', 'Home', 'Hotel', 'Jet lag', 'Long commute', 'Long drive',
      'Moved house', 'Night shift', 'Office day', 'Overtime', 'Remote day', 'Time zone change', 'Travel', 'Travel day', 'Vacation', 'Weekend', 'Worked late']
  };
  function tagLib() {
    var out = [];
    Object.keys(TAG_LIB).forEach(function (g) {
      var v = TAG_LIB[g];
      if (Array.isArray(v)) v.forEach(function (n) { out.push({ name: n, group: g }); });
      else Object.keys(v).forEach(function (sub) { v[sub].forEach(function (n) { out.push({ name: n, group: g, sub: sub }); }); });
    });
    return out;
  }
  function byName(a, b) { return a.toLowerCase().localeCompare(b.toLowerCase()); }
  // Tags you have answered, newest first (at most 10).
  function tagNames(S) {
    var seen = Object.create(null);
    return ofType(S, 'dailyTag').reverse().map(function (x) { return tagName(x.name); }).filter(function (n) {
      var k = n.toLowerCase(); if (!k || seen[k]) return false; seen[k] = true; return true;
    }).slice(0, 10);
  }
  // Every tag to choose from, A to Z: the library, your own tags and your usuals, once each. Own tags get group 'Yours'.
  // Preferences start on the day chosen. A shortcut, import or log never creates a rule.
  /* A recurring rule can also carry: min (how long), note, home (not on nights slept away), off (single days it did not
     happen), to (its last day) and est (the dates are the person's estimate). On a night a recurring tag was off it reads
     as 'occasional' (assumed no), with out saying why, so every reader gets the right answer. raw = true returns the
     preference as it was set, for the screen that edits it. */
  function tagRules(S, day, raw) {
    const active = new Map();
    for (const r of Array.isArray(S.tagRules) ? S.tagRules : []) {
      if (!r || !r.name || !r.from || r.from > day) continue;
      const key = tagName(r.name).toLowerCase();
      if (!active.has(key) || active.get(key).from <= r.from) active.set(key,r);
    }
    for (const [key,r] of active) {
      if (!['recurring','occasional'].includes(r.mode) || (r.to && r.to < day)) { active.delete(key); continue; }
      if (raw || r.mode !== 'recurring') continue;
      const out = Array.isArray(r.off) && r.off.includes(day) ? 'off' : r.home && awayNight(S, day) ? 'away' : '';
      if (out) active.set(key, Object.assign({}, r, { mode: 'occasional', out: out }));
    }
    return active;
  }
  // more: { home, min } to change; left out, a tag that is already recurring keeps what it had.
  function setTagRule(S, name, mode, from, more) {
    name = tagName(name);
    if (!name || !['recurring','occasional','unspecified'].includes(mode) || !stampOk(from+'T12:00'))
      throw new Error('Choose a tag and a valid preference');
    const key=name.toLowerCase();
    const prior=Array.isArray(S.tagRules) ? S.tagRules : [];
    const rule={name,mode,from}, had=tagRules(S,from,true).get(key);
    if (mode==='recurring') {
      const f=Object.assign({}, had && had.mode==='recurring' ? {home:had.home,min:had.min,note:had.note} : {}, more || {});
      if (f.home) rule.home=true;
      if (f.min>=1 && f.min<=1440) { rule.min=Math.round(f.min); if (f.note) rule.note=f.note; }
    }
    S.tagRules=prior.filter(r=>r && !(r.from===from && tagName(r.name).toLowerCase()===key));
    S.tagRules.push(rule);
  }
  function allTags(S) {
    var seen = Object.create(null), out = [];
    function put(n, g, sub) { n = tagName(n); var k = n.toLowerCase(); if (!k || seen[k]) return; seen[k] = true; var o = { name: n, group: g }; if (sub) o.sub = sub; out.push(o); }
    tagLib().forEach(function (t) { put(t.name, t.group, t.sub); });
    for (const r of Array.isArray(S.tagRules) ? S.tagRules : []) if (r && r.name) put(r.name,'Yours');
    ofType(S, 'dailyTag').forEach(function (x) { put(x.name, 'Yours'); });
    (Array.isArray(S.tagUsuals) ? S.tagUsuals : []).forEach(function (n) { put(n, 'Yours'); });
    return out.sort(function (a, b) { return byName(a.name, b.name); });
  }
  /* Away: a date range (from, to inclusive; no end = until you say you're back) with its own usual tags and a
     list of habits and supplements whose reminders stay quiet. It changes suggestions and reminders only; nothing
     is logged for you, and the days are not marked as anything until you confirm tags yourself.
     Nights away planned ahead turn it on by themselves, from the first day through the day home (stayOn). */
  function awayOn(S, day) { return rangeOn(S, day) || !!stayOn(S, day); }
  function rangeOn(S, day) {
    var a = S.away;
    return !!(a && a.from && day && day >= a.from && (!a.to || day <= a.to));
  }
  /* Nights away planned ahead (or looked back on): [{ from, to }], each the first and last night slept away. A night
     belongs to the day it starts on, so a Saturday and Sunday trip home by Sunday evening is Saturday only. */
  function nightsAway(S) {
    return (Array.isArray(S.nightsAway) ? S.nightsAway : []).filter(function (a) { return a && a.from && a.to && a.from <= a.to; })
      .sort(function (a, b) { return a.from < b.from ? -1 : a.from > b.from ? 1 : 0; });
  }
  // The planned stay a day belongs to, its day home included. back: the day the person said they were home early.
  function stayOn(S, day) {
    return day && nightsAway(S).filter(function (a) { return day >= a.from && day <= addDaysIso(a.to, 1) && !(a.back && day >= a.back); })[0] || null;
  }
  // "I'm back home" during a planned stay: tonight and later nights of it are no longer away.
  function endStay(S, day) {
    var x = stayOn(S, day); if (!x) return false;
    S.nightsAway = nightsAway(S).filter(function (a) { return a.from !== x.from; });
    if (x.from < day) S.nightsAway.push(Object.assign({}, x, { to: x.to < day ? x.to : addDaysIso(day, -1), back: day }));
    S.nightsAway = nightsAway(S);
    return true;
  }
  function planned(S, day) { return nightsAway(S).some(function (a) { return day >= a.from && day <= a.to; }); }
  // Slept away on the night that starts on this day? The Away dates count too, but when their last day follows a planned
  // night away, that is the day home.
  function awayNight(S, day) {
    if (planned(S, day)) return true;
    return rangeOn(S, day) && !(S.away.to === day && planned(S, addDaysIso(day, -1)));
  }
  // Adds one stay. Touching or overlapping stays become one. Returns false when every night was already there.
  function addNightsAway(S, from, to) {
    if (!stampOk(from + 'T12:00') || !stampOk(to + 'T12:00') || to < from) throw new Error('The last night comes after the first');
    var list = nightsAway(S), keep = [], a = { from: from, to: to };
    if (list.some(function (x) { return x.from <= from && x.to >= to; })) return false;
    list.forEach(function (x) {
      if (x.to < addDaysIso(a.from, -1) || x.from > addDaysIso(a.to, 1)) keep.push(x);
      else a = { from: x.from < a.from ? x.from : a.from, to: x.to > a.to ? x.to : a.to };
    });
    S.nightsAway = keep.concat([a]); S.nightsAway = nightsAway(S);
    return true;
  }
  function awaySet(S) { return S.away && Array.isArray(S.away.tags) ? S.away.tags : ['Away']; }
  function usualTags(S, day) {
    var list = day && awayOn(S, day) ? awaySet(S) : S.tagUsuals;
    var names = Array.isArray(list) ? list : [], seen = Object.create(null);
    return names.map(tagName).filter(function (n) {
      var k = n.toLowerCase(); if (!k || seen[k]) return false; seen[k] = true; return true;
    });
  }
  function toggleUsualTag(S, name, day) {
    name = tagName(name);
    if (!name) throw new Error('Type or choose a tag');
    var names = usualTags(S, day), key = name.toLowerCase(), at = names.findIndex(function (n) { return n.toLowerCase() === key; });
    if (at >= 0) names.splice(at, 1); else names.push(name);
    if (day && awayOn(S, day)) { S.away = S.away || { mute: [] }; S.away.tags = names; } else S.tagUsuals = names;
    return at < 0;
  }
  function confirmUsualTags(S, day, at) {
    var n = 0;
    usualTags(S, day).forEach(function (name) {
      if (!dayTag(S, day, name.toLowerCase())) { setDayTag(S, name, 'yes', day, at); n++; }
    });
    return n;
  }
  function dayTag(S, day, name) {
    return forDay(S, day).filter(function (e) { return e.type === 'dailyTag' && tagName(e.name).toLowerCase() === name; }).sort(function (a,b) { return b.mod - a.mod; })[0];
  }
  /* One answer per tag per day, except timed sessions: a tag that happened at 8 AM and again at 9 PM keeps both,
     each with its own time and length. time = { timed, min, id }: timed puts the entry at `at` (the time it happened),
     min is how long; id edits that one entry. Didn't happen replaces every entry of the tag that day. */
  function setDayTag(S, name, status, day, at, time) {
    name = tagName(name); time = time || {};
    if (!name || ['yes', 'no', 'clear'].indexOf(status) < 0 || !stampOk(at) || dayOf(S, at) !== day) throw new Error('Check the tag and date');
    var key = name.toLowerCase(), old = dayTag(S, day, key);
    var all = forDay(S, day).filter(function (e) { return e.type === 'dailyTag' && tagName(e.name).toLowerCase() === key; });
    var mins = time.min === undefined || time.min === null || time.min === '' ? undefined : Math.round(+time.min);
    if (mins !== undefined && !(mins >= 1 && mins <= 1440)) throw new Error('Check how long');
    var extra = status === 'yes' && time.timed ? { timed: true, min: mins } : { timed: undefined, min: undefined };
    if (time.id) { var ed = find(S, time.id); if (ed && !ed.del && ed.type === 'dailyTag') old = ed; }
    if (status === 'clear') {
      (time.id && old ? [old] : all).forEach(function (e) { remove(S, e.id); });
      return null;
    }
    if (status === 'no') all.forEach(function (e) { if (!old || e.id !== old.id) remove(S, e.id); });
    if (old && status === 'yes' && extra.timed && !time.id && old.timed && old.status === 'yes' && old.at !== at) old = null; // another session
    if (old && status === 'yes' && !extra.timed && !time.id && old.status === 'yes') return old; // already happened; keep its times
    if (!old) return add(S, 'dailyTag', Object.assign({ name: name, status: status }, extra.timed ? { timed: true, min: mins } : {}), { at: at });
    var f = Object.assign({ status: status }, extra);
    if (extra.timed) f.at = at;
    return update(S, old.id, f);
  }
  // Total minutes logged for a tag on a day (timed sessions), or null when none has a length.
  function tagMinutes(S, day, name) {
    var key = tagName(name).toLowerCase(), n = null;
    forDay(S, day).forEach(function (e) { if (e.type === 'dailyTag' && e.status === 'yes' && tagName(e.name).toLowerCase() === key && e.min) n = (n || 0) + e.min; });
    return n;
  }
  function forDay(S, day) { return (index(S).byDay[day] || []).slice(); }
  /* Every live entry of one kind, in time order. Kept with the index until the log changes: a screen asks for the
     weights, the health numbers or the workouts many times over, and each time was a pass over the whole log and a sort.
     The caller gets its own copy, as before. */
  function ofType(S, type) {
    var ix = index(S), T = ix.byType || (ix.byType = {}), l = T[type];
    if (!l) l = T[type] = (ix.kinds[type] || []).slice().sort(byTime);
    return l.slice();
  }
  function days(S) {
    var seen = {};
    Object.keys(index(S).byDay).forEach(function (d) { seen[d] = 1; });
    habitsDays(S).forEach(function (d) { seen[d] = 1; });
    return Object.keys(seen).sort();
  }

  /* ---------- items (saved supplements, skincare and foods) ---------- */
  function saveItem(S, kind, fields, opts) {
    opts = opts || {};
    var defs = ITEM_KINDS[kind];
    if (!defs) throw new Error('Unknown list: ' + kind);
    var now = opts.now || Date.now(), list = S.items[kind], it = null;
    if (fields.id) for (var i = 0; i < list.length; i++) if (list[i].id === fields.id) it = list[i];
    var c = clean(defs, fields, !!it);
    if (c.errors.length) throw new Error('Check ' + c.errors.join(', '));
    if (!it) { it = { id: fields.id || uid(now) }; list.push(it); }
    Object.keys(c.value).forEach(function (k) { if (c.value[k] === undefined) delete it[k]; else it[k] = c.value[k]; });
    it.mod = now;
    delete it.del;
    return it;
  }
  function dropItem(S, kind, id, opts) {
    var list = S.items[kind] || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id && !list[i].del) { list[i] = { id: id, name: list[i].name, del: true, mod: (opts && opts.now) || Date.now() }; return true; }
    return false;
  }
  function items(S, kind) { return live(S.items[kind] || []).sort(function (a, b) { return String(a.name).localeCompare(String(b.name)); }); }

  // The saved food a name belongs to: its name now, else a name it had before.
  function foodCalled(S, name) {
    var k = String(name || '').trim().toLowerCase(), l = live((S.items && S.items.food) || []);
    return l.filter(function (x) { return String(x.name).toLowerCase() === k; })[0] || l.filter(function (x) { return Array.isArray(x.was) && x.was.indexOf(k) >= 0; })[0] || null;
  }
  /* Give a saved food another name. What was logged keeps the name it had. Set times that use it and saved meals that hold
     it follow, unless they were given a name of their own. */
  function renameFood(S, id, name, opts) {
    var it = live(S.items.food || []).filter(function (x) { return x.id === id; })[0], to = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 80);
    if (!it) throw new Error('That food is gone');
    if (!to) throw new Error('Type a name first');
    var from = String(it.name), low = to.toLowerCase(), now = (opts && opts.now) || Date.now();
    if (from === to) return it;
    if (live(S.items.food).some(function (x) { return x.id !== id && String(x.name).toLowerCase() === low; })) throw new Error('You already have a food called ' + to);
    var was = (Array.isArray(it.was) ? it.was : []).concat(from.toLowerCase()).filter(function (n, i, a) { return n !== low && a.indexOf(n) === i; }).slice(-10);
    saveItem(S, 'food', { id: id, name: to, was: was }, { now: now });
    ((S.foodDay && S.foodDay.routines) || []).forEach(function (r) { if (r.food === id && r.name === from) r.name = to; });
    combos(S).forEach(function (c) { var p = c.portions && c.portions[id]; if (p && p.name === from) { p.name = to; c.mod = now; } });
    touch();
    return it;
  }
  function renameCombo(S, id, name, opts) {
    var c = combos(S).filter(function (x) { return x.id === id; })[0], to = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 80);
    if (!c) throw new Error('That meal is gone');
    if (!to) throw new Error('Type a name first');
    c.name = to; c.mod = (opts && opts.now) || Date.now(); touch(); return c;
  }

  // A supplement or food logged once shows up as a one-tap choice next time.
  function remember(S, kind, e, now) {
    var key = String(e.name).toLowerCase(), list = S.items[kind], mine = kind === 'food' ? foodCalled(S, e.name) : null;
    for (var i = 0; i < list.length; i++) if (mine ? list[i] === mine : !list[i].del && String(list[i].name).toLowerCase() === key) {
      list[i].uses = (list[i].uses || 0) + 1; if (!(list[i].lastUsed > e.at)) list[i].lastUsed = e.at; list[i].mod = now; // an earlier day filled in later is not the last use
      if (kind === 'food') portion(list[i], e);
      return;
    }
    var f = { name: e.name, uses: 1, lastUsed: e.at };
    ITEM_KINDS[kind].forEach(function (d) { if (d.k !== 'name' && d.k !== 'meal' && e[d.k] !== undefined) f[d.k] = e[d.k]; });
    // One from Lumen's own list starts at the list's helping, so "a whole pizza" once doesn't make eight slices the usual.
    var FD = root.LumenFoods || (typeof require === 'function' ? require('./foods.js') : null), own = kind === 'food' && e.qty > 0 && !e.barcode && FD && FD.usual(e.name);
    // The same food with a number typed for the day has the list's makeup, only more or less of it.
    var alike = own && !e.db && e.kcal > 0 && own.kcal > 0 && e.carbs !== undefined && e.fat !== undefined && Math.abs(e.carbs / e.kcal - own.carbs / own.kcal) < .004 && Math.abs(e.fat / e.kcal - own.fat / own.kcal) < .004;
    if (own && (e.db === own.db || e.db === 'Lumen estimate' || alike)) { Object.assign(f, own); f.portions = f.qty + ':1'; }
    else if (kind === 'food' && e.qty > 0) {
      // Saved by the drink, and never as half of one: "2 beers" or "half a bagel" the first time doesn't make that the usual.
      if (e.drinks > 0 && e.qty > 1 && !/oz|ml|cup/i.test(e.unit || '') || e.qty < 1 && e.qty >= .5 && /^(?:bottle|can|bagel|sandwich|burger|burrito|bar|donut|muffin|cookie|egg|bowl|plate|wrap|glass|drink|slice|serving|small|medium|large)/i.test(e.unit || '')) timesFood(f, 1);
      f.portions = f.qty + ':1';
    }
    saveItem(S, kind, f, { now: now });
  }
  // A saved food at another amount, its numbers in step.
  function timesFood(it, qty) {
    var r = qty / it.qty; it.qty = qty;
    FOOD_NUTR.forEach(function (k) { if (it[k] !== undefined) it[k] = k === 'kcal' || k === 'sodium' || k === 'caffeine' ? Math.round(it[k] * r) : Math.round(it[k] * r * 100) / 100; });
  }
  /* Remembered portions: a saved food moves to another amount once that is clearly the usual: logged three times or more, and more
     often than the amount it has. Once is never enough ("half a huel"), and an entry never changes what one of it holds: a number
     typed for one day ("huel 200") stays with that day. Only editing the saved food does that. */
  function portion(it, e) {
    if (!(e.qty > 0)) return;
    if (!(it.qty > 0) || it.kcal === undefined && +it.qty === +e.qty) { // saved by name alone: the first numbers fill it in
      if (!(it.qty > 0) && it.kcal !== undefined) return;
      it.qty = e.qty; if (e.unit) it.unit = e.unit;
      FOOD_NUTR.forEach(function (k) { if (e[k] !== undefined) it[k] = e[k]; });
    }
    var u = function (x) { return String(x || '').toLowerCase().replace(/ \(.*$/, '').replace(/s$/, ''); };
    if (u(it.unit) !== u(e.unit)) return; // "8 oz" of something kept by the bottle says nothing about bottles
    var m = {}; String(it.portions || '').split(',').forEach(function (p) { var a = p.split(':'); if (+a[0] > 0) m[a[0]] = +a[1] || 0; });
    if (!m[it.qty]) m[it.qty] = Math.max(1, (it.uses || 1) - 1);
    m[e.qty] = (m[e.qty] || 0) + 1;
    // ^amount: what it was set to, before it moved. An edit makes the first amount and the saved one differ, and then it no longer counts.
    var set = parseFloat(it.portions) === +it.qty && /,\^([\d.]+)/.exec(it.portions || '');
    var from = +it.qty, moved = +e.qty !== from && m[e.qty] >= 3 && m[e.qty] > m[from];
    if (moved) timesFood(it, e.qty);
    it.portions = Object.keys(m).sort(function (a, b) { return (+b === +it.qty) - (+a === +it.qty) || m[b] - m[a]; }).slice(0, 6).map(function (k) { return k + ':' + m[k]; }).join(',') + (moved || set ? ',^' + (set ? set[1] : from) : '') + (moved ? ',@' + from + '=' + e.id : ''); // which log moved it, so its Undo moves it back
  }
  function unportion(S, e) {
    var it = foodCalled(S, e.name), back = it && /,@([\d.]+)=(.+)$/.exec(it.portions || '');
    if (!it || !it.portions) return;
    if (back && back[2] === e.id) timesFood(it, +back[1]);
    it.portions = it.portions.replace(/,@.*$/, back && back[2] !== e.id ? '$&' : '').replace(/,\^[\d.]+$/, back && back[2] === e.id && /,\^/.test(it.portions) && +(/,\^([\d.]+)/.exec(it.portions)[1]) === +back[1] ? '' : '$&').split(',').map(function (p) { var a = p.split(':'); return +a[0] !== +e.qty ? p : a[1] > 1 ? a[0] + ':' + (a[1] - 1) : +e.qty === +it.qty ? p : ''; }).filter(Boolean).join(',');
  }

  /* ---------- meal combos: several saved foods logged as one ---------- */
  function combos(S) { return (S.combos || []).filter(function (c) { return !c.del; }); }
  function saveCombo(S, name, foodIds, opts) {
    var now = (opts && opts.now) || Date.now(), ids = (foodIds || []).filter(Boolean);
    if (!String(name || '').trim()) throw new Error('Name the meal first');
    if (ids.length < 2) throw new Error('A meal combo needs two foods or more');
    S.combos = S.combos || [];
    var c = { id: uid(now), name: String(name).trim().slice(0, 80), foods: ids, uses: 0, mod: now };
    // The portions as eaten that day, kept with the meal. Later changes to a saved food's usual amount
    // don't change what the meal logs. Meals saved before this keep reading the saved foods.
    var por = opts && opts.portions;
    if (por) {
      c.portions = {};
      ids.forEach(function (fid, i) { var snap = foodSnap(por[i] || por[fid]); if (snap) c.portions[fid] = snap; });
      if (!Object.keys(c.portions).length) delete c.portions;
    }
    S.combos.push(c); return c;
  }
  function foodSnap(e) {
    if (!e || typeof e !== 'object') return null;
    var f = {};
    TYPES.food.fields.forEach(function (d) { if (d.k !== 'meal' && e[d.k] !== undefined && e[d.k] !== null && e[d.k] !== '') f[d.k] = e[d.k]; });
    return f.name ? f : null;
  }
  function dropCombo(S, id) { var ok = false; (S.combos || []).forEach(function (c) { if (c.id === id && !c.del) { c.del = true; ok = true; } }); return ok; }
  function logCombo(S, id, opts) {
    opts = opts || {};
    var c = null; combos(S).forEach(function (x) { if (x.id === id) c = x; });
    if (!c) throw new Error('That meal is gone');
    var out = [];
    c.foods.forEach(function (fid) {
      var snap = c.portions && c.portions[fid], e;
      if (snap) {
        var f = {}; Object.keys(snap).forEach(function (k) { f[k] = snap[k]; });
        f.meal = opts.meal || mealFor(opts.at ? +opts.at.slice(11, 13) : new Date(opts.now || Date.now()).getHours());
        e = add(S, 'food', f, opts);
      } else {
        var ok = false; (S.items.food || []).forEach(function (x) { if (x.id === fid && !x.del) ok = true; });
        if (!ok) return;
        e = logSaved(S, 'food', fid, opts);
      }
      e.combo = c.id; out.push(e);
    });
    if (!out.length) throw new Error('The foods in this meal are gone');
    c.uses = (c.uses || 0) + 1; c.lastUsed = out[0].at;
    return out;
  }

  /* ---------- S.habitsApp: what early Lumen kept from the old Habits app's backup ----------
     Nothing writes it any more (the import is gone since 0.59), but a phone that has it still shows and exports it. */
  function habitsDays(S) {
    var H = S.habitsApp, seen = {};
    if (!H) return [];
    H.habits.forEach(function (h) { Object.keys(h.values).forEach(function (d) { seen[d] = 1; }); });
    H.done.forEach(function (x) { seen[x.day] = 1; });
    Object.keys(H.moods).forEach(function (d) { seen[d] = 1; });
    Object.keys(H.food).forEach(function (d) { seen[d] = 1; });
    return Object.keys(seen);
  }

  /* ---------- one day at a glance ---------- */
  function sum(list, k) { var s = 0, any = false; list.forEach(function (e) { if (typeof e[k] === 'number') { s += e[k]; any = true; } }); return any ? Math.round(s * 10) / 10 : null; }
  function lastOf(list) { return list.length ? list[list.length - 1] : null; }

  function checkin(S, day) {
    var result = null;
    forDay(S, day).forEach(function (e) {
      if (e.type !== 'mood') return;
      result = result || {};
      ['energy','sore','soreAt','night','score','stress','sleepFeel','issue'].forEach(function (k) {
        if (e[k] != null) result[k] = e[k];
      });
      if (result.issue === 'resolved') delete result.issue;
    });
    return result;
  }

  function summary(S, day) {
    var ci = checkin(S, day) || {};
    var L = forDay(S, day), of = function (t) { return L.filter(function (e) { return e.type === t; }); };
    var food = of('food'), w = lastOf(of('weight')), moods = of('mood'), H = S.habitsApp;
    var suppIng = IG ? IG.dayTotals(of('supplement')) : { list: [], nutr: {} };
    const waking=moods.filter(e=>e.src==='morning' ||
      ((!e.src || e.src==='lumen') && e.sleepFeel!=null));
    var scored = moods.filter(function (e) { return typeof e.score === 'number'; });   // a check-in can be energy and stress only
    var r = {
      day: day,
      kcal: sum(food, 'kcal'), protein: sum(food, 'protein'), carbs: sum(food, 'carbs'), fat: sum(food, 'fat'), fiber: sum(food, 'fiber'),
      foods: food.length,
      // supp: the same nutrient from supplement doses logged that day (vitamin C from gummies, say), kept apart
      // so "every food had a value" still means foods. Intake is total + supp.
      nutrients: TYPES.food.fields.filter(f => f.unit && f.k !== 'qty' && f.k !== 'caffeine').map(f => {
        var n = food.filter(e => Number.isFinite(e[f.k])).length, o = { key:f.k, label:f.label, unit:f.unit, n:n, total:sum(food,f.k) };
        if (suppIng.nutr[f.k]) o.supp = suppIng.nutr[f.k];
        return o;
      }),
      suppIngredients: suppIng.list,
      waterMl: sum(of('water'), 'ml'), caffeineMg: sum(of('caffeine'), 'mg'), alcohol: sum(of('alcohol'), 'drinks'),
      lastCaffeine: (lastOf(of('caffeine')) || {}).at || null,
      lastMeal: (lastOf(food) || {}).at || null,
      supplements: of('supplement').filter(function (e) { return !e.skipped; }).map(function (e) { return e.name; }),
      suppsSkipped: of('supplement').filter(function (e) { return e.skipped; }).map(function (e) { return e.name; }),
      weightKg: w ? w.kg : null, fatPct: w && w.fatPct !== undefined ? w.fatPct : null,
      measures: {},
      workoutMin: sum(of('workout').concat(of('cardio')), 'min'), workoutKcal: sum(of('workout'), 'kcal'),
      cardio: of('cardio').map(function (e) { return e.activity; }), strength: of('strength').map(function (e) { return e.exercise; }),
      sore: ci.sore || null, issue: ci.issue || null, sleepFeel: ci.sleepFeel || null,
      checkedIn: moods.length > 0,
      mood: scored.length ? Math.round(sum(scored, 'score') / scored.length * 10) / 10 : null,
      // Before morning submissions had their own source, the combined sleep
      // and energy answer was the only way to identify one in an older log.
      morningEnergy: waking.find(e=>e.energy!=null)?.energy ?? null,
      morningStress: waking.find(e=>e.stress!=null)?.stress ?? null,
      morningMood: waking.find(e=>e.score!=null)?.score ?? null,
      energy: ci.energy || null,
      stress: ci.stress || null,
      habitsDone: of('habit').map(function (e) { return e.name || e.item; }),
      todosDone: of('todo').map(function (e) { return e.name || e.item; }),
      notes: of('note').length
    };
    of('measure').forEach(function (e) { r.measures[e.site] = e.cm; });
    if (H) {
      H.habits.forEach(function (h) { if (h.values[day] && !h.avoid) r.habitsDone.push(h.name); });
      H.done.forEach(function (x) { if (x.day === day) r.todosDone.push(x.name); });
      if (r.mood === null && H.moods[day]) r.mood = H.moods[day].score;
    }
    return r;
  }

  /* ---------- merging two copies (restore without losing newer entries) ---------- */
  function mergeList(a, b) {
    var at = {}, out = a.slice(), n = 0;
    out.forEach(function (e, i) { at[e.id] = i; });
    (b || []).forEach(function (e) {
      if (!e || !e.id) return;
      if (!(e.id in at)) { at[e.id] = out.length; out.push(e); n++; }
      else if ((e.mod || 0) > (out[at[e.id]].mod || 0)) { out[at[e.id]] = e; n++; }
    });
    return { list: out, changed: n };
  }
  function merge(S, other) {
    migrate(S); other = migrate(JSON.parse(JSON.stringify(other)));
    var n = 0, m = mergeList(S.log, other.log); S.log = m.list; n += m.changed;
    Object.keys(S.items).forEach(function (k) { var r = mergeList(S.items[k], other.items[k]); S.items[k] = r.list; n += r.changed; });
    if (other.past) PAST.forEach(function (k) { if (!other.past[k]) return; var r = mergeList((S.past || (S.past = {}))[k] || [], other.past[k]); S.past[k] = r.list; n += r.changed; });
    if (other.habitsApp && (!S.habitsApp || other.habitsApp.readAt > S.habitsApp.readAt)) { S.habitsApp = other.habitsApp; n++; }
    touch();
    return n;
  }

  // Deleted entries are kept for a while so a merge with an older copy doesn't bring them back.
  function purge(S, keepDays, now) {
    var cut = (now || Date.now()) - (keepDays || 90) * 864e5, before = S.log.length;
    S.log = S.log.filter(function (e) { return !e.del || e.mod > cut; });
    Object.keys(S.items).forEach(function (k) { S.items[k] = S.items[k].filter(function (e) { return !e.del || e.mod > cut; }); });
    touch();
    return before - S.log.length;
  }

  /* ---------- the full file, and spreadsheets ---------- */
  function cell(v) {
    if (v === null || v === undefined) return '';
    if (Array.isArray(v)) v = v.join('; ');
    v = String(v);
    return /[",\n\r;]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
  }
  function csv(head, rows) { return head.join(',') + '\n' + rows.map(function (r) { return r.map(cell).join(','); }).join('\n') + (rows.length ? '\n' : ''); }
  function r1(v, f) { return v === null || v === undefined ? '' : Math.round(v * (f || 1) * 10) / 10; }
  function time(e) { return e.at.slice(11); }

  // Columns joined onto each row of lumen-days.csv, next to the ring's numbers.
  var DAY_COLS = ['kcal_in', 'protein_g', 'carbs_g', 'fat_g', 'fiber_g', 'water_ml', 'caffeine_mg', 'last_caffeine', 'alcohol_drinks', 'last_meal',
    'weight_kg', 'weight_lb', 'body_fat_pct', 'waist_cm', 'workout_min', 'mood', 'energy', 'stress', 'supplements', 'habits_done', 'todos_done', 'issue', 'sore', 'food_confirmed'];
  function dayCols(S, day) {
    var s = summary(S, day);
    return [s.kcal, s.protein, s.carbs, s.fat, s.fiber, s.waterMl, s.caffeineMg, s.lastCaffeine ? s.lastCaffeine.slice(11) : null, s.alcohol,
      s.lastMeal ? s.lastMeal.slice(11) : null, s.weightKg, s.weightKg === null ? null : r1(s.weightKg, US.kg[1]), s.fatPct, s.measures.waist === undefined ? null : s.measures.waist,
      s.workoutMin, s.mood, s.energy, s.stress, s.supplements, s.habitsDone, s.todosDone, s.issue, s.sore, !!S.foodComplete?.[day]];
  }

  /* The one file with everything. lumenBackup comes first: that is how a backup is told from other JSON. The name is the
     one the full file always had, so a folder from before 0.150 gets its own file brought up to date, not a second one. */
  var FULL = 'lumen-data.json';
  function fullFile(S, meta) {
    meta = meta || {};
    return JSON.stringify({ lumenBackup: 1, app: 'Lumen', version: meta.version || '', schema: SCHEMA, at: meta.at, state: S, daily: meta.daily });
  }
  // The log as spreadsheets and a journal. Nothing is only in here: all of it is worked out from the state.
  function files(S) {
    var out = [], L = live(S.log).sort(byTime);
    function of(t) { return L.filter(function (e) { return e.type === t; }); }
    function put(name, mime, text) { out.push({ name: name, mime: mime, text: text }); }

    put('lumen-log.csv', 'text/csv', csv(['date', 'time', 'type', 'name', 'value', 'unit', 'details', 'id'], L.map(function (e) {
      var v = primary(e), extra = {};
      Object.keys(e).forEach(function (k) { if (['id', 'type', 'at', 'day', 'mod', 'src', 'name', 'item', v.k].indexOf(k) < 0) extra[k] = e[k]; });
      return [e.day, time(e), e.type, e.name || e.site || (e.type === 'note' ? e.kind || 'note' : ''), v.v, v.u, Object.keys(extra).length ? JSON.stringify(extra) : '', e.id];
    })));
    put('lumen-food.csv', 'text/csv', csv(['date', 'time', 'meal', 'food', 'amount', 'unit', 'kcal', 'protein_g', 'carbs_g', 'fat_g', 'fiber_g', 'sugar_g', 'sodium_mg', 'barcode',
      'sat_fat_g', 'cholesterol_mg', 'potassium_mg', 'calcium_mg', 'iron_mg', 'vitamin_c_mg', 'vitamin_d_mcg', 'nutrition_from'],
      of('food').map(function (e) { return [e.day, time(e), e.meal, e.name, e.qty, e.unit, e.kcal, e.protein, e.carbs, e.fat, e.fiber, e.sugar, e.sodium, e.barcode,
        e.satFat, e.chol, e.potassium, e.calcium, e.iron, e.vitC, e.vitD, e.db]; })));
    put('lumen-supplements.csv', 'text/csv', csv(['date', 'time', 'supplement', 'dose', 'unit', 'status'],
      of('supplement').map(function (e) { return [e.day, time(e), e.name, e.dose, e.unit, e.skipped ? 'skipped' : 'taken']; })));
    put('lumen-body.csv', 'text/csv', csv(['date', 'time', 'what', 'metric', 'metric_unit', 'us', 'us_unit'],
      of('weight').map(function (e) { return [e.day, time(e), 'weight', e.kg, 'kg', r1(e.kg, US.kg[1]), 'lb']; })
        .concat(of('weight').filter(function (e) { return e.fatPct !== undefined; }).map(function (e) { return [e.day, time(e), 'body fat', e.fatPct, '%', e.fatPct, '%']; }))
        .concat(of('measure').map(function (e) { return [e.day, time(e), e.site, e.cm, 'cm', r1(e.cm, US.cm[1]), 'in']; }))
        .sort(function (a, b) { return (a[0] + a[1]) < (b[0] + b[1]) ? -1 : 1; })));
    var hab = of('habit').map(function (e) { return [e.day, e.name || e.item, e.value === undefined ? 1 : e.value, 'lumen']; });
    var H = S.habitsApp;
    if (H) H.habits.forEach(function (h) { Object.keys(h.values).sort().forEach(function (d) { hab.push([d, h.name, h.values[d], 'habits app' + (h.avoid ? ' (avoid)' : '')]); }); });
    put('lumen-habits.csv', 'text/csv', csv(['date', 'habit', 'value', 'source'], hab.sort(function (a, b) { return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0; })));
    var todos = live((S.past || {}).todo || []).map(function (t) { return [t.name, t.due, t.done ? 'done' : 'open', t.doneAt, 'lumen']; });
    if (H) {
      H.todos.forEach(function (t) { todos.push([t.name, t.due, t.checked ? 'done' : 'open', '', 'habits app']); });
      H.done.forEach(function (x) { todos.push([x.name, '', 'done', x.day, 'habits app']); });
    }
    put('lumen-todos.csv', 'text/csv', csv(['todo', 'due', 'status', 'done_at', 'source'], todos));
    var moods = of('mood').map(function (e) { return [e.day, time(e), e.score, e.energy, e.stress, e.tags, e.note, 'lumen', e.sleepFeel, e.issue, e.sore, e.night, e.soreAt]; });
    if (H) Object.keys(H.moods).forEach(function (d) { moods.push([d, '', H.moods[d].score, '', '', H.moods[d].tags, '', 'habits app','','','','','']); });
    put('lumen-mood.csv', 'text/csv', csv(['date', 'time', 'mood', 'energy', 'stress', 'tags', 'note', 'source', 'slept', 'issue', 'soreness', 'trouble_sleeping', 'sore_places'], moods.sort(function (a, b) { return (a[0] + a[1]) < (b[0] + b[1]) ? -1 : 1; })));
    var tr = [];
    of('cardio').forEach(function (e) { tr.push([e.day, time(e), 'cardio', e.activity, '', '', '', '', '', '', '', e.min, e.km, e.km === undefined ? '' : r1(e.km, US.km[1]), e.effort, e.source || 'manual', e.note]); });
    of('strength').forEach(function (e) { (e.sets || []).forEach(function (x, i) {
      tr.push([e.day, time(e), 'strength', e.exercise, e.variant, e.mode || 'total', i + 1, x.side, x.reps, x.kg, x.kg === undefined ? '' : r1(x.kg, US.kg[1]), x.secs ? Math.round(x.secs / 0.6) / 100 : '', '', '', e.effort, 'manual', i ? '' : e.note]);
    }); });
    of('workout').forEach(function (e) { tr.push([e.day, time(e), 'workout', e.name, '', '', '', '', '', '', '', e.min, '', '', e.effort, 'manual', '']); });
    put('lumen-training.csv', 'text/csv', csv(['date', 'time', 'type', 'exercise', 'variant', 'load_counted', 'set', 'side', 'reps', 'load_kg', 'load_lb', 'minutes', 'distance_km', 'distance_mi', 'effort', 'source', 'note'],
      tr.sort(function (a, b) { return (a[0] + a[1]) < (b[0] + b[1]) ? -1 : (a[0] + a[1]) > (b[0] + b[1]) ? 1 : 0; })));
    // Care log and lab results, as entered: no unit is converted and nothing is filled in for days without an entry.
    var CR = root.LumenCare || (typeof require === 'function' ? require('./care.js') : null);
    if (CR) {
      put('lumen-care.csv', 'text/csv', csv(CR.EXPORT_HEAD, CR.exportRows(L)));
      put('lumen-labs.csv', 'text/csv', csv(CR.LAB_HEAD, CR.labRows(L)));
    }
    put('lumen-journal.md', 'text/markdown', journal(S, L));
    return out;
  }

  function primary(e) {
    if (e.type === 'note') return { k: 'text', v: e.text, u: '' };
    var T = TYPES[e.type];
    for (var i = 0; T && i < T.fields.length; i++) { var f = T.fields[i]; if (f.kind === 'n' && e[f.k] !== undefined) return { k: f.k, v: e[f.k], u: f.unit || e.unit || '' }; }
    return { k: '', v: '', u: '' };
  }

  // Notes, gratitude and evening entries plus the day's food, as one Markdown file that reads well
  // in Obsidian or pasted into a chat with an AI.
  function journal(S, L) {
    var byDay = {};
    L.forEach(function (e) { (byDay[e.day] = byDay[e.day] || []).push(e); });
    var H = S.habitsApp;
    if (H) Object.keys(H.food).forEach(function (d) { byDay[d] = byDay[d] || []; });
    var out = '# Lumen journal\n';
    Object.keys(byDay).sort().forEach(function (d) {
      var es = byDay[d], s = summary(S, d), lines = [];
      if (s.kcal !== null) lines.push('- Food: ' + s.kcal + ' kcal' + (s.protein !== null ? ', ' + s.protein + ' g protein' : '') + ' (' + es.filter(function (e) { return e.type === 'food'; }).map(function (e) { return e.name; }).join(', ') + ')');
      if (H && H.food[d]) lines.push('- Food (Habits journal): ' + Object.keys(H.food[d]).filter(function (k) { return k !== 'caffeineCups'; }).map(function (k) { return k + ' ' + H.food[d][k]; }).join('; '));
      if (s.supplements.length) lines.push('- Supplements: ' + s.supplements.join(', '));
      if (s.weightKg !== null) lines.push('- Weight: ' + s.weightKg + ' kg (' + r1(s.weightKg, US.kg[1]) + ' lb)');
      if (s.mood !== null) lines.push('- Mood: ' + s.mood + '/5');
      if (s.habitsDone.length) lines.push('- Habits: ' + s.habitsDone.join(', '));
      es.filter(function (e) { return e.type === 'note'; }).forEach(function (e) {
        lines.push('- ' + (e.kind && e.kind !== 'note' ? e.kind[0].toUpperCase() + e.kind.slice(1) + ': ' : '') + String(e.text).replace(/\n+/g, ' / ') +
          (e.people ? ' (with ' + e.people.join(', ') + ')' : '') +
          (e.socialMin != null ? ' · Time with others: ' + e.socialMin + ' min' : '') + (e.tags ? ' [' + e.tags.join(', ') + ']' : ''));
      });
      if (lines.length) out += '\n## ' + d + '\n' + lines.join('\n') + '\n';
    });
    return out;
  }

  var api = { doseUnit: doseUnit, doseWords: doseWords,
    tagRules: tagRules, setTagRule: setTagRule, awayOn: awayOn, stayOn: stayOn, endStay: endStay, awayNight: awayNight, nightsAway: nightsAway, addNightsAway: addNightsAway, usualTags: usualTags, toggleUsualTag: toggleUsualTag, confirmUsualTags: confirmUsualTags, tagName: tagName, tagNames: tagNames, allTags: allTags, TAG_LIB: TAG_LIB, tagLib: tagLib, dayTag: dayTag, setDayTag: setDayTag, tagMinutes: tagMinutes, SCHEMA: SCHEMA, TYPES: TYPES, ITEM_KINDS: ITEM_KINDS, US: US, DAY_COLS: DAY_COLS,
    toUS: toUS, fromUS: fromUS, shownUnit: shownUnit, localStamp: localStamp, stampOk: stampOk, dayOf: dayOf, stampFor: stampFor, dayStartOf: dayStartOf, uid: uid,
    FOOD_NUTR: FOOD_NUTR, foodCalled: foodCalled, renameFood: renameFood, renameCombo: renameCombo, blankLog: blankLog, migrate: migrate, add: add, update: update, cafSync: cafSync, remove: remove, undelete: undelete, moveDay: moveDay, moveBack: moveBack, addAll: addAll, reunit: reunit, reunitBack: reunitBack, find: find,
    forDay: forDay, touch: touch, revision: function () { return rev; }, ofType: ofType, days: days, checkin: checkin, summary: summary, dayCols: dayCols,
    saveItem: saveItem, dropItem: dropItem, items: items, recent: recent, quick: quick, combos: combos, saveCombo: saveCombo, dropCombo: dropCombo, foodSnap: foodSnap, logCombo: logCombo, logSaved: logSaved, volume: volume, mealFor: mealFor,
    merge: merge, purge: purge, files: files, fullFile: fullFile, FULL: FULL, csv: csv
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LumenStore = api;
})(this);
