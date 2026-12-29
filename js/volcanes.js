'use strict';
// Volcanes del Holoceno del Global Volcanism Program (Smithsonian, CC0), en el mapa y en el perfil.

const Volcanes = { lista: [], cargados: false };
const capaVolc = L.layerGroup();
controlCapas.addOverlay(capaVolc, 'Volcanes holocénicos (GVP)');

function colorVolcan(v) {
  if (Number.isFinite(v.ultima) && v.ultima >= 1900) return '#c0392b';
  if (Number.isFinite(v.ultima)) return '#e08a1e';
  return '#8a8f94';
}

function svgVolcan(color, lado = 16) {
  return `<svg width="${lado}" height="${lado}" viewBox="0 0 16 16" aria-hidden="true">` +
    `<polygon points="8,1.5 15,14.5 1,14.5" fill="${color}" stroke="#222" stroke-width="1.2" stroke-linejoin="round"/></svg>`;
}

function textoErupcion(a) {
  if (!Number.isFinite(a)) return 'Sin erupción con fecha conocida en el Holoceno';
  return a < 0 ? `${-a} a. C.` : (a < 1500 ? `${a} d. C.` : String(a));
}

function popupVolcan(v) {
  let html = `<h3>${escaparHTML(v.nombre)}</h3><table>`;
  html += filaTabla('Tipo', escaparHTML(v.tipo));
  html += filaTabla(v.elev < 0 ? 'Profundidad' : 'Altura', v.elev < 0 ? `${(-v.elev).toLocaleString('es-EC')} m bajo el nivel del mar` : `${v.elev.toLocaleString('es-EC')} m s.n.m.`);
  html += filaTabla('Última erupción', textoErupcion(v.ultima));
  html += filaTabla('País', escaparHTML(v.pais));
  html += '</table>';
  const cerca = Ganchos.conjuntos.recientes().filter((e) => distanciaKm(v.lat, v.lon, e.lat, e.lon) <= 15);
  const estado = estadoProximidad();
  let resumen = estado.aviso;
  if (estado.disponible) {
    resumen += ' ' + (cerca.length
      ? `${plural(cerca.length, 'sismo reciente cargado', 'sismos recientes cargados')} a ≤ 15 km (M máx ${fmt(magMax(cerca))}).`
      : Estado.parcial ? 'Sin registros visibles a ≤ 15 km.' : 'Ningún sismo reciente cargado a ≤ 15 km.');
  }
  html += `<p class="nota">${escaparHTML(resumen)} Para el estado actual del volcán revisa ${/^Colombia$/.test(v.pais) ? 'el Servicio Geológico Colombiano' : (/Colombia/.test(v.pais) ? 'el IG-EPN y el Servicio Geológico Colombiano' : 'el IG-EPN')}.</p>`;
  html += `<a href="https://volcano.si.edu/volcano.cfm?vn=${v.numero}" target="_blank" rel="noopener">Ficha en el Global Volcanism Program</a>`;
  return html;
}

function dibujarVolcanes() {
  capaVolc.clearLayers();
  for (const v of Volcanes.lista) {
    const marcador = L.marker([v.lat, v.lon], {
      icon: L.divIcon({ className: 'icono-volcan', html: svgVolcan(colorVolcan(v)), iconSize: [16, 16], iconAnchor: [8, 10] }),
      keyboard: false, title: v.nombre
    });
    vincularProximidad(marcador, () => popupVolcan(v)).addTo(capaVolc);
  }
}

async function cargarVolcanes() {
  if (Volcanes.cargados) return;
  try {
    const resp = await fetch('data/volcanes_gvp.geojson');
    const datos = await resp.json();
    Volcanes.lista = datos.features.map((f) => ({
      numero: f.properties.numero, nombre: f.properties.nombre, pais: f.properties.pais, tipo: f.properties.tipo,
      ultima: f.properties.ultima_erupcion ?? NaN, elev: f.properties.elevacion_m,
      lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0]
    }));
    Volcanes.cargados = true;
    dibujarVolcanes();
    refrescarPerfil();
  } catch (err) {
    avisoCampo('Volcanes no disponibles');
    console.warn('volcanes', err);
  }
}

// Volcanes dentro de la franja del perfil
function volcanesEnPerfil(A, B, semiancho) {
  if (!Volcanes.cargados || !mapa.hasLayer(capaVolc)) return [];
  const r = calcularPerfil(A, B, semiancho, Volcanes.lista, { fallas: [] });
  return r ? r.dentro.map((p) => ({ v: p.e, along: p.along, perp: p.perp })) : [];
}

// Rehace el perfil (si hay uno) para sumar o quitar los volcanes
function refrescarPerfil() {
  // Con un perfil en el enlace, los volcanes pueden llegar antes de que carguen los demás archivos.
  if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', refrescarPerfil, { once: true }); return; }
  if (typeof Perfil !== 'undefined' && Perfil.A && Perfil.B && !Perfil.trazando) actualizarPerfil();
}

enlazarCasilla('lyr-volc', capaVolc, cargarVolcanes);
$('lyr-volc').addEventListener('change', refrescarPerfil);

Ganchos.estadoURL.push({
  escribir(p) { if (!$('lyr-volc').checked) p.set('vo', '0'); }
});

(function leerURLVolcanes() {
  if (PARAMS.get('vo') === '0') {
    $('lyr-volc').checked = false;
  } else {
    $('lyr-volc').checked = true;
    capaVolc.addTo(mapa);
    cargarVolcanes();
  }
})();
