import numpy as np,json,shutil
A='/home/user/photo-booking/anatomy/data/hd/'
abs_=[[1737,1060],[1873,948],[2336,477],[2730,123],[2791,55],[2876,2]]
R=[];PR={'髖':(1881,None),'膝':(2321,(181.5,245.5)),'小腿':(2471,(153.5,284.5)),'足踝':(2751,(128,272.5))};P={'膝':(182,249),'小腿':(150,290),'足踝':(128,271)}
C={'髖':1085,'膝':580,'小腿':480,'足踝':235};X0={'髖':(40,60)}
for i,nm in enumerate(['髖','膝','小腿','足踝']):
    t=np.load(f'out/leg{i}.npy',mmap_mode='r');Z,Y,X=t.shape;z=[[a,C[nm]-b] for a,b in abs_];f=lambda q:float(np.interp(q,[a[0] for a in z],[a[1] for a in z]))
    if nm=='髖':p=[(265-40)*.71,(182-60)*.71]
    else:
        m=t[int(f(PR[nm][0]))]>12;m[:, :3]=0;x=np.where(m.any(0))[0];y=np.where(m.any(1))[0];b=PR[nm][1];p=[(x[0]+x[-1])/2*.71+P[nm][0]-b[0],(y[0]+y[-1])/2*.71+P[nm][1]-b[1]]
    shutil.copy(f'out/leg{i}.bin',A+f'leg{i}.bin');R.append(dict(name=nm,file=f'leg{i}.bin',n=[X,Y,Z],s=[.71,.71,1],z=z,p=[round(q,1) for q in p],seq='T1',src='leg'))
t=np.load('out/lum.npy',mmap_mode='r');Z,Y,X=t.shape;shutil.copy('out/lum.bin',A+'lum.bin')
R.insert(0,dict(name='腰',file='lum.bin',n=[X,Y,Z],s=[.9,.46875,.46875],z=[[1625,76],[1663,107],[1701,145],[1735,186],[1763,222]],p=[47,23],seq='T2',src='spider',note='只掃到脊椎兩側約 5 cm，兩側腰方肌看不到',top='後'))
json.dump(R,open(A+'hd.json','w'),ensure_ascii=False,separators=(',',':'));print(json.dumps(R,ensure_ascii=False)[:1500])
