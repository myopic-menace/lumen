import torch,sys,json,base64,numpy as np,data
# usage: export.py out.js model.pt model.pt ... ; 8 bit weights with one scale per output channel
D=[('a',1),('c.0',1),('c.1',2),('c.2',4),('c.3',8),('c.4',16),('c.5',32),('c.6',8),('c.7',1),('o',1)]
nets=[]
for f in sys.argv[2:]:
    sd=torch.load(f);L=[];raw=b''
    for k,d in D:
        w=sd[k+'.weight'].numpy();b=sd[k+'.bias'].numpy();s=np.abs(w).reshape(len(w),-1).max(1)/127+1e-12
        raw+=np.round(w/s[:,None,None]).astype('i1').tobytes();L.append({'out':w.shape[0],'in':w.shape[1],'k':w.shape[2],'d':d,'s':[float('%.5g'%x) for x in s],'b':[float('%.5g'%x) for x in b]})
    nets.append({'layers':L,'w':base64.b64encode(raw).decode()})
o={'scale':[round(float(x),3) for x in data.SC],'lean':[.2,0,0,0],'nets':nets}
open(sys.argv[1],'w').write("/* Weights of the sleep stage network (stages.js), made by tools/sleep-stages. Taught on two open sets of sleep lab nights:\n   Bitbrain Open Access Sleep (CC0) and the Haaglanden Medisch Centrum sleep staging database (CC BY 4.0). */\n(function (root) {\n  'use strict';\n  var N = "+json.dumps(o)+";\n  if (typeof module !== 'undefined' && module.exports) module.exports = N; else root.LumenStagesNet = N;\n})(this);\n")
