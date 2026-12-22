"""fetch.py 的輸出 → 三個方向的 WebP 拼接圖 ax/co/sa_<組號>.webp。用法: python slices.py <fetch 資料夾> <輸出資料夾>
座標（mm）：X = 往病人左側、Y = 往後、Z = 切片編號（往腳）。參數與 photo.js 一致。"""
import sys, os
from multiprocessing import Pool
import numpy as np
from PIL import Image
D, OUT = sys.argv[1:3]
Z0, Z1 = 1161, 2878
# 各段拍攝時的位移（起始切片, dx, dy；單位 0.66 mm），由相鄰切片互相關求得
SHIFT = [(1161, 6, -13), (1231, 1, -14), (1253, 6, -14), (1361, -1, -14), (1391, 5, -14), (1417, -2, -14), (1506, 3, 0), (1730, 0, 0), (2017, None, None)]
def tissue(n):
    a = np.asarray(Image.open(f'{D}/small/{n}.png')).astype(int); t = (a[..., 0] > a[..., 2] * 1.08) & (a[..., 0] > 45); t[:75] = 0; return t.astype(np.float32)
def corr(a, b):
    s = (1280, 2048); c = np.fft.irfft2(np.fft.rfft2(a, s) * np.conj(np.fft.rfft2(b, s)), s); y, x = np.unravel_index(c.argmax(), s)
    return int(x - 2048 * (x > 1024)), int(y - 1280 * (y > 640)), c.max() / min(a.sum(), b.sum())
def shift(n): return next((dx, dy) for z, dx, dy in reversed(SHIFT) if n >= z)
def move(a, dx, dy):
    o = np.zeros_like(a); H, W = a.shape[:2]
    o[max(0, dy):H + min(0, dy), max(0, dx):W + min(0, dx)] = a[max(0, -dy):H - max(0, dy), max(0, -dx):W - max(0, dx)]; return o
def small(n): return move(np.asarray(Image.open(f'{D}/small/{n}.png')), *shift(n))
def sheet(a):
    name, tiles = a; Image.fromarray(np.concatenate(tiles, 1 if name[0] != 'a' else 0)).save(f'{OUT}/{name}.webp', quality=76, method=4)
def axial(a):
    k, ns = a; sheet((f'ax_{k}', [move(np.asarray(Image.open(f'{D}/full/{n}.png')), *(2 * x for x in shift(n))) for n in ns]))
def up(a): return np.asarray(Image.fromarray(np.ascontiguousarray(a)).resize((a.shape[1], 2603), Image.BICUBIC))  # Z 1 mm → 0.66 mm
def groups(L, k): return [(i // k, L[i:i + k]) for i in range(0, len(L), k)]
if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    x, y, q = corr(tissue(2016), tissue(2024)); SHIFT[-1] = (2017, x, y); print('2017 起位移', x, y, '重疊', round(float(q), 3))  # 2017–2021 有殘冰，跳過
    with Pool(4) as p:  # fork 後子行程沿用上面算出的 SHIFT
        p.map(axial, groups(list(range(Z0, Z1 + 1, 5)), 8), chunksize=2)
        v = np.stack(p.map(small, range(Z0, Z1 + 1), chunksize=40))
    co = [up(v[:, round(m / .66)]) for m in range(45, 396, 5)]; sa = [up(v[:, :, round(m / .66)]) for m in range(10, 601, 5)]
    with Pool(4) as p: p.map(sheet, [(f'co_{k}', t) for k, t in groups(co, 6)] + [(f'sa_{k}', t) for k, t in groups(sa, 8)], chunksize=1)
    np.save(D + '/vol.npy', v)
