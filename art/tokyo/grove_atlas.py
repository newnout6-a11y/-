"""Join the distant Cycles canopies to the close branch and bark maps."""
from sprays import WORK,OUT,dilate
from pathlib import Path
import os
from PIL import Image
import numpy as np
import json

WORK=Path(os.environ.get('TOUGE_GROVE', WORK))
frames=json.loads((WORK/'sugi/frames.json').read_text())
atlas=Image.open(WORK/'sprays.png')
coords=[]
sheet=Image.new('RGB',(1536,768),'#adc1cb')
for i,(k,aspect) in enumerate(frames):
    picture=Image.open(WORK/'sugi'/(str(i)+'.png'))
    if i<4:
        x,y,w,h=2048+i*256,0,256,768
    else:
        x,y,w,h=2048+i%2*512,768+(i//2-2)*640,512,640
    thumb=picture.copy()
    thumb.thumbnail((384,384))
    sheet.paste(thumb,(i%4*384+(384-thumb.width)//2,i//4*384),thumb)
    box=(x+8,y+8,x+w-8,y+h-8)
    image=picture.resize((w-16,h-16),Image.Resampling.LANCZOS)
    rgba=np.array(image)
    rgba[:,:,3]=(255*(rgba[:,:,3]/255)**.776).astype('u1')
    atlas.paste(Image.fromarray(dilate(rgba)),box)
    coords.append([round(z,7) for z in [box[0]/3072,box[1]/2048,box[2]/3072,box[3]/2048,k,aspect]])
sheet.save(WORK/'groves2.jpg',quality=95)
atlas.save(OUT/'grove.webp',quality=87,method=5)
(OUT/'grove.json').write_text(json.dumps(coords,indent=2)+'\n')
print('atlas', (OUT/'grove.webp').stat().st_size, 'bytes')
