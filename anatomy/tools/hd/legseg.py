# 整條右腿逐張辨識（右半身，每 2 mm 一張）
from mm import *;import time
a=np.load('ll1.npy',mmap_mode='r');zs=list(range(1,1086,2));R=[];T=time.time()
for i in range(0,len(zs),20):
    b=np.asarray(a[zs[i:i+20],:,:400]).astype('f4');R.append(seg(b,(.71,.71,1)));print(zs[i],round(time.time()-T),flush=True)
np.save('legseg.npy',np.concatenate(R));print('done')
