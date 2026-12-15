"""Bake the road, skies, building interiors and neon shop/route signage.
Run in the same Python environment as surfaces.py. All panels are original.
"""
from pathlib import Path
from random import Random
from functools import lru_cache
import math
import numpy as np
import cv2
from PIL import Image, ImageDraw, ImageFont, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
WORK = ROOT / 'output/reboot/temp'
OUT = ROOT / 'src/tokyo/media/world'
OUT.mkdir(exist_ok=True, parents=True)
rng = np.random.default_rng(2038)
rr = Random(42)
pick = rr.choice
ri = rr.randint
S = 512


def read(name):
    data = (WORK/name).read_bytes()
    return cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_UNCHANGED)


def pixels(x):
    return Image.fromarray(np.clip(x, 0, 255).astype(np.uint8))


def save(image, file, quality=90):
    image.save(OUT/(file+'.webp'), quality=quality, method=5)
    print(file, image.size)


def skies():
    # Encode graded sRGB skydomes separately from the high dynamic range
    # panorama for indirect specular light (stored with a fourth-root curve).
    def hdr(name):
        return read(name+'.hdr')[:, :, ::-1].astype(np.float32)
    for name, source, exposure, grade in [
        ('night', 'industrial_sunset_02_puresky', .20, [.15, .32, .79]),
        ('pass', 'belfast_sunset_puresky', .68, [1.24, .87, .83]),
        ('bay', 'kloofendal_48d_partly_cloudy_puresky', 1.26, [.8, 1.06, 1.15])
    ]:
        data = hdr(source)
        if name == 'night':
            data = np.minimum(.78, data)
        data = data * exposure
        curve = data*(2.51*data+.03)/(data*(2.43*data+.59)+.14)
        sky = (curve.clip(0,1)**.46) * grade
        if name == 'night':
            sky = sky * np.linspace(.18,1,1024).reshape(-1,1,1) + [.015,.034,.085]
        elif name == 'pass':
            sky = sky**[.85,1.19,1.15]
        else:
            sky = sky**[1.4,1.24,1.]
        save(pixels(sky[:540]*255), name, 95)
    for source, key, amount in [('shanghai_bund','city',1.9),('modern_buildings_night','studio',.26)]:
        data = hdr(source)*amount
        save(pixels(255*(data/12)**.25),key,93)


def noise(res, k, amt):
    a = rng.normal(0,amt,size=(k,k)).astype(np.float32)
    x,y=np.meshgrid(np.arange(res,dtype=np.float32)*k/res,np.arange(res,dtype=np.float32)*k/res)
    return cv2.remap(a,x,y,cv2.INTER_CUBIC,borderMode=cv2.BORDER_WRAP)


def tarmac():
    normal = read('asphalt_02nor_gl.jpg')
    base = read('asphalt_02Diffuse.jpg').mean(2)
    rough = read('asphalt_02Rough.jpg')
    ao = read('asphalt_02AO.jpg')
    # Keep fine normals away from the subsampled chroma channels.
    save(pixels(np.stack([normal[:,:,2],normal[:,:,1],(base-90)*1.22+126],2)),'tarmac',98)
    w=512
    variation = sum(noise(w,k,amt) for k,amt in [(4,40),(8,30),(16,20),(32,11),(64,6),(128,3)])
    grain = cv2.resize(.6*ao+.4*rough,(w,w),interpolation=cv2.INTER_AREA)
    save(pixels(np.stack([variation+128, (grain-190)*2+128, noise(w,50,25)+noise(w,170,11)+128],2)),'wear',91)


def offices(kind):
    # Multiple floors, some with drawn blinds, back walls, dividers, silhouettes,
    # ceiling strips, windows in shadow and unoccupied storeys.
    wall = np.array(pick([(24,32,48),(20,29,39),(36,36,48),(28,38,60)]))
    if kind>=6: wall*=2
    image=Image.new('RGB',(S,S),tuple(wall))
    draw=ImageDraw.Draw(image)
    columns = [12,8,8,10,16,12,9,6][kind]
    floors = [8,7,6,8,8,10,8,7][kind]
    w,h=S/columns,S/floors
    trim = [3,11,4,4,5,6,14,7][kind]
    colours=[(201,225,255),(253,213,157),(147,199,241),(250,234,201),(144,233,224)]
    def tint(rgb,t): return tuple(round(min(255,c*t)) for c in rgb)
    line, rect=draw.line,draw.rectangle
    for j in range(floors):
        top,bottom=round(h*j),round((j+1)*h)
        rect((0,top,S,bottom),tint(wall,rr.uniform(.8,1.16)))
        rect((0,top,S,top+1),tint(wall,.5))
        line((0,top+2,S,top+2),tint(wall,1.5))
        group=pick(colours)
        bright = rr.random()
        for i in range(columns):
            left,right=round(w*i),round(w*(i+1))
            x=left+(trim//2)
            y=top+trim
            a=right-(trim//2)
            b=bottom-max(5,trim//2)
            if i%pick([2,3,6])==0:
                group=pick(colours)
                bright=rr.random()
            on=bright < [.42,.35,.65,.48,.52,.33,.45,.49][kind] and rr.random()<.9
            c=group if on else pick([(15,26,43),(28,40,66),(30,55,73),(13,23,35)])
            light=rr.uniform(.4,1.1) if on else rr.uniform(.5,1.1)
            rect((x-1,y-2,a+1,b+1),(8,14,26))
            rect((x,y,a,b),tint(c,light))
            rect((x,y,a,y+4),tint(c,.85*light))
            rect((x,y+4,a,y+6),tint(c,light*1.65))
            rect((x,y+8,a,b),tint(c,light*.64))
            for k in range(ri(1,4)):
                u=ri(x,a-6)
                rect((u,y+9,min(u+ri(3,16),a),b),tint(c,rr.uniform(.23,.76)*light))
            if rr.random()<.25:
                for ly in range(y+3,ri(y+7,b),3):line((x,ly,a,ly),tint(c,light*1.28))
            if rr.random()<.7:
                for k in range(ri(2,5)):
                    u=ri(x,a-5)
                    rect((u,b-ri(3,int(h*.29)),min(u+ri(4,11),a),b),tint(c,rr.uniform(.04,.31)*light))
            for k in range(ri(1,3)):
                u=ri(x+1,a-4)
                rect((u,y,u+1,b),tint(c,.27*light))
            line((x,b,a,b),tint(wall,1.4))
            line((x,y,x,b),tint(wall,1.85))
            if kind in (2,6,7):
                line((x-3,b+2,a+3,b+2),tint(wall,1.62),2)
                line((x-3,b+4,a+3,b+4),tint(wall,.4),2)
            if kind in (0,3,4,5):line((left,top,left,bottom),tint(wall,.64),2)
    return pixels(np.array(image)+rng.normal(0,1.7,(S,S,1)))


def masonry(i):
    g = noise(S,4,8)+noise(S,24,5)+noise(S,128,5)+noise(S,480,6)
    if i==13:
        g = g*1.6+noise(S,10,13)
        return pixels(np.array([64,81,54])+g[:,:,None])
    g += rng.normal(0,6,S)[None,:]
    arr = np.array([149,154,162]) + g[:,:,None]
    im = pixels(arr)
    d=ImageDraw.Draw(im)
    if i==14: return Image.new('RGB',(S,S),'white')
    if i==15:
        for n in range(0,S,32):
            d.rectangle((n,0,n+9,S),fill=(40,50,68))
            d.line((n+10,0,n+10,S),fill=(235,240,245),width=2)
        return im
    if i==12:
        for u in range(0,S,64):
            d.rectangle((u,0,u+64,S),fill=pick([(91,48,24),(105,60,31),(66,30,17),(122,74,41)]))
            d.line((u,0,u,S),fill=(19,17,20),width=3)
        return pixels(np.array(im)+g[:,:,None])
    if i==11:
        for y in range(0,512,16):
            d.rectangle((0,y,512,y+6),fill=(84,89,106))
            d.line((0,y,512,y),fill=(25,31,48),width=2)
            d.line((0,y+7,512,y+7),fill=(226,233,240),width=2)
    if i in [8,9,10]:
        w,h = [(256,128),(128,64),(256,256)][i-8]
        for x in range(0,S,w):
            d.line((x,0,x,S),fill=(80,84,91),width=2)
            d.line((x+2,0,x+2,S),fill=(179,179,186))
            for y in range(0,S,h):
                d.line((0,y,S,y),fill=(88,97,113),width=2)
                d.line((0,y+2,S,y+2),fill=(202,203,208))
                for xx in [x+12,x+w-12]:
                    for yy in [y+12,y+h-12]:
                        d.ellipse((xx-3,yy-3,xx+3,yy+3),fill=(62,65,72),outline=(191,195,201))
    return im


def facades():
    im=Image.new('RGB',(2048,2048))
    for k in range(16):
        tex=offices(k) if k<8 else masonry(k)
        im.paste(tex,((k%4)*S,(k//4)*S))
    save(im,'blocks',93)


@lru_cache(maxsize=140)
def font(sz,face='NotoSansJP'):
    ft=ImageFont.truetype(str(WORK/(face+'.ttf')),sz)
    if ft.get_variation_axes():
        ft.set_variation_by_axes([min(850, float(a['maximum'])) for a in ft.get_variation_axes()])
    return ft


def label(x,y,width,height,txt,color,face='NotoSansJP',stroke=0):
    ft=font(140,face)
    bb=ft.getbbox(txt,stroke_width=stroke)
    im=Image.new('RGBA',(bb[2]-bb[0],bb[3]-bb[1]))
    ImageDraw.Draw(im).text((-bb[0],-bb[1]),txt,color,font=ft,stroke_width=stroke)
    im=im.resize((width,height),Image.Resampling.LANCZOS)
    panel.paste(im,(x,y),im)


def signs():
    global panel
    sheet=Image.new('RGB',(2048,2048))
    # Vertical panels occupy the first 1024 rows. Opposed animated side
    # streets use the same atlas as the large rooftop and route signs.
    for i,(text,bg,ink) in enumerate([
        ('東京自動車','#111937','#f6f1dd'),('ラーメン','#cc1b0f','#fff4dc'),
        ('未来科学','#077cb9','#ffffff'),('大黒駐車場','#ffe8be','#190e24'),
        ('新宿ホテル','#2d113b','#ff3598'),('焼肉市場','#d72628','#fff3ca'),
        ('夜間走行','#101934','#45e5ff'),('電気商会','#e8f5fc','#0966b7'),
        ('大空不動産','#f1dcc5','#cd311f'),('ゲーム館','#17162e','#ff3652'),
        ('寿司料理','#c42617','#fcfce3'),('カラオケ','#401090','#ffe340'),
        ('東京銀行','#0a1d39','#e5faff'),('環状線','#058c76','#faffed'),
        ('書店本館','#e6dbd4','#17223f'),('渋谷温泉','#230c2d','#fb8b36')
    ]):
        panel=Image.new('RGB',(128,1024),bg)
        d=ImageDraw.Draw(panel)
        d.rectangle((5,5,122,1018),outline=ink,width=3)
        d.ellipse((21,35,107,121),fill=ink)
        d.polygon([(26,79),(71,45),(48,79),(103,67),(55,111),(72,82)],bg)
        n=740//len(text)
        for j,ch in enumerate(text):
            label(18,160+n*j,92,n-22,ch,ink)
        label(19,933,90,40,['T O K Y O','2 4 H','O P E N'][i%3],ink,'Unbounded')
        sheet.paste(panel,(i*128,0))
    for i,(big,sub,bg,ink) in enumerate([
        ('高速道路','EXPRESSWAY','#052d31','#eeffff'),('走行注意','SLOW DOWN','#142230','#ff9227'),
        ('環状線','CIRCLE ROUTE','#00795c','#f3fffd'),('横浜','YOKOHAMA','#0058a6','#f6fffc'),
        ('東京','TOKYO','#cc142f','#fff7dd'),('湾岸線','BAYSHORE','#034d3c','#ecfdfa'),
        ('箱根峠','HAKONE PASS','#02459a','#f6ffff'),('料金所','TOLL GATE','#00754b','#ecfff7'),
        ('夜間走行','MIDNIGHT','#14213e','#61eeff'),('東京急行','T O K Y O','#f6e5cf','#e14324'),
        ('未来電気','HIKARI','#ff9c25','#1a1632'),('星空ホテル','HOTEL','#322047','#ff86c5'),
        ('大黒埠頭','DAIKOKU','#03133a','#fff6d6'),('東京通信','SIGNAL','#f83425','#fafff2'),
        ('自動車工場','MOTOR WORKS','#0a306b','#ffcc30'),('環状一号','ROUTE 01','#ededff','#121d50')
    ]):
        panel=Image.new('RGB',(512,256),bg)
        d=ImageDraw.Draw(panel)
        if i<8:
            d.rounded_rectangle((8,8,503,247),12,outline=ink,width=5)
            label(30,30,290,122,big,ink)
            label(33,170,290,44,sub,ink,'Unbounded')
            d.line((410,211,410,76),ink,19)
            d.line((354,122,410,51,466,122),ink,18)
        else:
            if i%2:
                d.line((0,216,512,216),ink,14)
                label(18,26,476,101,sub,ink,'Unbounded')
                label(120,144,272,53,big,ink)
            else:
                label(25,22,462,150,big,ink)
                label(38,190,436,43,sub,ink,'Unbounded')
        sheet.paste(panel,((i%4)*512,1024+(i//4)*256))
    save(sheet,'signs',94)


if __name__=='__main__':
    skies()
    tarmac()
    facades()
    signs()
