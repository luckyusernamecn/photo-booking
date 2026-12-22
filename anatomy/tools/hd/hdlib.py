# 高解析 MRI → 網頁資料：每張冠狀切面一個 WebP，打成一包。軸向：x 病人右→左、y 前→後、z 頭→腳
import numpy as np,struct,io
from scipy import ndimage as N
from PIL import Image
from concurrent.futures import ThreadPoolExecutor as P
def even(a,m):
    # 各段掃描亮度不同：沿 z 用相鄰切片同位置的亮度比，把落差拉平
    g=[0.]
    for z in range(1,len(a)):
        k=m[z]&m[z-1]&(a[z-1]>0)&(a[z]>0);g.append(float(np.median(np.log(a[z][k])-np.log(a[z-1][k]))) if k.sum()>200 else 0.)
    c=np.cumsum(g);c-=np.linspace(0,0,len(c));return a*np.exp(-(c-np.median(c)))[:,None,None].astype('f4')
def bodymask(a,s,thr,close=2,sg=.8):
    b=N.gaussian_filter(a,[sg/x for x in s])>thr; b=N.binary_opening(b,iterations=1); l,n=N.label(b)
    if n>1: c=np.bincount(l.ravel());c[0]=0;b=np.isin(l,np.where(c>c.max()*.08)[0])
    b=N.binary_closing(np.pad(b,4),iterations=close)[4:-4,4:-4,4:-4]
    for ax in range(3):
        for i in range(b.shape[ax]):
            q=[slice(None)]*3;q[ax]=i;b[tuple(q)]=N.binary_fill_holes(b[tuple(q)])
    return b
def tone(a,m,lo=.5,hi=99.6,gam=.85):
    p,q=np.percentile(a[m],[lo,hi]);v=np.clip((a-p)/(q-p),0,1)**gam;return np.where(m,24+v*231,0).astype('u1')
def pack(v,f,q=72): # v[z,y,x]，z 已是頭→腳
    def enc(y):b=io.BytesIO();Image.fromarray(v[:,y]).save(b,'WEBP',quality=q,method=4);return b.getvalue()
    with P(4) as p:B=list(p.map(enc,range(v.shape[1])))
    d=struct.pack('<I',len(B))+struct.pack(f'<{len(B)}I',*map(len,B))+b''.join(B);open(f,'wb').write(d);return len(d)
