# vh/mr_<部位>.npz → data/mri/<編號>_t1.webp、_t2.webp：冠狀小圖拼接（1.25 mm/px，前後每 2.5 mm 一張），座標同真人切片
import numpy as np,json,os
from PIL import Image
from scipy import ndimage as N
O='/home/user/photo-booking/anatomy/data/mri';os.makedirs(O,exist_ok=True)
SP=(1.875,4.,1.875);J=[]
import sys;sys.path.insert(0,'tools');import mri2
W={'頸':(300,1161,1281),'腰':(400,1586,1801),'肩':(260,1261,1421),'髖':(320,1786,2016),'膝':(200,2221,2421),'小腿':(210,2341,2701),'足踝':(260,2681,2876)}
P={'頸':(297,190),'腰':(302,205),'肩':(106,219),'髖':(213,223),'膝':(182,249),'小腿':(150,290),'足踝':(128,271)}
I=['頸','腰','肩','肘','腕手','髖','膝','小腿','足踝']
for n,(w,z0,z1) in W.items():
    d=np.load(f'vh/mr_{n}.npz');fo,D,f=d['o'],d['disp'],d['fix'];cx,cy=P[n]
    lo=np.maximum([cx-w/2-10,cy-w/2-10,z0],fo);hi=np.minimum([cx+w/2+10,cy+w/2+10,z1],fo+2*(np.array(f.shape[::-1])-1))
    g=mri2.R[n][0];iso=mri2.R[n][5];raw=np.load(f'vh/mr{g}.npz');b=N.binary_dilation(f>0,iterations=4);q=np.argwhere(b);ylo=max(lo[1],fo[1]+2*q[:,1].min());yhi=min(hi[1],fo[1]+2*q[:,1].max())
    nx,ny,nz=int((hi[0]-lo[0])/1.25)+1,int((yhi-ylo)/2.5)+1,int((hi[2]-lo[2])/1.25)+1
    Z,Y,X=np.meshgrid(lo[2]+1.25*np.arange(nz),ylo+2.5*np.arange(ny),lo[0]+1.25*np.arange(nx),indexing='ij')
    c=[(Z-fo[2])/2,(Y-fo[1])/2,(X-fo[0])/2];m=[A+N.map_coordinates(D[...,k],c,order=1,mode='nearest') for k,A in enumerate((X,Y,Z))]
    fl=mri2.flatz if iso else mri2.flat;cols=max(1,int(4000//nx))
    for t in ('t1','t2'):
        v=raw[t];mm=[m[2]/1.875,m[1]/4,m[0]/1.875]
        a=max(0,int(mm[0].min())-20);e=min(len(v),int(mm[0].max())+20);s=fl(v[a:e,:,:128 if iso else 256]) # 與對位時相同的亮度校正
        o=N.map_coordinates(s,[mm[0]-a,mm[1],mm[2]],order=1,cval=0);h=np.percentile(o[o>.2],99.3);o=np.uint8(np.clip(o/h,0,1)**.9*255)
        rows=(ny+cols-1)//cols;A=np.zeros((rows*nz,cols*nx),np.uint8)
        for j in range(ny):A[j//cols*nz:(j//cols+1)*nz,j%cols*nx:(j%cols+1)*nx]=o[:,j]
        Image.fromarray(A).save(f'{O}/{I.index(n)}_{t}.webp',quality=82,method=5)
    J.append(dict(name=n,id=I.index(n),o=[round(float(x),2) for x in (lo[0],ylo,lo[2])],n=[nx,ny,nz],cols=cols,s=[1.25,2.5,1.25]));print(n,nx,ny,nz,A.shape)
json.dump(J,open(O+'/mri.json','w'),ensure_ascii=False,separators=(',',':'))
