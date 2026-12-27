"""Learn to read swaras from Shivkumar Kalyanaraman's notations and recordings, and write models/notation.onnx and .json.

    pip install numpy torch onnx onnxruntime      (and ffmpeg)
    python tools/learn_notation.py folder 1200

folder/songs.json lists the songs: [{"title", "raga", "tala", "page", "mp3"}], page being the notation in folder/pages and
mp3 the recording in folder/mp3, both downloaded from https://www.shivkumar.org/music/. He allows copying for
non-commercial use with credit; use only the recordings that he sings himself, and wait between downloads.
Leave out the seven varnams of the Carnatic Varnam Dataset, which test the result.

1. Each page is read into swaras with lengths. Pages do not mark octaves, so those come from the shortest path.
2. Counts of which swara follows which go to notation.json.
3. The notation is lined up with the recording by dynamic programming: lines may repeat, be skipped or give way to other
   singing. Sa and speed are searched for. Songs whose lines do not come out in their printed order are left out.
4. A small convolutional network learns from those pairs which swara is written, given the melody and the scale.
   One song in six is kept aside.
"""
import collections, glob, html, json, os, pathlib, re, subprocess, sys, time, unicodedata, warnings
from multiprocessing import Pool

import numpy as np

HERE = pathlib.Path(__file__).resolve().parent.parent
T = dict(S=0, R1=1, R2=2, R3=3, G1=2, G2=3, G3=4, M1=5, M2=6, P=7, D1=8, D2=9, D3=10, N1=9, N2=10, N3=11)


# ---- raaga names as the pages spell them ----
R=[r for r in json.load(open(HERE / 'lib/raagas.json')) if r.get('up')]
def fold(s):
    s=re.sub(r'\(.*?\)','',s.lower()); s=re.sub(r'\bragam\b|\braga\b','',s); s=re.sub(r'[^a-z]','',s)
    s=re.sub(r'gowlai|gowla|goulai','gaula',s); s=re.sub(r'ow','au',s)
    for a,b in (('th','t'),('sh','s'),('dh','d'),('bh','b'),('kh','k'),('mb','m'),('ee','i'),('oo','u'),('ou','au'),('w','v')): s=s.replace(a,b)
    s=re.sub(r'(.)\1+',r'\1',s); return re.sub(r'i?$','',s) if len(s)>4 else s
X={'natakuranj':'Natakurinji','nata':'Nattai','natai':'Nattai','surut':'Surati','senjurut':'Senchurutti','durbar':'Darbar','sre':'Sri','bauli':'Bauli','brindavan':'Brindavana Saranga','amrutavarsin':'Amritavarshini','subapantuvaral':'Subhapantuvarali','kamas':'Kamas','naayak':'Nayaki','saaranga':'Saranga','saurastram':'Saurashtram','jonpur':'Jaunpuri','kamboj':'Kambhoji','vegavahin':'Chakravakam','kambod':'Kambhoji','kamod':'Kambhoji','kamoj':'Kambhoji','yadukulakamod':'Yadukulakambhoji','harikamod':'Harikambhoji'}
NAMED={}
for r in R: NAMED.setdefault(fold(r['name']),r)
B={r['name']:r for r in R}
def find(s): k=fold(s); return next((r for r in R if r['name'].lower()==s.lower()),None) or NAMED.get(k) or B.get(X.get(k,''))


# ---- 1. pages into swaras ----
UP,DN='\x01','\x02'
def lines(f):
    s=open(f,encoding='cp1252',errors='replace').read(); i=s.lower().find('<body'); s=s[max(i,0):]
    s=re.sub(r'<!--.*?-->|<style.*?</style>','',s,flags=re.S|re.I); s=re.sub(r'\s+',' ',s)
    s=re.sub(r'<u>',UP,s,flags=re.I); s=re.sub(r'</u>',DN,s,flags=re.I)
    s=re.sub(r'<br[^>]*>|</p>|</tr>|</h\d>|</div>|</li>','\n',s,flags=re.I); s=re.sub(r'<span style=.mso-tab-count:\d+.>','  ',s)
    t=html.unescape(re.sub(r'<[^>]+>','',s)).replace('\xa0',' ').replace('–','-').replace('—','-').replace('…','')
    t=unicodedata.normalize('NFKD',t)
    return [re.sub(r'\s+',' ',x).strip() for x in t.split('\n') if x.strip(' \x01\x02')]
SW=re.compile(r"^[SRGMPDNsrgmpdn,;|\-() \x01\x02.\[\]/:'\d*\u0307\u0323]+$")
def printed(L):   # the scale at the top of the page
    out={}
    for x in L[:40]:
        for key,pat in (('up',r'\bARO\w*\s*:?\s*([SRGMPDN\d ,;.*()]+)'),('down',r'\bAV[AO]\w*\s*:?\s*([SRGMPDN\d ,;.*()]+)')):
            m=re.search(pat,re.sub('[\x01\x02\u0307\u0323]','',x))
            if m and key not in out: out[key]=' '.join(re.findall(r'[SRGMPDN]\d?',m[1]))
    return out
def notes(x):
    out=[]; u=False; num=re.match(r'^[\s(]*\d+[.)a-z]*\s*',x); x=x[num.end():] if num else x; x=re.sub(r'\d+','',x)
    for c in x:
        if c==UP: u=True
        elif c==DN: u=False
        elif c in 'SRGMPDN': out.append([c,1 if u else 2])
        elif c in 'srgmpdn': out.append([c.upper(),.5 if u else 1])
        elif c in '\u0307\u0323' and out and len(out[-1])>=2 and out[-1][0] in 'SRGMPDN': out[-1]=out[-1][:2]+[1 if c=='\u0307' else -1]
        elif c in ',;':
            l=(1 if c==',' else 2)*(.5 if u else 1)
            q=next((o for o in reversed(out) if o[0] not in '-|'),None)
            if q: q[1]+=l
            else: out.append(['.',l])
        elif c=='-' : out.append(['-',0])
        elif c=='|':
            if out and out[-1][0]=='|': out[-1][0]='||'
            else: out.append(['|',0])
    return out
def octaves(seq,sem):   # nearest-note path, kept near the middle octave
    if not seq: return []
    best=[(max(0,abs(12*o+sem[seq[0]]-6)-9)*.5) for o,n in ((-1,seq[0]),(0,seq[0]),(1,seq[0]))]; back=[]
    for a,b in zip(seq,seq[1:]):
        nb=[];bk=[]
        for o in (-1,0,1):
            y=12*o+sem[b]; c=[best[p+1]+min(abs(y-12*p-sem[a]),14) for p in(-1,0,1)]; k=min(range(3),key=c.__getitem__); nb.append(c[k]+max(0,-3-y)*.3+max(0,y-19)*.3); bk.append(k)
        best=nb; back.append(bk)
    k=min(range(3),key=best.__getitem__); out=[k-1]
    for bk in reversed(back): k=bk[k]; out.append(k-1)
    return out[::-1]
def song(f,raga=''):
    L=lines(f); sc=printed(L); k=find(raga); sc=dict(up=k['up'],down=k['down']) if k else sc; sem={'S':0,'R':2,'G':4,'M':5,'P':7,'D':9,'N':11}
    for s in re.findall(r'[RGMDN]\d',sc.get('down','')+' '+sc.get('up','')): sem.setdefault('_'+s[0],None); sem[s[0]]=T.get(s,sem[s[0]])
    out=[]; started=False
    for x in L:
        c=x.replace(UP,'').replace(DN,'')
        if re.search(r'\bA(RO|VA|VO)|Ragam|Raagam',c): started=True; continue
        if '|' not in c or not SW.match(x): continue
        n=notes(x)
        if sum(q[0] in 'SRGMPDN' for q in n)<3: continue
        out.append(n)
    seq=[q for l in out for q in l if len(q[0])==1 and q[0] in sem]
    marked=sum(len(q)==3 for q in seq)
    for q,o in zip(seq,octaves([q[0] for q in seq],sem)):
        if marked>20: q.append(0) if len(q)==2 else None     # the page itself marks the octave
        else: q[2:]=[o]
    return dict(octaves='marked' if marked>20 else 'inferred',up=sc.get('up',''),down=sc.get('down',''),lines=out)


# ---- 2. which swara follows which ----
def seqs(d,scale):   # semitones above middle Sa, repeats merged, split at line ends
    deg={}
    for s in (scale['down']+' '+scale['up']).split(): deg.setdefault(s[0],set()).add(T[s])
    for l in d['lines']:
        q=[]
        for n in l:
            if len(n)!=3: continue
            c=deg.get(n[0]); 
            if not c: q.append(None); continue
            k=min(c,key=lambda v:abs(v-(q[-1]%12 if q and q[-1] is not None else 6)))+12*n[2]
            if not q or q[-1]!=k: q.append(k)
        run=[]
        for k in q+[None]:
            if k is None:
                if len(run)>2: yield run
                run=[]
            else: run.append(k)
def counts(songs):
    two = collections.defaultdict(collections.Counter); steps = collections.Counter()
    for d in songs:
        r = find(d['raga'])
        if not r: continue
        ladder = sorted({T[s] for s in (r['up'] + ' ' + r['down']).split()}); rank = lambda k: ladder.index(k % 12) + len(ladder) * (k // 12)
        for q in seqs(d, r):
            for a, b in zip(q, q[1:]): two[r['name']][f'{a % 12},{b - a}'] += 1; steps[str(max(-6, min(6, rank(b) - rank(a))))] += 1
    return dict(steps=steps, two=two)


# ---- 3. notation lined up with the recording ----
def pitch(f):   # cents above 55 Hz every 10 ms
    import onnxruntime as ort
    o=ort.SessionOptions(); o.intra_op_num_threads=1; o.log_severity_level=3; s=ort.InferenceSession(str(HERE / 'models/swiftf0.onnx'),o)
    x=np.frombuffer(subprocess.run(['ffmpeg','-v','error','-i',f,'-ac','1','-ar','16000','-f','f32le','-'],capture_output=True).stdout,np.float32).copy(); x*=.25/max(np.percentile(abs(x),99.9),1e-4)
    N=len(x)//256; hz=np.zeros(N);cf=np.zeros(N);C=3000
    for a in range(0,N,C):
        l=max(0,a-11); seg=x[l*256:min(N,a+C+10)*256]
        if len(seg)<4096: seg=np.pad(seg,(0,4096-len(seg)))
        p,c=s.run(['pitch','confidence'],{'audio':seg[None],'fmin':np.array(60,np.float32),'fmax':np.array(1100,np.float32)}); e=min(a+C,N); hz[a:e]=p.ravel()[a-l:a-l+e-a]; cf[a:e]=c.ravel()[a-l:a-l+e-a]
    n=len(x)//160; at=np.arange(n)*.625; k=np.minimum(at.astype(int),N-1); l=np.minimum(k+1,N-1); w=at-k; near=abs(np.log2(hz[l]/hz[k]))<.2
    v=np.where(near,hz[k]*(hz[l]/hz[k])**w,np.where(w<.5,hz[k],hz[l])); ok=np.where(w<.5,cf[k],cf[l])>=.5; return np.where(ok,1200*np.log2(v/55),np.nan).astype(np.float32)
def units(d,scale):   # flattened notation: swara (0-11) per third of a unit, and the line each belongs to
    deg={}
    for s in scale['down'].split()+scale['up'].split(): deg.setdefault(s[0],[]).append(T[s])
    val=[];line=[];start=[];note=[];k=0
    for i,l in enumerate(d['lines']):
        n=[q for q in l if len(q)==3 and q[0] in deg]
        if len(n)<3: continue
        start.append(len(val))
        for q in n:
            m=max(1,int(round(q[1]*3))); val+= [deg[q[0]][0]]*m; note+=[k]*m; line+=[len(start)-1]*m; k+=1
    return np.array(val),np.array(line),np.array(start),np.array(note)
def tonic(c,val):   # Sa that best explains how long each swara lasts
    h=np.bincount(val,minlength=12).astype(float); t=np.zeros(120); 
    for i,v in enumerate(h): t[(i*10+np.arange(-2,3))%120]+=v*np.array([.4,.8,1,.8,.4])
    x=np.bincount((np.round(c[~np.isnan(c)]/10).astype(int))%120,minlength=120).astype(float); x=np.sqrt(x); t=np.sqrt(t)+.0
    s=[np.dot(np.roll(t,k)-t.mean(),x) for k in range(120)]; o=np.argsort(s)[::-1]; return [int(k)*10 for k in o[:1]]+[int(k)*10 for k in o if min(abs(int(k)-int(o[0]))%120,120-abs(int(k)-int(o[0]))%120)>4][:2]
def go(c,sa,val,line,start,u,FILL=1.6,MOVE=.35,LINE=8):   # u: steps of 10 ms for one unit
    dt=u/3; n=int(len(c)/dt); idx=lambda i:slice(int(i*dt),max(int(i*dt)+1,int((i+1)*dt))); x=np.array([np.nanmedian(c[idx(i)]) if np.mean(np.isnan(c[idx(i)]))<.5 else np.nan for i in range(n)])-sa
    ok=~np.isnan(x); y=np.where(ok,x,0); s=np.convolve(y,np.ones(5),'same'); w=np.convolve(ok,np.ones(5),'same'); mid=np.where(w>0,s/np.maximum(w,1),np.nan); mid=np.where(ok,mid,np.nan)
    dist=lambda z,k:np.abs((z-100*k+600)%1200-600); far=lambda e:np.minimum(e/90,2.6)**2/2
    E=np.stack([.4*far(dist(x,k))+.6*far(dist(mid,k)) for k in range(12)]); E[:,~ok]=.7
    P=len(val); end=np.r_[start[1:],P]-1; nl=len(start); INF=1e9; S=np.full(P,INF); S[start]=0; fill=0.; back=np.zeros((n,P),np.int8); src=np.zeros((n,nl),np.int32); fb=np.zeros(n,np.int32); first=np.zeros(P,bool); first[start]=True
    for i in range(n):
        ends=S[end]; a=np.stack([S+MOVE,np.r_[INF,S[:-1]],np.r_[INF,INF,S[:-2]]+MOVE]); a[1][first]=INF; a[2][first]=INF; sec=np.r_[False,first[:-1]]; a[2][sec]=INF
        b=a.argmin(0); v=a[b,np.arange(P)]
        # to the start of a line: the same line again, the next, one further on, or out of the filler
        c1=np.stack([ends+LINE*.4,np.r_[INF,ends[:-1]],np.r_[INF,INF,ends[:-2]]+LINE,np.r_[ends[1:],INF]+LINE*1.5]); q=c1.argmin(0); w1=c1[q,np.arange(nl)]; far0=ends.min()+3*LINE; f0=fill+LINE
        m=np.stack([w1,np.full(nl,far0),np.full(nl,f0)]); z=m.argmin(0); w2=m[z,np.arange(nl)]; prev=np.where(z==0,np.arange(nl)+np.array([0,-1,-2,1])[q],np.where(z==1,ends.argmin(),-1))
        take=w2<v[start]; v[start]=np.where(take,w2,v[start]); b[start]=np.where(take,3,b[start]); src[i]=prev
        j=int(S.argmin()); nf=min(fill,S[j]+2*LINE); fb[i]=-1 if fill<=S[j]+2*LINE else j; fill=nf+(FILL*.55 if ok[i] else .3); S=v+E[val,i]; back[i]=b
    path=np.full(n,-1); p=int(S.argmin()); 
    if fill<S[p]: p=-1
    tot=min(fill,S.min())
    ln={int(s):k for k,s in enumerate(start)}
    for i in range(n-1,-1,-1):
        path[i]=p
        if p<0: p=int(fb[i])
        else:
            b=back[i,p]; p= p if b==0 else p-1 if b==1 else p-2 if b==2 else (lambda e:int(end[e]) if e>=0 else -1)(int(src[i,ln[p]]))
    return tot/n,path,x
def scale(d):   # the raaga's usual scale, else the page's own
    r = find(d['raga'])
    if r: return r
    ok = lambda x: len(x.split()) >= 5 and all(q in T for q in x.split())
    return dict(name=d['raga'], up=d['up'], down=d['down']) if ok(d['up']) and ok(d['down']) else None


def clean(c):   # like lib/notes.js: single wrong frames and short gaps
    c=c.copy(); n=len(c); w=np.stack([np.r_[np.full(max(0,-k),np.nan),c[max(0,k):n+min(0,k)],np.full(max(0,k),np.nan)] for k in range(-2,3)]); 
    warnings.simplefilter('ignore'); m=np.nanmedian(w,0); c=np.where(abs(c-m)>180,m,c); ok=np.where(~np.isnan(c))[0]
    for a,b in zip(ok,ok[1:]):
        if 1<b-a<=7 and abs(c[b]-c[a])<400: c[a+1:b]=np.interp(np.arange(a+1,b),[a,b],[c[a],c[b]])
    return c
def pair(job):   # one song -> { name, set, c: melody, notes: [from, to, swara] }, or None
    folder, d = job; r = scale(d)
    if not r: return None
    c = pitch(f"{folder}/mp3/{d['mp3']}"); val, line, start, note = units(d, r)
    if not len(start): return None
    best = min(((go(c[:10000], sa, val, line, start, u)[0], sa, u) for sa in tonic(c, val) for u in (10, 11.5, 13, 15, 17, 19.5, 22, 25, 29, 33)), key=lambda b: b[0])
    best = min([best] + [(go(c[:10000], best[1], val, line, start, u)[0], best[1], u) for u in (best[2] * .96, best[2] * 1.04)], key=lambda b: b[0])
    p = go(c, best[1], val, line, start, best[2])[1]; on = p >= 0
    if on.mean() < .6: return None
    ls = line[p[on]]; seq = [k for i, k in enumerate(ls) if i == 0 or k != ls[i - 1]]
    if len(seq) < 5 or np.mean([b - a in (0, 1) for a, b in zip(seq, seq[1:])]) < .55: return None
    c = clean(c - best[1]); c -= 1200 * round((np.nanmedian(c) - 500) / 1200); dt = best[2] / 3; notes = []; i = 0
    while i < len(p):
        j = i
        while j < len(p) and p[j] >= 0 and p[i] >= 0 and note[p[j]] == note[p[i]] and (j == i or p[j] >= p[j - 1]): j += 1
        if j > i: notes.append([int(i * dt), int(j * dt), 'SRRGGMMPDDNN'[val[p[i]]]]); i = j
        else: i += 1
    return dict(name=d['title'], set=sorted({T[s] for s in (r['up'] + ' ' + r['down']).split()}), c=c, notes=notes)


# ---- 4. the network ----
import torch
import torch.nn as nn
import torch.nn.functional as F

LO,HI=-18,34; ROWS=HI-LO+1; SIG=45   # rows in semitones above Sa, and how far a pitch spreads over them, in cents: as in lib/reader.js
KS=np.arange(LO,HI+1)
L='SRRGGMMPDDNN'
def image(c):   # c cents every 20 ms (nan silent) -> rows x T
    y=(LO+np.arange(ROWS))*100; g=np.exp(-.5*((y[:,None]-c[None])/SIG)**2); return np.nan_to_num(g).astype(np.float32)
def mask(s): m=np.zeros(ROWS,np.float32); m[:]=[((k%12) in s) for k in KS]; return m
class Net(nn.Module):
    def __init__(s,h=16,dil=(1,2,4,8,4,1)):
        super().__init__(); s.a=nn.Conv2d(3,h,(5,5),padding=2); s.b=nn.ModuleList(nn.Conv2d(h,h,(5,3),padding=(4 if d in(2,4) else 2,d),dilation=(2 if d in(2,4) else 1,d)) for d in dil); s.n=nn.ModuleList(nn.BatchNorm2d(h) for _ in dil); s.o=nn.Conv2d(h,1,1)
    def forward(s,x,m):   # x B,R,T ; m B,R
        on=x.amax(1,keepdim=True).expand_as(x); z=F.relu(s.a(torch.stack([x,m[:,:,None].expand_as(x),on],1)))
        for c,n in zip(s.b,s.n): z=z+F.relu(n(c(z)))
        o=s.o(z)[:,0]; return o.masked_fill(m[:,:,None]<.5,-1e4)   # B,K,T
def warp(c,lab,r):   # stretch time by r
    n=int(len(c)*r); i=np.minimum((np.arange(n)/r).astype(int),len(c)-1); return c[i],lab[i]
def labels(d,c):   # row of the written swara nearest to the sung pitch, -1 unknown; every 10 ms
    lab=np.full(len(c),-1,int)
    for a,b,s in d['notes']:
        v=c[a:b]; v=v[~np.isnan(v)]
        if len(v)<6: continue
        md=np.median(v); ks=[k for k in KS if L[k%12]==s and k%12 in d['set']]
        if ks: k=min(ks,key=lambda k:abs(100*k-md)); lab[a:b]=k-LO
    lab[np.isnan(c)[:len(lab)]]=-1; return lab
def batch(D,rng,B=12,T=400):
    X=[];M=[];Y=[]
    for _ in range(B):
        d=D[rng.integers(len(D))]; n=int(T*2*1.7); a=rng.integers(0,max(1,len(d['c'])-n)); c=d['c'][a:a+n]; l=d['lab'][a:a+n]; c,l=warp(c,l,rng.uniform(.65,1.5)); c=c[::2][:T];l=l[::2][:T]
        if len(c)<T: c=np.pad(c,(0,T-len(c)),constant_values=np.nan); l=np.pad(l,(0,T-len(l)),constant_values=-1)
        X.append(image(c+rng.normal(0,12))); M.append(mask(range(12) if rng.random()<.2 else d['set'])); Y.append(l)   # one in five is shown without its raaga
    return torch.tensor(np.stack(X)),torch.tensor(np.stack(M)),torch.tensor(np.stack(Y))
def train(D,steps,seed=0,h=16):
    torch.manual_seed(seed); rng=np.random.default_rng(seed); net=Net(h); op=torch.optim.AdamW(net.parameters(),3e-3,weight_decay=1e-2); sch=torch.optim.lr_scheduler.OneCycleLR(op,6e-3,total_steps=steps); t=time.time(); tot=0
    for i in range(steps):
        x,m,y=batch(D,rng); o=net(x,m); loss=F.cross_entropy(o,y,ignore_index=-1,label_smoothing=0); op.zero_grad(); loss.backward(); nn.utils.clip_grad_norm_(net.parameters(),1); op.step(); sch.step(); tot+=loss.item()
        if (i+1)%100==0: print(i+1,round(tot/100,3),round(time.time()-t),flush=True); tot=0
    return net.eval()
class Out(nn.Module):
    def __init__(s, net): super().__init__(); s.net = net
    def forward(s, x, m): return F.log_softmax(s.net(x, m), 1)


if __name__ == '__main__':
    folder, steps = sys.argv[1], int(sys.argv[2]); songs = [{**r, **song(f"{folder}/pages/{r['page']}", r['raga'])} for r in json.load(open(f'{folder}/songs.json'))]
    json.dump(counts(songs), open(HERE / 'models/notation.json', 'w'), separators=(',', ':'))
    with Pool() as p: D = [d for d in p.imap(pair, [(folder, d) for d in songs if d['mp3']]) if d]
    for d in D: d['lab'] = labels(d, d['c'])
    kept = D[5::6]; D = [d for i, d in enumerate(D) if i % 6 != 5]; print(len(D), 'songs to learn from,', round(sum(len(d['c']) for d in D) / 6000), 'minutes; kept aside:', [d['name'] for d in kept])
    net = train(D, steps); right = heard = 0
    for d in kept:
        with torch.no_grad(): o = net(torch.tensor(image(d['c'][::2]))[None], torch.tensor(mask(d['set']))[None])[0].argmax(0).numpy()
        y = d['lab'][::2][:len(o)]; right += (o == y)[y >= 0].sum(); heard += (y >= 0).sum()
    if heard: print(f'frames right in the songs kept aside: {right / heard:.1%}')
    torch.onnx.export(Out(net).eval(), (torch.rand(1, ROWS, 200), torch.ones(1, ROWS)), str(HERE / 'models/notation.onnx'), input_names=['x', 'm'], output_names=['p'], dynamic_axes={'x': {2: 't'}, 'p': {2: 't'}}, opset_version=17, dynamo=False)
