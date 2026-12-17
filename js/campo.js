'use strict';
// Modo campo: funciona sin conexión (app instalable) y usa el GPS para ubicarte frente a fallas y sismos.

// ---------- Respaldo de los últimos sismos ----------
const CLAVE_RESPALDO = 'mapa-sismos:recientes:v1';

Ganchos.respaldo = {
  guardar(eventos) {
    try {
      const ligeros = eventos.slice(0, 4000).map((e) => ({
        fuente: e.fuente, id: e.id, tiempo: e.tiempo, lat: e.lat, lon: e.lon, prof: e.prof, mag: e.mag,
        tipoMag: e.tipoMag, lugar: e.lugar, url: e.url, agencia: e.agencia, ciudad: e.ciudad, revision: e.revision,
        otras: (e.otras || []).map((o) => ({ fuente: o.fuente, url: o.url, mag: o.mag, prof: o.prof }))
      }));
      localStorage.setItem(CLAVE_RESPALDO, JSON.stringify({ guardado: Date.now(), eventos: ligeros }));
    } catch (err) {
      console.warn('No se pudo guardar el respaldo', err);
    }
  },
  recuperar() {
    try {
      const d = JSON.parse(localStorage.getItem(CLAVE_RESPALDO));
      return d && Array.isArray(d.eventos) ? d : null;
    } catch (err) {
      return null;
    }
  }
};

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch((err) => console.warn('Sin modo sin conexión', err));
  });
}

window.addEventListener('offline', () => estado('Sin conexión: sigues viendo los datos guardados y las zonas del mapa que ya visitaste.', true));
window.addEventListener('online', () => estado('Conexión recuperada. Toca Actualizar para traer sismos nuevos.'));

// ---------- Mi ubicación ----------
const capaUbicacion = L.layerGroup().addTo(mapa);
const RADIO_SISMOS_KM = 25;

function resumenUbicacion(lat, lon, precision) {
  let html = `<h3>Tu ubicación</h3><p class="nota">${lat.toFixed(5)}, ${lon.toFixed(5)} (precisión ±${Math.round(precision)} m)</p>`;
  const fallas = fallasCercanas(Estado.indice, lat, lon, 200);
  const vistas = new Set();
  const primeras = [];
  for (const f of fallas) {
    if (vistas.has(f.falla.nombre)) continue;
    vistas.add(f.falla.nombre);
    primeras.push(f);
    if (primeras.length === 3) break;
  }
  html += primeras.length
    ? '<p><b>Trazas de falla más cercanas:</b><br>' + primeras.map((f) => `${escaparHTML(f.falla.nombre)}: ${f.dist.toFixed(1)} km`).join('<br>') + '</p>'
    : '<p>No hay trazas de falla cargadas a menos de 200 km.</p>';
  const lista = [...visibles(Estado.recientes)];
  if (typeof Historico !== 'undefined') lista.push(...visibles(Historico.eventos));
  const cerca = lista.filter((e) => distanciaKm(lat, lon, e.lat, e.lon) <= RADIO_SISMOS_KM);
  if (cerca.length) {
    const mayor = cerca.reduce((a, b) => ((b.mag ?? -9) > (a.mag ?? -9) ? b : a));
    const ultimo = cerca.reduce((a, b) => (b.tiempo > a.tiempo ? b : a));
    html += `<p><b>${cerca.length} sismos cargados a ≤ ${RADIO_SISMOS_KM} km.</b> El mayor: M ${fmt(mayor.mag)} el ${fechaCorta(mayor.tiempo)}. El último: ${fechaCorta(ultimo.tiempo)}.</p>`;
  } else {
    html += `<p>Ningún sismo cargado a ≤ ${RADIO_SISMOS_KM} km.</p>`;
  }
  html += '<p class="nota">Distancias en superficie a la traza mapeada; la falla en profundidad puede estar desplazada según su buzamiento.</p>';
  return html;
}

function miUbicacion() {
  if (!navigator.geolocation) { estado('Este navegador no da acceso al GPS.', true); return; }
  estado('Buscando tu ubicación…');
  navigator.geolocation.getCurrentPosition((pos) => {
    const { latitude: lat, longitude: lon, accuracy } = pos.coords;
    capaUbicacion.clearLayers();
    L.circle([lat, lon], { radius: accuracy, color: '#1a73e8', weight: 1, fillOpacity: 0.1, interactive: false }).addTo(capaUbicacion);
    const html = resumenUbicacion(lat, lon, accuracy);
    L.circleMarker([lat, lon], { radius: 7, color: '#fff', weight: 2, fillColor: '#1a73e8', fillOpacity: 1 })
      .bindPopup(html).addTo(capaUbicacion).openPopup();
    $('info-ubicacion').innerHTML = html;
    $('info-ubicacion').hidden = false;
    mapa.setView([lat, lon], Math.max(mapa.getZoom(), 10));
    estado('Ubicación encontrada.');
  }, (err) => {
    const motivos = { 1: 'no diste permiso para usar la ubicación', 2: 'el GPS no encontró señal', 3: 'el GPS tardó demasiado' };
    estado(`No pude ubicarte: ${motivos[err.code] || err.message}.`, true);
  }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 60000 });
}

$('btn-ubicacion').addEventListener('click', miUbicacion);
