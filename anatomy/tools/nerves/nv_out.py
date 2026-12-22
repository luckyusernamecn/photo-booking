import json,re,numpy as np
from nv_load import *
from scipy.spatial import cKDTree
C={ # 走向一句話
'Spinal cord':'在椎管內，約到 L1–L2 為止','Cauda equina':'脊髓以下的神經根，在腰椎與薦椎椎管內下行',
'brachial plexus':'從前斜角肌與中斜角肌之間穿出，經鎖骨後方到腋窩，圍繞腋動脈','suprascapular nerve':'經肩胛切跡到棘上肌深面，再繞過肩胛棘外側到棘下肌',
'axillary nerve':'穿過四邊孔（大圓肌、小圓肌、肱三頭肌長頭、肱骨之間），繞肱骨外科頸到三角肌深面','musculocutaneous nerve':'穿過喙肱肌，走在肱二頭肌與肱肌之間，過肘後成為前臂外側皮神經',
'median nerve':'沿肱動脈下行，過肘後穿過旋前圓肌兩頭之間，走在屈指淺肌與屈指深肌之間，經腕隧道到手掌','anterior interosseous nerve':'沿前臂骨間膜前面，在屈指深肌與屈拇長肌之間，到旋前方肌',
'ulnar nerve':'沿上臂內側下行，繞過內上髁後方，穿過尺側屈腕肌兩頭之間，再沿尺動脈到腕部','radial nerve':'繞過肱骨後方的橈神經溝，到肘前方的肱肌與肱橈肌之間分成淺支與深支',
'superficial branch of radial nerve':'在肱橈肌深面下行，到前臂遠端轉到背側皮下','deep branch of radial nerve':'穿過旋後肌，走在前臂伸肌淺層與深層之間',
'accessory nerve':'從胸鎖乳突肌深面穿出，越過提肩胛肌，到斜方肌深面','greater occipital nerve':'繞過頭下斜肌下緣，穿過頭半棘肌與斜方肌附著處，到後枕皮下',
'dorsal scapular nerve':'穿過中斜角肌，沿提肩胛肌與菱形肌深面、肩胛骨內緣下行','long thoracic nerve':'由 C5–C7 神經根直接發出，在臂神經叢後方下行，沿前鋸肌表面',
'lumbosacral plexus':'腰叢在腰大肌內，薦叢在梨狀肌前方','femoral nerve':'在腰大肌與髂肌之間下行，從腹股溝韌帶下、股動脈外側進入大腿',
'saphenous nerve':'沿縫匠肌深面的內收肌管下行，在膝內側縫匠肌與股薄肌之間穿出，沿大隱靜脈到內踝','obturator nerve':'沿骨盆側壁穿過閉孔，前支在內收長肌與內收短肌之間，後支在內收短肌與內收大肌之間',
'lateral cutaneous nerve of thigh':'越過髂肌，從髂前上棘內側穿出，到大腿外側皮下','superior gluteal nerve':'從梨狀肌上方出骨盆，走在臀中肌與臀小肌之間，到闊筋膜張肌',
'inferior gluteal nerve':'從梨狀肌下方出骨盆，進入臀大肌深面','sciatic nerve':'從梨狀肌下方出骨盆，在臀大肌深面、股方肌後方下行，再走在股二頭肌長頭與內收大肌之間，到膕窩上方分成脛神經與腓總神經',
'tibial nerve':'經膕窩中央，從比目魚肌深面下行，過內踝後方的踝隧道','medial plantar nerve':'經外展拇趾肌深面到足底內側','lateral plantar nerve':'斜向外側，走在屈趾短肌與足底方形肌之間',
'common fibular nerve':'沿股二頭肌內緣下行，繞過腓骨頸外側（這裡很淺，容易受壓）','deep fibular nerve':'沿脛前動脈，在脛前肌深面、骨間膜前方下行，到第一、二趾之間',
'superficial fibular nerve':'在腓骨長短肌與伸趾長肌之間下行，小腿下段穿出到皮下、足背','sural nerve':'在腓腸肌兩頭之間下行，小腿下段沿小隱靜脈，經外踝後方到足外側'}
# 從神經根到這條神經起點：叢的哪幾段；或接在哪一條神經上
B,Q='brachial plexus','lumbosacral plexus'
UP={'suprascapular nerve':(B,[0,1]),'axillary nerve':(B,[0,1,5,11]),'musculocutaneous nerve':(B,[0,1,2,5,6,8,9]),'median nerve':(B,list(range(11))),'ulnar nerve':(B,[3,4,7,10]),'radial nerve':(B,[0,1,2,3,4,5,6,7,11,12,13]),
'anterior interosseous nerve':'median nerve','superficial branch of radial nerve':'radial nerve','deep branch of radial nerve':'radial nerve','dorsal scapular nerve':(B,[0]),'long thoracic nerve':(B,[0,1,2]),
'femoral nerve':(Q,[0,1,2]),'saphenous nerve':'femoral nerve','obturator nerve':(Q,[0,1,2,3]),'lateral cutaneous nerve of thigh':(Q,[9,10]),'superior gluteal nerve':(Q,[4,5,6]),'inferior gluteal nerve':(Q,[5,6,7]),'sciatic nerve':(Q,[4,5,6,7,8]),
'tibial nerve':'sciatic nerve','common fibular nerve':'sciatic nerve','sural nerve':'tibial nerve','medial plantar nerve':'tibial nerve','lateral plantar nerve':'tibial nerve','deep fibular nerve':'common fibular nerve','superficial fibular nerve':'common fibular nerve'}
SENSE={'suprascapular nerve':'肩關節、肩鎖關節（沒有固定的皮膚感覺區）','axillary nerve':'三角肌下半部外側皮膚','musculocutaneous nerve':'前臂外側皮膚','median nerve':'拇指、食指、中指與無名指橈側半的掌面，以及指尖背面','ulnar nerve':'小指與無名指尺側半，手掌與手背的尺側',
'radial nerve':'上臂後側與外側下部、前臂後側','superficial branch of radial nerve':'手背橈側、拇指到中指近端的背面','deep branch of radial nerve':'腕關節背側（沒有皮膚感覺）','anterior interosseous nerve':'腕關節掌側（沒有皮膚感覺）','greater occipital nerve':'後枕到頭頂的頭皮','brachial plexus':'大部分上肢',
'lumbosacral plexus':'大部分下肢、臀部與會陰','femoral nerve':'大腿前側與內側；小腿內側由隱神經負責','saphenous nerve':'小腿內側到足內緣','obturator nerve':'大腿內側中下段','lateral cutaneous nerve of thigh':'大腿外側','sciatic nerve':'小腿外側與後側、足部（由分支負責）','tibial nerve':'足跟與足底（由分支負責）',
'common fibular nerve':'小腿外側上段','deep fibular nerve':'第一、二趾之間的背面','superficial fibular nerve':'小腿前外側下段與足背','sural nerve':'小腿後外側下段、足外緣','medial plantar nerve':'足底內側、內側三趾半','lateral plantar nerve':'足底外側、外側一趾半'}
sk=[s for s in ST if s['system']=='skin'][0];T=cKDTree(V(sk));out=[]
N={n['en']:n for n in json.load(open('nv_Right.json'))+json.load(open('nv_Left.json'))}
key=lambda e:re.sub('^(Right|Left) ','',e); pal=lambda l:[np.array(x) for x in l]
def upto(line,p): # 幹線走到分支起點為止
    j=int(np.argmin(((line-p)**2).sum(1))); q=line[:j+1]; gap=np.linalg.norm(line[j]-p); return (np.vstack([q,p]) if gap>1.5 else q),gap
def prox(en):
    u=UP.get(key(en)); side=en.split(' ')[0]
    if not u: return []
    if isinstance(u,tuple):
        L=pal(N[f'{side} {u[0]}']['lines']); L=[L[i] for i in u[1]]
        if len(u[1])==1: L=[upto(L[0],np.array(N[en]['lines'][0][0]))[0]]
        return L
    par=N[f'{side} {u}']; q,gap=upto(np.array(par['lines'][0]),np.array(N[en]['lines'][0][0])); assert gap<12,(en,gap); return prox(par['en'])+([q] if len(q)>1 else [])
FAR=['brachial plexus','lumbosacral plexus','sciatic nerve','tibial nerve','common fibular nerve','femoral nerve','radial nerve','median nerve'] # 剖面上重疊時，點到的是幹線：排在後面
order=sorted(N,key=lambda e:-FAR.index(key(e)) if key(e) in FAR else -99)
flat=lambda L:[[round(float(x),1) for q in l for x in q] for l in L]
for en in order:
    n=N[en];P=np.concatenate(pal(n['lines']));k=key(en);u=UP.get(k)
    p=prox(en); own=pal(n['lines']); 
    if p: # 首尾相接檢查
        ends=np.array([x[-1] for x in p]); 
        for i,l in enumerate(own):
            w=np.linalg.norm(ends-l[0],axis=1)
            if .5<w.min()<9: own[i]=np.vstack([ends[w.argmin()],l])
        g=min(np.linalg.norm(ends-own[0][0],axis=1)); assert g<.6,(en,g)
    out.append(dict(en=en,zh=n['zh'],root=n['root'],r=n['r'],d=round(float(np.median(T.query(P)[0])),1),course=C[k],**({'sense':SENSE[k]} if k in SENSE else {}),**({'up':u if isinstance(u,str) else u[0]} if u else {}),prox=flat(p),lines=flat(own)))
json.dump(out,open(D+'nerves.json','w'),ensure_ascii=False,separators=(',',':'));print(len(out),[key(o['en']) for o in out][-8:])
