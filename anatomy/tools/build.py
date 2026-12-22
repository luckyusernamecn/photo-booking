"""BodyParts3D 4.0 (CC BY 4.0) OBJ → data/manifest.json + body.bin。
用法: python build.py <含 isa/*.obj 與 isa_element_parts.txt 的資料夾> <輸出資料夾>"""
import sys, os, re, json, collections
from multiprocessing import Pool
import numpy as np, fast_simplification
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from names import zh
SRC, OUT = sys.argv[1:3]
VBAD = re.compile('pulmon|coronar|cardiac|cerebr|cerebell|hepat|portal|ophthal|basilar|ethmoid|renal|colic|ileal|jejun|gastr|splen|pancrea|mesenter|bronch|cavernous|orbital|menin')
ORGAN = re.compile(r'^(kidney|trachea|esophagus|stomach|spleen|ascending colon|descending colon|transverse colon|rectum|urinary bladder|ureter|duodenum|pancreas|gallbladder|prostate|wall of (ventricle|atrium)|hepatovenous segment.*|(proximal|middle|distal) part of (ileum|jejunum))$')
LIG = re.compile(r'^(calcaneal tendon|iliotibial tract|interosseous membrane.*|flexor retinaculum of wrist|long plantar ligament|linea alba)$')
MUS = re.compile(r'trapezius|interossei|lumbricals|interspinales|intertransversarii|levatores costarum')
HEAD = re.compile('eyeball|tongue|larynx|pharynx|palate|orbit|auditory|arytenoid|gloss|vocal|palpebr|perineal|sphincter|uvul|palat')

def read(f):
    v, t, name = [], [], ''
    for l in open(f'{SRC}/isa/{f}'):
        if l.startswith('v '): v.append(l.split()[1:4])
        elif l.startswith('f '):
            a = [int(x.split('/')[0]) - 1 for x in l.split()[1:]]
            t += [(a[0], a[i], a[i + 1]) for i in range(1, len(a) - 1)]
        elif l.startswith('# English name'): name = l.split(':', 1)[1].strip()
    P, inv = np.unique(np.array(v, float), axis=0, return_inverse=True)
    F = inv.ravel()[np.array(t)]
    return name, P, F[(F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2])]

def closed(F):
    e = np.sort(np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]), axis=1).astype(np.int64)
    return not (np.unique(e[:, 0] << 32 | e[:, 1], return_counts=True)[1] % 2).any()

def volume(P, F):
    q = P[F]; return np.einsum('ij,ij->i', q[:, 0], np.cross(q[:, 1], q[:, 2])).sum() / 6

def system(n, a, zmin):
    if n == 'skin': return 'skin'
    if {'segment of arterial tree organ', 'segment of venous tree organ'} & a:
        if zmin > 1500 or any(VBAD.search(x) for x in a): return None
        return 'artery' if 'segment of arterial tree organ' in a else 'vein'
    if ORGAN.match(n): return 'organ'
    if LIG.match(n): return 'ligament'
    if 'intervertebral disk' in n or 'costal cartilage' in n or n in ('thyroid cartilage', 'cricoid cartilage'): return 'cartilage'
    if 'bone organ' in a or n in ('body of sternum', 'xiphoid process', 'manubrium'): return 'bone'
    if a & {'muscle organ', 'head of muscle organ', 'zone of muscle organ'} or MUS.search(n) or any(MUS.search(x) for x in a):
        return None if zmin > 1480 or any(HEAD.search(x) for x in a | {n}) else 'muscle'
    return None

def work(arg):
    f, anc = arg
    name, P, F = read(f)
    if not name:  # 原始檔沒有名稱：用最具體的上位概念
        name = min((c for c in anc if re.search('muscle|inter|artery|vein', c)), key=lambda c: (anc[c], -len(c)), default='')
    n = re.sub(r'\b(left|right) ', '', name.lower())
    s = system(n, set(anc), P[:, 2].min())
    if not s or not name: return None
    x0, x1 = P[:, 0].min(), P[:, 0].max()
    if s == 'muscle' and n == name.lower() and (x1 < 3 or x0 > -3): name = ('Right ' if x1 < 3 else 'Left ') + name[0].lower() + name[1:]
    best = (P, F)
    target = {'skin': .3, 'bone': .35, 'ligament': .3, 'cartilage': .3, 'muscle': .2}.get(s, .12)
    if len(F) > 400 and not os.environ.get('FULL'):  # FULL=1：不簡化，供誤差比對
        for keep in (target, .3, .45, .6, .8):
            q, g = fast_simplification.simplify(P.astype(np.float32), F.astype(np.int32), 1 - keep, agg=6)
            if closed(g) and abs(volume(q, g) / volume(P, F) - 1) < .015: best = (q, g); break
    P, F = best
    return dict(id=f[:-4], en=name, zh=zh(name), system=s), P.astype('<f4'), F.astype('<u4'), closed(F)

if __name__ == '__main__':
    size, anc = collections.Counter(), collections.defaultdict(set)
    for l in list(open(SRC + '/isa_element_parts.txt'))[1:]:
        _, n, e = l.rstrip('\n').split('\t'); size[n] += 1; anc[e].add(n)
    fs = sorted(os.listdir(SRC + '/isa'))
    with Pool(4) as p: R = [r for r in p.map(work, [(f, {n: size[n] for n in anc[f[:-4]]}) for f in fs], chunksize=20) if r]
    os.makedirs(OUT, exist_ok=True); S, off = [], 0
    with open(OUT + '/body.bin', 'wb') as b:
        for m, P, F, c in R:
            if m['zh'] is None: del m['zh']
            if m['system'] == 'skin': m['shell'] = True
            m.update(vOffset=off, vCount=len(P), iOffset=off + P.nbytes, iCount=F.size)
            b.write(P.tobytes()); b.write(F.tobytes()); off += P.nbytes + F.nbytes; S.append(m)
    json.dump(dict(bin='body.bin', credit='BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International（經篩選、簡化並加上中文名稱）', structures=S),
              open(OUT + '/manifest.json', 'w'), ensure_ascii=False, separators=(',', ':'))
    C = collections.Counter(m['system'] for m, *_ in R)
    print(len(R), dict(C), 'tris', sum(len(r[2]) for r in R), 'MB', off / 1e6, '不封閉', [r[0]['en'] for r in R if not r[3]])
    print('無中文:', '; '.join(sorted({re.sub(r"(?i)\b(left|right) ", "", m['en']).lower() for m, *_ in R if m['system'] not in ('artery', 'vein') and 'zh' not in m})))
