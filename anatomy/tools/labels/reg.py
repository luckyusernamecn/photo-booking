import numpy as np,SimpleITK as sk,sys,json,itertools,time
from scipy import ndimage as N
sys.path.insert(0,'/tmp/claude-0/s/562095126693/scratchpad/tools')
F=np.load('vh/fix.npy');G=np.load('vh/mov.npy');L=np.load('vh/mlab.npy')
O=(-340.,-260.,-1660.) # 模型座標 (x,y,-z)，與真人 (X,Y,Z) 同向
# 部位: VH 中心, 半寬 x,y, z 範圍, 模型對應中心(x,y,z), 是否只取含種子的肢段
R={'頸':((297,205),(150,150),(1163,1291),(0,-60,1416),0),'腰':((302,205),(200,160),(1576,1811),(0,-70,960),0),'肩':((130,225),(150,130),(1255,1425),(-150,-60,1290),0),
'肘':((66,272),(110,130),(1525,1697),(-222,-62,1035),1),'腕手':((188,102),(150,110),(1735,1915),(-255,-120,775),1),'髖':((205,225),(180,150),(1780,2022),(-85,-65,812),0),
'膝':((182,249),(110,130),(2215,2427),(-82,-62,350),1),'小腿':((150,290),(110,130),(2335,2707),(-82,-52,190),1),'足踝':((128,271),(150,170),(2675,2877),(-78,-80,-25),1)}
def limb(V,z0,y0,x0,seed): # 逐張追蹤與種子相連的肢段
    out=np.zeros_like(V);n=V.shape[0]
    for d in (1,-1):
        c=np.array(seed[1:],float);prev=None
        for z in range(seed[0],n if d==1 else -1,d):
            l,k=N.label(N.binary_opening(V[z]>0,iterations=1));
            if not k:break
            if prev is None:
                dist=N.distance_transform_edt(l==0,return_indices=True)[1];i=l[tuple(dist[:,int(c[0]),int(c[1])])];keep=l==i
            else:
                ids=[i for i in range(1,k+1) if ((l==i)&prev).sum()>.25*min((l==i).sum(),prev.sum())]
                keep=np.isin(l,ids)
                if keep.sum()>1.8*prev.sum()+60: break   # 與軀幹黏在一起就停
            if not keep.any():break
            m=N.binary_dilation(keep);out[z][m]=V[z][m];prev=keep
    return out
VAL=np.array([0,1,2,0,4.],np.float32)
def im(a,o,sp=2.,s=None):
    i=sk.GetImageFromArray(a);i.SetSpacing((sp,)*3);i.SetOrigin(tuple(map(float,o)));return i
def dice(a,b):return round(float(2*(a&b).sum()/max(1,a.sum()+b.sum())),2)
def region(name):
    t=time.time();sk.ProcessObject.SetGlobalDefaultNumberOfThreads(1);(cx,cy),(hx,hy),(z0,z1),mc,iso=R[name]
    ix=[max(0,int((cx-hx)/2)),min(304,int((cx+hx)/2))];iy=[max(0,int((cy-hy)/2)),min(201,int((cy+hy)/2))];iz=[(z0-1161)//2,(z1-1161)//2+1]
    f=F[iz[0]:iz[1],iy[0]:iy[1],ix[0]:ix[1]];fo=(ix[0]*2.,iy[0]*2.,1161+iz[0]*2.)
    mz=(1660-mc[2])/2;pad=(z1-z0)/4+45;M=G.copy() if iso else G
    if iso:
        a=max(0,int(mz-pad));b=min(len(G),int(mz+pad));M=np.zeros_like(G);M[a:b]=limb(G[a:b],0,0,0,(int(mz)-a,(mc[1]+260)/2,(mc[0]+340)/2))
        f=limb(f,0,0,0,(int((PZ[name]-fo[2])/2),(cy-fo[1])/2,(cx-fo[0])/2))
    q=[slice(max(0,int(mz-pad-15)),min(len(G),int(mz+pad+15))),slice(0,160),slice(max(0,int((mc[0]+340)/2-hx/2-50)),min(340,int((mc[0]+340)/2+hx/2+50)))]
    M=M[tuple(q)];mo=(O[0]+q[2].start*2,O[1],O[2]+q[0].start*2)
    fi,mi=im(VAL[f],fo),im(VAL[M],mo)
    w=np.ones(f.shape,np.uint8) # 指標遮罩：身體及其周圍
    fm=im(N.binary_dilation(f>0,iterations=6).astype(np.uint8),fo)
    def base(tr,shr,sm,metric='c'):
        r=sk.ImageRegistrationMethod();r.SetMetricAsCorrelation() if metric=='c' else r.SetMetricAsMeanSquares();r.SetMetricFixedMask(fm)
        r.SetMetricSamplingStrategy(r.RANDOM);r.SetMetricSamplingPercentage(.15,7);r.SetInterpolator(sk.sitkLinear);r.SetShrinkFactorsPerLevel(shr);r.SetSmoothingSigmasPerLevel(sm);r.SmoothingSigmasAreSpecifiedInPhysicalUnitsOn();return r
    fc=np.array([ (np.array(np.nonzero(f>0)).mean(1))[::-1]*2+np.array(fo)])[0]
    best=None;tz=[0] if not iso else ([0] if name in('膝','小腿') else np.radians(range(-180,180,45)))
    tx=[0] if name not in ('肘','腕手','足踝') else np.radians([-40,0,40])
    for az,ax_,ay_ in itertools.product(tz,tx,tx if name=='腕手' else [0]):
        e=sk.Euler3DTransform();e.SetCenter(tuple(fc));e.SetComputeZYX(False);e.SetRotation(float(ax_),float(ay_),float(az))
        tgt=np.array([mc[0],mc[1],-mc[2]]);src=np.array([cx,cy,PZ[name]],float);e.SetTranslation((0,0,0));e.SetTranslation(tuple(tgt-np.array(e.TransformPoint(tuple(src)))))
        s=sk.Similarity3DTransform();s.SetCenter(e.GetCenter());s.SetMatrix(e.GetMatrix());s.SetTranslation(e.GetTranslation())
        r=base(s,[4],[4]);r.SetOptimizerAsRegularStepGradientDescent(2.,.05,60 if len(tz)*len(tx)>1 else 150);r.SetOptimizerScalesFromPhysicalShift();r.SetInitialTransform(s,True)
        try:r.Execute(fi,mi)
        except RuntimeError:continue
        v=r.GetMetricValue()
        if best is None or v<best[0]:best=(v,sk.Similarity3DTransform(s))
    s=best[1];a=sk.AffineTransform(3);a.SetCenter(s.GetCenter());a.SetMatrix(s.GetMatrix());a.SetTranslation(s.GetTranslation())
    r=base(a,[4,2],[4,2]);r.SetOptimizerAsRegularStepGradientDescent(1.,.01,150);r.SetOptimizerScalesFromPhysicalShift();r.SetInitialTransform(a,True);r.Execute(fi,mi)
    m1=sk.Resample(mi,fi,a,sk.sitkLinear,0.);disp=None
    for k,sg,it in ((4,2.2,120),(2,2.2,100),(1,2.5,40)):  # 由粗到細的 demons
        g=lambda i:sk.Shrink(sk.SmoothingRecursiveGaussian(i,1.2*k),[k]*3) if k>1 else sk.SmoothingRecursiveGaussian(i,1.5)
        ff,mm=g(fi),g(m1);dm=sk.FastSymmetricForcesDemonsRegistrationFilter();dm.SetNumberOfIterations(it);dm.SetSmoothDisplacementField(True);dm.SetStandardDeviations(sg);dm.SetSmoothUpdateField(True);dm.SetUpdateFieldStandardDeviations(1.);dm.SetMaximumUpdateStepLength(2.)
        disp=dm.Execute(ff,mm,sk.Resample(disp,ff,sk.Transform(),sk.sitkLinear,0.,sk.sitkVectorFloat64)) if disp is not None else dm.Execute(ff,mm)
    disp=sk.Resample(disp,fi,sk.Transform(),sk.sitkLinear,0.,sk.sitkVectorFloat64);bs=sk.DisplacementFieldTransform(sk.Image(disp))
    T=sk.CompositeTransform([a,bs]);l=im(L[tuple(q)].astype(np.int32)*(M>0),mo)
    rs=lambda i,m,t:sk.GetArrayFromImage(sk.Resample(i,fi,t,m,0.))
    out=rs(l,sk.sitkNearestNeighbor,T).astype(np.uint16);cls=rs(im(M,mo),sk.sitkNearestNeighbor,T);ca=rs(im(M,mo),sk.sitkNearestNeighbor,a)
    d=sk.GetArrayFromImage(sk.TransformToDisplacementField(T,sk.sitkVectorFloat64,fi.GetSize(),fi.GetOrigin(),fi.GetSpacing()))
    J=sk.GetArrayFromImage(sk.DisplacementFieldJacobianDeterminant(sk.TransformToDisplacementField(T,sk.sitkVectorFloat64,fi.GetSize(),fi.GetOrigin(),fi.GetSpacing())))
    np.savez_compressed(f'vh/reg_{name}.npz',lab=out,cls=cls,fix=f,o=fo,disp=d[::5,::5,::5].astype(np.float32))
    return name,'仿射',{k:dice(ca==v,f==v) for k,v in (('肌',2),('骨',4))},'變形',{k:dice(cls==v,f==v) for k,v in (('肌',2),('骨',4))},'折疊%',round(100*float((J<=0).mean()),2),round(time.time()-t),'s'
PZ={'頸':1221,'腰':1701,'肩':1311,'肘':1611,'腕手':1801,'髖':1881,'膝':2321,'小腿':2521,'足踝':2751}
if __name__=='__main__':
    from multiprocessing import Pool
    with Pool(4) as p:
        for x in p.imap_unordered(region,sys.argv[1:] or list(R),chunksize=1):print(*x,flush=True)
