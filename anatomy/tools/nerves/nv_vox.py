# 每側一個體素圖：label = 構造編號+1（肌肉、骨、軟骨、韌帶、臟器），vessel 另存
import sys
from nv_load import *
H=1.5
def fill(v,f,o,n,h=H):
    """x 方向射線奇偶填滿"""
    T=v[f].astype(np.float64); T=(T-o)/h; T[:,:,1]+=1.3e-4; T[:,:,2]+=1.7e-4
    lo=np.ceil(T[:,:,1:].min(1)).astype(int); hi=np.floor(T[:,:,1:].max(1)).astype(int); w=hi-lo+1
    k=(w>0).all(1); T,lo,w=T[k],lo[k],w[k]; Y=[];Z=[];X=[]
    if not len(T): return None
    for a in range(w[:,0].max()):
        for b in range(w[:,1].max()):
            m=(w[:,0]>a)&(w[:,1]>b); t=T[m]; y=lo[m,0]+a; z=lo[m,1]+b
            A,B,C=t[:,0],t[:,1],t[:,2]; d=(B[:,1]-A[:,1])*(C[:,2]-A[:,2])-(C[:,1]-A[:,1])*(B[:,2]-A[:,2])
            with np.errstate(all='ignore'):
                u=((y-A[:,1])*(C[:,2]-A[:,2])-(C[:,1]-A[:,1])*(z-A[:,2]))/d; q=((B[:,1]-A[:,1])*(z-A[:,2])-(y-A[:,1])*(B[:,2]-A[:,2]))/d
            ok=(u>=0)&(q>=0)&(u+q<=1); x=A[:,0]+u*(B[:,0]-A[:,0])+q*(C[:,0]-A[:,0]); Y.append(y[ok]);Z.append(z[ok]);X.append(x[ok])
    x,y,z=np.concatenate(X),np.concatenate(Y),np.concatenate(Z); xi=np.ceil(x).astype(int)
    a=np.array([xi.min(),y.min(),z.min()]); b=np.array([xi.max()+1,y.max()+1,z.max()+1]); g=np.zeros(b-a+[1,0,0],np.int32)
    np.add.at(g,(xi-a[0],y-a[1],z-a[2]),1); return a,(np.cumsum(g,0)%2).astype(bool)
def build(side):
    o=np.array([-335.,-250,-80]) if side=='Right' else np.array([-12.,-250,-80]); n=np.ceil(np.array([347.,300,1610])/H).astype(int)
    L=np.zeros(n,np.int16); W=np.zeros(n,bool)
    for sysn in ('organ','muscle','cartilage','ligament','bone','artery','vein'):
        for i,s in enumerate(ST):
            if s['system']!=sysn: continue
            v=V(s)
            if (v.max(0)<o).any() or (v.min(0)>o+n*H).any(): continue
            r=fill(v,F(s),o,n)
            if r is None: continue
            a,g=r; p=np.maximum(a,0); q=np.minimum(a+g.shape,n)
            if (q<=p).any(): continue
            g=g[tuple(slice(p[k]-a[k],q[k]-a[k]) for k in range(3))]; sl=tuple(slice(p[k],q[k]) for k in range(3))
            if sysn in('artery','vein'): W[sl]|=g
            else: L[sl][g]=i+1
    np.savez_compressed(f'nv_{side}.npz',L=L,W=W,o=o)
    print(side,(L>0).sum(),W.sum())
if __name__=="__main__": build(sys.argv[1])
