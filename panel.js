/* Panel de invitados. Todo texto que viene de la base entra con textContent. */
(function () {
  'use strict';

  var D = window.DATOS || {};
  var B = D.base || {};
  var URL_BASE = String(B.url || '').trim().replace(/\/+$/, '');
  var LLAVE = String(B.clave || '').trim();
  var CADA = 10000;
  var FOTOS_POR_VEZ = 5;
  var FOTO_MAX = 60000;
  var FOTO_BIEN = /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/;
  var NOMBRE = (D.nombre || []).join(' ');

  var $ = function (id) { return document.getElementById(id); };

  // La clave vive solo en el link, después del #. No se guarda ni se muestra.
  var clave = (location.hash.match(/^#([A-Za-z0-9_-]{43})(?![A-Za-z0-9_-])/) || [])[1] || '';

  var lista = [];
  var cargada = false;
  var abierto = false;      // false cuando el link no sirve: nada más se pinta
  var sinRed = false;
  var turno = 0;            // solo se aplica la lista pedida más recientemente
  var cargando = null;
  var relojLista = 0;
  var filtro = 'todos';
  var filas = new Map();    // id -> elementos de la fila
  var fotos = new Map();    // id -> {v, src}; src null si la foto no sirve

  /* ---------- Red ---------- */

  function fallo(tipo) {
    var e = new Error(tipo);
    e.tipo = tipo;
    return e;
  }

  function rpc(nombre, args, plazo) {
    var control = new AbortController();
    var limite = setTimeout(function () { control.abort(); }, plazo || 12000);
    return fetch(URL_BASE + '/rest/v1/rpc/' + nombre, {
      method: 'POST',
      headers: { apikey: LLAVE, 'Content-Type': 'application/json' },
      body: JSON.stringify(Object.assign({ p_clave: clave }, args)),
      cache: 'no-store',
      signal: control.signal
    }).then(function (r) {
      return r.text().then(function (t) { return { ok: r.ok, texto: t }; });
    }).catch(function () {
      throw fallo('red');
    }).then(function (r) {
      var json = null;
      try { json = r.texto ? JSON.parse(r.texto) : null; } catch (e) { json = null; }
      if (r.ok) return json;
      if (json && json.code === '42501' && json.message === 'link') throw fallo('link');
      throw fallo('servidor');
    }).finally(function () {
      clearTimeout(limite);
    });
  }

  /* ---------- Palabras ---------- */

  function plural(n, uno, varios) { return n + ' ' + (n === 1 ? uno : varios); }

  function poner(nodo, texto) { if (nodo.textContent !== texto) nodo.textContent = texto; }

  function bonito(c) {
    return /^\d{10}$/.test(c) ? c.slice(0, 3) + ' ' + c.slice(3, 6) + ' ' + c.slice(6) : c;
  }

  function mayuscula(t) { return t.charAt(0).toUpperCase() + t.slice(1); }

  function iniciales(nombre) {
    var p = nombre.split(/\s+/).map(function (x) { return (x.match(/\p{L}/u) || [''])[0]; }).filter(Boolean);
    return ((p[0] || '') + (p.length > 1 ? p[1] : '')).toUpperCase();
  }

  function claseDe(g) { return g.va === true ? 'van' : g.va === false ? 'no' : 'faltan'; }

  var ESTADOS = {
    van: ['Sí va', 'M5 12.500l4.500 4.500L19 7.500'],
    no: ['No va', 'M6.500 6.500l11 11M17.500 6.500l-11 11'],
    faltan: ['Falta que responda', 'M12 3.500a8.500 8.500 0 1 0 0 17a8.500 8.500 0 1 0 0-17M12 7.500V12l3 2']
  };

  function cuando(fecha) {
    var d = new Date(fecha);
    if (!fecha || isNaN(d)) return '';
    var hoy = new Date();
    var ayer = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - 1);
    if (d.toDateString() === hoy.toDateString()) return 'Respondió hoy';
    if (d.toDateString() === ayer.toDateString()) return 'Respondió ayer';
    return 'Respondió el ' + d.toLocaleDateString('es-CO', { day: 'numeric', month: 'long' });
  }

  /* ---------- La fecha ---------- */

  var fiesta = new Date(D.fecha + 'T' + D.hora + ':00-05:00');

  function enColombia(d, op) {
    return new Intl.DateTimeFormat('es-CO', Object.assign({ timeZone: 'America/Bogota' }, op)).format(d);
  }

  // Día del calendario en Colombia (siempre 5 horas menos que la hora universal).
  function dia(d) { return Math.floor((d.getTime() - 5 * 36e5) / 864e5); }

  function pintarFecha() {
    poner($('nombre'), NOMBRE);
    if (isNaN(fiesta)) { poner($('fecha'), 'Fecha por confirmar'); poner($('faltan'), ''); return; }
    var hora = enColombia(fiesta, { hour: 'numeric', minute: '2-digit', hour12: true }).replace(':00', '').replace(/\s/g, '\u00a0');
    poner($('fecha'), mayuscula(enColombia(fiesta, { weekday: 'long' })) + ' ' +
      enColombia(fiesta, { day: 'numeric', month: 'long' }) + ', ' + hora);
    var n = dia(fiesta) - dia(new Date());
    poner($('faltan'), n > 1 ? 'Faltan ' + n + ' días' : n === 1 ? '¡Es mañana!' : n === 0 ? '¡Es hoy!' : 'La fiesta ya pasó');
  }

  /* ---------- La rosa: se abre con cada respuesta ---------- */

  var rosa = (function () {
    // [cuadro, tamaño de la flor, centro x, centro y] medidos en la imagen de 800.
    // Del 19 en adelante la rosa ya está abierta del todo: no hace falta bajar más.
    var CUADROS = [['00', 230, 398, 371], ['02', 260, 405, 359], ['04', 299, 405, 344], ['06', 349, 395, 332], ['08', 426, 386, 343],
      ['10', 493, 389, 356], ['12', 547, 391, 369], ['14', 583, 394, 383], ['17', 616, 396, 397], ['19', 623, 396, 401]];
    var FIN = CUADROS.length - 1;
    var lienzo = $('rosa');
    var cx = lienzo.getContext('2d');
    var imagenes = [];
    var pos = 0;
    var meta = -1;
    var cuadro = 0;
    var quieta = matchMedia('(prefers-reduced-motion:reduce)');

    function traer(i) {
      if (!imagenes[i]) {
        imagenes[i] = new Promise(function (bien) {
          var im = new Image();
          im.onload = function () { imagenes[i].lista = im; bien(); };
          im.onerror = function () { bien(); };
          im.src = 'img/rosa_' + CUADROS[i][0] + '.webp';
        });
      }
      return imagenes[i];
    }

    function dibujar() {
      var L = lienzo.width;
      var i = Math.floor(pos);
      var mezcla = pos - i;
      var a = CUADROS[i];
      var b = CUADROS[Math.min(FIN, i + 1)];
      var entre = function (k) { return a[k] + (b[k] - a[k]) * mezcla; };
      // El capullo es pequeño en su cuadro: se acerca para que siempre se vea bien.
      var escala = L * (.52 + .46 * pos / FIN) / entre(1);
      cx.clearRect(0, 0, L, L);
      [[i, 1], [i + 1, mezcla]].forEach(function (p) {
        var im = imagenes[p[0]] && imagenes[p[0]].lista;
        if (!im || !p[1]) return;
        cx.globalAlpha = p[1];
        cx.drawImage(im, L / 2 - entre(2) * escala, L / 2 - entre(3) * escala, 800 * escala, 800 * escala);
      });
      cx.globalAlpha = 1;
    }

    return function (respondieron, total) {
      var nueva = !total || !respondieron ? 0 : Math.max(1, Math.floor(respondieron / total * FIN));
      if (nueva === meta) return;
      meta = nueva;
      var desde = pos;
      var pedidas = [];
      for (var i = Math.min(Math.floor(desde), nueva); i <= Math.max(Math.ceil(desde), nueva); i++) pedidas.push(traer(i));
      Promise.all(pedidas).then(function () {
        if (meta !== nueva) return;
        cancelAnimationFrame(cuadro);
        desde = pos;
        var dura = quieta.matches ? 0 : 500 + 170 * Math.abs(nueva - desde);
        var inicio = 0;
        cuadro = requestAnimationFrame(function paso(t) {
          inicio = inicio || t;
          var x = dura ? Math.min(1, (t - inicio) / dura) : 1;
          pos = desde + (nueva - desde) * (1 - Math.pow(1 - x, 3));
          dibujar();
          if (x < 1) cuadro = requestAnimationFrame(paso);
        });
      });
    };
  })();

  /* ---------- Pantallas de mensaje ---------- */

  function mensaje(titulo, texto) {
    abierto = false;
    turno++;
    clearTimeout(relojLista);
    saliendo = true;
    document.querySelectorAll('dialog[open]').forEach(function (d) { d.close(); });
    lista = [];
    cargada = false;
    filas.clear();
    fotos.clear();
    $('lista').textContent = '';
    $('aviso').textContent = '';
    $('panel').hidden = true;
    $('mensaje').hidden = false;
    $('m-titulo').textContent = titulo;
    $('m-texto').textContent = texto;
    $('m-titulo').focus();
  }

  function linkMalo() { mensaje('Este link no funciona.', 'Pídele a Jhonatan el link correcto.'); }

  /* ---------- Lista: carga y actualización ---------- */

  function cargar(forzar) {
    if (!abierto) return Promise.resolve();
    if (cargando && !forzar) return cargando;
    clearTimeout(relojLista);
    var mio = ++turno;
    var promesa = rpc('panel_lista', {}).then(function (json) {
      if (mio === turno) aplicar(json);
    }).catch(function (e) {
      if (mio !== turno) return;
      if (e.tipo === 'link') { linkMalo(); return; }
      sinConexion(e);
    }).finally(function () {
      if (cargando === promesa) {
        cargando = null;
        programar();
      }
    });
    cargando = promesa;
    return promesa;
  }

  function programar() {
    clearTimeout(relojLista);
    if (abierto && !document.hidden) relojLista = setTimeout(cargar, CADA);
  }

  function pintarEstado(texto, mal) {
    $('estado').classList.toggle('mal', !!mal);
    $('estado-icono').setAttribute('d', mal ? 'M12 4L2.800 19.500h18.400zM12 10v4.500M12 17v.2' : ESTADOS.van[1]);
    $('estado').hidden = !texto;
    poner($('estado-texto'), texto);
  }

  function verTablero(si) {
    $('tablero').hidden = !si;
    $('panel').classList.toggle('sin-lista', !si);
  }

  function sinConexion(e) {
    sinRed = true;
    var red = !e || e.tipo === 'red';
    if (cargada) {
      pintarEstado(red ? 'Sin internet. Esta es la última lista que llegó.' : 'La lista no se pudo actualizar. Se vuelve a intentar sola.', true);
      return;
    }
    pintarEstado('', false);
    verTablero(false);
    $('espera').hidden = true;
    $('vacio').hidden = false;
    $('reintentar').hidden = false;
    poner($('vacio-texto'), red ? 'No hay internet. Revisa la conexión del celular y toca el botón.' : 'La lista no quiso abrir. Espera un momento y toca el botón.');
  }

  function limpiar(json) {
    if (!Array.isArray(json)) throw fallo('servidor');
    return json.map(function (g) {
      return {
        id: String(g.id),
        nombre: String(g.nombre || ''),
        celular: String(g.celular || ''),
        cupos: Number(g.cupos) || 0,
        va: g.va === true ? true : g.va === false ? false : null,
        respondido_en: g.respondido_en || null,
        foto_v: g.foto_v === null || g.foto_v === undefined ? null : Number(g.foto_v)
      };
    });
  }

  function aplicar(json) {
    var nueva = limpiar(json);
    var antes = new Map(lista.map(function (g) { return [g.id, g]; }));
    var novedades = !cargada ? [] : nueva.filter(function (g) {
      var a = antes.get(g.id);
      return a && g.va !== null && (a.va !== g.va || a.respondido_en !== g.respondido_en);
    });
    lista = nueva;
    cargada = true;
    sinRed = false;
    pintarEstado('La lista está al día', false);
    verTablero(true);
    $('espera').hidden = true;
    $('reintentar').hidden = true;
    pintar();
    pedirFotos();
    pintarFicha();
    if (novedades.length) {
      avisar(novedades.length > 2
        ? 'Llegaron ' + novedades.length + ' respuestas nuevas.'
        : novedades.map(function (g) { return g.nombre + (g.va ? ' dijo que sí va.' : ' dijo que no va.'); }).join(' '));
      novedades.forEach(function (g) { resaltar(g.id); });
    }
  }

  var relojAviso = 0;
  function avisar(texto) {
    var zona = $('aviso');
    clearTimeout(relojAviso);
    zona.textContent = '';
    relojAviso = setTimeout(function () {
      // Dentro del cuadro abierto, porque un cuadro tapa todo lo demás.
      (cuadroDeArriba() || document.body).appendChild(zona);
      zona.textContent = texto;
      relojAviso = setTimeout(function () { zona.textContent = ''; }, 7000);
    }, 60);
  }

  function resaltar(id) {
    var f = filas.get(id);
    if (!f) return;
    f.li.classList.remove('nueva');
    void f.li.offsetWidth;
    f.li.classList.add('nueva');
  }

  /* ---------- Fotos: solo se piden las que cambiaron ---------- */

  var pidiendoFotos = false;

  function fotoDe(g) {
    var f = g && g.foto_v !== null ? fotos.get(g.id) : null;
    return f ? f.src : null;
  }

  function pedirFotos() {
    if (pidiendoFotos || !abierto) return;
    var faltan = lista.filter(function (g) {
      var f = fotos.get(g.id);
      return g.foto_v !== null && (!f || f.v !== g.foto_v);
    }).slice(0, FOTOS_POR_VEZ);
    if (!faltan.length) return;
    pidiendoFotos = true;
    rpc('panel_fotos', { p_ids: faltan.map(function (g) { return g.id; }) }, 40000).then(function (json) {
      if (!abierto) return true;
      var llegaron = new Map((Array.isArray(json) ? json : []).map(function (x) { return [String(x.id), x]; }));
      faltan.forEach(function (g) {
        var x = llegaron.get(g.id);
        var src = x && typeof x.foto === 'string' && FOTO_BIEN.test(x.foto) ? x.foto : null;
        // Con la versión pedida: si llegó una más nueva, la próxima lista lo dirá.
        fotos.set(g.id, { v: x && src ? Number(x.foto_v) : g.foto_v, src: src });
      });
      pintar();
      pintarFicha();
      fotoLlego();
      return true;
    }).catch(function (e) {
      if (e.tipo === 'link') linkMalo();
      return false;      // se reintenta con la próxima lista
    }).then(function (bien) {
      pidiendoFotos = false;
      if (bien) {
        var quedan = lista.some(function (g) { return g.foto_v !== null && !fotos.has(g.id); });
        if (quedan) pedirFotos();
      }
    });
  }

  function ponerFoto(caja, src, nombre) {
    var letras = iniciales(nombre || '');
    var firma = (src ? src.length + src.slice(-60) : '') + '|' + letras;
    if (caja.dataset.firma === firma) return;
    caja.dataset.firma = firma;
    caja.textContent = '';
    function sinFoto() {
      caja.textContent = letras;
      if (!letras) {
        var s = icono('M12 4.500a3.800 3.800 0 1 0 0 7.600a3.800 3.800 0 1 0 0-7.600M4.800 20c.6-3.700 3.500-5.800 7.200-5.800s6.600 2.100 7.200 5.800');
        caja.appendChild(s);
      }
    }
    if (!src) { sinFoto(); return; }
    var im = new Image();
    im.alt = '';
    im.onerror = function () { if (caja.contains(im)) { caja.textContent = ''; sinFoto(); } };
    im.src = src;
    caja.appendChild(im);
  }

  /* ---------- Pintar ---------- */

  var SVG = 'http://www.w3.org/2000/svg';

  function icono(trazo) {
    var s = document.createElementNS(SVG, 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('aria-hidden', 'true');
    var p = document.createElementNS(SVG, 'path');
    p.setAttribute('d', trazo);
    s.appendChild(p);
    return s;
  }

  function crear(etiqueta, clase) {
    var n = document.createElement(etiqueta);
    if (clase) n.className = clase;
    return n;
  }

  function crearFila(id) {
    var f = { li: crear('li'), boton: crear('button', 'persona'), foto: crear('span', 'foto'), nombre: crear('span', 'nombre'), estado: crear('span', 'estado'), texto: crear('span') };
    f.boton.type = 'button';
    f.boton.dataset.id = id;
    f.foto.setAttribute('aria-hidden', 'true');
    f.icono = icono('');
    f.estado.append(f.icono, f.texto);
    var quien = crear('span', 'quien');
    quien.append(f.nombre, f.estado);
    var flecha = icono('M9.500 5.500L16 12l-6.500 6.500');
    flecha.setAttribute('class', 'flecha');
    f.boton.append(f.foto, quien, flecha);
    f.li.append(f.boton);
    f.li.addEventListener('animationend', function () { f.li.classList.remove('nueva'); });
    return f;
  }

  function llenarFila(f, g) {
    var c = claseDe(g);
    poner(f.nombre, g.nombre);
    f.estado.dataset.va = c;
    f.icono.firstChild.setAttribute('d', ESTADOS[c][1]);
    poner(f.texto, ESTADOS[c][0] + (c === 'van' && g.cupos > 1 ? ' con ' + plural(g.cupos - 1, 'persona más', 'personas más') : ''));
    ponerFoto(f.foto, fotoDe(g), g.nombre);
  }

  function sinTildes(t) {
    return String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  }

  var TITULOS = { todos: 'Todos los invitados', van: 'Los que sí van', no: 'Los que no van', faltan: 'Faltan por responder' };
  var VACIOS = {
    todos: 'Todavía no hay invitados. Toca “Agregar invitado” para empezar.',
    van: 'Todavía nadie ha dicho que sí. Cuando alguien responda, aparece aquí sin que hagas nada.',
    no: 'Nadie ha dicho que no.',
    faltan: 'Ya respondieron todos.'
  };

  function pintarTablero() {
    var n = { van: 0, no: 0, faltan: 0, todos: lista.length };
    var vienen = 0;
    var total = 0;
    lista.forEach(function (g) {
      n[claseDe(g)]++;
      total += g.cupos;
      if (g.va === true) vienen += g.cupos;
    });
    poner($('n-van'), String(n.van));
    poner($('n-no'), String(n.no));
    poner($('n-faltan'), String(n.faltan));
    poner($('n-todos'), plural(n.todos, 'invitado', 'invitados'));
    poner($('p-van'), n.van ? (vienen === 1 ? 'Viene 1 persona' : 'Vienen ' + vienen + ' personas') : 'Nadie todavía');
    poner($('p-todos'), n.todos ? (total === 1 ? 'Es 1 persona' : 'Son ' + total + ' personas') + ' si vienen todos' : 'La lista está vacía');
    poner($('respondieron'), n.todos ? (n.faltan ? 'Ya respondieron ' + (n.van + n.no) + ' de ' + n.todos : 'Ya respondieron todos') : '');
    rosa(n.van + n.no, n.todos);
    document.querySelectorAll('.pieza').forEach(function (b) {
      var este = b.dataset.ver === filtro;
      b.setAttribute('aria-pressed', String(este));
      poner(b.querySelector('.ver'), este ? 'Los ves abajo' : b.dataset.ver === 'todos' ? 'Ver a todos' : 'Ver quiénes');
    });
  }

  // Reutiliza cada fila y solo mueve las que cambiaron de puesto, para no perder el foco.
  function pintar() {
    var ul = $('lista');
    var foco = ul.contains(document.activeElement) ? document.activeElement : null;

    var vivos = new Set(lista.map(function (g) { return g.id; }));
    filas.forEach(function (f, id) {
      if (!vivos.has(id)) { f.li.remove(); filas.delete(id); }
    });
    fotos.forEach(function (f, id) { if (!vivos.has(id)) fotos.delete(id); });

    $('buscador').hidden = lista.length <= 8;
    if ($('buscador').hidden) $('buscar').value = '';
    var texto = sinTildes($('buscar').value);
    var visibles = 0;

    lista.forEach(function (g, i) {
      var f = filas.get(g.id);
      if (!f) { f = crearFila(g.id); filas.set(g.id, f); }
      llenarFila(f, g);
      f.li.hidden = (filtro !== 'todos' && claseDe(g) !== filtro) || (texto !== '' && sinTildes(g.nombre).indexOf(texto) === -1);
      if (!f.li.hidden) visibles++;
      if (ul.children[i] !== f.li) ul.insertBefore(f.li, ul.children[i] || null);
    });

    pintarTablero();
    poner($('lista-titulo'), TITULOS[filtro]);
    $('ver-todos').hidden = filtro === 'todos';
    $('vacio').hidden = visibles > 0 || !cargada;
    poner($('vacio-texto'), texto ? 'No hay nadie con ese nombre aquí.' : VACIOS[lista.length ? filtro : 'todos']);

    if (foco && document.activeElement !== foco) {
      if (foco.isConnected && !foco.closest('[hidden]')) foco.focus({ preventScroll: true });
      else $('lista-titulo').focus({ preventScroll: true });
    } else if (foco && foco.closest('[hidden]')) {
      $('lista-titulo').focus({ preventScroll: true });
    }
  }

  function bajar(nodo, bloque) {
    nodo.scrollIntoView({ block: bloque, behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
  }

  function verSolo(cual) {
    filtro = cual;
    $('buscar').value = '';
    if (!cargada) return;
    pintar();
    bajar($('gente'), 'start');
  }

  /* ---------- Cuadros ---------- */

  function cuadroDeArriba() {
    var a = document.querySelectorAll('dialog[open]');
    return a[a.length - 1] || null;
  }

  // En iPhone el gesto de volver sale de la página: con una entrada propia en el historial, solo cierra el cuadro.
  function recordar() {
    if (!history.state || !history.state.cuadro) history.pushState({ cuadro: 1 }, '');
  }

  function abrir(id, foco) {
    var d = $(id);
    if (!d.open) d.showModal();
    recordar();
    d.scrollTop = 0;
    $(foco).focus({ preventScroll: true });
  }

  function volverA(nodo, siempre) {
    if (document.querySelector('dialog[open]') || !abierto) return;
    // El navegador ya devuelve el foco al cerrar; este aviso llega tarde y no debe quitárselo a nadie.
    var a = document.activeElement;
    if (!siempre && a && a !== document.body && !a.closest('[hidden]')) return;
    var destino = nodo && nodo.isConnected && !nodo.closest('[hidden]') ? nodo : $('lista-titulo');
    destino.focus({ preventScroll: true });
  }

  function buscarId(id) { return lista.find(function (g) { return g.id === id; }); }

  /* ---------- Ficha ---------- */

  var viendo = null;

  function abrirFicha(id) {
    viendo = id;
    pintarFicha();
    abrir('dlg-ficha', 'p-nombre');
  }

  function pintarFicha() {
    if (!viendo) return;
    var g = buscarId(viendo);
    if (!g) {
      if ($('dlg-ficha').open && !$('dlg-form').open && !$('dlg-quitar').open) {
        $('dlg-ficha').close();
        avisar('Esa persona ya no está en la lista.');
      }
      return;
    }
    var c = claseDe(g);
    ponerFoto($('p-foto'), fotoDe(g), g.nombre);
    poner($('p-nombre'), g.nombre);
    $('p-estado').dataset.va = c;
    $('p-estado').querySelector('path').setAttribute('d', ESTADOS[c][1]);
    poner($('p-estado').querySelector('span'), ESTADOS[c][0]);
    poner($('p-cuando'), g.va === null ? '' : cuando(g.respondido_en));
    poner($('p-celular'), bonito(g.celular));
    poner($('p-personas'), String(g.cupos));
    var sirve = /^\d{10}$/.test(g.celular);
    ['p-llamar', 'p-whatsapp', 'p-ayuda'].forEach(function (id) { $(id).hidden = !sirve; });
    if (!sirve) return;
    $('p-llamar').href = 'tel:+57' + g.celular;
    // './' deja por fuera panel.html y la clave.
    var enlace = new URL('./', location.origin + location.pathname).href;
    var texto = 'Hola, ' + g.nombre + '. Te invitamos a los quince de ' + NOMBRE +
      '. Abre este link, escribe tu celular y dinos si vienes: ' + enlace;
    $('p-whatsapp').href = 'https://wa.me/57' + g.celular + '?text=' + encodeURIComponent(texto);
  }

  /* ---------- Formulario ---------- */

  var F = null;   // lo que se está llenando: {id, foto, fotoCambio, cupos, inicio, dudoso}
  var envio = 0;  // si se cierra el cuadro, una respuesta tardía ya no lo toca
  var guardando = false;
  var leyendo = null;
  var CAMPOS = { nombre: 'f-nombre', celular: 'f-celular', cupos: 'f-cupos' };

  var saliendo = false;   // el formulario se cierra a propósito

  function salirDelFormulario() {
    saliendo = true;
    $('dlg-form').close();
  }

  function abrirFormulario(g) {
    saliendo = false;
    envio++;
    guardando = false;
    leyendo = null;
    F = { id: g ? g.id : null, nombreViejo: g ? g.nombre : '', tenia: !!g && g.foto_v !== null, foto: g ? fotoDe(g) : null, fotoCambio: false, cupos: g ? Math.max(1, g.cupos) : 1, dudoso: false };
    $('form').hidden = false;
    $('f-fallo').hidden = true;
    $('f-titulo').textContent = g ? 'Cambiar datos' : 'Agregar invitado';
    $('f-nombre').value = g ? g.nombre : '';
    $('f-celular').value = g ? bonito(g.celular) : '';
    $('f-camara').value = $('f-archivo').value = '';
    borrarErrores();
    boton(false);
    pintarCupos();
    pintarFotoForm();
    F.inicio = retrato();
    abrir('dlg-form', 'f-titulo');
    $('dlg-form').querySelector('.cuerpo').scrollTop = 0;
  }

  function retrato() { return JSON.stringify([$('f-nombre').value.trim(), $('f-celular').value.replace(/\D/g, ''), F.cupos, F.fotoCambio]); }

  function boton(ocupado) {
    guardando = ocupado;
    poner($('f-guardar'), ocupado ? 'Guardando…' : 'Guardar');
    $('f-guardar').setAttribute('aria-disabled', String(ocupado));
  }

  function pintarCupos() {
    poner($('f-cupos'), String(F.cupos));
    $('f-menos').setAttribute('aria-disabled', String(F.cupos <= 1));
    $('f-mas').setAttribute('aria-disabled', String(F.cupos >= 20));
  }

  function mover(n) {
    if (guardando) return;
    F.cupos = Math.min(20, Math.max(1, F.cupos + n));
    ponerError('cupos', '');
    pintarCupos();
  }

  function pintarFotoForm() {
    ponerFoto($('f-foto'), F.foto, $('f-nombre').value);
    var hay = !!F.foto || (F.tenia && !F.fotoCambio);
    $('f-sinfoto').hidden = !hay;
    poner($('f-escoger'), hay ? 'Escoger otra' : 'Escoger foto');
    poner($('f-tomar'), hay ? 'Tomar otra' : 'Tomar foto');
  }

  function fotoLlego() {
    if (!F || !$('dlg-form').open || !F.id || F.fotoCambio) return;
    var g = buscarId(F.id);
    if (g) { F.foto = fotoDe(g); pintarFotoForm(); }
  }

  function ponerError(campo, texto) {
    $('e-' + campo).textContent = texto;
    var c = $(CAMPOS[campo]);
    if (c) c.setAttribute('aria-invalid', String(!!texto));
  }

  function borrarErrores() {
    ['nombre', 'celular', 'cupos'].forEach(function (c) { ponerError(c, ''); });
    $('e-foto').textContent = '';
    $('f-error').textContent = '';
  }

  function mostrarError(campo, texto) {
    ponerError(campo, texto);
    var c = $(CAMPOS[campo]);
    if (campo !== 'cupos') c.focus({ preventScroll: true });
    c.closest('.campo').scrollIntoView({ block: 'center' });
  }

  // Devuelve {n: '3001234567'} o {mal: 'qué arreglar'}.
  function leerCelular(t) {
    // Los contactos del celular pegan signos invisibles alrededor del número.
    t = t.replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, '').trim();
    if (!t) return { mal: 'Escribe el número de celular.' };
    if (!/^[\d\s+()\-.\u2010-\u2015]+$/.test(t)) return { mal: 'Aquí van solo números, sin letras.' };
    var n = t.replace(/\D/g, '').replace(/^00/, '');
    if (n.length === 12 && n.indexOf('57') === 0) n = n.slice(2);
    if (n.length === 10) return { n: n };
    return { mal: n.length < 10
      ? (10 - n.length === 1 ? 'Falta 1 número.' : 'Faltan ' + (10 - n.length) + ' números.') + ' Un celular tiene 10, así: 300 123 4567.'
      : 'Sobran números. Un celular tiene 10, así: 300 123 4567.' };
  }

  function errorDeRed(e) {
    return e.tipo !== 'red' ? 'No se pudo guardar. Espera un momento y toca Guardar otra vez.'
      : navigator.onLine === false ? 'No hay internet. Lo que escribiste sigue aquí. Cuando vuelva, toca Guardar otra vez.'
      : 'No se pudo confirmar que quedó guardado. Lo que escribiste sigue aquí. Toca Guardar otra vez.';
  }

  function guardar(ev) {
    ev.preventDefault();
    if (guardando) return;
    // El error de la foto acaba de salir y quizá no lo alcanzó a leer.
    if (Date.now() - (F.fotoMala || 0) < 1500) return;
    borrarErrores();
    var nombre = $('f-nombre').value.trim().replace(/\s+/g, ' ');
    var cel = leerCelular($('f-celular').value);
    if (cel.mal) ponerError('celular', cel.mal);
    if (!nombre) { mostrarError('nombre', 'Escribe el nombre.'); return; }
    if (cel.mal) { mostrarError('celular', cel.mal); return; }

    boton(true);
    var mio = ++envio;
    var f = F;
    var nuevo = !f.id;
    var g = { nombre: nombre, celular: cel.n, cupos: f.cupos };
    var mandar = function (id) {
      return rpc('panel_guardar', { p_id: id, p_nombre: nombre, p_celular: cel.n, p_cupos: g.cupos });
    };
    Promise.resolve(leyendo).then(function (bien) {
      if (mio !== envio || bien === false) throw fallo('cerrado');
      return mandar(f.id);
    }).then(function (r) {
      return r && r.error === 'repetido' && nuevo && f.dudoso ? yaQuedo(nombre, cel.n).then(mandar) : r;
    }).then(function (r) {
      if (!r || r.ok !== true) throw Object.assign(fallo('dato'), { dato: r && r.error });
      f.id = g.id = String(r.id);
      f.g = g;
      f.nuevo = nuevo;
      if (!f.fotoCambio) return terminar(f, mio);
      return mandarFoto(f).then(function () {
        return terminar(f, mio);
      }, function (e) {
        if (e.tipo === 'link') throw e;
        anotar(f);
        if (mio === envio) fotoFallida(f);
        else avisar('Los datos de ' + nombre + ' quedaron guardados, pero la foto no.');
      });
    }).catch(function (e) {
      if (e.tipo === 'cerrado') return;
      if (e.tipo === 'link') { linkMalo(); return; }
      if (mio !== envio) { avisar('No se pudo guardar a ' + nombre + '.'); return; }
      if (e.tipo === 'dato') errorDeDato(e.dato, cel.n);
      else {
        if (e.tipo === 'red') f.dudoso = true;
        $('f-error').textContent = errorDeRed(e);
      }
    }).finally(function () {
      if (mio === envio) boton(false);
    });
  }

  // Si el internet se cayó justo al guardar, la persona pudo quedar: se busca antes de decir que está repetida.
  function yaQuedo(nombre, celular) {
    return rpc('panel_lista', {}).then(function (json) {
      var g = limpiar(json).find(function (x) { return x.celular === celular && x.nombre === nombre; });
      if (!g) throw Object.assign(fallo('dato'), { dato: 'repetido' });
      return g.id;
    });
  }

  function errorDeDato(cual, celular) {
    if (cual === 'nombre') mostrarError('nombre', 'Ese nombre no se pudo guardar. Escríbelo más corto y sin signos raros.');
    else if (cual === 'celular') mostrarError('celular', 'Revisa el número. Un celular tiene 10 números, así: 300 123 4567.');
    else if (cual === 'cupos') mostrarError('cupos', 'Escoge entre 1 y 20 personas.');
    else if (cual === 'repetido') {
      var otro = lista.find(function (g) { return g.celular === celular && g.id !== F.id; });
      mostrarError('celular', otro ? 'Este celular ya está en la lista, es de ' + otro.nombre + '. Revisa el número.' : 'Este celular ya está en la lista. Revisa el número.');
    } else if (cual === 'noesta') {
      $('f-error').textContent = 'Esta persona ya no está en la lista. Toca Volver y agrégala de nuevo si hace falta.';
      cargar(true);
    } else $('f-error').textContent = 'No se pudo guardar. Espera un momento y toca Guardar otra vez.';
  }

  function mandarFoto(f) {
    var id = f.id;
    var foto = f.foto;
    return rpc('panel_foto', { p_id: id, p_foto: foto }, 40000).then(function (r) {
      if (!r || r.ok !== true) throw fallo('foto');
      // La foto ya está aquí: no hace falta volver a pedirla.
      if (foto) fotos.set(id, { v: Number(r.foto_v), src: foto });
      else fotos.delete(id);
      f.fotoGuardada = true;
    });
  }

  // Pone el cambio en la lista de una vez y luego pide la lista de verdad.
  function anotar(f) {
    var g = buscarId(f.g.id);
    if (!g) { g = { va: null, respondido_en: null, foto_v: null }; lista.push(g); }
    Object.assign(g, f.g);
    if (f.fotoGuardada) g.foto_v = f.foto ? fotos.get(g.id).v : null;
    lista.sort(function (a, b) { return sinTildes(a.nombre).localeCompare(sinTildes(b.nombre), 'es'); });
    if (f.nuevo) { filtro = 'todos'; $('buscar').value = ''; }
    pintar();
    pintarFicha();
    cargar(true);
  }

  function terminar(f, mio) {
    if (!abierto) return;
    anotar(f);
    avisar(f.nuevo ? f.g.nombre + ' quedó en la lista.' : 'Quedaron guardados los datos de ' + f.g.nombre + '.');
    if (mio === envio) salirDelFormulario();
  }

  function fotoFallida(f) {
    var nombre = f.g.nombre;
    $('form').hidden = true;
    $('f-fallo').hidden = false;
    ponerFoto($('x-foto'), f.foto, nombre);
    $('x-titulo').textContent = f.nuevo ? nombre + ' ya quedó en la lista' : 'Los datos de ' + nombre + ' quedaron guardados';
    $('x-texto').textContent = f.foto ? 'Lo único que no se pudo guardar fue la foto.' : 'Lo único que falló fue quitar la foto.';
    $('x-otra').textContent = f.foto ? 'Intentar con la foto otra vez' : 'Intentar quitarla otra vez';
    $('x-dejar').textContent = f.foto ? 'Seguir sin la foto' : 'Dejarla como estaba';
    $('x-titulo').focus();
  }

  function otraVezFoto() {
    if (guardando) return;
    guardando = true;
    var mio = ++envio;
    var f = F;
    var antes = $('x-otra').textContent;
    $('x-otra').textContent = 'Guardando…';
    $('x-texto').textContent = '';
    mandarFoto(f).then(function () {
      terminar(f, mio);
    }).catch(function (e) {
      if (e.tipo === 'link') { linkMalo(); return; }
      if (mio === envio) $('x-texto').textContent = 'Todavía no se pudo. Revisa el internet e intenta otra vez, o deja la foto para después.';
    }).finally(function () {
      if (mio !== envio) return;
      guardando = false;
      $('x-otra').textContent = antes;
    });
  }

  function sinGuardar() { return !!F && $('f-fallo').hidden && (guardando || retrato() !== F.inicio); }

  function cerrarFormulario() {
    if (guardando && $('f-fallo').hidden) { $('f-error').textContent = 'Se está guardando. Espera un momento.'; return; }
    if (sinGuardar()) { abrir('dlg-salir', 's-seguir'); return; }
    salirDelFormulario();
  }

  /* ---------- Foto: recortar y reducir en el celular ---------- */

  function escogerFoto(ev) {
    var archivo = ev.target.files && ev.target.files[0];
    ev.target.value = '';
    if (!archivo || !F || guardando) return;
    var f = F;
    $('e-foto').textContent = '';
    $('f-foto').classList.add('leyendo');
    var mia = prepararFoto(archivo).then(function (src) {
      if (f !== F || leyendo !== mia) return;
      f.foto = src;
      f.fotoCambio = true;
      f.fotoMala = 0;
      pintarFotoForm();
    }, function (e) {
      if (f !== F || leyendo !== mia) return;
      $('e-foto').textContent = e.message;
      f.fotoMala = Date.now();
      $('e-foto').scrollIntoView({ block: 'nearest' });
      return false;
    }).then(function (bien) {
      if (leyendo === mia) { leyendo = null; $('f-foto').classList.remove('leyendo'); }
      return bien;
    });
    leyendo = mia;
  }

  function prepararFoto(archivo) {
    var heic = /hei[cf]/i.test(archivo.type) || /\.hei[cf]$/i.test(archivo.name);
    if (!heic && archivo.type && archivo.type.indexOf('image/') !== 0) {
      return Promise.reject(new Error('Ese archivo no es una foto. Escoge una foto de la galería.'));
    }
    var direccion = URL.createObjectURL(archivo);
    return new Promise(function (bien, mal) {
      var im = new Image();
      im.onload = function () { bien(im); };
      im.onerror = function () {
        mal(new Error(heic
          ? 'Este aparato no puede abrir ese tipo de foto. Escoge otra o tómala con el botón “Tomar foto”.'
          : 'Esa foto no se pudo abrir. Escoge otra.'));
      };
      im.src = direccion;
    }).then(function (im) {
      // El navegador ya entrega la imagen derecha, según la orientación de la cámara.
      var lado = Math.min(im.naturalWidth, im.naturalHeight);
      if (!lado) throw new Error('Esa foto no se pudo abrir. Escoge otra.');
      var x = (im.naturalWidth - lado) / 2;
      var y = (im.naturalHeight - lado) / 2;
      var L = 256;
      var fuente = im;
      // De una foto muy grande se baja en dos pasos para que no quede dentada.
      if (lado > 1024) {
        fuente = cuadrado(im, x, y, lado, 768);
        x = y = 0;
        lado = 768;
      }
      var c = cuadrado(fuente, x, y, lado, L);
      for (var q = .86; q > .2; q -= .08) {
        var src = c.toDataURL('image/jpeg', q);
        if (src.length <= FOTO_MAX && FOTO_BIEN.test(src)) return src;
      }
      throw new Error('Esa foto no se pudo preparar. Escoge otra.');
    }).finally(function () { URL.revokeObjectURL(direccion); });
  }

  function cuadrado(fuente, x, y, lado, L) {
    var c = document.createElement('canvas');
    c.width = c.height = L;
    var k = c.getContext('2d');
    k.fillStyle = '#fff';
    k.fillRect(0, 0, L, L);
    k.imageSmoothingQuality = 'high';
    k.drawImage(fuente, x, y, lado, lado, 0, 0, L, L);
    return c;
  }

  /* ---------- Quitar ---------- */

  var borrando = false;

  function preguntarQuitar() {
    var g = buscarId(viendo);
    if (!g) return;
    borrando = false;
    $('q-titulo').textContent = '¿Quitar a ' + g.nombre + ' de la lista?';
    $('q-error').textContent = '';
    $('q-si').textContent = 'Sí, quitar';
    abrir('dlg-quitar', 'q-no');
  }

  function quitar() {
    var g = buscarId(viendo);
    if (borrando) return;
    if (!g) { $('dlg-quitar').close(); pintarFicha(); return; }
    borrando = true;
    $('q-error').textContent = '';
    $('q-si').textContent = 'Quitando…';
    $('q-no').setAttribute('aria-disabled', 'true');
    rpc('panel_borrar', { p_id: g.id }).then(function (r) {
      if (!r || r.ok !== true) throw fallo('servidor');
      lista = lista.filter(function (x) { return x.id !== g.id; });
      pintar();
      $('dlg-quitar').close();
      $('dlg-ficha').close();
      $('lista-titulo').focus({ preventScroll: true });
      avisar('Se quitó a ' + g.nombre + ' de la lista.');
      return cargar(true);
    }).catch(function (e) {
      if (e.tipo === 'link') { linkMalo(); return; }
      $('q-error').textContent = 'No se pudo quitar. Revisa el internet e intenta otra vez.';
      if (!$('dlg-quitar').open) avisar('No se pudo quitar a ' + g.nombre + '.');
    }).finally(function () {
      borrando = false;
      $('q-si').textContent = 'Sí, quitar';
      $('q-no').removeAttribute('aria-disabled');
    });
  }

  /* ---------- Eventos ---------- */

  var volver = null;   // a dónde regresa el foco al cerrar

  document.querySelectorAll('.pieza').forEach(function (b) {
    b.addEventListener('click', function () { verSolo(b.dataset.ver); });
  });
  $('ver-todos').addEventListener('click', function () { verSolo('todos'); $('lista-titulo').focus({ preventScroll: true }); });
  $('buscar').addEventListener('input', pintar);
  $('reintentar').addEventListener('click', function () {
    $('vacio').hidden = true;
    $('espera').hidden = false;
    cargar(true);
  });
  $('lista').addEventListener('click', function (ev) {
    var b = ev.target.closest('.persona');
    if (!b) return;
    volver = b;
    abrirFicha(b.dataset.id);
  });
  $('agregar').addEventListener('click', function () { volver = $('agregar'); abrirFormulario(null); });

  $('p-volver').addEventListener('click', function () { $('dlg-ficha').close(); });
  $('p-cambiar').addEventListener('click', function () { var g = buscarId(viendo); if (g) abrirFormulario(g); });
  $('p-quitar').addEventListener('click', preguntarQuitar);
  $('q-no').addEventListener('click', function () { if (!borrando) $('dlg-quitar').close(); });
  $('dlg-quitar').addEventListener('cancel', function (ev) { if (borrando) ev.preventDefault(); });
  $('q-si').addEventListener('click', quitar);

  $('form').addEventListener('submit', guardar);
  $('f-volver').addEventListener('click', cerrarFormulario);
  $('f-menos').addEventListener('click', function () { mover(-1); });
  $('f-mas').addEventListener('click', function () { mover(1); });
  $('f-nombre').addEventListener('input', function () { ponerError('nombre', ''); if (F && !F.foto) ponerFoto($('f-foto'), null, $('f-nombre').value); });
  $('f-nombre').addEventListener('keydown', function (ev) {
    if (ev.key === 'Enter') { ev.preventDefault(); $('f-celular').focus(); }
  });
  $('f-celular').addEventListener('input', function () { ponerError('celular', ''); });
  $('f-celular').addEventListener('blur', function () {
    var c = leerCelular($('f-celular').value);
    if (c.n) $('f-celular').value = bonito(c.n);
  });
  $('f-tomar').addEventListener('click', function () { if (!guardando) $('f-camara').click(); });
  $('f-escoger').addEventListener('click', function () { if (!guardando) $('f-archivo').click(); });
  $('f-camara').addEventListener('change', escogerFoto);
  $('f-archivo').addEventListener('change', escogerFoto);
  $('f-sinfoto').addEventListener('click', function () {
    if (guardando) return;
    leyendo = null;
    $('f-foto').classList.remove('leyendo');
    F.foto = null;
    F.fotoCambio = F.tenia;
    pintarFotoForm();
    $('f-escoger').focus();
  });
  $('x-otra').addEventListener('click', otraVezFoto);
  $('x-dejar').addEventListener('click', salirDelFormulario);
  $('s-seguir').addEventListener('click', function () { $('dlg-salir').close(); });
  $('s-salir').addEventListener('click', function () { $('dlg-salir').close(); salirDelFormulario(); });

  // Escape o el botón Atrás del celular: primero se pregunta si hay algo sin guardar.
  $('dlg-form').addEventListener('cancel', function (ev) {
    if (ev.target !== $('dlg-form')) return;
    ev.preventDefault();
    cerrarFormulario();
  });
  $('dlg-form').addEventListener('close', function () {
    // Android puede cerrarlo a la fuerza si se toca Atrás varias veces: se vuelve a abrir con lo escrito.
    if (!saliendo && sinGuardar()) {
      $('dlg-form').showModal();
      cerrarFormulario();
      return;
    }
    envio++;
    guardando = false;
    leyendo = null;
    var f = F;
    F = null;
    $('f-foto').classList.remove('leyendo');
    var nueva = f && f.nuevo && filas.get(f.g.id);
    if (nueva) {
      // Recién agregada: se muestra en su puesto de la lista.
      volver = nueva.boton;
      bajar(nueva.li, 'center');
      resaltar(f.g.id);
    }
    volverA(volver, !!nueva);
  });
  $('dlg-ficha').addEventListener('close', function () { viendo = null; volverA(volver); });

  function despertar() {
    if (!abierto || document.hidden) return;
    pintarFecha();
    cargar(true);
  }
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) clearTimeout(relojLista);
    else despertar();
  });
  window.addEventListener('online', despertar);
  window.addEventListener('offline', function () { if (abierto) sinConexion(); });
  window.addEventListener('popstate', function () {
    var d = cuadroDeArriba();
    if (!d) return;
    if (d.id === 'dlg-form') cerrarFormulario();
    else if (d.id !== 'dlg-quitar' || !borrando) d.close();
    if (cuadroDeArriba()) recordar();
  });
  window.addEventListener('hashchange', function () { location.reload(); });
  setInterval(function () { if (abierto) pintarFecha(); }, 60000);

  /* ---------- Arranque ---------- */

  if (!URL_BASE || !LLAVE) {
    mensaje('La lista todavía no está lista.', 'Falta conectarla. Avísale a Jhonatan.');
  } else if (!clave) {
    linkMalo();
  } else {
    abierto = true;
    $('panel').hidden = false;
    if (!matchMedia('(pointer:coarse)').matches) $('f-tomar').hidden = true;
    pintarFecha();
    pintarTablero0();
    cargar();
  }

  // Mientras llega la primera lista no se muestran ceros que asusten.
  function pintarTablero0() {
    document.querySelectorAll('.pieza .ver').forEach(function (v) { v.textContent = ''; });
    $('n-todos').textContent = 'Buscando la lista…';
    pintarEstado('', false);
    rosa(0, 0);
  }
})();
