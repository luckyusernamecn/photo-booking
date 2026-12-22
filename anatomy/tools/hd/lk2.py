import SimpleITK as K,numpy as np,sys
from part import walk,get
from PIL import Image
k=sys.argv[1]
for n,d,c,m,ok in walk('ds.zip'):
    if f'Participant_{k}/Combined_T1' in n and 'MACOSX' not in n:
        b=get('ds.zip',d,c,m)
        if n.endswith('.zip'):
            import zipfile,io;z=zipfile.ZipFile(io.BytesIO(b));q=[x for x in z.namelist() if 'MACOSX' not in x and x.endswith('.gz')][0];b=z.read(q)
        open(f'll{k}.nii.gz','wb').write(b)
i=K.DICOMOrient(K.ReadImage(f'll{k}.nii.gz'),'LPS');s=i.GetSpacing();a=K.GetArrayFromImage(i).astype('f4');print(k,a.shape,[round(x,2) for x in s],i.GetDirection()[:9])
np.save(f'll{k}.npy',a.astype('f4'));p=np.percentile(a[::9,::9,::9],99.5);f=lambda x:Image.fromarray((np.clip(x/p,0,1)*255).astype('u1'))
h=a.shape[0];o=Image.new('L',(2000,900));c=f(np.flipud(a[:,a.shape[1]//2]));w=int(c.width*s[0]);c=c.resize((w,int(h*s[2])));c.thumbnail((500,900));o.paste(c,(0,0))
for j,t in enumerate((.12,.35,.5,.65,.8,.92)):
    x=f(a[int(h*t)]).resize((490,int(490*a.shape[1]*s[1]/a.shape[2]/s[0])),3);o.paste(x,(510+500*(j%3),300*(j//3)))
o.save(f'll{k}.png')
