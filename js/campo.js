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
      const filtros = { ...d.filtros, inicio, fin };
      if (!(inicio < fin) || !d.eventos.every(e => cumpleConsulta(e, filtros))) return null;
      return { ...d, filtros };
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
  const primeras = fallasCercanas(Estado.indice, lat, lon, 200).slice(0, 3);
  const gem = Estado.indice.fallas.some(f => f.origen === 'GEM');
  if (!gem) html += '<p>Base GEM no disponible.</p>';
  if (primeras.length) {
    html += '<p><b>Trazas de falla más cercanas:</b><br>' + primeras.map(f =>
      escaparHTML(identificarTraza(f.falla)) + ': ' + f.dist.toFixed(1) + ' km').join('<br>') + '</p>';
  } else if (gem) html += '<p>No hay trazas cargadas a 200 km o menos.</p>';
  const recientes = mapa.hasLayer(capaSismos);
  const historicos = mapa.hasLayer(capaHist);
  const desconocido = recientes && !Estado.filtros;
  if (desconocido) html += '<p>Total de sismos recientes desconocido.</p>';
  if (recientes && Estado.copia) html += '<p>Copia local del ' + fechaLocal(Estado.copia) + '.</p>';
  if (recientes && Estado.parcial) html += '<p>Catálogo reciente parcial.</p>';
  if (historicos && !Historico.consulta) html += '<p>Total histórico desconocido.</p>';
  if (historicos && Historico.consulta?.avisos?.length) html += '<p>Catálogo histórico parcial.</p>';
  const lista = combinarCapas(Ganchos.conjuntos.recientes(), Ganchos.conjuntos.historicos());
  const cerca = lista.filter((e) => distanciaKm(lat, lon, e.lat, e.lon) <= RADIO_SISMOS_KM);
  if (cerca.length) {
    const mayor = cerca.reduce((a, b) => ((b.mag ?? -9) > (a.mag ?? -9) ? b : a));
    const ultimo = cerca.reduce((a, b) => (b.tiempo > a.tiempo ? b : a));
    html += `<p><b>${plural(cerca.length, 'sismo cargado', 'sismos cargados')} a ≤ ${RADIO_SISMOS_KM} km.</b> El mayor: M ${fmt(mayor.mag)} el ${fechaCorta(mayor.tiempo)}. El último: ${fechaCorta(ultimo.tiempo)}.</p>`;
  } else if (!recientes && !historicos) {
    html += '<p>Las capas de sismos recientes e históricos están ocultas.</p>';
  } else if (desconocido || (historicos && !Historico.consulta) ||
      (recientes && Estado.parcial) || (historicos && Historico.consulta?.avisos?.length)) {
    html += '<p>Sin registros visibles a ≤ ' + RADIO_SISMOS_KM + ' km. La consulta está incompleta.</p>';
  } else {
    html += `<p>Ningún sismo cargado a ≤ ${RADIO_SISMOS_KM} km.</p>`;
  }
  html += '<p class="nota">Distancias en superficie a la traza mapeada; la falla en profundidad puede estar desplazada según su buzamiento.</p>';
  return html;
}

let solicitudGPS = null, ubicacion = null;
function actualizarUbicacion() {
  if (!ubicacion) return;
  const { lat, lon, precision, marcador } = ubicacion;
  const html = resumenUbicacion(lat, lon, precision);
  if (marcador.getPopup().getContent() !== html) marcador.setPopupContent(html);
  $('info-ubicacion').innerHTML = html;
  $('info-ubicacion').hidden = false;
}
Ganchos.trasCambio.push(actualizarUbicacion);
Ganchos.trasFallas.push(actualizarUbicacion);
Ganchos.alBorrar.push(() => {
  solicitudGPS = null;
  ubicacion = null;
  capaUbicacion.clearLayers();
  $('info-ubicacion').textContent = '';
  $('info-ubicacion').hidden = true;
  $('vista-centro').textContent = '';
  $('privacidad-gps').hidden = true;
  $('compartir-centro').checked = false;
  if (Estado.gpsPrivado) {
    Estado.gpsPrivado = false;
    mapa.stop().setView([-1.4, -78.4], 7, { animate: false });
  }
});

function miUbicacion() {
  if (!navigator.geolocation) { estado('Este navegador no da acceso al GPS.', true); return; }
  const solicitud = Symbol();
  solicitudGPS = solicitud;
  estado('Buscando tu ubicación…');
  navigator.geolocation.getCurrentPosition((pos) => {
    if (solicitudGPS !== solicitud) return;
    const { latitude: lat, longitude: lon, accuracy } = pos.coords;
    Estado.gpsPrivado = true;
    $('privacidad-gps').hidden = false;
    $('compartir-centro').checked = false;
    escribirURL();
    capaUbicacion.clearLayers();
    L.circle([lat, lon], { radius: accuracy, color: '#1a73e8', weight: 1, fillOpacity: 0.1, interactive: false }).addTo(capaUbicacion);
    const marcador = L.circleMarker([lat, lon], { radius: 7, color: '#fff', weight: 2, fillColor: '#1a73e8', fillOpacity: 1 })
      .bindPopup('').addTo(capaUbicacion);
    ubicacion = { lat, lon, precision: accuracy, marcador };
    actualizarUbicacion();
    marcador.openPopup();
    mapa.setView([lat, lon], Math.max(mapa.getZoom(), 10));
    estado('Ubicación encontrada.');
  }, (err) => {
    if (solicitudGPS !== solicitud) return;
    const motivos = { 1: 'no diste permiso para usar la ubicación', 2: 'el GPS no encontró señal', 3: 'el GPS tardó demasiado' };
    estado(`No pude ubicarte: ${motivos[err.code] || err.message}.`, true);
  }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 60000 });
}

$('btn-ubicacion').addEventListener('click', miUbicacion);
