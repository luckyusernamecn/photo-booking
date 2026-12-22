import numpy as np,json,sys,re
from scipy import ndimage as N
from skimage.segmentation import watershed
from seeds import S,X,ACH
from reg import R
m=json.load(open('/home/user/photo-booking/anatomy/data/manifest.json'))['structures']
V=np.load('vh/vol.npy',mmap_mode='r');sysm=[s['system'] for s in m];T0=dict(np.load('vh/ph.npz'))
def lab(n,left=False):
    if n.startswith('X:'):return X[n[2:]]
    c=[i for i,s in enumerate(m) if re.search(r'\b'+re.escape(n.lower().removeprefix('right '))+r'(?: muscle)?$',s['en'].lower()) and 'left' not in s['en'].lower()] if 'of right' not in n.lower() else [i for i,s in enumerate(m) if s['en'].lower()==n.lower()]
    c=[i for i in c if sysm[i] in('muscle','bone')]
    if not c:raise SystemExit('找不到 '+n)
    i=c[-1] if n!='flexor digitorum superficialis' else c[0]
    if left:
        en=m[i]['en'].replace('Right','Left').replace('right','left');j=[k for k,s in enumerate(m) if s['en']==en]
        if not j:raise SystemExit('無左側 '+en)
        i=j[-1]
    return i+1
def go(n):
    d=np.load(f'vh/fin_{n}.npz');A,f=d['lab'].copy(),d['fix'].copy();fo=d['o'];sd,mir=S[n];nz,ny,nx=f.shape
    y=fo[1]+2*np.arange(ny)+1;x=fo[0]+2*np.arange(nx)+1;zz=(fo[2]+2*np.arange(nz)).astype(int)
    iy=np.clip((y/.66).astype(int),0,607);ix=np.clip((x/.66).astype(int),0,919)
    P=np.stack([N.gaussian_filter(np.asarray(V[z-1161][...,1],np.float32),1.2)[np.ix_(iy,ix)] for z in zz])
    if n=='肘': # CT 視野外：組織與肌肉改用照片
        k0=(int(fo[2])-1161)//2;s=(slice(k0,k0+nz),slice(int(fo[1])//2,int(fo[1])//2+ny),slice(int(fo[0])//2,int(fo[0])//2+nx));t=T0['T'][s].copy();t[:,:,:5]=0
        t=N.binary_opening(t,iterations=2);l,_=N.label(t);k=l[(1611-zz[0])//2,int((250-fo[1])/2),int((66-fo[0])/2)];t=l==k
        X2=x[None,None,:];lim=np.interp(zz,[1525,1611,1661,1697],[122,120,137,148])[:,None,None];t=t&(X2<lim);t=np.stack([N.binary_fill_holes(q) for q in t])
        f=np.where(t,1,0).astype(np.uint8);f[t&T0['M'][s]]=2;
        for nm,r in (('Right humerus',15),('Right radius',12),('Right ulna',12)):
            for tr in sd[nm]:
                a=np.array(tr,float)
                for i,z in enumerate(zz):
                    if a[0,0]-6<=z<=a[-1,0]+4:
                        cx,cy=np.interp(z,a[:,0],a[:,1]),np.interp(z,a[:,0],a[:,2]);b=((x[None]-cx)**2+(y[:,None]-cy)**2<r*r)&(f[i]==1)&(P[i]>95);f[i][N.binary_opening(b)]=4
        A[:]=0
    if n=='腕手':A[f==2]=X['肌肉未辨認'];return save(n,A,f,fo,d)
    if n=='肩': # CT 視野邊緣的假影
        k0=(int(fo[2])-1161)//2;s0=(slice(k0,k0+nz),slice(int(fo[1])//2,int(fo[1])//2+ny),slice(int(fo[0])//2,int(fo[0])//2+nx));t=T0['T'][s0].copy();t[:,:,:6]=0;e=(x[None,None,:]<62)&np.stack([N.binary_fill_holes(N.binary_opening(q,iterations=2)) for q in t])&(f==0);f[e]=1;f[e&T0['M'][s0]]=2
        a=np.array([(1361,100,222),(1391,92,230),(1421,83,235)],float);hx,hy=[np.interp(zz,a[:,0],a[:,j])[:,None,None] for j in (1,2)]
        b=(f>0)&(x[None,None,:]<82)&~((f==4)&((x[None,None,:]-hx)**2+(y[None,:,None]-hy)**2<15**2));f[b]=np.where(T0['M'][s0][b],2,1);g=N.binary_closing(f==2,iterations=2)&b;f[g]=2
    if n=='足踝': # 跟骨骨質疏鬆，用較低門檻補回
        C=np.load('vh/ct2.npy');Sh=np.load('vh/ctshift.npy').astype(int);k0=(int(fo[2])-1161)//2;y0,x0=int(fo[1])//2,int(fo[0])//2
        for i,z in enumerate(zz):
            if z>2745:
                q=np.roll(C[k0+i],tuple(np.median(Sh[max(0,k0+i-10):k0+i+10],0).astype(int)),(0,1))[y0:y0+ny,x0:x0+nx]>1090;q=N.binary_opening(N.binary_fill_holes(N.binary_closing(q&(f[i]>0)&(f[i]!=2),iterations=2)),iterations=2);f[i][q&(f[i]!=2)]=4
        A[f==4]=0;A[f==2]=0
    if n in('髖','腰'): # 去掉放在肚子旁的手和前臂
        for i in range(nz):
            o=N.binary_opening(f[i]>0,iterations=4);l,_=N.label(o);k=l[int((230-fo[1])/2),int((290-fo[0])/2)];f[i][~N.binary_dilation(l==k,iterations=5)]=0
    B=f==4;mid=x[None,None,:].repeat(nz,0).repeat(ny,1)
    cen=np.array([np.median(x[(B[i].any(0))&(abs(x-300)<35)]) if (B[i].any(0)&(abs(x-300)<35)).any() else np.nan for i in range(nz)]);c0=float(np.nanmedian(cen))
    M=np.zeros(f.shape,np.int32);dist=np.full(f.shape,99.,np.float32);cov=np.zeros((1300,nz),bool)
    for nm,trs in sd.items():
        for left in ([0,1] if mir else [0]):
            k=lab(nm,bool(left))
            for tr in trs:
                a=np.array(tr,float)
                for i,z in enumerate(zz):
                    if not a[0,0]-8<=z<=a[-1,0]+8:continue
                    cov[k,i]=1;cx,cy=np.interp(z,a[:,0],a[:,1]),np.interp(z,a[:,0],a[:,2]);cx=2*c0-cx if left else cx
                    q=np.sqrt((x[None]-cx)**2+(y[:,None]-cy)**2);tg=f[i]==(4 if k==1212 or k<1200 and sysm[k-1]=='bone' else 2);b=(q<4)&tg&(q<dist[i]);M[i][b]=k;dist[i]=np.minimum(dist[i],q)
    # 自動對位的標籤：只留人工沒指認、且離標記點遠的
    C=cov[A.astype(int)*(A<1300),np.arange(nz)[:,None,None]]
    au=A.astype(np.int32)*((A>0)&~C&(dist>9));er=(N.minimum_filter(au,3)==N.maximum_filter(au,3))
    if n in('肘','足踝','膝','小腿'):er&=f==4
    if n=='肘':er[:]=False
    nmv=np.array(['']+[q['en'].lower() for q in m]);WL='gemellus|coccygeus|serratus anterior|trapezius|rhomboid|levator scapulae|subclavius|adductor minimus'
    mus=np.array([False]+[t=='muscle' for t in sysm]);man=np.array([lab(k,b) for k in sd for b in ((False,True) if mir else (False,))]);ok=np.array([bool(re.search(WL,q)) for q in nmv])&~np.isin(np.arange(len(nmv)),man)
    if n in('頸','腰'):ok[:]=False
    raw=np.load(f'vh/reg_{n}.npz')['lab'];org=np.array([False]+[t in('organ','cartilage') or 'Diaphragm' in q['en'] for t,q in zip(sysm,m)])
    au=np.where(mus[au]&~ok[au],np.where(np.isin(au,man),0,1211),au);au=np.where((f==2)&org[raw]&(dist>40)&(y[None,:,None]>135),1299,au)
    if n=='肩':au[np.array([bool(re.search('intercostal|posterior superior|iliocostalis|longissimus|semispinalis',q)) for q in nmv])[np.minimum(A,len(nmv)-1)]&(f==2)&(dist>20)]=1299
    er&=~(np.isin(au,man)&(f==4));er&=~((f==2)&(dist<(45 if n in('腰','頸') else 38 if n=='肩' else 25)));er&=(au>0)
    out=np.zeros(f.shape,np.uint16);el=P+N.gaussian_gradient_magnitude(P,1)*1.
    for c in (2,4):
        w=f==c;mk=np.where(w&(M>0),M,np.where(w&er,au,0));
        for i in range(nz):
            r=watershed(el[i] if c==2 else -N.distance_transform_edt(w[i]),mk[i],mask=w[i],compactness=2. if c==2 else 0);out[i][w[i]]=r[w[i]]
    out[np.isin(out,[i+1 for i,t in enumerate(sysm) if t not in('muscle','bone')]+[1299])]=0
    out[(f==2)&(out==0)&~(org[raw]|(n in('腰','髖','頸','肩')))]=1211
    if n in('小腿','足踝'):
        a=np.array(ACH,float)
        for i,z in enumerate(zz):
            if a[0,0]<=z<=a[-1,0]:
                cx,cy=np.interp(z,a[:,0],a[:,1]),np.interp(z,a[:,0],a[:,2]);rx=np.interp(z,[2641,2721,2756],[8,8,13]);b=((x[None]-cx)/rx)**2+((y[:,None]-cy)/4.5)**2<1;out[i][b&(f[i]==1)]=X['跟腱']
    if n=='頸':out[(f==2)&(mid>302)]=1211
    save(n,out,f,fo,d)
def save(n,out,f,fo,d):
    out[np.isin(out,[i+1 for i,q in enumerate(m) if 'trapezius' in q['en'].lower()])]=X['斜方肌'];out[np.isin(out,[i+1 for i,q in enumerate(m) if q['en'].lower().endswith(' rib') or ' rib ' in q['en'].lower()])]=X['肋骨']
    np.savez_compressed(f'vh/ws_{n}.npz',lab=out,fix=f,o=fo,disp=d['disp']);print(n,'已標',round(float((out[f==2]>0).mean()),2),flush=True)
if __name__=='__main__':
    from multiprocessing import Pool
    with Pool(4) as p:p.map(go,sys.argv[1:] or list(R),chunksize=1)
