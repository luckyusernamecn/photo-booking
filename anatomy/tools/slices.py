"""Visible Human（NLM）男性彩色切片 PNG → data/vh/*.bin（內為 WebP）。編號每 +1 = 往腳 1 mm。
原圖為後側朝上；上下翻轉後即為影像慣例（前方朝上、病人右側在圖左）。裁掉色卡，維持 0.33 mm/px。
用法: python slices.py <PNG 資料夾> <輸出資料夾>"""
import sys, os, re, json
from multiprocessing import Pool
from PIL import Image
SRC, OUT = sys.argv[1:3]
def work(f):
    n = int(re.search(r'vm(\d{4})', f)[1])
    if n < 1161: return
    im = Image.open(f'{SRC}/{f}').convert('RGB').transpose(Image.FLIP_TOP_BOTTOM)
    im.crop((120, 0, 1960, 1216)).save(f'{OUT}/{n}.webp', quality=78, method=4)
if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    with Pool(4) as p: p.map(work, sorted(os.listdir(SRC)))
    # 每 20 張打包成一個檔；index.json: 編號 → [包號, 起點, 長度]
    fs = sorted(f for f in os.listdir(OUT) if f.endswith('.webp')); idx = {}
    for k in range(0, len(fs), 20):
        with open(f'{OUT}/{k // 20}.bin', 'wb') as b:
            for f in fs[k:k + 20]:
                d = open(f'{OUT}/{f}', 'rb').read(); idx[f[:4]] = [k // 20, b.tell(), len(d)]; b.write(d); os.remove(f'{OUT}/{f}')
    json.dump(idx, open(f'{OUT}/index.json', 'w'))
