"""Denoises baked lightmaps with Blender's compositor (OIDN) and packs them to sRGB-ish webp. usage: denoise.py id..."""
import bpy,sys,os,numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter
T=os.environ.get('TMPDIR_RENDER','/tmp'); OUT=os.path.join(os.path.dirname(__file__),'../../public/scenes'); K=6.
def oidn(a):
    bpy.ops.wm.read_factory_settings(use_empty=True); S=bpy.context.scene; h,w=a.shape[:2]
    im=bpy.data.images.new('i',w,h,float_buffer=True); im.colorspace_settings.name='Non-Color'; im.pixels.foreach_set(np.dstack([a,np.ones((h,w))]).astype('f4').ravel()); im.filepath_raw=f'{T}/dn.exr'; im.file_format='OPEN_EXR'; im.save()
    # the map is shown on an emissive plane so Cycles' own CPU denoiser cleans it (the compositor needs a GPU)
    bpy.ops.mesh.primitive_plane_add(size=1); o=bpy.context.object; m=bpy.data.materials.new('e'); o.data.materials.append(m); m.use_nodes=True; nt=m.node_tree; nt.nodes.clear(); tx=nt.nodes.new('ShaderNodeTexImage'); tx.image=bpy.data.images.load(f'{T}/dn.exr'); tx.image.colorspace_settings.name='Non-Color'; tx.interpolation='Closest'; em=nt.nodes.new('ShaderNodeEmission'); ou=nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(tx.outputs[0],em.inputs[0]); nt.links.new(em.outputs[0],ou.inputs[0])
    c=bpy.data.cameras.new('c'); c.type='ORTHO'; c.ortho_scale=1; S.camera=bpy.data.objects.new('c',c); S.camera.location=(0,0,1); S.collection.objects.link(S.camera); S.render.engine='CYCLES'; S.cycles.samples=1; S.cycles.pixel_filter_type='BOX'; S.cycles.use_denoising=True; S.cycles.denoising_input_passes='RGB'; S.cycles.sample_clamp_indirect=0; S.render.resolution_x=w; S.render.resolution_y=h; S.view_settings.view_transform='Raw'; S.render.image_settings.file_format='OPEN_EXR'; S.render.image_settings.color_depth='32'; S.render.filepath=f'{T}/dn-out.exr'; bpy.ops.render.render(write_still=True)
    r=bpy.data.images.load(f'{T}/dn-out.exr'); r.colorspace_settings.name='Non-Color'; b=np.empty(w*h*4,'f4'); r.pixels.foreach_get(b); return b.reshape(h,w,4)[:,:,:3]
for id in sys.argv[1:]:
    for st in 'BA':
        a=np.load(f'{T}/{id}-lm{st}.npy').astype('f4'); empty=a.sum(-1)<=1e-5
        w=(~empty).astype('f4'); f=np.zeros_like(a); left=empty.copy() # fill hidden texels smoothly; hard edges there would survive denoising
        for sg in (1.5,4,12,40,200):
            wb=gaussian_filter(w,sg); ok=left&(wb>.02)
            for c in range(3): f[...,c][ok]=(gaussian_filter(a[...,c]*w,sg)/np.maximum(wb,1e-6))[ok]
            left&=~ok
        f[left]=a[~empty].mean(0); a[empty]=f[empty]
        # narrow islands keep some grain after one pass: clamp outliers against a local mean, then denoise twice
        m=np.stack([gaussian_filter(a[...,c],2.5) for c in range(3)],-1); a=np.minimum(a,m*2.2+.05); b=oidn(a); b=.35*b+.65*np.stack([gaussian_filter(b[...,c],1.1) for c in range(3)],-1); b=oidn(b); assert b.max()>0.01,'denoise returned black'
        q=np.clip(b/K,0,1)**(1/2.2); Image.fromarray((q*255+.5).astype('uint8')).save(f'{OUT}/{id}-{st.lower()}.webp',quality=86,method=6); print(id,st,a.mean(),b.mean())
    Image.open(f'{T}/{id}-env.png').convert('RGB').save(f'{OUT}/{id}-env.webp',quality=82)
