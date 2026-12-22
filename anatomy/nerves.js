// 肌肉的神經支配與神經根。依一般解剖學教科書的常見寫法；各書的神經根範圍可能差一節。先比對到的優先。
const N = [
  // 頸、頭
  ['trapezius', '副神經（運動）、頸神經叢 C3–C4（本體感覺）', 'CN XI、C3–C4'], ['sternocleidomastoid', '副神經（運動）、頸神經叢（本體感覺）', 'CN XI、C2–C3'],
  ['platysma', '顏面神經頸支', 'CN VII'], ['anterior belly.*digastric', '下頜舌骨肌神經', 'CN V3'], ['digastric', '前腹：下頜舌骨肌神經；後腹：顏面神經', 'CN V3／CN VII'],
  ['stylohyoid', '顏面神經', 'CN VII'], ['mylohyoid', '下頜舌骨肌神經', 'CN V3'], ['geniohyoid|thyrohyoid', '第一頸神經（伴行舌下神經）', 'C1'],
  ['omohyoid|sternohyoid|sternothyroid', '頸襻', 'C1–C3'], ['cricothyroid', '喉上神經外支', 'CN X'],
  ['longus capitis', '頸神經前支', 'C1–C3'], ['longus colli|part of (left|right) longus|vertical intermediate|(superior|inferior) oblique part', '頸神經前支', 'C2–C6'],
  ['rectus capitis (anterior|lateralis)', '頸神經前支', 'C1–C2'], ['rectus capitis posterior|obliquus capitis', '枕下神經', 'C1'],
  ['scalenus anterior', '頸神經前支', 'C4–C6'], ['scalenus medius', '頸神經前支', 'C3–C8'], ['scalenus posterior', '頸神經前支', 'C6–C8'],
  ['levator scapulae', '頸神經、肩胛背神經', 'C3–C5'], ['rhomboid', '肩胛背神經', 'C4–C5'],
  ['splenius', '頸神經後支（外側支）', 'C2–C6'], ['semispinalis capitis', '頸神經後支（內側支）', 'C1–C6'], ['semispinalis cervicis', '頸神經後支（內側支）', 'C6–C8'],
  ['longissimus capitis|longissimus cervicis|iliocostalis cervicis', '頸、上胸神經後支（外側支）', '依節段分布'],
  // 軀幹
  ['multifidus', '脊神經後支（內側支）', '依節段分布'], ['erector spinae|longissimus|iliocostalis', '脊神經後支（外側支）', '依節段分布'],
  ['rotator|semispinalis|spinalis|interspinal', '脊神經後支（內側支）', '依節段分布'], ['anterior cervical intertransversarii|lateral lumbar intertransversarius', '脊神經前支', '依節段分布'], ['intertransversari', '脊神經後支', '依節段分布'],
  ['quadratus lumborum', '肋下神經、腰神經前支', 'T12–L4'], ['internal oblique', '下胸神經、髂腹下神經、髂腹股溝神經', 'T6–T12、L1'],
  ['external oblique', '下位肋間神經、肋下神經', 'T7–T12'], ['rectus abdominis', '下位肋間神經、肋下神經', 'T7–T12'], ['diaphragm', '膈神經', 'C3–C5'],
  ['serratus posterior superior', '肋間神經', 'T2–T5'], ['serratus posterior inferior', '下位肋間神經、肋下神經', 'T9–T12'], ['serratus anterior', '長胸神經', 'C5–C7'],
  ['intercostal|transversus thoracis', '肋間神經', '依節段分布'], ['levatores costarum', '脊神經後支', 'C8–T11'],
  ['latissimus dorsi', '胸背神經', 'C6–C8'], ['clavicular part.*pectoralis major', '外側胸神經', 'C5–C6'], ['pectoralis major', '內側、外側胸神經', 'C7–T1'], ['pectoralis minor', '內側胸神經', 'C8–T1'], ['subclavius', '鎖骨下肌神經', 'C5–C6'],
  // 肩、上臂
  ['deltoid|teres minor', '腋神經', 'C5–C6'], ['supraspinatus|infraspinatus', '肩胛上神經', 'C5–C6'], ['subscapularis', '肩胛下神經（上、下）', 'C5–C6'], ['teres major', '下肩胛下神經', 'C5–C6'],
  ['biceps brachii', '肌皮神經', 'C5–C6'], ['\\bbrachialis', '肌皮神經（外側小部分為橈神經）', 'C5–C6（C7）'], ['coracobrachialis', '肌皮神經', 'C5–C7'], ['triceps', '橈神經', 'C6–C8'], ['anconeus', '橈神經', 'C7–C8'],
  // 前臂、手
  ['brachioradialis', '橈神經', 'C5–C6'], ['extensor carpi radialis longus', '橈神經', 'C6–C7'], ['extensor carpi radialis brevis', '橈神經深支', 'C7–C8'], ['supinator', '橈神經深支', 'C6–C7'],
  ['forearm extensors|extensor (digitorum|digiti minimi|carpi ulnaris|indicis|pollicis)(?!.*(brevis|longus) of.*foot)|abductor pollicis longus', '後骨間神經（橈神經深支的延續）', 'C7–C8', /digitorum (longus|brevis)/],
  ['forearm flexors', '正中神經為主；尺側屈腕肌與屈指深肌尺側半為尺神經', 'C6–T1'], ['pronator teres|flexor carpi radialis', '正中神經', 'C6–C7'], ['palmaris longus', '正中神經', 'C7–C8'], ['flexor digitorum superficialis', '正中神經', 'C8–T1'],
  ['flexor carpi ulnaris', '尺神經', 'C7–T1'], ['flexor digitorum profundus', '橈側半：前骨間神經；尺側半：尺神經', 'C8–T1'], ['flexor pollicis longus|pronator quadratus', '前骨間神經（正中神經）', 'C8–T1'],
  ['abductor pollicis brevis|opponens pollicis|superficial head.*flexor pollicis brevis', '正中神經返支', 'C8–T1'], ['flexor pollicis brevis', '淺頭：正中神經返支；深頭：尺神經深支', 'C8–T1'], ['adductor pollicis|(digiti minimi).*hand|inteross.*hand', '尺神經深支', 'C8–T1'], ['lumbrical.*hand', '橈側兩條：正中神經；尺側兩條：尺神經', 'C8–T1'],
  // 髖、大腿
  ['iliopsoas', '腰神經前支、股神經', 'L1–L3'], ['psoas major', '腰神經前支', 'L1–L3'], ['iliacus', '股神經', 'L2–L3'],
  ['gluteus maximus', '下臀神經', 'L5–S2'], ['gluteus (medius|minimus)|tensor fasciae latae', '上臀神經', 'L5–S1（部分書寫 L4–S1）'], ['piriformis', '梨狀肌神經', 'S1–S2'],
  ['obturator internus|gemellus superior', '閉孔內肌神經', 'L5–S1'], ['gemellus inferior|quadratus femoris', '股方肌神經', 'L5–S1'], ['obturator externus', '閉孔神經', 'L3–L4'],
  ['sartorius', '股神經', 'L2–L3'], ['rectus femoris|vastus', '股神經', 'L2–L4'], ['pectineus', '股神經（可能有閉孔神經分支）', 'L2–L3'], ['adductor (longus|brevis)|adductor minimus', '閉孔神經', 'L2–L4'], ['adductor magnus', '內收肌部：閉孔神經；膕旁部：坐骨神經（脛側）', 'L2–L4；L4'], ['gracilis', '閉孔神經', 'L2–L3'],
  ['short head.*biceps femoris', '坐骨神經（腓總側）', 'L5–S2'], ['biceps femoris|semitendinosus|semimembranosus', '坐骨神經（脛側）', 'L5–S2'],
  ['iliococcygeus|pubococcygeus|puborectalis', '提肛肌神經、陰部神經', 'S3–S4'], ['coccygeus', '薦神經前支', 'S4–S5'],
  // 小腿、足
  ['gastrocnemius|soleus', '脛神經', 'S1–S2'], ['plantaris|popliteus', '脛神經', 'L4–S1'], ['tibialis posterior', '脛神經', 'L4–L5'], ['tibialis anterior', '腓深神經', 'L4–L5'], ['flexor digitorum longus|flexor hallucis longus', '脛神經', 'S2–S3'],
  ['extensor (digitorum|hallucis) longus|fibularis tertius', '腓深神經', 'L5–S1'], ['fibularis', '腓淺神經', 'L5–S2'], ['extensor (digitorum|hallucis) brevis', '腓深神經', 'L5–S1'],
  ['abductor hallucis|flexor digitorum brevis|flexor hallucis brevis|first lumbrical.*foot', '足底內側神經', 'S1–S3'], ['foot|flexor accessorius|adductor hallucis', '足底外側神經', 'S2–S3'],
].map(([re, nerve, root, not]) => ({ re: new RegExp(re, 'i'), nerve, root, not }));
export const nerveOf = en => N.find(x => x.re.test(en) && !x.not?.test(en)) ?? null;

// 沒有畫出路徑、由神經叢直接分出的肌支
export const DIRECT = { 'brachial plexus': /(內側|外側)胸神經|肩胛下神經|胸背神經|鎖骨下肌神經/, 'lumbosacral plexus': /梨狀肌神經|閉孔內肌神經|股方肌神經|腰神經前支/ };
// 神經支配文字裡提到哪幾條神經。names：[[中文名, 值], …]；名稱長的先比，避免「橈神經」吃掉「橈神經深支」
export function mentioned(text, names) {
  const out = new Set(); for (const [z, v] of [...names].sort((a, b) => b[0].length - a[0].length)) if (text.includes(z)) { text = text.replaceAll(z, '#'); out.add(v); } return out;
}
