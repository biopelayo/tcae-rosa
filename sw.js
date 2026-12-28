// sw.js: service worker de TCAE · Repaso.
//
// Tres cachés:
//   armazón  HTML, CSS, JS, manifiesto, iconos y la identidad (marca y emblemas). Primero la caché.
//            Se renueva al cambiar VERSION.
//   datos    datos/*.json e img/*. Se sirve lo guardado y se revalida por detrás.
//   docs     PDF de docs/. Solo se guardan cuando se abren; con conexión se pide siempre el último.
//
// IMPORTANTE: al cambiar index.html, estilo.css, cualquier .js, los iconos o la identidad, sube VERSION.
// Si no, los móviles que ya tienen la app seguirán con el armazón antiguo.
// Todo lo que esté en ARMAZON tiene que existir: si falta un fichero, el service worker no se instala
// (construir_sitio.py lo comprueba).

const VERSION = 'v7';

const CACHE_ARMAZON = `tcae-armazon-${VERSION}`;
const CACHE_DATOS = 'tcae-datos';
const CACHE_DOCS = 'tcae-docs';

const ARMAZON = [
  './',
  'index.html',
  'estilo.css',
  'app.js',
  'nucleo.js',
  'sesion.js',
  'repaso.js',
  'manifest.webmanifest',
  'iconos/tcae.svg',
  'iconos/tcae-192.png',
  'iconos/tcae-512.png',
  'iconos/tcae-maskable-512.png',
  'iconos/tcae-apple-180.png',
  'identidad/marca.svg',
  'identidad/emblema_hig.svg',
  'identidad/emblema_tbe.svg',
  'identidad/emblema_tao.svg',
  'identidad/emblema_ret.svg',
  'identidad/emblema_ipe.svg',
  'identidad/emblema_oas.svg',
  'identidad/emblema_psp.svg',
];

self.addEventListener('install', (evento) => {
  evento.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_ARMAZON);
      // cache: 'reload' se salta la caché HTTP para no instalar ficheros viejos.
      await cache.addAll(ARMAZON.map((ruta) => new Request(ruta, { cache: 'reload' })));
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (evento) => {
  evento.waitUntil(
    (async () => {
      const nombres = await caches.keys();
      const viejas = nombres.filter((nombre) => nombre.startsWith('tcae-armazon-') && nombre !== CACHE_ARMAZON);
      await Promise.all(viejas.map((nombre) => caches.delete(nombre)));
      await self.clients.claim();
      if (viejas.length) recargarAbiertas();
    })(),
  );
});

// Al cambiar de versión, las pantallas abiertas siguen pintadas con la anterior: se recargan solas.
// Sin esperar a navigate(): su petición no se atiende hasta que acaba «activate», y se bloquearían entre sí.
// Se navega a la raíz sin «#»: con la misma dirección y otro «#» el navegador no recarga.
async function recargarAbiertas() {
  const raiz = self.registration.scope;
  const abiertas = await self.clients.matchAll({ type: 'window' });
  for (const ventana of abiertas) {
    const sitio = ventana.url.split(/[?#]/)[0];
    if (sitio === raiz || sitio === `${raiz}index.html`) ventana.navigate(raiz).catch(() => {});
  }
}

self.addEventListener('fetch', (evento) => {
  const peticion = evento.request;
  if (peticion.method !== 'GET') return;
  const url = new URL(peticion.url);
  if (url.origin !== self.location.origin) return;
  const base = new URL(self.registration.scope).pathname;
  if (!url.pathname.startsWith(base)) return;
  const ruta = url.pathname.slice(base.length);

  if (ruta.startsWith('pruebas/')) return; // material de desarrollo: siempre de la red
  if (ruta.startsWith('datos/') || ruta.startsWith('img/')) {
    evento.respondWith(guardadoYRevalidar(evento, peticion, ruta));
  } else if (ruta.startsWith('docs/')) {
    evento.respondWith(redYSiNoGuardado(peticion));
  } else if (peticion.mode === 'navigate') {
    evento.respondWith(armazon(new Request(new URL('index.html', self.registration.scope))));
  } else {
    evento.respondWith(armazon(peticion));
  }
});

// Armazón: primero la caché; si falta, la red (y se guarda).
async function armazon(peticion) {
  const cache = await caches.open(CACHE_ARMAZON);
  const guardada = await cache.match(peticion, { ignoreSearch: true });
  if (guardada) return guardada;
  const respuesta = await fetch(peticion);
  if (respuesta.ok && respuesta.type === 'basic') cache.put(peticion, respuesta.clone()).catch(() => {});
  return respuesta;
}

// Datos e imágenes: se responde con lo guardado y, por detrás, se pide la versión nueva.
async function guardadoYRevalidar(evento, peticion, ruta) {
  const cache = await caches.open(CACHE_DATOS);
  const guardada = await cache.match(peticion.url);
  const deLaRed = fetch(peticion).then(async (respuesta) => {
    if (respuesta.ok) {
      const copia = respuesta.clone();
      const cambio = guardada && ruta.endsWith('.json') ? await haCambiado(guardada.clone(), respuesta.clone()) : false;
      await cache.put(peticion.url, copia);
      if (cambio) avisarDeCambio(ruta);
    }
    return respuesta;
  });
  if (guardada) {
    evento.waitUntil(deLaRed.catch(() => {}));
    return guardada;
  }
  return deLaRed;
}

async function haCambiado(antes, ahora) {
  try {
    const [a, b] = await Promise.all([antes.text(), ahora.text()]);
    return a !== b;
  } catch {
    return false;
  }
}

async function avisarDeCambio(ruta) {
  const ventanas = await self.clients.matchAll({ type: 'window' });
  for (const ventana of ventanas) ventana.postMessage({ tipo: 'datos-actualizados', ruta });
}

// PDF: con conexión, el último de la red (y se guarda entero); sin conexión, el guardado.
async function redYSiNoGuardado(peticion) {
  const cache = await caches.open(CACHE_DOCS);
  try {
    const respuesta = await fetch(peticion);
    if (respuesta.status === 200 && !peticion.headers.has('range')) {
      cache.put(peticion.url, respuesta.clone()).catch(() => {});
    }
    return respuesta;
  } catch (error) {
    const guardada = await cache.match(peticion.url);
    if (guardada) return guardada;
    throw error;
  }
}
