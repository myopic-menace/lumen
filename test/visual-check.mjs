// Real Chromium mobile viewport checks, using synthetic local data only.
// Run with Playwright installed: python3 -m http.server 8765 --directory assets/web &
// Then: node test/visual-check.mjs
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';

const browser = await chromium.launch({headless:true});
await mkdir('verify/visual', {recursive:true});
try {
  for (const width of [320, 393]) {
    const page = await browser.newPage({viewport:{width,height:width===320?720:852},isMobile:true,deviceScaleFactor:1,hasTouch:true});
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto('http://127.0.0.1:8765/', {waitUntil:'networkidle'});
    await page.evaluate(() => {
      const d = new Date(), day = LumenStore.localStamp(d).slice(0,10);
      const S = LumenStore.migrate({days:{},imports:[],sample:false,goals:{steps:8000,cal:400}});
      LumenParse.ingestFile(S.days, 'sample.json', JSON.stringify(LumenSample.make(day,40)));
      LumenStore.saveItem(S,'food',{name:'Overnight oats',qty:1,unit:'serving',kcal:380,protein:24,fav:true});
      LumenStore.saveItem(S,'supplement',{name:'Example supplement',tod:'morning',dose:1,unit:'tablet'});
      LumenStore.saveItem(S,'habit',{name:'Evening walk'});
      LumenStore.saveItem(S,'todo',{name:'Water plants',due:day,repeat:'days',every:1});
      LumenStore.add(S,'food',{name:'Example lunch',kcal:400,protein:25},{at:day+'T12:00'});
      LumenStore.add(S,'caffeine',{name:'Coffee',mg:80},{at:LumenScore.addDays(day,-1)+'T09:00'});
      LumenStore.add(S,'water',{ml:350},{at:LumenScore.addDays(day,-1)+'T09:01'});
      localStorage.setItem('lumen.state',JSON.stringify(S));
    });
    await page.reload({waitUntil:'networkidle'});
    async function capture(name) {
      await page.waitForTimeout(300);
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
    const act = (name,id) => page.locator('#view [data-act="'+name+'"]'+(id?'[data-id="'+id+'"]':'')).first().click();
    await capture('today');
    await page.locator('.night-context summary').click();
    await act('vmoves'); await capture('compare-nights');
    await act('vback');
    await act('qstart','morning');
    await capture('morning');
    assert.equal(await page.locator('[data-act="feelpair"]').count(),0);
    assert.equal(await page.locator('#ci-energy.unset').count(),1);
    assert.equal(await page.locator('#morning-save').isDisabled(),true);
    await page.locator('#ci-energy').fill('1'); await page.locator('#ci-stress').fill('1'); await act('feelsleep','2');
    assert.equal(await page.locator('#ci-word').textContent(),'Drained but calm');
    await page.locator('[data-feel="words"] summary').click();
    await act('feelmood','4'); await act('fcitag','Content');
    await capture('morning-words');
    await act('qquick');
    await act('qstart','morning');
    assert.equal(await page.locator('#ci-energy').inputValue(),'1');
    await page.locator('#ci-energy').press('ArrowRight');
    assert.equal(await page.locator('#ci-word').textContent(),'Tired but calm');
    await act('qquick');
    const mornings=await page.evaluate(()=>JSON.parse(localStorage.getItem('lumen.state')).log.filter(e=>e.src==='morning'));
    assert.equal(mornings.length,1);
    assert.deepEqual([mornings[0].energy,mornings[0].stress,mornings[0].score],[2,1,4]);
    await act('qstart','evening');
    await capture('evening-review');
    assert.ok(await page.evaluate(()=>{
      const scroll=document.querySelector('#review-scroll'), actions=document.querySelector('.review-actions').getBoundingClientRect();
      return scroll.getBoundingClientRect().bottom<=actions.top+1 && actions.bottom<=document.querySelector('#tabs').getBoundingClientRect().top &&
        scroll.scrollWidth<=scroll.clientWidth+2;
    }), 'review fields must not overlap the footer or the navigation');
    await page.locator('[data-review="feeling"] > summary').click();
    await page.locator('#ci-energy').fill('4'); await page.locator('#ci-stress').fill('4'); await capture('evening-feelings');
    await act('qdemand','4');
    await page.locator('#q-people').fill('Sam, Jo, sam');
    await act('qaddperson');
    await page.locator('[data-review="pins"] summary').click();
    await act('qpinperson','Jo');
    await page.locator('[data-review="duration"] summary').click();
    await act('qsocial','60');
    await capture('evening-people');
    assert.equal(await page.locator('[data-act="qperson"]').count(),2);
    await page.locator('[data-review="journal"] summary').click();
    await page.locator('#q-line').fill('A busy day');
    await act('qcorrect');
    assert.equal(await page.locator('[data-act="qreview"]').count(),1);
    await page.reload({waitUntil:'networkidle'});
    await tab('log'); await act('lweek');
    await capture('recent-days');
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
    await act('bsheet','mode'); await act('mmode','rest'); await capture('rest-day');
    await act('bsheet','mode'); await act('mmode','focus');
    await tab('log'); await capture('log');
    await act('lweek');
    const previous=await page.evaluate(d=>LumenScore.addDays(d,-1),active);
    await act('lday',previous);
    await act('qreview',previous);
    await capture('previous-evening');
    await page.locator('[data-review="duration"] summary').click();
    await act('qsocial','30'); await act('qnext');
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('lumen.state')).quizDone.evening),active);
    await act('ltoday');
    await act('fopen','food'); await capture('food');
    await act('fback'); await act('fopen','supp'); await capture('supplements');
    await act('fwhen');
    assert.equal(await page.locator('#lf-day').count(),1,'supplement date picker duplicated');
    assert.equal(await page.locator('#lf-at').count(),1,'supplement time picker duplicated');
    await capture('supplement-time');
    await act('fback'); await act('fopen','checkin'); await capture('checkin');
    await act('fcisore','3'); await act('fcisave');
    await page.waitForTimeout(450);
    assert.ok(await page.evaluate(()=>JSON.parse(localStorage.getItem('lumen.state')).log.some(e=>e.type==='mood'&&e.sore===3)),'standalone soreness was not saved');
    await act('fopen','move'); await capture('movement');
    await tab('habits'); await capture('habits');
    await tab('trends'); await capture('trends');
    assert.deepEqual(errors,[], 'Uncaught WebView-compatible browser errors at '+width);
    await page.close();
  }
  console.log('Mobile visual smoke checks passed at 320px and 393px; screenshots saved.');
} finally { await browser.close(); }
