// Health, one list and one page for each subject. For a full log, a new phone and the sample: every subject opens, every
// link on every page leads somewhere and Back returns to where it was, no number has two homes, a symbol that stands for
// words is spoken, and the private subject gives nothing away on the first page.
// Run: TZ=America/Denver node test/health.smoke.js
'use strict';
const app = require('./page.fixture.js'), LS = global.LumenStore, W = '../assets/web/js/';
const SC = global.LumenScore = require(W + 'score.js'), SM = require(W + 'sample.js'), P = require(W + 'parse.js');
let n = 0, bad = 0; const check = (name, ok, more) => { n++; if (ok) return; bad++; console.log('FAIL ' + name); if (more !== undefined) console.log(String(more).slice(0, 900)); };
const day = '2026-12-16', ago = i => SC.addDays(day, -i), SUBJ = ['sleep', 'heart', 'bp', 'move', 'fit', 'food', 'body', 'labs', 'mind', 'priv'];
const blank = () => { const S = LS.migrate({ days: {}, imports: [], sample: false, goals: { steps: 8000, cal: 400 } }); S.profile = { setupAt: '2026-08-01T08:00', wake: '06:40', bed: '22:00' }; S.units = 'us'; return S; };
function full() {
  const S = blank(), add = (t, o, i, h) => LS.add(S, t, o, { at: ago(i) + 'T' + (h || '08:00') });
  P.ingestFile(S.days, 'sample.json', JSON.stringify(SM.make(day, 100))); S.hrAge = 40; S.sex = 'm'; S.heightCm = 180;
  for (let i = 0; i < 40; i++) {
    add('food', { name: 'Oats', kcal: 600, protein: 40, fiber: 9 }, i); add('mood', { energy: 3 + i % 2, stress: 2 }, i, '09:00');
    if (i % 3 === 0) { add('metric', { name: 'Systolic BP', value: 121 + i % 5, unit: 'mmHg' }, i); add('metric', { name: 'Diastolic BP', value: 78, unit: 'mmHg' }, i); add('weight', { kg: 80 + i / 40 }, i); }
    if (i % 4 === 0) add('strength', { exercise: 'Squat', sets: [{ kg: 80, reps: 8 }, { kg: 80, reps: 8 }] }, i, '07:00');
    if (i % 2 === 0) { add('stool', { bristol: 4 }, i, '07:30'); add('sexual', { with: 'partner' }, i, '22:00'); }
  }
  add('metric', { name: 'LDL-C', value: 96, unit: 'mg/dL' }, 20); add('measure', { site: 'waist', cm: 88 }, 9);
  return S;
}
const open = S => { const A = app(S, { clock: { now: new Date(day + 'T13:20:00').getTime() } }); A.tab('trends'); return A; };
const links = A => [...A.html().matchAll(/<button[^>]*data-act="(\w[\w-]*)"(?: data-id="([^"]*)")?/g)].map(m => [m[1], (m[2] || '').replace(/&amp;/g, '&').replace(/&#39;/g, "'")]);
// A button is spoken by its text or its label, and a symbol standing for words has a label of its own.
const mute = A => (A.html().match(/<button[^>]*>[\s\S]*?<\/button>/g) || []).filter(b => !/aria-label="[^"]+"/.test(b) && !b.replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]+>/g, '').trim());
const clean = A => !/undefined|NaN|\[object|null/.test(A.text()) && !A.errors.length;
const title = A => (/<h1[^>]*>(.*?)<\/h1>/.exec(A.html()) || [])[1];

[['a full log', full()], ['a new phone', blank()], ['the sample', null]].forEach(([who, S]) => {
  const A = S ? open(S) : (() => { const a = app(null, { clock: { now: new Date(day + 'T13:20:00').getTime() } }); a.flush(); a.click('sample'); a.tab('trends'); return a; })(), home = A.html(), text = A.text();
  check(who + ': the first page has eight subjects, always in the same order', links(A).filter(l => l[0] === 'vtopic').map(l => l[1]).join() === 'sleep,heart,bp,move,fit,body,food,labs' && clean(A), text);
  // Every tile is built the same way, and one that needs work has a mark and says so.
  const tiles = home.match(/<button class="s[012n]"[\s\S]*?<\/button>/g) || [];
  check(who + ': nine tiles, all built the same way', tiles.length === 9 && tiles.every(t => /^<button class="s[012n]" data-act="\w+" data-id="\w+" aria-label="[^"]+"><em><svg[^>]*>(<circle[^>]*\/>){1,2}<\/svg><svg[\s\S]*?<\/svg>(<u aria-hidden="true">!<\/u>)?<\/em><b>[^<]+<\/b><\/button>$/.test(t)), tiles.join('\n'));
  check(who + ': a bad state never rests on color alone', tiles.every(t => /class="s0"/.test(t) === /<u aria-hidden="true">!<\/u>/.test(t) && (!/class="s0"/.test(t) || /aria-label="[^"]*, needs work"/.test(t))), tiles.join('\n'));
  A.click('bsheet', 'more'); check(who + ': More has the rest', ['mind', 'priv'].every(k => links(A).some(l => l[0] === 'vtopic' && l[1] === k)) && ['targets', 'help', 'back'].every(k => links(A).some(l => l[0] === 'vtab' && l[1] === k)) && ['vmoves', 'vbrowse'].every(k => links(A).some(l => l[0] === k)) && links(A).some(l => l[1] === 'whole') && links(A).some(l => l[1] === 'checks') && clean(A), A.text());
  A.back(); check(who + ': and Back closes it', A.html() === home, A.text());
  check(who + ': and stays short', text.split(' ').filter(w => /[a-z]{2}/i.test(w)).length < 110, text);
  check(who + ': the private subject shows nothing there', !/stool|bowel|libido|sexual|symptom/i.test(home), text);
  check(who + ': every button is spoken', !mute(A).length, mute(A)[0]);
  SUBJ.forEach(k => {
    A.tab('trends'); A.click('vtopic', k); const page = A.html(), name = title(A);
    check(who + ', ' + k + ': opens cleanly, with every button spoken', clean(A) && name !== 'Health' && !mute(A).length, A.text());
    const turns = links(A).filter(l => l[0] === 'vtopic').map(l => l[1]), i = SUBJ.indexOf(k);
    check(who + ', ' + k + ': the two beside it are one tap away', turns.join() === [SUBJ[(i + 9) % 10], SUBJ[(i + 1) % 10]].join(), turns);
    [7, 30, 90, 365].forEach(r => { A.range(r); check(who + ', ' + k + ': ' + r + ' days', clean(A), A.text()); }); A.range(7);
    const seen = {};
    links(A).filter(l => ['vopen', 'vpts', 'vaffects', 'vday'].includes(l[0])).forEach(([a, id]) => {
      if (seen[a + id]) return; seen[a + id] = 1; A.click(a, id);
      check(who + ', ' + k + ': ' + a + ' ' + id + ' opens', clean(A) && A.html() !== page, A.text());
      A.back(); check(who + ', ' + k + ': Back from ' + a + ' ' + id + ' returns to it', title(A) === name && A.html().includes('data-act="vtopic" data-id="' + turns[0] + '"'), A.text());
    });
    // Every other button on the page does something too, and a page it opens comes back here.
    links(A).filter(l => ['mopen', 'mwhopen', 'mroadfit', 'au-week', 'au-discover', 'mwhgo', 'bpopen'].includes(l[0])).forEach(([a, id]) => {
      A.tab('trends'); A.click('vtopic', k); const was = A.html(); A.click(a, id);
      check(who + ', ' + k + ': ' + a + ' ' + id + ' leads somewhere', A.html() !== was && title(A) !== name && clean(A), A.text());
      if (a === 'mwhgo' && id !== 'sleep') return; // the log, a tab of its own
      A.back(); check(who + ', ' + k + ': Back from ' + a + ' ' + id + ' returns to it', title(A) === name && A.html().includes('data-act="vtopic" data-id="' + turns[0] + '"'), A.text());
    });
    A.tab('trends'); A.click('vtopic', k);
    A.back(); check(who + ', ' + k + ': and Back again is the list', title(A) === 'Health', A.text());
  });
  [['vtab', 'targets', 'Targets'], ['vtab', 'help', 'What would help'], ['vtab', 'back', 'Look back'], ['vmoves', '', 'What affects you'], ['vbrowse', '', 'Every number']].forEach(([a, id, name]) => {
    A.tab('trends'); A.click(a, id); check(who + ': ' + name + ' opens, spoken and clean', title(A) === name && clean(A) && !mute(A).length, A.text());
    A.back(); check(who + ': Back from ' + name + ' is the list', title(A) === 'Health', A.text());
  });
  // Links written before the subjects still open the right one.
  [['recovery', 'Heart'], ['stress', 'Heart'], ['activity', 'Movement'], ['habits', 'Mood'], ['gut', 'Care'], ['care', 'Care']].forEach(([k, name]) => { A.tab('trends'); A.click('vtopic', k); check(who + ': the old topic ' + k + ' opens ' + name, title(A) === name, title(A)); });
});
// Every number has one home, and its chart opens from the full list and comes back to it.
const A = open(full()); A.click('vbrowse'); SUBJ.forEach(k => { if (links(A).some(l => l[0] === 'vgrp' && l[1] === k)) A.click('vgrp', k); });
const rows = links(A).filter(l => l[0] === 'vopen').map(l => l[1]), star = 3, names = rows.slice(star);
check('no number is listed twice', new Set(names).size === names.length && names.length >= 25, names.filter((x, i) => names.indexOf(x) !== i));
names.forEach(id => { A.click('vopen', id); check(id + ' opens its chart', /data-act="vrange"/.test(A.html()) && /data-act="vstar"/.test(A.html()) && clean(A), A.text()); A.back(); check('Back from ' + id + ' is the full list', title(A) === 'Every number'); });
// Search finds every page of Health by its name, first.
['Every number', 'Targets', 'What affects you', 'Whole health', 'Look back', 'Last week', 'By month', 'Workout recap'].forEach(name => {
  A.tab('today'); A.click('au-jump'); A.els.jlist = { innerHTML: '' }; A.els.view.handlers.input({ target: { id: 'jq', value: name.toLowerCase() } }); A.flush(); const list = A.els.jlist.innerHTML, at = list.indexOf('<b>' + name + '</b>'), food = list.indexOf('jump-log');
  check('search finds ' + name + ', before any food', at > 0 && (food < 0 || food > at), list); if (at > 0) A.click('au-go', '0'); check('and opens ' + name, !/id="jlist"/.test(A.html()) && A.text().toLowerCase().includes(name === 'By month' ? 'look-back' : name.toLowerCase()) && clean(A), A.text());
});
A.tab('trends'); A.click('vtopic', 'body'); check('a waist belongs to the body, not to blood work', /Waist/.test(A.text()), A.text());
A.click('vtopic', 'labs'); check('and blood work holds the results', /LDL-C/.test(A.text()) && !/Waist|Systolic/.test(A.text()), A.text());
A.click('vtopic', 'bp'); check('both numbers of a blood pressure are read together', /12\d\/78/.test(A.text()), A.text());
// The same score reads the same in the list and on its own square, with today's unfinished day in neither.
[['sleep', 'Sleep'], ['heart', 'Readiness'], ['move', 'Movement']].forEach(([k, name]) => {
  A.tab('trends'); A.click('vtopic', k); const t = A.text(), one = new RegExp((name === 'Readiness' ? 'Readiness' : name + ' score') + '(?: [↑↓] \\d+ points?)? (\\d+)').exec(t.slice(name === 'Movement' ? 0 : t.indexOf('Readings'))), two = new RegExp(name + ' score (\\d+)(?!.*' + name + ' score \\d)').exec(t);
  check(name + ' score is one number on its page', !!one && (name === 'Readiness' || !!two && one[1] === two[1]), [one, two, t]);
});
// A blood pressure under an older name adds no chart of its own.
// Nothing logged: the page offers the first entry, and no line opens on a list of what is missing.
{ const A = open(blank()); A.click('vtopic', 'body'); check('no weight yet: Log weight is the first line', /^.*?Log weight.*Measure your waist/.test(A.text()) && !/No readings yet/.test(A.text()), A.text()); }
// A tile with a "!" says why on its page, without opening a fold.
{ const S = full(); for (let i = 0; i < 7; i++) { const r = S.days[ago(i)]; r.steps = 900; r.activeCal = 120; } S.log = S.log.filter(e => e.type !== 'strength' && e.type !== 'cardio'); const A = open(S);
  const bad = [...A.html().matchAll(/data-act="vtopic" data-id="(\w+)" aria-label="[^"]*, needs work"/g)].map(m => m[1]); check('a low week marks a tile', bad.includes('move'), bad);
  bad.filter(k => k !== 'bp').forEach(k => { A.tab('trends'); A.click('vtopic', k); const open1 = A.html().replace(/<details class="qf"[\s\S]*?<\/summary>[\s\S]*?<\/details>/g, ''); check(k + ' needs work: its page says why in sight', /Why it needs work|needs work|is climbing/i.test(open1), A.text()); }); }
// A heart rate that has climbed for months: the roadmap asks for a doctor, so the heart is never marked good beside it.
{ const S = full(); for (let i = 0; i < 180; i++) { const d = ago(i), r = S.days[d] = S.days[d] || {}; r.hrAvg = i < 40 ? 78 : 62; r.hrSource = 'ring'; r.rhr = r.hrLow = r.hrAvg - 6; r.hrv = 40; } const A = open(S);
  check('a climbing heart rate marks the heart', /aria-label="Heart and recovery, needs work"/.test(A.html()), A.text()); A.click('vtopic', 'heart'); check('and its page says so first', /Asleep, up \d+ bpm in \d months/.test(A.text()), A.text()); }
const old = full(); LS.add(old, 'metric', { name: 'Systolic', value: 124, unit: 'mmHg' }, { at: ago(60) + 'T08:00' }); LS.add(old, 'metric', { name: 'Diastolic', value: 79, unit: 'mmHg' }, { at: ago(60) + 'T08:00' });
const O = open(old); O.click('vtopic', 'bp'); check('two charts for blood pressure, the names used last', links(O).filter(l => l[0] === 'vopen').length === 2 && links(O).filter(l => l[0] === 'vopen').every(l => / bp/i.test(l[1])), links(O).filter(l => l[0] === 'vopen'));
console.log(n - bad + ' of ' + n + ' passed'); process.exit(bad ? 1 : 0);
