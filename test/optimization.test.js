'use strict';
const assert=require('node:assert/strict');
const [LS,SC,PR,HC,QZ,OP,LB]=['store','score','progress','hc','quiz','optimize','lookback'].map(k=>require('../assets/web/js/'+k+'.js'));
const d='2026-12-12', fresh=()=>LS.migrate({days:{}}), S=fresh();
{
  const state = fresh();
  state.gear = { day: d, mode: 'push' };
  QZ.setGear(state, '2026-12-13', 'mvd');
  assert.equal(OP.plan(state, d).steps, 10000);
  assert.equal(OP.plan(state, '2026-12-13').steps, 4800);
  assert.equal(OP.plan(state, '2026-12-14').steps, 8000);
  assert.equal(QZ.gear(state, d), 'push');
}
const run=r=>SC.day({[d]:r},d);
assert.equal(run({tempDev:0}).readiness.score,null);
assert.equal(run({total:25200}).sleep.score,null);
assert.ok(run({total:21600,efficiency:94,deep:3600,rem:4500,latency:600}).sleep.score<70);
assert.equal(run({activeCal:400}).activity.score,null);
assert.equal(run({activeCal:400,steps:9000,activityHours:6,activityWeightKg:75}).activity.score,null);
const hc=HC.build({rhr:{[d]:{foo:[65,1]}},hrv:{[d]:{foo:[33,1]}},
  sleep:[{d,o:'foo',s:0,e:28800000,off:0,asleep:28800,stages:1,deep:0,rem:0,light:0,awake:0,out:0}]});
const raw=hc.days[d];
assert.deepEqual([raw.hrLow,raw.hrv,raw.light,raw.deep,raw.rem],Array(5).fill(undefined));
assert.equal(raw.unclassified,28800);
assert.equal(raw.hrRest,65);
assert.equal(raw.hrvDay,33);
for (const n of ['08','10']) LS.add(S,'strength',
  {exercise:'Row',mode:'total',sets:[{kg:30,reps:10}],effort:4},{at:'2026-12-'+n+'T08:00'});
for(const issue of ['pain','illness','injury']){
  LS.add(S,'mood',{issue,stress:4},{at:d+'T07:00'});
  QZ.saveMorning(S,{energy:4},d,d+'T08:00');
  assert.equal(PR.overview(S,d)[0].action,'ease');
  assert.equal(PR.overview(S,d)[0].options.progress,undefined);
  assert.equal(LS.summary(S,d).issue,issue);
  assert.equal(LS.summary(S,d).stress,4);
  assert.equal(LS.summary(S,d).mood,null);
}
const clear=LS.add(S,'mood',{issue:'resolved'},{at:d+'T09:00'});
assert.equal(PR.overview(S,d)[0].action,'progress');
LS.remove(S,clear.id);
assert.equal(PR.overview(S,d)[0].action,'ease');
for(const day of OP.days(d,10)) S.days[day]={bedStart:day+'T00:00',bedEnd:day+'T06:00',total:19440,efficiency:90,hrv:41,hrvSource:'A'};
const w=QZ.windDown(S,d);
assert.deepEqual([w.target,w.wake,w.need,w.expected],[1380,360,25200,22680]);
assert.ok(SC.readiness(S.days,d).score>0);
S.days[d].hrvSource='B';
{const r=SC.readiness(S.days,d);assert.ok(r.score===null||(r.early&&r.parts[0].score===null&&r.parts[1].score===null));}
S.days[d].hrvSource='A'; S.days[d].hrvCount=1;
{const r=SC.readiness(S.days,d);assert.ok(r.score===null||(r.early&&r.parts[0].score===null&&r.parts[1].score===null));}
for(let i=1;i<=3;i++) LS.add(S,'mood',{score:4},{at:'2026-11-0'+i+'T08:00'});
assert.ok(!LB.month(S,'2026-11',d,{}).rows.some(r=>r.k==='active'));
S.plans={[d]:{sleep:8.5}};
assert.equal(OP.plan(S,d).sleep,8.5);
assert.equal(OP.plan(S,'2026-12-11').sleep,8);
const full=fresh();
const dates=OP.days(d,91);
for (const [i,day] of dates.entries()) {
  const late=i%2===1;
  LS.add(full,'food',{name:'Breakfast',protein:25},{at:day+'T07:00'});
  LS.add(full,'food',{name:'Soup',meal:'dinner',protein:30},{at:day+(late?'T20:00':'T17:00')});
  LS.add(full,'cardio',{activity:'Run',min:25,km:5,effort:5},{at:day+(late?'T18:00':'T12:00')});
  QZ.saveMorning(full,{energy:late?5:2},day,day+'T08:00');
  LS.add(full,'mood',{energy:3},{at:day+'T15:00'});
  for(const name of ['Earplugs','Blanket']) LS.setDayTag(full,name,late?'yes':'no',day,day+'T21:00');
  full.days[day]={total:(late?8:7)*3600,hrv:45,efficiency:90};
}
const rows=()=>dates.map(day=>OP.collect(full,day,k=>SC.day(full.days,k)));
const data=rows(), results=OP.patterns(data);
assert.equal(data[0].data.Protein,undefined);
assert.equal(data[0].factors['Eating window'],600);
assert.ok(results.some(r=>r.name.includes('earplugs') && r.name.includes('blanket')));
for(const name of ['Dinner','Eating window','Last movement log']){
  const effect=results.find(x=>x.name===name).results.find(x=>x.metric==='Sleep');
  assert.equal(effect.diff,-60);
  assert.ok(effect.repeated && effect.n>=7);
}
const dinner=results.find(x=>x.name==='Dinner').results.find(x=>x.metric==='Sleep');
assert.equal(dinner.linked[0].label,'Movement');
assert.equal(dinner.linked[0].n,dinner.n);
assert.equal(dinner.linked[0].direction,'later');
const sparse=data.map(r=>({...r,factors:{Dinner:r.factors.Dinner}}));
assert.deepEqual(OP.patterns(sparse)[0].results.find(x=>x.metric==='Sleep').linked,[]);
const midnight=fresh(), before=SC.addDays(d,-1);
midnight.days[d]={total:25200,bedStart:d+'T01:15:00-07:00'};
LS.add(midnight,'food',{name:'Dinner',meal:'dinner'},{at:before+'T19:15'});
LS.add(midnight,'food',{name:'Snack'},{at:d+'T00:15'});
LS.add(midnight,'food',{name:'Breakfast'},{at:d+'T07:15'});
LS.add(midnight,'caffeine',{mg:20},{at:d+'T01:15'});
LS.add(midnight,'cardio',{activity:'Walk',min:25},{at:before+'T21:45'});
const gaps=OP.timing(midnight,before).factors;
assert.equal(gaps['Dinner to bed'],360);
assert.equal(gaps['Last food to bed'],60);
assert.equal(gaps['Movement log to bed'],210);
assert.equal(gaps['Eating window'],300);
assert.equal(gaps['Caffeine to bed'],undefined);
midnight.days[d].sleepEstimated=true;
assert.equal(OP.timing(midnight,before).factors['Last food to bed'],undefined);
assert.equal(OP.benchmarks(data)[0].points.length,91);
{
  // Benchmarks read in plain words, in pounds and miles when those are the units, and the numbers stay comparable.
  const row=(day,reps,min)=>({d:day,data:{},lifts:[{type:'strength',exercise:'Bench',mode:'perHand',effort:7,sets:[{reps,kg:61.23},{reps,kg:61.23}]}],cardio:[{type:'cardio',activity:'Run',km:5.2,min,effort:5}]});
  const two=[row('2026-12-01',8,26),row('2026-12-08',9,25)], us=OP.benchmarks(two,true), metric=OP.benchmarks(two);
  assert.deepEqual(us.map(x=>x.label),['Bench · per hand · 2 sets at 135 lb · effort 7/10','Run · 3.23 mi · effort 5/10']);
  assert.deepEqual(metric.map(x=>x.label),['Bench · per hand · 2 sets at 61.2 kg · effort 7/10','Run · 5.2 km · effort 5/10']);
  assert.deepEqual([us[1].points[0].unit,metric[1].points[0].unit,metric[1].points[0].amount],['min/mi','min/km',5]);
}
assert.ok(OP.forecast(data).n>=14);
assert.equal(data[0].data.energy.v,3);
assert.equal(data[0].data['Morning energy'].v,2);
assert.equal(OP.forecast(data.map(r=>({data:{...r.data,'Morning energy':undefined}}))),null);
const legacy=fresh();
LS.add(legacy,'mood',{energy:4},{at:d+'T14:00'});
assert.equal(LS.summary(legacy,d).morningEnergy,null);
LS.add(legacy,'mood',{energy:2,sleepFeel:3},{at:d+'T07:00'});
assert.equal(LS.summary(legacy,d).morningEnergy,2);
for(const [i,r] of data.entries()) r.context=i%2?'away':'home';
assert.equal(OP.patterns(data).find(r=>r.name==='Dinner').results.length,0);
full.foodComplete={[d]:true};
assert.equal(rows().at(-1).data.Protein.v,55);
LS.add(full,'food',{name:'Unknown'},{at:d+'T20:35'});
assert.equal(full.foodComplete[d],undefined);
full.foodComplete[d]=true;
assert.equal(rows().at(-1).data.Protein,undefined);
assert.equal(OP.highlight(results,['sleep']).result.metric,'Sleep');
assert.equal(OP.highlight([{name:'Dinner',results:[{metric:'Sleep',n:13,diff:10,repeated:true}]}],[]),null);
assert.equal(OP.highlight([{name:'Dinner',results:[{metric:'Sleep',n:22,diff:10,repeated:false}]}],[]),null);
const rest={steps:9500,activeCal:450};
assert.equal(SC.activity({[d]:rest},d,{rest:true,rules:'before'}).score,null);
assert.equal(SC.activity({[d]:rest},d,{rest:false,rules:'before'}).score,100);
const social=fresh();
const saveSocial=fields=>QZ.saveEvening(social,{...fields,editNote:true},d,d+'T21:00');
const socialRow=()=>OP.collect(social,d,()=>({}));
saveSocial({people:['Jo',' Sam ', 'sam'],pinnedPeople:['Sam'],socialMin:'60'});
assert.equal(socialRow().factors['Time with others'],60);
assert.equal(socialRow().factors['Spent time with others'],1);
assert.deepEqual(LS.forDay(social,d)[0].people,['Jo','Sam']);
assert.ok(LS.files(social).find(x=>x.name==='lumen-journal.md').text.includes('Time with others: 60 min'));
saveSocial({people:['Jo']});
assert.equal(socialRow().factors['Time with others'],undefined);
assert.equal(socialRow().factors['Spent time with others'],1);
assert.equal(LS.forDay(social,d).length,1);
assert.throws(()=>saveSocial({people:['Jo'],socialMin:0}),/zero/);
assert.throws(()=>saveSocial({socialMin:1441}),/minutes/);
saveSocial({socialMin:0});
assert.equal(socialRow().factors['Spent time with others'],0);
assert.equal(socialRow().factors['Time with others'],0);
saveSocial({});
assert.equal(socialRow().factors['Spent time with others'],undefined);
assert.deepEqual(social.profile.pinnedPeople,['Sam']);
console.log('Optimization, coverage and retrospective comparisons passed');
