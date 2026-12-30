import sys,os; sys.path.insert(0,os.path.dirname(__file__))
import lib,scenes
# usage: render.py outdir w h spp scene[:cam[:state]] ...
out,w,h,spp=sys.argv[1],*map(int,sys.argv[2:5]); spp=min(spp,40 if w>1200 else 26)  # enough for the denoiser
for a in sys.argv[5:]:
    p=a.split(':'); s=scenes.ALL[p[0]](); 
    for cam in ([p[1]] if len(p)>1 and p[1] else s.cams):
        for st in (p[2] if len(p)>2 else 'BA'):
            f=f'{out}/{p[0]}-{cam}-{st}.png'; s.still(cam,st,f,w,h,spp)
