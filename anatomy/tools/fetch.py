"""下載 Visible Human 男性 PNG 切片（約 6 GB 流量）：small/ 每 1 mm、0.66 mm/px；full/ 每 5 mm、0.33 mm/px。
用法: python fetch.py <資料夾>。原圖後側朝上，上下翻轉後為影像慣例（前方朝上、病人右側在圖左）。"""
import sys, io, os, re, urllib.request
from multiprocessing import Pool
from PIL import Image
B = 'https://data.lhncbc.nlm.nih.gov/public/Visible-Human/Male-Images/PNG_format/'
D = sys.argv[1]
def get(u): return urllib.request.urlopen(u, timeout=60).read()
def work(a):
    n, p = a; s, f = f'{D}/small/{n}.png', f'{D}/full/{n}.png'; need_f = (n - 1161) % 5 == 0
    if os.path.exists(s) and (not need_f or os.path.exists(f)): return
    for _ in range(3):
        try:
            im = Image.open(io.BytesIO(get(B + p))).convert('RGB').transpose(Image.FLIP_TOP_BOTTOM).crop((120, 0, 1960, 1216)); break
        except OSError as e: err = e
    else: return n, str(err)
    if need_f: im.save(f, compress_level=1)
    im.resize((920, 608), Image.BOX).save(s, compress_level=1)
if __name__ == '__main__':
    os.makedirs(D + '/small', exist_ok=True); os.makedirs(D + '/full', exist_ok=True); L = {}
    for part in ('head', 'thorax', 'abdomen', 'pelvis', 'thighs', 'legs'):
        for f in re.findall(r"href='(a_vm(\d{4})\.png)'", get(f'{B}{part}/index.html').decode()): L.setdefault(int(f[1]), f'{part}/{f[0]}')
    with Pool(8) as p: print('失敗:', [x for x in p.imap_unordered(work, [x for x in L.items() if x[0] >= 1161]) if x])
