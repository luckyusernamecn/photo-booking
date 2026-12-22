# 其他部位的自動辨識（等下肢跑完再開始，避免搶 CPU）
import time,os
while 'done' not in open('legseg.log').read():time.sleep(3)
from mm import *
from tsv import load
for k,m in [('s0386',0),('s0062',0),('s0133',1)]:
    a,s=load(f'ts/{k}.nii.gz',bool(m));np.save(f'v{k[1:]}.npy',a);np.save(f'm{k[1:]}.npy',seg(a,s,step=96));print(k,a.shape,s,flush=True)
a=np.load('lumraw.npy');np.save('lumseg.npy',seg(a,(.9,.46875,.46875),range(2,640,5)));print('lum done',flush=True)
