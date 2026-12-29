"""Renderiza la rosa, los pétalos sueltos y las telas del fondo con Blender (pip install bpy).
Uso: python rosa3d.py rosa|petalo|sobre|muestras|tela-clara|tela-vino SALIDA [ancho] [muestras] [desde] [hasta] [total]"""
import sys, math, random, os
import bpy
from mathutils import Vector
modo, out = sys.argv[1], sys.argv[2]
arg = lambda i, d: int(sys.argv[i]) if len(sys.argv) > i else d
ancho, muestras, desde, hasta, total = arg(3, 720), arg(4, 64), arg(5, 0), arg(6, 39), arg(7, 40)
out = os.path.abspath(out); os.makedirs(out, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
E = bpy.context.scene
E.render.engine = 'CYCLES'
try:
    pr = bpy.context.preferences.addons['cycles'].preferences
    pr.compute_device_type = 'OPTIX'; pr.get_devices()
    for d in pr.devices: d.use = d.type == 'OPTIX'
    E.cycles.device = 'GPU'; print('GPU', [d.name for d in pr.devices if d.use])
except Exception as e: print('CPU', e)
E.cycles.samples = muestras; E.cycles.use_denoising = True
E.cycles.max_bounces = 8; E.cycles.transparent_max_bounces = 8
E.render.use_persistent_data = True
E.view_settings.view_transform = 'AgX'; E.view_settings.look = 'AgX - Medium High Contrast'
mez = lambda a, b, t: a + (b - a) * t
def suave(a, b, x):
    x = min(1, max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x)
rad = math.radians

def nodo(nt, tipo, **kw):
    n = nt.nodes.new(tipo)
    for k, v in kw.items(): setattr(n, k, v)
    return n
def pon(n, **kw):
    for k, v in kw.items():
        k = k.replace('_', ' ')
        if k in n.inputs: n.inputs[k].default_value = v
        else: print('sin entrada', k)

def mat_petalo():
    m = bpy.data.materials.new('petalo'); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
    L = nt.links.new
    sal = nodo(nt, 'ShaderNodeOutputMaterial'); p = nodo(nt, 'ShaderNodeBsdfPrincipled'); L(p.outputs[0], sal.inputs[0])
    at = nodo(nt, 'ShaderNodeAttribute', attribute_name='tinte'); uv = nodo(nt, 'ShaderNodeUVMap', uv_map='uv')
    mp = nodo(nt, 'ShaderNodeMapping'); mp.inputs['Scale'].default_value = (34, 2.2, 1); L(uv.outputs[0], mp.inputs[0])
    ven = nodo(nt, 'ShaderNodeTexNoise'); pon(ven, Scale=1.0, Detail=5.0, Roughness=.6, Distortion=.35); L(mp.outputs[0], ven.inputs['Vector'])
    mp2 = nodo(nt, 'ShaderNodeMapping'); mp2.inputs['Scale'].default_value = (3, 2, 1); L(uv.outputs[0], mp2.inputs[0])
    man = nodo(nt, 'ShaderNodeTexNoise'); pon(man, Scale=2.0, Detail=4.0); L(mp2.outputs[0], man.inputs['Vector'])
    hsv = nodo(nt, 'ShaderNodeHueSaturation'); L(at.outputs['Color'], hsv.inputs['Color'])
    ma = nodo(nt, 'ShaderNodeMath', operation='MULTIPLY_ADD'); L(ven.outputs[0], ma.inputs[0]); ma.inputs[1].default_value = .55; ma.inputs[2].default_value = .48
    mb = nodo(nt, 'ShaderNodeMath', operation='MULTIPLY_ADD'); L(man.outputs[0], mb.inputs[0]); mb.inputs[1].default_value = .5; L(ma.outputs[0], mb.inputs[2])
    L(mb.outputs[0], hsv.inputs['Value']); L(hsv.outputs[0], p.inputs['Base Color'])
    bu = nodo(nt, 'ShaderNodeBump'); pon(bu, Strength=.22, Distance=.012); L(ven.outputs[0], bu.inputs['Height']); L(bu.outputs[0], p.inputs['Normal'])
    pon(p, Roughness=.5, Specular_IOR_Level=.28, Subsurface_Weight=.22, Subsurface_Scale=.06, Sheen_Weight=.14, Sheen_Roughness=.3)
    p.inputs['Subsurface Radius'].default_value = (1, .22, .18); p.inputs['Sheen Tint'].default_value = (1, .55, .55, 1)
    return m
VINO, ROJO, PALO = (.05, .001, .006), (.30, .003, .016), (.55, .07, .085)
def color(s, u, v):
    c = [mez(a, b, suave(.05, .75, v)) for a, b in zip(VINO, ROJO)]
    k = (suave(.8, 1, v) * .5 + suave(.8, 1, abs(u)) * .12 * v) * mez(.35, 1, s)
    return [mez(a, b, k) for a, b in zip(c, PALO)] + [1]

class Petalo:
    """Superficie u∈[-1,1] (a lo ancho), v∈[0,1] (de la base a la punta) enrollada alrededor del eje de la flor."""
    def __init__(s, i, n, rng):
        s.t = i / (n - 1); s.ang = i * 2.39996 + rng.uniform(-.16, .16); s.f = [rng.uniform(0, 6.28) for _ in range(6)]
        s.largo = mez(.56, 1.12, s.t ** .8) * rng.uniform(.95, 1.05); s.an = mez(.36, .74, s.t ** .7) * rng.uniform(.93, 1.07)
        s.k = [rng.uniform(.7, 1.3) for _ in range(4)]
    def perfil(s, o, n=48):
        t = s.t; r, z = mez(.012, .13, t), mez(.12, 0, t); P = [(r, z, 0)]
        a0 = mez(rad(mez(16, 34, t)), rad(mez(16, 62, t)), o); a1 = mez(rad(mez(-16, -20, t)), rad(mez(-9, 74, t ** 1.15)), o)
        riz = rad(mez(0, 70, t ** .8)) * s.k[0] * mez(.25, 1, o)
        for j in range(1, n + 1):
            v = j / n; a = mez(a0, a1, suave(0, .75, v)) + riz * suave(.72, 1.02, v)
            r += math.sin(a) * s.largo / n; z += math.cos(a) * s.largo / n; P.append((max(r, .008), z, a))
        return P
    def punto(s, u, v, P):
        n = len(P) - 1; x = min(max(v, 0), 1) * n; i = min(int(x), n - 1); f = x - i
        # borde superior redondeado con una punta suave
        r, z, a = (mez(P[i][q], P[i + 1][q], f) for q in range(3))
        w = s.an * (.2 + .8 * math.sin(min(1, v * 1.28) * math.pi / 2) ** .8) * math.sqrt(max(0, 1 - max(0, (v - .52) / .5) ** 2.6))
        g = u * w / max(r + .10, .17)
        g = max(-2.6, min(2.6, g))
        bor = abs(u) ** 3 * suave(.25, 1, v); on = suave(.55, 1, v)
        d = .035 * u * mez(1, .5, s.t) + bor * .07 * s.k[1] * s.t
        on *= mez(.45, 1, s.t); d += on * .020 * s.k[2] * math.sin(u * 5.2 + s.f[0]) + on * .010 * math.sin(u * 11 + s.f[1]) + .012 * math.sin(v * 6 + s.f[2] + u * 2) * v
        d -= .035 * math.exp(-(u * 5) ** 2) * suave(.3, 1, v) * s.t
        r2 = r + d * math.cos(a); z2 = z - d * math.sin(a) - bor * .05 * s.t
        h = s.ang + g
        return Vector((r2 * math.cos(h), r2 * math.sin(h), z2))
NU, NV = 30, 34
def malla_petalo(nombre, pet, o, mat, coords=None):
    P = pet.perfil(o); V = [pet.punto(-1 + 2 * a / NU, b / NV * .995, P) for b in range(NV + 1) for a in range(NU + 1)]
    F = [(b * (NU + 1) + a, b * (NU + 1) + a + 1, (b + 1) * (NU + 1) + a + 1, (b + 1) * (NU + 1) + a) for b in range(NV) for a in range(NU)]
    me = bpy.data.meshes.new(nombre); me.from_pydata(V, [], F)
    uv = me.uv_layers.new(name='uv'); at = me.color_attributes.new('tinte', 'FLOAT_COLOR', 'POINT')
    for l in me.loops:
        a, b = l.vertex_index % (NU + 1), l.vertex_index // (NU + 1); uv.data[l.index].uv = (a / NU + pet.f[3], b / NV + pet.f[4])
    for q in range(len(V)): at.data[q].color = color(pet.t, -1 + 2 * (q % (NU + 1)) / NU, q // (NU + 1) / NV)
    for f in me.polygons: f.use_smooth = True
    ob = bpy.data.objects.new(nombre, me); E.collection.objects.link(ob); me.materials.append(mat)
    so = ob.modifiers.new('g', 'SOLIDIFY'); so.thickness = .008; so.offset = 0
    su = ob.modifiers.new('s', 'SUBSURF'); su.levels = su.render_levels = 1
    return ob
def luz(nombre, pos, tam, fuerza, col, a=(0, 0, .3)):
    l = bpy.data.lights.new(nombre, 'AREA'); l.size = tam; l.energy = fuerza; l.color = col
    o = bpy.data.objects.new(nombre, l); E.collection.objects.link(o); o.location = pos
    o.rotation_euler = (Vector(a) - Vector(pos)).to_track_quat('-Z', 'Y').to_euler()
def camara(pos, a, orto=None, lente=70):
    c = bpy.data.cameras.new('c'); o = bpy.data.objects.new('c', c); E.collection.objects.link(o); o.location = pos
    o.rotation_euler = (Vector(a) - Vector(pos)).to_track_quat('-Z', 'Y').to_euler(); c.lens = lente
    if orto: c.type = 'ORTHO'; c.ortho_scale = orto
    E.camera = o; return o
def mundo(col, f):
    w = bpy.data.worlds.new('w'); E.world = w; w.use_nodes = True; b = w.node_tree.nodes.get('Background') or w.node_tree.nodes.new('ShaderNodeBackground')
    b.inputs[0].default_value = (*col, 1); b.inputs[1].default_value = f
def render(ruta, w, h, alfa=True):
    r = E.render; r.resolution_x, r.resolution_y, r.resolution_percentage = w, h, 100; r.film_transparent = alfa
    r.image_settings.file_format = 'PNG'; r.image_settings.color_mode = 'RGBA' if alfa else 'RGB'
    r.filepath = os.path.join(out, ruta); bpy.ops.render.render(write_still=True)

if modo == 'rosa':
    rng = random.Random(15); N = 46; pet = [Petalo(i, N, rng) for i in range(N)]; mat = mat_petalo()
    mundo((1, .8, .78), .24)
    luz('clave', (-2.6, 2.4, 4.2), 1.8, 250, (1, .93, .88)); luz('relleno', (3.2, -1.2, 2.6), 3, 55, (1, .75, .76)); luz('contra', (1.5, 3.4, .9), 1.4, 110, (1, .8, .82))
    camara((0, -2.6, 6.4), (0, 0, .38), orto=2.75)
    ag = bpy.data.materials.new('agua'); ag.use_nodes = True; b = ag.node_tree.nodes['Principled BSDF']; pon(b, Transmission_Weight=1.0, Roughness=.0, IOR=1.33)
    gotas = [(rng.randrange(20, N), rng.uniform(-.65, .65), rng.uniform(.55, .9), rng.uniform(.012, .034)) for _ in range(42)]
    for f in range(desde, hasta + 1):
        for o in list(E.objects):
            if o.type == 'MESH': me = o.data; bpy.data.objects.remove(o); bpy.data.meshes.remove(me)
        b = f / (total - 1); ab = []
        for i, p in enumerate(pet):
            # los de afuera abren primero y los del centro al final
            ini = mez(.36, 0, p.t); o = suave(ini - .04, ini + .64, b * .97 + .03); ab.append(o); malla_petalo(f'p{i}', p, o, mat)
        for q, (i, u, v, s) in enumerate(gotas):
            P = pet[i].perfil(ab[i]); c = pet[i].punto(u, v, P); n = (pet[i].punto(u + .04, v, P) - c).cross(pet[i].punto(u, v + .03, P) - c).normalized()
            if n.z < 0: n = -n
            bpy.ops.mesh.primitive_uv_sphere_add(segments=20, ring_count=12, radius=s, location=c + n * (s * .25 + .004)); g = bpy.context.object
            g.scale = (1, 1, .62); g.rotation_euler = n.to_track_quat('Z', 'Y').to_euler(); g.data.materials.append(ag)
            for pl in g.data.polygons: pl.use_smooth = True
        render(f'rosa_{f:02d}.png', ancho, ancho); print('listo', f, flush=True)
elif modo == 'petalo':
    mat = mat_petalo(); mundo((1, .82, .8), .5); luz('clave', (-2, 1.5, 4), 1.6, 170, (1, .93, .88)); luz('contra', (2, 2, 1.5), 1.5, 60, (1, .8, .82))
    camara((0, 0, 6), (0, 0, 0), orto=1.55)
    rng = random.Random(4)
    for k in range(2):
        p = Petalo(38 + k * 6, 46, rng); p.ang = 0; ob = malla_petalo('s', p, .8, mat); me = ob.data
        c = sum((v.co for v in me.vertices), Vector()) / len(me.vertices)
        for v in me.vertices: v.co -= c
        for f in range(12):
            a = f / 12 * math.tau; ob.rotation_euler = (a, .55 * math.sin(a) + .5, a * .0 + k); render(f'petalo_{k}_{f:02d}.png', ancho, ancho)
        bpy.data.objects.remove(ob)
elif modo == 'sobre':
    from mathutils import noise
    mundo((1, .92, .9), .5); luz('clave', (-3, 3, 4), 1.6, 210, (1, .94, .9), (0, 0, 0)); luz('relleno', (3, -2, 4), 3, 45, (1, .86, .84), (0, 0, 0))
    camara((0, 0, 8), (0, 0, 0), orto=3.35)
    pa = bpy.data.materials.new('papel'); pa.use_nodes = True; nt = pa.node_tree; b = nt.nodes['Principled BSDF']; pon(b, Roughness=.78, Specular_IOR_Level=.25)
    tc = nodo(nt, 'ShaderNodeTexCoord'); no = nodo(nt, 'ShaderNodeTexNoise'); pon(no, Scale=42.0, Detail=8.0, Roughness=.7); bu = nodo(nt, 'ShaderNodeBump'); pon(bu, Strength=.16, Distance=.01)
    nt.links.new(tc.outputs['Object'], no.inputs['Vector']); nt.links.new(no.outputs[0], bu.inputs['Height']); nt.links.new(bu.outputs[0], b.inputs['Normal'])
    def hoja(nombre, A, B, C, z, alza, m=26):
        # triángulo A-B con punta C, en filas, con un leve levantamiento hacia la punta
        V, F = [], []
        for j in range(m + 1):
            t = j / m * .985
            for i in range(m + 1):
                p = Vector(A).lerp(Vector(B), i / m).lerp(Vector(C), t); V.append((p.x, p.y, z + alza * t ** 2 + .012 * noise.noise(Vector((p.x * 1.3, p.y * 1.3, z * 50)))))
        for j in range(m):
            for i in range(m): k = j * (m + 1) + i; F.append((k, k + 1, k + m + 2, k + m + 1))
        me = bpy.data.meshes.new(nombre); me.from_pydata(V, [], F); o = bpy.data.objects.new(nombre, me); E.collection.objects.link(o); me.materials.append(pa)
        for q in me.polygons: q.use_smooth = True
        so = o.modifiers.new('g', 'SOLIDIFY'); so.thickness = .014; so.offset = 0
    a, h = 1.5, 1.0
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, -.03)); o = bpy.context.object; o.scale = (2 * a, 2 * h, .05); o.data.materials.append(pa)
    hoja('izq', (-a, h, 0), (-a, -h, 0), (.06, 0, 0), .012, .012); hoja('der', (a, -h, 0), (a, h, 0), (-.06, 0, 0), .016, .012)
    hoja('abajo', (-a, -h, 0), (a, -h, 0), (0, .12, 0), .034, .02); hoja('solapa', (a, h, 0), (-a, h, 0), (0, -.26, 0), .062, .05)
    ce = bpy.data.materials.new('lacre'); ce.use_nodes = True; b2 = ce.node_tree.nodes['Principled BSDF']; b2.inputs['Base Color'].default_value = (.20, .004, .014, 1); pon(b2, Roughness=.3, Subsurface_Weight=.15, Subsurface_Scale=.05, Coat_Weight=.3)
    m, R0, V = 72, .33, []
    for j in range(13):
        t = j / 12
        for i in range(m):
            g = i / m * math.tau; ra = R0 * (1 + .09 * noise.noise(Vector((math.cos(g) * 1.6, math.sin(g) * 1.6, 2)))) * t
            V.append((ra * math.cos(g), -.2 + ra * math.sin(g), .125 + (.055 if t < .78 else .055 + .05 * math.sin((t - .78) / .22 * math.pi) - .09 * suave(.9, 1, t)) - .03))
    me = bpy.data.meshes.new('lacre'); me.from_pydata(V, [], [(j * m + i, j * m + (i + 1) % m, (j + 1) * m + (i + 1) % m, (j + 1) * m + i) for j in range(12) for i in range(m)]); o = bpy.data.objects.new('lacre', me); E.collection.objects.link(o); me.materials.append(ce)
    for q in me.polygons: q.use_smooth = True
    rng = random.Random(15)
    for i in range(46): p = malla_petalo('s', Petalo(i, 46, rng), 1, ce); p.scale = (.19, .19, .09); p.location = (0, -.2, .14)
    for k, c in enumerate([(.83, .62, .57), (.56, .24, .24), (.24, .012, .032)]): b.inputs['Base Color'].default_value = (*c, 1); render(f'sobre_{k}.png', ancho, round(ancho * .68))
else:
    clara = modo == 'tela-clara'
    # tela satinada: pliegues largos en diagonal hechos con ruido deformado
    from mathutils import noise
    n = 760; W, H = 5.0, 6.4; V = []
    for j in range(n + 1):
        for i in range(n + 1):
            x, y = (i / n - .5) * W, (j / n - .5) * H
            q = noise.noise(Vector((x * .35, y * .3, 3 if clara else 9))) * 1.5
            s = x * .80 + y * .52 + q
            d = .20 * math.sin(s * 2.1) + .10 * noise.noise(Vector((s * 2.2, (y - x) * .28, 1))) * 2 + .035 * math.sin(s * 6.4 + 3 * noise.noise(Vector((x * .5, y * .5, 5))))
            if modo == 'muestras':  # caída vertical, como tela colgada
                k = x * 8.5 + 1.6 * noise.noise(Vector((x * .8, y * .55, 2))); d = .12 * math.sin(k) + .035 * math.sin(k * 2.3 + y * .8)
            V.append((x, y, d * (1.05 if clara else .85)))
    F = [(j * (n + 1) + i, j * (n + 1) + i + 1, (j + 1) * (n + 1) + i + 1, (j + 1) * (n + 1) + i) for j in range(n) for i in range(n)]
    me = bpy.data.meshes.new('tela'); me.from_pydata(V, [], F)
    for f in me.polygons: f.use_smooth = True
    ob = bpy.data.objects.new('tela', me); E.collection.objects.link(ob)
    m = bpy.data.materials.new('satin'); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; me.materials.append(m)
    b.inputs['Base Color'].default_value = (.80, .36, .33, 1) if clara else (.115, .006, .018, 1)
    pon(b, Roughness=.42 if clara else .36, Sheen_Weight=.4, Sheen_Roughness=.4, Specular_IOR_Level=.4)
    b.inputs['Sheen Tint'].default_value = (1, .85, .82, 1) if clara else (1, .3, .35, 1)
    nt = m.node_tree; tc = nodo(nt, 'ShaderNodeTexCoord'); w = nodo(nt, 'ShaderNodeTexNoise'); pon(w, Scale=170.0, Detail=2.0); bu = nodo(nt, 'ShaderNodeBump'); pon(bu, Strength=.012, Distance=.004)
    nt.links.new(tc.outputs['Object'], w.inputs['Vector']); nt.links.new(w.outputs[0], bu.inputs['Height']); nt.links.new(bu.outputs[0], b.inputs['Normal'])
    mundo((1, .9, .88), .42 if clara else .22); luz('clave', (-3.5, 3.5, 4.5), 2.5, 430 if clara else 300, (1, .94, .9), (0, 0, 0)); luz('relleno', (3.5, -2.5, 4), 4, 60 if clara else 40, (1, .86, .84), (0, 0, 0))
    camara((0, 0, 8), (0, 0, 0), orto=2.9 if modo == 'muestras' else 5.4)
    if modo == 'muestras':
        for k, c in enumerate([(.012, .02, .055), (.045, .10, .065), (.60, .44, .27), (.17, .22, .29), (.012, .010, .011)]):
            b.inputs['Base Color'].default_value = (*c, 1); b.inputs['Sheen Tint'].default_value = (*[min(1, x * 3 + .1) for x in c], 1); render(f'tela_{k}.png', ancho, round(ancho * 2.5), False)
    else: render(modo + '.png', ancho, round(ancho * 1.25), False)
