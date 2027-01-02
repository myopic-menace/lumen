import numpy as np,glob,os,json,sys
from scipy.signal import butter,sosfiltfilt,find_peaks
from multiprocessing import Pool
def rates(x,fs=8):
    x=sosfiltfilt(butter(2,[.1,.7],'band',fs=fs,output='sos'),np.nan_to_num(x));out=[];W=120*fs
    for s in range(0,len(x)-W,60*fs):
        w=x[s:s+W]*np.hanning(W);p=np.abs(np.fft.rfft(w,W*4))**2;f=np.fft.rfftfreq(W*4,1/fs);m=(f>.11)&(f<.6);k=np.argmax(p*m);out.append(60*f[k] if p[(abs(f-f[k])<.03)].sum()>.35*p[m].sum() else np.nan)
    return np.array(out)
def f(p):
    i=int(os.path.basename(p)[1:-4]);q='../ext/boas%d.npz'%i
    if not os.path.exists(q):return
    z=np.load(p);e=np.load(q);R=[rates(z[k]) for k in('THOR','ABD','THER') if k in z]
    if len(R)<2:return
    n=min(map(len,R));R=np.array([r[:n] for r in R]);st=e['st'];ok=[]
    sl=np.array([ (st[2*m:2*m+4]>0).all() and len(st[2*m:2*m+4])==4 for m in range(n)])
    med=np.full(n,np.nan)
    for m in range(n):
        v=R[:,m];v=v[~np.isnan(v)]
        if len(v)>=2:
            c=np.median(v);g=v[abs(v-c)<1]
            if len(g)>=2:med[m]=g.mean()
    t=e['t'];ib=np.r_[0,np.diff(t)*1000];amp=e['amp']
    json.dump(dict(i=i,ref=[None if np.isnan(x) else round(float(x),2) for x in med],sl=[bool(x) for x in sl],b=[[round(float(a),3),round(float(b)) if 300<=b<=2000 else 0,round(float(c),2)] for a,b,c in zip(t,ib,amp)]),open('../js/r%d.json'%i,'w'))
if __name__=='__main__':Pool(3).map(f,glob.glob('../resp/b*.npz'))
