"""Visible Human（NLM）男性彩色切片 PNG → data/vh/<組號>.webp，每張直排 8 個切片（1161 起，每 10 mm 一個）。
原圖為後側朝上；上下翻轉後即為影像慣例（前方朝上、病人右側在圖左）。裁掉部分邊緣，維持 0.33 mm/px。
用法: python slices.py <PNG 資料夾> <輸出資料夾>"""
import sys, os, re
from multiprocessing import Pool
from PIL import Image
SRC, OUT = sys.argv[1:3]
W, H, PER = 1840, 1216, 8  # 與 photo.js 一致
def work(a):
    k, fs = a; o = Image.new('RGB', (W, H * len(fs)))
    for i, (n, f) in enumerate(fs):
        assert n == 1161 + (k * PER + i) * 10
        o.paste(Image.open(f'{SRC}/{f}').convert('RGB').transpose(Image.FLIP_TOP_BOTTOM).crop((120, 0, 120 + W, H)), (0, H * i))
    o.save(f'{OUT}/{k}.webp', quality=78, method=4)
if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    L = sorted((int(re.search(r'vm(\d{4})', f)[1]), f) for f in os.listdir(SRC)); L = [x for x in L if x[0] >= 1161]
    with Pool(4) as p: p.map(work, [(k // PER, L[k:k + PER]) for k in range(0, len(L), PER)])
