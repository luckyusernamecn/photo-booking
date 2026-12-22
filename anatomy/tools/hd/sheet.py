from grow import *;import sys
out=sys.argv[1];I=[]
for t in sys.argv[2:]:
    k,ax=t.split(':');ax=int(ax);z=np.load(f'hd/{k}.npz');v=z['v'];L=z['L'];n=v.shape[ax];show(v.astype('f4'),[float(x) for x in z['s']],L,ax,[int(n*f) for f in (.25,.4,.5,.6,.75)],out+'.t.png',400,5);i=Image.open(out+'.t.png').copy();ImageDraw.Draw(i).text((30,20),k,fill=(255,60,60));I.append(i)
O=Image.new('RGB',(2000,sum(i.height for i in I)));y=0
for i in I:O.paste(i,(0,y));y+=i.height
O.save(out);print(O.size)
