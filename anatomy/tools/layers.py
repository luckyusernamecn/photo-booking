# 每個構造離皮膚的典型距離（頂點取樣的中位數，mm），寫回 manifest 的 d；3D 由淺到深變透明時用來排順序。
# 只用來排先後，模型的皮膚位置不準，不能當深度數值。用法：python tools/layers.py data
import json, sys, numpy as np
from scipy.spatial import cKDTree
p = sys.argv[1]; man = json.load(open(p + '/manifest.json')); raw = open(p + '/' + man['bin'], 'rb').read()
V = lambda s: np.frombuffer(raw, '<f4', s['vCount'] * 3, s['vOffset']).reshape(-1, 3)
tree = cKDTree(np.concatenate([V(s) for s in man['structures'] if s['system'] == 'skin']))
for s in man['structures']:
    v = V(s); s['d'] = round(float(np.median(tree.query(v[::max(1, len(v) // 400)])[0])), 1)
json.dump(man, open(p + '/manifest.json', 'w'), ensure_ascii=False, separators=(',', ':'))
