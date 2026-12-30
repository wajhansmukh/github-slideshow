"""Tiny parametric scene kit on top of Blender: every scene has a shared set (S), a
before-only set (B) and an after-only set (A). The same description drives the
path-traced stills and the light-baked GLB used by the live 3D viewer."""
import bpy, bmesh, math, os, json, random, warnings
from mathutils import Vector, Matrix
warnings.filterwarnings('ignore')
ROOT=os.path.abspath(os.path.join(os.path.dirname(__file__),'..','..')); TEX=f'{ROOT}/public/textures'
D=bpy.data; C=bpy.context
def lin(h): 
    v=[int(h[i:i+2],16)/255 for i in (0,2,4)]; return tuple((c/12.92 if c<=.04045 else ((c+.055)/1.055)**2.4) for c in v)+(1,)
def soft(h,k=.45): return tuple(c+(1-c)*k for c in lin(h)[:3])
def P(c='ffffff',t=None,s=1.,r=.5,m=0.,e=0.,o=1.,b=0.,coat=0.): return dict(c=c,t=t,s=s,r=r,m=m,e=e,o=o,b=b,coat=coat)
GOLD=P('c9a467',r=.24,m=1); BRASS=P('9a7b3f',r=.5,m=1); CHROME=P('b9b9b6',r=.35,m=1); BLACK=P('17161a',r=.38); WHITE=P('f3efe8',r=.55)
class Scene:
    def __init__(s,id,seed=1):
        bpy.ops.wm.read_factory_settings(use_empty=True); s.id=id; s.sc=bpy.context.scene; s.mats={}; s.spec={}; s.objs=[]; s.lights=[]; s.r=random.Random(seed); s.cams={}; s.world={}
        w=D.worlds.new('w'); s.sc.world=w; w.use_nodes=True
        for n,k in dict(white=WHITE,black=BLACK,gold=GOLD,chrome=CHROME,ceiling=P('f6f3ee',r=.9)).items(): s.mat(n,k)
    def mat(s,name,b,a=None): s.spec[name]=(b,a or b); return name
    def _build(s,name,p):
        k=json.dumps(p); key=f'{name}|{k}'
        if key in s.mats: return s.mats[key]
        m=D.materials.new(name); m.use_nodes=True; nt=m.node_tree; bs=nt.nodes['Principled BSDF']; I=bs.inputs
        I['Roughness'].default_value=p['r']; I['Metallic'].default_value=p['m']; I['Alpha'].default_value=p['o']; I['Coat Weight'].default_value=p['coat']; I['Coat Roughness'].default_value=.08
        col=lin(p['c']); I['Base Color'].default_value=col
        if p['t']:
            uv=nt.nodes.new('ShaderNodeUVMap'); uv.uv_map='UV0'; mp=nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value=(1/p['s'],1/p['s'],1); im=nt.nodes.new('ShaderNodeTexImage')
            im.image=D.images.load(f"{TEX}/{p['t']}.webp",check_existing=True); mx=nt.nodes.new('ShaderNodeVectorMath'); mx.operation='MULTIPLY'; mx.inputs[1].default_value=col[:3]
            nt.links.new(uv.outputs[0],mp.inputs[0]); nt.links.new(mp.outputs[0],im.inputs[0]); nt.links.new(im.outputs[0],mx.inputs[0]); nt.links.new(mx.outputs[0],I['Base Color']); src=mx.outputs[0]
            if p['b']:
                bu=nt.nodes.new('ShaderNodeBump'); bu.inputs['Strength'].default_value=p['b']; bu.inputs['Distance'].default_value=.004; nt.links.new(im.outputs[0],bu.inputs['Height']); nt.links.new(bu.outputs[0],I['Normal'])
        if p['e']:
            I['Emission Strength'].default_value=p['e']; I['Emission Color'].default_value=col
            if p['t']: nt.links.new(src,I['Emission Color'])
            if p['t']: I['Base Color'].default_value=(0,0,0,1); nt.links.remove(I['Base Color'].links[0])
        s.mats[key]=m; return m
    def add(s,bm,mat,set='S',uv='box',g='v',smooth=False,kind='',scale=None):
        me=D.meshes.new(mat); lay=bm.loops.layers.uv.get('UV0') or bm.loops.layers.uv.new('UV0'); ox,oy=s.r.random()*3,s.r.random()*3; bm.normal_update()
        if uv=='box':
            for f in bm.faces:
                n=f.normal; ax=max(range(3),key=lambda i:abs(n[i]))
                for l in f.loops:
                    c=l.vert.co; u,v=((c.y,c.z) if ax==0 else (c.x,c.z) if ax==1 else (c.x,c.y))
                    if g=='h': u,v=v,u
                    l[lay].uv=(u+ox,v+oy) if g!='0' else (u,v)
        for f in bm.faces: f.smooth=smooth
        bm.to_mesh(me); bm.free(); o=D.objects.new(mat,me); s.sc.collection.objects.link(o); o['mat']=mat; o['set']=set; o['kind']=kind; me.materials.append(s._build(mat,s.spec[mat][1])); s.objs.append(o); return o
    def box(s,x,y,z,mat,set='S',bev=.004,g='v',seg=1,rot=0,kind='',skip=()):
        x0,x1=sorted(x); y0,y1=sorted(y); z0,z1=sorted(z); bm=bmesh.new(); bmesh.ops.create_cube(bm,size=1); d=(x1-x0,y1-y0,z1-z0)
        for v in bm.verts: v.co=Vector((v.co.x*d[0],v.co.y*d[1],v.co.z*d[2]))
        b=min(bev,min(d)*.49)
        if b>0: bmesh.ops.bevel(bm,geom=bm.edges[:],offset=b,segments=seg,profile=.5,affect='EDGES')
        if skip: bm.normal_update(); bmesh.ops.delete(bm,geom=[f for f in bm.faces if any(f.normal.dot(Vector(q))>.99 for q in skip)],context='FACES')
        M=Matrix.Translation(((x0+x1)/2,(y0+y1)/2,(z0+z1)/2))@Matrix.Rotation(math.radians(rot),4,'Z'); bm.transform(M)
        return s.add(bm,mat,set,g=g,smooth=seg>1,kind=kind)
    def cyl(s,x,y,z,r,mat,set='S',r2=None,n=28,axis='z',kind=''):
        z0,z1=z; bm=bmesh.new(); bmesh.ops.create_cone(bm,cap_ends=True,segments=n,radius1=r,radius2=r if r2 is None else r2,depth=z1-z0); bm.transform(Matrix.Translation((0,0,(z0+z1)/2)))
        if axis=='x': bm.transform(Matrix.Rotation(math.pi/2,4,'Y'))
        if axis=='y': bm.transform(Matrix.Rotation(-math.pi/2,4,'X'))
        bm.transform(Matrix.Translation((x,y,0) if axis=='z' else (0,y,x) if axis=='x' else (x,0,y)))
        o=s.add(bm,mat,set,kind=kind)
        for f in o.data.polygons: f.use_smooth=len(f.vertices)==4
        return o
    def ball(s,x,y,z,r,mat,set='S',sq=(1,1,1),n=20,kind=''):
        bm=bmesh.new(); bmesh.ops.create_uvsphere(bm,u_segments=n,v_segments=n//2,radius=r); bm.transform(Matrix.Translation((x,y,z))@Matrix.Diagonal((*sq,1))); return s.add(bm,mat,set,smooth=True,kind=kind)
    def tube(s,pts,r,mat,set='S',n=10,kind=''):
        bm=bmesh.new(); rings=[]; pts=[Vector(p) for p in pts]; up=None
        for i,p in enumerate(pts):
            t=(pts[min(i+1,len(pts)-1)]-pts[max(i-1,0)]).normalized(); up=(Vector((0,0,1)) if abs(t.z)<.9 else Vector((1,0,0))) if up is None else up; a=t.cross(up).normalized(); b=a.cross(t).normalized(); up=b; rr=r[i] if isinstance(r,(list,tuple)) else r
            rings.append([bm.verts.new(p+(a*math.cos(k/n*math.tau)+b*math.sin(k/n*math.tau))*rr) for k in range(n)])
        for A,B in zip(rings,rings[1:]):
            for k in range(n): bm.faces.new((A[k],A[(k+1)%n],B[(k+1)%n],B[k]))
        bm.faces.new(rings[0][::-1]); bm.faces.new(rings[-1]); bmesh.ops.recalc_face_normals(bm,faces=bm.faces); return s.add(bm,mat,set,smooth=True,kind=kind)
    def quad(s,o,u,v,mat,set='S',kind=''):
        bm=bmesh.new(); lay=bm.loops.layers.uv.new('UV0'); o,u,v=map(Vector,(o,u,v)); f=bm.faces.new([bm.verts.new(p) for p in (o,o+u,o+u+v,o+v)])
        for l,c in zip(f.loops,((0,0),(1,0),(1,1),(0,1))): l[lay].uv=c
        return s.add(bm,mat,set,uv='keep',kind=kind)
    # ------- furniture kit
    def plant(s,x,y,z,h,mat='leaf',set='S',n=34,spread=.55):
        bm=bmesh.new()
        for i in range(n):
            a=s.r.random()*math.tau; L=h*s.r.uniform(.6,1); lean=s.r.uniform(.15,1)*spread; w=.05*h+.012; d=Vector((math.cos(a),math.sin(a),0)); q=Vector((-d.y,d.x,0)); prev=None
            for k in range(6):
                t=k/5; p=Vector((x,y,z))+d*(lean*L*t**1.6)+Vector((0,0,L*(t-.28*lean*t*t*1.6))); ww=w*math.sin(math.pi*min(1,.12+t*.88))+.002; A=bm.verts.new(p-q*ww); B=bm.verts.new(p+q*ww+Vector((0,0,.012*h)))
                if prev: bm.faces.new((prev[0],A,B,prev[1]))
                prev=(A,B)
        return s.add(bm,mat,set,smooth=True,kind='leaf')
    def pot(s,x,y,z,r,h,mat,set='S'): return s.cyl(x,y,(z,z+h),r*.78,mat,set,r2=r)
    def palm(s,x,y,h,set='S',mat='leaf',n=15,L=2.1):
        lean=s.r.uniform(-.25,.25); top=(x+lean,y,h); s.tube([(x+lean*(k/6)**2,y,h*k/6) for k in range(7)],[.17,.14,.13,.12,.115,.11,.13],'trunk',set,n=9); bm=bmesh.new(); c=Vector(top)
        for i in range(n):
            a=i/n*math.tau+s.r.uniform(-.15,.15); el=s.r.uniform(-.1,.95); d=Vector((math.cos(a),math.sin(a),0)); q=Vector((-d.y,d.x,0)); l=L*s.r.uniform(.85,1.1); pr=None
            def at(t): return c+d*(l*t*math.cos(el*.6))+Vector((0,0,l*(math.sin(el)*t-.75*t*t)))
            for k in range(1,17):
                t=k/16; p=at(t); w=.62*math.sin(math.pi*(t*.86+.1))*.8+.05
                for sg in (-1,1):
                    tip=p+q*sg*w+d*.22*w+Vector((0,0,-.34*w)); e=at(t+.03); bm.faces.new([bm.verts.new(v) for v in (p,e,tip)])
        s.add(bm,mat,set,kind='leaf')
    def sofa(s,x,y,w,d,mat,rot=0,set='S'):
        i=len(s.objs); s.box((-w/2,w/2),(-d/2,d/2),(.1,.3),mat,set,.05,seg=3); s.box((-w/2,w/2),(d/2-.24,d/2),(.2,.78),mat,set,.08,seg=4)
        for k in (-1,1): s.box((k*w/2,k*(w/2-.2)),(-d/2,d/2),(.18,.58),mat,set,.07,seg=4)
        n=max(1,round((w-.4)/.85)); cw=(w-.4)/n
        for k in range(n): X=-w/2+.2+k*cw; s.box((X+.01,X+cw-.01),(-d/2-.02,d/2-.22),(.28,.47),mat,set,.06,seg=4); s.box((X+.03,X+cw-.03),(d/2-.42,d/2-.2),(.45,.83),mat,set,.09,seg=4)
        s.place(i,x,y,0,rot)
    def chair(s,x,y,rot,mat,leg='black',set='S',seat=.46,back=.36):
        i=len(s.objs); s.box((-.24,.24),(-.24,.22),(seat-.07,seat+.02),mat,set,.035,seg=3); 
        if back: s.box((-.24,.24),(.19,.26),(seat+.04,seat+back),mat,set,.033,seg=3)
        for a in (-1,1):
            for b in (-1,1): s.tube([(a*.2,b*.19,seat-.06),(a*.225,b*.215,0)],.011,leg,set,n=6)
        s.place(i,x,y,0,rot)
    def place(s,i,x,y,z=0,rot=0):
        M=Matrix.Translation((x,y,z))@Matrix.Rotation(math.radians(rot),4,'Z')
        for o in s.objs[i:]: o.data.transform(M)
    def room(s,w,d,h,floor='floor',wall='wall',holes={}):
        """holes: side -> (lo,hi,zlo,zhi) opening"""
        T=.18; s.box((-w/2-T,w/2+T),(-d/2-T,d/2+T),(-.1,0),floor,bev=0,skip=((0,0,-1),(1,0,0),(-1,0,0),(0,1,0),(0,-1,0))); s.box((-w/2-T,w/2+T),(-d/2-T,d/2+T),(h,h+.1),'ceiling',bev=0,skip=((0,0,1),(1,0,0),(-1,0,0),(0,1,0),(0,-1,0)))
        for side in 'NSEW':
            L=(w if side in 'NS' else d)/2
            def seg(a,b,z0,z1):
                if b-a<.01 or z1-z0<.01: return
                if side=='N': s.box((a,b),(d/2,d/2+T),(z0,z1),wall,bev=0,g='0',skip=((0,1,0),(0,0,1) if z1>=h else (0,1,0),(0,0,-1) if z0<=0 else (0,1,0)))
                if side=='S': s.box((a,b),(-d/2-T,-d/2),(z0,z1),wall,bev=0,g='0',skip=((0,-1,0),(0,0,1) if z1>=h else (0,-1,0),(0,0,-1) if z0<=0 else (0,-1,0)))
                if side=='E': s.box((w/2,w/2+T),(a,b),(z0,z1),wall,bev=0,g='0',skip=((1,0,0),(0,0,1) if z1>=h else (1,0,0),(0,0,-1) if z0<=0 else (1,0,0)))
                if side=='W': s.box((-w/2-T,-w/2),(a,b),(z0,z1),wall,bev=0,g='0',skip=((-1,0,0),(0,0,1) if z1>=h else (-1,0,0),(0,0,-1) if z0<=0 else (-1,0,0)))
            if side in holes: 
                a,b,z0,z1=holes[side]; seg(-L,a,0,h); seg(b,L,0,h); seg(a,b,z1,h); seg(a,b,0,z0)
            else: seg(-L,L,0,h)
    def window(s,side,at,a,b,z0,z1,n=2,frame='black',curtain='curtain',back=9,mat='sky',size=(30,11),drop=2.9):
        t=.05
        def bx(p,q,zz,yy=(.02,.1)):
            if side in 'NS': k=1 if side=='N' else -1; s.box((p,q),(at+k*yy[0],at+k*yy[1]),zz,frame,bev=.003)
            else: k=1 if side=='E' else -1; s.box((at+k*yy[0],at+k*yy[1]),(p,q),zz,frame,bev=.003)
        bx(a,b,(z0,z0+t)); bx(a,b,(z1-t,z1))
        for i in range(n+1): p=a+(b-a)*i/n; bx(max(a,p-t/2),min(b,p+t/2) if i<n else b,(z0,z1))
        if curtain:
            for lo,hi in ((a-.32,a+.12),(b-.12,b+.32)):
                m=26; ln=[(lo+(hi-lo)*i/m,.075*math.sin(i*1.9)*(.7+.3*math.sin(i*.7))) for i in range(m+1)]; bm=bmesh.new(); k=1 if side in 'NE' else -1; rows=[]
                for zz in (.03,z1+.18): rows.append([bm.verts.new((u,at-k*(.13+v*.6),zz) if side in 'NS' else (at-k*(.13+v*.6),u,zz)) for u,v in ln])
                for i in range(m): bm.faces.new((rows[0][i],rows[0][i+1],rows[1][i+1],rows[1][i]))
                s.add(bm,curtain,smooth=True)
        W,H=size; c=(a+b)/2
        if side=='N': s.quad((c-W/2,at+back,-drop),(W,0,0),(0,0,H),mat,kind='sky')
        if side=='S': s.quad((c+W/2,at-back,-drop),(-W,0,0),(0,0,H),mat,kind='sky')
        if side=='E': s.quad((at+back,c+W/2,-drop),(0,-W,0),(0,0,H),mat,kind='sky')
        if side=='W': s.quad((at-back,c-W/2,-drop),(0,W,0),(0,0,H),mat,kind='sky')
    # ------- lights
    def area(s,pos,aim,size,power,col='ffffff',set='S'):
        l=D.lights.new('a','AREA'); l.shape='RECTANGLE'; l.size,l.size_y=size; l.energy=power; l.color=soft(col); o=D.objects.new('a',l); o.location=pos; o.rotation_euler=(Vector(aim)-Vector(pos)).to_track_quat('-Z','Y').to_euler(); o.visible_camera=False; o['set']=set; s.sc.collection.objects.link(o); s.lights.append(o)
        o.visible_glossy=max(size)>1.2
    def point(s,pos,power,col='ffd9a8',r=.05,set='S'):
        l=D.lights.new('p','POINT'); l.energy=power; l.color=soft(col); l.shadow_soft_size=r; o=D.objects.new('p',l); o.location=pos; o['set']=set; o.visible_camera=False; o.visible_glossy=False; s.sc.collection.objects.link(o); s.lights.append(o)
    def dome(s,R,z0,z1,mat,a0=-20,a1=200,rep=1.):
        bm=bmesh.new(); lay=bm.loops.layers.uv.new('UV0'); n=48; pr=None
        for i in range(n+1):
            t=i/n; a=math.radians(a1+(a0-a1)*t); q=(bm.verts.new((R*math.cos(a),R*math.sin(a),z0)),bm.verts.new((R*math.cos(a),R*math.sin(a),z1)),t)
            if pr:
                f=bm.faces.new((pr[0],q[0],q[1],pr[1]))
                for l,c in zip(f.loops,((pr[2],0),(q[2],0),(q[2],1),(pr[2],1))): l[lay].uv=(c[0]*rep,c[1])
            pr=q
        return s.add(bm,mat,uv='keep',kind='sky')
    def sun(s,d,power,col='fff0d8',ang=1.2,set='S'):
        l=D.lights.new('s','SUN'); l.energy=power; l.color=lin(col)[:3]; l.angle=math.radians(ang); o=D.objects.new('s',l); o.rotation_euler=Vector(d).to_track_quat('-Z','Y').to_euler(); o['set']=set; s.sc.collection.objects.link(o); s.lights.append(o)
    def env(s,b,a=None): s.world=dict(B=b,A=a or b) # (hex,strength)
    def state(s,st):
        for o in s.objs:
            o.hide_render=o['set'] not in ('S',st)
            o.data.materials[0]=s._build(o['mat'],s.spec[o['mat']][0 if st=='B' else 1])
            if o['kind']=='sky': o.visible_shadow=False; o.visible_diffuse=False
        for l in s.lights: l.hide_render=l['set'] not in ('S',st)
        c,k=s.world[st]; bg=s.sc.world.node_tree.nodes['Background']; bg.inputs[0].default_value=lin(c); bg.inputs[1].default_value=k
    def cam(s,name,pos,aim,fov=60,**k): s.cams[name]=dict(p=pos,t=aim,f=fov,**k)
    def setcam(s,c):
        if 'cam' in D.objects: o=D.objects['cam']
        else: o=D.objects.new('cam',D.cameras.new('cam')); s.sc.collection.objects.link(o); s.sc.camera=o
        o.location=c['p']; o.rotation_euler=(Vector(c['t'])-Vector(c['p'])).to_track_quat('-Z','Y').to_euler(); o.data.type='PERSP'; o.data.angle=math.radians(c['f']); o.data.clip_start=.02; return o
    def engine(s,spp):
        S=s.sc; S.render.engine='CYCLES'; S.cycles.samples=spp; S.cycles.use_denoising=True; S.cycles.max_bounces=8; S.cycles.diffuse_bounces=4; S.cycles.glossy_bounces=3; S.cycles.sample_clamp_indirect=6; S.cycles.caustics_reflective=False; S.cycles.caustics_refractive=False
        S.view_settings.view_transform='AgX'; S.view_settings.look='AgX - Medium High Contrast'; S.render.threads_mode='AUTO'; S.render.use_persistent_data=True
    def still(s,cam,st,path,w=1600,h=1000,spp=128,exposure=0.):
        s.engine(spp); s.sc.cycles.use_adaptive_sampling=True; s.sc.cycles.adaptive_threshold=.04; s.sc.cycles.adaptive_min_samples=10; s.sc.cycles.max_bounces=5; s.sc.cycles.diffuse_bounces=3; s.state(st); s.setcam(s.cams[cam]); S=s.sc; S.view_settings.exposure=exposure+s.cams[cam].get('ev',0); S.render.resolution_x=w; S.render.resolution_y=h; S.render.resolution_percentage=100; S.render.image_settings.file_format='PNG'; S.render.filepath=path; bpy.ops.render.render(write_still=True)
