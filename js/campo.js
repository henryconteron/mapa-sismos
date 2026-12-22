'use strict';
// Modo campo: funciona sin conexión (app instalable) y usa el GPS para ubicarte frente a fallas y sismos.

// ---------- Respaldo de los últimos sismos ----------
// No se reutilizan las copias sin zona horaria y sin validación de los límites.
const CLAVE_RESPALDO = 'mapa-sismos:recientes:v3';

Ganchos.respaldo = {
  guardar(eventos, filtros, conteo) {
    if (eventos.length > 4000) return 'Supera 4000 eventos. No se actualizó la copia local.';
    try {
      const datos = { guardado: Date.now(), filtros, conteo, eventos };
      localStorage.setItem(CLAVE_RESPALDO, JSON.stringify(datos));
      return '';
    } catch {
      return 'No se pudo guardar la copia local.';
    }
  },
  recuperar() {
    try {
      const d = JSON.parse(localStorage.getItem(CLAVE_RESPALDO));
      if (!Number.isFinite(d?.guardado) || !Array.isArray(d.eventos) || !d.filtros?.criterios ||
          !Array.isArray(d.conteo) || !d.eventos.every((e) => Number.isFinite(e?.lat) &&
            Number.isFinite(e.lon) && Number.isFinite(e.tiempo))) return null;
      const inicio = new Date(d.filtros.inicio), fin = new Date(d.filtros.fin);
      if (!(inicio < fin)) return null;
      return { ...d, filtros: { ...d.filtros, inicio, fin } };
    } catch {
      return null;
    }
  }
};

const avisosCampo = new Set();
function avisoCampo(texto) {
  avisosCampo.add(texto);
  informar('campo-estado', [...avisosCampo].join(' · '), true);
}
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('message', ({ data }) => {
    if (data?.copiaMapa) avisoCampo('Modo campo · ' + data.copiaMapa);
  });
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').then((registro) => {
      const instalando = registro.installing;
      instalando?.addEventListener('statechange', () => {
        if (instalando.state === 'redundant') avisoCampo('No se completó la instalación para campo.');
      });
    }).catch(() => avisoCampo('Modo sin conexión no disponible.'));
  });
} else avisoCampo('Modo sin conexión no disponible.');

window.addEventListener('offline', () => estado('Sin conexión. Solo estarán disponibles los recursos guardados.', true));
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
  const lista = combinarCapas(Ganchos.conjuntos.recientes(), Ganchos.conjuntos.historicos());
  const cerca = lista.filter((e) => distanciaKm(lat, lon, e.lat, e.lon) <= RADIO_SISMOS_KM);
  if (cerca.length) {
    const mayor = cerca.reduce((a, b) => ((b.mag ?? -9) > (a.mag ?? -9) ? b : a));
    const ultimo = cerca.reduce((a, b) => (b.tiempo > a.tiempo ? b : a));
    html += `<p><b>${plural(cerca.length, 'sismo cargado', 'sismos cargados')} a ≤ ${RADIO_SISMOS_KM} km.</b> El mayor: M ${fmt(mayor.mag)} el ${fechaCorta(mayor.tiempo)}. El último: ${fechaCorta(ultimo.tiempo)}.</p>`;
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
    Estado.gpsPrivado = true;
    $('privacidad-gps').hidden = false;
    $('compartir-centro').checked = false;
    escribirURL();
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
