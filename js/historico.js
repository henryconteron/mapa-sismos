'use strict';
// Sismicidad histórica (catálogo ISC-GEM servido por el USGS) y línea de tiempo con animación.

const Historico = { eventos: [], cargando: false, cargados: false };
const capaHist = L.layerGroup();
controlCapas.addOverlay(capaHist, 'Sismicidad histórica (ISC-GEM)');

function dibujarHistoricos() {
  capaHist.clearLayers();
  const orden = [...visibles(Historico.eventos)].sort((a, b) => (b.mag ?? 0) - (a.mag ?? 0));
  for (const e of orden) {
    L.circleMarker([e.lat, e.lon], {
      radius: radioMagnitud(e.mag),
      fillColor: colorProfundidad(e.prof), fillOpacity: 0.35,
      color: '#111', weight: 1.5, dashArray: '3 3'
    }).bindPopup(() => popupSismo(e, 'Histórico')).addTo(capaHist);
  }
}

async function cargarHistoricos() {
  if (Historico.cargando) return;
  const magMin = Math.max(4.5, Number($('hist-mag').value) || 5);
  Historico.cargando = true;
  estado('Leyendo el catálogo ISC-GEM…');
  try {
    Historico.eventos = await cargarHistorico(zonaActual(), magMin);
    Historico.cargados = true;
    const n = Historico.eventos.length;
    let msg = `${n} sismos históricos ISC-GEM con M ≥ ${magMin}`;
    if (n) msg += ` (${new Date(Historico.eventos[0].tiempo).getUTCFullYear()}–${new Date(Historico.eventos[n - 1].tiempo).getUTCFullYear()})`;
    estado(msg + '. Borde punteado en el mapa.');
    actualizarRangoTiempo();
    avisarCambio();
  } catch (err) {
    console.error(err);
    estado('No pude leer el catálogo ISC-GEM. Revisa la conexión e inténtalo otra vez.', true);
  } finally {
    Historico.cargando = false;
  }
}

enlazarCasilla('lyr-hist', capaHist, () => { if (!Historico.cargados) cargarHistoricos(); });
$('hist-mag').addEventListener('change', () => {
  Historico.cargados = false;
  if ($('lyr-hist').checked) cargarHistoricos();
  actualizarURL();
});
$('perfil-hist').addEventListener('change', actualizarPerfil);

Ganchos.trasCambio.unshift(dibujarHistoricos);
Ganchos.conjuntos.historicos = () => visibles(Historico.eventos);
Ganchos.exportables.push(() => (mapa.hasLayer(capaHist) ? visibles(Historico.eventos) : []));

$('legend').insertAdjacentHTML('beforeend', '<li><span class="dot hist"></span>Sismo histórico (ISC-GEM)</li>');

// ---------- Línea de tiempo ----------
const Tiempo = { t0: NaN, t1: NaN, reloj: null, pendiente: false };

function tiemposCargados() {
  const listas = [Estado.recientes, Historico.eventos];
  if (typeof Mecanismos !== 'undefined') listas.push(Mecanismos.usgs, Mecanismos.locales);
  const t = [];
  for (const l of listas) for (const e of l) if (Number.isFinite(e.tiempo)) t.push(e.tiempo);
  return t;
}

function actualizarRangoTiempo() {
  const t = tiemposCargados();
  if (!t.length) { Tiempo.t0 = Tiempo.t1 = NaN; return; }
  Tiempo.t0 = Math.min(...t);
  Tiempo.t1 = Math.max(...t);
  textoTiempo();
}

function textoTiempo() {
  if (Estado.hasta === Infinity) {
    $('tiempo-texto').textContent = Number.isFinite(Tiempo.t0)
      ? `Mostrando todo (${fechaCorta(Tiempo.t0)} a ${fechaCorta(Tiempo.t1)}).`
      : 'Mostrando todo.';
    return;
  }
  const n = visibles(Estado.recientes).length + visibles(Historico.eventos).length;
  $('tiempo-texto').textContent = `Hasta ${fechaCorta(Estado.hasta)}: ${n} sismos en el mapa.`;
}

function aplicarTiempo() {
  const v = Number($('tiempo').value);
  Estado.hasta = (v >= 1000 || !Number.isFinite(Tiempo.t0)) ? Infinity : Tiempo.t0 + (Tiempo.t1 - Tiempo.t0) * v / 1000;
  dibujarSismos();
  avisarCambio();
  textoTiempo();
}

function pedirTiempo() {
  if (Tiempo.pendiente) return;
  Tiempo.pendiente = true;
  requestAnimationFrame(() => { Tiempo.pendiente = false; aplicarTiempo(); });
}

function detener() {
  clearInterval(Tiempo.reloj);
  Tiempo.reloj = null;
  $('btn-play').textContent = '▶ Reproducir';
}

function reproducir() {
  if (Tiempo.reloj) { detener(); return; }
  actualizarRangoTiempo();
  if (!Number.isFinite(Tiempo.t0)) { estado('Primero carga sismos para animarlos.', true); return; }
  if (Number($('tiempo').value) >= 1000) $('tiempo').value = 0;
  $('btn-play').textContent = '⏸ Pausar';
  Tiempo.reloj = setInterval(() => {
    const v = Math.min(1000, Number($('tiempo').value) + 5);
    $('tiempo').value = v;
    aplicarTiempo();
    if (v >= 1000) detener();
  }, Number($('velocidad').value));
}

$('tiempo').addEventListener('input', () => { detener(); actualizarRangoTiempo(); pedirTiempo(); });
$('btn-play').addEventListener('click', reproducir);
$('velocidad').addEventListener('change', () => { if (Tiempo.reloj) { detener(); reproducir(); } });
// Cuando llegan datos nuevos se vuelve a mostrar todo
Ganchos.trasCambio.push(() => { if (!Tiempo.reloj && Estado.hasta === Infinity) actualizarRangoTiempo(); });

// ---------- Enlace ----------
Ganchos.estadoURL.push({
  escribir(p) {
    if ($('lyr-hist').checked) p.set('h', '1');
    if ($('hist-mag').value !== '5') p.set('hm', $('hist-mag').value);
  }
});

(function leerURLHistorico() {
  if (PARAMS.has('hm')) $('hist-mag').value = PARAMS.get('hm');
  if (PARAMS.get('h') === '1') {
    $('lyr-hist').checked = true;
    capaHist.addTo(mapa);
    document.addEventListener('DOMContentLoaded', () => setTimeout(cargarHistoricos, 300));
  }
})();
