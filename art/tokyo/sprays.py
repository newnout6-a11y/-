"""Paint a twig library for the cedar and broadleaf meshes.

Needles use the actual silhouette of the Poly Haven fir sapling. Leaf blades
follow hand drawn outline families, including the lobes of Acer palmatum.
Coordinates are specified in the final texture, drawn at 2x for coverage.
"""
from pathlib import Path
import math
import os
import random
import cv2
from PIL import Image
import numpy as np

ROOT=Path(__file__).resolve().parents[2]
WORK=Path(os.environ.get('TOUGE_GROVE',ROOT/'output/reboot/temp'))
NATURE=ROOT/'output/reboot/temp/nature'
OUT=ROOT/'src/tokyo/media/world'
rng=random.Random(74933)
rnd=rng.uniform
cos,sin,pi=math.cos,math.sin,math.pi

def dilate(pix,iterations=10):
    # Supply the distance field around each blade with a low, nonzero alpha.
    # A browser decode via premultiplied RGBA otherwise produces black mips.
    p=pix.copy()
    mask=p[:,:,3]
    valid,label=cv2.distanceTransformWithLabels(np.uint8(mask<110),cv2.DIST_L2,5,labelType=cv2.DIST_LABEL_PIXEL)
    colors=p[:,:,:3][mask>=110]
    p[:,:,:3]=np.where((mask<128)[:,:,None],colors[label-1],p[:,:,:3])
    p[:,:,3]=np.where((valid<iterations)&(mask<12),12,mask)
    return p

def load_twig():
    img=Image.open(NATURE/'fir_sapling_medium/textures/fir_sapling_medium_twigs_diff_1k.jpg')
    tex=np.array(img.crop((311,397,667,810)))
    a=np.clip((tex[:,:,1].astype('f4')-8)*4.5,0,255)
    a=cv2.GaussianBlur(cv2.dilate(a,np.ones((2,2),'u1')),(3,3),.61)
    c=np.clip(tex.astype('f4')*1.65+[14,21,15],0,255)
    return dilate(np.dstack([c,a]).astype('u1'),0)

NEEDLE=load_twig()
def tint(base,k):
    return tuple(min(255,max(1,round(c*k))) for c in base)+(255,)

def needle(pic,x,y,a,w,h,b):
    yy,xx=NEEDLE.shape[:2]
    angle=a+pi*.5
    c,s=cos(angle),sin(angle)
    dx=w*c;dy=w*s
    ex=h*s;ey=-h*c
    mat=np.array([[dx/xx,-ex/yy,x+ex-dx*.513],[dy/xx,-ey/yy,y+ey-dy*.513]],'f4')
    d=np.array([[0,0,1],[xx,0,1],[xx,yy,1],[0,yy,1]])@mat.T
    l,t=np.maximum(0,np.floor(d.min(axis=0)).astype(int)-1)
    r,bm=np.minimum(pic.shape[1::-1],np.ceil(d.max(axis=0)).astype(int)+2)
    if l>=r or t>=bm:return
    mat[:,2]-=[l,t]
    part=cv2.warpAffine(NEEDLE,mat,(int(r-l),int(bm-t)))
    p=pic[t:bm,l:r]
    part[:,:,:3]=np.clip(part[:,:,:3]*np.float32(b),0,255).astype('u1')
    cv2.copyTo(part,np.uint8((part[:,:,3]>103)|(part[:,:,3]>p[:,:,3])),p)

def blade(pic,x,y,a,l,w,k,maple):
    u=np.array([cos(a)*l,sin(a)*l])
    v=np.array([-sin(a)*w,cos(a)*w])
    origin=np.array([x,y])
    shape=([(0,0),(.13,.36),(.10,.71),(.265,.36),(.31,.63),(.49,.58),(.69,.85),
            (.575,.47),(.47,.19),(.723,.23),(1,0)]
         if maple else [(0,0),(.12,.26),(.27,.422),(.49,.47),(.69,.381),(.88,.158),(1,0)])
    leaf=rng.choice([(124,147,77),(114,146,67),(128,148,76),(106,141,73),(109,142,70)])
    offset=rnd(-.14,.14)
    for side in (1,-1):
        p=np.array([origin+u*i+v*(j*side+offset*sin(i*pi)) for i,j in shape])
        cv2.fillPoly(pic,[np.rint(p).astype('i4')],tint(leaf,(1+side*.103)*k))
    if l>26:
        cv2.line(pic,(int(x),int(y)),tuple(np.rint(origin+u*.76).astype('i4')),tint((174,180,101),k),1)

def evergreen(pic,variant):
    # A single drooping lateral branch with alternating, uneven side shoots.
    # Leave gaps between the sprays. Dense overlapping needles make distant
    # limbs look like one flat blade as soon as the first mip is sampled.
    bend=rnd(-.62,.62)
    def advance(p,a,length,width,k):
        q=(p[0]+length*cos(a),p[1]+length*sin(a))
        cv2.line(pic,tuple(map(round,p)),tuple(map(round,q)),tint((98,76,52),k),max(2,round(width)))
        return q
    p=(1040.,1508.)
    shoots=[]
    for j in range(18):
        t=j/18
        a=-pi*.5+bend*(t-.34)+rnd(-.041,.041)
        p=advance(p,a,66,22-18*t,.74+t*.36)
        if j<1:continue
        for side in (-1,1):
            if rng.random()<(.11 if variant%2 else .19):continue
            lift=rnd(.91,1.46)*(1.08-.45*t)
            length=(657 if variant<2 else 559)*((1.-t)**.61)*rnd(.64,1.21)
            shoots.append((p,a+side*lift,side,length,rnd(.87,1.27)*(.84+.23*t)))
    rng.shuffle(shoots)
    for origin,angle,side,length,k in shoots:
        q=origin
        steps=max(2,round(length/79))
        curve=rnd(-.41,.04)*side
        for j in range(steps):
            a=angle+curve*j/steps+rnd(-.085,.085)
            q=advance(q,a,length/steps,9-6*j/steps,k)
            if j==0 and steps>3:continue
            for turn in (-1,1):
                if rng.random()<.22:continue
                extent=rnd(105,194)*(.87+.23*j/steps)
                needle(pic,*q,a+turn*rnd(.28,.99),extent*rnd(.57,.97),extent,k*rnd(.79,1.19))
        needle(pic,*q,a,rnd(138,188),rnd(177,249),k*1.1)
    needle(pic,*p,-pi*.5+bend*.63,196,264,1.23)

def spray(i):
    pic=np.zeros((1560,2080,4),'u1')
    maple=i<6
    curve=rnd(-.86,.86)
    def grow(p,a,length,width,level,b,seed):
        stride=10 if level==0 else 7 if level==1 else 6
        da=(curve*.36 if level==0 else rnd(-.34,.34))/stride
        forks=[]
        for j in range(stride):
            a+=da+rnd(-.068,.068)
            s=(j+1)/stride
            q=(p[0]+length*cos(a)/stride,p[1]+length*sin(a)/stride)
            col=tint((88,69,46),(.64+.41*s)*b)
            cv2.line(pic,tuple(map(round,p)),tuple(map(round,q)),col,max(1,round(width*(1-s*.82))))
            scale=b*(.83+.29*s)
            for side in (-1,1):
                rot=a+side*rnd(.52,1.12)*(1.22-.42*s)
                if level==0 and j<1:continue
                if level==0:
                    # Some shoots terminate early. Keep windows to the sky
                    # inside a maple silhouette, even after downsampling.
                    if rng.random()<.076:continue
                    branch=526*(1-.56*s)*rnd(.44,1.29)
                    forks.append((q,rot,branch,width*.41,1,scale,side))
                elif level==1 and j>0:
                    if rng.random()<.34:continue
                    branch=187*(1-.4*s)*rnd(.62,1.32)
                    forks.append((q,rot,branch,width*.38,2,scale,side))
                elif level==2:
                    if rng.random()<.49:continue
                    extent=rnd(29,61) if maple else rnd(27,62)
                    blade(pic,*q,rot,extent,extent*rnd(.41,.89),scale*rnd(.79,1.27),maple)
            p=q
        rng.shuffle(forks)
        for fork in forks:grow(*fork)
    if i<4:evergreen(pic,i)
    else:grow((1040,1504),-pi/2-curve*.15,795,19,0,1,1)
    if i in (5,7):
        grow((1040,1342),-pi/2+rnd(-.26,.26),411,9,1,1.015,1)
    y,x=np.where(pic[:,:,3]>40)
    w=min(1039,max(1040-x.min(),x.max()-1040)+19)
    pic=pic[max(y.min()-18,0):1522,1040-w:1040+w]
    px=cv2.resize(pic,(768,512),interpolation=cv2.INTER_AREA)
    return dilate(px)

def generate():
    out=Image.new('RGBA',(3072,2048))
    for i in range(8):
        sample=spray(i)
        print(i,'coverage %.2f'%np.mean(sample[:,:,3]>118),flush=True)
        out.paste(Image.fromarray(sample),(i%2*768,i//2*512))
    for j,k in enumerate(['fir_tree_01','pine_tree_01']):
        base=np.array(Image.open(NATURE/k/('textures/'+k+'_bark_diff_1k.jpg'))).astype('f4')
        trunk=np.array(Image.open(NATURE/k/('textures/'+k+'_trunk_a_diff_1k.jpg')))[28:774,106:482,:3]
        trunk=cv2.resize(trunk,(512,1024)).astype('f4')
        bark=cv2.resize(base,(512,1024))
        tex=bark*1.14+trunk*.18
        out.paste(Image.fromarray(np.clip(tex,0,255).astype('u1')).convert('RGBA'),(1536,1024*j))
    out.save(WORK/'sprays.png')
    return out

if __name__=='__main__':
    out=generate()
    thumb=Image.new('RGB',out.size,'#9db3c1')
    thumb.paste(out,mask=out.getchannel('A'))
    thumb.crop((0,0,2048,2048)).resize((1056,1056)).save(WORK/'sprays.jpg',quality=96)
