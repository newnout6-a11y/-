"""Bake indirect visibility for the roadside garage. Run workshop.ts first.

Lightmaps for the floor and back wall fit the unused lower region of props.
The remaining surfaces carry a scalar per vertex. All reflections, contact
with the selected car and the outdoor shadows still run in the game.
"""
from pathlib import Path
from math import pi
import gzip
import time
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter
from embreex.mesh_construction import TriangleMesh
from embreex.rtcore_scene import EmbreeScene

ROOT=Path(__file__).resolve().parents[2]
SOURCE=ROOT/'output/reboot/temp/lighting'
OUT=ROOT/'src/tokyo/media/world'
t0=time.monotonic()
rng=np.random.default_rng(8146)
with (SOURCE/'shop.mesh').open('rb') as stream:
    count,tris=np.fromfile(stream,dtype='<u4',count=2).tolist()
    data=np.fromfile(stream,dtype='<f4',count=7*count).reshape(-1,7)
    idx=np.fromfile(stream,dtype='<u4').reshape(-1,3)
assert tris==len(idx)
scene=EmbreeScene()
triangles=data[idx][:,:,:3]
material=data[idx[:,0],6]
mesh=TriangleMesh(scene,np.ascontiguousarray(triangles[~np.isin(material,[92,150,152])]))

def status(*a):
    print('%6.1fs'%(time.monotonic()-t0),*a,flush=True)

def unblocked(p,d):
    return scene.run(np.ascontiguousarray(p,dtype='f4'),np.ascontiguousarray(d,dtype='f4'),query='DISTANCE')

def visibility(p,n,samples,span):
    """Ambient obscurance weighted by distance to the closest surface."""
    n=n.astype('f4')
    t=np.cross(n,np.where(abs(n[:,:1])<.94,[1,0,0],[0,0,1]))
    t=(t/np.maximum(np.linalg.norm(t,axis=1,keepdims=True),1.e-5)).astype('f4')
    v=np.cross(n,t)
    offset=rng.uniform(0,2*pi,size=(len(p),1)).astype('f4')
    total=np.zeros(len(n),'f4')
    for i in range(samples):
        q=(i+.5)/samples
        phi=offset+i*2.399963
        dirs=(t*np.cos(phi)+v*np.sin(phi))*q**.5+n*(1.-q)**.5
        dist=unblocked(p,dirs)
        total+=np.clip(dist/span,0,1)**.64
    return total/samples

def vertices():
    shade=np.full(count,196.,'f4')
    # Surfaces which are very large or lit from both sides use the texture
    # bake. Props and small structural parts carry smoothly varying occlusion.
    selected=np.where(np.isin(data[:,6],[149,14,111,57,101,102,109,145,144]))[0]
    for i in range(0,len(selected),41600):
        ids=selected[i:i+41600]
        p,n=data[ids,:3],data[ids,3:6]
        org=np.ascontiguousarray(p+n*.007,'f4')
        vis=visibility(org,n,52,1.47)
        weighted=np.power(.099+.901*vis, .53)
        # Avoid darkening whole beams through occlusion only at the two ends.
        amount=np.where(data[ids,6]==149,.91,.56)
        shade[ids]*=1-amount+amount*weighted
    with (OUT/'workshop.bin').open('wb') as f:
        f.write(gzip.compress(np.rint(shade).astype('u1').tobytes(),compresslevel=9,mtime=0))
    status(len(selected),'vertices')

def lightmap(w,h,wall=False):
    # Accumulate window and strip light visibility separately to retain
    # the cool fill at the open door and the warm pools under work lights.
    arr=np.zeros((h,w,3),'f4')
    for i in range(0,h,40):
        rows=min(h-i,40)
        v,u=np.meshgrid((np.arange(i,i+rows)+.5)/h,(np.arange(w)+.5)/w,indexing='ij')
        p=np.zeros((u.size,3),'f4')
        p[:,0]=(u.ravel()-.5)*24
        if wall:
            p[:,1]=(1-v.ravel())*5.39
            p[:,2]=-6.23
        else:
            p[:,1]=.009
            p[:,2]=v.ravel()*13.14-6.46
        n=np.zeros_like(p)
        n[:,2 if wall else 1]=1.
        ao=visibility(p,n,32,2.92)
        ambient=.047+.953*ao**1.64
        lamps=np.zeros(len(p),'f4')
        c=np.round(p[:,0]/4.6)*4.6
        for side in [-1,1]:
            x0=np.clip(c+side*2.29,-8.79,8.79)
            for k in range(9):
                target=np.zeros_like(p)
                target[:,0]=x0+rng.uniform(-.12,.12,len(p))
                target[:,1]=4.262
                target[:,2]=((k+rng.random(len(p)))/9-.5)*8.61
                d=target-p
                falloff=1./(1+np.sum(d*d,axis=1)*.061)
                hit=unblocked(p,d)>=.999
                lamps+=hit*falloff/8.
        cool=np.zeros(len(p),'f4')
        for k in range(14):
            target=np.zeros_like(p)
            target[:,0]=((k+rng.random(len(p)))/14-.5)*7.66
            target[:,1]=rng.uniform(.16,3.95,len(p))
            target[:,2]=6.53
            d=target-p
            cool+=(unblocked(p,d)>=.999)*1./(1.+np.sum(d*d,axis=1)*.079)/14
        arr[i:i+rows]=np.stack([ambient,lamps,cool],axis=-1).reshape(rows,w,3)
        if i%160==0:status('Wall' if wall else 'Floor',i,'/',h)
    ao=gaussian_filter(arr[:,:,0],.98)
    lights=gaussian_filter(arr[:,:,1],1.74)
    sky=gaussian_filter(arr[:,:,2],2.43)
    indirect=gaussian_filter(ao,6.16)
    c=np.array([.361,.379,.408])*(ao[:,:,None]*.86+indirect[:,:,None]*.14)
    c+=ao[:,:,None]**.31*lights[:,:,None]*[.759,.694,.536]
    c+=sky[:,:,None]*[.66,.761,.897]
    c=np.sqrt(np.clip(c,0,1.5275)/1.53)
    return Image.fromarray(np.uint8(c*255+.5))

vertices()
floor=lightmap(1536,840)
back=lightmap(1536,344,True)
table=Image.new('RGB',(3072,1152),(173,173,173))
table.paste(floor,(8,8))
table.paste(back.resize((1496,335)),(1560,8))
table.save(SOURCE/'workshop.png')
floor.resize((788,431)).save(SOURCE/'floor.jpg',quality=95)
status('complete')
