#!/usr/bin/env python3
"""يبني data/mushaf من صفحات مصحف المدينة (طبعة 1441هـ، مجمع الملك فهد) بصيغة SVG.

المصدر: https://github.com/quran-ws/quran-svg ، النسخة ad3dfc17a2853635e3ed566ebce9f6d3cad8d478
  python3 tools/build-mushaf.py <quran-svg>/mushafs/hafs/kfqc/svg

لا يتغير الرسم. ما يفعله السكربت: تقريب الإحداثيات إلى 1/20 من وحدة الصفحة (عرضها 345)، وتخزين
الشكل المتكرر مرة واحدة، وفصل الصفحة إلى سطورها، وتحديد موضع كل آية في السطر من علامات الآيات.
يحتاج numpy، ويستغرق دقائق.
"""
import bisect, collections, gzip, json, math, os, re, sys
import xml.etree.ElementTree as ET
from multiprocessing import Pool
import numpy as np

SRC = sys.argv[1] if len(sys.argv) > 1 else '.'
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
OUT = os.path.join(ROOT, 'data', 'mushaf')
Q, TOL, SHARED = 20, .03, 4  # الدقة، وأقصى فرق بين شكلين متطابقين، وعدد الصفحات التي يُشارَك الشكل بعدها

# ---------- قراءة SVG ----------
NUM=re.compile(r'[MmLlHhVvCcSsQqTtAaZz]|[-+]?(?:\d+\.\d*|\.\d+|\d+)(?:[eE][-+]?\d+)?')
N={'M':2,'L':2,'H':1,'V':1,'C':6,'S':4,'Q':4,'T':2,'Z':0}
def segs(d):
    t=NUM.findall(d);i=0;x=y=sx=sy=0;cmd=None;pc=None;out=[]
    while i<len(t):
        if t[i].isalpha() and len(t[i])==1: cmd=t[i];i+=1;fresh=True
        elif cmd in 'Mm' and not fresh: cmd='L' if cmd=='M' else 'l'
        C=cmd.upper();rel=cmd.islower()
        if C=='Z': out.append(('Z',));x,y=sx,sy;pc=None;fresh=False;continue
        if C=='A' : raise ValueError('arc')
        a=[float(v) for v in t[i:i+N[C]]];i+=N[C];assert len(a)==N[C];fresh=False
        ox,oy=(x,y) if rel else (0,0)
        if C=='H': x=a[0]+ox;out.append(('L',x,y));pc=None;continue
        if C=='V': y=a[0]+oy;out.append(('L',x,y));pc=None;continue
        a=[v+(ox if k%2==0 else oy) for k,v in enumerate(a)]
        if C=='M': x,y=a;sx,sy=x,y;out.append(('M',x,y));pc=None
        elif C=='L': x,y=a;out.append(('L',x,y));pc=None
        elif C=='C': out.append(('C',*a));pc=('C',a[2],a[3]);x,y=a[4:]
        elif C=='S':
            c=(2*x-pc[1],2*y-pc[2]) if pc and pc[0]=='C' else (x,y)
            out.append(('C',*c,*a));pc=('C',a[0],a[1]);x,y=a[2:]
        elif C=='Q': out.append(('Q',*a));pc=('Q',a[0],a[1]);x,y=a[2:]
        elif C=='T':
            c=(2*x-pc[1],2*y-pc[2]) if pc and pc[0]=='Q' else (x,y)
            out.append(('Q',*c,*a));pc=('Q',*c);x,y=a
    return out
def mul(m,n): a,b,c,d,e,f=m;g,h,i,j,k,l=n;return (a*g+c*h,b*g+d*h,a*i+c*j,b*i+d*j,a*k+c*l+e,b*k+d*l+f)
def tf(s):
    m=(1,0,0,1,0,0)
    for k,v in re.findall(r'(\w+)\(([^)]*)\)',s or ''):
        v=[float(z) for z in re.split(r'[ ,]+',v.strip())]
        n={'matrix':lambda:tuple(v),'translate':lambda:(1,0,0,1,v[0],v[1] if len(v)>1 else 0),'scale':lambda:(v[0],0,0,v[1] if len(v)>1 else v[0],0,0)}[k]()
        m=mul(m,n)
    return m
def paths(svg):
    root=ET.fromstring(svg);out=[]
    def walk(e,m,kind):
        m=mul(m,tf(e.get('transform')));tag=e.tag.split('}')[1]
        c=e.get('class') or e.get('id') or ''
        if 'ornament' in c: kind='orn'
        elif c=='ayah-mark': kind='num'
        elif c=='content': kind='text'
        if tag=='path':
            if e.get('class')=='ayahPolygon': out.append(('poly',(int(e.get('surah')),int(e.get('ayah'))),e.get('d')))
            else: out.append((kind,m,e.get('d')))
        elif tag not in('g','svg'): raise ValueError(tag)
        for k in e: walk(k,m,kind)
    walk(root,(1,0,0,1,0,0),'?');return root.get('viewBox'),out
def page(p):
    vb, items = paths(open(os.path.join(SRC, f'{p:03d}.svg'), encoding='utf8').read())
    out = []
    for kind, m, d in items:
        if kind in ('poly', '?'): continue  # مناطق الضغط تُحسب هنا، و«?» بقايا خارج حدود الصفحة 17
        for g in segs(d):
            if g[0] == 'M': cur = [kind, [], []]; out.append(cur)
            cur[1].append(g[0])
            for i in range(1, len(g), 2): cur[2] += [m[0]*g[i]+m[2]*g[i+1]+m[4], m[1]*g[i]+m[3]*g[i+1]+m[5]]
    return p, vb, [(k, ''.join(o), c) for k, o, c in out]

# ---------- الأشكال المتطابقة ----------
def group(R):
    G = collections.defaultdict(list)
    for i, r in enumerate(R):
        for j, (k, o, c) in enumerate(r[2]): G[o].append((i, j))
    ids = [[None]*len(r[2]) for r in R]; reps = []
    for o, L in G.items():
        A = np.array([R[i][2][j][2] for i, j in L], dtype=np.float64); off = A[:, :2].copy()
        A[:, 0::2] -= off[:, :1]; A[:, 1::2] -= off[:, 1:]
        left = np.arange(len(L))
        while len(left):
            ok = np.abs(A[left]-A[left[0]]).max(1) <= TOL; m = left[ok]
            for x in m: ids[L[x][0]][L[x][1]] = len(reps)
            reps.append((o, A[m].mean(0) if len(m) < 50 else np.median(A[m], 0), len({L[x][0] for x in m}))); left = left[~ok]
    return ids, reps

# ---------- السطور ----------
# الحروف في الملف الأصلي مرتبة سطرًا سطرًا، فيُحدد السطر من الترتيب ومن الارتفاع معًا لا من الارتفاع وحده
def bb(c): X = c[2][0::2]; Y = c[2][1::2]; return min(X), min(Y), max(X), max(Y)
def label(p, cs):
    B=[bb(c) for c in cs]
    if p<3:
        # الفاتحة وأول البقرة: مراكز السطور من أرقام الآيات والحبر
        big=sorted((b[1]+b[3])/2 for b,c in zip(B,cs) if b[3]-b[1]>9);cent=[];cur=[big[0]]
        for y in big[1:]:
            if y-cur[-1]>7: cent.append(sum(cur)/len(cur));cur=[]
            cur.append(y)
        cent.append(sum(cur)/len(cur))
    else: cent=[None]*15
    n=len(cent)
    if p>=3: cent=[6+36*i+18.5 for i in range(15)]
    out=[None]*len(cs)
    # علامات الآيات: مركز الزخرفة في وسط السطر
    for i,c in enumerate(cs):
        if c[0] in('orn','num'): y=(B[i][1]+B[i][3])/2;out[i]=min(range(n),key=lambda k:abs(cent[k]-y))
    T=[i for i,c in enumerate(cs) if c[0]=='text'];SW=60.
    cost=[0.]*n;back=[]
    for i in T:
        y0,y1=B[i][1],B[i][3];y=(y0+y1)/2
        e=[max(0,abs(y-m)-4)**2/6 if abs(y-m)<44 else 1e4 for m in cent]
        j=min(range(n),key=cost.__getitem__);bk=[];nw=[]
        for k in range(n):
            if cost[k]<=cost[j]+SW: nw.append(cost[k]+e[k]);bk.append(k)
            else: nw.append(cost[j]+SW+e[k]);bk.append(j)
        cost=nw;back.append(bk)
    k=min(range(n),key=cost.__getitem__)
    for i,bk in zip(reversed(T),reversed(back)): out[i]=k;k=bk[k]
    # علامة وقف مرسومة وحدها فوق أول السطر أو آخره: هي للسطر الذي تحتها
    runs=[]
    for i in T:
        if runs and runs[-1][0]==out[i]: runs[-1][1].append(i)
        else: runs.append((out[i],[i]))
    for k,r in runs:
        if len(r)<4 and sum((B[i][1]+B[i][3])/2 for i in r)/len(r)-cent[k]>9:
            for i in r: out[i]=k+1
    return cent,out

# ---------- الكتابة ----------
def body(o,rel,q):
    s='';last='m';cx=cy=0;i=2;p=[round(v*q) for v in rel]
    for ch in o[1:]:
        if ch=='Z': s+='z';last='z';continue
        n={'L':2,'C':6,'Q':4}[ch];a=p[i:i+n];i+=n;r=[v-(cy if k%2 else cx) for k,v in enumerate(a)];cx,cy=a[-2:]
        if not any(r): continue
        c,r=('h',r[:1]) if ch=='L' and r[1]==0 else ('v',r[1:]) if ch=='L' and r[0]==0 else (ch.lower(),r)
        first=c!=last
        if first: s+=c;last=c
        for v in r: s+=str(v) if first or v<0 else ' '+str(v);first=False
    return s
if __name__=='__main__':
    D=json.load(open(os.path.join(ROOT,'data','quran.json'),encoding='utf8'))
    with Pool() as P: R=P.map(page,range(1,605),chunksize=8)
    ids,reps=group(R)
    words=D['words'].split('|');first={s['first']:i for i,s in enumerate(D['surahs'])}
    os.makedirs(OUT,exist_ok=True)
    use=collections.Counter(r for row in ids for r in row)
    shared=sorted((r for r in range(len(reps)) if reps[r][2]>=4),key=lambda r:-use[r]);num={r:i for i,r in enumerate(shared)}
    sh='\n'.join(body(reps[r][0],reps[r][1],Q) for r in shared)
    z=lambda s:gzip.compress(s.encode(),9,mtime=0)
    open(os.path.join(OUT,'shapes.bin'),'wb').write(z(sh));tot=0
    for p in range(1,605):
        raw=R[p-1];cs=list(zip(raw[2],ids[p-1]));cent,out=label(p,raw[2]);x0=float(raw[1].split()[0])
        n=len(cent);ink=[None]*n;marks=[[] for _ in range(n)]
        for (c,r),l in zip(cs,out):
            b=bb(c);k=ink[l];ink[l]=[min(k[0],b[0]),max(k[1],b[2])] if k else [b[0],b[2]]
            if c[0]=='orn': marks[l].append(b)
        # الزخرفة عدة أشكال متداخلة: تُجمع في علامة واحدة
        mk=[]
        for m in marks:
            m.sort(key=lambda b:-b[2]);g=[]
            for b in m:
                if g and b[2]>g[-1][0]+1: g[-1][0]=min(g[-1][0],b[0])
                else: g.append([b[0],b[2]])
            mk.append(g)
        # آيات كل سطر من ترتيبها: من نهاية آية إلى نهاية التي تليها، من اليمين إلى اليسار
        w0,w1=D['pages'][p-1],D['pages'][p] if p<604 else len(words)
        a=bisect.bisect_right(D['ayahs'],w0)-1;start=D['ayahs'][a]==w0;last=bisect.bisect_right(D['ayahs'],w1-1)-1
        lines=[];l=0;new=start
        while l<n:
            if new and a in first:
                lines.append([-1,first[a]]);l+=1
                if first[a] not in(0,8): lines.append([-2]);l+=1
            seg=[];right=ink[l][1]
            for g in mk[l]:
                seg.append([a,1 if new else 0,g[0],right]);right=g[0];a+=1;new=True
            if right-ink[l][0]>3: seg.append([a,1 if new else 0,ink[l][0],right]);new=False
            lines.append(seg);l+=1
        done=a-1 if new else a
        assert l==n and done==last, f'صفحة {p}: السطور أو الآيات لا تطابق بيانات التطبيق'
        meta=[]
        for s in lines: meta.append(s if s and not isinstance(s[0],list) else [[A,f,round(a_-x0,1),round(b_-x0,1)] for A,f,a_,b_ in s])
        def path(sel):
            s='';px=py=0
            for c,r in sel:
                x,y=round((c[2][0]-x0)*Q),round((c[2][1]-cent[L])*Q)
                s+=f'm{x-px} {y-py}'.replace(' -','-')+(f'#{num[r]}' if r in num else body(reps[r][0],reps[r][1],Q));px,py=x,y
            return s
        rows=[]
        for L in range(n):
            me=[(c,r) for (c,r),l in zip(cs,out) if l==L]
            rows.append(path([z for z in me if z[0][0]=='text'])+'|'+path([z for z in me if z[0][0]!='text']))
        b=z(json.dumps(meta,separators=(',',':'))+'\n'+'\n'.join(rows));tot+=len(b);open(os.path.join(OUT,f'{p}.bin'),'wb').write(b)
    print(f'{tot/1e6:.1f} MB', len(shared), 'شكلًا مشتركًا')
