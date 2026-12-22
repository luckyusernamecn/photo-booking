import numpy as np,json,sys
from scipy import ndimage as N
from multiprocessing import Pool
m=json.load(open('/home/user/photo-booking/anatomy/data/manifest.json'))['structures']
K=np.array([0]+[{'muscle':1,'bone':2,'organ':3,'cartilage':3,'ligament':3}.get(s['system'],0) for s in m],np.uint8)
def near(lab,mask,tgt,lim):
    d,i=N.distance_transform_edt(~mask,return_indices=True);o=np.zeros_like(lab);t=tgt&(d<=lim);o[t]=lab[tuple(x[t] for x in i)];return o
def clean(l,mn):
    o=np.zeros_like(l)
    for k,sl in enumerate(N.find_objects(l.astype(np.int32)),1):
        if sl is None:continue
        b=l[sl]==k;c,n=N.label(b)
        if n:
            s=np.bincount(c.ravel());s[0]=0;keep=s[c]>=max(mn,.08*s.max());o[sl][b&keep]=k
    return o
def go(n):
    z=np.load(f'vh/reg_{n}.npz');L,f=z['lab'],z['fix'];k=K[L]
    mu=near(L,k==1,f==2,4.5);mu=clean(mu,40);mu=near(mu,mu>0,f==2,3.5)
    bo=near(L,k==2,f==4,6);bo=clean(bo,40);bo=near(bo,bo>0,f==4,6)
    o=np.where(mu>0,mu,bo);r=(o==0)&(k==3)&(f==1);o[r]=L[r];o=o.astype(np.uint16)
    np.savez_compressed(f'vh/fin_{n}.npz',lab=o,fix=f,o=z['o'],disp=z['disp']);return n,round(float((mu>0).sum()/max(1,(f==2).sum())),2)
if __name__=='__main__':
    from reg import R
    with Pool(4) as p:print(p.map(go,sys.argv[1:] or list(R),chunksize=1))
