"""Bakes diffuse light for both states, an equirect reflection map, and exports GLB + JSON.
usage: export.py scene [lightmap_size] [samples]"""
import sys,os,json; sys.path.insert(0,os.path.dirname(__file__))
from lib import *; import scenes, numpy as np
id=sys.argv[1]; N=int(sys.argv[2]) if len(sys.argv)>2 else 2048; SPP=int(sys.argv[3]) if len(sys.argv)>3 else 64
OUT=f'{ROOT}/public/scenes'; TMP=os.environ.get('TMPDIR_RENDER','/tmp'); s=scenes.ALL[id](); S=s.sc; s.engine(SPP); S.render.use_persistent_data=False; s.state('A')
# reflections from the viewpoint, linear-ish display transform
cam=s.setcam(dict(p=s.eye,t=(s.eye[0],s.eye[1]+1,s.eye[2]),f=60)); cam.data.type='PANO'; cam.data.panorama_type='EQUIRECTANGULAR'; S.view_settings.view_transform='Standard'; S.view_settings.look='None'; S.render.resolution_x=1024; S.render.resolution_y=512; S.render.image_settings.file_format='PNG'; S.render.filepath=f'{TMP}/{id}-env.png'; S.cycles.samples=64; bpy.ops.render.render(write_still=True)
# group: baked meshes per set, unlit-by-lightmap leaves, sky, sliding parts
groups={}
for o in list(s.objs):
    k=o['kind']
    if k=='stillonly': continue
    key={'leaf':'leaf','sky':'sky','slide':'slide'}.get(k,'main')+'_'+o['set']; groups.setdefault(key,[]).append(o)
def sel(os_):
    bpy.ops.object.select_all(action='DESELECT'); [o.select_set(True) for o in os_]; bpy.context.view_layer.objects.active=os_[0]
joined={}
for o in s.objs: o.hide_render=False
for key,os_ in groups.items():
    for o in os_: # canonical per-name materials so join() merges slots
        m=D.materials.get('W_'+o['mat']) or D.materials.new('W_'+o['mat']); o.data.materials[0]=m
    sel(os_); 
    if len(os_)>1: bpy.ops.object.join()
    j=bpy.context.view_layer.objects.active; j.name=key; joined[key]=j; j['set']=key[-1]; j['group']=key; j['names']=json.dumps([x.material.name[2:].split('.')[0] for x in j.material_slots])
baked=[o for k,o in joined.items() if k.startswith(('main','slide'))]
for o in baked: uv=o.data.uv_layers.new(name='UV1'); o.data.uv_layers.active=uv
sel(baked); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(66),island_margin=.0012,area_weight=0,scale_to_bounds=False); bpy.ops.object.mode_set(mode='OBJECT')
K=6. # lightmap range
for st in 'BA':
    img=D.images.new('lm'+st,N,N,float_buffer=True); img.colorspace_settings.name='Non-Color'
    for o in joined.values():
        o.hide_render=o['set'] not in ('S',st)
        for i,sl in enumerate(o.material_slots):
            nm=json.loads(o['names'])[i]; m=s._build(nm,s.spec[nm][0 if st=='B' else 1]); sl.material=m
        if o['group'].startswith('sky'): o.visible_shadow=False; o.visible_diffuse=False
    for l in s.lights: l.hide_render=l['set'] not in ('S',st)
    c,k=s.world[st]; bg=S.world.node_tree.nodes['Background']; bg.inputs[0].default_value=lin(c); bg.inputs[1].default_value=k
    vis=[o for o in baked if not o.hide_render]
    for o in vis:
        for sl in o.material_slots:
            nt=sl.material.node_tree; n=nt.nodes.get('BAKE') or nt.nodes.new('ShaderNodeTexImage'); n.name='BAKE'; n.image=img; [setattr(q,'select',False) for q in nt.nodes]; n.select=True; nt.nodes.active=n
            # metals still need a diffuse irradiance sample; force dielectric for the bake
            b=nt.nodes['Principled BSDF']; b.inputs['Metallic'].default_value=0; b.inputs['Alpha'].default_value=1
    sel(vis); S.cycles.samples=SPP; S.cycles.use_denoising=False; bpy.ops.object.bake(type='DIFFUSE',pass_filter={'DIRECT','INDIRECT'},margin=6,use_clear=True)
    a=np.empty(N*N*4,'f4'); img.pixels.foreach_get(a); np.save(f'{TMP}/{id}-lm{st}.npy',a.reshape(N,N,4)[::-1,:,:3].astype('f2'))
    s.mats={}
# export (names survive as material names)
for o in joined.values():
    o.hide_render=False
    for i,sl in enumerate(o.material_slots): 
        nm=json.loads(o['names'])[i]; sl.material=D.materials.get('X_'+nm) or D.materials.new('X_'+nm)
sel(list(joined.values())); bpy.ops.export_scene.gltf(filepath=f'{TMP}/{id}.glb',export_format='GLB',use_selection=True,export_materials='EXPORT',export_yup=True,export_apply=False,export_animations=False,export_cameras=False,export_lights=False)
g=lambda p:[round(p[0],3),round(p[2],3),round(-p[1],3)]
json.dump(dict(id=id,range=K,eye=g(s.eye),slide=getattr(s,'slide',0),path=[dict(p=g(p),t=g(t),f=f) for p,t,f in s.path],pathPool=[dict(p=g(p),t=g(t),f=f) for p,t,f in getattr(s,'pathPool',[])],cams={k:dict(p=g(c['p']),t=g(c['t']),f=c['f']) for k,c in s.cams.items()},mats={n:dict(b=b,a=a) for n,(b,a) in s.spec.items() if any(n in json.loads(o['names']) for o in joined.values())}),open(f'{OUT}/{id}.json','w'),separators=(',',':'))
print('DONE',id,sum(len(o.data.polygons) for o in joined.values()))
