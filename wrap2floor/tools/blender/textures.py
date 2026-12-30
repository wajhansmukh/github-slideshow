"""Generates the tileable finish textures used by both Cycles and the website."""
import numpy as np, sys, os
from scipy.ndimage import map_coordinates, gaussian_filter
from PIL import Image, ImageDraw
OUT=sys.argv[1]; N=1024; R=np.random.default_rng(7)
Y,X=np.mgrid[0:N,0:N]/N
def noise(ax=1.,ay=1.,p=1.8,lo=1):
    fx=np.fft.fftfreq(N)*N; k=np.sqrt((fx[None,:]*ax)**2+(fx[:,None]*ay)**2); k[k<lo]=1e9
    n=np.fft.ifft2(np.fft.fft2(R.standard_normal((N,N)))/k**p).real
    return (n-n.mean())/n.std()
def warp(a,dx,dy): return map_coordinates(a,[(Y*N+dy)%N,(X*N+dx)%N],order=1,mode='wrap')
def ramp(t,stops):
    t=np.clip(t,0,1); xs=[s[0] for s in stops]
    cs=np.array([[int(s[1][i:i+2],16) for i in (0,2,4)] for s in stops],float)
    return np.stack([np.interp(t,xs,cs[:,i]) for i in range(3)],-1)
def save(n,a,q=84): Image.fromarray(np.clip(a,0,255).astype('uint8')).save(f'{OUT}/{n}.webp',quality=q,method=6)
def wood(name,stops,rings=5,warpk=.55,pores=9,contrast=.5,planks=0):
    w=noise(1,9,2.1); fine=noise(1,40,1.0,8); t=np.sin(2*np.pi*(X*rings+w*warpk))*.5+.5
    t=t**1.4; v=.5+(t-.5)*contrast+fine*.07+noise(1,5,2)*.1
    a=ramp(v,stops); por=noise(1.2,60,.45,30); a-=np.clip(por-1.1,0,2)[...,None]*pores
    if planks:
        i=np.floor(X*planks).astype(int); sh=R.uniform(.82,1.1,planks)[i]
        a=np.stack([np.take_along_axis(a[...,c],((np.arange(N)[:,None]+i*337)%N),0) for c in range(3)],-1)*sh[...,None]
        e=np.abs((X*planks)%1-.5)*2; a*=(1-.55*(e>.985))[...,None]
        for p in range(planks): y0=R.integers(0,N); a[(np.arange(3)+y0)%N][:, i[0]==p]*=.5
    save(name,a)
wood('walnut',[(0,'3a281b'),(.35,'533a28'),(.7,'6e4f38'),(1,'87664b')],7,.8,6,.3)
wood('oak',[(0,'a37f56'),(.4,'c09a6c'),(1,'dabd92')],9,.6,4,.28)
wood('smoked',[(0,'17120e'),(.5,'2a221b'),(1,'463a2e')],6,.5,4)
wood('oldwood',[(0,'5a3d27'),(.5,'7d5638'),(1,'a37a55')],5,.8,8,.5)
wood('floor',[(0,'9b7c58'),(.5,'b89b75'),(1,'d3bb97')],10,.4,5,.35,planks=6)
def marble(name,base,vein,accent,k=1.):
    d1,d2=noise(1,1,2.2)*46,noise(1,1,2.2)*46
    n=warp(noise(1,1.4,1.9),d1,d2); m=warp(noise(1,1,1.7,3),d2,d1)
    v=np.exp(-np.abs(n)*17)*np.clip(noise(1,1,2)*.5+.6,0,1.3); s=np.exp(-np.abs(m)*26)*.35
    cloud=noise(1,1,2.1)[...,None]
    h=lambda c:np.array([int(c[i:i+2],16) for i in (0,2,4)],float)
    a=h(base)+cloud*3.2; f=np.clip(v*k,0,1)[...,None]; g=np.clip(noise(1,1,2)-.4,0,1)[...,None]
    a=a*(1-f)+f*(h(vein)*(1-g)+h(accent)*g); f=np.clip(s*k,0,1)[...,None]; save(name,a*(1-f)+f*h(vein),88)
marble('calacatta','f1eee9','8f8a84','b08d4f')
marble('nero','15151a','d8d0c2','c39a52',.75)
marble('travertine','d9cbb6','b9a588','c9b594',.6)
# --- worn surfaces
def scratches(a,n,col,seed,lw=1,mx=260):
    r=np.random.default_rng(seed); im=Image.fromarray(np.clip(a,0,255).astype('uint8')); d=ImageDraw.Draw(im,'RGBA')
    for _ in range(n):
        x,y=r.uniform(0,N,2); an=r.normal(1.2,.7); l=r.exponential(mx*.4)+10
        d.line([x,y,x+np.cos(an)*l,y+np.sin(an)*l],fill=(*col,int(r.uniform(40,170))),width=int(r.integers(1,lw+1)))
    return np.asarray(im,float)
st=np.clip(noise(1,1,2)*.5,0,1.5)[...,None]
a=ramp(.5+noise(1,1,2)*.16,[(0,'b79f6c'),(.5,'d2bf92'),(1,'ddcfab')]); a-=st*np.array([16,22,32])
a-=np.clip(noise(1,1,1.2,4)-2.1,0,2)[...,None]*np.array([60,65,65])
save('oldlaminate',scratches(scratches(a,150,(90,66,40),1,2),60,(245,238,220),2))
a=np.asarray(Image.open(f'{OUT}/oldwood.webp'),float); fade=np.clip(noise(1,2,2)*.35+.25,0,.75)[...,None]
a=a*(1-fade)+fade*np.array([176,150,120]); ch=(noise(1,1,1.5,3)>2.75)[...,None]; a=a*(1-ch)+ch*np.array([172,146,114])
save('oldwood',scratches(scratches(a,170,(226,200,160),3,3),80,(60,28,10),4,2))
a=ramp(.55+noise(1,1,1.6)*.12,[(0,'a89c88'),(.5,'c9bfac'),(1,'ddd5c5')]); p=(gaussian_filter(noise(1,1,1.9),2,mode='wrap')>1.0)[...,None]
a=a*(1-p)+p*(np.array([150,141,130])+noise(1,1,.9)[...,None]*7); st=np.clip(noise(1,6,2)-.6,0,2)[...,None]; a-=st*np.array([24,30,36]); save('oldplaster',a)
a=ramp(.55+noise(1,1,1.8)*.13,[(0,'b8aa92'),(.5,'d3c8b4'),(1,'e2d9c8')]); st=np.clip(noise(1,5,2)-1.0,0,2)[...,None]; a-=st*np.array([20,26,32]); a-=np.clip(noise(1,1,1.6)-1.3,0,1)[...,None]*np.array([26,28,30]); save('oldwall',a)
a=ramp(.5+noise(1,1,1.7)*.1+noise(1,1,.8)*.03,[(0,'b9a78e'),(.5,'d0c1aa'),(1,'e3d8c6')]); save('limewash',a)
a=ramp(.5+noise(1,1,1.5)*.13+noise(1,1,.4)*.06,[(0,'77736c'),(.5,'9b968d'),(1,'bdb8ae')]); save('concrete',a)
def tiles(name,src,n,grout,j=.006):
    a=np.asarray(Image.open(f'{OUT}/{src}.webp'),float) if isinstance(src,str) else src
    i=(np.floor(X*n)+np.floor(Y*n)*7).astype(int); r=R.uniform(.955,1.03,i.max()+1)[i]; ex=np.minimum(X*n%1,1-X*n%1); ey=np.minimum(Y*n%1,1-Y*n%1)
    g=(np.minimum(ex,ey)<j*n/2)[...,None]; save(name,(a*r[...,None])*(1-g)+g*np.array(grout,float),88)
b=ramp(.5+noise(1,1,1.8)*.1,[(0,'cdc3b4'),(.5,'ddd5c8'),(1,'ebe5da')]); tiles('porcelain',b,2,(176,166,152),.003)
b=ramp(.5+noise(1,1,1.6)*.16,[(0,'a99c80'),(.5,'c4b89c'),(1,'d8ceb6')]); b-=np.clip(noise(1,1,2),0,2)[...,None]*12; tiles('oldtile',b,8,(120,106,84),.005)
a=ramp(.5+noise(1,1,.7)*.16+noise(1,1,1.8)*.1,[(0,'25381a'),(.5,'496a2c'),(1,'7d9a48')]); save('grass',a)
a=ramp(.5+noise(1,1,.8)*.13+noise(1,1,1.8)*.16,[(0,'7c6646'),(.5,'a48c64'),(1,'c4ad82')]); g=(noise(1,1,1.4,2)>1.1)[...,None]; a=a*(1-g*.5)+g*.5*np.array([120,118,62]); save('dry',a)
wv=(np.sin(X*2*np.pi*128)*np.sin(Y*2*np.pi*128)); a=ramp(.5+wv*.13+noise(1,1,.5)*.06+noise(1,1,2)*.05,[(0,'9b9082'),(.5,'cfc6b8'),(1,'f0eae0')]); save('fabric',a)
d=np.abs(warp(noise(1,1,1.7,5),noise()*22,noise()*22)); a=ramp(np.exp(-d*5)*.75+.12,[(0,'0f6f80'),(.5,'2ba3ae'),(1,'c9f5ef')]); save('water',a)
# --- backdrops
W,H=2048,768; y=np.linspace(0,1,H)[:,None]
def sky(name,stops,tower,garden,seed,lights=0):
    r=np.random.default_rng(seed); t=np.repeat(y,W,1); a=ramp(t/.72,stops); im=Image.fromarray(a.astype('uint8')); d=ImageDraw.Draw(im,'RGBA'); hz=int(H*.72)
    for layer in range(3):
        for _ in range(26):
            w=int(r.integers(18,58)); x=int(r.integers(0,W)); h=int(r.exponential(60)+34)*(3-layer)//2
            d.rectangle([x,hz-h,x+w,hz],fill=(*tower,70+layer*32))
            if lights:
                for _ in range(h//5): lx=x+r.integers(3,w-2); ly=hz-r.integers(4,h); d.point([lx,ly],fill=(255,214,150,200))
    cx=1330; d.polygon([(cx-26,hz),(cx-13,hz-190),(cx-5,hz-330),(cx,hz-455),(cx+5,hz-330),(cx+13,hz-190),(cx+26,hz)],fill=(*tower,150))
    im=im.filter(__import__('PIL.ImageFilter',fromlist=['x']).GaussianBlur(1.4)); a=np.asarray(im,float).copy()
    n=gaussian_filter(R.standard_normal(W),14,mode='wrap'); n=n/n.std(); fine=gaussian_filter(R.standard_normal((H,W)),3,mode='wrap'); fine/=fine.std()
    top=(H*.735-n*13)[None,:]; m=np.clip((np.arange(H)[:,None]-top)/4,0,1)[...,None]; g=np.array(garden,float)*(1+fine[...,None]*.22)*(1.25-y[...,None]*.55)
    save(name,a*(1-m)+m*g)
sky('sky-day',[(0,'7fa9cf'),(.5,'bcd2e0'),(1,'f3e6d2')],(150,160,172),(86,104,58),3)
sky('sky-dusk',[(0,'2b3d63'),(.45,'7d7f9c'),(.78,'e0a57e'),(1,'ffd9a0')],(74,66,82),(40,48,36),3,1)
sky('sky-haze',[(0,'b7b9b6'),(.5,'cbc8be'),(1,'dcd3c0')],(176,172,162),(146,132,98),3)
# --- warm interior seen through villa glazing: sheer curtains, a floor lamp, a low sofa
a=ramp(1-Y*.8,[(0,'8a6238'),(.55,'d9a866'),(1,'ffe6b8')]); fold=.93+.07*np.sin(X*2*np.pi*46+np.sin(X*2*np.pi*3)); edge=np.minimum(X,1-X); a*=np.where(edge<.17,fold*.86,1)[...,None]
lamp=np.exp(-(((X-.66)/.05)**2+((Y-.52)/.05)**2)); a+=lamp[...,None]*np.array([70,60,40]); a*=(1-.5*((abs(X-.66)<.006)&(Y>.55)&(Y<.86)))[...,None]
sof=np.clip((Y-.74-.03*(np.abs(X-.4)>.13))*70,0,1)*np.clip((.2-np.abs(X-.4))*60,0,1); a*=(1-.55*sof)[...,None]; a*=(1-.35*np.clip((Y-.9)*40,0,1))[...,None]; save('glow',a)
# --- abstract artwork
a=ramp(.6+noise(1,1,1.8)*.08,[(0,'d9cdb9'),(1,'f1e9dc')])
for cx,cy,r,c in ((.36,.55,.3,'2c2622'),(.62,.42,.22,'b08a4c'),(.55,.72,.17,'8f7a63')):
    m=np.clip((r-np.hypot(X-cx,Y-cy)+noise(1,1,2.2)*.012)*160,0,1)[...,None]*.92; a=a*(1-m)+m*(np.array([int(c[i:i+2],16) for i in (0,2,4)])+noise(1,1,1)[...,None]*6)
m=(np.abs(np.hypot(X-.45,Y-.5)-.4)<.004)[...,None]*.8; a=a*(1-m)+m*np.array([150,112,56]); save('art',a)
