'use strict';
// Utilidades compartidas: DOM, texto, fechas, colores y geometría.

const $ = (id) => document.getElementById(id);

const ZONA_HORARIA = 'America/Guayaquil';

// Clases de profundidad (km) y su color
const CLASES_PROF = [
  { max: 15,       color: '#d7191c', etiqueta: 'Menos de 15 km' },
  { max: 35,       color: '#fd8d3c', etiqueta: '15 a menos de 35 km' },
  { max: 70,       color: '#fecc5c', etiqueta: '35 a menos de 70 km' },
  { max: 150,      color: '#41ab5d', etiqueta: '70 a menos de 150 km' },
  { max: 300,      color: '#2c7fb8', etiqueta: '150 a menos de 300 km' },
  { max: Infinity, color: '#6a51a3', etiqueta: '300 km o más' }
];

function colorProfundidad(km) {
  if (!Number.isFinite(km)) return '#999999';
  for (const c of CLASES_PROF) if (km < c.max) return c.color;
  return CLASES_PROF[CLASES_PROF.length - 1].color;
}

function radioMagnitud(m) {
  const mag = Number.isFinite(m) ? m : 0;
  // Crece con la magnitud pero con tope, para que los grandes no tapen el mapa
  return Math.min(36, Math.max(3, 2 + Math.pow(1.62, mag)));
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

function fechaCorta(ms) {
  return new Intl.DateTimeFormat('es-EC', {
    timeZone: ZONA_HORARIA, dateStyle: 'medium'
  }).format(new Date(ms));
}

function fechaUTC(ms) {
  return new Date(ms).toISOString().replace('T', ' ').replace(/\.\d+Z$/, ' UTC');
}

function plural(n, uno, varios) {
  return `${n} ${n === 1 ? uno : varios}`;
}

function fmt(n, dec = 1) {
  return Number.isFinite(n) ? n.toFixed(dec) : '?';
}

// ---------- Geometría ----------
const RADIO_TIERRA = 6371;
const RAD = Math.PI / 180;

function distanciaKm(lat1, lon1, lat2, lon2) {
  const dLat = (lat2 - lat1) * RAD;
  const dLon = (lon2 - lon1) * RAD;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * RAD) * Math.cos(lat2 * RAD) * Math.sin(dLon / 2) ** 2;
  return RADIO_TIERRA * 2 * Math.asin(Math.min(1, Math.sqrt(a)));
}

// Proyección equirectangular local (km) alrededor de una latitud de referencia.
// Suficiente para distancias de hasta unos cientos de km cerca del ecuador.
function proyector(latRef) {
  const kx = RADIO_TIERRA * RAD * Math.cos(latRef * RAD);
  const ky = RADIO_TIERRA * RAD;
  return {
    aKm: (lat, lon) => [lon * kx, lat * ky],
    aGrados: (x, y) => [y / ky, x / kx]
  };
}

// Distancia de un punto (px, py) a un segmento (ax, ay)-(bx, by), en las mismas unidades.
function distPuntoSegmento(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy;
  let t = l2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  const cx = ax + t * dx - px;
  const cy = ay + t * dy - py;
  return Math.sqrt(cx * cx + cy * cy);
}

// Lista de polilíneas [[lon, lat], ...] de una geometría GeoJSON de líneas
function lineasDeGeometria(g) {
  if (!g) return [];
  if (g.type === 'LineString') return [g.coordinates];
  if (g.type === 'MultiLineString') return g.coordinates;
  if (g.type === 'GeometryCollection') return g.geometries.flatMap(lineasDeGeometria);
  return [];
}

// Descarga un texto como archivo
function descargar(nombre, texto, tipo) {
  const blob = new Blob([texto], { type: tipo });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
