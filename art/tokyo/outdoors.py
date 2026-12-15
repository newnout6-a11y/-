"""Pack the offline landscape into game textures. Source colour maps are sRGB,
sky is scene-linear fourth-root encoded. The source files never ship to players.
"""
import json
from pathlib import Path
import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT=Path(__file__).resolve().parents[2]
WORK=ROOT/'output/reboot/temp'
OUT=ROOT/'src/tokyo/media/world'
NATURE=WORK/'nature'
rng=np.random.default_rng(2019)

def save(im,key,q=89):
    path=OUT/(key+'.webp')
    im.save(path,quality=q,method=5)
    print(key,im.size,round(path.stat().st_size/1e6,2),'MB',flush=True)

def hdr(source,key,sun,bearing,power):
    a=cv2.imdecode(np.frombuffer(source.read_bytes(),np.uint8),-1)
    if key=='pass':
        # Keep the narrow clear gap around the filmed sun in registration
        # with the 5.1 degree directional source.
        a=np.roll(a,-round(.44/360*a.shape[1]),axis=0)
    # azimuth is measured clockwise from +Z in the game, +Y in the Blender scene.
    a=np.roll(a,round((.25+bearing/360-sun)*a.shape[1]),axis=1)
    w=6144 if key=='pass' else a.shape[1]
    # Keep the pole and the full mountainside down to 22.5 degrees below the horizon.
    data=cv2.resize(a[:a.shape[0]*5//8],(w,w*5//16),interpolation=cv2.INTER_AREA)
    data=data[:,:,::-1]*(power/16)
    if key=='pass':
        elevation=(90.-np.arange(data.shape[0],dtype='f4')*360./w)
        warm=np.exp(-np.maximum(elevation,0)/17)[:,None,None]
        data*=np.array([1.04,.947,.932],dtype='f4')+warm*np.array([.52,.08,-.18],dtype='f4')
    data=np.sqrt(np.sqrt(np.clip(data,0,1)))
    packed=Image.fromarray((data*255+.5).astype('u1'))
    if key=='pass':
        packed.save(OUT/'pass.webp',lossless=True,method=4)
        print(key,packed.size,(OUT/'pass.webp').stat().st_size)
    else:save(packed,key,97)

def plants():
    dest=Image.new('RGBA',(4096,2048))
    meta=[]
    for i in range(16):
        im=Image.open(WORK/'plants'/(str(i)+'.png')).convert('RGBA')
        if i<5:
            x,y,w,h=i*512,0,512,1536
        elif i<11:
            x,y,w,h=(i-5)*512,1536,512,512
        elif i<14:
            x,y,w,h=2560,(i-11)*512,512,512
        else:
            x,y,w,h=3072,(i-14)*1024,1024,1024
        l,t,r,b=im.getbbox()
        if i in (5,12): # one selection of small bushes from the planted row
            l,r=(3,119) if i==5 else (204,340)
        crop=im.crop((l,t,r,b))
        box=(x+6,y+6,x+w-6,y+h-6)
        res=(w-12,h-12)
        pix=np.asarray(crop.resize(res,Image.Resampling.LANCZOS)).copy()
        # Colour extrusion around the cutout stops mipmapped leaves picking up black.
        opaque=(pix[:,:,3:4]>110)
        col=pix[:,:,:3]
        for k in range(3):
            col=np.where(opaque,col,cv2.dilate(col,np.ones((3,3),'u1')))
        pix[:,:,:3]=col
        pix[:,:,3]=(255*(pix[:,:,3]/255.)**.82).astype('u1')
        dest.paste(Image.fromarray(pix),box)
        meta.append([round(a,6) for a in [box[0]/4096,box[1]/2048,box[2]/4096,box[3]/2048,(r-l)/(b-t)]])
    save(dest,'canopy',88)
    (OUT/'canopy.json').write_text(json.dumps(meta,indent=2)+'\n')

def surfaces():
    sheets=[Image.new('RGB',(3072,2048)),Image.new('RGB',(1536,1024))]
    for i,key in enumerate(['gravel_ground_01','forest_ground_04','rock_face_02','forest_leaves_03','lichen_rock','concrete_wall_003']):
        for j,name in enumerate(['Diffuse','nor_gl']):
            size=1024>>j
            def layer(k):
                return np.asarray(Image.open(NATURE/(key+'_'+k+'.jpg')).convert('RGB').resize((size,size),Image.Resampling.LANCZOS),np.float32)
            data=layer(name)
            if j==0:
                data*=.5+.5*layer('AO')/255.
                data*=1.012
            pic=Image.fromarray(np.clip(data,0,255).astype('u1'))
            sheets[j].paste(pic,((i%3)*size,(i//3)*size))
    save(sheets[0],'ground',86)
    save(sheets[1],'relief',87)
    a=Image.open(NATURE/'asphalt_02_Diffuse.jpg').convert('RGB')
    save(a,'aggregate',89)

def panels():
    dest=Image.new('RGB',(2048,2048),'#dcdbcd')
    def font(name,size):
        f=ImageFont.truetype(str(WORK/(name+'.ttf')),size)
        try:f.set_variation_by_axes([700])
        except OSError:pass
        return f
    def label(d,x,y,s,size,col='#f9f8ef',latin=False):
        f=font('Oswald' if latin else 'NotoSansJP',size)
        l,t,r,b=d.textbbox((0,0),s,font=f)
        d.text((x-(r+l)/2,y-(t+b)/2),s,font=f,fill=col)
    def block(i,im):
        dest.paste(im.resize((508,508),Image.Resampling.LANCZOS),((i%4)*512+2,(i//4)*512+2))
    block(0,Image.open(WORK/'route20.png'))
    block(1,Image.open(WORK/'passname.png'))
    for i,(name,sub,route) in enumerate([('箱根峠','HAKONE PASS','20'),('芦ノ湖','LAKE ASHI','1'),('小田原','ODAWARA','1'),('熱海','ATAMI','20')]):
        im=Image.new('RGB',(1024,480),'#144489')
        d=ImageDraw.Draw(im)
        d.rounded_rectangle((10,10,1014,470),27,outline='#f9f9f2',width=12)
        label(d,512,146,name,157)
        label(d,512,339,sub,84,latin=True)
        label(d,145,258,route,97,latin=True)
        d.polygon([(871,67),(965,173),(913,173),(913,389),(830,389),(830,173),(782,173)],'#f8f9f5')
        block(i+2,im)
    for i,n in enumerate(['40','50','60','80']):
        im=Image.new('RGB',(512,512),'#c02d2f')
        d=ImageDraw.Draw(im)
        d.ellipse((47,47,465,465),'#f6f5e1')
        label(d,256,252,n,275,'#183359',True)
        block(i+6,im)
    for i,(jp,en) in enumerate([('急カーブ','SLOW'),('下り坂','DOWNHILL'),('追越禁止','NO PASSING'),('駐車場','PARKING')]):
        im=Image.new('RGB',(768,436),'#f8bb36')
        d=ImageDraw.Draw(im)
        d.rounded_rectangle((14,14,754,422),21,outline='#302923',width=15)
        label(d,384,144,jp,142,'#302923')
        label(d,384,321,en,117,'#302923',True)
        block(i+10,im)
    for i in range(2):
        im=Image.new('RGB',(512,640),'#f6cf46')
        d=ImageDraw.Draw(im)
        d.polygon([(42,25),(250,25),(470,320),(250,615),(42,615),(260,320)],'#231f1d')
        if i:im=im.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
        block(14+i,im)
    save(dest,'prefecture',95)

if __name__=='__main__':
    import sys
    tasks=sys.argv[1:] or ['plants','sky','surfaces','panels']
    if 'plants' in tasks:plants()
    if 'sky' in tasks:
        hdr(NATURE/'kloppenheim_06_puresky.hdr','pass',5013/8192,-28.8,.547)
        hdr(NATURE/'evening_road_01_puresky.hdr','night',.59668,-126,.82)
        hdr(WORK/'kloofendal_48d_partly_cloudy_puresky.hdr','bay',.59473,114,1.5)
    if 'surfaces' in tasks:surfaces()
    if 'panels' in tasks:panels()
