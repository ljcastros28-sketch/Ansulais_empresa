// Service worker de la app instalable.
// - Archivos propios (estilos, scripts, iconos): se guardan en el dispositivo para abrir rapido.
// - Pantallas (pedidos, historial...): siempre se piden al servidor; solo si NO hay internet
//   se muestra la ultima copia guardada de esa pantalla, o la pagina "sin conexion".
// - Al cerrar sesion se borran las copias guardadas, para no dejar datos de clientes en el equipo.

const VERSION = 'v1';
const CACHE_ESTATICO = `ansulais-estatico-${VERSION}`;
const CACHE_PAGINAS = 'ansulais-paginas';
const MAX_PAGINAS = 40;

const PRECARGA = [
  '/offline.html',
  '/css/style.css',
  '/js/common.js',
  '/iconos/icon-192.png',
  '/manifest.webmanifest',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_ESTATICO).then((cache) => cache.addAll(PRECARGA)));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((nombres) => Promise.all(
        nombres
          .filter((n) => n.startsWith('ansulais-estatico-') && n !== CACHE_ESTATICO)
          .map((n) => caches.delete(n))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'borrar-paginas') event.waitUntil(caches.delete(CACHE_PAGINAS));
});

async function recortarCache(cache) {
  const claves = await cache.keys();
  for (let i = 0; i < claves.length - MAX_PAGINAS; i++) await cache.delete(claves[i]);
}

function esPaginaGuardable(url) {
  // Descargas (PDF, tiquete) y la pantalla de login no se guardan.
  return !url.pathname.startsWith('/login') &&
    !url.pathname.endsWith('/tiquete') &&
    !url.pathname.startsWith('/historial/pdf');
}

async function manejarNavegacion(request) {
  try {
    const respuesta = await fetch(request);
    const urlFinal = new URL(respuesta.url);

    if (urlFinal.pathname.startsWith('/login')) {
      // Sesion cerrada o vencida: se borran las copias con datos de clientes.
      await caches.delete(CACHE_PAGINAS);
    } else if (respuesta.ok && respuesta.type === 'basic' && esPaginaGuardable(urlFinal)) {
      const cache = await caches.open(CACHE_PAGINAS);
      await cache.put(urlFinal.href, respuesta.clone());
      recortarCache(cache);
    }
    return respuesta;
  } catch (err) {
    const cache = await caches.open(CACHE_PAGINAS);
    const guardada = (await cache.match(request.url)) || (await cache.match(request.url, { ignoreSearch: true }));
    return guardada || caches.match('/offline.html');
  }
}

// Las vistas piden estilos y scripts con "?v=<huella del archivo>": cada version es
// inmutable, asi que si ya esta guardada se usa directo; si es nueva (hubo despliegue) se
// descarga. Sin internet, cualquier version guardada sirve.
// (Iconos y manifiesto no llevan version: para renovarlos, sube VERSION arriba.)
async function manejarEstatico(request) {
  const cache = await caches.open(CACHE_ESTATICO);
  const exacta = await cache.match(request);
  if (exacta) return exacta;
  try {
    const respuesta = await fetch(request);
    if (respuesta.ok) {
      // Se reemplaza la version anterior del mismo archivo (no se acumulan copias viejas).
      const ruta = new URL(request.url).pathname;
      const viejas = (await cache.keys()).filter((k) => new URL(k.url).pathname === ruta && k.url !== request.url);
      await Promise.all(viejas.map((k) => cache.delete(k)));
      await cache.put(request, respuesta.clone());
    }
    return respuesta;
  } catch (err) {
    const cualquiera = await cache.match(request, { ignoreSearch: true });
    if (cualquiera) return cualquiera;
    throw err;
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(manejarNavegacion(request));
    return;
  }

  if (/^\/(css|js|iconos)\//.test(url.pathname) || url.pathname === '/manifest.webmanifest') {
    event.respondWith(manejarEstatico(request));
  }
});
