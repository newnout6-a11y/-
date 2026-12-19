# KERBLINE — original Blender coachwork for the game. Metres.
# Build with: blender -b --factory-startup -t 2 -P art/coachwork/build.py
# Game-space x right, y up, nose along -z; meshes are created Z-up in Blender.
from pathlib import Path
from math import sin, cos, pi, exp, sqrt, copysign, atan2
from mathutils import Vector as V
import bpy, math, sys, os, json
TAU = pi * 2
ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'src' / 'render' / 'coachwork'
OUT.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.edit.use_global_undo = False
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'
scene['product'] = 'Kestrel S • Mica R / KERBLINE'
scene['note'] = 'Model reference origin lies on ground halfway between wheel axles. Right-wheel and steering components are modelled at their own pivots.'
def xyz(x,y,z): return V((x,y,z))
def clamp(t): return max(0,min(1,t))
def mix(a,b,t): return a+(b-a)*t
def s(a,b,x):
    t=clamp((x-a)/(b-a))
    return t*t*(3-2*t)
def h(x,knots):
    if x<=knots[0][0]: return knots[0][1]
    for i,(bx,by) in enumerate(knots[1:]):
        if x<=bx:
            ax,ay=knots[i]
            px,py=knots[max(0,i-1)]
            nx,ny=knots[min(len(knots)-1,i+2)]
            t=(x-ax)/(bx-ax)
            return mix(ay,by,t*t*(3-2*t)) + (bx-ax)*t*(1-t)*((1-t)*(by-py)/(bx-px)-t*(ny-ay)/(nx-ax))
    return knots[-1][1]
def gauss(x):return exp(-x*x)
def powr(x,a):return copysign(abs(x)**a,x)
def cc(col):return tuple(((col>>i)&255)/255 for i in (16,8,0))
def steps(n):return [i/n for i in range(n+1)]
def ev(o,x):return o(x) if callable(o) else o
def material(col,kind):
    title = f'M{kind:02d} {col:06X}'
    mat=bpy.data.materials.get(title)
    if not mat:
        mat=bpy.data.materials.new(title)
        mat.diffuse_color=(*[v**1.9 for v in cc(col)],.46 if kind==2 else 1.)
        mat.metallic=.84 if kind in (3,13,14) else .4 if kind==0 else .1
        mat.roughness=.17 if kind in (0,2,3) else .45
    return mat
class Part:
    def __init__(self,name,group,transform=None,quality=1):
        self.name=name
        self.group=group
        self.quality=quality
        self.transform=transform
        self.verts=[]; self.faces=[]; self.uv=[]; self.k=[]; self.col=[]; self.mat=[]; self.mats={}
    def panel(self,n,m,func,color=0xf1ede3,kind=0,uv=None,flip=False,full=False):
        # One connected patch. Shared interior edges remove discontinuities at station lines.
        q=1 if full else self.quality
        us=steps(max(1,round(n*q))) if isinstance(n,int) else n
        vs=steps(max(1,round(m*q))) if isinstance(m,int) else m
        start=len(self.verts)
        sid=self.mats.setdefault((color,kind),len(self.mats))
        rgb=cc(color)
        for j,v in enumerate(vs):
            for i,u in enumerate(us):
                p=func(u,v)
                if self.transform:p=self.transform(p)
                self.verts.append((p[0],-p[2],p[1]))
                self.k.append(float(kind));self.col.append((*rgb,1))
                a,b=uv(u,v) if uv else (u,v)
                self.uv.append((a,1-b))
                if i and j:
                    z=start+j*len(us)+i;w=len(us)
                    f=(z-w-1,z-w,z,z-1)
                    self.faces.append(f[::-1] if flip else f); self.mat.append(sid)
    def ribbon(self,n,curve,width,axis,col,kind,**kw):
        self.panel(n,1,lambda u,v:curve(u)+ev(axis,u)*((v-.5)*ev(width,u)),col,kind,**kw)
    def tube(self,n,curve,r,col,kind=1,sides=6,up=None):
        m=max(2,round(n*self.quality))
        axis=[]; points=[]
        for i in range(m+1):
            t=i/m
            p=curve(t)
            d=curve(min(1,t+.0002))-curve(max(0,t-.0002))
            if d.length<1e-7:d=xyz(0,0,1)
            d.normalize()
            if up is None: ref=axis[-1][0] if axis else xyz(0,1,0)
            else: ref=ev(up,t)
            if abs(ref.dot(d))>.99: ref=xyz(1,0,0) if abs(d.x)<.9 else xyz(0,0,1)
            w=d.cross(ref).normalized()
            a=w.cross(d).normalized()
            axis.append((a,w));points.append(p)
        def value(u,v):
            i=round(u*m);a,w=axis[i]
            return points[i]+(a*cos(v*TAU)+w*sin(v*TAU))*ev(r,u)
        self.panel(m,max(3,round(sides*self.quality)),value,col,kind,full=True)
    def finish(self):
        if not self.verts:return
        mesh=bpy.data.meshes.new(self.name)
        mesh.from_pydata(self.verts,[],self.faces)
        mesh.validate(clean_customdata=False);mesh.update()
        for (col,k) in self.mats:mesh.materials.append(material(col,k))
        mesh.polygons.foreach_set('material_index',self.mat)
        mesh.polygons.foreach_set('use_smooth',[True]*len(mesh.polygons))
        ij=[0]*len(mesh.loops);mesh.loops.foreach_get('vertex_index',ij)
        uv=mesh.uv_layers.new(name="PanelUV")
        uv.data.foreach_set('uv',[v for idx in ij for v in self.uv[idx]])
        # Compact custom channel: shader ID in _STYLE and independent tint in COLOR_0.
        color=mesh.color_attributes.new(name='Finish',type='FLOAT_COLOR',domain='POINT')
        color.data.foreach_set('color',[v for rgba in self.col for v in rgba])
        mesh.color_attributes.active_color=color
        style=mesh.attributes.new(name='_STYLE',type='FLOAT',domain='POINT')
        style.data.foreach_set('value',self.k)
        mesh.update()
        obj=bpy.data.objects.new(self.name,mesh)
        self.group.objects.link(obj)
        obj['triangles']=len(mesh.loop_triangles)
        print(f'{self.name:21}  {len(self.verts):7} vertices {len(mesh.loop_triangles):6} triangles')
        return obj
def batch(title):
    group=bpy.data.collections.new(title)
    scene.collection.children.link(group)
    return group
def export(group,name):
    bpy.ops.object.select_all(action='DESELECT')
    for ob in group.objects:ob.select_set(True)
    bpy.context.view_layer.objects.active=group.objects[0]
    bpy.ops.export_scene.gltf(filepath=str(OUT/(name+'.glb')),export_format='GLB',
        use_selection=True,export_apply=True,export_yup=True,export_materials='NONE',
        export_vertex_color='ACTIVE',export_active_vertex_color_when_no_material=True,
        export_normals=True,export_attributes=True,export_animations=False,
        export_copyright='KERBLINE original fictional vehicle geometry')
    file=OUT/(name+'.glb')
    with file.open('rb') as f:
        f.seek(12);size=int.from_bytes(f.read(4),'little');f.seek(20)
        data=json.loads(f.read(size))
        for mesh in data['meshes']:
            attr=mesh['primitives'][0]['attributes']
            assert all(k in attr for k in ['COLOR_0','TEXCOORD_0','NORMAL','_STYLE']),attr
    print(file.name,file.stat().st_size)
def poly(p,a,b):
    # C1 curve through a polyline with eased, rounded corners. a is normalized.
    t=clamp(a)*(len(p)-1);i=min(len(p)-2,int(t));u=t-i
    p0,p1,p2,p3=[p[max(0,min(k,len(p)-1))] for k in (i-1,i,i+1,i+2)]
    return p1.lerp(p2,u*u*(3-2*u))+(p2-p0)*(u*(1-u)**2*b)-(p3-p1)*(u*u*(1-u)*b)
def oval(u,a=.68):return powr(cos(TAU*u),a),powr(sin(TAU*u),a)
def round_rect(part,center,w,hg,d,col,kind=1,power=.38,slope=0,steps=24):
    # Rounded, tapered face and return with narrow highlights on the bevel.
    def fn(u,v):
        x,y=oval(u,power)
        scale,depth=v
        return center+xyz(w*.5*scale*x,hg*.5*scale*y,d*depth+slope*x*scale)
    part.panel(steps,[(.92,-.52),(1,-.31),(1,.20),(.95,.44),(.86,.50),(.001,.50)],fn,col,kind,uv=lambda u,v:(u,v[0]))
def bridge(part,a,b,r,col,k=1,sides=6):
    part.tube(2,lambda t:a.lerp(b,t),r,col,k,sides)
BODY=0xe8e5db; BLACK=0x0f1317; INK=0x1c242b; RUBBER=0x12161a; GLASS=0x223748
ALLOY=0xb7bec3; STEEL=0x626b70; CARBON=0x252b30; FIRE=0xff1e0a; CREAM=0xffce83
X=xyz(1,0,0);Y=xyz(0,1,0);Z=xyz(0,0,1)


F=-2.252;R=2.248;AX=1.33;ARCH=.379;TIRE=.352;CW=-1.055;BODY0=.139
def model(compact=False,low=False):
    # The two monocoques share the same suspension hard-points in design space.
    # A short-body transform changes track, wheelbase and overhang independently.
    ident='Mica' if compact else 'Kestrel'
    name=ident+('Traffic' if low else 'Driver')
    group=batch(name)
    q=.49 if low else 1
    def fit(p):
        if not compact:return p
        x,y,z=p
        z2=z*(2.49/2.66)-.081*s(1.75,2.28,z)+.079*s(-1.75,-2.28,z)
        y2=y*.983-.047*s(.63,.33,abs(abs(z)-AX))*s(.96,.70,y)
        return xyz(x*.924,y2,z2)
    shell=Part(name+'Body',group,fit,q)
    glass=Part(name+'Glass',group,fit,q)
    opt=Part(name+'Lights',group,fit,q)
    hood=Part(name+'Bonnet',group,fit,q)
    # Values are stations, centre height, shoulder height, track radius. Panel ridges
    # merge into the window sills, flanks and rolled corners of both fascias.
    cap=2.075 if compact else 1.778
    if compact:
        crowns=[(F,.697),(-2.13,.733),(-1.76,.773),(-1.33,.808),(CW,.855),(-.61,.852),(.04,.872),(.64,.912),(1.3,.956),(1.8,.972),(cap,.965),(R,.968)]
        shoulders=[(F,.731),(-1.96,.81),(-1.45,.9),(-1.12,.906),(-.7,.883),(.1,.906),(.71,.935),(1.3,.987),(1.76,1.005),(R,.975)]
        widths=[(F,.896),(-2.017,.964),(-1.39,.99),(-.79,.956),(-.3,.938),(.3,.938),(.93,.977),(1.45,.989),(1.9,.966),(R,.93)]
    else:
        crowns=[(F,.632),(-2.174,.68),(-1.95,.709),(-1.51,.76),(CW,.815),(-.74,.833),(-.11,.816),(.54,.853),(1.18,.897),(cap,.916),(1.95,.933),(2.134,.967),(R,1.01)]
        shoulders=[(F,.666),(-2.03,.779),(-1.65,.858),(-1.32,.885),(-1.04,.868),(-.6,.838),(.04,.833),(.5,.879),(.96,.968),(1.4,1.004),(1.79,.988),(2.11,.974),(R,.962)]
        widths=[(F,.886),(-2.035,.957),(-1.375,.994),(-.96,.967),(-.43,.913),(.08,.906),(.5,.933),(.97,.971),(1.39,.996),(1.82,.986),(R,.931)]
    width=lambda z:h(z,widths)
    shoulder=lambda z:h(z,shoulders)
    crown=lambda z:h(z,crowns)
    def roll(u):
        # Roll the bonnet over the shoulder into the vertical return. At u=1
        # dx/du is zero but dy/du is not. A hard cutoff leaves a white nick just
        # above the outer side of the headlight when the strip lights move.
        a=abs(u)
        t=clamp((a-.87)/.13)
        return copysign(a+.13*t*t*(1-t),u)
    def depth(z,u):
        # Half-elliptic turn of the quarter panels; no flat rear corners.
        a=abs(u)
        turn=min(a,1)**3.93
        return z+(.251*s(-1.69,F,z)-.211*s(1.69,R,z))*turn
    def deck(z,u):
        a=abs(u)
        front=s(F,-1.806,z)*s(-.78,-1.14,z)
        rear=s(.28,1.28,z)*s(R,2.07,z)
        edge=clamp((a-.87)/.13)**2
        delta=shoulder(z)-crown(z)
        y=crown(z)+delta*s(.24,.868,a)-.037*edge-.016*a*a*(1-edge)
        y+=.011*gauss((a-.73)/.119)*rear
        y+=.024*gauss((a-.57-.076*s(F,CW,z))/.102)*front
        y-=.014*gauss((a-.376)/.157)*front
        y-=.009*gauss((a-.68)/.04)*front
        y+=.018*gauss((a-.812)/.08)*front
        return xyz(width(z)*roll(u),y,depth(z,u))
    def lowat(z):
        a=abs(abs(z)-AX)
        if a<=ARCH:return TIRE+sqrt(max(0,ARCH*ARCH-a*a))
        return mix(TIRE,BODY0,s(ARCH,ARCH+.047,a))
    def widthAt(z,y):
        belt=shoulder(z)-.037
        drop=clamp((belt-y)/(belt-BODY0))
        arch=abs(abs(z)-AX)
        door=s(.67,.08,abs(z))
        d=s(.83,.38,arch)
        radial=sqrt(arch**2+(y-TIRE)**2)
        flank=.018*sin(drop*pi)-.019*sin(drop*TAU)**2+.009*sin(drop*TAU*1.6)
        flank+=.016*gauss((drop-.19)/.106)-.012*gauss((drop-.276)/.063)
        flank-=.047*door*gauss((drop-.666)/.281)
        # The upper character line dies away at the bumper instead of
        # crumpling into a concave dent where three panels meet.
        flank=mix(flank,.006*sin(pi*drop),s(1.751,2.172,abs(z)))
        flare=.013*gauss((radial-.402)/.034)-.01*gauss((radial-.475)/.067)
        return width(z)+mix(flank,flare,d)*s(0,.075,drop)-.053*s(.45,BODY0,y)*(1-.8*d)
    def side(k,z,y,push=0):
        return xyz(k*(widthAt(z,y)+push),y,depth(z,1))
    def bodyShape(k,z,t):
        y=mix(shoulder(z)-.037,lowat(z),t)
        return side(k,z,y)
    # Separate bonnet used in the front cameras only; no second shell over the seats.
    for a,b,n in [(F,CW,33),(cap,R,16)]:
        shell.panel(56,n,lambda u,v:deck(mix(a,b,v),u*2-1),BODY,0)
    if not low:
        hood.panel(46,25,lambda u,v:deck(mix(F,CW,v),u*2-1),BODY,0)
    sill=.861 if compact else .834
    for k in [-1,1]:
        shell.panel(10,50,lambda u,v:deck(mix(CW,cap,v),k*mix(sill,1,u)),BODY,0)
        # Stations sampled around each wheel as a circle rather than a strip.
        zs=[mix(F,R,i/round(64*q)) for i in range(round(64*q)+1) if abs(abs(mix(F,R,i/round(64*q)))-AX)>.43]
        for z0 in (-AX,AX):
            zs+=[z0+ARCH*cos(t*pi) for t in steps(round(30*q))]
            zs+=[z0+r*sign for sign in [-1,1] for r in (.391,.401,.419,.426)]
        zs=sorted(zs)
        shell.panel(zs,max(10,round(19*q)),lambda z,v:bodyShape(k,z,v),BODY,0,full=True)
        for axle in (-AX,AX):
            # Rolled lip and the wheel well, closed to the undertray.
            curve=[(axle+r,TIRE-(TIRE-BODY0)*s(ARCH,ARCH+.047,r)) for r in [.426,.414,.4,.39]]
            curve.extend([(axle+ARCH*cos(t*pi),TIRE+ARCH*sin(t*pi)) for t in steps(round(30*q))])
            curve.extend([(axle-r,TIRE-(TIRE-BODY0)*s(ARCH,ARCH+.047,r)) for r in [.39,.4,.414,.426]])
            def lip(a,v):
                z,y=a
                direction=xyz(0,max(0,y-TIRE),z-axle).normalized()
                z+=direction.z*v*.022;y+=direction.y*v*.022
                return side(k,z,y,.0025+.003*sin(v*pi))
            shell.panel(curve,2,lip,BODY,0,uv=lambda a,v:((a[0]-axle)+.5,v))
            shell.panel(curve,2,lambda a,v:lip(a,0)-X*(v*k*.321),0x07090c,12,uv=lambda a,v:((a[0]-axle)+.5,v))
            if not low:
                shell.panel(curve,1,lambda a,v:lip(a,0)-X*k*.012*v+Y*.001,INK,1,uv=lambda a,v:((a[0]-axle)+.5,v))
        # Chiselled rocker, lip shadow, recessed handle and door cut lines.
        def rocker(u,v):
            z=mix(-.91,.91,u)
            y=.116+.082*v+.046*v*s(.57,1,u)
            return side(k,z,y,.044+.021*sin(v*pi)-.024*v)
        shell.panel(23,6,rocker,BLACK,12)
        shell.ribbon(21,lambda u:rocker(u,.328)+k*X*.002,.008,Y,STEEL,3)
        if low:continue
        def cut(coords,r=.003):
            pts=[xyz(0,y,z) for z,y in coords]
            def fn(u):
                p=poly(pts,u,.38);return side(k,p.z,p.y,.004)
            shell.tube(5*len(pts),fn,r,0x0e1114,12,4)
        doorEnd=.53 if compact else .59
        cut([(-.766,shoulder(-.76)-.033),(-.802,.665),(-.79,.439),(-.757,.29),(-.681,.237),(-.336,.219),(.119,.216),(.36,.249),(doorEnd-.027,.359),(doorEnd+.052,.621),(doorEnd+.036,shoulder(doorEnd)-.036)])
        if compact:
            # Three-door hatch: the rear-light quarter is fixed, no extra door.
            cut([(.548,.90),(.568,.924),(.581,.948)],.0022)
        hz=.384
        for hand in [hz]:
            def handle(u,v):
                x,y=oval(u,.49);z=hand+.102*x*v
                return side(k,z,.741+.013*x+.019*y*v+(hand-hz)*.119,.006)
            shell.panel(20,1,lambda u,v:handle(u,max(.001,v)),0x0a1013,12)
            shell.panel(18,3,lambda u,v:handle(u,.034+.769*v)+xyz(k*.003,.002,0),STEEL,3)
        # Scalloped gill aft of front arch and tapered lower side channel.
        if not compact:
            def intake(u,v):
                z=mix(-.832,-.473,u)+v*.025
                y=mix(.581,.69,v)+u*.038-v*u*.086
                return side(k,z,y,.006)
            shell.panel(9,3,intake,0x171b1e,8)
            shell.tube(12,lambda u:intake(u,.015),.0045,STEEL,3,4)
            for j in range(2):
                shell.ribbon(8,lambda u:intake(u,.26+.35*j)+X*k*.003,.005,Y,0x373f45,1)
        for piece in (shell,hood):
            line=lambda t:deck(mix(-2.199,CW,t),k*(.523+.121*t+.023*sin(t*pi)))+Y*.002
            piece.tube(26,line,.0034,BLACK,12,5)
            if not compact:
                # Paired hood pressure extractors follow the surface, beneath narrow louvers.
                def vent(u,v):
                    return deck(mix(-1.742,-1.294,v),k*(.29+.103*u+.078*v+.009*sin(pi*v)))+Y*.003
                piece.panel(4,9,vent,0x13191c,8)
                for j in range(5):
                    v=.096+j*.174
                    piece.panel(5,2,lambda a,b:vent(a,v+.102*b)+Y*(.002+.012*b),INK,1)
    shell.panel(2,4,lambda u,v:xyz((u-.5)*1.47,.14,mix(-2.123,2.115,v)),0x0a0e10,12)
    # Greenhouse: a single cambered roof/windshield spline with a tapered rear.
    heights=[(CW,.854),(-.78,1.124),(-.33,1.454),(-.09,1.533),(.204,1.563),(.86,1.596),(1.132,1.566),(1.342,1.525),(1.574,1.415),(1.852,1.226),(cap,.967)] if compact else [(CW,.815),(-.81,.997),(-.445,1.244),(-.248,1.311),(.041,1.349),(.332,1.352),(.612,1.307),(.947,1.193),(1.306,1.044),(1.587,.96),(cap,.916)]
    half=[(CW,width(CW)*sill),(-.795,.736),(-.34,.679),(.07,.651),(.543,.658),(.936,.687),(1.242,.704),(cap,width(cap)*sill)]
    if compact:half=[(CW,width(CW)*sill),(-.62,.749),(-.1,.687),(.736,.716),(1.324,.729),(cap,width(cap)*sill)]
    def bubble(z,u):
        w=h(z,half)
        a=abs(u)
        y=h(z,heights)-.041*a*a-.027*a**5
        t=max(s(CW+.315,CW,z),s(cap-.34,cap,z))
        return xyz(w*u,mix(y,deck(z,u*sill).y,t),z)
    def frame(k,z,v):
        high=bubble(z,k)
        low=deck(z,sill*k)
        p=low.lerp(high,v)
        p.x+=k*(.022+.018*s(.48,1.46,z))*sin(v*pi)*s(0,.3,high.y-low.y)
        return p
    roofA=-.207 if compact else -.261
    roofB=1.279 if compact else .604
    for z0,z1,kind in [(CW,roofA,2),(roofA,roofB,0),(roofB,cap,2)]:
        part=glass if kind==2 else shell
        def canopy(u,v):return bubble(mix(z0,z1,v),(u*2-1))
        part.panel(32,18,canopy,BODY if kind==0 else GLASS,kind)
        for z in (z0,z1):shell.tube(30,lambda u:bubble(z,u*2-1)+Y*.002,.008,BLACK,12,5)
        if kind==0 and not compact:
            # Recessed dark roof panel between two body-colour rails.
            shell.panel(21,12,lambda u,v:canopy(.052+.896*u,v)+Y*.003,0x191d21,16)
            for edge in (.052,.948):shell.tube(12,lambda v:canopy(edge,v)+Y*.004,.0032,BLACK,12,4)
    for k in (-1,1):
        # A and C pillars bounded by actual window openings.
        aLine=lambda v:mix(-.87,roofA+.092,v)+.055*v*(1-v)
        bLine=lambda v:mix(1.548,1.112,v) if compact else mix(1.078,.52,v)-.035*sin(pi*v)
        def window(u,v):
            return frame(k,mix(aLine(v),bLine(v),u),v)
        def pane(u,v):
            p=window(u,v)
            return p+X*(k*.003)
        for start,end in [(lambda v:CW,aLine),(bLine,lambda v:cap)]:
            shell.panel(18,13,lambda u,v:frame(k,mix(start(v),end(v),u),v),BODY,0)
        for start,end in [(0,.083),(.932,1.)]:
            shell.panel(24,3,lambda u,v:window(u,mix(start,end,v)),BLACK,1)
        glass.panel(28,12,lambda u,v:pane(u,.083+.849*v),GLASS,2)
        for v in (.078,.938):
            shell.tube(22,lambda u:pane(u,v),.012,BLACK,12,6)
        for u in (0,1):shell.tube(16,lambda v:pane(u,v),.017,BLACK,12,6)
        if compact:
            # Match the centre pillar with the door shut line at both ends.
            shell.panel(5,12,lambda u,v:pane(mix(.555,.630,u)-.105*v,v)+X*k*.004,BLACK,12)
            shell.tube(11,lambda v:pane(.556-.105*v,v)+X*k*.006,.0048,STEEL,3,4)
        else:
            shell.panel(3,10,lambda u,v:pane(.754+.034*u-.021*v,v)+X*k*.003,BLACK,1)
        shell.tube(28,lambda u:pane(u,.052)+X*k*.006,.0045,0x828a89,3,4)
        # Rolled glazing side cap and bonded header return.
        shell.tube(36,lambda u:bubble(mix(CW,cap,u),k)+X*k*.006,.013,BODY,0,7)
        shell.tube(30,lambda u:bubble(mix(CW,cap,u),.963*k)+Y*.003,.006,BLACK,1,5)
        if not low:
            shell.tube(28,lambda u:bubble(mix(roofB,cap,u),k*.956)+Y*.004,.0044,0x20292c,12,5)
            # One-piece teardrop mirror cap, smoked rear-facing pane.
            def mirror(u,v):
                a,b=oval(u,.703)
                radius=sin(v*pi)
                return xyz(k*(1.013+.132*a*radius),.966+.056*b*radius+.018*a*radius,-.561-.096*cos(v*pi)+.036*a*radius)
            shell.panel(20,10,mirror,INK,1)
            shell.panel(19,5,lambda u,v:mirror(u*.5,.085+.516*v)+Y*.0025,BODY,0)
            shell.panel(18,3,lambda u,v:mirror(u,.58+.406*v)+Z*.003,0x76848e,3)
            pm=frame(k,-.683,.19)
            shell.tube(6,lambda t:pm.lerp(xyz(k*.97,.964,-.57),t)-Y*(.031*sin(t*pi)),lambda t:mix(.039,.023,t),BLACK,1,8)
    if compact:
        def wing(u,v):
            a=u*2-1
            return xyz(.756*a,1.525-.044*a*a+.022*v+.021*sin(v*pi),1.167+.467*v-.062*a*a)
        shell.panel(32,6,wing,INK,16)
        shell.panel(28,3,lambda u,v:wing(u,v)-Y*.035,BLACK,12)
        shell.panel(27,2,lambda u,v:wing(u,1)-Y*(.035*v),INK,16)
        for k in (-1,1):
            shell.panel(9,3,lambda u,v:wing((k+1)/2,u).lerp(bubble(1.16+.456*u,k),v),BODY,0)
        opt.ribbon(16,lambda u:wing(.318+.364*u,1)+xyz(0,-.015,.003),.016,Y,FIRE,6)
        shell.tube(18,lambda t:bubble(2.009-.027*t,.03+.684*t)+xyz(0,.01,.013),.011,INK,1,5)
    else:
        # Body-colour kick-up with a light carbon trailing edge.
        def wing(u,v):
            a=(u*2-1)*.956
            return deck(2.111+.137*v,a)+xyz(0,.004+v*v*(.028+.016*a*a),.018*v)
        shell.panel(30,5,wing,CARBON,16)
        shell.panel(30,3,lambda u,v:wing(u,1).lerp(deck(R,(u*2-1)*.956),v),INK,16)
        opt.ribbon(17,lambda u:bubble(1.599,(u-.5)*.695)+xyz(0,.004,.009),.012,Y,FIRE,6)
    nose_and_tail(shell,opt,deck,side,widthAt,shoulder,depth,roll,compact,low)
    for piece in (shell,glass,opt,hood):piece.finish()
    return group


def nose_and_tail(body,lamps,deck,side,widthAt,shoulder,depth,roll,hatch,low):
    # Dimensional fascias: belt and splitters close the actual corners of the shell.
    # Every lens and inlet follows the local radius; no floating bumper blocks.
    for front in [False,True]:
        z=F if front else R
        sign=-1 if front else 1
        def skin(u,y,d=0):
            a=abs(u)
            top=deck(z,u)
            h0=shoulder(z)-.037
            b=clamp((top.y-y)/(top.y-BODY0))
            x=mix(top.x,roll(u)*widthAt(z,y),s(0,.12,b))
            if front:
                offset=-.028*s(.5,.28,y)+.008*gauss((y-.464)/.179)
                offset-=.052*s(.63,.45,y)*s(.15,.24,y)*s(.72,.56,a)
                offset+=.006*gauss((a-.699)/.154)
            else:
                offset=-.045*s(.395,.124,y)+.022*gauss((y-.446)/.111)
                offset-=.036*gauss((y-.773)/.106)-.011*gauss((y-.86)/.044)
                offset-=.046*s(.45,.32,a)*s(.396,.474,y)*s(.685,.586,y)
                offset-=.051*s(.46,.35,y)*s(.95,.8,a)
            offset*=s(1,.75 if front else .85,a)*s(0,.24 if front else .15,b)
            if front:
                lip=clamp(b/.191)
                offset+=.029*sqrt(1-(1-lip)**2)*s(1,.794,a)*s(.137,.401,y)
            return xyz(x,y,depth(z,u)+sign*(offset+d))
        def frontpatch(u,t):return skin(u*2-1,mix(BODY0,deck(z,u*2-1).y,t))
        shoulder_rows=steps(15 if low else 26)+[.975,.989,.997]
        body.panel(72,sorted(shoulder_rows) if front else 26,frontpatch,BODY,0)
        # The edge of the aero tray is slightly wider at its ends, not a flat rectangle.
        def splitter(u,v):
            l=u*2-1
            p=skin(l,BODY0,.021+.019*s(.59,.96,abs(l)))
            return p+xyz(l*.015*v,-.021+.033*v+.012*cos(pi*l),sign*(.011*sin(pi*v)-.021*v))
        body.panel(42,4,splitter,INK,16)
        body.panel(42,2,lambda u,v:splitter(u,1).lerp(skin(u*2-1,BODY0),v),CARBON,16)
        body.panel(32,1,lambda u,v:splitter(u,0).lerp(xyz((u*2-1)*.859,.113,z-sign*.375),v),BLACK,12)
        if front:
            ty=.048 if hatch else 0
            for k in [-1,1]:
                # Oblique eyeliner surrounds an inset cluster of three projector blades.
                def lamp(u,v,d=0):
                    a=mix(.427,.993,u)+.026*v*(1-u)
                    y=.512+ty+.039*u+.011*sin(pi*u)+v*(.071+.020*u-.020*u**5)-.004*u**6
                    return skin(a*k,y,.009+d)
                body.panel(27,6,lambda u,v:lamp(u,v),0x0c1217,15)
                # Smoked return follows the side of the front wing; the accent
                # sits in a recess, not on a detached rectangular plate.
                def return_light(u,v):
                    start=lamp(.988,v,.001)
                    target=side(k,F+.174,.575+ty+.046*u+.018*v,.003)
                    return start.lerp(target,u)+X*k*(.009*sin(u*pi))
                body.panel(10,4,return_light,BLACK,15)
                lamps.panel(9,1,lambda u,v:return_light(.084+.691*u,.519+.209*v)+X*k*.002,0x976635,14)
                body.ribbon(20,lambda u:lamp(u,0,.003),.006,Y,0x545961,3)
                for j in range(3):
                    st=.11+.21*j
                    def blade(u,v):
                        return lamp(st+.156*u+.017*v,.15+.38*v,.007)
                    lamps.panel(5,2,blade,0xd7f1ff,7)
                lamps.panel(22,2,lambda u,v:lamp(.035+.938*u,.73+.182*v,.011),0xf7f8ff,7)
                lamps.panel(4,6,lambda u,v:lamp(.917+.044*u,.347+.431*v,.012),0xe7efff,7)
                if not low:
                    body.tube(17,lambda u:lamp(u,.98,.002),.004,INK,12,5)
                    for j in range(5):
                        body.panel(2,3,lambda u,v:lamp(.758+.028*j+.014*u,.15+.41*v,.005),STEEL,3)
                def inlet(u,v,d=0):
                    a=mix(.669+.047*v,.906+.036*v,u)
                    a-=.016*gauss((v-.17)/.23)*(1-u)
                    return skin(k*a,.186+.039*u+.294*v-.005*u*v,.008+d)
                body.panel(14,11,lambda u,v:inlet(u,v),INK,8)
                for j in range(3):
                    body.panel(10,2,lambda u,v:inlet(.038+.921*u,.172+.241*j+.102*v,.008+.015*v),CARBON,16)
                body.panel(4,7,lambda u,v:inlet(.84+.072*u,v,.016+.014*sin(u*pi)),BLACK,1)
                if not low:body.tube(7,lambda v:inlet(.021,v,.011),.006,STEEL,3,5)
            def mouth(u,v,d=0):
                a=(u*2-1)
                r=.607-.143*v+.016*sin(pi*v)
                y=.176+.239*v+.022*(abs(a)**2)+.018*v*abs(a)
                return skin(a*r,y,.007+d)
            body.panel(46,13,lambda u,v:mouth(u,v),0x090f14,8)
            for k in (0,1):
                body.panel(3,12,lambda u,v:mouth(k+(u-.5)*.023,v,.012+.018*sin(pi*u)),INK,16)
                body.tube(28,lambda t:mouth(t,k,.009),.012,CARBON,16,6)
            for j in range(2):
                body.ribbon(24,lambda u:mouth(u,.27+.36*j,.006),.009,Y,0x1b242b,12)
            body.tube(22,lambda u:skin((u-.5)*1.064,.504+.022*abs(u*2-1),.005),.003,BLACK,12,4)
            continue
        # Smoked garnishing over a full-depth shoulder. Two sculpted ruby lenses
        # independently wrap the corners; four light guides define the GT signature.
        def panel(u,v,d=0):
            a=u*2-1
            y=.673+.028*abs(a)**2+.035*s(.725,.98,abs(a))
            if hatch:y+=.011+.049*gauss(a/.47)-.014*a*a
            y+=v*(.176-.064*abs(a)**4+(.046*s(.32,.68,abs(a))-.049*gauss(a/.46) if hatch else 0))
            return skin(a*.986,y,.006+d)
        body.panel(58,10,lambda u,v:panel(u,v),BLACK,15)
        for edge in [0,1]:
            body.tube(39,lambda u:panel(u,edge,.002),.006,INK,12,5)
        def badge(u,v):return panel(.401+.198*u,.317+.388*v,.003)
        lamps.panel(14,4,badge,INK,10)
        if hatch:
            # Vertical quarter-pod lights for Mica. The lower colour-keyed
            # tailgate extends upward into the central registration recess.
            for k in [-1,1]:
                body.tube(12,lambda t:skin(k*(.233+.151*t),.690-.018*t,.004),.002,INK,12,4)
        for k in [-1,1]:
            def curtain(u,v,d=0):
                a=.124+.361*u
                return panel(.5+k*(a+.01*v),.076+.844*v,.005+d)
            lamps.panel(24,5,lambda u,v:curtain(u,v),0x701116,5)
            # Twin razors separated by an unlit horizontal reveal. The upper
            # ribbon extends farther inboard; the lower folds up at the rear corner.
            def ribbon(u,v,d=0):
                a=.006+.971*u
                return curtain(a,.67+.162*v+.034*sin(u*pi),.007+d)
            lamps.panel(26,2,lambda u,v:ribbon(u,v),FIRE,6)
            if hatch:
                lamps.panel(16,3,lambda u,v:curtain(.772+.169*u-.274*v,.144+.578*v,.011),FIRE,6)
                lamps.panel(16,2,lambda u,v:curtain(.18+.645*u,.103+.133*v+.043*u,.007),FIRE,6)
            else:
                for j in range(3):
                    lamps.panel(9,2,lambda u,v:curtain(.135+.265*j+.232*u+.012*v,.257+.162*v+.026*u,.008),FIRE,6)
                lamps.panel(5,7,lambda u,v:curtain(.887+.047*u+.024*v,.244+.516*v,.008),FIRE,6)
            if not low:
                for j in range(7):
                    lamps.panel(2,2,lambda u,v:curtain(.056+.116*j+.045*u,.061+.053*v,.006),0x932319,5)
                body.tube(19,lambda u:curtain(u,1,.003),.005,BLACK,12,4)
            # Narrow marker inset just above each side vent.
            def vent(u,v,d=0):
                a=.736+.183*u+.038*v-.103*(1-u)*s(.65,0,v)
                return skin(k*a,.181+.059*u+.341*v+.028*u*v,.007+d)
            if hatch:
                # Short vertical bumper reflectors; no GT gills on the hatch.
                body.panel(11,7,lambda u,v:vent(.446+.407*u,.113+.681*v),BLACK,12)
                lamps.panel(5,5,lambda u,v:vent(.552+.168*u,.176+.556*v,.007),0x971617,5)
            else:
                body.panel(16,9,lambda u,v:vent(u,v),INK,8)
                for j in range(3):
                    body.panel(9,2,lambda u,v:vent(.043+.886*u,.42+.181*j+.059*v,.004+.009*v),CARBON,16)
                lamps.panel(14,2,lambda u,v:vent(.017+.886*u,.925+.051*v,.009),0xd81914,5)

        # Stamped plate recess with radiused corners.
        def tag(u,v,d=0):
            return skin((u*2-1)*.252,.462+.118*v,.009+d)
        lamps.panel(23,8,lambda u,v:tag(u,v,.006),0xdce3e4,9)
        for v in (0,1):body.tube(14,lambda u:tag(u,v,.003),.006,INK,1,5)
        for u in (0,1):body.tube(5,lambda v:tag(u,v,.003),.006,INK,1,5)
        # Carbon monocoque diffuser, short vertical strakes and twin rolled tips.
        def venturi(u,v,d=0):
            a=(u*2-1)
            top=.394-.046*abs(a)**1.47+.027*gauss((abs(a)-.82)/.14)
            if hatch:top=.348-.069*s(.34,.72,abs(a))+.020*a*a
            y=mix(.119,top,v)
            return skin(a*.83,y,.012+d)
        body.panel(49,12,lambda u,v:venturi(u,v),INK,16)
        body.tube(34,lambda u:venturi(u,.999,.006),.009,CARBON,1,6)
        for j in ([-3,-2,2,3] if hatch else [-3,-2,-1,1,2,3]):
            def strake(u,v):
                return venturi(.5+j*.079+.004*(u-.5),v*.782,.011+.072*(1-v)-.008*(u-.5)**2)
            body.panel(3,4,strake,BLACK,12)
            body.panel(2,4,lambda u,v:strake(1,v)-Z*u*.094*(1-.57*v),INK,16)
        if not hatch:lamps.panel(11,2,lambda u,v:venturi(.451+.098*u,.648+.123*v,.006),0x7c1014,5)
        for sideK in (-1,1):
            def line(u,v):
                x,y=oval(u,1. if hatch else .755)
                if hatch:return xyz(sideK*(.093+x*.081*v),.239+.074*y*v,2.193-.003*x*v)
                return xyz(sideK*(.566+x*.111*v),.246+.066*y*v,2.195-.032*x*v)
            for a,b,d,e,col,kind in [(1.05,.95,-.094,.015,0x43454a,3),(.95,.86,.015,.015,ALLOY,3),(.86,.775,.015,-.016,0x393d41,3),(.775,.001,-.016,-.026,0x05070a,12)]:
                body.panel(28,2,lambda u,v:line(u,mix(a,b,v))+Z*mix(d,e,v),col,kind)
        if not low:
            # One continuous shut line wrapping the lower edge of the actual
            # tailgate, with short returns that disappear beneath the lamps.
            def shut(t):
                x=2*t-1
                a=.754*x if hatch else .823*x
                y=(.419 if hatch else .626)+(.273 if hatch else .063)*abs(x)**(5 if hatch else 8)
                return skin(a,y,.004)
            body.tube(54,shut,.0031,0x181c1f,12,5)
            for sideK in [-1,1]:
                body.tube(11,lambda v:skin(sideK*((.762 if hatch else .825)+.041*v),.841+.084*v,.004),.0032,0x181c1f,12,4)


def cockpit(group):
    # A bonded, tapered rubber blade with an articulated brushed-metal arm.
    wiper=Part('Wiper',group)
    def blade(u,v):
        t,b=oval(v,.43)
        w=.006*(.76+.24*sin(pi*u))
        return xyz(.115+.594*u,.008+.016*sin(pi*u)+w*t,-.004+.007*b+.007*(u-.5)**2)
    wiper.panel(18,7,blade,0x151719,12)
    wiper.panel(21,3,lambda u,v:blade(u,.655+.177*v)-Z*.002,0x40484d,1)
    bridge(wiper,xyz(.005,.003,-.003),xyz(.298,.018,-.02),.007,0x25282a,1,7)
    bridge(wiper,xyz(.298,.018,-.02),xyz(.391,.021,-.008),.008,0x373a3b,1,7)
    round_rect(wiper,xyz(.387,.02,-.015),.048,.023,.013,0x11151a,12,.58,steps=12)
    wiper.finish()
    # A real driver-space mesh. Only the display and the rear-view image are
    # separate screen surfaces; the binnacle, wheel, controls and fascia are 3D.
    static=Part('Fascia',group)
    wheel=Part('Yoke',group)
    base=Part('Seats',group)
    seatsLow=Part('TrafficSeats',group,None,.48)
    leather=0x262930; ink=0x11151b; stitch=0x9b7653; alloy=0x92989a
    suede=0x3c3d3f; trim=0x483f39; brass=0xad8962
    wx=-.376
    for seat in (base,seatsLow):
        cheap=seat is seatsLow
        seat.panel(2,3,lambda u,v:xyz(1.47*(u-.5),.267,-.82+2.12*v),ink)
        seat.panel(16,4,lambda u,v:xyz((u-.5)*1.42,.799+.034*v+.044*(u-.5)**2,1.04+.544*v),ink)
        for k in [-1,1]:
            x=k*.376
            def sideform(u,v):
                height=.431+v*.749
                swell=.248+.038*sin(pi*v)-.096*s(.694,.93,v)-.036*s(.963,1,v)
                curve=(.041+.04*gauss((v-.331)/.26))*u**2+.036*abs(u)**8
                return xyz(x+u*swell,height,.543+.203*v-.051*sin(v*pi)-curve)
            seat.panel(18,19,lambda u,v:sideform(u*2-1,v),leather,0)
            seat.panel(18,12,lambda u,v:sideform(u*2-1,v)+Z*(.067+.054*abs(u*2-1)**3),ink,0)
            seat.panel(16,4,lambda u,v:sideform(u*2-1,1)+Z*(.067+.054*abs(u*2-1)**3)*v+Y*(.024*sin(v*pi)),ink,0)
            seat.panel(10,11,lambda u,v:xyz(x+.443*(u-.5), .386+.032*(u*2-1)**2+.009*sin(v*pi),-.131+.612*v),leather,0)
            for side in [-1,1]:
                seat.panel(5,18,lambda u,v:sideform(side,v)+xyz(.016*side*sin(u*pi),0,.121*u),ink,0)
                if cheap:continue
                seat.tube(19,lambda v:sideform(.744*side,v)-Z*.003,.0026,stitch,0,4)
            if not cheap:
                seat.panel(12,12,lambda u,v:sideform((u*2-1)*.718,v*.79+.016)-Z*.006,0x434244,3)
                for j in range(2):
                    round_rect(seat,sideform((j*2-1)*.347,.718)-Z*.029,.103,.056,-.022,0x12171a,0,.65,steps=15)
            def door(u,v):
                return xyz(k*(.769+.016*sin(u*pi)-.034*sin(v*TAU)),.339+.462*v+.036*u*u,-.976+2.044*u)
            seat.panel(26,9,door,leather,0)
            seat.tube(24,lambda u:door(u,1),.021,ink,0,7)
            seat.tube(26,lambda u:door(u,.82)-X*k*.011,.005,brass,1,5)
            if not cheap:
                seat.tube(17,lambda u:door(.144+.69*u,.573-.153*sin(pi*u))-X*k*.048,.028,ink,0,8)
                def latch(u):
                    return door(.235+.115*u,.704+.039*u)-X*k*(.018+.027*sin(pi*u))
                seat.tube(16,latch,.015,ink,0,8)
                seat.tube(16,lambda u:latch(.088+.824*u)-X*k*.012,.005,0x858283,1,6)
            # With the camera seated at x=-.376, y=1.141, z=.396.
            def pillar(t):
                return xyz(k*(.794-.157*t-.035*sin(t*pi)),.818+.452*t+.018*sin(t*pi),-.864+.746*t)
            def wrap(u,v):
                a,b=oval(u,.58)
                return pillar(v)+xyz(.044*a,.029*b,-.041*b)
            seat.panel(12,13,wrap,0x29282a,0)
            if not cheap:
                # Solid triangular sail and rubber window channel at the base.
                seat.panel(7,5,lambda u,v:pillar(.166*u).lerp(door(.272*u,1),v),0x181c21,0)
                seat.tube(14,lambda v:pillar(v)+xyz(k*.035,.023,-.012),.009,ink,0,6)
                seat.tube(15,lambda v:pillar(v)+xyz(k*-.038,.005,.022),.006,ink,0,6)
        seat.finish()
    # Headliner for the driving view, with a slim dark windshield header.
    static.panel(27,5,lambda u,v:xyz((u-.5)*1.293,1.318-.054*(u*2-1)**2-.016*(v-.5)**2,-.099+.591*v),ink)
    static.tube(27,lambda u:xyz((u-.5)*1.29,1.303-.054*(u*2-1)**2,-.099),.014,0x25262a,0,7)
    # The continuous padded instrument deck curves around both doors.
    # A machined metal reveal sweeps into the passenger-side display.
    def dash(u,v):
        x=1.599*(u-.5)
        curvature=.067*cos(2.62*x)
        left=gauss((x-wx)/.253)
        y=.799+.048*x*x+.016*sin(v*pi)-.047*s(.55,1,v)*left-.009*v
        z=-1.074+.663*v+.055*x*x+curvature*v-.058*left*v
        return xyz(x,y,z)
    static.panel(52,12,dash,0x303133,0)
    static.tube(37,lambda u:dash(u,.91)+Y*.002,.0013,0x9a8268,0,5)
    def dashface(u,v):
        return dash(u,1)+xyz(0,-.389*v,.006+.045*sin(v*TAU)-.013*v)
    static.panel(45,12,dashface,0x26282c,0)
    for yoff,radius,col,kind in [(0,.014,0x26272b,0),(-.027,.004,brass,1),(-.037,.008,ink,0),(-.129,.009,alloy,1)]:
        static.tube(39,lambda u:dash(u,1)+xyz(0,yoff,.008),radius,col,kind,6)
    static.tube(35,lambda u:dash(u,.87)+Y*.0015,.0017,stitch,0,4)
    for k in [-1,1]:
        for i in range(4):
            static.tube(18,lambda u:dash(.5+k*(.041+.378*u),.198+.015*i)+Y*.0025,.003,ink,0,4)
    # Defroster strip, main register and passenger air vents.
    for x,y,z,w,hgt in [(-.683,.741,-.312,.14,.074),(.355,.747,-.298,.591,.059),(-.067,.739,-.278,.137,.071)]:
        # Recessed register mounted in the padded fascia, with a dark return.
        center=xyz(x,y,z-.013)
        round_rect(static,center-Z*.046,w+.033,hgt+.033,.142,0x161b20,0,.38,steps=21)
        round_rect(static,center,w+.016,hgt+.014,.065,0x51575a,1,.37,steps=19)
        round_rect(static,center+Z*.012,w,hgt,.062,0x0b0c0f,0,.37,steps=19)
        for j in [-2,-1,0,1,2]:
            static.tube(9,lambda u:center+xyz((u-.5)*w*.933,hgt*.144*j,.046+.002*sin(pi*u)),.0028,0x53575a if j==0 else 0x343c41,1,4)
        round_rect(static,center+Z*.051,.014,hgt*.75,.009,leather,1,.37,steps=10)
        round_rect(static,center+Z*.059,.036,.013,.009,alloy,1,.37,steps=11)
    # Perforated far speaker and narrow switch rail.
    static.panel(24,4,lambda u,v:dash(.679+.156*u,.36+.202*v)+Y*.002,0x1f2326,3)
    round_rect(static,xyz(.233,.66,-.329),.367,.058,.122,0x17191d,0,.34,steps=21)
    for j in range(7):
        x=.086+j*.049
        round_rect(static,xyz(x,.662,-.279),.046,.031,.037,0x121518,0,.39,steps=10)
        bridge(static,xyz(x-.008,.662,-.259),xyz(x+.008,.662,-.259),.0013,0xff6330 if j==2 else 0x8a9ca1,2,4)
    # Cluster recess and metal chamfer.
    def binnacle(u,v):
        # Concave dash pod with a flat reveal; its brow sits *behind* the
        # instrument glass so that the whole tach strip is visible at all eye heights.
        a=pi*(u-.5)
        x=powr(sin(a),.48)
        y=max(0,cos(a))**.45
        return xyz(wx+(.222-.035*v)*x,.747+(.264-.129*v)*y,-.522-.348*v+.016*x*x)
    static.panel(41,16,binnacle,0x1d1f23,0)
    static.tube(41,lambda u:binnacle(u,0),.007,0x373b40,0,7)
    static.tube(41,lambda u:binnacle(u,.051)+Y*.002,.0016,stitch,0,4)
    static.panel(41,5,lambda u,v:binnacle(u,.11).lerp(xyz(binnacle(u,.11).x,.737,-.648),v),0x0d0f14,0)
    round_rect(static,xyz(wx,.899,-.561),.421,.187,.129,0x111418,0,.299,steps=34)
    round_rect(static,xyz(wx,.906,-.508),.397,.152,.031,0x82817c,1,.302,steps=34)
    round_rect(static,xyz(wx,.906,-.501),.392,.149,.027,0x0b0f13,0,.299,steps=34)
    round_rect(static,xyz(wx,.79,-.552),.432,.104,.197,0x14161a,0,.48,steps=22)
    static.tube(23,lambda u:xyz(wx+.443*(u-.5),.837-.012*sin(u*pi),-.465),.005,leather,0,6)
    bridge(static,xyz(wx,.598,-.51),xyz(wx,.713,-.195),.059,ink,0,12)
    for k in [-1,1]:
        bridge(static,xyz(wx,.706,-.253),xyz(wx+k*.218,.773,-.268),.011,ink,0,9)
        bridge(static,xyz(wx+k*.173,.755,-.265),xyz(wx+k*.23,.772,-.27),.017,leather,0,11)
        round_rect(static,xyz(wx+.12*k,.758,-.255),.038,.149,.024,alloy,1,.5,steps=15)
    # Bridge console and metallic rotary selector.
    round_rect(static,xyz(0,.465,-.122),.289,.34,.926,0x181d22,0,.42,steps=20)
    round_rect(static,xyz(0,.63,-.145),.269,.092,.562,0x23272c,0,.37,steps=18)
    for r,hh,col,kind in [(.047,.688,alloy,1),(.042,.697,ink,0),(.027,.701,brass,1)]:
        static.panel(28,2,lambda u,v:xyz(r*cos(TAU*u)*v,hh,-.045+r*sin(TAU*u)*v),col,kind)
    # Wing mirror shell seen through the driver's side window. Its reflective
    # surface is a crop from the existing rear camera (no extra render pass).
    housings=Part('WingHousings',group)
    for k in [-1,1]:
        mirror_c=xyz(k*.991,.968,-.549)
        bridge(housings,xyz(k*.79,.842,-.692),mirror_c+xyz(-.034*k,-.017,.006),.023,ink,0,8)
        round_rect(housings,mirror_c,.264,.126,.097,ink,0,.66,-.031*k,30)
        round_rect(housings,mirror_c+Z*.024,.244,.111,.063,0x3b3f44,1,.59,-.029*k,27)
    housings.finish()
    # Laminated mirror case: the reflecting surface remains a live render target.
    hinge=xyz(-.085,1.316,-.327)
    bridge(static,xyz(-.148,1.309,-.081),hinge,.011,ink,0,8)
    bridge(static,hinge,xyz(-.072,1.277,-.327),.01,ink,0,8)
    round_rect(static,xyz(-.072,1.264,-.307),.311,.098,.041,ink,0,.33,steps=33)
    round_rect(static,xyz(-.072,1.264,-.289),.298,.084,.017,0x536268,1,.36,steps=30)
    bridge(static,xyz(-.109,1.224,-.278),xyz(-.096,1.224,-.278),.001,0xb2d8c2,2,4)
    static.finish()
    # Three-spoke hand wheel with flattened lower rim and thumb bolsters.
    def rim(u,v):
        a=u*TAU; b=v*TAU
        x=sin(a);y=cos(a)
        grip=gauss((abs(y)-.352)/.144)
        r=.182+(.021+.004*grip)*cos(b)-.003*grip
        return xyz(x*r,y*r+max(0,-.804-y)*.112,(.023+.004*grip)*sin(b)+.002*grip)
    wheel.panel(108,16,rim,0x323437,3)
    wheel.panel(6,16,lambda u,v:rim((u-.5)*.015,v)*1.014,0xef9d48,2)
    for k in [-1,1]:
        def spoke(u,v):
            return xyz(k*(.042+.134*u),.013*sin(pi*u)+mix(-.042+.013*u,.034+.007*u,v),.023-.014*u+.004*sin(pi*v))
        wheel.panel(13,6,spoke,alloy,1)
        wheel.panel(11,4,lambda u,v:spoke(u,.089+.828*v)+Z*.003,ink,0)
        wheel.tube(9,lambda u:spoke(u,.092)+Z*.004,.0022,alloy,1,5)
        wheel.tube(8,lambda u:xyz(k*(.023+.022*u),-.037-.128*u,.026-.024*u),.011,alloy,1,6)
        for i in range(3):
            for j in range(2):
                x=k*(.086+i*.021)
                c=xyz(x,.012-.023*j,.026-.002*i)
                round_rect(wheel,c,.018,.017,.013,0x3d4044,0,.42,steps=9)
                bridge(wheel,c+xyz(-.004,0,.007),c+xyz(.004,0,.007),.00085,0xcbd6d9,2,4)
                if i==1 and j==0:bridge(wheel,c+xyz(0,-.004,.007),c+xyz(0,.004,.007),.00085,0xcbd6d9,2,4)
        wheel.tube(37,lambda u:rim((u*.443+.017)*k,.356)+Z*.0015,.0011,stitch,0,4)
    wheel.panel(7,8,lambda u,v:xyz((u-.5)*(.044+.03*v),-.04-.119*v,.022-.019*v),ink,0)
    round_rect(wheel,xyz(0,-.004,.027),.147,.123,.049,ink,0,.68,steps=28)
    round_rect(wheel,xyz(0,-.004,.04),.136,.11,.039,0x37383a,3,.71,steps=30)
    # Abstract satin-metal kites, no logo or marque borrowed from a real vehicle.
    for k in [-1,1]:
        wheel.panel(5,2,lambda u,v:xyz(k*(.004+.025*u+.003*v),-.012+.018*u+.005*v,.0615+.001*sin(pi*v)),0xc2bfb7,1)
    wheel.finish()


def roadgear(group,low=False):
    q=.51 if low else 1
    prefix='Light' if low else 'Full'
    tyre=Part(prefix+'Tyre',group,None,q)
    spoke=Part(prefix+'Rim',group,None,q)
    brake=Part(prefix+'Rotor',group,None,q)
    pad=Part(prefix+'Caliper',group,None,q)
    def ring(a,r,x):return xyz(x,cos(a)*r,sin(a)*r)
    def spin(part,pts,col,kind,res=60):
        part.panel(res,pts,lambda u,p:ring(u*TAU,*p),col,kind,uv=lambda u,p:(u,p[0]))
    spin(tyre,[(.247,-.119),(.292,-.133),(.333,-.128),(.347,-.114),(.352,-.083),(.352,.087),(.348,.112),(.336,.129),(.311,.137),(.284,.139),(.268,.136),(.243,.12)],0x1e2123,4)
    if not low:
        for r in [.278,.322]:
            spin(tyre,[(r-.003,.136),(r,.14),(r+.002,.136)],0x353b40,4,52)
    spin(spoke,[(.264,.116),(.268,.133),(.266,.142),(.26,.144),(.249,.139),(.246,.133)],0xaab0b2,3)
    # A dark, recessed barrel shows the depth behind the diamond-cut lip.
    spin(spoke,[(.246,.133),(.238,.121),(.236,.099),(.237,-.114),(.246,-.126)],0x24282a,12)
    spin(spoke,[(.002,.116),(.039,.118),(.059,.111),(.08,.088),(.085,.052),(.07,.04)],0x65686a,3,40)
    spin(spoke,[(.001,.133),(.034,.133),(.038,.128),(.039,.115)],0x19212a,1,32)
    if not low:
        spin(spoke,[(.035,.131),(.037,.135),(.04,.129)],0x858688,3,32)
        spin(spoke,[(.25,.142),(.25,.144),(.253,.144)],0xd5daca,3,60)
    # Split, twisted, machined spokes; their section has a bevel, narrow ridge
    # and deep graphite sides. Sweep-induced foreshortening changes under spin.
    for j in range(5):
        a=j*TAU/5
        for k in (-1,1):
            def blade(u,b):
                b0,b1=b
                t=a+k*(.069+.173*u*u)+.144*u
                r=.059+.197*u
                center=.094+.036*u**2-.012*sin(u*pi)
                width=.151-.101*u+.012*sin(u*pi*2)
                return ring(t+width*b0,r,center+b1*.026)
            profile=[(-1,-.72),(-1,.29),(-.81,.58),(.31,.66),(.82,.48),(1,.3),(1,-1)] if not low else [(-1,-.72),(-.89,.44),(.82,.45),(1,-1)]
            spoke.panel(7,profile,blade,0xb2b9bd,3,uv=lambda u,b:(u,b[0]))
            if not low:
                spoke.panel(7,2,lambda u,v:blade(u,(-.817+.372*v,.62+.088*v)),0xf7f9f9,3)
                spoke.panel(7,2,lambda u,v:blade(u,(.844+.154*v,.534-.165*v)),0x505457,1)
        if not low:
            c=ring(a,.054,.107)
            spoke.panel(6,2,lambda u,v:c+xyz(.009+.003*(1-v),.009*cos(u*TAU)*v,.009*sin(u*TAU)*v),0x27282a,1)
    # Brake rotors and callipers are stationary relative to steering; wheels rotate independently.
    spin(brake,[(.002,.053),(.104,.053),(.117,.038),(.204,.038),(.214,.034),(.214,.012),(.003,.012)],0x666e74,13,48)
    spin(brake,[(.091,.06),(.098,.061),(.119,.052)],0x383b43,1,32)
    def caliper(u,v):
        x,y=oval(v,.52)
        a=1.066+.961*u
        step=1-.45*s(.323,.501,abs(u-.5))
        return ring(a,.180+.046*step*y,.049+.027*step*x)
    pad.panel(10,10,caliper,0xec8736,14)
    if not low:
        pad.panel(7,2,lambda u,v:caliper(.25+.52*u,1-.039*v)+X*.001,0xdab899,3)
    for item in (tyre,spoke,brake,pad):item.finish()
def components():
    group=batch("Components")
    roadgear(group);roadgear(group,True)
    if 'cockpit' in globals():cockpit(group)
    return group

def assembly():
    # Linked design review, assembled after GLB export. Source meshes remain
    # editable at game origin; each wheel has its own local transform.
    bpy.ops.object.select_all(action='DESELECT')
    for c in scene.collection.children:
        c.hide_viewport=True
        c.hide_render=True
    for short, ident in [(False,'Kestrel'), (True,'Mica')]:
        label='Mica R' if short else 'Kestrel S'
        group=batch('Review • '+label)
        root=bpy.data.objects.new(label+' — assembled',None)
        group.objects.link(root)
        root.empty_display_size=.20
        root.location=(1.46 if short else -1.46, .32 if short else -.32, 0.)
        root.rotation_euler.z=pi-.174 if short else .174
        def link(source,name=None):
            ob=bpy.data.objects.new(label+' • '+(name or source),bpy.data.objects[source].data)
            group.objects.link(ob)
            ob.parent=root
            return ob
        for key in ['Body','Glass','Lights']:
            part=link(ident+'Driver'+key,key)
            if short and key=='Body':
                for slot in part.material_slots:
                    if slot.material==material(BODY,0):
                        slot.link='OBJECT';slot.material=material(0xe39139,0)
        size=(.922, .936, 1.016) if short else (1.,1.,1.)
        for key in ['Fascia','Seats','Yoke']:
            part=link(key)
            part.scale=size
            if key=='Yoke':
                part.location=(-.376*size[0],.18*size[1],.742*size[2])
                part.rotation_euler.x=-.253
                part.scale=V(size)*.953
        axle=1.245 if short else 1.33
        halftrack=.79 if short else .86
        radius=.324 if short else .352
        rw=radius/.352
        for k in [-1,1]:
            for j in [-1,1]:
                wheel=('Front ' if j>0 else 'Rear ')+('R' if k>0 else 'L')
                for p in ['Tyre','Rim','Rotor','Caliper']:
                    part=link('Full'+p,wheel+' / '+p)
                    part.location=(halftrack*k,j*axle,radius)
                    part.scale=(rw*k,rw,rw)
    scene.world=bpy.data.worlds.new('Studio')
    scene.world.color=(.056,.066,.077)
    scene.render.engine='BLENDER_WORKBENCH'
    def setup(sh):
        sh.light='STUDIO'
        sh.color_type='MATERIAL'
        sh.show_cavity=True
        sh.cavity_type='BOTH'
        sh.curvature_ridge_factor=1.3
        sh.curvature_valley_factor=1.58
        sh.show_specular_highlight=True
        sh.show_object_outline=False
    setup(scene.display.shading)
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type!='VIEW_3D':continue
            sp=area.spaces.active
            sp.overlay.show_overlays=False
            setup(sp.shading)
            sp.lens=49
            sp.region_3d.view_location=(0,0,.68)
            sp.region_3d.view_distance=10.34
            sp.region_3d.view_rotation=V((.36,-1.,-.41)).to_track_quat('-Z','Y')
            sp.region_3d.view_perspective='PERSP'
    bpy.context.view_layer.objects.active=None

def render_all():
    bpy.context.preferences.filepaths.save_version=0
    for short in [False,True]:
        for low in [False,True]:
            group=model(short,low)
            key=('mica' if short else 'kestrel')+('-traffic' if low else '')
            export(group,key)
            group.hide_viewport=short or low
            group.hide_render=short or low
    shared=components()
    export(shared,'instruments')
    # Keep separately animated components in a hidden layer in the authoring file.
    shared.hide_viewport=True;shared.hide_render=True
    if '--save' in sys.argv:
        assembly()
        bpy.ops.wm.save_as_mainfile(filepath=str(Path(__file__).with_name('Coachwork.blend')),compress=True)
if __name__=='__main__':render_all()

