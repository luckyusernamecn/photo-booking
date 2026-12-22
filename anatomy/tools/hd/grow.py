# 人工種子線（各層 mm 座標，中間層內插）→ 沿影像邊界長成完整範圍
from tsv import *
from skimage.segmentation import watershed
def grow(a,s,S,ax=0,bone=(),fat=.62,dark=.16,air=None,wz=.25,cort=4,lim=6,tend=(),tl=4,td=.72):
    # S: {id:[(種子)…]}，種子 = {k:[(x,y)…]}；r 可用 'r' 指定半徑 mm
    A=np.moveaxis(a,ax,0);sy,sx={0:(s[1],s[0]),1:(s[2],s[0]),2:(s[2],s[1])}[ax];p=np.percentile(A[A>np.percentile(A,50)],99);v=np.clip(N.gaussian_filter(A,[0,.35/sy,.35/sx])/p,0,1.2);M=np.zeros(A.shape,'u1')
    for i,L in S.items():
        for q in L:
            r=q.get('r',1.2);ks=sorted(k for k in q if k!='r')
            for k in range(ks[0],ks[-1]+1):
                k0=max(x for x in ks if x<=k);k1=min(x for x in ks if x>=k);t=(k-k0)/(k1-k0) if k1>k0 else 0;P=[(u[0]*(1-t)+w[0]*t,u[1]*(1-t)+w[1]*t) for u,w in zip(q[k0],q[k1])]
                e=Image.new('L',A.shape[2:0:-1]);d=ImageDraw.Draw(e);P=[(x/sx,y/sy) for x,y in P];R=r/sx
                if len(P)>1:d.line(P,fill=1,width=max(1,int(2*R)))
                for x,y in P:d.ellipse([x-R,y-R,x+R,y+R],fill=1)
                M[k][np.array(e)>0]=i
    ball=lambda r:np.hypot(*np.mgrid[-int(r/sy):int(r/sy)+1,-int(r/sx):int(r/sx)+1]*np.array([sy,sx])[:,None,None])<=r
    soft=[i for i in S if i not in bone and i not in tend];mus=[np.median(v[k][np.isin(M[k],soft)]) if np.isin(M[k],soft).any() else np.nan for k in range(len(A))];mus=np.where(np.isnan(mus),np.nanmedian(mus),mus)
    for k in range(len(A)):   # 骨頭：亮骨髓連通區＋外圍暗皮質
        for i in bone:
            m=M[k]==i
            if not m.any():continue
            b=N.binary_opening(v[k]>fat*.8,ball(.6))|m;l,_=N.label(b);b=np.isin(l,np.unique(l[m]));b&=N.distance_transform_edt(~m,sampling=(sy,sx))<30
            b=N.binary_closing(b,ball(1));b=N.binary_fill_holes(b);b|=N.binary_dilation(b,ball(cort))&(v[k]<mus[k]*.72);b&=N.binary_dilation(N.binary_opening(b,ball(1.2)),ball(.8));b=N.binary_fill_holes(N.binary_closing(b,ball(.8)));M[k][b&((M[k]==0)|m)]=i
    for k in range(len(A)):
        for i in tend:
            m=M[k]==i
            if m.any():b=(v[k]<mus[k]*td)&(v[k]>.0)&(N.distance_transform_edt(~m,sampling=(sy,sx))<tl)&((M[k]==0)|m);b=N.binary_opening(b,ball(.5))|m;l,_=N.label(b);M[k][np.isin(l,np.unique(l[m]))]=i
    hard=(*bone,*tend);G=lambda i:lim.get(i,lim[0]) if isinstance(lim,dict) else lim
    body=v>.1 if air is None else air;g=np.stack([N.gaussian_gradient_magnitude(x,.5/sx) for x in v]);out=np.zeros_like(M)
    big=body.copy()
    F=(v>fat);F&=~np.isin(M,bone);M2=M.astype('i4');M2[F&(M==0)]=250;M2[~body&(M==0)]=251
    W=watershed(g,M2,mask=None)
    W[W>=250]=0
    for k in range(len(A)):
        for i in np.unique(W[k]):
            if i==0:continue
            m=W[k]==i;sd=M[k]==i
            if i in hard:W[k][m]=0;W[k][sd]=i;continue
            if not sd.any():W[k][m]=0;continue
            n=N.binary_opening(m,ball(.7))|sd;l,_=N.label(n);n=np.isin(l,np.unique(l[sd]));n&=N.distance_transform_edt(~sd,sampling=(sy,sx))<G(i);n=N.binary_fill_holes(n);W[k][m&~n]=0;W[k][n&(W[k]==0)]=i
    for k in range(len(A)):
        for i in bone:
            m=W[k]==i
            if m.any():b=N.binary_fill_holes(N.binary_closing(np.pad(m,20),ball(1.5))[20:-20,20:-20]);b|=N.binary_dilation(b,ball(cort*.7))&(v[k]<mus[k]*.8);W[k][b&(W[k]==0)]=i
    return np.moveaxis(W.astype('u1'),0,ax)
def fit(L,sh):
    return L if L.shape==tuple(sh) else L[np.ix_(*[np.clip(((np.arange(n)+.5)*m/n).astype(int),0,m-1) for n,m in zip(sh,L.shape)])]
def show(a,s,L,ax,ks,out,W=600,c=3,crop=None,names=None):
    L=fit(L,a.shape)
    grid(a,s,ax,ks,out,W,c,crop=crop);O=np.array(Image.open(out)).astype(float);rng=np.random.RandomState(4);C=rng.randint(40,255,(256,3))
    sy,sx={0:(s[1],s[0]),1:(s[2],s[0]),2:(s[2],s[1])}[ax];D=[]
    for j,k in enumerate(ks):
        q=np.take(L,k,ax);x0,x1,y0,y1=crop or (0,q.shape[1]*sx,0,q.shape[0]*sy);q=q[int(y0/sy):int(y1/sy),int(x0/sx):int(x1/sx)];f=W/(x1-x0);H=int((y1-y0)*f);H=O.shape[0]//(-(-len(ks)//c));e=np.array(Image.fromarray(q).resize((W,H),0));X,Y=W*(j%c),H*(j//c);z=O[Y:Y+H,X:X+W];m=e>0;z[m]=z[m]*.6+C[e[m]]*.4
        for i in np.unique(e):
            if i:l,n=N.label(e==i);cc=np.bincount(l.ravel());cc[0]=0;y,x=np.where(l==cc.argmax());D.append((X+x.mean(),Y+y.mean(),str(i)))
    O=Image.fromarray(O.astype('u1'));d=ImageDraw.Draw(O)
    for x,y,t in D:d.text((x-6,y-5),t,fill=(255,255,255),stroke_width=2,stroke_fill=(0,0,0))
    O.save(out)
def growd(a,s,S,ax=0,lim=14,w=1.,br=0,gate={}):
    # 壓脂影像：暗線（皮質、筋膜）當邊界；99 = 皮下脂肪等不命名
    A=np.moveaxis(a,ax,0);sy,sx={0:(s[1],s[0]),1:(s[2],s[0]),2:(s[2],s[1])}[ax];p=np.percentile(A[A>np.percentile(A,50)],99);v=np.clip(N.gaussian_filter(A,[0,.5/sy,.5/sx])/p,0,1.2);out=np.zeros(A.shape,'u1')
    ball=lambda r:np.hypot(*np.mgrid[-int(r/sy):int(r/sy)+1,-int(r/sx):int(r/sx)+1]*np.array([sy,sx])[:,None,None])<=r
    for k in range(len(A)):
        M=np.zeros(A.shape[1:],'i4')
        for i,L in S.items():
            for q in L:
                ks=sorted(x for x in q if x!='r')
                if not ks[0]<=k<=ks[-1]:continue
                k0=max(x for x in ks if x<=k);k1=min(x for x in ks if x>=k);t=(k-k0)/(k1-k0) if k1>k0 else 0;P=[((u[0]*(1-t)+z[0]*t)/sx,(u[1]*(1-t)+z[1]*t)/sy) for u,z in zip(q[k0],q[k1])];R=q.get('r',1.2)/sx
                e=Image.new('L',M.shape[::-1]);d=ImageDraw.Draw(e)
                if len(P)>1:d.line(P,fill=1,width=max(1,int(2*R)))
                for x,y in P:d.ellipse([x-R,y-R,x+R,y+R],fill=1)
                M[np.array(e)>0]=i
        if not M.any():continue
        g=N.gaussian_gradient_magnitude(v[k],.6/sx);g/=np.percentile(g,99);bg=N.uniform_filter(v[k],int(12/sx))+.02;E=g*w+np.clip(1-v[k]/bg,0,1)*1.2+br*np.clip(v[k]-np.percentile(v[k],70),0,1);air=v[k]<.06;M[(M==0)&N.binary_opening(air,ball(1.5))]=251
        D=N.distance_transform_edt(~((M>0)&(M<251)),sampling=(sy,sx));W=watershed(E+D*.012,M);W[W>=99]=0
        for i in np.unique(W):
            if not i:continue
            r=lim.get(i,lim[0]) if isinstance(lim,dict) else lim;sd=M==i;lo,hi=gate.get(i,(0,9));vv=N.gaussian_filter(v[k],.4/sx);m=(W==i)&(vv>lo)&(vv<hi)&(N.distance_transform_edt(~sd,sampling=(sy,sx))<r);m=N.binary_opening(m,ball(1.4 if i in gate else .8));l,_=N.label(m|(sd if i not in gate else sd&(vv>lo)&(vv<hi)));m=np.isin(l,np.setdiff1d(np.unique(l[sd]),[0]));m=N.binary_fill_holes(N.binary_closing(m,ball(1)));out[k][m&((W==i)|(W==0))]=i
    return np.moveaxis(out,0,ax)
