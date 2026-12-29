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
  parcial: false, copia: null, gpsPrivado: false,
  filtros: null
};

// Puntos de extensión para los módulos
const Ganchos = {
  alBorrar: [],           // cancela tareas y retira datos de la sesión actual
  trasCambio: [],         // fn() cuando cambian los datos o la línea de tiempo
  trasFallas: [],         // fn() cuando termina de cargarse una capa de fallas
  popupSismo: [],         // fn(e) -> html extra en el popup de un sismo
  popupFalla: [],         // fn(entradaIndice) -> html extra en el popup de una falla
  estadoURL: [],          // { escribir(params) } para el enlace
  conjuntos: {},          // nombre -> fn() -> eventos, para los gráficos
  avisosFM: {},           // nombre -> fn() que explica por qué se omite el ajuste
  contexto: [],            // fn(contexto) añade el alcance de una capa visible
  exportables: [],        // fn() -> eventos extra para exportar
  pestañas: {},           // nombre -> fn() que dibuja esa pestaña de la hoja
  respaldo: null          // { guardar(eventos, filtros, conteo), recuperar() }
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
// Si no hay enlace, se usan los filtros guardados en este navegador.
const CLAVE_VISTA = 'mapa-sismos:vista:v1';
// Un enlace y el ejemplo se conservan en su entrada del historial. La visita
// ordinaria sigue recuperando la última consulta propia del navegador.
const compartida = location.hash.includes('=');
const vistaTemporal = compartida ? location.hash.slice(1) : history.state?.vistaSismos;
const DE_ENLACE = !!vistaTemporal;
const PARAMS = new URLSearchParams(vistaTemporal || (() => {
  try { return localStorage.getItem(CLAVE_VISTA) || ''; } catch { return ''; }
})());
if (compartida) history.replaceState({ vistaSismos: vistaTemporal }, '', location.pathname + location.search + '#inicio');
else if (!DE_ENLACE) marcarPropia();
// Cada entrada del historial dice si es la consulta propia (texto vacío) o una vista temporal.
function marcarPropia() { history.replaceState({ vistaSismos: '' }, ''); }
// Con la página ya abierta, tocar un enlace solo cambia el ancla. Hay que volver a cargar para leerlo.
window.addEventListener('hashchange', () => { if (location.hash.includes('=')) location.reload(); });
window.addEventListener('popstate', () => {
  if (location.hash.includes('=')) return;
  const vista = history.state?.vistaSismos;
  // Un ancla escrita en la dirección crea una entrada sin marca: sigue siendo la misma vista.
  if (typeof vista !== 'string') history.replaceState({ vistaSismos: DE_ENLACE || Estado.ejemplo ? Estado.enlace : '' }, '');
  else if (DE_ENLACE ? !vista : vista && !Estado.ejemplo) location.reload();
});
Estado.ejemplo = PARAMS.get('ej') === '1' && PARAMS.get('p') === 'custom' &&
  PARAMS.get('d') === '2016-04-16,2016-05-31';

// ---------- Mapa base ----------
const vistaInicial = (PARAMS.get('v') || '').split(',').map(numero);
const mapa = L.map('map', { zoomControl: true, preferCanvas: true });
if (vistaInicial.length === 3 && vistaInicial.every(Number.isFinite)) {
  mapa.setView([vistaInicial[0], vistaInicial[1]], vistaInicial[2]);
} else {
  mapa.setView([-1.4, -78.4], 7);
}

// Con el mapa todavía cerrado no hay tamaño: el encuadre se aplica al abrirlo.
let encuadrePendiente = null, mapaAbierto = false;
const encuadrar = mapa.fitBounds.bind(mapa);
mapa.fitBounds = (limites, op) => {
  if (mapaAbierto) return encuadrar(limites, op);
  encuadrePendiente = [limites, op];
  return mapa;
};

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
let baseActual = Object.hasOwn(BASES, PARAMS.get('b')) ? PARAMS.get('b') : 'topo';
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
  if (ev.layer === capaSismos || (typeof capaReplicas !== 'undefined' && ev.layer === capaReplicas)) {
    avisarCambio();
    actualizarURL();
  }
  if (!id) return;
  const casilla = $(id);
  const activa = ev.type === 'overlayadd';
  if (casilla.checked !== activa) {
    casilla.checked = activa;
    casilla.dispatchEvent(new Event('change'));
  }
});

// ---------- Estado del panel ----------
function informar(id, texto, error = false) {
  const nodo = $(id);
  nodo.textContent = texto;
  nodo.hidden = !texto;
  nodo.classList.toggle('error', error);
}

function estado(texto, error = false) {
  if (texto && Marco.vista() !== 'detalle') Marco.aviso(texto);
  informar('aviso', texto, error);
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
  if (e.ambiguo) html += '<p>Asociación ambigua entre fuentes. Se mantiene separado.</p>';
  if (/^https:\/\//i.test(e.url)) html += `<a href="${escaparHTML(e.url)}" target="_blank" rel="noopener">Ver en ${escaparHTML(e.fuente.split(' ')[0])}</a>`;
  for (const o of e.otras || []) {
    if (!/^https:\/\//i.test(o.url)) continue;
    html += ` · <a href="${escaparHTML(o.url)}" target="_blank" rel="noopener">${escaparHTML(o.fuente)} (M ${fmt(o.mag)}, ${fmt(o.prof, 0)} km)</a>`;
  }
  return html;
}

function abrirEvento(e) {
  if (!$('map').clientWidth) abrirPanel('mapa-sismos');
  const ventana = L.popup().setLatLng([e.lat, e.lon]).setContent(popupSismo(e)).openOn(mapa);
  ventana.getElement()?.querySelector('.leaflet-popup-close-button')?.focus();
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
// Un mismo nombre puede corresponder a varios objetos de la colección.
function identificarTraza(falla, nombre = falla.nombre) {
  const id = falla.props?.catalog_id;
  const iguales = Estado.indice.fallas.filter(f => f.nombre === falla.nombre && f.props?.catalog_id === id);
  const partes = id ? [id] : [];
  if (iguales.length > 1) partes.push('traza ' + (iguales.indexOf(falla) + 1));
  return partes.length ? nombre + ' (' + partes.join(', ') + ')' : nombre;
}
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

// Una capa oculta o una consulta fallida no equivalen a una consulta vacía.
function estadoProximidad() {
  if (!mapa.hasLayer(capaSismos)) return { disponible: false, aviso: 'La capa de sismos recientes está oculta.' };
  if (!Estado.filtros) return { disponible: false, aviso: $('reload').disabled
    ? 'Consultando sismos recientes…' : 'Total de sismos recientes desconocido. Revisa la consulta.' };
  const notas = [];
  if (Estado.ejemplo) notas.push('Consulta de ejemplo.');
  if (Estado.copia) notas.push('Copia local del ' + fechaLocal(Estado.copia) + '.');
  if (Estado.parcial) notas.push('Catálogo reciente parcial.');
  if (Number.isFinite(Estado.hasta)) notas.push('Corte temporal hasta ' + fechaLocal(Estado.hasta) + '.');
  return { disponible: true, aviso: notas.join(' ') };
}

// Leaflet evalúa la función al abrir. Renovar también el contenido ya visible.
let proximidadAbierta = null;
function vincularProximidad(capa, contenido) {
  return capa.bindPopup(contenido)
    .on('popupopen', ({ popup }) => { proximidadAbierta = { popup, contenido }; })
    .on('popupclose', ({ popup }) => {
      if (proximidadAbierta?.popup === popup) proximidadAbierta = null;
    });
}
function refrescarProximidad() {
  if (proximidadAbierta) proximidadAbierta.popup.setContent(proximidadAbierta.contenido);
}
Ganchos.trasCambio.push(refrescarProximidad);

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
      vincularProximidad(capa, () => popupFalla(entrada, f.properties || {}, titulo));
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
    avisoCampo('Fallas GEM no disponibles');
    console.error(err);
  }
}

const ESTILO_PROPIA = { color: '#e6007e', weight: 3.5, opacity: 0.95 };

async function cargarTrazaPropia() {
  try {
    const resp = await fetch('data/falla_porotoyacu.geojson');
    if (!resp.ok) throw new Error('Traza no disponible');
    const datos = await resp.json();
    if (datos.features && datos.features.length) {
      capaDeFallas(datos, ESTILO_PROPIA, 'propia', 'Falla Porotoyacu', capaPropia);
      correr(Ganchos.trasFallas);
    }
  } catch (err) {
    avisoCampo('Traza propia no disponible');
    console.error(err);
  }
}

const trazasImportadas = new Set();
$('file-geojson').addEventListener('change', (ev) => {
  const archivo = ev.target.files[0];
  if (!archivo) return;
  const lector = new FileReader();
  lector.onload = () => {
    if (ev.target.files[0] !== archivo) return;
    try {
      const datos = JSON.parse(lector.result);
      const capa = capaDeFallas(datos, ESTILO_PROPIA, 'archivo', archivo.name, capaPropia);
      trazasImportadas.add(capa);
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
let solicitudRecientes = null;
window.addEventListener('storage', ev => {
  // Una consulta iniciada antes de borrar en otra pestaña puede terminar
  // aquí, pero no debe volver a escribir la copia que acaba de eliminarse.
  if (ev.newValue !== null || (ev.key !== CLAVE_VISTA && ev.key !== CLAVE_RESPALDO)) return;
  if (solicitudRecientes) solicitudRecientes.sinGuardar = true;
  clearTimeout(urlPendiente);
});
function zonaActual() {
  if ($('region').value === 'vista') {
    // Sin abrir el mapa se toma lo que se vería en una pantalla de 800 por 560.
    const c = mapa.project(mapa.getCenter()), medio = L.point(400, 280);
    const b = mapaAbierto ? mapa.getBounds() : L.latLngBounds(mapa.unproject(c.subtract(medio)), mapa.unproject(c.add(medio)));
    return { minlat: b.getSouth(), maxlat: b.getNorth(), minlon: b.getWest(), maxlon: b.getEast() };
  }
  return REGIONES[$('region').value];
}

function leerFiltros() {
  const periodo = $('period').value;
  const tz = periodo === 'custom' ? $('tz').value : null;
  let inicio, fin;
  if (periodo === 'custom') {
    const sufijo = tz === 'utc' ? 'Z' : '-05:00';
    inicio = new Date($('date-from').value + 'T00:00:00' + sufijo);
    fin = new Date($('date-to').value + 'T23:59:59.999' + sufijo);
  } else {
    fin = new Date();
    inicio = new Date(fin.getTime() - Number(periodo) * 86400000);
  }
  // En una ventana móvil se compara la duración y se conserva el intervalo
  // absoluto original para que la copia nunca aparezca como una consulta nueva.
  const zona = zonaActual();
  const magMin = Number($('mag-min').value);
  const profMin = Number($('depth-min').value), profMax = Number($('depth-max').value);
  const fuentes = ['usgs', 'emsc'].filter((id) => $('src-' + id).checked);
  const criterios = {
    periodo, tz, fechas: tz ? [$('date-from').value, $('date-to').value] : null,
    region: $('region').value, zona, magMin, profMin, profMax, fuentes, unir: $('dedupe').checked
  };
  return { inicio, fin, zona, magMin, profMin, profMax, criterios };
}

function coincidenFiltros(a, b) {
  return JSON.stringify(a.criterios) === JSON.stringify(b.criterios);
}

function presentarRecientes(eventos, filtros, mensaje, error = false) {
  Estado.recientes = eventos;
  if (!filtros) { Estado.parcial = false; Estado.copia = null; }
  Estado.filtros = filtros;
  dibujarSismos();
  avisarCambio();
  informar('status', mensaje, error);
  Marco.refrescar();
}

function invalidarRecientes() {
  if (Estado.ejemplo) {
    Estado.ejemplo = false;
    Estado.elegido = null;
    invalidarReplicas(true);
  }
  if (Estado.filtros && !coincidenFiltros(Estado.filtros, leerFiltros())) {
    presentarRecientes([], null, 'Filtros modificados. Pulsa Actualizar para consultar los sismos recientes.');
  }
}

async function cargarSismos() {
  if ($('reload').disabled) return;
  const f = leerFiltros();
  informar('aviso', '');
  if (!$('depth-min').value || !$('depth-max').value || f.profMin < -5 || f.profMax > 700 ||
      f.profMax < 0 || f.profMin > f.profMax) {
    presentarRecientes([], null, 'Revisa el rango de profundidad (−5 a 700 km) y el orden de sus límites.', true);
    return;
  }
  if (!(f.inicio < f.fin)) {
    presentarRecientes([], null, 'La fecha inicial debe ser anterior a la final.', true);
    return;
  }
  f.consultado = Date.now();
  const tareas = f.criterios.fuentes.map((id) => [id.toUpperCase(), id === 'usgs' ? cargarUSGS(f) : cargarEMSC(f)]);
  if (!tareas.length) {
    presentarRecientes([], null, 'Elige al menos una fuente.', true);
    return;
  }
  const solicitud = { copiaInicial: DE_ENLACE || Estado.ejemplo ? null : Ganchos.respaldo?.recuperar()?.guardado };
  solicitudRecientes = solicitud;
  $('reload').disabled = true;
  presentarRecientes([], null, 'Cargando sismos…');
  const resultados = await Promise.allSettled(tareas.map((t) => t[1]));
  const finalizar = () => finalizarRecientes(solicitud, f, tareas, resultados);
  if (DE_ENLACE || Estado.ejemplo) return finalizar();

  // Solo se coordina el cierre de la consulta, nunca la espera de la red.
  let iniciada = false;
  try {
    if (navigator.locks?.request) {
      return await navigator.locks.request('mapa-sismos:guardar-recientes', () => {
        iniciada = true;
        finalizar();
      });
    }
  } catch (error) {
    // Un permiso denegado no impide consultar. No repetir una escritura ya iniciada.
    if (iniciada) throw error;
  }
  finalizar();
}

function finalizarRecientes(solicitud, f, tareas, resultados) {
  if (solicitudRecientes !== solicitud) return;
  solicitudRecientes = null;
  $('reload').disabled = false;
  if (!coincidenFiltros(f, leerFiltros())) {
    presentarRecientes([], null, 'Los filtros cambiaron durante la carga. Pulsa Actualizar.');
    return;
  }
  const copia = Ganchos.respaldo?.recuperar();
  // Comparar el inicio de las consultas, no el instante en que respondió cada red.
  // Una copia que ya estaba al abrir la consulta no la bloquea si se atrasó el reloj.
  const posterior = !DE_ENLACE && !Estado.ejemplo && copia &&
    copia.guardado !== solicitud.copiaInicial && copia.filtros.consultado > f.consultado;
  clearTimeout(urlPendiente);
  if (!solicitud.sinGuardar && !posterior) escribirURL();
  let eventos = [];
  const fallos = [], conteo = [], topes = [];
  resultados.forEach((r, i) => {
    const nombre = tareas[i][0];
    if (r.status === 'fulfilled') {
      eventos = eventos.concat(r.value);
      conteo.push(nombre + ': ' + r.value.length);
      if (r.value.length >= TOPE_CATALOGO) topes.push(nombre);
    } else {
      fallos.push(nombre + (r.reason?.name === 'AbortError' ? ' (tiempo agotado)' : ''));
    }
  });

  if (fallos.length === tareas.length) {
    const fallo = 'Sin respuesta de ' + fallos.join(', ') + '. ';
    if (!copia || !coincidenFiltros(copia.filtros, f)) {
      const motivo = copia ? 'La copia local tiene otros filtros.' : 'Sin copia compatible.';
      presentarRecientes([], null, fallo + motivo + ' Se desconoce el total.', true);
      return;
    }
    const { inicio, fin } = copia.filtros;
    const periodo = fechaLocal(+inicio) + ' a ' + fechaLocal(+fin);
    Estado.copia = copia.guardado;
    presentarRecientes(copia.eventos, copia.filtros, fallo + 'Copia local del ' + fechaLocal(copia.guardado) +
      ' · Intervalo original de ' + periodo + ' (Ecuador continental). ' +
      plural(copia.eventos.length, 'sismo', 'sismos') + ' (' + copia.conteo.join(', ') + ').', true);
    return;
  }

  const recibidos = eventos.length;
  // El mismo ID de la misma red también se cuenta una sola vez en la exportación.
  const vistos = new Set();
  eventos = eventos.filter(e => {
    if (!cumpleConsulta(e, f)) return false;
    if (!e.id) return true;
    const clave = e.fuente + ':' + e.id;
    if (vistos.has(clave)) return false;
    vistos.add(clave);
    return true;
  });
  const descartados = recibidos - eventos.length;
  const antesDeUnir = eventos.length;
  if (f.criterios.unir && tareas.length > 1) eventos = unirRepetidos(eventos);
  const unidos = antesDeUnir - eventos.length;

  if (unidos) conteo.push(plural(unidos, 'repetido unido', 'repetidos unidos'));
  const ambiguos = eventos.filter(e => e.ambiguo).length;
  if (ambiguos) conteo.push(ambiguos + ' con asociación ambigua, conservados por separado');
  if (descartados) conteo.push(plural(descartados, 'registro descartado', 'registros descartados') + ' por datos, filtros o ID repetido');
  const parcial = fallos.length > 0 || topes.length > 0 || descartados > 0;
  Estado.parcial = parcial;
  const cantidad = plural(eventos.length, 'sismo reciente', 'sismos recientes');
  let msg = (parcial ? 'Resultado parcial. ' : '') + cantidad + ' (' + conteo.join(', ') + ').';
  if (fallos.length) msg += ' Falló ' + fallos.join(', ') + '.';
  if (topes.length) msg += ' Tope de 20 000 en ' + topes.join(', ') + '. Reduce la consulta.';
  const aviso = solicitud.sinGuardar ? 'No se guardó la consulta porque se borraron datos en otra pestaña.' :
    posterior ? 'Se conserva la copia de una consulta más reciente de otra pestaña.' :
    parcial || DE_ENLACE || Estado.ejemplo ? '' : Ganchos.respaldo?.guardar(eventos, f, conteo);
  presentarRecientes(eventos, f, aviso ? msg + ' ' + aviso : msg, parcial || !!aviso);
}

// ---------- Enlace con filtros ----------
let urlPendiente = null;
function actualizarURL() {
  clearTimeout(urlPendiente);
  urlPendiente = setTimeout(escribirURL, 150);
}

function centroURL() {
  const c = mapa.getCenter();
  return [c.lat.toFixed(4), c.lng.toFixed(4), mapa.getZoom()].join(',');
}

function escribirURL() {
  const p = new URLSearchParams();
  if (!Estado.gpsPrivado) p.set('v', centroURL());
  else $('vista-centro').textContent = '(' + centroURL().split(',').slice(0, 2).join(', ') + ')';
  p.set('b', baseActual);
  if (Estado.ejemplo) p.set('ej', '1');
  p.set('p', $('period').value);
  if (!mapa.hasLayer(capaSismos)) p.set('rec', '0');
  if ($('period').value === 'custom') p.set('tz', $('tz').value);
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
  Estado.enlace = p.toString().replace(/%2C/g, ',');
  if (DE_ENLACE || Estado.ejemplo) {
    history.replaceState({ vistaSismos: Estado.enlace }, '');
    return;
  }
  if (history.state?.vistaSismos) marcarPropia();
  try { localStorage.setItem(CLAVE_VISTA, Estado.enlace); } catch { /* sin almacenamiento */ }
}

function leerURLNucleo() {
  const per = PARAMS.get('p');
  if (per && [...$('period').options].some((o) => o.value === per)) $('period').value = per;
  if (PARAMS.get('rec') === '0') mapa.removeLayer(capaSismos);
  if (per === 'custom') $('tz').value = PARAMS.get('tz') === 'ec' ? 'ec' : 'utc';
  const d = (PARAMS.get('d') || '').split(',');
  if (d.length === 2 && /^\d{4}-\d{2}-\d{2}$/.test(d[0]) && /^\d{4}-\d{2}-\d{2}$/.test(d[1])) {
    $('date-from').value = d[0];
    $('date-to').value = d[1];
  }
  const m = numero(PARAMS.get('m'));
  if (PARAMS.has('m') && Number.isFinite(m)) $('mag-min').value = Math.min(7, Math.max(0, m));
  const z = (PARAMS.get('z') || '').split(',').map(numero);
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
  const enlace = new URL(location.href);
  enlace.hash = Estado.enlace;
  const incluir = Estado.gpsPrivado && $('compartir-centro').checked;
  $('compartir-centro').checked = false;
  if (incluir) enlace.hash += '&v=' + centroURL();
  const privado = Estado.gpsPrivado && !incluir;
  const mensaje = privado ? 'Enlace sin centro GPS. La zona «vista» dependerá de la pantalla de destino.' :
    'Enlace con el centro del mapa y los filtros.';
  try {
    await navigator.clipboard.writeText(enlace.href);
    estado(mensaje + ' Copiado.');
  } catch {
    window.prompt(mensaje, enlace.href);
  }
}

// ---------- Exportar ----------
// Los IDs de ISC-GEM servido por ComCat y de las réplicas proceden de USGS.
// EMSC conserva su propio espacio de IDs. Sin ID no se infiere identidad.
function combinarCapas(...listas) {
  const vistos = new Map(), salida = [];
  for (const lista of listas) for (const e of lista) {
    const clave = (e.fuente === 'EMSC' ? 'emsc:' : 'usgs:') + e.id;
    if (e.id && vistos.has(clave)) {
      const i = vistos.get(clave);
      const anterior = salida[i];
      salida[i] = { ...anterior, coincidencias: [...(anterior.coincidencias || []), e.fuente] };
    } else {
      if (e.id) vistos.set(clave, salida.length);
      salida.push(e);
    }
  }
  return salida.sort(ordenarEventos);
}

function eventosExportar() {
  return combinarCapas(Ganchos.conjuntos.recientes(), ...Ganchos.exportables.map(fn => fn()));
}

function contextoExportacion() {
  const f = Estado.filtros;
  const contexto = {
    hasta: Number.isFinite(Estado.hasta) ? new Date(Estado.hasta).toISOString() : null,
    recientes: mapa.hasLayer(capaSismos) && f ? {
      inicio: f.inicio, fin: f.fin, ...f.criterios, parcial: Estado.parcial, ejemplo: !!Estado.ejemplo,
      copia: Estado.copia ? new Date(Estado.copia).toISOString() : null
    } : null
  };
  for (const fn of Ganchos.contexto) fn(contexto);
  return contexto;
}

function asociaciones(e) {
  return (e.otras || []).map(({ fuente, id, url, distanciaKm, diferenciaMs }) =>
    ({ fuente, id, url, distanciaKm, diferenciaMs }));
}

function celdaCSV(v) {
  if (v === undefined || v === null || (typeof v === 'number' && !Number.isFinite(v))) return '';
  // Impedir que una hoja de cálculo interprete texto del catálogo como fórmula.
  const s = typeof v === 'string' && /^(?:\s*[=+@-]|[\t\r\n])/.test(v) ? "'" + v : String(v);
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

function exportarCSV() {
  const ev = eventosExportar();
  if (!ev.length) { estado('No hay sismos para exportar.', true); return; }
  const cab = ['fuente', 'id', 'fecha_utc', 'lat', 'lon', 'prof_km', 'mag', 'tipo_mag', 'lugar', 'url',
    'asociaciones', 'ambiguo', 'candidatos', 'coincidencias', 'consulta'];
  const consulta = JSON.stringify(contextoExportacion());
  const filas = ev.map((e) => [
    e.fuente, e.id, new Date(e.tiempo).toISOString(), e.lat, e.lon, e.prof, e.mag, e.tipoMag, e.lugar, e.url,
    JSON.stringify(asociaciones(e)), !!e.ambiguo, e.candidatos || 0, JSON.stringify(e.coincidencias || []), consulta
  ].map(celdaCSV).join(','));
  // BOM para que las tildes se vean bien al abrirlo en Excel
  descargar(`sismos_${new Date().toISOString().slice(0, 10)}.csv`, '\uFEFF' + [cab.join(','), ...filas].join('\r\n'), 'text/csv;charset=utf-8');
  estado(`Exportados ${plural(ev.length, 'sismo', 'sismos')} en CSV.`);
}

function exportarGeoJSON() {
  const ev = eventosExportar();
  if (!ev.length) { estado('No hay sismos para exportar.', true); return; }
  const consulta = contextoExportacion();
  const fc = {
    type: 'FeatureCollection',
    features: ev.map((e) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [e.lon, e.lat] },
      properties: {
        asociaciones: asociaciones(e), ambiguo: !!e.ambiguo, candidatos: e.candidatos || 0,
        coincidencias: e.coincidencias || [], consulta,
        fuente: e.fuente, id: e.id, fecha_utc: new Date(e.tiempo).toISOString(),
        prof_km: Number.isFinite(e.prof) ? e.prof : null, mag: Number.isFinite(e.mag) ? e.mag : null,
        tipo_mag: e.tipoMag || null, lugar: e.lugar || null, url: e.url || null
      }
    }))
  };
  descargar(`sismos_${new Date().toISOString().slice(0, 10)}.geojson`, JSON.stringify(fc), 'application/geo+json');
  estado(`Exportados ${plural(ev.length, 'sismo', 'sismos')} en GeoJSON.`);
}

// ---------- Secciones completas ----------
// El mapa es uno solo y pasa de una sección a otra. El fondo externo se pide al abrirlo por primera vez.
const PANELES = { recientes: 'mapa-sismos', fallas: 'fallas', perfil: 'perfil', graficos: 'graficos', replicas: 'replicas' };
const panelAbierto = () => (document.body.dataset.vista === 'detalle' ? document.querySelector('.panel.activo')?.id : null);
function abrirPanel(id, sinPaso) {
  for (const b of document.querySelectorAll('.pestanas button')) {
    const activo = b.dataset.panel === id;
    b.classList.toggle('activa', activo);
    b.setAttribute('aria-selected', String(activo));
    b.tabIndex = activo ? 0 : -1;
  }
  for (const c of document.querySelectorAll('.panel')) c.classList.toggle('activo', c.id === id);
  Marco.detalle(id, sinPaso);
  const hueco = $('hueco-' + id);
  if (hueco) {
    hueco.appendChild($('bloque-mapa'));
    const centro = mapa.getCenter(), nivel = mapa.getZoom();
    mapa.invalidateSize({ pan: false });
    mapa.setView(centro, nivel, { animate: false });
    if (!mapaAbierto) BASES[baseActual][1].addTo(mapa);
    mapaAbierto = true;
    if (encuadrePendiente) { encuadrar(...encuadrePendiente); encuadrePendiente = null; }
  }
  if (Ganchos.pestañas[id]) Hoja.tab = id;
  if (id === 'perfil') pedirRelieve();
  if (id === 'metodologia' && !$('metodo').innerHTML) $('metodo').innerHTML = METODO.HTML;
  redibujarHoja();
}
// La activación manual evita lanzar consultas al recorrer las pestañas.
const pestanasDetalle = [...document.querySelectorAll('.pestanas [role="tab"]')];
for (const [i, b] of pestanasDetalle.entries()) {
  b.addEventListener('click', () => abrirPanel(b.dataset.panel));
  b.addEventListener('keydown', (ev) => {
    if (ev.altKey || ev.ctrlKey || ev.metaKey || ev.shiftKey) return;
    const n = pestanasDetalle.length;
    const destino = { ArrowLeft: (i + n - 1) % n, ArrowRight: (i + 1) % n, Home: 0, End: n - 1 }[ev.key];
    if (!Number.isInteger(destino)) return;
    ev.preventDefault();
    const otra = pestanasDetalle[destino];
    otra.focus({ preventScroll: true });
    otra.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  });
}

// ---------- Análisis: gráficos, perfil, fallas y réplicas ----------
const Hoja = { tab: 'graficos', puntos: { magt: [], acum: [], fm: [], perfil: [] } };
const enMovil = () => window.matchMedia('(max-width: 640px)').matches;

function abrirHoja(tab) { abrirPanel(PANELES[tab || Hoja.tab]); }

function redibujarHoja() {
  const fn = Ganchos.pestañas[panelAbierto()];
  if (fn) fn();
  Marco.refrescar();
}

Ganchos.conjuntos.recientes = () => mapa.hasLayer(capaSismos) ? visibles(Estado.recientes) : [];
Ganchos.avisosFM.recientes = () => mapa.hasLayer(capaSismos) && Estado.parcial
  ? 'Catálogo reciente parcial. Se omite el ajuste de frecuencia y magnitud.' : '';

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
  const aviso = Ganchos.avisosFM[$('graf-conjunto').value]?.();
  if (aviso) {
    const { ctx, w, h } = prepararLienzo($('g-fm'));
    Hoja.puntos.fm = mensajeVacio(ctx, w, h, 'Sin ajuste disponible');
    $('texto-b').textContent = aviso;
    return;
  }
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
function mostrarFechas() {
  $('zona-fechas').hidden = $('custom-dates').hidden = $('period').value !== 'custom';
}
$('period').addEventListener('change', mostrarFechas);
$('reload').addEventListener('click', cargarSismos);
$('region').addEventListener('change', (ev) => {
  const z = REGIONES[ev.target.value];
  if (z) mapa.fitBounds([[z.minlat, z.minlon], [z.maxlat, z.maxlon]]);
});
enlazarCasilla('lyr-gem', capaGEM);
enlazarCasilla('lyr-propia', capaPropia);
$('graf-conjunto').addEventListener('change', dibujarGraficos);
$('btn-csv').addEventListener('click', exportarCSV);
$('btn-geojson').addEventListener('click', exportarGeoJSON);
$('btn-enlace').addEventListener('click', copiarEnlace);
for (const id of ['period', 'tz', 'region', 'date-from', 'date-to', 'mag-min', 'depth-min', 'depth-max',
  'src-usgs', 'src-emsc', 'dedupe']) {
  $(id).addEventListener('input', invalidarRecientes);
  $(id).addEventListener('change', invalidarRecientes);
}
mapa.on('moveend', () => {
  if ($('region').value === 'vista') invalidarRecientes();
  if (Estado.gpsPrivado) $('compartir-centro').checked = false;
  actualizarURL();
});

// ---------- Inicio ----------
const hoy = new Date(Date.now() - 5 * 3600000).toISOString().slice(0, 10);
$('date-to').value = hoy;
$('date-from').value = new Date(Date.now() - 5 * 3600000 - 29 * 86400000).toISOString().slice(0, 10);
leerURLNucleo();
$('mag-val').textContent = Number($('mag-min').value).toFixed(1);
mostrarFechas();

$('i-borrar').addEventListener('click', () => {
  $('period').value = '30'; $('mag-min').value = 2.5; $('mag-val').textContent = '2.5'; $('depth-min').value = 0; $('depth-max').value = 700;
  $('region').value = 'ecuador'; $('src-usgs').checked = $('src-emsc').checked = $('dedupe').checked = true;
  solicitudRecientes = null;
  $('reload').disabled = false;
  $('file-geojson').value = '';
  mapa.closePopup();
  encuadrePendiente = null;
  for (const capa of trazasImportadas) capaPropia.removeLayer(capa);
  trazasImportadas.clear();
  Estado.indice.fallas = Estado.indice.fallas.filter(f => f.origen !== 'archivo');
  Estado.hasta = Infinity;
  Estado.enlace = '';
  mostrarFechas(); borrarPerfil(); Estado.ejemplo = false; Estado.elegido = null;
  correr(Ganchos.alBorrar);
  Replicas.candidatos.clear();
  invalidarReplicas(true);
  clearTimeout(urlPendiente);
  marcarPropia();
  for (const k of [CLAVE_VISTA, CLAVE_RESPALDO]) try { localStorage.removeItem(k); } catch { /* sin almacenamiento */ }
  presentarRecientes([], null, 'Datos borrados. Pulsa Actualizar para consultar otra vez.');
  informar('aviso', '');
  Marco.borrar();
});

// Los demás módulos se registran antes de que termine de cargar la página
document.addEventListener('DOMContentLoaded', () => {
  for (const [nombre, capa] of Object.values(BASES)) {
    capa.on('tileerror', () => avisoCampo('Cobertura incompleta de ' + nombre));
  }
  cargarFallasGEM();
  cargarTrazaPropia();
  cargarSismos();
});
