import sys,os,torch,train,data,numpy as np
s,h,ep=int(sys.argv[1]),int(sys.argv[2]),int(sys.argv[3]);D=[d for d in data.load() if d['src']!='a'];data.pool(D);m=train.fit(D,100+s,h=h,ep=ep);torch.save(m.state_dict(),'../final_%d_%d.pt'%(h,s))
