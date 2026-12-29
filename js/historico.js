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
  const solicitud = Symbol();
  Historico.solicitud = solicitud;
  const zona = zonaActual();
  Historico.consulta = null;
  const magMin = $('hist-mag').valueAsNumber;
  Historico.cargando = true;
  Historico.eventos = [];
  Historico.cargados = false;
  if (!Number.isFinite(magMin) || !$('hist-mag').validity.valid) {
    Historico.cargando = false;
    informar('estado-hist', 'Revisa la magnitud histórica. Usa un valor de 4.5 a 8 en décimas.', true);
    actualizarRangoTiempo();
    avisarCambio();
    return;
  }
  avisarCambio();
  informar('estado-hist', 'Leyendo el catálogo ISC-GEM…');
  try {
    const { eventos, avisos } = await cargarHistorico(zona, magMin);
    if (Historico.solicitud !== solicitud) return;
    Historico.consulta = { zona, magMin, avisos };
    Historico.eventos = eventos;
    Historico.cargados = !avisos.length;
    const n = Historico.eventos.length;
    let msg = `${plural(n, 'sismo histórico', 'sismos históricos')} ISC-GEM con M ≥ ${magMin}`;
    if (n) msg += ` (${new Date(Historico.eventos[0].tiempo).getUTCFullYear()}–${new Date(Historico.eventos[n - 1].tiempo).getUTCFullYear()})`;
    if (avisos.length) msg = 'Resultado parcial. ' + msg + ' (' + avisos.join(', ') + ')';
    informar('estado-hist', msg + '.', !!avisos.length);
    actualizarRangoTiempo();
    avisarCambio();
  } catch (err) {
    if (Historico.solicitud !== solicitud) return;
    Historico.cargando = false;
    avisarCambio();
    console.error(err);
    informar('estado-hist', 'No pude leer el catálogo ISC-GEM. Revisa la conexión e inténtalo otra vez.', true);
  } finally {
    if (Historico.solicitud === solicitud) Historico.cargando = false;
  }
}

enlazarCasilla('lyr-hist', capaHist, () => { if (!Historico.cargados) cargarHistoricos(); });
$('hist-mag').addEventListener('change', () => {
  Historico.cargados = false;
  if ($('lyr-hist').checked) cargarHistoricos();
  actualizarURL();
});
$('perfil-hist').addEventListener('change', () => { actualizarPerfil(); actualizarURL(); });
$('lyr-hist').addEventListener('change', avisarCambio);

function invalidarHistorico() {
  Object.assign(Historico, { solicitud: null, eventos: [], cargados: false, cargando: false, consulta: null });
  informar('estado-hist', mapa.hasLayer(capaHist) ? 'Zona modificada. Actualiza para consultar ISC-GEM.' : '');
  avisarCambio();
}
$('region').addEventListener('change', invalidarHistorico);
mapa.on('moveend', () => { if ($('region').value === 'vista') invalidarHistorico(); });
$('reload').addEventListener('click', () => {
  if (mapa.hasLayer(capaHist) && !Historico.cargados) cargarHistoricos();
});

Ganchos.trasCambio.unshift(dibujarHistoricos);
Ganchos.conjuntos.historicos = () => mapa.hasLayer(capaHist) ? visibles(Historico.eventos) : [];
Ganchos.avisosFM.historicos = () => mapa.hasLayer(capaHist) && Historico.consulta?.avisos.length
  ? 'Catálogo histórico parcial. Se omite el ajuste de frecuencia y magnitud.' : '';
Ganchos.contexto.push(ctx => {
  if (mapa.hasLayer(capaHist)) ctx.historicos = Historico.consulta;
});
Ganchos.exportables.push(() => (mapa.hasLayer(capaHist) ? visibles(Historico.eventos) : []));


// ---------- Línea de tiempo ----------
const Tiempo = { t0: NaN, t1: NaN, reloj: null, pendiente: false };

function tiemposCargados() {
  const listas = [];
  if (mapa.hasLayer(capaSismos)) listas.push(Estado.recientes);
  if (mapa.hasLayer(capaHist)) listas.push(Historico.eventos);
  if (typeof Replicas !== 'undefined' && mapa.hasLayer(capaReplicas)) listas.push(Replicas.eventos);
  if (typeof Mecanismos !== 'undefined' && mapa.hasLayer(capaFM)) listas.push(Mecanismos.usgs, Mecanismos.locales);
  const t = [];
  for (const l of listas) for (const e of l) if (Number.isFinite(e.tiempo)) t.push(e.tiempo);
  return t;
}

function actualizarRangoTiempo() {
  const t = tiemposCargados();
  if (!t.length) { Tiempo.t0 = Tiempo.t1 = NaN; textoTiempo(); return; }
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
  const n = eventosExportar().length;
  $('tiempo-texto').textContent = `Hasta ${fechaCorta(Estado.hasta)}: ${plural(n, 'sismo', 'sismos')} en el mapa.`;
}

function aplicarTiempo() {
  const v = Number($('tiempo').value);
  Estado.hasta = (v >= 1000 || !Number.isFinite(Tiempo.t0)) ? Infinity : Tiempo.t0 + (Tiempo.t1 - Tiempo.t0) * v / 1000;
  dibujarSismos();
  avisarCambio();
  if (!Tiempo.reloj) actualizarURL();
  textoTiempo();
}

function pedirTiempo() {
  if (Tiempo.pendiente) return;
  Tiempo.pendiente = requestAnimationFrame(() => { Tiempo.pendiente = false; aplicarTiempo(); });
}

function detener() {
  clearInterval(Tiempo.reloj);
  Tiempo.reloj = null;
  $('btn-play').textContent = 'Reproducir';
}

function reproducir() {
  if (Tiempo.reloj) { detener(); return; }
  actualizarRangoTiempo();
  if (!Number.isFinite(Tiempo.t0)) { estado('Primero carga sismos para animarlos.', true); return; }
  if (Number($('tiempo').value) >= 1000) $('tiempo').value = 0;
  $('btn-play').textContent = 'Pausar';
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
Ganchos.trasCambio.push(() => {
  if (Tiempo.reloj) return;
  actualizarRangoTiempo();
  if (Number.isFinite(Estado.hasta) && Tiempo.t1 > Tiempo.t0) {
    $('tiempo').value = Math.round(1000 * (Estado.hasta - Tiempo.t0) / (Tiempo.t1 - Tiempo.t0));
  }
});

let inicioHistorico;
Ganchos.alBorrar.push(() => {
  clearTimeout(inicioHistorico);
  detener();
  if (Tiempo.pendiente) cancelAnimationFrame(Tiempo.pendiente);
  Tiempo.pendiente = false;
  $('tiempo').value = 1000;
  if (mapa.hasLayer(capaHist)) mapa.removeLayer(capaHist);
  invalidarHistorico();
});

// ---------- Enlace ----------
Ganchos.estadoURL.push({
  escribir(p) {
    if (Number.isFinite(Estado.hasta)) p.set('hasta', String(Math.floor(Estado.hasta)));
    if ($('lyr-hist').checked) p.set('h', '1');
    if ($('hist-mag').value !== '5') p.set('hm', $('hist-mag').value);
  }
});

(function leerURLHistorico() {
  const hasta = Number(PARAMS.get('hasta'));
  if (PARAMS.get('hasta') && Number.isSafeInteger(hasta) && Number.isFinite(+new Date(hasta))) Estado.hasta = hasta;
  if (PARAMS.has('hm')) $('hist-mag').value = PARAMS.get('hm');
  if (PARAMS.get('h') === '1') {
    $('lyr-hist').checked = true;
    capaHist.addTo(mapa);
    document.addEventListener('DOMContentLoaded', () => { inicioHistorico = setTimeout(cargarHistoricos, 300); });
  }
})();
