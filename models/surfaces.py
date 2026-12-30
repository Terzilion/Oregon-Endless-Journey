"""Bake the metric, tiling PBR surfaces and the print sheet. Run before roadside.py."""
from pathlib import Path
from math import sin, cos, pi
import numpy as np
from scipy.ndimage import gaussian_filter as blur
from PIL import Image, ImageDraw, ImageFont

out = Path(__file__).parent / 'surfaces'
out.mkdir(exist_ok=True)
rng = np.random.default_rng(1805)
n = 768
y, x = np.indices((n, n)) / n
def noise(s):
    a = blur(rng.normal(size=x.shape), s, mode='wrap')
    return a / a.std()

grain, sand, pits, clouds = [noise(i) for i in (.32, 1, 4, 29)]
def bake(name, base, tint, height, roughness):
    def save(kind, data):
        im = Image.fromarray(np.uint8(np.clip(data, 0, 255)))
        im.save(out / (name + '-' + kind + '.jpg'), quality=92, subsampling=0)
    save('color', np.array(base) * tint[:,:,None])
    v, u = [(np.roll(height, -1, i) - np.roll(height, 1, i)) * .5 for i in range(2)]
    normal = np.stack([-u, v, np.ones_like(x)], axis=2)
    normal /= np.linalg.norm(normal, axis=-1, keepdims=True)
    save('normal', 127.5 + normal * 127.5)
    save('rough', roughness * 255)

dirt = .048*grain + .035*sand + .026*pits + .044*clouds
bake('cast', [187,179,164], 1+dirt-.29*(grain<-2), 1.65*dirt, .82-.35*dirt)
# Two different courses of masonry, with broken joints and eroded edges.
for name,base,rows,cols in [('sandstone',[191,142,99],7,5),('slate',[127,113,98],15,7)]:
    crag = (pits+2*sand+clouds)*(.006 if rows==7 else .034)
    v = y*rows + crag
    u = x*cols + (np.floor(v)%2)*.5 + crag*.58
    a = rng.normal(size=(rows,cols))[np.floor(v).astype(int)%rows,np.floor(u).astype(int)%cols]
    dist = np.minimum((.5-abs(u%1-.5))/cols,(.5-abs(v%1-.5))/rows)
    edge = np.clip((dist*n-1.25)/2.4,0,1)
    bake(name,base,.68+edge*(.32+a*(.076 if rows==7 else .17))+dirt*1.35,
         blur(edge*1.34,.66, mode='wrap')+dirt*1.55+pits*.095,.91-.12*edge+dirt*.45)

v = y*14
fibres = noise((.5,26))
warp = y + .0013*noise((18,39))+.003*clouds
ring = np.cos(warp*2*pi*65 + noise((8,52)))
tone = 1+.08*fibres+.042*ring+.028*grain+.047*clouds
for i in range(16):
    q = np.hypot((x-rng.uniform(.09,.91))*17,(y-(rng.integers(14)+.49)/14)*48)
    tone -= np.exp(-q*q*2) * (.43+.17*np.cos(q*29))
bake('fir',[187,109,60],tone, tone*.88+.07*ring, .62-.29*(tone-1))
edge = np.clip(np.minimum(v%1,1-v%1)*23,0,1)
plank = rng.normal(size=14)[v.astype(int)]*.091
bake('siding',[201,125,70],(.62+.38*edge)*(tone+plank-.17*(v%1)**8), tone-.96*(1-edge)+v%1*.49, .63-.25*plank+.03*grain)
v = y*18
u = x*9 + np.floor(v)*.5
shade = rng.normal(size=(18,9))[v.astype(int),u.astype(int)%9]
lap = np.clip((v%1)*8,0,1)*np.clip((u%1)*37,0,1)
bake('shakes',[165,49,44],(.54+.46*lap)*(1+shade*.07+dirt), lap*.52+(v%1)*1.75+1.53*dirt,.7+dirt)
rib = np.clip((abs(x*16%1-.5)-.33)*10,0,1)
bake('zinc',[62,65,66],1-.25*rib+dirt*.58, rib*2.7+.26*dirt, .43+dirt)

# Artwork for backlit faces and dispenser screens. UV rectangles in pixels.
sheet=Image.new('RGB',(2048,1024),'#faf8ed')
d=ImageDraw.Draw(sheet)
red, gold, snow, ink='#d80015','#ffcd0b','#fffdf3','#161d21'
def rect(x,y,w,h,c): d.rectangle((x,y,x+w-1,y+h-1),fill=c)
def label(x,y,s,size,col=snow,italic=False):
    f=ImageFont.truetype('DejaVuSans-Bold'+('Oblique' if italic else '')+'.ttf',size)
    d.text((x,y),s,col,font=f,anchor='mm')
def shell(x,y,s):
    def crest(r,top,bottom,color):
        pts=[(x+r*cos(a),y+top-r*sin(a)) for a in np.linspace(pi,0,113)]
        pts += [(x+sign*s*w,y+s*h) for sign in [1,-1] for w,h in
            ([(.31,bottom-.19),(.285,bottom-.038),(.065,bottom-.038),(0,bottom)] if sign==1
             else [(.065,bottom-.038),(.285,bottom-.038),(.31,bottom-.19)])]
        d.polygon(pts,color)
    crest(s*.49,s*.045,.55,red)
    crest(s*.414,s*.045,.46,gold)
    for i in range(-3,4):
        a=i*.375
        d.polygon([(x+.285*s*sin(a),y+s*(.36-.088*abs(i)/3))]+
                  [(x+s*.44*sin(a+b),y+s*(.045-.44*cos(a+b))) for b in (-.039,.039)],red)
shell(256,228,450)
rect(512,0,1024,224,red)
label(1024,82,'Shell V-Power',111,snow,True)
label(1024,171,'N I T R O +   P R E M I U M',42,gold,True)
rect(512,224,1024,288,ink)
rect(532,240,984,256,'#93aba0')
for i,(title,value) in enumerate([('THIS SALE','$   49.38'),('GALLONS','12.356')]):
    label(701,304+i*117,title,43,ink)
    label(1208,304+i*117,value,90,ink)
rect(1536,0,512,512,ink)
rect(1554,18,476,300,'#e7ebea')
shell(1792,96,132)
label(1792,211,'Welcome',57,red)
label(1792,278,'Insert card or tap to pay',29,ink)
for i,s in enumerate(['87','89','93']):
    rect(1555+160*i,337,150,155,gold)
    label(1630+160*i,392,s,80,ink)
    label(1630+160*i,457,['REGULAR','PLUS','V-POWER'][i],23,ink)
rect(0,512,1024,164,ink)
label(512,590,'CAMAS COFFEE HOUSE',78,'#64caff')
rect(0,676,1024,180,'#170f11')
label(512,763,'V A C A N C Y',109,'#fa2532')
rect(0,856,1024,168,'#451810')
label(512,936,'FOOD MART',116,'#ffefe3')
for i in range(8):
    u=1024+256*(i%4);v=512+256*(i//4)
    rect(u,v,256,256,gold)
    label(u+128,v+123,str(i+1),177,red)
sheet.save(out/'graphics.png')
