// nucleo.js: piezas comunes de TCAE · Repaso.
// Utilidades de DOM, progreso guardado en el móvil, carga de datos y color de cada módulo.
// Sin dependencias. La lógica de repetición, la racha y el examen de prueba viven en repaso.js.

import { MODOS, actualizarEstado, actualizarRacha, esFalloPendiente, estaDominado, rachaVigente } from './repaso.js';

export { MODOS };

export const NBSP = '\u00A0';
const CLAVE_ALMACEN = 'tcae_rosa_v1';
const PAUSA_TOQUE_MS = 350; // evita que un doble toque responda también a lo que aparece debajo del dedo

export const INFO_MODO = {
  test: { nombre: 'Test', corto: 'Test', icono: 'test', uno: 'pregunta', varios: 'preguntas' },
  visu: { nombre: 'Imágenes', corto: 'Imágenes', icono: 'visu', uno: 'imagen', varios: 'imágenes' },
  cortas: { nombre: 'Preguntas cortas', corto: 'Cortas', icono: 'cortas', uno: 'pregunta', varios: 'preguntas' },
  desarrollo: { nombre: 'Desarrollo', corto: 'Desarrollo', icono: 'desarrollo', uno: 'pregunta', varios: 'preguntas' },
};

export const raiz = document.getElementById('app');

// ---------------------------------------------------------------------------
// Utilidades de DOM
// ---------------------------------------------------------------------------

export function el(etiqueta, props = {}, ...hijos) {
  const nodo = document.createElement(etiqueta);
  for (const [clave, valor] of Object.entries(props || {})) {
    if (valor == null || valor === false) continue;
    if (clave === 'class') nodo.className = valor;
    else if (clave.startsWith('on')) nodo.addEventListener(clave.slice(2), valor);
    else if (valor === true) nodo.setAttribute(clave, '');
    else nodo.setAttribute(clave, valor);
  }
  for (const hijo of hijos.flat(Infinity)) {
    if (hijo == null || hijo === false) continue;
    nodo.append(hijo);
  }
  return nodo;
}

const SVG = 'http://www.w3.org/2000/svg';

function svg(etiqueta, atributos = {}) {
  const nodo = document.createElementNS(SVG, etiqueta);
  for (const [clave, valor] of Object.entries(atributos)) nodo.setAttribute(clave, valor);
  return nodo;
}

export function icono(nombre, clase = '') {
  const dibujo = svg('svg', { class: `icono ${clase}`.trim(), 'aria-hidden': 'true', focusable: 'false' });
  dibujo.append(svg('use', { href: `#i-${nombre}` }));
  return dibujo;
}

export function soloLectores(texto) {
  return el('span', { class: 'solo-lectores' }, texto);
}

export const cadena = (valor) => (typeof valor === 'string' ? valor.trim() : '');

export function parrafos(texto) {
  return String(texto || '')
    .split(/\n+/)
    .map((linea) => linea.trim())
    .filter(Boolean)
    .map((linea) => el('p', {}, linea));
}

export function plural(n, uno, varios) {
  return `${n}${NBSP}${n === 1 ? uno : varios}`;
}

export function porcentaje(parte, total) {
  return total > 0 ? Math.round((100 * parte) / total) : 0;
}

// «7,5», «10», «3,3»: coma decimal y sin decimal cuando es cero.
export function cifra(numero) {
  return String(Math.round(numero * 10) / 10).replace('.', ',');
}

export function sinMovimiento() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function ensenar(nodo, bloque = 'nearest') {
  requestAnimationFrame(() => nodo.scrollIntoView({ block: bloque, behavior: sinMovimiento() ? 'auto' : 'smooth' }));
}

// Vibración corta al corregir, solo donde el navegador la tiene (en iPhone no existe).
export function vibrar(patron) {
  if (typeof navigator.vibrate !== 'function') return;
  // Sin un toque previo el navegador la bloquea y deja un aviso en la consola: mejor no pedirla.
  if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
  try {
    navigator.vibrate(patron);
  } catch {
    // Hay navegadores que la bloquean si no ha habido un toque: no pasa nada.
  }
}

export function boton(clase, contenido, alPulsar) {
  return el('button', { class: `boton boton-ancho ${clase}`, type: 'button', onclick: alPulsar }, contenido);
}

// Botón que ignora los toques durante un instante después de aparecer.
export function botonConPausa(clase, contenido, alPulsar) {
  const desde = performance.now() + PAUSA_TOQUE_MS;
  return boton(clase, contenido, () => {
    if (performance.now() >= desde) alPulsar();
  });
}

// Anillo de progreso. `poner(pct, texto)` mueve el arco y cambia la cifra del centro.
// `centro` es un nodo propio para el interior (por ejemplo, el titular del resultado).
export function anillo(clase = '', grosor = 7, centro = null) {
  const LADO = 64;
  const radio = (LADO - grosor) / 2;
  const largo = 2 * Math.PI * radio;
  const circulo = (tipo) =>
    svg('circle', { class: tipo, cx: LADO / 2, cy: LADO / 2, r: radio, fill: 'none', 'stroke-width': grosor });
  const avance = circulo('anillo-avance');
  avance.setAttribute('stroke-linecap', 'round');
  avance.setAttribute('stroke-dasharray', largo.toFixed(2));
  avance.setAttribute('transform', `rotate(-90 ${LADO / 2} ${LADO / 2})`);
  avance.style.strokeDashoffset = largo.toFixed(2);
  const dibujo = svg('svg', { viewBox: `0 0 ${LADO} ${LADO}`, 'aria-hidden': 'true', focusable: 'false' });
  dibujo.append(circulo('anillo-pista'), avance);
  const texto = centro || el('span', { class: 'anillo-cifra' });
  const nodo = el(centro ? 'div' : 'span', { class: `anillo ${clase}`.trim() }, dibujo, texto);
  return {
    nodo,
    texto,
    poner(pct, contenido) {
      const p = Math.max(0, Math.min(100, Number(pct) || 0));
      nodo.classList.toggle('es-vacio', p === 0);
      avance.style.strokeDashoffset = (largo * (1 - p / 100)).toFixed(2);
      if (contenido != null) texto.replaceChildren(...[contenido].flat());
    },
  };
}

// Barra fina de progreso. `poner(pct)` la rellena.
export function barra(clase = '') {
  const relleno = el('span', { class: 'barrita-relleno' });
  const nodo = el('span', { class: `barrita ${clase}`.trim(), 'aria-hidden': 'true' }, relleno);
  return {
    nodo,
    poner(pct) {
      relleno.style.transform = `scaleX(${Math.max(0, Math.min(100, Number(pct) || 0)) / 100})`;
    },
  };
}

// ---------------------------------------------------------------------------
// Progreso (localStorage). Si no se puede guardar, la app sigue con lo que tiene en memoria.
// ---------------------------------------------------------------------------

function progresoVacio() {
  return {
    v: 1,
    items: {},
    hoy: { fecha: '', n: 0 },
    racha: { dias: 0, ultimo: '', mejor: 0 },
    ultima: null,
    prefs: { visu: 'elegir' },
  };
}

export function fechaLocal(d = new Date()) {
  const dos = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
}

export const almacen = {
  persistente: true,
  datos: progresoVacio(),

  cargar() {
    let texto = null;
    try {
      texto = window.localStorage.getItem(CLAVE_ALMACEN);
    } catch {
      this.persistente = false;
      return;
    }
    if (texto) {
      try {
        const leido = JSON.parse(texto);
        if (leido && typeof leido === 'object') {
          const base = progresoVacio();
          const hoy = leido.hoy && typeof leido.hoy === 'object' ? leido.hoy : base.hoy;
          // Progreso guardado antes de que existiera la racha: el último día practicado cuenta como uno.
          const racha =
            leido.racha && typeof leido.racha === 'object'
              ? leido.racha
              : Number(hoy.n) > 0
                ? actualizarRacha(undefined, hoy.fecha)
                : base.racha;
          this.datos = {
            ...base,
            ...leido,
            items: leido.items && typeof leido.items === 'object' ? leido.items : {},
            hoy,
            racha,
            prefs: { ...base.prefs, ...(leido.prefs || {}) },
          };
        }
      } catch {
        // Datos ilegibles: se empieza de cero sin bloquear la app.
        this.datos = progresoVacio();
      }
    }
    this.guardar();
  },

  guardar() {
    if (!this.persistente) return;
    try {
      window.localStorage.setItem(CLAVE_ALMACEN, JSON.stringify(this.datos));
    } catch {
      this.persistente = false;
    }
  },

  borrar() {
    this.datos = { ...progresoVacio(), prefs: this.datos.prefs };
    this.guardar();
  },

  // Apunta una respuesta: caja del ítem, preguntas de hoy, racha y dónde se quedó.
  apuntar(item, resultado) {
    const hoy = fechaLocal();
    this.datos.items[item.clave] = actualizarEstado(this.datos.items[item.clave], resultado, Date.now());
    this.datos.hoy = { fecha: hoy, n: practicadoHoy() + 1 };
    this.datos.racha = actualizarRacha(this.datos.racha, hoy);
    this.datos.ultima = { unidad: item.unidad };
    this.guardar();
  },
};

export function practicadoHoy() {
  const hoy = almacen.datos.hoy;
  return hoy && hoy.fecha === fechaLocal() ? Number(hoy.n) || 0 : 0;
}

export function diasDeRacha() {
  return rachaVigente(almacen.datos.racha, fechaLocal());
}

export function estadoDe(item) {
  return almacen.datos.items[item.clave];
}

// Resumen de una lista de ítems ya cargados: cuántos hay, cuántos se sabe y cuántos fallos quedan.
export function resumen(items) {
  const total = items.length;
  const sabidas = items.filter((item) => estaDominado(estadoDe(item))).length;
  const fallos = items.filter((item) => esFalloPendiente(estadoDe(item))).length;
  return { total, sabidas, fallos, pct: porcentaje(sabidas, total) };
}

// Lo mismo, pero por unidad y sin cargar sus preguntas: sale de las claves guardadas
// («unidad/modo/id»). Se usa en el inicio y en la lista de unidades junto con `ref.cuenta`.
export function progresoGuardado() {
  const porUnidad = new Map();
  for (const [clave, estado] of Object.entries(almacen.datos.items)) {
    const corte = clave.indexOf('/');
    if (corte <= 0) continue;
    const unidad = clave.slice(0, corte);
    let ficha = porUnidad.get(unidad);
    if (!ficha) {
      ficha = { sabidas: 0, fallos: 0, vistas: 0 };
      porUnidad.set(unidad, ficha);
    }
    ficha.vistas += 1;
    if (estaDominado(estado)) ficha.sabidas += 1;
    if (esFalloPendiente(estado)) ficha.fallos += 1;
  }
  return porUnidad;
}

// ---------------------------------------------------------------------------
// Datos: índice y unidades
// ---------------------------------------------------------------------------

let promesaIndice = null;
const promesasUnidad = new Map();
const unidadesCargadas = new Map();

async function pedirJSON(ruta) {
  const respuesta = await fetch(ruta, { cache: 'no-cache' });
  if (!respuesta.ok) throw new Error(`${ruta}: respuesta ${respuesta.status}`);
  return respuesta.json();
}

// Colores de un módulo: cinco tonos de oscuro a claro. Si el índice no los trae, el verde de la app.
export const COLOR_BASE = ['#2D6A4F', '#52B788', '#95D5B2', '#D8F3DC', '#F1FAF4'];
const HEX = /^#[0-9a-f]{6}$/i;

function colorSeguro(valor) {
  return Array.isArray(valor) && valor.length === 5 && valor.every((tono) => HEX.test(String(tono))) ? valor.map(String) : COLOR_BASE;
}

function cuentaSegura(valor) {
  if (!valor || typeof valor !== 'object') return null;
  const cuenta = { total: 0 };
  for (const modo of MODOS) {
    const n = Math.max(0, Math.trunc(Number(valor[modo])) || 0);
    cuenta[modo] = n;
    cuenta.total += n;
  }
  return cuenta;
}

function normalizarIndice(crudo) {
  const modulos = [];
  const unidades = new Map();
  for (const m of Array.isArray(crudo && crudo.modulos) ? crudo.modulos : []) {
    if (!m || !cadena(m.id)) continue;
    const modulo = {
      id: m.id,
      nombre: cadena(m.nombre) || m.id,
      corto: cadena(m.corto) || cadena(m.nombre) || m.id,
      color: colorSeguro(m.color),
      emblema: cadena(m.emblema),
      examen: (Array.isArray(m.examen) ? m.examen : []).filter((modo) => MODOS.includes(modo)),
      simulacros: m.simulacros && cadena(m.simulacros.simulacros) && cadena(m.simulacros.soluciones) ? { ...m.simulacros } : null,
      unidades: [],
    };
    (Array.isArray(m.unidades) ? m.unidades : []).forEach((u, i) => {
      if (!u || !cadena(u.id) || !cadena(u.datos) || unidades.has(u.id)) return;
      const ref = {
        id: u.id,
        num: u.num ?? i + 1,
        titulo: cadena(u.titulo) || u.id,
        datos: u.datos,
        apuntes: cadena(u.apuntes),
        deck: cadena(u.deck),
        cuenta: cuentaSegura(u.cuenta),
        modulo,
      };
      modulo.unidades.push(ref);
      unidades.set(ref.id, ref);
    });
    modulos.push(modulo);
  }
  return { modulos, unidades };
}

export function cargarIndice() {
  if (!promesaIndice) {
    promesaIndice = pedirJSON('datos/indice.json')
      .then(normalizarIndice)
      .catch((error) => {
        promesaIndice = null;
        throw error;
      });
  }
  return promesaIndice;
}

function normalizarUnidad(crudo, ref) {
  const unidad = {
    id: ref.id,
    ref,
    titulo: cadena(crudo && crudo.titulo) || ref.titulo,
    libro: cadena(crudo && crudo.libro),
    test: [],
    visu: [],
    cortas: [],
    desarrollo: [],
  };
  const validar = {
    test: (it) =>
      cadena(it.pregunta) &&
      Array.isArray(it.opciones) &&
      it.opciones.length >= 2 &&
      it.opciones.every((o) => cadena(String(o))) &&
      Number.isInteger(it.correcta) &&
      it.correcta >= 0 &&
      it.correcta < it.opciones.length,
    visu: (it) => cadena(it.nombre) && cadena(it.imagen),
    cortas: (it) => cadena(it.pregunta) && cadena(it.respuesta),
    desarrollo: (it) => cadena(it.pregunta) && (Array.isArray(it.guion) || cadena(it.respuesta_modelo)),
  };
  for (const modo of MODOS) {
    const vistos = new Set();
    const lista = Array.isArray(crudo && crudo[modo]) ? crudo[modo] : [];
    lista.forEach((it, i) => {
      const id = it && (cadena(it.id) || (it.id != null ? String(it.id) : ''));
      if (!it || !id || vistos.has(id) || !validar[modo](it)) {
        console.warn(`[datos] ${ref.id}, ${modo}, posición ${i + 1}: ítem descartado (falta el id, está repetido o le faltan campos).`);
        return;
      }
      vistos.add(id);
      const item = { ...it, id, modo, unidad: ref.id, clave: `${ref.id}/${modo}/${id}` };
      if (modo === 'test') item.opciones = it.opciones.map(String);
      if (modo === 'desarrollo') item.guion = (Array.isArray(it.guion) ? it.guion : []).map(String).filter((p) => p.trim());
      unidad[modo].push(item);
    });
  }
  return unidad;
}

export function cargarUnidad(ref) {
  if (!promesasUnidad.has(ref.id)) {
    const promesa = pedirJSON(ref.datos)
      .then((crudo) => {
        const unidad = normalizarUnidad(crudo, ref);
        unidadesCargadas.set(ref.id, unidad);
        return unidad;
      })
      .catch((error) => {
        promesasUnidad.delete(ref.id);
        throw error;
      });
    promesasUnidad.set(ref.id, promesa);
  }
  return promesasUnidad.get(ref.id);
}

// La unidad (ya cargada) a la que pertenece un ítem. Hace falta en el examen de un módulo entero.
export function unidadDe(item) {
  return unidadesCargadas.get(item.unidad);
}

export function todosLosItems(unidad) {
  return MODOS.flatMap((modo) => unidad[modo]);
}

// Cuántas preguntas tiene una unidad por modo. Si el índice lo trae, no hace falta cargarla.
export async function cuentaDe(ref) {
  if (ref.cuenta) return ref.cuenta;
  const unidad = await cargarUnidad(ref);
  const cuenta = { total: 0 };
  for (const modo of MODOS) {
    cuenta[modo] = unidad[modo].length;
    cuenta.total += cuenta[modo];
  }
  return cuenta;
}

// El service worker ha encontrado datos nuevos: lo siguiente que se pinte los vuelve a pedir.
export function olvidarDatos() {
  promesaIndice = null;
  promesasUnidad.clear();
}

// ---------------------------------------------------------------------------
// Color de módulo
// ---------------------------------------------------------------------------

// Tinta para escribir sobre los tonos claros del módulo: su color principal oscurecido.
function oscurecer(hex, parte) {
  const canal = (i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * parte);
  return `#${[1, 3, 5].map((i) => canal(i).toString(16).padStart(2, '0')).join('')}`;
}

// Pone en `nodo` las variables de color de un módulo. Lo que cuelga de él las hereda.
export function aplicarColor(nodo, color) {
  const tonos = colorSeguro(color);
  tonos.forEach((tono, i) => nodo.style.setProperty(i === 0 ? '--mod' : `--mod-${i + 1}`, tono));
  nodo.style.setProperty('--mod-tinta', oscurecer(tonos[0], 0.78));
  nodo.style.setProperty('--mod-fuerte', oscurecer(tonos[0], 0.86));
}

const metaTema = document.querySelector('meta[name="theme-color"]');

// Color de toda la pantalla: el del módulo en el que se está, o el verde de la app en el inicio.
// `conBanda` dice si la pantalla empieza con la banda de color (para teñir la barra del navegador).
export function colorDePantalla(modulo, conBanda = false) {
  const tonos = modulo ? modulo.color : COLOR_BASE;
  aplicarColor(document.documentElement, tonos);
  if (metaTema) metaTema.setAttribute('content', conBanda ? tonos[0] : '#FFFFFF');
}

// ---------------------------------------------------------------------------
// Montaje de pantallas
// ---------------------------------------------------------------------------

export const posiciones = new Map();

export function montar(pantalla, tituloDocumento, nodos, { conservarPosicion = false } = {}) {
  document.body.dataset.pantalla = pantalla;
  raiz.replaceChildren(...nodos.filter(Boolean));
  document.title = tituloDocumento ? `${tituloDocumento} · TCAE` : 'TCAE · Repaso';
  const y = conservarPosicion ? posiciones.get(window.location.hash || '#/') || 0 : 0;
  window.scrollTo(0, y);
  const foco = raiz.querySelector('[data-foco]');
  if (foco) foco.focus({ preventScroll: true });
}

export function enlaceAtras(destino, texto) {
  return el('a', { class: 'atras', href: destino }, icono('atras'), texto);
}

export function pantallaEstado(titulo, texto, destino, etiqueta, accion) {
  montar('estado', titulo, [
    destino ? el('nav', { class: 'barra', 'aria-label': 'Volver' }, el('div', { class: 'columna' }, enlaceAtras(destino, etiqueta))) : null,
    el(
      'main',
      { class: 'columna pantalla estado' },
      el('h1', { class: 'titular', tabindex: '-1', 'data-foco': true }, titulo),
      el('p', {}, texto),
      accion || null,
    ),
  ]);
}

export function rutaUnidad(id) {
  return `#/u/${encodeURIComponent(id)}`;
}

export function rutaModulo(id) {
  return `#/m/${encodeURIComponent(id)}`;
}

// Emblema de un módulo. Si no hay o no carga, una ficha con su inicial.
export function emblema(modulo, clase = '') {
  const inicial = () => el('span', { class: `emblema emblema-letra ${clase}`.trim(), 'aria-hidden': 'true' }, modulo.corto.slice(0, 1).toUpperCase());
  if (!modulo.emblema) return inicial();
  const img = el('img', { class: `emblema ${clase}`.trim(), src: modulo.emblema, alt: '', width: '56', height: '56', decoding: 'async' });
  img.addEventListener('error', () => img.replaceWith(inicial()));
  return img;
}
