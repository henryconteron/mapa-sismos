'use strict';
// Modo sin conexión: guarda la aplicación, las fallas y las zonas del mapa que ya se vieron.

// Las páginas del mismo dominio comparten el almacén de cachés: aquí solo se borran las que empiezan por PREFIJO.
const PREFIJO = 'mapa-sismos-';
const VERSION = PREFIJO + 'v5';
const TESELAS = 'mapa-sismos-teselas-v1';
const MAX_TESELAS = 800;

const ARCHIVOS = [
  './', 'index.html', 'style.css', 'manifest.webmanifest', 'icono.svg', 'icono-192.png', 'icono-512.png',
  'js/util.js', 'js/fuentes.js', 'js/beachball.js', 'js/analisis.js', 'js/graficos.js', 'js/app.js',
  'js/topografia.js', 'js/perfil.js', 'js/volcanes.js', 'js/slab.js', 'js/geologia.js', 'js/mecanismos.js',
  'js/historico.js', 'js/campo.js', 'js/medicion.js', 'js/replicas.js', 'js/leyenda.js',
  'data/fallas_gem_ecuador.geojson', 'data/falla_porotoyacu.geojson', 'data/volcanes_gvp.geojson'
];
const EXTERNOS = [
  'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css',
  'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js',
  'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  'https://unpkg.com/leaflet@1.9.4/dist/images/layers.png'
];
const HOSTS_TESELAS = ['tile.openstreetmap.org', 'tile.opentopomap.org', 'server.arcgisonline.com', 'tiles.macrostrat.org'];

self.addEventListener('install', (ev) => {
  ev.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    await cache.addAll(ARCHIVOS);
    await Promise.all(EXTERNOS.map((u) => cache.add(u).catch(() => null)));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (ev) => {
  ev.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith(PREFIJO) && k !== VERSION && k !== TESELAS) await caches.delete(k);
    await self.clients.claim();
  })());
});

let guardadas = 0;
async function recortarTeselas(cache) {
  if (++guardadas % 25) return;
  const claves = await cache.keys();
  for (const k of claves.slice(0, Math.max(0, claves.length - MAX_TESELAS))) await cache.delete(k);
}

async function tesela(req) {
  const cache = await caches.open(TESELAS);
  const guardada = await cache.match(req.url);
  if (guardada) return guardada;
  try {
    // Pedido con CORS para poder guardarla sin ocupar espacio de más
    const resp = await fetch(req.url, { mode: 'cors', credentials: 'omit' });
    if (resp.ok) {
      cache.put(req.url, resp.clone()).then(() => recortarTeselas(cache));
    }
    return resp;
  } catch (err) {
    // Servidor sin CORS o sin conexión: se intenta normal y no se guarda
    return fetch(req);
  }
}

// Archivos propios: primero la red (para ver cambios al momento), y si no hay, la copia guardada
async function propio(req) {
  const cache = await caches.open(VERSION);
  try {
    const resp = await fetch(req);
    if (resp.ok) cache.put(req, resp.clone());
    return resp;
  } catch (err) {
    const guardado = await cache.match(req, { ignoreSearch: true });
    if (guardado) return guardado;
    if (req.mode === 'navigate') return cache.match('index.html');
    throw err;
  }
}

async function externo(req) {
  const guardado = await caches.match(req);
  return guardado || fetch(req);
}

self.addEventListener('fetch', (ev) => {
  const req = ev.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const relieve = url.hostname === 's3.amazonaws.com' && url.pathname.startsWith('/elevation-tiles-prod/');
  if (relieve || HOSTS_TESELAS.some((h) => url.hostname === h || url.hostname.endsWith('.' + h))) {
    ev.respondWith(tesela(req));
  } else if (url.origin === self.location.origin) {
    ev.respondWith(propio(req));
  } else if (url.hostname === 'unpkg.com') {
    ev.respondWith(externo(req));
  }
  // Los servicios de sismos (USGS, EMSC) van directo a la red; la página guarda los últimos resultados.
});
