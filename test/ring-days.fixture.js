/* A made-up multi-day ring events file at roughly real densities, for the incremental-build test (0.65). */
// Synthetic 14 days of ring events at realistic densities (guesses): per night 8h
// 0x5d every 5 min (8 pairs/event), 0x46 temps per minute, 0x6a every 5 min, 0x6f SpO2 30 s/event,
// 0x60 IBI 6 beats/event all day (daytime HR) at ~1 event / 6 s while still, 0x50 MET 13 bins / 13 min, 0x76 per night.
function hx(arr){return arr.map(x=>(x<16?'0':'')+x.toString(16)).join('');}
function le32(v){return hx([v&255,(v>>8)&255,(v>>16)&255,(v>>>24)&255]);}
module.exports=function(days, stages){
  var L=[], S0=1000000, base=Date.UTC(2026,11,2,5,30)/1000; // 10:30 PM MST Dec 1
  L.push('A '+S0+' '+base);
  function ev(t,ts,h){L.push('E '+t.toString(16)+' '+ts+' '+h);}
  for(var d=0; d<days; d++){
    var S=S0+d*864000, E=S+8*36000;
    ev(0x76,E+50,le32(S)+le32(E));
    if(stages){var ph=[];for(var i=0;i<960;i++)ph.push(i<20?3:[0,0,1,1,1,1,1,1,2,2][i%10]);var by=[];for(i=0;i<960;i+=4)by.push((ph[i]<<6)|(ph[i+1]<<4)|(ph[i+2]<<2)|ph[i+3]);for(i=0;i<by.length;i+=13)ev(0x5a,E+100+i,hx([1].concat(by.slice(i,i+13))));}
    for(var t=S+3000;t<E;t+=3000){var b=[];for(var k=0;k<1;k++)b.push(50+(t%7),40+(t%11));ev(0x5d,t,hx(b));ev(0x6a,t,hx([110,0,0,0,120,0,3,1,0,0]));}
    for(t=S;t<E;t+=600)ev(0x46,t,hx([0x48,0x0d,0x48,0x0d]));
    for(t=S;t<E;t+=300){var s=[0];for(k=0;k<30;k++)s.push(94+(k%3));ev(0x6f,t,hx(s));}
    // day 16h
    for(t=E;t<S+864000;t+=60){ var ib=[];for(k=0;k<14;k++)ib.push(0x60); ev(0x60,t,hx(ib)); }
    for(t=E;t<S+864000;t+=7800)ev(0x50,t,hx([1,30,30,12,12,12,12,12,12,12,12,12,12,12]));
  }
  return L.join('\n')+'\n';
};
