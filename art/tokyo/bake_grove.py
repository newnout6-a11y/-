"""Run in Blender in background after sprays.py and grove.py.

Render the actual close tree geometry, with canopy transmission and self
occlusion, into eight orthographic distant views. The live renderer keeps
the sun vector, the slope shadow and the air perspective under its control.
"""
import bpy
import os
from mathutils import Vector
import math
import numpy as np
from pathlib import Path
import json

ROOT=Path(__file__).resolve().parents[2]
WORK=Path(os.environ.get('TOUGE_GROVE', ROOT/'output/reboot/temp'))
OUT=WORK/'sugi'
OUT.mkdir(exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
scene.render.engine='CYCLES'
scene.cycles.samples=24
scene.cycles.use_denoising=False
scene.cycles.max_bounces=1
scene.cycles.transparent_max_bounces=22
scene.cycles.use_adaptive_sampling=False
scene.render.resolution_percentage=100
scene.render.film_transparent=True
scene.render.image_settings.color_mode='RGBA'
scene.render.image_settings.file_format='PNG'
scene.view_settings.view_transform='Standard'
scene.view_settings.exposure=.41
scene.world=bpy.data.worlds.new('Diffuse sky')
scene.world.use_nodes=True
scene.world.node_tree.nodes['Background'].inputs[0].default_value=(.554,.619,.72,1)
scene.world.node_tree.nodes['Background'].inputs[1].default_value=1.15
def link(name,data):
    obj=bpy.data.objects.new(name,data)
    scene.collection.objects.link(obj)
    return obj
for i,(position,power,hue) in enumerate([((-.36,-.49,.91),3.35,(1.,.932,.79)),((.4,.67,.44),1.84,(.76,.926,1.))]):
    lamp=bpy.data.lights.new('Silvery fill','SUN')
    lamp.angle=.23;lamp.energy=power;lamp.color=hue
    o=link('Sky light',lamp)
    o.rotation_euler=(-Vector(position)).to_track_quat('-Z','Y').to_euler()
cam=link('Canopy camera',bpy.data.cameras.new('Orthographic'))
scene.camera=cam
cam.data.type='ORTHO'
cam.data.clip_start=.01
cam.rotation_euler=(math.pi/2,0,0)
tex=bpy.data.images.load(str(WORK/'sprays.png'))
tex.pack()
data=np.load(WORK/'grove.npz')
material=bpy.data.materials.new('Bark and sprays')
material.use_nodes=True
tree=material.node_tree
tree.nodes.clear()
out=tree.nodes.new('ShaderNodeOutputMaterial')
trans=tree.nodes.new('ShaderNodeBsdfTransparent')
diff=tree.nodes.new('ShaderNodeBsdfDiffuse')
leaf=tree.nodes.new('ShaderNodeBsdfTranslucent')
mix=tree.nodes.new('ShaderNodeMixShader')
mix.inputs[0].default_value=.267
cut=tree.nodes.new('ShaderNodeMixShader')
img=tree.nodes.new('ShaderNodeTexImage')
img.image=tex
mask=tree.nodes.new('ShaderNodeMath')
mask.operation='GREATER_THAN'
mask.inputs[1].default_value=.35
ao=tree.nodes.new('ShaderNodeAttribute')
ao.attribute_name='occlusion'
mul=tree.nodes.new('ShaderNodeMixRGB')
mul.blend_type='MULTIPLY'
mul.inputs[0].default_value=.92
wire=tree.links.new
wire(img.outputs[0],mul.inputs[1]);wire(ao.outputs[0],mul.inputs[2])
wire(mul.outputs[0],diff.inputs[0]);wire(mul.outputs[0],leaf.inputs[0])
wire(img.outputs[1],mask.inputs[0]);wire(mask.outputs[0],cut.inputs[0])
wire(diff.outputs[0],mix.inputs[1]);wire(leaf.outputs[0],mix.inputs[2])
wire(trans.outputs[0],cut.inputs[1]);wire(mix.outputs[0],cut.inputs[2])
wire(cut.outputs[0],out.inputs[0])
meta=[]
for i in range(8):
    verts=data['v'+str(i)]
    faces=data['f'+str(i)]
    mesh=bpy.data.meshes.new('Tree '+str(i))
    mesh.from_pydata([(x*12,-z*12,y*12) for x,y,z in verts[:,:3]],[],faces.tolist())
    mesh.update()
    color=mesh.color_attributes.new(name='occlusion',type='FLOAT_COLOR',domain='POINT')
    for j,c in enumerate(color.data):
        k=float(verts[j,8])**1.17
        c.color=(k,k,k,1.)
    uv=mesh.uv_layers.new(name='Atlas')
    for j,v in enumerate(mesh.loops):
        u,t=verts[v.vertex_index,6:8]
        uv.data[j].uv=(float(u),1.-float(t))
    mesh.materials.append(material)
    obj=link(('Sugi' if i<3 else 'Akamatsu' if i==3 else 'Momiji' if i<6 else 'Keyaki')+' '+str(i),mesh)
    obj.location.x=i*22
    w,h=(416,896) if i<3 else (800,800)
    width=max(abs(verts[:,0]))*2
    scale=float(max(1.06,width*h/w*1.02))
    cam.data.ortho_scale=12*scale
    cam.location=(i*22,-41,6.)
    scene.render.resolution_x=w;scene.render.resolution_y=h
    scene.render.filepath=str(OUT/(str(i)+'.png'))
    print('BAKE_TREE',i,scale,flush=True)
    bpy.ops.render.render(write_still=True)
    meta.append([scale,w/h])
(OUT/'frames.json').write_text(json.dumps(meta))
cam.location=(71,-84,6)
cam.data.ortho_scale=177
scene.render.resolution_x=2304
scene.render.resolution_y=480
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'Grove.blend'),compress=True)
print('BAKE_DONE')
