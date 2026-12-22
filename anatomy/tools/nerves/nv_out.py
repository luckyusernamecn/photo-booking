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
'dorsal scapular nerve':'穿過中斜角肌，沿提肩胛肌與菱形肌深面、肩胛骨內緣下行','long thoracic nerve':'在臂神經叢後方下行，沿前鋸肌表面',
'lumbosacral plexus':'腰叢在腰大肌內，薦叢在梨狀肌前方','femoral nerve':'在腰大肌與髂肌之間下行，從腹股溝韌帶下、股動脈外側進入大腿',
'saphenous nerve':'沿縫匠肌深面的內收肌管下行，在膝內側縫匠肌與股薄肌之間穿出，沿大隱靜脈到內踝','obturator nerve':'沿骨盆側壁穿過閉孔，前支在內收長肌與內收短肌之間，後支在內收短肌與內收大肌之間',
'lateral cutaneous nerve of thigh':'越過髂肌，從髂前上棘內側穿出，到大腿外側皮下','superior gluteal nerve':'從梨狀肌上方出骨盆，走在臀中肌與臀小肌之間，到闊筋膜張肌',
'inferior gluteal nerve':'從梨狀肌下方出骨盆，進入臀大肌深面','sciatic nerve':'從梨狀肌下方出骨盆，在臀大肌深面、股方肌後方下行，再走在股二頭肌長頭與內收大肌之間，到膕窩上方分成脛神經與腓總神經',
'tibial nerve':'經膕窩中央，從比目魚肌深面下行，過內踝後方的踝隧道','medial plantar nerve':'經外展拇趾肌深面到足底內側','lateral plantar nerve':'斜向外側，走在屈趾短肌與足底方形肌之間',
'common fibular nerve':'沿股二頭肌內緣下行，繞過腓骨頸外側（這裡很淺，容易受壓）','deep fibular nerve':'沿脛前動脈，在脛前肌深面、骨間膜前方下行，到第一、二趾之間',
'superficial fibular nerve':'在腓骨長短肌與伸趾長肌之間下行，小腿下段穿出到皮下、足背','sural nerve':'在腓腸肌兩頭之間下行，小腿下段沿小隱靜脈，經外踝後方到足外側'}
sk=[s for s in ST if s['system']=='skin'][0];T=cKDTree(V(sk));out=[]
for n in json.load(open('nv_Right.json'))+json.load(open('nv_Left.json')):
    P=np.concatenate([np.array(l) for l in n['lines']]);n['d']=round(float(np.median(T.query(P)[0])),1);n['course']=C[re.sub('^(Right|Left) ','',n['en'])]
    n['lines']=[[x for q in l for x in q] for l in n['lines']];out.append(n)
json.dump(out,open(D+'nerves.json','w'),ensure_ascii=False,separators=(',',':'));print(len(out),len({o['en'] for o in out}))
