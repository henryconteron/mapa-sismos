'use strict';

// ---------- Configuración ----------
const REGIONES = {
  ecuador:   { minlat: -6.0, maxlat: 2.5, minlon: -82.5, maxlon: -74.5 },
  subandina: { minlat: -2.0, maxlat: 0.5, minlon: -78.6, maxlon: -76.5 }
};

// Clases de profundidad (km) y su color
const CLASES_PROF = [
  { max: 15,       color: '#d7191c', etiqueta: '0–15 km (cortical somero)' },
  { max: 35,       color: '#fd8d3c', etiqueta: '15–35 km' },
  { max: 70,       color: '#fecc5c', etiqueta: '35–70 km' },
  { max: 150,      color: '#41ab5d', etiqueta: '70–150 km' },
  { max: 300,      color: '#2c7fb8', etiqueta: '150–300 km' },
  { max: Infinity, color: '#6a51a3', etiqueta: '> 300 km' }
];

const ZONA_HORARIA = 'America/Guayaquil';

// ---------- Utilidades ----------
const $ = (id) => document.getElementById(id);

function colorProfundidad(km) {
  for (const c of CLASES_PROF) if (km < c.max) return c.color;
  return CLASES_PROF[CLASES_PROF.length - 1].color;
}

function radioMagnitud(m) {
  const mag = Number.isFinite(m) ? m : 0;
  return Math.max(3, 2 + Math.pow(1.75, mag));
}

function escaparHTML(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

function fechaLocal(ms) {
  return new Intl.DateTimeFormat('es-EC', {
    timeZone: ZONA_HORARIA, dateStyle: 'medium', timeStyle: 'medium'
  }).format(new Date(ms));
}

function fechaUTC(ms) {
  return new Date(ms).toISOString().replace('T', ' ').replace(/\.\d+Z$/, ' UTC');
}

function distanciaKm(lat1, lon1, lat2, lon2) {
  const r = Math.PI / 180;
  const dLat = (lat2 - lat1) * r;
  const dLon = (lon2 - lon1) * r;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(a));
}

// ---------- Mapa base ----------
const mapa = L.map('map', { zoomControl: true, preferCanvas: true }).setView([-1.4, -78.4], 7);

const bases = {
  'OpenStreetMap': L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19, attribution: '&copy; colaboradores de OpenStreetMap'
  }),
  'Topográfico (OpenTopoMap)': L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', {
    maxZoom: 17, attribution: 'Mapa &copy; OpenTopoMap (CC-BY-SA), datos &copy; OpenStreetMap'
  }),
  'Satélite (Esri)': L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
    maxZoom: 19, attribution: 'Imágenes &copy; Esri, Maxar, Earthstar Geographics'
  })
};
bases['Topográfico (OpenTopoMap)'].addTo(mapa);
L.control.scale({ imperial: false }).addTo(mapa);

const capaSismos = L.layerGroup().addTo(mapa);
const capaGEM = L.layerGroup().addTo(mapa);
const capaPropia = L.layerGroup().addTo(mapa);

L.control.layers(bases, {
  'Sismos': capaSismos,
  'Fallas GEM': capaGEM,
  'Mi traza': capaPropia
}, { position: 'topright', collapsed: true }).addTo(mapa);

// ---------- Fuentes de sismos ----------
function parametrosComunes(filtros) {
  return {
    inicio: filtros.inicio.toISOString().slice(0, 19),
    fin: filtros.fin.toISOString().slice(0, 19)
  };
}

async function cargarUSGS(f) {
  const t = parametrosComunes(f);
  const q = new URLSearchParams({
    format: 'geojson',
    starttime: t.inicio, endtime: t.fin,
    minlatitude: f.zona.minlat, maxlatitude: f.zona.maxlat,
    minlongitude: f.zona.minlon, maxlongitude: f.zona.maxlon,
    minmagnitude: f.magMin, mindepth: f.profMin, maxdepth: f.profMax,
    orderby: 'time', limit: 20000
  });
  const resp = await fetch('https://earthquake.usgs.gov/fdsnws/event/1/query?' + q);
  if (resp.status === 204) return [];
  if (!resp.ok) throw new Error('USGS respondió ' + resp.status);
  const datos = await resp.json();
  return datos.features.map((e) => ({
    fuente: 'USGS',
    id: e.id,
    tiempo: e.properties.time,
    lat: e.geometry.coordinates[1],
    lon: e.geometry.coordinates[0],
    prof: e.geometry.coordinates[2],
    mag: e.properties.mag,
    tipoMag: e.properties.magType,
    lugar: e.properties.place,
    url: e.properties.url,
    otras: []
  }));
}

async function cargarEMSC(f) {
  const t = parametrosComunes(f);
  const q = new URLSearchParams({
    format: 'json',
    start: t.inicio, end: t.fin,
    minlat: f.zona.minlat, maxlat: f.zona.maxlat,
    minlon: f.zona.minlon, maxlon: f.zona.maxlon,
    minmag: f.magMin, mindepth: f.profMin, maxdepth: f.profMax,
    orderby: 'time', limit: 20000
  });
  const resp = await fetch('https://www.seismicportal.eu/fdsnws/event/1/query?' + q);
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

// ---------- Dibujo ----------
function popupSismo(e) {
  const fila = (k, v) => `<tr><td>${k}</td><td>${v}</td></tr>`;
  const mag = Number.isFinite(e.mag) ? e.mag.toFixed(1) : '?';
  let html = `<h3>M ${mag} ${escaparHTML(e.tipoMag || '')}</h3>`;
  html += '<table>';
  if (e.lugar) html += fila('Lugar', escaparHTML(e.lugar));
  html += fila('Hora Ecuador', fechaLocal(e.tiempo));
  html += fila('Hora UTC', fechaUTC(e.tiempo));
  html += fila('Profundidad', Number.isFinite(e.prof) ? e.prof.toFixed(1) + ' km' : '?');
  html += fila('Coordenadas', `${e.lat.toFixed(3)}, ${e.lon.toFixed(3)}`);
  html += fila('Fuente', escaparHTML(e.fuente) + (e.agencia ? ` (agencia ${escaparHTML(e.agencia)})` : ''));
  html += '</table>';
  html += `<a href="${escaparHTML(e.url)}" target="_blank" rel="noopener">Ver en ${escaparHTML(e.fuente)}</a>`;
  for (const o of e.otras) {
    const mo = Number.isFinite(o.mag) ? o.mag.toFixed(1) : '?';
    html += ` · <a href="${escaparHTML(o.url)}" target="_blank" rel="noopener">${escaparHTML(o.fuente)} (M ${mo}, ${Number.isFinite(o.prof) ? o.prof.toFixed(0) : '?'} km)</a>`;
  }
  return html;
}

function dibujarSismos(eventos) {
  capaSismos.clearLayers();
  // Los más grandes al fondo para que no tapen a los pequeños
  const orden = [...eventos].sort((a, b) => (b.mag ?? 0) - (a.mag ?? 0));
  for (const e of orden) {
    L.circleMarker([e.lat, e.lon], {
      radius: radioMagnitud(e.mag),
      fillColor: colorProfundidad(e.prof),
      color: '#222', weight: 1, fillOpacity: 0.8
    }).bindPopup(popupSismo(e)).addTo(capaSismos);
  }
}

function dibujarLeyenda() {
  $('legend').innerHTML = CLASES_PROF.map((c) =>
    `<li><span class="dot" style="background:${c.color}"></span>${c.etiqueta}</li>`
  ).join('');
}

// ---------- Fallas ----------
const NOMBRES_TIPO = {
  'Reverse': 'Inversa', 'Normal': 'Normal', 'Dextral': 'Dextral', 'Sinistral': 'Sinestral',
  'Strike-Slip': 'Rumbo', 'Reverse-Strike-Slip': 'Inversa con rumbo', 'Normal-Strike-Slip': 'Normal con rumbo',
  'Reverse-Dextral': 'Inversa-dextral', 'Dextral-Reverse': 'Dextral-inversa', 'Dextral-Normal': 'Dextral-normal',
  'Subduction_Thrust': 'Cabalgamiento de subducción', 'Sinistral_Transform': 'Transformante sinestral'
};

function popupFalla(p, titulo) {
  const filas = [];
  const agregar = (k, v) => { if (v !== undefined && v !== null && v !== '') filas.push(`<tr><td>${k}</td><td>${escaparHTML(v)}</td></tr>`); };
  agregar('Tipo', NOMBRES_TIPO[p.slip_type] || p.slip_type);
  agregar('Buzamiento', p.average_dip);
  agregar('Dirección de buzamiento', p.dip_dir);
  agregar('Tasa de deslizamiento (mm/a)', p.net_slip_rate);
  agregar('Prof. sismogénica (km)', p.upper_seis_depth !== undefined ? `${p.upper_seis_depth} – ${p.lower_seis_depth}` : undefined);
  agregar('Catálogo', p.catalog_name);
  agregar('Referencia', p.reference);
  agregar('ID', p.catalog_id);
  return `<h3>${escaparHTML(p.name || titulo)}</h3><table>${filas.join('')}</table>`;
}

async function cargarFallasGEM() {
  try {
    const resp = await fetch('data/fallas_gem_ecuador.geojson');
    const datos = await resp.json();
    L.geoJSON(datos, {
      style: { color: '#7a1f00', weight: 1.6, opacity: 0.85 },
      onEachFeature: (f, capa) => capa.bindPopup(popupFalla(f.properties, 'Falla sin nombre (GEM)'))
    }).addTo(capaGEM);
  } catch (err) {
    console.error(err);
  }
}

function dibujarTrazaPropia(datos, nombreArchivo) {
  const capa = L.geoJSON(datos, {
    style: { color: '#e6007e', weight: 3.5, opacity: 0.95 },
    pointToLayer: (f, ll) => L.circleMarker(ll, { radius: 5, color: '#e6007e', fillOpacity: 0.9 }),
    onEachFeature: (f, c) => c.bindPopup(popupFalla(f.properties || {}, nombreArchivo))
  }).addTo(capaPropia);
  return capa;
}

async function cargarTrazaPropia() {
  try {
    const resp = await fetch('data/falla_porotoyacu.geojson');
    if (!resp.ok) return;
    const datos = await resp.json();
    if (datos.features && datos.features.length) dibujarTrazaPropia(datos, 'Falla Porotoyacu');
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
      const capa = dibujarTrazaPropia(datos, archivo.name);
      if (!mapa.hasLayer(capaPropia)) capaPropia.addTo(mapa);
      $('lyr-propia').checked = true;
      mapa.fitBounds(capa.getBounds(), { maxZoom: 12 });
    } catch (err) {
      alert('No pude leer ese archivo como GeoJSON: ' + err.message);
    }
  };
  lector.readAsText(archivo);
});

// ---------- Filtros y carga ----------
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
  let zona;
  if ($('region').value === 'vista') {
    const b = mapa.getBounds();
    zona = { minlat: b.getSouth(), maxlat: b.getNorth(), minlon: b.getWest(), maxlon: b.getEast() };
  } else {
    zona = REGIONES[$('region').value];
  }
  return {
    inicio, fin, zona,
    magMin: Number($('mag-min').value),
    profMin: Number($('depth-min').value),
    profMax: Number($('depth-max').value)
  };
}

function estado(texto, error = false) {
  $('status').textContent = texto;
  $('status').classList.toggle('error', error);
}

async function cargarSismos() {
  const f = leerFiltros();
  if (f.inicio >= f.fin) { estado('La fecha inicial debe ser anterior a la final.', true); return; }

  const tareas = [];
  if ($('src-usgs').checked) tareas.push(['USGS', cargarUSGS(f)]);
  if ($('src-emsc').checked) tareas.push(['EMSC', cargarEMSC(f)]);
  if (!tareas.length) { capaSismos.clearLayers(); estado('Elige al menos una fuente.', true); return; }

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

  // Filtro de profundidad también en el navegador (por si una fuente lo ignora)
  eventos = eventos.filter((e) => Number.isFinite(e.lat) && Number.isFinite(e.lon) &&
    (!Number.isFinite(e.prof) || (e.prof >= f.profMin && e.prof <= f.profMax)) &&
    (!Number.isFinite(e.mag) || e.mag >= f.magMin));

  if ($('dedupe').checked && tareas.length > 1) eventos = unirRepetidos(eventos);

  dibujarSismos(eventos);

  let msg = `${eventos.length} sismos en el mapa (${conteo.join(', ')}).`;
  if (fallos.length) msg += ` No se pudo leer: ${fallos.join(', ')}.`;
  estado(msg, fallos.length === tareas.length);
}

// ---------- Eventos de la interfaz ----------
$('mag-min').addEventListener('input', (ev) => { $('mag-val').textContent = Number(ev.target.value).toFixed(1); });
$('period').addEventListener('change', (ev) => { $('custom-dates').hidden = ev.target.value !== 'custom'; });
$('reload').addEventListener('click', cargarSismos);
$('region').addEventListener('change', (ev) => {
  const z = REGIONES[ev.target.value];
  if (z) mapa.fitBounds([[z.minlat, z.minlon], [z.maxlat, z.maxlon]]);
});
$('lyr-gem').addEventListener('change', (ev) => { ev.target.checked ? capaGEM.addTo(mapa) : mapa.removeLayer(capaGEM); });
$('lyr-propia').addEventListener('change', (ev) => { ev.target.checked ? capaPropia.addTo(mapa) : mapa.removeLayer(capaPropia); });
$('toggle-panel').addEventListener('click', () => {
  const panel = $('panel');
  panel.hidden = !panel.hidden;
  $('toggle-panel').setAttribute('aria-expanded', String(!panel.hidden));
});

// En el celular el panel empieza cerrado para ver el mapa
if (window.matchMedia('(max-width: 640px)').matches) {
  $('panel').hidden = true;
  $('toggle-panel').setAttribute('aria-expanded', 'false');
}

const hoy = new Date().toISOString().slice(0, 10);
$('date-to').value = hoy;
$('date-from').value = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);

dibujarLeyenda();
cargarFallasGEM();
cargarTrazaPropia();
cargarSismos();

// Mantener las casillas del panel en sincronía con el control de capas
mapa.on('overlayadd overlayremove', (ev) => {
  const activa = ev.type === 'overlayadd';
  if (ev.layer === capaGEM) $('lyr-gem').checked = activa;
  if (ev.layer === capaPropia) $('lyr-propia').checked = activa;
});
