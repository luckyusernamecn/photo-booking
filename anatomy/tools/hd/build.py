# 每份掃描 → 影像包（沿原始切面方向一張一個 WebP）＋名稱標籤（gzip uint8）＋對位資料
import sys,json,gzip,struct,io,re,os
from hdlib import *;from names import *;from ph import *
from skimage.segmentation import watershed
VAL=np.r_[0,[l['value'] for l in json.load(open('../seg/wb.json'))['labels']]]
def up(L,sh):return L if L.shape==tuple(sh) else L[np.ix_(*[np.clip(((np.arange(n)+.5)*m/n).astype(int),0,m-1) for n,m in zip(sh,L.shape)])]
def mm(L,sh,two=False):
    t=np.zeros(256,'u1')
    for i,v in enumerate(VAL):
        if v:c=MM[v//10*10];t[i]=c+(180 if two and v%10==1 else 0)
    return up(t[L],sh)
def lut(L,d,sh=None):
    t=np.zeros(256,'u1')
    for a,b in d.items():t[a]=b
    return up(t[L],sh or L.shape)
def verts(d,s,discs,first):
    # 椎骨分節：以椎間盤高度切出椎體當種子，再沿骨頭往後長到棘突
    v=d==101;out=np.zeros(d.shape,'u1');b=[-1e9,*discs,1e9];yd={}
    q=np.argwhere(d==102);Zm=np.arange(d.shape[0])*s[2];M=np.zeros(d.shape,'i4')
    for i in range(len(b)-1):
        code=130+first-2+i;code=136 if code>135 else code
        r=(Zm>b[i]+3)&(Zm<b[i+1]-3);near=q[np.abs(q[:,0]*s[2]-np.clip(Zm[r].mean() if r.any() else 0,discs[0],discs[-1]))<14]
        if not r.any() or not len(near):continue
        y0,y1=np.percentile(near[:,1],[5,95]);k=np.zeros(d.shape,bool);k[r,int(y0):int(y1)+1]=1;M[k&v]=code
    out[:]=watershed(np.zeros(d.shape,'u1'),M,mask=v);out[d==102]=137;out[d==103]=138;return out
F=lambda k:np.load(f'v{k}.npy').astype('f4')
def neck_ax(k,s,discs):
    a=F(k);L=mm(np.load(f'm{k}.npy'),a.shape,True);d=np.load(f'd{k}.npy');v=verts(d,s,discs,3);L[v>0]=v[v>0];return a,s,L
def neck_sag(k,s,discs):a=F(k);return a,s,verts(np.load(f'd{k}.npy'),s,discs,2)
SH={1:11,2:8,3:84,4:10,5:85,6:9,7:7,8:86,9:87,20:80,21:81,22:82,23:83};EL={**{i:87+i for i in range(1,17)},20:80,21:104,22:105}
WR={1:105,2:104,**{i:103+i for i in range(3,11)},**{i:104+i for i in range(11,16)},16:120,17:121,18:122,19:123,20:124,21:125}
LO={1:60,2:61,3:62,4:63,5:64,6:65,7:66,8:67,9:68,20:69,21:70,30:25,31:51,32:52,33:44,34:33,35:50,36:49,37:37,38:71,39:72,40:39,41:31,42:45,43:73,50:21,51:20,52:19,53:18,54:23,55:74,56:22,60:51,61:52,62:53,63:48,64:54,65:47}
def sh_ax():
    a=F('0133');L=mm(np.load('m0133.npy'),a.shape);d=np.load('d0133.npy')
    for q,c in ((104,80),(105,81),(106,82)):L[d==q]=c
    return a,[.234375,.234375,2.75],L
def knee_ax():
    a=F('0574');s=[.41667,.41667,3.6];m=np.load('m0574.npy').copy();v=VAL[m];m[(v//10==816)&(np.arange(len(m))[:,None,None]<20)]=0;return a,s,mm(m,a.shape)
def foot_ax():
    a=F('0165')[:,:,::-1];s=[.33482,.33482,3.3];L=mm(np.load('m0165.npy'),a.shape)
    L=mm(np.load('m0165.npy')[:,:,::-1],a.shape);L[10:]=0;return a,s,L
def leg(j):
    a=np.load(f'out/leg{j}.npy');L=mm(np.load(f'legl{j}.npy'),a.shape)
    if j in(1,3):from legl import clean;x=clean(lut(np.load('lKT.npy' if j==1 else 'lFT.npy'),LO,a.shape),(1.6,1.1,1.1));L[x>0]=x[x>0]
    return a,[.71,.71,1.],L
def hipc():
    a=F('0389');L=np.load('lHC.npy').copy();L[:,8:][L[:,8:]==50]=0;return a,[.5,3.3,.5],lut(L,LO)
def lum(t1=False):
    import SimpleITK as K
    n=np.load('out/lum.npy');s=[.9,.46875,.46875];raw=np.load('lumraw.npy',mmap_mode='r');o=K.DICOMOrient(K.ReadImage('mk110.mha'),'LPS');S=K.GetArrayFromImage(o)
    y0=LY0;Ls=mm(np.load('lumseg.npy'),raw.shape,True)[:,y0:y0+n.shape[1]][::-1].copy();S=S[:,y0:y0+n.shape[1]][::-1]
    fat=N.gaussian_filter(n.astype('f4'),1)>165;fat=N.binary_opening(fat,iterations=2);Ls[fat&(S==0)]=0
    can=np.array([np.argwhere(q==100)[:,0].mean() if (q==100).any() else np.nan for q in S]);can=np.where(np.isnan(can),np.nanmedian(can),can)
    ps=np.isin(Ls,(15,195));Ls[ps]=0;from grow import growd
    P=growd(n[::4].astype('f4'),[.9,.469,1.875],{1:[{30:[(17,48),(17,40)],62:[(17,42),(15,55)],85:[(12,42),(12,52)],108:[(12,34),(12,50)],125:[(14,30),(12,45)],'r':3}],2:[{30:[(90,48),(90,40)],62:[(92,42),(92,55)],85:[(95,42),(95,52)],108:[(97,34),(97,50)],125:[(95,30),(97,45)],'r':3}],99:[{25:[(53,40),(53,45)],150:[(53,30),(53,40)],'r':16}]},0,{0:14},1,0)
    P=np.repeat(P,4,0)[:len(n)];L=Ls;L[(P==1)&(L==0)]=15;L[(P==2)&(L==0)]=195
    for q in np.unique(S):
        q=int(q)
        if 1<=q<=7:L[S==q]=145-q if q<=5 else (145 if q==6 else 136)
        elif q==100:L[S==q]=138
        elif q>200:L[S==q]=137
    if not t1:return n,s,L
    R=K.DICOMOrient(K.ReadImage('110_110_t1.mha'),'LPS');sp=K.DICOMOrient(K.ReadImage('sp.mha'),'LPS');X=R.GetSize()[0];g=K.Image([X,512,640],K.sitkFloat32);g.SetDirection(sp.GetDirection());g.SetSpacing([R.GetSpacing()[0],*sp.GetSpacing()[1:]])
    f=np.array(sp.TransformPhysicalPointToContinuousIndex(R.GetOrigin()));g.SetOrigin(sp.TransformContinuousIndexToPhysicalPoint([float(f[0]),0.,0.]));t=K.GetArrayFromImage(K.Resample(K.Cast(R,K.sitkFloat32),g,K.Transform(),K.sitkLinear))[:,y0:y0+n.shape[1]][::-1]
    ix=np.clip(np.round(f[0]+np.arange(X)*R.GetSpacing()[0]/s[0]).astype(int),0,n.shape[2]-1);m=n[:,:,ix]>0;global OFF;OFF=f[0]*s[0]
    return tone(t,m,1,99.2,.8),[R.GetSpacing()[0],.46875,.46875],L[:,:,ix]
def wr(k):
    if k=='0461':a=F(k);s=[.390625,.4,.390625];L=np.load('l0461.npy')
    elif k=='0111':a=F(k)[:,:,::-1];s=[.1953125,.1953125,3.6];L=np.load('l0111.npy')
    return a[:,:,::-1],s,lut(L[:,:,::-1],WR,a.shape)
def wrc():a=F('0522')[::-1];return a,[.3125,2.4,.3125],np.zeros(a.shape,'u1')
z0=np.zeros
# 檔名: (部位, 方向 None=都可, 序列, 來源, 取資料, 沿哪軸切, z 對位, 平面內像素下限, 對位骨頭, 備註)
C6=lambda d:[[1196+17*i,x] for i,x in enumerate(d)]
NZ=[1196,1213,1231,1247,1261,1277]
def nz(d,i=0):return [[a,b] for a,b in zip(NZ[i:],d)]
A,B,Cc='axial','coronal','sagittal'
Q={
'n2a':('頸',[A,B],'T2','ts',lambda:neck_ax('0386',[.3906,.3906,1.5],[3,21,39,56,72]),0,nz([3,21,39,56,72],1),.39,(133,'^Fifth cervical vertebra'),''),
'n2s':('頸',[Cc],'T2','ts',lambda:neck_sag('0428',[3.3,.573,.573],[75,92,108,125,140,158,175,192,210]),2,nz([75,92,108,125,140,158]),.57,(133,'^Fifth cervical vertebra'),'只看後頸；前頸的皮膚拍不到'),
'n1a':('頸',[A],'T1','ts',lambda:neck_ax('0062',[.4464,.4464,3.6],[0,18,33,50,66]),0,nz([0,18,33,50,66],1),.44,(133,'^Fifth cervical vertebra'),''),
'n1s':('頸',[Cc],'T1','ts',lambda:neck_sag('0421',[2.2,.875,.875],[93,111,128,144,161,179,198,218,239,261]),2,nz([93,111,128,144,161,179]),.87,(133,'^Fifth cervical vertebra'),'只看後頸；前頸的皮膚拍不到'),
'l2':('腰',None,'T2','spider',lum,1,[[1625,76],[1663,107],[1701,145],[1735,186],[1763,222]],.46,None,'只掃到脊椎兩側約 5 cm'),
'l1':('腰',[Cc],'T1','spider',lambda:lum(True),2,[[1625,76],[1663,107],[1701,145],[1735,186],[1763,222]],.46,None,'只掃到脊椎正中約 5 cm'),
's2a':('肩',[A],'T2','ts',sh_ax,0,('top',80,1297),.35,(80,'^Right humerus'),'這位有肩關節積液'),
's2c':('肩',[B],'T2','ts',lambda:(F('0119'),[.2734,3.5,.2734],lut(np.load('l0119.npy'),SH)),1,('top',80,1297),.35,(80,'^Right humerus'),''),
's2s':('肩',[Cc],'T2','ts',lambda:(F('0145'),[3.6,.5,.5],lut(np.load('l0145.npy'),SH)),2,('top',80,1297),.45,(80,'^Right humerus'),''),
'e1':('肘',[A,Cc],'T1','ts',lambda:(F('0457'),S457,lut(np.load('l0457.npy'),EL)),0,('top',105,1625),.35,(105,'^Right radius'),''),
'e2a':('肘',[A],'T2','ts',lambda:(F('0076')[:,:,::-1],[.375,.375,3.6],z0(F('0076').shape,'u1')),0,[[1625,61],[1661,97]],.37,((58,56),'^Right humerus'),''),
'e2c':('肘',[B],'T2','ts',lambda:(F('0369'),[.375,4.4,.375],z0(F('0369').shape,'u1')),1,[[1625,67],[1661,103]],.37,((60,33),'^Right humerus'),'這位橈骨頭有水腫（亮區）'),
'w2':('腕手',None,'T2','ts',lambda:wr('0461'),1,('mid',112,1803),.39,(112,'^Right capitate'),''),
'w1a':('腕手',[A],'T1','ts',lambda:wr('0111'),0,('mid',112,1803),.3,(112,'^Right capitate'),''),
'w1c':('腕手',[B],'T1','ts',wrc,1,[[1803,58],[1843,98]],.31,((49,24),'^Right capitate'),''),
'h1':('髖',None,'T1','leg',lambda:leg(0),1,None,.7,None,''),'k1':('膝',None,'T1','leg',lambda:leg(1),1,None,.7,None,''),'c1':('小腿',None,'T1','leg',lambda:leg(2),1,None,.7,None,''),'f1':('足踝',None,'T1','leg',lambda:leg(3),1,None,.7,None,''),
'h2c':('髖',[B],'T2','ts',hipc,1,[[1873,40],[1973,140]],.5,(25,'^Right femur'),''),
'k2a':('膝',[A],'T2','ts',knee_ax,0,[[2336,62],[2376,102]],.41,(25,'^Right femur'),'這位有膝關節積液'),
'k2c':('膝',[B],'T2','ts',lambda:(F('0067'),[.3646,3.6,.3646],lut(np.load('lKC.npy'),LO)),1,[[2336,81],[2376,121]],.36,(25,'^Right femur'),''),
'k2s':('膝',[Cc],'T2','ts',lambda:(F('0488'),[3.6,.3906,.3906],lut(np.load('lKS.npy'),LO)),2,[[2336,115],[2376,155]],.39,(25,'^Right femur'),'這位有少量積液'),
'f2a':('足踝',[A],'T2','ts',foot_ax,0,[[2730,38],[2791,99]],.33,((88,72),'^Right tibia$'),''),
'f2c':('足踝',[B],'T2','ts',lambda:(F('0405')[:,:,::-1],[.3348,3.6,.3348],lut(np.load('lAC.npy')[:,:,::-1],LO)),1,[[2730,63],[2791,130]],.33,(60,'^Right talus'),''),
'f2s':('足踝',[Cc],'T2','ts',lambda:(F('0458')[:,:,::-1],[3.3,.5625,.5625],lut(np.load('lAS.npy')[:,:,::-1],LO)),2,[[2730,88],[2791,155]],.56,(60,'^Right talus'),''),
}
from PIL import Image
def nib_s(k):
    import nibabel as nb;return [float(x) for x in nb.as_closest_canonical(nb.load(f'ts/s{k}.nii.gz')).header.get_zooms()]
S457=nib_s('0457');LY0=int(open('ly0.txt').read()) if os.path.exists('ly0.txt') else None
def back_only(a,s):
    X=a.shape[2];g=N.gaussian_filter(a,[1.2/x for x in s]);t=np.percentile(g[:,a.shape[1]//2:],75)*.3;h=g[:,::-1]>t;l,n=N.label(h);c=np.bincount(l.ravel());c[0]=0;h=l==c.argmax();b=a.shape[1]-1-h.argmax(1);b=np.where(h.any(1),b,0);b=N.median_filter(b,(9,3));return np.arange(a.shape[1])[None,:,None]<=b[:,None,:]
def slicemask(a,s,ax,f):
    # 逐張去背景：厚切片之間不互相影響，體表才準
    A=np.moveaxis(a,ax,0);sy,sx=[(s[1],s[0]),(s[2],s[0]),(s[2],s[1])][ax];g=N.gaussian_filter(A,[0,.7/sy,.7/sx]);hi=np.percentile(g,99);t=np.median(g[g>hi*.15])*f;M=np.zeros(A.shape,bool)
    st=np.hypot(*np.mgrid[-10:11,-10:11]*np.array([sy,sx])[:,None,None]);b1=st<=.8;st5=np.hypot(*np.mgrid[-16:17,-16:17]*np.array([sy,sx])[:,None,None])<=4.5;b2=st<=2
    for i in range(len(A)):
        b=N.binary_opening(g[i]>t,b1);b=N.binary_closing(np.pad(b,8),b2)[8:-8,8:-8];l,n=N.label(b)
        if not n:continue
        c=np.bincount(l.ravel());c[0]=0;b=np.isin(l,np.where(c>c.max()*.12)[0])
        for e in (b[0],b[-1],b[:,0],b[:,-1]):   # 視野邊緣切到身體的地方補滿
            q=np.where(e)[0]
            if len(q)>len(e)*.15:e[q[0]:q[-1]+1]=1
        b=N.binary_fill_holes(b);b=N.binary_closing(np.pad(b,40,'edge'),st5)[40:-40,40:-40];b=N.binary_fill_holes(b);M[i]=N.binary_opening(np.pad(b,12,'edge'),st<=2.4)[12:-12,12:-12]
    return np.moveaxis(M,0,ax)
def nodata(a,m,s,ax):
    # 掃描視野外的補零邊條若緊貼身體，視為「沒拍到」而不是皮膚外的空氣
    A=np.moveaxis(a,ax,0);M=np.moveaxis(m,ax,0).copy();sy,sx=[(s[1],s[0]),(s[2],s[0]),(s[2],s[1])][ax];z=A<=np.percentile(A,99)*1e-4
    air=~M;air[:,:int(12/sy)]=0;air[:,-int(12/sy):]=0;air[:,:,:int(12/sx)]=0;air[:,:,-int(12/sx):]=0;zf=(z&air).sum()/max(1,air.sum());n0=M.sum()
    for d,(t,p) in enumerate(((1,sy),(1,sy),(2,sx),(2,sx))):
        B,Z=(np.flip(M,t),np.flip(z,t)) if d%2 else (M,z);w=int(6/p);f=B.argmax(t);has=B.any(t)&(f>0)&(f<=w);idx=np.arange(B.shape[t]).reshape((1,-1,1) if t==1 else (1,1,-1));fe=np.expand_dims(f,t);r=(idx<fe)&np.expand_dims(has,t)
        if zf<.3:ok=((Z&r).sum(t)>=f*.5)|(f<=2)   # 邊條多半是補零
        else:ok=f<=2
        B|=r&np.expand_dims(ok,t)
    return np.moveaxis(M,0,ax),zf,(M.sum()-n0)/n0
def build(k):
    rg,pl,seq,src,f,ax,zm,px,ref,note=Q[k];a,s,L=f();s=list(map(float,s));Lz=a.shape
    if a.dtype!='u1' or k in():
        m=back_only(a,s) if k in('n2s','n1s') else None
        if m is None:
            m=slicemask(a,s,ax,.24 if k in('k2s','k2c','f2s','f2c','e2a','e2c','h2c') else .3)
        if k not in('n2s','n1s'):m,zf,gr=nodata(a,m,s,ax);print(k,'零值空氣',round(float(zf),2),'補邊',round(float(gr),4))
        v=tone(a,m,1,99.3,.8)
    else:v=a;m=a>0
    z=zm
    if isinstance(zm,tuple):
        q=np.where((L==zm[1]).any((1,2)))[0]*s[2] if zm[0]=='top' else [np.argwhere(L==zm[1])[:,0].mean()*s[2]];z=[[zm[2],float(q[0])],[zm[2]+100,float(q[0])+100]]
    # 平面內縮到夠用的解析度
    keep=[2-i for i in range(3)];step=[1,1,1]
    for i in range(3):
        if 2-i!=ax_np(ax) and s[i]<px*.97:step[i]=px/s[i]
    if max(step)>1:
        sh=[int(round(n/step[2-i])) for i,n in enumerate(v.shape)];v=np.clip(N.zoom(N.gaussian_filter(v.astype('f4'),[.35*(step[2-i]-1) if step[2-i]>1 else 0 for i in range(3)]),[a_/b for a_,b in zip(sh,v.shape)],order=1,grid_mode=True,mode='nearest'),0,255).astype('u1');m=up(m,sh);v=np.where(m,np.maximum(v,24),0).astype('u1');L=up(L,sh);s=[s[i]*a.shape[2-i]/sh[2-i] for i in range(3)]
    if os.path.exists(f'x{k}.npy'):L=np.load(f'x{k}.npy')
    L=np.where(m,L,0).astype('u1');v=np.ascontiguousarray(v)
    # 裁掉四周空白
    b=N.find_objects(m.astype('u1'))[0];n0=v.shape;P=[];b=tuple(slice(max(0,q.start-3) if q.start>2 else 0,min(w,q.stop+3) if q.stop<w-2 else w) for q,w in zip(b,n0));b=tuple(slice(0,w) if 2-i==0 and False else q for i,(q,w) in enumerate(zip(b,n0)))
    if src=='leg' or k in('l2','l1'):b=tuple(slice(0,w) for w in n0)
    o=[b[2].start*s[0],b[1].start*s[1],b[0].start*s[2]];v=v[b];L=L[b];z=[[p,q-o[2]] for p,q in z] if z else None
    p=None
    if ref:
        zi=lambda q:np.interp(q,[x[0] for x in z],[x[1] for x in z]) if z[0][0]<=q<=z[-1][0] else z[0][1]+(q-z[0][0])*(z[-1][1]-z[0][1])/(z[-1][0]-z[0][0])
        ids=[i for i,e in enumerate(EN) if re.search(ref[1],e,re.I)];R=PR[rg]
        if isinstance(ref[0],tuple):c=cen(rg,ids,{'肘':(1590,1616),'足踝':(2700,2728)}.get(rg));sc=[ref[0][0]-o[0],ref[0][1]-o[1]]
        else:
            band={'肩':(1297,1325),'肘':(1625,1640),'髖':(1873,1913),'膝':(2300,2334)}.get(rg);c=cen(rg,ids,band);q=np.argwhere(L==ref[0])
            if band:q=q[(q[:,0]*s[2]>=zi(band[0]))&(q[:,0]*s[2]<=zi(band[1]))]
            sc=[q[:,2].mean()*s[0],q[:,1].mean()*s[1]]
        p=[round(sc[i]+R[i]-c[i],1) for i in(0,1)]
    # 標籤：平面內約 0.75 mm
    w=[max(1,int(round(.75/x))) if x<.75 else 1 for x in s];Ls=L[w[2]//2::w[2],w[1]//2::w[1],w[0]//2::w[0]]
    V=np.moveaxis(v,ax,0)
    def enc(i):b=io.BytesIO();Image.fromarray(np.ascontiguousarray(V[i])).save(b,'WEBP',quality=76,method=4);return b.getvalue()
    with __import__('concurrent.futures').futures.ThreadPoolExecutor(2) as pp:BB=list(pp.map(enc,range(len(V))))
    os.makedirs('hd',exist_ok=True);d=struct.pack('<I',len(BB))+struct.pack(f'<{len(BB)}I',*map(len,BB))+b''.join(BB);open(f'hd/{k}.bin','wb').write(d);e=dict(name=rg,file=k+'.bin',n=list(v.shape[::-1]),s=[round(x,4) for x in s],ax=2-ax,z=z and [[x,round(y,1)] for x,y in z],p=p,seq=seq,src=src)
    if pl:e['planes']=pl
    if note:e['note']=note
    ids=[int(x) for x in np.unique(Ls) if x]
    if ids:g=gzip.compress(Ls.tobytes(),9);open(f'hd/{k}.lab','wb').write(g);e.update(lab=k+'.lab',ln=list(Ls.shape[::-1]),ids=ids)
    json.dump(e,open(f'hd/{k}.json','w'),ensure_ascii=False);np.savez_compressed(f'hd/{k}.npz',v=v,L=L,s=s,n0=n0,b=[[q.start,q.stop] for q in b]);print(k,e['n'],e['s'],'p',p,'z',e['z'],len(d)//1000,'KB',len(ids),flush=True)
def ax_np(ax):return ax
PR={'頸':(297,190),'腰':(302,205),'肩':(106,219),'肘':(66,272),'腕手':(188,102),'髖':(213,223),'膝':(182,249),'小腿':(150,290),'足踝':(128,271)}
if __name__=='__main__':
    for k in sys.argv[1:]:
        try:build(k)
        except Exception as e:import traceback;print(k,'失敗');traceback.print_exc()
