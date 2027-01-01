/* The roadmap's first page (roadone.js) in every kind of week, from a made-up model. */
'use strict';
var RO = require('../assets/web/js/roadone.js'), LV = require('../assets/web/js/longview.js'), n = 0;
var h = { esc: function (s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'); }, ic: function () { return ''; } }; LV.use(h); RO.use(h);
function check(name, ok, got) { n++; if (!ok) { console.error('FAIL ' + name + '\n     ' + got); process.exit(1); } }
function text(s) { return s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(); }
var GOAL = { area: 'cardio', words: 'Heart rate asleep from 59 to 57', name: 'Heart rate asleep', m: 'bpm', from: 59, to: 57, now: 58, less: true, state: 'going', ways: [{ k: 'easy' }, { k: 'steps' }], step: 'easy' };
// Wednesday, with Monday's session done.
function model(o) {
  var week = [0, 1, 2, 3, 4, 5, 6].map(function (i) { return { mod: i ? 0 : 30, vig: 0, str: 0, past: i < 2, today: i === 2 }; });
  return Object.assign({ score: 74, r: {}, plan: { mode: 'go', steps: [{ k: 'easy', area: 'cardio', ask: 90 }], once: [], later: [], keep: [] }, day: { kind: 'step', k: 'easy', min: 30 }, done: { mod: 30, vig: 0, str: 0 }, week: week, bed: 1350, goals: [GOAL], today: '2026-12-16' }, o);
}
var P = function (o) { return RO.page(model(o)); }, T = function (o) { return text(P(o)); }, s;
var CHECK = { kind: 'check', k: 'push', step: 'Count your push-ups in one set', why: 'Two minutes.', act: 'mroadfit', id: 'push', btn: 'Add the number', alts: [{ act: 'mroadoff', id: 'check:push', btn: 'Not now' }] }, SLIDE = Object.assign({}, CHECK, { kind: 'slide', k: 'slide', step: 'Ask a doctor about your heart rate' });

s = T(); check('an ordinary day: one thing, its goal, the week, More', /^Today 30 easy minutes .* Start How, or another way Heart rate asleep from 59 to 57 now 58 M T W T F S S More Score 74$/.test(s), s);
check('the goal bar is halfway there', /width:50\.0%/.test(P()), P());
s = T({ goals: [Object.assign({}, GOAL, { state: 'reached', now: 57 })] }); check('a reached goal says so', /from 59 to 57 Reached/.test(s), s);
s = T({ goals: [Object.assign({}, GOAL, { state: 'unknown', from: null, to: null, now: null, words: 'Find your number: push-ups in one set' })] }); check('a goal without a number has no made-up one', /Find your number: push-ups in one set M T/.test(s) && !/null|NaN|now/.test(s), s);
s = T({ goals: [Object.assign({}, GOAL, { m: 'h', words: 'Sleep from 6h 30m to 7h', from: 6.5, to: 7, now: 6.75, less: false })] }); check('hours read as hours', /now 6h 45m/.test(s), s);
s = T({ front: CHECK }); check('a check goes first, and the day’s step waits in a row', /^One short check Count your push-ups/.test(s) && /Today 30 easy minutes More/.test(s), s);
s = T({ front: CHECK, day: { kind: 'push', k: 'easy', min: 45, extra: 15 } }); check('on a Push day the row says so', /Push day 45 easy minutes/.test(s), s);
s = T({ front: CHECK, dip: true }); check('a tired week is no time for a check', /^Today 30 easy minutes HRV fell/.test(s) && /Make this week lighter/.test(s), s);
s = T({ front: CHECK, light: true }); check('nor is a lighter week', /^Today 30 easy minutes A lighter week/.test(s), s);
[['rest', 'ill'], ['rest', '']].forEach(function (x) { s = T({ front: SLIDE, unwell: 'You logged a cold.', day: { kind: x[0], why: x[1] } }); check('nothing goes ahead of resting', /^Today Rest/.test(s) && !/doctor|Start/.test(s), s); });
// The kinds of week longlife.js decides, already worded.
var NOW = function (o) { return Object.assign({ k: 'easy', step: '10 easy minutes', why: 'A busy week, so Lumen made it smaller.', act: 'mroadgo', id: 'easy', btn: 'Start', alts: [], mode: 'busy' }, o); };
s = T({ now: NOW({ alts: [{ k: 'steps', name: 'A walk instead' }] }) }); check('a busy week says what changed, and another way is one tap', /^Today 10 easy minutes A busy week, so Lumen made it smaller\. Start A walk instead/.test(s), s);
check('and the swap names itself', /data-act="mroadalt" data-id="steps"/.test(P({ now: NOW({ alts: [{ k: 'steps', name: 'A walk instead' }] }) })), s);
s = T({ now: NOW({ mode: 'trip' }), front: CHECK }); check('no check on a trip', !/One short check/.test(s), s);
s = T({ now: NOW({ mode: 'trip' }), front: SLIDE }); check('a sliding heart is worth it even then', /^First Ask a doctor/.test(s), s);
s = T({ now: NOW({ mode: 'sick', act: '', btn: '', step: 'Rest today', why: 'Nothing counts as missed.' }), front: SLIDE }); check('sick: only rest', /^Today Rest today Nothing counts as missed\. Heart/.test(s), s);
s = P({ dots: ['done', 'spare', 'plan', '', 'plan', '', ''], spare: { left: 1, of: 2 } }); check('spare days show as their own dot and are spoken', /class="spare"/.test(s) && /1 day done, 2 to go this week, 1 spare day used/.test(s), s);
// Sunday
var SUN = { sunday: true, late: true, look: { steps: [{ got: 'close' }], change: 1 }, week: model().week.map(function (d, i) { return Object.assign({}, d, { past: i < 6, today: i === 6 }); }) };
s = T(SUN); check('the look-back leads with the result', /^Sunday look-back 1 day done Heart rate asleep went from 59 to 58\. Your score went up 1\./.test(s) && !/next week/.test(s), s);
s = P(Object.assign({}, SUN, { sizeOn: true, size: 'same' })); check('next week’s size is three taps to pick from, one chosen', (s.match(/data-act="mroadsize"/g) || []).length === 3 && (s.match(/aria-pressed="true"/g) || []).length === 1 && /How should next week be\?/.test(s), s);
s = T(Object.assign({}, SUN, { look: { steps: [{ got: 'none' }], sick: true, change: 0 } })); check('a week of illness is a week to recover', /A week to recover Nothing counts as missed\./.test(s), s);
s = T(Object.assign({}, SUN, { late: false })); check('a session still to do on Sunday morning comes first', /^Today 30 easy minutes/.test(s), s);
check('More never leaves', /data-act="mroadmore"/.test(P({ plan: { mode: 'go', steps: [], once: [], later: [], keep: [] }, goals: [], day: null, score: null })));
console.log('roadone.test.js: ' + n + ' checks passed');
