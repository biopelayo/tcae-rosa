// repaso.js
// Lógica de repetición por cajas. Funciones puras: sin DOM, sin almacenamiento y sin reloj propio.
// Quien las llama les pasa el progreso y la hora, y recibe valores nuevos (no se modifica nada recibido).
//
// Vocabulario:
//   estado     { caja, vistas, aciertos, fallos, ultima } de un ítem. `caja` va de 0 a 4 y `ultima`
//              es la fecha de la última respuesta en milisegundos. Un ítem sin estado no se ha visto nunca.
//   progreso   objeto { [clave]: estado }.
//   candidato  un ítem con propiedad `clave` (o directamente la clave como cadena).

export const CAJA_MAXIMA = 4;
export const CAJA_DOMINADO = 3;
export const RECIENTES_A_EVITAR = 3;
export const RESULTADOS = ['acierto', 'duda', 'fallo'];

const PESO_MINIMO = 1e-6;

export function estadoInicial() {
  return { caja: 0, vistas: 0, aciertos: 0, fallos: 0, ultima: 0 };
}

function entero(valor, minimo, maximo) {
  const n = Math.trunc(Number(valor));
  if (!Number.isFinite(n)) return minimo;
  return Math.min(maximo, Math.max(minimo, n));
}

// Acierto: sube una caja. Fallo: vuelve a la caja 0. Duda: baja una caja (mínimo 0).
export function actualizarEstado(estado, resultado, ahora) {
  if (!RESULTADOS.includes(resultado)) {
    throw new Error(`Resultado desconocido: ${resultado}`);
  }
  const previo = { ...estadoInicial(), ...(estado || {}) };
  const caja = entero(previo.caja, 0, CAJA_MAXIMA);
  const siguiente = {
    caja,
    vistas: entero(previo.vistas, 0, Number.MAX_SAFE_INTEGER) + 1,
    aciertos: entero(previo.aciertos, 0, Number.MAX_SAFE_INTEGER),
    fallos: entero(previo.fallos, 0, Number.MAX_SAFE_INTEGER),
    ultima: ahora,
  };
  if (resultado === 'acierto') {
    siguiente.caja = Math.min(CAJA_MAXIMA, caja + 1);
    siguiente.aciertos += 1;
  } else if (resultado === 'fallo') {
    siguiente.caja = 0;
    siguiente.fallos += 1;
  } else {
    siguiente.caja = Math.max(0, caja - 1);
  }
  return siguiente;
}

// Un ítem cuenta como dominado cuando llega a la caja 3.
export function estaDominado(estado) {
  return Boolean(estado) && estado.caja >= CAJA_DOMINADO;
}

// Un ítem está en «mis fallos» si se ha fallado alguna vez y todavía no lleva dos aciertos seguidos.
export function esFalloPendiente(estado) {
  return Boolean(estado) && estado.fallos > 0 && estado.caja < 2;
}

// Cuánto conviene preguntar este ítem ahora mismo. Cuanto más alto el número, más sale en el sorteo.
// Recibe `estado` ({ caja, vistas, aciertos, fallos, ultima }) o `undefined` si el ítem no se ha
// visto nunca, y `ahora` en milisegundos, igual que `estado.ultima` (fecha de la última respuesta).
//
// Dos ideas:
//   1. La caja manda. Lo fallado (caja 0) pesa 8 veces más que lo dominado (cajas 3 y 4).
//      Lo nunca visto pesa 4: menos que un fallo reciente y más que lo que ya va bien.
//   2. El tiempo suma. Cada caja aguanta el doble de días que la anterior (1, 2, 4, 8 y 16) antes
//      de pedir repaso; pasado ese plazo el peso crece hasta cuadruplicarse.
const DIA_MS = 24 * 60 * 60 * 1000;
export const PESO_NUEVO = 4;
export const PESO_POR_CAJA = [8, 5, 2.5, 1, 1];
const OLVIDO_MAXIMO = 3;

export function pesoDeRepaso(estado, ahora) {
  if (!estado) return PESO_NUEVO;
  const caja = entero(estado.caja, 0, CAJA_MAXIMA);
  const ultima = Number(estado.ultima);
  const dias = Number.isFinite(ultima) && ultima > 0 && Number.isFinite(ahora) ? Math.max(0, (ahora - ultima) / DIA_MS) : 0;
  const aguante = 2 ** caja;
  const olvido = Math.min(OLVIDO_MAXIMO, dias / aguante);
  return PESO_POR_CAJA[caja] * (1 + olvido);
}

function claveDe(candidato) {
  return typeof candidato === 'string' ? candidato : candidato.clave;
}

function pesoSeguro(peso) {
  return Number.isFinite(peso) && peso > 0 ? peso : PESO_MINIMO;
}

// Sorteo ponderado: devuelve el índice elegido. `azar` devuelve un número en [0, 1).
export function sortearIndice(pesos, azar = Math.random) {
  if (pesos.length === 0) return -1;
  const seguros = pesos.map(pesoSeguro);
  const total = seguros.reduce((suma, p) => suma + p, 0);
  let tirada = azar() * total;
  for (let i = 0; i < seguros.length; i += 1) {
    tirada -= seguros[i];
    if (tirada < 0) return i;
  }
  return seguros.length - 1;
}

// Elige un candidato con sorteo ponderado por `pesoDeRepaso`.
// Evita los tres últimos de `recientes` siempre que quede alguna alternativa.
export function elegirSiguiente(candidatos, progreso, ahora, recientes = [], azar = Math.random) {
  if (!candidatos || candidatos.length === 0) return undefined;
  const evitar = new Set((recientes || []).slice(-RECIENTES_A_EVITAR));
  const libres = candidatos.filter((c) => !evitar.has(claveDe(c)));
  const bolsa = libres.length > 0 ? libres : candidatos;
  const pesos = bolsa.map((c) => pesoDeRepaso((progreso || {})[claveDe(c)], ahora));
  return bolsa[sortearIndice(pesos, azar)];
}

// Saca hasta `n` ítems distintos usando `elegirSiguiente`. No modifica `items`.
// `recientes` son las claves mostradas justo antes (por ejemplo, el final de la ronda anterior).
export function armarRonda(items, progreso, ahora, n, recientes = [], azar = Math.random) {
  const vistas = new Set();
  const pendientes = [];
  for (const item of items || []) {
    const clave = claveDe(item);
    if (vistas.has(clave)) continue;
    vistas.add(clave);
    pendientes.push(item);
  }
  const mostrados = [...(recientes || [])];
  const ronda = [];
  while (ronda.length < n && pendientes.length > 0) {
    const elegido = elegirSiguiente(pendientes, progreso, ahora, mostrados, azar);
    pendientes.splice(pendientes.indexOf(elegido), 1);
    ronda.push(elegido);
    mostrados.push(claveDe(elegido));
  }
  return ronda;
}

// Baraja una copia (Fisher-Yates). Sirve para el orden de las opciones.
export function barajar(lista, azar = Math.random) {
  const copia = [...lista];
  for (let i = copia.length - 1; i > 0; i -= 1) {
    const j = Math.floor(azar() * (i + 1));
    [copia[i], copia[j]] = [copia[j], copia[i]];
  }
  return copia;
}

// ---------------------------------------------------------------------------
// Opciones falsas del modo de imágenes
// ---------------------------------------------------------------------------

const PALABRAS_VACIAS = new Set(['de', 'del', 'la', 'el', 'los', 'las', 'en', 'con', 'sin', 'a', 'al', 'y', 'o', 'para', 'por']);

function palabrasDe(texto) {
  return String(texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((p) => p.length > 1 && !PALABRAS_VACIAS.has(p));
}

function familiaDe(ruta) {
  const trozos = String(ruta || '').split('/').pop().replace(/\.\w+$/, '').split('_');
  return trozos.length > 1 ? trozos[0] : '';
}

// Cuánto se parecen dos tarjetas de imágenes: nombre, familia del dibujo (pinza_, mus_, pos_…) y página.
export function parecido(a, b) {
  const pa = palabrasDe(a.nombre);
  const pb = palabrasDe(b.nombre);
  let puntos = 0;
  if (pa.length > 0 && pa[0] === pb[0]) puntos += 3;
  puntos += pa.filter((p, i) => i > 0 && pb.includes(p)).length;
  if (familiaDe(a.imagen) && familiaDe(a.imagen) === familiaDe(b.imagen)) puntos += 3;
  if (a.pagina != null && a.pagina === b.pagina) puntos += 1;
  return puntos;
}

// Un supuesto práctico viene en un solo texto: «Supuesto práctico. <caso> a) … b) … c) …».
// Lo parte en { caso, preguntas } o devuelve null cuando no es un supuesto con sus letras seguidas.
export function partirSupuesto(texto) {
  const cuerpo = /^Supuesto práctico\.\s+([\s\S]+)$/.exec(String(texto ?? '').trim());
  if (!cuerpo) return null;
  const preguntas = [];
  let resto = cuerpo[1];
  let caso = null;
  for (const letra of 'abcdefgh') {
    const i = resto.search(new RegExp(`(^|\\s)${letra}\\) `));
    if (i < 0) break;
    const antes = resto.slice(0, i).trim();
    if (caso === null) caso = antes;
    else preguntas.push(antes);
    resto = resto.slice(i).trim().slice(3);
  }
  if (!caso) return null;
  preguntas.push(resto.trim());
  return preguntas.length >= 2 ? { caso, preguntas } : null;
}

// Aquí cuentan también las palabras de una letra o cifra: «2 vías» y «3 vías», «onda P» y «onda T».
const llano = (nombre) =>
  String(nombre || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .join(' ');

// Una tarjeta no vale como opción falsa cuando también sería cierta: su nombre, que es lo que se lee en
// el botón, es el de la correcta, uno de sus sinónimos o uno de los que lleva en «evita» («Faringe»
// cuando la imagen es la nasofaringe). Compartir un sinónimo no basta: la sonda de 2 vías y la de 3 lo
// comparten, y conviene enfrentarlas.
export function tambienValdria(item, otra) {
  return [item.nombre, ...(item.alias || []), ...(item.evita || [])].map(llano).includes(llano(otra.nombre));
}

// Opciones falsas para una imagen: se sortean entre las que más se le parecen (el doble de las que
// hacen falta), para que no se acierte por descarte ni salgan siempre las mismas.
export function elegirParecidas(item, otras, n, azar = Math.random) {
  const orden = barajar(otras.filter((otra) => !tambienValdria(item, otra)), azar)
    .map((otra) => ({ otra, puntos: parecido(item, otra) }))
    .sort((x, y) => y.puntos - x.puntos)
    .map((x) => x.otra);
  return barajar(orden.slice(0, n * 2), azar).slice(0, n);
}

// ---------------------------------------------------------------------------
// Racha de días
// ---------------------------------------------------------------------------
// Una racha es { dias, ultimo, mejor }: días seguidos practicando, último día practicado y la racha
// más larga. Los días llegan ya escritos como 'AAAA-MM-DD' en hora local: aquí no se mira el reloj.

export function rachaInicial() {
  return { dias: 0, ultimo: '', mejor: 0 };
}

// Número de día desde 1970 de una fecha 'AAAA-MM-DD'. NaN si la fecha no existe o no se entiende.
function numeroDeDia(fecha) {
  const partes = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(fecha ?? ''));
  if (!partes) return NaN;
  const [anio, mes, dia] = [Number(partes[1]), Number(partes[2]), Number(partes[3])];
  const ms = Date.UTC(anio, mes - 1, dia);
  const vuelta = new Date(ms);
  if (vuelta.getUTCFullYear() !== anio || vuelta.getUTCMonth() !== mes - 1 || vuelta.getUTCDate() !== dia) return NaN;
  return ms / 86_400_000;
}

// Días naturales de `desde` a `hasta` (negativo si `hasta` es anterior). NaN si alguna no se entiende.
export function diasEntre(desde, hasta) {
  return numeroDeDia(hasta) - numeroDeDia(desde);
}

function rachaSegura(racha) {
  const previa = { ...rachaInicial(), ...(racha || {}) };
  const ultimo = Number.isNaN(numeroDeDia(previa.ultimo)) ? '' : previa.ultimo;
  const dias = ultimo ? entero(previa.dias, 1, 100_000) : 0;
  return { dias, ultimo, mejor: Math.max(dias, entero(previa.mejor, 0, 100_000)) };
}

// Se llama al responder una pregunta. El mismo día no suma, el día siguiente suma uno y,
// si se ha saltado algún día, la racha vuelve a empezar en 1.
export function actualizarRacha(racha, hoy) {
  const previa = rachaSegura(racha);
  if (Number.isNaN(numeroDeDia(hoy))) return previa;
  if (!previa.ultimo) return { dias: 1, ultimo: hoy, mejor: Math.max(1, previa.mejor) };
  const salto = diasEntre(previa.ultimo, hoy);
  if (salto <= 0) return previa; // mismo día, o el reloj del móvil ha ido hacia atrás
  const dias = salto === 1 ? previa.dias + 1 : 1;
  return { dias, ultimo: hoy, mejor: Math.max(previa.mejor, dias) };
}

// Días de racha que se pueden enseñar hoy: sigue viva si se practicó hoy o ayer.
export function rachaVigente(racha, hoy) {
  const previa = rachaSegura(racha);
  if (!previa.ultimo) return 0;
  const salto = diasEntre(previa.ultimo, hoy);
  if (Number.isNaN(salto)) return 0;
  return salto <= 1 ? previa.dias : 0;
}

// ---------------------------------------------------------------------------
// Examen de prueba
// ---------------------------------------------------------------------------
// La forma del examen depende del módulo. Una plantilla es una lista de partes { modo, n }.

export const MODOS = ['test', 'visu', 'cortas', 'desarrollo'];

export const PLANTILLAS_EXAMEN = {
  ret: [{ modo: 'test', n: 20 }],
  ipe: [{ modo: 'test', n: 20 }],
  oas: [{ modo: 'test', n: 20 }],
  psp: [{ modo: 'test', n: 20 }],
  hig: [{ modo: 'cortas', n: 10 }, { modo: 'visu', n: 5 }, { modo: 'desarrollo', n: 1 }],
  tbe: [{ modo: 'cortas', n: 10 }, { modo: 'visu', n: 5 }, { modo: 'desarrollo', n: 1 }],
  tao: [{ modo: 'cortas', n: 5 }, { modo: 'visu', n: 5 }, { modo: 'desarrollo', n: 2 }],
};

// Para un módulo sin plantilla propia (o una unidad que no tiene nada de lo que pide la suya).
const ORDEN_GENERICO = ['cortas', 'visu', 'desarrollo', 'test'];
const CANTIDAD_GENERICA = { cortas: 10, visu: 5, desarrollo: 1, test: 10 };
const SOLO_TEST = 20;

// Las preguntas cortas y las imágenes se suplen entre sí cuando una de las dos partes se queda corta.
const SUPLIBLES = ['cortas', 'visu'];

function plantillaGenerica(modos) {
  const validos = ORDEN_GENERICO.filter((modo) => modos.includes(modo));
  if (validos.length === 1 && validos[0] === 'test') return [{ modo: 'test', n: SOLO_TEST }];
  return validos.map((modo) => ({ modo, n: CANTIDAD_GENERICA[modo] }));
}

// Plantilla del examen de un módulo. `examen` es la lista de modos de su examen real (del índice)
// y solo se usa si el módulo no tiene plantilla propia.
export function plantillaDeExamen(moduloId, examen = []) {
  const propia = PLANTILLAS_EXAMEN[moduloId];
  if (propia) return propia.map((parte) => ({ ...parte }));
  const modos = (Array.isArray(examen) ? examen : []).filter((modo) => MODOS.includes(modo));
  return plantillaGenerica(modos.length > 0 ? modos : MODOS);
}

function sinRepetidos(items) {
  const vistas = new Set();
  return (items || []).filter((item) => {
    const clave = claveDe(item);
    if (vistas.has(clave)) return false;
    vistas.add(clave);
    return true;
  });
}

function repartir(plantilla, bolsas, azar) {
  const partes = plantilla.map(({ modo, n }) => {
    const barajados = barajar(bolsas[modo] || [], azar);
    const pedidas = Math.max(0, Math.trunc(Number(n)) || 0);
    return { modo, pedidas, items: barajados.slice(0, pedidas), resto: barajados.slice(pedidas) };
  });
  let faltan = partes
    .filter((parte) => SUPLIBLES.includes(parte.modo))
    .reduce((suma, parte) => suma + (parte.pedidas - parte.items.length), 0);
  for (const parte of partes) {
    if (faltan <= 0) break;
    if (!SUPLIBLES.includes(parte.modo)) continue;
    const extra = parte.resto.splice(0, faltan);
    parte.items.push(...extra);
    faltan -= extra.length;
  }
  return partes.filter((parte) => parte.items.length > 0).map(({ modo, pedidas, items }) => ({ modo, pedidas, items }));
}

// Compone un examen: sorteo sin repetir dentro de cada parte y en el orden de la plantilla.
// `itemsPorModo` es { test: [...], visu: [...], cortas: [...], desarrollo: [...] } con lo que haya
// (una unidad o un módulo entero). Se adapta: una parte nunca pide más de lo que existe, las cortas
// y las imágenes se suplen entre sí y, si no hay nada de lo que pide la plantilla, se usa lo que haya.
// Devuelve { partes: [{ modo, pedidas, items }], items, adaptado }.
export function componerExamen(plantilla, itemsPorModo, azar = Math.random) {
  const bolsas = {};
  for (const modo of MODOS) bolsas[modo] = sinRepetidos(itemsPorModo && itemsPorModo[modo]);
  const pedida = (plantilla || []).filter((parte) => parte && MODOS.includes(parte.modo));
  let partes = repartir(pedida, bolsas, azar);
  let adaptado = partes.length !== pedida.length || partes.some((parte, i) => parte.items.length !== pedida[i].n);
  if (partes.length === 0) {
    partes = repartir(plantillaGenerica(MODOS.filter((modo) => bolsas[modo].length > 0)), bolsas, azar);
    adaptado = true;
  }
  return { partes, items: partes.flatMap((parte) => parte.items), adaptado };
}

// Puntos de una respuesta, de 0 a 1. Con guion (desarrollo) vale la parte marcada; en el resto,
// acierto 1, duda 0,5 y fallo 0.
export function puntosDeRespuesta(respuesta) {
  if (!respuesta) return 0;
  const total = Number(respuesta.total);
  if (Number.isFinite(total) && total > 0) {
    const marcados = Number(respuesta.marcados);
    return Math.min(1, Math.max(0, (Number.isFinite(marcados) ? marcados : 0) / total));
  }
  if (respuesta.resultado === 'acierto') return 1;
  if (respuesta.resultado === 'duda') return 0.5;
  return 0;
}

// Nota sobre 10 con un decimal. `respuestas` lleva una entrada por pregunta del examen
// ({ resultado, marcados, total }); una sin responder (undefined) cuenta como cero.
export function notaDeExamen(respuestas) {
  const lista = Array.from(respuestas || []);
  const preguntas = lista.length;
  const puntos = lista.reduce((suma, respuesta) => suma + puntosDeRespuesta(respuesta), 0);
  const nota = preguntas > 0 ? Math.round((100 * puntos) / preguntas) / 10 : 0;
  const cuenta = (tipo) => lista.filter((respuesta) => respuesta && respuesta.resultado === tipo).length;
  return {
    preguntas,
    puntos,
    nota,
    aprobado: nota >= 5,
    aciertos: cuenta('acierto'),
    dudas: cuenta('duda'),
    fallos: cuenta('fallo'),
    sinResponder: lista.filter((respuesta) => !respuesta).length,
  };
}
