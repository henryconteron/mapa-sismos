'use strict';
// Secuencias de réplicas: ventana de Gardner y Knopoff (1974), ley de Omori modificada ajustada
// por máxima verosimilitud (Ogata, 1983), ley de Båth y valor b de las réplicas.

const Replicas = { principal: null, avisoVentana: null, consulta: null, error: false, eventos: [], ajuste: null, candidatos: new Map(), puntos: { tasa: [], acum: [] }, cargando: false };
const capaReplicas = L.layerGroup();
controlCapas.addOverlay(capaReplicas, 'Réplicas analizadas');
const DIA = 86400000;

// ---------- Ventana espacio-temporal ----------
function ventanaGK(M) {
  const L = Math.pow(10, 0.1238 * M + 0.983);
  const T = M >= 6.5 ? Math.pow(10, 0.032 * M + 2.7389) : Math.pow(10, 0.5409 * M - 0.547);
  return { radioKm: L, dias: T };
}

// ---------- Omori modificada ----------
// Integral de (t+c)^-p entre S y T
function integralOmori(S, T, c, p) {
  // La resta de potencias casi iguales pierde precisión cerca de p = 1
  // y en intervalos cortos. Factorizar antes de calcular las diferencias.
  const q = 1 - p;
  const logRazon = Math.log1p((T - S) / (S + c));
  if (q === 0) return logRazon;
  return Math.pow(S + c, q) * Math.expm1(q * logRazon) / q;
}

function logVeroOmori(K, c, p, t, S, T) {
  if (!(K > 0 && c > 0)) return -Infinity;
  let suma = 0;
  for (const ti of t) suma += Math.log(ti + c);
  return t.length * Math.log(K) - p * suma - K * integralOmori(S, T, c, p);
}

// Verosimilitud perfilada: K se despeja (K = N / integral)
function logVeroPerfil(c, p, t, S, T) {
  const A = integralOmori(S, T, c, p);
  if (!(A > 0) || !(c > 0)) return -Infinity;
  return logVeroOmori(t.length / A, c, p, t, S, T);
}

function nelderMead(f, x0, pasos, iter = 400) {
  let s = [x0, ...pasos.map((d, i) => x0.map((v, j) => (j === i ? v + d : v)))].map((x) => ({ x, v: f(x) }));
  for (let k = 0; k < iter; k++) {
    s.sort((a, b) => a.v - b.v);
    const n = x0.length;
    const centro = x0.map((_, j) => s.slice(0, n).reduce((a, q) => a + q.x[j], 0) / n);
    const mezcla = (a, b, t) => a.map((v, j) => v + t * (b[j] - v));
    const r = mezcla(centro, s[n].x, -1), fr = f(r);
    if (fr < s[0].v) {
      const e = mezcla(centro, s[n].x, -2), fe = f(e);
      s[n] = fe < fr ? { x: e, v: fe } : { x: r, v: fr };
    } else if (fr < s[n - 1].v) {
      s[n] = { x: r, v: fr };
    } else {
      const ct = mezcla(centro, s[n].x, 0.5), fc = f(ct);
      if (fc < s[n].v) s[n] = { x: ct, v: fc };
      else s = s.map((q, i) => (i === 0 ? q : { x: mezcla(s[0].x, q.x, 0.5), v: f(mezcla(s[0].x, q.x, 0.5)) }));
    }
    if (Math.abs(s[n].v - s[0].v) < 1e-10) break;
  }
  s.sort((a, b) => a.v - b.v);
  return s[0];
}

function invertir3(m) {
  const [[a, b, c], [d, e, f], [g, h, i]] = m;
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
  const det = a * A + b * B + c * C;
  if (!Number.isFinite(det) || Math.abs(det) < 1e-300) return null;
  return [
    [A / det, -(b * i - c * h) / det, (b * f - c * e) / det],
    [B / det, (a * i - c * g) / det, -(a * f - c * d) / det],
    [C / det, -(a * h - b * g) / det, (a * e - b * d) / det]
  ];
}

// t: tiempos en días desde el sismo principal; [S, T]: intervalo del ajuste
function ajustarOmori(t, S, T) {
  const n = t.length;
  if (n < 10) return null;
  const negativo = ([lc, p]) => {
    if (p < 0.2 || p > 3 || lc < -5 || lc > 2) return 1e12;
    const v = logVeroPerfil(Math.pow(10, lc), p, t, S, T);
    return Number.isFinite(v) ? -v : 1e12;
  };
  let mejor = null;
  for (let lc = -4; lc <= 1.5; lc += 0.25) {
    for (let p = 0.4; p <= 2.2; p += 0.1) {
      const v = negativo([lc, p]);
      if (!mejor || v < mejor.v) mejor = { x: [lc, p], v };
    }
  }
  const opt = nelderMead(negativo, mejor.x, [0.2, 0.05]);
  const c = Math.pow(10, opt.x[0]), p = opt.x[1];
  const K = n / integralOmori(S, T, c, p);
  // Errores estándar: inversa del hessiano numérico de -lnL en (K, c, p)
  const f = (v) => -logVeroOmori(v[0], v[1], v[2], t, S, T);
  const x = [K, c, p], h = x.map((v) => Math.abs(v) * 1e-3 + 1e-6);
  const H = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (let i = 0; i < 3; i++) {
    for (let j = i; j < 3; j++) {
      const desplazar = (di, dj) => { const y = x.slice(); y[i] += di * h[i]; y[j] += dj * h[j]; return f(y); };
      H[i][j] = H[j][i] = (desplazar(1, 1) - desplazar(1, -1) - desplazar(-1, 1) + desplazar(-1, -1)) / (4 * h[i] * h[j]);
    }
  }
  const cov = invertir3(H);
  const err = cov ? cov.map((fila, i) => (fila[i] > 0 ? Math.sqrt(fila[i]) : NaN)) : [NaN, NaN, NaN];
  const enBorde = opt.x[0] <= -4.9 || opt.x[0] >= 1.9 || p <= 0.25 || p >= 2.95;
  return { K, c, p, errK: err[0], errC: err[1], errP: err[2], n, S, T, logL: -opt.v, enBorde };
}

// ---------- Interfaz ----------
Ganchos.popupSismo.push((e) => {
  if (!Number.isFinite(e.mag) || e.mag < 4.5) return '';
  if (!Number.isFinite(e.tiempo)) return '<p class="nota">Falta la fecha para consultar réplicas.</p>';
  const clave = e.id || `${e.tiempo}_${e.lat}_${e.lon}`;
  Replicas.candidatos.set(clave, e);
  return `<p><button class="btn-analizar-replicas" data-clave="${escaparHTML(clave)}">Analizar réplicas</button></p>`;
});

document.addEventListener('click', (ev) => {
  const b = ev.target instanceof Element && ev.target.closest('.btn-analizar-replicas');
  if (!b) return;
  const e = Replicas.candidatos.get(b.dataset.clave);
  if (!e) return;
  mapa.closePopup();
  elegirPrincipal(e);
});

function invalidarReplicas(quitarPrincipal = false) {
  Object.assign(Replicas, { solicitud: null, pendiente: null, avisoVentana: null, consulta: null, eventos: [], ajuste: null, cargando: false, error: false });
  if (quitarPrincipal) Replicas.principal = null;
  capaReplicas.clearLayers();
  actualizarURL();
  redibujarHoja();
}

const camposReplica = ['rep-radio', 'rep-dias', 'rep-mmin'];
for (const id of camposReplica) $(id).addEventListener('input', () => invalidarReplicas());

function ventanaValida([radio, dias, mMin]) {
  return Number.isInteger(radio) && radio >= 1 && radio <= 1000 &&
    Number.isInteger(dias) && dias >= 1 && dias <= 3650 &&
    Number.isInteger(mMin * 10) && mMin >= 0 && mMin <= 7;
}

const reglasVentana = 'Revisa el radio (1 a 1000 km) y los días (1 a 3650), ambos enteros, y la magnitud mínima (0 a 7 en décimas).';

function duracionReplicas(e, q) {
  const dias = (q.fin - e.tiempo) / DIA;
  if (dias >= 1) return Number(dias.toFixed(2)) + (dias === 1 ? ' día' : ' días');
  if (dias >= 1 / 24) return Number((dias * 24).toFixed(2)) + ' horas';
  return Number((dias * 1440).toPrecision(2)) + ' minutos';
}

function elegirPrincipal(e, enFicha, ventana) {
  Replicas.avisoVentana = null;
  Replicas.principal = e;
  const v = ventanaGK(e.mag);
  $('rep-radio').value = Math.round(v.radioKm);
  $('rep-dias').value = Math.round(Math.min(v.dias, 3650));
  if (ventana && ventanaValida(ventana)) camposReplica.forEach((id, i) => { $(id).value = ventana[i]; });
  if (!enFicha) abrirHoja('replicas');
  analizarReplicas();
}

function grandesVisibles() {
  const lista = [];
  for (const k of ['recientes', 'historicos']) {
    if (Ganchos.conjuntos[k]) lista.push(...Ganchos.conjuntos[k]());
  }
  return lista.filter((e) => e.mag >= 5).sort((a, b) => b.mag - a.mag).slice(0, 15);
}

function llenarSelector() {
  const sel = $('rep-principal');
  const lista = grandesVisibles();
  if (Replicas.principal && !lista.includes(Replicas.principal)) lista.unshift(Replicas.principal);
  sel.innerHTML = '<option value="">Elige un sismo de M 5 o más…</option>' + lista.map((e, i) =>
    `<option value="${i}"${e === Replicas.principal ? ' selected' : ''}>M ${fmt(e.mag)} · ${fechaCorta(e.tiempo)} · ${escaparHTML((e.lugar || '').slice(0, 40))}</option>`).join('');
  sel._lista = lista;
}

$('rep-principal').addEventListener('change', (ev) => {
  if (ev.target.value === '') { invalidarReplicas(true); return; }
  const e = ev.target._lista && ev.target._lista[Number(ev.target.value)];
  if (e) elegirPrincipal(e);
});
$('rep-analizar').addEventListener('click', () => analizarReplicas());

async function analizarReplicas() {
  const e = Replicas.principal;
  if (!e) return;
  const valores = camposReplica.map(id => $(id).valueAsNumber);
  if (!ventanaValida(valores)) {
    invalidarReplicas();
    informar('rep-texto', reglasVentana, true);
    return;
  }
  const [radio, dias, mMin] = valores;
  const fin = Math.min(e.tiempo + dias * DIA, Date.now());
  const solicitud = Symbol();
  const pendiente = e.fuente === 'USGS' && e.id ? { id: e.id, ventana: valores } : null;
  Object.assign(Replicas, { solicitud, pendiente, cargando: true, error: false, eventos: [], consulta: null, ajuste: null });
  capaReplicas.clearLayers();
  redibujarHoja();
  try {
    const feats = await consultarUSGS({
      latitude: e.lat.toFixed(4), longitude: e.lon.toFixed(4), maxradiuskm: radio,
      // El inicio del servicio es inclusivo. El primer instante posterior en milisegundos es t + 1.
      starttime: isoSinZona(new Date(e.tiempo + 1)), endtime: isoSinZona(new Date(fin)),
      minmagnitude: mMin, orderby: 'time-asc', limit: TOPE_CATALOGO
    });
    if (solicitud !== Replicas.solicitud) return;
    const evs = [], ids = new Set();
    let descartados = 0;
    for (const f of feats) {
      const r = eventoUSGS(f);
      if (r.id === e.id && e.fuente === 'USGS') continue;
      if (!Number.isFinite(r.tiempo) || r.tiempo <= e.tiempo || r.tiempo > fin ||
          !Number.isFinite(r.mag) || r.mag < mMin || !Number.isFinite(r.lat) || Math.abs(r.lat) > 90 ||
          !Number.isFinite(r.lon) || Math.abs(r.lon) > 180 || distanciaKm(e.lat, e.lon, r.lat, r.lon) > radio ||
          (r.id && ids.has(r.id))) { descartados++; continue; }
      ids.add(r.id);
      evs.push(r);
    }
    Replicas.eventos = evs.sort(ordenarEventos);
    Replicas.consulta = { radio, dias, fin, mMin, tope: feats.length >= TOPE_CATALOGO, descartados, parcial: descartados > 0 };
    calcularReplicas();
    Replicas.pendiente = null;
  } catch (err) {
    if (solicitud !== Replicas.solicitud) return;
    console.error(err);
    Replicas.error = true;
    Replicas.eventos = [];
    Replicas.consulta = null;
    Replicas.ajuste = null;
  }
  Replicas.cargando = false;
  dibujarReplicasMapa();
  redibujarHoja();
  actualizarURL();
}

function calcularReplicas() {
  Replicas.ajuste = null;
  if (Replicas.error || !Replicas.consulta || Replicas.consulta.tope || Replicas.consulta.parcial) return;
  const e = Replicas.principal, evs = Replicas.eventos;
  const fm = estadisticaFM(evs.map((r) => r.mag));
  const mc = fm ? Math.max(fm.mc, Replicas.consulta.mMin || 0) : null;
  // Seleccionar la misma clase de 0,1 que emplea el recuento sobre Mc para b.
  const usadas = fm ? evs.filter((r) => claseMagnitud(r.mag) >= mc - 1e-9) : [];
  const T = (Replicas.consulta.fin - e.tiempo) / DIA;
  const t = usadas.map((r) => (r.tiempo - e.tiempo) / DIA);
  const aj = ajustarOmori(t, 0, T);
  // b solo sobre las réplicas completas
  const b = fm && fm.b ? fm : null;
  Replicas.ajuste = aj ? { ...aj, mc, b: b ? b.b : null, errB: b ? b.errB : null, tiempos: t } : (fm ? { mc, tiempos: t, n: t.length } : null);
}

function dibujarReplicasMapa() {
  capaReplicas.clearLayers();
  const e = Replicas.principal;
  if (!e || Replicas.error) return;
  L.circle([e.lat, e.lon], { radius: Replicas.consulta ? Replicas.consulta.radio * 1000 : 0, color: '#6b3fa0', weight: 1.5, dashArray: '5 5', fill: false, interactive: false }).addTo(capaReplicas);
  for (const r of visibles(Replicas.eventos)) {
    L.circleMarker([r.lat, r.lon], { radius: radioMagnitud(r.mag) * 0.8, color: '#4b2a73', weight: 0.6, fillColor: '#a07cd0', fillOpacity: 0.65 })
      .bindPopup(() => popupSismo(r, 'Réplica')).addTo(capaReplicas);
  }
  L.marker([e.lat, e.lon], { icon: L.divIcon({ className: 'icono-principal', html: '★', iconSize: [22, 22], iconAnchor: [11, 11] }) })
    .bindPopup(() => popupSismo(e, 'Sismo principal')).addTo(capaReplicas);
  if (!mapa.hasLayer(capaReplicas)) capaReplicas.addTo(mapa);
  if (typeof actualizarLeyenda === 'function') actualizarLeyenda();
}

function textoReplicas() {
  const e = Replicas.principal, aj = Replicas.ajuste, q = Replicas.consulta, evs = Replicas.eventos;
  if (Replicas.avisoVentana) return '<p class="status error">' + Replicas.avisoVentana + '</p>';
  if (!e && Replicas.error) return '<p class="status error">No se pudo recuperar el sismo principal del enlace. Recarga para reintentar.</p>';
  if (!e) return '<p>Toca un sismo de M 4.5 o más en el mapa y pulsa «Analizar réplicas», o elige uno de la lista.</p>';
  if (Replicas.error) return '<p class="status error">No se pudo consultar el USGS. Se desconoce el número de réplicas. Vuelve a intentarlo.</p>';
  if (!q) return '';
  const fila = (k, v) => `<tr><td>${k}</td><td>${v}</td></tr>`;
  const gk = ventanaGK(e.mag);
  let h = '<table class="tabla-replicas">';
  h += fila('Sismo principal', `M ${fmt(e.mag)} · ${fechaLocal(e.tiempo)} · ${fmt(e.prof, 0)} km`);
  h += fila('Ventana', `${q.radio} km y ${duracionReplicas(e, q)} de observación, M ≥ ${fmt(q.mMin)} (Gardner y Knopoff sugiere ${Math.round(gk.radioKm)} km y ${Math.round(gk.dias)} días)`);
  h += fila('Réplicas en el catálogo', `${evs.length}${q.tope ? ' (llegué al tope de 20 000; acorta la ventana)' : ''}`);
  if (q.parcial) return h + '</table><p class="status error">Catálogo parcial por ' + q.descartados + ' descartes. Sin ajuste.</p>';
  if (q.tope) return h + '</table><p class="status error">Catálogo parcial. Sin ajuste ni estadísticas de la secuencia.</p>';
  if (evs.length) {
    const mayor = evs.reduce((a, r) => (r.mag > a.mag ? r : a));
    if (mayor.mag >= e.mag) {
      h += fila('Ojo', `hubo un sismo mayor o igual (M ${fmt(mayor.mag)}, ${fechaCorta(mayor.tiempo)}); el que elegiste pudo ser un precursor`);
    } else {
      const dM = e.mag - mayor.mag;
      h += fila('Réplica mayor', `M ${fmt(mayor.mag)} el ${fechaCorta(mayor.tiempo)} · ΔM = ${dM.toFixed(1)} (Båth: típico 1.2)`);
    }
  }
  if (aj && aj.mc != null) h += fila('Completitud usada', `M ≥ ${aj.mc.toFixed(1)} al agrupar en décimas (${aj.tiempos.length} réplicas)`);
  if (aj && aj.K) {
    const cifra = (v, d) => v > 0 && Number(v.toFixed(d)) === 0 ? v.toPrecision(2) : v.toFixed(d);
    const pm = (v, d, k) => `${cifra(v, d)}${Number.isFinite(k) ? ' ± ' + cifra(k, d) : ''}`;
    if (aj.enBorde) h += fila('Omori modificada', `sin ajuste fiable: p o c quedaron en el límite de búsqueda (p = ${aj.p.toFixed(2)}, c = ${aj.c.toPrecision(2)} días). Con estos datos no se puede estimar bien el ajuste.`);
    else h += fila('Omori modificada', `p = ${pm(aj.p, 2, aj.errP)} · c = ${pm(aj.c, aj.c < 0.1 ? 3 : 2, aj.errC)} días · K = ${pm(aj.K, 1, aj.errK)} réplicas · día<sup>p−1</sup>`);
    if (aj.b) h += fila('Valor b', `${aj.b.toFixed(2)} ± ${aj.errB.toFixed(2)} (Aki-Utsu; error de Shi y Bolt)`);
  } else if (aj) {
    h += fila('Omori modificada', 'hacen falta al menos 10 réplicas sobre la completitud para ajustar');
  }
  h += '</table>';
  let notas = 'Selección por distancia y tiempo. Puede incluir sismos independientes y omitir eventos pequeños. ';
  notas += 'Mc es una estimación. El ajuste de Omori usa los datos de esta secuencia y es exploratorio.';
  if (aj && aj.K && aj.c > 1) notas += ' Un valor alto de c puede indicar falta de observaciones tempranas.';
  return h + `<p class="hint">${notas}</p>`;
}

// ---------- Gráficos ----------
const fmtPot = (v) => {
  const x = Math.pow(10, v);
  return x >= 100 ? String(Math.round(x)) : x >= 1 ? String(+x.toPrecision(2)) : String(+x.toPrecision(1));
};

function graficoTasaReplicas(lienzo) {
  const { ctx, w, h } = prepararLienzo(lienzo);
  if (Replicas.error || Replicas.cargando || Replicas.consulta?.tope || Replicas.consulta?.parcial) {
    return mensajeVacio(ctx, w, h, Replicas.cargando ? 'Consultando…' : 'Sin ajuste disponible');
  }
  const aj = Replicas.ajuste;
  if (!aj || !aj.tiempos || aj.tiempos.length < 3) return mensajeVacio(ctx, w, h, 'Sin réplicas suficientes');
  const t = aj.tiempos, T = (Replicas.consulta.fin - Replicas.principal.tiempo) / DIA;
  const tMin = Math.min(...t);
  const l1 = Math.log10(T);
  const l0 = Math.min(Math.floor(Math.log10(tMin) * 2) / 2, l1 - 0.1);
  const nBins = Math.max(5, Math.min(25, Math.round((l1 - l0) * 5)));
  const bins = [];
  for (let i = 0; i < nBins; i++) {
    const a = i === 0 ? Math.min(tMin, Math.pow(10, l0)) : Math.pow(10, l0 + (l1 - l0) * i / nBins);
    const ultimo = i === nBins - 1;
    const b = ultimo ? T : Math.pow(10, l0 + (l1 - l0) * (i + 1) / nBins);
    const n = t.filter((v) => v >= a && (ultimo ? v <= b : v < b)).length;
    if (n) bins.push({ tm: Math.sqrt(a * b), r: n / (b - a), n, a, b });
  }
  if (!bins.length) return mensajeVacio(ctx, w, h, 'Sin datos en estos intervalos');
  const rs = bins.map((q) => q.r);
  let y0 = Math.floor(Math.log10(Math.min(...rs))) - 0.2, y1 = Math.ceil(Math.log10(Math.max(...rs)) + 0.2);
  if (aj.K && !aj.enBorde) {
    y1 = Math.max(y1, Math.log10(aj.K / Math.pow(Math.pow(10, l0) + aj.c, aj.p)));
    y0 = Math.min(y0, Math.log10(aj.K / Math.pow(T + aj.c, aj.p)));
  }
  const marcas = (a, b) => { const m = []; for (let v = Math.ceil(a); v <= b; v++) m.push(v); return m.length >= 2 ? m : [a, b]; };
  const { tx, ty, area } = ejes(ctx, w, h, l0, l1, y0, y1, {
    marcasX: marcas(l0, l1), formatoX: fmtPot, marcasY: marcas(y0, y1), formatoY: fmtPot,
    etiquetaX: 'Días desde el sismo principal (log)', etiquetaY: 'Réplicas por día (log)'
  });
  const salida = [];
  for (const q of bins) {
    const x = tx(Math.log10(q.tm)), y = ty(Math.log10(q.r));
    punto(ctx, x, y, 3.5, '#a07cd0');
    salida.push({ x, y, texto: `${q.n} réplicas entre ${fmtPot(Math.log10(q.a))} y ${fmtPot(Math.log10(q.b))} días · ${q.r.toPrecision(2)} por día` });
  }
  if (aj.K && !aj.enBorde) {
    ctx.save();
    ctx.beginPath(); ctx.rect(area.x, area.y, area.w, area.h); ctx.clip();
    ctx.beginPath();
    for (let i = 0; i <= 100; i++) {
      const l = l0 + (l1 - l0) * i / 100;
      const x = tx(l), y = ty(Math.log10(aj.K / Math.pow(Math.pow(10, l) + aj.c, aj.p)));
      if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
    }
    ctx.strokeStyle = '#d7191c'; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.restore();
    ctx.fillStyle = '#d7191c'; ctx.textAlign = 'right'; ctx.textBaseline = 'top';
    ctx.fillText(`Omori: p = ${aj.p.toFixed(2)}, c = ${aj.c.toPrecision(2)} d`, area.x + area.w - 6, area.y + 4);
  }
  return salida;
}

function graficoAcumReplicas(lienzo) {
  const { ctx, w, h } = prepararLienzo(lienzo);
  if (Replicas.error || Replicas.cargando || Replicas.consulta?.tope || Replicas.consulta?.parcial) {
    return mensajeVacio(ctx, w, h, Replicas.cargando ? 'Consultando…' : 'Sin ajuste disponible');
  }
  const aj = Replicas.ajuste;
  if (!aj || !aj.tiempos || aj.tiempos.length < 2) return mensajeVacio(ctx, w, h, 'Sin réplicas suficientes');
  const t = aj.tiempos.slice().sort((a, b) => a - b), T = (Replicas.consulta.fin - Replicas.principal.tiempo) / DIA;
  const { tx, ty, area } = ejes(ctx, w, h, 0, T, 0, t.length * 1.08, {
    etiquetaX: 'Días desde el sismo principal', etiquetaY: 'Réplicas acumuladas'
  });
  ctx.beginPath(); ctx.moveTo(tx(0), ty(0));
  const salida = [];
  t.forEach((v, i) => { ctx.lineTo(tx(v), ty(i)); ctx.lineTo(tx(v), ty(i + 1)); });
  ctx.lineTo(tx(T), ty(t.length));
  ctx.strokeStyle = '#4b2a73'; ctx.lineWidth = 1.6; ctx.stroke();
  const paso = Math.max(1, Math.floor(t.length / 60));
  for (let i = 0; i < t.length; i += paso) salida.push({ x: tx(t[i]), y: ty(i + 1), texto: `${i + 1} réplicas al día ${t[i].toFixed(t[i] < 1 ? 2 : 1)}` });
  if (aj.K && !aj.enBorde) {
    ctx.save(); ctx.beginPath(); ctx.rect(area.x, area.y, area.w, area.h); ctx.clip();
    ctx.beginPath();
    for (let i = 0; i <= 120; i++) {
      const s = T * Math.pow(i / 120, 2);
      const y = ty(aj.K * integralOmori(0, s, aj.c, aj.p));
      if (i) ctx.lineTo(tx(s), y); else ctx.moveTo(tx(s), y);
    }
    ctx.strokeStyle = '#d7191c'; ctx.setLineDash([5, 4]); ctx.stroke(); ctx.setLineDash([]);
    ctx.restore();
  }
  return salida;
}

Ganchos.pestañas.replicas = () => {
  llenarSelector();
  $('rep-texto').innerHTML = Replicas.cargando ? 'Pidiendo réplicas al USGS…' : textoReplicas();
  Replicas.puntos.tasa = graficoTasaReplicas($('g-rep-tasa'));
  Replicas.puntos.acum = graficoAcumReplicas($('g-rep-acum'));
};
activarDetalle($('g-rep-tasa'), () => Replicas.puntos.tasa);
activarDetalle($('g-rep-acum'), () => Replicas.puntos.acum);

Ganchos.conjuntos.replicas = () => mapa.hasLayer(capaReplicas) ? visibles(Replicas.eventos) : [];
Ganchos.trasCambio.push(() => {
  if (mapa.hasLayer(capaReplicas) && !Replicas.cargando) dibujarReplicasMapa();
});
Ganchos.contexto.push(ctx => {
  if (mapa.hasLayer(capaReplicas) && Replicas.consulta) {
    ctx.replicas = { ...Replicas.consulta, principal: Replicas.principal.id };
  }
});
Ganchos.avisosFM.replicas = () => {
  if (Replicas.cargando) return 'Consultando réplicas…';
  if (Replicas.error) return 'Falló la consulta de réplicas.';
  if (Replicas.consulta?.tope || Replicas.consulta?.parcial) return 'Catálogo parcial. Acorta la ventana para estimar Mc y b.';
  return '';
};
Ganchos.exportables.push(Ganchos.conjuntos.replicas);
Ganchos.estadoURL.push({
  escribir(p) {
    // Mantener la selección del enlace durante ambas peticiones y ante un fallo.
    if (Replicas.pendiente) {
      p.set('rp', Replicas.pendiente.id);
      if (Replicas.pendiente.ventana) p.set('rv', Replicas.pendiente.ventana.join(','));
      return;
    }
    const q = Replicas.consulta;
    if (q && mapa.hasLayer(capaReplicas) && Replicas.principal?.id && Replicas.principal.fuente === 'USGS') {
      p.set('rp', Replicas.principal.id);
      p.set('rv', [q.radio, q.dias, q.mMin].join(','));
    }
  }
});

(function leerURLReplicas() {
  const id = PARAMS.get('rp');
  const ventana = (PARAMS.get('rv') || '').split(',').map(v => /^\d+(?:\.\d+)?$/.test(v) ? Number(v) : NaN);
  if (!id || !/^[A-Za-z0-9_-]{4,40}$/.test(id)) return;
  if (PARAMS.has('rv') && (ventana.length !== 3 || !ventanaValida(ventana))) {
    Replicas.avisoVentana = 'Ventana de réplicas inválida en el enlace. ' + reglasVentana + ' Vuelve a elegir el sismo.';
    return;
  }
  const revision = Symbol();
  const pendiente = { id, ventana: PARAMS.has('rv') ? ventana : null };
  Object.assign(Replicas, { solicitud: revision, pendiente, cargando: true });
  document.addEventListener('DOMContentLoaded', async () => {
    if (revision !== Replicas.solicitud) return;
    try {
      const e = eventoUSGS(await pedirJSON(USGS_FDSN + new URLSearchParams({ format: 'geojson', eventid: id })));
      if (revision !== Replicas.solicitud) return;
      if (!e.id || ![e.lat, e.lon, e.tiempo, e.mag].every(Number.isFinite) ||
          Math.abs(e.lat) > 90 || Math.abs(e.lon) > 180 || !Number.isFinite(+new Date(e.tiempo))) {
        throw new Error('Sismo principal incompleto');
      }
      elegirPrincipal(e, true, pendiente.ventana);
    } catch (err) {
      if (revision !== Replicas.solicitud) return;
      Replicas.cargando = false;
      Replicas.error = true;
      redibujarHoja();
    }
  });
})();
