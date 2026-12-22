# 讀被截斷的 zip：逐一走 local header
import struct,sys,zlib
def walk(p):
    f=open(p,'rb');end=f.seek(0,2);at=0
    while at+30<end:
        f.seek(at);h=f.read(30)
        if h[:4]!=b'PK\3\4':break
        _,_,fl,cm,_,_,_,cs,us,nl,el=struct.unpack('<4sHHHHHIIIHH',h);n=f.read(nl).decode('utf8','replace');x=f.read(el)
        i=0
        while i+4<=len(x):
            t,l=struct.unpack('<HH',x[i:i+4])
            if t==1 and cs==0xffffffff: cs=struct.unpack('<Q',x[i+4+(8 if us==0xffffffff else 0):][:8])[0]
            i+=4+l
        d=at+30+nl+el
        if fl&8 and cs==0: # 大小寫在資料後面：解壓找結尾
            z=zlib.decompressobj(-15);f.seek(d);c=0
            while not z.eof:
                b=f.read(1<<20)
                if not b:return
                z.decompress(b);c+=len(b)
            cs=c-len(z.unused_data);ext=16
            f.seek(d+cs);s=f.read(24);ext=24 if s[20:24]==b'PK\3\4' or s[16:18]!=b'PK' and s[24:26]==b'PK' else 16
        else:ext=0
        yield n,d,cs,cm,d+cs<=end
        at=d+cs+ext
def get(p,d,cs,cm):
    f=open(p,'rb');f.seek(d);b=f.read(cs);return zlib.decompress(b,-15) if cm==8 else b
