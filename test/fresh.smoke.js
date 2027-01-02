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
check('Sleep times stands under Goals and units', /Sleep times<\/b><i>7:00 AM and 10:30 PM/.test(A.html()), A.text());
A.field('st-wake', '06:15'); A.field('st-bed', '23:45'); A.click('xsleeptimes');
check('new sleep times are saved, and setup stays done', P().wake === '06:15' && P().bed === '23:45' && P().setupAt === '2026-12-01', JSON.stringify(P()));
A.field('st-wake', ''); A.field('st-bed', '23:00'); A.click('xsleeptimes'); check('an empty time changes nothing', P().wake === '06:15' && P().bed === '23:45');
A.click('xset', 'alerts'); check('the check-ins follow the new times', /6:45 AM/.test(A.text()) && /10:45 PM/.test(A.text()), A.text());

A = open(s => { delete s.profile; }); A.click('settings'); A.click('xset', 'alerts');
check('before setup there are no check-in switches', !/xalquiz/.test(A.html())); A.click('xset', 'you');
check('before setup there is Set up, and no sleep times', !/xsleeptimes/.test(A.html()) && /data-act="qstart" data-id="setup">Set up</.test(A.html()), A.text());
let got = []; const phone = on => ({ clock: { now }, native: true, answer: m => { got.push(m); return m === 'notifyStatus' ? { granted: on } : null; } });
const off = on => { const s = JSON.parse(seed); done(s); const B = app(s, phone(on)); B.click('settings'); return B; };
A = off(false); check('Settings says when the phone keeps Lumen quiet', /Not allowed/.test(A.html()), A.text());
A.click('xset', 'alerts'); check('the page says no reminder can arrive, with the way to fix it', /Notifications are off for Lumen/.test(A.html())); A.click('xalnotify'); check('Turn on opens the phone\'s own page', got.indexOf('openNotify') > 0);
A = off(true); check('nothing about it when notifications are allowed', !/Not allowed/.test(A.html())); A.click('xset', 'alerts'); check('nor on the page', !/Notifications are off/.test(A.html()));
console.log(n - bad + ' of ' + n + ' passed'); process.exit(bad ? 1 : 0);
