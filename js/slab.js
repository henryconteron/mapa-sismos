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
      .catch((err) => { Slab.cargando = null; avisoCampo('Slab2 no disponible'); throw err; });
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
  // Un nodo exacto puede quedar a unas fracciones de ulp de un índice entero.
  const ajustar = x => Math.abs(x - Math.round(x)) < 1e-9 ? Math.round(x) : x;
  const fx = ajustar((lon - g.lon0) / g.dlon), fy = ajustar((lat - g.lat0) / g.dlat);
  if (!(fx >= 0 && fy >= 0 && fx <= g.nlon - 1 && fy <= g.nlat - 1)) return NaN;
  const i = Math.floor(fx), j = Math.floor(fy), tx = fx - i, ty = fy - j;
  // En una arista bastan sus dos nodos. Una muestra ausente con peso positivo
  // interrumpe el perfil en vez de inventar profundidad fuera de la cobertura.
  let prof = 0;
  for (let y = 0; y <= 1; y++) {
    for (let x = 0; x <= 1; x++) {
      const peso = (x ? tx : 1 - tx) * (y ? ty : 1 - ty);
      if (!peso) continue;
      const z = g.prof[(j + y) * g.nlon + i + x];
      if (!Number.isFinite(z)) return NaN;
      prof += peso * z;
    }
  }
  return prof;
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
    : 'fuera de la franja orientativa de ±15 km del modelo';
  const distancia = Math.abs(d) > 15 && Math.abs(d) < 15.05 ? 'más de 15' : Math.abs(d).toFixed(1);
  return `<p class="nota">Slab2: el techo de la placa de Nazca está a ~${Math.round(p)} km aquí. Este sismo queda ${distancia} km ${d >= 0 ? 'más abajo' : 'más arriba'}, ${rel}. La diferencia vertical no identifica la placa de origen ni la falla. Tanto el modelo como la profundidad del sismo tienen incertidumbre.</p>`;
});

enlazarCasilla('lyr-slab', capaSlab, () => { cargarSlab().catch(() => {}); });
$('lyr-slab').addEventListener('change', () => { if (typeof refrescarPerfil === 'function') refrescarPerfil(); });

Ganchos.estadoURL.push({ escribir(p) { if ($('lyr-slab').checked) p.set('sl', '1'); } });
// El control debe funcionar con el GET precargado aunque no haya red.
controlCapas.addOverlay(capaSlab, 'Placa subducida (Slab2)');
if (PARAMS.get('sl') === '1') {
  $('lyr-slab').checked = true;
  capaSlab.addTo(mapa);
}
cargarSlab().catch(() => {});
