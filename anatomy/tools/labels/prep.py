# 需要未壓縮的 body.bin 與對應的 manifest.json：從 git 歷史 aec2a1a 取出，或用 tools/build.py 重建
import numpy as np,json
from scipy import ndimage as N
from numba import njit
# --- 真人 ---
z=np.load('vh/ph.npz');T,M=z['T'],z['M'];C=np.load('vh/ct2.npy');S=np.load('vh/ctshift.npy').astype(float)
S=np.round(N.median_filter(S,size=(21,1),mode='nearest')).astype(int)
B=np.zeros_like(T);nz,ny,nx=T.shape
for i in range(nz):
    dy,dx=S[i];c=np.roll(C[i],(dy,dx),(0,1))[:ny,:nx];b=c>1200;t=T[i]&N.binary_dilation(N.binary_opening(c>700,iterations=2),iterations=4);t[:22]&=N.binary_opening(T[i],iterations=3)[:22]
    t=N.binary_fill_holes(N.binary_opening(t,iterations=1)); b&=t; b=N.binary_fill_holes(N.binary_closing(b,iterations=2)); b=N.binary_opening(b)
    T[i]=t;B[i]=b
M=np.stack([N.binary_opening(N.binary_closing(k,iterations=1)) for k in M])&T&~B
F=np.where(T,1,0).astype(np.uint8);F[M]=2;F[B]=4;np.save('vh/fix.npy',F);print('fix',F.shape,[int((F==k).sum()) for k in (1,2,4)])
# --- 模型：2 mm，索引 [z(往腳),y,x]，與真人同方向 ---
D='/home/user/photo-booking/anatomy/data';m=json.load(open(D+'/manifest.json'))['structures'];buf=open(D+'/body.bin','rb').read()
O=np.array([-340.,-260.,1660.]);NX,NY,NZ=340,160,880
@njit
def par(P,F,g,ox,oy,oz):   # 沿 z 投射，奇偶填充
    nz,ny,nx=g.shape
    for t in range(F.shape[0]):
        a,b,c=P[F[t,0]],P[F[t,1]],P[F[t,2]]
        x0=max(0,int(np.ceil((min(a[0],b[0],c[0])-ox)/2)));x1=min(nx-1,int(np.floor((max(a[0],b[0],c[0])-ox)/2)))
        y0=max(0,int(np.ceil((min(a[1],b[1],c[1])-oy)/2)));y1=min(ny-1,int(np.floor((max(a[1],b[1],c[1])-oy)/2)))
        d=(b[0]-a[0])*(c[1]-a[1])-(c[0]-a[0])*(b[1]-a[1])
        if d==0: continue
        for y in range(y0,y1+1):
            for x in range(x0,x1+1):
                X=ox+2*x;Y=oy+2*y
                u=((X-a[0])*(c[1]-a[1])-(c[0]-a[0])*(Y-a[1]))/d;v=((b[0]-a[0])*(Y-a[1])-(X-a[0])*(b[1]-a[1]))/d
                if u>=0 and v>=0 and u+v<1:
                    k=int(np.ceil((oz-(a[2]+u*(b[2]-a[2])+v*(c[2]-a[2])))/2))
                    if k<nz: g[max(k,0),y,x]^=1
def run():
    L=np.zeros((NZ,NY,NX),np.uint16);skin=None;rank=dict(muscle=1,organ=2,bone=3,cartilage=4,ligament=5,vein=6,artery=7)
    for i,s in sorted(enumerate(m),key=lambda q:rank.get(q[1]['system'],0)):
        P=np.frombuffer(buf,'<f4',s['vCount']*3,s['vOffset']).reshape(-1,3).astype(float)+np.array([.013,.017,0]);Fc=np.frombuffer(buf,'<u4',s['iCount'],s['iOffset']).reshape(-1,3).astype(np.int64)
        lo=P.min(0);hi=P.max(0);x0=max(0,int((lo[0]-O[0])//2));y0=max(0,int((lo[1]-O[1])//2));z0=max(0,int((O[2]-hi[2])//2));x1=int((hi[0]-O[0])//2)+2;y1=int((hi[1]-O[1])//2)+2;z1=int((O[2]-lo[2])//2)+3
        g=np.zeros((min(z1,NZ)-z0,min(y1,NY)-y0,min(x1,NX)-x0),np.uint8);par(P,Fc,g,O[0]+2*x0,O[1]+2*y0,O[2]-2*z0)
        g=np.bitwise_xor.accumulate(g,0).astype(bool)
        if s['system']=='skin':
            sk=np.zeros(L.shape,bool);tri=P[Fc]
            for u in np.linspace(0,1,13):
                for w in np.linspace(0,1-u,max(1,int(round((1-u)*12))+1)):
                    q=tri[:,0]+u*(tri[:,1]-tri[:,0])+w*(tri[:,2]-tri[:,0]);k=np.round((O[2]-q[:,2])/2).astype(int);j=np.round((q[:,1]-O[1])/2).astype(int);i2=np.round((q[:,0]-O[0])/2).astype(int);sk[np.clip(k,0,NZ-1),j,i2]=True
            skin=np.stack([N.binary_fill_holes(N.binary_closing(np.pad(k,4)))[4:-4,4:-4] for k in sk])
        else: L[z0:z0+g.shape[0],y0:y0+g.shape[1],x0:x0+g.shape[2]][g]=i+1
    return L,skin
L,skin=run();sysv=np.array([0]+[{'muscle':2,'bone':4}.get(s['system'],1) for s in m],np.uint8)
G=sysv[L];G[(L==0)&skin]=1;np.save('vh/mlab.npy',L);np.save('vh/mov.npy',G);print('mov',[int((G==k).sum()) for k in (1,2,4)],len(np.unique(L)))
from PIL import Image
c=np.array([[0,0,0],[230,215,150],[170,60,50],[0,0,0],[255,255,255]],np.uint8)
a=[c[F[(n-1161)//2]] for n in (1311,1701,1881,2321)]+[c[G[int((1660-h)//2)]] for h in (1318,979,812,350)]
o=Image.new('RGB',(4*460,620))
for i,x in enumerate(a):o.paste(Image.fromarray(x).resize((460,int(460*x.shape[0]/x.shape[1]))),(460*(i%4),310*(i//4)))
o.save('prep.png')
