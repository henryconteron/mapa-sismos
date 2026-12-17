'use strict';
// Geometría de la placa de Nazca subducida (Slab2, Hayes et al. 2018, USGS, dominio público):
// curvas de profundidad en el mapa y techo de la placa en el perfil.

const Slab = { datos: null, cargando: null };
const capaSlab = L.layerGroup();

function cargarSlab() {
  if (!Slab.cargando) {
    Slab.cargando = fetch('data/slab2_ecuador.json')
      .then((r) => { if (!r.ok) throw new Error('sin datos'); return r.json(); })
      .then((d) => { Slab.datos = d; dibujarSlab(); if (typeof refrescarPerfil === 'function') refrescarPerfil(); return d; })
      .catch((err) => { Slab.cargando = null; estado('No pude leer el modelo Slab2.', true); throw err; });
  }
  return Slab.cargando;
}

function dibujarSlab() {
  capaSlab.clearLayers();
  if (!Slab.datos) return;
  setTimeout(() => { if (typeof actualizarLeyenda === 'function') actualizarLeyenda(); }, 0);
  for (const f of Slab.datos.contornos.features) {
    const prof = f.properties.prof;
    const mayor = prof % 50 === 0;
    const capa = L.geoJSON(f, {
      style: { color: colorProfundidad(prof), weight: mayor ? 2.2 : 1.2, opacity: 0.9, dashArray: mayor ? null : '5 4' },
      interactive: true
    });
    capa.bindTooltip(`Placa de Nazca a ${prof} km (Slab2)`, { sticky: true });
    capa.addTo(capaSlab);
  }
}

// Profundidad del techo de la placa (km, positiva hacia abajo) en un punto, por interpolación bilineal
function profSlab(lat, lon) {
  const g = Slab.datos && Slab.datos.grilla;
  if (!g) return NaN;
  const fx = (lon - g.lon0) / g.dlon, fy = (lat - g.lat0) / g.dlat;
  const i = Math.floor(fx), j = Math.floor(fy);
  if (i < 0 || j < 0 || i >= g.nlon - 1 || j >= g.nlat - 1) return NaN;
  const v = (ii, jj) => g.prof[jj * g.nlon + ii];
  const q = [v(i, j), v(i + 1, j), v(i, j + 1), v(i + 1, j + 1)];
  if (q.some((x) => x === null || !Number.isFinite(x))) {
    const validos = q.filter((x) => x !== null && Number.isFinite(x));
    return validos.length >= 3 ? validos.reduce((s, x) => s + x, 0) / validos.length : NaN;
  }
  const tx = fx - i, ty = fy - j;
  return (q[0] * (1 - tx) + q[1] * tx) * (1 - ty) + (q[2] * (1 - tx) + q[3] * tx) * ty;
}

function slabEnPerfil(A, B, longitud, n = 200) {
  if (!Slab.datos || !mapa.hasLayer(capaSlab)) return null;
  const puntos = [];
  for (let k = 0; k <= n; k++) {
    const t = k / n;
    puntos.push({ along: t * longitud, prof: profSlab(A.lat + t * (B.lat - A.lat), A.lon + t * (B.lon - A.lon)) });
  }
  return puntos.some((p) => Number.isFinite(p.prof)) ? puntos : null;
}

// Para la ventana de cada sismo: profundidad de la placa debajo y distancia vertical
Ganchos.popupSismo.push((e) => {
  if (!Slab.datos || !mapa.hasLayer(capaSlab) || !Number.isFinite(e.prof)) return '';
  const p = profSlab(e.lat, e.lon);
  if (!Number.isFinite(p)) return '';
  const d = e.prof - p;
  const rel = Math.abs(d) <= 15
    ? (p <= 60 ? 'cerca del contacto entre las dos placas (posible sismo de interfase)' : 'cerca del techo de la placa subducida')
    : d > 0 ? 'dentro de la placa subducida' : 'en la placa de arriba (corteza o manto continental)';
  return `<p class="nota">Slab2: el techo de la placa de Nazca está a ~${Math.round(p)} km aquí; este sismo queda ${Math.abs(Math.round(d))} km ${d >= 0 ? 'más abajo' : 'más arriba'}, ${rel}. Es orientativo: la incertidumbre de Slab2 y de la profundidad del sismo puede ser de 10 km o más.</p>`;
});

enlazarCasilla('lyr-slab', capaSlab, () => { cargarSlab().catch(() => {}); });
$('lyr-slab').addEventListener('change', () => { if (typeof refrescarPerfil === 'function') refrescarPerfil(); });

Ganchos.estadoURL.push({ escribir(p) { if ($('lyr-slab').checked) p.set('sl', '1'); } });
// La opción solo aparece si el archivo de datos está publicado junto al mapa
(function revisarSlab() {
  fetch('data/slab2_ecuador.json', { method: 'HEAD' }).then((r) => {
    if (!r.ok) return;
    $('fila-slab').hidden = false;
    controlCapas.addOverlay(capaSlab, 'Placa subducida (Slab2)');
    if (PARAMS.get('sl') === '1') { $('lyr-slab').checked = true; capaSlab.addTo(mapa); cargarSlab().catch(() => {}); }
  }).catch(() => {});
})();
