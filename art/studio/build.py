"""Build the original KERBLINE daylight photography stage, using metres.
Run: blender -b -t 3 --factory-startup --python art/studio/build.py
Only built-in Blender tooling is used; there are no linked or external assets.
"""
from pathlib import Path
from math import cos, sin, pi, sqrt
import bpy
from mathutils import Vector

home = Path(__file__).resolve().parent
out = home.parents[1] / "src" / "render" / "studio"
out.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
# Dimensions in the runtime's right handed +Y-up coordinates. glTF exports +Y-up.
palette = {
    'Deck': (.32,.31,.30), 'Sweep': (.65,.65,.63), 'Acoustic': (.22,.24,.24),
    'Graphite': (.13,.14,.15), 'Alloy': (.48,.50,.49), 'Glass': (.81,.86,.91),
    'Porcelain': (.83,.81,.77), 'Softbox': (1,.996,.96), 'Amber': (1,.72,.14),
    'Bronze': (.44,.31,.20), 'Void': (.046,.05,.06),
}
vertices = {k: [] for k in palette}
faces = {k: [] for k in palette}
def quad(k, *pts):
    j=len(vertices[k])
    vertices[k].extend([(x,-z,y) for x,y,z in pts])
    faces[k].append(tuple(range(j,j+len(pts))))
def box(k, origin, shape, yaw=0):
    x,y,z=origin
    c,s=cos(yaw),sin(yaw)
    h,w,d=[v*.5 for v in shape]
    corners=[(x+a*h*c+b*d*s,y+t*w,z+b*d*c-a*h*s) for t in (-1,1) for a,b in ((-1,-1),(1,-1),(1,1),(-1,1))]
    for order in ((3,2,1,0),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7),(4,5,6,7)):
        quad(k,*(corners[i] for i in reversed(order)))
def rod(k, a,b,r, sides=9):
    a,b=Vector(a),Vector(b)
    t=(b-a).normalized()
    u=t.cross(Vector((0,0,1)) if abs(t.z)<.95 else Vector((1,0,0))).normalized()
    v=t.cross(u)
    ring=[(u*cos(i*2*pi/sides)+v*sin(i*2*pi/sides))*r for i in range(sides)]
    for i,n in enumerate(ring):
        m=ring[i-1]
        quad(k,a+m,a+n,b+n,b+m)
def frame(center, width, depth, roundness, y):
    x0,z0=center
    pts=[]
    for i in range(4):
        a=i*pi*.5
        x=x0+(width*.5-roundness)*(1 if i in [0,3] else -1)
        z=z0+(depth*.5-roundness)*(1 if i<2 else -1)
        for j in range(7):
            th=a+j*pi/12
            pts.append((x+cos(th)*roundness,y,z+sin(th)*roundness))
    return pts
def lamp(x,z,y,width,depth):
    prev=None
    for k,level,inset in [('Void',.19,.025),('Graphite',.146,0),('Alloy',.046,0),('Graphite',.005,.026),('Porcelain',.005,.069),('Softbox',.007,.079)]:
        cur=frame((x,z),width-2*inset,depth-2*inset,.128-inset,y+level)
        if prev:
            for i,pt in enumerate(cur):quad(k,pt,cur[i-1],prev[i-1],prev[i])
        prev=cur
    for i,pt in enumerate(prev):quad('Softbox',pt,prev[i-1],(x,y+.007,z))
    for side in (1,-1):
        for a in (1,-1):
            sx=x+side*(width*.4)
            sz=z+a*(depth*.43)
            rod('Graphite',(sx,y+.1,sz),(sx,9.48,sz),.006)
            rod('Alloy',(sx,y+.14,sz),(sx,y+.38,sz),.021)
# Four differently dressed walls avoid a mirrored, repeating box.
quad('Deck',(-13,0,-12),(-13,0,9.0),(13,0,9.0),(13,0,-12))
quad('Graphite',(-13,9.6,-12),(13,9.6,-12),(13,9.6,12),(-13,9.6,12))
# A seamless plaster sweep behind the car, with rounded floor/wall transition.
for i in range(32):
    def yz(j):
        a=j/32*pi*.5
        return 2.25*(1-cos(a)),9.0+2.25*sin(a)
    a,b=yz(i),yz(i+1)
    quad('Sweep',(-13,*a),(13,*a),(13,*b),(-13,*b))
quad('Sweep',(-13,2.25,11.25),(13,2.25,11.25),(13,9.6,11.25),(-13,9.6,11.25))
# Anodized trims and the unlit recess along the upper sweep.
box('Void',(0,6.1,11.16),(25.9,.13,.16))
box('Alloy',(0,6.04,11.11),(25.9,.025,.23))
box('Softbox',(0,6.08,11.082),(25.9,.038,.008))
for i in range(47):
    x=-12.65+i*.55
    box('Porcelain',(x,7.95,11.135),(.506,3.55,.1))
# East wall: full-length fluted glazing with shadow gaps, extrusion and fasteners.
box('Acoustic',(12.32,4.8,-.2),(.2,9.6,24))
for i in range(14):
    z=-11.075+i*1.65
    box('Glass',(12.19,4.85,z),(.048,6.82,1.632))
    box('Void',(12.1,4.85,z-.821),(.14,7.05,.061))
    box('Alloy',(12.01,4.85,z-.821),(.062,7.05,.032))
    for h in (1.44,4.21,7.94):
        box('Graphite',(12.074,h,z),(.19,.063,1.65))
    for j in range(5):
        # extrusions in front of the milk glass catch the rim light
        box('Alloy',(11.846,4.85,z-.648+.325*j),(.297,6.76,.018),-.345)
    box('Graphite',(12.04,.705,z),(.08,1.31,1.642))
    for h in (.17,1.316):
        for zz in (z+.659,z-.659):rod('Alloy',(11.988,h,zz),(11.999,h,zz),.012)
box('Void',(12.05,.058,-.32),(.23,.096,23.3))
box('Amber',(11.977,1.352,-.32),(.12,.026,23.3))
# Return wall is a near-black acoustic curtain. A bronze fin bank forms a corner.
box('Void',(0,4.8,-11.82),(26,9.6,.18))
for i in range(131):
    x=-12.9+i*.197
    box('Bronze' if -5<x<3 else 'Acoustic',(x,4.82,-11.56),(.052,9.44,.27),.38)
for h in (.133,3.15,6.23):
    box('Graphite',(0,h,-11.37),(25.9,.113,.116))
for x in (-9.6,6.5,9.9):
    box('Graphite',(x,3.65,-11.196),(.43,7.1,.24))
    box('Softbox',(x,3.65,-11.053),(.147,6.99,.05))
# West side service door: folded steel, stainless threshold and counterweighted track.
box('Acoustic',(-12.82,4.8,-.2),(.19,9.6,24))
for i in range(15):
    y=.186+i*.367
    box('Graphite',(-12.68,y,.19),(.1,.349,8.78))
    box('Alloy',(-12.598,y-.169,.19),(.065,.014,8.78))
for z in (-4.3,4.68):
    box('Graphite',(-12.54,3.0,z),(.5,6.06,.25))
    box('Amber',(-12.279,1.13,z),(.03,.85,.255))
    rod('Alloy',(-12.2,.1,z),(-12.2,5.92,z),.039)
rod('Graphite',(-12.14,5.91,-4.72),(-12.14,5.91,5.13),.256,22)
for z in (-8.3,7.85):
    box('Glass',(-12.59,4.7,z),(.08,6.42,5.3))
    for i in range(9):box('Graphite',(-12.45,4.7,z-2.64+i*.66),(.22,6.45,.061))
    for y in (1.48,4.74,7.93):box('Graphite',(-12.45,y,z),(.22,.086,5.35))
# Suspended fabric key, three banks, and a thin perimeter truss visible on the paint.
lamp(-3.5,.2,4.9,1.7,8.48)
lamp(2.25,.1,5.7,3.83,9.38)
lamp(-.75,-5.6,5.1,7.2,1.13)
for i in range(7):
    z=-9.3+i*3.1
    for y in (8.76,9.22):
        box('Graphite',(0,y,z),(25.7,.063,.23))
    for j in range(28):
        x=-12.8+j*.91
        rod('Alloy',(x,8.78 if j%2 else 9.21,z),(x+.91,9.21 if j%2 else 8.78,z),.025,6)
    if i in (0,6):
        box('Softbox',(0,8.69,z),(18.3,.1,.15))
for key,verts in vertices.items():
    if not verts:continue
    mesh=bpy.data.meshes.new(key)
    mesh.from_pydata(verts,[],faces[key])
    mesh.update()
    obj=bpy.data.objects.new(key,mesh)
    bpy.context.collection.objects.link(obj)
    mat=bpy.data.materials.new(key)
    mat.diffuse_color=(*palette[key],1.)
    obj.data.materials.append(mat)
bpy.context.scene.unit_settings.system="METRIC"
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(home/"Atelier.blend"),compress=True)
bpy.ops.export_scene.gltf(filepath=str(out/"atelier.glb"),export_format='GLB', export_yup=True, export_materials='EXPORT', export_cameras=False, export_lights=False)
print('Atelier complete:',sum(len(v) for v in faces.values()),'faces')

