import numpy as np,glob,json
rng=np.random.default_rng(0)
import sys
for p in ([] if len(sys.argv)>1 else glob.glob('../ext/boas*.npz')+glob.glob('../ext/hmc*.npz')):
    z=np.load(p);t=z['t'];ib=np.diff(t)*1000
    if 'hmc' in p: ib=ib+rng.normal(0,6,len(ib))   # a finger sensor's beats are a little less exact than an ECG's
    json.dump(dict(beats=[[round(float(a),3),round(float(b))] for a,b in zip(t[1:],ib) if 300<=b<=2000],n=len(z['st'])),open(p.replace('.npz','.json').replace('/ext/','/js/'),'w'))
for p in glob.glob('../ext/acc*.npz'):
    z=np.load(p);h=z['hr'];h=h[h[:,0].argsort()];h=h[h[:,1]>30];g=np.arange(0,int(z['dur']));nx=np.searchsorted(h[:,0],g).clip(1,len(h)-1);ok=(h[nx,0]-h[nx-1,0])<20;h=np.c_[g,np.interp(g,h[:,0],h[:,1])][ok]
    json.dump(dict(beats=[[round(float(a),2),round(60000/float(b))] for a,b in h if b>30],n=len(z['st'])),open(p.replace('.npz','.json').replace('/ext/','/js/'),'w'))
