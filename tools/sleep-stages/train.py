import sys,numpy as np,torch,torch.nn as nn,data,pickle,time
torch.set_num_threads(1);IN=15;import os;AL=float(os.environ.get('AL','.4'))
class Net(nn.Module):
    def __init__(s,h=24):
        super().__init__();s.a=nn.Conv1d(IN,h,1);s.c=nn.ModuleList([nn.Conv1d(h,h,5,padding=2*k,dilation=k) for k in(1,2,4,8,16,32,8,1)]);s.o=nn.Conv1d(h,4,1);s.dr=nn.Dropout(.15)
    def forward(s,x):
        x=s.a(x.transpose(1,2))
        for c in s.c: x=x+s.dr(torch.relu(c(x)))
        return s.o(x).transpose(1,2)
def batch(L):
    n=max(len(y) for _,y in L);X=torch.zeros(len(L),n,IN);Y=torch.full((len(L),n),-1)
    for i,(x,y) in enumerate(L): X[i,:len(y)]=torch.from_numpy(x);Y[i,:len(y)]=torch.from_numpy(y)
    return X,Y
def fit(T,seed,ep=45,h=24,w=(1.,1.,1.3,1.2)):
    torch.manual_seed(seed);rng=np.random.default_rng(seed);m=Net(h);ep_n=ep;B=12;o=torch.optim.AdamW(m.parameters(),3e-3,weight_decay=1e-2);sch=torch.optim.lr_scheduler.OneCycleLR(o,6e-3,total_steps=ep*((len(T)+B-1)//B));C=nn.CrossEntropyLoss(torch.tensor(w),ignore_index=-1,label_smoothing=.05)
    for e in range(ep):
        m.train();q=rng.permutation(len(T))
        for i in range(0,len(q),B):
            X,Y=batch([data.make(T[j],rng) for j in q[i:i+B]]);Z=m(X);bo=torch.tensor([T[j]['src']=='b' for j in q[i:i+B]])[:,None]
            M=bo&(Y==1)&(torch.rand(Y.shape)>AL);Y1=torch.where(M,-1,Y);lp=torch.log_softmax(Z,-1);l=C(Z.reshape(-1,4),Y1.reshape(-1))*(~M&(Y>=0)).sum()/(Y>=0).sum()-(torch.logsumexp(lp[...,1:3],-1)[M]).sum()/(Y>=0).sum();o.zero_grad();l.backward();nn.utils.clip_grad_norm_(m.parameters(),1.);o.step();sch.step()
    m.eval();return m
def pred(m,d,**kw):
    x,_=data.make(d,None,**kw)
    with torch.no_grad(): return torch.softmax(m(torch.from_numpy(x)[None]),-1)[0].numpy()
def folds(D,K=5):
    P=sorted(set(d['pid'] for d in D));np.random.default_rng(1).shuffle(P);f={p:i%K for i,p in enumerate(P)};return [f[d['pid']] for d in D]
if __name__=='__main__':
    k=int(sys.argv[1]);tag=sys.argv[2];h=int(sys.argv[3]) if len(sys.argv)>3 else 24;ep=int(sys.argv[4]) if len(sys.argv)>4 else 45;D=data.load();F=folds(D);data.pool([d for d,f in zip(D,F) if f!=k and d['src']!='a']);t=time.time()
    m=fit([d for d,f in zip(D,F) if f!=k and d['src']!='a'],k,h=h,ep=ep);R=[]
    for d,f in zip(D,F):
        if f==k and d['src']!='a' or d['src']=='a':
            R.append(dict(k=d['k'],src=d['src'],y=d['y'],p=pred(m,d,gain=1.5),q=pred(m,d,mot=False),r1=pred(m,d,gain=1.1) ,r2=pred(m,d,coarse=True,gain=1.5)))
    pickle.dump(R,open('../cv_%s_%d.pkl'%(tag,k),'wb'));torch.save(m.state_dict(),'../m_%s_%d.pt'%(tag,k));print(k,round(time.time()-t),flush=True)
