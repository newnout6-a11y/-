"""Original 18-inch road wheel in Blender. Axle is X, outboard is positive.
Six tapered, dished blades, separate barrel, bead, five lug seats and brake.
"""
from math import cos, sin, tau
import bpy
from mathutils import Vector


def build():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    parts = {name: ([], []) for name in ['tyre', 'rim', 'edge', 'bolt', 'rotor', 'holes', 'caliper']}

    def ring(name, profile, n=72, turn=0, centre=(0, 0)):
        verts, faces = parts[name]
        base, w = len(verts), len(profile)
        for k in range(n):
            a = turn + k*tau/n
            verts.extend((x, centre[0]+r*cos(a), centre[1]+r*sin(a)) for x,r in profile)
        for k in range(n):
            for i in range(w):
                j = (i+1) % w
                m, l = base+k*w, base+((k+1) % n)*w
                faces.append((m+i, m+j, l+j, l+i))

    side = [(-.107,.237),(-.118,.249),(-.123,.271),(-.122,.298),(-.116,.318),
            (-.106,.325),(-.096,.3266)]
    tread = []
    for x in [-.068,-.023,.023,.068]:
        tread.extend([(x-.004,.3266),(x-.003,.321),(x+.003,.321),(x+.004,.3266)])
    ring('tyre', side + tread + [(-x,r) for x,r in reversed(side)])
    ring('tyre', [(.123,.261),(.124,.262),(.124,.265),(.123,.266)])
    ring('rim', [(-.111,.234),(.104,.235),(.118,.242),(.12,.236),(.118,.222),
                 (.112,.215),(.091,.212),(.086,.205),(-.111,.204)])
    ring('edge', [(.121,.233),(.121,.238),(.119,.24),(.117,.233)])
    ring('rim', [(.042,.005),(.042,.062),(.07,.079),(.086,.077),(.092,.065),(.09,.003)], 48)
    ring('holes', [(.091,.002),(.092,.031),(.095,.033),(.096,.002)], 40)
    ring('rim', [(.096,.001),(.098,.028),(.101,.024),(.102,.001)], 40)
    for k in range(6):
        a = k*tau/6
        verts, faces = parts['rim']
        base = len(verts)
        profiles = [(.047,.033,.087),(.073,.028,.091),(.125,.022,.104),(.19,.019,.113),(.226,.027,.117)]
        for r,w,x in profiles:
            for dx,s in [(-.027,-1),(-.004,-1),(0,-.82),(0,.82),(-.004,1),(-.027,1)]:
                verts.append((x+dx,r*cos(a)-w*s*sin(a),r*sin(a)+w*s*cos(a)))
        for j in range(len(profiles)-1):
            for i in range(6):
                u = base + j*6+i
                v = base + j*6+(i+1)%6
                faces.append((u,v,v+6,u+6))
    for i in range(5):
        a = (i+.5)*tau/5
        at = (.051*cos(a),.051*sin(a))
        ring('holes',[(.09,.001),(.095,.014),(.098,.013),(.098,.001)],14,0,at)
        ring('bolt',[(.096,.001),(.096,.0095),(.104,.0095),(.107,.007),(.107,.001)],6,a,at)
    ring('rotor',[(.025,.044),(.025,.165),(.043,.165),(.043,.044)],56)
    ring('holes',[(.026,.160),(.027,.164),(.041,.164),(.041,.16)],56)
    for k in range(24):
        for j in range(2):
            a = (k+j*.31)*tau/24
            r = .119+.026*j
            ring('holes',[(.043,.0028),(.044,.003),(.044,.0001)],5,a,(r*cos(a),r*sin(a)))
    verts, faces = parts['caliper']
    for i in range(9):
        a = (i-4)*.129
        verts.extend((x, r*cos(a), r*sin(a)) for x,r in
                     [(.018,.126),(.018,.188),(.048,.19),(.063,.179),(.063,.128),(.05,.117)])
    for i in range(8):
        for j in range(6):
            u, v = i*6+j, i*6+(j+1)%6
            faces.append((u,v,v+6,u+6))
    for key, (verts, faces) in parts.items():
        mesh = bpy.data.meshes.new(key)
        mesh.from_pydata(verts, [], faces)
        mesh.validate()
        mesh.update()
        ob = bpy.data.objects.new(key,mesh)
        bpy.context.collection.objects.link(ob)
        bpy.context.view_layer.objects.active=ob
        ob.select_set(True)
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.mesh.normals_make_consistent(inside=False)
        bpy.ops.object.mode_set(mode='OBJECT')
        bpy.ops.object.shade_smooth_by_angle(angle=.73)
        ob.select_set(False)
    for side in [-1,1]:
        for axle in [-1.326,1.3414]:
            for key in parts:
                ob=bpy.data.objects[key]
                other=ob.copy()
                other.name=('R' if side>0 else 'L')+('F' if axle<0 else 'B')+'_'+key
                bpy.context.collection.objects.link(other)
                other.location=Vector((side*.745,axle,.3266))
                if side<0: other.rotation_euler.z=tau/2
    for key in parts:
        bpy.data.objects.remove(bpy.data.objects[key],do_unlink=True)
