// Real Chromium mobile viewport checks, using synthetic local data only.
// Run with Playwright installed: python3 -m http.server 8765 --directory assets/web &
// Then: node test/visual-check.mjs
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';

// CHROME=/path/to/chrome uses an installed browser instead of Playwright's own.
const browser = await chromium.launch({headless:true, executablePath: process.env.CHROME || undefined});
await mkdir('verify/visual', {recursive:true});
try {
  for (const width of [320, 393]) {
    const page = await browser.newPage({viewport:{width,height:width===320?720:852},isMobile:true,deviceScaleFactor:1,hasTouch:true});
    await page.clock.setFixedTime(new Date(2026, 11, 16, 8, 15));
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto('http://127.0.0.1:8765/', {waitUntil:'networkidle'});
    await page.evaluate(() => {
      const d = new Date(), day = LumenStore.localStamp(d).slice(0,10);
      const S = LumenStore.migrate({days:{},imports:[],sample:false,goals:{steps:8000,cal:400}});
      LumenParse.ingestFile(S.days, 'sample.json', JSON.stringify(LumenSample.make(day,40)));
      S.profile = {setupAt:d.toISOString(), wake:'07:00', bed:'22:30', floor:['meal','walk','breathe']};
      LumenStore.saveItem(S,'food',{name:'Overnight oats',qty:1,unit:'serving',kcal:380,protein:24,fav:true});
      LumenStore.saveItem(S,'supplement',{name:'Example supplement',tod:'morning',dose:1,unit:'tablet'});
      LumenStore.add(S,'food',{name:'Example lunch',kcal:400,protein:25},{at:day+'T12:00'});
      LumenStore.add(S,'caffeine',{name:'Coffee',mg:80},{at:LumenScore.addDays(day,-1)+'T09:00'});
      LumenStore.add(S,'water',{ml:350},{at:LumenScore.addDays(day,-1)+'T09:01'});
      localStorage.setItem('lumen.state',JSON.stringify(S));
    });
    await page.reload({waitUntil:'networkidle'});
    // Moonglass motion is slow on purpose (blocks rise over 1.1 s). Finish the one-off animations so each picture and
    // measurement shows where things land; the endless ones (stars, glare, shimmer) carry on.
    const settle = () => page.evaluate(() => document.getAnimations().forEach(a => { const t = a.effect && a.effect.getComputedTiming(); if (t && t.iterations !== Infinity) a.finish(); }));
    async function capture(name) {
      await page.waitForTimeout(300);
      await settle();
      const dimensions = await page.evaluate(() => {
        const v = document.querySelector('#view'), tabs = document.querySelector('#tabs');
        return {width:document.documentElement.clientWidth,root:document.documentElement.scrollWidth,
          view:v.clientWidth,content:v.scrollWidth,nav:tabs.getBoundingClientRect().width,text:v.innerText,
          overflow:[...v.querySelectorAll('*')].filter(e=>e.getBoundingClientRect().right>v.getBoundingClientRect().right+2 && !e.closest('.mchips')).slice(0,12).map(e=>({tag:e.tagName,cls:e.className?.baseVal??e.className,right:Math.round(e.getBoundingClientRect().right)}))};
      });
      await page.screenshot({path:'verify/visual/'+width+'-'+name+'.png'});
      assert.ok(dimensions.text.trim(),name+' rendered a blank view');
      assert.ok(dimensions.root <= dimensions.width+2,name+' overflows the viewport');
      assert.ok(dimensions.content <= dimensions.view+2,name+' overflows the content width: '+JSON.stringify({width:dimensions.view,content:dimensions.content,overflow:dimensions.overflow}));
      assert.ok(dimensions.nav <= dimensions.width+2,name+' overflows the tab bar');
    }
    const tab = name => page.locator('#tabs [data-tab="'+name+'"]').click();
    const fold = key => page.locator('[data-fold="'+key+'"] > summary').click();
    const act = async (name,id) => {
      const l = page.locator('#view [data-act="'+name+'"]'+(id?'[data-id="'+id+'"]':'')).first();
      return l.click();
    };
    await capture('today');
    // Today at phone size (0.85 Skyglass, layout A): Readiness leads in one card, Sleep and Movement share the row under it,
    // the check-in fits above the tabs, Settings is a header button, and there are four tabs.
    const first = await page.evaluate(() => {
      const box = s => { const e = document.querySelector(s); return e ? e.getBoundingClientRect() : null; };
      const a = box('.sk-hero[data-ring="readiness"]'), b = box('.sk-tiles [data-ring="activity"]'), c = box('.sk-tiles [data-ring="sleep"]'), q = box('.day-line .dl-row'), t = box('#tabs'), g = box('.chdr .gear'), v = box('#view');
      return {sameRow: !!a && !!b && !!c && Math.abs(b.top-c.top) < 2 && c.right <= b.left && b.right <= v.right && a.bottom <= c.top, action: !!q && q.top >= b.bottom && q.bottom <= t.top && !box('.quick'),
        folded: document.querySelectorAll('.today-fold, [data-fold="day"]').length === 0 && document.querySelectorAll('.day-line').length === 1, gear: !!g && g.width <= 48 && g.right <= v.right && g.top < a.top,
        moveBelow: !!b && b.top >= a.bottom, moveOnScreen: !!b && b.bottom < innerHeight, tabs: [...document.querySelectorAll('#tabs [data-tab]')].map(e => e.dataset.tab).join(),
        small: [...document.querySelectorAll('.sk-sub, .sk-say, .syncline')].every(e => parseFloat(getComputedStyle(e).fontSize) >= 13)};
    });
    assert.deepEqual(first, {sameRow:true, action:true, folded:true, gear:true, moveBelow:true, moveOnScreen:true, tabs:'today,log,trends', small:true}, 'Today first screen at '+width);
    // 0.96: Today has its own sky (two pictures at most, the lower one opaque), and one open number. No other tab has
    // the sky, and only Health has an open number too, for Longevity. 0.102 (Duskfall 2.1): every card on every tab is the one card, and only the tab bar blurs.
    const glass = () => page.evaluate(() => {
      const v = document.querySelector('#view'), pics = [...v.querySelectorAll('.sk-sky img')], bar = getComputedStyle(document.querySelector('#tabs'));
      const cards = [...v.querySelectorAll('.glass:not(.pin-history > summary), .nstep, .duenow')].filter(e => !e.parentElement.closest('.glass, .nstep, .duenow'));
      const one = c => c.backgroundImage.includes('214, 226, 255') && c.boxShadow.includes('0.13) 0px 0px 0px 1px inset') && c.boxShadow.split('rgba').length === 5 && c.borderTopLeftRadius === '22px';
      const isCard = e => { const c = getComputedStyle(e); return one(c) && c.backdropFilter === 'none'; };
      return {sky: pics.map(e => e.getAttribute('src')), opaque: !pics.length || getComputedStyle(pics[0]).opacity === '1', loaded: pics.every(e => e.complete && e.naturalWidth === 824),
        numbers: document.querySelectorAll('.sk-gnum').length, wrong: cards.filter(e => !isCard(e)).map(e => e.className).concat(one(bar) && bar.backdropFilter.includes('blur(20px)') ? [] : ['tabs'])};
    });
    await settle();
    // 8:15 AM is between sunrise and morning.
    assert.deepEqual(await glass(), {sky:['img/sky-sunrise.webp','img/sky-morning.webp'], opaque:true, loaded:true, numbers:1, wrong:[]}, 'Today has the sky at '+width);
    for (const t of ['log','trends']) { await tab(t); await settle(); assert.deepEqual(await glass(), {sky:[], opaque:true, loaded:true, numbers:t === 'trends' ? 1 : 0, wrong:[]}, t+' has no sky at '+width); }
    // The light follows the clock without a redraw, and Night mode's own hour has no say in it.
    await tab('today');
    // The old sky stays up until the next picture has loaded, so each step gets time to change before it is read.
    const sky = async () => (await glass()).sky.map(x => x.slice(8, -5)).join();
    const at = async (h, m, want) => {
      await page.clock.setFixedTime(new Date(2026, 11, 16, h, m)); await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
      let now = await sky();
      for (let i = 0; i < 50 && now !== want; i++) { await page.waitForTimeout(100); now = await sky(); }
      assert.equal(now, want, 'the sky at '+h+':'+String(m).padStart(2,'0'));
    };
    for (const [h, m, want] of [[4,59,'far'],[6,30,'sunrise'],[9,0,'morning'],[13,0,'midday'],[15,59,'midday,far'],[16,0,'far'],[0,0,'far'],[8,15,'sunrise,morning']]) await at(h, m, want);
    // The whole week is on each tile: seven letters, no wider than their bars, and the tile's line is never cut off.
    assert.ok(await page.evaluate(() => [...document.querySelectorAll('.sk-tile')].every(t => t.querySelectorAll('.sk-wk em').length === 7 && [t, ...t.querySelectorAll('.sk-sub, .sk-wk')].every(e => e.scrollWidth <= e.clientWidth + 1))), 'the tiles hold their week at '+width);
    await tab('today'); await settle();
    // One search from the header: it opens focused, narrows as you type, and Cancel returns to Today.
    await act('au-jump');
    assert.ok(await page.locator('#jq').evaluate(el => document.activeElement === el));
    await page.locator('#jq').fill('sleep'); await capture('search');
    assert.ok(await page.locator('#jlist [data-act="au-go"]').count() >= 2);
    await act('au-close');
    await page.locator('#tabs [data-tab="log"]').click({delay:550});
    await capture('quick-log'); assert.equal(await page.locator('.ll-sheet #event-search').count(),1); await page.locator('.ll-sheet .sk-x').click();
    await act('llopen','tools'); await act('lltime'); await capture('timeline'); await act('au-close');
    // Discoveries has one way in, from What affects you. The workout recap opens from Look back.
    await tab('trends'); await act('bsheet','more'); await capture('health-more'); await act('vmoves'); await act('au-discover'); await capture('discoveries'); await act('au-close');
    await tab('trends'); await act('bsheet','more'); await act('vtab','back'); await act('au-week'); await capture('weekly-recap'); await tab('today');
    await page.locator('.sk-tiles [data-ring="activity"]').click();
    assert.match(await page.locator('#view .shead').textContent(), /Movement/, 'Movement score opens directly');
    // 0.150: one Movement page. Calories, steps and the week open in place.
    await page.locator('#view summary',{hasText:'This week and more'}).click(); await capture('today-movement');
    assert.match(await page.locator('#view').innerText(), /Cardio this week/i, 'the week opens in place');
    await page.locator('#view .shead [data-act="bclose"]').click();
    await tab('trends'); await page.locator('.hl-long').click(); await capture('roadmap');
    assert.equal(await page.locator('.ro-now').count(),1,'one thing leads');
    assert.ok(await page.evaluate(()=>document.querySelector('.ro-page').getBoundingClientRect().bottom<=innerHeight+2||innerHeight<800||parseFloat(getComputedStyle(document.documentElement).fontSize)>17),'the roadmap fits one screen');
    await act('mroadmore');
    for (const k of ['try','fit','blood','later','parts']) await act('mroadfold',k);
    await capture('roadmap-open');
    await act('mroadstep'); await capture('roadmap-step');
    assert.equal(await page.locator('.lr-days span').count(),7);
    await act('mback'); await act('mback'); await act('mroadset'); await capture('roadmap-settings');
    await act('mback'); await act('mroadmore'); await act('mroadfold','fit'); await act('mroadfit'); await capture('fitness-check'); await act('mback');
    await act('mback'); await act('mback'); await act('settings'); await capture('settings');
    // The More row fits inside its own card.
    assert.ok(await page.evaluate(() => { const r = document.querySelector('#setmore > summary').getBoundingClientRect(), c = document.querySelector('.setmore').getBoundingClientRect(); return r.top >= c.top && r.bottom <= c.bottom; }), 'More in Settings is not cut off at '+width);
    // Every Settings page at phone size: nothing spills sideways, and each title fits on one line.
    for (const k of ['you','mode','floor','away','alerts','wind','ring','food','export','aishare','hidden','about']) {
      // The rarely used pages sit under More, which stays open on the way back.
      if (k==='mode') { await page.locator('#setmore > summary').click(); await capture('settings-more'); }
      await act('xset',k); await capture('settings-'+k);
      assert.ok(await page.evaluate(() => { const h = document.querySelector('.sethdr h1'); return !!h && h.getBoundingClientRect().height <= parseFloat(getComputedStyle(h).lineHeight) * 1.5; }), 'the '+k+' Settings title fits on one line at '+width);
      await act('setback');
    }
    await act('setback');
    await tab('today');
    // Last night's numbers open from the Sleep score, and the night's timing sits with them.
    await page.locator('.sk-tiles [data-ring="sleep"]').click(); await capture('sleep-sheet');
    await act('mopen','all'); await page.locator('.night-context summary').click(); await capture('last-night');
    await act('vmoves'); await capture('compare-nights');
    await act('vback');
    assert.equal(await page.locator('.night-context').count(),1,'comparing nights returns to the night\'s numbers');
    await act('mback');
    await act('qstart','morning');
    await capture('morning');
    // The gratitude journal is the first question, whole and in view; the questions fill the screen, with no tab bar.
    const quizFits = () => page.evaluate(() => { const s=document.querySelector('#review-scroll'), a=document.querySelector('.review-actions').getBoundingClientRect();
      return s.scrollWidth<=s.clientWidth+1 && s.getBoundingClientRect().bottom<=a.top+1 && a.bottom<=innerHeight && getComputedStyle(document.getElementById('tabs')).display==='none'; });
    assert.ok(await page.evaluate(()=>[0,1,2].every(i=>{const r=document.getElementById('q-g'+i).getBoundingClientRect();return r.height>=44 && r.width>200 && r.bottom<document.querySelector('.review-actions').getBoundingClientRect().top;})),'three good things in view at '+width);
    assert.ok(await quizFits(),'morning question 1 fits at '+width);
    const question = t => page.locator('.ck-ask',{hasText:t}).waitFor();
    await act('qnext'); await question('energy'); await capture('morning-energy');
    assert.equal(await page.locator('.ck-opt[aria-pressed="true"]').count(),0,'nothing is picked for you');
    assert.ok(await page.evaluate(()=>{const s=document.querySelector('#review-scroll');return s.scrollHeight<=s.clientHeight+30;}),'all five answers in view at '+width);
    await act('qpick','energy:1'); await question('stressed'); await act('qpick','stress:1'); await question('sleep');
    await act('qpick','slept:2'); await question('trouble');
    await act('qpick','night:falling asleep'); await question('Sore');
    await act('qpick','soreAt:back'); await act('qpick','soreAt:legs'); await capture('morning-sore');
    assert.equal(await page.locator('.ck-opt.on').count(),2,'sore places can be combined, and wait for Continue');
    await act('qnext'); await question('kind of day');
    await capture('morning-gear');
    assert.ok(await quizFits(),'the last morning question fits at '+width);
    await page.locator('[data-feel="words"] summary').click();
    await act('feelmood','4'); await act('fcitag','Content');
    await capture('morning-words');
    await act('qnext');
    await capture('today-after-morning');
    assert.equal(await page.locator('.dl-step > summary').count(), 1);
    await page.locator('.dl-step > summary').click();
    assert.ok(await page.locator('.dl-step .stepact').isVisible());
    await page.locator('.dl-step > summary').click();
    // A saved check-in is edited from its Log entry.
    await tab('log'); await act('lldone');
    await page.locator('.ll-row').filter({hasText:'Check-in'}).first().click();
    await act('qnext'); await question('energy');
    assert.equal(await page.locator('.ck-opt.on').textContent(),'Drained');
    await act('qpick','energy:2'); await question('stressed');
    await act('qquick');
    const mornings=await page.evaluate(()=>JSON.parse(localStorage.getItem('lumen.state')).log.filter(e=>e.src==='morning'));
    assert.equal(mornings.length,1);
    assert.deepEqual([mornings[0].energy,mornings[0].stress,mornings[0].score,mornings[0].night,mornings[0].soreAt],[2,1,4,'falling asleep',['back','legs']]);
    // Before its hour the evening review is not on Today. More, on Log, starts it early.
    await tab('today');
    assert.equal(await page.locator('#view [data-act="qstart"]').count(),0,'no check-in or review rows on Today once the morning is done');
    await tab('log'); await act('llopen','tools');
    await act('llpage','qreview|'+await page.evaluate(()=>LumenHabits.today(JSON.parse(localStorage.getItem('lumen.state')))));
    await capture('evening-review');
    assert.ok(await page.evaluate(()=>{
      const scroll=document.querySelector('#review-scroll'), actions=document.querySelector('.review-actions').getBoundingClientRect();
      return scroll.getBoundingClientRect().bottom<=actions.top+1 && actions.bottom<=innerHeight &&
        scroll.scrollWidth<=scroll.clientWidth+2;
    }), 'review fields must not overlap the footer or the navigation');
    const open = name => page.locator('[data-review="'+name+'"] > summary').click();
    await open('dayword'); await act('qdayword','Steady'); await open('helped'); await act('qhelped','Walk');
    assert.equal(await page.locator('[data-act="qhelped"].on').count(),1);
    await open('more'); await capture('review-more');
    assert.equal(await page.evaluate(()=>getComputedStyle(document.getElementById('fade')).display),'none');
    await open('feeling');
    await page.locator('#ci-energy').fill('4'); await page.locator('#ci-stress').fill('4'); await capture('evening-feelings');
    await open('demand'); await act('qdemand','4');
    await open('who'); await page.locator('#q-people').fill('Sam, Jo, sam');
    await act('qaddperson');
    await page.locator('[data-review="pins"] summary').click();
    await act('qpinperson','Jo');
    await page.locator('[data-review="duration"] summary').click();
    await act('qsocial','60');
    await capture('evening-people');
    assert.equal(await page.locator('[data-act="qperson"]').count(),2);
    await open('line'); await page.locator('#q-line').fill('A busy day');
    // The food gap adds food; the entries under More details open the day's log.
    await open('meals'); await page.locator('[data-review="meals"] [data-act="qcorrect"]').click();
    assert.equal(await page.locator('[data-act="qreview"]').count(),1);
    await page.reload({waitUntil:'networkidle'});
    await tab('log'); await act('llopen','days');
    await capture('days'); await page.locator('.ll-sheet .sk-x').click();
    const active=await page.evaluate(()=>LumenHabits.today(JSON.parse(localStorage.getItem('lumen.state'))));
    await act('qreview',active);
    assert.equal(await page.locator('#q-line').inputValue(),'A busy day');
    await act('qnext');
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('lumen.state')).log.filter(e=>e.src==='review' && e.type==='note').length),1);
    const state=await page.evaluate(()=>JSON.parse(localStorage.getItem('lumen.state')));
    const review=state.log.find(e=>e.src==='review' && e.type==='note');
    assert.deepEqual(review.people,['Sam','Jo']);
    assert.ok(state.log.some(e=>e.src==='evening' && e.stress===4 && e.energy===4 && e.score==null));
    assert.equal(review.socialMin,60);
    assert.deepEqual(state.profile.pinnedPeople,['Jo']);
    // 0.37: Day mode lives in the Movement sheet (and Settings), no longer as a tile on Today.
    const moveSheet = async () => { await page.locator('.sk-tiles [data-ring="activity"]').click(); const week = page.locator('#view summary',{hasText:'This week and more'}); if (!await week.evaluate(e => e.parentElement.open)) await week.click(); };
    await moveSheet(); await act('bsheet','mode'); await act('mmode','rest'); await capture('rest-day');
    await moveSheet(); await act('bsheet','mode'); await act('mmode','focus');
    await tab('log'); await capture('log');
    assert.equal(await page.locator('.ll-foot button[aria-label]').count(),5);
    await act('fopen','events'); await act('lpins');
    for (const term of ['Water','Overnight oats','Treadmill','Coffee']) {
      await page.locator('#pin-search').fill(term);
      await page.locator('#pin-results button').filter({hasText:term}).first().click();
    }
    await page.locator('[data-amount="0"]').fill('12');
    await capture('pin-editor');
    await page.locator('.pin-grip').first().dragTo(page.locator('.pin-grip').nth(1));
    await act('lpinsave'); await act('fopen','events'); await capture('log-pinned');
    assert.deepEqual((await page.locator('.ll-taps .chip').allTextContents()).map(t=>t.match(/^(Overnight oats|Water|Treadmill|Coffee)/)?.[0]),['Overnight oats','Water','Treadmill','Coffee']);
    assert.match(await page.locator('.ll-taps .chip').nth(1).textContent(),/12 fl oz/);
    await page.locator('.ll-sheet .sk-x').click(); await act('llopen','days');
    const previous=await page.evaluate(d=>LumenScore.addDays(d,-1),active);
    await act('llday',previous);
    await act('qreview',previous);
    await capture('previous-evening'); await open('more');
    await open('duration');
    await act('qsocial','30'); await act('qnext');
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('lumen.state')).quizDone.evening),active);
    // With the evening review saved, Today says the day is done and keeps the scores and progress above it.
    await tab('today'); await capture('today-done');
    assert.match(await page.locator('.dl-done').textContent(), /Done for today/);
    assert.equal(await page.locator('.dl-step, .dl-row.ring').count(),0);
    // 0.150: the tile says one word, and the calories wait inside.
    assert.match(await page.locator('.sk-tiles [data-ring="activity"] .sk-sub').textContent(), /^(On track|Nearly there|Room to add)$/);
    await tab('log');
    if (await page.locator('#view [data-act="llstepday"][data-id="1"]').isEnabled()) await act('llstepday','1');
    await act('lpane','food'); await capture('food-diary');
    assert.match(await page.locator('#view .qgrp .small').first().textContent(), /400\s*kcal/);
    // 0.92: Search and Scan lead the Food page; a phone that never chose gets the plain list, with Meals one tap away.
    assert.equal(await page.locator('.fd-quick [data-act="lzfind"]').count(),1);
    assert.equal(await page.locator('.fd-quick [data-act="lzscan"]').count(),1);
    assert.equal(await page.locator('.diary-meal .addb[data-act="lmealadd"]').count(),0);
    await fold('food:times'); await act('lzmode','meals'); await capture('food-diary-meals');
    // One + per meal; since 0.89 the empty meal of this hour also offers Search among its one-tap chips.
    assert.equal(await page.locator('.diary-meal .addb[data-act="lmealadd"]').count(),4);
    assert.equal(await page.locator('.diary-meal.fd-now .fd-chips [data-act="lmealadd"][data-id="breakfast"]').count(),1);
    await act('lmealadd','lunch'); await capture('food');
    await act('fflist','saved');
    await act('ffedit'); await capture('edit-food-favorites');
    await act('ffstar'); await act('ffstar'); await act('ffedit');
    assert.equal(await page.locator('.food-picks img').count(),0);
    await page.getByRole('button',{name:'Add Overnight oats',exact:true}).click();
    await act('ffundo');
    await act('fback'); await act('lpane','all');
    const addEvent = () => act('fopen','events'), kind = async k => { await addEvent(); await act('llkinds'); await page.locator('.ll-tile[data-id="'+k+'"]').click(); };
    await addEvent(); await capture('add-event'); assert.equal(await page.locator('.ll-tile').count(),8); await act('llkinds');
    assert.deepEqual(await page.locator('.ll-tile').allTextContents(),
      ['Food','Drinks','Supplements','Exercise','Lifting','Blood pressure','Weight','Body number','Body size','Symptom','Check in','Tag','Bathroom','Journal','Care','Breathe','Sexual health']);
    // Each sheet over the page, at this width. The boxes of a sheet stay above its Save.
    for (const [kind, name] of [['food','Food'],['drink','Drinks'],['supp','Supplements'],['move','Exercise'],['bp','Blood pressure'],['weight','Weight'],['num','Body number'],['size','Body size'],['symptom','Symptom'],['tag','Tag'],['bath','Bathroom']]) {
      await page.locator('.ll-tile[data-id="'+kind+'"]').click(); await capture('sheet-'+kind);
      assert.equal(await page.locator('.ll-sheet .shead > b').textContent(),name);
      assert.ok(await page.evaluate(()=>{ const s=document.querySelector('.ll-sheet').getBoundingClientRect(); return s.top>=0 && s.bottom<=innerHeight+1 && s.left>=0 && s.right<=innerWidth+1; }),name+' sheet is on the screen at '+width);
      await act('llback');
    }
    await page.locator('.ll-tile[data-id="bp"]').click(); await page.locator('#ll-sys').fill('121'); await page.locator('#ll-dia').fill('77'); await act('llbp');
    if (!await page.locator('.ll-rows').count()) await act('lldone');
    assert.match(await page.locator('.ll-rows').textContent(),/Blood pressure121\/77/);
    // The Undo message leaves the symbols at the foot free, and the first tap after typing a fix lands.
    assert.ok(await page.evaluate(()=>[...document.querySelectorAll('.ll-foot button')].every(b=>{ const r=b.getBoundingClientRect(), at=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2); return b.contains(at); }) && document.querySelector('#toast').classList.contains('on')),'the message covers nothing at the foot at '+width);
    await page.locator('.ll-row').filter({hasText:'Blood pressure'}).first().click(); await page.locator('#ll-sys').click(); await page.locator('#ll-sys').fill('124');
    { const x=await page.locator('.ll-sheet .sk-x').boundingBox(); await page.mouse.move(x.x+x.width/2,x.y+x.height/2); await page.mouse.down(); await page.waitForTimeout(60); await page.mouse.up(); }
    assert.equal(await page.locator('.ll-sheet').count(),0,'one tap on the X closes a sheet that was typed in');
    if (!await page.locator('.ll-rows').count()) await act('lldone');
    assert.match(await page.locator('.ll-rows').textContent(),/Blood pressure124\/77/);
    await page.locator('.ll-row').filter({hasText:'Blood pressure'}).first().click(); await page.locator('#ll-sys').fill('130'); await page.locator('#ll-dia').click();
    await page.locator('#toast button').click(); assert.equal(await page.locator('#ll-sys').inputValue(),'124','Undo puts the old number back in its box');
    await page.locator('.ll-sheet .sk-x').click();
    await kind('food'); await act('llpage','fopen|food'); await capture('food-form');
    // A long search wraps inside its card: capture() fails when the page grows wider than the phone.
    await page.locator('#lf-q').fill('grilled chicken burrito bowl with brown rice and black beans'); await page.waitForTimeout(500);
    await capture('food-long-search');
    await page.locator('#lf-q').fill(''); await page.waitForTimeout(500);
    await act('fback'); await kind('supp'); await act('llpage','fopen|supp'); await capture('supplements');
    await act('fwhen');
    assert.equal(await page.locator('#lf-day').count(),1,'supplement date picker duplicated');
    assert.equal(await page.locator('#lf-at').count(),1,'supplement time picker duplicated');
    await capture('supplement-time');
    await act('fback'); await kind('checkin'); await capture('checkin-sheet');
    // A tap in the middle of a slider that isn't set gives it that answer, with a mouse or a finger, and the next joins it.
    await page.locator('#ci-energy').click(); await page.locator('#ci-stress').click({position:{x:12,y:10}}); await page.waitForTimeout(450);
    assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('lumen.state')).log.filter(e=>e.type==='mood').slice(-1).map(e=>[e.energy,e.stress])[0]),[3,1],'two taps save a check-in');
    // Beside Undo, a tap goes through to the page behind the sheet and closes it.
    { const t=await page.locator('#toast').boundingBox(); await page.mouse.click(t.x+14,t.y+t.height/2); assert.equal(await page.locator('.ll-sheet').count(),0,'a tap beside Undo closes the sheet'); }
    await kind('checkin'); await act('llcimore'); await capture('checkin');
    await act('fcisore','3'); await act('fcisave');
    await page.waitForTimeout(450);
    assert.ok(await page.evaluate(()=>JSON.parse(localStorage.getItem('lumen.state')).log.some(e=>e.type==='mood'&&e.sore===3)),'standalone soreness was not saved');
    // Recurring tags: set up, changed and stopped in the sheets.
    await kind('tag'); await act('llopen','rtags'); await act('llopen','rtadd'); await capture('recurring-add'); await page.locator('#ll-rq').fill('mouth'); await act('llrtadd','Mouth tape'); await act('llrtmin','30'); await act('llrthome'); await capture('recurring-tag');
    await act('llback'); await capture('recurring-tags'); await act('llopen','rtag|Mouth tape'); await act('llrtstop'); await act('llshut');
    await kind('tag'); await act('llpage','ltag');
    await page.locator('#tag-name').fill('Earplugs');
    await act('ltagset','yes'); await act('ltagfocus','Earplugs'); await capture('tag-one'); await fold('tag:rule'); await act('ltagrule','recurring');
    await act('ltagunpick','*');
    await capture('tag-rules');
    await act('ltagexception','Earplugs');
    await act('ltagexception','Earplugs');
    await act('ltagback');
    await kind('lift'); await capture('lifting'); await act('fback'); await kind('move'); await act('lldet'); await act('llpage','fopen|move'); await capture('movement');
    await act('fmedit'); await capture('movement-edit'); await act('fmedit');
    await fold('mv:past'); await capture('movement-past');
    // Care, through Add event and Other, with real taps and typing at phone size.
    await act('fback'); await kind('care'); await capture('care');
    await act('fkgo','oral'); await act('fkostep','floss'); await page.locator('#ck-note').fill('Synthetic note'); await capture('care-oral');
    assert.ok(await page.evaluate(() => [...document.querySelectorAll('.chips.steps .chip')].every(e => e.getBoundingClientRect().height >= 44)), 'oral-care steps are full-size touch targets at '+width);
    await act('fksave');
    await act('fkgo','eye'); await act('fkside','left'); await act('fkeye','drops'); await act('fkeyesym','Dryness'); await capture('care-vision');
    assert.ok(await page.evaluate(() => { const t = [...document.querySelectorAll('#view .tiles .tile')].map(e => e.getBoundingClientRect()); return t.length === 2 && Math.abs(t[0].top-t[1].top) < 2 && t[0].right <= t[1].left; }), 'eye drops and warm compress sit side by side at '+width);
    await act('fback');
    await act('fkgo','skin'); await act('fkskedit'); await page.locator('#ck-step').fill('Vitamin C'); await act('fkskadd'); await capture('care-skin-routine');
    await act('fksksave'); await act('fkskstep','1'); await page.locator('#ck-note').fill('Mild redness'); await capture('care-skin');
    await act('fksave');
    await act('fkgo','symptom'); await page.locator('#ck-name').fill('Jaw tightness'); await act('fksev','1');
    assert.equal(await page.locator('#ck-name').inputValue(),'Jaw tightness','a typed symptom survives a tap on a chip');
    await capture('care-symptom'); await act('fksave');
    await act('fkgo','labs'); await act('fklabadd');
    await page.locator('#lf-name').fill('ApoB'); await page.locator('#lf-value').fill('82.0'); await page.locator('#lf-unit').fill('mg/dL'); await page.evaluate(() => { const m = document.querySelector('#logform details.more'); if (m) m.open = true; }); await page.locator('#lf-reference').fill('<90'); await page.locator('#lf-method').fill('Example lab, fasting');
    await capture('care-lab-form'); await act('lsave'); await capture('care-labs');
    await act('fback'); await act('fkgo','exams'); await act('fkexamadd'); await page.locator('#ck-title').fill('Annual eye exam'); await act('fkexkind','prescription');
    assert.equal(await page.locator('#ck-title').inputValue(),'Annual eye exam','a typed title survives picking the kind');
    await page.locator('#ck-rx-right-sph').fill('-1.25'); await page.locator('#ck-rx-right-cyl').fill('-0.50'); await page.locator('#ck-rx-right-axis').fill('090'); await page.locator('#ck-rx-left-sph').fill('-1.00'); await page.locator('#ck-rx-pd').fill('63');
    await capture('care-record-form');
    assert.ok(await page.evaluate(() => [...document.querySelectorAll('.rxrow input')].every(e => e.getBoundingClientRect().width >= 44)), 'prescription boxes are wide enough to type in at '+width);
    await act('fksave'); await capture('care-history');
    await act('fback'); await act('fback'); await capture('log-with-care');
    const careLog = await page.evaluate(() => JSON.parse(localStorage.getItem('lumen.state')));
    const kinds = t => careLog.log.filter(e => e.type === t && !e.del);
    assert.deepEqual(kinds('oral').map(e => [e.steps.join(), e.note]), [['brush,floss','Synthetic note']]);
    assert.deepEqual(kinds('eye').map(e => [e.care, e.side]), [['drops','left']]);
    assert.deepEqual(kinds('symptom').map(e => e.name).sort(), ['Dryness','Jaw tightness']);
    assert.deepEqual(kinds('skin').map(e => [e.routine === 'morning' || e.routine === 'evening', e.steps.length, e.skipped.length, e.note]), [[true,3,1,'Mild redness']]);
    assert.deepEqual(kinds('metric').filter(e => e.name === 'ApoB').map(e => [e.value, e.entered, e.unit, e.reference, e.method]), [[82,'82.0','mg/dL','<90','Example lab, fasting']]);
    assert.deepEqual(kinds('exam').map(e => [e.kind, e.title, e.rx.right.axis, e.rx.left.sph, e.rx.pd]), [['prescription','Annual eye exam','090','-1.00','63']]);
    await tab('today');
    assert.ok(await page.evaluate(() => !/Oral care|Eye drops|Skincare|Jaw tightness|Annual eye exam/.test(document.querySelector("#view").textContent)), 'nothing from Care is on Today at '+width);
    await tab('trends'); await capture('trends'); const phone = page.viewportSize();
    // Eight subjects and More, three across and all the same size, with nothing cut off, and no scrolling to reach them.
    const allFit = sel => page.evaluate(sel => { const L = [...document.querySelectorAll(sel)]; return L.length && L.every(e => e.getBoundingClientRect().height >= 44 && e.scrollWidth <= e.clientWidth+1 && e.getBoundingClientRect().right <= innerWidth); }, sel);
    assert.ok(await allFit('.hl-grid > button') && await page.locator('.hl-grid > button').count() === 9, 'Health lists its subjects at '+width);
    assert.ok(await page.evaluate(() => { const r = [...document.querySelectorAll('.hl-grid > button')].map(e => e.getBoundingClientRect()), dock = document.querySelector('#tabs').getBoundingClientRect().top; return new Set(r.map(x => Math.round(x.left))).size === 3 && new Set(r.map(x => Math.round(x.width)+'x'+Math.round(x.height))).size === 1 && r.every(x => x.bottom <= dock); }), 'the tiles are three across, all alike and above the tabs at '+width);
    // A wide phone (Pixel 9 is 412) keeps three across too: a fourth left More alone in a row of its own.
    for (const w of [412,430]) { await page.setViewportSize({width:w,height:844}); assert.equal(await page.evaluate(() => new Set([...document.querySelectorAll('.hl-grid > button')].map(e => Math.round(e.getBoundingClientRect().left))).size), 3, 'the tiles are three across at '+w); }
    await page.setViewportSize(phone);
    await act('bsheet','more'); assert.ok(await allFit('.sheet .ql .qr'), 'More fits at '+width); await page.locator('#view .shead [data-act="bclose"]').click();
    for (const k of ['sleep','heart','bp','move','fit','food','body','labs','mind','priv']) {
      if (k === 'mind' || k === 'priv') await act('bsheet','more');
      await act('vtopic',k); await capture('health-'+k);
      assert.ok(await page.evaluate(() => [...document.querySelectorAll('#view .card, #view .hl-read, #view .hl-days button, #view .hl-ways button, #view .qr, #view .qf > summary, #view .hl-next button')].every(e => getComputedStyle(e).display === 'inline' || e.scrollWidth <= e.clientWidth+1)), 'nothing spills on the '+k+' page at '+width);
      await act('vback');
    }
    await tab('trends'); await act('bsheet','more'); await act('vtab','help'); await capture('trends-help');
    assert.ok(await page.evaluate(() => [...document.querySelectorAll('.pt-card, .pt-card *')].every(e => getComputedStyle(e).display === 'inline' || e.matches('.hl-i') && e.scrollWidth <= e.clientWidth+11 /* its tap area reaches into the padding */ || e.scrollWidth <= e.clientWidth+1)), 'no card under What would help spills at '+width);
    await tab('trends'); await act('vtopic','heart'); await fold('reads:heart'); await page.locator('.hl-read').first().click(); await act('vback');
    assert.ok(await page.evaluate(() => document.querySelector('[data-fold="reads:heart"]').open), 'the readings are still open after going into one and back at '+width); await fold('reads:heart');
    await tab('trends'); await act('vtopic','sleep'); await act('vpts','sleep'); await capture('trends-points-sheet');
    assert.ok(await page.evaluate(() => { const r = [...document.querySelectorAll('.pt-part')]; return r.length >= 3 && r.every(e => e.scrollWidth <= e.clientWidth+1); }), 'the points of a score are listed at '+width);
    await page.locator('#view .shead [data-act="vpts"]').click();
    await tab('trends'); await act('bsheet','more'); await act('vtab','back'); await act('vusual'); await capture('trends-usual');
    assert.ok(await page.evaluate(() => document.querySelectorAll('.sk-sleep').length === 1 && document.querySelectorAll('.week-view [data-act="vweek"]').length === 3), 'this week against your usual keeps its three areas at '+width);
    for (const key of ['total','hrv','activeCal']) {
      await act('vweek',key); await capture('week-'+key);
      // Each week page: a verdict in words, seven bars with the usual drawn across, and a number under every bar that fits its column.
      assert.match(await page.locator('.verdict').first().textContent(), /vs your usual|About the same as your usual/);
      assert.match(await page.locator('.wkb-key').first().textContent(), /^Your usual, /);
      assert.ok(await page.evaluate(() => [...document.querySelectorAll('.wkb')].every(c => {
        const bars = c.querySelectorAll('.wkb-plot i').length, foot = [...c.querySelectorAll('.wkb-foot span')], line = c.querySelector('.wkb-plot em');
        return bars === 7 && foot.length === 7 && !!line && foot.every(f => [...f.children].every(e => e.scrollWidth <= e.clientWidth+1));
      })), 'seven labelled bars and the usual line on the '+key+' week page at '+width);
      await act('vback');
    }
    await tab('trends'); await act('vtopic','sleep');
    await act('vopen','sleep:total'); await act('vrange','30');
    // One chart, whole, with its lengths of time and its two questions above the dock.
    const chartFits = () => page.evaluate(() => {
      const dock = document.querySelector('#tabs').getBoundingClientRect().top, c = document.querySelectorAll('.mhero .tchart'), v = document.querySelector('.mhero .mbig'), r = [...document.querySelectorAll('[data-act="vrange"]')];
      return c.length === 1 && v.getBoundingClientRect().bottom <= c[0].getBoundingClientRect().top && c[0].getBoundingClientRect().bottom < dock &&
        r.length === 4 && r.every(e => e.getBoundingClientRect().height >= 40 && e.scrollWidth <= e.clientWidth+1);
    });
    assert.ok(await chartFits(), 'the number and the entire chart fit on screen at '+width);
    // Exercise visible controls, including search and the chart's return path.
    await tab('trends'); await act('bsheet','more'); await act('vbrowse'); await page.locator('#tq').click();
    assert.ok(await page.locator('#tq').evaluate(el => document.activeElement === el));
    await page.locator('#tq').fill('heart'); await capture('trends-search');
    assert.ok(await page.evaluate(() => document.activeElement && document.activeElement.id === 'tq' && document.querySelectorAll('#tlist .trow').length >= 2 && !document.querySelector('#tlist .pn')), 'search keeps the cursor and narrows the list at '+width);
    await act('vopen','recovery:rhr');
    assert.equal(await page.locator('.fhdr h2').textContent(), 'Resting heart rate', 'a found metric becomes the chart at '+width);
    await tab('trends'); await act('bsheet','more'); await act('vbrowse'); await act('vgrp','move'); await capture('trends-browse');
    assert.ok(await page.evaluate(() => [...document.querySelectorAll('.trow, .pn, .mgh')].every(e => e.scrollWidth <= e.clientWidth+1)), 'no metric row spills sideways at '+width);
    await act('vopen','activity:steps'); await capture('trends-movement');
    const picked = () => page.locator('.mchart [aria-pressed="true"]').getAttribute('data-id');
    assert.equal(await picked(), '30', 'a number opens on 30 days');
    await act('vback'); await act('vopen','recovery:hrv');
    await act('vrange','90'); assert.equal(await picked(), '90', 'a longer range can be chosen at '+width); assert.ok(await chartFits(), 'the 90 day chart fits on screen at '+width);
    await act('vback');
    await page.locator('.pn[data-id="recovery:hrv"]').click(); await capture('trends-area');
    assert.ok(await chartFits(), 'a chart opened from the list fits on screen at '+width);
    assert.match(await page.locator('.mhero .hl-i').textContent(), /Heart rate variability/, 'the chart says what its number is at '+width);
    // Seven weekday columns inside their card, wide enough to read.
    await page.locator('[data-fold="hist:week"] > summary').click();
    assert.ok(await page.evaluate(() => { const d = document.querySelector('.ex-week'), c = d.closest('.card').getBoundingClientRect(), b = [...d.querySelectorAll('.pt-cols > div, .wkbars > div')].map(e => e.getBoundingClientRect()); return b.length === 7 && b.every(r => r.left >= c.left-1 && r.right <= c.right+1 && r.width >= 20); }), 'the weekday bars sit inside the card at '+width);
    await tab('trends'); await act('bsheet','more'); await act('vbrowse'); await act('vopen','sleep:total');
    assert.equal(await page.locator('.fhdr h2').textContent(), 'Time asleep');
    await act('vaffects'); await capture('trends-affects'); await act('vback');
    assert.equal(await page.locator('.fhdr h2').textContent(), 'Time asleep');
    await tab('trends'); await act('bsheet','more'); await act('vbrowse'); await act('vgrp','heart');
    await page.locator('#metric-groups [data-id="recovery:hrv"]').click();
    await act('vcmp'); await capture('trends-compare-sheet');
    await act('vcmpset','total'); await capture('trends-compare');
    assert.equal(await page.locator('.tchart path.over').count() >= 1, true, 'the second metric is drawn at '+width);
    await tab('trends'); await act('bsheet','more'); await act('vtab','targets'); await capture('trends-targets');
    assert.ok(await page.evaluate(() => { const r = [...document.querySelectorAll('.tgt .qr')]; return r.length >= 3 && r.every(e => e.scrollWidth <= e.clientWidth+1); }), 'each target is one row with its standing at '+width);
    await tab('trends'); await act('settings'); await act('setback');
    assert.ok(await page.locator('.hl-long').count() === 1,'Settings opened from Trends goes back to it');
    // Patterns, the one suggestion and the forecast, on 120 made-up nights with a steady-bedtime effect and a weekend effect planted.
    // A fixed clock, so the planted nights (and whether the pattern holds up) don't change with the day CI runs.
    await page.clock.setFixedTime(new Date('2026-12-13T15:00:00Z'));
    await page.evaluate(() => {
      const d = new Date(), day = LumenStore.localStamp(d).slice(0,10), pad = x => (x<10?'0':'')+x;
      const S = LumenStore.migrate({days:{},imports:[],sample:false,goals:{steps:8000,cal:400}});
      LumenParse.ingestFile(S.days, 'sample.json', JSON.stringify(LumenSample.make(day,120)));
      let seed = 7; const r = () => (seed = (seed*1664525+1013904223)>>>0)/4294967296;
      for (const k of Object.keys(S.days).sort()) {
        const off = r()<0.27, bed = 23*60+(off?80:0)+Math.round((r()-0.5)*12), late = bed>=1440, w = new Date(k+'T12:00:00Z').getUTCDay();
        S.days[k].bedStart = (late?k:LumenScore.addDays(k,-1))+'T'+pad(Math.floor((bed%1440)/60))+':'+pad(bed%60)+':00';
        S.days[k].total = Math.round((6.9+(w===0||w===6?1.3:0)-(off?0.6:0)+(r()+r()+r()-1.5)*0.3)*3600);
      }
      localStorage.setItem('lumen.state',JSON.stringify(S));
    });
    await page.reload({waitUntil:'networkidle'});
    await tab('trends'); await act('bsheet','more'); await act('vtab','help'); await fold('point:Get to bed a little earlier'); await capture('trends-pattern');
    assert.ok(await page.evaluate(() => { const b = [...document.querySelectorAll('[data-fold^="point:"][open] .pt-bar')].map(e => [e, e.closest('.card').getBoundingClientRect()]); return b.length >= 2 && b.every(([e, c]) => e.getBoundingClientRect().right <= c.right && e.scrollWidth <= e.clientWidth+1); }), 'the pattern that held up is on Points, its two bars inside their card at '+width);
    await tab('trends'); await act('bsheet','more'); await act('vmoves'); await capture('patterns');
    assert.equal(await page.locator('.ntp .pt-bar').count(),2,'both kinds of night are shown');
    await fold('more-patterns');
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.ntrows .tagk')].map(e => e.textContent)), ['Observed','Forecast','Planned'], 'measured, estimated and planned are labelled apart at '+width);
    assert.ok(await page.evaluate(() => { const c = [...document.querySelectorAll('.ntrows > div')].map(e => e.getBoundingClientRect()), box = document.querySelector('.ntf').getBoundingClientRect(); return c.length === 3 && c.every(r => r.right <= box.right && r.width >= 80); }), 'the three values fit their card at '+width);
    assert.equal(await page.locator('.nttip').count(),1,'one suggestion');
    await page.locator('.nttip').scrollIntoViewIfNeeded(); await capture('patterns-suggestion');
    await page.locator('.ntf').scrollIntoViewIfNeeded(); await capture('patterns-forecast');
    await act('vtipoff');
    assert.equal(await page.locator('.nttip').count(),0,'Not now puts the suggestion away');
    assert.equal(await page.locator('.ntp').count(),1,'the observation stays');
    // Checkups, one question then the list, and balance, one move filling the screen with its button in view.
    await page.clock.setFixedTime(new Date(2026, 11, 16, 12, 15));
    await page.evaluate(() => {
      const S = LumenStore.migrate({days:{},imports:[],sample:false}); S.hrAge = 60; S.sex = 'f'; S.gymPlan = {on:true}; S.profile = {setupAt:'2026-10-01T08:00'};
      LumenStore.add(S,'strength',{exercise:'Leg press',sets:[{reps:10,kg:80}]},{at:'2026-12-16T11:30'});
      [['10-14',26,31],['11-15',30,38]].forEach(([d,l,r]) => { LumenStore.add(S,'metric',{name:LumenBalance.NAMES.left,value:l,unit:'sec'},{at:'2026-'+d+'T12:00'}); LumenStore.add(S,'metric',{name:LumenBalance.NAMES.right,value:r,unit:'sec'},{at:'2026-'+d+'T12:00'}); });
      localStorage.setItem('lumen.state',JSON.stringify(S));
    });
    await page.reload({waitUntil:'networkidle'});
    await page.evaluate(() => Lumen.runAction('checkups')); await capture('checkups-smoke');
    await act('mckans','smoke|heavy'); await capture('checkups-question');
    await act('mckans','dental|24-'); await act('mckans','eye|0-12'); await act('mckans','flu|before'); await act('mckans','td|0-60'); await capture('checkups-mid');
    await act('mcklist'); await capture('checkups-list');
    await page.evaluate(() => document.querySelector('#view').scrollTo(0,1e6)); await capture('checkups-list-end');
    await act('mckopen','dental'); await capture('checkups-had-it');
    await act('mback'); await act('mback');
    await capture('today-after-gym');
    await tab('trends'); await act('vtopic','fit'); await act('mopen','gym'); await capture('gym-balance'); await act('mopen','balance'); await capture('balance');
    await fold('balmoves'); await fold('balsore'); await act('mbalsore','legs'); await page.evaluate(() => document.querySelector('#view').scrollTo(0,1e6)); await capture('balance-end');
    const whole = () => page.evaluate(() => { const b = document.querySelector('.bal-run .btn').getBoundingClientRect(), l = [...document.querySelectorAll('.bal-run button')].pop().getBoundingClientRect(); return b.height >= 44 && l.bottom <= innerHeight && getComputedStyle(document.getElementById('tabs')).display === 'none'; });
    await act('mbalgo'); await capture('balance-move'); assert.ok(await whole(),'a move fits the screen at '+width);
    await act('mbalrun'); await capture('balance-timer'); await act('mbalnext'); await act('mbalnext'); await capture('balance-swap'); assert.ok(await whole(),'a counted move fits the screen at '+width);
    await act('mbalend'); await fold('balstand'); await act('mbaltest'); await capture('stand-start'); assert.ok(await whole(),'the one-leg stand fits the screen at '+width);
    await act('mbaltry'); await capture('stand-ready'); assert.ok(await whole(),'the stop button fits at '+width);
    await act('mbaldown');
    assert.deepEqual(errors,[], 'Uncaught WebView-compatible browser errors at '+width);
    await page.close();
  }
  console.log('Mobile visual smoke checks passed at 320px and 393px; screenshots saved.');
} finally { await browser.close(); }
