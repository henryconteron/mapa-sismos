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
  let html = `<h3>Mecanismo focal · M ${fmt(m.mag)}</h3><table>`;
  if (Number.isFinite(m.magTM)) html += filaTabla('Magnitud del tensor', fmt(m.magTM) + ' ' + escaparHTML(m.tipoTM || ''));
  if (m.lugar) html += filaTabla('Lugar', escaparHTML(m.lugar));
  if (Number.isFinite(m.tiempo)) html += filaTabla('Hora Ecuador', fechaLocal(m.tiempo));
  html += filaTabla('Profundidad del sismo', Number.isFinite(m.prof) ? m.prof.toFixed(1) + ' km' : '?');
  if (Number.isFinite(m.profTM)) html += filaTabla('Profundidad del tensor', m.profTM.toFixed(1) + ' km');
  const M = tensorDe(m);
  if (M) {
    const ej = ejesPTB(M);
    const eje = (x) => `${fmt(x.acimut, 0)}° / ${fmt(x.inmersion, 0)}°`;
    const tipo = clasificarFrohlich(ej);
    const criterio = tipo.startsWith('Oblicua') ? 'criterio local del grupo residual' : 'Frohlich 1992';
    html += filaTabla('Tipo', tipo + ' <span class="hint">(' + criterio + ')</span>');
    html += filaTabla('Eje P', eje(ej.P) + ' <span class="hint">acimut / inmersión</span>');
    html += filaTabla('Eje T', eje(ej.T));
  } else {
    html += filaTabla('Tipo', clasificarMecanismo(m.plano1 && m.plano1.desliz));
  }
  html += filaTabla('Plano 1', textoPlano(m.plano1));
  html += filaTabla('Plano 2', textoPlano(segundoPlano(m)));
  html += filaTabla('Fuente', escaparHTML(m.fuente) + (m.fuenteTM ? ` (solución ${escaparHTML(String(m.fuenteTM).toUpperCase())})` : ''));
  html += '</table><p class="nota">Rumbo / buzamiento / deslizamiento. Uno de los dos planos es la falla y el otro es auxiliar; los datos sísmicos solos no dicen cuál.</p>';
  // El marcador está en el epicentro. La profundidad del tensor puede
  // corresponder a otra localización y no sustituye la del hipocentro.
  for (const fn of Ganchos.popupSismo) {
    try { html += fn(m) || ''; } catch (err) { console.error(err); }
  }
  if (/^https:\/\//i.test(m.url)) html += `<a href="${escaparHTML(m.url)}/moment-tensor" target="_blank" rel="noopener">Ver el tensor en el USGS</a>`;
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
  const anio = $('fm-desde').valueAsNumber, magMin = $('fm-mag').valueAsNumber;
  const actual = new Date().getUTCFullYear();
  const valido = Number.isInteger(anio) && anio >= 1976 && anio <= actual &&
    Number.isFinite(magMin) && magMin >= 3 && magMin <= 8 && $('fm-mag').validity.valid;
  Mecanismos.cargando = valido;
  Mecanismos.usgs = [];
  Mecanismos.cargados = false;
  dibujarMecanismos();
  if (!valido) {
    informar('estado-fm', `Revisa el año inicial (1976 a ${actual}) y la magnitud mínima (3 a 8, en décimas).`, true);
    return;
  }
  informar('estado-fm', 'Buscando mecanismos focales en el USGS…');
  try {
    const { lista, omitidos, tope } = await cargarMecanismosUSGS(zonaActual(), { desde: `${anio}-01-01`, magMin, max: MAX_MECANISMOS },
      (hechos, total) => Mecanismos.solicitud === solicitud && informar('estado-fm', `Leyendo mecanismos focales: ${hechos} de ${total}…`));
    if (Mecanismos.solicitud !== solicitud) return;
    Mecanismos.usgs = lista;
    Mecanismos.cargados = !omitidos && !tope;
    dibujarMecanismos();
    let msg = `${lista.length} mecanismos focales del USGS (M ≥ ${magMin} desde ${anio}).`;
    if (tope) msg += ' Límite de ' + MAX_MECANISMOS + ' eventos. Reduce el intervalo.';
    if (omitidos) msg += ' ' + plural(omitidos, 'detalle omitido', 'detalles omitidos') + ' por datos incompletos, filtros o ID repetido.';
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
  if (comillas) throw new Error('comillas sin cerrar');
  celdas.push(actual);
  return celdas.map((s) => s.trim());
}

function leerCSVMecanismos(texto, nombre) {
  const lineas = texto.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim());
  if (lineas.length < 2) throw new Error('el archivo no tiene filas de datos');
  const sep = [';', '\t', ','].map((s) => [s, lineas[0].split(s).length]).sort((a, b) => b[1] - a[1])[0][0];
  const cab = separarLinea(lineas[0], sep).map((s) => s.toLowerCase());
  // No ignorar una profundidad en metros ni elegir entre dos columnas iguales.
  for (const [i, nombreCol] of cab.entries()) {
    if (nombreCol && cab.indexOf(nombreCol) !== i) throw new Error('columna repetida ' + nombreCol);
    const base = nombreCol.split(/\s*[\[(]/)[0].trim();
    if (base !== nombreCol && Object.values(ALIAS_FM).some(alias => alias.includes(base))) {
      throw new Error('columna con unidad no reconocida ' + nombreCol + '. Usa grados y profundidad en km.');
    }
  }
  const col = {}, alternativas = [];
  for (const [clave, alias] of Object.entries(ALIAS_FM)) {
    const indices = cab.flatMap((nombre, i) => alias.includes(nombre) ? [i] : []);
    col[clave] = indices[0] ?? -1;
    if (indices.length > 1) alternativas.push({ clave, indices });
  }
  const faltan = ['lat', 'lon', 'rumbo', 'buz', 'desliz'].filter((k) => col[k] < 0);
  if (faltan.length) throw new Error('faltan las columnas: ' + faltan.join(', '));
  function num(v) {
    if (!v) return NaN;
    return numero(v.replace(',', '.')) ?? NaN;
  }
  function fecha(v) {
    if (!v) return NaN;
    const iso = v.replace(' ', 'T');
    if (!/^\d{4}-\d\d-\d\d(?:T\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d)?)?$/.test(iso)) return NaN;
    const dia = iso.slice(0, 10), ms = Date.parse(dia);
    if (!Number.isFinite(ms) || new Date(ms).toISOString().slice(0, 10) !== dia) return NaN;
    return Date.parse(iso.includes('T') && !/(Z|[+-]\d\d:\d\d)$/.test(iso) ? iso + 'Z' : iso);
  }
  const salida = [], motivos = [], filas = new Set();
  let descartadas = 0;
  lineas.slice(1).forEach((linea, i) => {
    function omitir(motivo) {
      descartadas++;
      if (motivos.length < 3) motivos.push('registro ' + (i + 1) + ', ' + motivo);
    }
    let c;
    try { c = separarLinea(linea, sep); } catch (err) { return omitir(err.message); }
    if (c.length !== cab.length) return omitir('cantidad de columnas incorrecta. Para coma decimal usa punto y coma o comillas');
    // Dos alias pueden coexistir si representan el mismo valor o uno está vacío.
    const fila = JSON.stringify(c);
    for (const { clave, indices } of alternativas) {
      const valores = indices.map(j => c[j]).filter(Boolean);
      const convertir = clave === 'id' ? String : clave === 'fecha' ? fecha : num;
      if (valores.some(v => convertir(v) !== convertir(valores[0]))) {
        return omitir('columnas incompatibles para ' + clave + ': ' + indices.map(j => cab[j]).join(', '));
      }
      c[col[clave]] = valores[0] || '';
    }
    const m = {
      fuente: 'Archivo ' + nombre,
      id: col.id >= 0 ? c[col.id] : String(i + 1),
      lat: num(c[col.lat]), lon: num(c[col.lon]),
      prof: col.prof >= 0 ? num(c[col.prof]) : NaN,
      mag: col.mag >= 0 ? num(c[col.mag]) : NaN,
      tiempo: fecha(c[col.fecha]),
      plano1: { rumbo: num(c[col.rumbo]), buz: num(c[col.buz]), desliz: num(c[col.desliz]) },
      tensor: null, otras: []
    };
    const p = m.plano1;
    const valido = Number.isFinite(m.lat) && Number.isFinite(m.lon) && Math.abs(m.lat) <= 90 && Math.abs(m.lon) <= 180 &&
      [p.rumbo, p.buz, p.desliz].every(Number.isFinite) && p.buz >= 0 && p.buz <= 90;
    if (!valido) return omitir('coordenadas o plano ausentes, fuera de rango o no numéricos');
    if (c[col.fecha] && !Number.isFinite(m.tiempo)) return omitir('fecha inválida. Usa AAAA-MM-DD o fecha y hora ISO');
    for (const k of ['prof', 'mag']) {
      if (c[col[k]] && !Number.isFinite(m[k])) return omitir(k + ' no numérica');
    }
    // Un ID puede tener distintas soluciones. Solo se omite la misma fila completa.
    if (filas.has(fila)) return omitir('fila repetida');
    filas.add(fila);
    salida.push(m);
  });
  return { lista: salida, descartadas, motivos };
}

$('file-fm').addEventListener('change', (ev) => {
  const archivo = ev.target.files[0];
  if (!archivo) return;
  const lector = new FileReader();
  lector.onload = () => {
    if (ev.target.files[0] !== archivo) return;
    try {
      const { lista, descartadas, motivos } = leerCSVMecanismos(lector.result, archivo.name);
      Mecanismos.locales.push(...lista);
      if (!mapa.hasLayer(capaFM)) capaFM.addTo(mapa);
      dibujarMecanismos();
      estado(`${lista.length} mecanismos leídos de ${archivo.name}` + (descartadas ? ` (${descartadas} filas omitidas). ${motivos.join(". ")}.` : '.'));
      if (lista.length) mapa.fitBounds(L.latLngBounds(lista.map((m) => [m.lat, m.lon])), { maxZoom: 9, padding: [30, 30] });
    } catch (err) {
      estado('No pude leer el CSV de mecanismos: ' + err.message, true);
    }
    ev.target.value = '';
  };
  lector.readAsText(archivo);
});

Ganchos.trasCambio.push(dibujarMecanismos);
let inicioMecanismos;
Ganchos.alBorrar.push(() => {
  clearTimeout(inicioMecanismos);
  $('file-fm').value = '';
  Mecanismos.locales = [];
  if (mapa.hasLayer(capaFM)) mapa.removeLayer(capaFM);
  invalidarMecanismos();
});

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
    document.addEventListener('DOMContentLoaded', () => { inicioMecanismos = setTimeout(cargarMecanismos, 500); });
  }
})();
