"""Author repeatable Japanese tree meshes, shared by Blender and the game.

Each growth pattern has the same silhouette at both levels of detail. The
limb skeleton is generated independently of tessellation and twig density.
Y is up. The subject is one metre tall before the final transform.
"""
from math import cos, sin, pi, tau, sqrt
from pathlib import Path
import gzip
import os
import struct
import random
import numpy as np

ROOT=Path(__file__).resolve().parents[2]
WORK=Path(os.environ.get('TOUGE_GROVE', ROOT/'output/reboot/temp'))
OUT=ROOT/'src/tokyo/media/world'
up=np.array([0.,1.,0.])
def around(a):
    return np.array([cos(a),0.,sin(a)])
def unit(v):
    return v/max(.000001,np.linalg.norm(v))

class Sapling:
    def __init__(self,species,level):
        self.vertices=[]
        self.indices=[]
        self.level=level
        self.species=species
        self.rng=random.Random(species+33427)
        self.twig=random.Random(species+73)
        self.bark=random.Random(species+5)
        self.rand=self.rng.uniform
        if species<3:self.cedar()
        else:self.maple()

    def add(self,p,n,u,v,light,tag):
        self.vertices.append((*p,*n,u,v,light,tag))

    def patch(self,a,b,c,d):
        self.indices.extend((a,b,c,c,d,a))

    def stem(self,points,radii,sides):
        # Generalised tapered cylinder, parallel-transported across elbows.
        prev=around(self.bark.uniform(0,tau))
        span=0
        for i,p in enumerate(points):
            axis=unit(points[min(i+1,len(points)-1)]-points[max(0,i-1)])
            v=unit(np.cross(axis,prev))
            u=prev=np.cross(v,axis)
            if i>0:span+=np.linalg.norm(p-points[i-1])
            texture=1 if self.species in (0,1,3) else 0
            for j in range(sides+1):
                t=j/sides
                a=t*tau
                n=u*cos(a)+v*sin(a)
                flutes=1+.052*cos(a*4+.29*i)+.073*sin(a*5+.32*i)
                xyz=p+n*radii[i]*flutes
                light=(.66+.31*min(1,max(0,p[1]*1.7)))*flutes
                self.add(xyz,n,(1543+495*t)/3072,(texture*1024+1016-min(.997,span*.92)*1002)/2048,light,84)
                if j and i:
                    k=len(self.vertices)-1
                    self.patch(k-sides-2,k-sides-1,k,k-1)

    def frond(self,start,end,width,tilt,ao,cell,arc=0.,bend=0.,detail=True):
        # Foreground fans are folded and bowed along the rachis. Normal
        # direction follows both the volume of the crown and the side veins.
        axis=unit(end-start)
        x=unit(np.cross(axis,up))
        if np.dot(x,x)<.42:x=around(tilt)
        y=np.cross(x,axis)
        across=x*cos(tilt)+y*sin(tilt)
        outward=unit(axis+up*.56)
        cells=2 if detail else 1
        length=2 if detail else 1
        skew=self.twig.uniform(-.112,.112)
        for j in range(length+1):
            t=j/length
            for i in range(cells+1):
                u=i/cells
                k=u*2-1
                local=start+(end-start)*t+up*(arc*sin(t*pi)-bend*abs(k)*(.32+.68*t))
                p=local+across*(width*(k*.5+skew*t))
                normal=unit(outward*.77+up*(.12+.58*t)+across*k*.851)
                lift=(.70+.317*t+.083*abs(k))*ao
                self.add(p,normal,(768*(cell%2)+6+u*756)/3072,(512*(cell//2)+506-t*500)/2048,lift,83)
                if j and i:
                    b=len(self.vertices)-1
                    self.patch(b-cells-2,b-cells-1,b,b-1)

    def cedar(self):
        rand=self.rand
        low=self.level
        width=rand(.156,.188)*[1.,.88,1.18][self.species]
        length=rand(.612,.803)*[1.,1.12,.89][self.species]
        trunk=rand(.0086,.0123)
        lean=around(rand(0,tau))*rand(.007,.046)
        def centre(h):
            return up*h+lean*(h*h)+around(h*7.5)*.005*h
        nodes=[-.094,.01,.049,.23,.46,.71,.9,.993]
        self.stem([centre(h) for h in nodes],
            [trunk*s for s in (1.56,1.48,1.15,.91,.79,.536,.293,.03)],6 if low else 10)
        rings=28
        for i in range(rings):
            t=i/rings
            h=1-length+length*t+rand(-.008,.008)
            count=7 if t<.74 else 5
            whorl=rand(.81,1.12)
            for j in range(count):
                start=centre(h+rand(-.009,.008))
                a=i*2.388+j*tau/count+rand(-.29,.29)
                d=around(a)
                length_h=width*(1-t*.946)**.72*rand(.62,1.17)*min(1.,.56+t*5.3)*whorl
                dy=(-.48+1.02*t+rand(-.35,.29))*length_h
                if self.species==2:dy-=length_h*.17
                target=start+length_h*d+up*dy
                w=length_h*rand(.585,.863)
                tilt=rand(-1.22,1.13)
                light=(.76+.282*t)*rand(.84,1.17)
                cell=self.rng.randrange(4)
                shoulder=start+(target-start)*.42+up*length_h*.085
                if not low and i%2==0 and j%2==0 and i<17:
                    self.stem([start,shoulder,target],[.0027,.0017,.00029],3)
                self.frond(start,target,w*(1.29 if low else 1.),tilt,light,cell,
                    .098*length_h,.223*length_h,not low)
                # Side fans hang from the bough in a different plane. Keep one
                # folded silhouette in the second ring so the tip stays full.
                for side in [-1,1]:
                    if low and (side==1 or (i+j)%2):continue
                    end=target+around(a+side*pi/2)*length_h*self.twig.uniform(.19,.42)
                    end-=d*length_h*self.twig.uniform(.05,.29)+up*length_h*self.twig.uniform(.03,.32)
                    self.frond(shoulder,end,w*(.76 if low else .618),tilt+.94*side,
                               light*self.twig.uniform(.89,1.14),(cell+j)%4,detail=False)
        # Crown tip, including several branchlets breaking the silhouette.
        for j in range(8):
            tip=centre(1.-.009*(j%4))+around(j*pi/4)*(.009+.006*(j%3))
            self.frond(centre(.893),tip,.026,j*.56,1.05,j%4,detail=False)
        if not low:
            for j in range(10):
                p=centre(rand(.11,1-length+.017))
                d=around(rand(0,tau))*rand(.018,.065)
                q=p+d+up*rand(-.023,.024)
                self.stem([p,q],[.0032,.00052],3)

    def maple(self):
        pine=self.species==3
        rand=self.rand
        low=self.level
        reach=rand(.29,.41) if not pine else .208
        lean=around(rand(0,tau))*rand(.051,.132)
        root=[.26,.26,.26,.352,.203,.277,.312,.363][self.species]
        r=rand(.010,.016)
        a0=rand(.0,tau)
        drift=around(a0)*rand(.096,.234)
        bias=rand(-.059,.079)
        def centre(t):
            return (up*t+lean*(sin(t*5)*.41+bias*t)+around(12*t+a0)*.036*t
                    +drift*max(0,t-root)*(.94+sin(t*9.17)*.276))
        initials=[-.122,.0,.066,root*.36,root*.69,root,.447,.552,.684,.813]
        self.stem([centre(t) for t in initials],
            [r*s for s in (1.52,1.46,1.05,.967,.896,.82,.702,.53,.39,.144)],6 if low else 10)
        count=18 if not pine else 13
        for j in range(count):
            t=j/count
            h=root+t*(.79-root)
            a=j*2.39996+rand(-.24,.24)
            b=a+rand(-.44,.44)
            length=reach*rand(.75,1.07)*sqrt(1-t*.961)
            d=around(a)
            base=centre(h)
            y=min(.896,h+.097+rand(.036,.194)+.061*sin(a+a0))
            if pine:y=h+rand(.062,.116)
            crown=centre(h)+d*length+up*(y-h)
            p=base+around(b)*length*.38+up*(y-h)*rand(.28,.81)
            q=(p+crown)*.5+around(a+1.57)*rand(-.032,.036)
            thick=r*(.642-.43*t)
            self.stem([base,p,q,crown] if not low else [base,p,crown],
                [thick,thick*.75,thick*.49,thick*.12] if not low else [thick,thick*.75,thick*.12],3 if low else 5)
            for i in range(4):
                start=[p,q,q,crown][i]
                left=-1 if i%2 else 1
                aim=a+rand(.61,1.51)*left if i<3 else a+rand(-.39,.39)
                f=around(aim)
                height=rand(.017,.14) if not pine else rand(.01,.041)
                radius=rand(.084,.143)*(1-t*.192) if not pine else rand(.074,.133)
                tip=start+f*radius*.743+up*height
                cell=(self.species//2-2)*2+4+self.rng.randrange(2) if not pine else self.rng.randrange(4)
                ao=(.73+t*.27)*rand(.87,1.13)
                tilt=rand(-1.21,1.21)
                # Consume the skeleton RNG identically at both resolutions.
                # Otherwise every skipped twig also moves all later limbs.
                rise=rand(-.41,.87)
                if low and i==2:continue
                if not low:
                    self.stem([start,tip],[thick*.477,.00057],3)
                top=tip+f*radius*(.72 if not low else .94)+up*radius*(rise if not low else rise+.21)
                self.frond(start,top,radius*(1.99 if low else 1.217),tilt,ao,cell,radius*.28,radius*.32,not low)
                if low:
                    for sign in (-1,1):
                        end=tip+around(aim+sign*1.07)*radius*.94+up*radius*.27
                        self.frond(start,end,radius*1.25,tilt+sign*.77,ao,cell,detail=False)
                else:
                    for k in range(6):
                        az=aim+(k-2.5)*.876+self.twig.uniform(-.31,.31)
                        dw=around(az)+up*self.twig.uniform(-.62,.84)
                        stop=tip+dw*radius*self.twig.uniform(.51,1.17)
                        self.frond(tip*.78+start*.22,stop,radius*self.twig.uniform(.68,1.23),
                                   self.twig.uniform(-1.56,1.56),ao*self.twig.uniform(.82,1.085),
                                   cell^int(k%3==1),radius*.09,radius*.13,detail=k%4==0)
        for j in range(12):
            a=j*pi/6
            self.frond(centre(.792),centre(rand(.922,1.034))+around(a)*rand(.032,.102),.104,rand(-1.24,1.24),1.,0 if pine else 4,detail=not low)

    def arrays(self,height=None):
        v=np.array(self.vertices,dtype='<f4')
        # The base and every branch fork must coincide during the fade.
        v[:,:3]/=v[:,1].max() if height is None else height
        return v,np.asarray(self.indices,dtype='<u2')

def generate(work=WORK):
    sets={}
    with (OUT/'grove.bin').open('wb') as output:
        with gzip.GzipFile(filename='',mode='wb',fileobj=output,compresslevel=8,mtime=0) as data:
            data.write(struct.pack('<4sI',b'GR01',16))
            for species in range(8):
                for detail in range(2):
                    tree=Sapling(species,detail)
                    if not detail:height=max(v[1] for v in tree.vertices)
                    v,idx=tree.arrays(height)
                    if not detail:
                        sets['v'+str(species)]=v
                        sets['f'+str(species)]=idx.reshape(-1,3)
                    print(species,detail,len(v),len(idx)//3,np.round(v[:,:3].min(axis=0),2),np.round(v[:,:3].max(axis=0),2))
                    data.write(struct.pack('<II',len(v),len(idx)))
                    data.write(v.tobytes())
                    data.write(idx.tobytes())
    np.savez(work/'grove.npz',**sets)

if __name__=='__main__':generate()
