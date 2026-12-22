# 合成 hd.json、複製到網站
import json,shutil,os,re
from names import *;from ph import EN
A='/home/user/photo-booking/anatomy/data/hd/';import subprocess
old={o['name']:o for o in json.loads(subprocess.check_output(['git','-C',A,'show','HEAD:./hd.json']))}
FS='s2c s2s e2a e2c w2 h2c k2c k2s f2c f2s'.split();R=[];U=set()
for f in os.listdir(A):os.remove(A+f)   # 全部由本工具產生
for k in 'n2a n2s n1a n1s l2 l1 s2a s2c s2s e1 e2a e2c w1a w1c w2 h1 h2c k1 k2a k2c k2s c1 f1 f2a f2c f2s'.split():
    e=json.load(open(f'hd/{k}.json'));o=old.get(e['name'])
    if k[1:]=='1' and k[0] in 'hkcf':e['z'],e['p']=o['z'],o['p']
    if k=='l2':e['p']=o['p']
    if k=='l1':e['p']=[round(o['p'][0]-27.1,1),o['p'][1]]
    if k in FS:e['fs']=1
    if k=='h2c':e['skin']=False;e['note']='這份沒有拍到皮膚，不能量深度'
    shutil.copy(f'hd/{k}.bin',A+k+'.bin');shutil.copy(f'hd/{k}.lab',A+k+'.lab.bin');e['lab']=k+'.lab.bin';U|={i-180 if i>180 else i for i in e['ids']};R.append(e)
nm={}
for i in sorted(U):
    z,en,p=M[i];f=lambda s:[j for j,n in enumerate(EN) if re.search(p.replace('R ',s+' '),n,re.I) and (s=='right' or 'R ' in p)];nm[i]=[z,en,f('right'),f('left')]
nm[62][2]=[j for j,n in enumerate(EN) if n=='Navicular bone of right foot'];
if 121 in nm:nm[121][2]=[j for j,n in enumerate(EN) if re.search('digiti minimi.* of right hand',n)]
json.dump(dict(scans=R,names=nm),open(A+'hd.json','w'),ensure_ascii=False,separators=(',',':'));print(len(R),sum(os.path.getsize(A+f) for f in os.listdir(A))/1e6,'MB');print([(i,v[0]) for i,v in nm.items() if not v[2]])
