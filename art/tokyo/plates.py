from PIL import Image,ImageDraw,ImageFont
from pathlib import Path
import math
root=Path(__file__).resolve().parents[2]/'output/reboot/temp'
def ft(s,face='NotoSansJP'):
 f=ImageFont.truetype(str(root/(face+'.ttf')),s)
 try:f.set_variation_by_axes([720])
 except OSError:pass
 return f
def centred(d,xy,text,font,fill):
 a,b,c,h=d.textbbox((0,0),text,font=font)
 d.text((xy[0]-(a+c)/2,xy[1]-(b+h)/2),text,font=font,fill=fill)
n=768
panel=Image.new('RGB',(n,n),'#f2f1e6')
d=ImageDraw.Draw(panel)
for radius,c in [(372,'#12367d'),(348,'#f3efdf'),(337,'#16397b')]:
 d.polygon([(384+radius*math.cos(i*math.pi/3),384+radius*math.sin(i*math.pi/3)) for i in range(6)],c)
centred(d,(384,183),'県 道',ft(75),'#fffdf2')
centred(d,(384,369),'20',ft(294,'Oswald'),'#fffdf2')
centred(d,(384,574),'静 岡',ft(74),'#fffdf2')
panel.save(root/'route20.png')
panel=Image.new('RGB',(1024,243),'#edece1')
d=ImageDraw.Draw(panel)
d.rounded_rectangle((7,7,1016,235),20,outline='#3f4748',width=6)
centred(d,(515,111),'箱 根 峠',ft(171),'#1b2530')
panel.save(root/'passname.png')
for key,code in {'r34':'34-00','supra':'80-94','bmw':'36-95','mustang':'50-19','lada':'21-07','italia':'45-80'}.items():
 panel=Image.new('RGB',(660,330),'#f8f7e7')
 d=ImageDraw.Draw(panel)
 d.rounded_rectangle((7,7,652,322),16,outline='#9fa49a',width=6)
 centred(d,(330,78),'湘 南   3 0 0',ft(69),'#184030')
 centred(d,(80,211),'さ',ft(79),'#184030')
 centred(d,(385,209),code,ft(166,'Oswald'),'#12342c')
 panel.save(root/(key+'-plate.png'))
