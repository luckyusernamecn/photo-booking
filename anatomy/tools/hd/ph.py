import json,gzip,numpy as np
A='/home/user/photo-booking/anatomy/data/';J=json.load(open(A+'lab/labels.json'));S=json.load(open(A+'manifest.json'))['structures'];EN=[x['en'] for x in S]
def vol(r):
    i=[q for q in J['regions'] if q['name']==r][0];n=i['n'];return np.frombuffer(gzip.decompress(open(A+'lab/'+i['file'],'rb').read()),'<u2',n[0]*n[1]*n[2]).reshape(n[::-1]),i['o']
def cen(r,ids,z=None):
    v,o=vol(r);m=np.isin(v,[i+1 for i in ids]);q=np.argwhere(m).astype(float)
    if z:q=q[(q[:,0]*2+o[2]>=z[0])&(q[:,0]*2+o[2]<=z[1])]
    if not len(q):return None
    return [round(float(x),1) for x in (o[0]+2*q[:,2].mean()+1,o[1]+2*q[:,1].mean()+1,o[2]+2*q[:,0].mean(),o[2]+2*q[:,0].min(),o[2]+2*q[:,0].max())]
