// A first look (Jan 2027): a new phone can restore a backup at once, and what setup asked can be changed on its own.
// Run: TZ=America/Denver node test/fresh.smoke.js
'use strict';
const app = require('./page.fixture.js'), fs = require('fs'), path = require('path'), vm = require('vm');
let n = 0, bad = 0; const check = (name, ok, more) => { n++; console.log((ok ? '  ok ' : 'FAIL ') + name); if (!ok) { bad++; if (more !== undefined) console.log(String(more).slice(0, 1500)); } };
const now = Date.UTC(2026, 11, 22, 1);
const seed = (() => { const A = app(null, { clock: { now } }); A.ctx.window = A.ctx; return vm.runInContext(fs.readFileSync(path.join(__dirname, 'look.seed.js'), 'utf8'), A.ctx); })();
const open = f => { const s = JSON.parse(seed); if (f) f(s); return app(s, { clock: { now } }); };

let A = app(null, { clock: { now } }), h = A.html();
check('the first screen offers Restore a backup outside every fold', h.indexOf('data-act="restore"') > 0 && h.indexOf('data-act="restore"') < h.indexOf('Other ways to start'), A.text());
check('the sample data and the export help wait under Other ways to start', /Other ways to start[\s\S]*data-act="howto"[\s\S]*data-act="sample"/.test(h), A.text());

const P = () => A.st().profile, done = s => { s.profile = Object.assign({}, s.profile, { setupAt: '2026-12-01', wake: '07:00', bed: '22:30', remind: { morning: false, evening: false } }); };
A = open(done); A.click('settings'); A.click('xset', 'alerts'); h = A.html();
check('the two check-ins have a switch each, with their times', /data-act="xalquiz" data-id="morning"/.test(h) && /data-act="xalquiz" data-id="evening"/.test(h) && /7:30 AM/.test(A.text()) && /9:30 PM/.test(A.text()), A.text());
A.click('xalquiz', 'evening'); check('a switch turns on only its own reminder', P().remind.evening === true && P().remind.morning === false, JSON.stringify(P()));
A.click('xalquiz', 'evening'); check('and off again', P().remind.evening === false);

A = open(done); A.click('settings'); A.click('xset', 'you');
check('Sleep times stands under Goals and units', /Sleep times<\/b><i>10:30 PM to 7 AM/.test(A.html()), A.text());
A.field('st-wake', '06:15'); A.field('st-bed', '23:45'); A.click('xsleeptimes');
check('new sleep times are saved, and setup stays done', P().wake === '06:15' && P().bed === '23:45' && P().setupAt === '2026-12-01', JSON.stringify(P()));
A.field('st-wake', ''); A.field('st-bed', '23:00'); A.click('xsleeptimes'); check('an empty time changes nothing', P().wake === '06:15' && P().bed === '23:45');
A.click('xset', 'alerts'); check('the check-ins follow the new times', /6:45 AM/.test(A.text()) && /10:45 PM/.test(A.text()), A.text());

A = open(s => { delete s.profile; }); A.click('settings'); A.click('xset', 'alerts');
check('before setup there are no check-in switches', !/xalquiz/.test(A.html())); A.click('xset', 'you');
check('before setup there is Set up, and no sleep times', !/xsleeptimes/.test(A.html()) && /data-act="qstart" data-id="setup">Set up</.test(A.html()), A.text());

// Back goes to the page something was opened from.
const head = () => (/<h[12][^>]*>([\s\S]*?)<\/h[12]>/.exec(A.html()) || [0, ''])[1].replace(/<[^>]+>/g, ' ').trim();
A = open(done); A.tab('today'); A.ring('sleep'); A.click('mopen', 'all'); const list = head(); A.click('mopen', 'hrv'); A.back();
check('a number opened from last night’s numbers goes back to them', /night/.test(list) && head() === list, head()); A.back(); check('and then to Today', /Today/.test(head()), head());
A = open(done); A.tab('today'); A.ring('sleep'); A.click('xscorecmp'); check('Scores, before and now opens from Today', /before and now/.test(head()), head()); A.back(); check('and goes back to Today', /Today/.test(head()), head());
A = open(done); A.click('settings'); A.click('xset', 'about'); A.click('xset', 'scorecmp'); A.back(); check('a page opened from the Settings list goes back to the list', head() === 'Settings', head());
A = open(done); A.tab('trends'); A.click('vtopic', 'body'); const w = head(); A.click('mwhgo', 'kg'); check('Log weight opens its short sheet', /ll-sheet/.test(A.html())); A.back(); check('closed with nothing saved, Weight is back', head() === w, head());
A = open(done); A.tab('today'); A.ring('sleep'); A.click('vopen', 'sleep:sleep'); check('Sleep trends opens from Today', !/Today/.test(head()), head()); A.back(); check('and goes back to Today', /Today/.test(head()), head());
A = open(done); A.click('settings'); A.click('ltagrules'); check('Recurring tags opens from Settings', /Recurring tags/.test(A.text())); A.back(); check('and Back is Settings', head() === 'Settings', head());
A = open(done); A.tab('trends'); A.click('vtopic', 'food'); A.click('mwhgo', 'food'); check('Add food opens from Food in Health', !/Protein/.test(head()) && A.st() && /Food|food/.test(A.text()), head()); A.back(); check('and Back is that page of Health', /vtopic|Rating/.test(A.html()) && head() === 'Food', head() + A.text().slice(0, 200));
console.log(n - bad + ' of ' + n + ' passed'); process.exit(bad ? 1 : 0);
