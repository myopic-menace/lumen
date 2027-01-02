import sys,os,subprocess,numpy as np,csv,edf
from scipy.signal import butter,sosfiltfilt,find_peaks,resample_poly
def parab(y,i):
    i=np.clip(i,1,len(y)-2);a,b,c=y[i-1],y[i],y[i+1];d=a-2*b+c;return i+np.where(np.abs(d)>1e-9,.5*(a-c)/np.where(np.abs(d)>1e-9,d,1),0)
def runmed(x,t,w):  # robust scale per block
    n=int(np.ceil(len(x)/w));m=np.array([np.percentile(x[i*w:(i+1)*w],t) for i in range(n)]);m=np.array([np.median(m[max(0,i-3):i+4]) for i in range(n)]);return np.interp(np.arange(len(x)),(np.arange(n)+.5)*w,m)
def pleth(x,fs):
    x=sosfiltfilt(butter(2,[.5,8],'band',fs=fs,output='sos'),x);d=np.gradient(x)*fs
    s=runmed(np.abs(x),90,int(10*fs));dn=d/(s+1e-6);th=runmed(dn,98,int(10*fs))
    p,_=find_peaks(dn/(th+1e-6),height=.45,distance=int(.4*fs));t=parab(d,p)/fs
    amp=np.array([x[i:i+int(.3*fs)].max()-x[max(0,i-int(.2*fs)):i+1].min() for i in p]);return t,amp,runmed(np.abs(x),90,int(10*fs))[p]
def ecg(x,fs):
    y=sosfiltfilt(butter(2,[5,25],'band',fs=fs,output='sos'),x)
    e=np.abs(y);th=runmed(e,98.5,int(5*fs));p,_=find_peaks(e/(th+1e-6),height=.5,distance=int(.35*fs));t=parab(e,p)/fs;return t,np.ones(len(t)),np.ones(len(t))
def get(u,f): subprocess.run(['curl','-sf','--retry','3',u,'-o',f],check=True)
def sec(x,fs): n=int(len(x)//fs);return x[:int(n*fs)].reshape(n,int(fs))
def boas(i):
    O='https://s3.amazonaws.com/openneuro.org/ds005555/sub-%d/eeg/sub-%d_task-Sleep_acq-'%(i,i);f='/tmp/dl/b%d.edf'%i
    if 'PSG_PULSE' not in open('../data/ch/%dp.tsv'%i).read(): return
    get(O+'psg_eeg.edf',f);h,a=edf.read(f,lambda l:l in('PSG_PULSE','PSG_THOR','PSG_ABD','PSG_THER'));os.remove(f)
    x,fs=a['PSG_PULSE'];t,amp,sc=pleth(x.astype(float),fs)
    rs={k:resample_poly(a['PSG_'+k][0].astype(float),1,int(a['PSG_'+k][1]//8)).astype('f4') for k in('THOR','ABD','THER') if 'PSG_'+k in a}  # for ../breathing-check
    if rs: np.savez_compressed('../resp/b%d.npz'%i,fs=8,**rs)
    dur=len(x)/fs;mv=np.zeros(0);rot=mv
    if 'IMU_1' in open('../data/ch/%dh.tsv'%i).read():
        get(O+'headband_eeg.edf',f);_,b=edf.read(f,lambda l:'IMU' in l);os.remove(f)
        mv=np.sqrt(sum(sec(b['HB_IMU_%d'%k][0],256).std(1)**2 for k in(1,2,3)));rot=np.array([sec(b['HB_IMU_%d'%k][0],256).mean(1) for k in(1,2,3)])
    r=list(csv.DictReader(open('../data/ch/%de.tsv'%i),delimiter='\t'));st=np.full(int(dur//30),-1)
    for q in r:
        k=int(float(q['onset'])//30)
        if k<len(st): st[k]=int(q['stage_hum'])
    np.savez_compressed('../ext/boas%d.npz'%i,t=t,amp=amp,sc=sc,mv=mv,rot=rot,st=st,start=h['start'],dur=dur);print(i,len(t),60*len(t)/dur,len(mv),len(st),flush=True)
def hmc(i):
    O='https://physionet-open.s3.amazonaws.com/hmc-sleep-staging/1.1/recordings/SN%03d'%i;f='/tmp/dl/h%d.edf'%i
    try: get(O+'.edf',f);get(O+'_sleepscoring.txt',f+'.txt')
    except Exception: print('none',i);return
    h,a=edf.read(f,lambda l:'ECG' in l);os.remove(f);x,fs=list(a.values())[0];t,amp,sc=ecg(x.astype(float),fs);dur=len(x)/fs;st=np.full(int(dur//30),-1)
    M={'Sleep stage W':0,'Sleep stage N1':1,'Sleep stage N2':2,'Sleep stage N3':3,'Sleep stage R':4};lo=[]
    for q in csv.reader(open(f+'.txt')):
        q=[z.strip() for z in q]
        if len(q)<5: continue
        if q[4] in M:
            k=int(round(float(q[2])/30))
            if 0<=k<len(st): st[k]=M[q[4]]
        elif 'ights' in q[4]: lo.append((q[4],float(q[2])))
    np.savez_compressed('../ext/hmc%d.npz'%i,t=t,amp=amp,sc=sc,mv=np.zeros(0),rot=np.zeros(0),st=st,start=h['start'],dur=dur,lights=str(lo));print(i,len(t),60*len(t)/dur,0,len(st),lo[:2],flush=True)
if __name__=='__main__':
    for z in sys.argv[2:]:
        try: {'b':boas,'h':hmc}[sys.argv[1]](int(z))
        except Exception as e: print('FAIL',z,repr(e),flush=True)
