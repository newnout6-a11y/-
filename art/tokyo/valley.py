"""A continuous, triangulated landscape inside the Hakone ridgeline.

Mapzen tiles provide the high country, including the actual Fuji caldera.
The near lake basin is art directed to fit the driveable circuit. We sculpt
cuttings, bridge ravines and a tunnel around the exported tyre path. Sun,
sky exposure and land cover are baked per sample, without perspective.
"""
import gzip
import json
import math
from pathlib import Path
import struct
import time

import cv2
import numpy as np
from scipy.spatial import cKDTree, Delaunay
from scipy.interpolate import CubicSpline
from PIL import Image

ROOT=Path(__file__).resolve().parents[2]
OUT=ROOT/'src/tokyo/media/world'
WORK=ROOT/'output/reboot/temp/terrain'
line=json.loads((WORK/'ribbon.json').read_bytes())
road=np.array(line['samples'],np.float32)
fields=np.load(WORK/'dem.npz')
rock=fields['z'].astype('f4')
SEED=822701
RNG=np.random.default_rng(SEED)
SUN=math.radians(28.8)
RISE=math.radians(5.1)
ROTATION=math.radians(11)
SCALE=.785
OX,OZ,STEP,N=-560,-2320,2,1665
LEVEL=-81.85
START=time.monotonic()
def status(*args):
    print(round(time.monotonic()-START,2),*args,flush=True)

def smooth(t):
    a=np.clip(t,0,1)
    return a*a*(3-2*a)

def mix(a,b,t):
    return a+(b-a)*t

def lookup(field,x,y):
    return cv2.remap(field,x.astype('f4'),y.astype('f4'),cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)

def mountain_local(x,z):
    m=float(fields['m'])*SCALE
    return (float(fields['x'])+(-math.cos(ROTATION)*x-math.sin(ROTATION)*z)/m,
       float(fields['y'])+(-math.cos(ROTATION)*z+math.sin(ROTATION)*x)/m)

def mountains(x,z):
    u,v=mountain_local(x,z)
    return (lookup(rock,u,v)-1168)*1.018

def noise(n,m,scale):
    a=RNG.normal(0,1,(round(n/scale)+2,round(m/scale)+2)).astype('f4')
    return cv2.resize(a,(m,n),interpolation=cv2.INTER_CUBIC)

def shoreline():
    # The eastern shore comes right up to the road. West is a deeply
    # incised wooded slope. Finer inlets are added to the signed distance.
    points=np.array([[387,948],[458,685],[657,486],[680,275],[855,186],[1196,201],
       [1354,281],[1404,532],[1540,703],[1529,934],[1610,1088],[1699,1193],[1663,1350],
       [1514,1463],[1388,1453],[1278,1576],[1130,1601],[932,1513],[765,1574],
       [697,1511],[639,1390],[436,1232],[387,948]])
    path=CubicSpline(np.arange(len(points)),points,bc_type='periodic')(np.linspace(0,len(points)-1,1500))
    lake=np.zeros((N,N),np.uint8)
    poly=np.round((path*[1,-1]-[OX,OZ])/STEP).astype('i4')
    cv2.fillPoly(lake,[poly],1)
    # The mountain road skirts the water for several long sections.
    # A second, offset curve carves coves out of the old outer bank.
    i=np.arange(2750,4452,2)
    w=road[i,5]+14.6+8*np.sin(i*.033)+2*np.sin(i*.091)
    w+=29*np.exp(-((i-3310)/122)**2)
    w+=44*np.exp(-((i-3980)/151)**2)
    w+=84*smooth((2878-i)/130)+70*smooth((i-4330)/121)
    w=np.where(abs(i-4230)<64,24+3*np.sin(i*.03),w)
    x=road[i,0]+w*np.cos(road[i,3])
    z=road[i,1]+w*np.sin(road[i,3])
    chain=np.vstack([np.column_stack([x,z]),[[1498,-1026],[1124,-1360],[775,-1416]]])
    poly=np.rint((chain-[OX,OZ])/STEP).astype('i4')
    cv2.fillPoly(lake,[poly],1)
    dist=cv2.distanceTransform(1-lake,cv2.DIST_L2,5)-cv2.distanceTransform(lake,cv2.DIST_L2,5)
    return dist*STEP+3.6*noise(N,N,17)+1.2*noise(N,N,3)

def construct():
    z,x=np.mgrid[:N,:N].astype('f4')*STEP
    x+=OX;z+=OZ
    lake=shoreline()
    rock_dem=mountains(x,z)
    path=cKDTree(road[:,:2])
    dist=np.empty_like(x)
    index=np.empty_like(x,dtype='i4')
    for start in range(0,N,96):
        sl=slice(start,start+96)
        number=len(x[sl])
        query=np.column_stack((x[sl].ravel(),z[sl].ravel()))
        d,i=path.query(query,workers=5)
        dist[sl]=d.reshape(number,N)
        index[sl]=i.reshape(number,N)
    status('Nearest road projected')
    facing=road[index,3]
    side=(x-road[index,0])*np.cos(facing)+(z-road[index,1])*np.sin(facing)
    edge=np.where(side>0,road[index,5],road[index,4])
    shoulder=np.maximum(0,dist-edge)
    baseline=road[index,2]
    def hill(mx,mq,rx,rz):
        return np.exp(-((x-mx)/rx)**2-((z+mq)/rz)**2)
    def along(s,t,w):
        return smooth(.5+(index-s)/w)*smooth(.5+(t-index)/w)
    lo=noise(N,N,127)
    facets=noise(N,N,33)
    rough=noise(N,N,6)
    chips=noise(N,N,1.3)
    # The whole bowl is backed by several uneven ridgelines. Keep a saddle
    # to the north for the sunset, a clear gap above the bridge to the east.
    base=(-88+36*lo+10*facets+1.86*rough+.31*chips)
    base+=266*hill(-320,746,306,690)+73*hill(-94,289,113,243)
    base+=141*hill(66,1831,540,327)+194*hill(1030,2323,810,380)
    base+=363*hill(2480,1250,690,620)+216*hill(2395,133,360,431)
    base+=143*hill(1570,-197,322,254)+51*hill(1172,-427,490,370)
    base+=81*hill(89,-955,570,230)+64*hill(15,1021,418,392)
    base+=48*hill(297,537,145,376)+27*hill(677,-675,121,230)
    base+=60*hill(321,1472,174,326)+22*hill(1180,518,346,70)
    base-=hill(137,1283,256,334)*(94+14*facets)
    base-=hill(463,1690,320,268)*(133+14*facets)
    base-=64*hill(1754,1050,220,420)
    base-=117*hill(1865,596,350,270)
    base-=68*hill(2110,68,287,231)
    base+=64*hill(379,-148,118,98)
    base+=42*hill(318,-370,122,155)
    base+=46*hill(412,-395,163,124)
    # A window towards Fuji seen from the pass. Leave an uneven ridge below
    # the snow line and a second, nearer saddle on the northern skyline.
    base-=hill(723,-478,317,252)*(26+14*lo+3*facets)
    base+=hill(215,-626,348,165)*(61+6*facets)
    # Sculpt a shore that slopes below the surface even in the inlets.
    base=mix(LEVEL+np.clip(lake*.19,-23,8),base,smooth((lake-7)/110))
    base=np.maximum(base,np.clip(LEVEL+lake*.129,LEVEL-83,LEVEL+6.8))
    base=np.minimum(base,LEVEL+lake*.31+np.maximum(0,lake-32)*.46)
    outer=np.maximum(np.abs((x-1104)/1664),np.abs((z+656)/1664))
    far=rock_dem+13.6*facets+2.3*rough
    # Avoid a steep rim where the original DEM meets the synthetic valley.
    far=np.maximum(far,-151+lo*8)
    base=mix(base,far,smooth((outer-.768)/.224))
    topology=smooth(shoulder/125)
    broad=cv2.GaussianBlur((base-baseline).astype('f4'),(0,0),8.3)
    slope=np.tanh(broad/24)
    slope=mix(slope,.03+.22*lo,along(2450,4520,120)*.86)
    # Shoulders vary in angle with the contour instead of cutting a trench
    # of constant grade everywhere. Widen the forest floor below the cedars.
    scale=np.clip(.61+.163*facets+.096*rough+.189*np.sin(index*.033),.19,1.18)
    scale*=1-.57*along(5020,5790,217)*smooth((64-shoulder)/38)
    scale*=1-.66*along(8030,9180,116)*smooth((62-shoulder)/36)
    scale*=1-.41*along(6020,6730,178)
    scale*=.68+.32*smooth(shoulder/14)
    fill=baseline-.135+np.clip(shoulder-1.4,0,90)*slope*scale
    fill+=smooth(shoulder/7)*(.77*rough+.117*chips)
    y=mix(fill,base,topology)
    y=mix(y,LEVEL+np.minimum(0,lake)*.15,(1-smooth(lake/8))*smooth((shoulder-4)/14))
    coves=along(2670,4510,210)*smooth((side-3)/4)
    bank=LEVEL+np.clip(lake*.24,-18,1.94)+np.clip(lake*.032,0,1.12)
    bank+=rough*.52+facets*.33+chips*.11
    y=mix(y,bank,coves*smooth((shoulder-1)/7)*smooth((202-lake)/115))
    # An elevated creek across the shaded flank, discharging into a pool
    # beside the turnout before it drops down to the lake.
    gorge=along(873,993,47)*smooth((side-12)/9)*smooth((102-side)/54)
    cliff=baseline-2.55+smooth((side-23+.96*rough)/7)*(17.6+facets*3.3+rough)
    stream=np.exp(-((index-930-3.9*np.sin(side*.31))/4.7)**2)
    y=mix(y,cliff-3.6*stream,gorge)
    # Three long hollows with side light, prairie on the uplands.
    valley=along(4840,5600,118)*smooth((side-6)/24)*(.6+.4*np.sin(index*.026))
    y-=valley*smooth((66-side)/23)*13.6
    # Graded turnout pads for the photographer, workshop and tearooms.
    for at,lr,length,width in [(930,1,33,14),(2210,-1,34,31),(3060,1,31,19),(4230,1,28,21),
                                  (5280,-1,27,21),(6550,1,35,21),(7570,-1,32,25),(8850,-1,37,36)]:
        weight=smooth((length+8-np.abs(index-at))/11)*smooth((width+8-lr*side)/10)*smooth(lr*side/5)
        raised=(road[at,2]-baseline)*smooth((lr*side-edge-1)/4)
        y=mix(y,baseline+raised-.168,weight*(lr*side<width+8))
    # The near ridge used to eclipse Fuji at the western pull-in. Carve
    # an irregular saddle between two knolls along the actual summit bearing.
    fx,fz=x-1080.43,z-397.94
    axial=.6651*fx+.7467*fz
    cross=.7467*fx-.6651*fz
    opening=smooth((49+.22*axial-np.abs(cross))/26)*smooth((side*-1-22)/14)
    opening*=smooth((axial-13)/30)*smooth((260-axial)/108)
    low=16.76-.182*np.maximum(0,axial-31)+facets*3.54+rough*1.17+.14*chips
    y=mix(y,np.minimum(y,low),opening)
    # The viaduct and the tunnel are continuous with their portals.
    a,b=line['rollingBridge']
    y-=np.maximum(0,y-baseline+37+lo*6)*along(a+15,b-15,33)*np.exp(-side**2/21000)
    a,b=line['tunnel']
    # Berm rising from the actual lintel. Keep the terrain over the bore
    # intact and discard only triangles that would close the two openings.
    depth=np.minimum(index-(a-2),(b+2)-index).astype('f4')
    crown=baseline+10.05+smooth((depth-3)/53)*(27+facets*4+rough)
    flank=baseline+(35+6*facets+rough)*smooth((depth+8)/51)
    y=mix(y,np.maximum(y,flank),smooth((depth+17)/22)*np.exp(-side**2/12250))
    pad=smooth((19-dist)/7)*smooth((depth+29)/9)
    y=mix(y,np.where(depth>1,np.maximum(crown,baseline+9.95),baseline-.54),pad)
    # Valley ridges have no source DEM seams. A small move under the road
    # prevents even a shallow grade from showing through the asphalt.
    y=np.where((dist<edge+1.1)&((index<a-3)|(index>b+3)),np.minimum(y,baseline-.5),y)
    y=y.astype('f4')
    status('Basin and road cuts',y.min(),y.max())
    return y,x,z,dist,index,lo,facets,rough,lake

def shade(field,step,azimuth,extent):
    iz,ix=np.indices(field.shape,dtype=np.float32)
    def horizon(dx,dy,distances):
        h=np.full_like(field,-.74)
        for k in distances:
            d=lookup(field,ix+dx*k,iz+dy*k)-field
            np.maximum(h,(d-.34)/(step*k),out=h)
        return h
    sun=horizon(math.sin(azimuth),math.cos(azimuth),np.geomspace(1.45,extent/step,46))
    direct=smooth(.5+(math.tan(RISE)-sun)*43)
    ambient=np.ones_like(field)
    for angle in np.arange(8)*math.pi*.25:
        h=np.maximum(0,horizon(math.cos(angle),math.sin(angle),[1.75,3.5,6,11,19,33,57]))
        ambient-=(h*h/(1+h*h))*.125
    wall=np.full_like(field,-180)
    for k in np.geomspace(1.2,extent/step,55):
        q=lookup(field,ix+math.sin(azimuth)*k,iz+math.cos(azimuth)*k)
        np.maximum(wall,q-math.tan(RISE)*k*step,out=wall)
    return direct,ambient,wall

def unit(a):
    return a/np.maximum(np.linalg.norm(a,axis=-1,keepdims=True),1e-4)

def exposures(y,evening,ambient,woods):
    # March a second horizon from the east across the same terrain. Green
    # stores morning elevation in metres and alpha holds sky visibility.
    iz,ix=np.indices(y.shape,dtype=np.float32)
    azimuth,rise=math.radians(161),math.radians(12.6)
    wall=np.full_like(y,-180)
    for k in np.geomspace(1.2,2000/STEP,64):
        q=lookup(y,ix+math.sin(azimuth)*k,iz+math.cos(azimuth)*k)
        np.maximum(wall,q-math.tan(rise)*k*STEP,out=wall)
    layers=np.dstack([evening,(wall+98)/234,woods,ambient])
    Image.fromarray(np.uint8(np.clip(layers,0,1)*255+.5)).save(OUT/'exposure.webp',lossless=True,method=4)

def plant_forest(mesh,pos,lo,facets,rough,y,direct,ambient,green):
    """Place full stands on the actual reduced terrain surface, not the DEM.
    Each 12-byte record holds the root, height, species and lighting. The
    isolated hero trees within 17 m of tarmac are planted by the road artist.
    """
    rng=np.random.default_rng(SEED+783)
    v,u=np.mgrid[:N*STEP:5.62,:N*STEP:5.62].astype('f4')
    x=(u.ravel()+rng.uniform(-2.46,2.46,u.size)+OX).astype('f4')
    z=(v.ravel()+rng.uniform(-2.46,2.46,v.size)+OZ).astype('f4')
    coords=np.column_stack([x,z])
    dist,s=cKDTree(road[:,:2]).query(coords,workers=5)
    side=(x-road[s,0])*np.cos(road[s,3])+(z-road[s,1])*np.sin(road[s,3])
    def at(field):
        return field[np.clip(np.rint((z-OZ)/STEP).astype('i4'),0,N-1),
                     np.clip(np.rint((x-OX)/STEP).astype('i4'),0,N-1)]
    f,a,r=at(facets),at(lo),at(rough)
    meadow=((s>6050)&(s<8150))*(1-smooth((dist-94)/83))
    # Alternating stands of summer green and patches of autumn colour.
    fullness=np.clip(.81+.148*a+.25*f+.064*r,.074,.997)
    fullness*=1-.91*meadow
    fullness*=1-.57*smooth((dist-260)/722)
    available=(at(y)>LEVEL+.49)&(dist>17.7)&(dist<1240)
    for place in line['sights']:
        w=np.minimum(abs(s-place['s']),len(road)-abs(s-place['s']))
        available &= ~((side*place['side']>0)&(w<43)&(dist<46))
    ceiling=(s>6875)&(s<7164)
    available |= ceiling&(dist<18)
    fullness=np.where(ceiling&(dist<46),.88,fullness)
    available &= ~((s>445)&(s<696)&(dist<23))
    # Frame the first photograph through a small gap.
    available &= ~((x>0)&(z>x*.45)&(z<x*2.6)&(dist<162)&(s<180))
    # Fuji and the lake should be visible from their respective balconies.
    fx,fz=x-1080.43,z-397.94
    sight=.6651*fx+.7467*fz
    flank=np.abs(.7467*fx-.6651*fz)
    window=(sight>1)&(sight<137)&(flank<23+.138*sight)&(side<0)
    available &= ~window
    glade=(s>7460)&(s<7650)&(side<0)&(dist<160)
    fullness=np.where(glade,.66+.14*f,fullness)
    available &= ~((s>2670)&(s<4340)&(side>0)&(dist<88))
    ids=np.flatnonzero(available & (rng.random(len(s))<fullness))
    simplex=mesh.find_simplex(coords[ids])
    ids=ids[simplex>=0]
    simplex=simplex[simplex>=0]
    linear=mesh.transform[simplex]
    uv=np.einsum('nij,nj->ni',linear[:,:2,:],coords[ids]-linear[:,2,:])
    bary=np.column_stack([uv,1-uv.sum(axis=1)])
    root=np.sum(pos[mesh.simplices[simplex],1]*bary,axis=1)
    n=len(ids)
    leafy=(rng.random(n)>.52-.16*a[ids]-.19*f[ids])
    warm=(f[ids]+.59*a[ids]+.37*rng.normal(size=n)>.86)&leafy
    species=leafy*4+rng.integers(0,4,n)
    tall=(1+.152*a[ids]-.127*f[ids]+.161*rng.standard_normal(n))
    h=np.clip(np.where(leafy,11.3,15.6)*tall,6.03,24.7)
    tint=np.clip(np.where(warm,.77,.81)+rng.uniform(-.123,.141,n)+at(green)[ids]*.091,.5,1.1)
    sun=np.clip(at(direct)[ids]*.673+at(ambient)[ids]*.24+.09,0,1)
    # Separate UV ranges are used by the sunlit and shaded sides of a crown.
    palette=np.where(warm,6+rng.integers(0,4,n),rng.integers(0,6,n))
    raw=np.column_stack([np.round((x[ids]-OX)*16),np.round((z[ids]-OZ)*16),np.round((root+341)*50)]).astype('<u2')
    details=np.column_stack([np.round(h*10),species,palette,np.rint(tint*200),np.rint(sun*255),rng.integers(0,256,n)]).astype('u1')
    records=np.column_stack([raw.view('u1'),details])
    order=np.argsort(((raw[:,0]//4480).astype(int)+16*(raw[:,1]//4480).astype(int)))
    target=OUT/'woodland.bin'
    with target.open('wb') as output:
        with gzip.GzipFile(filename='',mode='wb',fileobj=output,compresslevel=6,mtime=0) as data:
            data.write(struct.pack('<4siiI',b'TG01',OX,OZ,n))
            data.write(records[order].tobytes())
    status('Baked woodland',len(ids),'trees',target.stat().st_size)
    px=np.clip(np.rint((x[ids]-OX)/STEP).astype(int),0,N-1)
    pz=np.clip(np.rint((z[ids]-OZ)/STEP).astype(int),0,N-1)
    keep=np.zeros((N,N),np.float32)
    keep[pz,px]=np.minimum(1.5,h/11)
    roots=cv2.GaussianBlur(keep,(0,0),.87)
    crowns=cv2.GaussianBlur(keep,(0,0),2.16)
    return np.clip(roots*1.84+crowns*2.35,0,.95)

def local_surface():
    y,x,z,d,i,lo,facets,rough,lake=construct()
    direct,ambient,wall=shade(y,STEP,SUN,2000)
    status('Baked sun and ambient')
    gz,gx=np.gradient(y,STEP)
    norm=unit(np.dstack([-gx,np.ones_like(y),-gz]))
    lighting=ambient*(.39+.61*norm[:,:,1])
    green=np.clip(.4+.21*lo+.22*facets+.11*rough,0,1)
    grass=np.clip((i>6050)&(i<8180),0,1)*smooth((82-d)/31)
    colors=mix(np.array([.125,.164,.128],'f4'),np.array([.288,.326,.188],'f4'),green[:,:,None])
    colors=mix(colors,np.array([.496,.447,.249],'f4'),(grass*.84)[:,:,None])
    colors=mix(colors,np.array([.276,.268,.217],'f4'),smooth((.837-norm[:,:,1])/.37)[:,:,None])
    colors*=np.clip(1+.121*rough+.121*facets,.68,1.3)[:,:,None]
    weights=np.dstack([direct,lighting])
    # Elevations are also used to anchor each three-dimensional tree and rock.
    height=np.round(y*50).clip(-32768,32767).astype('<i2')
    delta=height.copy()
    delta[:,1:]-=height[:,:-1]
    # Dense mesh along the tarmac, reduced density on outlying ridges.
    mask=np.zeros_like(y,dtype=bool)
    yy,xx=np.indices((N,N))
    for radius,step in [(22,1),(54,2),(131,4),(315,8),(10000,16)]:
        mask|=(d<radius)&(yy%step==0)&(xx%step==0)
    # Caustics, islands, and irregular outlines are easier to see at lake level.
    mask|=(np.abs(lake)<12)&(yy%2==0)&(xx%2==0)
    mask|=(np.abs(lake)<53)&(yy%4==0)&(xx%4==0)
    status('Tessellating',mask.sum(),'points')
    pos=np.column_stack([x[mask],y[mask],z[mask]])
    mesh=Delaunay(pos[:,[0,2]])
    triangles=mesh.simplices
    woods=plant_forest(mesh,pos,lo,facets,rough,y,direct,ambient,green)
    # Two horizon heights, sky visibility and trunk ground contact.
    # Height is continuous under bilinear filtering, even at a byte boundary.
    horizon=np.clip((wall+98)/234,0,1)
    exposures(y,horizon,ambient,woods)
    status('Road sun',round(100*np.mean(lookup(wall,(road[:,0:1]-OX)/STEP,(road[:,1:2]-OZ)/STEP)[:,0]<road[:,2]+1.6),2),'%')
    # A portal consists of a vertical return and an unbroken grass roof.
    a,b=line['tunnel']
    s=i[mask][triangles]
    cap=((np.min(abs(s-a),axis=1)<6)|(np.min(abs(s-b),axis=1)<6))
    above=pos[triangles,1]-road[s,2]
    gap=cap&(d[mask][triangles].min(axis=1)<8.92)&(above.min(axis=1)<8.95)
    triangles=triangles[~gap]
    # Partition by centroid for visibility. The Delaunay neighbourhood is
    # shared across partitions, so the underlying surface has no open seams.
    cent=pos[triangles].mean(axis=1)
    group=(np.floor((cent[:,0]-OX)/224)+24*np.floor((cent[:,2]-OZ)/224)).astype('i4')
    ids=np.argsort(group)
    batches=np.split(triangles[ids],np.where(np.diff(group[ids])!=0)[0]+1)
    attrs=(pos,norm[mask],colors[mask],weights[mask])
    photo=colors*(lighting[:,:,None]*.67+direct[:,:,None]*np.maximum(0,(
        .48*norm[:,:,0]+.09*norm[:,:,1]+.874*norm[:,:,2]))[:,:,None]*[1.27,1.03,.74])
    photo=np.where((y<LEVEL)[:,:,None],[.08,.29,.361],photo)
    photo=np.where((d<6)[:,:,None],[.86,.83,.68],photo)
    Image.fromarray((np.clip(photo[::-1]*1.4,0,1)*255).astype('u1')).resize((1260,1260)).save(WORK/'map.jpg',quality=94)
    return attrs,batches,delta,y

def outside(local):
    xlist=[];zlist=[]
    def grid(x,z):
        lx=np.maximum(np.abs(x-1104),np.abs(z+656))
        mask=lx>1664
        xlist.extend(x[mask]);zlist.extend(z[mask])
    # Match the complete border of the nearest mesh.
    u=np.arange(N)[::16]*STEP
    for t in [0,u[-1]]:
        xlist.extend(OX+u);zlist.extend([OZ+t]*len(u))
        xlist.extend([OX+t]*(len(u)-2));zlist.extend(OZ+u[1:-1])
    for start,end,step in [(1664,4800,48),(4800,9100,104),(9100,19000,162),(19000,41000,322)]:
        v=np.arange(-end,end+1,step,dtype='f4')
        z,x=np.meshgrid(v,v)
        rad=np.maximum(np.abs(x),np.abs(z))
        mask=(rad>start)&(rad<=end)
        grid(x[mask]+1104,z[mask]-656)
    # Denser samples on the cone. Jitter the regular grid to avoid a
    # staircase along the crest seen through a long focal length.
    j,i=np.unravel_index(rock.argmax(),rock.shape)
    m=float(fields['m'])*SCALE
    u,v=(i-float(fields['x']))*m,(j-float(fields['y']))*m
    peakx=-u*math.cos(ROTATION)+v*math.sin(ROTATION)
    peakz=-u*math.sin(ROTATION)-v*math.cos(ROTATION)
    x,z=np.meshgrid(np.arange(-6450,6450,48),np.arange(-6450,6450,48))
    mask=x*x+z*z<6400**2
    grid(peakx+x[mask],peakz+z[mask])
    x,z=(np.array(a,'f4') for a in (xlist,zlist))
    core=np.maximum(np.abs(x-1104),np.abs(z+656))<=1664
    x[~core]+=RNG.uniform(-14,14,size=(~core).sum())
    z[~core]+=RNG.uniform(-14,14,size=(~core).sum())
    status('Fuji',peakx,peakz,'outliers',len(x))
    def at(x,z):
        return mountains(x.reshape(-1,1),z.reshape(-1,1)).ravel() if len(x)<32700 else np.hstack([
          mountains(a[:,None],b[:,None]).ravel() for a,b in zip(np.array_split(x,12),np.array_split(z,12))])
    y=at(x,z)
    r=np.hypot(x,z)
    h=y+1168
    detail=RNG.normal(size=y.shape).astype('f4')
    y+=np.where(h>2330,1.9,5.3)*detail
    y-=r*r/12742000
    # Blend the first few hundred metres with the local valley at the outer seam.
    dist=np.maximum(np.abs(x-1104),np.abs(z+656))-1664
    edge=local[np.clip(np.round((z-OZ)/STEP).astype('i4'),0,N-1),np.clip(np.round((x-OX)/STEP).astype('i4'),0,N-1)]
    y=mix(edge,y,smooth(dist/720))
    y[core]=edge[core]
    dx=(at(x-32,z)-at(x+32,z))/64
    dz=(at(x,z-32)-at(x,z+32))/64
    norm=unit(np.column_stack([dx,np.ones_like(y),dz]))
    direct=np.ones_like(h)
    for k in np.geomspace(49,7300,32):
        q=at(x+k*math.sin(SUN),z+k*math.cos(SUN))
        direct=np.minimum(direct,smooth(.5+(math.tan(RISE)-(q-h+1168-4)/k)*27))
    weights=np.column_stack([direct,.68+.32*norm[:,1]])
    # Rock gullies carry snow much further down on the shaded flank.
    theta=np.arctan2(peakz-z,peakx-x)
    # Snow stops on ridges and lingers in drainage channels. Normals and
    # convexity supply fine relief without white noise along the summit.
    bowl=(at(x+66,z)+at(x-66,z)+at(x,z+66)+at(x,z-66)-4*at(x,z))
    boundary=h+detail*29-136*dx+176*dz+117*np.sin(17*theta)+72*np.cos(32*theta)+4.2*bowl
    snow=smooth((boundary-2410)/492)*np.clip(1.08+.018*bowl-.22*np.maximum(0,-dz),.34,1)
    colors=mix(np.array([.153,.209,.143]),np.array([.304,.263,.263]),smooth((h-1550)/530)[:,None])
    colors=mix(colors,np.array([.961,.947,.916]),snow[:,None])*(1+detail*.024)[:,None]
    pos=np.column_stack([x,y,z])
    triangles=Delaunay(pos[:,[0,2]]).simplices
    center=pos[triangles].mean(axis=1)
    radial=np.maximum(np.abs(center[:,0]-1104),np.abs(center[:,2]+656))
    drop=radial<1664-1.e-4
    triangles=triangles[~drop]
    sector=np.floor(np.arctan2(center[~drop,0]-1104,center[~drop,2]+656)*(8/math.pi))
    order=np.argsort(sector)
    groups=np.split(triangles[order],np.where(np.diff(sector[order])!=0)[0]+1)
    return (pos,norm,colors,weights),groups

def pack(file,attr,idx):
    ids,indices=np.unique(idx.ravel(),return_inverse=True)
    pos,norm,colors,weights=(a[ids] for a in attr)
    file.write(struct.pack('<II',len(pos),indices.size))
    raw=np.column_stack([pos.astype('<f4').view('u1').reshape(-1,12),
        np.rint(127.45*norm+127.5).astype('u1'),
        np.rint(np.clip(colors,0,1)*255).astype('u1'),
        np.rint(np.clip(weights,0,1)*255).astype('u1')])
    file.write(raw.tobytes())
    file.write(indices.astype('<u2' if len(pos)<65536 else '<u4').tobytes())

def generate():
    a,b,delta,y=local_surface()
    c,d=outside(y)
    target=OUT/'caldera.bin'
    status('Writing',len(b),len(d),sum(len(x) for x in b+d),'triangles')
    with target.open('wb') as output:
        with gzip.GzipFile(filename='',mode='wb',fileobj=output,compresslevel=6,mtime=0) as data:
            data.write(struct.pack('<4siiIIII',b'TG02',OX,OZ,STEP,N,len(b),len(d)))
            data.write(delta.tobytes())
            for attributes,groups in [(a,b),(c,d)]:
                for index in groups:pack(data,attributes,index)
    status('Done',target.stat().st_size)

if __name__=='__main__':
    generate()
