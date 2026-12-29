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
if (D.mapa) $('#mapa').href = D.mapa; else $('#mapa').hidden = true;
let li = 0;
$('h1').setAttribute('aria-label', D.nombre.join(' '));
['.n1', '.n2'].forEach((s, k) => { const e = $(s); e.setAttribute('aria-hidden', 'true');
  for (const c of D.nombre[k] || '') { const i = document.createElement('i'); i.textContent = c; i.style.setProperty('--i', li++); e.append(i); } });
const palabras = D.carta.split(' ').map(w => { const s = document.createElement('span'); s.textContent = w; $('#palabras').append(s, ' '); return s; });

/* ---------- La rosa ---------- */
const N = 38, cv = $('#lienzo'), cx = cv.getContext('2d');
const abre = new Array(N).fill(0);           // apertura de cada pétalo
const tono = (a, b, t) => `rgb(${a.map((v, i) => Math.round(mez(v, b[i], t)))})`;
const petalo = [...Array(N)].map((_, i) => { const t = i / (N - 1); return {
  t, ang: i * 2.39996, j: Math.sin(i * 7.3) * .5,
  base: tono([34, 5, 12], [104, 18, 36], t), medio: tono([92, 14, 32], [176, 78, 88], t), borde: tono([150, 36, 56], [226, 176, 172], t) }; });
// Cada pétalo se dibuja una sola vez en su propia imagen; luego solo se mueve y se escala.
const L0 = 230, sello = petalo.map(p => {
  const w0 = L0 * (.13 + .36 * p.t) / (.17 + .32 * p.t), s = document.createElement('canvas'), ox = L0 * .5, oy = w0 * 1.05;
  s.width = Math.ceil(L0 * 1.75); s.height = Math.ceil(w0 * 2.1);
  const c = s.getContext('2d'), l = L0, w = w0; c.translate(ox, oy);
  const forma = k => { c.beginPath(); c.moveTo(-l * .35, 0);
    c.bezierCurveTo(-l * .1, -w * 1.05 * k, l * .75 * k, -w * 1.15 * k, l * k, -w * .32);
    c.quadraticCurveTo(l * (1.1 + p.j * .08) * k, 0, l * k, w * .36);
    c.bezierCurveTo(l * .72 * k, w * 1.15 * k, -l * .1, w * 1.05 * k, -l * .35, 0); };
  forma(1.04); c.fillStyle = 'rgba(74,10,24,.4)'; c.fill(); forma(1);
  const g = c.createRadialGradient(-l * .2, 0, l * .1, l * .1, 0, l * 1.12);
  g.addColorStop(0, p.base); g.addColorStop(.62, p.medio); g.addColorStop(1, p.borde);
  c.fillStyle = g; c.fill(); c.lineWidth = 2.5; c.strokeStyle = p.borde; c.globalAlpha = .75; c.stroke();
  return { s, ox, oy, w0 };
});
function rosa(c, x, y, R, giro, ap) {
  const lejania = Math.hypot(W || 0, H || 0) / 2;
  for (let i = N - 1; i >= 0; i--) {
    const p = petalo[i], q = sello[i], a = typeof ap === 'number' ? ap : ap[i];
    const d = R * (.02 + .5 * Math.pow(p.t, .85)) * mez(.3, 1, a) * .55, w = R * (.13 + .36 * p.t) * mez(.62, 1, a), l = R * (.17 + .32 * p.t) * mez(.72, 1, a);
    if (lejania && R > lejania * 1.5 && d - l * .5 > lejania) continue;   // fuera de la pantalla
    c.save(); c.translate(x, y); c.rotate(p.ang + giro + p.j * .2 + (1 - a) * .7); c.translate(d, 0); c.scale(l / L0, w / q.w0);
    c.drawImage(q.s, -q.ox, -q.oy); c.restore();
  }
}
let W, H, topes = [], alto = 1;
{ const s = document.createElement('canvas'); s.width = s.height = 360; rosa(s.getContext('2d'), 180, 180, 205, .4, 1);
  const u = s.toDataURL(); $$('.vinilo img,.rosa-img').forEach(i => { i.src = u; });
  const cols = ['#EBD3CD', '#C98E8E', '#8C1A30', '#F7EAE5'];
  for (let i = 0; i < 13; i++) { const e = document.createElement('div'); e.className = 'sobre';
    const v = { w: 74 + (i * 37) % 62 + 'px', x: (i * 41) % 96 - 6 + '%', v: 1.1 + (i * 7 % 10) / 9, o: -((i * 3) % 10) / 12, r: ((i * 53) % 140 - 70) + 'deg', k: cols[i % 4] };
    for (const k in v) e.style.setProperty('--' + k, v[k]);
    const im = new Image(); im.src = u; im.alt = ''; e.append(im); $('.lluvia').append(e); } }

/* ---------- Escenas ligadas al scroll ---------- */
const secs = $$('main section');
function medir() {
  const q = Math.min(devicePixelRatio || 1, innerWidth > 900 ? 1.25 : 2); W = innerWidth; H = cv.clientHeight || innerHeight;
  cv.width = W * q; cv.height = H * q; cx.setTransform(q, 0, 0, q, 0, 0);
  topes = secs.map(s => ({ s, id: s.id, y: s.offsetTop, h: s.offsetHeight })); alto = document.documentElement.scrollHeight - innerHeight;
}
addEventListener('resize', medir); new ResizeObserver(medir).observe($('main'));
let digitos = 0, fase = 'puerta', zoom = 0, ultimoY = 0, vel = 0, est = null;
const hojas = [...Array(quieto ? 0 : 16)].map((_, i) => ({ x: Math.random(), y: Math.random(), s: 6 + Math.random() * 9, v: .3 + Math.random() * .6, g: Math.random() * 6, c: i % 3 ? '#C98E8E' : '#8C1A30' }));
const avance = (id, y) => { const t = topes.find(o => o.id === id); return (y - t.y) / Math.max(1, t.h - innerHeight); };

function escena(y) {
  const M = Math.min(W, H), ancho = W >= 900;
  if (fase === 'puerta') return { x: .5, y: .47, R: M * .4, a: 1, ap: null };
  if (fase === 'flor') return { x: .5, y: .5, R: M * .62, a: 1, ap: 1 };
  const p1 = lim(avance('portada', y)), p2 = lim(avance('carta', y)), p3 = avance('corazon', y), t2 = topes[1].y, t3 = topes[2].y;
  const fin = lim((y - (alto - innerHeight * 1.1)) / innerHeight);
  if (fin > 0) return { x: .5, y: mez(1.2, .4, suave(fin)), R: M * .46, a: 1, ap: fin };
  if (y < t2) { const k = suave(lim((y - (t2 - innerHeight)) / innerHeight)); return { x: ancho ? .74 : .5, y: ancho ? .52 : mez(.76, 1.08, k), R: M * mez(.52, .5, k) * (1 + p1 * .1), a: 1, ap: 1 }; }
  if (y < t3) { const k = suave(lim((y - (t3 - innerHeight)) / innerHeight)); return { x: ancho ? mez(.74, .5, k) : .5, y: ancho ? .5 : mez(1.08 - p2 * .06, .5, k), R: M * .5, a: 1, ap: mez(1, .85, k) }; }
  const z = lim(p3 / .5), R = M * .5 * Math.pow(Math.hypot(W, H) * 4 / M, z * z);
  return { x: .5, y: .5, R, a: 1 - lim((p3 - .42) / .14), ap: 1 };
}
let antes = 0;
function cuadro(ahora) {
  const dt = Math.min(50, ahora - antes) / 16.7; antes = ahora;
  const y = scrollY; vel = mez(vel, y - ultimoY, .15); ultimoY = y;
  if (fase === 'dentro') {
    for (const o of topes) if (y > o.y - innerHeight && y < o.y + o.h) {
      // las escenas empiezan un poco antes de fijarse, para que nada quede vacío
      const p = o.id === 'portada' || o.id === 'carta' || o.id === 'corazon' ? (y - o.y) / (o.h - innerHeight) : (y - o.y + innerHeight * .5) / (o.h - innerHeight * .5);
      o.s.style.setProperty('--p', lim(p).toFixed(4));
    }
    const pc = lim(avance('carta', y) * 1.25); palabras.forEach((s, i) => s.classList.toggle('ya', i < pc * palabras.length));
    document.body.classList.toggle('noche', avance('corazon', y) > .4);
    document.documentElement.style.setProperty('--total', lim(y / alto).toFixed(4));
  }
  const m = escena(y); if (!est) est = { ...m };
  const k = quieto ? 1 : 1 - Math.pow(.86, dt);
  for (const q of ['x', 'y', 'a']) est[q] = mez(est[q], m[q], k);
  est.R = Math.exp(mez(Math.log(est.R), Math.log(m.R), k));
  for (let i = 0; i < N; i++) {
    const meta = m.ap === null ? (i >= N - 10 ? (N - 1 - i < digitos ? 1 : 0) : digitos / 10 * .8) : m.ap;
    abre[i] = mez(abre[i], meta, quieto ? 1 : 1 - Math.pow(.92, dt));
  }
  cx.clearRect(0, 0, W, H);
  if (est.a > .01 && est.y * H - est.R < H) { cx.globalAlpha = est.a; rosa(cx, est.x * W, est.y * H, est.R, (quieto ? 0 : ahora * .00004) + y * .0006, abre); cx.globalAlpha = 1; }
  for (const h of hojas) {
    h.y += (h.v + vel * .06) / H * dt * 1.4; h.x += Math.sin(ahora * .0006 + h.g) * .0005 * dt; h.g += .008 * dt;
    if (h.y > 1.05) { h.y = -.05; h.x = Math.random(); } if (h.y < -.06) h.y = 1.04;
    cx.save(); cx.translate(h.x * W, h.y * H); cx.rotate(h.g); cx.scale(1, .45 + .4 * Math.sin(h.g * 1.7)); cx.globalAlpha = .5; cx.fillStyle = h.c;
    cx.beginPath(); cx.moveTo(0, -h.s); cx.bezierCurveTo(h.s, -h.s, h.s, h.s, 0, h.s); cx.bezierCurveTo(-h.s, h.s, -h.s * .7, -h.s * .6, 0, -h.s); cx.fill(); cx.restore();
  }
  requestAnimationFrame(cuadro);
}

/* ---------- Entrada: los datos de cada invitado van cifrados con su celular ---------- */
const hex = h => Uint8Array.from(h.match(/../g), b => parseInt(b, 16)), txt = new TextEncoder();
async function buscar(tel) {
  const L = window.INVITADOS, base = await crypto.subtle.importKey('raw', txt.encode(tel), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: hex(L.sal), iterations: L.vueltas }, base, 256);
  const llave = await crypto.subtle.importKey('raw', bits, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = async m => new Uint8Array(await crypto.subtle.sign('HMAC', llave, txt.encode(m)));
  const id = [...await mac('id')].map(b => b.toString(16).padStart(2, '0')).join(''), dato = L.lista[id];
  if (!dato) return null;
  const c = hex(dato); for (let i = 0; i < c.length; i += 32) { const s = await mac('k' + i / 32); for (let j = i; j < Math.min(i + 32, c.length); j++) c[j] ^= s[j - i]; }
  return JSON.parse(new TextDecoder().decode(c));
}
const cel = $('#cel'), msg = $('#p-msg');
const limpio = v => { let d = v.replace(/\D/g, ''); if (d.length > 10 && d.startsWith('57')) d = d.slice(2); return d.slice(0, 10); };
cel.value = '';
cel.addEventListener('input', () => { const d = limpio(cel.value); cel.value = [d.slice(0, 3), d.slice(3, 6), d.slice(6)].filter(Boolean).join(' '); digitos = d.length; msg.textContent = ''; });
$('#puerta').addEventListener('submit', async e => {
  e.preventDefault(); if (fase !== 'puerta') return;
  const d = limpio(cel.value), b = $('#puerta button');
  if (d.length !== 10) { msg.textContent = 'Faltan números: son 10 dígitos.'; cel.focus(); return; }
  despertar(); b.disabled = true; b.textContent = 'Buscando tu nombre…';
  try { invitado = await buscar(d); } catch (err) { console.error(err); msg.textContent = 'No se pudo abrir. Recarga la página e intenta otra vez.'; }
  b.disabled = false; b.textContent = 'Entrar';
  if (!invitado) { msg.textContent ||= 'Ese número no está en la lista. Revísalo o pregúntale a quien te invitó.'; return; }
  pon('invitado', invitado.n); pon('invitadoCorto', invitado.n.split(' ')[0]);
  pon('cupos', invitado.c ? (invitado.c === 1 ? '1 cupo' : `${invitado.c} cupos`) : '');
  cel.blur(); fase = 'flor'; document.body.classList.add('floreciendo'); sonar(true);
  await espera(quieto ? 50 : 1500);
  $('main').inert = false; document.body.classList.remove('cerrada'); scrollTo(0, 0); medir(); fase = 'dentro'; document.body.classList.add('abierta');
});
history.scrollRestoration = 'manual';

/* ---------- Cuenta regresiva ---------- */
function contar() { const r = Math.max(0, cuando - Date.now()) / 1000; $('#d').textContent = Math.floor(r / 86400);
  $('#h').textContent = Math.floor(r / 3600) % 24; $('#m').textContent = Math.floor(r / 60) % 60; $('#s').textContent = Math.floor(r) % 60;
  if (!r) $('#corazon h2').textContent = 'Llegó el día'; }
contar(); setInterval(contar, 1000);

/* ---------- Música: archivo propio o vals de caja de música ---------- */
let ac, gan, audio, suena = false, reloj, prox = 0, paso = 0;
const ACO = [[50, 57, 62, 66], [49, 57, 61, 64], [47, 54, 59, 62], [42, 54, 57, 61], [43, 55, 59, 62], [50, 57, 62, 66], [43, 55, 59, 64], [45, 55, 57, 61]];
const MEL = [78, 0, 81, 76, 0, 73, 74, 0, 78, 73, 0, 69, 71, 74, 79, 78, 0, 74, 76, 79, 83, 81, 0, 0, 86, 0, 81, 85, 81, 76, 83, 0, 78, 81, 78, 73, 79, 78, 76, 78, 0, 74, 76, 0, 73, 74, 0, 0];
function nota(m, t, v, dur) { const f = 440 * 2 ** ((m - 69) / 12); [[1, 1], [3, .16], [5.4, .05]].forEach(([k, g]) => { const o = ac.createOscillator(), a = ac.createGain(); o.frequency.value = f * k;
  a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(v * g, t + .008); a.gain.exponentialRampToValueAtTime(.0001, t + dur / Math.sqrt(k)); o.connect(a).connect(gan); o.start(t); o.stop(t + dur); }); }
function programar() { while (prox < ac.currentTime + .4) { const i = paso % MEL.length, c = ACO[Math.floor(i / 3) % 8]; if (MEL[i]) nota(MEL[i], prox, .16, 2.4);
  if (i % 3 === 0) nota(c[0], prox, .15, 2.2); else { nota(c[1 + i % 3 - 1], prox, .05, 1.2); nota(c[3], prox, .05, 1.2); } prox += .43; paso++; } }
function despertar() {
  if (D.musica) { if (!audio) { audio = new Audio(D.musica); audio.loop = true; audio.volume = .7; audio.muted = true; audio.play().catch(() => {}); } return; }
  if (!ac) { ac = new (window.AudioContext || webkitAudioContext)(); gan = ac.createGain(); gan.gain.value = .8; const e = ac.createDelay(1), r = ac.createGain(); e.delayTime.value = .31; r.gain.value = .26; gan.connect(ac.destination); gan.connect(e); e.connect(r).connect(e); r.connect(ac.destination); }
  ac.resume();
}
function sonar(si) { despertar(); suena = si;
  if (audio) { audio.muted = false; si ? audio.play().catch(() => sonarNo()) : audio.pause(); }
  else { clearInterval(reloj); if (si) { ac.resume(); prox = ac.currentTime + .1; programar(); reloj = setInterval(programar, 120); } else ac.suspend(); }
  document.body.classList.toggle('sonando', si); $('#mini').setAttribute('aria-pressed', si); }
function sonarNo() { suena = false; document.body.classList.remove('sonando'); }
$('#mini').onclick = $('#toca').onclick = () => sonar(!suena);
document.addEventListener('visibilitychange', () => { if (document.hidden && suena) sonar(false); });

/* ---------- Calendario y respuesta ---------- */
$('#agenda').onclick = () => { const u = d => d.toISOString().replace(/[-:]|\.\d{3}/g, ''), n = D.nombre.join(' '), esc = s => s.replace(/[\\;,]/g, '\\$&');
  const t = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//XV//ES', 'BEGIN:VEVENT', 'UID:quince-' + D.fecha, 'DTSTAMP:' + u(new Date()), 'DTSTART:' + u(cuando), 'DTEND:' + u(new Date(+cuando + D.duracionHoras * 36e5)), 'SUMMARY:' + esc('Quince años de ' + n), 'LOCATION:' + esc([D.lugar, D.direccion].filter(Boolean).join(', ')), 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([t], { type: 'text/calendar' })); a.download = 'quince.ics'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); };
$$('.elige button').forEach(b => b.onclick = () => { const si = b.dataset.r === 'si';
  const t = `Hola, soy ${invitado.n}. ${si ? 'Sí, ahí estaré' : 'No podré ir'} a los quince de ${D.nombre.join(' ')}.`;
  open(`https://wa.me/${D.whatsapp}?text=${encodeURIComponent(t)}`, '_blank', 'noopener');
  $('#r-msg').textContent = 'WhatsApp quedó abierto con tu respuesta. Envíala para que quede confirmada.'; });

medir(); requestAnimationFrame(cuadro);
})();
