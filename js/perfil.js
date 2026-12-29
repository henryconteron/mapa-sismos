'use strict';
// Perfil de profundidad (corte A-B con franja) y cercanía de los sismos a las trazas de falla.

const Perfil = { A: null, B: null, trazando: false, resultado: null, relieve: null, claveRelieve: null };
const capaPerfil = L.layerGroup().addTo(mapa);

let ultimoAncho = 20;
let avisoAncho = '';
let avisoTrazo = '';
function anchoValido(w) { return Number.isInteger(w) && w >= 1 && w <= 200; }
function anchoPerfil() {
  const w = $('perfil-ancho').valueAsNumber;
  return anchoValido(w) ? w : ultimoAncho;
}
function confirmarAncho(w) {
  if (anchoValido(w)) {
    ultimoAncho = w;
    avisoAncho = '';
  } else {
    avisoAncho = `Usa un ancho entero de 1 a 200 km por lado. Se conservan ${ultimoAncho} km.`;
  }
  $('perfil-ancho').value = ultimoAncho;
}

function eventosParaPerfil() {
  return combinarCapas(Ganchos.conjuntos.recientes(),
    $('perfil-hist').checked ? Ganchos.conjuntos.historicos() : []);
}

function estadoCatalogosPerfil() {
  const rec = mapa.hasLayer(capaSismos);
  const hist = $('perfil-hist').checked && mapa.hasLayer(capaHist);
  const avisos = [];
  if (rec) {
    const { aviso } = estadoProximidad();
    if (aviso) avisos.push(aviso);
  }
  if (hist) {
    if (!Historico.consulta) avisos.push(Historico.cargando ? 'Consultando históricos…' : 'Total histórico desconocido.');
    else if (Historico.consulta.avisos?.length) avisos.push('Catálogo histórico parcial.');
  }
  if (!rec && !hist) avisos.push('La capa de sismos recientes está oculta. No hay otra capa sísmica incluida.');
  const incompleto = (rec && (!Estado.filtros || Estado.parcial)) ||
    (hist && (!Historico.consulta || Historico.consulta.avisos?.length > 0));
  return { aviso: avisos.join(' '), incompleto, activo: rec || hist };
}

Ganchos.avisosFM.perfil = () => {
  const estado = estadoCatalogosPerfil();
  return estado.incompleto ? estado.aviso + ' Se omite el ajuste de frecuencia y magnitud.' : '';
};

function marcaAB(letra, ll) {
  const m = L.marker(ll, {
    draggable: true, keyboard: false,
    icon: L.divIcon({ className: 'marca-ab', html: letra, iconSize: [20, 20] })
  });
  m.on('dragend', () => {
    const p = m.getLatLng();
    Perfil[letra] = { lat: p.lat, lon: p.lng };
    actualizarPerfil();
  });
  return m;
}

function dibujarPerfilEnMapa() {
  capaPerfil.clearLayers();
  if (!Perfil.A) return;
  marcaAB('A', [Perfil.A.lat, Perfil.A.lon]).addTo(capaPerfil);
  if (!Perfil.B) return;
  marcaAB('B', [Perfil.B.lat, Perfil.B.lon]).addTo(capaPerfil);
  if (Perfil.resultado) {
    L.polygon(Perfil.resultado.franja, { color: '#1d232a', weight: 1, dashArray: '4 4', fillOpacity: 0.06, interactive: false }).addTo(capaPerfil);
  }
  L.polyline([[Perfil.A.lat, Perfil.A.lon], [Perfil.B.lat, Perfil.B.lon]], { color: '#1d232a', weight: 2.5, interactive: false }).addTo(capaPerfil);
}

function textoPerfil() {
  const r = Perfil.resultado;
  if (!r) {
    const pista = Perfil.trazando
      ? (Perfil.A ? 'Ahora toca el punto B.' : 'Toca el punto A en el mapa.')
      : 'Toca "Trazar en el mapa" y luego dos puntos (A y B). Puedes arrastrarlos después.';
    $('perfil-texto').textContent = [avisoTrazo, avisoAncho, pista].filter(Boolean).join(' ');
    return;
  }
  const nombres = r.cruces.slice().sort((a, b) => a.along - b.along)
    .map(c => c.nombre + ' (km ' + c.along.toFixed(1) + ')');
  const { aviso, activo, incompleto } = estadoCatalogosPerfil();
  const cantidad = !activo || (incompleto && !r.dentro.length) ? ''
    : ' con ' + plural(r.dentro.length, 'sismo', 'sismos') + (incompleto ? ' en los datos disponibles' : '');
  let t = [avisoAncho, aviso, `Perfil de ${r.longitud.toFixed(0)} km${cantidad} a ±${r.semiancho} km de la línea.`]
    .filter(Boolean).join(' ');
  t += nombres.length ? ` Cruza en superficie: ${nombres.join(', ')}.` : ' No cruza trazas de falla cargadas.';
  if (r.volcanes && r.volcanes.length) t += ` Volcanes en la franja: ${[...r.volcanes].sort((p, q) => p.along - q.along).map((p) => p.v.nombre).join(', ')}.`;
  t += ' Las profundidades de catálogos globales pueden tener errores de varios km, sobre todo en sismos pequeños.';
  if (Perfil.relieve && Perfil.relieve.estado === 'ok') t += ' Relieve: SRTM y GMTED2010 (USGS). Cada panel indica su exageración vertical: con exageración distinta de 1, los buzamientos aparentes no son los reales.';
  $('perfil-texto').textContent = t;
}

// Sismos, cruces con fallas y, si están activas, otras capas que van en el perfil
function calcularTodoPerfil() {
  const r = calcularPerfil(Perfil.A, Perfil.B, anchoPerfil(), eventosParaPerfil(), Estado.indice);
  if (!r) return r;
  r.volcanes = typeof volcanesEnPerfil === 'function' ? volcanesEnPerfil(Perfil.A, Perfil.B, anchoPerfil()) : [];
  r.slab = typeof slabEnPerfil === 'function' ? slabEnPerfil(Perfil.A, Perfil.B, r.longitud) : null;
  return r;
}

// Pide el relieve solo cuando cambian A o B
function pedirRelieve() {
  if (Perfil.A && Perfil.B && Perfil.resultado && panelAbierto() !== 'perfil') return; // se pide al abrir la sección
  if (!Perfil.A || !Perfil.B || !Perfil.resultado) {
    Perfil.relieve = null; Perfil.claveRelieve = null;
    return;
  }
  const clave = [Perfil.A.lat, Perfil.A.lon, Perfil.B.lat, Perfil.B.lon].join(',');
  if (clave === Perfil.claveRelieve && Perfil.relieve && Perfil.relieve.estado !== 'error') return;
  Perfil.claveRelieve = clave;
  Perfil.relieve = { estado: 'cargando' };
  relievePerfil(Perfil.A, Perfil.B, Perfil.resultado.longitud)
    .catch(() => null)
    .then((r) => {
      if (Perfil.claveRelieve !== clave) return;
      Perfil.relieve = r ? { estado: 'ok', ...r } : { estado: 'error' };
      redibujarHoja();
    });
}

function actualizarPerfil() {
  Perfil.resultado = (Perfil.A && Perfil.B) ? calcularTodoPerfil() : null;
  pedirRelieve();
  dibujarPerfilEnMapa();
  redibujarHoja();
  actualizarURL();
}

function iniciarTrazo() {
  avisoTrazo = '';
  Perfil.trazando = true;
  Perfil.A = Perfil.B = null;
  Perfil.resultado = null;
  capaPerfil.clearLayers();
  $('map').classList.add('trazando');
  $('perfil-trazar').classList.add('activo');
  estado('Perfil: toca el punto A en el mapa.');
  actualizarPerfil();
  escribirURL();
}

function terminarTrazo() {
  Perfil.trazando = false;
  $('map').classList.remove('trazando');
  $('perfil-trazar').classList.remove('activo');
}

mapa.on('click', (ev) => {
  if (!Perfil.trazando) return;
  setTimeout(() => mapa.closePopup(), 0);
  const p = { lat: ev.latlng.lat, lon: ev.latlng.lng };
  if (!Perfil.A) {
    Perfil.A = p;
    dibujarPerfilEnMapa();
    estado('Perfil: ahora toca el punto B.');
    textoPerfil();
    return;
  }
  Perfil.B = p;
  terminarTrazo();
  estado('Perfil listo. Arrastra A o B para ajustarlo.');
  actualizarPerfil();
});

function borrarPerfil() {
  avisoTrazo = '';
  avisoAncho = '';
  terminarTrazo();
  Perfil.A = Perfil.B = null;
  Perfil.resultado = null;
  pedirRelieve();
  capaPerfil.clearLayers();
  redibujarHoja();
  actualizarURL();
}

Ganchos.pestañas.perfil = () => {
  Hoja.puntos.perfil = graficoPerfil($('g-perfil'), Perfil.resultado, Perfil.relieve);
  textoPerfil();
};
Ganchos.conjuntos.perfil = () => (Perfil.resultado ? Perfil.resultado.dentro.map((p) => p.e) : []);
activarDetalle($('g-perfil'), () => Hoja.puntos.perfil, abrirEvento);

// Si cambian los sismos o las fallas, se recalcula el perfil
const recalcularPerfil = () => {
  if (!Perfil.A || !Perfil.B) return;
  Perfil.resultado = calcularTodoPerfil();
  pedirRelieve();
  dibujarPerfilEnMapa();
};
Ganchos.trasCambio.unshift(recalcularPerfil);
Ganchos.trasFallas.push(() => { recalcularPerfil(); redibujarHoja(); });

$('perfil-trazar').addEventListener('click', iniciarTrazo);
$('perfil-borrar').addEventListener('click', borrarPerfil);
$('perfil-ancho').addEventListener('change', () => {
  confirmarAncho($('perfil-ancho').valueAsNumber);
  actualizarPerfil();
});

// ---------- Cercanía a fallas ----------
let ultimoRadio = 10;
let avisoRadio = '';
function radioValido(r) { return Number.isInteger(r) && r >= 1 && r <= 100; }
function radioFallas() {
  const valor = $('fallas-radio').valueAsNumber;
  return radioValido(valor) ? valor : ultimoRadio;
}
function confirmarRadio(valor) {
  if (radioValido(valor)) {
    ultimoRadio = valor;
    avisoRadio = '';
  } else {
    avisoRadio = `Usa una distancia entera de 1 a 100 km. Se conserva el valor de ${ultimoRadio} km.`;
  }
  $('fallas-radio').value = ultimoRadio;
}

function sismosCercaDeFalla(entrada, eventos, radio) {
  const [a, b, c, d] = entrada.bbox;
  const salida = [];
  for (const e of eventos) {
    const [x, y] = PROY.aKm(e.lat, e.lon);
    if (x < a - radio || x > c + radio || y < b - radio || y > d + radio) continue;
    if (distanciaAFalla(entrada, x, y) <= radio) salida.push(e);
  }
  return salida;
}

function magMax(lista) {
  const m = lista.map((e) => e.mag).filter(Number.isFinite);
  return m.length ? Math.max(...m) : NaN;
}

function mediana(v) {
  const s = v.filter(Number.isFinite).sort((p, q) => p - q);
  if (!s.length) return NaN;
  const k = Math.floor(s.length / 2);
  return s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2;
}

const NOTA_CERCANIA = 'Es cercanía del epicentro a la traza en superficie, no atribución del sismo a la falla.';

Ganchos.popupSismo.push((e) => {
  if (!Estado.indice.fallas.length) return '';
  const cerca = fallasCercanas(Estado.indice, e.lat, e.lon, 50);
  if (!cerca.length) return '<p class="nota">No hay trazas de falla cargadas a menos de 50 km del epicentro.</p>';
  return `<p class="nota">Traza de falla más cercana: <b>${escaparHTML(cerca[0].falla.nombre)}</b> a ${cerca[0].dist.toFixed(1)} km. ${NOTA_CERCANIA}</p>`;
});

Ganchos.popupFalla.push((entrada) => {
  const r = radioFallas();
  const estado = estadoProximidad();
  const nota = estado.aviso ? `<p class="nota">${escaparHTML(estado.aviso)}</p>` : '';
  if (!estado.disponible) return nota;
  const lista = sismosCercaDeFalla(entrada, Ganchos.conjuntos.recientes(), r);
  if (!lista.length && Estado.parcial) return nota + `<p class="nota">Sin registros visibles a ≤ ${r} km de esta traza.</p>`;
  if (!lista.length) return nota + `<p class="nota">Ningún sismo reciente cargado tiene su epicentro a ≤ ${r} km de esta traza.</p>`;
  return nota + `<p class="nota">${plural(lista.length, 'sismo reciente', 'sismos recientes')} con epicentro a ≤ ${r} km de esta traza (M máx ${fmt(magMax(lista))}). ${NOTA_CERCANIA}</p>`;
});

let resaltada = null;
function resaltarFalla(entrada) {
  if (!entrada.capa) return;
  if (resaltada && resaltada.capa.setStyle) resaltada.capa.setStyle(resaltada.estilo);
  const o = entrada.capa.options || {};
  const estiloOriginal = { color: o.color, weight: o.weight };
  resaltada = { capa: entrada.capa, estilo: estiloOriginal };
  if (entrada.capa.setStyle) entrada.capa.setStyle({ color: '#ffbf00', weight: 6 });
  if (entrada.capa.bringToFront) entrada.capa.bringToFront();
  if (entrada.capa.getBounds) mapa.fitBounds(entrada.capa.getBounds(), { maxZoom: 11, padding: [40, 40] });
  entrada.capa.openPopup();
}

let filasFallas = [];
function dibujarTablaFallas() {
  const r = radioFallas();
  if (!Estado.indice.fallas.length) { $('fallas-tabla').innerHTML = '<p class="hint">Las trazas de falla aún no se cargan.</p>'; return; }
  const estado = estadoProximidad();
  const nota = [avisoRadio, estado.aviso].filter(Boolean)
    .map(t => `<p class="hint">${escaparHTML(t)}</p>`).join('');
  if (!estado.disponible) {
    filasFallas = [];
    $('fallas-tabla').innerHTML = nota;
    return;
  }
  const conteo = conteoPorFalla(Estado.indice, Ganchos.conjuntos.recientes(), r);
  filasFallas = conteo.slice(0, 30);
  if (!filasFallas.length) {
    $('fallas-tabla').innerHTML = nota + (Estado.parcial
      ? `<p class="hint">Sin registros visibles a ≤ ${r} km de una traza.</p>`
      : `<p class="hint">Ningún sismo reciente cargado cae a ≤ ${r} km de una traza.</p>`);
    return;
  }
  const filas = filasFallas.map((c, i) => {
    const id = c.falla.props.catalog_id ? ` <span class="hint">(${escaparHTML(c.falla.props.catalog_id)})</span>` : '';
    return `<tr><td>${escaparHTML(c.falla.nombre)}${id}</td><td class="num">${c.eventos.length}</td>` +
      `<td class="num">${fmt(magMax(c.eventos))}</td><td class="num">${fmt(mediana(c.eventos.map((e) => e.prof)), 0)}</td>` +
      `<td><button data-i="${i}">Ver</button></td></tr>`;
  }).join('');
  $('fallas-tabla').innerHTML = nota + `<table class="tabla-fallas"><thead><tr><th>Traza</th><th>Sismos</th><th>M máx</th><th>Prof. mediana (km)</th><th></th></tr></thead><tbody>${filas}</tbody></table>` +
    (conteo.length > filasFallas.length ? `<p class="hint">Se muestran 30 de ${conteo.length} trazas.</p>` : '');
}
$('fallas-tabla').addEventListener('click', (ev) => {
  const i = ev.target.dataset && ev.target.dataset.i;
  if (i !== undefined && filasFallas[i]) resaltarFalla(filasFallas[i].falla);
});

Ganchos.pestañas.fallas = dibujarTablaFallas;
function actualizarRadio() {
  dibujarTablaFallas();
  refrescarProximidad();
  actualizarURL();
}
$('fallas-calcular').addEventListener('click', () => {
  const valor = $('fallas-radio').valueAsNumber;
  if (valor !== ultimoRadio) confirmarRadio(valor);
  actualizarRadio();
});
$('fallas-radio').addEventListener('change', () => {
  confirmarRadio($('fallas-radio').valueAsNumber);
  actualizarRadio();
});

// ---------- Enlace ----------
Ganchos.estadoURL.push({
  escribir(p) {
    if (!$('perfil-hist').checked) p.set('ph', '0');
    if (Perfil.A && Perfil.B) {
      p.set('pf', [Perfil.A.lat, Perfil.A.lon, Perfil.B.lat, Perfil.B.lon].join(',') + ',' + anchoPerfil());
    }
    if (radioFallas() !== 10) p.set('fr', radioFallas());
  }
});

(function leerURLPerfil() {
  $('perfil-hist').checked = PARAMS.get('ph') !== '0';
  const v = (PARAMS.get('pf') || '').split(',').map(numero);
  if (PARAMS.has('pf')) {
    const valido = (v.length === 4 || v.length === 5) &&
      v.slice(0, 4).every((x, i) => Number.isFinite(x) && Math.abs(x) <= (i % 2 ? 180 : 90));
    const A = { lat: v[0], lon: v[1] }, B = { lat: v[2], lon: v[3] };
    if (valido && calcularPerfil(A, B, 20, [], { fallas: [] })) {
      Perfil.A = A;
      Perfil.B = B;
      if (v.length === 5) confirmarAncho(v[4]);
      dibujarPerfilEnMapa();
    } else {
      avisoTrazo = 'El perfil del enlace necesita dos coordenadas válidas y separadas.';
    }
  }
  const fr = numero(PARAMS.get('fr'));
  if (PARAMS.has('fr')) confirmarRadio(fr);
})();
