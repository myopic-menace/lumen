/* Lumen's roadmap page, one thing at a time (Everett's pick, Jan 1 2027: look A, "One thing", docs/LONGEVITY-ROADMAP.md).
   One screen: today's step and why, the goal it serves, the week as seven dots, and one line each for whatever else is
   under way. Everything that used to fill the page is behind More (longview.js more()). Words and markup only: app.js
   works out the model (longview.js says what is in it) and answers every tap.

   Read besides that model, each only when it is there:
     m.now   { k, step, why, act, id, btn, alts: [{ k, name }], mode } what leads today, already decided and worded
     m.front { kind, k, step, why, act, id, btn, alts: [{ act, id, btn }] } a slide, a check or something past exercise (longpick.js)
     m.goals [{ area, words, name, m, from, to, now, less, state, ways, step: k }] results to reach, the biggest first (longgoal.js)
     m.dots  seven of 'done' | 'plan' | 'spare' | '', Monday first    m.spare { left, of }
     m.sizeOn, m.size  ask for next week's size; 'less' | 'same' | 'more' once chosen
     m.gym   { name, sub, act, lift } today's gym session, when the gym plan is on    m.late: it is evening
     m.unwell why today is for resting, in the words Today uses */
(function (root) {
  'use strict';
  var node = typeof module !== 'undefined' && module.exports;
  var LV = node ? require('./longview.js') : root.LumenLongView, LD = node ? require('./longday.js') : root.LumenLongDay;
  var esc, ic, DAY = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  function use(h) { esc = h.esc; ic = h.ic; }
  function clock(m) { m = ((Math.round(m / 5) * 5) % 1440 + 1440) % 1440; var H = Math.floor(m / 60); return (H % 12 || 12) + ':' + (m % 60 < 10 ? '0' : '') + m % 60 + (H < 12 ? ' AM' : ' PM'); }
  function num(v) { return String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  var WHY = { regular: 'Regular nights matter even more than long ones.', longer: 'You’re short on sleep, and it helps everything else.', easy: 'Easy minutes build your fitness.', hard: 'Your base is ready, and this lifts fitness faster.', strength: 'The first hour a week does most of the good.', steps: 'Small walks add up.' };
  var LESS = 'Nothing counts as missed.';

  /* ---------- the week, Monday first ---------- */
  // Done: ten minutes of anything that trains. Planned: the sessions still to go, on the days left, today first when it has one.
  function dots(m) {
    if (m.dots) return m.dots;
    var left = 0, out = m.week.map(function (d) { return d.mod + d.vig + d.str >= 10 ? 'done' : ''; }), rest = m.day && m.day.kind === 'rest';
    if (rest) return out;
    m.plan.steps.forEach(function (s) { var f = LD.FIELD[s.k]; if (!f || s.paused) return; left += Math.max(0, Math.ceil((s.ask - m.done[f]) / LD.sessions(s.k, s.ask)[1] - 0.2)); });
    var open = [], now = -1; m.week.forEach(function (d, i) { if (d.today) now = i; else if (!d.past && !out[i]) open.push(i); });
    if (now >= 0 && !out[now] && m.day && m.day.min) { out[now] = 'plan'; left--; }
    left = Math.min(left, open.length);
    for (var i = 0; i < left; i++) out[open[Math.floor((i + 0.5) * open.length / left)]] = 'plan';
    return out;
  }
  function today(m) { for (var i = 0; i < 7; i++) if (m.week[i] && m.week[i].today) return i; return 0; }
  function count(D, v) { return D.filter(function (x) { return x === v; }).length; }
  function say(D, m) {
    var n = count(D, 'done'), p = count(D, 'plan'), s = count(D, 'spare');
    return n + (n === 1 ? ' day' : ' days') + ' done, ' + p + ' to go this week' + (s ? ', ' + s + ' spare' + (s === 1 ? ' day' : ' days') + ' used' : m.spare ? ', ' + m.spare.left + ' spare' : '');
  }
  function row(m) {
    var D = dots(m), t = today(m);
    return '<span class="ro-dots" aria-hidden="true">' + D.map(function (v, i) { return '<span class="' + (v || 'no') + (i === t ? ' t' : '') + '">' + DAY[i].charAt(0) + '<i></i></span>'; }).join('') + '</span>';
  }
  // The line under Today's one step: the same dots, and the way to this page.
  function strip(m) { return '<button class="ro-line" data-act="mopen" data-id="roadmap" aria-label="' + esc('Your roadmap: ' + say(dots(m), m) + '. Open it') + '">' + row(m) + '</button>'; }

  /* ---------- the one thing ---------- */
  function lead(m) { return m.plan.steps.filter(function (s) { return !s.paused; })[0]; }
  function next(m) { var D = dots(m), i = D.indexOf('plan', today(m) + 1); return i < 0 ? '' : ' Next: ' + DAY[i] + '.'; }
  // A body sliding for months, one short check or something past exercise goes first, and the day's own step waits in a
  // row below. Never while unwell, nor in a tired, busy or lighter week, on a trip or easing back, when only a slide is worth the ask.
  function ahead(m) {
    var f = m.front, o = day(m); if (!f || f.kind === 'step' || !m.r || m.sample || o.mode === 'sick') return null;
    return f.kind !== 'slide' && (o.tired || m.light || o.mode === 'busy' || o.mode === 'trip' || o.mode === 'back' || m.plan.mode === 'return') ? null : f;
  }
  function now(m) { var f = ahead(m); return f ? Object.assign({}, f, { mode: f.kind, kick: f.kind === 'check' ? 'One short check' : 'First' }) : day(m); }
  // What the day itself asks.
  function day(m) {
    var o = m.now ? told(m) : worked(m), f = m.front; if (f && f.kind === 'step' && f.k === o.k && f.why && o.why === WHY[o.k]) o.why = f.why; if (m.light && o.mode !== 'sick' && !/lighter/.test(o.why)) o.why = (o.why + ' A lighter week, and it counts.').trim(); return o;
  }
  // app.js has already decided and worded it (roadNow): the gym session's own name, why to rest and a tired week are added here.
  function told(m) {
    var o = Object.assign({}, m.now), w = o.mode === 'sick' && worked(m); if (w) return w.mode === 'sick' ? w : o;
    if (m.gym && o.act === m.gym.act) o.step = m.gym.name;
    if (m.dip && o.btn && !m.light && !o.mode && !(m.day && m.day.kind === 'small')) { o.tired = true; o.why = 'HRV fell and resting pulse rose last week.'; }
    return o;
  }
  function worked(m) {
    var d = m.day, s = lead(m), P = m.plan, D, n, o = { k: '', step: '', why: '', act: '', id: '', btn: '', alts: [] };
    if (!m.r) return Object.assign(o, { step: 'Wear your ring at night', why: 'Your roadmap starts after your first full week, Monday to Sunday.' });
    if (d && d.kind === 'rest' || P.mode === 'rest' && !(d && d.min)) return Object.assign(o, { mode: 'sick', step: d && d.why !== 'ill' && P.mode !== 'rest' ? 'Rest day' : 'Rest today', why: d && d.why !== 'ill' && P.mode !== 'rest' ? 'Nothing is asked of you today.' : (m.unwell || 'Training waits until you feel well.') + ' ' + LESS });
    if (d && d.kind === 'done') { D = dots(m); n = count(D, 'done'); return Object.assign(o, { mode: 'done', step: 'Done for today', why: (d.why === 'legs' ? 'Your legs need the rest more than extra work.' : n ? n + (n === 1 ? ' day' : ' days') + ' done this week.' : '') + next(m) }); }
    if (d && d.kind === 'free') return Object.assign(o, { mode: 'free', step: 'Free today', why: d.why === 'pace' ? 'You’re on pace.' + next(m) : d.why === 'hard' ? 'Yesterday was hard, so the next hard session waits.' : 'Hard minutes wait until your legs feel better.' });
    if (d && d.min) {
      var hard = d.k === 'hard', h = hard && P.steps.filter(function (x) { return x.k === 'hard'; })[0], gym = m.gym;
      Object.assign(o, { k: d.k, step: gym ? gym.name : hard ? LV.hardSay((h || { ask: 32 }).ask) : LV.session(d.k, d.min), act: gym ? gym.act : 'mroadgo', id: gym ? '' : d.k, btn: 'Start' });
      o.why = P.mode === 'return' ? 'Good to have you back. It starts small and builds from here.' : m.light ? 'A lighter week. It doesn’t count as missed.' :
        d.kind === 'small' ? (d.why === 'mvd' ? 'A small day still counts.' : d.why) : d.kind === 'push' ? 'Push day' + (d.extra ? ', ' + d.extra + ' minutes more than usual.' : d.add ? '. Then ' + d.add.min + ' easy minutes.' : ', one more, only if it feels good.') :
        m.dip ? 'HRV fell and resting pulse rose last week.' : m.legs && d.k === 'strength' ? 'Your legs are sore, so keep it to the upper body.' : gym && gym.sub ? gym.sub + '. ' + WHY[d.k] : WHY[d.k];
      if (m.dip && !m.light && d.kind !== 'small' && P.mode !== 'return') o.tired = true;
      return o;
    }
    if (d && d.kind === 'steps') return Object.assign(o, { k: 'steps', step: num(d.steps) + ' steps', why: WHY.steps, act: 'mroadgo', id: 'steps', btn: 'Start a walk' });
    if (s && s.area === 'sleep') return Object.assign(o, { k: s.k, step: 'In bed by ' + clock(m.bed), why: WHY[s.k], act: 'mopen', id: 'tonight', btn: 'See tonight’s plan' });
    if (s) return Object.assign(o, { k: s.k, step: LV.NAMES[s.k], why: 'Nothing is needed today.' + next(m) });
    return Object.assign(o, { mode: 'hold', step: 'Keep your week as it is', why: 'Everything that still earns points is in place.' });
  }
  function alts(m, o) {
    var L = (o.alts || []).map(function (a) { return a.act ? [a.act, a.id, a.btn, a.act === 'bsmoke'] : ['mroadalt', a.k, a.name]; });
    if (o.tired) L.push(['mroadlight', 'on', 'Make this week lighter']);
    if (!L.length && o.k && LV.NAMES[o.k]) L.push(['mroadstep', o.k, (m.goals || []).some(function (g) { return g.step === o.k && g.ways && g.ways.length > 1; }) ? 'How, or another way' : 'How']);
    return !L.length ? '' : '<div class="ro-alts">' + L.map(function (a) { return '<button class="' + (a[3] ? 'btn ghost' : 'linkbtn') + '" data-act="' + a[0] + '" data-id="' + esc(a[1]) + '">' + esc(a[2]) + '</button>'; }).join('') + '</div>';
  }
  function thing(m) {
    var o = now(m), pick = o.act && !m.sample, off = o.mode === 'free' || o.mode === 'done' || o.mode === 'hold' || o.mode === 'sick';
    return '<div class="ro-now"><span class="kicker">' + (o.kick || (!m.r ? 'To begin' : o.mode === 'hold' ? 'This week' : 'Today')) + '</span><h2>' + esc(o.step) + '</h2>' + (o.why ? '<p>' + esc(o.why) + '</p>' : '') +
      (pick ? '<button class="btn" data-act="' + esc(o.act) + '" data-id="' + esc(o.id || '') + '">' + esc(o.btn || 'Start') + '</button>' : '') + (m.sample || off && !(o.alts || []).length ? '' : alts(m, o)) + '</div>';
  }

  /* ---------- Sunday ---------- */
  // How the week went in one line, and how big the next one should be. It waits until the day's own step is out of the way.
  function sundayNow(m) { var o = m.sunday && m.look && !m.sample && now(m); return !!o && (m.sizeOn || m.late || !o.btn); }
  function sunday(m) {
    var L = m.look, n = L.steps.length, met = L.steps.filter(function (s) { return s.got === 'all' || s.got === 'close'; }).length, off = L.sick || L.away, g = (m.goals || [])[0];
    var d = count(dots(m), 'done'), head = off && d < 3 ? (L.sick ? 'A week to recover' : 'A week away') : d ? d + (d === 1 ? ' day done' : ' days done') : 'A quiet week';
    var line = g && !off && g.from !== null && g.now !== null && (g.less ? g.now < g.from : g.now > g.from) ? g.name + ' went from ' + unit(g, g.from) + ' to ' + unit(g, g.now) + '.' : off || !met ? LESS : met === n ? (n === 1 ? 'Your goal was met, or close to it.' : 'Every goal was met, or close to it.') : met + ' of ' + n + ' goals were met, or close to it.';
    if (!off && L.change > 0) line += ' Your score went up ' + L.change + '.';
    var size = m.sizeOn ? '<p class="ro-ask">How should next week be?</p><div class="ro-size" role="group" aria-label="Size of next week">' + [['less', 'Easier'], ['same', 'Same'], ['more', 'A bit more']].map(function (x) { return '<button class="chip' + (m.size === x[0] ? ' on' : '') + '" data-act="mroadsize" data-id="' + x[0] + '" aria-pressed="' + (m.size === x[0]) + '">' + x[1] + '</button>'; }).join('') + '</div>' : '';
    return '<div class="ro-now"><span class="kicker">Sunday look-back</span><h2>' + head + '</h2><p>' + esc(line) + '</p>' + size + '<div class="ro-alts"><button class="linkbtn" data-act="mroadmore" data-id="look">See the whole week</button></div></div>';
  }

  /* ---------- what it is for ---------- */
  function goal(m) {
    // The goal today's own step serves, so the two belong together; otherwise the biggest.
    var G = m.goals || [], o = day(m), g = G.filter(function (x) { return x.step === o.k; })[0] || G[0], s = lead(m), r = '';
    if (g) {
      var has = typeof g.now === 'number' && typeof g.from === 'number' && g.to !== g.from, f = has ? Math.max(0.03, Math.min(1, (g.now - g.from) / (g.to - g.from))) : null, k = g.step;
      r = piece(k, esc(g.words), g.state === 'reached' ? 'Reached' : has && g.now !== g.from ? 'now ' + esc(unit(g, g.now)) : '', f);
    } else if (s) r = piece(s.k, LV.NAMES[s.k], LV.progress(s, m), LV.part(s, m));
    if (!m.r) return r;
    return '<div class="glass card ro-goal">' + r + '<div class="ro-wk" role="img" aria-label="' + esc(say(dots(m), m)) + '">' + row(m) + '</div></div>';
  }
  function unit(g, v) { var t = Math.round(v * 12) * 5; return g.m === 'h' ? Math.floor(t / 60) + 'h' + (t % 60 ? ' ' + t % 60 + 'm' : '') : g.m === 'sd' ? v + ' minutes' : String(v); }
  function piece(k, a, b, f) { var t = k && LV.NAMES[k] ? 'button' : 'div'; return '<' + t + ' class="ro-aim"' + (t === 'button' ? ' data-act="mroadstep" data-id="' + esc(k) + '"' : '') + '><span><b>' + a + '</b><em>' + b + '</em>' + (t === 'button' ? ic('chev') : '') + '</span>' + (f === null ? '' : '<i class="lr-bar"><u style="width:' + (f * 100).toFixed(1) + '%"></u></i>') + '</' + t + '>'; }
  function line(act, id, a, b) { return '<button class="ro-row" data-act="' + act + '" data-id="' + esc(id || '') + '"><b>' + esc(a) + '</b><span>' + esc(b || '') + '</span>' + ic('chev') + '</button>'; }
  function rest(m) {
    var o = now(m), d = day(m), L = [], off = d.mode === 'sick', first = lead(m), ask = m.front && m.front.kind !== 'step';
    if (o.step !== d.step && d.btn) L.push(line(d.act, d.id, m.day && m.day.kind === 'push' ? 'Push day' : 'Today', d.step.charAt(0).toLowerCase() + d.step.slice(1)));
    m.plan.steps.forEach(function (s) {
      if (s.paused || s === first && !(m.goals || []).length || s.area === 'sleep' && (d.k === s.k || m.sample)) return;
      if (s.area === 'sleep') L.push(line('mopen', 'tonight', 'Tonight', 'in bed by ' + clock(m.bed)));
      else if (!(m.goals || []).length && !off) L.push(line('mroadstep', s.k, LV.NAMES[s.k], LV.progress(s, m)));
    });
    // One short thing that would sharpen the plan, never while unwell.
    var c = LV.quick(m); if (c && !off && !ask && !m.sample && c.act !== d.act) L.push(line(c.act, c.id, c.title, c.time));
    L.push(line('mroadmore', '', 'More', m.score === null ? '' : 'Score ' + m.score));
    return '<div class="ro-rows">' + L.join('') + '</div>';
  }
  function page(m) { return '<div class="ro-page">' + (sundayNow(m) ? sunday(m) : thing(m)) + goal(m) + rest(m) + '</div>'; }

  var api = { use: use, page: page, now: now, day: day, dots: dots, strip: strip, sundayNow: sundayNow };
  if (node) module.exports = api; else root.LumenRoadOne = api;
})(this);
