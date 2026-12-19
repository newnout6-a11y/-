"""Assemble a reflected-light environment and in-game panorama.
Run after relief.py. The localized sun is separated from the sky to avoid
high variance in path tracing and to cast real shadows at runtime.
"""
import numpy as np
import cv2
import os
import math
import subprocess
from pathlib import Path
from PIL import Image
ROOT=Path(__file__).resolve().parents[2]
WORK=ROOT/'output/reboot/temp'
out=WORK/'terrain'
dem=np.load(out/'dem.npz')
z=dem['z']
w,h=12288,1536
az=-28.8
alt=5.1
rotation=11.
with (out/'dem.raw').open('wb') as f:
    f.write((' '.join(map(str,[z.shape[1],z.shape[0],dem['x'],dem['y'],dem['m'],1170,
        np.deg2rad(az),np.deg2rad(alt),np.deg2rad(rotation),w,h]))+'\n').encode())
    z.astype('<f4').tofile(f)
subprocess.run(['g++','-Ofast','-std=c++20','-fopenmp',str(ROOT/'art/tokyo/horizon.cpp'),'-o','ridge.exe'],cwd=out,check=True)
subprocess.run([str(out/'ridge.exe')],cwd=out,env={**os.environ,'OMP_NUM_THREADS':'7'},check=True)
rgb=np.fromfile(out/'ridge.raw','f4').reshape(h,w,3)
hdr=cv2.imdecode(np.frombuffer((WORK/'nature/qwantani_sunset_puresky.hdr').read_bytes(),np.uint8),-1)
hdr=hdr[:,:,::-1]
bw=8192
# Blender's world environment uses u=.25 for +Y, increasing toward +X.
def sky(a,width,height,sun):
    u=(np.arange(width,dtype=np.float32)+.5)/width-.25+2457/4096-az/360
    v=2*((np.arange(height,dtype=np.float32)+.5-height/2)/width)+.5+(alt-6.15)/180
    y,x=np.meshgrid(v*2048,u*4096,indexing='ij')
    data=cv2.remap(a,x,y,cv2.INTER_LINEAR,borderMode=cv2.BORDER_WRAP)
    data=np.minimum(data,[55.,33.,13.65]).astype(np.float32)
    if sun:data*=.8
    return data
image=sky(hdr,w,h,True)
land=rgb[:,:,0]>=0
image[land]=rgb[land]
def render(a):
    x=np.maximum(a*.84,0.)
    aces=(x*(2.51*x+.03))/(x*(2.43*x+.59)+.14)
    return (aces.clip(0,1)**.45*255+.5).astype(np.uint8)
centre=round(w*(.25-39/360))
Image.fromarray(render(image[:,centre-1100:centre+1100])).resize((1430,998)).save(out/'compose.jpg',quality=95)
result=sky(hdr,bw,bw//2,True)
land=np.minimum(image,18.)
result[1536:2560]=cv2.resize(land,(bw,1024),interpolation=cv2.INTER_AREA)
result[2560:]=[.048,.041,.029]
(out/'sky.hdr').write_bytes(cv2.imencode('.hdr',result[:,:,::-1])[1].tobytes())
print('terrain baked',result.shape)
