# Visible Human 男性 MRI（同一具大體，冠狀掃描）→ 接成單一體積 vh/mri.npz（z,y,x；px 1.875、層距 4 mm；y 往後）
import numpy as np,glob,re
from PIL import Image
from scipy import ndimage as N
def st(s,k):
    d={int(m[1]):f for f in glob.glob('mr/*.png') if (m:=re.match(rf'mr/mvm{s}(\d\d\d){k}\.png',f))}
    return {n:np.asarray(Image.open(f)).astype(np.float32) for n,f in d.items()}
Y=np.arange(680,372,-4.) # 編號大 = 前；反過來排成由前往後
def vol(d):
    ks=np.array(sorted(d));A=np.stack([d[k] for k in ks]) # n,z,x
    o=np.zeros((256,len(Y),256),np.float32)
    for i,y in enumerate(Y):
        if y<ks[0]-3 or y>ks[-1]+3:continue
        j=np.searchsorted(ks,y);a=max(0,min(j-1,len(ks)-1));b=min(j,len(ks)-1);w=0 if ks[a]==ks[b] else np.clip((y-ks[a])/(ks[b]-ks[a]),0,1);o[:,i]=A[a]*(1-w)+A[b]*w
    return o
OV={(4,5):(21,0,1),(6,7):(21,0,0)} # 相鄰兩段的重疊 px、左右、前後位移；4–5 由重疊區相關係數，6–7 由膝到踝的長度與小腿外緣決定；3–4、5–6 段接不可靠，不接
def main():
    P={s:[vol(st(s,k)) for k in 't1'] for s in (3,4,5,6,7)}
    for s in P:P[s]=[v/np.percentile(v[v>np.percentile(v,60)],90) for v in P[s]]
    np.savez('vh/mr3.npz',t1=P[3][0],t2=P[3][1]);np.savez('vh/mr4.npz',t1=P[4][0],t2=P[4][1])
    r=np.clip(np.minimum(np.arange(256),255-np.arange(256))/20,.01,1)[:,None,None].astype(np.float32)
    for (a,b),(ov,dx,dy) in OV.items():
        o=[]
        for k in (0,1):
            H=512-ov;v=np.zeros((H,len(Y),256),np.float32);w=np.zeros((H,1,1),np.float32);v[:256]+=P[a][k]*r;w[:256]+=r;v[256-ov:]+=np.roll(P[b][k],(dy,dx),(1,2))*r;w[256-ov:]+=r;o.append(v/w)
        np.savez(f'vh/mr{a}{b}.npz',t1=o[0],t2=o[1])
if __name__=='__main__':main()
