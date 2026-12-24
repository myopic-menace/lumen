// Runs inside the page: a made-up person's 120 days, with everything Lumen can hold, for look-check.mjs. No real data.
(() => {
  const LS = LumenStore, SC = LumenScore;
  const now = new Date(), day = LS.localStamp(now).slice(0, 10);
  const S = LS.migrate({ days: {}, imports: [], sample: false, goals: { steps: 8000, cal: 400, weightLb: 182 } });
  LumenParse.ingestFile(S.days, 'sample.json', JSON.stringify(LumenSample.make(day, 120)));
  // The newest week dips a little so Trends has something to say.
  for (let i = 0; i < 7; i++) { const d = SC.addDays(day, -i), r = S.days[d]; if (r && r.total) { r.total -= 1800 + i * 120; if (r.hrv) r.hrv -= 4; } }
  // Today's running calories, as the ring would have them by now.
  if (S.days[day]) { S.days[day].activeCal = 212; delete S.days[day].steps; }
  S.profile = { setupAt: new Date(now.getTime() - 100 * 864e5).toISOString(), wake: '06:40', bed: '22:00', floor: ['meal', 'walk', 'breathe'] };
  let seed = 7; const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
  const at = (d, h, m) => d + 'T' + String(h).padStart(2, '0') + ':' + String(m || 0).padStart(2, '0');
  // Saved foods
  const foods = [
    { name: 'Overnight oats', qty: 1, unit: 'serving', kcal: 380, protein: 24, carbs: 48, fat: 10, fiber: 8, fav: true },
    { name: 'Greek yogurt and berries', qty: 1, unit: 'bowl', kcal: 240, protein: 22, carbs: 24, fat: 6, fav: true },
    { name: 'Chicken burrito bowl', qty: 1, unit: 'bowl', kcal: 640, protein: 46, carbs: 62, fat: 20, fiber: 11 },
    { name: 'Turkey sandwich', qty: 1, unit: 'sandwich', kcal: 450, protein: 32, carbs: 44, fat: 14 },
    { name: 'Salmon, rice and broccoli', qty: 1, unit: 'plate', kcal: 620, protein: 42, carbs: 55, fat: 22 },
    { name: 'Protein shake', qty: 1, unit: 'shake', kcal: 180, protein: 30, carbs: 8, fat: 3, fav: true },
    { name: 'Apple and peanut butter', qty: 1, unit: 'serving', kcal: 280, protein: 8, carbs: 30, fat: 16 },
    { name: 'Spaghetti and meat sauce', qty: 1, unit: 'plate', kcal: 710, protein: 38, carbs: 82, fat: 24 }
  ];
  foods.forEach(f => LS.saveItem(S, 'food', f));
  [['Vitamin D', 'morning', 1, 'softgel'], ['Omega-3', 'morning', 2, 'softgel'], ['Creatine', 'morning', 5, 'g'], ['Magnesium glycinate', 'bedtime', 2, 'capsule']]
    .forEach(x => LS.saveItem(S, 'supplement', { name: x[0], tod: x[1], dose: x[2], unit: x[3], daily: true }));
  const habits = [['Morning daylight', 'morning'], ['Stretch 10 minutes', 'morning'], ['Evening walk', 'evening'], ['Read 20 pages', 'evening'], ['No screens after 9', 'evening']]
    .map(x => LS.saveItem(S, 'habit', { name: x[0], tod: x[1], created: SC.addDays(day, -60) }));
  LS.saveItem(S, 'todo', { name: 'Water plants', due: day, repeat: 'days', every: 3 });
  LS.saveItem(S, 'todo', { name: 'Call the dentist', due: SC.addDays(day, 1) });
  LS.saveItem(S, 'todo', { name: 'Renew car registration', due: SC.addDays(day, 6), flagged: true });
  LS.saveItem(S, 'todo', { name: 'Order new running shoes' });
  for (let i = 45; i >= 0; i--) {
    const d = SC.addDays(day, -i), isToday = i === 0;
    // meals
    const b = foods[rnd() < 0.6 ? 0 : 1], l = foods[rnd() < 0.5 ? 2 : 3], dn = foods[rnd() < 0.5 ? 4 : 7];
    const snap = f => ({ name: f.name, qty: f.qty, unit: f.unit, kcal: f.kcal, protein: f.protein, carbs: f.carbs, fat: f.fat, fiber: f.fiber });
    LS.add(S, 'food', Object.assign(snap(b), { meal: 'breakfast' }), { at: at(d, 7, 10) });
    if (!isToday || now.getHours() >= 13) LS.add(S, 'food', Object.assign(snap(l), { meal: 'lunch' }), { at: at(d, 12, 20) });
    if (!isToday) {
      LS.add(S, 'food', Object.assign(snap(dn), { meal: 'dinner' }), { at: at(d, 18, 40) });
      if (rnd() < 0.6) LS.add(S, 'food', Object.assign(snap(foods[5]), { meal: 'snack' }), { at: at(d, 15, 30) });
      if (rnd() < 0.3) LS.add(S, 'food', Object.assign(snap(foods[6]), { meal: 'snack' }), { at: at(d, 20, 15) });
    }
    // supplements taken on past days
    if (!isToday) LS.items(S, 'supplement').forEach(s => { if (rnd() < 0.9) LS.add(S, 'supplement', { name: s.name, dose: s.dose, unit: s.unit, slot: s.tod }, { at: at(d, s.tod === 'bedtime' ? 21 : 7, 5) }); });
    // habits on past days
    if (!isToday) habits.forEach((h, k) => { if (rnd() < 0.82 - k * 0.08) LS.checkHabit(S, h.id, d, 1, { at: at(d, k < 2 ? 7 : 19, 30) }); });
    // weight each third day
    if (i % 3 === 0 && !isToday) LS.add(S, 'weight', { kg: +(83.4 - (45 - i) * 0.03 + (rnd() - 0.5) * 0.5).toFixed(1) }, { at: at(d, 6, 50) });
    // strength three times a week, cardio twice
    const wd = new Date(d + 'T12:00:00Z').getUTCDay();
    if (!isToday && (wd === 1 || wd === 3 || wd === 5)) {
      const ex = wd === 1 ? [['Bench press', 80], ['Barbell row', 70], ['Overhead press', 45]] : wd === 3 ? [['Squat', 100], ['Romanian deadlift', 90], ['Lunge', 40]] : [['Deadlift', 120], ['Pull-up', 0], ['Dumbbell curl', 14]];
      ex.forEach((x, k) => LS.add(S, 'strength', { exercise: x[0], mode: x[1] ? 'total' : 'bodyweight', sets: [0, 1, 2].map(() => ({ reps: 8 - k, kg: x[1] ? x[1] + Math.round((45 - i) / 7) * 2.5 : undefined })), effort: 7 }, { at: at(d, 17, 10 + k * 12) }));
    }
    if (!isToday && (wd === 2 || wd === 6)) LS.add(S, 'cardio', { activity: wd === 2 ? 'Run' : 'Bike', min: wd === 2 ? 32 : 55, km: wd === 2 ? 5.2 : 21, effort: 6 }, { at: at(d, 17, 30) });
    // check-ins
    if (!isToday) {
      LS.add(S, 'mood', { score: 3 + Math.round(rnd() * 2), energy: 2 + Math.round(rnd() * 3), stress: 1 + Math.round(rnd() * 3), sleepFeel: 2 + Math.round(rnd() * 3), src: 'morning' }, { at: at(d, 6, 55) });
    }
  }
  // Labs
  [['LDL cholesterol', 96, 'mg/dL'], ['HDL cholesterol', 52, 'mg/dL'], ['Triglycerides', 118, 'mg/dL'], ['Fasting glucose', 92, 'mg/dL'], ['HbA1c', 5.3, '%'], ['Vitamin D', 38, 'ng/mL']]
    .forEach(x => LS.add(S, 'metric', { name: x[0], value: x[1], unit: x[2] }, { at: at(SC.addDays(day, -30), 9, 0) }));
  [['Blood pressure systolic', 118, 'mmHg'], ['Blood pressure diastolic', 76, 'mmHg']].forEach(x => LS.add(S, 'metric', { name: x[0], value: x[1], unit: x[2] }, { at: at(SC.addDays(day, -4), 8, 0) }));
  // Cycle: five periods, the last one started 9 days ago
  S.cycle = Object.assign({}, S.cycle, { on: true });
  let start = -9 - 28 - 30 - 27 - 29;
  [29, 27, 30, 28].concat([0]).forEach((len, i) => {
    const flows = ['medium', 'heavy', 'medium', 'light', 'spotting'];
    for (let k = 0; k < 4 + (i % 2); k++) LS.add(S, 'cycle', { flow: flows[k] || 'light', symptoms: k < 2 ? ['Cramps', 'Fatigue'] : undefined }, { at: at(SC.addDays(day, start + k), 8, 0) });
    if (len) LS.add(S, 'cycle', { symptoms: ['Headache', 'Bloating'] }, { at: at(SC.addDays(day, start + len - 3), 20, 0) });
    start += len;
  });
  // GLP-1
  S.glp = { on: true, name: 'Example medicine', dose: '5 mg', every: 7 };
  for (let w = 7; w >= 1; w--) {
    const d = SC.addDays(day, -w * 7 + 2);
    LS.add(S, 'glp', { dose: w > 4 ? '2.5 mg' : '5 mg', site: ['belly-left', 'thigh-right', 'belly-right'][w % 3] }, { at: at(d, 9, 0) });
    LS.add(S, 'glp', { symptoms: ['Nausea', 'Less appetite'] }, { at: at(SC.addDays(d, 1), 20, 0) });
    if (w % 2) LS.add(S, 'glp', { symptoms: ['Constipation'] }, { at: at(SC.addDays(d, 3), 20, 0) });
  }
  // Longer names, as people type them
  LS.saveItem(S, 'supplement', { name: 'Vitamin B complex with folate and biotin', tod: 'morning', dose: 1, unit: 'capsule', daily: true });
  LS.saveItem(S, 'supplement', { name: 'Example tablet', tod: 'evening', dose: 20, unit: 'mg', daily: true, med: true });
  LS.saveItem(S, 'habit', { name: 'Put my phone on the charger in the kitchen', tod: 'evening', created: SC.addDays(day, -30) });
  LS.saveItem(S, 'todo', { name: 'Send the insurance paperwork to the clinic before the end of the month', due: SC.addDays(day, -2) });
  LS.saveItem(S, 'food', { name: 'Chocolate peanut butter meal replacement shake', qty: 2, unit: 'scoop', kcal: 400, protein: 40, carbs: 23, fat: 18, fiber: 7, fav: true });
  // Today's other entries
  LS.add(S, 'water', { ml: 355 }, { at: at(day, 7, 20) });
  LS.add(S, 'water', { ml: 500 }, { at: at(day, 7, 50) });
  LS.add(S, 'caffeine', { name: 'Coffee', mg: 120 }, { at: at(day, 7, 30) });
  LS.add(S, 'stool', { bristol: 4 }, { at: at(day, 7, 40) });
  LS.add(S, 'urine', { color: 3 }, { at: at(day, 7, 41) });
  LS.add(S, 'dailyTag', { name: 'Late meal', status: 'yes' }, { at: at(SC.addDays(day, -1), 21, 0) });
  LS.add(S, 'note', { text: 'Slept with the window open. Woke up once around three and fell back asleep quickly.' }, { at: at(day, 7, 45) });
  LS.add(S, 'symptom', { name: 'Jaw tightness', severity: 2 }, { at: at(SC.addDays(day, -1), 14, 0) });
  LS.add(S, 'oral', { steps: ['brush', 'floss'] }, { at: at(SC.addDays(day, -1), 21, 30) });
  for (let i = 1; i < 12; i += 3) LS.add(S, 'alcohol', { name: 'Wine', drinks: 1 }, { at: at(SC.addDays(day, -i), 19, 0) });
  return JSON.stringify(S);
})()
