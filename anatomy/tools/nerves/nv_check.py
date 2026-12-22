import json,sys
from nv_load import *
from scipy import ndimage as nd
side=sys.argv[1]; Z=np.load(f'nv_{side}.npz');L,O=Z['L'],Z['o'];H=1.5
N=json.load(open(f'nv_{side}.json')); sh=lambda n:re.sub(r'(Right|Left|right|left|of|the) ','',n).replace('Right ','')[:26]
for n in N:
    P=[np.array(l) for l in n['lines']]; al=np.concatenate(P); u=np.clip(np.round((al-O)/H).astype(int),0,np.array(L.shape)-1); lab=L[tuple(u.T)]
    deep=[]; # 埋在同一構造內 >3 mm 的比例
    from collections import Counter
    c=Counter(); 
    for p,l in zip(u,lab):
        if l:
            w=L[tuple(slice(max(a-2,0),a+3) for a in p)]
            if (w==l).mean()>.97: c[ST[l-1]['en']]+=1
    sp=[np.linalg.norm(np.diff(p,axis=0),axis=1).sum() for p in P]
    print(f"## {n['en']} 長{sum(sp):.0f} 深埋 {dict((sh(k),v) for k,v in c.most_common(4))}/{len(al)}")
    if '-n' in sys.argv: continue
    p=P[0]
    for f in (.05,.25,.45,.65,.85,.97):
        q=p[int(f*(len(p)-1))]; a=np.round((q-O)/H).astype(int); r=7; lo=np.maximum(a-r,0); w=L[tuple(slice(l,l+2*r+1) for l in lo)]; d=np.sqrt(((np.indices(w.shape).T-(a-lo))**2).sum(-1).T)*H
        s=sorted((d[w==i].min(),ST[i-1]['en']) for i in np.unique(w) if i); print('  ',np.round(q).astype(int).tolist(),' | '.join(f'{sh(e)} {x:.0f}' for x,e in s[:5]))
