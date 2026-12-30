"""Model and bake the roadside service kit in a fresh Blender scene.

Run from the repository root with blender -b --factory-startup -P models/forecourt.py.
Metres, Y up, Z towards the approaching car. Each material batch has its own
origin so repeating the pump or changing station paint needs no extra geometry.
"""
from pathlib import Path
from math import sin, cos, pi, tau, sqrt
from struct import pack
import bpy
import bmesh
from mathutils import Vector
from mathutils.bvhtree import BVHTree

root = Path.cwd()
assert (root / 'src/art').is_dir()
assert bpy.app.background and not bpy.data.filepath
scene = bpy.context.scene
for ob in list(scene.objects):
    bpy.data.objects.remove(ob, do_unlink=True)

coal, rubber, steel, alloy = 0x303638, 0x171c1d, 0x798486, 0xc3c6c2
ivory, white, amber, red, glow = 0xf3ebd5, 0xffffff, 0xffaa22, 0xc63822, 0xfff0cc
parts = {}


def use(name):
    global vertices, faces, colors
    vertices, faces, colors = parts.setdefault(name, ([], [], []))


def sweep(rows, tint):
    start = len(vertices)
    n = len(rows[0])
    for i, row in enumerate(rows):
        vertices.extend(row)
        colors.extend([tint[i] if isinstance(tint, list) else tint] * n)
        if i:
            a = start + (i - 1) * n
            for j in range(n):
                b = a + (j + 1) % n
                faces.append((a + j, b, b + n, a + j + n))
    faces.append(tuple(reversed(range(start, start + n))))
    faces.append(tuple(range(len(vertices) - n, len(vertices))))


def rounded(x, z, width, length, radius, steps):
    for k in range(4):
        cx = x + (1 if k in (0, 3) else -1) * (width / 2 - radius)
        cz = z + (1 if k < 2 else -1) * (length / 2 - radius)
        for i in range(steps + 1):
            t = pi / 2 * (k + i / steps)
            yield cx + radius * cos(t), cz + radius * sin(t)


def body(x, z, rings, tint, steps=4):
    sweep([[(a, y, b) for a, b in rounded(x, z, w, l, r, steps)]
           for y, w, l, r in rings], tint)


def form(x, y, z, w, h, l, r, tint, steps=3):
    edge = min(r * .46, h * .22)
    body(x, z, [(y + dy, w - 2 * t, l - 2 * t, r - t) for dy, t in
                [(-h/2, edge), (-h/2 + edge, 0), (h/2 - edge, 0), (h/2, edge)]], tint, steps)


def lathe(x, z, profile, tint, n=16):
    sweep([[(x + r * cos(i*tau/n), y, z + r * sin(i*tau/n)) for i in range(n)]
           for y, r in profile], tint)


def tube(points, radius, tint, n=8):
    pts = list(map(Vector, points))
    rows = []
    normal = None
    for i, p in enumerate(pts):
        d = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        a = d.orthogonal().normalized() if normal is None else normal
        b = d.cross(a).normalized()
        normal = b.cross(d)
        rows.append([tuple(p + radius * (normal*cos(tau*j/n) + b*sin(tau*j/n))) for j in range(n)])
    sweep(rows, tint)


def bezier(a, b, c, d, n=10):
    return [tuple((1-t)**3*w + 3*t*(1-t)**2*x + 3*(1-t)*t*t*y + t**3*z
                  for w, x, y, z in zip(a, b, c, d)) for t in (i/n for i in range(n+1))]


# Capsule-shaped concrete island, rebated kick plate, cast housings.
use('pump')
body(0, 0, [(-.09, 1.66, 3.42, .78), (.15, 1.66, 3.42, .78),
            (.199, 1.6, 3.36, .75), (.214, 1.55, 3.31, .73)],
     [0x434744, 0x828580, 0xc1bdb0, 0xaaa79b], 8)
form(0, .145, 0, 1.67, .053, 3.43, .78, amber, 8)
form(0, .273, 0, .856, .15, 1.49, .136, rubber)
form(0, .355, 0, .819, .061, 1.457, .125, alloy)
body(0, 0, [(.364, .76, 1.41, .105), (.4, .77, 1.416, .11), (.88, .7, 1.35, .1),
            (.949, .705, 1.36, .1), (1.055, .915, 1.5, .15), (1.14, .937, 1.52, .15),
            (1.21, .94, 1.51, .15), (1.29, .884, 1.5, .147), (1.37, .82, 1.478, .142),
            (1.944, .82, 1.478, .142), (2.01, .77, 1.45, .122), (2.036, .7, 1.4, .1)],
     [coal, ivory, ivory, steel, coal, coal, coal, coal, steel, steel, ivory, ivory])
form(0, 2.043, 0, .89, .059, 1.6, .18, rubber)
form(0, 2.13, 0, .95, .158, 1.71, .215, ivory, 5)
form(0, 2.243, 0, .89, .083, 1.64, .183, steel, 5)
# Arched crown, supports for the spring retractors.
for t in [-1, 1]:
    tube([(0, 2.22, t*.686), (0, 2.55, t*.686), (0, 2.624, t*.666),
          (0, 2.69, t*.596), (0, 2.726, t*.48), (0, 2.726, 0)], .043, alloy, 12)
    form(0, 2.353, .57*t, .274, .239, .25, .079, coal)
form(0, 2.477, 0, .186, .413, 1.06, .089, coal)
use('pumpPaint')
form(0, .662, 0, .787, .55, 1.432, .12, white)
form(0, 2.182, 0, .964, .083, 1.735, .217, white, 5)
use('pumpLight')
form(0, 2.065, 0, .943, .033, 1.68, .196, glow)

for sign in [-1, 1]:
    use('pump')
    # Both sides of the island are usable.
    form(.416*sign, 1.627, 0, .09, .652, 1.156, .044, coal)
    form(.464*sign, 1.659, 0, .045, .545, 1.033, .02, rubber)
    form(.405*sign, .659, 0, .042, .344, .858, .018, ivory)
    for k in range(-1, 2):
        form(sign*.482, 1.148, k*.293, .066, .185, .273, .03, rubber, 2)
        form(sign*.52, 1.152, k*.293, .044, .124, .225, .021, [amber, 0xe66a2a, 0x408683][k+1], 2)
    for t in [-1, 1]:
        lathe(.473*t, 1.205*sign, [(.21, .121), (.238, .121), (.25, .082), (.78, .082),
               (.84, .082), (.847, .078), (.877, .06), (.89, .02)],
              [coal, coal, 0xd98914, amber, amber, amber, amber, 0xffce62])
        for h in [.66,.761]:
            lathe(.473*t, 1.205*sign, [(h, .084), (h+.046, .084)], ivory)
    # Flexible hoses, couplings, metal spouts, shaped boot and trigger loop.
    use('fittings')
    def point(a, b, c):
        return (a*sign, b, c*sign)
    def hose(path, r, color, n=8):
        tube([point(*p) for p in path], r, color, n)
    hose(bezier((.127, 2.39, .659), (.09, 2.2, 1.14), (-.18, 1.65, 1.03), (-.137, .927, 1.01)) +
         bezier((-.137, .927, 1.01), (-.11, .13, 1.02), (.458, .184, .965), (.431, .958, .839), 14)[1:] +
         [(.4, 1.18, .79)], .028, rubber, 10)
    hose([(.433, .961, .84), (.405, 1.142, .796)], .042, steel)
    hose([(.404, 1.113, .8), (.398, 1.18, .79)], .053, alloy)
    hose([(.258, 1.494, .817), (.174, 1.626, .793), (.159, 1.675, .756), (.159, 1.694, .667)], .028, alloy)
    hose([(.411, 1.151, .791), (.411, 1.315, .794), (.327, 1.491, .803)], .051, rubber, 10)
    hose([(.405, 1.181, .79), (.241, 1.197, .789), (.195, 1.255, .791), (.219, 1.458, .8)], .022, coal)
    hose([(.348, 1.312, .8), (.297, 1.425, .8)], .016, alloy)
    hose([(.38, 1.377, .8), (.318, 1.514, .801), (.233, 1.556, .803)], .085,
         0x15835b if sign < 0 else red, 12)
    hose([(.246, 1.546, .8), (.186, 1.613, .785)], .079, rubber, 12)
    for k in range(6):
        form(.389*sign, .85+k*.013, 0, .019, .008, .561, .003, coal, 1)
    for k in [-1, 1]:
        for h in [1.357, 1.893]:
            hose([(.449, h, .528*k), (.469, h, .528*k)], .012, alloy, 6)
    form(sign*.495, 1.68, -sign*.303, .036, .055, .24, .017, steel)
    form(sign*.515, 1.68, -sign*.303, .011, .018, .192, .005, rubber)
    for k in [-1, 1]:
        for h in [.426, .904]:
            hose([(.39, h, .53*k), (.403, h, .53*k)], .017, steel, 8)

# A rolled canopy with a deep, stepped soffit and two branched steel columns.
use('canopy')
body(0, 0, [(4.28, 8.67, 16.9, .92), (4.322, 8.94, 17.17, .99),
            (4.466, 9.73, 17.95, 1.28), (4.52, 9.86, 18.08, 1.33),
            (4.61, 9.86, 18.08, 1.33)], [steel, ivory, ivory, alloy, coal], 10)
form(0, 5.257, 0, 9.92, .137, 18.14, 1.34, alloy, 10)
form(0, 5.349, 0, 9.77, .098, 17.99, 1.28, coal, 10)
for k in [-1, 1]:
    z = k * 2.785
    lathe(0, z, [(-.08, .39), (.15, .39), (.211, .34), (.221, .242), (.46, .242),
                 (.482, .211), (2.907, .211), (3.04, .25), (3.16, .268), (4.34, .27)],
          [coal, steel, alloy, rubber, coal, steel, alloy, steel, steel, coal], 24)
    for t in [-1, 1]:
        tube(bezier((.09*t, 2.863, z), (.307*t, 3.675, z), (1.11*t, 4.18, z), (2.55*t, 4.21, z)),
             .105, steel, 12)
        tube([(.081*t, 3.277, z), (1.913*t, 4.22, z)], .047, alloy)
        tube([(0, 3.187, z), (0, 4.2, z+1.93*t)], .089, steel)
    form(0, 4.219, z, 7.72, .138, .36, .061, coal)
    for h in [.56, .721, 2.77]:
        lathe(0, z, [(h, .218), (h+.081, .218)], amber, 20)
for k in range(-1, 2):
    z = k * 5.57
    for t in [-1, 1]:
        tube([(0, 4.29, z+.255*t), (0, 3.772, z+.255*t)], .027, coal)
        form(2.34*t, 4.235, z, 1.167, .142, 1.849, .194, coal)
        form(2.34*t, 4.149, z, 1.058, .056, 1.731, .138, alloy)
    form(0, 3.498, z, .805, .723, .805, .095, coal)
    form(0, 3.837, z, .832, .054, .832, .098, amber)
use('fascia')
form(0, 4.907, 0, 9.9, .722, 18.12, 1.34, white, 10)
use('stripLight')
for y, height, color in [(4.559, .071, red), (4.636, .067, 0xff7623), (4.714, .072, amber),
                         (4.779, .038, glow), (5.194, .033, 0xffe6bc)]:
    form(0, y, 0, 9.933, height, 18.153, 1.355, color, 10)
for k in range(-1, 2):
    for t in [-1, 1]:
        for dx in [-.27, 0, .27]:
            form(2.34*t+dx, 4.114, k*5.57, .217, .033, 1.52, .083, glow, 2)
for t in [-1, 1]:
    tube([(t*3.93, 4.265, -7.33), (t*3.93, 4.265, 7.33)], .025, glow)
use('ceiling')
for i in range(-14, 15):
    tube([(-4.18, 4.28, i*.556), (4.18, 4.28, i*.556)], .013, 0x6e7877, 5)
for t in [-1, 1]:
    for k in range(-8, 9):
        tube([(t*4.953, 4.829, k*.934), (t*4.953, 5.164, k*.934)], .007, coal, 5)

# Ribbed litter bin with a domed hood, an inset opening and a tray for a squeegee.
use('bin')
lathe(0, 0, [(-.049, .258), (.084, .258), (.111, .239), (.75, .286), (.764, .294),
             (.804, .295), (.833, .273), (.84, .239), (.97, .239), (1, .279),
             (1.044, .274), (1.109, .226), (1.148, .14), (1.161, .041)],
      [rubber, coal, steel, steel, coal, coal, alloy, rubber, rubber, coal, coal, coal, steel, steel], 24)
for k in range(24):
    a = tau*k/24
    tube([(.239*cos(a), .118, .239*sin(a)), (.284*cos(a), .731, .284*sin(a))], .012, coal, 5)
for k in [-1, 1]:
    form(0, .92, k*.231, .149, .234, .069, .03, coal)
form(.275, .653, 0, .25, .311, .374, .058, coal)
tube([(.334,.763,0), (.44,1.119,0)], .017, red)
tube([(.44,1.119,-.123), (.44,1.119,.123)], .026, rubber)

# A gooseneck shade and wall plate for each service window.
use('sconce')
tube([(0, 0, 0), (-.063, 0, 0)], .109, coal, 16)
tube(bezier((-.059, 0, 0), (-.126, .342, 0), (-.55, .4, 0), (-.55, .092, 0)), .025, coal)
lathe(-.55, 0, [(-.078, .198), (-.052, .197), (.021, .097), (.045, .077), (.115, .063)],
      [ivory, coal, coal, steel, coal])
use('sconceLight')
lathe(-.55, 0, [(-.129, .039), (-.101, .081), (-.084, .17), (-.079, .17)], glow)

# Slatted barrel planters with individually bent, tapered foliage.
use('planter')
lathe(0, 0, [(-.084, .299), (.224, .373), (.568, .397), (.601, .382), (.608, .353)],
      [0x563a25, 0x875536, 0xa36944, 0xd19255, 0x281e14], 20)
for h, r in [(.107,.357), (.48,.398)]:
    lathe(0, 0, [(h,r), (h+.061,r+.004)], coal, 20)
for k in range(46):
    a = k * 2.39996
    length = .32 + .31 * sin(7*k)**2
    rings = []
    for t, w in [(0,.018), (.41,.067), (.72,.059), (1,.003)]:
        r = length * t * (.37 + .63 * (k%5)/4)
        y = .538 + length*t*(1.84 - t*(.44 + (k%5)*.291))
        rings.append([(r*cos(a) - dz*sin(a), y+dy, r*sin(a) + dz*cos(a))
                      for dz, dy in [(-w, 0), (0, .014), (w, 0), (0, -.01)]])
    sweep(rings, [0x202c16, 0x475825, [0x607a35, 0x829046, 0x477450][k%3], 0x94a758])


# The storefronts face -X. Rows of stock live behind the glass, in front of
# a back wall. Per-window offsets and shelf heights are set by the site.
use('shelf')
form(0, 0, 0, .426, .052, 1.86, .022, 0x6a4830, 2)
for k in range(12):
    z = (k-5.5)*.148
    h = .217 + .021*(k//3)
    color = [0x41645f, 0x95442a, 0x555036, 0x4c6372][k//3]
    lathe(-.073, z, [(.027, .049), (.051, .059), (h-.043, .059), (h, .03), (h+.04, .027)],
          [coal, color, color, color, 0xc2b090], 8)
    lathe(-.073, z, [(.083, .061), (.163, .061)], [0xe8c69b, ivory], 8)
    lathe(-.073, z, [(h+.026,.03), (h+.055,.03)], [red, amber, steel][k%3], 8)

use('espresso')
# Die-cast espresso machine, steam wand, reservoir, pressure gauge and grinder.
form(0, .061, 0, .541, .117, .893, .06, coal)
form(.173, .249, 0, .19, .394, .842, .079, alloy)
form(0, .388, 0, .531, .188, .871, .08, 0xa64634)
form(0, .489, 0, .567, .042, .912, .068, alloy)
for side in [-1, 1]:
    lathe(-.113, .206*side, [(.242,.054), (.274,.084), (.308,.084)], steel)
    tube([(-.113,.262,.206*side), (-.34,.262,.3*side)], .023, rubber)
    tube([(-.26,.396,.292*side), (-.282,.396,.292*side)], .04, ivory, 12)
    tube([(-.282,.383,.292*side), (-.283,.419,.303*side)], .004, rubber)
    lathe(-.128, .206*side, [(.117,.052), (.139,.059), (.198,.072), (.2,.065)], ivory)
    for k in range(2):
        lathe(.043, side*(.094+k*.18), [(.51,.069), (.585,.076), (.606,.061)], ivory)
tube([(-.114,.304,-.411), (-.192,.234,-.483), (-.2,.144,-.502)], .014, alloy)
lathe(.046, .638, [(0,.143), (.048,.147), (.077,.089), (.31,.089), (.349,.126),
                   (.421,.129), (.45,.069), (.51,.11), (.664,.136), (.69,.134)],
      [coal, coal, steel, steel, coal, rubber, steel, 0x543828, 0x6d4a39, rubber])
tube([(-.051,.367,.638), (-.146,.318,.638), (-.146,.264,.638)], .044, coal)

# Outdoor ice locker: rounded insulated doors, two latches, kick vents.
use('locker')
form(0, .829, 0, .856, 1.681, 1.823, .115, ivory, 5)
form(0, .138, 0, .871, .252, 1.84, .091, steel)
form(0, 1.674, 0, .928, .105, 1.951, .096, alloy)
for sign in [-1, 1]:
    z = .433 * sign
    form(-.429, .806, z, .093, .941, .8, .045, rubber)
    form(-.478, .806, z, .091, .895, .76, .044, 0xd5e1e4)
    for h in [.49, 1.123]:
        form(-.524, h, z + .348*sign, .043, .074, .161, .019, steel)
    tube([(-.52, .94, .144*sign), (-.59, .927, .144*sign), (-.59,.702,.144*sign),
          (-.52,.68,.144*sign)], .018, steel)
for k in range(-14, 15):
    tube([(-.436, .08, .054*k), (-.436, .216, .054*k)], .009, coal, 5)


# Parked trail wagon. The side panels follow the actual cut-outs of the
# wheel wells. Forward is -Z and the tyre contact patches lie in the XZ plane.
use('wagonPaint')
stations = [-2.397, -2.332, -2.14]
for centre in (-1.453, 1.419):
    for k in range(13):
        stations.append(centre - .405*cos(pi*k/12))
    if centre < 0:
        stations.extend([-.988, -.741, -.12, .269, .881, .965])
stations.extend([2.11, 2.295, 2.358])


def flank(z):
    clearance = min(abs(z+1.453), abs(z-1.419))
    base = .307 + sqrt(max(0, .405**2-clearance**2)) if clearance <= .40501 else .227
    width = .91 - .114 * max(0, abs(z)-1.96) - .036 * max(0, abs(z)-2.235)
    top = .957 + .039 * z/2.36 - .06 * max(0, abs(z)-1.89)
    half = [(.732, base), (width-.045, base), (width-.013, base+.042),
            (width+.016, .756), (width+.014, .797), (width, top-.056),
            (width-.037, top-.014), (width-.12, top)]
    return [(x,y,z) for x,y in half] + [(-x,y,z) for x,y in reversed(half)]


sweep([flank(z) for z in stations], white)
body(0, .497, [(1.438, 1.495, 3.092, .166), (1.509, 1.521, 3.021, .157),
               (1.54, 1.449, 2.914, .171), (1.558, 1.27, 2.692, .224)], white, 6)
for t in [-1, 1]:
    # Sloped A, B and D pillars.
    for lower, upper in [(-1.589, -1.02), (.038, .103), (1.17, 1.092), (2.19, 1.936)]:
        tube([(.847*t, .94, lower), (.714*t, 1.476, upper)], .051, white, 8)
    form(.986*t, 1.082, -1.18, .211, .108, .134, .048, white)

use('autoGlass')
body(0, .299, [(.911, 1.72, 3.89, .157), (.992, 1.703, 3.763, .146)], 0x233640)
sweep([[(x,y,z) for x,z in rounded(0, offset, w, length, r, 5)] for y,offset,w,length,r in
       [(.944,.30,1.72,3.8,.141), (1.009,.325,1.698,3.71,.14),
        (1.395,.475,1.494,3.155,.132), (1.479,.502,1.462,3.052,.132)]],
      [0x11232a, 0x223337, 0x334348, 0x1e292f])
for t in [-1,1]:
    form(t*.983, 1.08, -1.111, .182, .081, .012, .005, 0x96a6a6)
    form(0, .43, t*2.345, 1.829, .169, .157, .073, coal)
    form(0, .47, t*2.35, 1.834, .038, .174, .076, alloy)
    form(0, .653, t*2.36, .423, .186, .049, .021, ivory)
    form(0, .657, t*2.39, .313, .041, .016, .006, steel)
    tube([(.83*t, 1.029, -1.211), (.973*t, 1.077, -1.179)], .027, coal)
    tube([(.847*t,.979,-1.535),(.862*t,1.005,.117),(.849*t,1.029,2.053)], .021, alloy)
    tube([(.724*t,1.449,-.98),(.745*t,1.45,.16),(.729*t,1.449,1.98)], .016, alloy)
    tube([(.898*t,.307,-1.012),(.903*t,.31,.988)], .036, coal)
    for h in [.754,.811]:
        tube([(.879*t,h,-2.27),(.933*t,h,-1.909),(.933*t,h,1.898),(.884*t,h,2.237)], .014,
             alloy if h > .8 else coal)
    for z in [-1.005,.086,.989]:
        tube([(.903*t,.323,z),(.934*t,.749,z),(.917*t,.902,z)], .006, rubber, 5)
    for z in [-.119,.806]:
        form(.922*t, .85, z, .028, .037, .172, .013, alloy, 2)
    # Tail light stack and wraparound reflector.
    form(.636*t, .72, 2.366, .365, .229, .044, .017, coal)
    form(.636*t, .748, 2.392, .328, .134, .023, .01, 0xcf291b)
    form(.636*t, .649, 2.392, .328, .047, .023, .01, 0xff8523)
    form(.878*t, .713, 2.197, .046, .078, .216, .019, 0xb32512)
    form(.626*t, .689, -2.402, .4, .198, .049, .022, coal)
    for m in [-1,1]:
        form((.627 + .094*m)*t, .696, -2.435, .161, .122, .036, .015, 0xeee7d2)
    form(.685*t, .527, -2.404, .239, .06, .053, .02, amber)
    # Raised luggage rails and three crossbars.
    for z in [-.62,.451,1.573]:
        form(.598*t, 1.578, z, .083, .14, .166, .034, coal, 2)
        if t > 0:
            tube([(-.667,1.653,z),(.667,1.653,z)], .024, steel)
    tube([(.598*t,1.605,-.75),(.598*t,1.65,-.609),(.598*t,1.65,1.578),
          (.598*t,1.605,1.708)], .023, alloy)
form(0,.691,-2.398,.816,.212,.074,.036,rubber)
for h in range(5):
    tube([(-.398,.605+h*.044,-2.44),(.398,.605+h*.044,-2.44)],.009,alloy,6)
form(0,.459,0,1.5,.319,4.4,.14,rubber)
tube([(.247,1.114,2.16),(-.32,1.231,2.117)],.014,rubber)
use('wheels')
for t in [-1,1]:
    for z in (-1.453,1.419):
        def axle(profile, tint, n=24):
            sweep([[(x*t,.338+r*cos(tau*i/n),z+r*sin(tau*i/n)) for i in range(n)]
                   for x,r in profile], tint)
        axle([(.67,.272),(.687,.318),(.721,.338),(.886,.338),(.925,.319),(.945,.278),(.946,.204)],
             [coal,rubber,coal,coal,rubber,coal,rubber], 28)
        axle([(.941,.201),(.957,.201),(.968,.194),(.964,.171),(.952,.147)], [coal,alloy,alloy,steel,coal])
        axle([(.952,.094),(.971,.092),(.98,.077),(.984,.054)], [alloy,steel,alloy,coal], 16)
        for k in range(8):
            a = tau*k/8
            tube([(.969*t,.338+.081*cos(a),z+.081*sin(a)),
                  (.961*t,.338+.173*cos(a+.13),z+.173*sin(a+.13))], .022, alloy, 5)
        tube([(.929*t,.31+.405*sin(pi*k/16),z+.405*cos(pi*k/16)) for k in range(17)],.017,steel,6)


def game(v):
    return v.x, v.z, -v.y


def bake(name, data):
    verts, polygons, tint = data
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([(x, -z, y) for x, y, z in verts], [], polygons)
    assert not mesh.validate(), name
    # Keep the rolled sections continuous but split flat caps at sharp edges.
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.normal_update()
    for face in bm.faces:
        face.smooth = True
    for edge in bm.edges:
        assert edge.is_manifold
        edge.smooth = edge.calc_face_angle() < .72
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    mesh.calc_loop_triangles()
    ob = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(ob)
    ob.location = {'planter': (6, -2, 0), 'bin': (6, 0, 0),
                   'sconce': (6, 2, 2.7), 'sconceLight': (6, 2, 2.7),
                   'shelf': (6, 0, 1.8), 'espresso': (6, 2, 1.12), 'locker': (6, 4, 0)}.get(name, (0, 0, 0))
    if name in ('wagonPaint', 'autoGlass', 'wheels'):
        ob.location = (-3, 0, 0)
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    paint = nodes.new('ShaderNodeVertexColor')
    paint.layer_name = 'finish'
    paint.location = (-520, 200)
    shader = nodes.get('Principled BSDF')
    mat.node_tree.links.new(paint.outputs['Color'], shader.inputs['Base Color'])
    if name in ('fascia', 'pumpPaint', 'wagonPaint'):
        shader.inputs['Base Color'].default_value = (.008, .06, .12, 1)
        mat.node_tree.links.remove(shader.inputs['Base Color'].links[0])
    ob.data.materials.append(mat)
    layer = mesh.color_attributes.new(name='finish', type='BYTE_COLOR', domain='POINT')
    uv = mesh.uv_layers.new(name='Metric')
    # Bake short-range ambient occlusion, including small seams inside the housing.
    light = name.endswith('Light')
    tree = BVHTree.FromPolygons([v.co for v in mesh.vertices], polygons)
    for i, v in enumerate(mesh.vertices):
        brightness = 1.
        if not light:
            n = v.normal
            a = n.orthogonal().normalized()
            b = n.cross(a)
            for k in range(12):
                u = (k + .5) / 12
                ray = n*sqrt(u) + (a*cos(k*2.4) + b*sin(k*2.4))*sqrt(1-u)
                d = tree.ray_cast(v.co + n*.001, ray, .39)[3]
                if d is not None:
                    brightness -= .72 * (1-d/.39) / 12
            brightness *= .66 + .34 * min(1, max(0, v.co.z * 1.91))
        layer.data[i].color_srgb = tuple(((tint[i] >> k) & 255) * sqrt(brightness)/255
                                         for k in (16,8,0)) + (1.,)
    raw, indices = {}, []
    for loop in mesh.loops:
        x, y, z = game(mesh.vertices[loop.vertex_index].co)
        uv.data[loop.index].uv = (x + .63*z, y + .59*z)
    for tri in mesh.loop_triangles:
        for j in tri.loops:
            i = mesh.loops[j].vertex_index
            vertex = pack('<3f2h3b3B2x', *game(mesh.vertices[i].co),
                          *(round(t*1024) for t in uv.data[j].uv),
                          *(round(t*127) for t in game(mesh.corner_normals[j].vector)),
                          *(round(t*255) for t in layer.data[i].color_srgb[:3]))
            indices.append(raw.setdefault(vertex, len(raw)))
    assert len(raw) < 65536 and len(name) < 16
    return (pack('<16sII', name.encode(), len(raw), len(indices)) +
            b''.join(raw) + pack('<%dH' % len(indices), *indices))


payload = b''.join(bake(name, data) for name, data in parts.items())
scene.unit_settings.system = 'METRIC'
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(root / 'models/Forecourt.blend'), compress=True)
(root / 'src/art/forecourt.bin').write_bytes(payload)
print('Forecourt', len(payload), {ob.name: len(ob.data.loop_triangles) for ob in scene.objects})
