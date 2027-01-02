/* Lumen health watch (docs/HEALTH-WATCH.md): reads what was logged and says when a person should look at it, how soon,
   and what to do in the meantime. It never names a disease as the answer, never says what caused something, and never
   suggests starting, stopping or changing a medicine. Plain JS, no DOM, so Node tests can run it.

   look(x) -> [{ id, key, level: 'now' | 'visit', title, text, note }], the most pressing first.
     now: today or yesterday's reading or symptom that should not wait. A new entry brings it back after "Got it".
     visit: a pattern worth a doctor's visit. "Got it" puts it away for REST days, then it returns if it is still true.
   x: { log, today, days (S.days), sex, altFt, symptom(entry) -> its symptom name or '', glp: true when a GLP-1 is being
     logged (weight is expected to fall), rows: longlabs.read().rows }.
   bodyState(x, day) -> { k: 'ill' | 'rest' | 'care' | '', why }: how training should bend on a day (see below).
   due(log, today) -> [{ id, name, day, late }]: dated visits coming up or past.

   Where the cut-offs come from: blood pressure, AHA/ACC 2025; blood sugar, ADA Standards of Care 2026; fever and loose
   stools, Mayo Clinic; weight, AAFP 2021 (5% in 6 to 12 months); low mood for two weeks, NIMH; injuries, Dubois and
   Esculier 2020 (BJSM). Lumen's own judgment, on the careful side: the oxygen limits, how many days make a symptom
   "lasting", and the change in stools over four weeks. */
(function (root) {
  'use strict';
  var node = typeof module !== 'undefined' && module.exports;
  var AL = node ? require('./altitude.js') : root.LumenAltitude, BW = node ? require('./longlabs.js') : root.LumenLongLabs;
  var REST = 30;
  var SCD = node ? require('./score.js') : root.LumenScore; // its addDays steps a plain date with arithmetic: the same answer, much sooner
  var add = SCD && SCD.addDays || function (d, n) { var t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
  function gap(a, b) { return Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5); }
  function mean(a) { return a.reduce(function (t, v) { return t + v; }, 0) / a.length; }
  function median(a) { a = a.slice().sort(function (x, y) { return x - y; }); return a.length % 2 ? a[a.length >> 1] : (a[a.length / 2 - 1] + a[a.length / 2]) / 2; }
  function uniq(a) { return a.filter(function (v, i) { return a.indexOf(v) === i; }).sort(); }
  function unit(u) { return String(u || '').toLowerCase().replace(/[\s°]/g, ''); }

  // A symptom said to be absent is not one.
  var NOT = /^\s*(no|not|without|never)\b/i;
  var CALL911 = /chest (pain|pressure|tightness)|tight(ness in)? (my )?chest|slurred speech|trouble speaking|fac(e|ial) droop|(one|left|right)[- ]?sided? (weakness|numb)|numb(ness)? (in|on|down) (my |the )?(face|arm|(one|left|right) side)|sudden (weakness|vision|blind|confusion)|(lost|loss of) vision|worst headache|thunderclap|cough(ing|ed)? (up )?blood|vomit(ing|ed)? blood|throwing up blood/i;
  var FAINT = /\bfaint(ed|ing)\b|pass(ed|ing) out|black(ed|ing) out|lost consciousness/i;
  var BREATH = /short(ness)? of breath|trouble breathing|difficulty breathing|hard to breathe|can.?t breathe|breathless/i;
  var DIZZY = /dizz|light ?headed|faint/i, TARRY = /(black|tarry).{0,8}stool/i;
  // What training, a late night or a season explains, however long it goes on.
  var USUAL = /sore muscle|soreness|stiff|hangover|allerg|breakout|hot flash|\bcramps\b|itchy/i;
  var ILL = /^(fever|sick|cold or flu|flu|a cold|cold|chills|covid|getting sick|stomach bug|food poisoning)$/i;

  function isSign(n) { return !NOT.test(n) && [CALL911, FAINT, BREATH, TARRY, ILL].some(function (r) { return r.test(String(n).trim()); }); }

  function newest(L, re, units) { var b = null; L.forEach(function (e) { if (e.type === 'metric' && e.src !== 'review' && e.src !== 'habits' && +e.value > 0 && re.test(String(e.name).toLowerCase().trim()) && units.indexOf(unit(e.unit)) >= 0 && (!b || e.at >= b.at)) b = e; }); return b; }
  var SYS = /systolic|^sbp$/, DIA = /diastolic|^dbp$/, HG = ['mmhg', ''];
  // Blood pressure by day: several readings in a day are averaged first, so a busy day does not outweigh a quiet one.
  // The newest 7 days with readings since `from` (keep: how many, when a longer average is asked for). Every page that
  // judges blood pressure now starts 30 days back.
  function pressure(L, from, keep) {
    var by = {}; L.forEach(function (e) {
      if (e.type !== 'metric' || e.day < from || !(+e.value > 0) || HG.indexOf(unit(e.unit)) < 0) return;
      var n = String(e.name).toLowerCase().trim(), k = SYS.test(n) ? 's' : DIA.test(n) ? 'd' : ''; if (!k) return;
      var o = by[e.day] = by[e.day] || { s: [], d: [] }; o[k].push(+e.value);
    });
    var days = Object.keys(by).sort().slice(-(keep || 7)), S = [], D = []; days.forEach(function (d) { if (by[d].s.length) S.push(mean(by[d].s)); if (by[d].d.length) D.push(mean(by[d].d)); });
    return { days: days, s: S.length ? Math.round(mean(S)) : null, d: D.length ? Math.round(mean(D)) : null };
  }
  function symptoms(x, L) {
    return L.map(function (e) { var n = x.symptom ? x.symptom(e) : e.type === 'symptom' ? e.name : ''; return n && !NOT.test(n) ? { day: e.day, at: e.at, name: String(n).trim(), strong: +e.severity >= 3 } : null; }).filter(Boolean);
  }

  function look(x) {
    var T = x.today, out = [], y = add(T, -1), from = add(T, -90), year = add(T, -330);
    // Nothing here looks back further than 90 days, but for weight. One pass, so years of logging don't slow a tap.
    var L = (x.log || []).filter(function (e) { return e && e.day <= T && (e.day > from || e.type === 'weight' && e.day >= year) && !e.del; });
    var month = add(T, -28), sym = symptoms(x, L.filter(function (e) { return e.day > month; })), fresh = sym.filter(function (s) { return s.day >= y; });
    var has = function (re) { return fresh.filter(function (s) { return re.test(s.name); }).pop(); };
    var push = function (id, level, key, title, text, note) { out.push({ id: id, level: level, key: String(key), title: title, text: text, note: note }); };
    var recent = function (e) { return e && e.day >= y; };

    /* ---- not to wait ---- */
    var r = has(CALL911);
    if (r) push('911', 'now', r.at + r.name, 'Call 911 if this is happening now', 'You logged “' + r.name + '”. That can be an emergency. If it is happening now, or came on suddenly, call 911 and don’t drive yourself. If it has passed, call your doctor today anyway.', 'Logged “' + r.name + '” on ' + r.day + '.');
    var f = has(FAINT); if (f && f !== r) push('faint', 'now', f.at + f.name, 'Call your doctor today', 'You logged “' + f.name + '”. Fainting should be checked, even once. If it came during exercise, with chest pain or a racing heart, or you were hurt, call 911. Leave training alone until you have been seen.', 'Logged “' + f.name + '” on ' + f.day + '.');
    var b = has(BREATH); if (b && b !== r) push('breath', 'now', b.at + b.name, 'Check on your breathing', 'You logged “' + b.name + '”. If it is new and comes at rest, wakes you, or comes with chest pain, call 911. If it only comes with effort but is new for you, call your doctor this week. Leave hard training alone until then.', 'Logged “' + b.name + '” on ' + b.day + '.');
    var s = newest(L, SYS, HG), d = newest(L, DIA, HG), hiS = recent(s) && +s.value >= 180, hiD = recent(d) && +d.value >= 120;
    if (hiS || hiD) push('bp', 'now', (hiS ? s : d).at + (hiS ? s : d).value, 'Take your blood pressure again', 'You logged ' + (hiS && hiD ? s.value + ' over ' + d.value : hiS ? 'a top number of ' + s.value : 'a bottom number of ' + d.value) + ', which is very high. Sit quietly for five minutes and take it again. With chest pain, shortness of breath, back pain, numbness, weakness, a change in vision or trouble speaking, call 911 now. With no symptoms and still this high, call your doctor today.', 'Blood pressure ' + (recent(s) ? s.value : '?') + '/' + (recent(d) ? d.value : '?') + ' on ' + (hiS ? s : d).day + '.');
    var g = newest(L, /glucose|blood sugar/, ['mg/dl', 'mmol/l']), mg = g && +g.value * (unit(g.unit) === 'mmol/l' ? 18.016 : 1);
    if (recent(g) && mg < 70) push('low-sugar', 'now', g.at + g.value, 'Low blood sugar: eat something now', 'You logged ' + g.value + ' ' + g.unit + '. Have about 15 grams of fast sugar, such as half a cup of juice or regular soda, and check again in 15 minutes. Repeat if it is still low. If you feel confused or can’t swallow safely, someone should call 911. Tell your doctor about it, most of all if it happens again.', 'Low blood sugar, ' + g.value + ' ' + g.unit + ' on ' + g.day + '.');
    if (recent(g) && mg >= 300) push('high-sugar', 'now', g.at + g.value, 'Call your doctor today', 'You logged a blood sugar of ' + g.value + ' ' + g.unit + ', which is very high. Check it again, drink water and call your doctor today. With vomiting, belly pain, fast breathing or confusion, go to an emergency room.', 'High blood sugar, ' + g.value + ' ' + g.unit + ' on ' + g.day + '.');
    var t = newest(L, /^(body )?temperature$|^fever$/, ['f', 'c']);
    var hot = t && (unit(t.unit) === 'c' ? +t.value * 9 / 5 + 32 : +t.value);
    if (recent(t) && hot >= 103 && hot < 115) push('fever', 'now', t.at + t.value, 'Call your doctor today', 'You logged a temperature of ' + t.value + ' ' + t.unit + '. A fever this high should be checked. Go to an emergency room if it comes with a severe headache, stiff neck, rash, confusion, trouble breathing, chest pain or vomiting that won’t stop. Rest and drink plenty.', 'Fever of ' + t.value + ' ' + t.unit + ' on ' + t.day + '.');
    // Awake readings, so the limit sits between the overnight flag for the home altitude and 92.
    var o = newest(L, /blood oxygen|^spo2$|oxygen saturation/, ['%']), lim = Math.min(92, AL.spo2Range(x.altFt).flag);
    if (recent(o) && +o.value < lim) push('oxygen', 'now', o.at + o.value, 'Take your oxygen again', 'You logged ' + o.value + '%, which is low' + (x.altFt > 1600 ? ' even for your altitude' : '') + '. Warm your hand, sit still for a few minutes and take it again. If it stays under ' + lim + '%, call your doctor today. If you are short of breath, confused or your lips look blue, call 911.', 'Blood oxygen ' + o.value + '% on ' + o.day + '.');

    /* ---- worth a visit ---- */
    // Each cut-off date is worked out once, not again for every entry it is held against.
    var d7 = add(T, -7), d14 = add(T, -14), d84 = add(T, -84);
    var flagged = function (type, flag, n) { var cut = add(T, -n); return uniq(L.filter(function (e) { return e.type === type && e.day > cut && (e.flags || []).indexOf(flag) >= 0; }).map(function (e) { return e.day; })); };
    var blood = flagged('stool', 'Saw blood', 30), tar = sym.filter(function (q) { return TARRY.test(q.name); }).map(function (q) { return q.day; }), bl = uniq(blood.concat(tar)), bd = bl[bl.length - 1];
    if (bl.length) push('blood', bd >= y && (bl.length > 1 || tar.indexOf(bd) >= 0) ? 'now' : 'visit', bd, 'Tell your doctor about the blood', 'You logged ' + (blood.length ? 'blood in your stool' : 'black or tarry stool') + ' on ' + days(bl.length) + ' in the last 30. It is often something small, but it should always be checked. Go to an emergency room if it is heavy or won’t stop, if the stool is black and tarry, or if you feel dizzy or have strong belly pain.', (blood.length ? 'Blood in stool' : 'Black stool') + ' on ' + days(bl.length) + ' in 30, last ' + bd + '.');
    var red = flagged('urine', 'Reddish or brown', 30), burn = flagged('urine', 'Burning', 7);
    if (burn.length >= 2 || burn.length && red.length) push('burn', 'visit', burn[burn.length - 1], 'Burning when you pee', 'You logged it on ' + days(burn.length) + ' this week. That is usually easy to treat, so call your doctor or an urgent care in the next day or two. With a fever, back pain or vomiting, go today.', 'Burning urination on ' + days(burn.length) + ', last ' + burn[burn.length - 1] + '.');
    else if (red.length >= 2) push('urine', 'visit', red[red.length - 1], 'Reddish or brown urine', 'You logged it on ' + days(red.length) + ' in the last 30. Beets and some medicines can do that. If neither explains it, have it checked soon, even without pain.', 'Reddish or brown urine on ' + days(red.length) + ' in 30, last ' + red[red.length - 1] + '.');
    var stool = {}; L.forEach(function (e) { if (e.type === 'stool' && e.bristol > 0) (stool[e.day] = stool[e.day] || []).push(+e.bristol); });
    var loose = function (d) { return !!stool[d] && mean(stool[d]) >= 6; }, water = function (d) { return !!stool[d] && Math.max.apply(null, stool[d]) === 7; }, end = water(T) ? T : y;
    if (water(end) && water(add(end, -1)) && water(add(end, -2))) push('loose', 'visit', end, 'Three days of watery stools', 'Drink plenty, with some salt and sugar in it, such as broth or an oral rehydration drink. More than two days without getting better is worth a call to your doctor. Go today if there is blood, a fever over 102 °F, strong pain, or you can hardly pee.', 'Watery stools for 3 days or more, last ' + end + '.');
    else {
      var K = Object.keys(stool), now = K.filter(function (q) { return q > month; }), old = K.filter(function (q) { return q <= month; });
      if (now.length >= 10 && old.length >= 10 && now.filter(loose).length >= now.length * 0.6 && old.filter(loose).length <= old.length * 0.25) push('stool', 'visit', now.sort().pop(), 'Your stools have changed', 'They have been loose on most days for about four weeks, and were not before. A change that lasts this long is worth telling your doctor.', 'Loose stools on ' + now.filter(loose).length + ' of ' + now.length + ' days logged in 4 weeks, a change from before.');
    }
    // The same symptom on 8 days or more, over three weeks or longer, and still going.
    var by = {}; sym.forEach(function (q) { if (USUAL.test(q.name) || CALL911.test(q.name) || FAINT.test(q.name) || BREATH.test(q.name) || TARRY.test(q.name)) return; (by[q.name.toLowerCase()] = by[q.name.toLowerCase()] || { n: q.name, d: [] }).d.push(q.day); });
    var last = Object.keys(by).map(function (k) { return { n: by[k].n, d: uniq(by[k].d) }; }).filter(function (q) { var e = q.d[q.d.length - 1]; return q.d.length >= 8 && gap(q.d[0], e) >= 20 && gap(e, T) <= 5; }).sort(function (p, q) { return q.d.length - p.d.length; });
    if (last.length) push('lasting', 'visit', last[0].n.toLowerCase(), last[0].n + ' that isn’t going away', 'You logged it on ' + last[0].d.length + ' of the last 28 days. Something that lasts three weeks is worth a visit, even when it is mild.', last[0].n + ' on ' + last[0].d.length + ' of the last 28 days.');
    // Low mood for two weeks. Days, not entries, so one bad afternoon does not count twice.
    var M = {}; L.forEach(function (e) { if (e.type === 'mood' && e.day > d14 && typeof e.score === 'number') (M[e.day] = M[e.day] || []).push(e.score); });
    var md = Object.keys(M).sort(), low = md.filter(function (q) { return mean(M[q]) <= 2; });
    if (md.length >= 6 && low.length >= md.length * 0.7 && gap(low[0], low[low.length - 1]) >= 9) push('mood', 'visit', low[low.length - 1], 'Two low weeks', 'Your mood was down on ' + low.length + ' of the ' + md.length + ' days you logged. That is long enough to talk to your doctor or a therapist, and it is very treatable. Until then: a walk outside most days, a steady bedtime, and one person you trust. If it ever feels like too much, call or text 988 at any hour.', 'Low mood on ' + low.length + ' of ' + md.length + ' days logged in two weeks.');
    var P = pressure(L, add(T, -29));
    if (P.days.length && !hiS && !hiD) {
      var hs = P.s >= 130, hd = P.d >= 80;
      if ((hs || hd) && P.days.length >= 3) push('bp-avg', 'visit', P.days[P.days.length - 1], 'Your blood pressure runs high', 'It averages ' + (P.s || '?') + ' over ' + (P.d || '?') + ' across your last ' + P.days.length + ' days of readings. Under 130 over 80 is the goal. Show your doctor these numbers. Easy cardio, less salt, less alcohol and steady sleep all bring it down.', 'Home blood pressure averages ' + (P.s || '?') + '/' + (P.d || '?') + ' over ' + P.days.length + ' days.');
      else if ((hs || hd) && gap(P.days[P.days.length - 1], T) <= 14) push('bp-week', 'visit', P.days[P.days.length - 1], 'Check your blood pressure for a week', (P.days.length > 1 ? 'Two days of readings averaged a little high (' : 'Your last reading day was a little high (') + (P.s || '?') + ' over ' + (P.d || '?') + '). That is too few to go by. Sit for five minutes, take two readings a minute apart, morning and evening, for a week. Lumen works out the average and tells you if it needs a visit.', 'Blood pressure ' + (P.s || '?') + '/' + (P.d || '?') + ' on ' + P.days[P.days.length - 1] + '.');
      else if ((P.s && P.s < 90 || P.d && P.d < 60) && sym.some(function (q) { return DIZZY.test(q.name) && q.day > d7; })) push('bp-low', 'visit', P.days[P.days.length - 1], 'Low blood pressure and dizziness', 'Your readings average ' + (P.s || '?') + ' over ' + (P.d || '?') + ' and you logged feeling dizzy. Tell your doctor this week. Drink enough and stand up slowly.', 'Blood pressure averages ' + (P.s || '?') + '/' + (P.d || '?') + ', with dizziness logged.');
    }
    // Blood work outside its range: said once here, so it is not left for someone to find on a page.
    var labs = (x.rows || []).filter(function (q) { return q.state === 'doctor' && q.age <= 12 && !/ BP$/.test(q.name); }), seen = labs.map(function (q) { return q.name; });
    var rest = {}; L.forEach(function (e) { if (e.type === 'metric' && e.reference && e.day > d84 && +e.value > 0 && !BW.nameOf(e.name) && !/^[<>≤≥~]/.test(String(e.entered || ''))) if (!rest[e.name] || e.at >= rest[e.name].at) rest[e.name] = e; });
    var off = labs.map(function (q) { return q.name + ' ' + q.value + ' ' + q.unit; }).concat(Object.keys(rest).filter(function (n) { var e = rest[n], q = BW.bounds(e.reference); return q.hi && +e.value > q.hi || q.lo && +e.value < q.lo; }).map(function (n) { seen.push(n); return n + ' ' + rest[n].value + (rest[n].unit ? ' ' + rest[n].unit : ''); }));
    if (off.length) push('labs', 'visit', seen.sort().join(), off.length === 1 ? 'A result to show your doctor' : off.length + ' results to show your doctor', off.slice(0, 4).join(', ') + (off.length > 4 ? ' and ' + (off.length - 4) + ' more' : '') + (off.length === 1 ? ' is' : ' are') + ' outside the usual range. One result can be off by chance, so your doctor may want to repeat it before deciding anything.', 'Outside the range: ' + off.join(', ') + '.');
    // Weight falling without a reason Lumen knows of.
    if (!x.glp) {
      var W = L.filter(function (e) { return e.type === 'weight' && e.kg > 0; }), w1 = W.filter(function (e) { return e.day > d14; }).map(function (e) { return e.kg; }), w0 = W.filter(function (e) { var q = gap(e.day, T); return q >= 45 && q <= 330; }).map(function (e) { return e.kg; });
      if (w1.length && w0.length >= 2) { var was = median(w0), pc = Math.round((was - median(w1)) / was * 100); if ((was - median(w1)) / was >= 0.05) push('weight', 'visit', 'loss', 'Your weight is down ' + pc + '%', 'That is over the last months. If you meant to lose it, well done, and keep up protein and strength so you lose fat and not muscle. If you weren’t trying, tell your doctor soon: losing 5% without trying should be looked into.', 'Weight down ' + pc + '% over the last months.'); }
    }
    var nights = [], guess = false; for (var i = 0; i < 14; i++) { var rec = (x.days || {})[add(T, -i)]; if (rec && rec.spo2 > 60) { nights.push(rec.spo2); if (rec.spo2Est) guess = true; } }
    var nl = AL.spo2Low(x.altFt, guess), lown = nights.filter(function (v) { return v < nl; }).length;
    if (nights.length >= 7 && lown >= 5 && lown >= nights.length * 0.5) push('night-oxygen', 'visit', 'low', 'Low oxygen on many nights', 'Your ring read under ' + nl + '% on ' + lown + ' of the last ' + nights.length + ' nights' + (x.altFt > 1600 ? ', low even for your altitude' : '') + '. A ring can be off, so ask your doctor whether a sleep test makes sense, most of all if you snore or wake up tired.' + (typeof x.altFt === 'number' ? '' : ' If you live well above sea level, set your altitude in Settings first.'), 'Overnight oxygen under ' + nl + '% on ' + lown + ' of ' + nights.length + ' nights (ring).');
    return out.sort(function (p, q) { return (p.level === 'now' ? 0 : 1) - (q.level === 'now' ? 0 : 1); });
  }
  function days(n) { return n + (n === 1 ? ' day' : ' days'); }
  // acks: { id: { key, day } }. True while a card should stay put away.
  function acked(p, acks, today) {
    var a = (acks || {})[p.id]; if (!a) return false;
    return p.level === 'now' ? a.key === p.key && a.level === 'now' : gap(a.day, today) < REST && (p.id !== 'lasting' && p.id !== 'labs' || a.key === p.key);
  }
  // A sign that hard training should wait for a doctor: logged in the last 14 days.
  function holdHard(x) {
    var from = add(x.today, -14), L = (x.log || []).filter(function (e) { return e && !e.del && e.day > from && e.day <= x.today; });
    if (symptoms(x, L).some(function (q) { return CALL911.test(q.name) || FAINT.test(q.name) || BREATH.test(q.name); })) return 'symptoms';
    var s = newest(L, SYS, HG), d = newest(L, DIA, HG); return s && +s.value >= 180 || d && +d.value >= 110 ? 'pressure' : '';
  }

  /* How training bends on a day. issue(day): what the check-in says is wrong ('illness', 'injury', 'pain', '' or
     'resolved'); entries(day): that day's log.
       ill   illness, a fever or a sick tag: rest.
       rest  the first 3 days of an injury or pain: rest the part, nothing is asked.
       care  after that: easy movement that doesn't hurt, no lifting and no hard minutes. Also the day or two after the
             last entry, because an injury isn't gone on the first day nobody mentions it, and the day after an illness. */
  function bodyState(x, day) {
    var is = function (d) {
      var i = x.issue(d); if (i === 'resolved') return i; if (i === 'illness') return 'ill';
      var L = x.entries(d) || [], ill = L.some(function (e) { var n = x.symptom ? x.symptom(e) : ''; if (n && ILL.test(n)) return true; if (e.del || e.type !== 'metric' || !/^(body )?temperature$|^fever$/i.test(String(e.name).trim())) return false; var u = unit(e.unit), f = u === 'c' ? +e.value * 9 / 5 + 32 : u === 'f' ? +e.value : 0; return f >= 100.4 && f < 115; });
      return ill ? 'ill' : i || '';
    };
    var t = is(day); if (t === 'resolved') return { k: '', why: '' }; if (t === 'ill') return { k: 'ill', why: 'You logged being unwell.' };
    var word = t || '', back = 0;
    if (!t) { for (back = 1; back <= 2; back++) { t = is(add(day, -back)); if (t) break; } if (!t || t === 'resolved') return { k: '', why: '' };
      if (t === 'ill') return back === 1 ? { k: 'care', why: 'You were unwell yesterday, so ease back in.' } : { k: '', why: '' };
      if (t === 'pain' && back > 1) return { k: '', why: '' }; word = t; }
    // How long it has been going on: days back with no more than 2 unlogged in between.
    var first = add(day, -back), miss = 0; for (var i = back + 1; i <= 60 && miss < 3; i++) { var v = is(add(day, -i)); if (v === 'resolved') break; if (v === 'injury' || v === 'pain') { first = add(day, -i); miss = 0; } else miss++; }
    return gap(first, day) < 3 ? { k: 'rest', why: 'You logged ' + (word === 'pain' ? 'pain' : 'an injury') + '. Rest it for now.', on: word } : { k: 'care', on: word, why: 'You logged ' + (word === 'pain' ? 'pain' : 'an injury') + ' lately. Easy movement that doesn’t hurt helps it heal.', weeks: Math.floor(gap(first, day) / 7) };
  }

  /* ---------- visits that are due ---------- */
  // Each dated record with a next date, until a newer record of the same kind replaces it. 30 days ahead, or past.
  function due(log, today, name) {
    var H = (log || []).filter(function (e) { return e && !e.del && e.type === 'exam' && e.day <= today; });
    var same = function (a, b) { return a.kind === b.kind && (['vaccination', 'screening', 'other'].indexOf(a.kind) < 0 || String(a.title || '').toLowerCase().trim() === String(b.title || '').toLowerCase().trim()); };
    return H.filter(function (e) { return /^\d{4}-\d\d-\d\d$/.test(e.next || '') && gap(today, e.next) <= 30 && !H.some(function (o) { return o !== e && same(e, o) && (o.day > e.day || o.day === e.day && o.at > e.at); }); })
      .map(function (e) { return { id: e.id, name: name(e), day: e.next, late: e.next < today }; }).sort(function (a, b) { return a.day < b.day ? -1 : 1; });
  }
  var api = { look: look, pressure: pressure, acked: acked, holdHard: holdHard, bodyState: bodyState, due: due, isSign: isSign, REST: REST };
  if (node) module.exports = api; else root.LumenWatch = api;
})(this);
