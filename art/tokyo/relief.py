"""Build the mountain silhouette from real elevation tiles around Hakone.
Mapzen Terrain Tiles, AWS Open Data. See the distribution's credit list.
"""
import hashlib
import math
from pathlib import Path
import json
import time
import requests
from concurrent.futures import ThreadPoolExecutor
import cv2
import numpy as np

ROOT=Path(__file__).resolve().parents[2]
WORK=ROOT/'output/reboot/temp'
OUT=WORK/'terrain'
OUT.mkdir(exist_ok=True)
ZOOM=12
LAT,LON=35.210,138.982
def tile(lon,lat):
    n=2**ZOOM
    return ((lon+180.)/360.*n,(1.-math.asinh(math.tan(math.radians(lat)))/math.pi)*.5*n)

def download(pair):
    x,y=pair
    dst=OUT/f'{x}-{y}.png'
    url=f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{ZOOM}/{x}/{y}.png'
    for attempt in range(4):
        try:
            data=dst.read_bytes() if dst.exists() else requests.get(url,timeout=(10,21)).content
            im=cv2.imdecode(np.frombuffer(data,np.uint8),1)
            assert im is not None and im.shape==(256,256,3)
            if not dst.exists():dst.write_bytes(data)
            z=im[:,:,2].astype(np.float32)*256+im[:,:,1]-32768+im[:,:,0]/256.
            return z
        except Exception:
            time.sleep(1+attempt*2)
    raise RuntimeError(url)

def collect():
    cx,cy=tile(LON,LAT)
    first_x,first_y=math.floor(cx)-6,math.floor(cy)-5
    width,height=11,10
    with ThreadPoolExecutor(5) as pool:
        pairs=[(i+first_x,j+first_y) for j in range(height) for i in range(width)]
        tiles=list(pool.map(download,pairs))
    z=np.stack(tiles).reshape(height,width,256,256).transpose(0,2,1,3).reshape(height*256,width*256)
    x,y=(cx-first_x)*256,(cy-first_y)*256
    m=math.cos(math.radians(LAT))*40075016.68558/2**ZOOM/256
    print('observer',x,y,z[int(y),int(x)],'peak',z.max(),'resolution',m)
    np.savez(OUT/'dem.npz',z=z,x=x,y=y,m=m)
    hashes={p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted(OUT.glob('*.png'))}
    (OUT/'hashes.json').write_text(json.dumps(hashes,indent=2))
if __name__=='__main__':collect()
