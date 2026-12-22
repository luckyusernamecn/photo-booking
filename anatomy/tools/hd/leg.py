import numpy as np,json,sys
from hdlib import *
a=np.load('ll1.npy')[:, :, :400];s=(1.,.71,.71)
C={'髖':(1085,800,40,340,60,372),'膝':(580,385,135,354,80,305),'小腿':(480,105,140,354,125,350),'足踝':(235,0,155,340,60,396)}
nm=sys.argv[1];z1,z0,x0,x1,y0,y1=C[nm];v=a[z0:z1,y0:y1,x0:x1].astype('f4');p=np.percentile(v,97)
m=bodymask(v,s,p*(.09 if nm!='足踝' else .17),sg=.8 if nm!='足踝' else 1.6)
v=even(v,m);t=tone(v,m)[::-1];i='髖膝小足'.index(nm[0]);sz=pack(t,f'out/leg{i}.bin');print(nm,t.shape,t.size/1e6,'M',sz/1e6,'MB');np.save(f'out/leg{i}.npy',t)
o=Image.new('L',(1500,480));Z,Y,X=t.shape
for j,q in enumerate((t[Z//4],t[Z//2],t[:,Y//2],t[:,:,X//2])):
    e=Image.fromarray(q);r=(.71,.71) if j<2 else (.71,1);e=e.resize((int(e.width*r[0]*1.8),int(e.height*r[1]*1.8)),3);e.thumbnail((370,475));o.paste(e,(375*j,0))
o.save(f'out/leg{i}.png')
