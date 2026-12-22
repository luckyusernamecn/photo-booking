# 下肢自動辨識 → 四個部位的標籤（與影像同格點），3D 平滑、去碎塊
from grow import *;import json
C={'髖':(1085,800,40,340,60,372),'膝':(580,385,135,354,80,305),'小腿':(480,105,140,354,125,350),'足踝':(235,0,155,340,60,396)}
Q=np.load('legseg.npy')
def clean(L,s,mn=300):
    o=np.zeros_like(L)
    ids=[i for i in np.unique(L) if i];best=np.zeros(L.shape,'f4')+.45
    for i in ids:
        b=N.find_objects((L==i).astype('u1'))[0];b=tuple(slice(max(0,q.start-4),q.stop+4) for q in b);m=(L[b]==i);g=N.gaussian_filter(m.astype('f4'),[1.2/x for x in s]);k=g>best[b];o[b][k]=i;best[b][k]=g[k]
    for i in ids:
        l,n=N.label(o==i)
        if n>1:c=np.bincount(l.ravel());c[0]=0;o[(o==i)&~np.isin(l,np.where(c>max(mn,c.max()*.1))[0])]=0
    return o
if __name__=='__main__':
    P=[]
    for j,(n,c) in enumerate(C.items()):
        z=np.clip(((c[0]-1-np.arange(c[0]-c[1]))-1+1)//2,0,len(Q)-1);L=clean(Q[np.ix_(z,np.clip(((np.arange(c[4],c[5])+.5)*Q.shape[1]/396).astype(int),0,Q.shape[1]-1),np.clip(((np.arange(c[2],c[3])+.5)*Q.shape[2]/400).astype(int),0,Q.shape[2]-1))],(1,.71,.71));np.save(f'legl{j}.npy',L);a=np.load(f'out/leg{j}.npy').astype('f4');print(n,a.shape,L.shape,Q.shape)
        Z,Y,X=a.shape;show(a,[.71,.71,1.],L,1,[Y//3,Y//2,Y*2//3],f'z{j}a.png',420,3);show(a,[.71,.71,1.],L,0,[Z//6,Z//2,Z*5//6],f'z{j}b.png',420,3)
    I=[Image.open(f'z{j}{q}.png') for j in range(4) for q in 'ab'];O=Image.new('RGB',(2520,max(I[0].height+I[1].height,1)+I[2].height+I[3].height+900));
    x=y=0
    for j in range(4):
        x=1260*(j%2);y=0 if j<2 else 900;O.paste(I[2*j].resize((1260,int(I[2*j].height))),(x,y));O.paste(I[2*j+1],(x,y+I[2*j].height))
    O.save('z.png')
