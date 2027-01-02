// Local, observational analysis. Never schedule an intervention or fill a missing day with zero.
(function(root) {
  'use strict';
  const LS = root.LumenStore || require('./store.js');
  const SC = root.LumenScore || require('./score.js');
  const BR = root.LumenBathroom || require('./bathroom.js');
  const DT = root.LumenDaytime || (typeof require === 'function' ? require('./daytime.js') : null);
  const SX = root.LumenSexual || require('./sexual.js');
  const days = (end,n) => Array.from({length:n},(_,i)=>SC.addDays(end,i+1-n));
  const mean = xs => xs.length ? xs.reduce((a,b)=>a+b,0)/xs.length : null;
  const round = v => Math.round(v*100)/100;
  const median = a => {
    const b=a.slice().sort((x,y)=>x-y), m=b.length>>1;
    return b.length%2 ? b[m] : (b[m-1]+b[m])/2;
  };
  const goals = {
    sleep:['Sleep · hours',7,9,8], steps:['Steps',1,100000,8000], cal:['Active calories · kcal',1,10000,400],
    protein:['Protein · g',1,2000], fiber:['Fiber · g',1,500], aerobic:['Weekly cardio · min',1,10080],
    strength:['Weekly strength · days',1,7], focus:['Focus · 1–5',1,5], energy:['Energy · 1–5',1,5]
  };
  // [name, unit, group]. Append only: the Log form refers to these by position.
  const measures = [
    ['VO₂ max · measured','mL/kg/min','Fitness'],['VO₂ max · estimated','mL/kg/min','Fitness'],['Heart rate recovery · 1 min','bpm','Fitness'],
    ['Exercise heart rate','bpm','Fitness'],['Systolic BP','mmHg','Heart and blood pressure'],['Diastolic BP','mmHg','Heart and blood pressure'],['Fasting glucose','mg/dL','Blood sugar'],
    ['HbA1c','%','Blood sugar'],['ApoB','mg/dL','Cholesterol and fats'],['LDL-C','mg/dL','Cholesterol and fats'],['HDL-C','mg/dL','Cholesterol and fats'],['Triglycerides','mg/dL','Cholesterol and fats'],
    ['Total cholesterol','mg/dL','Cholesterol and fats'],['Reaction time','ms','Mind'],['Focus','/5','Mind'],['Mental fatigue','/5','Mind'],['Morning daylight','min','Daily'],
    ['Pulse at rest (manual)','bpm','Heart and blood pressure'],['Blood oxygen','%','Heart and blood pressure'],['Body temperature','°F','Body'],
    ['Grip strength','kg','Fitness'],['Plank hold','sec','Fitness'],['Push-ups in one set','reps','Fitness'],['Mile time','min','Fitness'],['Peak flow','L/min','Body'],
    ['Fasting insulin','µIU/mL','Blood sugar'],['Glucose after a meal','mg/dL','Blood sugar'],['Lp(a)','nmol/L','Cholesterol and fats'],['Non-HDL cholesterol','mg/dL','Cholesterol and fats'],
    ['hs-CRP','mg/L','Other blood work'],['Vitamin D (25-OH)','ng/mL','Other blood work'],['Ferritin','ng/mL','Other blood work'],['Hemoglobin','g/dL','Other blood work'],
    ['TSH','mIU/L','Other blood work'],['Testosterone, total','ng/dL','Other blood work'],['Creatinine','mg/dL','Other blood work'],['eGFR','mL/min/1.73m²','Other blood work'],
    ['ALT','U/L','Other blood work'],['Uric acid','mg/dL','Other blood work'],['Vitamin B12','pg/mL','Other blood work'],['Omega-3 index','%','Other blood work'],
    ['Ketones','mmol/L','Blood sugar'],['Pain','/10','Body'],['Mood','/5','Mind'],['Screen time','min','Daily'],['Time outdoors','min','Daily'],['Sauna','min','Daily'],['Cold exposure','min','Daily'],
    ['Leg press · 8 reps','lb','Fitness'],['Chest press · 8 reps','lb','Fitness'],['Lat pulldown · 8 reps','lb','Fitness'],['Seated row · 8 reps','lb','Fitness']
  ];
  // base: the goals as they were set, before the day's mode makes them larger or smaller.
  function plan(S,d,base) {
    const key=Object.keys(S.plans||{}).filter(k=>k<=d).sort().pop();
    // The roadmap's current phase sets the daily targets while it is on (app.js keeps S.roadmap.daily current).
    const rm=S.roadmap && S.roadmap.on && S.roadmap.daily && S.roadmap.start<=d ? S.roadmap.daily : {};
    // The adaptive step goal (app.js moves it weekly in S.stepAuto) wins over a typed goal while it is on. The roadmap's
    // own weekly ramp, when it sets steps, is already adaptive and comes first.
    const auto=!rm.steps && S.stepAuto && S.stepAuto.on!==false && S.stepAuto.goal>0 ? {steps:S.stepAuto.goal} : {};
    const g=Object.assign({sleep:8,steps:8000,cal:400},S.goals,key ? S.plans[key] : {},rm,auto,rm.stepsOn && rm.stepsOn.day===d && rm.stepsOn.n>0 ? {steps:rm.stepsOn.n} : {},{rest:!!S.restDays?.[d]});
    // Before there are 14 nights for those targets the longevity plan already has this week's cardio and strength: the same
    // numbers here, so Health never holds a first week against the general guide while the roadmap asks for 30 minutes.
    const lp=!S.sample && !(S.roadmap && S.roadmap.on) && S.longPlan && S.longPlan.now && d>=S.longPlan.week && d<=SC.addDays(S.longPlan.week,6) ? S.longPlan.now.steps||[] : [];
    const ask=k=>(lp.find(s=>s.k===k)||{}).ask||0, LD=typeof module==='object' && module.exports ? require('./longday.js') : root.LumenLongDay;
    if (!g.aerobic && ask('easy')) g.aerobic=Math.max(30,Math.round((ask('easy')+ask('hard'))/5)*5);
    if (!g.strength && ask('strength') && LD) g.strength=LD.sessions('strength',ask('strength'))[0];
    // The day's mode scales the movement targets: Push asks a quarter more, a minimum viable day about 60%.
    const mode=g.rest ? 'rest' : S.gear && S.gear.day===d ? S.gear.mode : S.gearHistory?.[d] || 'focus';
    const f=mode==='push' ? 1.25 : mode==='mvd' ? 0.6 : 1;
    if (f!==1 && !base) { g.steps=Math.round(g.steps*f/100)*100; g.cal=Math.round(g.cal*f/10)*10; }
    g.mode=mode;
    return g;
  }
  function context(entries) {
    const names=entries.flatMap(e=>e.type==='dailyTag' && e.status==='yes' ? [e.name] : e.tags||[]).join(' ');
    if (/travel|away|drill|hotel|vacation/i.test(names)) return 'away';
    return /\bhome\b/i.test(names) ? 'home' : 'unmarked';
  }
  // Manual logs contain local wall times without offsets. Keep the date in
  // the recorded bedtime instead of converting it to the phone's current zone.
  const gapNames={'Dinner':'Dinner to bed','Last food':'Last food to bed',
    'Last movement log':'Movement log to bed','Last caffeine':'Caffeine to bed'};
  function timing(S,d) {
    const next=SC.addDays(d,1), night=S.days[next]||{}, factors={};
    function minute(at) {
      const m=/^(\d{4}-\d\d-\d\d)[T ]([01]\d|2[0-3]):([0-5]\d)/.exec(at);
      if (!m || (m[1]!==d && m[1]!==next)) return null;
      return (m[1]===next?1440:0)+Number(m[2])*60+Number(m[3]);
    }
    const start=minute(night.bedStart);
    const bed=!night.sleepEstimated && start>=240 && start<1680 ? start : null;
    let first=Infinity;
    for (const e of LS.forDay(S,d).concat(LS.forDay(S,next))) {
      const m=minute(e.at);
      if (m==null || m<240 || m>=1680 || (bed!=null && m>=bed)) continue;
      // forDay returns a chronological list, so the last stamp wins.
      if (e.type==='food') {
        factors['Last food']=m;
        if (e.meal==='dinner') factors.Dinner=m;
        first=Math.min(m,first);
      }
      if (e.type==='caffeine') factors['Last caffeine']=m;
      if (['cardio','workout','strength'].includes(e.type)) factors['Last movement log']=m;
      if (e.type==='breath') factors['Breathing session']=m;
    }
    if (first<factors['Last food']) {
      factors['First food']=first;
      factors['Eating window']=factors['Last food']-first;
    }
    if (bed!=null) for (const [key,label] of Object.entries(gapNames)) {
      if (factors[key]!=null) factors[label]=bed-factors[key];
    }
    return {bed,factors};
  }

  function collect(S,d,read) {
    const entries=LS.forDay(S,d), s=LS.summary(S,d), r=S.days[d]||{}, g=plan(S,d);
    const data=Object.create(null), factors=Object.create(null);
    function put(name,v,unit,source='log') {
      if (Number.isFinite(v)) data[name]={v,unit,source};
    }
    const sleepSource=r.sleepSource||r.src||'legacy';
    if (!r.sleepEstimated && r.total>0) {
      put('Sleep',r.total/60,'min',sleepSource);
      put('Sleep gap',Math.max(0,g.sleep*60-r.total/60),'min',sleepSource+g.sleep);
      put('Sleep score',read(d).sleep.score,'points',sleepSource+g.sleep);
      put('Efficiency',r.efficiency,'%',sleepSource);
      for (const k of ['latency','awake','deep','rem','light']) if (!r.unclassified || !['deep','rem','light'].includes(k))
        put(k==='rem'?'REM':k,r[k]/60,'min',sleepSource);
    }
    if (r.napMin>0) put('Naps',r.napMin,'min',r.naps&&r.naps[0]&&r.naps[0].src||sleepSource);
    // A day the ring hardly saw has few stressed minutes for that reason alone.
    const seen=!DT || DT.enough(r);
    if (r.stressMin!=null && seen) put('Stressed time',DT?DT.stressed(S.days,d):r.stressMin,'min',r.stressSource||'ring');
    if (r.restoreMin!=null && seen) put('Restorative time',r.restoreMin,'min',r.stressSource||'ring');
    put('Heart rate at rest, awake',r.hrStill,'bpm','ring');
    const hr=SC.signal(r,'hrAvg'), hrv=SC.signal(r,'hrv');
    put('HRV',hrv,'ms',SC.source(r,'hrv'));
    const mid=SC.midpoint(r);
    if (mid!=null && !r.sleepEstimated) put('Sleep midpoint',mid,'min after 18:00',sleepSource);
    put('Overnight heart rate',hr,'bpm',SC.source(r,'hrAvg'));
    if (hrv || hr) put('Readiness',read(d).readiness.score,'points',
      JSON.stringify([sleepSource,g.sleep,hrv && SC.source(r,'hrv'),hr && SC.source(r,'hrAvg'),r.tempDev!=null,read(d).readiness.parts.map(p=>p.score!==null)]));
    put('Temperature deviation',r.tempDev,'°C',r.tempDevSource||sleepSource);
    put('Breathing',r.resp,'/min',r.respSource||sleepSource);
    put('Oxygen',r.spo2,'%',r.spo2Source||sleepSource);
    put('Steps',r.steps,'steps',r.stepsSource||r.stepsSrc||r.src||'legacy');
    put('Active energy',SC.val(r,'activeCal'),'kcal',r.activeCalSource||r.src||'legacy');
    put('Resting heart rate',r.hrRest,'bpm',r.hrRestSource||'legacy');
    put('Daytime HRV',r.hrvDay,'ms',r.hrvDaySource||'legacy');
    put('Daytime heart rate',r.hrDayAvg!=null?r.hrDayAvg:typeof r.hrDay==='number'?r.hrDay:null,'bpm',r.hrDaySource||'legacy');
    put('Weight',s.weightKg,'kg'); put('Body fat',s.fatPct,'%');
    Object.keys(s.measures).forEach(k=>put(k,s.measures[k],'cm'));
    put('Morning energy',s.morningEnergy,'/5');
    put('Morning stress',s.morningStress,'/5');
    put('Morning mood',s.morningMood,'/5');
    for (const k of ['energy','mood','stress','sore','sleepFeel']) put(({sore:'Soreness',sleepFeel:'Sleep feel'})[k]||k,s[k],'/5');
    put('Movement',s.workoutMin,'min'); put('Water',s.waterMl,'mL'); put('Caffeine',s.caffeineMg,'mg');
    // Bathroom log: only days with an entry count (no entry is unknown, not zero).
    const bath=BR.dayStats(entries);
    put('Stool type',bath.stool,'type (1–7)'); put('Bowel movements',bath.bm,'logged');
    put('Urine color',bath.urine,'shade (1–8)'); put('Urinations',bath.pee,'logged');
    // Sexual health log: same rule, only days with an entry count.
    const sex=SX.dayStats(entries);
    put('Libido',sex.libido,'/5'); put('Morning erection',sex.erection,'(0 none–2 full)');
    put('Sexual activity',sex.acts,'logged');
    if (sex.active!=null) factors['Sexual activity']=sex.active;
    if (S.foodComplete?.[d]) for (const n of s.nutrients) if (n.n && n.n===s.foods) {
      put(n.label,n.total,n.unit);
      factors[n.label]=n.total;
    }
    const cardio=entries.filter(e=>e.type==='cardio');
    const lifts=entries.filter(e=>e.type==='strength');
    // One optional total per review. Never attribute group minutes to each attendee.
    const social=entries.find(e=>e.type==='note' && e.kind==='evening' && e.src==='review');
    if (social?.people?.length || social?.socialMin>0) factors['Spent time with others']=1;
    else if (social?.socialMin===0) factors['Spent time with others']=0;
    if (Number.isFinite(social?.socialMin)) {
      put('Time with others',social.socialMin,'min');
      factors['Time with others']=social.socialMin;
    }
    for (const e of entries) {
      if (e.type==='metric') {
        const name=e.name+(e.method?' · '+e.method:'')+(e.unit?' ('+e.unit+')':'');
        put(name,e.value,e.unit||'');
        if (e.name==='Day demand' && e.unit==='/5') factors['Day demand']=e.value;
        if (e.name==='Morning daylight' && e.unit==='min') factors.Daylight=e.value;
        if (e.name==='Focus' && e.unit==='/5' && e.value>=1 && e.value<=5) put('Focus',e.value,'/5');
      }
      if (e.type==='dailyTag') factors['Tag · '+LS.tagName(e.name).toLowerCase()]=e.status==='yes'?1:0;
    }
    const assumedTags=[];
    for (const [key,r] of LS.tagRules(S,d)) {
      const factor='Tag · '+key;
      if (factors[factor]!==undefined) continue;
      factors[factor]=r.mode==='recurring'?1:0;
      assumedTags.push(factor);
    }
    Object.assign(factors,timing(S,d).factors);
    if (s.alcohol!=null) factors.Alcohol=+(s.alcohol>0);
    if (s.workoutMin>0) factors['Movement minutes']=s.workoutMin;
    if (r.steps!=null) factors['Steps logged']=r.steps;
    if (s.caffeineMg!=null) factors['Caffeine dose']=s.caffeineMg;
    if (s.waterMl!=null) factors.Water=s.waterMl;
    if (s.energy!=null) factors['Energy rating']=s.energy;
    if (s.stress!=null) factors.Stress=s.stress;
    for (const e of entries) {
      if (e.type==='supplement' && !e.skipped && e.dose>0 && e.unit) {
        const key='Logged amount · '+e.name+' ('+e.unit+')';
        factors[key]=(factors[key]||0)+e.dose;
      }
    }
    // Night pee trips in the night after day d, matched against the next day's sleep and recovery.
    const nextDay=SC.addDays(d,1), trips=BR.nightTrips(entries,LS.forDay(S,nextDay),S.days[nextDay]?.bedStart,S.days[nextDay]?.bedEnd,nextDay);
    if (trips!=null) factors['Night urinations']=trips;
    if (data.Sleep) factors['Previous sleep']=data.Sleep.v;
    return {d, data, factors, assumedTags, bedSource:S.days[nextDay]?.sleepSource||S.days[nextDay]?.src||'legacy', context:(g.rest?'rest · ':'')+context(entries), issue:entries.some(e=>e.type==='mood' && e.issue && e.issue!=='resolved'), lifts,cardio, g};
  }

  // Flag other choices that shifted with the highlighted factor in the
  // actual matched pairs. Missing observations never count as agreement.
  const routines=[
    {label:'Dinner',key:'Dinner',group:'food'},
    {label:'Movement',key:'Last movement log',group:'movement'},
    {label:'Caffeine',key:'Last caffeine',group:'caffeine'},
    {label:'Last food',key:'Last food',group:'food'}
  ];
  function overlaps(name,pairs) {
    const group=name==='Movement minutes'?'movement':name==='Eating window'||name==='First food'?'food':
      routines.find(x=>x.key===name)?.group;
    if (!group) return [];
    const found=[];
    for (const r of routines) {
      if (r.group===group || found.some(x=>x.group===r.group)) continue;
      let later=0, earlier=0;
      for (const p of pairs) {
        const delta=p.high[r.key]-p.low[r.key];
        if (delta>=30) later++;
        if (delta<=-30) earlier++;
      }
      const n=Math.max(later,earlier);
      if (n>=0.8*pairs.length) found.push({...r,n,direction:later>earlier?'later':'earlier'});
    }
    return found;
  }

  // Match earlier/later days without replacement. Block by time, context, weekend and measurement method.
  /* One part of a bucket's key. A day is sorted into a bucket for every factor and every measure, some forty thousand
     times a draw, and writing each key as JSON was the slowest thing in Trends. Joined text says the same: nothing and
     null read alike, as they did in JSON, and a text never reads like anything that is not one. */
  const SEP='\u0001';
  function part(x) { return x==null ? '\u0000' : typeof x==='string' ? '\u0002'+x : JSON.stringify(x); }
  /* How many standard errors a difference must clear to be called repeated, from n pairs. A dozen things are looked at, so
     the 95% bar is shared over twelve (2.87), and Student's t raises it for few pairs: 4.5 at seven, 3.3 at twenty. */
  function bar(n) {
    const z=2.87, v=n-1;
    return z+(z**3+z)/(4*v)+(5*z**5+16*z**3+3*z)/(96*v*v)+(3*z**7+19*z**5+17*z**3-15*z)/(384*v**3);
  }
  // How likely chance alone makes a difference this many standard errors wide, from n pairs (two sides, Student's t).
  function chance(t,n) {
    if (!Number.isFinite(t)) return 0;
    const v=n-1, z=Math.abs(t)*(1-1/(4*v))/Math.sqrt(1+t*t/(2*v))/Math.SQRT2, u=1/(1+z/2);
    return u*Math.exp(-z*z-1.26551223+u*(1.00002368+u*(.37409196+u*(.09678418+u*(-.18628806+u*(.27886807+u*(-1.13520398+u*(1.48851587+u*(-.82215223+u*.17087277)))))))));
  }
  /* With a few things logged a day, some 250 differences are looked at, and a bar for twelve lets one through by luck
     alone. So the bar also rises with how many were looked at (Benjamini and Hochberg 1995, 5%): with nothing to find
     it nearly always stays silent, and a real difference still clears it. */
  function settle(items) {
    // Dinner is often the last food too: the same pairs said twice are one finding, not two that agree.
    const all=items.flatMap(x=>x.results), one=[...new Set(all.map(r=>r.n+SEP+r.chance.toPrecision(3)))].map(x=>+x.split(SEP)[1]).sort((x,y)=>x-y);
    let most=0;
    one.forEach((p,k)=>{ if (p<=.05*(k+1)/Math.max(12,one.length)) most=p; });
    for (const r of all) { r.repeated=r.repeated && r.chance<=most*1.01; if (!r.repeated) r.linked=[]; }
  }
  // A gap to bedtime is long mostly because bedtime was late, which moves these by itself. It says nothing about the meal.
  const BEDS=['Sleep','Sleep gap','Sleep score','Sleep midpoint'];
  function patterns(rows) {
    const cases=rows.slice(0,-1).map((row,i)=>({...row,next:rows[i+1],i}));
    // Once a day, not once a factor: whether it is a weekend, and what the day after measured.
    const weekends=cases.map(r=>[0,6].includes(new Date(r.d+'T12:00Z').getUTCDay()));
    // The measure and its source as a number, so sorting a day into its bucket joins no text per measure.
    const heads=new Map(), headOf=k=>{ if (!heads.has(k)) heads.set(k,heads.size); return heads.get(k); };
    const nexts=cases.map(r=>Object.entries(r.next.data).map(([metric,v])=>[metric,v,headOf(part(metric)+SEP+part(v.source))]));
    const names=[...new Set(cases.flatMap(r=>Object.keys(r.factors)))];
    const result=[], bundles=new Map();
    for (const name of names) {
      const binary=name.startsWith('Tag · ')||name==='Alcohol'||name==='Spent time with others'||name==='Sexual activity';
      const obs=cases.filter(r=>Number.isFinite(r.factors[name]) && !r.issue && !r.next.issue);
      if (!obs.length) continue;
      const cut=binary?0:median(obs.map(r=>r.factors[name]));
      const high=r=>r.factors[name]>cut;
      const count=obs.filter(high).length;
      const gap=Object.values(gapNames).includes(name);
      const item={name,cut,binary,count,other:obs.length-count,results:[],excluded:cases.length-obs.length,gap};
      item.assumed=obs.filter(r=>r.assumedTags?.includes(name)).length;
      if (binary && count && item.other && !item.assumed) {
        const key=obs.map(r=>r.i+'-'+Number(high(r))).join(',');
        if (bundles.has(key)) { bundles.get(key).name+=' + '+name; continue; }
        bundles.set(key,item);
      }
      result.push(item);
      if (Math.min(count,item.other)<7) { item.reason='Need seven observed days on each side.'; continue; }
      const buckets=[], lanes=new Map();
      for (const r of obs) {
        const weekend=weekends[r.i];
        const half=r.i<cases.length/2?0:1;
        const rest=part(r.context)+SEP+weekend+SEP+half+SEP+part(r.data[name]?.source)+SEP+
          part(gap?r.bedSource:null)+SEP+
          part(name==='Steps logged'?r.data.Steps?.source:name==='Previous sleep'?r.data.Sleep?.source:null);
        let lane=lanes.get(rest);
        if (!lane) lanes.set(rest,lane=[]);
        const side=high(r)?'a':'b';
        for (const [metric,v,head] of nexts[r.i]) {
          let bucket=lane[head];
          if (!bucket) buckets.push(bucket=lane[head]={metric,half,unit:v.unit,a:[],b:[]});
          bucket[side].push({i:r.i,v:v.v,factors:r.factors});
        }
      }
      const groups=new Map();
      for (const {metric,half,unit,a,b} of buckets) {
        for (const x of a) {
          if (!b.length) break;
          // The nearest day still free, the earlier one of two equally near. Both lists run in date order.
          let at=0;
          while (at+1<b.length && Math.abs(b[at+1].i-x.i)<Math.abs(b[at].i-x.i)) at++;
          if (Math.abs(b[at].i-x.i)>21) continue;
          if (!groups.has(metric)) groups.set(metric,{metric,unit,pairs:[]});
          const y=b.splice(at,1)[0];
          groups.get(metric).pairs.push({half,a:x.v,b:y.v,high:x.factors,low:y.factors});
        }
      }
      for (const {metric,unit,pairs} of groups.values()) {
        if (pairs.length<7 || gap && BEDS.includes(metric)) continue;
        const halves=[0,1].map(h=>pairs.filter(p=>p.half===h).map(p=>p.a-p.b));
        const diffs=pairs.map(p=>p.a-p.b), diff=mean(diffs);
        const spread=Math.sqrt(diffs.reduce((s,x)=>s+(x-diff)**2,0)/(pairs.length-1));
        const repeated=halves.every(h=>h.length>=3 && mean(h)*diff>0);
        item.results.push({metric,unit,n:pairs.length,a:round(mean(pairs.map(p=>p.a))),b:round(mean(pairs.map(p=>p.b))),
          linked:repeated?overlaps(name,pairs):[],
          diff:round(diff),spread:round(spread), repeated:repeated && Math.abs(diff)>bar(pairs.length)*spread/Math.sqrt(pairs.length),
          chance:diff ? chance(diff/(spread/Math.sqrt(pairs.length)),pairs.length) : 1});
      }
      if (!item.results.length) item.reason='Too few comparable pairs after matching travel, weekends, period and data source.';
    }
    settle(result);
    return result.sort((a,b)=>b.results.length-a.results.length);
  }

  // us: distances, loads and paces are worded in miles and pounds; matching still goes by what was stored.
  function benchmarks(rows, us) {
    const mi=0.6213711922, dist=km=>us ? round(km*mi)+' mi' : round(km)+' km', load1=kg=>us ? Math.round(kg*22.046226218)/10+' lb' : Math.round(kg*10)/10+' kg';
    const names=new Map();
    const sets=new Map();
    for (const r of rows) for (const e of r.lifts.concat(r.cardio)) {
      if (!e.effort) continue;
      const lift=e.type==='strength';
      if (!lift && !(e.km>0 && e.min>0)) continue;
      if (lift && e.mode!=='bodyweight' && e.sets.some(x=>x.kg==null)) continue;
      const setup=lift?[e.exercise,e.variant,e.mode,e.sets.map(x=>(x.side||'')+(x.kg==null?'BW':x.kg+'kg')).join('/')].filter(Boolean).join(' · '):e.activity+' · '+e.km+' km';
      const k=setup+' · effort '+e.effort+'/10';
      if (lift) {
        // "4 sets at 135 lb" when they're all the same, else each set's load.
        const loads=e.sets.map(x=>x.kg==null ? 'bodyweight' : load1(x.kg)), same=loads.every(l=>l===loads[0]);
        const how=e.mode==='perHand' ? 'per hand' : '';
        names.set(k,[e.exercise,e.variant,how,same ? e.sets.length+(e.sets.length===1?' set ':' sets ')+(loads[0]==='bodyweight'?'':'at ')+loads[0] : loads.join(', '),'effort '+e.effort+'/10'].filter(Boolean).join(' · '));
      } else names.set(k,e.activity+' · '+dist(e.km)+' · effort '+e.effort+'/10');
      if (!sets.has(k)) sets.set(k,new Map());
      const series=sets.get(k);
      const kg=r.data.Weight?.v, load=lift && e.mode==='total' && e.sets.every(x=>x.kg===e.sets[0].kg) ? e.sets[0].kg : null;
      const ratio=load && kg ? round(load/kg) : null;
      const amount=lift?e.sets.reduce((s,x)=>s+x.reps,0):round(e.min/(us ? e.km*mi : e.km));
      series.set(r.d,series.has(r.d)?null:{amount,ratio,unit:lift?'reps':us?'min/mi':'min/km',d:r.d});
    }
    return [...sets].map(([k,m])=>({label:names.get(k),points:[...m.values()].filter(Boolean)})).filter(x=>x.points.length>=2);
  }

  // Rolling origin, out-of-sample comparison with the person's prior mean. No future observations in training.
  function forecast(rows) {
    const history=[], errors=[];
    for (const r of rows) {
      const x=r.data.Readiness, y=r.data['Morning energy'];
      if (!x || !y) continue;
      const train=history.filter(h=>h.source===x.source);
      if (train.length>=14) {
        const base=mean(train.map(p=>p.y)), nearest=train.sort((a,b)=>Math.abs(a.x-x.v)-Math.abs(b.x-x.v)).slice(0,7);
        const pred=mean(nearest.map(p=>p.y));
        errors.push([Math.abs(pred-y.v),Math.abs(base-y.v)]);
      }
      history.push({source:x.source,x:x.v,y:y.v});
    }
    return errors.length>=14 ? {n:errors.length,model:round(mean(errors.map(e=>e[0]))),base:round(mean(errors.map(e=>e[1])))}:null;
  }
  /* Nutrients that run short (or over a limit) on average. Only days you confirmed as fully logged count, and for each
     nutrient only the days where every food had a value for it, so a gap in the data never reads as a gap in your diet.
     Reference: your own target where you set one, else the FDA Daily Value (21 CFR 101.9, 2016 rule), the adult label
     reference. Needs 3 such days or more. An average under 80% of the reference is "low"; over a limit is "high". */
  const DV={protein:50,fiber:28,potassium:4700,calcium:1300,iron:18,vitC:90,vitD:20};
  const LIMIT={sodium:2300,satFat:20,chol:300};
  // What a day should hold for this age and sex, where it differs from the label's one figure for everyone (National
  // Academies reference intakes). Without both, the Daily Value stays.
  function refsFor(sex,age) {
    if (!(age>=19) || (sex!=='m' && sex!=='f')) return {};
    const m=sex==='m';
    return {potassium:m?3400:2600,calcium:age>70 || !m && age>50?1200:1000,iron:!m && age<=50?18:8,vitC:m?90:75,vitD:age>70?20:15};
  }
  function nutrientGaps(S,end,n=28) {
    const ds=days(end,n).filter(d=>S.foodComplete && S.foodComplete[d]), g=plan(S,end), mine=refsFor(S.sex,+S.hrAge), out=[];
    const sums=ds.map(d=>LS.summary(S,d)).filter(s=>s.foods>0);
    for (const key of Object.keys(DV).concat(Object.keys(LIMIT))) {
      const vals=sums.map(s=>{const x=s.nutrients.find(v=>v.key===key); return x && x.n===s.foods ? Math.round((x.total+(x.supp||0))*10)/10 : null;}).filter(v=>v!=null);
      if (vals.length<3) continue;
      const lim=key in LIMIT, own=!lim && g[key]>0, ref=own ? g[key] : lim ? LIMIT[key] : mine[key]||DV[key], avg=mean(vals), pct=avg/ref;
      const f=LS.TYPES.food.fields.find(x=>x.k===key)||{label:key,unit:''};
      if (lim ? pct>1 : pct<0.8) out.push({key,label:f.label,unit:f.unit,avg:round(avg),ref,pct:Math.round(pct*100),n:vals.length,kind:lim?'high':'low',refName:own?'your target':lim?'Daily Value limit':mine[key]?'the amount for your age and sex':'Daily Value'});
    }
    out.sort((a,b)=>(a.kind==='low'?a.pct:200-a.pct)-(b.kind==='low'?b.pct:200-b.pct));
    return {confirmed:sums.length,items:out};
  }
  // Fixed priority and minimum coverage avoid selecting the largest apparent change.
  function highlight(items,priorities) {
    const focus={sleep:'Sleep',energy:'Morning energy',fitness:'Readiness',focus:'Focus',calm:'Morning stress'};
    const metrics=new Set([...(priorities||[]).map(k=>focus[k]).filter(Boolean),'Sleep','Morning energy','Readiness','HRV','energy']);
    const order=['Dinner','Eating window','Last movement log','Last caffeine','Last food','First food','Movement minutes'];
    for (const metric of metrics) for (const name of order) {
      const item=items.find(x=>x.name===name);
      const result=item?.results.find(x=>x.metric===metric && x.n>=14 && x.repeated && !(x.chance>.05/(order.length*metrics.size)) && x.diff!==0); // it leads the page, so luck gets one chance in twenty over all it could have been
      if (result) return {item,result};
    }
    return null;
  }
  const api={bar,chance,timing,gapNames,highlight,days,plan,goals,measures,collect,patterns,benchmarks,forecast,round,mean,nutrientGaps,refsFor,DV,LIMIT};
  if (typeof module!=='undefined') module.exports=api; else root.LumenOptimize=api;
})(this);
