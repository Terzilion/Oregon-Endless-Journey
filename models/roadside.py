"""Blender 4.3. Run from repository root with blender -b --factory-startup -P models/roadside.py.
Authoring frame: Y up, stores face +Z, highway runs toward -Z. All lengths in metres.
"""
from pathlib import Path
from math import cos, sin, pi, sqrt
from mathutils import Vector as V, Matrix
import bpy, json

here = Path(__file__).resolve().parent
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
bpy.context.preferences.filepaths.save_version = 0
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'
materials, periods, textures = {}, {}, {}
def linear(color):
    return [((int(color[i:i+2],16)/255+.055)/1.055)**2.4 for i in [0,2,4]]+[1]
def material(name, color='ffffff', texture=None, period=3, rough=.54, metal=0, emission=0, alpha=1):
    m = bpy.data.materials.new(name)
    materials[name] = m
    periods[name] = period
    m.use_nodes = True
    tree = m.node_tree
    def node(t, x, y):
        n = tree.nodes.new('ShaderNode'+t)
        n.location = x,y
        return n
    def link(a,b):
        tree.links.new(a,b)
    def image(file, pos, data=False):
        n=node('TexImage',-800,pos)
        if file not in textures:
            img=bpy.data.images.load(str(here/'surfaces'/file))
            if data: img.colorspace_settings.name='Non-Color'
            textures[file]=img
        n.image=textures[file]
        return n.outputs[0]
    p=tree.nodes['Principled BSDF'].inputs
    p['Base Color'].default_value=linear(color)
    p['Metallic'].default_value=metal
    p['Roughness'].default_value=rough
    p['Alpha'].default_value=alpha
    if alpha<1: m.surface_render_method='BLENDED'
    if emission:
        p['Emission Color'].default_value=linear(color)
        p['Emission Strength'].default_value=emission
    if name in ['Enamel','Alloy','Warm interior']:
        v=node('VertexColor',-550,250)
        v.layer_name='Pigment'
        link(v.outputs[0],p['Base Color'])
    if texture=='twig':
        twig=image('../../src/art/forest-atlas.webp',360)
        link(twig,p['Base Color'])
        clip=node('Math',-400,36)
        clip.operation='GREATER_THAN'
        clip.inputs[1].default_value=.31
        link(twig.node.outputs['Alpha'],clip.inputs[0])
        link(clip.outputs[0],p['Alpha'])
    elif texture=='print':
        a=image('graphics.png',240)
        link(a,p['Base Color'])
        if emission: link(a,p['Emission Color'])
    elif texture:
        link(image(texture+'-color.jpg',480),p['Base Color'])
        link(image(texture+'-rough.jpg',100),p['Roughness'])
        nm=node('NormalMap',-410,-260)
        link(image(texture+'-normal.jpg',-250,True),nm.inputs['Color'])
        link(nm.outputs[0],p['Normal'])
    return name

asphalt=material('Lot asphalt','686663',rough=.79)
leaves=material('Arborvitae',texture='twig',rough=.79)
stock=material('Warm interior','ffbe69',rough=.86,emission=.13)
ceiling=material('Soffit','cbc7ba',rough=.98)
milk=material('Frosted glass','ffda9d',rough=.43,emission=.56)
concrete=material('Cast concrete',texture='cast',period=2.75)
ashlar=material('Sandstone',texture='sandstone',period=2.18)
stone=material('Ledgestone',texture='slate',period=2.45)
wood=material('Douglas fir',texture='fir',period=2.65)
siding=material('Cedar lap',texture='siding',period=2.6)
red=material('Red shakes',texture='shakes',period=2.65)
zinc=material('Standing seam',texture='zinc',period=2.42,metal=.38)
glass=material('Insulated glazing','537784',rough=.09,metal=.34,alpha=.52)
lamp=material('Warm LED','ffda95',emission=4.5)
amber=material('Amber acrylic','ffac00',emission=.86)
ruby=material('Red acrylic','e3000c',emission=.68)
lit=material('Backlit print',texture='print',emission=.74)
paint=material('Enamel',rough=.39,metal=.08)
metal=material('Alloy',rough=.28,metal=.74)
white='f5f3e8'; black='232528'; brass='f6b70b'; silver='b3b1ab'
X,Y,Z=[V(a) for a in ((1,0,0),(0,1,0),(0,0,1))]
def blender(v): return (v[0],-v[2],v[1])
def group(name,x=0,z=0):
    global parent
    parent=bpy.data.objects.new(name,None)
    scene.collection.objects.link(parent)
    parent.location=blender((x,0,z))
    return parent

# Shared vertices within each primitive, loop UVs for seams and brushed grain.
class Part:
    def __init__(self):
        self.verts=[]; self.faces=[]; self.uv=[]; self.index=[]; self.slots=[]; self.colors=[]
    def add(self,vs,fs,m,col,uv=None,grain=None,smooth=()):
        base=len(self.verts)
        self.verts.extend(map(blender,vs))
        if m not in self.slots: self.slots.append(m)
        for i,face in enumerate(fs):
            self.faces.append(tuple(k+base for k in face))
            self.index.append((self.slots.index(m),i in smooth))
            self.colors.extend([linear(col)]*len(face))
            if uv: self.uv.extend(uv);continue
            a,b,c=(vs[k] for k in face[:3])
            norm=(b-a).cross(c-a).normalized()
            direction=grain if grain is not None and abs(norm.dot(grain))<.01 else (X if abs(norm.x)<.95 else Z)
            v=norm.cross(direction).normalized()
            if v.y<-.01: v=-v
            u=v.cross(norm)
            self.uv.extend((vs[k].dot(u)/periods[m],vs[k].dot(v)/periods[m]) for k in face)
part=Part()
def finish(name,offset=(0,0,0),yaw=0):
    global part
    mesh=bpy.data.meshes.new(name)
    mesh.from_pydata(part.verts,[],part.faces)
    for m in part.slots: mesh.materials.append(materials[m])
    for face,(i,smooth) in zip(mesh.polygons,part.index):
        face.material_index=i;face.use_smooth=smooth
    tex=mesh.uv_layers.new(name='Surface')
    tex.data.foreach_set('uv',[x for p in part.uv for x in p])
    if paint in part.slots or metal in part.slots:
        layer=mesh.color_attributes.new(name='Pigment',type='BYTE_COLOR',domain='CORNER')
        layer.data.foreach_set('color',[x for p in part.colors for x in p])
        mesh.color_attributes.active_color=layer
    mesh.update()
    o=bpy.data.objects.new(name,mesh)
    scene.collection.objects.link(o)
    o.parent=parent
    o.location=blender(offset)
    o.rotation_euler.z=yaw
    part=Part()
    return o
def instance(o,offset,yaw=0):
    cp=o.copy()
    scene.collection.objects.link(cp)
    cp.parent=parent;cp.location=blender(offset);cp.rotation_euler.z=yaw
    return cp
def box(x,y,z,w,h,d,m=paint,c=white,axes=(X,Y,Z),bevel=0):
    a,b,e=axes
    center=V((x,y,z))
    p=w/2; q=d/2; t=h/2
    pts=[(-p,-q),(p,-q),(p,q),(-p,q)]
    if bevel:
        r=min(bevel,p*.98,q*.98)
        pts=[(x+cos((i+j/3)*pi/2)*r,z+sin((2*i+j/3)*pi/2)*r)
             for i,(x,z) in enumerate([(p-r,q-r),(-p+r,q-r),(-p+r,-q+r),(p-r,-q+r)]) for j in range(4)]
    n=len(pts)
    vs=[center+i*a+j*b+k*e for j in (-t,t) for i,k in pts]
    fs=[list(range(n)),list(reversed(range(n,2*n)))]
    for i in range(n):
        j=(i+1)%n
        fs.append((i,i+n,j+n,j))
    grain=max(zip((w,h,d),(a,b,e)),key=lambda t:t[0])[1] if m in [wood,metal] else None
    part.add(vs,fs,m,c,grain=grain)
def frame(vector):
    up=Y if abs(vector.y)<.99 else Z
    e=vector.cross(up).normalized()
    return vector,e.cross(vector),e
def beam(a,b,w,h,m=wood,c=white):
    v=V(b)-V(a)
    box(*((V(a)+V(b))*.5),v.length,h,w,m,c,frame(v.normalized()))
def pipe(a,b,r,m=metal,c=silver,n=16):
    v=V(b)-V(a)
    axis,p,q=frame(v.normalized())
    vs=[V(pt)+r*(cos(i*2*pi/n)*p+sin(i*2*pi/n)*q) for pt in (a,b) for i in range(n)]
    fs=[list(reversed(range(n))),list(range(n,2*n))]
    for i in range(n):
        j=(i+1)%n
        fs.append((i,j,n+j,n+i))
    part.add(vs,fs,m,c,grain=axis,smooth=range(2,n+2))
def curve(a,b,c,d,r,m=paint,col='14171a',steps=16):
    prev=V(a)
    for j in range(steps):
        t=(j+1)/steps
        pt=(1-t)**3*V(a)+3*t*(1-t)**2*V(b)+3*t*t*(1-t)*V(c)+t**3*V(d)
        pipe(prev,pt,r,m,col,10)
        prev=pt
def sign(x,y,z,w,h,rect,normal=Z):
    u,v,a,b=rect
    uv=[((u+4+(a-8)*i)/2048,1-(v+4+(b-8)*j)/1024) for i,j in [(0,1),(1,1),(1,0),(0,0)]]
    right=Y.cross(normal)
    part.add([V((x,y,z))+w*i*right/2+h*j*Y/2 for i,j in [(-1,-1),(1,-1),(1,1),(-1,1)]],[(0,1,2,3)],lit,white,uv)
shell=(0,0,512,512)
def number(i): return (1024+i%4*256,512+i//4*256,256,256)
def logo(x,y,z,w,normal=Z):
    box(x,y,z,w,w,.17,paint,white,(Y.cross(normal),Y,normal),.036)
    sign(*(V((x,y,z))+normal*.089),w*.97,w*.97,shell,normal)

# Two independent payment terminals, hoses and nozzle cradles on a common pedestal.
def dispenser():
    box(0,.63,0,1.08,1.04,.59,paint,white,bevel=.07)
    box(0,.2,0,1.09,.12,.6,metal,'515457',bevel=.08)
    box(0,1.34,0,1.06,.65,.56,paint,'d9d8cd',bevel=.043)
    box(0,2.52,0,1.47,.37,.77,paint,white,bevel=.15)
    for k in (-1,1):
        for i in range(10):
            box(k*.537,1.602-i*.036,0,.012,.014,.283,metal,'4e514f')
        for i in [-1,1]:
            pipe((k*.546,.78,i*.191),(k*.565,.78,i*.191),.021,metal,silver,8)
        box(k*.542,.398,0,.008,.21,.259,metal,'646265')
        box(k*.548,.411,0,.008,.042,.199,paint,black)
    for k in (-1,1):
        box(.483*k,1.88,0,.108,1.06,.48,paint,white,bevel=.041)
        sign(0,2.52,k*.389,1.16,.283,(512,0,1024,224),Z*k)
        sign(.738*k,2.52,0,.332,.332,shell,X*k)
        box(-.09*k,.585,k*.299,.7,.636,.012,paint,brass)
        box(.319*k,.585,k*.3,.119,.636,.014,paint,'d40e1c')
        box(0,1.28,k*.295,.81,.706,.082,paint,black)
        sign(0,1.512,k*.34,.696,.169,(512,224,1024,288),Z*k)
        sign(-.141*k,1.184,k*.34,.406,.406,(1536,0,512,512),Z*k)
        box(.245*k,1.17,.348*k,.246,.414,.034,metal,'777778')
        box(.245*k,1.306,.37*k,.192,.032,.024,paint,'111418')
        for i in range(3):
            for j in range(4):
                box((.182+i*.063)*k,1.223-j*.058,k*.373,.048,.042,.022,paint,'5a5955' if j<3 else ['bb1d1b',brass,'369669'][i])
        for i in range(3):
            box((-.278+i*.133)*k,.917,.355*k,.11,.06,.034,paint,brass)
        box(.568*k,1.13,.14*k,.138,.389,.166,paint,'181d22')
        pipe((.654*k,2.345,.158*k),(.654*k,2.232,.158*k),.041)
        curve((.654*k,2.24,.158*k),(.69*k,1.59,.18*k),(1.205*k,.167,.26*k),(.855*k,.168,.261*k),.023)
        curve((.855*k,.168,.261*k),(.591*k,.17,.26*k),(.811*k,.713,.26*k),(.719*k,.99,.23*k),.023)
        pipe((.72*k,.96,.23*k),(.639*k,1.268,.216*k),.047,paint,'116753' if k==1 else black)
        pipe((.639*k,1.268,.216*k),(.506*k,1.394,.129*k),.026)
        pipe((.728*k,1,.23*k),(.626*k,1.081,.213*k),.023)
        pipe((.626*k,1.081,.213*k),(.639*k,1.268,.216*k),.02)
    box(0,2.327,0,.79,.023,.34,lamp)
    return finish('V-Power • dual dispenser',(12,0,0),-pi/2)

def island(variant):
    box(0,.086,-.55,1.35,.17,3.98,concrete,bevel=.46)
    for k in (-1,1):
        for j in (-1,1):
            z=-.55+1.66*j
            if variant==2:
                pipe((.346*k,.14,z),(.346*k,.59,z),.045)
                curve((.346*k,.59,z),(.346*k,.842,z),(.19*k,.88,z),(0,.88,z),.045,metal,silver,8)
            else:
                col=brass if variant else '93918a'
                pipe((.429*k,.15,z),(.429*k,1.05,z),.078,metal,col)
                pipe((.429*k,.15,z),(.429*k,.26,z),.116,metal,'616363')
                pipe((.429*k,.9,z),(.429*k,.986,z),.08,paint,white)
    box(0,.65,-1.92,.574,.973,.489,metal,'5f6060',bevel=.053)
    box(0,1.121,-1.92,.607,.123,.511,metal,'373a3a',bevel=.05)
    for k in [-1,1]:
        box(.289*k,.957,-1.92,.016,.138,.294,paint,'1a1b1b')
    pipe((.399,.557,-1.051),(.399,1.108,-1.051),.095,paint,'b61712')
    pipe((.399,1.108,-1.051),(.399,1.189,-1.051),.032)
    box(.399,1.19,-1.051,.15,.035,.057,metal,black)

def column(variant,i,x,z):
    z-=1.12
    if variant==0:
        box(x,2.77,z,.702,4.91,.735,ashlar)
        box(x,.657,z,.862,1.088,.86,stone)
        box(x,1.208,z,.89,.127,.893,ashlar)
    elif variant==1:
        box(x,2.55,z,.313,4.982,.313,metal,'434243')
        box(x,.61,z,.58,1.03,.59,metal,silver,bevel=.056)
    else:
        pipe((x,.128,z),(x,4.738,z),.302,wood,n=32)
        pipe((x,.12,z),(x,.286,z),.326,metal,black,24)
    for k in [-1,1]:
        box(x+k*.464,3.375,z,.359,.363,.072,paint,brass)
        sign(x+k*.464,3.375,z+.039,.343,.343,number(i))
        sign(x+k*.464,3.375,z-.039,.343,.343,number(i),-Z)

def canopy(x,z,w,d,modern=False):
    # Recessed luminaire grid, white returns, amber light trough and lower red diffuser.
    box(x,5.48,z,w,.765,d,paint,'eeece2',bevel=.099)
    box(x,5.103,z,w-.184,.138,d-.185,ceiling)
    for k in (-1,1):
        for y,h,projection,m in [(5.463,.388,.05,amber),(5.209,.127,.076,ruby)]:
            box(x,y,z+k*(d/2+projection*.45),w-.22,h,projection,m)
            box(x+k*(w/2+projection*.45),y,z,projection,h,d-.22,m)
        for t in range(1,8):
            box(x+k*(w/2+.055),5.46,z-d/2+t*d/8,.013,.375,.013,metal,'ab7732')
        logo(x+w*.234*k,5.56,z+k*(d/2+.129),1.079,Z*k)
        logo(x+k*(w/2+.129),5.56,z-d*.276*k,1.137,X*k)
        box(x+k*(w/2-.133),5.039,z,.082,.135,d-.19,metal,silver)
    rows=4 if modern else 3
    for i in range(rows):
        xx=x+(i/(rows-1)-.5)*(w-2.69)
        for j in range(5):
            zz=z+(j-2)*(d-2.77)/4
            box(xx,5.019,zz,.447,.066,.447,metal,'57544b')
            box(xx,4.979,zz,.346,.017,.346,lamp)
    if modern:
        for xx in [12,20]:
            for y in [4.67,4.98]:box(xx,y,z,.433,.048,d-.21,metal,'5d5956')
            box(xx,4.836,z,.144,.3,d-.22,metal,'454347')
        for zz in [-8.32,-1.12,6.08]:
            box(x,4.804,zz,w-.236,.351,.262,metal,'55514a')
            box(x,4.64,zz,w-.236,.074,.396,metal,'868379')
    finish('Fascia • soffit • recessed lights')

def gable(x,z,base,half,rise,depth,roof=red):
    for k in [-1,1]:
        a=V((x,base+rise,z)); b=V((x+k*half,base,z))
        beam(a,b,depth,.16,roof)
        for j in [-1,1]:
            shift=V((0,-.116,depth*.5*j))
            beam(a+shift,b+shift,.158,.247,wood)
        box(b.x,base-.107,z,.161,.216,depth+.135,wood)
    pipe((x,base+rise+.053,z-depth*.504),(x,base+rise+.053,z+depth*.504),.094,paint,'982b22')

def pavilion():
    x=16;z=-1.12
    gable(x,z,4.655,6.486,3.162,21.2)
    for j in range(-9,10):
        zz=z+j*1.14
        for k in [-1,1]:
            beam((x,7.633,zz),(x+k*6.41,4.51,zz),.14,.28,wood)
    for k in [-1,1]:
        box(x+k*4,4.857,z,.408,.507,20.72,wood)
        for t in [1.73,3.68]:
            y=7.65-.489*t
            box(x+k*t,y-.187,z,.122,.234,21,wood)
            for i in range(-2,3):
                zz=z+i*4.52+.49
                pipe((x+k*t,y-.51,zz),(x+k*t,y-.283,zz),.184,metal,black)
                pipe((x+k*t,y-.515,zz),(x+k*t,y-.532,zz),.149,lamp)
    for t in [-7.2,0,7.2]:
        zz=z+t
        box(x,4.519,zz,8.723,.491,.38,wood)
        box(x,5.992,zz,.223,2.844,.218,wood)
        for k in [-1,1]:
            beam((x,7.29,zz),(x+k*5.237,4.756,zz),.316,.371,wood)
            box(x+4*k,4.608,zz,.472,.727,.451,metal,'593c28')
            for j in [-1,1]:
                for h in [4.4,4.71]:
                    pipe((x+4*k+.139*j,h,zz+.225),(x+4*k+.139*j,h,zz+.269),.034,metal,silver,8)
    for k in [-1,1]:
        zz=z+10.171*k
        for dx in [-.421,.421]:pipe((x+dx,6.534,zz),(x+dx,7.495,zz),.024)
        logo(x,6.074,zz,1.149,Z*k)
    finish('Glulam trusses • ridge • hangers')

def shell_station(i,name):
    global pump
    group(name,0,i*55)
    pumps=[]
    for row in range(2):
        xx=12+row*(11 if i==0 else 8)
        center=-7.2*row if i==0 else 0
        if not i: canopy(xx,center-.54,9.512,22.64)
        island(i)
        base=finish('Bollards • kerb • safety equipment',(xx,0,center))
        for j in [0,-1,1]:
            zz=center+j*7.2
            pumps.append([xx,round(zz,2)])
            if not i and not j and not row: pump=dispenser()
            else: instance(pump,(xx,0,zz),-pi/2)
            if j:instance(base,(xx,0,zz))
            column(i,len(pumps)-1,xx,zz)
        finish('Pier assemblies • bay numbers')
    box(24,-.116,0,38,.246,48,concrete)
    finish('Apron')
    if i==1: canopy(16,-.54,16.3,22.51,True)
    if i==2: pavilion()
    # Freestanding road price sign.
    box(12,2.42,24,.45,4.88,.37,metal,'5b5e5e')
    box(12,.375,24,.851,.75,.784,concrete,bevel=.095)
    for k in [-1,1]:
        logo(12,5,24+.224*k,2.067,Z*k)
        sign(12,3.549,24+.24*k,2.011,.486,(512,0,1024,224),Z*k)
    box(12,3.55,24,2.062,.528,.457)
    finish('Road sign')
    store(i)
    return dict(name=name,pumps=pumps)

def panes(x,y,w,h,z,door=False):
    part.add([V((x+a*w/2,y+b*h/2,z)) for a,b in [(-1,-1),(1,-1),(1,1),(-1,1)]],[(0,1,2,3)],glass,white)
    for k in [-1,1]:
        box(x+k*w*.5,y,z+.024,.092,h+.102,.115,metal,black)
        box(x,y+h*k*.5,z+.02,w,.086,.129,metal,black)
    count=max(1,round(w/1.26))
    for j in range(1,count): box(x-w/2+w*j/count,y,z+.025,.053,h,.086,metal,'3b3832')
    if h>1.91:box(x,y+h*.244,z+.023,w,.058,.081,metal,'332e2b')
    if door:
        for k in [-1,1]:
            pipe((x+.136*k,1.1,z+.147),(x+.136*k,1.68,z+.147),.026)
            for u in [1.1,1.68]:pipe((x+.136*k,u,z+.147),(x+.136*k,u,z),.021)
def light(x,y,z):
    box(x,y,z,.186,.381,.235,metal,black)
    for k in [-1,1]:box(x,y+k*.195,z,.168,.044,.238,lamp)
def interior(width,h,z,store=True):
    box(0,.17,z-4.11,width,.24,8.64,concrete)
    box(0,h-.19,z-4.31,width,.13,8.56,paint,'d6c5a7')
    box(0,h/2,z-8.5,width,h,.21,siding)
    if store:
        box(0,h/2,z-8.365,width-.32,h-.325,.033,milk)
        for x in [-width*.39,-width*.145,width*.14,width*.411]:
            box(x,1.323,z-5.658,2.053,2.266,.936,stock,'684f37')
            for j in range(4):
                box(x,.67+j*.47,z-5.158,1.854,.392,.091,stock,'9c7d52')
                for k in range(7):
                    box(x+(k-3)*.258,.68+j*.47,z-5.081,.178,.317,.123,stock,
                        ['efa315','670a05','b8d6a5','eeeccc'][(j+k)%4])
            box(x,2.514,z-5.105,1.869,.082,.132,lamp)
        for j in range(-5,6):
            box(j*width/11,h/2,z-8.31,.121,h-.2,.079,metal,'694c30')
            box(j*width/11,h-.427,z-1.6,1.048,.116,.183,lamp)
            if h>6:
                box(j*width/11,4.031,z-1.596,1.48,.117,.204,lamp)
    for k in [-1,1]:
        box(k*(width/2-.132),h/2,z-4.216,.255,h,8.5,ashlar if store else siding)
    for i in range(-2,3):
        box(i*width*.17,h-.339,z-3.05,1.814,.071,.32,lamp)
    if store:
        for i in [-1,0,1]:
            x=i*width*.278
            box(x,1.238,z-3.58,3.44,2,.361,stock,'584533')
            for j in range(4):
                box(x,.558+j*.438,z-3.267,3.46,.065,.51,metal,silver)
                for k in range(11):
                    col=['c5d6cd','a76c47','91342d','314e59','ddaa3c'][((k+4)*(j+i*5+4))%5]
                    box(x+(k-5)*.298,.757+j*.438,z-3.222,.262,.315,.24,stock,col)
        box(width*.27,.739,z-1.6,4.384,1.02,.889,wood)
        box(width*.27,1.261,z-1.6,4.494,.09,.976,metal,black)
def store(i):
    # Front plane x=31 at all three stops. The store faces the main road.
    h=[4.81,6.65,4.14][i]
    place=(31,0,-1)
    interior(24,4.14 if i==1 else h,0)
    finish('Market • shelving and checkout',place,-pi/2)
    for j in range(-2,3):
        x=j*4.8
        side=i==1 and abs(j)==2
        top=4.14 if side else h
        width=2.67 if i==0 else 3.78
        sill=.31 if j==0 else (.86 if side else .693)
        wall=[ashlar,zinc,siding][i]
        box(x,sill/2,0,width,sill,.2,stone)
        for k in (-1,1):
            ww=(4.8-width)/2
            box(x+k*(2.4-ww*.5),top/2,0,ww,top,.258,wall)
            box(x+k*(2.4-ww*.5),.439,.067,ww,.899,.273,stone)
        panes(x,(2.928+sill)/2,width,2.928-sill,.01,j==0)
        if i==1 and not side:
            box(x,3.503,0,width,1.166,.238,siding)
            box(x,6.254,0,width,.771,.238,siding)
        else:
            box(x,(top+2.942)/2,0,width,top-2.942,.238,wall)
        light(x+2.21,2.923,.236)
        if i==0:
            box(x,4.142,0,4.8,1.916,.437,paint,'d3ae86')
            for k in [-1,1]:
                beam((x+k*width*.53,3.407,.156),(x+k*width*.53,2.611,1.052),.077,.072,metal,black)
            beam((x,3.401,.136),(x,2.615,1.099),width+.3,.104,zinc)
        elif i==1 and not side:
            panes(x,4.981,3.78,1.78,.139)
            beam((x+2.3,.22,1.012),(x+2.69,6.613,1.35),.143,.127,metal,black)
            box(x,6.569,.871,.161,.25,2.85,wood)
    if i==0:
        for x in [-2.27,2.27]:
            box(x,2.76,.39,.8,5.691,.793,ashlar)
        box(0,5.307,.188,4.367,1.45,.78,paint,'dbba96')
        sign(0,5.295,.585,3.48,.614,(0,856,1024,168))
        for w,y in [(24.59,4.99),(24.4,4.81),(24.32,4.67)]:
            box(0,y,-4.195,w,.145,9.3,concrete)
    if i==1:
        # Lower wings have their own roof, central hall projects beyond them.
        for k in [-1,1]:
            box(k*9.74,4.159,-4.042,5.069,.214,9.284,zinc)
            box(k*7.26,5.32,-4.033,.239,2.819,8.472,zinc)
        box(0,5.149,-8.461,14.686,2.594,.238,zinc)
        box(0,5.249,-8.186,14.236,2.172,.153,milk)
        for k in range(-3,4):
            box(2*k,4.62,-2.62,.12,1.158,.096,metal,black)
            box(2*k,4.829,-2.556,.481,.21,.448,lamp)
            box(2*k,5.289,-3.269,.104,2.584,.116,wood)
        for x in [-6.9,-4.8,-2.36,0,2.39,4.84,6.84]:
            beam((x,6.27,-8.65),(x,6.982,2.338),.182,.232,wood)
        beam((0,6.482,-8.881),(0,7.194,2.367),15.55,.201,zinc)
        box(0,6.706,1.247,15.28,.13,2.24,wood)
    if i==2:
        box(0,3.92,.201,24.34,.739,.582,siding)
        box(0,4.372,-4.16,24.549,.188,9.741,red)
        # Ridgeline runs parallel to the storefront.
        for k in [-1,1]:
            beam((0,6.36,-4.15),(0,4.212,-4.15+k*5.38),15.732,.16,red)
        sign(0,4.803,1.338,9.28,1.28,(0,512,1024,164))
        box(0,4.81,1.205,9.42,1.384,.223,metal,black)
    box(0,.122,.96,24.663,.293,2.118,concrete)
    finish('Market • facade and lights',place,-pi/2)

def lodge(width,main,roof):
    h=3.46
    interior(width,h,4.2,False)
    finish('Rooms')
    n=round(width/3.5)
    bay=width/n
    for i in range(n):
        x=(i-(n-1)*.5)*bay
        door=i==n//2
        sill=.294 if door else .883
        w=1.54 if door else bay-1.11
        width1=(bay-w)*.5
        for k in [-1,1]:
            box(x+k*(bay-width1)/2,h/2,4.2,width1,h,.219,siding)
        box(x,sill/2,4.2,w,sill,.213,siding)
        box(x,2.984,4.2,w,.955,.213,siding)
        panes(x,(2.512+sill)*.5,w,2.512-sill,4.286,door)
        box(x,sill,4.34,w+.129,.091,.198,wood)
        light(x+bay*.422,2.38,4.414)
        # Drapery and dark reveals behind each window.
        if not door:
            box(x,1.594,3.741,w+.269,2.152,.105,stock,'43392e')
            for k in [-1,1]:box(x+k*w*.368,1.654,4.021,w*.246,1.79,.084,paint,'cab899')
        if not door and (main or i%2==0):
            for k in [-1,1]:
                beam((x-bay*.465,.421,5.938),(x+bay*.465,1.269 if k==1 else .421,5.938),.071,.079,wood)
            beam((x-bay*.465,1.269,5.938),(x+bay*.465,.421,5.938),.071,.079,wood)
            box(x,1.29,5.938,bay,.104,.115,wood)
        box(x-bay*.5,1.712,5.939,.186,3.429,.204,wood)
    box(width/2,1.712,5.939,.186,3.429,.204,wood)
    box(0,.171,5.264,width+.532,.323,2.02,concrete)
    box(0,.063,6.467,3,.214,.542,stone)
    box(0,3.142,5.839,width+.61,.261,.222,wood)
    for k in [-1,1]:
        beam((0,5.732,.737),(0,3.205,.737+5.967*k),width+1.317,.201,roof)
        for s in [-1,1]:
            beam((s*(width/2+.577),5.606,.737),(s*(width/2+.577),3.051,.737+5.967*k),.169,.243,wood)
        x=k*width*.5
        a,b,c=V((x,3.386,-4.24)),V((x,3.386,5.985)),V((x,5.703,.737))
        part.add([a,b,c],[(0,1,2) if k<0 else (0,2,1)],siding,white)
        for z in [-2.361,1.432]:
            box(x,1.724,z,.199,1.52,1.991,metal,black)
            box(x+.112*k,1.727,z,.044,1.341,1.814,paint,'455869')
            box(x+.135*k,1.724,z,.082,1.389,.056,metal,black)
    box(0,3.433,-.05,width,.191,8.62,siding)
    pipe((0,5.78,-.654),(0,6.416,-.654),.173)
    box(0,6.454,-.654,.481,.106,.481,metal,black)
    finish('Clapboard • glazed porch')
    dx=(n//2-(n-1)*.5)*bay
    gable(dx,5.679,3.215,2.269,1.143,3.17,roof)
    for k in [-1,1]:box(dx+1.625*k,1.867,6.744,.207,3.652,.192,wood)
    if main:
        box(dx,3.519,7.025,2.139,.505,.127,metal,black)
        sign(dx,3.518,7.094,1.979,.381,(0,676,1024,180))
        x=-width*.5+3.578
        gable(x,1.44,3.552,4.118,3.631,11.741,roof)
        part.add([V((x-3.78,3.405,6.984)),V((x+3.78,3.405,6.984)),V((x,7.027,6.984))],[(0,1,2)],siding,white)
        box(x,5.19,7.012,1.491,1.813,.115,metal,black)
        box(x,5.19,7.082,1.324,1.65,.042,paint,'53717a')
        panes(x,5.192,1.341,1.676,7.112)
        box(x,5.19,7.119,.061,1.693,.068,metal,black)
        box(x,.582,5.744,7.302,1.105,2.583,siding)
        box(x,3.267,5.744,7.302,.481,2.583,siding)
        panes(x,2.083,7.239,1.936,7.016)
        for k in [-1,1]:
            box(x+k*3.59,2.129,5.742,.158,2.222,2.602,siding)
            box(x+k*3.572,3.769,1.461,.148,.774,10.981,siding)
    finish('Entry • dormers')
    box(dx,.012,10.192,2.59,.143,7.238,concrete)
    for k in range(1,7):
        box(dx,.087,6.498+1.179*k,2.594,.008,.022,paint,'827969')
    for k in [-1,1]:
        box(dx+1.344*k,.054,10.238,.151,.142,7.271,stone)
    # Trimmed arborvitae. Overlapping foliage whorls have irregular outlines
    # and independent normals rather than facing the camera.
    from random import Random
    rand=Random(32)
    for j in range(round(width/2.75)):
        x=(j-(round(width/2.75)-1)*.5)*2.65
        if abs(x-dx)<2.06: continue
        z=7.934+rand.random()*.327
        height=1.446+rand.random()*.636
        pipe((x,0,z),(x,.824,z),.086,wood)
        for k in range(11):
            count=16-k
            radius=(1-(k/11)**1.39)*.58
            for b in range(count):
                a=(b+rand.random()*.93)*2*pi/count
                right=V((cos(a),0,sin(a)))
                across=right.cross(Y)
                r=radius*(.76+.31*rand.random())
                base=V((x,.074+height*k/11,z))
                center=base+right*r
                outer=center+right*.149+Y*(.381+rand.random()*.237)
                delta=across*(.205+.074*rand.random())
                uv=[(.005,.996),(.005,.723),(.994,.723),(.994,.996)]
                part.add([center-delta,center+delta,outer+delta,outer-delta],[(0,1,2,3)],leaves,white,uv)
                part.add([base,center+delta,outer,center-delta],[(0,1,2),(0,2,3)],paint,rand.choice(['345827','284521','2e4a23']))
    finish('Entry path • shrubs')

def plaza(w,bays):
    interior(w,5.88,4.22)
    finish('Retail units')
    for i in range(bays):
        x=(i-(bays-1)/2)*w/bays
        b=w/bays
        for k in [-1,1]:
            xx=x+k*(b/2-.631)
            box(xx,1.178,4.21,1.268,2.343,.388,stone)
            height=6.401+xx*.096
            box(xx,(2.347+height)/2,4.216,1.268,height-2.347,.353,siding)
        panes(x,1.751,b-2.539,2.935,4.311,True)
        a=x-b/2+1.26; c=x+b/2-1.26
        part.add([V((a,3.21,4.396)),V((c,3.21,4.396)),V((c,6.473+c*.096,4.396)),V((a,6.473+a*.096,4.396))],
                 [(0,1,2,3)],metal,'413931')
        box(x,3.949,4.404,b-2.51,.037,.053,metal,black)
    for i in range(bays+1):
        x=(i-bays*.5)*w/bays
        h=6.574+x*.096
        box(x,.912,6.822,.834,1.812,.852,stone)
        box(x,1.848,6.822,.927,.129,.938,concrete)
        pipe((x,1.85,6.822),(x,h-.265,6.822),.115,metal,'444447')
        for j in [-1,1]:
            for dy in [-.566,-.429,-.292]:
                pipe((x+.139*j,h+dy,7.456),(x+.139*j,h+dy,7.534),.036,metal,'423127',8)
        box(x,h-.406,1.63,.197,.326,11.546,wood)
    for y,z,depth,thick,m in [(6.133,7.181,.588,.505,wood),(6.458,1.594,12.113,.212,wood),(6.631,1.594,12.382,.29,zinc)]:
        wide=w/2+1.519
        beam((-wide,y-wide*.096,z),(wide,y+wide*.096,z),depth,thick,m)
    box(0,.117,5.602,w+2.303,.288,3.917,concrete)
    for j in range(-bays,bays+1):
        x=j*3.27
        box(x,.063,10.28,1.836,.202,.228,concrete,bevel=.072)
        box(x+1.635,.021,11.258,.11,.015,5.374,paint,white)
    box(0,-.056,11.07,w+3,.129,7.912,asphalt)
    finish('Inclined roof • colonnade • parking')

sites=[shell_station(i,name) for i,name in enumerate(['Mesa','Cascade','Camas'])]
group('Lodge',65);lodge(24.5,True,red)
group('Cottage',65,31);lodge(10.5,False,zinc)
group('Pines',65,58);lodge(14,False,red)
group('Suites',65,91);plaza(24,3)
group('Studio',65,128);plaza(14,2)
(here.parent/'src'/'forecourts.ts').write_text('// Generated from model placements by models/roadside.py\nexport const forecourts = '+json.dumps(sites)+' as const\n')
bpy.ops.file.pack_all()
bpy.ops.wm.save_as_mainfile(filepath=str(here/'Roadside.blend'),compress=True)
bpy.ops.export_scene.gltf(filepath=str(here/'Roadside.glb'),export_format='GLB',export_image_format='AUTO',
    export_vertex_color='MATERIAL',export_all_vertex_colors=False,export_texcoords=True,export_normals=True)
print('COMPLETE',len(scene.objects),'objects')
