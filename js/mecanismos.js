'use strict';
// Mecanismos focales: tensores de momento del USGS (en vivo) y archivos CSV propios.

const MAX_MECANISMOS = 150;
const Mecanismos = { usgs: [], locales: [], cargando: false, cargados: false };
const capaFM = L.layerGroup();
controlCapas.addOverlay(capaFM, 'Mecanismos focales');

function tensorDe(m) {
  if (m.tensor) return tensorDesdeUSE(m.tensor);
  const p = m.plano1;
  if (p && [p.rumbo, p.buz, p.desliz].every(Number.isFinite)) return tensorDesdeSDR(p.rumbo, p.buz, p.desliz);
  return null;
}

function segundoPlano(m) {
  const p2 = m.plano2;
  if (p2 && [p2.rumbo, p2.buz, p2.desliz].every(Number.isFinite)) return p2;
  const p1 = m.plano1;
  if (p1 && [p1.rumbo, p1.buz, p1.desliz].every(Number.isFinite)) return planoAuxiliar(p1.rumbo, p1.buz, p1.desliz);
  return null;
}

function textoPlano(p) {
  return p ? `${fmt(p.rumbo, 0)}° / ${fmt(p.buz, 0)}° / ${fmt(p.desliz, 0)}°` : '?';
}

function popupMecanismo(m) {
  const prof = Number.isFinite(m.profTM) ? m.profTM : m.prof;
  let html = `<h3>Mecanismo focal · M ${fmt(Number.isFinite(m.magTM) ? m.magTM : m.mag)}</h3><table>`;
  if (m.lugar) html += filaTabla('Lugar', escaparHTML(m.lugar));
  if (Number.isFinite(m.tiempo)) html += filaTabla('Hora Ecuador', fechaLocal(m.tiempo));
  html += filaTabla('Profundidad', Number.isFinite(prof) ? prof.toFixed(1) + ' km' + (Number.isFinite(m.profTM) ? ' (del tensor)' : '') : '?');
  const M = tensorDe(m);
  if (M) {
    const ej = ejesPTB(M);
    const eje = (x) => `${fmt(x.acimut, 0)}° / ${fmt(x.inmersion, 0)}°`;
    html += filaTabla('Tipo', clasificarFrohlich(ej) + ' <span class="hint">(Frohlich 1992)</span>');
    html += filaTabla('Eje P', eje(ej.P) + ' <span class="hint">acimut / inmersión</span>');
    html += filaTabla('Eje T', eje(ej.T));
  } else {
    html += filaTabla('Tipo', clasificarMecanismo(m.plano1 && m.plano1.desliz));
  }
  html += filaTabla('Plano 1', textoPlano(m.plano1));
  html += filaTabla('Plano 2', textoPlano(segundoPlano(m)));
  html += filaTabla('Fuente', escaparHTML(m.fuente) + (m.fuenteTM ? ` (solución ${escaparHTML(String(m.fuenteTM).toUpperCase())})` : ''));
  html += '</table><p class="nota">Rumbo / buzamiento / deslizamiento. Uno de los dos planos es la falla y el otro es auxiliar; los datos sísmicos solos no dicen cuál.</p>';
  // Los complementos (fallas cercanas, Slab2, réplicas) usan la misma profundidad que muestra la tabla
  const mProf = { ...m, prof };
  for (const fn of Ganchos.popupSismo) {
    try { html += fn(mProf) || ''; } catch (err) { console.error(err); }
  }
  if (m.url) html += `<a href="${escaparHTML(m.url)}/moment-tensor" target="_blank" rel="noopener">Ver el tensor en el USGS</a>`;
  return html;
}

function diametroMecanismo(mag) {
  const m = Number.isFinite(mag) ? mag : 4.5;
  return Math.round(Math.min(48, Math.max(16, 16 + (m - 4.5) * 9)));
}

function dibujarMecanismos() {
  capaFM.clearLayers();
  const todos = [...Mecanismos.usgs, ...Mecanismos.locales]
    .filter((m) => !Number.isFinite(m.tiempo) || m.tiempo <= Estado.hasta)
    .sort((a, b) => (b.mag ?? 0) - (a.mag ?? 0));
  for (const m of todos) {
    const M = tensorDe(m);
    if (!M) continue;
    const d = diametroMecanismo(m.mag);
    L.marker([m.lat, m.lon], {
      icon: L.icon({ iconUrl: dibujarPelota(M, d, colorProfundidad(Number.isFinite(m.profTM) ? m.profTM : m.prof)), iconSize: [d, d], iconAnchor: [d / 2, d / 2] }),
      keyboard: false
    }).bindPopup(() => popupMecanismo(m)).addTo(capaFM);
  }
}

async function cargarMecanismos() {
  const solicitud = Symbol();
  Mecanismos.solicitud = solicitud;
  const anio = Math.min(new Date().getUTCFullYear(), Math.max(1976, Math.round(Number($('fm-desde').value) || 1976)));
  const magMin = Math.max(3, Number($('fm-mag').value) || 5);
  Mecanismos.cargando = true;
  Mecanismos.usgs = [];
  Mecanismos.cargados = false;
  dibujarMecanismos();
  informar('estado-fm', 'Buscando mecanismos focales en el USGS…');
  try {
    const { lista, omitidos, tope } = await cargarMecanismosUSGS(zonaActual(), { desde: `${anio}-01-01`, magMin, max: MAX_MECANISMOS },
      (hechos, total) => Mecanismos.solicitud === solicitud && informar('estado-fm', `Leyendo mecanismos focales: ${hechos} de ${total}…`));
    if (Mecanismos.solicitud !== solicitud) return;
    Mecanismos.usgs = lista;
    Mecanismos.cargados = !omitidos;
    dibujarMecanismos();
    let msg = `${lista.length} mecanismos focales del USGS (M ≥ ${magMin} desde ${anio}).`;
    if (tope) msg += ' Límite de ' + MAX_MECANISMOS + ' eventos. Reduce el intervalo.';
    if (omitidos) msg += ' ' + plural(omitidos, 'detalle omitido', 'detalles omitidos') + '.';
    const parcial = tope || omitidos > 0;
    informar('estado-fm', (parcial ? 'Resultado parcial. ' : '') + msg, parcial);
  } catch (err) {
    if (Mecanismos.solicitud !== solicitud) return;
    console.error(err);
    informar('estado-fm', 'No pude leer los mecanismos focales del USGS. Revisa la conexión e inténtalo otra vez.', true);
  } finally {
    if (Mecanismos.solicitud === solicitud) Mecanismos.cargando = false;
  }
}

function invalidarMecanismos() {
  Object.assign(Mecanismos, { solicitud: null, usgs: [], cargados: false, cargando: false });
  informar('estado-fm', mapa.hasLayer(capaFM) ? 'Zona modificada. Actualiza los mecanismos del USGS.' : '');
  dibujarMecanismos();
}
$('region').addEventListener('change', invalidarMecanismos);
mapa.on('moveend', () => { if ($('region').value === 'vista') invalidarMecanismos(); });
$('reload').addEventListener('click', () => {
  if (mapa.hasLayer(capaFM) && !Mecanismos.cargados) cargarMecanismos();
});

enlazarCasilla('lyr-fm', capaFM, () => { if (!Mecanismos.cargados) cargarMecanismos(); });
for (const id of ['fm-desde', 'fm-mag']) {
  $(id).addEventListener('change', () => {
    Mecanismos.cargados = false;
    if ($('lyr-fm').checked) cargarMecanismos();
    actualizarURL();
  });
}

// ---------- CSV propio ----------
const ALIAS_FM = {
  lat: ['lat', 'latitud', 'latitude', 'la_i', 'la_0', 'y'],
  lon: ['lon', 'long', 'longitud', 'longitude', 'lo_i', 'lo_0', 'x'],
  prof: ['prof', 'profundidad', 'depth', 'pf_i', 'pf_0', 'z'],
  mag: ['mag', 'magnitud', 'magnitude', 'mw', 'mg_i', 'mg_0'],
  rumbo: ['rumbo', 'strike', 'az1', 'strike1', 'rumbo1'],
  buz: ['buz', 'buzamiento', 'dip', 'dp1', 'dip1', 'buz1'],
  desliz: ['desliz', 'deslizamiento', 'rake', 'rk1', 'rake1', 'desliz1'],
  fecha: ['fecha', 'date', 'time', 'tiempo', 'datetime', 'fecha_utc'],
  id: ['id', 'evento', 'event']
};

function separarLinea(linea, sep) {
  const celdas = [];
  let actual = '', comillas = false;
  for (let i = 0; i < linea.length; i++) {
    const c = linea[i];
    if (c === '"') {
      if (comillas && linea[i + 1] === '"') { actual += '"'; i++; } else comillas = !comillas;
    } else if (c === sep && !comillas) {
      celdas.push(actual); actual = '';
    } else {
      actual += c;
    }
  }
  celdas.push(actual);
  return celdas.map((s) => s.trim());
}

function leerCSVMecanismos(texto, nombre) {
  const lineas = texto.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim());
  if (lineas.length < 2) throw new Error('el archivo no tiene filas de datos');
  const sep = [';', '\t', ','].map((s) => [s, lineas[0].split(s).length]).sort((a, b) => b[1] - a[1])[0][0];
  const cab = separarLinea(lineas[0], sep).map((s) => s.toLowerCase());
  const col = {};
  for (const [clave, alias] of Object.entries(ALIAS_FM)) col[clave] = cab.findIndex((c) => alias.includes(c));
  const faltan = ['lat', 'lon', 'rumbo', 'buz', 'desliz'].filter((k) => col[k] < 0);
  if (faltan.length) throw new Error('faltan las columnas: ' + faltan.join(', '));
  const num = (v) => {
    if (v === undefined) return NaN;
    const s = sep === ',' ? v : v.replace(',', '.');
    return s === '' ? NaN : Number(s);
  };
  const salida = [];
  let descartadas = 0;
  lineas.slice(1).forEach((linea, i) => {
    const c = separarLinea(linea, sep);
    const m = {
      fuente: 'Archivo ' + nombre,
      id: col.id >= 0 ? c[col.id] : String(i + 1),
      lat: num(c[col.lat]), lon: num(c[col.lon]),
      prof: col.prof >= 0 ? num(c[col.prof]) : NaN,
      mag: col.mag >= 0 ? num(c[col.mag]) : NaN,
      tiempo: col.fecha >= 0 ? Date.parse(c[col.fecha]) : NaN,
      plano1: { rumbo: num(c[col.rumbo]), buz: num(c[col.buz]), desliz: num(c[col.desliz]) },
      tensor: null, otras: []
    };
    const p = m.plano1;
    const valido = Number.isFinite(m.lat) && Number.isFinite(m.lon) && Math.abs(m.lat) <= 90 && Math.abs(m.lon) <= 180 &&
      [p.rumbo, p.buz, p.desliz].every(Number.isFinite) && p.buz >= 0 && p.buz <= 90;
    if (valido) salida.push(m); else descartadas++;
  });
  return { lista: salida, descartadas };
}

$('file-fm').addEventListener('change', (ev) => {
  const archivo = ev.target.files[0];
  if (!archivo) return;
  const lector = new FileReader();
  lector.onload = () => {
    try {
      const { lista, descartadas } = leerCSVMecanismos(lector.result, archivo.name);
      Mecanismos.locales.push(...lista);
      if (!mapa.hasLayer(capaFM)) capaFM.addTo(mapa);
      dibujarMecanismos();
      estado(`${lista.length} mecanismos leídos de ${archivo.name}` + (descartadas ? ` (${descartadas} filas sin datos válidos se omitieron).` : '.'));
      if (lista.length) mapa.fitBounds(L.latLngBounds(lista.map((m) => [m.lat, m.lon])), { maxZoom: 9, padding: [30, 30] });
    } catch (err) {
      estado('No pude leer el CSV de mecanismos: ' + err.message, true);
    }
    ev.target.value = '';
  };
  lector.readAsText(archivo);
});

Ganchos.trasCambio.push(dibujarMecanismos);

// ---------- Enlace ----------

Ganchos.estadoURL.push({
  escribir(p) {
    if ($('lyr-fm').checked) p.set('fm', '1');
    if ($('fm-desde').value !== '1976') p.set('fy', $('fm-desde').value);
    if ($('fm-mag').value !== '5') p.set('fmm', $('fm-mag').value);
  }
});

(function leerURLMecanismos() {
  if (PARAMS.has('fy')) $('fm-desde').value = PARAMS.get('fy');
  if (PARAMS.has('fmm')) $('fm-mag').value = PARAMS.get('fmm');
  if (PARAMS.get('fm') === '1') {
    $('lyr-fm').checked = true;
    capaFM.addTo(mapa);
    document.addEventListener('DOMContentLoaded', () => setTimeout(cargarMecanismos, 500));
  }
})();
