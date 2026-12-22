import sys;sys.path.insert(0,'tools')
from fix import *
with Pool(4) as p:A=p.map(photo,Zs,chunksize=20)
np.savez('vh/ph.npz',T=np.stack([a[0] for a in A]),M=np.stack([a[1] for a in A]))
