import numpy as np
def head(b):
    ns=int(b[252:256]);hb=int(b[184:192]);nr=int(b[236:244]);dur=float(b[244:252]);o=256;f={}
    for k,w in [('label',16),('tr',80),('dim',8),('pmin',8),('pmax',8),('dmin',8),('dmax',8),('pre',80),('n',8),('res',32)]:
        f[k]=[b[o+i*w:o+(i+1)*w].decode('latin1').strip() for i in range(ns)];o+=ns*w
    return dict(ns=ns,hb=hb,nr=nr,dur=dur,start=b[168:184].decode(),**f)
def read(path,want):
    b=open(path,'rb').read();h=head(b);n=[int(x) for x in h['n']];tot=sum(n);nr=(len(b)-h['hb'])//(2*tot)
    a=np.frombuffer(b,'<i2',count=nr*tot,offset=h['hb']).reshape(nr,tot);off=np.cumsum([0]+n);out={}
    for i,l in enumerate(h['label']):
        if want(l):
            pm,px,dm,dx=[float(h[k][i]) for k in('pmin','pmax','dmin','dmax')]
            out[l]=(((a[:,off[i]:off[i+1]].reshape(-1)-dm)*(px-pm)/(dx-dm)+pm).astype('f4'),n[i]/h['dur'])
    return h,out
