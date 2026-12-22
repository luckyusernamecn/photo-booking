"""英文 FMA 名稱 → 臺灣常用中文。找不到時回傳 None，介面會直接顯示英文。"""
import re
T = {}
for line in """
abductor digiti minimi=外展小指肌;abductor hallucis=外展拇趾肌;abductor pollicis brevis=外展拇短肌;abductor pollicis longus=外展拇長肌
deltoid=三角肌;adductor brevis=內收短肌;adductor longus=內收長肌;adductor magnus=內收大肌;adductor minimus=內收小肌;anconeus=肘肌
brachialis=肱肌;brachioradialis=肱橈肌;rotator=迴旋肌;pectoralis major=胸大肌;pectoralis minor=胸小肌;coccygeus=尾骨肌;coracobrachialis=喙肱肌
diaphragm=橫膈;digastric=二腹肌;extensor carpi radialis brevis=橈側伸腕短肌;extensor carpi radialis longus=橈側伸腕長肌;extensor carpi ulnaris=尺側伸腕肌
extensor digiti minimi=伸小指肌;extensor digitorum=伸指肌;extensor digitorum longus=伸趾長肌;extensor hallucis brevis=伸拇趾短肌;extensor hallucis longus=伸拇趾長肌
extensor indicis=伸食指肌;extensor pollicis brevis=伸拇短肌;extensor pollicis longus=伸拇長肌;external intercostal muscle=外肋間肌;internal intercostal muscle=內肋間肌
innermost intercostal muscle=最內肋間肌;external oblique=腹外斜肌;fibularis brevis=腓骨短肌;fibularis longus=腓骨長肌;fibularis tertius=第三腓骨肌
lumbrical=蚓狀肌;plantar interosseous=蹠側骨間肌;flexor accessorius=足底方肌;flexor carpi radialis=橈側屈腕肌;flexor carpi ulnaris=尺側屈腕肌
flexor digiti minimi brevis=屈小指短肌;flexor digitorum brevis=屈趾短肌;flexor digitorum longus=屈趾長肌;flexor digitorum profundus=屈指深肌;flexor digitorum superficialis=屈指淺肌
flexor hallucis longus=屈拇趾長肌;flexor hallucis brevis=屈拇趾短肌;flexor pollicis brevis=屈拇短肌;flexor pollicis longus=屈拇長肌;gemellus inferior=下孖肌;gemellus superior=上孖肌
geniohyoid=頦舌骨肌;gluteus maximus=臀大肌;gluteus medius=臀中肌;gluteus minimus=臀小肌;gracilis=股薄肌;pronator teres=旋前圓肌;pronator quadratus=旋前方肌
iliacus=髂肌;iliococcygeus=髂尾肌;iliocostalis cervicis=頸髂肋肌;iliocostalis lumborum=腰髂肋肌;iliocostalis thoracis=胸髂肋肌;infraspinatus muscle=棘下肌
interspinalis thoracis=胸棘間肌;gastrocnemius=腓腸肌;triceps brachii=肱三頭肌;biceps brachii=肱二頭肌;biceps femoris=股二頭肌;lateral lumbar intertransversarius=腰外側橫突間肌
medial lumbar intertransversarius=腰內側橫突間肌;levator scapulae=提肩胛肌;longissimus capitis=頭最長肌;longissimus cervicis=頸最長肌;longissimus thoracis=胸最長肌
longus capitis=頭長肌;longus colli=頸長肌;mylohyoid=下頜舌骨肌;adductor hallucis=內收拇趾肌;adductor pollicis=內收拇肌;obliquus capitis inferior=頭下斜肌;obliquus capitis superior=頭上斜肌
obturator externus=閉孔外肌;obturator internus=閉孔內肌;omohyoid=肩胛舌骨肌;opponens digiti minimi=小指對掌肌;opponens pollicis=拇指對掌肌;palmaris longus=掌長肌;pectineus=恥骨肌
piriformis=梨狀肌;plantaris=蹠肌;platysma=頸闊肌;popliteus=膕肌;psoas major=腰大肌;pubococcygeus=恥尾肌;puborectalis=恥骨直腸肌;quadratus femoris=股方肌
rectus capitis anterior=頭前直肌;rectus capitis lateralis=頭外側直肌;rectus capitis posterior major=頭後大直肌;rectus capitis posterior minor=頭後小直肌;rectus femoris=股直肌
rhomboid major=大菱形肌;rhomboid minor=小菱形肌;sartorius=縫匠肌;scalenus anterior=前斜角肌;scalenus medius=中斜角肌;scalenus posterior=後斜角肌
semimembranosus=半膜肌;semitendinosus=半腱肌;semispinalis capitis=頭半棘肌;semispinalis cervicis=頸半棘肌;semispinalis thoracis=胸半棘肌;serratus anterior=前鋸肌
serratus posterior inferior=下後鋸肌;serratus posterior superior=上後鋸肌;soleus=比目魚肌;spinalis=棘肌;spinalis thoracis=胸棘肌;splenius capitis=頭夾肌;splenius cervicis=頸夾肌
sternocleidomastoid=胸鎖乳突肌;sternohyoid=胸骨舌骨肌;sternothyroid=胸骨甲狀肌;stylohyoid=莖突舌骨肌;subclavius=鎖骨下肌;subscapularis=肩胛下肌;supinator=旋後肌
supraspinatus=棘上肌;tensor fasciae latae=闊筋膜張肌;teres major=大圓肌;teres minor=小圓肌;thyrohyoid=甲狀舌骨肌;tibialis anterior=脛前肌;tibialis posterior=脛後肌
trapezius=斜方肌;transversus thoracis=胸橫肌;vastus intermedius=股中間肌;vastus lateralis=股外側肌;vastus medialis=股內側肌;latissimus dorsi=闊背肌
set of dorsal interossei of hand=手背側骨間肌;set of palmar interossei of hand=掌側骨間肌;set of lumbricals of hand=手蚓狀肌;set of levatores costarum breves=提肋短肌;set of levatores costarum longi=提肋長肌
set of interspinales cervicis=頸棘間肌;set of interspinales lumborum=腰棘間肌;set of anterior cervical intertransversarii=頸前橫突間肌;set of posterior cervical intertransversarii=頸後橫突間肌
superficial postvertebral muscle=淺層背肌（未具名）;muscle of vertebral column=脊柱肌（未具名）;deep postvertebral muscle=深層背肌（未具名）
atlas=寰椎 C1;axis=樞椎 C2;calcaneus=跟骨;capitate=頭狀骨;clavicle=鎖骨;cuboid bone=骰骨;femur=股骨;fibula=腓骨;hamate=鉤狀骨;hip bone=髖骨;humerus=肱骨;hyoid bone=舌骨
intermediate cuneiform bone=中間楔狀骨;lateral cuneiform bone=外側楔狀骨;medial cuneiform bone=內側楔狀骨;lunate=月狀骨;mandible=下頜骨;manubrium=胸骨柄;body of sternum=胸骨體;xiphoid process=劍突
maxilla=上頜骨;navicular bone of foot=足舟狀骨;occipital bone=枕骨;temporal bone=顳骨;parietal bone=頂骨;frontal bone=額骨;patella=髕骨;pisiform=豆狀骨;radius=橈骨;ulna=尺骨;sacrum=薦骨
scaphoid=舟狀骨;scapula=肩胛骨;sesamoid bone of foot=足種子骨;talus=距骨;tibia=脛骨;trapezium=大多角骨;trapezoid=小多角骨;triquetral=三角骨;coccyx=尾骨
calcaneal tendon=跟腱（阿基里斯腱）;iliotibial tract=髂脛束;interosseous membrane of forearm=前臂骨間膜;interosseous membrane of leg=小腿骨間膜;flexor retinaculum of wrist=屈肌支持帶（腕橫韌帶）
long plantar ligament=足底長韌帶;linea alba=白線;thyroid cartilage=甲狀軟骨;cricoid cartilage=環狀軟骨;intervertebral disk=椎間盤
kidney=腎臟;trachea=氣管;esophagus=食道;stomach=胃;spleen=脾臟;ascending colon=升結腸;descending colon=降結腸;transverse colon=橫結腸;rectum=直腸;urinary bladder=膀胱;ureter=輸尿管;duodenum=十二指腸
wall of ventricle=心室壁;wall of atrium=心房壁;pancreas=胰臟;gallbladder=膽囊;prostate=攝護腺
abdominal aorta=腹主動脈;ascending aorta=升主動脈;arch of aorta=主動脈弓;descending aorta=降主動脈;descending thoracic aorta=胸主動脈;axillary artery=腋動脈;axillary vein=腋靜脈;brachial artery=肱動脈;medial brachial vein=肱內側靜脈
brachiocephalic artery=頭臂動脈;brachiocephalic vein=頭臂靜脈;common carotid artery=總頸動脈;internal carotid artery=內頸動脈;external carotid artery=外頸動脈;internal jugular vein=內頸靜脈;external jugular vein=外頸靜脈
vertebral artery=椎動脈;vertebral vein=椎靜脈;subclavian artery=鎖骨下動脈;subclavian vein=鎖骨下靜脈;suprascapular artery=肩胛上動脈;suprascapular vein=肩胛上靜脈;circumflex scapular artery=旋肩胛動脈;circumflex scapular vein=旋肩胛靜脈
anterior circumflex humeral artery=旋肱前動脈;posterior circumflex humeral artery=旋肱後動脈;anterior circumflex humeral vein=旋肱前靜脈;posterior circumflex humeral vein=旋肱後靜脈;deep brachial artery=肱深動脈
radial artery=橈動脈;radial vein=橈靜脈;ulnar artery=尺動脈;ulnar vein=尺靜脈;cephalic vein=頭靜脈;basilic vein=貴要靜脈;median cubital vein=肘正中靜脈;common interosseous artery=總骨間動脈;anterior interosseous artery=前骨間動脈
common iliac artery=總髂動脈;common iliac vein=總髂靜脈;external iliac artery=外髂動脈;external iliac vein=外髂靜脈;internal iliac artery=內髂動脈;internal iliac vein=內髂靜脈;superior gluteal artery=臀上動脈;inferior gluteal artery=臀下動脈
superior gluteal vein=臀上靜脈;inferior gluteal vein=臀下靜脈;femoral artery=股動脈;femoral vein=股靜脈;deep femoral artery=股深動脈;deep femoral vein=股深靜脈;lateral circumflex femoral artery=旋股外動脈;lateral circumflex femoral vein=旋股外靜脈
medial circumflex femoral artery=旋股內動脈;medial circumflex femoral vein=旋股內靜脈;popliteal artery=膕動脈;popliteal vein=膕靜脈;great saphenous vein=大隱靜脈;small saphenous vein=小隱靜脈;anterior tibial artery=脛前動脈;anterior tibial vein=脛前靜脈
posterior tibial artery=脛後動脈;posterior tibial vein=脛後靜脈;fibular artery=腓動脈;fibular vein=腓靜脈;dorsalis pedis artery=足背動脈;medial plantar artery=足底內側動脈;lateral plantar artery=足底外側動脈;plantar arch=足底動脈弓
inferior vena cava=下腔靜脈;superior vena cava=上腔靜脈;lumbar artery=腰動脈;lumbar vein=腰靜脈;ascending lumbar vein=腰升靜脈;deep cervical artery=頸深動脈;transverse cervical artery=頸橫動脈;superficial cervical artery=頸淺動脈
dorsal scapular artery=肩胛背動脈;thyrocervical trunk=甲狀頸幹;genicular vein=膝靜脈;subcostal artery=肋下動脈;testicular artery=睪丸動脈;testicular vein=睪丸靜脈;thoracodorsal artery=胸背動脈;skin=皮膚;rotator muscle=迴旋肌;ileum=迴腸;jejunum=空腸;oblique part of cricothyroid=環甲肌（斜部）;straight part of cricothyroid=環甲肌（直部）;ethmoid=篩骨;inferior nasal concha=下鼻甲;lacrimal bone=淚骨;nasal bone=鼻骨;palatine bone=顎骨;sphenoid bone=蝶骨;vomer=犁骨;zygomatic bone=顴骨
""".strip().split('\n'):
    for kv in line.split(';'):
        k, v = kv.split('='); T[k] = v
ORD = {w: i + 1 for i, w in enumerate('first second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth'.split())}
DIG = {'thumb': '拇指', 'index finger': '食指', 'middle finger': '中指', 'ring finger': '無名指', 'little finger': '小指',
       'big toe': '拇趾', 'second toe': '第 2 趾', 'third toe': '第 3 趾', 'fourth toe': '第 4 趾', 'little toe': '小趾'}
PART = {'acromial part': '肩峰部', 'clavicular part': '鎖骨部', 'spinal part': '肩胛棘部', 'abdominal part': '腹部', 'sternocostal part': '胸肋部',
        'transverse part': '中部', 'proximal part': '近段', 'middle part': '中段', 'distal part': '遠段', 'ascending part': '下部', 'descending part': '上部', 'long head': '長頭', 'short head': '短頭', 'lateral head': '外側頭',
        'medial head': '內側頭', 'humeral head': '肱骨頭', 'ulnar head': '尺骨頭', 'oblique head': '斜頭', 'transverse head': '橫頭', 'superficial head': '淺頭',
        'inferior oblique part': '下斜部', 'superior oblique part': '上斜部', 'vertical intermediate part': '垂直部'}
REG = {'cervical': 'C', 'thoracic': 'T', 'lumbar': 'L'}

def zh(name):
    n = name.lower().strip(); side = ''
    if m := re.search(r'\b(left|right) ', n):
        side = {'left': '左', 'right': '右'}[m[1]]; n = n.replace(m[0], '', 1)
    n = re.sub(r'\b(left|right) ', '', n)
    r = core(n)
    return r and (side + ' ' + r if side else r)

def core(n):
    if n in T: return T[n]
    o = '|'.join(ORD)
    if m := re.fullmatch(rf'({o}) (cervical|thoracic|lumbar) vertebra', n): return f'{REG[m[2]]}{ORD[m[1]]} 椎骨'
    if m := re.fullmatch(rf'intervertebral disk of ({o}) (cervical|thoracic|lumbar) vertebra', n): return f'{REG[m[2]]}{ORD[m[1]]} 下方椎間盤'
    if n == 'intervertebral disk of axis': return 'C2 下方椎間盤'
    if m := re.fullmatch(rf'({o}) (rib|costal cartilage|metacarpal bone|metatarsal bone)', n):
        return f'第 {ORD[m[1]]} ' + {'rib': '肋骨', 'costal cartilage': '肋軟骨', 'metacarpal bone': '掌骨', 'metatarsal bone': '蹠骨'}[m[2]]
    if m := re.fullmatch(r'(proximal|middle|distal) phalanx of (.+)', n): return DIG[m[2]] + {'proximal': '近端', 'middle': '中間', 'distal': '遠端'}[m[1]] + ('趾骨' if 'toe' in m[2] else '指骨')
    if m := re.fullmatch(r'(.+? (?:part|head)) of (.+)', n):
        b = core(m[2])
        if b and m[1] in PART: return f'{b}（{PART[m[1]]}）'
    if m := re.fullmatch(rf'({o}) (.+)', n):
        b = core(m[2]); return b and f'第 {ORD[m[1]]} {b}'
    if m := re.fullmatch(r'(.+) of (foot|hand)', n):
        b = core(m[1]); return b and {'foot': '足', 'hand': '手'}[m[2]] + b
    if m := re.fullmatch(r'(cervical|thoracic|lumbar) rotator', n): return {'cervical': '頸', 'thoracic': '胸', 'lumbar': '腰'}[m[1]] + '迴旋肌'
    if n.startswith('hepatovenous segment'): return '肝臟（' + n.split()[-1].upper() + ' 段）'
    return None
