# 依教科書走向，以伴行血管、骨性標記與肌肉間隙為路標，在模型上描出神經。座標寫成 (外側, 後, 上)，左右共用
import sys,json
from nv_load import *
from scipy import ndimage as nd
from skimage.graph import MCP_Geometric
from nv_vox import fill,H
side=sys.argv[1]; sg=-1 if side=='Right' else 1
Z=np.load(f'nv_{side}.npz'); L,W,O=Z['L'],Z['W'],Z['o']; SYS=np.array(['']+[s['system'] for s in ST]); NAME={}
def S_(n):
    if n not in NAME:
        r=[i for i,s in enumerate(ST) if re.search(n.replace('@',side),s['en'],re.I)]
        assert r,n; NAME[n]=r
    return NAME[n]
sk=[s for s in ST if s['system']=='skin'][0]; a,g=fill(V(sk),F(sk),O,L.shape); B=np.zeros(L.shape,bool); p=np.maximum(a,0); q=np.minimum(a+g.shape,L.shape); B[tuple(slice(*t) for t in zip(p,q))]=g[tuple(slice(p[k]-a[k],q[k]-a[k]) for k in range(3))]
for k in range(B.shape[2]):  # 邊界裁掉的地方補起來再填
    t=np.pad(B[:,:,k],((1,1),(1,1))); e=-1 if side=='Right' else 0; i=np.flatnonzero(t[-2 if side=='Right' else 1])
    if len(i): t[e,i[0]:i[-1]+1]=True
    B[:,:,k]=nd.binary_fill_holes(t)[1:-1,1:-1]
bone=np.isin(L,1+np.flatnonzero(np.isin(SYS[1:],['bone','cartilage']))); mus=np.isin(L,1+np.flatnonzero(SYS[1:]=='muscle')); org=(L>0)&~bone&~mus
edge=nd.maximum_filter(L,3)!=nd.minimum_filter(L,3)
C=np.where(bone,400,np.where(org,25,np.where(L==0,1.,np.where(edge,1.6,7.)))).astype(np.float32); C[W&~bone]=5; C[~B]=400; C[B&~nd.binary_erosion(B,iterations=2)]=12
C[nd.binary_dilation(bone)&~bone]+=1
ix=lambda p:np.clip(np.round((np.array([p[0]*sg,p[1],p[2]])-O)/H).astype(int),0,np.array(L.shape)-1)
def sl(n,v,ax=2):
    P=[]
    for i in S_(n):
        v3,f=V(ST[i]),F(ST[i]); 
        for a,b in ((0,1),(1,2),(2,0)):
            A,E=v3[f[:,a]].astype(float),v3[f[:,b]].astype(float); w=v*sg if ax==0 else v; m=(A[:,ax]-w)*(E[:,ax]-w)<0; A,E=A[m],E[m]; t=((w-A[:,ax])/(E[:,ax]-A[:,ax]))[:,None]; P.append(A+t*(E-A))
    P=np.concatenate(P); P[:,0]*=sg; return P
def cen(n,v,d=(0,0,0),ax=2,near=None):
    P=sl(n,v,ax); assert len(P),(n,v)
    if near is not None: j=np.argmin(((P-near)**2).sum(1)); P=P[((P-P[j])**2).sum(1)<64]
    return P.mean(0)+d
def mid(a,b,z,near=None,k=.15):
    j=int(round((z-O[2])/H)); D=[]
    for n in(a,b): m=np.isin(L[:,:,j],[i+1 for i in S_(n)]); assert m.any(),(n,z); D.append(nd.distance_transform_edt(~m)*H)
    s=np.maximum(*D)+.3*(D[0]+D[1])+np.minimum(C[:,:,j],50)*(2 if 1 else .6)
    if near is not None: x=(np.arange(L.shape[0])*H+O[0])*sg; y=np.arange(L.shape[1])*H+O[1]; s=s+k*np.hypot(x[:,None]-near[0],y[None]-near[1])
    u=np.unravel_index(np.argmin(s),s.shape); return np.array([(u[0]*H+O[0])*sg,u[1]*H+O[1],z])
def sub(z,ang,dep,c):  # 從肢段中心 c 往 ang（0=前, 90=外側）看出去，皮下 dep mm
    d=np.array([np.sin(np.radians(ang)),-np.cos(np.radians(ang))]); t=0
    while B[tuple(ix((c[0]+d[0]*t,c[1]+d[1]*t,z)))] and t<200: t+=1
    return np.array([c[0]+d[0]*(t-dep),c[1]+d[1]*(t-dep),z])
def top(lat,y,dep): u=ix((lat,y,0)); k=np.flatnonzero(B[u[0],u[1]][:80]); return np.array([lat,y,k.max()*H+O[2]-dep])
def ext(n,ax,sgn): P=np.concatenate([V(ST[i]) for i in S_(n)]).astype(float); P[:,0]*=sg; return P[np.argmax(P[:,ax]*sgn)]
def line(*W_,pierce=(),sm=9):
    W_=[np.asarray(w,float) for w in W_]; path=[]; ok=[i+1 for n in pierce for i in S_(n)]
    def snap(w):  # 路標落在肌肉或骨內時，移到 9 mm 內最近的間隙
        u=ix(w); lo=np.maximum(u-6,0); q=tuple(slice(l,l+13) for l in lo); c=np.where(np.isin(L[q],ok),1.6,C[q]); 
        if c[tuple(u-lo)]<=3 or c[tuple(u-lo)]==5: return w
        g=np.argwhere(c<=3)+lo
        if not len(g): return w
        g=g[np.argmin(((g-u)**2).sum(1))]*H+O; return g*[sg,1,1]
    W_=[snap(w) for w in W_]
    for a,b in zip(W_[:-1],W_[1:]):
        A,E=ix(a),ix(b); lo=np.maximum(np.minimum(A,E)-16,0); hi=np.minimum(np.maximum(A,E)+17,L.shape); s=tuple(slice(*t) for t in zip(lo,hi)); c=C[s].copy()
        for n in pierce: c[np.isin(L[s],[i+1 for i in S_(n)])]=1.6
        m=MCP_Geometric(c); m.find_costs([A-lo],[E-lo]); t=np.array(m.traceback(tuple(E-lo)))+lo; path.append(t if not path else t[1:])
    P=np.concatenate(path)*H+O; s=np.r_[0,np.cumsum(np.linalg.norm(np.diff(P,axis=0),axis=1))]; t=np.arange(0,s[-1],1.); P=np.stack([np.interp(t,s,P[:,i]) for i in range(3)],1)
    for _ in range(3):
        e=P[[0,-1]].copy(); P=nd.gaussian_filter1d(P,sm,axis=0,mode='nearest'); P[[0,-1]]=e; u=np.clip(np.round((P-O)/H).astype(int),0,np.array(L.shape)-1)
        for j in np.flatnonzero(bone[tuple(u.T)]):  # 平滑後擦到骨頭的點推回骨外
            r=5; lo=np.maximum(u[j]-r,0); s=tuple(slice(l,l+2*r+1) for l in lo); w=np.argwhere(~bone[s]&B[s])+lo
            if len(w): P[j]=w[np.argmin(((w-u[j])**2).sum(1))]*H+O
    e=P[[0,-1]].copy(); P=nd.gaussian_filter1d(P,2,axis=0,mode='nearest'); P[[0,-1]]=e; return P[np.unique(np.r_[np.arange(0,len(P),4),len(P)-1])]
OUT=[]
def nerve(en,zh,root,r,*lines): OUT.append(dict(en=f'{side} {en}',zh=('右 ' if side=='Right' else '左 ')+zh,root=root,r=r,lines=[np.round(l,1).tolist() for l in lines])); print(side,en,[len(l) for l in lines],flush=True)
R=np.array
# ---- 椎管 ----
vert=['^First cervical|^Atlas$','^Axis$']+[f'^{n} cervical vertebra$' for n in('Third','Fourth','Fifth','Sixth','Seventh')]+[f'^{n} thoracic vertebra$' for n in('First','Second','Third','Fourth','Fifth','Sixth','Seventh','Eighth','Ninth','Tenth','Eleventh','Twelfth')]+[f'^{n} lumbar vertebra$' for n in('First','Second','Third','Fourth','Fifth')]+['^Sacrum$']
cv=[]; o2=R([-50.,-125,780])
G=np.zeros((67,95,480),bool)
for n in vert:
    for i in S_(n):
        a,g=fill(V(ST[i]),F(ST[i]),o2,G.shape); p=np.maximum(a,0);q=np.minimum(a+g.shape,G.shape); G[tuple(slice(*t) for t in zip(p,q))]|=g[tuple(slice(p[k]-a[k],q[k]-a[k]) for k in range(3))]
for k in range(G.shape[2]):
    h=nd.binary_fill_holes(G[:,:,k])&~G[:,:,k]; lb,n=nd.label(h); best=None
    for j in range(1,n+1):
        w=np.argwhere(lb==j); c=w.mean(0)*H+o2[:2]
        if len(w)>25 and abs(c[0])<5 and (best is None or len(w)>best[0]): best=(len(w),c)
    if best: cv.append([best[1][0],best[1][1],k*H+780])
cv=R(cv); canal=lambda z:R([np.interp(z,cv[:,2],cv[:,0])*sg,np.interp(z,cv[:,2],nd.gaussian_filter1d(cv[:,1],3)),z])
def root(z,to,dz=6,**k): return line(canal(z+dz)+[7,0,0],to,**k)
if side=='Right':
    z=np.arange(1035,1496,6.); P=R([canal(t) for t in z])*[sg,1,1]; P=nd.gaussian_filter1d(P,3,axis=0,mode='nearest'); z=np.arange(888,1041,6.); c=[]
    for d in(-5,-2,2,5): Q=R([canal(t) for t in z])*[sg,1,1]; Q[:,0]+=d*np.clip((1040-z)/40,0,1); c.append(nd.gaussian_filter1d(Q,3,axis=0,mode='nearest'))
    OUT.append(dict(en='Spinal cord',zh='脊髓',root='',r=4.5,lines=[np.round(P,1).tolist()])); OUT.append(dict(en='Cauda equina',zh='馬尾',root='L2–S5',r=1.5,lines=[np.round(x,1).tolist() for x in c]))
# ---- 臂神經叢 ----
SA,SM='^@ scalenus anterior','^@ scalenus medius'
U,M,Lw=[mid(SA,SM,z) for z in(1386,1372,1358)]; AX='^@ axillary artery'; SC='^@ subclavian artery'; sc=lambda l,d:cen(SC,l,d,0); ax=lambda l,d:cen(AX,l,d,0)
dU,dM,dL=sc(76,(0,8,8)),sc(76,(0,9,3)),sc(76,(0,6,-4)); lc,pc,mc=ax(112,(0,-4,5)),ax(112,(0,6,1)),ax(112,(0,0,-6))
nerve('brachial plexus','臂神經叢','C5–T1',1.9,*[root(z,t,dz=2) for z,t in((1411,U),(1399,U),(1387,M),(1371,Lw),(1351,Lw))],line(U,dU),line(M,dM),line(Lw,dL),line(dU,lc),line(dM,lc),line(dL,mc),line(dU,pc),line(dM,pc),line(dL,pc))
SS='^@ suprascapular artery'; sp='^@ supraspinatus'; isp='^@ infraspinatus'
s1=cen(SS,95,(0,0,-3),0); far=ext(SS,1,1)
sup=[mid(sp,'^@ scapula$',z,near=(110,-55)) for z in(1322,)]
nerve('suprascapular nerve','肩胛上神經','C5–C6',1.5,line(U,cen(SS,70,(0,2,-2),0),s1,cen(SS,118,(0,0,-2),0),cen(SS,132,(0,0,0),0),far+[0,0,0],pierce=(isp,)))
PC='^@ posterior circumflex humeral artery'
nerve('axillary nerve','腋神經','C5–C6',1.9,line(pc,cen(AX,140,(0,6,-1),0),cen(PC,150,(0,1,-3),0),cen(PC,170,(0,2,-3),0),cen(PC,188,(0,0,-2),0)))
BA='^@ brachial artery'; b=lambda z,d:cen(BA,z,d)
nerve('musculocutaneous nerve','肌皮神經','C5–C7',1.6,line(lc,cen(AX,140,(3,-4,3),0),cen('^@ coracobrachialis',1240),mid('biceps brachii$|^@ zz','^@ brachialis',1200) if 0 else mid('head of @ biceps brachii','^@ brachialis',1195),mid('head of @ biceps brachii','^@ brachialis',1140),mid('head of @ biceps brachii','^@ brachialis',1085),mid('^@ brachioradialis','head of @ biceps brachii',1055),sub(1010,30,5,cen('^@ radius$',1010)),sub(930,45,5,cen('^@ radius$',930)),pierce=('^@ coracobrachialis',)))
FDS,FDP='flexor digitorum superficialis','^@ flexor digitorum profundus'; FDS='^@ flexor digitorum superficialis$'
wr=cen('^Flexor retinaculum of @ wrist',793)
ct=mid(FDP,'^Flexor retinaculum of @ wrist',793)
nerve('median nerve','正中神經','C5–T1',2.2,line(lc,cen(AX,140,(2,-5,2),0),b(1240,(3,-4,0)),b(1180,(2,-5,0)),b(1130,(-1,-5,0)),b(1080,(-5,-1,0)),b(1040,(-5,-1,0)),mid('^Humeral head of @ pronator','^Ulnar head of @ pronator',1008),mid(FDS,FDP,960),mid(FDS,FDP,900),mid(FDS,'^@ flexor pollicis longus',840),mid('^@ palmaris longus','^@ flexor carpi radialis',815),ct,cen('^@ second common palmar digital artery',755,(0,2,0))),line(mc,cen(AX,140,(0,-2,-5),0),b(1240,(3,-4,0))),line(ct+[0,0,-6],cen('^@ first common palmar digital artery',757,(0,2,0))),line(ct+[0,0,-6],cen('^@ third common palmar digital artery',758,(0,2,0))))
AI='^@ anterior interosseous artery'
nerve('anterior interosseous nerve','前骨間神經','C7–T1',1.2,line(mid('^Humeral head of @ pronator','^Ulnar head of @ pronator',1008)+[0,0,-6],cen(AI,975,(2,-1,0)),cen(AI,930,(2,-1,0)),cen(AI,880,(2,-1,0)),cen(AI,856,(1,-1,0))))
ue=ext('^@ humerus$',0,-1); hu=V(ST[S_('^@ humerus$')[0]]).astype(float)*[sg,1,1]; dist=hu[hu[:,2]<1070]; ep=dist[np.argmin(dist[:,0])]; print('內上髁',ep)
UL='^@ ulnar artery'; pr=cen('^@ posterior ulnar recurrent artery',1036); pis=V(ST[S_('^@ pisiform')[0]]).astype(float).mean(0)*[sg,1,1]
SU='^@ superior ulnar collateral artery'
nerve('ulnar nerve','尺神經','C8–T1',2,line(mc,cen(AX,140,(-2,2,-5),0),b(1240,(-5,2,0)),b(1180,(-5,3,0)),cen(SU,1115,(0,2,0)),cen(SU,1075,(0,2,0)),R([ep[0]+4,ep[1]+11,ep[2]]),mid('^Humeral head of @ flexor carpi ulnaris','^Ulnar head of @ flexor carpi ulnaris',1015),mid('^Humeral head of @ flexor carpi ulnaris',FDP,960),mid('^Humeral head of @ flexor carpi ulnaris',FDP,900),cen(UL,860,(-4,1,0)),cen(UL,820,(-4,1,0)),pis+[7,-3,2],pis+[9,-3,-14],cen('^@ third common palmar digital artery',745,(-6,2,0)) if 0 else pis+[8,-6,-30],cen('^@ fourth common palmar digital artery',735,(0,2,0)),cen('^@ fourth common palmar digital artery',700,(0,2,0))))
DB='^@ deep brachial artery'; RC='^Radial collateral branch of @ deep'; RR='^@ radial recurrent artery'
lat,med='^Lateral head of @ triceps','^Medial head of @ triceps'
split=cen(RR,1040,(0,-2,0)) if 1 else 0
nerve('radial nerve','橈神經','C5–T1',2.2,line(pc,cen(AX,140,(0,7,0),0),b(1240,(-1,7,0)),b(1200,(0,8,0)),cen(DB,1170,(1,2,0)),mid(lat,med,1145),cen(RC,1112,(1,-2,0)),mid('^@ brachialis','^@ brachioradialis',1085),mid('^@ brachialis','^@ brachioradialis',1055)))
rs=mid('^@ brachialis','^@ brachioradialis',1055); RA='^@ radial artery'
w=cen('^@ radius$',812)
nerve('superficial branch of radial nerve','橈神經淺支','C6–C8',1.3,line(rs,mid('^@ brachioradialis','^@ supinator',1010),cen(RA,960,(5,0,0)),cen(RA,900,(5,0,0)),cen(RA,870,(6,2,0)),sub(835,120,4,cen('^@ radius$',835)),sub(800,140,4,w),sub(785,140,4,w)))
APL='^@ abductor pollicis longus'; ED='^@ extensor digitorum$'
nerve('deep branch of radial nerve','橈神經深支／後骨間神經','C7–C8',1.4,line(rs,mid('^@ brachioradialis','^@ supinator',1030,near=(228,-75)),cen('^@ supinator',995,(4,0,0)),mid('^@ supinator',ED,955),mid(ED,APL,925),mid(ED,'^@ extensor pollicis longus',880),mid(ED,'^@ radius$',820),pierce=('^@ supinator',)))
# ---- 頸 ----
SCM='^@ sternocleidomastoid'; LS='^@ levator scapulae'; TD='^Descending part of @ trapezius'; TA='^Ascending part of @ trapezius'; TT='^Transverse part of @ trapezius'
nerve('accessory nerve','副神經','CN XI、C3–C4',1.3,line(canal(1412)+[7,2,0],canal(1445)+[8,2,0],canal(1478)+[9,2,0],R([17,-68,1500.]),cen('^@ internal carotid artery',1480,(9,6,0)),mid(SCM,'^@ longissimus capitis|^@ splenius capitis',1452),mid(SCM,LS,1428),mid(LS,TD,1392),mid('^@ supraspinatus',TT,1335,near=(75,-30)),mid('^@ rhomboid major',TA,1270,near=(62,0)),mid('^@ rhomboid major',TA,1215,near=(45,0)),pierce=(SCM,)))
OI='^@ obliquus capitis inferior'; SSC='^@ semispinalis capitis'
nerve('greater occipital nerve','枕大神經','C2',1.3,line(canal(1450)+[10,3,0],mid(OI,SSC,1442,near=(26,-45)),mid(OI,SSC,1458,near=(20,-40)),cen(SSC,1476,(0,0,0))+[2,6,0],sub(1500,168,5,R([0,-50,0])),sub(1535,165,5,R([0,-50,0])),pierce=(SSC,TD)))
DS='^@ dorsal scapular artery'
nerve('dorsal scapular nerve','肩胛背神經','C5',1.2,line(root(1411,U,2)[len(root(1411,U,2))//2]*[sg,1,1],mid(SM,LS,1385),cen(DS,1335,(0,1,0)),cen(DS,1290,(-2,0,0)),cen(DS,1240,(-2,0,0)),cen(DS,1200,(-2,0,0)),pierce=(SM,)))
SR='^@ serratus anterior'
nerve('long thoracic nerve','長胸神經','C5–C7',1.2,line(U,M,cen(SM,1352,(2,6,0)),mid(SR,'^@ subscapularis',1290,near=(110,-85)),*[sub(z,75,0,R([0,-90,0]))*[0,0,0]+ (lambda P:P[np.argmax(P[:,0])]+[2.5,0,0])(sl(SR,z)) for z in(1240,1190,1140,1100)],pierce=(SM,)))
# ---- 腰薦 ----
PS='^@ psoas major'; IL='^@ iliacus'; PI='^@ piriformis'; GX='^@ gluteus maximus'; GM='^@ gluteus medius'; GN='^@ gluteus minimus'
f0=cen(PS,930,(3,8,0)); lf0=cen(PS,965,(8,8,0)); gr=mid(PS,IL,880,near=(cen(PS,880)[0]+14,cen(PS,880)[1]-8)); p915=sl(PS,915); ob0=R([p915[:,0].min()+1,p915[:,1].max()-6,915.])
pp=sl(PI,48,0); sp0=pp[np.argmin(pp[:,1])]+[0,-4,0]
nerve('lumbosacral plexus','腰薦神經叢','L2–S3',2,root(1006,f0,pierce=(PS,)),root(980,f0,pierce=(PS,)),root(952,f0,pierce=(PS,)),line(f0,ob0,pierce=(PS,)),line(canal(958)+[7,0,0],R([30,-62,935.]) if 0 else canal(952)+[24,-8,-8],sp0,pierce=(PS,)),root(921,sp0,pierce=(PS,)),*[line(canal(z)+[5,0,0],sp0) for z in(893,872,855)],root(1006,lf0,pierce=(PS,)),root(980,lf0,pierce=(PS,)))
FA='^@ femoral artery'; EI='^@ external iliac artery'
nerve('femoral nerve','股神經','L2–L4',2.4,line(f0,gr,cen(EI,825,(14,3,0)),cen(FA,795,(12,1,0)),cen(FA,765,(10,1,0)),pierce=(PS,)))
SV='^@ great saphenous vein'; sv=lambda z,d=(2,2,0):cen(SV,z,d); SAR='^@ sartorius'
nerve('saphenous nerve','隱神經','L3–L4',1.3,line(cen(FA,765,(10,1,0)),cen(FA,700,(5,-2,0)),cen(FA,620,(4,-3,0)),cen(FA,540,(1,-5,0)),mid(SAR,'^@ gracilis',430),mid(SAR,'^@ gracilis',385),*[sv(z) for z in(320,250,180,110,50,5)]))
OV='^@ obturator vein'; P=np.concatenate([V(ST[i]) for i in S_(OV)]).astype(float)*[sg,1,1]; oc=P[np.argmin(P[:,1])]; OE='^@ obturator externus'
AL,AB,AM='^@ adductor longus','^@ adductor brevis','^@ adductor magnus'
nerve('obturator nerve','閉孔神經','L2–L4',1.6,line(ob0,cen(OV,850,(1,-1,3)),oc+[0,0,3],mid(AL,AB,745),mid(AL,AB,690),mid('^@ gracilis',AL,640),pierce=(OE,)),line(oc+[0,0,3],mid(AB,AM,745),mid(AB,AM,690),pierce=(OE,)))
hb=V(ST[S_('^@ hip bone')[0]]).astype(float)*[sg,1,1]; t=hb[(hb[:,0]>85)&(hb[:,2]>860)]; asis=t[np.argmin(t[:,1])]; print('ASIS',asis)
il=sl(IL,920); thigh=lambda z:cen('^@ femur$',z)
nerve('lateral cutaneous nerve of thigh','股外側皮神經','L2–L3',1.3,line(lf0,(lambda P:P[np.argmin(P[:,1]+.2*abs(P[:,0]-95))]+[0,-3,0])(il),asis+[-10,-3,-10],sub(asis[2]-45,35,7,thigh(800)),sub(780,42,6,thigh(780)),sub(700,60,6,thigh(700)),sub(600,70,6,thigh(600)),sub(480,75,6,thigh(480)),pierce=(PS,)))
QF='^@ quadratus femoris'; LB,SB='^Long head of @ biceps femoris','^Short head of @ biceps femoris'; SMm='^@ semimembranosus'
pq=sl(PI,78,0); ex=pq[np.argmin(pq[:,2])]+[0,2,-5]
gv=ext('^@ superior gluteal vein',0,1)
nerve('superior gluteal nerve','上臀神經','L4–S1',1.5,line(sp0,sl(PI,68,0)[np.argmax(sl(PI,68,0)[:,2])]+[0,-2,5],mid(GM,GN,880,near=(100,-60)),mid(GM,GN,872,near=(128,-85)),mid('^@ tensor fasciae latae',GN,868)))
nerve('inferior gluteal nerve','下臀神經','L5–S2',1.6,line(sp0,ex+[-9,0,0],mid(GX,'^@ gemellus superior',806,near=(62,-20)),cen(GX,775,(-10,-8,0)),cen(GX,745,(-6,-6,0)),pierce=(GX,)))
bif=cen('^@ popliteal vein',478,(3,9,0))
nerve('sciatic nerve','坐骨神經','L4–S3',4.2,line(sp0,ex,mid(GX,QF,770,near=(84,-42)),mid(LB,AM,700),mid(LB,AM,630),mid(LB,SMm,560),bif,sm=20))
PV='^@ popliteal vein'; PT='^@ posterior tibial artery'; pt=lambda z,d=(4,1,0):cen(PT,z,d); LG,MG='^Lateral head of @ gastrocnemius','^Medial head of @ gastrocnemius'
heel=pt(-22,(1,3,0))
nerve('tibial nerve','脛神經','L4–S3',2.9,line(bif,cen(PV,430,(2,7,0)),cen(PV,390,(2,7,0)),cen(PV,345,(1,6,0)),mid('^@ soleus','^@ tibialis posterior',292,near=cen(PT,285)),pt(250),pt(190),pt(130),pt(70,(3,3,0)),pt(25,(2,4,0)),heel))
nerve('medial plantar nerve','足底內側神經','L4–L5',1.6,line(heel,cen('^@ medial plantar artery',-100,(0,0,1),1) ,cen('^@ medial plantar artery',-120,(0,0,1),1),cen('^@ superficial medial plantar artery',-150,(2,0,0),1),cen('^@ superficial medial plantar artery',-172,(3,0,0),1)))
nerve('lateral plantar nerve','足底外側神經','S1–S2',1.6,line(heel,cen('^@ lateral plantar artery',85,(0,0,-1),0),cen('^@ lateral plantar artery',105,(1,2,0),0),cen('^@ plantar arch',112,(2,0,0),0) if 0 else R([122,-125,-55.]),R([133,-150,-57.])))
fb='^@ fibula$'; fc=lambda z:(lambda P:(P.mean(0),np.hypot(*(P-P.mean(0))[:,:2].T).max()))(sl(fb,z)); c1,r1=fc(345); c2,r2=fc(333); c3,r3=fc(322)
nk=c2+[r2+2.5,0,0]; nf=c3+[r3*.5,-r3-2.5,0]
nerve('common fibular nerve','腓總神經','L4–S2',2.2,line(bif,mid(SB,LG,418),mid(LB,LG,390),c1+[2,r1+4,14],c1+[r1*.6,r1*.8+2,0],nk,nf,pierce=('^@ fibularis longus',)))
AT='^@ anterior tibial artery'; EL='^@ extensor digitorum longus'; DP='^@ dorsalis pedis'
nerve('deep fibular nerve','腓深神經','L4–S1',1.6,line(nf,*[cen(AT,z,(3,-1,0)) for z in(290,240,180,120,60,15)],cen(DP,-105,(2,0,1),1),cen(DP,-135,(1,0,2),1),top(84,-165,7),top(84,-190,6),pierce=(EL,)))
lg=lambda z:cen('^@ tibia$',z)*.5+cen(fb,z)*.5
nerve('superficial fibular nerve','腓淺神經','L5–S1',1.5,line(nf,mid('^@ fibularis longus',EL,270),mid('^@ fibularis longus',EL,220),mid('^@ fibularis brevis',EL,165),sub(120,45,5,lg(120)),sub(60,30,5,lg(60)),top(98,-105,5),top(105,-140,5),top(112,-175,5),pierce=('^@ fibularis longus',)))
SS2='^@ small saphenous vein'; ss=lambda z:cen(SS2,z,(3,0,0)); P=ext(SS2,2,-1)
nerve('sural nerve','腓腸神經','S1–S2',1.4,line(cen(PV,405,(3,9,0)),mid(LG,MG,340),mid(LG,MG,280,near=(68,-10),k=.4),*[ss(z) for z in(220,170,120,70,30,0,-20)],R([112,-90,-42.]),R([134,-120,-50.])))
json.dump(OUT,open(f'nv_{side}.json','w'),ensure_ascii=False)
