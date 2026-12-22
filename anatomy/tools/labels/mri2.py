# MRI → 真人切片座標：每部位取對應的掃描段，仿射 + demons。輸出 vh/mr_<部位>.npz（2 mm 網格上的位移場與預覽）
import sys;sys.path.insert(0,'tools')
import numpy as np,SimpleITK as sk,time
from scipy import ndimage as N
from PIL import Image
from reg import limb,dice
import mri1
F=np.load('vh/fix.npy',mmap_mode='r');SP=(1.875,4.,1.875)
# 部位: 掃描組, 真人基準點, 對應 MRI (x,z) px, 半寬, z 範圍, 是否只取右腳
R={'頸':('3',(297,190,1221),(128,135),(150,150),(1161,1291),0),'肩':('4',(130,225,1311),(34,40),(150,140),(1255,1425),0),'腰':('45',(302,240,1766),(128,286),(200,160),(1580,1805),0),
'髖':('45',(302,223,1881),(128,344),(240,160),(1780,2022),0),'膝':('67',(182,249,2332),(72,170),(110,130),(2215,2423),1),'小腿':('67',(150,290,2521),(66,271),(110,130),(2341,2705),1),'足踝':('67',(128,271,2720),(62,375),(130,150),(2681,2877),1)}
def img(a,o,s):
    i=sk.GetImageFromArray(a.astype(np.float32));i.SetSpacing(s);i.SetOrigin(tuple(map(float,o)));return i
def flat(t): # 線圈亮度不均校正
    m=t>.2;k=(20,8,20);b=N.gaussian_filter(np.where(m,t,0),k)/(N.gaussian_filter(m.astype(np.float32),k)+.02);b/=np.median(b[m]);q=t/np.clip(b,.35,3);return q/np.percentile(q[m],92)
BONE={'頸':.55,'腰':.55,'髖':.75,'肩':.8} # T1 上骨髓的亮度：脊椎較暗，四肢為脂肪骨髓
def flatz(t): # 肢段：以每個高度的皮下脂肪亮度校正
    q=np.array([np.percentile(x[x>.2],96) if (x>.2).sum()>50 else np.nan for x in t]);k=np.arange(len(q));ok=~np.isnan(q);q=np.interp(k,k[ok],q[ok]);return t/N.gaussian_filter1d(q,6)[:,None,None]
def one(name):
    t0=time.time();sk.ProcessObject.SetGlobalDefaultNumberOfThreads(1);g,p,(mx,mz),(hx,hy),(z0,z1),iso=R[name]
    T1,T2=np.load(f'vh/mr{g}.npz')['t1'],np.load(f'vh/mr{g}.npz')['t2']
    ix=[max(0,int((p[0]-hx)/2)),min(304,int((p[0]+hx)/2))];iy=[max(0,int((p[1]-hy)/2)),min(201,int((p[1]+hy)/2))];iz=[(z0-1161)//2,(z1-1161)//2+1]
    f=np.array(F[iz[0]:iz[1],iy[0]:iy[1],ix[0]:ix[1]]);fo=(ix[0]*2.,iy[0]*2.,1161+iz[0]*2.)
    k=[i for i in range(len(f)) if not f[i].any()]
    if k and k[0]>0 and k[-1]<len(f)-1: # 官方缺片：以上下鄰張補上，肢段追蹤才不會中斷
        for i in k:f[i]=f[k[0]-1] if i-k[0]<len(k)/2 else f[k[-1]+1]
    if iso:f=limb(f,0,0,0,(int((p[2]-fo[2])/2),(p[1]-fo[1])/2,(p[0]-fo[0])/2))
    h=int((z1-z0)/1.875/2)+45;a=max(0,mz-h);b=min(len(T1),mz+h);x1=128 if iso else 256
    fl=flatz if iso else flat;t=fl(T1[a:b,:,:x1]);u=fl(T2[a:b,:,:x1]);bm=N.binary_fill_holes(N.binary_opening(t>.2,iterations=1))
    # 前後起點：該高度的重心
    s=slice(max(0,mz-a-4),mz-a+4);xs=slice(max(0,mx-25),mx+25);cy=np.nonzero(bm[s][:,:,xs])[1].mean();fy=np.nonzero(f[int((p[2]-fo[2])/2)-3:int((p[2]-fo[2])/2)+3])[1].mean()*2+fo[1]
    if name=='腰':cy,fy=43.5,240.
    mo=np.array([0,0,a*1.875]);tgt=np.array([mx*1.875,cy*4,mz*1.875]);src=np.array([p[0],fy,p[2]],float)
    V=np.array([0,1.,.42,0,BONE.get(name,.95)],np.float32)[f];fi=img(N.gaussian_filter(V,.6),fo,(2.,)*3);mi=img(np.clip(t,0,1.15),mo,SP);g_=N.binary_dilation(f>0,iterations=5)
    if name=='腰':g_[:,:int((195-fo[1])/2)]=0 # 腸道內容每次不同，只用脊椎與背側
    fm=sk.Cast(img(g_,fo,(2.,)*3)>.5,sk.sitkUInt8)
    best=None
    for dz in ((-8,0,8) if name in ('腰','膝','小腿','足踝') else (0,25)):
        e=sk.Similarity3DTransform();e.SetCenter(tuple(src));e.SetTranslation(tuple(tgt-src+np.array([0,0,dz])))
        r=sk.ImageRegistrationMethod();r.SetMetricAsCorrelation();r.SetMetricFixedMask(fm);r.SetMetricSamplingStrategy(r.RANDOM);r.SetMetricSamplingPercentage(.2,7);r.SetInterpolator(sk.sitkLinear)
        r.SetShrinkFactorsPerLevel([4,2]);r.SetSmoothingSigmasPerLevel([5,2]);r.SmoothingSigmasAreSpecifiedInPhysicalUnitsOn();r.SetOptimizerAsRegularStepGradientDescent(2.,.02,100);r.SetOptimizerScalesFromPhysicalShift();r.SetInitialTransform(e,True)
        try:r.Execute(fi,mi)
        except RuntimeError as x:continue
        if best is None or r.GetMetricValue()<best[0]:best=(r.GetMetricValue(),sk.Similarity3DTransform(e),dz)
    e=best[1];A=sk.AffineTransform(3);A.SetCenter(e.GetCenter());A.SetMatrix(e.GetMatrix());A.SetTranslation(e.GetTranslation())
    r.SetOptimizerAsRegularStepGradientDescent(1.,.01,120);r.SetOptimizerScalesFromPhysicalShift();r.SetInitialTransform(A,True);r.Execute(fi,mi);va=r.GetMetricValue()
    m1=sk.Resample(mi,fi,A,sk.sitkLinear,0.);disp=None
    if iso: # 肢段：先只用外形對齊（掃 MRI 時腿被床面壓扁），再用內部明暗
        df=sk.SignedMaurerDistanceMap(sk.Cast(img((f>0),fo,(2.,)*3)>.5,sk.sitkUInt8),squaredDistance=False,useImageSpacing=True);dm=sk.SignedMaurerDistanceMap(sk.BinaryMorphologicalClosing(m1>.2,[2]*3),squaredDistance=False,useImageSpacing=True)
        c=lambda i:sk.Cast(sk.Shrink(sk.Clamp(i,lowerBound=-40,upperBound=25),[3]*3),sk.sitkFloat32);ff,mm=c(df),c(dm)
        d=sk.FastSymmetricForcesDemonsRegistrationFilter();d.SetNumberOfIterations(250);d.SetSmoothDisplacementField(True);d.SetStandardDeviations(2.2);d.SetMaximumUpdateStepLength(2.);d.SetIntensityDifferenceThreshold(.05);disp=d.Execute(ff,mm)
        shape=sk.DisplacementFieldTransform(sk.Resample(disp,fi,sk.Transform(),sk.sitkLinear,0.,sk.sitkVectorFloat64));m1=sk.Resample(mi,fi,sk.CompositeTransform([A,shape]),sk.sitkLinear,0.);disp=None
    for k,sg,it in (((2,2.,25),) if iso else ((4,2.5,100),(2,2.8,70))):
        q=lambda i:sk.Shrink(sk.SmoothingRecursiveGaussian(i,1.1*k),[k]*3);ff,mm=q(fi),q(m1)
        d=sk.FastSymmetricForcesDemonsRegistrationFilter();d.SetNumberOfIterations(it);d.SetSmoothDisplacementField(True);d.SetStandardDeviations(sg);d.SetSmoothUpdateField(True);d.SetUpdateFieldStandardDeviations(1.2);d.SetMaximumUpdateStepLength(2.)
        disp=d.Execute(ff,mm,sk.Resample(disp,ff,sk.Transform(),sk.sitkLinear,0.,sk.sitkVectorFloat64)) if disp is not None else d.Execute(ff,mm)
    disp=sk.Resample(disp,fi,sk.Transform(),sk.sitkLinear,0.,sk.sitkVectorFloat64);T=sk.CompositeTransform([A]+([shape] if iso else [])+[sk.DisplacementFieldTransform(sk.Image(disp))])
    o=[sk.GetArrayFromImage(sk.Resample(img(v,mo,SP),fi,T,sk.sitkBSpline if 0 else sk.sitkLinear,0.)) for v in (t,u)]
    D=sk.GetArrayFromImage(sk.TransformToDisplacementField(T,sk.sitkVectorFloat64,fi.GetSize(),fi.GetOrigin(),fi.GetSpacing()))
    np.savez_compressed(f'vh/mr_{name}.npz',t1=o[0].astype(np.float16),t2=o[1].astype(np.float16),fix=f,o=fo,disp=D.astype(np.float32))
    c=lambda x:round(float(np.corrcoef(x[f>0],V[f>0])[0,1]),2);return name,'dz',best[2],'仿射',round(va,2),'尺度',round(e.GetScale(),3),'相關 仿射→變形',c(sk.GetArrayFromImage(m1)),c(o[0]),'體表重疊',dice(o[0]>.2,f>0),round(time.time()-t0)
if __name__=='__main__':
    from multiprocessing import Pool
    with Pool(4) as q:
        for x in q.imap_unordered(one,sys.argv[1:] or list(R),chunksize=1):print(*x,flush=True)
