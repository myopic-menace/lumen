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
{ // Doses, weights, pressures and water.
const t = (q, re) => { n++; const i = show(q).i; if (i.length !== 1 || !re.test(i[0])) miss(q, i.join(' | ')); };
for(const [d,a,u] of [['ibuprofen',400,'mg'],['tylenol',500,'mg'],['lexapro',10,'mg'],['metformin',500,'mg'],['melatonin',3,'mg'],['levothyroxine',50,'mcg'],['aspirin',81,'mg'],['zinc',30,'mg'],['vitamin d',2000,'IU'],['fish oil',1000,'mg'],['caffeine',200,'mg']])
 for(const q of [`${d} ${a}${u}`,`${d} ${a} ${u}`,`${a}${u} ${d}`,`${a} ${u} of ${d}`,`took ${a}${u} of ${d}`,`took ${d} ${a}${u} at noon`,`i took my ${d} ${a} ${u}`,`${d} ${a} ${u} this morning`,`took my ${a} ${u} ${d} at 8am`])t(q,new RegExp('\\b'+(a+'').replace(/^(\d)(\d{3})$/,'$1,?$2')+' ?'+u,'i'));
for(const d of ['advil','tylenol','benadryl','ibuprofen','zyrtec','tums','magnesium','melatonin'])for(const [w,k] of [['one',1],['two',2],['three',3],['a couple',2]])for(const q of [`${w} ${d}`,`took ${w} ${d}`,`took ${w} ${d} at noon`,`${w} ${d} pills`,`${w} tablets of ${d}`,`i took ${w} of my ${d}`,`${d} x${k}`])t(q,new RegExp(k===1?'\\b1 |tablet|capsule|1 mg|no amount|gumm':'\\b'+k+' ','i'));
for(const w of [150.5,181,203.4])for(const q of [`weight ${w}`,`${w} lbs`,`weighed ${w}`,`i weigh ${w}`,`weighed in at ${w} this morning`,`scale said ${w}`,`weight was ${w} lb`,`${w} pounds`,`weight: ${w}`])t(q,new RegExp('Weight '+w+' lb'));
for(const [a,b] of [[118,76],[132,85]])for(const q of [`${a}/${b}`,`bp ${a}/${b}`,`${a} over ${b}`,`bp ${a} ${b}`,`blood pressure ${a} over ${b}`,`my bp was ${a}/${b}`,`blood pressure: ${a}/${b} at 8am`,`bp ${a}-${b}`])t(q,new RegExp(a+' over '+b));
for(const o of [8,12,20,32])for(const q of [`${o} oz water`,`water ${o} oz`,`water ${o}`,`drank ${o} ounces of water`,`${o}oz of water at noon`,`had ${o} oz of water`])t(q,new RegExp('Water '+o+' oz'));
}
{ // How long and how far, in words and in numbers.
const t = (q, ...res) => { n++; const i = show(q).i, h = i.join(' | '); if (i.length !== 1 || !res.every(r => r.test(h))) miss(q, h); };
const ACT={Run:['ran','run','jogged','went for a run'],Walk:['walked','walk','went for a walk'],Bike:['biked','bike ride','cycled','rode my bike']};
for(const k in ACT)for(const a of ACT[k]){const K=new RegExp({Run:'Run|Jog',Walk:'Walk',Bike:'Cycl|Bik|Ride'}[k],'i');
 for(const [w,m] of [['an hour',60],['1 hour',60],['an hour and a half',90],['1.5 hours',90],['1h 15m',75],['1:15',75],['1 hr 20 min',80],['half an hour',30],['half hour',30],['45 min',45],['45 minutes',45],['90 min',90],['two hours',120],['2h',120],['three quarters of an hour',45],['20-25 minutes',null],['about 40 minutes',40],['forty five minutes',45],['an hour 10',70],['1 hour and 10 minutes',70]])if(m)t(a+(/^\d+:/.test(w)||1?' for ':' ')+w,K,new RegExp('\\b'+m+' min'));
 for(const d of ['3 miles','3.5 mi','3.5 miles','5k','5 km','10 k','half a mile','a mile and a half','1.5 miles','2 and a half miles']){const e={'3 miles':'3 mi','3.5 mi':'3.5 mi','3.5 miles':'3.5 mi','5k':'5 km|3.1 mi','5 km':'5 km|3.1 mi','10 k':'10 km|6.2 mi','half a mile':'0.5 mi','a mile and a half':'1.5 mi','1.5 miles':'1.5 mi','2 and a half miles':'2.5 mi'}[d];
  t(a+' '+d+' in 50 minutes',K,/\b50 min/,new RegExp(e));t(a+' '+d+', 50 min',K,/\b50 min/,new RegExp(e));t('50 minute '+d+' '+a.replace(/^(went for a |rode my )/,''),K,/\b50 min/);}}
for(const [q,m] of [['nap 20 min',20],['napped for an hour',60],['napped 1.5 hours',90],['took a 45 minute nap',45],['nap from 1 to 2:30',90],['napped 2-2:30',30],['sauna half an hour',30],['yoga for an hour',60],['stretched for 5 min',5],['swam 30 laps in 40 min',40],['treadmill 35 min incline 8',35],['elliptical for 25',25],['stairmaster 15 min',15],['hiked for 3 hours',180],['tennis 2 hours',120],['basketball for an hour',60],['rowed 20 minutes',20],['lifted weights for 50 min',50]])t(q,new RegExp('\\b'+m+' min'));
}
{ // Lifts: weight, sets and reps in every order.
const t = (q, re, k) => { n++; const i = show(q).i, h = i.join(' | '); if (i.length !== (k || 1) || !re.test(h)) miss(q, h); };
for(const [l,L] of [['bench','Bench'],['bench press','Bench'],['squat','Squat'],['squats','Squat'],['deadlift','Deadlift'],['overhead press','Overhead'],['ohp','Overhead'],['barbell row','Row'],['leg press','Leg press'],['lat pulldown','pulldown'],['bicep curls','curl'],['rdl','Romanian|RDL'],['incline bench','Incline'],['hip thrust','thrust'],['goblet squat','Goblet'],['leg curl','Leg curl'],['tricep pushdown','pushdown|tricep']])
 for(const [w,s,r] of [[135,3,10],[185,5,5],[225,3,5],[45,4,8]])for(const q of [`${l} ${w} ${s}x${r}`,`${l} ${s}x${r} ${w}`,`${l} ${s}x${r} at ${w}`,`${l} ${s} x ${r} @ ${w} lbs`,`${l} ${w} lb ${s} sets of ${r}`,`${l} ${s} sets of ${r} at ${w}`,`${l} ${w}x${r}x${s}`.replace(`x${r}x${s}`,`x${r}x${s}`),`${s} sets of ${r} ${l} at ${w}`,`${s}x${r} ${l} ${w}`,`did ${l} ${s} sets ${r} reps ${w} pounds`,`${l}: ${s}x${r} @${w}`,`${l} ${w} for ${s} sets of ${r}`])t(q,new RegExp('(?:'+L+').*'+s+' × '+r+' at '+w,'i'));
for(const [b,B] of [['push ups','Push-up'],['pushups','Push-up'],['pull ups','Pull-up'],['dips','Dip'],['sit ups','Sit-up'],['burpees','Burpee'],['lunges','Lunge']])for(const q of [`3x12 ${b}`,`3 sets of 12 ${b}`,`${b} 3x12`,`${b} 3 sets of 12`])t(q,new RegExp(B+'.*3 × 12','i'));
t('dumbbell press 50s 3x8',/3 × 8 at 50/);t('curls 25 each arm 3x10',/3 × 10 at 25/);t('bench 135x10, 155x8, 175x5',/135.*155.*175/,3);t('squat 225x5x3',/3 × 5|5 × 3/);t('bench 62.5 kg 3x5',/3 × 5 at 62.5 kg/);t('bench 100kg 5x5',/5 × 5 at 100 kg/);t('plank 3x60 sec',/Plank.*1:00|60/);
}
console.log((n - bad) + ' of ' + n + ' ways of saying it come back the same');
if (bad) process.exit(1);
