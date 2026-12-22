# 讀回 pack.py 壓縮的模型。load(data 資料夾) → (清單, [頂點 n×3], [三角形 m×3])
import json, gzip, numpy as np
def load(d):
    man = json.load(open(d + '/manifest.json')); b = np.frombuffer(gzip.decompress(open(d + '/' + man['bin'], 'rb').read()), np.uint8).astype(np.int64)
    S = man['structures']; N = sum(s['vCount'] for s in S) * 3; I = sum(s['iCount'] for s in S); a = b[:N] << 8 | b[N:2 * N]; e = b[2 * N:2 * N + I] << 8 | b[2 * N + I:]; p = q = 0; V = []; F = []
    for s in S:
        n = s['vCount']; z = a[p:p + 3 * n].reshape(3, n); p += 3 * n; V.append((np.cumsum((z >> 1) ^ -(z & 1), 1).T * man['q'] + s['o']).astype('f4'))
        x = e[q:q + s['iCount']]; q += len(x); top = np.r_[0, np.cumsum(x == 0)[:-1]]; F.append((top - x).astype('u4').reshape(-1, 3))
    return man, V, F
