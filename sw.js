'use strict';
// Modo sin conexión: guarda la aplicación, las fallas y las zonas del mapa que ya se vieron.

// Las páginas del mismo dominio comparten el almacén de cachés: al activar solo se borran las versiones de esta.
const VERSION = 'mapa-sismos-v9';
const TESELAS = 'mapa-sismos-teselas-v1';
const MAX_TESELAS = 800;

const ARCHIVOS = [
  './', 'index.html', 'css/estilo.css', 'vendor/letras/fredoka.woff2', 'vendor/letras/nunito-sans.woff2',
  'js/contorno.js', 'js/marco.js', 'js/metodologia.js', 'js/fichas.js', 'manifest.webmanifest', 'icono.svg', 'icono-192.png', 'icono-512.png',
  'js/util.js', 'js/fuentes.js', 'js/beachball.js', 'js/analisis.js', 'js/graficos.js', 'js/app.js',
  'js/topografia.js', 'js/perfil.js', 'js/volcanes.js', 'js/slab.js', 'js/geologia.js', 'js/mecanismos.js',
  'js/historico.js', 'js/campo.js', 'js/medicion.js', 'js/replicas.js', 'js/leyenda.js',
  'data/fallas_gem_ecuador.geojson', 'data/falla_porotoyacu.geojson', 'data/volcanes_gvp.geojson',
  'data/slab2_ecuador.json', 'vendor/leaflet/leaflet.css', 'vendor/leaflet/leaflet.js',
  'vendor/leaflet/images/layers.png', 'vendor/leaflet/images/layers-2x.png',
  'vendor/leaflet/images/marker-icon.png', 'vendor/leaflet/images/marker-icon-2x.png',
  'vendor/leaflet/images/marker-shadow.png'
];
const HOSTS_TESELAS = ['tile.openstreetmap.org', 'tile.opentopomap.org', 'server.arcgisonline.com', 'tiles.macrostrat.org'];

self.addEventListener('install', (ev) => {
  ev.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    await cache.addAll(ARCHIVOS.map((ruta) => new Request(ruta, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (ev) => {
  ev.waitUntil((async () => {
    for (const k of await caches.keys()) {
      if (/^mapa-sismos-v[0-9]+$/.test(k) && k !== VERSION) await caches.delete(k);
    }
    await self.clients.claim();
  })());
});

let guardadas = 0;
async function recortarTeselas(cache) {
  if (++guardadas % 25) return;
  const claves = await cache.keys();
  for (const k of claves.slice(0, Math.max(0, claves.length - MAX_TESELAS))) await cache.delete(k);
}

function vigente(resp) {
  const cab = resp.headers;
  const control = cab.get('cache-control') || '';
  if (/no-cache|no-store/i.test(control)) return false;
  const fecha = Date.parse(cab.get('date') || cab.get('x-mapa-guardada'));
  const max = control.match(/\bmax-age\s*=\s*(\d+)/i);
  if (max) return Date.now() - fecha < Number(max[1]) * 1000;
  if (cab.has('expires')) return Date.now() < Date.parse(cab.get('expires'));
  return Date.now() - fecha < 7 * 86400000;
}

const avisados = new Set();
async function avisarCopia(recurso) {
  if (avisados.has(recurso)) return;
  avisados.add(recurso);
  for (const cliente of await self.clients.matchAll()) cliente.postMessage({ copiaMapa: recurso });
  setTimeout(() => avisados.delete(recurso), 30000);
}

async function tesela(req) {
  const cache = await caches.open(TESELAS);
  const guardada = await cache.match(req.url);
  if (guardada && vigente(guardada)) return guardada;
  let resp;
  try {
    resp = await fetch(req.url, { mode: 'cors', credentials: 'omit', cache: 'default' });
  } catch {
    if (!guardada) return fetch(req);
  }
  if (guardada && (!resp || resp.status >= 500)) {
    await avisarCopia('Teselas vencidas');
    return guardada;
  }
  if (/no-store/i.test(resp.headers.get('cache-control') || '')) {
    await cache.delete(req.url);
  } else if (resp.ok) {
    try {
      const cab = new Headers(resp.headers);
      cab.set('x-mapa-guardada', new Date().toUTCString());
      await cache.put(req.url, new Response(resp.clone().body, { headers: cab }));
      await recortarTeselas(cache);
    } catch {
      await avisarCopia('Teselas sin guardar');
    }
  }
  return resp;
}

async function propio(req) {
  const cache = await caches.open(VERSION);
  let resp;
  try {
    resp = await fetch(req);
  } catch {
    // Sin conexión se busca el recurso de la versión activa.
  }
  if (resp && resp.status < 500) return resp;
  const copia = await cache.match(req, { ignoreSearch: true });
  if (copia) {
    if (resp) await avisarCopia(new URL(req.url).pathname.split('/').pop());
    return copia;
  }
  return resp || Response.error();
}

self.addEventListener('fetch', (ev) => {
  const req = ev.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const relieve = url.hostname === 's3.amazonaws.com' && url.pathname.startsWith('/elevation-tiles-prod/');
  if (relieve || HOSTS_TESELAS.some((h) => url.hostname === h || url.hostname.endsWith('.' + h))) {
    ev.respondWith(tesela(req));
  } else if (url.href.startsWith(self.registration.scope)) {
    ev.respondWith(propio(req));
  }
  // Los servicios de sismos (USGS, EMSC) van directo a la red; la página guarda los últimos resultados.
});
