"""Pack roadsides, plus new silver grass (susuki) and dwarf bamboo."""
from sprays import NATURE,OUT,WORK,dilate
import math
import numpy as np
from PIL import Image
import random
import cv2

atlas=Image.new('RGBA',(2048,2048))
def tile(key,box):
    x,y,n=box
    source=NATURE/key/'textures'
    def pic(name,ext='jpg'):
        return Image.open(source/(key+'_'+name+'_1k.'+ext))
    base=pic('diff').convert('RGBA')
    if key.startswith('rock'):
        pix=np.array(base)
        arm=source/(key+'_arm_1k.jpg')
        if arm.exists():
            ao=np.array(Image.open(arm))[:,:,0]/255
            pix[:,:,:3]=pix[:,:,:3]*(.63+ao*.37)[:,:,None]
        base=Image.fromarray(pix)
    else:
        base.putalpha(pic('alpha','png').convert('L'))
    px=np.array(base.resize((n-8,n-8),Image.Resampling.LANCZOS))
    if not key.startswith('rock'):px=dilate(px,5)
    px=np.pad(px,((4,4),(4,4),(0,0)),mode='edge')
    atlas.paste(Image.fromarray(px),(x,y))
for key,box in [
    ('rock_moss_set_01',(0,0,1024)),('rock_face_01',(1024,0,1024)),
    ('fern_02',(0,1024,512)),('grass_medium_01',(512,1024,512)),
    ('grass_medium_02',(0,1536,512)),('shrub_04',(512,1536,512))
]:tile(key,box)

rng=random.Random(770821)
rand=rng.uniform
def color(base,k):
    return tuple(max(1,min(255,round(v*k))) for v in base)+(255,)
def plant(species):
    # Paint in linear millimetres at two texels per unit. Each side view
    # is planted in several slightly curved fans in the game.
    canvas=np.zeros((1024,1024,4),'u1')
    fall=species<2
    for i in range(62 if fall else 38):
        x=rand(208,810);y=980
        length=rand(344,739)
        dx=rand(-141,134)
        flex=rand(-121,123)+(species%2-.5)*98
        factor=rand(.53,1.115)*(.83+.19*(i/59))
        if fall:
            shade=color(rng.choice([(183,139,83),(166,148,72),(149,133,76),(117,122,68)]),factor)
        else:shade=color(rng.choice([(69,118,59),(89,116,63),(74,91,42)]),factor)
        def path(t):
            return np.array([x+t*dx+flex*t*t,y-t*length])
        p=path(0.)
        for j in range(1,16):
            t=j/15
            q=path(t)
            cv2.line(canvas,tuple(p.astype(int)),tuple(q.astype(int)),shade,4 if fall else 5)
            if j>1 and (not fall or j%3==0):
                side=(-1)**j
                p0=path(t)
                l=rand(101,237) if fall else rand(62,162)
                zoom=rand(.69,2.03) if fall else rand(.54,1.03)
                poly=[]
                blade=shade
                if not fall:
                    blade=color(rng.choice([(79,109,46),(100,132,59),(123,155,76)]),factor*(.71+.42*t))
                for direction in [1,-1]:
                    for step in (range(11) if direction>0 else reversed(range(11))):
                        u=step/10
                        w=math.sin(u*math.pi)**.7*(6 if fall else 21)
                        poly.append(p0+[u*l*side+.37*flex*u+direction*w*.6,
                        -l*zoom*(u-.76*u*u)+w*direction])
                cv2.fillPoly(canvas,[np.array(poly,'i4')],blade)
            p=q
        if fall and i%3==0:
            flower=rand(73,161)
            col=rng.choice([(248,218,160),(238,209,153),(245,240,203),(242,214,142)])
            lean=rand(-57,62)
            for k in range(71):
                t=k/71
                e=q+[lean*t,-flower*t]
                r=e+[rand(-17,18)*(1.43-t),rand(-33,4)]
                cv2.line(canvas,tuple(e.astype(int)),tuple(r.astype(int)),color(col,factor*rand(.87,1.3)),2)
    v,u=np.mgrid[0:1024,0:1024]
    rim=np.minimum(np.minimum(v,1024-v),np.minimum(u,1024-u))
    canvas[:,:,3]=(canvas[:,:,3]*np.clip((rim-21)/48,0,1)).astype('u1')
    canvas[:,:,:3]=(canvas[:,:,:3]*np.clip(1.33-v[:,:,None]*.00082,.48,1.03)).astype('u1')
    return Image.fromarray(dilate(cv2.resize(canvas,(512,512),interpolation=cv2.INTER_AREA),5))

for j in range(4):atlas.paste(plant(j),(1024+j%2*512,1024+j//2*512))
atlas.save(OUT/'wild.webp',quality=88,method=5)
thumb=Image.new('RGB',atlas.size,'#babdc9')
thumb.paste(atlas,mask=atlas.getchannel('A'))
thumb.resize((860,860),Image.Resampling.LANCZOS).save(WORK/'wild.jpg',quality=95)
print('wild',(OUT/'wild.webp').stat().st_size)
