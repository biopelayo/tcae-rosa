// app.js: rutas y pantallas de TCAE · Repaso (inicio, módulo y unidad), instalación y uso sin conexión.
// Las piezas comunes están en nucleo.js, las sesiones de preguntas en sesion.js y la lógica pura en repaso.js.

import { componerExamen, plantillaDeExamen } from './repaso.js';
import {
  INFO_MODO,
  MODOS,
  NBSP,
  almacen,
  anillo,
  aplicarColor,
  barra,
  boton,
  cadena,
  cargarIndice,
  cargarUnidad,
  colorDePantalla,
  cuentaDe,
  el,
  emblema,
  enlaceAtras,
  ensenar,
  estadoDe,
  fechaLocal,
  icono,
  montar,
  olvidarDatos,
  pantallaEstado,
  plural,
  porcentaje,
  posiciones,
  progresoGuardado,
  raiz,
  resumen,
  rutaModulo,
  rutaUnidad,
  soloLectores,
  todosLosItems,
} from './nucleo.js';
import { cerrarSesion, iniciarExamen, iniciarRonda, olvidarRecientes } from './sesion.js';

// ---------------------------------------------------------------------------
// Rutas
// ---------------------------------------------------------------------------

let turno = 0; // cada navegación sube el turno; lo que llegue tarde de una pantalla anterior se descarta
let rutaPintada = null;

function leerRuta() {
  const partes = window.location.hash
    .replace(/^#/, '')
    .split('/')
    .filter(Boolean)
    .map((p) => {
      try {
        return decodeURIComponent(p);
      } catch {
        return p;
      }
    });
  if (partes.length === 0) return { vista: 'inicio' };
  if (partes[0] === 'm' && partes.length === 2) return { vista: 'modulo', id: partes[1] };
  if (partes[0] === 'm' && partes.length === 3 && partes[2] === 'examen') return { vista: 'examen-modulo', id: partes[1] };
  if (partes[0] === 'u' && partes.length === 2) return { vista: 'unidad', id: partes[1] };
  if (partes[0] === 'u' && partes.length === 3 && (MODOS.includes(partes[2]) || partes[2] === 'fallos' || partes[2] === 'examen')) {
    return { vista: 'sesion', id: partes[1], modo: partes[2] };
  }
  return { vista: 'desconocida' };
}

async function pintar() {
  const miTurno = ++turno;
  if (rutaPintada !== null) posiciones.set(rutaPintada, window.scrollY);
  rutaPintada = window.location.hash || '#/';
  cerrarSesion();
  const ruta = leerRuta();
  const espera = window.setTimeout(() => {
    if (miTurno === turno) raiz.replaceChildren(el('p', { class: 'cargando' }, 'Cargando…'));
  }, 400);
  try {
    if (ruta.vista === 'desconocida') {
      window.location.replace('#/');
      return;
    }
    const indice = await cargarIndice();
    if (miTurno !== turno) return;
    if (ruta.vista === 'inicio') {
      pantallaInicio(indice, miTurno);
      return;
    }
    if (ruta.vista === 'modulo' || ruta.vista === 'examen-modulo') {
      const modulo = indice.modulos.find((m) => m.id === ruta.id);
      if (!modulo) {
        colorDePantalla(null);
        pantallaEstado('No encuentro ese módulo', 'Puede que el enlace sea antiguo.', '#/', 'Inicio');
      } else if (ruta.vista === 'modulo') pantallaModulo(modulo, miTurno);
      else await examenDeModulo(modulo, miTurno);
      return;
    }
    const ref = indice.unidades.get(ruta.id);
    if (!ref) {
      colorDePantalla(null);
      pantallaEstado('No encuentro esa unidad', 'Puede que el enlace sea antiguo.', '#/', 'Inicio');
      return;
    }
    let unidad;
    try {
      unidad = await cargarUnidad(ref);
    } catch (error) {
      console.error(error);
      if (miTurno === turno) pantallaFalloCarga(rutaModulo(ref.modulo.id), ref.modulo.corto, 'No se ha podido abrir esta unidad');
      return;
    }
    if (miTurno !== turno) return;
    if (ruta.vista === 'unidad') pantallaUnidad(unidad);
    else if (ruta.modo === 'examen') iniciarExamen(ref.modulo, [unidad], unidad);
    else iniciarRonda(unidad, ruta.modo);
  } catch (error) {
    console.error(error);
    if (miTurno === turno) {
      colorDePantalla(null);
      pantallaEstado(
        'No se ha podido cargar',
        'Comprueba la conexión y vuelve a intentarlo. Si ya la habías abierto con conexión, debería funcionar sin ella.',
        null,
        null,
        boton('boton-primario', 'Reintentar', pintar),
      );
    }
  } finally {
    window.clearTimeout(espera);
  }
}

// El examen de un módulo mezcla todas sus unidades: hay que tenerlas cargadas.
async function examenDeModulo(modulo, miTurno) {
  const cargas = await Promise.allSettled(modulo.unidades.map(cargarUnidad));
  if (miTurno !== turno) return;
  const unidades = cargas.filter((c) => c.status === 'fulfilled').map((c) => c.value);
  if (unidades.length === 0) {
    pantallaFalloCarga(rutaModulo(modulo.id), modulo.corto, 'No se ha podido preparar el examen');
    return;
  }
  iniciarExamen(modulo, unidades, null);
}

function pantallaFalloCarga(destino, etiqueta, titulo) {
  colorDePantalla(null);
  pantallaEstado(
    titulo,
    'Comprueba la conexión y vuelve a intentarlo. Las unidades que ya has abierto con conexión funcionan sin ella.',
    destino,
    etiqueta,
    boton('boton-primario', 'Reintentar', pintar),
  );
}

// Entrar en una sesión deja una marca en el historial para poder volver con «atrás».
function entrarEnSesion(evento, destino) {
  if (evento.metaKey || evento.ctrlKey || evento.shiftKey || evento.button > 0) return;
  evento.preventDefault();
  window.history.pushState({ conVuelta: true }, '', destino);
  pintar();
}

// ---------------------------------------------------------------------------
// Cuentas de progreso sin cargar las preguntas
// ---------------------------------------------------------------------------

// Progreso de cada unidad de un módulo y su suma. Con `cuenta` en el índice es inmediato.
async function resumenModulo(modulo, guardado) {
  const cuentas = await Promise.allSettled(modulo.unidades.map(cuentaDe));
  const porUnidad = new Map();
  const suma = { total: 0, sabidas: 0, fallos: 0, pct: 0, porModo: {} };
  for (const modo of MODOS) suma.porModo[modo] = 0;
  modulo.unidades.forEach((ref, i) => {
    if (cuentas[i].status !== 'fulfilled') {
      porUnidad.set(ref.id, null);
      return;
    }
    const cuenta = cuentas[i].value;
    const ficha = guardado.get(ref.id) || { sabidas: 0, fallos: 0, vistas: 0 };
    const sabidas = Math.min(ficha.sabidas, cuenta.total);
    porUnidad.set(ref.id, { total: cuenta.total, sabidas, fallos: ficha.fallos, vistas: ficha.vistas, pct: porcentaje(sabidas, cuenta.total) });
    suma.total += cuenta.total;
    suma.sabidas += sabidas;
    suma.fallos += ficha.fallos;
    for (const modo of MODOS) suma.porModo[modo] += cuenta[modo];
  });
  suma.pct = porcentaje(suma.sabidas, suma.total);
  return { ...suma, porUnidad };
}

// Cómo quedará el examen de prueba con lo que hay: «10 cortas, 5 imágenes y 1 de desarrollo».
function formaDelExamen(modulo, cuantas) {
  const bolsas = {};
  for (const modo of MODOS) bolsas[modo] = Array.from({ length: cuantas[modo] || 0 }, (_, i) => ({ clave: `${modo}/${i}` }));
  const nombres = {
    test: (n) => (n === 1 ? '1 pregunta de test' : `${n} preguntas de test`),
    cortas: (n) => (n === 1 ? '1 pregunta corta' : `${n} cortas`),
    visu: (n) => (n === 1 ? '1 imagen' : `${n} imágenes`),
    desarrollo: (n) => `${n} de desarrollo`,
  };
  const trozos = componerExamen(plantillaDeExamen(modulo.id, modulo.examen), bolsas).partes.map((parte) => nombres[parte.modo](parte.items.length));
  if (trozos.length === 0) return '';
  if (trozos.length === 1) return trozos[0];
  return `${trozos.slice(0, -1).join(', ')} y ${trozos[trozos.length - 1]}`;
}

// ---------------------------------------------------------------------------
// Inicio
// ---------------------------------------------------------------------------

function botonSeguir(indice) {
  const ultima = almacen.datos.ultima;
  const ref = ultima && indice.unidades.get(ultima.unidad);
  if (!ref) return null;
  const enlace = el(
    'a',
    { class: 'seguir', href: rutaUnidad(ref.id) },
    emblema(ref.modulo, 'emblema-seguir'),
    el(
      'span',
      { class: 'seguir-cuerpo' },
      el('span', { class: 'seguir-titulo' }, 'Seguir donde lo dejaste'),
      el('span', { class: 'seguir-sub' }, `${ref.modulo.corto} · Unidad ${ref.num}`),
    ),
    icono('adelante'),
  );
  aplicarColor(enlace, ref.modulo.color);
  return enlace;
}

function tarjetaModulo(modulo, guardado, miTurno) {
  const aro = anillo('anillo-tarjeta');
  aro.poner(0, `0${NBSP}%`);
  const n = modulo.unidades.length;
  const pendiente = el('span', { class: 'tarjeta-linea tarjeta-pendiente' }, NBSP);
  const aviso = el('span', { class: 'aviso-fallos', hidden: true });
  const tarjeta = el(
    'a',
    { class: 'tarjeta', href: rutaModulo(modulo.id) },
    emblema(modulo, 'emblema-tarjeta'),
    el(
      'span',
      { class: 'tarjeta-cuerpo' },
      el('span', { class: 'tarjeta-nombre' }, modulo.corto),
      soloLectores(` (${modulo.nombre}). `),
      el('span', { class: 'tarjeta-linea' }, plural(n, 'unidad', 'unidades')),
      soloLectores('. '),
      pendiente,
      soloLectores('. '),
    ),
    aro.nodo,
    aviso,
  );
  aplicarColor(tarjeta, modulo.color);
  resumenModulo(modulo, guardado).then((r) => {
    if (miTurno !== turno) return;
    aro.poner(r.pct, `${r.pct}${NBSP}%`);
    const pendientes = r.total - r.sabidas;
    if (r.total === 0) pendiente.textContent = 'Sin preguntas';
    else if (pendientes === 0) pendiente.textContent = 'Todo aprendido';
    else pendiente.textContent = `${pendientes} por aprender`;
    if (r.fallos > 0) {
      aviso.replaceChildren(icono('fallos'), plural(r.fallos, 'fallo por repasar', 'fallos por repasar'));
      aviso.hidden = false;
    }
  });
  return el('li', {}, tarjeta);
}

function pantallaInicio(indice, miTurno) {
  colorDePantalla(null);
  const guardado = progresoGuardado();
  const sinProgreso = Object.keys(almacen.datos.items).length === 0;
  const cabecera = el(
    'header',
    { class: 'banda portada' },
    el(
      'div',
      { class: 'columna' },
      el('img', { class: 'marca', src: 'identidad/marca.svg', alt: '', width: '64', height: '64' }),
      el('div', {}, el('h1', { tabindex: '-1', 'data-foco': true }, 'Repaso TCAE'), el('p', { class: 'portada-sub' }, 'Cuidados Auxiliares de Enfermería')),
    ),
  );
  const cuerpo = el(
    'main',
    { class: 'columna pantalla' },
    botonSeguir(indice),
    indice.modulos.length > 0
      ? [
          el('h2', { class: 'seccion' }, 'Módulos'),
          sinProgreso ? el('p', { class: 'ayuda' }, 'Elige un módulo para empezar a practicar.') : null,
          el('ul', { class: 'tarjetas' }, indice.modulos.map((modulo) => tarjetaModulo(modulo, guardado, miTurno))),
          el('div', { class: 'guia' }, enlaceDocumento('docs/guia.pdf', 'doc', 'Cómo se usa esta app')),
        ]
      : el('p', { class: 'ayuda' }, 'Todavía no hay contenido.'),
    pieInicio(),
  );
  fechaPintada = fechaLocal();
  montar('inicio', '', [cabecera, cuerpo], { conservarPosicion: true });
  programarDescarga();
}

// ---------------------------------------------------------------------------
// Módulo
// ---------------------------------------------------------------------------

function filaUnidad(ref, fichaLista) {
  const progreso = barra();
  const estado = el('span', { class: 'unidad-pct' }, NBSP);
  const fila = el(
    'a',
    { class: 'unidad-fila', href: rutaUnidad(ref.id) },
    el('span', { class: 'unidad-num', 'aria-hidden': 'true' }, String(ref.num)),
    el(
      'span',
      { class: 'unidad-cuerpo' },
      soloLectores(`Unidad ${ref.num}: `),
      el('span', { class: 'unidad-titulo' }, ref.titulo),
      el('span', { class: 'unidad-estado' }, progreso.nodo, estado),
    ),
    icono('adelante'),
  );
  fichaLista.then((ficha) => {
    if (!ficha) {
      estado.textContent = 'No disponible';
      return;
    }
    progreso.poner(ficha.pct);
    if (ficha.total === 0) estado.textContent = 'Vacía';
    else if (ficha.sabidas === ficha.total) estado.textContent = 'Completa';
    else if (ficha.vistas === 0) estado.textContent = 'Sin empezar';
    else estado.textContent = `${ficha.pct}${NBSP}%`;
    if (ficha.sabidas === ficha.total && ficha.total > 0) fila.classList.add('es-completa');
  });
  return el('li', {}, fila);
}

// Tarjeta de acción a todo el ancho (examen de prueba, repasar fallos).
function accion({ clase, dibujo, titulo, detalle, destino }) {
  const contenido = [
    el('span', { class: 'accion-icono' }, icono(dibujo)),
    el('span', { class: 'accion-cuerpo' }, el('span', { class: 'accion-titulo' }, titulo), detalle ? el('span', { class: 'accion-detalle' }, detalle) : null),
  ];
  if (!destino) return el('span', { class: `accion ${clase} es-inactiva`, role: 'link', 'aria-disabled': 'true' }, contenido);
  return el('a', { class: `accion ${clase}`, href: destino, onclick: (e) => entrarEnSesion(e, destino) }, contenido, icono('adelante'));
}

function pantallaModulo(modulo, miTurno) {
  colorDePantalla(modulo, true);
  const n = modulo.unidades.length;
  const aro = anillo('anillo-banda');
  aro.poner(0, `0${NBSP}%`);
  const sabes = el('p', { class: 'banda-dato' }, NBSP);
  const linea = el('p', { class: 'banda-linea' }, plural(n, 'unidad', 'unidades'));
  const huecoExamen = el('div', {});
  const listo = resumenModulo(modulo, progresoGuardado());
  listo.then((r) => {
    if (miTurno !== turno) return;
    aro.poner(r.pct, `${r.pct}${NBSP}%`);
    sabes.textContent = r.total > 0 ? `Te sabes ${r.sabidas} de ${r.total}` : 'Sin preguntas todavía';
    linea.textContent = [plural(n, 'unidad', 'unidades'), r.fallos > 0 ? plural(r.fallos, 'fallo por repasar', 'fallos por repasar') : ''].filter(Boolean).join(' · ');
    const forma = n > 1 ? formaDelExamen(modulo, r.porModo) : '';
    if (forma) {
      const destino = `${rutaModulo(modulo.id)}/examen`;
      huecoExamen.append(
        accion({ clase: 'accion-examen', dibujo: 'examen', titulo: 'Examen de prueba del módulo', detalle: `${forma}, de todas las unidades`, destino }),
      );
    }
  });

  const banda = el(
    'header',
    { class: 'banda' },
    el(
      'div',
      { class: 'columna' },
      el('nav', { 'aria-label': 'Volver' }, enlaceAtras('#/', 'Inicio')),
      el('div', { class: 'banda-titulo' }, emblema(modulo, 'emblema-banda'), el('h1', { tabindex: '-1', 'data-foco': true }, modulo.nombre)),
      el('div', { class: 'banda-progreso' }, aro.nodo, el('div', {}, sabes, linea)),
    ),
  );
  const cuerpo = el(
    'main',
    { class: 'columna pantalla' },
    huecoExamen,
    el('h2', { class: 'seccion' }, 'Unidades'),
    n > 0
      ? el('ol', { class: 'unidades' }, modulo.unidades.map((ref) => filaUnidad(ref, listo.then((r) => (miTurno === turno ? r.porUnidad.get(ref.id) : null)))))
      : el('p', { class: 'ayuda' }, 'Este módulo todavía no tiene unidades.'),
    modulo.simulacros
      ? [
          el('h2', { class: 'seccion' }, 'Simulacros en papel'),
          el('p', { class: 'ayuda' }, 'Tres exámenes del módulo entero, para imprimir y hacer a mano.'),
          el(
            'div',
            { class: 'documentos' },
            enlaceDocumento(modulo.simulacros.simulacros, 'examen', 'Exámenes'),
            enlaceDocumento(modulo.simulacros.soluciones, 'bien', 'Soluciones'),
            modulo.simulacros.ampliacion ? enlaceDocumento(modulo.simulacros.ampliacion, 'doc', 'Más allá de tu libro') : null,
          ),
        ]
      : null,
  );
  montar('modulo', modulo.corto, [banda, cuerpo], { conservarPosicion: true });
}

// ---------------------------------------------------------------------------
// Unidad
// ---------------------------------------------------------------------------

function enlaceDocumento(ruta, dibujo, texto) {
  return el(
    'a',
    { class: 'boton boton-tonal', href: ruta, target: '_blank', rel: 'noopener' },
    icono(dibujo),
    texto,
    soloLectores(' (PDF, se abre en otra pestaña)'),
  );
}

// `hueco` reserva la línea de la insignia en los modos que no la llevan, para que las barras de una fila queden a la misma altura.
function baldosa(unidad, modo, comoExamen, hueco) {
  const info = INFO_MODO[modo];
  const r = resumen(unidad[modo]);
  const destino = `${rutaUnidad(unidad.id)}/${modo}`;
  const progreso = barra();
  progreso.poner(r.pct);
  return el(
    'li',
    {},
    el(
      'a',
      { class: `baldosa${comoExamen ? ' es-examen' : ''}`, href: destino, onclick: (e) => entrarEnSesion(e, destino) },
      el('span', { class: 'baldosa-icono' }, icono(info.icono)),
      el('span', { class: 'baldosa-nombre' }, info.nombre),
      el('span', { class: 'baldosa-cuenta' }, plural(r.total, info.uno, info.varios)),
      el(
        'span',
        { class: 'baldosa-progreso' },
        progreso.nodo,
        el('span', { class: 'baldosa-pct', 'aria-hidden': 'true' }, `${r.pct}${NBSP}%`),
        soloLectores(`, te sabes ${r.sabidas}. `),
      ),
      comoExamen ? el('span', { class: 'insignia' }, icono('bien'), 'Como tu examen') : null,
      !comoExamen && hueco ? el('span', { class: 'baldosa-hueco', 'aria-hidden': 'true' }, 'Como tu examen') : null,
    ),
  );
}

function pantallaUnidad(unidad) {
  const ref = unidad.ref;
  const modulo = ref.modulo;
  colorDePantalla(modulo, true);
  const todos = todosLosItems(unidad);
  const r = resumen(todos);
  const vistas = todos.filter((item) => estadoDe(item)).length;
  let situacion = `Has visto ${vistas} de ${r.total}`;
  if (r.fallos > 0) situacion = plural(r.fallos, 'fallo por repasar', 'fallos por repasar');
  else if (vistas === 0) situacion = 'Sin empezar';
  else if (r.sabidas === r.total) situacion = 'Unidad completa';
  // Primero los modos que coinciden con el examen real del módulo, en el orden del examen.
  const conPreguntas = MODOS.filter((modo) => unidad[modo].length > 0);
  const deExamen = modulo.examen.filter((modo) => conPreguntas.includes(modo));
  const modos = [...deExamen, ...conPreguntas.filter((modo) => !deExamen.includes(modo))];

  const aro = anillo('anillo-banda');
  aro.poner(r.pct, `${r.pct}${NBSP}%`);
  const banda = el(
    'header',
    { class: 'banda' },
    el(
      'div',
      { class: 'columna' },
      el('nav', { 'aria-label': 'Volver' }, enlaceAtras(rutaModulo(modulo.id), modulo.corto)),
      el(
        'div',
        { class: 'banda-titulo' },
        el('span', { class: 'banda-num', 'aria-hidden': 'true' }, String(ref.num)),
        el('h1', { tabindex: '-1', 'data-foco': true }, soloLectores(`Unidad ${ref.num}: `), unidad.titulo),
      ),
      r.total > 0
        ? el(
            'div',
            { class: 'banda-progreso' },
            aro.nodo,
            el(
              'div',
              {},
              el('p', { class: 'banda-dato' }, `Te sabes ${r.sabidas} de ${r.total}`),
              el('p', { class: 'banda-linea' }, situacion),
            ),
          )
        : null,
    ),
  );

  const cuantas = {};
  for (const modo of MODOS) cuantas[modo] = unidad[modo].length;
  const forma = formaDelExamen(modulo, cuantas);
  const cuerpo = el(
    'main',
    { class: 'columna pantalla' },
    modos.length > 0
      ? [
          el('h2', { class: 'seccion' }, 'Practicar'),
          el('ul', { class: `baldosas${modos.length % 2 === 1 ? ' es-impar' : ''}` }, modos.map((modo) => baldosa(unidad, modo, deExamen.includes(modo), deExamen.length > 0))),
          el('h2', { class: 'seccion' }, 'Ponerte a prueba'),
          el(
            'div',
            { class: 'acciones-unidad' },
            accion({ clase: 'accion-examen', dibujo: 'examen', titulo: 'Examen de prueba', detalle: forma, destino: `${rutaUnidad(unidad.id)}/examen` }),
            r.fallos > 0
              ? accion({
                  clase: 'accion-fallos',
                  dibujo: 'fallos',
                  titulo: 'Repasar mis fallos',
                  detalle: plural(r.fallos, 'pendiente', 'pendientes'),
                  destino: `${rutaUnidad(unidad.id)}/fallos`,
                })
              : accion({ clase: 'accion-fallos', dibujo: 'fallos', titulo: 'Repasar mis fallos', detalle: 'No tienes fallos pendientes' }),
          ),
        ]
      : el('p', { class: 'ayuda' }, 'Esta unidad todavía no tiene preguntas.'),
    ref.apuntes || ref.deck
      ? [
          el('h2', { class: 'seccion' }, 'Estudiar'),
          el(
            'div',
            { class: 'documentos' },
            ref.apuntes ? enlaceDocumento(ref.apuntes, 'doc', 'Apuntes') : null,
            ref.deck ? enlaceDocumento(ref.deck, 'diapos', 'Diapositivas') : null,
          ),
        ]
      : null,
    unidad.libro ? el('p', { class: 'meta unidad-libro' }, icono('libro'), `Libro: ${unidad.libro}`) : null,
  );
  montar('unidad', `Unidad ${ref.num}`, [banda, cuerpo]);
}

// ---------------------------------------------------------------------------
// Pie del inicio: avisos, instalación, estado sin conexión y borrado del progreso
// ---------------------------------------------------------------------------

let eventoInstalar = null;
let sinConexion = 'pendiente'; // 'pendiente' | 'lista'
let fechaPintada = '';

function esIOS() {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

function estaInstalada() {
  return window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
}

function pieInicio(mensaje) {
  const pie = el('footer', { class: 'pie', id: 'pie' });
  if (mensaje) pie.append(el('p', { role: 'status' }, mensaje));
  if (!almacen.persistente) {
    pie.append(el('p', { class: 'aviso' }, 'Este navegador no deja guardar el progreso. Puedes practicar, pero al cerrar se pierde lo que lleves.'));
  }
  if (eventoInstalar && !estaInstalada()) {
    pie.append(
      el(
        'button',
        {
          class: 'boton boton-borde boton-ancho',
          type: 'button',
          onclick: async () => {
            const evento = eventoInstalar;
            eventoInstalar = null;
            try {
              await evento.prompt();
            } catch {
              // El navegador ya no ofrece la instalación: no hay nada que hacer.
            }
            refrescarPie();
          },
        },
        'Instalar en el móvil',
      ),
    );
  } else if (esIOS() && !estaInstalada()) {
    pie.append(el('p', {}, 'Para tenerla como una app: toca el botón Compartir del navegador y elige «Añadir a pantalla de inicio».'));
  }
  if (sinConexion === 'lista') pie.append(el('p', {}, 'Guardada en este móvil: funciona sin conexión.'));
  pie.append(bloqueBorrar());
  return pie;
}

function refrescarPie(mensaje) {
  const actual = document.getElementById('pie');
  if (actual && document.body.dataset.pantalla === 'inicio') actual.replaceWith(pieInicio(mensaje));
}

function bloqueBorrar() {
  const caja = el('div', {});
  const enlace = () => el('button', { class: 'enlace-discreto', type: 'button', onclick: () => preguntar() }, 'Borrar mi progreso');
  const preguntar = () => {
    const cancelar = el('button', { class: 'boton boton-borde', type: 'button', onclick: () => caja.replaceChildren(enlace()) }, 'Cancelar');
    const confirmar = el(
      'button',
      {
        class: 'boton boton-mal',
        type: 'button',
        onclick: async () => {
          almacen.borrar();
          olvidarRecientes();
          await pintar();
          refrescarPie('Progreso borrado.');
        },
      },
      'Sí, borrar',
    );
    caja.replaceChildren(
      el(
        'div',
        { class: 'confirmar', role: 'group', 'aria-label': 'Confirmar el borrado' },
        el('p', {}, '¿Borrar todo tu progreso? Se olvida lo que ya te sabes y tus fallos. No se puede deshacer.'),
        el('div', { class: 'confirmar-botones' }, cancelar, confirmar),
      ),
    );
    cancelar.focus();
    ensenar(caja);
  };
  caja.append(enlace());
  return caja;
}

// ---------------------------------------------------------------------------
// Sin conexión: service worker y descarga del contenido en segundo plano
// ---------------------------------------------------------------------------

let descargaProgramada = false;

function programarDescarga() {
  if (descargaProgramada) return;
  descargaProgramada = true;
  window.setTimeout(() => {
    descargarContenido().catch(() => {
      descargaProgramada = false;
    });
  }, 1500);
}

// Guarda en la caché los datos y las imágenes que falten, para que todas las unidades funcionen
// sin conexión aunque no se hayan abierto nunca. Los PDF no: esos se guardan al abrirlos.
let hayVersionNueva = false;

async function descargarContenido() {
  if (!('caches' in window) || !('serviceWorker' in navigator) || !window.location.protocol.startsWith('http')) return;
  if (navigator.connection && navigator.connection.saveData) return;
  await navigator.serviceWorker.ready;
  if (!navigator.serviceWorker.controller) {
    await new Promise((listo) => navigator.serviceWorker.addEventListener('controllerchange', listo, { once: true }));
  }
  const indice = await cargarIndice();
  const rutas = new Set(['datos/indice.json']);
  let completo = true;
  for (const modulo of indice.modulos) if (modulo.emblema) rutas.add(modulo.emblema);
  for (const ref of indice.unidades.values()) {
    rutas.add(ref.datos);
    try {
      const unidad = await cargarUnidad(ref);
      for (const item of todosLosItems(unidad)) {
        if (cadena(item.imagen)) rutas.add(item.imagen);
        if (item.foto && cadena(item.foto.src)) rutas.add(item.foto.src);
      }
    } catch {
      completo = false;
    }
  }
  const cola = [...rutas].map((ruta) => new URL(ruta, document.baseURI).href);
  const recibidas = [];
  const trabajar = async () => {
    while (cola.length > 0) {
      if (hayVersionNueva) {
        completo = false; // se retoma al recargar, ya con la versión nueva
        return;
      }
      const url = cola.pop();
      try {
        if (await window.caches.match(url)) continue;
        const respuesta = await fetch(url);
        await respuesta.arrayBuffer(); // sin leerla entera, la petición queda abierta y retrasa el cambio de versión
        // Una imagen que no existe no impide el uso sin conexión; un fallo de red, sí.
        if (respuesta.ok) recibidas.push(url);
        else if (respuesta.status !== 404) completo = false;
      } catch {
        completo = false;
      }
    }
  };
  await Promise.all([trabajar(), trabajar(), trabajar(), trabajar()]);
  if (!completo) {
    descargaProgramada = false;
    return;
  }
  // Solo se anuncia si de verdad ha quedado todo guardado. Si el móvil no deja (sin sitio, por
  // ejemplo), no se dice nada y tampoco se vuelve a bajar todo en esta visita.
  for (const url of recibidas) {
    if (!(await estaGuardada(url))) return;
  }
  sinConexion = 'lista';
  refrescarPie();
}

// El service worker guarda cada respuesta al pasar; se le dan unos instantes por si aún está en ello.
async function estaGuardada(url) {
  for (let intento = 0; intento < 4; intento += 1) {
    if (await window.caches.match(url)) return true;
    await new Promise((seguir) => setTimeout(seguir, 150));
  }
  return false;
}

function registrarServiceWorker() {
  if (!('serviceWorker' in navigator) || !window.location.protocol.startsWith('http')) return;
  navigator.serviceWorker
    .register('sw.js')
    .then((registro) => {
      // El navegador no cambia de versión mientras la antigua tenga descargas en marcha: se paran.
      const mirar = () => {
        if (registro.active && (registro.installing || registro.waiting)) hayVersionNueva = true;
      };
      registro.addEventListener('updatefound', mirar);
      mirar();
    })
    .catch((error) => console.warn('[sw] No se ha podido registrar:', error));
  // El service worker avisa cuando ha encontrado datos nuevos al revalidar.
  navigator.serviceWorker.addEventListener('message', (evento) => {
    if (!evento.data || evento.data.tipo !== 'datos-actualizados') return;
    olvidarDatos();
    const pantalla = document.body.dataset.pantalla;
    if (pantalla === 'inicio' || pantalla === 'modulo' || pantalla === 'unidad') {
      posiciones.set(window.location.hash || '#/', window.scrollY);
      pintar();
    }
  });
}

// ---------------------------------------------------------------------------
// Arranque
// ---------------------------------------------------------------------------

window.addEventListener('beforeinstallprompt', (evento) => {
  evento.preventDefault();
  eventoInstalar = evento;
  refrescarPie();
});

window.addEventListener('appinstalled', () => {
  eventoInstalar = null;
  refrescarPie();
});

document.addEventListener('visibilitychange', () => {
  // Al volver a la app otro día, el inicio se pone al día.
  if (!document.hidden && document.body.dataset.pantalla === 'inicio' && fechaPintada !== fechaLocal()) pintar();
});

if ('scrollRestoration' in window.history) window.history.scrollRestoration = 'manual';
window.addEventListener('hashchange', pintar);

almacen.cargar();
registrarServiceWorker();
pintar();
