'use strict';
// Núcleo del mapa: mapa base, filtros, carga de sismos, fallas, exportación, enlace y gráficos.
// Los demás módulos (perfil, mecanismos, histórico, campo) se enganchan a través de "Ganchos".

const REGIONES = {
  ecuador:   { minlat: -6.0, maxlat: 2.5, minlon: -82.5, maxlon: -74.5 },
  subandina: { minlat: -2.0, maxlat: 0.5, minlon: -78.6, maxlon: -76.5 }
};

const Estado = {
  recientes: [],          // sismos recientes cargados
  hasta: Infinity,        // línea de tiempo: se muestran los sismos hasta esta fecha (ms)
  indice: crearIndiceFallas(),
  filtros: null
};

// Puntos de extensión para los módulos
const Ganchos = {
  trasCambio: [],         // fn() cuando cambian los datos o la línea de tiempo
  trasFallas: [],         // fn() cuando termina de cargarse una capa de fallas
  popupSismo: [],         // fn(e) -> html extra en el popup de un sismo
  popupFalla: [],         // fn(entradaIndice) -> html extra en el popup de una falla
  estadoURL: [],          // { escribir(params) } para el enlace
  conjuntos: {},          // nombre -> fn() -> eventos, para los gráficos
  exportables: [],        // fn() -> eventos extra para exportar
  pestañas: {},           // nombre -> fn() que dibuja esa pestaña de la hoja
  respaldo: null          // { guardar(eventos, filtros), recuperar() }
};

function correr(lista, ...args) {
  for (const fn of lista) {
    try { fn(...args); } catch (err) { console.error(err); }
  }
}
function avisarCambio() { correr(Ganchos.trasCambio); }

function visibles(lista) {
  return Estado.hasta === Infinity ? lista : lista.filter((e) => e.tiempo <= Estado.hasta);
}

// Parámetros del enlace (después del #)
const PARAMS = new URLSearchParams(location.hash.slice(1));

// ---------- Mapa base ----------
const vistaInicial = (PARAMS.get('v') || '').split(',').map(Number);
const mapa = L.map('map', { zoomControl: true, preferCanvas: true });
if (vistaInicial.length === 3 && vistaInicial.every(Number.isFinite)) {
  mapa.setView([vistaInicial[0], vistaInicial[1]], vistaInicial[2]);
} else {
  mapa.setView([-1.4, -78.4], 7);
}

const BASES = {
  osm: ['OpenStreetMap', L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19, attribution: '&copy; colaboradores de OpenStreetMap'
  })],
  topo: ['Topográfico (OpenTopoMap)', L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', {
    maxZoom: 17, attribution: 'Mapa &copy; OpenTopoMap (CC-BY-SA), datos &copy; OpenStreetMap'
  })],
  sat: ['Satélite (Esri)', L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
    maxZoom: 19, attribution: 'Imágenes: Esri, Vantor, Earthstar Geographics y la comunidad de usuarios GIS'
  })]
};
let baseActual = BASES[PARAMS.get('b')] ? PARAMS.get('b') : 'topo';
BASES[baseActual][1].addTo(mapa);
L.control.scale({ imperial: false }).addTo(mapa);

const capaSismos = L.layerGroup().addTo(mapa);
const capaGEM = L.layerGroup().addTo(mapa);
const capaPropia = L.layerGroup().addTo(mapa);

const controlCapas = L.control.layers(
  Object.fromEntries(Object.values(BASES)),
  { 'Sismos recientes': capaSismos, 'Fallas GEM': capaGEM, 'Mi traza': capaPropia },
  { position: 'topright', collapsed: true }
).addTo(mapa);

mapa.on('baselayerchange', (ev) => {
  for (const [clave, [, capa]] of Object.entries(BASES)) if (capa === ev.layer) baseActual = clave;
  actualizarURL();
});

// Une una casilla del panel con una capa del mapa
const casillasCapa = new Map();
function enlazarCasilla(idCasilla, capa, alActivar) {
  casillasCapa.set(capa, idCasilla);
  $(idCasilla).addEventListener('change', (ev) => {
    if (ev.target.checked) {
      capa.addTo(mapa);
      if (alActivar) alActivar();
    } else {
      mapa.removeLayer(capa);
    }
    actualizarURL();
  });
}
mapa.on('overlayadd overlayremove', (ev) => {
  const id = casillasCapa.get(ev.layer);
  if (!id) return;
  const casilla = $(id);
  const activa = ev.type === 'overlayadd';
  if (casilla.checked !== activa) {
    casilla.checked = activa;
    casilla.dispatchEvent(new Event('change'));
  }
});

// ---------- Estado del panel ----------
function estado(texto, error = false) {
  $('status').textContent = texto;
  $('status').classList.toggle('error', error);
}

// ---------- Sismos recientes ----------
function filaTabla(k, v) { return `<tr><td>${k}</td><td>${v}</td></tr>`; }

function popupSismo(e, titulo) {
  let html = `<h3>${titulo ? escaparHTML(titulo) + ' · ' : ''}M ${fmt(e.mag)} ${escaparHTML(e.tipoMag || '')}</h3>`;
  html += '<table>';
  if (e.lugar) html += filaTabla('Lugar', escaparHTML(e.lugar));
  html += filaTabla('Hora Ecuador', fechaLocal(e.tiempo));
  html += filaTabla('Hora UTC', fechaUTC(e.tiempo));
  html += filaTabla('Profundidad', Number.isFinite(e.prof) ? e.prof.toFixed(1) + ' km' : '?');
  html += filaTabla('Coordenadas', `${e.lat.toFixed(3)}, ${e.lon.toFixed(3)}`);
  html += filaTabla('Fuente', escaparHTML(e.fuente) + (e.agencia ? ` (agencia ${escaparHTML(e.agencia)})` : ''));
  html += '</table>';
  for (const fn of Ganchos.popupSismo) {
    try { html += fn(e) || ''; } catch (err) { console.error(err); }
  }
  if (e.url) html += `<a href="${escaparHTML(e.url)}" target="_blank" rel="noopener">Ver en ${escaparHTML(e.fuente.split(' ')[0])}</a>`;
  for (const o of e.otras || []) {
    html += ` · <a href="${escaparHTML(o.url)}" target="_blank" rel="noopener">${escaparHTML(o.fuente)} (M ${fmt(o.mag)}, ${fmt(o.prof, 0)} km)</a>`;
  }
  return html;
}

function abrirEvento(e) {
  L.popup().setLatLng([e.lat, e.lon]).setContent(popupSismo(e)).openOn(mapa);
}

function dibujarSismos() {
  capaSismos.clearLayers();
  const orden = [...visibles(Estado.recientes)].sort((a, b) => (b.mag ?? 0) - (a.mag ?? 0));
  for (const e of orden) {
    L.circleMarker([e.lat, e.lon], {
      radius: radioMagnitud(e.mag),
      fillColor: colorProfundidad(e.prof),
      color: '#222', weight: 1, fillOpacity: 0.8
    }).bindPopup(() => popupSismo(e)).addTo(capaSismos);
  }
}

// ---------- Fallas ----------
const NOMBRES_TIPO = {
  'Reverse': 'Inversa', 'Normal': 'Normal', 'Dextral': 'Dextral', 'Sinistral': 'Sinestral',
  'Strike-Slip': 'Rumbo', 'Reverse-Strike-Slip': 'Inversa con rumbo', 'Normal-Strike-Slip': 'Normal con rumbo',
  'Reverse-Dextral': 'Inversa-dextral', 'Dextral-Reverse': 'Dextral-inversa', 'Dextral-Normal': 'Dextral-normal',
  'Subduction_Thrust': 'Cabalgamiento de subducción', 'Sinistral_Transform': 'Transformante sinestral'
};

// La GEM GAF-DB guarda varios valores como "(más probable, mínimo, máximo)"
function valorGAF(v, unidad = '') {
  if (v === undefined || v === null || v === '') return undefined;
  const m = String(v).match(/^\(\s*([^,]*)\s*,\s*([^,]*)\s*,\s*([^)]*)\)$/);
  if (!m) return String(v) + unidad;
  const n = (x) => (x.trim() === '' ? null : Number(x));
  const [pref, min, max] = [n(m[1]), n(m[2]), n(m[3])];
  if (!Number.isFinite(pref)) return undefined;
  const f = (x) => String(+x.toFixed(2));
  let t = f(pref) + unidad;
  if (Number.isFinite(min) && Number.isFinite(max)) t += ` (rango ${f(min)}–${f(max)}${unidad})`;
  return t;
}

function popupFalla(entrada, p, titulo) {
  const filas = [];
  const agregar = (k, v) => { if (v !== undefined && v !== null && v !== '') filas.push(filaTabla(k, escaparHTML(v))); };
  agregar('Tipo', NOMBRES_TIPO[p.slip_type] || p.slip_type);
  agregar('Buzamiento', valorGAF(p.average_dip, '°'));
  agregar('Dirección de buzamiento', p.dip_dir);
  agregar('Tasa de deslizamiento neta', valorGAF(p.net_slip_rate, ' mm/a'));
  const sup = valorGAF(p.upper_seis_depth), inf = valorGAF(p.lower_seis_depth);
  agregar('Prof. sismogénica', sup !== undefined && inf !== undefined ? `${sup} – ${inf} km` : undefined);
  agregar('Catálogo', p.catalog_name);
  agregar('Referencia', p.reference);
  agregar('ID', p.catalog_id);
  let html = `<h3>${escaparHTML(p.name || p.nombre || titulo)}</h3><table>${filas.join('')}</table>`;
  if (entrada) {
    for (const fn of Ganchos.popupFalla) {
      try { html += fn(entrada) || ''; } catch (err) { console.error(err); }
    }
  }
  return html;
}

// Agrega una capa GeoJSON de fallas al mapa y al índice de distancias
function capaDeFallas(datos, estilo, origen, titulo, destino) {
  return L.geoJSON(datos, {
    style: estilo,
    pointToLayer: (f, ll) => L.circleMarker(ll, { radius: 5, color: estilo.color, fillOpacity: 0.9 }),
    onEachFeature: (f, capa) => {
      const antes = Estado.indice.fallas.length;
      agregarFallas(Estado.indice, { features: [f] }, origen);
      const entrada = Estado.indice.fallas.length > antes ? Estado.indice.fallas[antes] : null;
      if (entrada) entrada.capa = capa;
      capa.bindPopup(() => popupFalla(entrada, f.properties || {}, titulo));
    }
  }).addTo(destino);
}

async function cargarFallasGEM() {
  try {
    const resp = await fetch('data/fallas_gem_ecuador.geojson');
    const datos = await resp.json();
    capaDeFallas(datos, { color: '#7a1f00', weight: 1.6, opacity: 0.85 }, 'GEM', 'Falla sin nombre (GEM)', capaGEM);
    correr(Ganchos.trasFallas);
  } catch (err) {
    console.error(err);
  }
}

const ESTILO_PROPIA = { color: '#e6007e', weight: 3.5, opacity: 0.95 };

async function cargarTrazaPropia() {
  try {
    const resp = await fetch('data/falla_porotoyacu.geojson');
    if (!resp.ok) return;
    const datos = await resp.json();
    if (datos.features && datos.features.length) {
      capaDeFallas(datos, ESTILO_PROPIA, 'propia', 'Falla Porotoyacu', capaPropia);
      correr(Ganchos.trasFallas);
    }
  } catch (err) {
    console.error(err);
  }
}

$('file-geojson').addEventListener('change', (ev) => {
  const archivo = ev.target.files[0];
  if (!archivo) return;
  const lector = new FileReader();
  lector.onload = () => {
    try {
      const datos = JSON.parse(lector.result);
      const capa = capaDeFallas(datos, ESTILO_PROPIA, 'archivo', archivo.name, capaPropia);
      if (!mapa.hasLayer(capaPropia)) capaPropia.addTo(mapa);
      $('lyr-propia').checked = true;
      mapa.fitBounds(capa.getBounds(), { maxZoom: 12 });
      correr(Ganchos.trasFallas);
    } catch (err) {
      alert('No pude leer ese archivo como GeoJSON: ' + err.message);
    }
  };
  lector.readAsText(archivo);
});

// ---------- Filtros y carga ----------
function zonaActual() {
  if ($('region').value === 'vista') {
    const b = mapa.getBounds();
    return { minlat: b.getSouth(), maxlat: b.getNorth(), minlon: b.getWest(), maxlon: b.getEast() };
  }
  return REGIONES[$('region').value];
}

function leerFiltros() {
  const periodo = $('period').value;
  let inicio, fin;
  if (periodo === 'custom') {
    inicio = new Date(($('date-from').value || '2000-01-01') + 'T00:00:00Z');
    fin = new Date(($('date-to').value || new Date().toISOString().slice(0, 10)) + 'T23:59:59Z');
  } else {
    fin = new Date();
    inicio = new Date(fin.getTime() - Number(periodo) * 86400000);
  }
  return {
    inicio, fin, zona: zonaActual(),
    magMin: Number($('mag-min').value),
    profMin: Number($('depth-min').value),
    profMax: Number($('depth-max').value)
  };
}

async function cargarSismos() {
  const f = leerFiltros();
  if (f.inicio >= f.fin) { estado('La fecha inicial debe ser anterior a la final.', true); return; }
  const tareas = [];
  if ($('src-usgs').checked) tareas.push(['USGS', cargarUSGS(f)]);
  if ($('src-emsc').checked) tareas.push(['EMSC', cargarEMSC(f)]);
  if (!tareas.length) {
    Estado.recientes = [];
    dibujarSismos();
    avisarCambio();
    estado('Elige al menos una fuente.', true);
    return;
  }
  $('reload').disabled = true;
  estado('Cargando sismos…');
  const resultados = await Promise.allSettled(tareas.map((t) => t[1]));
  $('reload').disabled = false;
  let eventos = [];
  const fallos = [];
  const conteo = [];
  resultados.forEach((r, i) => {
    const nombre = tareas[i][0];
    if (r.status === 'fulfilled') {
      eventos = eventos.concat(r.value);
      conteo.push(`${nombre}: ${r.value.length}`);
    } else {
      console.error(nombre, r.reason);
      fallos.push(nombre);
    }
  });

  let msg;
  if (fallos.length === tareas.length && Ganchos.respaldo) {
    const guardado = Ganchos.respaldo.recuperar();
    if (guardado) {
      Estado.recientes = guardado.eventos;
      Estado.filtros = f;
      dibujarSismos();
      avisarCambio();
      estado(`Sin conexión: muestro ${plural(guardado.eventos.length, 'sismo guardado', 'sismos guardados')} (${fechaLocal(guardado.guardado)})`, true);
      return;
    }
  }

  // Filtro de profundidad y magnitud también en el navegador (por si una fuente lo ignora)
  eventos = eventos.filter((e) => Number.isFinite(e.lat) && Number.isFinite(e.lon) &&
    (!Number.isFinite(e.prof) || (e.prof >= f.profMin && e.prof <= f.profMax)) &&
    (!Number.isFinite(e.mag) || e.mag >= f.magMin));
  const antesDeUnir = eventos.length;
  if ($('dedupe').checked && tareas.length > 1) eventos = unirRepetidos(eventos);
  const unidos = antesDeUnir - eventos.length;

  if (fallos.length < tareas.length) {
    Estado.recientes = eventos;
    Estado.filtros = f;
    if (Ganchos.respaldo) Ganchos.respaldo.guardar(eventos);
  }
  dibujarSismos();
  avisarCambio();
  actualizarURL();
  msg = `${plural(eventos.length, 'sismo reciente', 'sismos recientes')} (${conteo.join(', ') || 'ninguna fuente respondió'}${unidos ? `; ${plural(unidos, 'repetido unido', 'repetidos unidos')}` : ''}).`;
  if (fallos.length) msg += ` No se pudo leer: ${fallos.join(', ')}.`;
  estado(msg, fallos.length === tareas.length);
}

// ---------- Enlace con filtros ----------
let urlPendiente = null;
function actualizarURL() {
  clearTimeout(urlPendiente);
  urlPendiente = setTimeout(escribirURL, 150);
}

function escribirURL() {
  const p = new URLSearchParams();
  const c = mapa.getCenter();
  p.set('v', `${c.lat.toFixed(4)},${c.lng.toFixed(4)},${mapa.getZoom()}`);
  p.set('b', baseActual);
  p.set('p', $('period').value);
  if ($('period').value === 'custom') p.set('d', `${$('date-from').value},${$('date-to').value}`);
  p.set('m', $('mag-min').value);
  p.set('z', `${$('depth-min').value},${$('depth-max').value}`);
  p.set('r', $('region').value);
  p.set('f', ($('src-usgs').checked ? 'u' : '') + ($('src-emsc').checked ? 'e' : ''));
  if (!$('dedupe').checked) p.set('u', '0');
  if (!$('lyr-gem').checked) p.set('g', '0');
  for (const g of Ganchos.estadoURL) {
    try { g.escribir(p); } catch (err) { console.error(err); }
  }
  history.replaceState(null, '', '#' + p.toString().replace(/%2C/g, ','));
}

function leerURLNucleo() {
  const per = PARAMS.get('p');
  if (per && [...$('period').options].some((o) => o.value === per)) $('period').value = per;
  const d = (PARAMS.get('d') || '').split(',');
  if (d.length === 2 && /^\d{4}-\d{2}-\d{2}$/.test(d[0]) && /^\d{4}-\d{2}-\d{2}$/.test(d[1])) {
    $('date-from').value = d[0];
    $('date-to').value = d[1];
  }
  const m = Number(PARAMS.get('m'));
  if (PARAMS.has('m') && Number.isFinite(m)) $('mag-min').value = Math.min(7, Math.max(0, m));
  const z = (PARAMS.get('z') || '').split(',').map(Number);
  if (z.length === 2 && z.every(Number.isFinite)) { $('depth-min').value = z[0]; $('depth-max').value = z[1]; }
  const r = PARAMS.get('r');
  if (r && [...$('region').options].some((o) => o.value === r)) $('region').value = r;
  if (PARAMS.has('f')) {
    $('src-usgs').checked = PARAMS.get('f').includes('u');
    $('src-emsc').checked = PARAMS.get('f').includes('e');
  }
  if (PARAMS.get('u') === '0') $('dedupe').checked = false;
  if (PARAMS.get('g') === '0') { $('lyr-gem').checked = false; mapa.removeLayer(capaGEM); }
}

async function copiarEnlace() {
  escribirURL();
  try {
    await navigator.clipboard.writeText(location.href);
    estado('Enlace copiado. Quien lo abra verá estos mismos filtros y esta vista.');
  } catch (err) {
    window.prompt('Copia este enlace:', location.href);
  }
}

// ---------- Exportar ----------
function eventosExportar() {
  const lista = [...visibles(Estado.recientes)];
  for (const fn of Ganchos.exportables) {
    try { lista.push(...fn()); } catch (err) { console.error(err); }
  }
  return lista.sort((a, b) => a.tiempo - b.tiempo);
}

function celdaCSV(v) {
  if (v === undefined || v === null || (typeof v === 'number' && !Number.isFinite(v))) return '';
  const s = String(v);
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

function exportarCSV() {
  const ev = eventosExportar();
  if (!ev.length) { estado('No hay sismos para exportar.', true); return; }
  const cab = ['fuente', 'id', 'fecha_utc', 'lat', 'lon', 'prof_km', 'mag', 'tipo_mag', 'lugar', 'url'];
  const filas = ev.map((e) => [
    e.fuente, e.id, new Date(e.tiempo).toISOString(), e.lat, e.lon, e.prof, e.mag, e.tipoMag, e.lugar, e.url
  ].map(celdaCSV).join(','));
  // BOM para que las tildes se vean bien al abrirlo en Excel
  descargar(`sismos_${new Date().toISOString().slice(0, 10)}.csv`, '\uFEFF' + [cab.join(','), ...filas].join('\r\n'), 'text/csv;charset=utf-8');
  estado(`Exportados ${plural(ev.length, 'sismo', 'sismos')} en CSV.`);
}

function exportarGeoJSON() {
  const ev = eventosExportar();
  if (!ev.length) { estado('No hay sismos para exportar.', true); return; }
  const fc = {
    type: 'FeatureCollection',
    features: ev.map((e) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [e.lon, e.lat] },
      properties: {
        fuente: e.fuente, id: e.id, fecha_utc: new Date(e.tiempo).toISOString(),
        prof_km: Number.isFinite(e.prof) ? e.prof : null, mag: Number.isFinite(e.mag) ? e.mag : null,
        tipo_mag: e.tipoMag || null, lugar: e.lugar || null, url: e.url || null
      }
    }))
  };
  descargar(`sismos_${new Date().toISOString().slice(0, 10)}.geojson`, JSON.stringify(fc), 'application/geo+json');
  estado(`Exportados ${plural(ev.length, 'sismo', 'sismos')} en GeoJSON.`);
}

// ---------- Hoja de análisis (gráficos y demás pestañas) ----------
const Hoja = { tab: 'graficos', puntos: { magt: [], acum: [], fm: [], perfil: [] } };
const enMovil = () => window.matchMedia('(max-width: 640px)').matches;

function abrirHoja(tab) {
  $('hoja').hidden = false;
  document.body.classList.add('con-hoja');
  if (enMovil()) { $('panel').hidden = true; $('toggle-panel').setAttribute('aria-expanded', 'false'); }
  mostrarTab(tab || Hoja.tab);
}

function cerrarHoja() {
  $('hoja').hidden = true;
  document.body.classList.remove('con-hoja');
}

function mostrarTab(tab) {
  Hoja.tab = tab;
  for (const b of document.querySelectorAll('#hoja .tab')) b.classList.toggle('activa', b.dataset.tab === tab);
  for (const c of document.querySelectorAll('#hoja .tab-cuerpo')) c.hidden = c.id !== 'tab-' + tab;
  redibujarHoja();
}

function redibujarHoja() {
  if ($('hoja').hidden) return;
  const fn = Ganchos.pestañas[Hoja.tab];
  if (fn) fn();
}

Ganchos.conjuntos.recientes = () => visibles(Estado.recientes);

function resumenTiposMag(eventos) {
  const c = new Map();
  for (const e of eventos) {
    const t = (e.tipoMag || '?').toLowerCase();
    c.set(t, (c.get(t) || 0) + 1);
  }
  return [...c.entries()].sort((a, b) => b[1] - a[1]).map(([t, n]) => `${t} ${n}`).join(', ');
}

function dibujarGraficos() {
  const fn = Ganchos.conjuntos[$('graf-conjunto').value] || Ganchos.conjuntos.recientes;
  const eventos = fn();
  Hoja.puntos.magt = graficoMagTiempo($('g-magt'), eventos);
  Hoja.puntos.acum = graficoAcumulado($('g-acum'), eventos);
  const fm = graficoFM($('g-fm'), eventos);
  Hoja.puntos.fm = fm.puntos;
  const est = fm.est;
  if (!est) { $('texto-b').textContent = ''; return; }
  let texto = `Mc ≈ ${est.mc.toFixed(1)} (máxima curvatura + 0.2). `;
  if (est.b) {
    texto += `b = ${est.b.toFixed(2)} ± ${est.errB.toFixed(2)} con ${plural(est.nSobre, 'sismo', 'sismos')} ≥ Mc (máxima verosimilitud de Aki-Utsu; error de Shi y Bolt). `;
    if (est.nSobre < 50) texto += 'Son pocos sismos: el valor es muy incierto. ';
  } else {
    texto += 'No hay sismos suficientes sobre Mc para estimar b. ';
  }
  texto += `Tipos de magnitud: ${resumenTiposMag(eventos)}. Mezclar tipos (mb, ML, Mw) y redes distintas sesga Mc y b; tómalo como una referencia, no como un resultado.`;
  $('texto-b').textContent = texto;
}
Ganchos.pestañas.graficos = dibujarGraficos;

activarDetalle($('g-magt'), () => Hoja.puntos.magt, abrirEvento);
activarDetalle($('g-acum'), () => Hoja.puntos.acum, abrirEvento);
activarDetalle($('g-fm'), () => Hoja.puntos.fm, abrirEvento);

Ganchos.trasCambio.push(redibujarHoja);

let redimension = null;
window.addEventListener('resize', () => {
  clearTimeout(redimension);
  redimension = setTimeout(redibujarHoja, 200);
});

// ---------- Eventos de la interfaz ----------
$('mag-min').addEventListener('input', (ev) => { $('mag-val').textContent = Number(ev.target.value).toFixed(1); });
$('period').addEventListener('change', (ev) => { $('custom-dates').hidden = ev.target.value !== 'custom'; });
$('reload').addEventListener('click', cargarSismos);
$('region').addEventListener('change', (ev) => {
  const z = REGIONES[ev.target.value];
  if (z) mapa.fitBounds([[z.minlat, z.minlon], [z.maxlat, z.maxlon]]);
});
enlazarCasilla('lyr-gem', capaGEM);
enlazarCasilla('lyr-propia', capaPropia);
$('toggle-panel').addEventListener('click', () => {
  const panel = $('panel');
  panel.hidden = !panel.hidden;
  $('toggle-panel').setAttribute('aria-expanded', String(!panel.hidden));
  if (!panel.hidden && enMovil()) cerrarHoja();
});
$('btn-graficos').addEventListener('click', () => abrirHoja('graficos'));
$('graf-conjunto').addEventListener('change', dibujarGraficos);
$('hoja-cerrar').addEventListener('click', cerrarHoja);
for (const b of document.querySelectorAll('#hoja .tab')) b.addEventListener('click', () => mostrarTab(b.dataset.tab));
$('btn-csv').addEventListener('click', exportarCSV);
$('btn-geojson').addEventListener('click', exportarGeoJSON);
$('btn-enlace').addEventListener('click', copiarEnlace);
mapa.on('moveend', actualizarURL);

// ---------- Inicio ----------
const hoy = new Date().toISOString().slice(0, 10);
$('date-to').value = hoy;
$('date-from').value = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
leerURLNucleo();
$('mag-val').textContent = Number($('mag-min').value).toFixed(1);
$('custom-dates').hidden = $('period').value !== 'custom';

// En el celular el panel empieza cerrado para ver el mapa
if (enMovil()) {
  $('panel').hidden = true;
  $('toggle-panel').setAttribute('aria-expanded', 'false');
}


// Los demás módulos se registran antes de que termine de cargar la página
document.addEventListener('DOMContentLoaded', () => {
  cargarFallasGEM();
  cargarTrazaPropia();
  cargarSismos();
});
