(() => {
'use strict';
const D = window.DATOS, $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;
const lim = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), mez = (a, b, t) => a + (b - a) * t;
const suave = t => t * t * (3 - 2 * t), espera = ms => new Promise(r => setTimeout(r, ms));
let invitado = null;

/* ---------- Textos ---------- */
const cuando = new Date(`${D.fecha}T${D.hora}:00-05:00`);
const fmt = o => new Intl.DateTimeFormat('es-CO', { timeZone: 'America/Bogota', ...o }).format(cuando);
const pon = (k, v) => $$(`[data-t="${k}"]`).forEach(e => { e.textContent = v; });
pon('nombre', D.nombre.join(' '));
pon('fechaCorta', fmt({ day: 'numeric', month: 'long', year: 'numeric' }));
pon('diaNum', fmt({ day: 'numeric' }));
pon('mes', `${fmt({ weekday: 'long' })}, ${fmt({ month: 'long' })} ${fmt({ year: 'numeric' })}`);
pon('hora', fmt({ hour: 'numeric', minute: '2-digit', hour12: true }));
pon('lugar', D.lugar || 'Lugar por confirmar'); pon('direccion', D.direccion);
pon('vestimenta', D.vestimenta); pon('reservados', D.reservados); pon('regalo', D.regalo);
for (const m of ['mapa', 'waze']) if (D[m]) $('#' + m).href = D[m]; else $('#' + m).hidden = true;
let li = 0;
$('h1').setAttribute('aria-label', D.nombre.join(' '));
['.n1', '.n2'].forEach((s, k) => { const e = $(s); e.setAttribute('aria-hidden', 'true');
  for (const c of D.nombre[k] || '') { const i = document.createElement('i'); i.textContent = c; i.style.setProperty('--i', li++); e.append(i); } });
const palabras = D.carta.split(' ').map(w => { const s = document.createElement('span'); s.textContent = w; s.style.setProperty('--i', $$('#palabras span').length); $('#palabras').append(s, ' '); return s; });

/* ---------- La rosa: 16 imágenes 3D, de botón a flor abierta ---------- */
const N = 16, cv = $('#lienzo'), cx = cv.getContext('2d'), cuadros = new Array(N).fill(null);
const RADIO = 310 / 800, CORAZON = .455;     // radio de la flor abierta y altura de su centro dentro de la imagen
let grande = null, flor = 0, W, H, VH = 0, hueco = null, topes = [], alto = 1;
const NL = 24, lazos = new Array(NL).fill(null), lz = $('#lazo'), lx = lz.getContext('2d'); let lazoP = 0, lazoVisto = null;   // el lazo que se desata
const cargar = u => new Promise(ok => { const i = new Image(); i.onload = () => (i.decode ? i.decode().catch(() => {}) : Promise.resolve()).then(() => ok(i)); i.onerror = () => ok(null); i.src = u; });
(async () => {
  const uno = async i => { cuadros[i] = await cargar(`img/rosa_${String(Math.round(i * 31 / 15)).padStart(2, '0')}.webp`); };
  await uno(0);
  // primero unas pocas repartidas, para poder florecer aunque el internet sea lento; luego el resto
  const orden = [15, 4, 8, 11, 2, 6, 13]; for (let i = 1; i < N; i++) if (!orden.includes(i)) orden.push(i);
  const fila = async () => { while (orden.length) await uno(orden.shift()); };
  await Promise.all([fila(), fila(), fila(), fila()]);
  if (!quieto) await Promise.all([0, NL - 1].map(async i => { lazos[i] = await cargar(`img/lazo_${String(i).padStart(2, '0')}.webp`); lazoVisto = null; }));
  esc.bajar();
  grande = await cargar('img/rosa_grande.webp');
  if (quieto) return;
  // el lazo del pase de honor: primero uno de cada cuatro cuadros, luego los demás
  const cola = [...Array(NL).keys()].filter(i => !lazos[i]).sort((a, b) => (a % 4 > 0) - (b % 4 > 0) || a - b);
  const tira = async () => { while (cola.length) { const i = cola.shift(); lazos[i] = await cargar(`img/lazo_${String(i).padStart(2, '0')}.webp`); lazoVisto = null; } };
  await Promise.all([tira(), tira(), tira()]);
})();
const cercano = i => { for (let d = 0; d < N; d++) { if (cuadros[i - d]) return cuadros[i - d]; if (cuadros[i + d]) return cuadros[i + d]; } return null; };
function rosa(x, y, R, giro, b, a) {
  const S = R / RADIO, f = lim(b) * (N - 1), i = Math.floor(f), k = f - i;
  const pinta = (im, al) => { if (im && al > .01) { cx.globalAlpha = al; cx.drawImage(im, -S / 2, -S * CORAZON, S, S); } };
  cx.save(); cx.translate(x, y); cx.rotate(giro);
  if (grande && b > .985) pinta(grande, a); else { pinta(cercano(i), a); if (k > .02 && cuadros[i + 1]) pinta(cuadros[i + 1], a * k); }
  cx.restore(); cx.globalAlpha = 1;
}
for (let i = 0; i < 13; i++) { const e = document.createElement('img'); e.className = 'sobre'; e.alt = ''; e.src = `img/sobre_${i % 3}.webp`;
  const v = { w: 96 + (i * 37) % 70 + 'px', x: (i * 41) % 96 - 10 + '%', v: 1.1 + (i * 7 % 10) / 9, o: -((i * 3) % 10) / 12, r: ((i * 53) % 120 - 60) + 'deg' };
  for (const k in v) e.style.setProperty('--' + k, v[k]); $('.lluvia').append(e); }

/* ---------- La escalera: 190 imágenes 3D que avanzan con el scroll ----------
   Solo se tienen abiertas las cercanas (y una de cada 48), para no llenar la memoria del celular. */
const NE = 190, ec = $('#escalera'), ex = ec.getContext('2d'); let esc = null, paso = 0, vistoE = '', claroE = -1;
const red = navigator.connection || {}, salto = red.saveData ? 12 : /2g|3g/.test(red.effectiveType) ? 3 : 1;   // con pocos datos o red lenta se bajan menos imágenes
function peldanos(tipo) {
  const o = { tipo, datos: new Array(NE).fill(null), fotos: new Array(NE).fill(null), abriendo: new Set() };
  const cola = [...Array(NE).keys()].filter(i => quieto ? i === 36 || i === NE - 1 : i % salto === 0 || i === NE - 1);
  const nivel = i => i === 0 || i === NE - 1 ? 0 : i % 24 === 0 ? 1 : i % 12 === 0 ? 2 : i % 6 === 0 ? 3 : i % 3 === 0 ? 4 : 5; cola.sort((a, b) => nivel(a) - nivel(b) || a - b);
  const otra = new Set(), url = i => `img/escalera/${tipo}_${String(i).padStart(3, '0')}.webp`;
  const uno = async i => { try { const r = await fetch(url(i)); if (!r.ok) throw 0; o.datos[i] = await r.blob(); } catch { o.datos[i] = await cargar(url(i)); }
    if (!o.datos[i] && !otra.has(i)) { otra.add(i); await espera(1500); cola.push(i); } };
  const fila = async () => { while (cola.length && esc === o) await uno(cola.shift()); };
  o.bajar = () => Promise.all([...Array(6)].map(fila));
  return o;
}
const fija = i => i % 48 === 0 || i === NE - 1 || quieto;
function abrirCerca(o, c, baja) {
  const ade = baja ? 10 : 3, atr = baja ? 3 : 10, abrir = i => {
    if (i < 0 || i >= NE || o.fotos[i] || !o.datos[i] || o.abriendo.has(i) || o.abriendo.size > 4) return;
    o.abriendo.add(i); (window.createImageBitmap ? createImageBitmap(o.datos[i]) : Promise.reject()).catch(() => { const d = o.datos[i]; if (!(d instanceof Blob)) return d; const u = URL.createObjectURL(d); return cargar(u).finally(() => URL.revokeObjectURL(u)); })
      .then(b => { o.abriendo.delete(i); if (o !== esc) { b && b.close && b.close(); return; } if (!b) { o.datos[i] = null; return; } o.fotos[i] = b; vistoE = ''; }); };
  for (let i = 0; i < NE; i++) if (o.fotos[i] && !fija(i) && (i > c + ade + 2 || i < c - atr - 2)) { o.fotos[i].close && o.fotos[i].close(); o.fotos[i] = null; }
  for (let d = 0; d <= 10; d++) { if (d <= ade) abrir(c + d); if (d <= atr) abrir(c - d); }
  for (let i = 0; i < NE; i++) if (fija(i)) abrir(i);
}
const cercaE = i => { for (let d = 0; d < NE; d++) { if (esc.fotos[i - d]) return esc.fotos[i - d]; if (esc.fotos[i + d]) return esc.fotos[i + d]; } return null; };
ec.addEventListener('contextrestored', () => { vistoE = ''; });   // si el celular borra el lienzo por memoria, se vuelve a pintar
function bajarEscalera(y, k) {
  const t2 = topes[1].y, p = avance('carta', y), q = avance('corazon', y);
  const a = lim((y - (t2 - VH * .5)) / (VH * .25)) * (1 - lim((q - .3) / .08));
  if (a !== claroE) { claroE = a; ec.style.opacity = a.toFixed(3); ec.style.visibility = a ? 'visible' : 'hidden'; }
  const meta = quieto ? (p > .78 ? NE - 1 : 36) : lim(p / .94) * (NE - 1);
  const falta = meta - paso; paso = quieto ? meta : mez(paso, meta, k);
  if (y < t2 - VH * 1.6 || q > .5) { esc.fotos.forEach((f, j) => { if (f) { f.close && f.close(); esc.fotos[j] = null; } }); return; }
  abrirCerca(esc, Math.round(paso), falta >= 0); if (!a) return;
  // en movimiento se funden dos imágenes vecinas; al detenerse queda una sola, nítida
  let i = Math.floor(paso), f = Math.abs(falta) < .15 ? Math.round(paso - i) : Math.round((paso - i) * 8) / 8; if (f === 1) { i++; f = 0; }
  const im = esc.fotos[i] || cercaE(i), im2 = f && esc.fotos[i] && esc.fotos[i + 1], v = i + '/' + (im2 ? f : 0); if (vistoE === v || !im) return; vistoE = v;
  const w = ec.width, h = ec.height, pinta = (m, a) => { const z = Math.max(w / m.width, h / m.height); ex.globalAlpha = a; ex.drawImage(m, (w - m.width * z) / 2, (h - m.height * z) / 2, m.width * z, m.height * z); };
  pinta(im, 1); if (im2) pinta(im2, f);
  if (quieto && ec.animate) ec.animate([{ opacity: .2 }, { opacity: a }], 300);
}

/* ---------- Pétalos sueltos: 2 pétalos × 12 giros, y una copia desenfocada para los cercanos ---------- */
const petalos = {};
cargar('img/petalos.webp').then(im => { petalos.nitido = im; }); cargar('img/petalos_cerca.webp').then(im => { petalos.cerca = im; });

/* ---------- Escenas ligadas al scroll ---------- */
const secs = $$('main section');
function medir() {
  const w = innerWidth, q = Math.min(devicePixelRatio || 1, w > 900 ? 1.25 : 2);
  // la barra del navegador del celular aparece y desaparece: ese cambio pequeño de alto se ignora
  if (w !== W || Math.abs(innerHeight - VH) > 120) VH = innerHeight;
  W = w; H = cv.clientHeight || VH;
  const cw = Math.round(W * q), ch = Math.round(H * q);
  if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; }
  cx.setTransform(q, 0, 0, q, 0, 0);
  const qe = Math.min(q, 1.7), ew = Math.round(W * qe), eh = Math.round(H * qe); if (ec.width !== ew || ec.height !== eh) { ec.width = ew; ec.height = eh; vistoE = ''; }
  const tipo = fase === 'puerta' && esc ? esc.tipo : W / H > .85 ? 'h' : 'v'; if (!esc || esc.tipo !== tipo) { const v = esc; esc = peldanos(tipo); vistoE = ''; if (v) { v.fotos.forEach(f => f && f.close && f.close()); esc.bajar(); } }
  topes = secs.map(s => ({ s, id: s.id, y: s.offsetTop, h: s.offsetHeight })); alto = document.documentElement.scrollHeight - innerHeight;
  // si giran el celular a mitad de la bajada, sigue hacia el punto nuevo
  if (escena3d && !TRAMOS.some(([id, p]) => Math.abs(punto(id, p) - destino) < 3)) { const s = escena3d; viaje++; escena3d = 0; destino = null; if (!tramo(s) && s > 0) scrollTo(0, punto('corazon', .95)); }
  if (fase === 'puerta') { // espacio libre entre el nombre y el formulario
    const a = $('.p-arriba').getBoundingClientRect(), b = $('.p-abajo').getBoundingClientRect(), lado = b.left > a.right;
    hueco = lado ? { x: (a.right + b.left) / 2, y: VH / 2, R: Math.min((b.left - a.right) / 2, VH * .42) } : { x: W / 2, y: (a.bottom + b.top) / 2, R: Math.min((b.top - a.bottom) / 2 * .9, W * .42) }; }
}
let digitos = 0, fase = 'puerta', ultimoY = 0, vel = 0, est = null;
addEventListener('resize', medir); new ResizeObserver(medir).observe($('main')); document.fonts && document.fonts.ready.then(medir);
const hojas = [...Array(quieto ? 0 : 13)].map((_, i) => { const z = i < 2 ? 2 : i < 7 ? 0 : 1; return { x: Math.random(), y: Math.random(), z, s: z === 2 ? 120 : z ? 34 : 50, v: z === 2 ? 1.5 : z ? .45 : .8, g: Math.random() * 6, f: Math.random() * 12, vf: .05 + Math.random() * .06, p: i % 2 }; });
const avance = (id, y) => { const t = topes.find(o => o.id === id); return (y - t.y) / Math.max(1, t.h - VH); };

function escena(y) {
  const M = Math.min(W, H), ancho = W >= 900 || (W > VH && VH <= 480);
  if (fase === 'puerta') return { x: hueco.x / W, y: hueco.y / H, R: hueco.R, a: 1, ap: Math.round(digitos / 10 * .74 * (N - 1)) / (N - 1) };
  if (fase === 'flor') return { x: .5, y: .5, R: M * .62, a: 1, ap: 1 };
  const p1 = lim(avance('portada', y)), p2 = lim(avance('carta', y)), p3 = avance('corazon', y), t2 = topes[1].y, t3 = topes[2].y;
  const fin = lim((y - (alto - VH * 1.1)) / VH);
  if (fin > 0) return { x: .5, y: mez(1.2, ancho ? .37 : .4, suave(fin)), R: M * (ancho ? .33 : .46), a: 1, ap: fin };
  if (y < t2) { const k = suave(lim((y - (t2 - VH)) / VH)); return { x: ancho ? .82 : .5, y: ancho ? .52 : mez(.76, 1.5, k), R: M * mez(.52, .5, k) * (1 + p1 * .1), a: 1 - k, ap: 1 }; }
  // al pie de la escalera la rosa nace dentro del arco y se abre
  if (y < t3) { const k = suave(lim((y - (t3 - VH)) / VH)), n = lim((p2 - .84) / .16); return { x: .5, y: mez(ARCO, .5, k), R: M * mez(mez(.1, ancho ? .2 : .3, suave(n)), .5, k), a: lim(n * 5), ap: n }; }
  if (p3 > .52) return { x: .5, y: 1.2, R: M * .46, a: 0, ap: 0 };
  const z = quieto ? 0 : lim(p3 / .5), R = M * .5 * Math.pow(Math.hypot(W, H) * 2.4 / M, z * z);
  return { x: .5, y: .5, R, a: 1 - lim((p3 - .4) / .1), ap: 1 };
}
const ARCO = .46;   // altura del centro del arco en la última imagen
let total = -1; const fondos = $$('.fondo'), hilo = $('#tallo i'), capullo = $('#tallo b');
const M2 = () => Math.hypot(W, H) * 1.8;
function desatar(y, k) {
  const o = topes.find(t => t.id === 'honor'); if (!o || y < o.y - VH || y > o.y + o.h) return;
  const p = lim((y - o.y + VH * .5) / (o.h - VH * .5)); lazoP = mez(lazoP, lim((p - .29) / .33), k);
  const q = Math.round(lazoP * (NL - 1)); let im = null;
  for (let d = 0; d < NL && !im; d++) im = lazos[q - d] || lazos[q + d];
  if (im && im !== lazoVisto) { lazoVisto = im; lx.clearRect(0, 0, lz.width, lz.height); lx.drawImage(im, 0, 0, lz.width, lz.height); }
}
let antes = 0;
function cuadro(ahora) {
  const dt = Math.min(50, ahora - antes) / 16.7; antes = ahora;
  const y = scrollY; vel = mez(vel, y - ultimoY, .15); ultimoY = y;
  if (fase === 'dentro') {
    for (const o of topes) if (y > o.y - VH && y < o.y + o.h) {
      // las escenas empiezan un poco antes de fijarse, para que nada quede vacío
      const p = o.id === 'portada' || o.id === 'carta' || o.id === 'corazon' ? (y - o.y) / (o.h - VH) : (y - o.y + VH * .5) / (o.h - VH * .5);
      o.s.style.setProperty('--p', lim(p).toFixed(4));
    }
    $('.leyenda').classList.toggle('ya', avance('carta', y) > .17);
    document.body.classList.toggle('noche', y > topes[1].y - VH * .4);
    marcar(y); rotular(y);
    const t = lim(y / alto); if (t !== total) { total = t; fondos.forEach(f => { f.style.transform = `translate3d(0,${Math.round(-t * VH * .05)}px,0)`; });
      hilo.style.transform = `scaleY(${t.toFixed(4)})`; capullo.style.transform = `translateY(${(t * VH * .56).toFixed(1)}px) rotate(45deg)`; }
  }
  const m = escena(y); if (!est) est = { ...m };
  if (fase === 'dentro' && !m.a) Object.assign(m, { x: est.x, y: est.y, R: est.R, ap: est.a < .02 ? m.ap : flor });   // se va sin cruzar la pantalla
  if (est.a < .02 || (est.R > M2() && m.a === 0)) { est = { ...m, a: Math.min(est.a, m.a) }; flor = m.ap; }
  const k = quieto ? 1 : 1 - Math.pow(.86, dt);
  for (const q of ['x', 'y', 'a']) est[q] = mez(est[q], m[q], k);
  est.R = Math.exp(mez(Math.log(est.R), Math.log(m.R), k));
  flor = mez(flor, m.ap, quieto ? 1 : 1 - Math.pow(.94, dt));
  if (fase === 'dentro') bajarEscalera(y, 1 - Math.pow(.82, dt));
  if (fase === 'dentro' && !quieto) desatar(y, 1 - Math.pow(.8, dt));
  cx.clearRect(0, 0, W, H);
  const giro = quieto ? 0 : Math.sin(ahora * .00035) * .035 + Math.min(y, 6000) * .00005;
  if (est.a > .01 && est.y * H - est.R * 1.3 < H) rosa(est.x * W, est.y * H, est.R, giro, flor, est.a);
  const conTexto = fase === 'dentro' && !(avance('corazon', y) > -.1 && avance('corazon', y) < .45);
  for (const h of hojas) {
    h.y += (h.v + vel * .05 * h.v) / H * dt * 1.5; h.x += Math.sin(ahora * .0005 + h.g) * .0007 * dt; h.f = (h.f + h.vf * dt) % 12;
    if (h.y > 1.12) { h.y = -.12; h.x = Math.random(); } if (h.y < -.13) h.y = 1.11;
    const im = h.z === 2 ? petalos.cerca : petalos.nitido; if (!im) continue;
    // sobre la franja del texto se desvanecen, para que se lea limpio
    const borde = conTexto ? mez(0, 1, suave(lim((Math.abs(h.x - .5) - .3) / .14))) : 1, L = im.height / 2;
    cx.save(); cx.translate(h.x * W, h.y * H); cx.rotate(h.g + ahora * .0001 * h.v); cx.globalAlpha = (h.z === 2 ? .55 : .9) * borde;
    cx.drawImage(im, Math.floor(h.f) * L, h.p * L, L, L, -h.s / 2, -h.s / 2, h.s, h.s); cx.restore(); }
  requestAnimationFrame(cuadro);
}

/* ---------- Barra de botones: lleva a cada parte, en el punto donde ya se ve completa ---------- */
const irA = $$('#barra button');
let viaje = 0, destino = null, escena3d = 0;   // escena3d: 1 bajando la escalera, -1 subiendo
const parar = e => { if (escena3d || e.target.closest && e.target.closest('#barra, #sigue')) return; viaje++; destino = null; };
for (const e of ['wheel', 'touchstart', 'keydown', 'pointerdown', 'touchmove']) addEventListener(e, parar, { passive: true });
// recorre la página sola; si la persona toca o desliza, se detiene
const viajar = (a, ms, ritmo = suave, sentido = 0) => new Promise(ok => { const id = ++viaje, de = scrollY, t0 = performance.now(); destino = a; escena3d = sentido;
  const fin = ok; ok = v => { if (id === viaje) escena3d = 0; fin(v); };
  if (quieto) { scrollTo(0, a); destino = null; return ok(true); }
  let van = 0, ant = t0;   // si el celular se pausa (llamada, otra aplicación), sigue donde iba
  (function paso(t) { if (id !== viaje) return ok(false); van += lim(t - ant, 0, 250); ant = t; const k = lim(van / ms); scrollTo(0, de + (a - de) * ritmo(k)); if (k < 1) return requestAnimationFrame(paso); destino = null; ok(true); })(t0); });
const punto = (id, p) => { const t = topes.find(o => o.id === id); return Math.round(t.y + (t.h - VH) * p); };
const enfocar = id => { const h = $('#' + id).querySelector('h1, .dentro h2, h2, .para'); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); } };
irA.forEach(b => b.addEventListener('click', async () => {
  const id = b.dataset.ir, fin = punto(id, b.dataset.p); enfocar(id);
  // al pase se llega con el lazo puesto, y se desata solo
  if (id === 'honor' && !quieto) { if (await viajar(punto(id, 0), 900)) await viajar(fin, 3000); } else viajar(fin, 1000);
}));

/* ---------- Botón Siguiente: una parte por toque, para quien no quiere deslizar ---------- */
const PASOS = [['portada', 0], ['carta', .5], ['corazon', .95], ['honor', 0], ['honor', .95], ['fiesta', .8], ['vestir', .7], ['sobres', .5], ['respuesta', .5]].filter(([id, p]) => !(quieto && id === 'honor' && p));
const sigue = $('#sigue'); let rotulo = '';
const proximo = y => PASOS.find(([id, p]) => punto(id, p) > y + VH * .1);
const anunciar = id => { if (id === 'respuesta') return enfocar(id); const s = $('#' + id); $('#voz').textContent = id === 'carta' ? s.querySelector('.para').textContent + '. ' + D.carta : s.querySelector('h1, .dentro h2, h2, .para').textContent; };
sigue.addEventListener('click', e => { if (e.detail > 1) return; if (enTramo() || escena3d) { tramo(1); return; } const n = proximo(destino ?? scrollY); if (!n) return;
  viajar(punto(...n), n[0] === 'honor' && n[1] ? 3000 : 1000).then(ok => { if (ok) anunciar(n[0]); }); });
/* ---------- La bajada va sola y a su ritmo: un gesto la inicia y no se puede acelerar ----------
   Solo de la portada a la cuenta regresiva; de ahí en adelante el scroll es el normal. */
const parejo = k => { const e = .16, v = 1 / (1 - e); return k < e ? v * k * k / (2 * e) : k > 1 - e ? 1 - v * (1 - k) * (1 - k) / (2 * e) : v * (k - e / 2); };   // arranca y frena suave, velocidad pareja
const TRAMOS = [['portada', 0, 0], ['carta', .5, 4200], ['corazon', .95, 5200]];
const enTramo = (s = 1) => fase === 'dentro' && !quieto && topes.length > 2 && scrollY < punto('corazon', .95) + (s < 0 ? VH * .1 : -3);
function tramo(s) {
  if (escena3d === s) return true;
  const y = Math.max(0, scrollY), m = TRAMOS.map(([id, p]) => punto(id, p)), i = s > 0 ? m.findIndex(v => v > y + 3) : m.slice(0, -1).filter(v => v < y - 3).length - 1;
  if (i < 0) return false;
  const a = s > 0 ? i - 1 : i, parte = Math.abs(m[i] - y) / (m[a + 1] - m[a]);
  viajar(m[i], Math.max(900, TRAMOS[a + 1][2] * parte * (s > 0 ? 1 : .6)), parejo, s).then(ok => { if (ok && s > 0) anunciar(TRAMOS[i][0]); });
  return true;
}
let dedo = null, rueda = 0, frenada = false, llegada = 0;
addEventListener('touchstart', e => { dedo = e.touches.length === 1 ? { y: e.touches[0].clientY, x: e.touches[0].clientX, hecho: false, dentro: enTramo(-1), min: e.target.closest('#mini, #barra, #sigue') ? 24 : 8 } : null; }, { passive: true });
addEventListener('touchmove', e => {
  if (!dedo || !dedo.dentro || e.touches.length > 1 || window.visualViewport && visualViewport.scale > 1.01) return;
  const d = dedo.y - e.touches[0].clientY; if (d < 0 && scrollY < 4 && !escena3d) return;
  if (!dedo.hecho && !escena3d && d > 0 && !enTramo() || !e.cancelable) { dedo.dentro = false; return; }
  e.preventDefault();
  if (!dedo.hecho && Math.abs(d) > dedo.min && Math.abs(d) > Math.abs(dedo.x - e.touches[0].clientX)) { dedo.hecho = true; tramo(Math.sign(d)); }
}, { passive: false });
addEventListener('wheel', e => {
  if (e.ctrlKey || !e.deltaY) return;
  const t = performance.now(), seguida = t - rueda < 200; rueda = t; if (escena3d) llegada = t;
  // el impulso que sobra de un gesto no inicia otro tramo ni pasa de largo
  if (!escena3d && !(frenada && seguida && t - llegada < 900)) { frenada = false; if (!enTramo(Math.sign(e.deltaY))) return; }
  if (e.deltaY < 0 && scrollY < 4 && !escena3d) return;
  e.preventDefault(); if (frenada && !escena3d) return;
  frenada = true; tramo(Math.sign(e.deltaY));
}, { passive: false });
addEventListener('keydown', e => {
  const s = { ArrowDown: 1, PageDown: 1, End: 1, ' ': e.shiftKey ? -1 : 1, ArrowUp: -1, PageUp: -1, Home: -1 }[e.key];
  if (!s || e.ctrlKey || e.metaKey || e.altKey || !enTramo(s) && !escena3d || e.key === ' ' && e.target.closest('button, a') || e.target.closest('input, textarea, dialog')) return;
  if (tramo(s)) e.preventDefault();
});

function rotular(y) { const n = proximo(y), r = !n ? '' : n[0] === 'honor' && n[1] ? 'Soltar el lazo' : 'Siguiente'; if (r === rotulo) return; rotulo = r;
  sigue.classList.toggle('fin', !r); if (r) sigue.firstElementChild.textContent = r; }
let parte = '';
function marcar(y) {
  const o = topes.filter(t => y >= t.y - VH * .5).pop(), id = !o ? '' : o.id === 'carta' || o.id === 'corazon' ? 'portada' : o.id; if (id === parte) return; parte = id;
  irA.forEach(b => b.dataset.ir === id ? b.setAttribute('aria-current', 'true') : b.removeAttribute('aria-current'));
}

/* ---------- Base de invitados (Supabase): si no contesta en 12 s, se da por caída ---------- */
const B = D.base || {}, hayBase = !!(B.url && B.clave);
async function rpc(nombre, datos) {
  const corte = new AbortController(), t = setTimeout(() => corte.abort(), 12000);
  try {
    const r = await fetch(`${B.url.replace(/\/+$/, '')}/rest/v1/rpc/${nombre}`, { method: 'POST', cache: 'no-store', signal: corte.signal, headers: { apikey: B.clave, 'Content-Type': 'application/json' }, body: JSON.stringify(datos) });
    const j = await r.json().catch(() => null);
    if (r.status === 429 || j?.message === 'espera') throw Error('espera');
    if (!r.ok || typeof j?.ok !== 'boolean') throw Error('base ' + r.status);
    return j;
  } finally { clearTimeout(t); }
}

/* ---------- Entrada: la lista está en la base; aquí no hay datos de nadie ---------- */
const AVISOS = { noesta: 'Ese número no está en la lista. Revísalo o pregúntale a quien te invitó.',
  espera: 'Hubo muchos intentos. Espera un momento y vuelve a tocar Entrar.',
  sinred: 'No pudimos comprobar tu número. Revísalo, mira tu internet e intenta otra vez.',
  abrir: 'No se pudo abrir. Recarga la página e intenta otra vez.' };
async function identificar(tel) {
  if (!hayBase) throw Error('abrir');
  let r; try { r = await rpc('entrar', { p_celular: tel }); } catch (e) { console.warn(e); throw Error(e.message === 'espera' ? 'espera' : 'sinred'); }
  if (!r.ok) throw Error('noesta');
  return { n: r.nombre, c: r.cupos, va: r.va, avisar: r.avisar };
}
const cel = $('#cel'), msg = $('#p-msg');
const limpio = v => { let d = v.replace(/\D/g, ''); if (d.length > 10 && d.startsWith('57')) d = d.slice(2); return d.slice(0, 10); };
cel.value = '';
cel.addEventListener('input', () => { const d = limpio(cel.value); cel.value = [d.slice(0, 3), d.slice(3, 6), d.slice(6)].filter(Boolean).join(' '); digitos = d.length; msg.textContent = ''; });
$('#puerta').addEventListener('submit', async e => {
  e.preventDefault(); if (fase !== 'puerta') return;
  const d = limpio(cel.value), b = $('#puerta button');
  if (d.length !== 10) { msg.textContent = 'Faltan números: son 10 dígitos.'; cel.focus(); return; }
  despertar(); b.disabled = true; b.textContent = 'Buscando tu nombre…'; msg.textContent = '';
  try { invitado = { ...await identificar(d), tel: d }; } catch (err) { msg.textContent = AVISOS[err.message] || AVISOS.abrir; }
  b.disabled = false; b.textContent = 'Entrar';
  if (!invitado) return;
  if (invitado.va != null) { marcarRespuesta(invitado.va); agradecer(YA[invitado.va]); }
  pon('invitado', invitado.n); pon('invitadoCorto', invitado.n.split(' ')[0]);
  const n = invitado.c || 1; pon('cuposNum', n); pon('cuposTxt', n === 1 ? 'cupo reservado' : 'cupos reservados');
  cel.blur(); fase = 'flor'; document.body.classList.add('floreciendo'); sonar(true);
  await espera(quieto ? 50 : 1500);
  $('main').inert = false; document.body.classList.remove('cerrada'); scrollTo(0, 0); medir(); fase = 'dentro'; document.body.classList.add('abierta'); $('h1').focus({ preventScroll: true });
});
history.scrollRestoration = 'manual';

/* ---------- Cuenta regresiva ---------- */
function contar() { const r = Math.max(0, cuando - Date.now()) / 1000; $('#d').textContent = Math.floor(r / 86400);
  $('#h').textContent = Math.floor(r / 3600) % 24; $('#m').textContent = Math.floor(r / 60) % 60; $('#s').textContent = Math.floor(r) % 60;
  if (!r) $('#corazon h2').textContent = 'Llegó el día'; }
contar(); setInterval(contar, 1000);

/* ---------- Música ---------- */
let audio, suena = false;
// el iPhone solo deja sonar si se pide en el mismo toque: arranca muda y luego se oye desde el principio
function despertar() { if (audio) return; audio = new Audio(D.musica); audio.loop = true; audio.volume = .7; audio.muted = true; audio.play().catch(() => {}); }
function sonar(si) { despertar(); suena = si;
  if (audio.muted) { audio.muted = false; audio.currentTime = 0; }
  si ? audio.play().catch(() => { if (suena) sonarNo(); }) : audio.pause();
  document.body.classList.toggle('sonando', si); $('#mini').setAttribute('aria-pressed', si); }
function sonarNo() { suena = false; document.body.classList.remove('sonando'); $('#mini').setAttribute('aria-pressed', false); }
$('#mini').onclick = () => sonar(!suena);
document.addEventListener('visibilitychange', () => { if (document.hidden && suena) sonar(false); });

/* ---------- Calendario y respuesta ---------- */
$('#agenda').onclick = () => { const u = d => d.toISOString().replace(/[-:]|\.\d{3}/g, ''), n = D.nombre.join(' '), esc = s => s.replace(/[\\;,]/g, '\\$&');
  const t = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//XV//ES', 'BEGIN:VEVENT', 'UID:quince-' + D.fecha, 'DTSTAMP:' + u(new Date()), 'DTSTART:' + u(cuando), 'DTEND:' + u(new Date(+cuando + D.duracionHoras * 36e5)), 'SUMMARY:' + esc('Quince años de ' + n), 'LOCATION:' + esc([D.lugar, D.direccion].filter(Boolean).join(', ')), 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([t], { type: 'text/calendar' })); a.download = 'quince.ics'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); };
const YA = { true: 'Ya nos dijiste que sí asistirás. Si algo cambia, toca la otra opción.',
  false: 'Ya nos dijiste que no podrás ir. Si cambias de idea, toca «Asistiré».' };
const HECHO = { true: 'Quedó guardado: ahí estarás. Te esperamos con mucho cariño.',
  false: 'Quedó guardado: no podrás ir. Te vamos a extrañar mucho.' };
const elige = $('.elige'), rmsg = $('#r-msg'), opciones = $$('.elige button'); let guardando = false;
const boton = si => opciones.find(b => b.dataset.r === (si ? 'si' : 'no'));
// marca solo lo que la base confirmó
function marcarRespuesta(va) { elige.classList.add('dada'); opciones.forEach(b => b.setAttribute('aria-pressed', b === boton(va))); }
// tarjeta de gracias: solo cuando la base confirmó; el WhatsApp es un aviso aparte y lo envía el invitado
function agradecer(texto) {
  const c = invitado.avisar, a = $('#avisar'); $('#gracias').classList.add('lista'); rmsg.textContent = texto; a.hidden = !c; if (!c) return;
  a.textContent = `Avisarle a ${c.nombre} por WhatsApp`;
  a.href = `https://wa.me/57${c.celular}?text=` + encodeURIComponent(`Hola, ${c.nombre}. Soy ${invitado.n}. ${invitado.va ? 'Sí asistiré' : 'No podré asistir'} a los quince de ${[].concat(D.nombre).join(" ")}.`);
}
function fallo(texto, si) { const b = document.createElement('button'); b.type = 'button'; b.className = 'enlace'; b.textContent = 'Reintentar';
  b.onclick = () => { boton(si).focus({ preventScroll: true }); responder(si); }; rmsg.replaceChildren(texto, b); }
async function responder(si) {
  if (guardando) return;
  if (!hayBase) { rmsg.textContent = 'La confirmación aún no está disponible. Tu respuesta no se guardó.'; return; }
  $('#gracias').classList.remove('lista'); $('#avisar').hidden = true;
  guardando = true; opciones.forEach(b => b.setAttribute('aria-disabled', 'true')); rmsg.textContent = 'Guardando…';
  try {
    const r = await rpc('responder', { p_celular: invitado.tel, p_va: si });
    if (r.ok) { invitado.va = r.va; marcarRespuesta(r.va); agradecer(HECHO[r.va]); }
    else rmsg.textContent = 'No se guardó: tu número no aparece en las confirmaciones. Avísale a quien te invitó.';
  } catch (e) { console.warn(e);
    // sin respuesta no se sabe qué quedó guardado: no se marca ninguna
    if (e.message !== 'espera') { invitado.va = null; elige.classList.remove('dada'); opciones.forEach(b => b.setAttribute('aria-pressed', 'false')); }
    fallo(e.message === 'espera' ? 'Aún no se guardó: hubo muchos intentos. Espera un momento.' : 'No pudimos confirmar que se guardara. Revisa tu internet.', si); }
  guardando = false; opciones.forEach(b => b.removeAttribute('aria-disabled'));
}
opciones.forEach(b => b.onclick = () => responder(b.dataset.r === 'si'));

medir(); requestAnimationFrame(cuadro);
})();
