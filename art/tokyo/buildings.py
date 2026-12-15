"""Regional architecture, storefront lettering and bilingual wayfinding.

The signs at each pull-in are composed from the same catalogue and path
coordinates as the game. They stay readable when viewed from a parked car.
"""
import json
import random
from functools import lru_cache
from PIL import Image,ImageDraw,ImageFont
from pathlib import Path
import numpy as np
from building_sources import tiles,OUT as SOURCES

ROOT=Path(__file__).resolve().parents[2]
WORK=ROOT/'output/reboot/temp'
OUT=ROOT/'src/tokyo/media/world'
ribbon=json.loads((WORK/'terrain/ribbon.json').read_bytes())
atlas=Image.new('RGB',(4096,3072),'#463c31')
cream='#fcf5dd'
red='#bd3d25'
navy='#163446'
green='#175948'
dark='#242522'
amber='#e4a753'
rng=random.Random(904)
@lru_cache(maxsize=90)
def font(n,face,weight):
    f=ImageFont.truetype(str(WORK/(face+'.ttf')),round(n))
    try:f.set_variation_by_axes([weight])
    except OSError:pass
    return f
def write(d,x,y,words,n,c=cream,face='NotoSansJP',w=700,limit=9999):
    f=font(n,face,w)
    l,t,r,b=d.textbbox((0,0),words,font=f)
    if r-l>limit:return write(d,x,y,words,n*limit/(r-l)*.99,c,face,w,limit)
    d.text((x-(r+l)*.5,y-(t+b)*.5),words,font=f,fill=c)
def item(id,pic):
    k=id-100
    patch=np.array(pic.convert('RGB').resize((500,500),Image.Resampling.LANCZOS))
    if id<116:
        at=np.pad(patch,((6,6),(6,6),(0,0)),mode='wrap')
    else:
        grain=np.random.default_rng(id).normal(0,1.26,(500,500,1))
        patch=np.clip(patch.astype('f4')+grain,0,255).astype('u1')
        at=np.pad(patch,((6,6),(6,6),(0,0)),mode='edge')
    atlas.paste(Image.fromarray(at),(512*(k%8),512*(k//8)))
def board(width,height,bg):
    im=Image.new('RGB',(width,height),bg)
    return im,ImageDraw.Draw(im)
def rule(d,w,h,color,pad=13,r=8,size=4):
    d.rounded_rectangle((pad,pad,w-pad,h-pad),r,outline=color,width=size)
def material_maps():
    for i,key in enumerate(tiles):
        def get(k):
            path=next(SOURCES.glob(key+'_'+k+'.*'),None)
            if not path:return None
            return np.array(Image.open(path).convert('RGB').resize((768,768)),np.float32)
        base=get('Diffuse')
        ao=get('AO')
        if ao is not None:base*=.57+.43*ao/255.
        if i in (1,2,10,11,12):base=base*.53+base.mean(axis=2,keepdims=True)*.47
        # Bake the micro-relief only. The broader lighting is live.
        normal=get('nor_gl')
        if normal is not None:base*=np.clip(1.+(normal[:,:,1:2]-127.)*.0023-(normal[:,:,:1]-127.)*.0016,.66,1.32)
        if i in (8,13):base*=1.73
        item(100+i,Image.fromarray(np.uint8(np.clip(base,0,255))))
def direction_signs():
    for k,p in enumerate(ribbon['sights']):
        im,d=board(1024,458,green)
        rule(d,1024,458,cream,12,15,6)
        d.rounded_rectangle((45,44,295,299),26,fill='#194d86',outline=cream,width=9)
        write(d,169,174,'P',238,cream,'Oswald')
        write(d,169,373,'%02d'%(k+1),82,cream,'Oswald')
        write(d,658,144,p['jp'],130,cream,limit=640)
        write(d,658,270,p['name'][1].upper(),77,cream,'Oswald',550,631)
        d.line([413,376,882,376],cream,19)
        if p['side']==-1:d.polygon([(346,376),(441,324),(441,428)],cream)
        else:d.polygon([(947,376),(852,324),(852,428)],cream)
        item(116+k,im)
    for i,jp,en,bg in [(125,'長尾トンネル','NAGAO  TUNNEL     300 m',navy),
                       (126,'深沢大橋','FUKASAWA   BRIDGE',green),(139,'芦ノ湖遊覧船','LAKE ASHI    CRUISES',navy),
                       (143,'箱根峠','HAKONE   PASS    846 m','#3c4f39')]:
        im,d=board(1024,352,bg)
        rule(d,1024,352,cream,12,15,5)
        write(d,512,113,jp,135)
        write(d,512,265,en,72,cream,'Oswald',500,923)
        item(i,im)
    im,d=board(512,512,cream)
    d.ellipse((7,7,505,505),cream,red,width=55)
    for t,dr in [(97,1),(416,-1)]:d.polygon([(255,t),(305,t+49*dr),(204,t+49*dr)],navy)
    write(d,256,253,'4.5 m',124,navy,'Oswald')
    item(127,im)
    im,d=board(1024,418,'#124793')
    rule(d,1024,418,cream,14,15,6)
    d.polygon([(842,85),(964,219),(899,219),(899,342),(794,342),(794,219),(732,219)],cream)
    write(d,400,132,'芦ノ湖',139)
    write(d,397,292,'LAKE   ASHI',86,cream,'Oswald')
    item(138,im)
    im,d=board(512,512,'#184990')
    rule(d,512,512,cream,12,28,11)
    write(d,256,255,'P',400,cream,'Oswald')
    item(140,im)
    im,d=board(1024,724,'#efe3c9')
    d.rectangle((0,0,1024,102),green)
    write(d,516,51,'箱根峠     HAKONE   /   SKYLINE',55)
    path=np.array(ribbon['samples'])[:,:2]
    def xy(i):return (int(126+path[i,0]*.315),int(257-path[i,1]*.206))
    d.ellipse((307,358,646,560),'#96becb')
    for c,w in [(cream,31),(dark,14)]:d.line([xy(i) for i in range(0,len(path),5)]+[xy(0)],c,w)
    for i,p in enumerate(ribbon['sights']):
        x,y=xy(p['s'])
        d.ellipse((x-21,y-21,x+21,y+21),red)
        write(d,x,y,str(i+1),31,cream,'Oswald')
    write(d,857,663,'9.3 km',57,navy,'Oswald')
    item(141,im)
    im,d=board(512,512,cream)
    d.polygon([(21,24),(243,24),(486,256),(243,488),(21,488),(263,256)],red)
    item(142,im)
    im,d=board(512,640,'#007457')
    rule(d,512,640,cream,18,13,9)
    write(d,256,160,'非常電話',96,limit=431)
    write(d,256,411,'SOS',209,cream,'Oswald')
    item(146,im)

def shops():
    for i,jp,sub,bg,ink in [(128,'箱 根 峠 茶 屋','HAKONE   /   TEA  HOUSE','#36201b',cream),
                            (133,'峠 の 工 房','HAKONE   /   MOTOR  WORKS',cream,navy),
                            (134,'TOUGE','SERVICE   •   TYRES   •   CUSTOM',red,cream)]:
        im,d=board(1300,337,bg)
        rule(d,1300,337,ink,14,6,4)
        write(d,650,119,jp,158,ink,'Unbounded' if i==134 else 'NotoSansJP',800,1178)
        write(d,650,262,sub,62,ink,'Oswald')
        item(i,im)
    for i,chars,bg,ink in [(129,'抹茶ソフト','#296946',cream),(130,'山菜そば',red,cream),(136,'自動車整備','#e6b142',navy)]:
        im,d=board(384,1184,bg)
        d.rectangle((32,0,42,1184),ink)
        d.rectangle((342,0,352,1184),ink)
        for j,c in enumerate(chars):write(d,191,145+(911*j/(len(chars)-1)),c,182,ink)
        item(i,im)
    im,d=board(854,1520,'#b52b21')
    d.rounded_rectangle((43,42,811,868),22,fill='#232729',outline='#e0c6ae',width=12)
    for j in range(3):
        y=72+262*j
        d.rectangle((70,y,785,y+201),'#d7e2d8')
        for i in range(9):
            x=78+i*79
            col=rng.choice([red,'#dd881e','#18709e','#28472a',cream,navy,'#e84a25'])
            d.rounded_rectangle((x+4,y+45,x+62,y+189),9,fill=col,outline='#f0ede1',width=3)
            d.rectangle((x+8,y+38,x+57,y+51),cream)
            d.rectangle((x+17,y+18,x+49,y+38),col)
            write(d,x+33,y+115,rng.choice(['水','茶','炭','梨','桃']),27,'#f2e7cc' if col!=cream else navy)
            d.rounded_rectangle((x+9,y+218,x+54,y+237),8,fill='#86bbaf',outline=cream,width=3)
    d.rounded_rectangle((573,911,802,1165),16,'#243332')
    d.rectangle((594,938,694,1013),'#638771')
    d.ellipse((712,939,774,1005),amber)
    d.rectangle((593,1056,783,1110),'#b3b3a6')
    write(d,304,979,'山 の 水',85)
    write(d,304,1092,'HAKONE   SPRINGS',51,cream,'Oswald')
    d.rounded_rectangle((89,1222,699,1394),35,'#262928',outline='#494c4a',width=12)
    for j in range(6):d.line((177,1450+j*8,701,1450+j*8),'#522118',3)
    item(131,im)
    im,d=board(768,1024,'#f9ebd0')
    d.rectangle((0,0,767,412),red)
    write(d,384,127,'峠',179)
    write(d,384,322,'MOTOR WORKS',88,cream,'Oswald')
    for i,s in enumerate(['タイヤ','整備','オイル']):
        write(d,386,523+i*174,s,122,navy)
    item(132,im)
    im,d=board(1024,414,'#253339')
    for i,c in enumerate('御食事処'):
        x=i*256
        d.line((x,0,x,414),'#11191b',14)
        write(d,x+129,235,c,156)
    item(135,im)
    im,d=board(654,1056,'#1f3431')
    rule(d,654,1056,cream,24,10,5)
    write(d,327,122,'御品書き',84)
    for i,(n,p) in enumerate([('天ぷらそば','850'),('山菜そば','760'),('おにぎり','280'),('抹茶','350'),('甘酒','320'),('珈琲','480'),('アイス','300')]):
        write(d,232,273+105*i,n,51)
        write(d,517,267+105*i,p,56,amber,'Oswald')
    item(137,im)
    for idx in [144,145,147]:
        im,d=board(768,768,'#302f2d')
        if idx==144:
            d.rectangle((12,25,756,182),red)
            write(d,384,103,'TOOLS    /    20',90,cream,'Oswald')
            for i in range(7):
                y=198+i*79
                d.rectangle((15,y,753,y+65),'#98362a')
                d.rectangle((32,y+2,736,y+16),'#d5c1a9')
                d.rectangle((59,y+29,163,y+54),'#efe1b6')
        elif idx==145:
            for j in range(5):
                for i in range(11):
                    x,y=12+68*i,15+151*j
                    col=rng.choice([red,'#244a63','#bc9149','#ada99b'])
                    d.rounded_rectangle((x,y+11,x+58,y+119),5,fill=col)
                    d.rectangle((x+11,y+2,x+39,y+11),'#a9a598')
                    d.rectangle((x+4,y+48,x+54,y+89),cream)
                    write(d,x+28,y+68,rng.choice(['GT','OIL','S']),26,navy,'Oswald')
                d.rectangle((0,y+121,768,y+144),'#645744')
        else:
            for j in range(75):
                c=rng.randint(28,98)
                d.line((0,j*10,768,j*10),(c,c,c),5)
            for j in range(5):d.rectangle((151*j,0,151*j+16,768),'#4b4a44')
        item(idx,im)
material_maps()
direction_signs()
shops()
atlas.save(OUT/'buildings.webp',quality=92,method=5)
atlas.resize((1296,972),Image.Resampling.LANCZOS).save(WORK/'fauna-signs.jpg',quality=93)
print((OUT/'buildings.webp').stat().st_size)
