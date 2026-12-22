import numpy as np,json,gzip,os
from scipy import ndimage as nd
from seeds import S,X
D='/home/user/photo-booking/anatomy/data/lab';os.makedirs(D,exist_ok=True);m=json.load(open(D+'/../manifest.json'))['structures']
idx=lambda *k:[i for i,q in enumerate(m) if q['system']=='muscle' and any(w in q['en'].lower() for w in k)]
E={1200:('多裂肌','Multifidus',[]),1201:('腰方肌','Quadratus lumborum',[]),1202:('豎脊肌（髂肋肌、最長肌）','Erector spinae',idx('iliocostalis lumborum','longissimus thoracis')),1203:('腹內斜肌／腹橫肌','Internal oblique / Transversus abdominis',[]),1205:('腹直肌','Rectus abdominis',[]),1206:('背闊肌','Latissimus dorsi',[]),1207:('伸趾短肌','Extensor digitorum brevis',[]),1208:('前臂屈肌群','Forearm flexors',[]),1209:('前臂伸肌群','Forearm extensors',[]),1210:('跟腱（阿基里斯腱）','Achilles tendon',[]),1211:('肌肉（未能辨認）','Unidentified muscle',[]),1212:('足部骨骼（未細分）','Tarsal / metatarsal bones',[]),1213:('髂腰肌','Iliopsoas',idx('right iliacus','right psoas major')),1214:('肱三頭肌','Triceps brachii',idx('of right triceps brachii')),1215:('斜方肌','Trapezius',idx('right trapezius')),1216:('肋骨','Rib',[])}
R=[];tot=0
for i,n in enumerate(S):
    d=np.load(f'vh/ws_{n}.npz');l,f=d['lab'].astype('<u2').copy(),d['fix'];l[f==0]=0;l[(f>0)&(l==0)]=2000;l[(l==2000)&(f==4)]=2002
    if n=='小腿':
        k=np.load('vh/ws_膝.npz');a,b0=d['o'],k['o'];kl,kf=k['lab'],k['fix'];s0=[int((b0[2-j]-a[2-j])/2) for j in range(3)] # 膝相對小腿的位移（z,y,x）
        for z in range(len(f)):
            q=z-s0[0]
            if not f[z].any() and 0<=q<len(kf) and kf[q].any():
                t=kl[q].astype('<u2').copy();t[(kf[q]>0)&(t==0)]=2000;t[(t==2000)&(kf[q]==4)]=2002;t[kf[q]==0]=0
                y0,x0=max(0,s0[1]),max(0,s0[2]);ys,xs=y0-s0[1],x0-s0[2];h=min(f.shape[1]-y0,t.shape[0]-ys);w=min(f.shape[2]-x0,t.shape[1]-xs)
                l[z,y0:y0+h,x0:x0+w]=t[ys:ys+h,xs:xs+w];f[z]=l[z]>0
    # 清掉雜訊：只出現在單一切片的標籤，以及同一張裡遠小於主體的碎片（< 15 格且 < 主體 10%）
    p=l.copy();q=(p[:-2]==p[2:])&(p[1:-1]!=p[:-2])&(p[1:-1]>0)&(p[:-2]>0);l[1:-1][q]=p[:-2][q]
    for z in range(len(l)):
        for k in np.unique(l[z]):
            if k in(0,2000,2002,1211):continue
            c,t=nd.label(l[z]==k)
            if t>1:
                a=np.bincount(c.ravel());a[0]=0;w=(a<15)&(a<.1*a.max());w[0]=False;l[z][w[c]]=2000
    b=np.argwhere(f>0);lo=np.maximum(b.min(0)-2,0);hi=np.minimum(b.max(0)+3,f.shape);l=l[tuple(slice(a,c) for a,c in zip(lo,hi))]
    e=dict(name=n,file=f'r{i}.bin',o=[float(d['o'][k]+2*lo[2-k]) for k in range(3)],n=[int(q) for q in l.shape[::-1]])
    if n!='肘':
        q=d['disp'];e['map']=dict(o=[float(v) for v in d['o']],n=list(q.shape[2::-1]),step=10)
    z=gzip.compress(l.tobytes()+(np.round(d['disp']).astype('<i2').tobytes() if n!='肘' else b''),9,mtime=0);open(f'{D}/r{i}.bin','wb').write(z);tot+=len(z);R.append(e)
json.dump(dict(step=2,extra={k:dict(zh=a,en=b,mesh=c) for k,(a,b,c) in E.items()},regions=R),open(D+'/labels.json','w'),ensure_ascii=False,separators=(',',':'))
print(tot,os.path.getsize(D+'/labels.json'),{k:len(v[2]) for k,v in E.items() if v[2]});print('用到的標籤',sorted({(m[k-1]['en'] if k<1200 else E.get(k,('?'+str(k),))[0]) for n in S for k in np.unique(np.load(f'vh/ws_{n}.npz')['lab']) if k}))
