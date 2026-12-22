'use strict';
/* Nightly tags: off on nights away and on single days, a length, an estimated past, planned nights away, and the import
   file that sets them up. Every date and routine here is made up. */
process.env.TZ = process.env.TZ || 'America/Denver';
const assert = require('assert');
const LS = require('../assets/web/js/store.js');
global.LumenStore = LS;
const IG = require('../assets/web/js/ingredients.js');
const IN = require('../assets/web/js/insights.js');
let n = 0;
function t(name, f) { f(); n++; console.log('  ok ' + name); }
const fresh = () => LS.migrate({ days: {} });
const mode = (S, day, name) => { const r = LS.tagRules(S, day).get(name); return r ? r.mode + (r.out ? ':' + r.out : '') : ''; };

t('nights away: a stay is its nights, touching stays join, and the day home is not a night away', () => {
  const S = fresh();
  assert.equal(LS.addNightsAway(S, '2030-03-09', '2030-03-09'), true);
  assert.equal(LS.addNightsAway(S, '2030-03-09', '2030-03-09'), false);
  assert.equal(LS.addNightsAway(S, '2030-03-10', '2030-03-11'), true);
  LS.addNightsAway(S, '2030-01-04', '2030-01-05');
  assert.deepStrictEqual(LS.nightsAway(S), [{ from: '2030-01-04', to: '2030-01-05' }, { from: '2030-03-09', to: '2030-03-11' }]);
  assert.throws(() => LS.addNightsAway(S, '2030-02-02', '2030-02-01'), /last night/);
  S.away = { from: '2030-01-04', to: '2030-01-06' }; // Away through the day home
  assert.deepStrictEqual(['03', '04', '05', '06'].map(d => LS.awayNight(S, '2030-01-' + d)), [false, true, true, false]);
  S.away = { from: '2030-05-01', to: '2030-05-02' };
  assert.equal(LS.awayNight(S, '2030-05-02'), true, 'Away dates on their own count in full');
});

t('a recurring tag is assumed no on a night away and on its off days, and the preference itself is unchanged', () => {
  const S = fresh(); LS.addNightsAway(S, '2030-03-09', '2030-03-09');
  LS.setTagRule(S, 'Fan on', 'recurring', '2030-03-01', { home: true, min: 20 });
  LS.setTagRule(S, 'Yoga', 'recurring', '2030-03-01');
  assert.equal(mode(S, '2030-03-08', 'fan on'), 'recurring');
  assert.equal(mode(S, '2030-03-09', 'fan on'), 'occasional:away');
  assert.equal(mode(S, '2030-03-09', 'yoga'), 'recurring');
  assert.equal(LS.tagRules(S, '2030-03-09', true).get('fan on').mode, 'recurring');
  LS.setTagRule(S, 'fan ON', 'recurring', '2030-03-15');
  assert.deepStrictEqual([LS.tagRules(S, '2030-03-15').get('fan on').home, LS.tagRules(S, '2030-03-15').get('fan on').min], [true, 20], 'choosing recurring again keeps them');
  LS.setTagRule(S, 'Fan on', 'recurring', '2030-03-15', { home: false, min: 0 });
  assert.equal(LS.tagRules(S, '2030-03-15').get('fan on').home, undefined);
  const V = {}; for (let i = 1; i <= 20; i++) V['2030-03-' + String(i).padStart(2, '0')] = 50;
  const q = IN.compare(S, { hrv: d => V[d], sleep: d => V[d] }, '2030-03-14', 14).find(x => x.id === 'tagHrv:fan on');
  assert.deepStrictEqual(q.groups.map(g => g.n), [13, 1], 'comparisons put the night away on the other side');
});

const FILE = JSON.stringify({ lumenImport: 1,
  nightsAway: [{ from: '2030-02-08', to: '2030-02-09' }, { from: '2030-04-06' }, { from: '2030-13-01' }],
  tags: [
    { name: 'Fan on', from: '2030-03-01', home: true, past: { from: '2030-02-01' } },
    { name: 'Two in the bed', same: ['Partner in bed'], from: '2030-03-01', home: true },
    { name: 'Heat pack', from: '2030-03-01', min: 15, note: 'before bed', past: { from: '2030-02-20', off: ['2030-02-24'] } },
    { name: 'Backwards', from: '2030-03-01', past: { from: '2030-03-05' } }, { from: '2030-03-01' }] });

t('the file adds nights away, nightly tags and an estimated past, logs nothing, and a second run changes nothing', () => {
  const S = fresh(), data = IG.parse(FILE), P = IG.plan(S, data, LS);
  assert.equal(data.skipped.length, 3);
  assert.equal(P.adds, 8);
  assert.equal((S.nightsAway || []).length + (S.tagRules || []).length, 0, 'a preview changes nothing');
  const past = P.rows.find(r => r.kind === 'past' && r.name === 'Fan on');
  assert.deepStrictEqual(IG.pastNights(S, data, LS, past), { on: 26, off: ['2030-02-08', '2030-02-09'], kept: 0 });
  IG.apply(S, P, LS);
  assert.equal(S.log.length, 0);
  assert.equal(mode(S, '2030-01-31', 'fan on'), '');
  assert.equal(mode(S, '2030-02-01', 'fan on'), 'recurring');
  assert.equal(LS.tagRules(S, '2030-02-28').get('fan on').est, true);
  assert.equal(LS.tagRules(S, '2030-03-01').get('fan on').est, undefined);
  assert.equal(mode(S, '2030-02-09', 'fan on'), 'occasional:away');
  assert.equal(mode(S, '2030-04-06', 'fan on'), 'occasional:away');
  assert.equal(mode(S, '2030-04-06', 'heat pack'), 'recurring');
  assert.equal(mode(S, '2030-02-24', 'heat pack'), 'occasional:off');
  assert.equal(LS.tagRules(S, '2030-03-02').get('heat pack').note, 'before bed');
  const again = IG.plan(LS.migrate(JSON.parse(JSON.stringify(S))), IG.parse(FILE), LS);
  assert.deepStrictEqual([again.adds, again.fills], [0, 0]);
});

t('a tag already on the phone under another name is used, and an answer already logged is counted and kept', () => {
  const S = fresh();
  LS.setDayTag(S, 'Partner in bed', 'yes', '2030-02-02', '2030-02-02T22:00');
  LS.setDayTag(S, 'Fan on', 'no', '2030-02-03', '2030-02-03T22:00');
  const before = JSON.stringify(S.log), data = IG.parse(FILE), P = IG.plan(S, data, LS);
  assert.ok(P.rows.some(r => r.kind === 'tag' && r.name === 'Partner in bed'));
  assert.equal(IG.pastNights(S, data, LS, P.rows.find(r => r.kind === 'past' && r.name === 'Fan on')).kept, 1);
  IG.apply(S, P, LS);
  assert.equal(JSON.stringify(S.log), before);
  assert.equal(LS.dayTag(S, '2030-02-03', 'fan on').status, 'no');
});

t('what was already chosen for a tag stays: occasional is kept, recurring only gains what it lacks', () => {
  const S = fresh();
  LS.setTagRule(S, 'Fan on', 'occasional', '2030-02-10');
  LS.setTagRule(S, 'Heat pack', 'recurring', '2030-02-25', { min: 40 });
  LS.setTagRule(S, 'Two in the bed', 'recurring', '2030-03-04');
  const P = IG.plan(S, IG.parse(FILE), LS), row = (k, name) => P.rows.find(r => r.kind === k && r.name === name);
  assert.equal(row('tag', 'Fan on').act, 'same');
  assert.equal(row('past', 'Fan on').to, '2030-02-09', 'the past ends where the first choice begins');
  assert.equal(row('tag', 'Two in the bed').act, 'fill');
  assert.equal(row('past', 'Heat pack').to, '2030-02-24');
  IG.apply(S, P, LS);
  assert.equal(mode(S, '2030-03-10', 'fan on'), 'occasional');
  assert.equal(LS.tagRules(S, '2030-03-10').get('heat pack').min, 40);
  assert.equal(LS.tagRules(S, '2030-03-10').get('two in the bed').home, true);
  assert.equal(LS.tagRules(S, '2030-03-02').get('two in the bed').home, true);
  assert.equal(IG.plan(S, IG.parse(FILE), LS).fills, 0);
});

t('a row left out is not added, and the past ends even when the nightly tag is left out', () => {
  const S = fresh(), P = IG.plan(S, IG.parse(FILE), LS);
  P.rows.forEach(r => { if (!(r.kind === 'past' && r.name === 'Fan on')) r.skip = true; });
  IG.apply(S, P, LS);
  assert.equal(S.tagRules.length, 1);
  assert.equal(mode(S, '2030-02-28', 'fan on'), 'recurring');
  assert.equal(mode(S, '2030-03-01', 'fan on'), '');
  assert.equal(IG.plan(S, IG.parse(FILE), LS).rows.find(r => r.kind === 'tag' && r.name === 'Fan on').act, 'add');
});
t('a tag with nightly off only gets its past, until the person turns the nightly row on', () => {
  const file = JSON.stringify({ lumenImport: 1, tags: [{ name: 'Foot bath', from: '2030-03-01', nightly: false, past: { from: '2030-02-26' } }] });
  const S = fresh(), P = IG.plan(S, IG.parse(file), LS);
  assert.deepStrictEqual(P.rows.map(r => [r.kind, !!r.skip]), [['tag', true], ['past', false]]);
  IG.apply(S, P, LS);
  assert.deepStrictEqual(['2030-02-25', '2030-02-26', '2030-02-28', '2030-03-01'].map(d => mode(S, d, 'foot bath')), ['', 'recurring', 'recurring', '']);
  const later = IG.plan(S, IG.parse(file), LS); later.rows[0].skip = false; IG.apply(S, later, LS);
  assert.equal(mode(S, '2030-03-01', 'foot bath'), 'recurring');
});
t('Away follows a planned stay by itself, through the day home, and ends early when told', () => {
  const HB = require('../assets/web/js/habits.js'), S = LS.migrate({ days: {} }), on = () => ['11', '12', '13', '14', '15'].map(d => LS.awayOn(S, '2030-06-' + d));
  LS.addNightsAway(S, '2030-06-12', '2030-06-13');
  assert.deepStrictEqual(on(), [false, true, true, true, false]);
  assert.equal(LS.awayNight(S, '2030-06-14'), false, 'the day home is slept at home');
  assert.deepStrictEqual(LS.usualTags(S, '2030-06-12'), ['Away']); // Away never set up
  S.away = { tags: ['Hotel'], mute: ['x'] };
  assert.deepStrictEqual(LS.usualTags(S, '2030-06-12'), ['Hotel']); assert.deepStrictEqual(LS.usualTags(S, '2030-06-15'), []);
  assert.ok(HB.awayMuted(S, '2030-06-14', 'x') && !HB.awayMuted(S, '2030-06-15', 'x') && !HB.awayMuted(S, '2030-06-14', 'y'));
  LS.endStay(S, '2030-06-13'); assert.deepStrictEqual(on(), [false, true, false, false, false]); assert.equal(LS.awayNight(S, '2030-06-13'), false);
  LS.addNightsAway(S, '2030-06-20', '2030-06-20'); LS.endStay(S, '2030-06-21');
  assert.ok(LS.awayNight(S, '2030-06-20') && !LS.awayOn(S, '2030-06-21'), 'home on the last day keeps the night');
  LS.addNightsAway(S, '2030-07-01', '2030-07-01'); LS.endStay(S, '2030-07-01'); assert.ok(!LS.awayOn(S, '2030-07-01'));
  const T = LS.migrate({ days: {} }); LS.addNightsAway(T, '2030-06-12', '2030-06-12'); LS.toggleUsualTag(T, 'Hotel', '2030-06-12');
  assert.deepStrictEqual(T.away.tags, ['Away', 'Hotel']); assert.ok(!LS.awayOn(T, '2030-06-14'));
});
console.log(n + ' nightly tag tests passed');
