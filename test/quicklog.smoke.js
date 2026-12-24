/* The log forms that aren't food: one tap where one is enough. Made-up data. Run: TZ=America/Denver node test/quicklog.smoke.js */
'use strict';
const app = require('./page.fixture.js'), LS = global.LumenStore;
let n = 0; const check = (name, ok, A) => { n++; if (!ok) { console.error('FAIL ' + name); if (A) console.error(A.errors, A.text().slice(0, 1200), JSON.stringify(A.st().log)); process.exit(1); } };
const DAY = '2026-03-18', base = () => LS.migrate({ days: {}, imports: [], sample: false, units: 'us', profile: { setupAt: '2026-01-01T08:00' } });
const open = (S, to) => { const A = app(JSON.parse(JSON.stringify(S)), { clock: { now: new Date(2026, 2, 18, 10, 0).getTime() } }); A.tab('log'); if (to) { A.click('fopen', 'other'); A.click('ladd', to); } return A; }, live = A => A.st().log.filter(e => !e.del);
const at = (A, hm = '08:15') => { A.field('lf-day', DAY); A.field('lf-at', hm); };

let A = open(base(), 'water'); at(A); A.click('lwset', '16'); check('a water size is the whole entry, at the time shown', live(A).length === 1 && Math.abs(live(A)[0].ml - 473) < 2 && live(A)[0].at === DAY + 'T08:15' && !/id="logform"/.test(A.html()), A); A.undo(); check('and can be taken back', !live(A).length, A);
A = open(base(), 'caffeine'); A.click('lone', '95|Coffee'); check('so is a coffee', live(A)[0].mg === 95 && live(A)[0].name === 'Coffee' && live(A)[0].at === DAY + 'T10:00', A);
A.click('ledit', live(A)[0].id); check('editing one shows the form alone', !/data-act="lone"/.test(A.html()), A);
A = open(base(), 'alcohol'); A.click('lone', '0|'); check('no drinks today is a tap', live(A)[0].drinks === 0, A);
let S = base(); LS.add(S, 'caffeine', { name: 'Coffee', mg: 130 }, { at: '2026-03-10T08:00' }); A = open(S, 'caffeine'); check('your own drink comes first, once', /quickpick"><button[^>]*data-id="130\|Coffee"/.test(A.html()) && !/95\|Coffee/.test(A.html()), A);
S = base(); LS.add(S, 'measure', { site: 'waist', cm: 86.36 }, { at: '2026-03-01T08:00' }); A = open(S, 'measure'); check('all sizes on one form, with the last one', /id="lf-size-waist"[^>]*placeholder="Last: 34"/.test(A.html()) && /id="lf-size-upper-arm"/.test(A.html()), A);
at(A); A.click('lsave'); check('nothing typed saves nothing', live(A).length === 1 && /id="logform"/.test(A.html()), A);
at(A); A.field('lf-size-waist', '33.5'); A.field('lf-size-hips', '40'); A.click('lsave'); check('the ones filled in are saved together', live(A).length === 3 && live(A).slice(1).map(e => e.site + ' ' + Math.round(e.cm * 10) / 10).join() === 'waist 85.1,hips 101.6', A);
A.click('ledit', live(A)[1].id); check('one size is edited alone', /id="lf-cm"/.test(A.html()), A); A.click('lcancel'); A.undo(); check('undo takes them all', live(A).length === 1, A);
A = open(base(), 'metric'); const lab = (nm, v, u) => { A.field('lf-name', nm); A.field('lf-value', v); A.field('lf-unit', u); A.field('lf-method', 'Lab, fasting'); A.field('lf-day', '2026-03-02'); A.field('lf-at', '07:40'); };
lab('LDL-C', '96', 'mg/dL'); A.click('lsavemore'); check('a report: the next result keeps the date, time and source', live(A).length === 1 && /id="lf-day"[^>]*value="2026-03-02"/.test(A.html()) && /id="lf-at"[^>]*value="07:40"/.test(A.html()) && /value="Lab, fasting"/.test(A.html()) && /id="lf-name"[^>]*value=""/.test(A.html()), A);
lab('HDL-C', '55', 'mg/dL'); A.click('lsave'); check('and the last one closes it', live(A).length === 2 && live(A).every(e => e.at === '2026-03-02T07:40') && !/id="logform"/.test(A.html()), A);
S = base(); for (let i = 1; i < 6; i++) { LS.add(S, 'water', { ml: 400 }, { at: '2026-03-1' + i + 'T08:00' }); LS.add(S, 'symptom', { name: 'Cough' }, { at: '2026-03-1' + i + 'T09:00' }); LS.add(S, 'sexual', { with: 'partner' }, { at: '2026-03-1' + i + 'T09:00' }); } LS.add(S, 'weight', { kg: 80 }, { at: '2026-03-11T08:00' });
A = open(S); const h = A.html().split('pin-history')[0]; check('what is logged often is on Log, private things are not', /data-id="water"/.test(h) && /data-id="care"/.test(h) && !/data-id="sex"/.test(h) && !/data-id="weight"/.test(h) && (h.match(/data-id="water"/g) || []).length === 1, A);
S = base(); LS.saveItem(S, 'supplement', { name: 'Alpha', dose: 1, unit: 'capsule', tod: 'morning' }); LS.saveItem(S, 'supplement', { name: 'Beta', dose: 1, unit: 'tablet', tod: 'morning', med: true }); LS.saveItem(S, 'supplement', { name: 'Gamma', dose: 1, unit: 'capsule', tod: 'bedtime' });
A = open(S); A.click('xhearlog', 'took my morning supplements'); check('"took my morning supplements" logs that list and nothing else', live(A).map(e => e.name).join() === 'Alpha', A);
A.click('xhearlog', 'took all my pills'); check('and never the same dose twice, or one still to come', live(A).map(e => e.name).join() === 'Alpha,Beta', A);
A = open(S); A.click('xhearlog', 'bad headache, temp 101.2 and brushed teeth at 7am'); check('a mixed sentence', live(A).map(e => e.type).join() === 'symptom,metric,oral', A);
A.click('xhearlog', 'sauna'); check('a tag by its name', live(A).some(e => e.type === 'dailyTag' && e.name === 'Sauna' && e.status === 'yes'), A);
A.click('xhear', 'body fat 20'); A.click('lvopen', '0'); check('body fat alone opens the form for the weight', /id="lf-kg"/.test(A.html()) && /id="lf-fatPct"[^>]*value="20"/.test(A.html()), A);
console.log(n + ' quick log checks passed');
