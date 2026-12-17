'use strict';
// Relieve a lo largo del perfil, leído de las teselas Terrarium de Terrain Tiles (AWS).
// En Ecuador los datos vienen de SRTM y GMTED2010 (USGS). Altura = R·256 + G + B/256 − 32768 m.

const TOPO_URL = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';
const TOPO_MAX_TESELAS = 48;
const cacheTopo = new Map();

function teselaTopo(z, x, y) {
  const clave = `${z}/${x}/${y}`;
  if (cacheTopo.has(clave)) return cacheTopo.get(clave);
  const promesa = new Promise((resolver) => {
    const img = new Image();
    let listo = false;
    const fin = (datos) => {
      if (listo) return;
      listo = true;
      clearTimeout(reloj);
      if (!datos) cacheTopo.delete(clave);
      resolver(datos);
    };
    const reloj = setTimeout(() => fin(null), 20000);
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const lienzo = document.createElement('canvas');
        lienzo.width = lienzo.height = 256;
        const ctx = lienzo.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(img, 0, 0);
        fin(ctx.getImageData(0, 0, 256, 256).data);
      } catch (_) { fin(null); }
    };
    img.onerror = () => fin(null);
    img.src = TOPO_URL.replace('{z}', z).replace('{x}', x).replace('{y}', y);
  });
  cacheTopo.set(clave, promesa);
  if (cacheTopo.size > 300) cacheTopo.delete(cacheTopo.keys().next().value);
  return promesa;
}

// Posición en píxeles globales de Web Mercator para un zoom dado
function pixelMercator(lat, lon, z) {
  const n = 256 * 2 ** z;
  const phi = Math.max(-85, Math.min(85, lat)) * Math.PI / 180;
  return [(lon + 180) / 360 * n, (1 - Math.log(Math.tan(phi) + 1 / Math.cos(phi)) / Math.PI) / 2 * n];
}

function muestrasPerfil(A, B, n, z) {
  const puntos = [];
  const teselas = new Set();
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const [px, py] = pixelMercator(A.lat + t * (B.lat - A.lat), A.lon + t * (B.lon - A.lon), z);
    const tx = Math.floor(px / 256), ty = Math.floor(py / 256);
    puntos.push({ t, tx, ty, ix: Math.min(255, Math.floor(px - tx * 256)), iy: Math.min(255, Math.floor(py - ty * 256)) });
    teselas.add(`${tx}/${ty}`);
  }
  return { puntos, teselas };
}

// Devuelve { dist: [km], alt: [m], zoom } o null si no hay datos.
async function relievePerfil(A, B, longitudKm, n = 300) {
  const latMedia = (A.lat + B.lat) / 2;
  const pasoM = Math.max(30, (longitudKm * 1000) / n);
  let z = Math.ceil(Math.log2((40075016 * Math.cos(latMedia * Math.PI / 180)) / (256 * pasoM)));
  z = Math.max(3, Math.min(12, z));
  let muestras = muestrasPerfil(A, B, n, z);
  while (muestras.teselas.size > TOPO_MAX_TESELAS && z > 3) {
    z--;
    muestras = muestrasPerfil(A, B, n, z);
  }
  const datos = new Map();
  await Promise.all([...muestras.teselas].map(async (k) => {
    const [x, y] = k.split('/').map(Number);
    const m = 2 ** z;
    datos.set(k, await teselaTopo(z, ((x % m) + m) % m, y));
  }));
  const dist = [], alt = [];
  for (const p of muestras.puntos) {
    const d = datos.get(`${p.tx}/${p.ty}`);
    let h = NaN;
    if (d) {
      const i = (p.iy * 256 + p.ix) * 4;
      h = d[i] * 256 + d[i + 1] + d[i + 2] / 256 - 32768;
    }
    dist.push(p.t * longitudKm);
    alt.push(h);
  }
  if (!alt.some(Number.isFinite)) return null;
  return { dist, alt, zoom: z };
}
