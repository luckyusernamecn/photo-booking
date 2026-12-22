# 取出資料集附的骨骼、脊椎標註（與影像同一翻轉）
from part import walk,get;import nibabel as nb,numpy as np,sys
W={'s0386':0,'s0062':0,'s0428':0,'s0421':0,'s0133':1};T={'vertebrae':101,'intervertebral_discs':102,'spinal_cord':103,'humerus_left':104,'humerus_right':104,'scapula_left':105,'scapula_right':105,'clavicula_left':106,'clavicula_right':106,'autochthon_left':107,'autochthon_right':107}
O={}
for n,d,c,m,ok in walk('ts.zip'):
    k=n.split('/')
    if len(k)>2 and k[-3] in W and k[-1][:-7] in T:
        open('x.nii.gz','wb').write(get('ts.zip',d,c,m));a=np.asarray(nb.as_closest_canonical(nb.load('x.nii.gz')).dataobj)>0
        if not a.any():continue
        a=a.transpose(2,1,0)[::-1,::-1,::-1];a=a[:,:,::-1] if W[k[-3]] else a;o=O.setdefault(k[-3],np.zeros(a.shape,'u1'));o[a]=T[k[-1][:-7]];print(k[-3],k[-1],a.sum())
for k,o in O.items():np.save(f'd{k[1:]}.npy',o)
