"""North Quay • original modular engineering kit for KERBLINE.
Rebuild with Blender 4.3+: blender -b -t 2 --factory-startup --python tools/quay/forge.py
The runtime reads COLOR_0 as linear-light paint and TEXCOORD_0.x as a finish id.
All dimensions in metres. Authoring helpers accept (lateral, height, toward camera).
"""
from math import sin, cos, sqrt, pi, tau
from pathlib import Path
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

BASE = Path(__file__).resolve().parents[2]
OUT = BASE / 'public' / 'quay'
OUT.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)

# 0 painted steel, 1 oxide, 2 concrete, 3 glass, 4 warm light, 5 cold light,
# 6 enamel, 7 retroreflective sign, 8 black rubber, 9 emergency green, 10 safety net.
STEEL, PAINT, STONE, GLASS, LAMP, LED, TILE, SIGN, RUBBER, EXIT, NET = range(11)
ice=0xd2dbd9
ivory=0xebe6d7
hull=0x50626a
graphite=0x253239
ink=0x111a22
steel=0x84969f
steel2=0x607682
concrete=0xb7b6ad
rust=0xbe5438
rust2=0x853624
signal=0xffb33c
clear=0xe1f8ff
lamp=0xffd196
led=0xcdf0fc
green=0x81f7c9

def lin(n):
    a = n / 255.
    return a / 12.92 if a < .04045 else ((a + .055) / 1.055) ** 2.4

def v(x,y,z):
    return Vector((x,y,z))

def add(p,q):
    return tuple(a+b for a,b in zip(p,q))

def cross(a,b):
    return Vector(a).cross(Vector(b)).normalized()

def step(p,rx,hz):
    return (p[0]+rx, p[1]+hz, p[2])

def rim(x,y,w,h,b):
    """Octagonal parted corners. Returns a counterclockwise cross-section."""
    b=min(w/2*.98,h/2*.98,b)
    if b<.0001: return [(x-w/2,y-h/2),(x+w/2,y-h/2),(x+w/2,y+h/2),(x-w/2,y+h/2)]
    return [(x-w/2+b,y-h/2),(x+w/2-b,y-h/2),(x+w/2,y-h/2+b),(x+w/2,y+h/2-b),
            (x+w/2-b,y+h/2),(x-w/2+b,y+h/2),(x-w/2,y+h/2-b),(x-w/2,y-h/2+b)]

class Kit:
    """An evaluated Blender mesh per component. Flat flanges share one shader draw."""
    def __init__(self, name):
        self.name=name
        self.ps=[]
        self.fs=[]
        self.co=[]
        self.fx=[]

    def face(self,ps,col,mode=STEEL):
        ps=[tuple(p) for p in ps]
        if len(ps)<3: return
        i=len(self.ps)
        self.ps.extend((x,-z,y) for x,y,z in ps)
        self.fs.append(tuple(range(i,i+len(ps))))
        if isinstance(col,tuple):
            col,mode=col
        self.co.append(col)
        self.fx.append(mode)

    def loft(self,rows,col,mode=STEEL,caps=True,loop=True,reverse=False):
        n=len(rows[0]); styles=col if isinstance(col,list) else None
        for a,b in zip(rows,rows[1:]):
            for j in range(n if loop else n-1):
                k=(j+1)%n
                p=[a[j],a[k],b[k],b[j]]
                self.face(p[::-1] if reverse else p,styles[j] if styles else col,mode)
        if caps:
            self.face(rows[0] if reverse else rows[0][::-1],styles[0] if styles else col,mode)
            self.face(rows[-1][::-1] if reverse else rows[-1],styles[0] if styles else col,mode)

    def slab(self,x,y,z,w,h,d,col,mode=STEEL,b=.0):
        self.loft([[(u,t,k) for u,t in rim(x,y,w,h,b)] for k in [z-d*.5,z+d*.5]],col,mode)

    def facade(self,cc,z,d,col,mode=STEEL):
        self.loft([[(u,t,k) for u,t in cc] for k in [z-d*.5,z+d*.5]],col,mode)

    def tube(self,p,q,r,col,mode=STEEL,n=6,r2=None,caps=True):
        a,b=Vector(p),Vector(q)
        axis=(b-a).normalized()
        if axis.length<1e-3: return
        u=axis.cross(v(0,1,0) if abs(axis.y)<.8 else v(1,0,0)).normalized()
        vv=axis.cross(u)
        uv=[u*cos(tau*(j+.5)/n)+vv*sin(tau*(j+.5)/n) for j in range(n)]
        self.loft([[c+w*radius for w in uv] for c,radius in [(a,r),(b,r2 if r2 is not None else r)]],col,mode,caps)

    def beam(self,p,q,w,h,col,mode=STEEL,bevel=0):
        a,b=Vector(p),Vector(q)
        axis=(b-a).normalized()
        u=axis.cross(v(0,0,1) if abs(axis.z)<.86 else v(0,1,0)).normalized()
        vv=axis.cross(u)
        self.loft([[c+u*x+vv*y for x,y in rim(0,0,w,h,bevel)] for c in [a,b]],col,mode)

    def yprofile(self,cc,col,mode=STEEL,b=.11):
        # rings on a vertical spine (x, height, z, width, depth)
        self.loft([[(u,y,t) for u,t in rim(x,z,w,d,b)]for x,y,z,w,d in cc],col,mode,reverse=True)

    def lathe(self,prof,col,mode=STEEL,n=28,x=0,z=0,caps=False):
        rows=[[(x+rx*sin(tau*j/n),y,z+rz*cos(tau*j/n)) for j in range(n)]for y,rx,rz in prof]
        self.loft(rows,col,mode,caps)

    def finish(self,ao=True):
        mesh=bpy.data.meshes.new(self.name)
        mesh.from_pydata(self.ps,[],self.fs)
        mesh.update()
        obj=bpy.data.objects.new(self.name,mesh)
        bpy.context.collection.objects.link(obj)
        # Bake short-range cavity occlusion onto each polygon with Blender's BVH.
        # No lightmaps and no expensive per-frame GTAO on low-end GPUs.
        tree=BVHTree.FromPolygons(self.ps,self.fs,all_triangles=False)
        rays=[v(cos(t*2.39996)*sqrt((t+.5)/12),sin(t*2.39996)*sqrt((t+.5)/12),sqrt(1-(t+.5)/12)) for t in range(12)]
        colors=mesh.color_attributes.new(name='Albedo',type='FLOAT_COLOR',domain='CORNER')
        uv=mesh.uv_layers.new(name='Finish')
        attr=mesh.color_attributes['Albedo']
        for f in mesh.polygons:
            idx=f.index
            mode=self.fx[idx]
            rgb=self.co[idx]
            shade=1.
            if ao and mode not in (LAMP,LED,EXIT,NET):
                n=f.normal.normalized()
                origin=f.center+n*.016
                u=n.cross(v(0,0,1) if abs(n.z)<.76 else v(0,1,0)).normalized()
                vu=n.cross(u)
                acc=0
                for a,b,c in rays:
                    hit=tree.ray_cast(origin,u*a+vu*b+n*c,2.1)
                    if hit[0] is not None:
                        acc+=max(0.,1.-hit[3]/2.1)
                shade=max(.31,1.-.7*acc/len(rays))
            color=tuple(lin((rgb>>t)&255)*shade for t in (16,8,0))+(1.,)
            for i in f.loop_indices:
                attr.data[i].color=color
                uv.data[i].uv=(mode,.5)
        mesh.calc_loop_triangles()
        print(self.name,'triangles',len(mesh.loop_triangles))
        return obj

def harbour_pylon():
    a=Kit('Sail')
    # Split shell: a shallow channel between the two ribs breaks up the sky reflection.
    for k in [-1,1]:
        stations=[(11.4,-3.5,1.6,3.28,5.3),(11.2,.95,1.25,3.16,5.15),
                  (10.95,2.2,1.,3.05,4.42),(10.35,6.7,.32,2.58,3.78),
                  (9.34,10.9,-.39,2.21,3.42),(8.38,14.9,-1.,2.04,3.2),
                  (6.39,21.5,-2.03,1.74,2.73),(4.48,27,-2.95,1.56,2.41),
                  (2.38,33,-3.93,1.42,2.19),(1.5,36.05,-4.45,1.36,2.03)]
        a.yprofile([(k*x,y,z,w,d) for x,y,z,w,d in stations],
                    [steel2,hull,ivory,ice,ice,ice,ice,steel2],b=.22)
        for F in [-1,1]:
            # Narrow service channel with cap flashing.
            a.yprofile([(k*x,y,z+F*d*.5,w*.41,.065) for x,y,z,w,d in stations],graphite,b=.018)
            a.yprofile([(k*(x+w*.16),y,z+F*(d*.5+.036),.048,.04) for x,y,z,w,d in stations],steel,b=0)
        for i in [1,3,5,7,8]:
            x,y,z,w,d=stations[i]
            a.yprofile([(k*x,y-.065,z,w+.055,d+.15),(k*x,y+.065,z,w+.055,d+.15)],hull,b=.22)
        a.yprofile([(k*11.4,-6,1.3,4.,6.),(k*11.35,-.17,1.3,4.,6.),
                    (k*11.16,.75,1.2,3.55,5.55)],concrete,STONE,b=.49)
        a.yprofile([(k*11.05,.7,1.2,3.42,5.5),(k*10.91,2.6,.95,3.17,4.99)],rust,PAINT,b=.35)
        for j in range(5):
            a.slab(k*11.05,1.+.28*j,3.932-.099*j,1.81,.064,.11,graphite)
        a.slab(k*10.4,6.1,2.414,.51,2.54,.135,graphite,b=.08)
        for j in range(3):
            a.slab(k*10.4,5.22+.84*j,2.533,.216,.66,.11,clear if j else signal,LED)
        a.slab(k*1.53,36.09,-4.48,1.52,.45,2.4,rust,PAINT,.08)
        a.tube((k*1.53,36.29,-4.38),(k*1.53,36.81,-4.38),.125,0xff4120,LAMP,8)
        # Main deckwork: structural bolt plates, inspection light, anti-corrosion pipes.
        for d in [-2.4,2.4]:
            a.slab(k*9.76,1.32,1.09+d,.379,1.82,.3,graphite)
            a.slab(k*9.76,2.32,1.09+d,.55,.194,.68,steel)
            a.slab(k*9.65,2.45,1.09+d,.41,.154,.52,lamp,LAMP)
    a.beam((-6.5,21.5,-2.04),(6.5,21.5,-2.04),.95,2.3,steel2,bevel=.18)
    a.beam((-6.41,21.5,-.87),(6.41,21.5,-.87),.39,.062,graphite)
    a.slab(0,21.16,-.79,5.1,.09,.102,clear,LED)
    a.beam((-1.61,35.54,-4.37),(1.61,35.54,-4.37),1.25,2.,ice,bevel=.27)
    for k in [-1,1]:
        a.beam((k*7.2,18.86,-1.72),(k*4.1,21.3,-2.04),.95,1.72,ice,bevel=.158)
        a.slab(k*5.19,22.14,-1.08,.12,.52,.13,steel)
        for i in range(8):
            x=k*(.27+i*.685)
            a.slab(x,22.495,-1.02,.04,1.04,.04,hull)
        a.beam((k*.014,23,-1.02),(k*5.65,23,-1.02),.06,.06,hull)
    a.finish()

def watch():
    a=Kit('Control')
    # Splayed VTS control room above a tapered cast-in-place tower.
    a.lathe([(-6,10.,9.),(-.6,10.,9.),(.14,9.56,8.6)],concrete,STONE,24,caps=True)
    a.lathe([(.08,6.78,6.1),(.5,6.73,6.06),(3.66,5.6,4.7),(4.02,4.69,4.14),
             (15.7,3.39,3.15),(20.17,3.13,2.86)],ice,STONE,24,caps=True)
    def ring(y,rx,rz,h,col,mode=STEEL):
        a.lathe([(y,rx,rz),(y+h,rx,rz)],col,mode,24,caps=True)
    for y in [4.12,4.74,5.3,10.,15.65,19.46]:
        ring(y,max(3.26,5.19-.11*y),max(3.03,4.57-.1*y),.135,steel2)
    for j in range(12):
        u=tau*j/12
        def rail(y,rx,rz):
            return (rx*sin(u),y,rz*cos(u))
        a.beam(rail(3.57,5.29,4.68),rail(19.99,3.15,2.99),.26,.37,steel)
        if j%2==0:
            a.beam(rail(1.1,6.53,6.),rail(3.33,5.86,5.11),.085,.193,lamp,LAMP)
    a.lathe([(19.88,3.18,3.1),(20.43,5.2,4.78),(21.61,8.41,6.94),(21.93,8.74,7.1)],steel2,STEEL,24)
    ring(21.96,9.07,7.28,.31,ink)
    ring(22.28,8.73,7.06,.34,rust,PAINT)
    ring(22.54,8.64,6.93,.42,ice)
    for i in range(24):
        u=tau*i/24
        def f(q,y,rx,rz):
            return (rx*sin(q),y,rz*cos(q))
        top=f(u,26.22,8.47,6.87)
        bottom=f(u,22.91,7.22,5.89)
        a.face([bottom,f(u+tau/24,22.91,7.22,5.89),f(u+tau/24,26.22,8.47,6.87),top],
               0xbfe6ec if i%8 in (2,3,4,6) else 0xf89747,GLASS)
        a.beam(bottom,top,.15,.2,graphite)
        if i%2:
            a.beam(f(u,22.9,8.64,6.91),f(u,23.9,8.64,6.91),.061,.061,steel2)
            a.beam(f(u,23.9,8.64,6.91),f(u+tau/12,23.9,8.64,6.91),.05,.06,steel2)
    ring(26.19,9.19,7.6,.37,graphite)
    ring(26.56,9.24,7.65,.24,ivory)
    ring(26.82,9.26,7.67,.15,lamp,LAMP)
    ring(26.98,9.19,7.59,.34,hull)
    a.lathe([(27.32,9.2,7.6),(28.2,4.3,3.51)],ice,STEEL,24)
    ring(28.13,4.31,3.49,.54,steel2)
    a.tube((0,28.57,0),(0,36,0),.31,graphite,n=8,r2=.14)
    a.slab(0,32.41,0,8.97,.66,.65,ice,b=.23)
    a.slab(0,32.41,.31,8.33,.42,.011,graphite,b=.13)
    a.tube((0,36,0),(0,36.66,0),.263,0xff3319,LAMP,n=10)
    for k in [-1,1]:
        a.tube((k*2.11,28,0),(k*2.11,33.31,0),.078,hull,n=5)
        a.tube((k*2.11,30.6,0),(k*2.11,32.36,0),.15,ice,n=5)
    a.finish()

def arch(rx,ry):
    # Elliptic cap on vertical tangent piers, softened shoulder.
    return [(-rx,-.86),(-rx,2.6)]+[(rx*sin(t*pi/24),3.85+ry*cos(t*pi/24))for t in range(-12,13)]+[(rx,2.6),(rx,-.86)]

def ring(a,row1,row2,z1,z2,col,mode=STEEL):
    a.loft([[(x,y,z1)for x,y in row1],[(x,y,z2)for x,y in row2]],col,mode,False,False)

def cut(a,rx,ry,z,w,d,col):
    p=arch(rx,ry)
    ring(a,p,arch(rx+w,ry+w),z,z,col)
    ring(a,p,p,z,z-d,graphite)

def portal():
    a=Kit('Throat')
    p=arch(9.07,4.42)
    outer=arch(10.47,5.82)
    # Real annulus rather than a box in front of the road.
    ring(a,p,outer,1.12,.61,ice,STONE)
    ring(a,p,p,1.12,-.37,hull)
    ring(a,outer,outer,.61,-.5,graphite)
    cut(a,9.18,4.53,1.17,.245,.15,ivory)
    cut(a,9.48,4.83,1.032,.087,.08,ink)
    for n in range(2):
        cut(a,9.72+n*.24,5.07+n*.24,.92-n*.09,.16,.08,concrete)
    top=[(x,13.04)for x,y in outer[2:-2]]
    ring(a,outer[2:-2],top,-.38,-.38,concrete,STONE)
    a.slab(0,12.96,-2.06,69,.74,5.3,hull,b=.3)
    a.slab(0,13.32,-1.98,69.6,.19,5.68,ice,b=.06)
    a.slab(0,11.24,.14,15.,2.34,.9,graphite,b=.32)
    a.slab(0,11.16,.64,14.72,1.99,.14,ink,b=.235)
    for j in range(-16,17):
        a.slab(j*2,14.,-.18,.087,1.42,.086,hull)
    for y in [13.84,14.58]:
        a.slab(0,y,-.18,66.3,.078,.091,steel)
    for k in [-1,1]:
        a.slab(k*22.47,3.4,-3.,24.1,18.8,5.22,concrete,STONE)
        a.slab(k*10.4,8.21,-2.19,.63,9.24,3.59,concrete,STONE)
        # Honey-coloured service recesses and corrugated intake gills.
        a.slab(k*13.45,6.07,-.1,5.66,12.88,.8,rust,PAINT,b=.18)
        for j in range(13):
            a.slab(k*(10.9+.423*j),6.18,.39,.047,12.15,.13,rust2,PAINT)
        for j in range(8):
            x=k*(17.+j*2.33)
            a.slab(x,5.11,-.12,.3,15.67,.7,steel2,b=.135)
            a.slab(x,11.82,.38,.54,.3,.77,hull)
            if not j%3:
                a.slab(x,11.66,.64,.43,.146,.39,lamp,LAMP)
        for n in range(2):
            x=k*(20.31+8.98*n)
            a.slab(x,5.32,-.13,7.9,7.16,.79,graphite,b=.31)
            for j in range(16):
                a.slab(x,2.29+j*.409,.334,7.55,.14,.41,steel2)
        a.slab(k*13.5,6.05,.46,5.31,3.69,.26,ink,b=.237)
        # Bespoke two-part stencilled "07": a machined loop plus two angled strokes.
        x=k*13.5-1.11
        y=6.06
        loops=[]
        for w,h,b in [(1.93,2.92,.438),(.725,1.922,.195)]:
            loops.append([(u,t,.628)for u,t in rim(x,y,w,h,b)])
        for j in range(8):
            q=(j+1)%8
            a.face([loops[0][j],loops[0][q],loops[1][q],loops[1][j]],ivory,SIGN)
        a.slab(x+2.172,y+1.163,.643,1.98,.586,.086,ivory,SIGN)
        a.beam((x+2.87,y+.96,.643),(x+1.84,y-1.36,.643),.626,.086,ivory,SIGN)
        for j in range(7):
            a.beam((k*9.62,.3+j*.46,1.152),(k*10.19,.6+j*.46,1.152),.18,.07,signal,SIGN)
        # Portal ventilation house; channel pivots on the deck.
        a.slab(k*17.1,14.95,-5.08,9.,3.2,5.0,steel2,b=.4)
        a.slab(k*17.1,16.55,-5.08,9.6,.29,5.53,graphite,b=.11)
        a.slab(k*17.1,14.93,-2.55,8.23,2.31,.19,ink,b=.21)
        for j in range(7):
            a.slab(k*17.1,14.1+.28*j,-2.37,8.12,.083,.26,steel)
        a.tube((k*21,16.65,-4.1),(k*21,22.72,-4.1),.102,steel)
        a.tube((k*21,22.71,-4.1),(k*21,23.06,-4.1),.149,0xff4a26,LAMP)
        # Two arrow boxes hang from the crown. Inner clearance exceeds 5.9 m.
        x=k*3.75
        a.slab(x,6.25,.72,2.34,1.07,.48,ink,b=.174)
        for i in [-1,1]:
            a.beam((x+i*.4,6.37,.989),(x,6.0,.989),.133,.097,green,EXIT)
            a.slab(x+i*.77,6.96,.65,.053,.84,.051,ink)
        a.slab(x,6.37,.989,.136,.58,.126,green,EXIT)
    a.finish()

def tunnel():
    a=Kit('Vault')
    inner=arch(8.932,4.122)
    d=5.05
    front=inner[2:-2]
    ring(a,front,front,-d,d,0x434748)
    for z in [-d+.068,0]:
        ring(a,front,front,z,z+.108,graphite)
        cut(a,8.85,4.04,z+.12,.11,.104,steel2)
    for k in [-1,1]:
        x=k*8.932
        for y1,y2,col,mode in [(-.59,1.15,0x3a4548,STONE),(1.15,1.39,ivory,TILE),
                            (1.39,1.8,rust,PAINT),(1.8,1.86,0x4f4438,STEEL),
                            (1.86,3.85,0xcdd3c8,TILE)]:
            a.face([(x,y1,d),(x,y1,-d),(x,y2,-d),(x,y2,d)],col,mode)
        # Transit cable trough with three distinct feeder lines.
        for j in range(3):
            a.tube((k*(8.57-.05*j),4.05+.25*j,-d),(k*(8.57-.05*j),4.05+.25*j,d),
                   .082 if j else .118,0x894236 if j==1 else 0x282d32,n=7,caps=False)
        for x,y in [(k*1.54,7.67),(k*2.15,7.56)]:
            a.tube((x,y,-d),(x,y,d),.116,hull,n=7,caps=False)
        for z in [-4.72,.19]:
            a.beam((k*8.85,3.83,z),(k*8.34,3.83,z),.123,.124,steel)
            a.beam((k*8.34,3.8,z),(k*8.34,4.79,z),.095,.111,steel)
        # Protected sodium side lamps; cool work lights on the roof.
        a.slab(k*7.84,5.36,.13,.6,.41,6.54,ink,b=.135)
        a.slab(k*7.68,5.272,.13,.365,.25,6.1,lamp,LAMP,b=.08)
        a.slab(k*5.23,6.82,1.27,.724,.37,5.96,steel2,b=.135)
        a.slab(k*5.19,6.59,1.27,.51,.099,5.73,0xffe9c2,LAMP,b=.039)
        a.slab(k*5.3,6.52,1.27,.085,.038,5.74,graphite)
        for z in [-.54,2.98]:
            a.slab(k*5.23,6.68,z,.775,.49,.082,hull)
        a.slab(k*8.74,1.02,0,.31,.14,d*2,graphite)
        a.slab(k*8.86,1.94,0,.079,.055,d*2,steel)
        a.slab(k*8.79,1.37,-.5,.133,.053,1.24,clear,LED)
    a.finish()
    b=Kit('Lift')
    for k in [-1,1]:
        b.slab(k*8.725,2.225,0,.44,3.25,2.66,ink)
        b.slab(k*8.53,2.19,0,.133,2.99,2.14,0x607d7a)
        b.slab(k*8.44,2.19,0,.053,2.99,.036,ink)
        b.slab(k*8.47,3.73,0,.22,.21,2.54,green,EXIT)
        b.slab(k*8.45,1.91,.26,.183,.069,.33,steel)
        for j in [-1,1]:
            b.slab(k*8.46,2.73,j*.521,.1,.625,.567,ink)
        b.slab(k*8.49,2.1,1.91,.421,1.508,.713,0x9b3224,PAINT)
        b.slab(k*8.27,2.3,1.91,.052,.377,.084,ivory,SIGN)
        b.slab(k*8.27,2.3,1.91,.052,.084,.377,ivory,SIGN)
        # Flush ventilation pods with vane inserts and flanged shut rings.
        x=k*3.31
        b.tube((x,6.58,-2.45),(x,6.58,1.15),.566,hull,n=14)
        b.tube((x,6.58,.856),(x,6.58,1.209),.622,steel,n=16)
        b.tube((x,6.58,1.208),(x,6.58,1.225),.548,ink,n=16)
        for j in range(10):
            q=tau*j/10
            def blade(r,off):
                return (x+r*cos(q+off),6.58+r*sin(q+off),1.24)
            b.face([blade(.126,0),blade(.504,.16),blade(.52,.46),blade(.126,.32)],steel)
        b.tube((x,6.58,1.21),(x,6.58,1.33),.152,steel,n=8)
        for z in [-2,.51]:
            b.slab(x,7.22,z,.134,.586,.36,graphite)
    b.finish()

def launch():
    """Timing station: a slender mezzanine between two folded shoulder fins."""
    a=Kit('Launch')
    yellow=0xffd44e
    shell=0xced1cc
    for k in [-1,1]:
        # Feet, anchor plates, vents and longitudinal braces clear the impact rail.
        a.yprofile([(k*10.29,-5.,-.8,3.15,6.93),(k*10.29,.26,-.8,3.15,6.93),
                    (k*10.29,.98,-.83,2.42,6.2)],concrete,STONE,b=.3)
        a.yprofile([(k*10.29,.94,.39,1.65,2.71),(k*10.22,1.62,.36,1.65,2.71),
                    (k*9.81,5.47,-.14,1.38,2.05),(k*9.32,6.95,-.32,2.14,1.86),
                    (k*9.33,8.89,-.24,2.17,2.1)],hull,b=.19)
        a.yprofile([(k*10.48,1.13,1.71,1.19,.24),(k*9.94,5.62,.91,1.29,.24),
                    (k*9.29,6.83,.82,2.33,.21),(k*9.37,8.71,.8,2.41,.22)],shell,b=.095)
        a.beam((k*10.51,1.28,1.862),(k*9.93,5.57,1.081),.46,.124,graphite)
        a.beam((k*10.51,1.31,1.942),(k*9.93,5.54,1.162),.199,.039,yellow,SIGN)
        a.beam((k*10.46,1.03,-3.13),(k*9.73,6.24,-.82),.65,.81,steel2,bevel=.132)
        a.beam((k*10.11,3.11,-2.29),(k*10.11,3.11,.15),.213,.231,steel)
        a.slab(k*9.13,7.38,1.14,2.152,1.72,.58,graphite,b=.14)
        for i in range(8):
            a.slab(k*9.13,6.85+i*.147,1.456,1.81,.055,.127,steel)
        # Intense white downlighting, not a red/green start sequence.
        a.slab(k*6.32,6.55,.31,4.63,.305,1.42,graphite,b=.081)
        for j in range(4):
            a.slab(k*(4.75+j*1.025),6.43,.31,.797,.164,1.088,0xffecd1,LAMP,b=.067)
        a.slab(k*8.55,6.33,.87,.099,.21,.27,ink)
        a.slab(k*8.55,6.31,1.038,.107,.066,.069,lamp,LAMP)
        for j in range(3):
            a.slab(k*(7.36+j*.261),7.73,1.491,.128,1.467,.062,yellow if j<2 else ivory,SIGN)
        for j in range(3):
            a.slab(k*10.29,1.42+j*.36,2.065,1.29,.149,.183,graphite)
    # Deck, fascia, parapet, maintenance catwalk, track scanners and camera.
    a.facade([(-11.33,6.78),(-10.72,6.36),(-8.54,6.36),(-6.85,6.69),
              (6.85,6.69),(8.54,6.36),(10.72,6.36),(11.33,6.78),(11.33,8.79),
              (10.88,9.06),(-10.88,9.06),(-11.33,8.79)],-.23,2.82,graphite)
    a.slab(0,7.717,1.257,15.857,2.177,.332,ink,b=.17)
    a.slab(0,8.971,.11,22.95,.237,3.34,ice,b=.101)
    a.slab(0,8.788,1.63,21.39,.088,.216,steel2)
    a.slab(0,6.564,.36,14.24,.122,1.42,steel)
    a.slab(0,6.453,1.11,12.68,.089,.164,yellow,SIGN)
    for i in range(17):
        x=-10.4+i*1.30
        a.slab(x,9.54,-.81,.052,.941,.052,graphite)
    for y in [9.54,10.01]:
        a.slab(0,y,-.81,20.86,.058,.058,steel2)
    for x in [-2.89,2.89]:
        a.slab(x,6.311,.01,1.693,.465,1.12,ink,b=.167)
        for dx in [-.48,0,.48]:
            a.tube((x+dx,6.30,.546),(x+dx,6.30,.691),.156,steel2,n=8)
            a.tube((x+dx,6.30,.691),(x+dx,6.30,.716),.121,0x73aeba,n=8)
    a.slab(-7.67,9.99,-.097,.132,1.96,.148,graphite)
    a.slab(-7.32,10.87,-.097,.82,.12,.142,graphite)
    a.slab(-7.04,10.84,.38,.503,.427,1.17,shell,b=.085)
    a.slab(-7.04,10.84,.999,.397,.307,.106,ink,b=.045)
    a.finish()

def terminal():
    """Single export for STS bogies, asymmetric boom, hoist and spreader."""
    a=Kit('Terminal')
    coral=0xc76242
    dapple=0xd88152
    ivory2=0xe4dfcf
    # Piled landing pier, with replaceable sacrificial fenders.
    a.slab(0,-1.28,0,27.2,3.2,17.1,0x485660,STONE,b=.27)
    a.slab(0,.31,0,27.44,.42,17.38,0x737a79,b=.11)
    for k in [-1,1]:
        for i in [-12,-6,0,6,12]:
            a.slab(i,-.69,k*8.652,1.13,2.41,.5,ink,RUBBER)
        z=k*5.
        a.slab(0,.58,z,26.924,.137,.255,ink)
        for side in [-1,1]:
            # Wheel trucks, steering supports and channels in each raked leg.
            x=side*10.18
            a.slab(x,1.15,z,5.31,1.19,1.37,graphite)
            a.slab(x,2.02,z,4.42,.69,1.64,coral,b=.19)
            for j in [-1,1]:
                a.slab(x+j*1.61,1.1,z+k*.71,1.064,.85,.17,steel2)
            top=side*6.06
            a.yprofile([(x,2.31,z,2.09,1.49),(side*8.91,8.7,z,2.44,1.52),
                        (top,20.44,z,1.66,1.32),(top,22.2,z,2.27,1.51)],coral,b=.07)
            a.beam((x,2.46,z+k*.751),(top,20.96,z+k*.682),.78,.081,rust2)
            a.beam((side*9.15,8.65,z),(0,21.53,z),.481,.732,coral)
            a.beam((top,21.24,z),(top,21.24,0),.821,1.014,hull)
            a.beam((x,6.74,z),(x,6.74,0),.59,.667,steel2)
            # Forward section of the tower is striped for aviation visibility.
            a.beam((top,23.,z),(-.76,36.2,z),1.08,.81,dapple)
            a.beam((-.76,36.1,z),(-1.35,38.93,z),1.03,.82,ivory2)
            a.slab(x,4.24,z+k*.9,.84,.367,.15,ivory2,SIGN)
        a.slab(.0,8.63,z,18.15,1.46,1.43,coral,b=.17)
        a.slab(.0,8.54,z+k*.757,17.61,.691,.08,rust2)
        # Crane boom is a welded variable-depth plate girder rather than wire.
        a.facade([(-19,21.44),(40.82,21.44),(41.47,22.09),(41.47,22.84),(34.44,23.13),
                  (7.39,24.16),(-10.48,24.16),(-19,23.47)],z,1.326,coral)
        a.slab(11.11,21.47,z,60.49,.181,1.61,steel2)
        a.slab(11.11,21.27,z+k*.833,60.49,.157,.241,ivory2)
        for i in range(14):
            x=-18.44+4.54*i
            depth=2.38-max(x-7.,0)*.036
            a.slab(x,21.53+depth*.5,z+k*.717,.211,depth,.115,rust2)
            if i%3==0:
                a.slab(x+.91,21.28,z,.986,.221,.664,0xffddb1,LAMP)
        a.slab(-1.34,38.92,z,2.12,1.46,1.316,coral)
        a.slab(-1.34,39.78,z,.289,.364,.345,0xff4d26,LAMP)
        a.slab(-1.34,38.83,z*.5,1.51,.94,5.01,coral)
        # Backstay and twin seaward stays. Boom hinges and insulators.
        for tx,ty in [(-17.5,23.57),(13.51,23.89),(26.27,23.45),(39.71,22.89)]:
            a.tube((-1.2,38.91,z),(tx,ty,z),.093,steel2,n=4,caps=False)
            a.slab(tx,ty,z,.63,.622,.81,graphite)
        a.slab(41.05,22.179,z,.856,1.44,1.44,ivory2)
        a.slab(41.1,23.04,z,.32,.31,.31,0xff3c21,LAMP)
        # Slotted machinery houses on the upper gantry, one rigid spreader below.
        a.slab(-12.79,26.251,z*.78,9.85,4.67,2.45,ivory2,b=.37)
        a.slab(-12.79,28.61,z*.78,10.29,.289,2.72,steel2)
        a.slab(-12.61,26.31,z*1.028,8.49,2.81,.251,hull)
        for i in range(4):
            a.slab(-12.61,25.38+.608*i,z*1.065,8.18,.194,.171,steel)
        a.slab(24.01,20.86,z*.5,5.23,1.09,5.44,graphite)
        for x in [21.99,26.03]:
            a.tube((x,20.42,z*.48),(x,11.34,z*.48),.082,hull,n=4,caps=False)
        a.slab(24.01,10.92,z*.62,4.23,.758,6.47,dapple)
        a.slab(24.01,11.44,z*.52,3.9,.398,5.41,ink)
        a.slab(24.01,10.58,z*1.14,4.91,.557,.55,0xe4aa36)
    # Trolley and offset windowed driver's cabin; retain directional read through fog.
    a.slab(-12.79,25.15,0,9.62,2.32,5.82,hull)
    a.slab(14.52,20.45,-.85,3.81,1.62,8.72,coral,b=.21)
    a.slab(14.52,18.84,3.79,4.03,3.43,3.33,ice,b=.17)
    a.slab(14.52,18.84,3.79,4.15,1.77,3.53,0xc1a679,GLASS)
    for i in [-1,1]:
        a.slab(14.52+i*.724,18.84,5.60,.113,1.91,.16,ink)
    a.slab(14.52,17.03,3.79,4.21,.25,3.39,graphite)
    a.slab(14.52,16.813,3.79,1.81,.196,1.59,0xffdfa4,LAMP)
    a.slab(40.87,22.19,0,.71,1.09,10.83,coral)
    a.finish()

def swing():
    """A rail-mounted service crane, counterweighted jib and observation cab."""
    a=Kit('Hoist')
    amber=0xd9943a
    orange=0xc76a37
    a.slab(0,-2.57,0,15.57,5.06,15.9,0x50555b,STONE,b=.38)
    a.slab(0,.072,0,15.78,.391,16.09,steel2,b=.155)
    for side in [-1,1]:
        x=side*4.73
        a.slab(x,.31,0,.361,.251,15.293,graphite)
        for k in [-1,1]:
            z=k*4.181
            a.slab(x,1.11,z,1.95,1.37,4.23,hull,b=.214)
            a.slab(x,1.86,z,2.063,.751,3.738,orange,b=.22)
            a.yprofile([(x,2.11,z,1.83,2.13),(side*3.36,8.45,k*3,1.58,2.01),
                        (side*2.47,10.69,k*2.53,2.13,2.31)],orange,b=.159)
            a.beam((x+side*.926,2.13,z),(side*3.91,8.48,k*3.4),.118,.731,rust2)
            a.slab(side*3.94,6.2,k*3.76,2.031,.29,2.189,ivory)
            a.beam((side*4.45,4.194,z),(0,9.99,z*.622),.42,.523,orange)
            a.beam((side*3.2,8.17,z*.723),(side*3.2,8.17,.0),.52,.946,steel2)
    a.slab(0,10.38,0,7.3,1.97,7.09,0xc07336,b=.24)
    a.lathe([(11.28,3.79,3.79),(11.566,3.79,3.79),(11.82,3.41,3.41),
             (12.176,3.41,3.41),(12.301,3.86,3.86)],graphite,n=20,caps=True)
    a.slab(-1.622,13.,0,12.22,1.45,7.859,amber,b=.18)
    a.slab(-4.691,15.61,0,5.741,3.922,6.034,ivory,b=.35)
    a.slab(-4.691,17.63,0,6.03,.28,6.361,steel)
    a.slab(-7.574,15.61,0,.315,3.831,5.438,graphite)
    for k in [-1,1]:
        a.slab(-4.88,15.61,k*3.061,3.89,1.871,.173,hull,b=.12)
        for i in range(4):
            a.slab(-4.88,14.993+i*.412,k*3.175,3.81,.111,.189,steel2)
        for i in range(9):
            a.slab(-7.31+i*1.43,14.065,k*3.83,.081,1.183,.081,graphite)
        a.slab(-1.621,14.62,k*3.83,11.49,.068,.097,amber)
        z=k*1.97
        a.beam((-2.66,13.63,z),(-1.5,25.83,z*.67),.821,.76,orange,bevel=.075)
        a.beam((3.43,14.16,z),(-1.5,25.83,z*.67),.689,.72,amber,bevel=.07)
        a.slab(-1.5,25.87,z*.67,1.46,1.56,.86,ivory,b=.16)
        a.tube((-1.5,26.24,z*.67),(-7.04,17.89,z),.116,graphite,n=6)
        # Tie rods, tapering lattice boom.
        for t in [.59,.955]:
            a.tube((-1.5,26.24,z*.67),(3.31+20.*t,16.48+6.34*t,z*.82),.074,ink,n=5)
        def joint(t,sign):
            return (3.31+20.*t,15.+6.34*t+sign*(1.45-.61*t),z*(.867-.387*t))
        for sign in [-1,1]:
            a.beam(joint(.0,sign),joint(1.,sign),.364,.414,amber)
        for i in range(16):
            sign=i%2*2-1
            a.beam(joint(i/16,sign),joint((i+1)/16,-sign),.159,.149,orange)
            if not i%3:
                p=joint(i/16,1)
                a.beam(p,(p[0],p[1],.0),.151,.151,amber)
        a.tube((21.19,20.79,k*.69),(21.19,11.16,k*.53),.068,graphite,n=6)
        a.slab(21.19,11.26,k*.75,1.05,1.416,.224,amber,b=.171)
    a.slab(-1.50,25.92,0,1.31,1.68,2.74,ivory,b=.167)
    a.slab(-1.50,26.97,0,.312,.533,.318,0xff512e,LAMP)
    a.slab(3.31,15.29,0,1.52,3.31,3.91,amber,b=.3)
    a.slab(22.666,21.31,0,1.85,2.04,2.61,orange,b=.32)
    a.tube((21.15,11.35,-.93),(21.15,11.35,.93),.392,steel2,n=10)
    a.slab(21.19,10.651,0,1.081,.163,1.62,0xffd477,LAMP)
    # Raked front and floor window, leading sill and instrument panel.
    a.facade([(2.5,11.9),(4.79,11.9),(5.71,13.91),(5.71,15.85),(2.5,15.85)],2.83,2.63,ice)
    a.facade([(3.39,12.21),(4.43,12.21),(5.82,14.01),(5.82,15.288),(3.39,15.288)],2.83,2.71,0x758d92,GLASS)
    a.slab(4.49,13.9,4.23,.145,2.794,.132,graphite)
    a.slab(4.09,16.01,2.83,3.771,.314,2.982,steel)
    a.slab(4.09,11.773,2.83,1.581,.192,2.117,0xffca78,LAMP)
    a.finish()

harbour_pylon()
watch()
portal()
tunnel()
launch()
terminal()
swing()
bpy.ops.export_scene.gltf(
    filepath=str(OUT / 'north.glb'), export_format='GLB',
    export_copyright='KERBLINE / Original North Quay scenery',
    export_animations=False, export_materials='NONE', export_vertex_color='ACTIVE',
    export_texcoords=True, export_normals=True, export_yup=True,
    export_active_vertex_color_when_no_material=True, export_all_vertex_colors=False,
)
