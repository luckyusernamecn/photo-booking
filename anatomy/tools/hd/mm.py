# 用 MuscleMap 權重（MIT，zenodo 21929873）逐張水平切面辨識肌肉與骨骼；a[z,y,x] 為 LPS、z 向頭
import torch,json,numpy as np
from monai.networks.nets import UNet
import torch.nn.functional as F
torch.set_num_threads(4);J=json.load(open('../seg/wb.json'));M=J['model'];VAL=np.r_[0,[l['value'] for l in J['labels']]].astype('u2')
net=UNet(spatial_dims=2,in_channels=1,out_channels=M['out_channels'],channels=M['channels'],strides=M['strides'],num_res_units=2,act='LeakyReLU',norm='instance')
w=torch.load('../seg/wb.pth',map_location='cpu',weights_only=True);w=w.get('model_state_dict',w.get('state_dict',w)) if isinstance(w,dict) else w;net.load_state_dict(w);net.eval()
def seg(a,s,zs=None,flip=True,step=128,mean=None):
    zs=range(len(a)) if zs is None else zs;nz=a[a>0];mu,sd=float(nz.mean()),float(nz.std());out=[]
    g=torch.outer(*[torch.exp(-((torch.arange(256)-127.5)/32)**2/2)]*2).clamp(1e-3)
    for z in zs:
        t=torch.from_numpy(np.where(a[z]>0,(a[z]-mu)/sd,0).astype('f4'))[None,None]
        t=F.interpolate(t,size=(round(a.shape[1]*s[1]),round(a.shape[2]*s[0])),mode='bilinear',antialias=True,align_corners=False)
        t=t.flip(2,3).transpose(2,3);H,W=t.shape[2:];ph,pw=max(0,256-H),max(0,256-W);t=F.pad(t,(pw//2,pw-pw//2,ph//2,ph-ph//2));h,w_=t.shape[2:]
        ys=sorted({*range(0,h-256,step),h-256});xs=sorted({*range(0,w_-256,step),w_-256});acc=torch.zeros(1,M['out_channels'],h,w_)
        with torch.no_grad():
            for y in ys:
                for x in xs:acc[:,:,y:y+256,x:x+256]+=net(t[:,:,y:y+256,x:x+256]).softmax(1)*g
        p=acc[:,:,ph//2:ph//2+H,pw//2:pw//2+W].transpose(2,3).flip(2,3);out.append(p.argmax(1)[0].byte().numpy())
    return np.stack(out)
