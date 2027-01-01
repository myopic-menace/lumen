/* Weeks of made-up life through the real roadmap in app.js: one person, a script of what life does to them, and a record
   of what the plan asked each morning and what got done. Used by longlife.smoke.js. All numbers are made up. */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const LS = require('../assets/web/js/store.js'), SC = require('../assets/web/js/score.js'), P = require('../assets/web/js/parse.js'), SM = require('../assets/web/js/sample.js');
const JS = path.join(__dirname, '..', 'assets', 'web', 'js'), add = SC.addDays, dow = d => (new Date(d + 'T12:00:00Z').getUTCDay() + 6) % 7;
// The roadmap's own functions are private to app.js: the copy run here hands them out. Nothing else in it changes.
const MARK = '  function roadSaved() {', HOOK = '  window.__road = { S: function () { return S; }, clear: function () { cache = {}; roadC = {}; }, road: road, today: roadToday, act: roadAct, html: viewRoadmap, gym: gymToday, next: roadNext, model: roadModel, week: gymWeek, train: trainOf };\n';
const real = fs.readFileSync;
fs.readFileSync = function (f) { const t = real.apply(fs, arguments); return /[\\/]js[\\/]app\.js$/.test(String(f)) && typeof t === 'string' ? t.replace(MARK, HOOK + MARK) : t; };
const app = require('./page.fixture.js');
const at = (day, min) => { const p = day.split('-'); return new Date(+p[0], +p[1] - 1, +p[2], 0, min).getTime(); };
function later(t, min) { const m = /^(\d{4}-\d\d-\d\dT\d\d:\d\d)(.*)$/.exec(t); return new Date(Date.parse(m[1] + ':00Z') + min * 6e4).toISOString().slice(0, 16) + m[2]; }
/* o: { start: a Monday, before: weeks of history, days, gym: the weekday gym plan is on,
        was(dw): { mod, str, steps, sleep (min less than the sample night) } a usual day before the run,
        life(i, dw, day): what today is like { does: share of the ask that happens, or 'no'; ill, away, sore, pain, rest, mode, short, late, closed, noRing, steps, extra: { mod, str } } }
   Returns one record a day. */
function live(o) {
  const before = (o.before === undefined ? 13 : o.before) * 7, N = o.days, end = add(o.start, N - 1), all = {}, s = LS.migrate({ days: {}, imports: [], sample: false, goals: { steps: 8000, cal: 400 } });
  P.ingestFile(all, 's.json', JSON.stringify(SM.make(add(end, 14), before + N + 14)));
  Object.assign(s, { profile: { setupAt: '2026-01-01T08:00', wake: '07:00', bed: '22:30' }, hrAge: 40, sex: 'm', heightCm: 178, units: 'us' }, o.state || {});
  LS.add(s, 'weight', { kg: 80 }, { at: add(o.start, -3) + 'T07:00' });
  if (o.gym) s.gymPlan = { on: true };
  const night = (d, x) => { const r = all[d]; if (!r) return null; if (x.noRing) return { steps: x.steps }; r.tempDev = r.tempDeviation = undefined; const cut = (x.short || 0) * 60; r.total -= cut; if (r.timeInBed) r.timeInBed -= cut; if (x.late || cut) { if (r.bedStart) r.bedStart = later(r.bedStart, (x.late || 0) + (x.late ? 0 : (x.short || 0))); if (r.bedEnd) r.bedEnd = later(r.bedEnd, x.late || 0); } if (x.steps === null) delete r.steps; else if (x.steps !== undefined) r.steps = x.steps; return r; };
  const train = (S, d, mod, str) => { if (mod > 0) LS.add(S, 'cardio', { activity: 'Treadmill', min: Math.round(mod) }, { at: d + 'T17:30' }); if (str > 0) LS.add(S, 'cardio', { activity: 'Strength', min: Math.round(str) }, { at: d + 'T18:00' }); };
  for (let i = -before; i < 0; i++) { const d = add(o.start, i), w = (o.was || (() => ({})))(dow(d), i); s.days[d] = night(d, Object.assign({ steps: 6000 }, w)); train(s, d, w.mod, w.str); }
  const clock = { now: at(o.start, 480) }, A = app(s, { clock }), R = A.ctx.__road, out = [];
  for (let i = 0; i < N; i++) {
    const d = add(o.start, i), S = R.S(), x = Object.assign({ does: 1 }, o.life(i, dow(d), d));
    const r = { i, d, dow: dow(d), x };
    clock.now = at(d, 480); const n = night(d, x), steps = n && n.steps; if (n) { S.days[d] = n; delete n.steps; }
    if (x.ill) LS.add(S, 'symptom', { name: 'Fever', severity: 3 }, { at: d + 'T07:30' });
    if (x.away) { S.nightsAway = S.nightsAway || []; if (!S.nightsAway.some(a => a.from <= d && a.to >= d)) { const l = S.nightsAway[S.nightsAway.length - 1]; if (l && l.to === add(d, -1)) l.to = d; else S.nightsAway.push({ from: d, to: d }); } }
    if (x.rest) (S.restDays = S.restDays || {})[d] = true;
    if (x.mode || x.sore || x.issue || x.energy) LS.add(S, 'mood', Object.assign({ mood: 3, energy: x.energy || 3, stress: x.stress || 3, src: 'morning' }), { at: d + 'T07:20' });
    if (x.mode) { (S.gearHistory = S.gearHistory || {})[d] = x.mode; S.gear = { day: d, mode: x.mode }; }
    if (x.sore) { S.checkins = S.checkins || {}; (S.checkins[d] = S.checkins[d] || {}).soreAt = x.sore; }
    R.clear();
    (x.taps || []).forEach(t => { R.act(t[0], t[1]); R.clear(); });
    if (!x.closed) {
      const G = R.road(), t = R.today(), g = o.gym ? R.gym() : null; r.mode = G.plan.mode; r.steps = G.plan.steps.map(q => ({ k: q.k, ask: q.ask, goal: q.goal, state: q.state, paused: !!q.paused }));
      r.t = t && { k: t.k, min: t.min, kind: t.kind, why: t.why, reach: t.reach, life: t.life }; r.g = g && { kind: g.kind, done: g.done, small: g.small, min: g.min }; r.life = G.life && G.life.k; r.say = G.life && G.life.say;
      const M = R.model(); r.now = M.now; r.page = R.html ? String(R.html()).replace(/<[^>]*>/g, ' ') : ''; r.dots = M.dots; r.spare = M.spare; r.size = M.size; r.sizeOn = M.sizeOn;
      const nx = (() => { clock.now = at(d, 1020); R.clear(); const v = R.next(1020, { wind: 1290, bed: 1335 }); clock.now = at(d, 480); R.clear(); return v; })(); r.next = nx && nx.text + ' | ' + nx.sub;
    }
    const k = r.t && r.t.k, min = r.t && r.t.min || 0, did = typeof x.does === 'number' ? x.does : 0, e = x.extra || {};
    r.did = { mod: (k === 'easy' || k === 'hard' ? min * did : 0) + (e.mod || 0), str: (k === 'strength' ? min * did : 0) + (e.str || 0) };
    train(S, d, r.did.mod, r.did.str); if (S.days[d] && steps != null) S.days[d].steps = steps; else if (steps != null) S.days[d] = { steps };
    out.push(r);
  }
  out.A = A; out.R = R; return out;
}
const line = r => r.d.slice(5) + ' ' + 'MTWTFSS'[r.dow] + ' ' + String(r.mode || '-').padEnd(7) + (r.life ? '[' + r.life + '] ' : '') + (r.steps || []).map(s => s.k + ' ' + Math.round(s.ask * 100) / 100 + (s.goal !== s.ask ? '/' + Math.round(s.goal * 100) / 100 : '') + (s.paused ? 'P' : '') + ' ' + s.state).join(', ').padEnd(54) + ' | ' + (r.t ? [r.t.kind, r.t.k, r.t.min].filter(v => v !== undefined).join(' ') : 'none').padEnd(20) + ' did ' + Math.round(r.did.mod) + '/' + Math.round(r.did.str) + '  ' + JSON.stringify(r.x).replace(/"/g, '') + (r.next ? '  NEXT ' + r.next.slice(0, 70) : '');
module.exports = { live, line, add, dow };
