"""A seamless turbulent field for moving waterfalls, spray and wakes.
Each channel stores a different scale, packed beside the workshop lightmap.
"""
from pathlib import Path
import numpy as np
from scipy.ndimage import gaussian_filter,map_coordinates
from PIL import Image
out=Path(__file__).resolve().parents[2]/'output/reboot/temp/lighting'
out.mkdir(exist_ok=True,parents=True)
rng=np.random.default_rng(334)
n=736
y,x=np.mgrid[0:n,0:n].astype('f4')
def layer(w,h):
    a=rng.normal(size=(n,n)).astype('f4')
    a=gaussian_filter(a,[h,w],mode='wrap')
    return (a-a.mean())/a.std()
def detail(h):
    return layer(1,h)*.53+layer(2,h*2)*.69+layer(6,h*4)*.73+layer(14,h*9)*.38
def sample(a,dx,dy):
    return map_coordinates(a,(y+dy,x+dx),order=1,mode='grid-wrap')
u=layer(48,57)*8+layer(15,18)*2
v=layer(35,55)*13
strands=sample(detail(9),u,v)
white=sample(detail(2),u*.55,v*.53)
haze=layer(51,47)+layer(20,18)*.51+layer(7,9)*.284+layer(2,3)*.14
data=np.stack([strands,white,haze],axis=2)
a=np.uint8(np.clip((data*.191+.5)*255+.5,0,255))
Image.fromarray(np.pad(a,((8,8),(8,8),(0,0)),mode='wrap')).save(out/'foam.png')
