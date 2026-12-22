import json,numpy as np,re,os,sys
_h=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,_h+'/..'); from unpack import load
D=_h+'/../../data/'
man,_V,_F=load(D); ST=man['structures']
for i,s in enumerate(ST): s['i']=i
def V(s): return _V[s['i']]
def F(s): return _F[s['i']]
def get(rx): 
    r=[s for s in ST if re.search(rx,s['en'],re.I)]
    return r
