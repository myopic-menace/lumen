// Smooth motion in the real app (0.89.2): nothing that sits still keeps repainting, nothing inside a page carries its own
// backdrop blur, a tap redraws only what changed, a tap during the arrival leaves the cards rising, and the keyboard
// leaves the field being typed in on screen. Real Chromium, phone size, synthetic data only.
// Run with Playwright installed: python3 -m http.server 8765 --directory assets/web &
// Then: node test/motion-check.mjs
import { chromium } from 'playwright';
import assert from 'node:assert/strict';

const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME || undefined });
// Animations that may run forever: they move or fade a layer and never ask for a repaint.
const CHEAP = new Set(['transform', 'opacity', 'translate', 'rotate', 'scale']);
try {
  const page = await browser.newPage({ viewport: { width: 393, height: 852 }, isMobile: true, deviceScaleFactor: 1, hasTouch: true });
  await page.clock.setFixedTime(new Date(2026, 11, 16, 8, 15));
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(process.env.LUMEN_URL || 'http://127.0.0.1:8765/', { waitUntil: 'networkidle' });
  await page.evaluate(() => {
    const d = new Date(), day = LumenStore.localStamp(d).slice(0, 10);
    const S = LumenStore.migrate({ days: {}, imports: [], sample: false, goals: { steps: 8000, cal: 400 } });
    LumenParse.ingestFile(S.days, 'sample.json', JSON.stringify(LumenSample.make(day, 40)));
    S.profile = { setupAt: d.toISOString(), wake: '07:00', bed: '22:30', floor: ['meal', 'walk', 'breathe'] };
    LumenStore.saveItem(S, 'food', { name: 'Overnight oats', qty: 1, unit: 'serving', kcal: 380, protein: 24, fav: true });
    LumenStore.saveItem(S, 'supplement', { name: 'Example supplement', tod: 'morning', dose: 1, unit: 'tablet' });
    LumenStore.saveItem(S, 'habit', { name: 'Evening walk' });
    LumenStore.saveItem(S, 'todo', { name: 'Water plants', due: day, repeat: 'days', every: 1 });
    LumenStore.add(S, 'food', { name: 'Example lunch', kcal: 400, protein: 25 }, { at: day + 'T12:00' });
    localStorage.setItem('lumen.state', JSON.stringify(S));
  });
  await page.reload({ waitUntil: 'networkidle' });
  const click = sel => page.evaluate(s => { const e = document.querySelector(s); if (!e) throw new Error('missing ' + s); e.scrollIntoView({ block: 'center' }); e.click(); }, sel);
  const tab = name => click('#tabs [data-tab="' + name + '"]');
  // Every animation still running once a page has arrived, with what it changes.
  const endless = () => page.evaluate(() => document.getAnimations().filter(a => a.playState === 'running').map(a => {
    const t = a.effect.target, props = [...new Set(a.effect.getKeyframes().flatMap(k => Object.keys(k)))].filter(k => !['offset', 'easing', 'composite', 'computedOffset'].includes(k));
    return { name: a.animationName || a.transitionProperty || '', where: (t.id ? '#' + t.id : t.tagName.toLowerCase() + '.' + [...t.classList].join('.')) + (a.effect.pseudoElement || ''), props, forever: a.effect.getTiming().iterations === Infinity };
  }));
  const blurred = () => page.evaluate(() => [...document.querySelectorAll('#view *')].filter(e => getComputedStyle(e).backdropFilter !== 'none' && e.getClientRects().length && !e.matches('.fab, .sheetwrap .sheet, .sheet, .dsheet, .bsheet')).map(e => e.tagName + '.' + e.className));
  const pages = [['today', () => tab('today')], ['log', () => tab('log')], ['food', async () => { await tab('log'); await click('#view [data-act="lpane"][data-id="food"]'); }],
    ['habits', () => tab('habits')], ['trends', () => tab('trends')], ['settings', async () => { await tab('today'); await click('#view [data-act="settings"]'); }]];
  for (const [name, go] of pages) {
    await go();
    await page.waitForTimeout(3900);
    const left = await endless();
    const heavy = left.filter(a => a.props.some(p => !CHEAP.has(p)) && (a.forever || !/^sk-spark|^sk-pop/.test(a.name)));
    assert.deepEqual(heavy, [], name + ': nothing still running after the arrival may repaint (background, filter, box-shadow, size)');
    assert.equal(await page.evaluate(() => document.getElementById('view').classList.contains('enter')), false, name + ': the arrival is over after 3.6 s');
    assert.deepEqual(await blurred(), [], name + ': nothing inside the page carries its own backdrop blur');
  }

  // One tap that adds or removes a block keeps every block that did not change (the header, the switches): Pick One on
  // Habits adds its card and used to draw the whole page again.
  await tab('habits'); await page.waitForTimeout(3900);
  await page.evaluate(() => [...document.getElementById('view').children].forEach((c, i) => { c.__mark = i; }));
  const before = await page.evaluate(() => document.getElementById('view').children.length);
  await click('#view [data-act="hdice"]');
  const swap = await page.evaluate(() => { const k = [...document.getElementById('view').children]; return { kept: k.filter(c => c.__mark !== undefined).length, now: k.length }; });
  assert.notEqual(swap.now, before, 'Pick One adds a block');
  assert.ok(swap.kept >= before - 2, 'Pick One keeps the blocks it did not change instead of drawing the page again (kept ' + swap.kept + ' of ' + before + ')');
  assert.equal(await page.evaluate(() => document.getElementById('view').classList.contains('enter')), false, 'an in-place render does not replay the arrival');

  // A fold the person opened stays open when something redraws it (0.93): Done on Habits.
  await tab('habits'); await page.waitForTimeout(300);
  await click('#view .hlist [data-act="htap"]');
  const fold = () => page.evaluate(() => document.getElementById('done-habits').open);
  await page.evaluate(() => { document.getElementById('done-habits').open = true; });
  await click('#view [data-act="hgentle"]');
  assert.equal(await fold(), true, 'the fold stays open after a tap elsewhere on the page');
  await click('#view [data-act="hgentle"]');
  assert.equal(await fold(), true, 'and after the next one');

  // A tap during the arrival: cards already rising keep rising instead of snapping into place.
  await tab('today'); await page.waitForTimeout(250);
  const rising = () => page.evaluate(() => [...document.getElementById('view').children].filter(c => c.getAnimations().some(a => a.animationName === 'sk-rise' && a.playState === 'running')).length);
  const r0 = await rising();
  assert.ok(r0 > 0, 'cards rise on arrival');
  await page.evaluate(() => { const b = document.querySelector('#view [data-ring]'); if (b) b.click(); });
  assert.ok(await page.evaluate(() => document.getElementById('view').classList.contains('enter')), 'an in-place render during the arrival keeps it going');
  assert.ok(await rising() > 0, 'cards that did not change are still rising after a tap during the arrival');
  await page.waitForTimeout(3900);

  // The keyboard: the page ends at its top, the tab bar steps aside, and the field is brought into view.
  await tab('today'); await click('#view [data-act="settings"]'); await page.waitForTimeout(400);
  await click('#view [data-act="xset"][data-id="you"]'); await page.waitForTimeout(400);
  const field = await page.evaluate(() => { const f = [...document.querySelectorAll('#view input:not([type=range]):not([type=checkbox]):not([type=radio]):not([hidden]), #view textarea')].filter(e => e.getClientRects().length && !e.closest('details:not([open])')).pop(); if (!f) return null; f.scrollIntoView({ block: 'end' }); f.focus(); return true; });
  assert.ok(field, 'a field to type in on Goals and units');
  await page.evaluate(() => Lumen.kb(320));
  await page.waitForTimeout(120);
  const kb = await page.evaluate(() => { const a = document.activeElement.getBoundingClientRect(), app = document.getElementById('app').getBoundingClientRect(), tabs = getComputedStyle(document.getElementById('tabs')).visibility; return { bottom: a.bottom, top: a.top, app: app.bottom, h: innerHeight, tabs }; });
  assert.ok(Math.abs(kb.app - (kb.h - 320)) <= 1, 'the page ends at the top of the keyboard: ' + JSON.stringify(kb));
  assert.ok(kb.bottom <= kb.h - 320 && kb.top >= 0, 'the field being typed in is above the keyboard: ' + JSON.stringify(kb));
  assert.equal(kb.tabs, 'hidden', 'the tab bar steps aside while typing');
  await page.evaluate(() => Lumen.kb(0));
  assert.equal(await page.evaluate(() => getComputedStyle(document.getElementById('tabs')).visibility), 'visible', 'the tab bar is back once the keyboard goes');
  assert.equal(await page.evaluate(() => Math.round(document.getElementById('app').getBoundingClientRect().bottom)), 852, 'the page fills the screen again');

  // 0.94: every sheet closes the same ways: a short drag settles back, a long one on the header closes, and so do Escape and Back.
  const sheets = [['the dice', async () => { await tab('habits'); await click('#view [data-act="hdice"]'); }], ['a score', async () => { await tab('today'); await click('#view [data-ring="sleep"]'); }], ['the plus on Log', async () => { await tab('log'); await click('#view .ll-plus'); }], ['a sheet from the foot of Log', async () => { await tab('log'); await click('#view .ll-foot [data-act="llkind"]'); }]];
  const open = () => page.evaluate(() => !!document.querySelector('.sheetwrap'));
  for (const [name, go] of sheets) {
    const drag = async dy => {
      const b = await page.evaluate(() => { const r = document.querySelector('.sheet .shead').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + 6 }; });
      await page.mouse.move(b.x, b.y); await page.mouse.down(); await page.mouse.move(b.x, b.y + dy / 2); await page.mouse.move(b.x, b.y + dy);
      const moved = await page.evaluate(() => document.querySelector('.sheet').style.transform); await page.mouse.up(); return moved;
    };
    await go(); await page.waitForTimeout(900);
    assert.equal(await drag(30), 'translateY(30px)', name + ': the sheet follows the finger');
    assert.equal(await open(), true, name + ': a short drag does not close it');
    await page.waitForTimeout(400); await drag(90);
    assert.equal(await open(), false, name + ': a drag down closes it');
    await go(); await page.keyboard.press('Escape'); assert.equal(await open(), false, name + ': Escape closes it');
    await go(); await page.evaluate(() => Lumen.back()); assert.equal(await open(), false, name + ': Back closes it');
    await go(); await page.evaluate(() => document.querySelector('.sheetwrap .dim').click()); assert.equal(await open(), false, name + ': a tap outside closes it');
    await go(); assert.equal(await page.evaluate(() => { const b = document.querySelector('.sheet .shead .sk-x'); const t = b.getAttribute('aria-label'); b.click(); return t; }), 'Close'); assert.equal(await open(), false, name + ': the X closes it');
  }

  // With the phone's animations off a sheet is in its place at once, and so is a page that arrives. The robot tester needs this too.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const moving = () => page.evaluate(() => document.getAnimations().filter(a => a.playState === 'running').map(a => (a.animationName || a.transitionProperty) + ' ' + a.effect.target.className));
  for (const t of ['log', 'habits', 'trends', 'today']) { await tab(t); assert.deepEqual(await moving(), [], t + ': still, with animations off'); }
  await tab('log'); await click('#view [data-act="fopen"][data-id="events"]');
  assert.deepEqual(await moving(), [], 'the sheet is still, with animations off');
  assert.ok(await page.evaluate(() => document.querySelector('.sheet').getBoundingClientRect().bottom <= innerHeight + 1), 'and in its place at once');

  assert.deepEqual(errors, [], 'no page errors');
  await page.close();
  console.log('Motion checks passed: no endless repaints, no blur inside pages, in-place taps, calm arrival, room for the keyboard, one way to close every sheet.');
} finally { await browser.close(); }
