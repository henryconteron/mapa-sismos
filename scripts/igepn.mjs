// Copia la tabla pública de últimos sismos del IG-EPN a data/igepn.json.
// Se ejecuta en GitHub Actions; une lo nuevo con la copia ya publicada para ir guardando historial.
// Uso: node scripts/igepn.mjs <carpeta_de_salida> [url_copia_publicada]
import { writeFile, mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';

const FUENTE = 'https://www.igepn.edu.ec/portal/sismos/index2.html';
const DIAS_GUARDADOS = 400;

const ENTIDADES = { nbsp: ' ', deg: '°', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', ntilde: 'ñ', Aacute: 'Á', Eacute: 'É', Iacute: 'Í', Oacute: 'Ó', Uacute: 'Ú', Ntilde: 'Ñ', uuml: 'ü', ordm: 'º' };

export function texto(html) {
  return html
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, n) => ENTIDADES[n] ?? m)
    .replace(/\s+/g, ' ')
    .trim();
}

const sinTildes = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// "1.830° S" -> -1.83 ; "79.096° W" -> -79.096 ; "-0.5" -> -0.5
export function coordenada(s) {
  const t = String(s).replace(',', '.').trim();
  const m = t.match(/-?\d+(?:\.\d+)?/);
  if (!m) return NaN;
  let v = Number(m[0]);
  const hemisferio = t.match(/([NSEWO])\.?$/i);
  if (hemisferio && /[SWO]/i.test(hemisferio[1])) v = -Math.abs(v);
  return v;
}

function numero(s) {
  const m = String(s).replace(',', '.').match(/-?\d+(?:\.\d+)?/);
  return m ? Number(m[0]) : null;
}

function fechaUTC(s) {
  const m = String(s).match(/(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/);
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)) : NaN;
}

export function leerTabla(html, base = FUENTE) {
  const filas = [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)].map((m) =>
    [...m[1].matchAll(/<t([hd])[^>]*>([\s\S]*?)<\/t\1>/gi)].map((c) => c[2]));
  const iCab = filas.findIndex((f) => {
    const t = f.map((c) => sinTildes(texto(c))).join('|');
    return t.includes('evento') && t.includes('latitud') && t.includes('longitud');
  });
  if (iCab < 0) throw new Error('No encontré la tabla de sismos en la página del IG-EPN');
  const cab = filas[iCab].map((c) => sinTildes(texto(c)));
  const col = (...claves) => cab.findIndex((c) => claves.some((k) => c.includes(k)));
  const C = {
    id: col('evento'), mag: col('magnitud'), tipo: col('tipo'), lat: col('latitud'), lon: col('longitud'),
    prof: col('profundidad'), region: col('region'), ciudad: col('ciudad'), estado: col('estado'),
    utc: col('utc'), act: col('actualiz')
  };
  if (C.mag === C.tipo) C.mag = cab.findIndex((c) => c.includes('magnitud') && !c.includes('tipo'));
  for (const k of ['id', 'mag', 'lat', 'lon', 'utc']) if (C[k] < 0) throw new Error('Falta la columna ' + k);

  const eventos = [];
  for (const f of filas.slice(iCab + 1)) {
    if (f.length < cab.length - 1) continue;
    const celda = (k) => (C[k] >= 0 && f[C[k]] != null ? texto(f[C[k]]) : '');
    const id = celda('id');
    const tiempo = fechaUTC(celda('utc'));
    const lat = coordenada(celda('lat'));
    const lon = coordenada(celda('lon'));
    if (!id || !Number.isFinite(tiempo) || !Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const enlace = (f[C.id].match(/href\s*=\s*["']([^"']+)["']/i) || [])[1];
    eventos.push({
      id, tiempo, lat, lon,
      prof: numero(celda('prof')),
      mag: numero(celda('mag')),
      tipoMag: celda('tipo') || null,
      region: celda('region') || null,
      ciudad: celda('ciudad') || null,
      estado: celda('estado') || null,
      actualizado: celda('act') || null,
      url: enlace ? new URL(enlace, base).href : null
    });
  }
  return eventos;
}

export function unir(previos, nuevos, ahora = Date.now()) {
  const porId = new Map();
  for (const e of previos) porId.set(e.id, e);
  for (const e of nuevos) porId.set(e.id, e);
  const limite = ahora - DIAS_GUARDADOS * 86400e3;
  return [...porId.values()].filter((e) => e.tiempo >= limite).sort((a, b) => b.tiempo - a.tiempo);
}

async function descargarTexto(url) {
  const resp = await fetch(url, { headers: { 'User-Agent': 'mapa-sismos (GitHub Actions)' }, signal: AbortSignal.timeout(60000) });
  if (!resp.ok) throw new Error(`${url} respondió ${resp.status}`);
  const buf = new Uint8Array(await resp.arrayBuffer());
  const tipo = resp.headers.get('content-type') || '';
  let charset = (tipo.match(/charset=([\w-]+)/i) || [])[1];
  if (!charset) {
    const cabeza = new TextDecoder('latin1').decode(buf.slice(0, 4000));
    charset = (cabeza.match(/charset=["']?([\w-]+)/i) || [])[1] || 'utf-8';
  }
  try { return new TextDecoder(charset.toLowerCase()).decode(buf); } catch { return new TextDecoder('utf-8').decode(buf); }
}

async function principal() {
  const salida = process.argv[2] || '.';
  const publicada = process.argv[3];
  let previos = [];
  if (publicada) {
    try {
      previos = JSON.parse(await descargarTexto(publicada)).eventos || [];
      console.log(`Copia publicada: ${previos.length} sismos`);
    } catch (err) {
      console.log('Sin copia publicada previa:', err.message);
    }
  }
  let nuevos = [];
  let error = null;
  try {
    nuevos = leerTabla(await descargarTexto(FUENTE));
    console.log(`IG-EPN: ${nuevos.length} sismos leídos`);
    if (!nuevos.length) error = 'La tabla del IG-EPN vino vacía';
  } catch (err) {
    error = err.message;
    console.log('No se pudo leer el IG-EPN:', err.message);
  }
  const eventos = unir(previos, nuevos);
  const datos = {
    fuente: FUENTE,
    nota: 'Copia automática de la tabla pública de últimos sismos del Instituto Geofísico de la Escuela Politécnica Nacional (IG-EPN). Los datos son del IG-EPN.',
    actualizado: new Date().toISOString(),
    ultimaLecturaOK: error ? null : new Date().toISOString(),
    error,
    eventos
  };
  if (error && previos.length) {
    // Conserva la fecha de la última lectura buena
    try { datos.ultimaLecturaOK = JSON.parse(await descargarTexto(publicada)).ultimaLecturaOK ?? null; } catch {}
  }
  await mkdir(path.join(salida, 'data'), { recursive: true });
  await writeFile(path.join(salida, 'data', 'igepn.json'), JSON.stringify(datos));
  console.log(`Guardados ${eventos.length} sismos en data/igepn.json`);
}

if (import.meta.url === `file://${process.argv[1]}`) principal();
