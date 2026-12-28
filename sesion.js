// sesion.js: una sesión de preguntas (ronda de práctica, repaso de fallos o examen de prueba),
// las cuatro formas de preguntar y la pantalla de resultado.

import { armarRonda, barajar, componerExamen, elegirParecidas, esFalloPendiente, notaDeExamen, partirSupuesto, plantillaDeExamen, puntosDeRespuesta } from './repaso.js';
import {
  INFO_MODO,
  MODOS,
  NBSP,
  almacen,
  anillo,
  boton,
  botonConPausa,
  cadena,
  cifra,
  colorDePantalla,
  el,
  ensenar,
  estadoDe,
  icono,
  montar,
  pantallaEstado,
  parrafos,
  plural,
  porcentaje,
  rutaModulo,
  rutaUnidad,
  soloLectores,
  todosLosItems,
  unidadDe,
  vibrar,
} from './nucleo.js';

const TAM_RONDA = 10;
const UMBRAL_DESARROLLO = 0.7;
const VIBRA_BIEN = 18;
const VIBRA_MAL = [45, 70, 45];

let sesion = null;
const recientes = [];

export function cerrarSesion() {
  cerrarVisor();
  sesion = null;
}

export function olvidarRecientes() {
  recientes.length = 0;
}

// ---------------------------------------------------------------------------
// Arranque de cada tipo de sesión
// ---------------------------------------------------------------------------

function fallosDe(unidad) {
  return todosLosItems(unidad).filter((item) => esFalloPendiente(estadoDe(item)));
}

// Ronda de práctica de un modo, o de «fallos» (mezcla los fallos pendientes de toda la unidad).
export function iniciarRonda(unidad, modo) {
  const bolsa = modo === 'fallos' ? fallosDe(unidad) : unidad[modo];
  const items = armarRonda(bolsa, almacen.datos.items, Date.now(), TAM_RONDA, recientes);
  const destino = rutaUnidad(unidad.id);
  if (items.length === 0) {
    pantallaEstado(
      modo === 'fallos' ? 'No tienes fallos pendientes' : 'Aquí todavía no hay preguntas',
      modo === 'fallos' ? 'Cuando falles alguna pregunta de esta unidad, aparecerá aquí para repasarla.' : 'Prueba con otro modo de esta unidad.',
      destino,
      `Unidad ${unidad.ref.num}`,
    );
    return;
  }
  abrir({
    tipo: modo === 'fallos' ? 'fallos' : 'ronda',
    modulo: unidad.ref.modulo,
    titulo: modo === 'fallos' ? 'Mis fallos' : INFO_MODO[modo].nombre,
    lugar: `Unidad ${unidad.ref.num}`,
    items,
    volver: destino,
    volverTexto: 'Volver a la unidad',
    otraTexto: 'Otra ronda',
    otra: () => iniciarRonda(unidad, modo),
    hayOtra: () => modo !== 'fallos' || fallosDe(unidad).length > 0,
    cierre: () => (modo === 'fallos' && fallosDe(unidad).length === 0 ? 'Ya no te quedan fallos pendientes en esta unidad.' : ''),
  });
}

// Examen de prueba con la forma del examen real del módulo. `unidades` es una unidad o todas las del módulo.
export function iniciarExamen(modulo, unidades, unidad = null) {
  const bolsas = {};
  for (const modo of MODOS) bolsas[modo] = unidades.flatMap((u) => u[modo]);
  const examen = componerExamen(plantillaDeExamen(modulo.id, modulo.examen), bolsas);
  const destino = unidad ? rutaUnidad(unidad.id) : rutaModulo(modulo.id);
  if (examen.items.length === 0) {
    pantallaEstado('Todavía no hay preguntas para el examen', 'Vuelve cuando la unidad tenga preguntas.', destino, unidad ? `Unidad ${unidad.ref.num}` : modulo.corto);
    return;
  }
  abrir({
    tipo: 'examen',
    modulo,
    titulo: 'Examen de prueba',
    lugar: unidad ? `Unidad ${unidad.ref.num}` : modulo.corto,
    items: examen.items,
    partes: examen.partes,
    volver: destino,
    volverTexto: unidad ? 'Volver a la unidad' : 'Volver al módulo',
    otraTexto: 'Otro examen',
    otra: () => iniciarExamen(modulo, unidades, unidad),
    hayOtra: () => true,
    cierre: () => '',
  });
}

function abrir(plan) {
  sesion = { ...plan, pos: 0, resultados: [], segmentos: [] };
  colorDePantalla(sesion.modulo, false);
  pintarItem();
}

function salir() {
  const destino = sesion ? sesion.volver : '#/';
  if (window.history.state && window.history.state.conVuelta) window.history.back();
  else window.location.replace(destino);
}

// ---------------------------------------------------------------------------
// Cabecera y paso de una pregunta a otra
// ---------------------------------------------------------------------------

// En el examen no se enseña por el camino qué va bien y qué va mal: eso llega con la nota.
function claseSegmento(i, alFinal = false) {
  const hecho = sesion.resultados[i];
  if (hecho) return sesion.tipo === 'examen' && !alFinal ? 'segmento es-hecha' : `segmento es-${hecho.resultado}`;
  return i === sesion.pos ? 'segmento es-actual' : 'segmento';
}

function rotulo(item) {
  const { tipo, titulo, pos, items } = sesion;
  const cuenta = `${pos + 1} de ${items.length}`;
  if (tipo === 'examen') return `Examen · ${INFO_MODO[item.modo].corto} · ${cuenta}`;
  return `${titulo} · ${cuenta}`;
}

function cabecera(item) {
  sesion.segmentos = sesion.items.map((_, i) => el('span', { class: claseSegmento(i) }));
  return el(
    'header',
    { class: 'ronda-cabecera' },
    el(
      'div',
      { class: 'columna' },
      el(
        'div',
        { class: 'ronda-linea' },
        el('button', { class: 'salir', type: 'button', onclick: salir }, icono('cerrar'), 'Salir'),
        el('p', { class: 'ronda-cuenta' }, rotulo(item)),
      ),
      el('div', { class: 'segmentos', 'aria-hidden': 'true' }, sesion.segmentos),
    ),
  );
}

function pintarItem() {
  const miSesion = sesion;
  const pos = miSesion.pos;
  const item = miSesion.items[pos];
  const cuerpo = el('main', { class: 'columna ronda-cuerpo entra' });
  const hueco = el('div', { class: 'columna' });
  const pie = el('div', { class: 'acciones', hidden: true }, hueco);

  const ctx = {
    examen: miSesion.tipo === 'examen',
    primera: pos === 0,
    ultimo: pos === miSesion.items.length - 1,
    acciones(...nodos) {
      const lista = nodos.flat().filter(Boolean);
      hueco.replaceChildren(...lista);
      pie.hidden = lista.length === 0;
    },
    registrar(resultado, detalle = {}) {
      if (sesion !== miSesion || miSesion.resultados[pos]) return;
      almacen.apuntar(item, resultado);
      miSesion.resultados[pos] = { item, resultado, ...detalle };
      recientes.push(item.clave);
      if (recientes.length > 6) recientes.shift();
      if (miSesion.segmentos[pos]) miSesion.segmentos[pos].className = claseSegmento(pos);
    },
    siguiente() {
      if (sesion !== miSesion) return;
      miSesion.pos = pos + 1;
      if (miSesion.pos >= miSesion.items.length) pintarResultado();
      else pintarItem();
    },
    textoSiguiente() {
      return this.ultimo ? (this.examen ? 'Terminar el examen' : 'Ver resultado') : 'Siguiente';
    },
    botonSiguiente() {
      return botonConPausa('boton-primario', this.textoSiguiente(), () => this.siguiente());
    },
  };

  VISTAS[item.modo](item, cuerpo, ctx);
  montar('ronda', miSesion.titulo, [cabecera(item), cuerpo, pie]);
}

// ---------------------------------------------------------------------------
// Piezas de una pregunta
// ---------------------------------------------------------------------------

// Lámina: imagen a todo el ancho que se amplía al tocarla. `alFallar` recibe el marco para ocultarlo o sustituirlo.
function lamina(ruta, alt, alFallar) {
  const img = el('img', { src: ruta, alt, decoding: 'async', draggable: 'false' });
  const marco = el(
    'button',
    { class: 'lamina', type: 'button', 'aria-label': 'Ampliar la imagen' },
    el('span', { class: 'lamina-imagen' }, img),
    el('span', { class: 'lamina-pie', 'aria-hidden': 'true' }, icono('ampliar'), 'Toca para ampliar'),
  );
  img.addEventListener('load', () => {
    const proporcion = img.naturalWidth / img.naturalHeight;
    if (Number.isFinite(proporcion) && proporcion > 0) {
      img.parentNode.style.aspectRatio = String(Math.min(2.4, Math.max(0.8, proporcion)));
    }
  });
  img.addEventListener('error', () => alFallar(marco));
  marco.addEventListener('click', () => abrirVisor(img.currentSrc || img.src, img.alt));
  return { marco, img };
}

// Imagen opcional de una pregunta (test, cortas o desarrollo). Si no carga, desaparece sin más.
function laminaDePregunta(item) {
  if (!cadena(item.imagen)) return null;
  return lamina(item.imagen, 'Lámina de la pregunta', (marco) => marco.remove()).marco;
}

let visor = null;

function abrirVisor(ruta, alt) {
  if (!visor) {
    const cerrar = el('button', { class: 'visor-cerrar', type: 'button', 'aria-label': 'Cerrar la imagen' }, icono('cerrar'));
    visor = el('dialog', { class: 'visor', 'aria-label': 'Imagen ampliada' }, el('img', { alt: '' }), cerrar);
    visor.addEventListener('click', () => cerrarVisor());
    document.body.append(visor);
  }
  const img = visor.querySelector('img');
  img.src = ruta;
  img.alt = alt || '';
  if (typeof visor.showModal === 'function') visor.showModal();
  else visor.setAttribute('open', '');
}

function cerrarVisor() {
  if (!visor || !visor.hasAttribute('open')) return;
  if (typeof visor.close === 'function') visor.close();
  else visor.removeAttribute('open');
}

// Con libro se cita la página; en los módulos sin libro (OAS y PSP), la fuente.
function referencia(pagina, figura, fuente) {
  const partes = [];
  if (cadena(fuente)) partes.push(`Fuente: ${fuente}`);
  if (pagina != null && pagina !== '') partes.push(`Libro, p.${NBSP}${pagina}`);
  if (cadena(figura)) partes.push(figura);
  if (partes.length === 0) return null;
  return el('p', { class: 'referencia' }, icono('libro'), partes.join(' · '));
}

// El veredicto se dice siempre con icono y con palabras, además de con el color.
function veredicto(acierto) {
  return el(
    'p',
    { class: `veredicto ${acierto ? 'es-bien' : 'es-mal'}` },
    el('span', { class: 'veredicto-icono' }, icono(acierto ? 'bien' : 'mal')),
    acierto ? 'Correcto' : 'No es correcto',
  );
}

function panelCorreccion(acierto, texto, pagina, figura, fuente) {
  return el('section', { class: `correccion ${acierto ? 'es-bien' : 'es-mal'}` }, veredicto(acierto), parrafos(texto), referencia(pagina, figura, fuente));
}

// Marca las opciones ya corregidas: la buena en verde y, si se falló, la tocada en coral.
function corregirOpciones(botones, esBuena, tocada) {
  botones.forEach((b, i) => {
    b.setAttribute('aria-disabled', 'true');
    const marca = b.querySelector('.opcion-marca');
    if (esBuena(i)) {
      b.classList.add('es-correcta');
      marca.append(icono('bien'));
      b.append(soloLectores(', respuesta correcta'));
    } else if (i === tocada) {
      b.classList.add('es-marcada-mal');
      marca.append(icono('mal'));
      b.append(soloLectores(', tu respuesta'));
    } else {
      b.classList.add('es-otra');
    }
  });
}

// Lista de opciones. Normal: la primera que se toca queda respondida. `cambiable` (examen): se puede
// cambiar de opción hasta pulsar «Siguiente», y `alElegir` se llama en cada cambio.
function listaOpciones(textos, alElegir, cambiable = false) {
  let respondida = false;
  const botones = textos.map((texto, i) =>
    el(
      'button',
      {
        class: 'opcion',
        type: 'button',
        'aria-pressed': cambiable ? 'false' : null,
        onclick: () => {
          if (cambiable) {
            botones.forEach((b, j) => b.setAttribute('aria-pressed', String(j === i)));
            alElegir(i, botones);
            return;
          }
          if (respondida) return;
          respondida = true;
          alElegir(i, botones);
        },
      },
      el('span', { class: 'opcion-letra', 'aria-hidden': 'true' }, 'abcdefgh'[i] || String(i + 1)),
      el('span', { class: 'opcion-texto' }, texto),
      el('span', { class: 'opcion-marca', 'aria-hidden': 'true' }),
    ),
  );
  return el('ol', { class: 'opciones' }, botones.map((b) => el('li', {}, b)));
}

function autoevaluacion(ctx) {
  const opcion = (clase, dibujo, texto, resultado) =>
    botonConPausa(clase, [icono(dibujo), el('span', {}, texto)], () => {
      ctx.registrar(resultado);
      ctx.siguiente();
    });
  return el(
    'div',
    { class: 'auto', role: 'group', 'aria-label': '¿La sabías?' },
    opcion('boton-bien', 'bien', 'La sabía', 'acierto'),
    opcion('boton-duda', 'duda', 'Dudé', 'duda'),
    opcion('boton-mal', 'mal', 'No la sabía', 'fallo'),
  );
}

const titular = (texto) => el('h1', { class: 'pregunta', tabindex: '-1', 'data-foco': true }, texto);

// ---------------------------------------------------------------------------
// Las cuatro formas de preguntar
// ---------------------------------------------------------------------------

function vistaTest(item, cuerpo, ctx) {
  const opciones = barajar(item.opciones.map((texto, i) => ({ texto, buena: i === item.correcta })));
  const textos = opciones.map((o) => o.texto);
  const zona = el('div', { 'aria-live': 'polite' });
  let lista;
  if (ctx.examen) {
    // Examen: se elige, se puede cambiar y la corrección llega al final, con la nota.
    let elegida = -1;
    const siguiente = botonConPausa('boton-primario', ctx.textoSiguiente(), () => {
      if (elegida < 0) return;
      ctx.registrar(opciones[elegida].buena ? 'acierto' : 'fallo', { elegida: opciones[elegida].texto });
      ctx.siguiente();
    });
    siguiente.setAttribute('aria-disabled', 'true');
    lista = listaOpciones(
      textos,
      (i) => {
        elegida = i;
        siguiente.removeAttribute('aria-disabled');
      },
      true,
    );
    if (ctx.primera) zona.append(el('p', { class: 'meta nota-examen' }, 'En el examen de prueba, la corrección llega al final.'));
    ctx.acciones(siguiente);
  } else {
    lista = listaOpciones(textos, (elegida, botones) => {
      const acierto = opciones[elegida].buena;
      corregirOpciones(botones, (i) => opciones[i].buena, elegida);
      vibrar(acierto ? VIBRA_BIEN : VIBRA_MAL);
      ctx.registrar(acierto ? 'acierto' : 'fallo', { elegida: opciones[elegida].texto });
      const panel = panelCorreccion(acierto, item.explicacion, item.pagina, '', item.fuente);
      zona.append(panel);
      const siguiente = ctx.botonSiguiente();
      ctx.acciones(siguiente);
      ensenar(panel);
      siguiente.focus({ preventScroll: true });
    });
  }
  cuerpo.append(...[laminaDePregunta(item), titular(item.pregunta), lista, zona].filter(Boolean));
}

// Foto real del objeto (item.foto), con su autor y su licencia. Si no carga, desaparece sin más.
function tieneFoto(item) {
  return Boolean(item.foto && cadena(item.foto.src));
}

function creditoDeFoto(foto) {
  const licencia = foto.licencia === 'Public domain' ? 'dominio público' : foto.licencia;
  const texto = [foto.autor, licencia].filter(cadena).join(', ');
  // Las licencias CC piden enlazar el original.
  const origen = /^https:\/\/commons\.wikimedia\.org\//.test(foto.pagina || '')
    ? el('a', { href: foto.pagina, target: '_blank', rel: 'noopener noreferrer' }, 'Wikimedia Commons')
    : 'Wikimedia Commons';
  return el('p', { class: 'meta credito' }, `Foto: ${texto}. `, origen);
}

// Lo que no se ha visto en la pregunta: el dibujo, cuando se preguntó con la foto, o la foto, cuando fue el dibujo.
function laOtraImagen(item, preguntaConFoto) {
  if (!tieneFoto(item)) return null;
  const caja = el('div', { class: 'otra-imagen' });
  const ruta = preguntaConFoto ? item.imagen : item.foto.src;
  const { marco } = lamina(ruta, `${item.nombre}, ${preguntaConFoto ? 'dibujo' : 'foto real'}`, () => caja.remove());
  caja.append(...[el('p', { class: 'meta' }, preguntaConFoto ? 'En dibujo' : 'Así es en una foto real'), marco].filter(Boolean));
  if (!preguntaConFoto) caja.append(creditoDeFoto(item.foto));
  return caja;
}

function fichaVisu(item, acierto, preguntaConFoto = false) {
  return el(
    'section',
    { class: `correccion ${acierto == null ? '' : acierto ? 'es-bien' : 'es-mal'}`.trim() },
    acierto == null ? null : veredicto(acierto),
    el('h2', { class: 'ficha-nombre' }, item.nombre),
    el(
      'dl',
      { class: 'ficha-datos' },
      cadena(item.como_reconocerla) ? [el('dt', {}, 'Cómo reconocerla'), el('dd', {}, item.como_reconocerla)] : null,
      cadena(item.para_que) ? [el('dt', {}, 'Para qué sirve'), el('dd', {}, item.para_que)] : null,
    ),
    laOtraImagen(item, preguntaConFoto),
    preguntaConFoto ? creditoDeFoto(item.foto) : null,
    referencia(item.pagina, item.figura_libro, item.fuente),
  );
}

function normalizarNombre(texto) {
  return String(texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function vistaVisu(item, cuerpo, ctx) {
  // Distractores: otras tarjetas de la misma unidad con un nombre distinto (y que no sea un alias de esta).
  const propios = new Set([item.nombre, ...(Array.isArray(item.alias) ? item.alias : [])].map(normalizarNombre));
  const nombresVistos = new Set();
  const unidad = unidadDe(item);
  const otras = (unidad ? unidad.visu : []).filter((otra) => {
    const nombre = normalizarNombre(otra.nombre);
    if (otra.id === item.id || propios.has(nombre) || nombresVistos.has(nombre)) return false;
    // Tampoco vale como falsa si el libro llama a las dos igual.
    if (Array.isArray(otra.alias) && otra.alias.some((a) => propios.has(normalizarNombre(a)))) return false;
    nombresVistos.add(nombre);
    return true;
  });
  // En el examen hay que recordar el nombre, como en el de verdad: no se dan opciones.
  const puedeElegir = otras.length > 0 && !ctx.examen;
  let forma = puedeElegir && almacen.datos.prefs.visu !== 'destapar' ? 'elegir' : 'destapar';
  let resuelta = false;

  const zonaOpciones = el('div', {});
  const zonaFicha = el('div', { 'aria-live': 'polite' });
  // En el examen enseñan fotos: cuando la hay, la mitad de las veces se pregunta con ella.
  const conFoto = tieneFoto(item) && Math.random() < 0.5;
  const { marco, img } = lamina(conFoto ? item.foto.src : item.imagen, 'Imagen que hay que reconocer', (roto) => {
    const donde = [cadena(item.figura_libro), item.pagina != null ? `p.${NBSP}${item.pagina}` : ''].filter(Boolean).join(', ');
    roto.replaceWith(
      el(
        'div',
        { class: 'lamina-falta' },
        el('strong', {}, 'No se ha podido cargar la imagen.'),
        donde ? el('span', {}, `Mírala en el libro: ${donde}.`) : null,
      ),
    );
  });

  const destapar = (acierto) => {
    resuelta = true;
    img.alt = item.nombre;
    const ficha = fichaVisu(item, acierto, conFoto);
    zonaFicha.append(ficha);
    ensenar(ficha);
  };

  // En los exámenes oficiales piden el nombre y la función: al destapar se preguntan los dos.
  const enunciado = titular('¿Qué es?');
  const pideFuncion = Boolean(cadena(item.para_que));

  const pintarForma = () => {
    if (resuelta) return;
    enunciado.textContent = forma === 'destapar' && pideFuncion ? '¿Qué es y para qué sirve?' : '¿Qué es?';
    if (forma === 'elegir') {
      const opciones = barajar([item, ...elegirParecidas(item, otras, 3)]);
      zonaOpciones.replaceChildren(
        listaOpciones(
          opciones.map((o) => o.nombre),
          (elegida, botones) => {
            const acierto = opciones[elegida].id === item.id;
            corregirOpciones(botones, (i) => opciones[i].id === item.id, elegida);
            vibrar(acierto ? VIBRA_BIEN : VIBRA_MAL);
            ctx.registrar(acierto ? 'acierto' : 'fallo', { elegida: opciones[elegida].nombre });
            destapar(acierto);
            const siguiente = ctx.botonSiguiente();
            ctx.acciones(siguiente);
            siguiente.focus({ preventScroll: true });
          },
        ),
      );
      ctx.acciones();
    } else {
      zonaOpciones.replaceChildren(el('p', { class: 'meta pista' }, pideFuncion ? 'Di el nombre y para qué se usa. Luego mira la respuesta.' : 'Piensa el nombre y luego mira la respuesta.'));
      ctx.acciones(
        boton('boton-primario', 'Ver respuesta', () => {
          zonaOpciones.replaceChildren();
          destapar(null);
          ctx.acciones(autoevaluacion(ctx));
        }),
      );
    }
  };

  let conmutador = null;
  if (puedeElegir) {
    const formas = [
      ['elegir', 'Elegir'],
      ['destapar', 'Pensar y destapar'],
    ];
    const botones = formas.map(([valor, texto]) =>
      el(
        'button',
        {
          type: 'button',
          'aria-pressed': String(valor === forma),
          onclick: () => {
            forma = valor;
            almacen.datos.prefs.visu = valor;
            almacen.guardar();
            botones.forEach((b, i) => b.setAttribute('aria-pressed', String(formas[i][0] === valor)));
            pintarForma();
          },
        },
        texto,
      ),
    );
    conmutador = el('div', { class: 'conmutador', role: 'group', 'aria-label': 'Forma de responder' }, botones);
  }

  cuerpo.append(...[marco, enunciado, conmutador, zonaOpciones, zonaFicha].filter(Boolean));
  pintarForma();
}

function vistaCorta(item, cuerpo, ctx) {
  const zona = el('div', { 'aria-live': 'polite' });
  cuerpo.append(...[laminaDePregunta(item), titular(item.pregunta), zona].filter(Boolean));
  ctx.acciones(
    boton('boton-primario', 'Ver respuesta', () => {
      const panel = el('section', { class: 'correccion' }, el('h2', { class: 'correccion-titulo' }, 'Respuesta'), parrafos(item.respuesta), referencia(item.pagina, '', item.fuente));
      zona.append(panel);
      ctx.acciones(autoevaluacion(ctx));
      ensenar(panel);
    }),
  );
}

// Un supuesto se lee por partes: el caso primero y cada pregunta en su línea.
function enunciadoDeDesarrollo(item) {
  const supuesto = partirSupuesto(item.pregunta);
  if (!supuesto) return [titular(item.pregunta)];
  return [
    titular('Supuesto práctico'),
    el('p', { class: 'caso' }, supuesto.caso),
    el('ol', { class: 'preguntas-caso', type: 'a' }, supuesto.preguntas.map((texto) => el('li', {}, texto))),
  ];
}

function vistaDesarrollo(item, cuerpo, ctx) {
  const zona = el('div', {});
  const area = el('textarea', { id: 'respuesta-libre', rows: '5', autocomplete: 'off' });
  cuerpo.append(
    ...[
      laminaDePregunta(item),
      ...enunciadoDeDesarrollo(item),
      el(
        'div',
        { class: 'campo' },
        el('label', { for: 'respuesta-libre' }, 'Escribe aquí tu respuesta si quieres'),
        area,
        el('p', { class: 'meta' }, 'Es solo para practicar: no se guarda.'),
      ),
      zona,
    ].filter(Boolean),
  );

  const modelo = () =>
    cadena(item.respuesta_modelo)
      ? [el('h2', { class: 'subtitulo' }, 'Respuesta modelo'), el('section', { class: 'correccion modelo' }, parrafos(item.respuesta_modelo), referencia(item.pagina, '', item.fuente))]
      : referencia(item.pagina, '', item.fuente);

  ctx.acciones(
    boton('boton-primario', 'Ver guion', () => {
      const puntos = item.guion;
      if (puntos.length === 0) {
        // Sin puntos clave no hay nota que calcular: se pregunta directamente cómo ha ido.
        zona.append(...[modelo()].flat().filter(Boolean));
        ctx.acciones(autoevaluacion(ctx));
        ensenar(zona);
        return;
      }
      const necesarios = Math.ceil(puntos.length * UMBRAL_DESARROLLO - 1e-9);
      const nota = el('p', { class: 'nota', 'aria-live': 'polite' });
      const casillas = puntos.map(() => el('input', { type: 'checkbox' }));
      const marcados = () => casillas.filter((c) => c.checked).length;
      const ponerNota = () => {
        const m = marcados();
        nota.textContent = `Llevas ${m} de ${puntos.length} (${porcentaje(m, puntos.length)}${NBSP}%). Cuenta como acierto a partir de ${necesarios}.`;
      };
      casillas.forEach((c) => c.addEventListener('change', ponerNota));
      ponerNota();
      const encabezado = el('h2', { class: 'subtitulo' }, 'Marca los puntos que habías dicho');
      zona.append(
        ...[
          encabezado,
          el('ul', { class: 'guion' }, puntos.map((texto, i) => el('li', {}, el('label', {}, casillas[i], el('span', {}, texto))))),
          nota,
          modelo(),
        ]
          .flat()
          .filter(Boolean),
      );
      ctx.acciones(
        botonConPausa('boton-primario', ctx.textoSiguiente(), () => {
          const m = marcados();
          ctx.registrar(m >= necesarios ? 'acierto' : 'fallo', { marcados: m, total: puntos.length });
          ctx.siguiente();
        }),
      );
      ensenar(encabezado, 'start');
    }),
  );
}

const VISTAS = { test: vistaTest, visu: vistaVisu, cortas: vistaCorta, desarrollo: vistaDesarrollo };

// ---------------------------------------------------------------------------
// Resultado
// ---------------------------------------------------------------------------

// Una pregunta fallada o dudosa, con su respuesta buena para repasarla ahí mismo.
function entradaRepaso({ item, resultado, marcados, total, elegida }) {
  const fallo = resultado === 'fallo';
  const marca = el('p', { class: `marca ${fallo ? 'es-fallo' : 'es-duda'}` }, icono(fallo ? 'mal' : 'duda'), fallo ? 'Fallo' : 'Dudé');
  const texto = el('div', { class: 'repaso-texto' }, marca);
  const dato = (rotuloDato, valor, clase = '') => el('p', { class: clase }, el('strong', {}, `${rotuloDato}: `), valor);
  let miniatura = null;
  if (item.modo === 'test') {
    texto.append(el('p', { class: 'repaso-pregunta' }, item.pregunta));
    if (fallo && cadena(elegida)) texto.append(dato('Marcaste', elegida, 'repaso-mal'));
    texto.append(dato('Respuesta', item.opciones[item.correcta]));
    if (sesion.tipo === 'examen' && cadena(item.explicacion)) texto.append(el('p', { class: 'repaso-explicacion' }, item.explicacion));
  } else if (item.modo === 'visu') {
    miniatura = el('img', { class: 'miniatura', src: item.imagen, alt: '', loading: 'lazy' });
    miniatura.addEventListener('error', () => {
      miniatura.closest('.repaso-item').classList.remove('con-miniatura');
      miniatura.remove();
    });
    texto.append(el('p', { class: 'repaso-pregunta' }, item.nombre));
    if (fallo && cadena(elegida)) texto.append(dato('Marcaste', elegida, 'repaso-mal'));
    if (cadena(item.como_reconocerla)) texto.append(el('p', {}, item.como_reconocerla));
  } else if (item.modo === 'cortas') {
    texto.append(el('p', { class: 'repaso-pregunta' }, item.pregunta), dato('Respuesta', item.respuesta));
  } else {
    texto.append(el('p', { class: 'repaso-pregunta' }, item.pregunta));
    if (total) texto.append(el('p', {}, `Marcaste ${marcados} de ${plural(total, 'punto', 'puntos')} del guion.`));
    if (item.guion.length > 0) texto.append(el('ul', { class: 'repaso-guion' }, item.guion.map((punto) => el('li', {}, punto))));
    else if (cadena(item.respuesta_modelo)) texto.append(dato('Respuesta', item.respuesta_modelo));
  }
  const ref = referencia(item.pagina, item.modo === 'visu' ? item.figura_libro : '', item.fuente);
  if (ref) texto.append(ref);
  return el('li', { class: `repaso-item${miniatura ? ' con-miniatura' : ''}` }, miniatura, texto);
}

// Desglose del examen por partes: «Cortas 7 de 10».
function desglose(partes, resultados) {
  if (!partes || partes.length < 2) return null;
  let desde = 0;
  const filas = partes.map((parte) => {
    const tramo = resultados.slice(desde, desde + parte.items.length);
    desde += parte.items.length;
    const puntos = tramo.reduce((suma, r) => suma + puntosDeRespuesta(r), 0);
    return el(
      'li',
      {},
      el('span', { class: 'desglose-modo' }, icono(INFO_MODO[parte.modo].icono), INFO_MODO[parte.modo].nombre),
      el('span', { class: 'desglose-puntos' }, `${cifra(puntos)} de ${parte.items.length}`),
    );
  });
  return el('ul', { class: 'desglose', 'aria-label': 'Puntos por parte' }, filas);
}

function pintarResultado() {
  const miSesion = sesion;
  const { tipo, items, titulo, lugar } = miSesion;
  const resultados = items.map((_, i) => miSesion.resultados[i]);
  const cuenta = (clase) => resultados.filter((r) => r && r.resultado === clase).length;
  const aciertos = cuenta('acierto');
  const dudas = cuenta('duda');
  const fallos = cuenta('fallo');
  const repasar = resultados.filter((r) => r && r.resultado !== 'acierto');

  // Anillo con la nota (examen) o con los aciertos (ronda). El titular va dentro.
  let pct;
  let grande;
  let pequeno;
  let frase;
  let aprobado = null;
  if (tipo === 'examen') {
    const nota = notaDeExamen(resultados);
    pct = nota.nota * 10;
    grande = cifra(nota.nota);
    pequeno = 'sobre 10';
    aprobado = nota.aprobado;
    frase = aprobado ? 'Aprobado.' : 'Todavía no llegas al 5.';
  } else {
    pct = porcentaje(aciertos, items.length);
    grande = `${aciertos} de ${items.length}`;
    pequeno = items.length === 1 ? 'acertada' : 'acertadas';
    frase = repasar.length === 0 ? 'Todas bien.' : '';
  }
  const partes = [];
  if (fallos > 0) partes.push(plural(fallos, 'fallo', 'fallos'));
  if (dudas > 0) partes.push(plural(dudas, 'duda', 'dudas'));
  const detalle = [frase, partes.length > 0 ? `${partes.join(' y ')}.` : ''].filter(Boolean).join(' ');

  const centro = el(
    'div',
    { class: 'anillo-centro' },
    el('h1', { class: 'resultado-cifra', tabindex: '-1', 'data-foco': true }, grande, soloLectores(` ${pequeno}`)),
    el('p', { class: 'resultado-unidad', 'aria-hidden': 'true' }, pequeno),
  );
  const aro = anillo('anillo-resultado', 5, centro);

  const hayRepetir = repasar.length > 0;
  const hayOtra = miSesion.hayOtra();
  const repetir = hayRepetir
    ? boton('boton-primario', [icono('fallos'), fallos > 0 ? 'Repetir las falladas' : 'Repetir las dudosas'], () =>
        abrir({
          ...miSesion,
          tipo: 'repetir',
          titulo: 'Repaso',
          partes: null,
          items: barajar(repasar.map((r) => r.item)),
        }),
      )
    : null;
  const otra = hayOtra ? boton(hayRepetir ? 'boton-borde' : 'boton-primario', miSesion.otraTexto, () => miSesion.otra()) : null;
  const volver = boton(hayRepetir || hayOtra ? 'boton-borde' : 'boton-primario', miSesion.volverTexto, salir);
  const cierre = miSesion.cierre();

  const cuerpo = el(
    'main',
    { class: 'columna ronda-cuerpo resultado' },
    el('p', { class: 'resultado-lugar' }, `${titulo} · ${lugar}`),
    aro.nodo,
    aprobado == null
      ? detalle
        ? el('p', { class: 'resultado-detalle' }, detalle)
        : null
      : el('p', { class: `resultado-detalle veredicto ${aprobado ? 'es-bien' : 'es-mal'}` }, el('span', { class: 'veredicto-icono' }, icono(aprobado ? 'bien' : 'mal')), detalle),
    el('div', { class: 'segmentos', 'aria-hidden': 'true' }, items.map((_, i) => el('span', { class: claseSegmento(i, true) }))),
    tipo === 'examen' ? desglose(miSesion.partes, resultados) : null,
    tipo === 'examen' && items.some((item) => item.modo !== 'test')
      ? el('p', { class: 'meta resultado-aviso' }, 'Nota orientativa: las preguntas que corriges tú cuentan según lo que marcas.')
      : null,
    repasar.length > 0 ? [el('h2', { class: 'subtitulo' }, 'Para repasar'), el('ul', { class: 'repaso-lista' }, repasar.map(entradaRepaso))] : null,
    cierre ? el('p', { class: 'nota' }, cierre) : null,
  );
  const pie = el(
    'div',
    { class: 'acciones' },
    el('div', { class: 'columna' }, repetir, otra && repetir ? el('div', { class: 'acciones-par' }, otra, volver) : [otra, volver]),
  );
  miSesion.pos = items.length;
  montar('resultado', 'Resultado', [el('div', { class: 'ronda-cabecera' }), cuerpo, pie]);
  // El arco se llena al entrar: es el único movimiento largo de la app.
  requestAnimationFrame(() => requestAnimationFrame(() => aro.poner(pct)));
}
