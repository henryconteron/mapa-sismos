'use strict';
// Lectura de catálogos sísmicos desde servicios públicos sin clave.

const USGS_FDSN = 'https://earthquake.usgs.gov/fdsnws/event/1/query?';
const EMSC_FDSN = 'https://www.seismicportal.eu/fdsnws/event/1/query?';

function isoSinZona(fecha) {
  return fecha.toISOString().slice(0, 19);
}

function eventoUSGS(e, fuente = 'USGS') {
  return {
    fuente,
    id: e.id,
    tiempo: e.properties.time,
    lat: e.geometry.coordinates[1],
    lon: e.geometry.coordinates[0],
    prof: e.geometry.coordinates[2],
    mag: e.properties.mag,
    tipoMag: e.properties.magType,
    lugar: e.properties.place,
    url: e.properties.url,
    detalle: e.properties.detail,
    otras: []
  };
}

async function consultarUSGS(params) {
  const resp = await fetch(USGS_FDSN + new URLSearchParams({ format: 'geojson', ...params }));
  if (resp.status === 204) return [];
  if (!resp.ok) throw new Error('USGS respondió ' + resp.status);
  const datos = await resp.json();
  return datos.features;
}

async function cargarUSGS(f) {
  const feats = await consultarUSGS({
    starttime: isoSinZona(f.inicio), endtime: isoSinZona(f.fin),
    minlatitude: f.zona.minlat, maxlatitude: f.zona.maxlat,
    minlongitude: f.zona.minlon, maxlongitude: f.zona.maxlon,
    minmagnitude: f.magMin, mindepth: f.profMin, maxdepth: f.profMax,
    orderby: 'time', limit: 20000
  });
  return feats.map((e) => eventoUSGS(e));
}

async function cargarEMSC(f) {
  const q = new URLSearchParams({
    format: 'json',
    start: isoSinZona(f.inicio), end: isoSinZona(f.fin),
    minlat: f.zona.minlat, maxlat: f.zona.maxlat,
    minlon: f.zona.minlon, maxlon: f.zona.maxlon,
    minmag: f.magMin, mindepth: f.profMin, maxdepth: f.profMax,
    orderby: 'time', limit: 20000
  });
  const resp = await fetch(EMSC_FDSN + q);
  if (resp.status === 204) return [];
  if (!resp.ok) throw new Error('EMSC respondió ' + resp.status);
  const datos = await resp.json();
  return datos.features.map((e) => {
    const p = e.properties;
    return {
      fuente: 'EMSC',
      id: p.unid || e.id,
      tiempo: Date.parse(p.time),
      lat: p.lat ?? e.geometry.coordinates[1],
      lon: p.lon ?? e.geometry.coordinates[0],
      prof: p.depth ?? Math.abs(e.geometry.coordinates[2]),
      mag: p.mag,
      tipoMag: p.magtype,
      lugar: p.flynn_region,
      agencia: p.auth,
      url: 'https://www.seismicportal.eu/eventdetails.html?unid=' + encodeURIComponent(p.unid || e.id),
      otras: []
    };
  });
}

// Une eventos que parecen el mismo sismo en dos fuentes (≤ 30 s y ≤ 60 km).
// Se conserva el de USGS y se guarda el enlace del otro.
function unirRepetidos(eventos) {
  const ordenados = [...eventos].sort((a, b) => a.tiempo - b.tiempo);
  const fuera = new Set();
  for (let i = 0; i < ordenados.length; i++) {
    const a = ordenados[i];
    if (fuera.has(a)) continue;
    for (let j = i + 1; j < ordenados.length; j++) {
      const b = ordenados[j];
      if (b.tiempo - a.tiempo > 30000) break;
      if (fuera.has(b) || b.fuente === a.fuente) continue;
      if (distanciaKm(a.lat, a.lon, b.lat, b.lon) <= 60) {
        const [queda, sale] = a.fuente === 'USGS' ? [a, b] : [b, a];
        queda.otras.push(sale);
        fuera.add(sale);
        if (sale === a) break;
      }
    }
  }
  return ordenados.filter((e) => !fuera.has(e));
}

// Sismicidad histórica: catálogos ISC-GEM principal y suplementario, servidos por el USGS (ComCat).
async function cargarHistorico(zona, magMin) {
  const base = {
    starttime: '1900-01-01',
    minlatitude: zona.minlat, maxlatitude: zona.maxlat,
    minlongitude: zona.minlon, maxlongitude: zona.maxlon,
    minmagnitude: magMin, orderby: 'time-asc', limit: 20000
  };
  const [principal, suplementario] = await Promise.all([
    consultarUSGS({ ...base, catalog: 'iscgem' }),
    consultarUSGS({ ...base, catalog: 'iscgemsup' }).catch(() => [])
  ]);
  const vistos = new Set();
  const salida = [];
  for (const e of [...principal, ...suplementario]) {
    if (vistos.has(e.id)) continue;
    vistos.add(e.id);
    salida.push(eventoUSGS(e, 'ISC-GEM (vía USGS)'));
  }
  return salida.sort((a, b) => a.tiempo - b.tiempo);
}

// ---------- Mecanismos focales del USGS ----------
function numero(v) {
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : undefined;
}

function leerProductoTM(prod) {
  const p = prod.properties || {};
  const tensor = ['mrr', 'mtt', 'mpp', 'mrt', 'mrp', 'mtp'].map((k) => numero(p['tensor-' + k]));
  const plano = (n) => ({
    rumbo: numero(p[`nodal-plane-${n}-strike`]),
    buz: numero(p[`nodal-plane-${n}-dip`]),
    desliz: numero(p[`nodal-plane-${n}-rake`] ?? p[`nodal-plane-${n}-slip`])
  });
  return {
    tensor: tensor.every((v) => v !== undefined) ? tensor : null,
    plano1: plano(1),
    plano2: plano(2),
    fuenteTM: p['beachball-source'] || prod.source,
    tipoTM: p['beachball-type'] || p['derived-magnitude-type'],
    magTM: numero(p['derived-magnitude']),
    profTM: numero(p['derived-depth'])
  };
}

async function cargarMecanismosUSGS(zona, opciones, alAvanzar) {
  const feats = await consultarUSGS({
    starttime: opciones.desde,
    minlatitude: zona.minlat, maxlatitude: zona.maxlat,
    minlongitude: zona.minlon, maxlongitude: zona.maxlon,
    minmagnitude: opciones.magMin,
    producttype: 'moment-tensor',
    orderby: 'time', limit: opciones.max
  });
  const eventos = feats.map((e) => eventoUSGS(e));
  const salida = [];
  const lote = 6;
  for (let i = 0; i < eventos.length; i += lote) {
    const parte = eventos.slice(i, i + lote);
    const detalles = await Promise.allSettled(parte.map((e) => fetch(e.detalle).then((r) => r.json())));
    detalles.forEach((d, k) => {
      if (d.status !== 'fulfilled') return;
      const prods = d.value.properties.products?.['moment-tensor'];
      if (!prods || !prods.length) return;
      const preferido = [...prods].sort((a, b) => (b.preferredWeight || 0) - (a.preferredWeight || 0))[0];
      const tm = leerProductoTM(preferido);
      if (!tm.tensor && !Number.isFinite(tm.plano1.rumbo)) return;
      salida.push({ ...parte[k], ...tm });
    });
    if (alAvanzar) alAvanzar(Math.min(i + lote, eventos.length), eventos.length);
  }
  return salida;
}
