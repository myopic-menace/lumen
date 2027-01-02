/* Lumen Longevity roadmap, the pages (docs/LONGEVITY-ROADMAP.md; Everett's pick, Dec 22 2026: One Step, two steps at
   once, with the look-back, the fitness check, blood work and its step on Today). Words and markup only: app.js works
   out the model and handles every tap. Nothing here reads or saves anything.

   m, the model: { score, range: { low, high, drift } at six months or null, plan, r: an average recent week, day: today's
     share (longday.js), push: { say } , done: { mod, vig, str } this week with today, walk: average steps so far,
     nights: { regular: [hits, of], longer: [hits, of] }, week: [{ d, mod, vig, str, night, past, today }], bed: minutes of the
     day, labs: longlabs.read(), look, marks: fitness.marks(), tested: the newest measured VO2 max or null, nextCheck: day,
     age, today, folds, slots, safe, ask, light, parts: html, sample, walkTest: act or '' } */
(function (root) {
  'use strict';
  var node = typeof module !== 'undefined' && module.exports;
  var LD = node ? require('./longday.js') : root.LumenLongDay, LP = node ? require('./longplan.js') : root.LumenPlan;
  var esc, ic;
  function use(h) { esc = h.esc; ic = h.ic; }
  function num(v) { return String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function hm(h) { var m = Math.round(h * 12) * 5; return Math.floor(m / 60) + 'h' + (m % 60 ? ' ' + m % 60 + 'm' : ''); }
  function clock(m) { m = ((Math.round(m / 5) * 5) % 1440 + 1440) % 1440; var H = Math.floor(m / 60); return (H % 12 || 12) + ':' + (m % 60 < 10 ? '0' : '') + m % 60 + (H < 12 ? ' AM' : ' PM'); }
  function when(d, o) { return new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', Object.assign({ timeZone: 'UTC', month: 'long', day: 'numeric' }, o)); }
  function add(d, n) { return new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10); }
  function lc(s) { return s.charAt(0).toLowerCase() + s.slice(1); }
  function list(a) { return a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]; }

  var NAMES = { regular: 'A steadier bedtime', longer: 'A little more sleep', easy: 'Easy cardio', hard: 'Hard minutes', strength: 'Strength', steps: 'More steps' };
  var WHY = { // the longer reasons, for each step's own page
    regular: 'Regular nights go with a longer life even more clearly than long ones, and timing is a third of your sleep points.',
    longer: 'You average under 7 hours 15 minutes. The step is about 15 minutes at a time, so it holds.',
    easy: 'Cardio fitness is the biggest part of your score, and easy minutes are what build it.',
    hard: 'Your easy base is ready. Hard minutes raise fitness faster than easy ones, and each counts twice.',
    strength: 'Strength is its own part of your score, by push-ups. Most of the benefit comes from the first hour a week.',
    steps: 'Walking builds fitness too, a little at a time. An easy walk you log counts for this and for cardio.' };
  var SMALL = { regular: 'Lights down at the usual time, even if sleep comes later.', longer: 'Five minutes earlier than last night.', easy: '10 minutes at any pace.', hard: 'Swap it for an easy session. Lumen does this by itself after a poor night.', strength: 'One set of push-ups and one of squats.', steps: 'One 10-minute walk.' };
  var HOW = {
    regular: 'Counted from your ring. A late night now and then is fine: it looks at the whole week.', longer: 'Counted from your ring. It moves your bedtime, never your wake time.',
    easy: 'You can talk in full sentences. Brisk walking, cycling and rowing all count, straight from your workouts.', hard: 'You can say only a few words. Easy pace between rounds, never two hard days in a row.',
    strength: 'Push, pull and legs. Weights, push-ups at home and heavy work like shoveling or hauling all count. Lighter work counts half.', steps: 'Counted from your phone or ring.' };
  var SRC = { regular: ['Windred, 2024', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC10782501'], longer: ['Windred, 2024', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC10782501'], easy: ['Lee, 2022', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC9378548'], hard: ['Milanović, 2015', 'https://link.springer.com/10.1007/s40279-015-0365-0'], strength: ['Momma, 2022', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC9209691'], steps: ['Paluch, 2022', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC9289978'] };
  var FROM = { regular: 90, longer: 5.5, easy: 0, hard: 0, strength: 0, steps: 2000 };
  var FOOD = { fiber: ['Beans, oats or barley most days', 'About 5 more grams of soluble fiber a day. In trials that lowered LDL by about 6.', 'For your LDL'], walk: ['A 10-minute walk after dinner', 'Log it and it counts toward your easy minutes too.', 'For your blood sugar'] };

  /* ---------- words ---------- */
  // What a step is worth in 3 months: the low end a slow body and 6 weeks in 10, the high end a quick one.
  function worth(s) {
    if (s.gain === null || s.gain === undefined || s.gain < 0.5) return '';
    var lo = Math.max(1, Math.round(s.gain * (s.k === 'easy' || s.k === 'hard' ? 0.5 : 0.6))), hi = Math.max(1, Math.round(s.gain * 1.15));
    return lo === hi ? 'About ' + lo + (lo > 1 ? ' points' : ' point') : lo + ' to ' + hi + ' points';
  }
  function hardSay(m) { var r = LD.rounds(m); return r[1] + ' rounds of ' + r[2] + ' minutes'; }
  function ask(s, m) {
    if (s.paused) return s.why === 'back' ? 'Waits out your first week back' : 'Resting until you feel well';
    var ss = s.len ? [s.n, s.len] : LD.sessions(s.k, s.ask), n = ss[0], len = ss[1];
    return s.k === 'regular' ? 'In bed within ' + Math.round(s.ask) + ' minutes of ' + clock(m.bed) : s.k === 'longer' ? hm(s.ask) + ' asleep, in bed by ' + clock(m.bed) :
      s.k === 'strength' && s.way === 'work' ? Math.round(s.ask) + ' minutes of digging, hauling or carrying' : s.k === 'easy' ? Math.round(s.ask) + ' minutes, ' + (n === 1 ? 'one walk or ride of ' : n + ' walks or rides of ') + (Math.abs(n * len - s.ask) > 1 ? 'about ' : '') + len : s.k === 'strength' ? (n === 1 ? 'One session of ' : n + ' sessions of ') + (Math.abs(n * len - s.ask) > 1 ? 'about ' : '') + len + ' minutes' + (s.way === 'home' ? ' at home' : '') :
      s.k === 'hard' ? (n === 1 ? 'Once' : n === 2 ? 'Twice' : n + ' times') + ': ' + hardSay(s.ask) : num(s.ask) + ' steps a day';
  }
  function sizeName(k, v) { return k === 'regular' ? 'within ' + Math.round(v) + ' minutes' : k === 'longer' ? hm(v) + ' a night' : k === 'steps' ? num(v) + ' a day' : Math.round(v) + ' minutes a week'; }
  // Why this week's size is what it is, in one plain line, from what last week really was.
  var REASON = { small: 'It was a week of small days', sore: 'You were sore', sleep: 'Sleep was short', busy: 'The week got busy', off: 'The ring was off for most of the last one', ill: 'You were unwell for part of it' };
  function did(k, v) { return k === 'regular' ? 'within ' + Math.round(v) + ' minutes' : k === 'longer' ? hm(v) : k === 'steps' ? num(v) + ' steps a day' : Math.round(v) + ' minutes'; }
  function goal(k, v) { return k === 'regular' || k === 'longer' ? did(k, v) : k === 'steps' ? num(v) : String(Math.round(v)); }
  function size(s) {
    var was = s.did !== undefined && s.did !== null ? 'Last week was ' + did(s.k, s.did) + (s.k === 'regular' ? ', with ' + Math.round(s.was) + ' as the goal' : ' of ' + goal(s.k, s.was)) + '. ' : '';
    return { new: 'It starts one notch above your last four weeks (' + sizeName(s.k, s.from) + ').', up: was + 'That is steady, so it grows a little.', fast: was + 'That went well past the goal, so it grows more than usual.', met: was + (s.k === 'hard' ? 'One more week like that and it grows.' : 'It stays, so your average can catch up.'),
      nudge: was + 'Close, and holding up, so it still grows by a small step.', close: was + 'Close counts. It stays the same.', settle: was + 'After three weeks of growing, this one stays put so your body can catch up.',
      slip: was + 'One short week after good ones changes nothing.', spared: was + (REASON[s.why] || 'There was a reason') + ', so the goal stays and nothing is lost.', easier: was + 'It moves closer to what fits your weeks, and grows again from there.',
      floor: was + 'It is already small, so it stays. Any part of it helps.',
      top: was + 'This is the top. More would not add points.', hold: 'Same as last week. Nothing was counted against you.', resume: 'Back to the full size after an easier week.',
      return: 'You had a break, so it starts smaller and steps back up. Nothing you missed is added.', light: 'You chose a lighter week. The full size comes back after it.', same: 'You chose the same size again.', more: 'You chose a bit more, so it grows by a safe step.',
      works: 'Your push-ups are going up with what you already do, so it asks for no more.', turn: 'The number had not moved in 8 weeks, so this is a different way, not more minutes.', flat: 'The number has not moved in 8 weeks, so it asks for no more. Try another way.' }[s.state] || '';
  }
  // How far along this week is, 0 to 1, and in words.
  function part(s, m) {
    var f = LD.FIELD[s.k]; if (f) return Math.min(1, m.done[f] / s.ask);
    if (s.k === 'steps') return m.walk === null ? 0 : Math.min(1, m.walk / s.ask);
    var n = m.nights[s.k]; return n[1] ? n[0] / n[1] : 0;
  }
  function progress(s, m) {
    var f = LD.FIELD[s.k]; if (f) return Math.round(m.done[f]) + ' of ' + Math.round(s.ask) + (s.k === 'hard' ? ' hard minutes' : ' minutes');
    if (s.k === 'steps') return m.walk === null ? 'No steps counted yet' : num(m.walk) + ' a day so far';
    var n = m.nights[s.k]; return n[1] ? n[0] + ' of the last ' + n[1] + ' nights' : 'No nights yet';
  }
  // Today's share in a few words, for the button, the card and Today.
  function session(k, min) { return k === 'easy' ? min + ' easy minutes' : k === 'strength' ? min + ' minutes of strength' : min + ' hard minutes'; }
  function dayLine(m) {
    var d = m.day; if (!d) return '';
    if (d.kind === 'rest') return d.why === 'ill' ? '<b>Rest today.</b> Training waits until you feel well.' : '<b>Rest day.</b> Nothing is asked of you today.';
    if (d.kind === 'free') return d.why === 'pace' ? '<b>Today can be free.</b> You are on pace, with ' + d.togo + (d.togo === 1 ? ' session' : ' sessions') + ' left this week.' : d.why === 'moved' ? '<b>Free today.</b> Nothing counts as missed.' : d.why === 'five' ? '<b>Free today.</b> You have trained five days this week, and the other two are yours.' : d.why === 'gym' ? '<b>Free today.</b> Your gym plan has nothing for today.' : d.why === 'usual' ? '<b>Today can be free.</b> It’s not one of your usual days, and the week still fits.' : d.why === 'hard' ? '<b>Easy day.</b> Yesterday was hard, so the next hard session waits.' : '<b>Easy day.</b> Hard minutes wait until your legs feel better.';
    if (d.kind === 'steps') return '<b>Today: ' + num(d.steps) + ' steps.</b> ' + (d.steps > d.ask ? 'A little more than usual, so the week still averages ' + num(d.ask) + '.' : d.steps < d.ask ? 'A little less than usual. You are ahead this week.' : '');
    if (d.kind === 'done') return d.wanted === 'push' ? '<b>Done for today.</b> Your legs need the rest more than extra work.' : '<b>Done for today.</b>';
    var name = d.k === 'hard' ? hardSay(steps(m, 'hard').ask) : session(d.k, d.min);
    if (d.kind === 'push') return '<b>Push day: ' + (d.second && m.trained ? 'one more, ' : '') + name + '.</b> ' + (d.extra ? 'That is ' + d.extra + ' more than usual. ' : d.add ? 'Add ' + d.add.min + ' easy minutes after. ' : '') + (m.push || '');
    if (d.kind === 'small') return '<b>Today: ' + name + '.</b> ' + (d.why === 'mvd' ? 'A small day still counts.' : /^(away|busy|back|lost|usual)$/.test(d.why) ? esc(d.say) : (d.wanted ? 'You picked Push, but your body says otherwise. ' : '') + esc(d.why));
    return '<b>Today: ' + name + '.</b>' + (d.reach ? ' This week can still come to about ' + d.reach + ' of ' + Math.round(d.ask) + '. Every part of it counts.' : d.spread ? ' A little longer than usual, to make up for a missed day.' : '') + (d.wanted ? ' ' + (d.why === 'week' ? 'Three Push days is plenty for one week.' : 'This week is already full, so today stays its usual size.') : m.legs && d.k === 'strength' ? ' Your legs are sore, so keep it to the upper body.' : '');
  }
  function steps(m, k) { return m.plan.steps.filter(function (s) { return s.k === k; })[0] || { ask: 32 }; }

  /* ---------- pieces ---------- */
  function row(act, id, title, sub, right, bar) {
    var tag = act ? 'button' : 'div';
    return '<' + tag + ' class="lr-row"' + (act ? ' data-act="' + act + '" data-id="' + esc(id) + '"' : '') + '><span class="tx"><b>' + title + '</b><span>' + sub + '</span>' + (bar === undefined ? '' : '<i class="lr-bar"><u style="width:' + (bar * 100).toFixed(1) + '%"></u></i>') + '</span>' + (right || '') + '</' + tag + '>';
  }
  function em(t) { return '<em>' + t + '</em>'; }
  function card(rows) { return '<div class="glass card lr-rows">' + rows + '</div>'; }
  function note(t) { return '<p class="lr-note">' + t + '</p>'; }
  function fold(m, k, title, say, body) {
    var on = !!m.folds[k];
    return '<button class="lr-fold" data-act="mroadfold" data-id="' + k + '" aria-expanded="' + on + '">' + title + '<span>' + (on || !say ? '' : esc(say)) + '</span>' + ic('chev') + '</button>' + (on ? body() : '');
  }

  function course(m) {
    if (m.score === null) return '<p>' + (m.r ? 'Your score is still filling in. These steps are already safe bets.' : 'Your roadmap starts after your first full week, Monday to Sunday.') + '</p>';
    if (!m.range) return '<p>Your last 90 days.</p>';
    var a = m.range.low, b = m.range.high, d = m.range.drift;
    if (b <= m.score + 1 || b <= d + 1) return '<p><strong>Holding is the goal now.</strong> There is little left to gain, and plenty worth keeping.</p>';
    var by = add(m.today, 182), y = by.slice(0, 4) !== m.today.slice(0, 4);
    return '<p>Follow the plan and expect <strong>' + (a === b ? 'about ' + a : a + ' to ' + b) + '</strong> by ' + when(by, y ? { day: undefined, year: 'numeric' } : { day: undefined }) + '. ' + (Math.abs(d - m.score) < 3 ? 'Change nothing and it stays near ' + d : 'Keep on as you are and it ' + (d > m.score ? 'rises' : 'drops') + ' to about ' + d) + '.</p>';
  }
  function mood(m) {
    var o = m.plan.mode, t = o === 'return' ? '<b>Welcome back.</b> The time off does not count against you. ' + (m.plan.back && m.plan.back.n > 1 ? 'Week ' + (m.plan.back.i + 1) + ' of ' + m.plan.back.n + ' back: training' : 'Training') + ' is at about ' + Math.round((m.plan.back ? m.plan.back.f : 0.6) * 100) + '%, and sleep stays as it was.' : o === 'rest' ? '<b>Training is paused</b> while you are unwell or hurt. Nothing counts as missed.' : o === 'light' ? '<b>A lighter week.</b> Training is at about 60%. It does not count as missed.' : '';
    if (!t && m.dip && !m.light) return '<div class="lr-soft"><b>Your body looks tired.</b> HRV fell and resting pulse rose last week. A lighter week may fit better, and it still counts.<button class="linkbtn" data-act="mroadlight" data-id="on">Make this week lighter</button></div>';
    return t ? '<div class="lr-soft">' + t + '</div>' : '';
  }
  // What a week did to a step, for the look-back: how close it came, then what the next plan does about it.
  var NEXT = { up: 'grows a little', fast: 'grows more than usual', nudge: 'grows by a small step', close: 'stays the same', met: 'stays the same', settle: 'stays put for a week', slip: 'stays the same', spared: 'stays the same', easier: 'moves closer to what fits', floor: 'stays the same', top: 'is at the top', hold: 'stays the same', 'return': 'restarts smaller', light: 'is lighter for a week', same: 'stays the same, as you chose', more: 'grows a bit more, as you chose', works: 'stays the same', turn: 'changes to another way', flat: 'stays the same' };
  function look(m, bare) {
    var L = m.look; if (!L) return '';
    var got = function (g) { return L.steps.filter(function (s) { return s.got === g; }).length; }, all = got('all'), near = got('close'), n = L.steps.length, off = L.sick || L.away, nw = L.added.map(function (k) { return lc(NAMES[k]); });
    var sum = L.steps.reduce(function (t, s) { return t + (s.c || 0); }, 0);
    var head = off ? (L.sick ? 'You were unwell' : 'You were away') + ', so nothing counts as missed.' : all === n ? (n === 1 ? 'Your step was met.' : 'Every step was met.') : all + near === n ? 'Close on everything, and close counts.' : all + near ? all + near + ' of ' + n + ' steps met or close.' : L.part ? 'A first part week, so nothing counts as missed.' : sum >= 0.7 * n ? 'Most of the way there, and it all counts.' : L.off ? 'The ring was off most of the week, so some of it may be missing.' : L.active ? 'You moved plenty. This is what was left.' : 'A hard week to fit things in. The plan moves with you.';
    return '<div class="glass card lr-look">' + (bare ? '' : '<span class="kicker">' + (m.sunday ? 'Sunday look-back' : 'Last week') + '</span>') + '<p>' + head + (L.change ? ' Your score went ' + (L.change > 0 ? 'up ' : 'down ') + Math.abs(L.change) + '.' : '') + '</p><ul>' + L.steps.map(function (s) {
      var c = s.c === null ? 0 : Math.max(0, Math.min(1, s.c)), nx = s.next ? NEXT[s.next.state] : 'makes room for something else';
      return '<li><b>' + NAMES[s.k] + '</b><span>' + (s.did === null || s.did === undefined ? 'No readings' : cap(did(s.k, s.did)) + (s.k === 'regular' ? ', goal ' + Math.round(s.ask) : ' of ' + goal(s.k, s.ask))) + '</span><i class="lr-bar"><u style="width:' + (c * 100).toFixed(1) + '%"></u></i><small>' + (nx ? (m.sunday ? 'From tomorrow it ' : 'This week it ') + nx + (s.next && REASON[s.next.why] ? ', because ' + lc(REASON[s.next.why]).replace('it was a week of small days', 'you had several small days') : '') + '.' : '') + '</small></li>';
    }).join('') + '</ul>' + (nw.length ? '<p>' + (m.sunday ? 'New from tomorrow: ' : 'New this week: ') + list(nw) + '.</p>' : '') + '</div>';
  }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function goalOf(m, s) { return (m.goals || []).filter(function (g) { return g.step === s.k; })[0] || null; }
  // Two or three ways to the same result, one tap to change.
  // What only has to be answered once, and what fills up by itself while the score waits for it. Checks come first on the roadmap (roadone.js ahead()).
  function once(m) {
    var L = m.plan.once.filter(function (o) { return o.k === 'nights' || o.k === 'weeks' ? m.score === null : o.k === 'safe' || o.k === 'about' && !m.sample; }); if (!L.length) return '';
    return '<h2 class="lr-sec">Do once</h2>' + card(L.map(function (o) {
      var x = { about: ['mroadabout', 'Add your age and sex', 'Fitness and strength are judged against people like you.', '1 minute'], nights: ['', 'Wear the ring at night', m.haveNights + ' of 28 nights so far. Your score starts then.', 'By itself'], weeks: ['', 'Keep logging workouts', o.have + ' of 6 weeks of movement so far.', 'By itself'],
        safe: ['mroadset', 'Two questions before hard training', 'About your heart and any symptoms. Yes to either means a doctor first.', '1 minute'] }[o.k];
      return row(x[0], '', x[1], x[2], em(x[3]));
    }).join(''));
  }
  function bloodSay(m) { var l = m.labs.rows.filter(function (r, i, a) { return !/^Diastolic/.test(r.name) || !a.some(function (x) { return /^Systolic/.test(x.name) && (x.state === r.state || /doctor|watch/.test(x.state)); }); }), d = l.filter(function (r) { return r.state === 'doctor'; }).length, w = l.filter(function (r) { return r.state === 'watch'; }).length; return d ? d + ' for your doctor' : w ? w + ' to work on' : l.length ? 'All where you want' : 'Add results'; }
  function labSay(r, m) {
    var mine = m.plan.steps.filter(function (s) { return r.helps.indexOf(s.k) >= 0; }).map(function (s) { return lc(NAMES[s.k]); }), w = r.was;
    var mv = { better: 'A real drop from ' + w + '. ', worse: 'A real rise from ' + w + '. ', up: 'Up from ' + w + '. ', down: 'Down from ' + w + '. ', same: r.was === r.value ? 'Same as last time. ' : 'Was ' + w + ', too close to call. ' }[r.moved] || '';
    return mv + (r.few ? 'High on ' + (r.few === 1 ? 'one day' : r.few + ' days') + ' of readings. Lumen judges it from three. ' : r.state === 'doctor' ? (r.high ? 'Low for your altitude' : r.ranged ? 'Outside the lab’s range' : 'Outside the usual range') + ', so show your doctor. They decide when to test again. ' : r.state === 'old' ? 'Over a year old, so it no longer steers the plan. ' : r.state === 'repeat' ? 'High for now, often from a cold. Test again once you are well, and show your doctor. ' : r.state === 'watch' ? (mine.length ? 'Your ' + list(mine) + (mine.length > 1 ? ' steps help' : ' step helps') + ' this. ' : r.helps.length ? 'Your next steps lean toward this. ' : 'A little high. Worth asking about at your next visit. ') : r.name === 'Hemoglobin' && !r.ranged ? 'Add the lab’s range to compare it. ' : 'Where you want it. ') + (r.again && r.state !== 'doctor' ? 'Test again around ' + when(add(m.today, r.again * 7), r.again > 26 ? { day: undefined, year: 'numeric' } : { day: undefined }) + '.' : '');
  }
  function blood(m) {
    var l = m.labs.rows, f = m.labs.food && FOOD[m.labs.food.k], sk = m.labs.skipped || [], off = sk.length ? note('Not compared: ' + esc(sk.map(function (x) { return x.name + ' ' + x.entered.trim() + ' (' + when(x.day, { month: 'short' }) + ')'; }).join(', ')) + '. Results in another unit, or written as a limit, are kept as entered.') : '';
    if (!l.length) return card(row('measure-open', '', 'Add your results', 'The plan works without them. With them, it leans toward what they show.', ic('chev')) + off);
    return card(l.map(function (r) { return row('', '', esc(r.name), esc(labSay(r, m)), em(r.value + '<br>' + esc(r.unit))); }).join('') +
      (f ? row('', '', f[0], f[2] + '. ' + f[1]) : '') + row('measure-open', '', 'Add new results', 'The plan is worked out again as soon as they are in.', ic('chev')) + off + note('Cholesterol and blood sugar count in your score. The other results don’t. Targets and medicines are your doctor’s call.'));
  }
  function markSay(x, v) { return x.unit === 'sec' ? (v >= 60 ? Math.floor(v / 60) + ':' + (v % 60 < 10 ? '0' : '') + Math.round(v % 60) : Math.round(v) + ' s') : num(v) + (x.unit === 'lb' ? ' lb' : ''); }
  function check(m) {
    return card('<div class="lr-mark"><b>Fitness test</b><span>' + (m.tested ? when(m.tested.day, { month: 'short' }) : '') + '</span><b>' + (m.tested ? m.tested.v.toFixed(1) : 'Not yet') + '</b></div>' + m.marks.filter(function (x) { return x.last; }).map(function (x) {
      return '<div class="lr-mark"><b>' + x.name + '</b><span>' + (!x.last ? '' : x.last.from ? 'From ' + esc(x.last.from) : x.n > 1 ? 'First ' + markSay(x, x.first.v) : 'First try') + '</span><b>' + (x.last ? (x.last.from ? 'about ' : '') + markSay(x, x.last.v) : 'Not yet') + '</b></div>';
    }).join('') + '<div class="lr-act"><button class="btn ghost" data-act="mroadfit">Add results</button></div>' + note('The fitness test and push-ups count in your score.'));
  }
  function later(m) {
    var P = m.plan, L = P.later.map(function (s) {
      var sub = s.locked ? (s.gate.lab ? (s.gate.why === 'symptoms' ? 'Waits until a doctor has checked the symptom you logged' : s.gate.why === 'slide' ? 'Waits while your heart rate asleep is up' : s.gate.why === 'pressure' ? 'Waits until your blood pressure is lower' : 'Waits until your doctor has seen your hemoglobin') : s.gate.weeks >= 4 ? 'Opens after two safety questions' : 'Opens after 4 weeks of 120 easy minutes. ' + s.gate.weeks + ' so far') : 'Next size: ' + sizeName(s.k, s.to), w = worth(s);
      return row('', '', NAMES[s.k], sub, w ? em(w.replace(' point', '<br>point')) : '');
    });
    P.keep.filter(function (k) { return k.full; }).forEach(function (k) { L.push(row('', '', NAMES[k.k], k.enough ? 'Your strength holds without more. Keep what you do' : 'Already where it should be. Just keep it', ic('check'))); });
    return L.length ? card(L.join('')) : card(note('Nothing is waiting. When a step is done, the next one shows here.'));
  }

  // What only has to be answered once and takes a minute, for a line on the first page.
  function quick(m) {
    var o = m.plan.once.filter(function (x) { return x.k === 'about' && !m.sample || x.k === 'safe'; })[0]; if (!o) return null;
    return o.k === 'about' ? { title: 'Add your age and sex', time: '1 minute', act: 'mroadabout', id: '' } : { title: 'Two safety questions', time: '1 minute', act: 'mroadset', id: '' };
  }
  // What was taken on past sleep and exercise, for the four weeks until it is asked about again.
  var TOOK = { press: ['Wall sits', '3 days a week, 4 rounds of up to 2 minutes'], waist: ['Vegetables on half your dinner plate', '4 nights a week'], drink: ['Fewer drinks', 'Lumen looks again after 4 weeks'], smoke: ['Stopping smoking', 'It is in your appointment notes'], slide: ['Ask about your heart rate asleep', 'It is in your appointment notes'] };
  function took(m) { return Object.keys(m.taken || {}).filter(function (k) { return TOOK[k] && Date.parse(m.today) - Date.parse(m.taken[k]) < 28 * 864e5; }).map(function (k) { return row('', '', TOOK[k][0], TOOK[k][1], ''); }); }
  // Everything behind More on the roadmap (the first page is roadone.js): where it goes, the week, other steps, the rest.
  function more(m) {
    var s = m.plan.steps, t = took(m);
    return '<div class="lr-top"><b class="sk-num">' + (m.score === null ? '–' : m.score) + '</b>' + course(m) + '</div>' + mood(m) +
      (s.length || t.length ? '<h2 class="lr-sec">This week</h2>' + card(s.map(function (x) { var g = goalOf(m, x); return row('mroadstep', x.k, g ? esc(g.words) : NAMES[x.k], (g ? NAMES[x.k] + ', ' + lc(progress(x, m)) : progress(x, m)), ic('chev'), x.paused ? undefined : part(x, m)); }).concat(t).join('')) : '') +
      once(m) + '<div class="lr-folds">' + (m.look ? fold(m, 'look', m.sunday ? 'Sunday look-back' : 'Last week', '', function () { return look(m, true); }) : '') +
      (m.tryout ? fold(m, 'try', 'Experiment', { offer: 'An idea to try', back: 'A result', wait: 'Finding out', run: 'Day ' + (m.tryout.r || {}).day, end: 'A result' }[m.tryout.kind] || 'A result', function () { return tryCard(m.tryout); }) : '') +
      fold(m, 'fit', 'Fitness check', m.nextCheck ? (m.nextCheck <= m.today ? 'Due now' : 'Next ' + when(m.nextCheck, { month: 'short' })) : '', function () { return check(m); }) + fold(m, 'blood', m.labs.rows.length && m.labs.rows.every(function (r) { return / BP$/.test(r.name); }) ? 'Blood pressure' : 'Blood work', bloodSay(m), function () { return blood(m); }) +
      fold(m, 'later', 'What comes next', '', function () { return later(m); }) + fold(m, 'parts', 'Your score, part by part', '', function () { return '<div class="glass card">' + m.parts + '</div>'; }) + '</div>';
  }

  /* ---------- experiments: one card on the roadmap itself, one idea at a time (Everett's pick) ---------- */
  function dots(L, lo, hi, avg, cls) {
    var at = function (v) { return Math.round((4 + (v - lo) / (hi - lo || 1) * 92) / 4) * 4; }, n = {}, top = 0; L.forEach(function (v) { top = Math.max(top, n[at(v)] = (n[at(v)] || 0) + 1); }); n = {};
    var up = Math.min(9, 44 / Math.max(1, top - 1)); // a tall pile closes up instead of leaving its row
    return '<div class="' + cls + '">' + L.map(function (v) { var x = at(v); n[x] = (n[x] || 0) + 1; return '<i style="left:' + x + '%;bottom:' + (3 + (n[x] - 1) * up).toFixed(1) + 'px"></i>'; }).join('') + '<u style="left:' + (4 + (avg - lo) / (hi - lo || 1) * 92).toFixed(1) + '%"></u></div>';
  }
  var SAID = { helps: 'It looks like this helps you', worse: 'Your numbers were worse with it', no: 'No difference worth chasing', unclear: 'Too close to call', few: 'Too few nights to tell' };
  function outcome(r, o, names) {
    if (r.verdict === 'few') return '<p>Some nights had no reading, or no answer. You can try it again later.</p>';
    var f = function (v) { return Math.round(v * 10) / 10; }, all = r.on.concat(r.off), lo = Math.floor(Math.min.apply(null, all)), hi = Math.ceil(Math.max.apply(null, all)), sure = r.verdict === 'helps' || r.verdict === 'worse';
    return '<p class="eve-when">' + cap(o.name) + ': about ' + f(Math.abs(r.diff)) + ' ' + o.unit + ' ' + (r.diff < 0 ? (o.unit === 'min' ? 'less' : 'lower') : o.unit === 'min' ? 'more' : 'higher') + (sure ? '' : ', which could be chance') + '</p>' +
      '<div class="try-two"><div><b>' + f(r.a) + '</b><span>' + names[0] + ', ' + o.unit + '</span></div><div><b>' + f(r.b) + '</b><span>' + names[1] + ', ' + o.unit + '</span></div></div>' +
      '<div class="try-dots" aria-hidden="true"><p>' + names[0] + '</p>' + dots(r.on, lo, hi, r.a, 'a') + '<p>' + names[1] + '</p>' + dots(r.off, lo, hi, r.b, '') + '<div class="lr-pr"><span>' + lo + ' ' + o.unit + '</span><span>' + hi + ' ' + o.unit + '</span></div></div>' +
      '<p class="try-small">' + r.on.length + ' nights against ' + r.off.length + '. Other things may have changed too, so this is a good hint, not proof.</p>';
  }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  /* t.kind: offer | back (days that already happened) | wait (collecting them) | run | end. t.x: the idea, t.o: its reading. */
  function tryCard(t) {
    var x = t.x, tag = '<span class="try-tag' + (x.basis === 'guess' ? ' g' : '') + '">' + (x.basis === 'guess' ? 'Reasonable guess' : 'Studied') + '</span>', b = function (c, act, id, s) { return '<button class="btn' + c + '" data-act="mroadtry' + act + '" data-id="' + id + '">' + s + '</button>'; };
    var src = x.src ? ' <a href="' + x.src[1] + '" target="_blank" rel="noopener">' + x.src[0] + '</a>' : '', more = t.many ? b(' ghost', 'skip', '', 'Show another') : '', h = '<div class="glass card lr-big try"><span class="kicker">';
    if (t.kind === 'offer') return h + 'Try an experiment</span><div>' + tag + '</div><h2>' + x.name + '</h2><p class="eve-when">' + esc(t.act) + '</p><p>' + x.why + src + '</p>' + (x.care ? '<p>' + x.care + '</p>' : '') +
      '<p>Lumen compares your ' + t.o.name + ' with the nights before you start. It takes about 3 weeks.</p>' + b('', 'start', t.id, 'Start this one') + more + '</div>';
    if (t.kind === 'back') return h + 'From days you already had</span><h2>' + (t.r.verdict === 'helps' ? 'Finishing early looks good for you' : SAID[t.r.verdict].replace('with it', 'after early meals')) + '</h2>' + outcome(t.r, t.o, ['Last meal before ' + t.cut, 'Last meal later']) + more + '</div>';
    if (t.kind === 'wait') return h + 'Your last meal</span><h2>Does eating earlier calm your heart at night?</h2><p>Lumen is finding out from days you already log, so there is nothing to change.</p><i class="lr-bar"><u style="width:' + Math.round(Math.min(1, t.n / t.of) * 100) + '%"></u></i><p class="try-small">' +
      (t.n < t.of ? t.n + ' of ' + t.of + ' days so far. A day counts once you tap “That’s all” for food in the evening review.' : 'Your last meals are at nearly the same time every day, so there is nothing to compare yet.') + '</p>' + more + '</div>';
    if (t.kind === 'run') return h + 'Your experiment · day ' + t.r.day + '</span><h2>' + esc(t.act) + '</h2><p>' + (t.id === 'meal' ? 'Lumen checks this from your food log. Tap “That’s all” in the evening review so the day counts.' : x.auto ? 'Lumen checks this from your breathing sessions, so there is nothing extra to log.' : x.ask) + '</p>' +
      (x.auto ? '' : yesNo(t)) + '<i class="lr-bar"><u style="width:' + Math.round(t.r.nights / t.r.need * 100) + '%"></u></i><p class="try-small">' + t.r.nights + ' of ' + t.r.need + ' nights. A missed night only adds a night. Results wait until the end, because early ones are often luck.</p>' + b(' ghost', 'stop', '', 'Stop this experiment') + '</div>';
    return h + x.name + '</span><h2>' + SAID[t.r.verdict] + '</h2>' + outcome(t.r, t.o, ['With it', 'Before']) + (t.r.verdict === 'helps' ? b('', 'keep', t.id, t.keep) : '') + b(' ghost', 'next', '', 'Show the next idea') + '</div>';
  }
  function yesNo(t) { return '<div class="chips try-yn">' + [['y', 'Yes', 1], ['n', 'No', 0]].map(function (c) { return '<button class="chip' + (t.last === c[2] ? ' on' : '') + '" aria-pressed="' + (t.last === c[2]) + '" data-act="mroadtrydid" data-id="' + c[0] + '">' + c[1] + '</button>'; }).join('') + '</div>'; }

  /* ---------- a step's own page ---------- */
  function strip(s, m) {
    var f = LD.FIELD[s.k], len = f ? s.len || LD.sessions(s.k, s.ask)[1] : 0, left = f ? Math.ceil(Math.max(0, s.ask - m.done[f]) / len - 0.2) : 0;
    var open = m.week.filter(function (d) { return !d.past && !(f && d[f] >= 5); }), pick = {};
    if (f && !s.paused && left > 0 && open.length) { left = Math.min(left, open.length); for (var i = 0; i < left; i++) pick[open[Math.min(open.length - 1, Math.floor((i + (left < open.length ? 0.5 : 0)) * open.length / left))].d] = 1; }
    return '<div class="lr-days">' + m.week.map(function (d) {
      var v = f ? (d[f] >= 1 ? Math.round(d[f]) + '<small>min</small>' : pick[d.d] ? (d.today && m.day && m.day.k === s.k && m.day.min || len) + '<small>min</small>' : '') : s.k === 'steps' ? (d.steps ? (d.steps >= 1000 ? Math.round(d.steps / 100) / 10 + 'k' : d.steps) : '') : d.night && d.night[s.k] !== undefined ? d.night[s.k] ? ic('check') : '·' : '';
      var ok = f ? d[f] >= 1 : s.k === 'steps' ? d.steps >= s.ask * 0.97 : d.night && d.night[s.k];
      return '<span class="' + (ok ? 'f' : pick[d.d] ? 'p' : '') + (d.today ? ' t' : '') + '">' + 'SMTWTFS'.charAt(new Date(d.d + 'T12:00:00Z').getUTCDay()) + '<i>' + v + '</i></span>';
    }).join('') + '</div>' + (f ? '<p class="lr-hint">Any days work.</p>' : s.area === 'sleep' ? '<p class="lr-hint">Each night counts on the day you wake up.</p>' : '');
  }
  // The same lines as a quiet list in app.js: one that opens in place, and one that does something.
  function qf(id, name, body) { return '<details class="qf" data-fold="step:' + id + '"><summary><b>' + name + '</b>' + ic('down') + '</summary><div class="qb">' + body + '</div></details>'; }
  function qr(act, id, name, val) { return '<button class="qr" data-act="' + act + '" data-id="' + esc(id) + '"><b>' + esc(name) + '</b>' + (val ? '<i>' + esc(val) + '</i>' : '') + ic('chev') + '</button>'; }
  // The ask in two: the goal, and how it can be done.
  function askParts(s, m) {
    var t = ask(s, m), f = LD.FIELD[s.k]; if (s.paused) return [t, ''];
    var i = s.k === 'hard' ? t.indexOf(': ') : s.k === 'easy' || s.k === 'longer' ? t.indexOf(', ') : s.k === 'strength' && s.way !== 'work' ? t.indexOf(' of ') : -1;
    if (i < 0) return [t, f ? 'Any days' : ''];
    var b = t.slice(i + (s.k === 'strength' ? 4 : 2)); if (s.k === 'easy') b = b.replace(/ of (?:about )?[\d.]+$/, '');
    return [t.slice(0, i), cap(b) + (f ? ', any days' : '')];
  }
  /* The goal, the week and Start. Everything else is a line (Everett's pick, Jan 2 2027): another way to get there, why this
     one, a rough day, and under More how it is done, where it goes and when it changes. */
  function stepPage(k, m) {
    var s = m.plan.steps.filter(function (x) { return x.k === k; })[0]; if (!s) return null;
    var end = LP.top(k, { age: m.age }), at = Math.max(0.03, Math.min(1, (s.goal - FROM[k]) / (end - FROM[k]))), mon = LP.goalIn(s, { age: m.age }, 4), done = s.goal === end;
    var w = worth(s), src = SRC[k], sleep = s.area === 'sleep';
    var g = goalOf(m, s), a = askParts(s, m), other = g && g.ways.length > 1 ? g.ways.filter(function (w) { return !w.on; }) : [];
    return '<div class="glass card lr-big"><span class="kicker">This week</span><h2>' + a[0] + '</h2>' + (a[1] ? '<p>' + a[1] + '</p>' : '') + strip(s, m).replace(/<p class="lr-hint">.*?<\/p>$/, '') + (sleep && m.eve && !s.paused ? '<p class="lr-day">Phone away by <b>' + clock(m.eve.away) + '</b>, lights out at <b>' + clock(m.eve.bed) + '</b></p>' : '') +
      (m.sample ? '' : sleep ? '<button class="btn" data-act="mopen" data-id="tonight">See tonight’s plan</button>' : '') +
      (LD.FIELD[k] && !s.paused && !m.sample ? '<button class="btn" data-act="mroadgo" data-id="' + k + '">Start a session</button>' : '') + '</div><div class="glass card ql">' +
      other.map(function (w) { var n = w.name.split(':')[0].replace(/^(?:More|A little more|A) /, ''); return qr('mroadway', g.area + ':' + w.k, cap(n) + ' instead'); }).join('') +
      qf('why', 'Why this one', note(WHY[k] + (w ? ' Kept up for 3 months, it should add ' + lc(w) + '.' : '') + (g ? ' The goal: ' + esc(g.words) + '.' : '') + (s.lab ? ' Your ' + (s.lab === true ? 'blood work' : s.lab) + (/ and /.test(s.lab) ? ' lean' : ' leans') + ' this way too.' : '') + ' <a href="' + src[1] + '" target="_blank" rel="noopener">' + src[0] + '</a>')) +
      qf('rough', 'On a rough day', note(SMALL[k] + ' It still counts.') + (!LD.FIELD[k] ? '' : note(k === 'hard' ? 'On a Push day, do the hard session at the size you have earned.' : 'On a Push day, the session grows by up to half.'))) +
      qf('more', 'More', note(HOW[k]) + note(ask(s, m) + '. ' + size(s) + (sleep ? ' Each night counts on the day you wake up.' : '')) +
        '<i class="lr-bar"><u style="width:' + (at * 100).toFixed(1) + '%"></u></i><div class="lr-pr"><span>Now ' + goal(k, s.goal) + (LD.FIELD[k] ? ' minutes' : '') + '</span><span>Top: ' + sizeName(k, end) + '</span></div>' + (done ? '' : '<p class="lr-p">If most weeks go well, about <b>' + sizeName(k, mon) + '</b> by ' + when(add(m.today, 28)) + '.</p>') +
        note('It changes every week, by how close you came. Steady weeks grow it a little, and weeks far off move it nearer to what you really do. Illness and travel never count as missed.')) + '</div>';
  }

  /* ---------- steps at once, a lighter week and the safety questions ---------- */
  function setPage(m) {
    var chips = function (act, L, cur) { return '<div class="chips">' + L.map(function (x) { return '<button class="chip' + (cur === x[0] ? ' on' : '') + '" data-act="' + act + '" data-id="' + x[0] + '" aria-pressed="' + (cur === x[0]) + '">' + x[1] + '</button>'; }).join('') + '</div>'; };
    var A = m.ask || {};
    return '<div class="glass card"><h2 class="lr-h">Steps at once</h2><p class="lr-p">Two is a good pace for most people. The one that helps most always comes first.</p>' + chips('mroadslots', [['1', 'One'], ['2', 'Two'], ['3', 'Three']], String(m.slots)) + '</div>' +
      '<div class="glass card"><h2 class="lr-h">A lighter week</h2><p class="lr-p">Training drops to about 60% until Monday. It does not count as missed.</p>' + chips('mroadlight', [['on', 'Lighter'], ['off', 'Normal']], m.light ? 'on' : 'off') + '</div>' +
      '<div class="glass card"><h2 class="lr-h">Before hard training</h2><p class="lr-p">Do you have a heart condition, or has a doctor told you to limit exercise, for example in pregnancy?</p>' + chips('mroadheart', [['n', 'No'], ['y', 'Yes']], A.heart || '') +
      '<p class="lr-p lr-gap">Do you get chest pain, faintness or unusual breathlessness when you move?</p>' + chips('mroadsigns', [['n', 'No'], ['y', 'Yes']], A.signs || '') +
      (m.safe === false ? '<p class="lr-p lr-gap"><b>See a doctor before hard training.</b> Hard minutes and running tests stay off your roadmap until then. ' + (A.signs === 'y' ? 'If you have chest pain or feel faint now, get medical help right away. ' : '') + 'Change the answer once they clear you.</p>' : m.safe ? '<p class="lr-p lr-gap">Thanks. Hard minutes open after four weeks of 120 easy ones.</p>' : '') + '</div>';
  }

  /* ---------- the fitness check form ---------- */
  // f: { day, test: '' | run15 | run2 | shuttle | lab }, h: form helpers { fld, inp, sel }
  function fitPage(m, f, h) {
    var kg = m.units !== 'us', no = m.safe === false;
    // Push-ups alone, when that is the one check asked for.
    if (f.only === 'push') return '<div class="glass card"><p class="lr-p">' + (m.sex === 'f' ? 'From the knees, hands under your shoulders.' : 'On your toes, hands under your shoulders.') + ' Lower until your elbows bend to a right angle, then push all the way up. Count until you have to rest or your back sags.</p><p class="lr-p">Warm up with a few first. Stop if anything hurts.</p>' + h.fld('Date', h.inp('rf-day', f.day, ' type="date" max="' + m.today + '"')) + h.fld('Push-ups in a row', h.inp('rf-push', '', ' type="number" inputmode="numeric" min="0"')) + '<button class="btn" data-act="mroadfitsave">Save</button></div>';
    var tests = [['', 'No fitness test this time']].concat(no ? [] : [['run15', '1.5 mile run'], ['run2', '2 mile run'], ['shuttle', '20 m shuttle run']]).concat([['lab', 'VO2 max from a lab or official test']]);
    var one = f.test === 'run15' || f.test === 'run2' ? h.fld('Your time, minutes and seconds', h.inp('rf-time', '', ' placeholder="12:45" inputmode="text"')) : f.test === 'shuttle' ? h.fld('Shuttles finished in total', h.inp('rf-shut', '', ' type="number" inputmode="numeric" placeholder=" "')) : f.test === 'lab' ? h.fld('VO2 max, mL/kg/min', h.inp('rf-vo2', '', ' type="number" step="0.1" inputmode="decimal" placeholder=" "')) : '';
    // One line a test; each opens its own field. Save shows once something is filled in (app.css .fitq).
    var line = function (id, name, val, body, open) { return '<details class="qf" data-fold="fit:' + id + '"' + (open ? ' open' : '') + '><summary><b>' + name + '</b><i>' + val + '</i>' + ic('down') + '</summary><div class="qb">' + body + '</div></details>'; };
    return '<div class="fitq"><div class="glass card ql">' + line('push', 'Push-ups in a row', 'Add', h.fld('How many', h.inp('rf-push', '', ' type="number" inputmode="numeric" placeholder=" "'))) + line('plank', 'Plank', 'Add', h.fld('Minutes and seconds', h.inp('rf-plank', '', ' placeholder="1:15" inputmode="text"'))) +
      line('gym', 'Gym machines', 'Add', '<div class="lr-form">' + [['leg', 'Leg press'], ['chest', 'Chest press'], ['lat', 'Lat pulldown'], ['row', 'Seated row']].map(function (x) { return '<div class="rf-lift">' + h.fld(x[1] + ', ' + (kg ? 'kg' : 'lb'), h.inp('rf-' + x[0], '', ' type="number" step="any" inputmode="decimal" placeholder=" "')) + h.fld('Reps', h.inp('rf-' + x[0] + '-r', '', ' type="number" inputmode="numeric" placeholder="8"')) + '</div>'; }).join('') + '</div><p>Your best set with good form, up to 20 reps. Lat pulldown or seated row, either one is enough.</p>') +
      line('run', no ? 'Lab test' : 'Run or lab test', 'Add', h.fld('Test', h.sel('rf-test', tests, f.test)) + one + (f.test === 'run15' || f.test === 'run2' || f.test === 'shuttle' ? '<p>Use the raw result, before any altitude correction. Lumen allows for your altitude itself.</p>' : '') + (no ? '<p>Running tests wait until a doctor has cleared you.</p>' : ''), !!f.test) +
      (m.walkTest ? '<button class="qr" data-act="' + esc(m.walkTest) + '"><b>Walk test</b><i>Start</i>' + ic('chev') + '</button>' : '') + '</div>' +
      '<div class="glass card ql">' + line('day', 'Date', f.day === m.today ? 'Today' : esc(f.day), h.fld('Date', h.inp('rf-day', f.day, ' type="date" max="' + m.today + '"')), f.day !== m.today) + '</div>' +
      '<p class="small muted fitsafe">Stop if anything hurts.</p><button class="btn" data-act="mroadfitsave">Save results</button></div>';
  }
  var api = { use: use, more: more, quick: quick, part: part, progress: progress, look: look, yesNo: yesNo, stepPage: stepPage, setPage: setPage, fitPage: fitPage, NAMES: NAMES, SMALL: SMALL, FOOD: FOOD, ask: ask, worth: worth, dayLine: dayLine, session: session, hardSay: hardSay, sizeName: sizeName };
  if (node) module.exports = api; else root.LumenLongView = api;
})(this);
