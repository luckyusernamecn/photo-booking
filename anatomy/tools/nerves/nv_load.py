import json,numpy as np,re
import os
D=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../data/')
man=json.load(open(D+'manifest.json'));raw=open(D+man['bin'],'rb').read()
ST=man['structures']
def V(s): return np.frombuffer(raw,'<f4',s['vCount']*3,s['vOffset']).reshape(-1,3)
def F(s): return np.frombuffer(raw,'<u4',s['iCount'],s['iOffset']).reshape(-1,3)
def get(rx): 
    r=[s for s in ST if re.search(rx,s['en'],re.I)]
    return r
