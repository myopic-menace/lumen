import numpy as np,glob,csv,os
pid={r['participant_id'][4:]:r['pid'] for r in csv.DictReader(open('../data/ch/participants.tsv'),delimiter='\t')}
SC=np.array([.12,.55,.45,.5,1.1,1.0,1.0,.2,.05,.08,.3],'f4');REL=[0,1,2,3,4,5,6,8]
def norm(x):
    x=x.copy();m=np.nanmedian(x[:,REL],0);p10=np.nanpercentile(x[:,0],10);lo=(x[:,0]-p10)/SC[0]
    x[:,REL]-=m;x[:,7]-=.5;x[:,10]-=1;x/=SC;x=np.c_[x,lo];return np.nan_to_num(np.clip(x,-5,5),nan=0.).astype('f4')
def levels(mv,n,gain=1.,shift=0,coarse=False,floor=1.):
    """How strong the strongest second of each half minute was: logs over the night's quiet level, 0 when still."""
    if not len(mv): return None
    v=np.r_[np.zeros(shift),np.nan_to_num(mv)];v=np.r_[v,np.zeros(max(0,30*n-len(v)))][:30*n].reshape(n,30).max(1)
    b=np.percentile(v[v>0],20) if (v>0).any() else 1.;m=np.clip((gain*np.log(np.maximum(v,1e-9)/b)-floor)/2,0,2.5)
    if coarse: k=n//2;q=m[:2*k].reshape(-1,2).max(1);q=np.where(q>.7,np.round(q*2)/2,0);m=m.copy();m[:2*k]=np.repeat(q,2)
    return m.astype('f4')[:,None]
def load():
    D=[]
    for p in sorted(glob.glob('../js/*.f32')):
        k=os.path.basename(p)[:-4];z=np.load('../ext/%s.npz'%k);x=np.fromfile(p,'<f4').reshape(-1,11);st=z['st'].astype(int);n=min(len(st),len(x))
        src='b' if k[0]=='b' else k[0]
        if src=='a': x[:,[2,4,7,8]]=np.nan
        y=np.array([0,1,1,2,3,-1,-1,-1,-1,-1])[st[:n]];
        if (np.isfinite(x[:,0]).mean()<.6) or (y>0).sum()<240: print('left out',k);continue
        D.append(dict(k=k,src=src,pid=src+(pid[k[4:]] if src=='b' else k),x=x[:n],y=y,mv=z['mv']))
    return D
POOL=None
def bins(x,y):  # stage and how far the heart rate jumped in that half minute
    r=x[:,9];return np.where(y<0,-1,y*3+np.where(np.isfinite(r),(r>.05).astype(int)+(r>.12),1))
def pool(D):
    global POOL;POOL={}
    for d in D:
        if d['src']=='h' or not len(d['mv']): continue
        q=bins(d['x'],d['y'])
        for kw in [dict(),dict(gain=1.4),dict(gain=1.7)]:
            l=levels(d['mv'],len(q),**kw)[:,0]
            for b in np.unique(q): POOL.setdefault((str(kw),b),[]).append(l[q==b])
    POOL={k:np.concatenate(v) for k,v in POOL.items()}
def fake(d,rng):  # a lab night without a movement sensor gets movement drawn from nights that have one, by stage and heart rate jump
    q=bins(d['x'],d['y']);ks=sorted(set(k[0] for k in POOL));kw=ks[int(rng.integers(len(ks)))];l=np.zeros(len(q))
    for b in np.unique(q):
        g=q==b;v=POOL.get((kw,b if b>=0 else 0));l[g]=rng.choice(v,g.sum()) if v is not None else 0
    return l.astype('f4')[:,None]
def make(d,rng=None,mot=True,**kw):
    x,y=d['x'],d['y'];n=len(y)
    if rng is None: lv=(levels(d['mv'],n,**kw) if len(d['mv']) else fake(d,np.random.default_rng(5)) if d['src']=='h' else None) if mot else None;a,b=0,n
    else:
        lv=levels(d['mv'],n,gain=rng.uniform(1.,1.9),shift=int(rng.integers(0,16)),coarse=rng.random()<.25,floor=rng.uniform(.8,1.3)) if rng.random()<.85 else None
        if lv is None and not len(d['mv']) and rng.random()<.85: lv=fake(d,rng)
        s=np.where(y>0)[0];on,off=s[0],s[-1];a=int(rng.integers(0,min(on+40,n//4)+1)) if rng.random()<.7 else 0;b=int(rng.integers(max(off-30,n*3//4),n+1)) if rng.random()<.7 else n
    x=norm(x[a:b]);m=b-a;q=np.zeros((m,3),'f4')
    if lv is not None: q[:,:1]=lv[a:b];q[:,1]=1
    q[:,2]=np.arange(m)/960;
    if rng is not None:
        x+=rng.normal(0,.08,x.shape).astype('f4')
        if rng.random()<.2: x[:,[2,4,7,8]]=0
    return np.c_[x,q].astype('f4'),y[a:b]
