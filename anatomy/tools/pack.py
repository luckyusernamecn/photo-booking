# 把 body.bin 壓成網頁載入用的 model.bin：座標量化到 0.06 mm、差分編碼、索引高水位編碼，再 gzip
# 用法：python tools/pack.py <build.py 的輸出資料夾> data
import json, sys, gzip, hashlib, glob, os, numpy as np
src, dst = sys.argv[1:3]; man = json.load(open(src + '/manifest.json')); raw = open(src + '/' + man['bin'], 'rb').read(); Q = .06; A = []; B = []; out = []
z = lambda a: (a << 1) ^ (a >> 63)
for s in man['structures']:
    v = np.frombuffer(raw, '<f4', s['vCount'] * 3, s['vOffset']).reshape(-1, 3); f = np.frombuffer(raw, '<u4', s['iCount'], s['iOffset']).astype(np.int64)
    used, first = np.unique(f, return_index=True); order = f[np.sort(first)]; mp = np.zeros(len(v), np.int64); mp[order] = np.arange(len(order)); f = mp[f]; o = v.min(0)
    u = np.round((v[order] - o) / Q).astype(np.int64); d = z(np.diff(u, axis=0, prepend=0)); assert d.max() < 65536
    A.append(d.T.ravel()); B.append(np.maximum.accumulate(np.r_[-1, f[:-1]]) + 1 - f)
    out.append({k: s[k] for k in s if k not in ('vOffset', 'iOffset', 'vCount')} | {'vCount': len(order), 'o': [round(float(x), 3) for x in o], 'min': [round(float(x), 2) for x in o], 'max': [round(float(x), 2) for x in v.max(0)]})
a = np.concatenate(A); b = np.concatenate(B); assert b.min() >= 0 and b.max() < 65536
data = b''.join(x.astype(np.uint8).tobytes() for x in (a >> 8, a & 255, b >> 8, b & 255))
z = gzip.compress(data, 9, mtime=0); name = f'model-{hashlib.sha1(z).hexdigest()[:8]}.bin' # 檔名帶雜湊，瀏覽器可放心留存
[os.remove(f) for f in glob.glob(dst + '/model*.bin')]; open(dst + '/' + name, 'wb').write(z); json.dump(man | {'bin': name, 'size': len(z), 'q': Q, 'structures': out}, open(dst + '/manifest.json', 'w'), ensure_ascii=False, separators=(',', ':'))
print(len(data), '→', name, len(z))
