import SimpleITK as K,numpy as np
from part import walk,get
from hdlib import *
from PIL import ImageDraw
for n,d,c,m,ok in walk('spider.zip'):
    if n.endswith('110_t2_SPACE.mha'):open('sp.mha','wb').write(get('spider.zip',d,c,m));break
i=K.Cast(K.DICOMOrient(K.ReadImage('sp.mha'),'LPS'),K.sitkFloat32);s=i.GetSpacing();print(i.GetSize(),s)
sh=K.Shrink(i,[4,8,8]);f=K.N4BiasFieldCorrectionImageFilter();f.SetMaximumNumberOfIterations([30,30,20]);f.Execute(sh,K.OtsuThreshold(sh,0,1,64));b=K.GetArrayFromImage(f.GetLogBiasFieldAsImage(i));a=K.GetArrayFromImage(i);np.save('lumraw.npy',a);a=a/np.exp(b)
Z,Y,X=a.shape
# 只取背側體表：從背後往前找第一個亮點，前方一律當作體內（前腹被掃描的飽和帶壓暗）
g=N.gaussian_filter(a,(1.2,1.2,.6));t=np.percentile(g[:,Y//3:Y*2//3],60)*.35;hit=g[:,::-1]>t;l,n=N.label(hit);cc=np.bincount(l.ravel());cc[0]=0;hit=l==cc.argmax();back=Y-1-hit.argmax(1);back=N.median_filter(back,(9,5));m=np.arange(Y)[None,:,None]<=back[:,None,:]
y0=int(back.max()-150/s[1]);y1=int(back.max()+8/s[1]);a=a[:,y0:y1];m=m[:,y0:y1];T=tone(a,m,1,99.2,.6)[::-1]
r=(1,1,1);print(T.shape,pack(T,'out/lum.bin')/1e6);np.save('out/lum.npy',T)
o=Image.new('L',(1600,1000));e=Image.fromarray(T[:,:,X//2]).resize((int(T.shape[1]*s[1]*3),int(Z*s[2]*3)),3);o.paste(e,(0,0));D=ImageDraw.Draw(o)
for z in range(0,int(Z*s[2]),20):D.text((2,z*3),str(z),fill=255)
for j,z in enumerate((90,130,170,210)):
    e=Image.fromarray(T[int(z/s[2])]).resize((int(X*s[0]*3.2),int(T.shape[1]*s[1]*3.2)),3);o.paste(e,(480+370*(j%3),490*(j//3)));D.text((480+370*(j%3),490*(j//3)),f'ax{z}',fill=255)
o.save('lum.png')
