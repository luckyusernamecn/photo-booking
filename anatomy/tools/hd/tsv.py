# 讀 TotalSegmentator MRI 掃描 → v[z,y,x]（z 頭→腳、y 前→後、x 右→左）；mir=左側鏡射成右側
import nibabel as nb,numpy as np,SimpleITK as K
from hdlib import *
from PIL import ImageDraw
def load(f,mir=False,n4=True):
    i=nb.as_closest_canonical(nb.load(f));a=np.asarray(i.dataobj).astype('f4');s=[float(q) for q in i.header.get_zooms()]
    a=a.transpose(2,1,0)[::-1,::-1,::-1]  # RAS 三軸反轉 = 右→左、前→後、頭→腳
    if mir is True:a=a[:,:,::-1]
    a=np.ascontiguousarray(a)
    if n4:
        t=K.GetImageFromArray(a);t.SetSpacing(s);sh=K.Shrink(t,[max(1,int(3/q)) for q in s]);f=K.N4BiasFieldCorrectionImageFilter();f.SetMaximumNumberOfIterations([25,25,15]);f.Execute(sh,K.OtsuThreshold(sh,0,1,64));a=a/np.exp(K.GetArrayFromImage(f.GetLogBiasFieldAsImage(t)))
    return a,s
def grid(a,s,ax,ks,out,W=500,c=4,step=10,crop=None,lab=None):
    # 每格標出體素座標（mm），方便標種子點
    R=[];O=None
    for j,k in enumerate(ks):
        q=np.take(a,k,ax);sy,sx={0:(s[1],s[0]),1:(s[2],s[0]),2:(s[2],s[1])}[ax];x0,x1,y0,y1=crop or (0,q.shape[1]*sx,0,q.shape[0]*sy);q=q[int(y0/sy):int(y1/sy),int(x0/sx):int(x1/sx)];f=W/(x1-x0);H=int((y1-y0)*f)
        if O is None:O=Image.new('RGB',(W*c,H*(-(-len(ks)//c))));D=ImageDraw.Draw(O)
        p=np.percentile(a[a>np.percentile(a,50)],99);e=Image.fromarray((np.clip(q/p,0,1)**.75*255).astype('u1')).resize((W,H),3).convert('RGB');X,Y=W*(j%c),H*(j//c);O.paste(e,(X,Y))
        for g in range(int(-(-x0//step)*step),int(x1),step):D.line([X+(g-x0)*f,Y,X+(g-x0)*f,Y+(H if g%50==0 else 5)],fill=(90,140,255));D.text((X+(g-x0)*f+1,Y+4),str(g),fill=(120,200,255))
        for g in range(int(-(-y0//step)*step),int(y1),step):D.line([X,Y+(g-y0)*f,X+(W if g%50==0 else 5),Y+(g-y0)*f],fill=(90,140,255));D.text((X+7,Y+(g-y0)*f-5),str(g),fill=(120,200,255))
        D.text((X+W-60,Y+H-16),f'k={k}',fill=(255,220,0))
    O.save(out)
