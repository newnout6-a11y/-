"""Hakone ridge key art. Run with Blender --background --factory-startup."""
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).parent))
from dress import *
from random import Random
from math import sqrt

dest=ROOT/'output/reboot/hakone'
dest.mkdir(exist_ok=True)
rand=Random(112)
args=sys.argv[sys.argv.index('--')+1:]
mode,key=args[:2]
width=int(args[2]) if len(args)>2 else 1152
samples=int(args[3]) if len(args)>3 else 5
scene=setup((width,round(width*.5625)),samples or 48)
sun(scene)

def grainy(name,color,rough,metal,size):
    m=material(name,color,rough,metal)
    t=grain(m,size,5,.66)
    link(m.node_tree,times(m,t,color),shader(m).inputs['Base Color'])
    bump(m,t,.2,.00032)
    return m

steel=grainy('Aged zinc','cfd1cd',.38,.67,137)
post=grainy('Chalk paint','e9e7db',.52,.26,22.)
iron=material('Blackened fastener','5e605b',.48,.74)
asphalt=texture_surface('asphalt_02',(.91,.92,.94),.76,.84)
gravel=texture_surface('gravel_ground_01',(.44,.446,.397))
earth=texture_surface('forest_ground_04',(.59,.61,.41))
white=grainy('Weathered white','f8f4e9',.72,.026,275.)
amber=grainy('Ochre','ec9b21',.69,.02,240.)
red=material('Reflector','eb6c0a',.26,.13,.41)
rust=material('Rust','6e3f1e',.61,.35)
rubber=material('Rubber','16171a',.72)
grove=Grove()
def line(x,y0,y1,w,m,z=.002):
    flat('Edge paint',[(x-w*.5,y0,z),(x+w*.5,y0,z),(x+w*.5,y1,z),(x-w*.5,y1,z)],[(0,1,2,3)],m)
def road():
    for left,right,a,b,mat,tile in [(-5.34,6.65,0,0,asphalt,3.95),(-5.91,-5.32,-.05,-.004,gravel,2.3),
        (-8.2,-5.88,-.38,-.032,earth,2.6),(-19,-8.2,-6.2,-.38,earth,3.),(6.61,10,-.01,.41,gravel,2.4),(9.99,19,.4,7,earth,4.6)]:
        x0,x1=left/tile,right/tile
        p=flat('Mountain road',[(left,-71,a),(right,-71,b),(right,126,b),(left,126,a)],[(0,1,2,3)],mat,
          [(x0,-71/tile),(x1,-71/tile),(x1,126/tile),(x0,126/tile)])
    line(-4.94,-71,120,.16,white)
    line(5.82,-71,120,.13,white)
    line(2.03,-71,120,.139,amber)
    rr=Random(9297)
    tar=material('Bitumen','302d2d',.81)
    for y in [-4.94,-2.62,1.21,4.1,6.8,12.25]:
        x=rr.uniform(-5.45,3.1)
        path=[]
        for i in range(74):
            x+=rr.uniform(.013,.052)
            y+=rr.uniform(-.035,.04)
            path.append((x,y,-.0008))
        pipe('Tar repair',path,rr.uniform(.002,.004),tar,0)
    stones=[material('Gravel',c,.81) for c in ['625e59','665142','4c4d52','716250','534439']]
    for _ in range(530):
        x=rr.choice([rr.uniform(-5.32,-4.71),rr.uniform(2.0,4.5)])
        y=rr.uniform(-5,18)
        v=rr.random()**3*.016+.002
        cube('Stone',(x,y,v*.14),(v*1.6,v,v*.55),rr.choice(stones),0,rr.random()*pi)
    for y in range(-63,108,6):
        cube('Lens road stud',(2.032,y,.007),(.113,.077,.011),amber,.005)
    # Pressed W-beam safety barrier. A thin bead at either edge catches the key.
    profile=[(.035,.41),(.0,.47),(-.093,.505),(-.094,.556),(-.017,.604),(-.017,.634),
             (-.094,.683),(-.094,.734),(.0,.771),(.035,.825)]
    for k in range(-8,17):
        y=k*4.0
        x=-5.675
        p=[(x+dx,dy,z) for dy in [y-.036,y+4.03] for dx,z in profile]
        o=flat('W-beam',p,[(i,i+1,i+11,i+10) for i in range(9)],steel)
        mod=o.modifiers.new('Folded','SOLIDIFY')
        mod.thickness=.005
        bevel(o,.011)
        for h in [.425,.814]:pipe('Fold lip',[(x+.032,y,h),(x+.032,y+4,h)],.012,steel)
        pipe('Column',[(x-.159,y,-.09),(x-.159,y,.82)],.068,post,6)
        pipe('Plug',[(x-.159,y,.815),(x-.159,y,.831)],.071,iron,6)
        for h in [.463,.602,.74]:
            for dy in [-.045,.048]:pipe('Fixing',[(x-.04,y+dy,h),(x+.014,y+dy,h)],.017,iron,1)
        if k%2==0:
            pipe('Marker post',[(x-.16,y,.78),(x-.16,y,1.04)],.018,post)
            pipe('Reflector back',[(x-.159,y-.035,1.052),(x-.159,y+.037,1.052)],.07,post,6)
            pipe('Reflector',[(x-.159,y-.047,1.052),(x-.159,y-.036,1.052)],.056,red,6)

def roadsign():
    s=(-6.04,1.22,2.34)
    a=.46
    pipe('Shizuoka 20 post',[(s[0],s[1],-.31),(s[0],s[1],2.58)],.042,steel,6)
    for j,(file,count,w,h,d) in enumerate([('route20',6,.79,.79,0),('passname',4,.77,.182,-.51)]):
        face=material(file,'dfdedc',.47,.14)
        link(face.node_tree,tex(face,WORK/(file+'.png')),shader(face).inputs['Base Color'])
        def pt(u,v,l=.073):
            return (s[0]+(u-.5)*w*cos(a)+l*sin(a),s[1]+(u-.5)*w*sin(a)-l*cos(a),s[2]+(v-.5)*h+d)
        uv=[(.5+.485*cos(pi*k/3),.5+.485*sin(pi*k/3)) for k in range(6)] if j==0 else [(0,0),(1,0),(1,1),(0,1)]
        sign=flat('Pass sign',[pt(u,v) for u,v in uv],[tuple(range(count))],face,uv)
        mod=sign.modifiers.new('Aluminium sheet','SOLIDIFY')
        mod.thickness=.019
        bevel(sign,.003)
        for u in [.2,.8]:
            pipe('Bolt',[pt(u,.5,.061),pt(u,.5,.081)],.009,steel)

def landscape():
    for i in range(180):
        y=rand.uniform(-9,42)
        x=rand.uniform(-6.68,-5.28)
        grove.place('grass_medium_02',x,y,-.066-.14*max(0,-5.92-x),rand.uniform(.61,1.67),rand.random()*6,rand.randrange(5))
    for i in range(34):
        y=rand.uniform(-18.,56.)
        x=rand.uniform(-9,-6.8)
        grove.place('shrub_04',x,y,-.42-.34*max(0,-8-x),rand.uniform(.5,1.84),rand.random()*6)
    for i in range(13):
        grove.place('rock_moss_set_01',rand.uniform(-7.25,-5.95),rand.uniform(-2,30),-.18,rand.uniform(.046,.21),rand.random()*6,rand.randrange(6))
    # Car windows see the reverse slope and tree crowns outside the frame.
    for i in range(38):
        x=rand.uniform(9.,15.)
        y=rand.uniform(-38,45)
        grove.place('fir_tree_01',x,y,.24+(x-9)*.55,rand.uniform(.81,1.64),rand.random()*6,2)
    for i in range(38):
        x=rand.uniform(-27,-12)
        y=rand.uniform(-36,57)
        if -2<y<32:continue
        grove.place('fir_tree_01',x,y,-7.9,rand.uniform(.64,1.6),rand.random()*6,2)
    for x,y,z,k in [(-7.8,34,-2,1.31),(-8.1,28,-1,.96),(-8.6,-6,-2,1.42),
                     (-14.6,2,-5,.91),(-9.4,22,-2,.84),(-7.6,18,-1.2,.72)]:
        grove.place('fir_sapling_medium',x,y,z,k,rand.random()*6,1)
    for i in range(24):
        grove.place('shrub_04',rand.uniform(6.98,10),rand.uniform(4,40),.03,rand.uniform(.74,3.4),rand.random()*6)
    # A low bank of leaves just off the tarmac.
    for i in range(25):
        grove.place('fern_02',rand.uniform(-6.8,-5.7),rand.uniform(0,22),-.16,rand.uniform(.32,.86),rand.random()*6,rand.randrange(4))

road()
roadsign()
landscape()
car(key,args[4] if len(args)>4 else None)
camera(scene,(6.16,-7.81,1.21),(-.67,.06,.973),62,11)
bpy.context.view_layer.update()
scene.render.filepath=str(dest/(mode+'.png'))
if mode=='hakone':
    for im in bpy.data.images:
        if im.filepath:
            im.filepath=bpy.path.relpath(im.filepath,start=str(dest))
    scene.render.filepath='//hakone.png'
    bpy.context.preferences.filepaths.save_version=0
    bpy.ops.wm.save_as_mainfile(filepath=str(dest/'Hakone.blend'),compress=True,relative_remap=False)
if samples:
    bpy.ops.render.render(write_still=True)
    print('Saved',scene.render.filepath)
