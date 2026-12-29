'use strict';
// Lectura de catálogos sísmicos desde servicios públicos sin clave.

const USGS_FDSN = 'https://earthquake.usgs.gov/fdsnws/event/1/query?';
const EMSC_FDSN = 'https://www.seismicportal.eu/fdsnws/event/1/query?';

function isoSinZona(fecha) {
  return fecha.toISOString().slice(0, -1);
}

function eventoUSGS(e, fuente = 'USGS') {
  return {
    fuente,
    id: e.id,
    tiempo: e.properties.time,
    lat: e.geometry?.coordinates?.[1],
    lon: e.geometry?.coordinates?.[0],
    prof: e.geometry?.coordinates?.[2],
    mag: e.properties.mag,
    tipoMag: e.properties.magType,
    lugar: e.properties.place,
    url: e.properties.url,
    detalle: e.properties.detail,
    otras: []
  };
}

const TOPE_CATALOGO = 20000;

// El plazo incluye la lectura del cuerpo, incluso si las cabeceras ya llegaron.
async function pedirJSON(url) {
  const control = new AbortController();
  const reloj = setTimeout(() => control.abort(), 15000);
  try {
    const resp = await fetch(url, { signal: control.signal });
    if (resp.status === 204) return { features: [] };
    if (!resp.ok) throw new Error('HTTP ' + resp.status);
    return await resp.json();
  } finally {
    clearTimeout(reloj);
  }
}

async function consultarUSGS(params) {
  const datos = await pedirJSON(USGS_FDSN + new URLSearchParams({ format: 'geojson', ...params }));
  if (!Array.isArray(datos.features)) throw new Error('Respuesta USGS no válida');
  return datos.features;
}

async function cargarUSGS(f) {
  const feats = await consultarUSGS({
    starttime: isoSinZona(f.inicio), endtime: isoSinZona(f.fin),
    minlatitude: f.zona.minlat, maxlatitude: f.zona.maxlat,
    minlongitude: f.zona.minlon, maxlongitude: f.zona.maxlon,
    minmagnitude: f.magMin, mindepth: f.profMin, maxdepth: f.profMax,
    orderby: 'time', limit: TOPE_CATALOGO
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
    orderby: 'time', limit: TOPE_CATALOGO
  });
  const datos = await pedirJSON(EMSC_FDSN + q);
  return datos.features.map((e) => {
    const p = e.properties;
    return {
      fuente: 'EMSC',
      id: p.unid || e.id,
      tiempo: Date.parse(p.time),
      lat: p.lat ?? e.geometry?.coordinates?.[1],
      lon: p.lon ?? e.geometry?.coordinates?.[0],
      prof: p.depth ?? (Number.isFinite(e.geometry?.coordinates?.[2]) ? -e.geometry.coordinates[2] : null),
      mag: p.mag,
      tipoMag: p.magtype,
      lugar: p.flynn_region,
      agencia: p.auth,
      url: 'https://www.seismicportal.eu/eventdetails.html?unid=' + encodeURIComponent(p.unid || e.id),
      otras: []
    };
  });
}

function dentroDeZona(e, zona) {
  if (!Number.isFinite(e.lat) || Math.abs(e.lat) > 90 ||
      !Number.isFinite(e.lon) || Math.abs(e.lon) > 180) return false;
  if (e.lat < zona.minlat || e.lat > zona.maxlat) return false;
  return [e.lon, e.lon + 360, e.lon - 360].some(lon => lon >= zona.minlon && lon <= zona.maxlon);
}

function eventoValido(e, zona, magMin) {
  return dentroDeZona(e, zona) && Number.isFinite(e.tiempo) && Number.isFinite(+new Date(e.tiempo)) &&
    Number.isFinite(e.mag) && e.mag >= magMin;
}

function cumpleConsulta(e, f) {
  return eventoValido(e, f.zona, f.magMin) && e.tiempo >= +f.inicio && e.tiempo <= +f.fin &&
    Number.isFinite(e.prof) && e.prof >= f.profMin && e.prof <= f.profMax;
}

function ordenarEventos(a, b) {
  return a.tiempo - b.tiempo || a.fuente.localeCompare(b.fuente) ||
    String(a.id).localeCompare(String(b.id)) || a.lat - b.lat || a.lon - b.lon;
}

// Solo se fusionan pares mutuamente únicos. En una cadena de candidatos
// se conservan todos los eventos y se indica el número de coincidencias.
function unirRepetidos(eventos) {
  const lista = [...eventos].sort(ordenarEventos);
  const candidatos = lista.map(() => ({ n: 0 }));
  function anotar(i, j, km) {
    const c = candidatos[i];
    c.n++;
    if (c.n === 1) { c.indice = j; c.km = km; }
  }
  for (let i = 0; i < lista.length; i++) {
    const a = lista[i];
    for (let j = i + 1; j < lista.length; j++) {
      const b = lista[j];
      if (b.tiempo - a.tiempo > 30000) break;
      if (a.fuente === b.fuente) continue;
      const km = distanciaKm(a.lat, a.lon, b.lat, b.lon);
      if (km > 60 + 1e-9) continue;
      anotar(i, j, km);
      anotar(j, i, km);
    }
  }
  const salida = [];
  lista.forEach((e, i) => {
    const c = candidatos[i];
    if (!c.n) salida.push(e);
    else if (c.n > 1 || candidatos[c.indice].n > 1) {
      salida.push({ ...e, ambiguo: true, candidatos: c.n });
    } else if (e.fuente === 'USGS') {
      const otro = lista[c.indice];
      salida.push({ ...e, otras: [{ ...otro, distanciaKm: c.km,
        diferenciaMs: Math.abs(e.tiempo - otro.tiempo) }] });
    }
  });
  return salida;
}

// Sismicidad histórica: catálogos ISC-GEM principal y suplementario, servidos por el USGS (ComCat).
async function cargarHistorico(zona, magMin) {
  const base = {
    starttime: '1900-01-01',
    minlatitude: zona.minlat, maxlatitude: zona.maxlat,
    minlongitude: zona.minlon, maxlongitude: zona.maxlon,
    minmagnitude: magMin, orderby: 'time-asc', limit: TOPE_CATALOGO
  };
  const resultados = await Promise.allSettled(['iscgem', 'iscgemsup'].map(
    (catalog) => consultarUSGS({ ...base, catalog })));
  const avisos = [];
  if (resultados.every((r) => r.status === 'rejected')) throw new Error('ISC-GEM sin respuesta');
  const catalogos = resultados.map((r, i) => {
    const nombre = i ? 'suplementario' : 'principal';
    if (r.status === 'rejected') {
      avisos.push('falló el catálogo ' + nombre);
      return [];
    }
    if (r.value.length >= TOPE_CATALOGO) avisos.push('tope del catálogo ' + nombre);
    return r.value.map(e => eventoUSGS(e, 'ISC-GEM ' + nombre + ' (vía USGS)'));
  });
  const vistos = new Set();
  const salida = [];
  let descartados = 0;
  for (const evento of catalogos.flat()) {
    if (evento.id && vistos.has(evento.id)) continue;
    if (!eventoValido(evento, zona, magMin)) { descartados++; continue; }
    vistos.add(evento.id);
    salida.push(evento);
  }
  if (descartados) avisos.push(descartados + ' registros descartados');
  return { eventos: salida.sort((a, b) => a.tiempo - b.tiempo), avisos };
}

// ---------- Mecanismos focales del USGS ----------
function numero(v) {
  if (typeof v !== 'number' && (typeof v !== 'string' ||
      !/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(v.trim()))) return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}

function leerProductoTM(prod) {
  const p = prod.properties || {};
  const tensor = ['mrr', 'mtt', 'mpp', 'mrt', 'mrp', 'mtp'].map((k) => numero(p['tensor-' + k]));
  function plano(n) {
    const rumbo = numero(p[`nodal-plane-${n}-strike`]);
    const buz = numero(p[`nodal-plane-${n}-dip`]);
    const desliz = numero(p[`nodal-plane-${n}-rake`] ?? p[`nodal-plane-${n}-slip`]);
    if (![rumbo, buz, desliz].every(Number.isFinite) || buz < 0 || buz > 90) return null;
    return { rumbo, buz, desliz };
  }
  return {
    tensor: tensor.every(Number.isFinite) && tensor.some(v => v !== 0) ? tensor : null,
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
  const inicio = Date.parse(opciones.desde), fin = Date.now(), vistos = new Set();
  const eventos = feats.map(e => eventoUSGS(e)).filter(e => {
    if (!eventoValido(e, zona, opciones.magMin) || e.tiempo < inicio || e.tiempo > fin) return false;
    if (e.id && vistos.has(e.id)) return false;
    if (e.id) vistos.add(e.id);
    return true;
  });
  const salida = [];
  const lote = 6;
  for (let i = 0; i < eventos.length; i += lote) {
    const parte = eventos.slice(i, i + lote);
    const detalles = await Promise.allSettled(parte.map((e) => e.detalle ? pedirJSON(e.detalle) : null));
    detalles.forEach((d, k) => {
      if (d.status !== 'fulfilled') return;
      const prods = d.value?.properties?.products?.['moment-tensor'];
      if (!prods || !prods.length) return;
      const preferido = [...prods].sort((a, b) => (b.preferredWeight || 0) - (a.preferredWeight || 0))[0];
      const tm = leerProductoTM(preferido);
      if (!tm.tensor && !tm.plano1) return;
      salida.push({ ...parte[k], ...tm });
    });
    if (alAvanzar) alAvanzar(Math.min(i + lote, eventos.length), eventos.length);
  }
  return { lista: salida, omitidos: feats.length - salida.length, tope: feats.length >= opciones.max };
}
