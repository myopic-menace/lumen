// The same thing said in many ways comes back the same: amounts, and the time it happened. Made-up words only.
// Run: TZ=America/Denver node test/said-every-way.test.js
'use strict';
const LS = require('../assets/web/js/store.js'), V = require('../assets/web/js/voice.js');
const S = LS.migrate({ days: {}, imports: [], sample: false, units: 'us' });
[['Huel Black', 'bottle', 400], ['Greek yogurt', 'cup', 240]].forEach(f => LS.saveItem(S, 'food', { name: f[0], qty: 1, unit: f[1], kcal: f[2] }));
LS.saveItem(S, 'supplement', { name: 'Magnesium glycinate', dose: 2, unit: 'capsule', tod: 'morning', daily: true });
const show = q => { const r = V.parse(q, S, { now: '2026-12-09T20:20', day: '2026-12-09', hour: 20, tags: ['Nap'], doses: () => null }); return { i: r.items.map(x => x.label + ' ' + x.detail + (x.at ? ' @' + x.at.slice(8) : '')), u: r.unknown.map(x => x.phrase) }; };
let n = 0, bad = 0; const miss = (q, s) => { bad++; if (bad < 20) console.log('FAIL ' + q + ' → ' + s); };
{ // Amounts.
const t = (q, ok) => { n++; const s = show(q).i.join(' | '); if (!ok(s)) miss(q, s); };
const W=['one','two','three','four','five','six','seven','eight','nine','ten','eleven','twelve'];
for(const f of [['eggs','eggs'],['tacos','tacos'],['cookies','cookies'],['beers','cans'],['bananas','medium'],['huels','bottles'],['oranges','']])for(let i=2;i<=6;i++)for(const q of [i+' '+f[0],W[i-1]+' '+f[0],'i had '+W[i-1]+' '+f[0]+' at noon','i had '+f[0]+' '+i])t(q,s=>new RegExp('\\b'+i+' ').test(s));
for(const o of [4,6,8,10,12])for(const f of ['steak','chicken','salmon','milk','ground beef'])for(const q of [o+' oz '+f,o+'oz '+f,o+' ounces of '+f,f+' '+o+' oz',f+' '+o+'oz','had '+o+'oz of '+f+' at 6'])t(q,s=>new RegExp('\\b'+o+' oz').test(s));
for(const g of [50,100,150,200])for(const f of ['rice','chicken','oatmeal','greek yogurt'])for(const q of [g+'g '+f,g+' grams of '+f,f+' '+g+'g'])t(q,s=>/kcal/.test(s)&&!/\b(?:[2-9]\d|1\d\d|200) (?:cups|bowls)/.test(s));
for(const c of [.5,1,1.5,2])for(const f of ['rice','oatmeal','milk','blueberries','greek yogurt'])for(const q of [c+' cups '+f,c+' cup of '+f,f+' '+c+' cups'])t(q,s=>new RegExp('\\b'+String(c).replace('.','\\.')+' (?:cup|bowl)').test(s)||c==1);
for(const m of [10,25,45,90])for(const a of ['walk','run','bike','yoga','nap','sauna','stretching','swim'])for(const q of [a+' '+m,a+' '+m+' min',m+' min '+a,m+' minutes of '+a,a+' for '+m+' minutes at 5pm'])t(q,s=>new RegExp('\\b'+m+' min').test(s));
}
{ // Times: now is 8:20 in the evening of December 9.
const t = (q, re) => { n++; const i = show(q).i; if (i.length !== 1 || !re.test(i[0])) miss(q, i.join(' | ')); };
const X=['coffee','a huel','2 eggs','magnesium','2 advil','walked 20 min','headache','weight 181','a beer','16 oz water','nap 20 min','bp 120/80'];
const C=[['8am','09T08:00'],['8 am','09T08:00'],['8:15 am','09T08:15'],['815am','09T08:15'],['08:15','09T08:15'],['noon','09T12:00'],['12:30 pm','09T12:30'],['1230','09T12:30'],['3pm','09T15:00'],['3 p.m.','09T15:00'],['15:00','09T15:00'],['5:45 pm','09T17:45'],['quarter past 8 am','09T08:15'],['half past 3 pm','09T15:30'],['quarter to 4 pm','09T15:45'],["8 o'clock this morning",'09T08:00'],['8 this morning','09T08:00'],['5 this afternoon','09T17:00'],['6 this evening','09T18:00'],['11 last night','08T23:00'],['8am yesterday','08T08:00'],['3pm yesterday','08T15:00']];
for(const x of X)for(const c of C){t(x+' at '+c[0],new RegExp('@'+c[1]));if(!/^1230$|815am/.test(c[0]))t('at '+c[0]+' '+(/^\d|bp|weight/.test(x)?'i had ':'')+x,new RegExp('@'+c[1]))}
for(const x of X)for(const a of [['yesterday at 3pm','08T15:00'],['yesterday 3pm','08T15:00'],['an hour ago','09T19:20'],['2 hours ago','09T18:20'],['two hours ago','09T18:20'],['30 min ago','09T19:50'],['half an hour ago','09T19:50'],['an hour and a half ago','09T18:50'],['1.5 hours ago','09T18:50'],['20 minutes ago','09T20:00']])t(x+' '+a[0],new RegExp('@'+a[1]));
}
console.log((n - bad) + ' of ' + n + ' ways of saying it come back the same');
if (bad) process.exit(1);
