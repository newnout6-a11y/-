"""Bake Cycles orthographic views of Poly Haven plants with their own self-shadowing.
Run in Blender. The alpha channels also cast sun shadows on the moving cars.
"""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).parent))
from dress import *

out=WORK/'plants'
out.mkdir(exist_ok=True)
views=[
    ('fir_tree_01',2,.28),('fir_tree_01',2,1.82),
    ('fir_sapling_medium',0,2.02),('fir_sapling_medium',1,3.3),
    ('fir_sapling_medium',2,1.25),('shrub_01',0,.3),
    ('shrub_04',0,3.5),('fern_02',0,.8),
    ('grass_medium_01',1,1.1),('grass_medium_02',4,2.4),
    ('grass_medium_02',3,.66),('grass_medium_01',2,2.05),
    ('shrub_01',0,2.4),('shrub_04',0,1.7),
    ('tree_small_02',0,.6),('tree_small_02',0,2.9)
]

def render(i):
    key,idx,angle=views[i]
    size=(576,1344) if i<5 else (896,896) if i>=14 else (448,448)
    scene=setup(size,7 if i<5 else 5)
    scene.render.film_transparent=True
    scene.cycles.use_denoising=False
    scene.cycles.max_bounces=2
    scene.cycles.diffuse_bounces=1
    scene.world=bpy.data.worlds.new('Sky fill')
    scene.world.use_nodes=True
    tree=scene.world.node_tree
    tree.nodes['Background'].inputs[0].default_value=(.51,.64,.79,1)
    tree.nodes['Background'].inputs[1].default_value=1.02
    scene.view_settings.exposure=1.06
    for d,color,power in [((-.6,-.55,.72),(1,.84,.64),3.4),((.5,.86,.36),(1,.81,.53),3.8)]:
        source=bpy.data.lights.new('Sun','SUN')
        source.angle=.092;source.energy=power;source.color=color
        o=obj('Sun',source);o.rotation_euler=(-Vector(d)).to_track_quat('-Z','Y').to_euler()
    grove=Grove()
    grove.place(key,0,0,0,1,angle,idx)
    bpy.context.view_layer.update()
    points=[]
    for o in scene.objects:
        if o.type!='MESH':continue
        xyz=np.empty(len(o.data.vertices)*3,dtype=np.float32)
        o.data.vertices.foreach_get('co',xyz)
        pts=xyz.reshape(-1,3)
        points.append([np.max(abs(pts[:,0]*cos(angle)-pts[:,1]*sin(angle))),pts[:,2].min(),pts[:,2].max()])
    top=max(float(a[2]) for a in points)
    bottom=min(0,min(float(a[1]) for a in points))
    w=max(float(a[0]) for a in points)*2
    span=max(top-bottom,w*size[1]/size[0])*1.03
    centre=(top+bottom)*.5
    cam=camera(scene,(0,-38,centre),(0,0,centre),50)
    cam.data.type='ORTHO';cam.data.ortho_scale=span
    scene.render.filepath=str(out/(str(i)+'.png'))
    bpy.ops.render.render(write_still=True)
    (out/(str(i)+'.json')).write_text(json.dumps(dict(name=key,ratio=size[0]/size[1],span=span,zero=.5-centre/span)))

for i in range(len(views)):
    if not (out/(str(i)+'.json')).exists():
        print('Plant',i,views[i],flush=True)
        render(i)
