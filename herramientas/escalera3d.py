"""Renderiza con Blender la bajada por la escalera (pip install bpy).
Uso: python escalera3d.py SALIDA [ancho] [alto] [muestras] [desde] [hasta] [total] [vertical_en_grados]"""
import sys, math, random, os
import bpy
from mathutils import Vector, Matrix
out = os.path.abspath(sys.argv[1]); os.makedirs(out, exist_ok=True)
arg = lambda i, d: int(sys.argv[i]) if len(sys.argv) > i else d
ANCHO, ALTO, MUESTRAS, DESDE, HASTA, TOTAL, VERT = arg(2, 640), arg(3, 1280), arg(4, 48), arg(5, 0), arg(6, 59), arg(7, 60), arg(8, 74)
random.seed(15)
bpy.ops.wm.read_factory_settings(use_empty=True)
E = bpy.context.scene
E.render.engine = 'CYCLES'
try:
    pr = bpy.context.preferences.addons['cycles'].preferences
    pr.compute_device_type = 'OPTIX'; pr.get_devices()
    for d in pr.devices: d.use = d.type == 'OPTIX'
    E.cycles.device = 'GPU'
except Exception as e: print('CPU', e)
E.cycles.samples = MUESTRAS; E.cycles.use_denoising = True; E.cycles.max_bounces = 6; E.cycles.transparent_max_bounces = 6
E.cycles.sample_clamp_indirect = 4; E.render.use_persistent_data = True
E.view_settings.view_transform = 'AgX'; E.view_settings.look = 'AgX - Medium High Contrast'
rad, mez = math.radians, lambda a, b, t: a + (b - a) * t
lim = lambda v: min(1, max(0, v))

# --- medidas (metros)
PASOS, ALZA, GIRO = 21, .165, rad(9)
R0, R1, RM, RP = 1.55, 3.45, 2.5, 4.35          # baranda interior, exterior, centro y pared
FIN = PASOS * GIRO; PISO = -PASOS * ALZA
polar = lambda r, a, z=0: Vector((r * math.cos(a), r * math.sin(a), z))
rampa = lambda a: -ALZA * min(PASOS, max(0, a / GIRO + .5))
TAN = Vector((-math.sin(FIN), math.cos(FIN), 0)); RAD = Vector((math.cos(FIN), math.sin(FIN), 0))
FONDO = 3.45                                     # del último escalón al arco

# --- materiales
def material(nombre, color, rug=.5, metal=0., luz=0., barniz=0., veta=None, translucido=0.):
    m = bpy.data.materials.new(nombre); m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1); b.inputs['Roughness'].default_value = rug; b.inputs['Metallic'].default_value = metal
    b.inputs['Coat Weight'].default_value = barniz; b.inputs['Coat Roughness'].default_value = .15
    if luz: b.inputs['Emission Color'].default_value = (*color, 1); b.inputs['Emission Strength'].default_value = luz
    if veta:
        c2, escala, relieve = veta
        co = nt.nodes.new('ShaderNodeTexCoord'); mp = nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = escala
        ru = nt.nodes.new('ShaderNodeTexNoise'); ru.inputs['Scale'].default_value = 1; ru.inputs['Detail'].default_value = 7
        ra = nt.nodes.new('ShaderNodeValToRGB'); ra.color_ramp.elements[0].position = .34; ra.color_ramp.elements[1].position = .68
        ra.color_ramp.elements[0].color = (*color, 1); ra.color_ramp.elements[1].color = (*c2, 1)
        bu = nt.nodes.new('ShaderNodeBump'); bu.inputs['Strength'].default_value = relieve; bu.inputs['Distance'].default_value = .01
        nt.links.new(co.outputs['Object'], mp.inputs[0]); nt.links.new(mp.outputs[0], ru.inputs['Vector']); nt.links.new(ru.outputs[0], ra.inputs[0])
        nt.links.new(ra.outputs[0], b.inputs['Base Color']); nt.links.new(ru.outputs[0], bu.inputs['Height']); nt.links.new(bu.outputs[0], b.inputs['Normal'])
    if translucido:
        t = nt.nodes.new('ShaderNodeBsdfTranslucent'); t.inputs[0].default_value = (*color, 1); mx = nt.nodes.new('ShaderNodeMixShader'); mx.inputs[0].default_value = translucido
        o = nt.nodes['Material Output']; nt.links.new(b.outputs[0], mx.inputs[1]); nt.links.new(t.outputs[0], mx.inputs[2]); nt.links.new(mx.outputs[0], o.inputs[0])
    return m
CAOBA = material('caoba', (.055, .014, .007), .32, barniz=.5, veta=((.15, .045, .018), (3, 3, 22), .12))
TABLA = material('tabla', (.05, .015, .007), .38, barniz=.25, veta=((.12, .04, .017), (14, 14, 60), .06))
ALFOMBRA = material('alfombra', (.075, .003, .013), .95, veta=((.14, .006, .02), (60, 60, 60), .5))
ORO = material('oro', (.83, .5, .17), .24, metal=1)
GALON = material('galon', (.62, .33, .09), .45, metal=.6)
PARED = material('pared', (.13, .03, .026), .85, veta=((.21, .062, .042), (1.3, 1.3, .8), .25))
FOCO = material('foco', (1, .36, .08), luz=1.3); CHISPA = material('chispa', (1, .5, .16), luz=9)
ROJO = [material('bractea%d' % i, c, .55, translucido=.38) for i, c in enumerate(((.5, .006, .024), (.3, .003, .02), (.66, .02, .035)))]
HOJA = material('hoja', (.018, .05, .014), .5, translucido=.2); RAMA = material('rama', (.045, .02, .01), .9)
BOLA = material('bola', (.5, .006, .02), .16, metal=.75, barniz=1)

def malla(nombre, v, f, mat, liso=True):
    me = bpy.data.meshes.new(nombre); me.from_pydata(v, [], f); me.materials.append(mat)
    if liso: me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    me.update(); return me
def pon(me, m=None):
    o = bpy.data.objects.new(me.name, me); E.collection.objects.link(o)
    if m is not None: o.matrix_world = m
    return o
def cuna(r0, r1, a0, a1, z0, z1, mat, n=5, bisel=.012):
    """Escalón en forma de porción de anillo."""
    v = [polar(r, mez(a0, a1, i / n), z) for z in (z0, z1) for r in (r0, r1) for i in range(n + 1)]; k = n + 1; f = []
    for i in range(n):
        f += [(i, i + 1, k + i + 1, k + i), (2 * k + i, 3 * k + i, 3 * k + i + 1, 2 * k + i + 1), (i, 2 * k + i, 2 * k + i + 1, i + 1), (k + i, k + i + 1, 3 * k + i + 1, 3 * k + i)]
    f += [(0, k, 3 * k, 2 * k), (n, 2 * k + n, 3 * k + n, k + n)]
    o = pon(malla('cuna', v, f, mat, False))
    if bisel: b = o.modifiers.new('b', 'BEVEL'); b.width = bisel; b.segments = 3
    return o
def torno(perfil, mat, n=20):
    v = [(r * math.cos(2 * math.pi * i / n), r * math.sin(2 * math.pi * i / n), z) for r, z in perfil for i in range(n)]
    return malla('torno', v, [(j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i) for j in range(len(perfil) - 1) for i in range(n)], mat)
def tubo(puntos, grosor, mat, aplanar=1.):
    c = bpy.data.curves.new('tubo', 'CURVE'); c.dimensions = '3D'; c.bevel_depth = grosor; c.bevel_resolution = 5
    s = c.splines.new('POLY'); s.points.add(len(puntos) - 1)
    for p, q in zip(s.points, puntos): p.co = (*q, 1)
    c.materials.append(mat); o = pon(c); return o

# --- escalones, alfombra y varillas doradas
for i in range(-3, PASOS + 1):
    a, z = i * GIRO, -max(0, i) * ALZA
    if i == PASOS: break
    cuna(R0 - .12, R1 + .12, a, a + GIRO + .018, z - .05, z, TABLA)
    cuna(R0 - .08, R1 + .08, a, a + GIRO, z - ALZA - .16, z - .045, CAOBA, bisel=0)
    cuna(RM - .56, RM + .56, a, a + GIRO + .024, z - .054, z + .012, ALFOMBRA)
    for q in (-.52, .52): cuna(RM + q - .014, RM + q + .014, a, a + GIRO + .026, z - .056, z + .0145, GALON, bisel=0)
    if i >= 0: cuna(RM - .56, RM + .56, a + GIRO, a + GIRO + .007, z - ALZA, z - .03, ALFOMBRA, bisel=0)
    if i >= 0:
        e = a + GIRO + .012; tubo([polar(RM - .63, e, z - ALZA + .03), polar(RM + .63, e, z - ALZA + .03)], .009, ORO)
        for s in (-1, 1): pon(torno([(0, -.02), (.018, -.012), (.02, 0), (.012, .014), (0, .02)], ORO, 12), Matrix.Translation(polar(RM + s * .64, e, z - ALZA + .03)))

# --- piso de abajo, alfombra hasta el arco y pared del fondo
base = lambda s, l, z=0: RAD * (RM + l) + TAN * s + Vector((0, 0, PISO + z))
def caja(s0, s1, l0, l1, z0, z1, mat, bisel=.01):
    v = [base(s, l, z) for z in (z0, z1) for s, l in ((s0, l0), (s1, l0), (s1, l1), (s0, l1))]
    o = pon(malla('caja', v, [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], mat, False))
    if bisel: b = o.modifiers.new('b', 'BEVEL'); b.width = bisel; b.segments = 2
    return o
for k in range(26): caja(-6, FONDO + 4, -4.4 + k * .26, -4.4 + k * .26 + .255, -.1, 0, TABLA, .004)
caja(0, FONDO + 4, -.56, .56, -.02, .012, ALFOMBRA)
for q in (-.52, .52): caja(0, FONDO + 4, q - .014, q + .014, 0, .0145, GALON, 0)
AR, AZ = 1.02, 1.75                                # medio ancho del arco y altura de donde nace la curva
arco = [(-AR, 0)] + [(-AR * math.cos(math.pi * i / 28), AZ + AR * math.sin(math.pi * i / 28)) for i in range(29)] + [(AR, 0)]
def franja(ext, s0, s1, mat, liso=False):
    """Pared alrededor del arco: del borde del arco hasta 'ext'."""
    n = len(arco); v = [base(s, *p) for s in (s0, s1) for p in arco] + [base(s, *ext(p)) for s in (s0, s1) for p in arco]
    f = []
    for i in range(n - 1): f += [(i, i + 1, 2 * n + i + 1, 2 * n + i), (i, n + i, n + i + 1, i + 1), (n + i, 3 * n + i, 3 * n + i + 1, n + i + 1), (2 * n + i, 2 * n + i + 1, 3 * n + i + 1, 3 * n + i)]
    pon(malla('franja', v, f, mat, liso))
def hasta(p):
    l, z = p; k = max(abs(l) / 4.2, (z - 0) / 6.5) if z > AZ - .01 else abs(l) / 4.2
    return (l / k, z / k if z > AZ - .01 else z)
franja(hasta, FONDO, FONDO + .5, PARED)
crece = lambda d: (lambda p: (p[0] * (1 + d / AR), AZ + (p[1] - AZ) * (1 + d / AR) if p[1] > AZ else p[1]))
franja(crece(.2), FONDO - .06, FONDO, CAOBA); franja(crece(.045), FONDO - .085, FONDO - .05, ORO)
# detrás del arco: salón oscuro en vino, donde florece la rosa de la página
caja(FONDO + 3.2, FONDO + 3.4, -4, 4, 0, 6, material('salon', (.075, .006, .016), .9), 0)

# --- pared curva con zócalo
def cilindro(r, a0, a1, z0, z1, mat, n=90):
    v = [polar(r, mez(a0, a1, i / n), z(mez(a0, a1, i / n))) for z in (z0, z1) for i in range(n + 1)]
    return pon(malla('cil', v, [(i, i + 1, n + 2 + i, n + 1 + i) for i in range(n)], mat))
A9 = FIN + math.asin(.7 / RP); LD = math.sqrt(RP * RP - .49) - RM      # la curva termina y sigue recta hasta el arco
caja(.68, FONDO + .1, LD, LD + .2, 0, 6, PARED, 0)
cilindro(RP, -1.3, A9, lambda a: PISO - .2, lambda a: 4.5, PARED)
for h, g, mt in ((1.02, .035, CAOBA), (.93, .012, ORO), (.16, .05, CAOBA)):
    tubo([polar(RP - .02, a, rampa(a) + h) for a in [mez(-1.3, A9, i / 110) for i in range(111)]] + [base(FONDO, LD - .02, h)], g, mt)

# --- barandas: balaustres torneados, pasamanos y postes
P = [(.0, 0), (.034, 0), (.034, .05), (.022, .062), (.03, .085), (.017, .105), (.02, .15), (.034, .225), (.038, .28), (.03, .35), (.018, .43), (.014, .5), (.026, .515), (.026, .535), (.014, .55), (.017, .62), (.024, .7), (.017, .755), (.03, .775), (.03, .82), (0, .82)]
BAL = torno(P, CAOBA); ANILLO = torno([(.02, .505), (.031, .512), (.031, .538), (.02, .545)], ORO)
def baranda(r, por):
    for k in range(-4 * por, PASOS * por):
        a = (k + .5) / por * GIRO; m = Matrix.Translation(polar(r, a, -ALZA * max(0, math.floor(k / por)))) @ Matrix.Diagonal((1, 1, 1 + (.5 - ((k + .5) / por) % 1) * ALZA / .82 * (k >= 0), 1))
        pon(BAL, m); pon(ANILLO, m)
    ang = [mez(-4 * GIRO, FIN, i / 130) for i in range(131)]
    for h, g, mt in ((.86, .036, CAOBA), (.822, .022, CAOBA), (.803, .008, ORO)): tubo([polar(r, a, rampa(a) + h) for a in ang], g, mt)
    poste = [(0, 0), (.085, 0), (.085, .16), (.06, .18), (.06, .74), (.085, .76), (.085, .98), (.1, 1.0), (.1, 1.03), (.04, 1.05), (.06, 1.09), (.075, 1.15), (.06, 1.21), (.02, 1.245), (0, 1.25)]
    pon(torno(poste, CAOBA, 28), Matrix.Translation(polar(r, FIN + .03, PISO))); pon(torno([(.05, 1.045), (.068, 1.05), (.05, 1.06)], ORO, 28), Matrix.Translation(polar(r, FIN + .03, PISO)))
baranda(R0, 1); baranda(R1, 2)

# --- buganvilia: racimos de brácteas rojas, hojas y lucecitas
def bractea(q, tam, abre):
    v = [];
    for j in range(4):
        t = j / 3; w = math.sin(math.pi * (t * .86 + .1)) * .42
        for i in (-1, 0, 1): v.append(q @ Vector((i * w * tam, (math.sin(abre) * t + .06) * tam, (math.cos(abre) * t + abs(i) * .12 - t * t * .18) * tam)))
    return v, [(3 * j + i, 3 * j + i + 1, 3 * j + i + 4, 3 * j + i + 3) for j in range(3) for i in (0, 1)]
def hoja(q, tam):
    v = []
    for j in range(8):
        t = j / 7; w = math.sin(math.pi * t ** .8) ** .8 * .36 + .004
        for i in (-1, -.5, 0, .5, 1): v.append(q @ Vector((i * w * tam, (t + .1) * tam, (abs(i) * .14 - t * t * .22) * tam)))
    return v, [(5 * j + i, 5 * j + i + 1, 5 * j + i + 6, 5 * j + i + 5) for j in range(7) for i in range(4)]
giro3 = lambda: Matrix.Rotation(random.uniform(0, 6.28), 3, 'Z') @ Matrix.Rotation(random.uniform(-1.5, 1.5), 3, 'X') @ Matrix.Rotation(random.uniform(0, 6.28), 3, 'Z')
def racimo(mat, flores, hojas):
    me = None; v, f, m = [], [], []
    for _ in range(flores):
        c = Vector([random.gauss(0, .055) for _ in range(3)]); g = giro3()
        for k in range(3):
            a, b = bractea(g @ Matrix.Rotation(k * 2.094, 3, 'Z'), random.uniform(.045, .062), random.uniform(.6, 1)); n = len(v)
            v += [c + p for p in a]; f += [[n + i for i in q] for q in b]; m += [0] * len(b)
    for _ in range(hojas):
        c = Vector([random.gauss(0, .07) for _ in range(3)]); a, b = hoja(giro3(), random.uniform(.045, .07)); n = len(v)
        v += [c + p for p in a]; f += [[n + i for i in q] for q in b]; m += [1] * len(b)
    me = malla('racimo', v, f, mat); me.materials.append(HOJA); me.polygons.foreach_set('material_index', m); return me
RAC = [racimo(ROJO[i % 3], 9, 3 + i % 4) for i in range(9)]; VERDE = [racimo(ROJO[1], 2, 13) for _ in range(3)]
PERLA = torno([(.0085 * math.sin(math.pi * i / 8), -.0085 * math.cos(math.pi * i / 8)) for i in range(9)], CHISPA, 14)
def flor(p, s=1., verde=.2):
    pon(random.choice(VERDE if random.random() < verde else RAC), Matrix.Translation(p) @ giro3().to_4x4() @ Matrix.Scale(s * random.uniform(.8, 1.3), 4))
# techo de flores: baja con la escalera y cuelga más cerca de la pared
for _ in range(2300):
    a = random.uniform(-.75, FIN + .75); r = mez(1.0, RP - .1, random.random() ** .6)
    onda = .5 + .5 * math.sin(a * 5.1 + r * 1.7) * math.sin(a * 2.3 + 1)
    baja = lim((r - 3.2) / 1.1); z = rampa(a) + 2.78 - baja * (.25 + .95 * onda * random.random()) + random.random() ** 2 * .7 - .25 * onda * random.random()
    if r > RM + .9 or random.random() < .72: flor(polar(r, a, z), 1.25, .26)
for _ in range(330):
    a = random.uniform(-.6, FIN + .7); r = random.uniform(1.2, RP - .15); pon(PERLA, Matrix.Translation(polar(r, a, rampa(a) + random.uniform(2.2, 2.75) - .5 * lim((r - 3.3) / .8) * random.random())))
for k in range(9):
    a0 = -.7 + k * .5; r = random.uniform(1.5, 4); tubo([polar(r + .35 * math.sin(i * .5 + k), a0 + i * .07, rampa(a0 + i * .07) + 2.95 + .12 * math.sin(i * .9 + k)) for i in range(16)], random.uniform(.018, .04), RAMA)
# ramas que cuelgan
for k in range(30):
    a = random.uniform(-.4, FIN + .6); r = random.choice((random.uniform(3.55, 4.2), random.uniform(3.55, 4.2), random.uniform(.9, 1.35))); L = random.uniform(.5, 1.15); z = rampa(a) + 2.7
    q = [polar(r + .05 * math.sin(i), a + .02 * math.sin(i * 1.3 + k), z - L * i / 7) for i in range(8)]; tubo(q, .005, RAMA)
    for p in q[1:]: flor(p, random.uniform(.65, .95), .25)
# guirnalda de los pasamanos
for r, n in ((R1, 330), (R0, 120)):
    for _ in range(n):
        a = random.uniform(-3 * GIRO, FIN); w = .5 + .5 * math.cos(a / GIRO * 2.094)
        if r == R0 and w < .45: continue
        flor(polar(r + random.gauss(0, .03) + (.04 if r == R1 else -.04), a, rampa(a) + .84 - .16 * w * random.random()), random.uniform(.5, .85), .3)
    for k in range(int(n / 5)):
        a = random.uniform(-3 * GIRO, FIN); pon(PERLA, Matrix.Translation(polar(r, a, rampa(a) + random.uniform(.72, .92))) @ Matrix.Scale(.75, 4))
# flores alrededor del arco y pétalos en el piso y los escalones
for _ in range(420):
    t = random.random(); i = random.uniform(2, 28); w = math.pi * i / 28; d = AR + .2 + abs(random.gauss(0, .13)); flor(base(FONDO - .12 - random.random() * .12, -d * math.cos(w), AZ + d * math.sin(w) - (.7 * random.random() if i < 5 or i > 25 else 0)), random.uniform(.8, 1.2), .25)
SUELTA = []
for i in range(3): a, b = bractea(Matrix.Identity(3), .06, 1.35); SUELTA.append(malla('suelta', a, b, ROJO[i]))
for _ in range(420):
    k = random.randrange(-1, PASOS + 9); m = Matrix.Rotation(random.uniform(0, 6.28), 4, 'Z') @ Matrix.Rotation(random.uniform(-.2, .2), 4, 'X')
    if k < PASOS: p = polar(random.uniform(R0 + .05, R1 - .05), (k + random.uniform(.1, .95)) * GIRO, -max(0, k) * ALZA + .012)
    else: p = base(random.uniform(.1, FONDO), random.gauss(0, .7), .014)
    pon(random.choice(SUELTA), Matrix.Translation(p) @ m)
# esferas colgantes
for a, r, h, g, mt in ((.62, 3.2, 2.12, .13, BOLA), (.78, 3.42, 1.95, .09, ORO), (1.5, 1.25, 2.05, .11, ORO), (2.0, 3.35, 2.1, .13, BOLA), (2.2, 3.15, 2.2, .085, ORO), (2.95, 3.4, 2.1, .12, BOLA), (3.1, 1.3, 2.15, .1, ORO)):
    p = polar(r, a, rampa(a) + h); s = torno([(g * math.sin(math.pi * i / 16), -g * math.cos(math.pi * i / 16)) for i in range(17)], mt, 32); pon(s, Matrix.Translation(p)); tubo([p, p + Vector((0, 0, .9))], .003, ORO)

# --- faroles de pared y luces
def punto(p, fuerza, color=(1, .56, .24), tam=.07):
    l = bpy.data.lights.new('l', 'POINT'); l.energy = fuerza; l.color = color; l.shadow_soft_size = tam; o = bpy.data.objects.new('l', l); o.location = p; E.collection.objects.link(o)
GLOBO = torno([(0, 0), (.035, .01), (.052, .06), (.05, .12), (.03, .17), (0, .18)], FOCO, 16); TAPA = torno([(0, -.09), (.012, -.07), (.03, -.02), (.06, -.005), (.062, .01), (.03, .012)], ORO, 16)
for k in range(8):
    a = -.35 + k * .58; p = polar(RP - .17, a, rampa(a) + 1.62)
    pon(GLOBO, Matrix.Translation(p)); pon(TAPA, Matrix.Translation(p)); tubo([p + Vector((0, 0, -.06)), polar(RP - .09, a, p.z - .16), polar(RP, a, p.z - .1)], .011, ORO); punto(polar(RP - .3, a, p.z + .1), 26)
for l in (-1.55, 1.55): p = base(FONDO - .2, l, 1.75); pon(GLOBO, Matrix.Translation(p)); pon(TAPA, Matrix.Translation(p)); punto(base(FONDO - .4, l, 1.85), 24)
punto(base(FONDO + 1.9, 0, 1.6), 150, (1, .34, .2), .5)
for k in range(7): a = -.1 + k * .55; punto(polar(1.9, a, rampa(a) + 2.15), 20, (1, .7, .48), .16)
w = bpy.data.worlds.new('w'); E.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.35, .06, .05, 1); w.node_tree.nodes['Background'].inputs[1].default_value = .1

# --- cámara: sigue la escalera a la altura de los ojos, sin saltos
camino = []
for i in range(-60, 400):
    s = i * .025; a = s / RM
    camino.append(polar(RM, a, rampa(a)) if a < FIN else base(s - FIN * RM, 0, 0))
def en(s):
    v = Vector()
    for k in range(-12, 13): j = min(len(camino) - 1, max(0, (s + k * .05) / .025 + 60)); i = int(j); v += camino[i].lerp(camino[min(i + 1, len(camino) - 1)], j - i)
    return v / 25
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); E.collection.objects.link(cam); E.camera = cam
cam.data.sensor_fit = 'VERTICAL'; cam.data.angle = rad(VERT); cam.data.clip_start = .05
LARGO = FIN * RM + .4
E.view_settings.exposure = .1
E.render.resolution_x, E.render.resolution_y = ANCHO, ALTO; E.render.image_settings.file_format = 'PNG'
for n in range(DESDE, HASTA + 1):
    if os.path.exists(os.path.join(out, 'e_%03d.png' % n)): continue   # permite seguir un render a medias
    t = n / (TOTAL - 1); s = t * LARGO; ojo = en(s) + Vector((0, 0, 1.58))
    k = lim((t - .72) / .28); k = k * k * (3 - 2 * k); mira = (en(s + 2.45) + Vector((0, 0, .9))).lerp(base(FONDO, 0, 1.42), k)
    cam.location = ojo; cam.rotation_euler = (mira - ojo).to_track_quat('-Z', 'Y').to_euler()
    E.render.filepath = os.path.join(out, 'e_%03d.png' % n); bpy.ops.render.render(write_still=True)
print('LISTO', len(bpy.data.objects))
