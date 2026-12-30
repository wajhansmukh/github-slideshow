from lib import *
import math
def std(s,sky=('sky-day','sky-day'),wall=None,floor=None):
    s.mat('leaf',P('4d6b35',r=.5)); s.mat('soil',P('2b2018',r=.95)); s.mat('curtain',P('efe9df',t='fabric',s=.5,r=.95)); s.mat('fabric',P('e8dfd2',t='fabric',s=.45,r=.95,b=.3)); s.mat('cushion',P('b08d57',t='fabric',s=.35,r=.9,b=.3)); s.mat('dark',P('3a342e',t='fabric',s=.4,r=.9,b=.3))
    s.mat('sky',P(t=sky[0],e=1.15 if sky[0]!='sky-dusk' else 1.6),P(t=sky[1],e=1.5)); s.mat('wall',*(wall or (P('e9dfcd',t='limewash',s=3,r=.92),P('f4eee5',t='limewash',s=3,r=.9)))); s.mat('floor',*(floor or (P('d8c9b0',t='floor',s=1.3,r=.42,b=.1),)))
    s.mat('lamp',P('fff0d0',e=1.2),P('ffd9a0',e=9)); s.mat('led',P('ffcf8f',e=14)); s.mat('mirror',P('e8ecec',r=.02,m=1)); s.mat('stone',P(t='travertine',s=1.4,r=.3)); s.mat('nero',P(t='nero',s=1.6,r=.12)); s.mat('book',P('8d7a62',r=.8)); s.mat('clay',P('b59a7c',r=.85)); s.mat('art',P(t='art',s=1.,r=.7)); s.mat('rug',P('d9cdbb',t='fabric',s=.8,r=1,b=.4)); s.mat('trunk',P('7d6549',t='concrete',s=.5,r=.95))
def spots(s,pts,z,set='A',p=22):
    for x,y in pts: s.cyl(x,y,(z-.012,z+.01),.05,'lamp',set,n=16); s.point((x,y,z-.12),p,r=.06,set=set)
def shelfdeco(s,x,y,z,k,set='S'):
    r=s.r
    if k%3==0:
        X=x-.13
        for i in range(6): w=r.uniform(.022,.045); s.box((X,X+w),(y-.08,y+.08),(z,z+r.uniform(.17,.25)),['book','white','dark','cushion'][i%4],set,.002); X+=w+.002
    if k%3==1: s.ball(x,y,z+.075,.08,'clay',set,sq=(1,1,.95)); s.cyl(x,y,(z+.13,z+.2),.022,'clay',set)
    if k%3==2: s.pot(x,y,z,.06,.09,'white',set); s.plant(x,y,z+.08,.2,set=set,n=16)

def kitchen():
    s=Scene('kitchen',3); std(s,wall=(P('ded3bd',t='oldwall',s=4,r=.92),P('f5f0e8',r=.9)),floor=(P(t='oldtile',s=2.4,r=.4),P(t='porcelain',s=2.4,r=.16)))
    s.mat('wrap',P(t='oldlaminate',s=1.6,r=.42),P(t='walnut',s=1.3,r=.38,b=.12)); s.mat('wrap2',P('f1e6cd',t='oldlaminate',s=1.4,r=.45),P('ece6da',r=.42)); s.mat('top',P('8b7357',t='concrete',s=1.1,r=.4),P(t='calacatta',s=1.7,r=.1)); s.mat('splash',P(t='oldtile',s=1.1,r=.3),P(t='calacatta',s=2.2,r=.1)); s.mat('carcass',P('cfc3a9',r=.6),P('2a241f',r=.5)); s.mat('steel',P('a9a7a2',r=.42,m=1),P('26262a',r=.22,m=.6)); s.mat('kick',P('5b4c3b',r=.7),P('131215',r=.4)); s.mat('knob',BRASS)
    W,Dp,H=6.4,5.4,2.9; s.room(W,Dp,H,holes={'E':(-1.9,1.5,.05,2.55)}); s.window('E',W/2,-1.9,1.5,.05,2.55,3)
    N=Dp/2; F=N-.62
    def door(x0,x1,z0,z1,y=F,m='wrap',pull='top',sd=-1):
        s.box((x0+.003,x1-.003),(y,y-.022),(z0+.003,z1-.003),m,bev=.003)
        if pull=='top': s.box((x0+.05,x1-.05),(y-.022,y-.045),(z1-.03,z1-.018),'gold','A',.002); s.ball((x0+x1)/2,y-.045,z1-.09,.017,'knob','B')
        if pull=='side': xx=x1-.05 if sd>0 else x0+.05; s.box((xx-.007,xx+.007),(y-.022,y-.05),((z0+z1)/2-.45,(z0+z1)/2+.45),'gold','A',.002); s.ball(xx,y-.045,(z0+z1)/2,.017,'knob','B')
        if pull=='bot': s.ball((x0+x1)/2,y-.045,z0+.07,.017,'knob','B')
    # tall units (left)
    s.box((-3.2,-1.4),(F,N),(.1,2.62),'carcass'); s.box((-3.2,-1.4),(F+.05,N),(0,.1),'kick')
    door(-3.2,-2.6,.1,1.3,pull='side',sd=1); door(-3.2,-2.6,1.3,2.62,pull='side',sd=1); door(-2.0,-1.4,.1,2.62,pull='side'); door(-2.6,-2.0,.1,.72); door(-2.6,-2.0,1.94,2.62,pull='bot')
    for z0,z1 in ((.74,1.32),(1.34,1.92)): s.box((-2.59,-2.01),(F,F-.03),(z0,z1),'steel',bev=.004); s.box((-2.53,-2.07),(F-.03,F-.034),(z0+.06,z1-.14),'black',bev=.001); s.box((-2.5,-2.1),(F-.05,F-.066),(z1-.1,z1-.085),'chrome',bev=.003)
    # base run
    s.box((-1.4,3.1),(F,N),(.1,.88),'carcass'); s.box((-1.4,3.1),(F+.05,N),(0,.1),'kick'); s.box((-1.4,3.12),(F-.035,N),(.88,.92),'top',bev=.004); s.box((-1.4,3.2),(N-.015,N),(.92,1.52),'splash',bev=0)
    xs=[-1.4,-.8,-.2,.7,1.3,1.9,2.5,3.1]
    for i,(a,b) in enumerate(zip(xs,xs[1:])):
        if i==2: door(a,b,.1,.49); door(a,b,.49,.88)
        else: door(a,b,.1,.88)
    s.box((-.15,.65),(F+.06,N-.08),(.921,.93),'black',bev=.003)
    s.box((1.45,2.05),(F+.1,N-.16),(.923,.926),'steel',bev=0); s.tube([(1.75,N-.1,.92),(1.75,N-.1,1.22),(1.75,N-.13,1.28),(1.75,N-.22,1.3),(1.75,N-.3,1.27),(1.75,N-.31,1.2)],.013,'gold','A'); s.tube([(1.75,N-.1,.92),(1.75,N-.1,1.08),(1.75,N-.25,1.12),(1.75,N-.27,1.08)],.015,'chrome','B')
    # uppers
    U=N-.36; s.box((-1.4,-.2),(U,N),(1.52,2.62),'carcass'); s.box((.7,3.1),(U,N),(1.52,2.62),'carcass')
    for a,b in ((-1.4,-.8),(-.8,-.2),(.7,1.3),(1.3,1.9),(1.9,2.5),(2.5,3.1)): door(a,b,1.52,2.62,U,pull='bot')
    s.box((-.2,.7),(U,N),(1.75,2.62),'wrap'); s.box((-.17,.67),(U-.004,N-.04),(1.735,1.76),'steel')
    s.box((-1.4,-.2),(U+.03,U+.045),(1.508,1.52),'led','A',0); s.box((.7,3.1),(U+.03,U+.045),(1.508,1.52),'led','A',0); s.area((-.8,U+.1,1.5),(-.8,U+.12,0),(1.1,.05),9,'ffd09a','A'); s.area((1.9,U+.1,1.5),(1.9,U+.12,0),(2.3,.05),17,'ffd09a','A')
    # island
    s.box((-1.25,1.35),(-.65,.25),(.1,.88),'carcass'); s.box((-1.2,1.3),(-.6,.2),(0,.1),'kick'); s.box((-1.3,1.4),(-.95,.3),(.88,.93),'top',bev=.005)
    for z in (-1.3,1.35): s.box((z,z+.05),(-.95,.3),(0,.88),'top',bev=.004)
    for i in range(4): a=-1.25+i*.65; s.box((a+.003,a+.647),(-.65,-.672),(.103,.877),'wrap2',bev=.003); s.box((a+.003,a+.647),(.25,.272),(.103,.877),'wrap',bev=.003); s.ball(a+.32,-.69,.8,.017,'knob','B')
    for x in (-.75,.05,.85): s.chair(x,-1.12,180,'fabric','gold',set='A',seat=.66,back=.26); s.chair(x,-1.2,185,'dark','chrome',set='B',seat=.62,back=0)
    for x in (-.7,.05,.8): s.tube([(x,-.33,H),(x,-.33,1.95)],.004,'black','A',n=6); s.cyl(x,-.33,(1.72,1.95),.085,'gold','A',r2=.035); s.ball(x,-.33,1.72,.045,'lamp','A'); s.point((x,-.33,1.62),16,set='A')
    s.box((-.6,.6),(-.42,-.24),(H-.09,H),'lamp','B',.01); s.area((0,-.3,2.75),(0,-.3,0),(1.2,.2),38,'eaf0dc','B')
    s.ball(.95,-.2,.97,.16,'clay','A',sq=(1,1,.42)); [s.ball(.95+.07*math.cos(a),-.2+.07*math.sin(a),1.04,.045,'cushion','A') for a in (0,2,4)]; s.cyl(-.9,-.25,(.93,1.18),.06,'nero','A',r2=.045); s.plant(-.9,-.25,1.16,.45,set='A',n=22)
    s.cyl(-.55,N-.2,(.92,1.12),.07,'white'); s.box((2.5,2.86),(N-.09,N-.06),(.92,1.32),'stone','A'); s.cyl(2.3,N-.2,(.92,1.1),.05,'chrome','B'); s.box((2.55,2.95),(N-.35,N-.1),(.92,1.12),'steel','B',.02,seg=3)
    s.box((-3.2,-3.17),(-1.6,.6),(1.1,2.1),'art'); s.box((-3.2,-3.16),(-1.63,-1.6),(1.07,2.13),'black'); s.box((-3.2,-2.75),(-1.7,.7),(.1,.78),'wrap',bev=.01); s.box((-3.2,-2.73),(-1.72,.72),(.78,.81),'top'); s.pot(-2.6,-2.2,0,.22,.42,'white'); s.plant(-2.6,-2.2,.4,1.1)
    s.box((-1.2,.6),(-Dp/2,-Dp/2+.05),(0,2.3),'wrap2'); 
    spots(s,[(-2.3,1.2),(-1,1.2),(.3,1.2),(1.6,1.2),(-2.2,-1.5),(1.8,-1.5)],H)
    s.area((W/2+.5,-.2,1.6),(0,-.4,1),(3.2,2.3),210,'fff1dc'); s.sun((-1,.35,-.62),2.6); s.env(('e6e2d6',.5),('fff4e6',.55))
    s.cam('hero',(-2.35,-2.35,1.72),(.75,1.35,.98),66); s.cam('detail',(-.55,.75,1.5),(.75,2.5,1.2),52); s.cam('b1',(1.9,-2.2,1.35),(-1.7,1.9,1.15),62)
    s.path=[((2.4,-2.2,1.5),(-1.2,1.7,1.15),58),((.3,-2.5,1.5),(.05,1.6,1.15),64),((-1.3,-1.2,1.45),(1.4,2.2,1.15),56)]; s.eye=(-.2,-1.75,1.5); return s

def doors():
    s=Scene('doors',5); std(s,wall=(P('d8c9ab',t='oldwall',s=4,r=.92),P('efe8dc',t='limewash',s=3,r=.9)),floor=(P('cbb79a',t='oldtile',s=2.4,r=.4),P(t='calacatta',s=2.4,r=.07)))
    s.mat('wrap',P(t='oldwood',s=1.2,r=.5,b=.3),P(t='walnut',s=1.2,r=.36,b=.12)); s.mat('frame',P('b07642',t='oldwood',s=1.1,r=.55),P('17161a',r=.35)); s.mat('mould',P('d8c9ab',t='oldwall',s=4,r=.9),P('efe8dc',r=.8)); s.mat('knob',BRASS)
    W,Dp,H=6.2,6.,3.; s.room(W,Dp,H,holes={'W':(-2.3,.9,.05,2.6)}); s.window('W',-W/2,-2.3,.9,.05,2.6,3); N=Dp/2
    def leaf(x0,x1,sd,y=N):
        s.box((x0,x1),(y-.03,y-.075),(.01,2.44),'wrap',bev=.004); m=.13; w=x1-x0
        for z0,z1 in ((.2,1.02),(1.16,2.28)):
            for a,b,c,d in ((x0+m,x1-m,z0,z0+.03),(x0+m,x1-m,z1-.03,z1),(x0+m,x0+m+.03,z0,z1),(x1-m-.03,x1-m,z0,z1)): s.box((a,b),(y-.075,y-.092),(c,d),'wrap','B',.006)
        for q in (.3,.7): s.box((x0+w*q-.004,x0+w*q+.004),(y-.0745,y-.0775),(.02,2.43),'gold','A',0)
        xx=x1-.075 if sd>0 else x0+.075; s.box((xx-.012,xx+.012),(y-.075,y-.125),(.75,1.65),'gold','A',.004); s.cyl(xx,1.02,(-y+.0,0),.0,'gold','A') if 0 else None
        s.cyl(xx,1.02,(y-.1,y-.07),.03,'knob','B',axis='y'); s.ball(xx,y-.125,1.02,.032,'knob','B')
        for z in (.3,1.25,2.2): s.box(((x0 if sd>0 else x1)-.012,(x0 if sd>0 else x1)+.012),(y-.07,y-.085),(z,z+.1),'chrome','B',.002)
    def frame(x0,x1):
        for a,b in ((x0-.09,x0-.004),(x1+.004,x1+.09)): s.box((a,b),(N,N-.055),(0,2.45),'frame')
        s.box((x0-.09,x1+.09),(N,N-.055),(2.45,2.54),'frame')
    leaf(-.86,-.004,1); leaf(.004,.86,-1); frame(-.86,.86); leaf(-2.72,-1.86,1); frame(-2.72,-1.86); leaf(1.86,2.72,-1); frame(1.86,2.72)
    for x in (-1.36,1.36): 
        s.box((x-.2,x+.2),(N,N-.02),(.35,2.5),'mould'); s.box((x-.17,x+.17),(N-.02,N-.028),(.38,2.47),'wall',bev=.004)
        s.cyl(x,N-.09,(1.62,1.98),.035,'gold','A'); s.cyl(x,N-.09,(1.66,1.94),.0365,'lamp','A'); s.point((x,N-.28,2.1),8,set='A'); s.point((x,N-.28,1.4),8,set='A'); s.ball(x,N-.09,1.85,.075,'lamp','B')
    s.box((-3.1,3.1),(N,N-.02),(0,.12),'frame','B'); s.box((-3.1,3.1),(N,N-.02),(0,.1),'black','A')
    for x in (-3.08,3.08): pass
    s.box((1.9,3.05),(-1.6,.7),(.0,.012),'rug','B'); s.box((-.8,.8),(-2.6,2.3),(0,.014),'rug',bev=.006)
    s.box((2.72,3.1),(-1.1,.6),(.72,.78),'nero',bev=.006); [s.box((2.76,3.06),(y,y+.05),(0,.72),'gold') for y in (-1.02,.47)]; s.cyl(2.9,.2,(.78,1.1),.09,'clay',r2=.05); s.plant(2.9,.2,1.08,.7,n=22); s.box((2.8,3.02),(-.8,-.5),(.78,.81),'book'); s.box((2.82,3.0),(-.78,-.52),(.81,.84),'white'); s.cyl(3.06,1.6,(-.5,-.47),.0,'gold') if 0 else None
    s.cyl(-.25,1.75,(3.04,3.075),.46,'gold',axis='x',n=48); s.cyl(-.25,1.75,(3.03,3.05),.43,'mirror',axis='x',n=48)
    s.pot(-2.6,2.35,0,.0,.0,'white') if 0 else None; s.pot(2.55,2.3,0,.0,0,'white') if 0 else None; s.pot(-2.65,-2.5,0,.26,.5,'nero'); s.plant(-2.65,-2.5,.48,1.5,n=40)
    s.box((-1.2,1.2),(-1.2,1.0),(H-.05,H),'ceiling'); s.cyl(0,-.1,(2.55,2.6),.42,'gold','A',n=48); s.cyl(0,-.1,(2.535,2.552),.4,'lamp','A',n=48); s.tube([(0,-.1,H),(0,-.1,2.6)],.006,'gold','A',n=6); s.area((0,-.1,2.5),(0,-.1,0),(.7,.7),48,'ffdcae','A'); s.ball(0,-.1,2.85,.12,'lamp','B'); s.point((0,-.1,2.6),42,'f0ead2',.12,'B')
    spots(s,[(-2.2,2.2),(0,2.1),(2.2,2.2)],H,p=20); s.area((-W/2-.5,-.7,1.6),(0,-.3,1),(3.1,2.4),260,'fff1dc'); s.sun((1,.3,-.7),2.6); s.env(('e6e2d6',.5),('fff4e6',.55))
    s.cam('hero',(-.35,-1.7,1.5),(.0,3,1.32),70); s.cam('detail',(1.15,1.15,1.35),(-.35,3,1.2),46); s.cam('b1',(-1.9,-1.3,1.5),(1.0,3,1.25),60)
    s.path=[((-2.2,-1.8,1.5),(.8,3,1.3),56),((0,-2.1,1.45),(0,3,1.3),64),((1.3,.5,1.4),(-.4,3,1.25),54)]; s.eye=(0,-.4,1.5); return s

def washroom():
    s=Scene('washroom',9); std(s,wall=(P('d9d0b4',t='oldtile',s=1.6,r=.35),P(t='travertine',s=2.4,r=.35)),floor=(P('b3a88e',t='oldtile',s=1.6,r=.4),P('cfc6b8',t='porcelain',s=1.8,r=.18)))
    s.mat('wrap',P(t='oldlaminate',s=1.3,r=.42),P(t='oak',s=1.1,r=.42,b=.12)); s.mat('panel',P(t='oldtile',s=1.2,r=.32),P(t='calacatta',s=2.5,r=.1)); s.mat('top',P('b7a78b',t='concrete',s=1,r=.45),P(t='nero',s=1.6,r=.1)); s.mat('ceramic',P('e9e0c8',r=.2),P('faf8f4',r=.1)); s.mat('tap',CHROME,GOLD); s.mat('glass',P('dfeeea',r=.03,o=.13)); s.mat('towel',P('b9a07e',t='fabric',s=.3,r=1),P('f3eee5',t='fabric',s=.3,r=1)); s.mat('knob',BRASS); s.mat('tray',P('ddd2b8',r=.4),P('8f8576',t='porcelain',s=1,r=.4))
    W,Dp,H=4.4,3.8,2.75; s.room(W,Dp,H,holes={'W':(-1.2,.5,1.1,2.35)}); s.window('W',-W/2,-1.2,.5,1.1,2.35,2,curtain=None); N=Dp/2
    s.box((-2.2,1.05),(N,N-.02),(0,H),'panel',bev=0); s.box((1.05,1.08),(N,N-.03),(0,H),'gold','A',0)
    # vanity
    x0,x1=-1.75,.55; Y=N-.52; s.box((x0,x1),(Y,N-.02),(.36,.83),'wrap',bev=.003); n=4
    for i in range(n):
        a=x0+(x1-x0)*i/n; b=x0+(x1-x0)*(i+1)/n
        for z0,z1 in ((.37,.59),(.6,.82)): s.box((a+.004,b-.004),(Y,Y-.02),(z0,z1),'wrap',bev=.003,g='h'); s.box((a+.03,b-.03),(Y-.02,Y-.036),(z1-.014,z1-.004),'gold','A',.002); s.ball((a+b)/2,Y-.036,(z0+z1)/2,.015,'knob','B')
    s.box((x0-.02,x1+.02),(Y-.03,N-.02),(.83,.87),'top',bev=.004); s.box((x0,x1),(Y+.03,N-.02),(0,.36),'wrap','B'); s.area((-.6,N-.28,.34),(-.6,N-.28,0),(2.1,.3),9,'ffcb8f','A'); s.box((x0+.05,x1-.05),(N-.1,N-.08),(.345,.36),'led','A',0)
    for cx in (-1.17,-.03):
        s.cyl(cx,N-.27,(.87,.985),.17,'ceramic','A',r2=.21,n=40); s.cyl(cx,N-.27,(.975,.99),.192,'ceramic','A',r2=.2,n=40); s.cyl(cx,N-.27,(.87,.9),.24,'ceramic','B',r2=.25,n=32); s.cyl(cx,N-.27,(.9,.903),.21,'tray','B')
        s.tube([(cx,N-.02,1.13),(cx,N-.16,1.13),(cx,N-.23,1.125),(cx,N-.24,1.09)],.012,'tap','A'); s.cyl(cx,1.13,(N-.03,N-.02),.03,'tap','A',axis='y'); s.cyl(cx+.12,1.13,(N-.07,N-.02),.018,'tap','A',axis='y')
        s.tube([(cx,N-.08,.88),(cx,N-.08,1.0),(cx,N-.18,1.03),(cx,N-.2,1.0)],.016,'tap','B')
        s.cyl(cx,1.66,(N-.05,N-.03),.36,'mirror','A',axis='y',n=56); s.cyl(cx,1.66,(N-.045,N-.02),.372,'gold','A',axis='y',n=56); s.cyl(cx,1.66,(N-.028,N-.02),.41,'led','A',axis='y',n=56); s.point((cx,N-.3,1.66),10,set='A',r=.2)
    s.box((-1.5,.3),(N-.02,N-.05),(1.2,2.0),'mirror','B'); s.box((-1.54,.34),(N-.02,N-.04),(1.16,2.04),'wrap','B'); s.box((-1.0,-.2),(N-.02,N-.1),(2.12,2.2),'lamp','B',.02); s.area((-.6,N-.25,2.16),(-.6,.3,.9),(.9,.1),30,'eef2dc','B')
    # shower
    s.box((1.08,2.2),(-.1,N),(0,.03),'tray'); s.box((1.06,1.075),(.05,N),(.03,2.15),'glass',bev=0); s.box((1.055,1.08),(.03,.05),(.03,2.17),'gold','A',0); s.box((1.055,1.08),(.03,.05),(.03,2.17),'chrome','B',0); s.box((1.055,1.08),(.03,N),(2.15,2.17),'gold','A',0); s.box((1.055,1.08),(.03,N),(2.15,2.17),'chrome','B',0)
    s.tube([(2.2,.95,2.2),(1.75,.95,2.2)],.011,'tap'); s.cyl(1.72,.95,(2.175,2.195),.15,'tap','A',n=40); s.cyl(1.75,.95,(2.12,2.19),.05,'tap','B',r2=.02); s.cyl(.95,1.15,(2.16,2.2),.07,'tap',axis='x'); s.box((2.02,2.2),(1.3,1.7),(1.05,1.08),'top')
    # wc + bath side
    i=len(s.objs); s.box((-.18,.18),(-.27,.27),(.18,.4),'ceramic',bev=.12,seg=6); s.box((-.185,.185),(-.275,.27),(.4,.435),'ceramic',bev=.017,seg=3); s.place(i,1.86,-1.0,0,-90); s.box((2.16,2.2),(-1.15,-.85),(1.02,1.2),'gold','A',.003); s.box((2.02,2.2),(-1.2,-.8),(.44,.86),'ceramic','B',.03,seg=3)
    s.box((2.19,2.2),(-1.9,-.1),(0,1.15),'panel',bev=0); s.pot(-1.85,-1.5,0,.2,.4,'white'); s.plant(-1.85,-1.5,.38,1.0,n=30)
    s.box((-.6,.5),(.35,.95),(0,.02),'towel',bev=.01,seg=2); s.cyl(.42,N-.22,(.87,1.05),.032,'nero','A'); s.box((-.72,-.48),(N-.4,N-.2),(.87,.93),'towel','A',.02,seg=3); s.cyl(-.6,N-.12,(.87,1.0),.045,'clay'); s.plant(-.6,N-.12,.99,.3,n=14)
    s.tube([(-2.17,1.05,1.2),(-2.12,1.05,1.2),(-2.12,1.55,1.2),(-2.17,1.55,1.2)],.01,'tap'); s.box((-2.14,-2.09),(1.12,1.48),(.62,1.22),'towel',bev=.02,seg=3)
    s.box((-.9,.0),(-Dp/2,-Dp/2+.05),(0,2.15),'wrap'); spots(s,[(-1.4,.9),(-.2,.9),(1.65,.9),(-.6,-.9),(1.3,-.9)],H,p=17); s.ball(0,-.3,2.7,.11,'lamp','B'); s.point((0,-.3,2.45),32,'eef0dc',.12,'B')
    s.area((-W/2-.4,-.35,1.8),(0,0,1),(1.7,1.3),95,'fff1dc'); s.sun((1,.25,-.62),2.2); s.env(('e6e2d6',.5),('fff4e6',.5))
    s.cam('hero',(.25,-1.62,1.5),(-.22,1.9,1.12),74); s.cam('detail',(.15,.45,1.35),(-1.0,1.9,1.05),52); s.cam('b1',(-1.7,-1.1,1.5),(.9,1.6,1.05),70)
    s.path=[((1.3,-1.5,1.5),(-1.1,1.9,1.1),60),((.0,-1.6,1.45),(-.2,1.9,1.15),70),((-1.3,-.4,1.4),(.3,1.9,1.1),62)]; s.eye=(-.1,-.35,1.5); return s

def wardrobe():
    s=Scene('wardrobe',11); std(s,wall=(P('d9ccb2',t='oldwall',s=4,r=.92),P('efe7db',t='limewash',s=3,r=.9)))
    s.mat('wrap',P(t='oldwood',s=1.3,r=.5,b=.25),P(t='walnut',s=1.3,r=.38,b=.12)); s.mat('wrap2',P('ecdcc0',t='oldlaminate',s=1.5,r=.45),P('b9ad9c',r=.45)); s.mat('inside',P('b89a70',t='oldwood',s=1.4,r=.6),P('c9b18e',t='oak',s=1.2,r=.5)); s.mat('knob',BRASS); s.mat('sheet',P('d8cbb4',t='fabric',s=.6,r=1),P('f6f2ea',t='fabric',s=.6,r=1)); s.mat('throw',P('8c7350',t='fabric',s=.4,r=1),P('a58a63',t='fabric',s=.4,r=1)); s.mat('head',P('7c5a38',t='fabric',s=.5,r=.9),P('c7b9a5',t='fabric',s=.5,r=.95))
    W,Dp,H=6.,5.2,2.8; s.room(W,Dp,H,holes={'E':(-1.9,1.1,.05,2.5)}); s.window('E',W/2,-1.9,1.1,.05,2.5,3); N=Dp/2; Y=N-.68; X0,X1=-2.2,2.2; T=2.6
    s.box((X0-.05,X0),(Y-.06,N),(0,H),'wrap'); s.box((X1,X1+.05),(Y-.06,N),(0,H),'wrap'); s.box((X0,X1),(Y-.06,N),(T,H),'wrap',g='h'); s.box((X0,X1),(N-.03,N),(0,T),'inside'); s.box((X0,X1),(Y,N),(0,.08),'inside'); s.box((X0,X1),(Y-.06,Y+.06),(.0,.06),'black'); s.box((-3,X0-.05),(Y+.2,N),(0,H),'wall',bev=0); s.box((X1+.05,3),(Y+.2,N),(0,H),'wall',bev=0)
    w=(X1-X0)/4
    for i in range(1,4): x=X0+w*i; s.box((x-.012,x+.012),(Y+.08,N),(.08,T),'inside')
    for i in range(4):
        a,b=X0+w*i,X0+w*(i+1); s.box((a,b),(Y+.09,N),(2.1,2.125),'inside'); s.box((a+.03,b-.03),(Y+.1,Y+.115),(2.09,2.1),'led','A',0)
        if i%2==0:
            s.cyl((0),0,(0,0),0,'gold') if 0 else None; s.tube([(a,N-.33,1.98),(b,N-.33,1.98)],.013,'gold')
            for k in range(13):
                xx=a+.1+k*(w-.2)/12; hh=s.r.uniform(.75,1.15); s.box((xx-.02,xx+.02),(N-.55,N-.12),(1.92-hh,1.92),['white','fabric','book','cushion','fabric','sheet'][s.r.randrange(6)],bev=.018,seg=2)
            for z in (.08,.32): s.box((a+.02,b-.02),(Y+.1,Y+.12),(z+.01,z+.23),'inside',g='h')
        else:
            for z in (.5,.95,1.4,1.78): 
                s.box((a+.012,b-.012),(Y+.1,N),(z,z+.022),'inside')
                for k in range(3): xx=a+.2+k*.34; [s.box((xx-.13,xx+.13),(N-.42,N-.1),(z+.022+j*.045,z+.064+j*.045),['white','fabric','cushion','dark','book'][s.r.randrange(5)],bev=.015,seg=2) for j in range(s.r.randrange(2,6))]
            for z in (.08,.29): s.box((a+.02,b-.02),(Y+.1,Y+.12),(z+.01,z+.2),'inside',g='h')
        s.area(((a+b)/2,Y+.13,2.07),((a+b)/2,Y+.42,.6),(w-.1,.05),34,'ffdcb4','A')
    def leaf(i,y,m,kind=''):
        a,b=X0+w*i-.02,X0+w*(i+1)+.02; j=len(s.objs); s.box((a,b),(y,y+.028),(.065,T-.005),m,bev=.003)
        for x in (a,b): s.box((x-.008,x+.008),(y-.006,y+.03),(.065,T-.005),'gold','A',.002); s.box((x-.02,x+.02),(y-.006,y+.03),(.065,T-.005),'chrome','B',.004)
        if m=='wrap': s.box((a,b),(y-.004,y),(1.28,1.29),'gold','A',0)
        for o in s.objs[j:]: o['kind']=kind
    leaf(0,Y-.045,'wrap'); leaf(1,Y+.005,'wrap2'); leaf(2,Y-.045,'wrap','slide'); leaf(3,Y+.005,'wrap2')
    # bed
    i=len(s.objs); s.box((-.95,.95),(-1.05,1.05),(.08,.32),'head',bev=.04,seg=3); s.box((-.92,.92),(-1.03,1.0),(.3,.56),'sheet',bev=.09,seg=5); s.box((-1.1,1.1),(1.05,1.17),(0,1.15),'head',bev=.05,seg=3); s.box((-.96,.96),(-1.06,-.35),(.4,.6),'throw',bev=.05,seg=4)
    for x in (-.46,.46): s.box((x-.36,x+.36),(.55,.85),(.55,.92),'sheet',bev=.13,seg=5); s.box((x-.26,x+.26),(.42,.6),(.56,.88),'cushion',bev=.09,seg=5)
    s.place(i,-1.75,-.75,0,90)
    s.box((-2.95,-2.5),(.5,.95),(.0,.5),'wrap2',bev=.01); s.cyl(-2.72,.72,(.5,.75),.07,'clay',r2=.05); s.cyl(-2.72,.72,(.78,1.0),.15,'lamp',r2=.1); s.point((-2.72,.72,1.15),10); s.box((-1.9,1.6),(-1.9,1.35),(0,.016),'rug',bev=.007)
    i=len(s.objs); s.box((-.35,.35),(-.33,.33),(.18,.42),'fabric',bev=.09,seg=5); s.box((-.36,.36),(.22,.42),(.2,.82),'fabric',bev=.09,seg=5); s.place(i,2.1,-1.3,0,-140); s.pot(2.6,1.35,0,.2,.4,'nero'); s.plant(2.6,1.35,.38,1.1,n=34)
    s.box((-2.97,-3),(-1.5,0),(1.4,2.2),'art'); s.box((-1.0,.6),(-N,-N+.04),(0,2.2),'wrap2')
    spots(s,[(-1.7,1.2),(-.5,1.2),(.7,1.2),(1.9,1.2),(0,-1.2)],H,p=20); s.ball(0,0,2.65,.16,'lamp','B'); s.point((0,0,2.35),45,'f0ead2',.15,'B')
    s.area((W/2+.5,-.4,1.6),(0,0,1),(2.9,2.3),220,'fff1dc'); s.sun((-1,.3,-.62),2.5); s.env(('e6e2d6',.5),('fff4e6',.55))
    s.cam('hero',(.75,-2.3,1.5),(-.1,1.9,1.22),68); s.cam('detail',(-.4,.15,1.45),(.9,1.95,1.25),54); s.cam('b1',(2.3,-1.9,1.5),(-1.2,1.9,1.15),62)
    s.path=[((2.5,-1.7,1.5),(-1.0,1.9,1.2),58),((.5,-2.3,1.5),(0,1.9,1.25),64),((-.6,-.5,1.5),(.9,1.9,1.25),56)]; s.eye=(.6,-.7,1.5); s.slide=-w; return s

def furniture():
    s=Scene('furniture',13); std(s)
    s.mat('wrap',P(t='oldwood',s=1.3,r=.45,b=.3),P(t='calacatta',s=1.9,r=.1)); s.mat('wrap2',P(t='oldlaminate',s=1.4,r=.45),P(t='walnut',s=1.2,r=.36,b=.12)); s.mat('leg',P(t='oldwood',s=1.,r=.5),GOLD); s.mat('knob',BRASS); s.mat('seat',P('7d5b3a',t='fabric',s=.4,r=.95),P('e5dccd',t='fabric',s=.4,r=.95)); s.mat('screen',P('0a0b0d',r=.08))
    W,Dp,H=7.,5.6,2.95; s.room(W,Dp,H,holes={'W':(-2.1,1.4,.05,2.6)}); s.window('W',-W/2,-2.1,1.4,.05,2.6,3); N=Dp/2
    s.box((-1.55,1.05),(-.75,.35),(.71,.75),'wrap',bev=.006); s.box((-1.5,1.0),(-.7,.3),(.66,.71),'wrap',bev=.004)
    for x in (-1.0,.5): s.box((x-.04,x+.04),(-.55,.15),(0,.05),'leg',bev=.004); s.box((x-.04,x+.04),(-.24,-.16),(.05,.66),'leg','A'); [s.box((x-.04,x+.04),(y,y+.08),(0,.66),'leg','B',.012) for y in (-.6,.12)]
    for x in (-1.05,-.25,.55): s.chair(x,.62,0,'seat','leg'); s.chair(x,-1.02,180,'seat','leg')
    # sideboard / tv unit
    x0,x1=-1.9,2.0; s.box((x0,x1),(N-.45,N),(.28,.86),'wrap2',bev=.004); s.box((x0-.02,x1+.02),(N-.47,N),(.86,.89),'wrap',bev=.004); k=6
    for i in range(k): a=x0+(x1-x0)*i/k; b=x0+(x1-x0)*(i+1)/k; s.box((a+.004,b-.004),(N-.45,N-.472),(.29,.85),'wrap2',bev=.003); s.box((b-.02,b-.008) if i%2==0 else (a+.008,a+.02),(N-.47,N-.485),(.32,.82),'gold','A',.002); s.ball(b-.06 if i%2==0 else a+.06,N-.487,.6,.016,'knob','B')
    for x in (x0+.2,x1-.2): s.box((x-.03,x+.03),(N-.4,N-.06),(0,.28),'leg')
    s.quad((-1.0,N-.045,1.18),(1.35,0,0),(0,0,1.35),'art','A'); s.box((-1.02,.37),(N,N-.04),(1.16,2.55),'gold','A'); s.quad((.5,N-.045,1.18),(1.0,0,0),(0,0,1.35),'art','A'); s.box((.48,1.52),(N,N-.04),(1.16,2.55),'gold','A'); s.box((-.9,.9),(N-.02,N-.05),(1.35,2.15),'art','B'); 
    for x,h in ((-1.5,.34),(-1.3,.22)): s.cyl(x,N-.22,(.89,.89+h),.06,'nero','A',r2=.04)
    s.cyl(1.5,N-.22,(.89,1.17),.05,'clay'); s.cyl(1.5,N-.22,(1.2,1.45),.17,'lamp',r2=.12); s.point((1.5,N-.3,1.6),10); shelfdeco(s,.6,N-.22,.89,3)
    s.cyl(-.25,-.2,(.75,1.0),.07,'nero','A',r2=.05); s.plant(-.25,-.2,.98,.55,set='A',n=26); s.ball(.45,-.2,.79,.17,'clay','A',sq=(1,1,.35)); 
    for x in (-1.05,-.25,.55):
        for y in (.1,-.5): s.cyl(x,y,(.752,.762),.125,'white','A',n=36); s.cyl(x,y,(.75,.753),.15,'gold','A',n=36)
    # coffee-side tall cabinet on the right wall
    s.box((3.02,3.5),(-.6,1.4),(.1,2.1),'wrap2',bev=.004); [s.box((3.02,2.998),(y+.004,y+.662),(.11,2.09),'wrap2',bev=.003) for y in (-.6,.067,.733)]; [s.box((2.98,2.998),(y,y+.012),(.7,1.5),'gold','A',.002) for y in (-.03,.12,.76)]; [s.ball(2.985,y,1.1,.017,'knob','B') for y in (0,.12,.78)]
    s.pot(-2.9,2.2,0,.24,.46,'white'); s.plant(-2.9,2.2,.44,1.5,n=40); s.box((-2.1,1.6),(-1.6,1.2),(0,.014),'rug',bev=.006)
    s.tube([(-1.0,-.2,H),(-1.0,-.2,2.02)],.005,'black','A',n=6); s.tube([(.5,-.2,H),(.5,-.2,2.02)],.005,'black','A',n=6); s.box((-1.15,.65),(-.225,-.175),(1.98,2.03),'gold','A'); s.box((-1.13,.63),(-.215,-.185),(1.972,1.982),'led','A',0); s.area((-.25,-.2,1.96),(-.25,-.2,0),(1.75,.06),42,'ffd9a8','A'); s.cyl(-.25,-.2,(2.1,2.4),.26,'lamp','B',r2=.1); s.point((-.25,-.2,2.0),45,'f3e4c0',.12,'B')
    s.box((-1,1),(-N,-N+.05),(0,2.2),'wrap2'); spots(s,[(-1.5,2),(0,2),(1.5,2),(2.4,.4),(0,-2)],H,p=20)
    s.area((-W/2-.5,-.3,1.6),(0,-.3,1),(3.4,2.4),270,'fff1dc'); s.sun((1,.28,-.62),2.6); s.env(('e6e2d6',.5),('fff4e6',.55))
    s.cam('hero',(1.75,-2.35,1.6),(-.35,1.3,.82),64); s.cam('detail',(1.1,-1.0,1.35),(-.5,.5,.72),52); s.cam('b1',(.2,.2,1.35),(1.0,2.8,.8),64)
    s.path=[((2.5,-2.2,1.7),(-.6,1.0,.8),58),((.6,-2.5,1.5),(-.2,1.4,.85),62),((-1.7,-1.9,1.4),(.6,1.6,.8),58)]; s.eye=(1.6,-1.2,1.5); return s

def living():
    s=Scene('living',17); std(s,sky=('sky-haze','sky-dusk'),wall=(P('dbcfb6',t='oldwall',s=4,r=.92),P('efe8dc',t='limewash',s=3,r=.9)),floor=(P('c9b595',t='oldtile',s=2.4,r=.45),P(t='porcelain',s=2.6,r=.13)))
    s.mat('joinery',P(t='walnut',s=1.3,r=.4,b=.12)); s.mat('slat',P(t='walnut',s=1.1,r=.42)); s.mat('screen',P('08090b',r=.07)); s.mat('sofa',P('9c8466',t='fabric',s=.5,r=.95),P('ece5d9',t='fabric',s=.5,r=.95)); s.mat('old',P(t='oldwood',s=1.2,r=.5)); s.mat('table',P(t='oldwood',s=1.2,r=.5),P(t='nero',s=1.4,r=.1))
    W,Dp,H=9.,7.,3.4; s.room(W,Dp,H,holes={'E':(-2.9,2.4,.05,3.05),'S':(-3.2,.6,.05,3.05)}); s.window('E',W/2,-2.9,2.4,.05,3.05,4,size=(44,16.5),back=16,drop=5.5); s.window('S',-Dp/2,-3.2,.6,.05,3.05,3,size=(44,16.5),back=16,drop=5.5); N=Dp/2
    # joinery wall
    s.box((-1.75,1.75),(N,N-.05),(0,H),'nero','A',0)
    for x0,x1 in ((-4.4,-1.75),(1.75,3.2)):
        s.box((x0,x1),(N,N-.03),(0,H),'joinery','A',0)
        if x0<0:
            for i in range(5): z=.55+i*.5; s.box((x0+.1,x1-.12),(N-.03,N-.34),(z,z+.04),'joinery','A',.003,g='h'); s.box((x0+.12,x1-.14),(N-.04,N-.055),(z-.012,z),'led','A',0); s.area(((x0+x1)/2,N-.07,z-.02),((x0+x1)/2,N-.2,0),(2.2,.04),4.5,'ffcb8f','A'); [shelfdeco(s,x0+.45+q*.6,N-.19,z+.04,i*2+q,'A') for q in range(4)] if i<4 else None
            for x in (x0+.1,(x0+x1)/2,x1-.14): s.box((x-.02,x+.02),(N-.03,N-.34),(.5,2.6),'joinery','A',.003)
        else:
            x=x0+.03
            while x<x1: s.box((x,x+.035),(N-.03,N-.075),(0,H),'slat','A',.003); x+=.062
    s.box((-4.4,3.2),(N-.05,N-.5),(.22,.52),'joinery','A',.004,g='h'); s.box((-4.35,3.15),(N-.08,N-.1),(.205,.22),'led','A',0); s.area((-.6,N-.25,.2),(-.6,N-.4,0),(7,.2),14,'ffcb8f','A')
    for x in (-3.15,-1.88,-.6,.67,1.94): s.box((x-.003,x+.003),(N-.495,N-.503),(.225,.515),'gold','A',0)
    s.box((-1.1,1.1),(N-.05,N-.09),(1.05,2.3),'screen','A',.004); s.box((-1.77,-1.74),(N,N-.06),(0,H),'gold','A',0); s.box((1.74,1.77),(N,N-.06),(0,H),'gold','A',0)
    s.box((-.9,.9),(N-.5,N-.05),(0,.5),'old','B',.01); s.box((-.6,.6),(N-.3,N-.2),(.56,1.25),'screen','B',.01); s.box((-.2,.2),(N-.35,N-.15),(.5,.57),'black','B'); s.box((-3.3,-2.3),(N-.35,N),(0,1.9),'old','B',.01); s.box((2.3,2.9),(N-.02,N-.04),(1.5,2.2),'art','B')
    # seating
    s.sofa(0,-1.35,3.2,1.05,'sofa',rot=180); s.sofa(-3.0,.4,2.3,1.0,'sofa',rot=90)
    for x in (-1.1,1.05): s.box((x-.24,x+.24),(-1.42,-1.24),(.5,.88),'cushion',bev=.08,seg=4,rot=8)
    i=len(s.objs); s.box((-.38,.38),(-.36,.36),(.2,.42),'dark',bev=.09,seg=5); s.box((-.39,.39),(.24,.44),(.2,.8),'dark',bev=.09,seg=5); s.place(i,2.6,.5,0,-105)
    s.cyl(-.15,.55,(.3,.36),.58,'table',n=56); s.cyl(-.15,.55,(0,.3),.3,'table','B'); s.cyl(-.15,.55,(.02,.3),.36,'gold','A',n=48); s.cyl(.62,.95,(.22,.27),.36,'stone','A',n=48); s.cyl(.62,.95,(0,.22),.2,'gold','A',n=36); s.box((-.4,-.05),(.45,.7),(.36,.39),'book'); s.box((-.37,-.08),(.47,.68),(.39,.415),'white'); s.cyl(.12,.4,(.36,.56),.06,'clay',r2=.04); s.plant(.12,.4,.55,.4,n=18)
    s.box((-2.4,2.2),(-1.9,2.1),(0,.018),'rug',bev=.008); s.pot(3.7,2.6,0,.28,.55,'nero'); s.plant(3.7,2.6,.52,1.9,n=52); s.pot(-4.0,2.4,0,.26,.5,'white','B')
    s.box((-3.2,2.6),(-2.2,2.3),(H-.12,H-.1),'ceiling','A'); s.box((-3.25,2.65),(-2.25,2.35),(H-.095,H-.08),'led','A',0); s.area((-.3,0,H-.16),(-.3,0,0),(5.5,4),58,'ffdcb0','A')
    for r,z in ((.62,2.5),(.42,2.28)): s.tube([(-.15+r*math.cos(a*math.tau/48),.4+r*math.sin(a*math.tau/48),z) for a in range(49)],.018,'gold','A',n=8); s.tube([(-.15+r*math.cos(a*math.tau/48),.4+r*math.sin(a*math.tau/48),z-.02) for a in range(49)],.012,'led','A',n=6); [s.tube([(-.15+r*math.cos(q),.4+r*math.sin(q),z),(-.15,.4,H-.1)],.003,'gold','A',n=4) for q in (0,2.1,4.2)]
    s.point((-.15,.4,2.3),34,set='A',r=.3); spots(s,[(-3.4,2.7),(-2,2.7),(-.6,2.7),(.9,2.7),(2.4,2.7)],H,p=30); s.ball(0,.3,3.1,.16,'lamp','B'); s.point((0,.3,2.8),70,'f0ead2',.15,'B')
    s.area((W/2+.6,-.2,1.8),(0,0,1),(5,2.9),330,'e9ecec','B'); s.area((-1.3,-N-.6,1.8),(-1,0,1),(3.6,2.9),190,'e9ecec','B'); s.area((W/2+.6,-.2,1.8),(0,0,1),(5,2.9),270,'ffc89a','A'); s.area((-1.3,-N-.6,1.8),(-1,0,1),(3.6,2.9),150,'c9c4e8','A'); s.sun((-1,.22,-.26),3.2,'ffb26b',set='A'); s.env(('d8d6cc',.55),('c9a98f',.4))
    s.cam('hero',(-3.7,-2.6,1.65),(1.2,1.6,1.25),70); s.cam('detail',(-.6,-.1,1.5),(-2.6,3.4,1.3),64); s.cam('joinery',(.9,-2.2,1.5),(-.5,3.4,1.4),72); s.cam('b1',(-2.2,2.4,1.6),(2.8,-1.2,1.1),70)
    s.path=[((-4.0,-3.0,1.9),(1.2,1.5,1.3),62),((-1.6,-2.9,1.6),(1.8,1.6,1.25),64),((.9,-2.4,1.5),(-.3,3.4,1.4),66)]; s.eye=(.2,-.2,1.6); return s

def works():
    s=Scene('works',19); std(s,wall=(P(t='oldplaster',s=2.6,r=.95,b=.4),P('d8c7b0',t='limewash',s=3,r=.85)),floor=(P(t='concrete',s=2.4,r=.8),P('d8c9b0',t='floor',s=1.3,r=.3,b=.1)))
    s.mat('joinery',P(t='smoked',s=1.2,r=.4)); s.mat('copper',P('b87446',r=.35,m=1)); s.mat('pvc',P('d8d6cf',r=.5)); s.mat('sheet',P('b8b6ae',t='fabric',s=1.2,r=1)); s.mat('paint',P('c9a467',r=.3)); s.mat('alu',P('b8bbbd',r=.4,m=1)); s.mat('bulb',P('fff0d0',e=20)); s.mat('sofa',P('ece5d9',t='fabric',s=.5,r=.95)); s.mat('wire',P('a83a2a',r=.5)); s.mat('patch',P('8d8478',t='concrete',s=.8,r=.95)); s.mat('raw',P('9b8d7a',t='concrete',s=1.4,r=.95),P('17161a',r=.4))
    W,Dp,H=6.6,5.2,2.95; s.room(W,Dp,H,holes={'W':(-1.9,1.2,.05,2.55)}); s.window('W',-W/2,-1.9,1.2,.05,2.55,3,curtain=None,frame='raw'); N=Dp/2
    # before: open services
    s.box((1.0,3.1),(N,N-.012),(.2,2.2),'patch','B',0)
    for i,x in enumerate((1.35,1.5,1.9)): s.tube([(x,N-.05,0),(x,N-.05,1.02+i*.12),(x,N-.06,1.05+i*.12),(x+.45,N-.06,1.05+i*.12)],.018,'copper' if i<2 else 'pvc','B'); [s.box((x-.035,x+.035),(N-.09,N-.01),(z,z+.02),'alu','B',.003) for z in (.4,.85)]
    s.tube([(2.7,N-.07,0),(2.7,N-.07,.55),(2.7,N-.12,.6)],.045,'pvc','B')
    for x in (-2.2,-1.1,.2): s.tube([(x,N-.02,H),(x,N-.02,1.25)],.011,'pvc','B',n=8); s.box((x-.05,x+.05),(N-.03,N),(1.15,1.27),'pvc','B',.003); s.tube([(x,N-.03,1.2),(x+.03,N-.09,1.12),(x-.02,N-.12,1.02)],.004,'wire','B',n=5); s.tube([(x+.02,N-.03,1.2),(x-.04,N-.08,1.13),(x+.05,N-.13,1.05)],.004,'copper','B',n=5)
    s.tube([(-.4,.4,H),(-.38,.42,2.5),(-.4,.4,2.1)],.005,'black','B',n=5); s.cyl(-.4,.4,(2.04,2.1),.02,'black','B'); s.ball(-.4,.4,2.0,.04,'bulb','B'); s.point((-.4,.4,1.94),48,'ffd9a0',.05,'B')
    for a,b in ((-1,1),(1,1)):
        s.tube([(-1.9+a*.28,1.0,0),(-1.9+a*.2,1.32,1.75)],.02,'alu','B',n=8); s.tube([(-1.9+a*.28,1.95,0),(-1.9+a*.2,1.45,1.75)],.015,'alu','B',n=8)
    [s.box((-1.9-.25+k*.009,-1.9+.25-k*.009),(1.02+k*.048,1.12+k*.048),(.27*k+.2,.27*k+.225),'alu','B',.002) for k in range(6)]
    s.box((-3,1.2),(.2,2.2),(0,.012),'sheet','B',.004)
    for x,y,m in ((-.9,1.6,'white'),(-.55,1.3,'paint'),(.4,1.8,'white')): s.cyl(x,y,(.012,.3),.13,m,'B',r2=.145); s.cyl(x,y,(.285,.302),.125,'paint','B')
    s.box((.9,1.4),(.6,.95),(0,.3),'raw','B',.01); s.box((1.9,3.0),(.7,1.1),(0,.09),'pvc','B',.004); s.box((1.92,2.98),(.72,1.08),(.09,.18),'pvc','B',.004)
    # after
    s.box((1.0,3.3),(N,N-.02),(0,H),'stone','A',0); s.box((.98,1.0),(N,N-.03),(0,H),'gold','A',0)
    s.box((1.25,3.1),(N-.5,N-.02),(.5,.86),'joinery','A',.004,g='h'); s.box((1.23,3.12),(N-.52,N-.02),(.86,.9),'nero','A',.004); s.box((1.3,3.05),(N-.1,N-.08),(.485,.5),'led','A',0); s.area((2.15,N-.25,.48),(2.15,N-.3,0),(1.7,.2),7,'ffcb8f','A'); s.cyl(2.2,N-.27,(.9,1.02),.18,'white','A',r2=.23,n=44); s.cyl(2.2,N-.27,(1.0,1.022),.2,'white','A',r2=.21,n=44)
    s.tube([(2.2,N-.02,1.22),(2.2,N-.17,1.22),(2.2,N-.25,1.21),(2.2,N-.26,1.17)],.013,'gold','A'); s.cyl(2.2,1.22,(N-.035,N-.02),.035,'gold','A',axis='y'); [s.cyl(2.2+d,1.22,(N-.075,N-.02),.02,'gold','A',axis='y') for d in (-.15,.15)]
    s.box((1.75,2.65),(N-.02,N-.04),(1.45,2.35),'mirror','A',.002); s.box((1.72,2.68),(N-.02,N-.032),(1.42,2.38),'led','A',0); s.point((2.2,N-.4,1.9),9,set='A',r=.2)
    for x,z in ((2.85,2.0),(2.98,1.8)): pass
    s.sofa(-1.3,1.75,2.6,1.0,'sofa',set='A'); [s.box((x-.23,x+.23),(1.62,1.8),(.5,.88),'cushion','A',.08,seg=4) for x in (-2.1,-.5)]; s.cyl(-1.3,.45,(.3,.35),.5,'nero','A',n=48); s.cyl(-1.3,.45,(0,.3),.28,'gold','A',n=40); s.box((-2.9,.5),(-.6,2.3),(0,.016),'rug','A',.007)
    for x in (-2.75,.35): s.cyl(x,N-.09,(1.5,1.86),.05,'gold','A'); s.cyl(x,N-.09,(1.54,1.82),.0515,'lamp','A'); s.point((x,N-.2,2.0),11,set='A'); s.point((x,N-.2,1.38),11,set='A')
    s.box((-3.1,.8),(N-.32,N-.3),(H-.16,H),'ceiling','A',0); s.box((-3.1,.8),(N-.28,N-.26),(H-.12,H-.1),'led','A',0); s.area((-1.15,N-.15,H-.1),(-1.15,N-.02,1.2),(3.8,.1),26,'ffd09a','A')
    for x,y,z in ((-1.55,.45,2.0),(-1.25,.6,2.2),(-1.05,.35,1.85)): s.tube([(x,y,H),(x,y,z+.1)],.004,'black','A',n=5); s.ball(x,y,z,.09,'lamp','A'); s.cyl(x,y,(z+.07,z+.13),.03,'gold','A'); s.point((x,y,z-.14),13,set='A')
    s.box((.62,.7),(N,N-.008),(1.1,1.18),'gold','A',.002); s.quad((-1.85,N-.035,1.1),(1.1,0,0),(0,0,1.1),'art','A'); s.box((-1.87,-.73),(N,N-.03),(1.08,2.22),'gold','A')
    s.pot(-2.85,1.2,0,.0,0,'white') if 0 else None; s.pot(.75,1.95,0,.2,.42,'nero','A'); s.plant(.75,1.95,.4,1.2,set='A',n=36); s.box((-1,1),(-N,-N+.05),(0,2.2),'raw')
    spots(s,[(1.6,1.8),(2.7,1.8),(-1.3,-1),(1.3,-.6)],H,p=20); s.area((-W/2-.5,-.3,1.6),(0,.4,1),(3,2.3),170,'fff1dc'); s.sun((1,.3,-.62),1.7); s.env(('dcdad2',.45),('fff4e6',.5))
    s.cam('hero',(.35,-2.3,1.5),(.0,2.6,1.3),72); s.cam('electrical',(-.2,-.75,1.45),(-1.5,2.5,1.55),58); s.cam('plumbing',(1.5,.75,1.45),(2.25,2.6,1.15),58); s.cam('painting',(.9,-1.6,1.5),(-1.6,2.6,1.35),58); s.cam('b1',(-2.4,-1.6,1.5),(1.4,2.4,1.2),64)
    s.path=[((-2.4,-1.9,1.55),(.8,2.6,1.3),58),((.1,-2.2,1.45),(-.4,2.6,1.4),66),((1.0,-.5,1.45),(1.9,2.6,1.25),58)]; s.eye=(-.1,-1.,1.5); return s

def villa():
    s=Scene('villa',23); std(s)
    s.mat('sky',P(t='sky-haze',e=1.1),P(t='sky-dusk',e=1.5)); s.mat('render',P(t='oldplaster',s=4.5,r=.95),P('f3ece1',t='limewash',s=4,r=.85)); s.mat('clad',P('d2b98f',t='oldplaster',s=3.5,r=.95),P(t='walnut',s=1.6,r=.5)); s.mat('stoneclad',P('b9a88c',t='concrete',s=2.5,r=.9),P(t='travertine',s=2.4,r=.5)); s.mat('frame2',P('a9a79e',r=.5,m=.6),P('17161a',r=.35)); s.mat('pane',P('38403f',r=.12),P(t='glow',s=1.,e=1.15)); s.mat('lawn',P(t='dry',s=4,r=1),P(t='grass',s=2.6,r=1)); s.mat('deck',P(t='oldtile',s=2.,r=.7),P(t='porcelain',s=2.4,r=.45)); s.mat('basin',P('a8c3c0',t='oldtile',s=1.4,r=.7),P('4fb0b5',t='porcelain',s=1.,r=.4)); s.mat('water',P(t='water',s=2.2,r=.04,coat=1)); s.mat('murk',P('5d6b45',r=.2)); s.mat('hedge',P('8d7d4d',t='dry',s=1,r=1),P('6f8f4a',t='grass',s=.8,r=1)); s.mat('leaf',P('8a7f45',r=.7),P('49702f',r=.5)); s.mat('leafA',P('4d7a34',r=.5)); s.mat('blade',P('5f8f34',r=.6)); s.mat('wood',P(t='walnut',s=1.2,r=.5)); s.mat('rust',P('8a5a3a',t='concrete',s=.6,r=.9))
    # ground around pool: pool x -5..1.4, y -7.6..-4.4
    px0,px1,py0,py1=-5.2,1.6,-7.8,-4.6; G=(-15,15,-14,14)
    def ring(m,a,b,c,d,z,t=.12,**k): s.box((a,px0),(c,d),(z-t,z),m,bev=0,g='0',**k); s.box((px1,b),(c,d),(z-t,z),m,bev=0,g='0',**k); s.box((px0,px1),(c,py0),(z-t,z),m,bev=0,g='0',**k); s.box((px0,px1),(py1,d),(z-t,z),m,bev=0,g='0',**k)
    ring('lawn',*G,0,t=.2); ring('deck',px0-1.3,px1+2.8,py0-.9,-2.,.05,t=.05)
    s.box((px0-.02,px1+.02),(py0-.02,py1+.02),(-1.45,-1.35),'basin',bev=0)
    for a,b,c,d in ((px0-.1,px0,py0,py1),(px1,px1+.1,py0,py1),(px0,px1,py0-.1,py0),(px0,px1,py1,py1+.1)): s.box((a,b),(c,d),(-1.4,.04),'basin',bev=0)
    for a,b,c,d in ((px0-.3,px0,py0-.3,py1+.3),(px1,px1+.3,py0-.3,py1+.3),(px0,px1,py0-.3,py0),(px0,px1,py1,py1+.3)): s.box((a,b),(c,d),(.05,.09),'stoneclad',bev=.01)
    s.box((px0,px1),(py0,py1),(-.16,-.08),'water','A',0,g='0'); s.cyl(-2.4,-6.2,(-1.35,-1.33),1.1,'murk','B'); [s.box((px0+.1+k*.0,px0+.3+k*.32),(py0+.4,py0+1.6),(-1.35,-.35-k*.33),'basin',bev=0) for k in range(3)]
    # house
    s.box((-5.6,5.4),(-1.6,5),(.0,.14),'deck',bev=0); s.box((-5.2,2.4),(0,5),(.14,3.3),'render',bev=0,g='0'); s.box((2.4,5.2),(-.9,5),(.14,6.9),'stoneclad',bev=0,g='0'); s.box((-4.2,2.4),(-.7,5),(3.62,6.55),'clad',bev=0,g='0'); s.box((-5.6,2.4),(-1.7,5),(3.3,3.62),'render',bev=.01,g='0'); s.box((-4.5,2.4),(-1.1,5),(6.55,6.8),'render',bev=.01,g='0'); s.box((2.3,5.3),(-1.,5),(6.9,7.05),'render',bev=.01)
    def win(x0,x1,z0,z1,y,n):
        t=.06; [s.quad((x0+(x1-x0)*i/n,y-.03,z0),((x1-x0)/n,0,0),(0,0,z1-z0),'pane') for i in range(n)]; s.box((x0-.04,x1+.04),(y-.09,y),(z1,z1+t),'frame2'); s.box((x0-.04,x1+.04),(y-.09,y),(z0-t,z0),'frame2')
        for i in range(n+1): x=x0+(x1-x0)*i/n; s.box((x-t/2,x+t/2),(y-.09,y),(z0,z1),'frame2')
    win(-4.7,1.9,.2,2.95,0,5); win(-3.6,-.4,3.95,6.2,-.7,3); win(.3,1.9,3.95,6.2,-.7,1); win(3.1,4.5,3.2,6.3,-.9,1); win(3.1,4.5,.2,2.6,-.9,1)
    # after extras: fins, balcony glass, pergola, soffit lights
    x=-.32
    while x<.28: s.box((x,x+.06),(-.82,-.7),(3.62,6.55),'wood','A',.004); x+=.12
    x=1.98
    while x<2.38: s.box((x,x+.06),(-.82,-.7),(3.62,6.55),'wood','A',.004); x+=.12
    s.box((-5.55,2.35),(-1.68,-1.66),(3.62,4.5),'pane2','A',0) if 0 else None; s.box((-5.6,2.4),(-1.72,-1.7),(3.36,3.4),'led','A',0); s.box((-5.6,2.4),(-1.68,-1.65),(4.45,4.5),'frame2'); [s.box((-5.6+i*.4,-5.585+i*.4),(-1.67,-1.655),(3.62,4.45),'frame2',bev=0) for i in range(21)]
    for i in range(6): X=-4.9+i*1.3; s.cyl(X,-.8,(3.285,3.3),.06,'lamp','A',n=14); s.point((X,-.8,3.1),24,set='A')
    for X in (-3.8,-1.6,.8): s.point((X,-1.4,1.5),18,'ffc98a',.4,'A')
    s.area((-1.4,-.5,1.6),(-1.4,-5,0),(6.4,2.6),150,'ffc685','A'); s.area((-2,-1.1,5.1),(-2,-6,0),(3,2.2),55,'ffc685','A')
    for x in (6.0,10.4):
        for y in (-5.6,-2.4): s.box((x,x+.12),(y,y+.12),(0,2.7),'frame2','A')
    s.box((5.95,10.55),(-5.65,-5.53),(2.6,2.75),'frame2','A'); s.box((5.95,10.55),(-2.43,-2.31),(2.6,2.75),'frame2','A'); [s.box((6.05+i*.33,6.11+i*.33),(-5.6,-2.3),(2.62,2.74),'wood','A',.003) for i in range(14)]; s.box((5.7,10.8),(-6.,-2.),(0,.06),'deck','A'); s.sofa(8.3,-2.95,3.2,1.,'fabric',set='A'); s.cyl(8.3,-4.4,(.0,.42),.5,'nero','A',n=36); s.point((8.3,-4,2.4),30,set='A')
    # loungers
    for x in (2.6,3.7):
        i=len(s.objs); s.box((-.35,.35),(-1,.35),(.25,.36),'fabric','A',.04,seg=3); s.box((-.36,.36),(-1.02,1),(.18,.25),'wood','A'); o=s.box((-.35,.35),(0,.75),(0,.1),'fabric','A',.04,seg=3); o.data.transform(Matrix.Translation((0,.32,.3))@Matrix.Rotation(math.radians(38),4,'X')); s.place(i,x,-6.3,.05,0)
    s.box((3.05,3.3),(-6.5,-6.2),(.05,.45),'nero','A'); s.box((2.3,3.0),(-6.6,-5),(.05,.35),'rust','B',.02); 
    # garden
    [s.box((4.7+k*.0,6.3),(-13+k*1.1,-12.1+k*1.1),(0,.05),'stoneclad','A',.01) for k in range(6)]; [s.box((-15,-14.6),(y,y+3.9),(0,1.5),'hedge',bev=.06,seg=2,kind='') for y in range(-14,12,4)]; s.box((-14.6,-5.8),(4,4.6),(0,1.9),'hedge',bev=.06,seg=2); s.box((5.4,15),(4,4.6),(0,1.9),'hedge',bev=.06,seg=2); s.box((-15.4,-15.2),(-14,14),(0,2.6),'render',bev=0); s.box((15,15.2),(-14,14),(0,2.6),'render',bev=0)
    for x,y,h in ((-8.6,-2.4,6.2),(-10.8,1.2,7.4),(7.6,1.2,7.2)): s.palm(x,y,h)
    for x,y,h in ((-8.2,-7.6,5.2),(11.8,-7,6.0),(12.6,-1.2,7.6)): s.palm(x,y,h,'A','leafA')
    for x in (-7.2,-6.4,-9.4): s.plant(x,-3.4+.2*x%1,0,.9,'leafA','A',n=36,spread=.9); s.plant(x+.4,-1.0,0,1.1,'leafA','A',n=36,spread=.9)
    for x in (-5.0,2.75): s.pot(x+.0,-1.2,.14,.3,.6,'nero','A'); s.plant(x,-1.2,.7,1.1,'leafA','A',n=34)
    for x,y in ((-7.4,-4),(6.6,-5),(9.4,-8),(-10,-6)): s.plant(x,y,0,.5,'leaf','B',n=14,spread=1.2)
    s.box((3.4,4.2),(-1.35,-.95),(.14,.9),'rust','B',.02); s.tube([(2.45,-.05,6.5),(2.35,-.8,6.4),(2.35,-.78,.2)],.05,'rust','B',n=8)
    # still-only grass blades
    bm=bmesh.new(); r=s.r
    for i in range(85000):
        x=r.uniform(-14,14); y=-13.8+(r.random()**1.6)*13; 
        if px0-1.35<x<px1+2.85 and py0-.95<y<-1.6 or 5.6<x<10.9 and -6.1<y<-1.9 or 4.6<x<6.4 and y<-6.5 or y>-1.7 and -5.7<x<5.5: continue
        a=r.random()*6.28; h=r.uniform(.05,.12); w=.011; q=(math.cos(a)*w,math.sin(a)*w); bm.faces.new([bm.verts.new(v) for v in ((x-q[0],y-q[1],0),(x+q[0],y+q[1],0),(x+r.uniform(-.05,.05),y+r.uniform(-.05,.05),h))])
    s.add(bm,'blade','A',kind='stillonly')
    s.dome(52,-9,40,'sky',-40,220,1.)
    s.sun((.55,.6,-.75),2.6,'f4eedd',6,'B'); s.sun((.62,.62,-.36),3.4,'ffc894',2,'A'); s.env(('c9ccc8',1.0),('b9b2c4',.95)); s.point((-2,-6.2,-.9),60,'8ff3ee',.4,'A')
    s.cam('hero',(5.6,-13.4,2.5),(-.7,-1.5,2.5),58); s.cam('pool',(-7.4,-10.6,1.9),(-.4,-3.4,1.3),62); s.cam('landscape',(11.6,-11.8,2.2),(3.4,-2.2,2.0),60); s.cam('b1',(-9.2,-12.6,3.4),(.6,-1,2.5),56)
    s.path=[((12.5,-13.2,5.2),(-.6,-1,2.6),50),((3.5,-13.6,2.3),(-.9,-1,2.6),56),((-8,-11.2,2.4),(.2,-2,2.2),56)]; s.pathPool=[((-9,-11.2,1.5),(-1,-4.4,.8),56),((-5.5,-11,1.3),(-.8,-4.8,.9),58),((2.4,-10.6,1.4),(-2.6,-4.6,.9),56)]; s.eye=(4.6,-9.6,1.7); return s
ALL=dict(kitchen=kitchen,doors=doors,washroom=washroom,wardrobe=wardrobe,furniture=furniture,living=living,works=works,villa=villa)
