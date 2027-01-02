import numpy as np,glob,os,sys
from multiprocessing import Pool
def f(p):
    i=os.path.basename(p).split('_')[0];lab=np.loadtxt(p);dur=int(lab[-1,0])+30
    a=np.fromstring(open('../accel/%s_acceleration.txt'%i).read(),sep=' ').reshape(-1,4);a=a[(a[:,0]>=0)&(a[:,0]<dur)]
    s=a[:,0].astype(int);n=np.maximum(np.bincount(s,minlength=dur),1);v=0
    for k in(1,2,3): m=np.bincount(s,a[:,k],dur)/n;v=v+np.maximum(np.bincount(s,a[:,k]**2,dur)/n-m*m,0)
    mv=np.sqrt(v);mv[np.bincount(s,minlength=dur)==0]=np.nan
    h=np.loadtxt('../accel/%s_heartrate.txt'%i,delimiter=',');h=h[(h[:,0]>-60)&(h[:,0]<dur+60)]
    st=np.full(dur//30,-1);k=(lab[:,0]//30).astype(int);st[k]=lab[:,1];st[st==5]=9;st[st==4]=3;st[st==9]=4
    np.savez_compressed('../ext/acc%s.npz'%i,mv=mv,hr=h,st=st,dur=dur)
if __name__=='__main__':
    Pool(4).map(f,sorted(glob.glob('../accel/*_labeled_sleep.txt')))
    def table(pre):
        C={};n=0
        for p in sorted(glob.glob('../ext/%s*.npz'%pre)):
            z=np.load(p);mv=z['mv'];st=z['st']
            if not len(mv): continue
            base=np.nanpercentile(mv,20);n+=1
            for m in range(min(len(mv)//60,len(st)//2)):
                if st[2*m]!=st[2*m+1] or st[2*m]<0 or st[2*m]>4: continue
                s=mv[60*m:60*m+60];C.setdefault(st[2*m],[]).append([np.nanmax(s)/base,np.sum(s>3*base),np.sum(s>10*base)])
        print(pre,n,'base',base)
        for k in sorted(C): 
            q=np.array(C[k]);print(k,len(q),'secs>3x: >=1 %.2f >=3 %.2f >=8 %.2f | >10x: >=1 %.2f >=3 %.2f >=8 %.2f'%tuple([(q[:,1]>=j).mean() for j in(1,3,8)]+[(q[:,2]>=j).mean() for j in(1,3,8)]))
    table('boas');table('acc')
