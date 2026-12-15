"""Blender Cycles material and geometry utilities for the Hakone art set.
All distances are metres. Blender +Z up, camera-facing end of the car at -Y.
"""
from math import pi, sin, cos, radians
import bpy
import numpy as np
from mathutils import Vector
from pathlib import Path
import json

ROOT=Path(__file__).resolve().parents[2]
WORK=ROOT/'output/reboot/temp'
RAW=WORK/'nature'
MEDIA=ROOT/'src/tokyo/media'
RNG=np.random.default_rng(544)
SURFACES=['black','paint','glass','trim','clear','chrome','metal','tyre','rim','rotor','red','head','tail','stop','signal','lens','cabin','commuter','lamp','sidewall']
PAINT={
 'supra':'e3e3dc','r34':'2b5bad','bmw':'694053','lada':'7d9992','mustang':'3c4851','italia':'ad2219'
}

def rgb(code):
    if not isinstance(code,str):return (*code[:3],1.)
    return (*[float((int(code[n:n+2],16)/255)**2.2) for n in (0,2,4)],1.)

def link(tree,a,b):
    tree.links.new(a,b)

def material(name,color,rough=.5,metal=0.,coat=0.,spark=None):
    m=bpy.data.materials.new(name)
    m.use_nodes=True
    tree=m.node_tree
    bs=tree.nodes.get('Principled BSDF')
    bs.inputs['Base Color'].default_value=rgb(color)
    bs.inputs['Roughness'].default_value=rough
    bs.inputs['Metallic'].default_value=metal
    bs.inputs['Coat Weight'].default_value=coat
    bs.inputs['Coat Roughness'].default_value=.128
    if spark:
        bs.inputs['Emission Color'].default_value=rgb(spark[0])
        bs.inputs['Emission Strength'].default_value=spark[1]
    return m

def node(m,kind):
    return m.node_tree.nodes.new('ShaderNode'+kind)
def shader(m):
    return m.node_tree.nodes.get('Principled BSDF')
def tex(m,file,linear=False,uv=None):
    t=node(m,'TexImage')
    t.image=bpy.data.images.load(str(file),check_existing=True)
    if linear:t.image.colorspace_settings.name='Non-Color'
    if uv:link(m.node_tree,uv,t.inputs['Vector'])
    return t.outputs['Color']
def times(m,a,b,amount=1.,op='MULTIPLY'):
    q=node(m,'MixRGB')
    q.blend_type=op
    q.inputs[0].default_value=amount
    for x,socket in [(a,q.inputs[1]),(b,q.inputs[2])]:
        if hasattr(x,'node'):link(m.node_tree,x,socket)
        else:socket.default_value=rgb(x)
    return q.outputs['Color']
def grain(m,scale=6.,detail=5.,rough=.68):
    n=node(m,'TexNoise')
    link(m.node_tree,node(m,'TexCoord').outputs['Object'],n.inputs['Vector'])
    n.inputs['Scale'].default_value=scale
    n.inputs['Detail'].default_value=detail
    n.inputs['Roughness'].default_value=rough
    return n.outputs[0]
def bump(m,value,strength=.35,distance=.003):
    b=node(m,'Bump')
    b.inputs['Strength'].default_value=strength
    b.inputs['Distance'].default_value=distance
    link(m.node_tree,value,b.inputs['Height'])
    link(m.node_tree,b.outputs[0],shader(m).inputs['Normal'])
def texture_surface(key,shade=(1,1,1),rough=.71,norm=.72):
    m=material(key,'888888',rough)
    bs=shader(m)
    t=tex(m,RAW/(key+'_Diffuse.jpg'))
    t=times(m,t,shade)
    t=times(m,t,tex(m,RAW/(key+'_AO.jpg'),True),.33)
    t=times(m,t,grain(m,.45,6.),.49)
    link(m.node_tree,t,bs.inputs['Base Color'])
    b=node(m,'NormalMap')
    link(m.node_tree,tex(m,RAW/(key+'_nor_gl.jpg'),True),b.inputs['Color'])
    b.inputs['Strength'].default_value=norm
    link(m.node_tree,b.outputs[0],bs.inputs['Normal'])
    return m
def glass(name,color,amount):
    m=material(name,color,.11,.06,.25)
    tree=m.node_tree
    bs=shader(m)
    v=node(m,'BsdfTransparent')
    v.inputs['Color'].default_value=rgb((.96,.98,1.))
    f=node(m,'Fresnel')
    f.inputs['IOR'].default_value=1.53
    mult=node(m,'Math')
    mult.operation='MULTIPLY_ADD'
    link(tree,f.outputs[0],mult.inputs[0])
    mult.inputs[1].default_value=1-amount
    mult.inputs[2].default_value=amount
    mix=node(m,'MixShader')
    # Glazing is a closed shell, so total internal reflection on the
    # inner polygon must not turn every oblique window into a black mirror.
    outside=node(m,'Math')
    outside.operation='LESS_THAN'
    outside.inputs[1].default_value=.5
    link(tree,node(m,'NewGeometry').outputs['Backfacing'],outside.inputs[0])
    weight=node(m,'Math')
    weight.operation='MULTIPLY'
    link(tree,outside.outputs[0],weight.inputs[0])
    link(tree,mult.outputs[0],weight.inputs[1])
    link(tree,weight.outputs[0],mix.inputs[0])
    link(tree,v.outputs[0],mix.inputs[1])
    link(tree,bs.outputs[0],mix.inputs[2])
    link(tree,mix.outputs[0],tree.nodes.get('Material Output').inputs['Surface'])
    return m

def obj(name,g,mat=None):
    o=bpy.data.objects.new(name,g)
    bpy.context.collection.objects.link(o)
    if mat:g.materials.append(mat)
    return o
def flat(name,verts,faces,mat=None,uv=None):
    g=bpy.data.meshes.new(name)
    g.from_pydata(verts,[],faces)
    if uv is not None:
        st=g.uv_layers.new()
        st.data.foreach_set('uv',np.asarray(uv,dtype=np.float32).flatten())
    g.update()
    return obj(name,g,mat)
def bevel(o,diameter,steps=3):
    if diameter>0:
        mod=o.modifiers.new('Machined edges','BEVEL')
        mod.width=diameter
        mod.segments=steps
        mod.harden_normals=True
    return o
def cube(name,p,d,mat,edge=0,angle=0):
    w,l,h=(k*.5 for k in d)
    pts=[(-w,-l,-h),(w,-l,-h),(w,l,-h),(-w,l,-h),(-w,-l,h),(w,-l,h),(w,l,h),(-w,l,h)]
    o=flat(name,pts,[(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)],mat)
    o.location=p
    o.rotation_euler.z=angle
    return bevel(o,edge)
def pipe(name,path,r,mat,res=3):
    d=bpy.data.curves.new(name,'CURVE')
    d.dimensions='3D'
    d.resolution_u=1
    d.bevel_depth=r;d.bevel_resolution=res;d.use_fill_caps=True
    q=d.splines.new('POLY')
    q.points.add(len(path)-1)
    for i,p in enumerate(path):q.points[i].co=(*p,1.)
    return obj(name,d,mat)

def mesh_from_arrays(name,xyz,index,uv=None,normals=None,materials=None,mids=None):
    g=bpy.data.meshes.new(name)
    tri=index.astype(np.int32).ravel()
    count=len(tri)//3
    g.vertices.add(len(xyz));g.vertices.foreach_set('co',np.ascontiguousarray(xyz,dtype='f4').ravel())
    g.loops.add(len(tri));g.loops.foreach_set('vertex_index',tri)
    g.polygons.add(count);g.polygons.foreach_set('loop_start',np.arange(0,len(tri),3,dtype=np.int32))
    if materials:
        for m in materials:g.materials.append(m)
    if mids is not None:g.polygons.foreach_set('material_index',np.asarray(mids,dtype=np.int32))
    if uv is not None:
        st=g.uv_layers.new()
        st.data.foreach_set('uv',np.ascontiguousarray(uv[tri],dtype='f4').ravel())
    g.update(calc_edges=True)
    g.polygons.foreach_set('use_smooth',np.ones(count,dtype=bool))
    if normals is not None:g.normals_split_custom_set_from_vertices(normals)
    return obj(name,g)

def car(key,paint=None):
    cols=[
        material('Moulding rubber','17191d',.55),
        material('Two-stage pearl',paint or PAINT[key],.32,.49,.46),
        glass('Light smoke laminated glass','12232d',.29),
        material('Trim','343943',.53,.18),
        glass('Lamp crystal','678798',.079),
        material('Brightwork','cacbc7',.16,.96),
        material('Satin steel','7c8085',.32,.86),
        material('Road compound','1d2023',.76),
        material('Forged graphite','888c8c',.294,.82,.13),
        material('Brake rotor','828483',.46,.81),
        material('Brake lacquer','922114',.32,.28),
        material('Projector lens','717d89',.145,.64,.58),
        material('Ruby tail lens','8b050b',.21,.43,.67),
        material('Stop lens','6f0c10',.28,.18,.54),
        material('Amber insert','cf6714',.27,.37,.71),
        material('Fresnel lens','4d545d',.163,.41,.36),
        material('Upholstery','363941',.79),
    ]
    shader(cols[1]).inputs['Coat Roughness'].default_value=.148
    shader(cols[2]).inputs['Coat Weight'].default_value=.48
    shader(cols[4]).inputs['Coat Roughness'].default_value=.075
    bump(cols[7],grain(cols[7],900),.16,.00032)
    bump(cols[8],grain(cols[8],640),.14,.00017)
    bump(cols[1],grain(cols[1],1350),.056,.000073)
    source=WORK/'export'
    full=np.fromfile(source/(key+'.vertices'),'<f4').reshape(-1,11)
    index=np.fromfile(source/(key+'.indices'),'<u4').reshape(-1,3)[:,::-1]
    spec=full[index[:,0],8].astype(np.int32)
    xyz=full[:,[0,2,1]]
    nor=full[:,[3,5,4]]
    uv=full[:,6:8].copy();uv[:,1]=1-uv[:,1]
    has_uv=full[index[:,0],6]>=0
    for i in np.unique(spec[has_uv]):
        m=cols[i]
        bs=shader(m)
        source_col=bs.inputs['Base Color'].default_value[:]
        diffuse=tex(m,MEDIA/'cars'/(key+'.webp'))
        if i not in [3,9,15,16]:diffuse=times(m,diffuse,source_col,.81)
        link(m.node_tree,diffuse,bs.inputs['Base Color'])
    o=mesh_from_arrays('Coupe '+key,xyz,index,uv,nor,cols,spec)
    if key=='r34':
        cabin=cols[16]
        cube('Interior',(0,.31,.662),(1.38,1.89,.39),cabin,.13)
        for x in [-.352,.352]:
            back=cube('Seat back',(x,.18,.813),(.495,.172,.52),cabin,.095)
            back.rotation_euler.x=-.22
            cube('Headrest',(x,.247,1.121),(.269,.146,.163),cabin,.07)
        cube('Upper dash',(0,-.648,.828),(1.32,.37,.172),cols[0],.062)
        for x in [-.352,.352]:
            for dx in [-.093,.093]:
                pipe('Headrest stalk',[(x+dx,.233,1.02),(x+dx,.246,1.091)],.009,cols[6])
        pipe('Steering rim',[(.349+.168*cos(t),-.359+.063*sin(t),.844+.151*sin(t))
            for t in np.linspace(0,2*pi,65)],.019,cols[0],6)
        cube('Steering boss',(.349,-.36,.843),(.151,.074,.129),cols[0],.028)
        pipe('Steering spoke',[(.195,-.35,.857),(.502,-.35,.857)],.023,cols[0])
        pipe('Mirror bracket',[(0,-.294,1.259),(0,-.291,1.183)],.014,cols[0])
        cube('Mirror',(0,-.292,1.183),(.239,.043,.068),cols[0],.015)
        bulb=material('Projector low beam','cddeed',.115,.74,.19,('edfcff',5.6))
        for side in [-1,1]:
            for x,y,z,r in [(.5,-2.093,.655,.051),(.636,-2.043,.66,.046)]:
                path=[(side*x+r*cos(t),y,z+r*sin(t)) for t in np.linspace(0,2*pi,49)]
                pipe('Headlamp bezel',path,.003,cols[5],2)
                if x<.56:
                    pipe('Low beam',[(side*x,y-.018,z),(side*x,y-.021,z)],.031,bulb,12)
    return o

class Grove:
    """Read just one mesh variant from heavy glTF files; instance mesh data."""
    def __init__(self):
        self.cache={}
        self.mats={}
    def read(self,key,idx):
        path=RAW/key
        doc=json.loads((path/(key+'.gltf')).read_bytes())
        def data(ref):
            item=doc['accessors'][ref]
            view=doc['bufferViews'][item['bufferView']]
            width={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4}[item['type']]
            dtype={5123:'<u2',5125:'<u4',5126:'<f4'}[item['componentType']]
            buf=doc['buffers'][view['buffer']]
            return np.memmap(path/buf['uri'],dtype=dtype,mode='r',
                offset=view.get('byteOffset',0)+item.get('byteOffset',0),shape=(item['count'],width))
        def getmat(i):
            k=key+'_'+str(i)
            if k in self.mats:return self.mats[k]
            desc=doc['materials'][i]
            tint=(.89,.91,.79)
            m=material(desc['name'],tint,.69)
            bs=shader(m)
            pbr=desc['pbrMetallicRoughness']
            if 'baseColorTexture' in pbr:
                im=doc['images'][doc['textures'][pbr['baseColorTexture']['index']]['source']]
                diffuse=tex(m,path/im['uri'])
                mod=times(m,diffuse,tint)
                link(m.node_tree,mod,bs.inputs['Base Color'])
                if 'twig' in desc['name'] or 'leav' in desc['name'] or 'grass' in key:
                    link(m.node_tree,mod,bs.inputs['Emission Color'])
                    bs.inputs['Emission Strength'].default_value=.092
            self.mats[k]=m
            return m
        parts=[]
        for part in doc['meshes'][idx]['primitives']:
            at=part['attributes']
            xyz=data(at['POSITION'])[:,[0,2,1]]
            xyz[:,1]*=-1
            uv=data(at['TEXCOORD_0']).copy() if 'TEXCOORD_0' in at else np.zeros((len(xyz),2),'f')
            uv[:,1]=1-uv[:,1]
            index=data(part['indices']).ravel()
            m=getmat(part['material'])
            o=mesh_from_arrays(key,xyz,index,uv,materials=[m])
            parts.append(o.data)
            bpy.data.objects.remove(o,do_unlink=True)
        return parts
    def place(self,key,x,y,z,scale=1.,angle=0.,idx=0):
        if (key,idx) not in self.cache:self.cache[key,idx]=self.read(key,idx)
        for mesh in self.cache[key,idx]:
            o=obj(key,mesh)
            o.location=(x,y,z)
            o.rotation_euler.z=angle
            o.scale=(scale,)*3

def setup(size,quality):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene=bpy.context.scene
    scene.render.engine='CYCLES'
    scene.cycles.device='CPU'
    scene.cycles.samples=quality
    scene.cycles.use_denoising=True
    scene.cycles.use_adaptive_sampling=True
    scene.cycles.adaptive_threshold=.022
    scene.cycles.max_bounces=5
    scene.cycles.diffuse_bounces=2
    scene.cycles.glossy_bounces=3
    scene.cycles.transparent_max_bounces=6
    scene.cycles.sample_clamp_indirect=3.4
    scene.cycles.blur_glossy=.31
    scene.render.resolution_x=size[0];scene.render.resolution_y=size[1]
    scene.render.resolution_percentage=100
    scene.render.image_settings.file_format='PNG'
    scene.render.image_settings.color_mode='RGBA'
    scene.render.film_transparent=False
    scene.view_settings.view_transform='AgX'
    scene.view_settings.look='AgX - Medium High Contrast'
    scene.view_settings.exposure=-.16
    scene.render.dither_intensity=.9
    return scene

def sun(scene):
    scene.world=bpy.data.worlds.new('Hakone East')
    scene.world.use_nodes=True
    tree=scene.world.node_tree
    env=tree.nodes.new('ShaderNodeTexEnvironment')
    env.image=bpy.data.images.load(str(WORK/'terrain/sky.hdr'),check_existing=True)
    link(tree,env.outputs[0],tree.nodes['Background'].inputs['Color'])
    tree.nodes['Background'].inputs['Strength'].default_value=.64
    light=bpy.data.lights.new('Evening key','SUN')
    light.angle=radians(.82)
    light.energy=4.6
    light.color=(1.,.688,.405)
    key=obj('Sun',light)
    az,alt=radians(-28.8),radians(5.1)
    key.rotation_euler=Vector((-sin(az)*cos(alt),-cos(az)*cos(alt),-sin(alt))).to_track_quat('-Z','Y').to_euler()
    # A large neutral reflector lifts the grille from deep open shade.
    for i,(p,w,h,power,color) in enumerate([((2.5,-7.,3.1),6.,2.,301,(.91,.96,1.)),
        ((6.2,1.1,3.3),5.,1.3,82,(.9,.92,.97)),((-2,2.6,3.2),3.,1.,127,(1.,.73,.41))]):
        l=bpy.data.lights.new('Bounce','AREA')
        l.shape='RECTANGLE';l.size=w;l.size_y=h
        l.energy=power;l.color=color
        l.specular_factor=0
        o=obj('Bounce',l);o.location=p
        o.visible_glossy=False
        o.rotation_euler=(-Vector(p)).to_track_quat('-Z','Y').to_euler()

def camera(scene,p,aim,lens,fstop=0):
    data=bpy.data.cameras.new('Prime')
    data.lens=lens;data.sensor_width=36
    data.clip_start=.031;data.clip_end=360
    data.dof.use_dof=fstop>0
    data.dof.focus_distance=Vector(p).length-.52
    data.dof.aperture_fstop=fstop or 5.6
    data.dof.aperture_blades=9
    o=obj('Camera',data)
    o.location=p;o.rotation_euler=(Vector(aim)-Vector(p)).to_track_quat('-Z','Y').to_euler()
    scene.camera=o
    return o
