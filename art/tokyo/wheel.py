"""Original alloy sets in Blender. Build one wheel on the X axis, outboard
positive. surfaces.py fits the four copies to measured hubs, not the stance
or camber of the static source models.
"""
from math import cos, sin, tau
import bpy

# Effective rim radius relative to the R34, number of blades and wheel nuts.
DESIGNS = {
    'r34': (1., 6, 5), 'supra': (1., 5, 5), 'bmw': (1.01, 12, 5),
    'mustang': (.998, 5, 5), 'italia': (1.052, 5, 5), 'lada': (.864, 8, 4),
}


def build(style):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    diameter, blades, nuts = DESIGNS[style]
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
    # Recessed seats with a machined outer lip on the two classic cars.
    if style in ('bmw', 'lada'):
        ring('edge', [(.084,.207),(.097,.216),(.119,.222),(.117,.212),(.09,.203)])
    if style == 'bmw':
        for k in range(24):
            a = (k+.5)*tau/24
            ring('bolt', [(.099,.004),(.104,.005),(.105,.0001)], 6, a, (.212*cos(a),.212*sin(a)))

    def spoke(a, profiles):
        verts, faces = parts['rim']
        base = len(verts)
        for r,w,x,bend in profiles:
            t = a+bend
            for dx,s in [(-.027,-1),(-.004,-1),(0,-.82),(0,.82),(-.004,1),(-.027,1)]:
                verts.append((x+dx,r*cos(t)-w*s*sin(t),r*sin(t)+w*s*cos(t)))
        for j in range(len(profiles)-1):
            for i in range(6):
                u = base + j*6+i
                v = base + j*6+(i+1)%6
                faces.append((u,v,v+6,u+6))
    for k in range(blades):
        a = k*tau/blades
        if style == 'bmw':
            for s in (-1,1):
                spoke(a, [(.063,.013,.086,0),(.111,.009,.093,s*.115),
                          (.158,.008,.096,s*.23),(.211,.009,.093,s*.344)])
        elif style == 'mustang':
            for s in (-1,1):
                spoke(a, [(.049,.026,.087,s*.07),(.114,.015,.098,s*.116),
                          (.177,.012,.109,s*.196),(.228,.018,.115,s*.258)])
        elif style == 'italia':
            spoke(a, [(.043,.029,.086,0),(.083,.024,.098,.046),
                      (.169,.016,.116,.134),(.22,.027,.115,.146)])
        elif style == 'supra':
            spoke(a, [(.04,.041,.086,0),(.094,.048,.097,0),(.146,.037,.109,0),
                      (.197,.041,.113,0),(.222,.069,.113,0)])
        elif style == 'lada':
            spoke(a, [(.043,.025,.089,0),(.124,.029,.105,0),(.178,.023,.101,0),(.219,.028,.093,0)])
        else:
            spoke(a, [(.047,.033,.087,0),(.073,.028,.091,0),(.125,.022,.104,0),
                      (.19,.019,.113,0),(.226,.027,.117,0)])
    for i in range(nuts):
        a = (i+.5)*tau/nuts
        at = (.051*cos(a),.051*sin(a))
        ring('holes',[(.09,.001),(.095,.014),(.098,.013),(.098,.001)],14,0,at)
        ring('bolt',[(.096,.001),(.096,.0095),(.104,.0095),(.107,.007),(.107,.001)],6,a,at)
    ring('rotor',[(.025,.044),(.025,.165),(.043,.165),(.043,.044)],56)
    ring('holes',[(.026,.160),(.027,.164),(.041,.164),(.041,.16)],56)
    for k in range(0 if style == 'lada' else 24):
        for j in range(2):
            a = (k+j*.31)*tau/24
            r = .119+.026*j
            ring('holes',[(.043,.0028),(.044,.003),(.044,.0001)],5,a,(r*cos(a),r*sin(a)))
    verts, faces = parts['caliper']
    for i in range(9):
        a = (i-4)*.129+.14
        verts.extend((x, r*cos(a), r*sin(a)) for x,r in
                     [(.018,.126),(.018,.188),(.048,.19),(.063,.179),(.063,.128),(.05,.117)])
    for i in range(8):
        for j in range(6):
            u, v = i*6+j, i*6+(j+1)%6
            faces.append((u,v,v+6,u+6))
    faces.extend([tuple(range(6)),tuple(reversed(range(48,54)))])

    def size(x,y,z):
        # Keep the rolling circle intact when changing rim diameter.
        r = (y*y+z*z)**.5
        f = diameter if r <= .24 else (.24*diameter+(r-.24)*(.3266-.24*diameter)/.0866)/r
        return (x, y*f, z*f)

    for key, (verts, faces) in parts.items():
        mesh = bpy.data.meshes.new(key)
        mesh.from_pydata([size(*p) for p in verts], [], faces)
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
