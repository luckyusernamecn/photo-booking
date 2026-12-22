# 真人分類體積 fix.npy（2 mm；0 外, 1 脂肪等, 2 肌肉, 4 骨）
import numpy as np,json,re,os,glob
from PIL import Image
from scipy import ndimage as N
from multiprocessing import Pool
v=np.load('vh/vol.npy',mmap_mode='r');Zs=list(range(1161,2879,2))
px={}
for f in glob.glob('vh/hd/*.txt'):
    m=re.search(rb'Image pixel size - X[ .]*: *(\d*\.\d+)',open(f,'rb').read()); px[int(f[-9:-5])]=float(m[1])
K=sorted(px)
def pxof(n): return px[max((k for k in K if k<=n),default=K[0])] if n in px or n>1261 else px[min(K,key=lambda k:abs(k-n))]
def photo(n):
    a=v[n-1161].astype(int);r,g,b=a[...,0],a[...,1],a[...,2]
    t=(r>b*1.08)&(r>40); mus=t&(r<175)&(r>g*1.5)
    q=lambda m:np.asarray(Image.fromarray(np.uint8(m)*255).resize((304,201),Image.BOX))>127
    return q(t),q(mus)
def ctres(n):
    a=np.asarray(Image.open(f'vh/ct/cvm{n}f.png')).astype(np.float32);p=pxof(n);c=(512*p)/2
    x=(np.arange(-20,324)*2+1-303.5+c)/p; y=(np.arange(-20,221)*2+1-200.5+c)/p   # CT 中心先對到畫面中心
    Y,X=np.meshgrid(y,x,indexing='ij');return N.map_coordinates(a,[Y,X],order=1,cval=0).astype(np.int16)
if __name__=='__main__':
    print({k:px[k] for i,k in enumerate(K) if i==0 or px[k]!=px[K[i-1]]})
    with Pool(4) as p: A=p.map(photo,Zs,chunksize=20);C=p.map(ctres,Zs,chunksize=20)
    T=np.stack([a[0] for a in A]);M=np.stack([a[1] for a in A]);C=np.stack(C);np.save('vh/ct2.npy',C);np.savez('vh/ph.npz',T=T,M=M)
    # 每張估計 CT→照片平移
    S=[]
    for i,n in enumerate(Zs):
        a=T[i].copy();a[:25]=0;b=C[i]>700;b=N.binary_opening(b,iterations=2);s=(512,1024)
        c=np.fft.irfft2(np.fft.rfft2(a.astype(np.float32),s)*np.conj(np.fft.rfft2(b.astype(np.float32),s)),s);y,x=np.unravel_index(c.argmax(),s);S.append((y-512*(y>256),x-1024*(x>512)))
    S=np.array(S);print([ (n,*S[i]) for i,n in enumerate(Zs) if i%40==0]);np.save('vh/ctshift.npy',S)
