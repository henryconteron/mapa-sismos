'use strict';
// Gráficos en <canvas> sin librerías externas.

const detallesLienzo = new WeakMap();

function prepararLienzo(lienzo) {
  // Las listas de puntos se asignan al terminar de dibujar cada gráfico.
  const detalle = detallesLienzo.get(lienzo);
  if (detalle) {
    detalle.vacio = '';
    queueMicrotask(detalle.sincronizar);
  }
  const ratio = window.devicePixelRatio || 1;
  const w = lienzo.clientWidth || 600;
  const h = lienzo.clientHeight || 260;
  lienzo.width = Math.round(w * ratio);
  lienzo.height = Math.round(h * ratio);
  const ctx = lienzo.getContext('2d');
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, w, h);
  ctx.font = '11px system-ui, sans-serif';
  return { ctx, w, h };
}

function marcasBonitas(min, max, n = 5) {
  if (!(max > min)) { max = min + 1; }
  const paso0 = (max - min) / n;
  const pot = Math.pow(10, Math.floor(Math.log10(paso0)));
  const paso = [1, 2, 2.5, 5, 10].map((k) => k * pot).find((p) => p >= paso0) || 10 * pot;
  const marcas = [];
  for (let v = Math.ceil(min / paso) * paso; v <= max + 1e-9; v += paso) marcas.push(+v.toPrecision(12));
  return marcas;
}

// Crea un sistema de ejes y devuelve funciones de transformación
function ejes(ctx, w, h, x0, x1, y0, y1, op = {}) {
  const m = { izq: 52, der: 14, arr: op.arriba ?? 12, aba: 34 };
  const ancho = w - m.izq - m.der, alto = op.alto ?? (h - m.arr - m.aba);
  const tx = (v) => m.izq + ((v - x0) / (x1 - x0)) * ancho;
  const ty = op.invertirY
    ? (v) => m.arr + ((v - y0) / (y1 - y0)) * alto
    : (v) => m.arr + alto - ((v - y0) / (y1 - y0)) * alto;

  ctx.strokeStyle = '#ccd3d9';
  ctx.fillStyle = '#4a5560';
  ctx.lineWidth = 1;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  const marcasX = op.marcasX || marcasBonitas(x0, x1, Math.max(3, Math.floor(ancho / 90)));
  for (const v of marcasX) {
    const x = tx(v);
    if (x < m.izq - 1 || x > m.izq + ancho + 1) continue;
    ctx.beginPath(); ctx.moveTo(x, m.arr); ctx.lineTo(x, m.arr + alto); ctx.stroke();
    if (!op.sinTextoX) ctx.fillText(op.formatoX ? op.formatoX(v) : String(v), x, m.arr + alto + 4);
  }
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  const marcasY = op.marcasY || marcasBonitas(y0, y1, Math.max(3, Math.floor(alto / 40)));
  for (const v of marcasY) {
    const y = ty(v);
    if (y < m.arr - 1 || y > m.arr + alto + 1) continue;
    ctx.beginPath(); ctx.moveTo(m.izq, y); ctx.lineTo(m.izq + ancho, y); ctx.stroke();
    ctx.fillText(op.formatoY ? op.formatoY(v) : String(v), m.izq - 4, y);
  }
  ctx.strokeStyle = '#4a5560';
  ctx.strokeRect(m.izq, m.arr, ancho, alto);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  if (op.etiquetaX) ctx.fillText(op.etiquetaX, m.izq + ancho / 2, h - 2);
  if (op.etiquetaY) {
    ctx.save();
    ctx.translate(11, m.arr + alto / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.textBaseline = 'middle';
    ctx.fillText(op.etiquetaY, 0, 0);
    ctx.restore();
  }
  return { tx, ty, area: { x: m.izq, y: m.arr, w: ancho, h: alto } };
}

function marcasFecha(t0, t1) {
  const dias = (t1 - t0) / 86400000;
  const formato = dias > 3 * 365
    ? (v) => String(new Date(v).getUTCFullYear())
    : (v) => fechaCorta(v);
  return { marcasX: marcasBonitas(t0, t1, 4), formatoX: formato };
}

function mensajeVacio(ctx, w, h, texto) {
  const detalle = detallesLienzo.get(ctx.canvas);
  if (detalle) detalle.vacio = texto;
  ctx.fillStyle = '#5f6b75';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(texto, w / 2, h / 2);
  return [];
}

function punto(ctx, x, y, r, relleno) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, 2 * Math.PI);
  ctx.fillStyle = relleno;
  ctx.fill();
  ctx.lineWidth = 0.6;
  ctx.strokeStyle = '#222';
  ctx.stroke();
}

function textoEvento(e) {
  return `M ${fmt(e.mag)} · ${fmt(e.prof, 0)} km · ${fechaLocal(e.tiempo)}`;
}

// Cada función devuelve [{x, y, texto, evento}] para mostrar detalles al pasar el cursor
function graficoMagTiempo(lienzo, eventos) {
  const { ctx, w, h } = prepararLienzo(lienzo);
  const ev = eventos.filter((e) => Number.isFinite(e.mag));
  if (!ev.length) return mensajeVacio(ctx, w, h, 'Sin sismos cargados');
  const t0 = Math.min(...ev.map((e) => e.tiempo)), t1 = Math.max(...ev.map((e) => e.tiempo));
  const mMin = Math.floor(Math.min(...ev.map((e) => e.mag))), mMax = Math.ceil(Math.max(...ev.map((e) => e.mag)));
  const pad = (t1 - t0) * 0.02 || 3600000;
  const { tx, ty } = ejes(ctx, w, h, t0 - pad, t1 + pad, mMin, mMax + 0.2,
    { ...marcasFecha(t0, t1), etiquetaY: 'Magnitud', etiquetaX: 'Tiempo (hora de Ecuador)' });
  const salida = [];
  for (const e of [...ev].sort((a, b) => b.mag - a.mag)) {
    const x = tx(e.tiempo), y = ty(e.mag);
    punto(ctx, x, y, Math.max(2, radioMagnitud(e.mag) / 2.2), colorProfundidad(e.prof));
    salida.push({ x, y, texto: textoEvento(e), evento: e });
  }
  return salida;
}

function graficoAcumulado(lienzo, eventos) {
  const { ctx, w, h } = prepararLienzo(lienzo);
  const ev = [...eventos].sort((a, b) => a.tiempo - b.tiempo);
  if (!ev.length) return mensajeVacio(ctx, w, h, 'Sin sismos cargados');
  const t0 = ev[0].tiempo, t1 = ev[ev.length - 1].tiempo;
  const { tx, ty } = ejes(ctx, w, h, t0, t1 + 1, 0, ev.length,
    { ...marcasFecha(t0, t1), etiquetaY: 'Número acumulado', etiquetaX: 'Tiempo (hora de Ecuador)' });
  ctx.beginPath();
  ctx.moveTo(tx(t0), ty(0));
  ev.forEach((e, i) => { ctx.lineTo(tx(e.tiempo), ty(i)); ctx.lineTo(tx(e.tiempo), ty(i + 1)); });
  ctx.strokeStyle = '#0b5cad';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  return ev.map((e, i) => ({ x: tx(e.tiempo), y: ty(i + 1), texto: `${plural(i + 1, 'sismo', 'sismos')} al ${fechaLocal(e.tiempo)}`, evento: e }));
}

function graficoFM(lienzo, eventos) {
  const { ctx, w, h } = prepararLienzo(lienzo);
  const est = estadisticaFM(eventos.map((e) => e.mag));
  if (!est) { mensajeVacio(ctx, w, h, 'Se necesitan al menos 2 sismos con magnitud'); return { puntos: [], est: null }; }
  const mags = est.acumulada.map((p) => p[0]);
  const m0 = Math.min(...mags), m1 = Math.max(...mags);
  const nMax = Math.max(...est.acumulada.map((p) => p[1]));
  const yMax = Math.ceil(Math.log10(nMax) + 0.1);
  const { tx, ty } = ejes(ctx, w, h, m0 - 0.1, m1 + 0.1, 0, yMax, {
    marcasY: Array.from({ length: yMax + 1 }, (_, i) => i),
    formatoY: (v) => String(Math.round(Math.pow(10, v))),
    etiquetaX: 'Magnitud', etiquetaY: 'Número de sismos (log)'
  });
  const salida = [];
  // Incremental: cuadrados huecos; acumulada: círculos
  ctx.strokeStyle = '#7a1f00';
  for (const [m, n] of est.incremental) {
    const x = tx(m), y = ty(Math.log10(n));
    ctx.strokeRect(x - 2.5, y - 2.5, 5, 5);
    salida.push({ x, y, texto: `M ${m.toFixed(1)}: ${plural(n, 'sismo', 'sismos')} (en ese intervalo)` });
  }
  for (const [m, n] of est.acumulada) {
    const x = tx(m), y = ty(Math.log10(n));
    punto(ctx, x, y, 3, '#0b5cad');
    salida.push({ x, y, texto: `M ≥ ${m.toFixed(1)}: ${plural(n, 'sismo', 'sismos')}` });
  }
  // Línea de Gutenberg-Richter ajustada desde Mc
  if (est.b) {
    const a = Math.log10(est.nSobre) + est.b * est.mc;
    ctx.beginPath();
    ctx.moveTo(tx(est.mc), ty(a - est.b * est.mc));
    ctx.lineTo(tx(m1 + 0.1), ty(Math.max(0, a - est.b * (m1 + 0.1))));
    ctx.strokeStyle = '#d7191c';
    ctx.setLineDash([5, 4]);
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(tx(est.mc), ty(0)); ctx.lineTo(tx(est.mc), ty(yMax));
    ctx.strokeStyle = '#999'; ctx.stroke();
  }
  return { puntos: salida, est };
}

function trianguloVolcan(ctx, x, y, v, etiqueta) {
  ctx.beginPath();
  ctx.moveTo(x, y - 10); ctx.lineTo(x + 6, y); ctx.lineTo(x - 6, y); ctx.closePath();
  ctx.fillStyle = typeof colorVolcan === 'function' ? colorVolcan(v) : '#c0392b';
  ctx.strokeStyle = '#222'; ctx.lineWidth = 1;
  ctx.fill(); ctx.stroke();
  if (!etiqueta) return;
  ctx.fillStyle = '#1d232a'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.fillText(v.nombre, etiqueta.x, etiqueta.y);
}

// Dibuja los volcanes de la franja con sus nombres en una banda sobre el panel (dos filas y una
// línea guía) para que no se encimen; si no hay sitio, el nombre queda en el detalle al pasar el cursor.
const BANDA_VOLCANES = 26;
function volcanesEnGrafico(ctx, lista, area, posicion) {
  const salida = [];
  const filas = [[], []];
  const ordenados = lista.map((p) => ({ p, ...posicion(p) })).sort((a, b) => a.x - b.x);
  ctx.font = '11px system-ui, sans-serif';
  for (const q of ordenados) {
    const v = q.p.v;
    const ancho = ctx.measureText(v.nombre).width;
    const x0 = Math.min(Math.max(q.x - ancho / 2, area.x), area.x + area.w - ancho);
    let etiqueta = null;
    for (let f = 0; f < filas.length; f++) {
      if (filas[f].every(([a, b]) => x0 > b + 5 || x0 + ancho < a - 5)) {
        filas[f].push([x0, x0 + ancho]);
        etiqueta = { x: x0, y: area.y - BANDA_VOLCANES + 10 + f * 12, ancho };
        break;
      }
    }
    if (etiqueta) {
      ctx.beginPath(); ctx.moveTo(x0 + ancho / 2, etiqueta.y + 2); ctx.lineTo(q.x, q.y - 10);
      ctx.strokeStyle = '#9aa3ab'; ctx.lineWidth = 0.7; ctx.stroke();
    }
    trianguloVolcan(ctx, q.x, q.y, v, etiqueta);
    const alt = Number.isFinite(v.elev) ? (v.elev < 0 ? `${-v.elev} m bajo el mar` : `${v.elev} m`) : 'altura ?';
    salida.push({ x: q.x, y: q.y - 5, texto: `Volcán ${v.nombre} (${alt}), a ${Math.abs(q.p.perp).toFixed(1)} km de la línea` });
  }
  return salida;
}

function graficoPerfil(lienzo, perfil, relieve) {
  const { ctx, w, h } = prepararLienzo(lienzo);
  if (!perfil) return mensajeVacio(ctx, w, h, 'Traza un perfil en el mapa');
  const topo = relieve && relieve.estado === 'ok' ? relieve : null;
  const salida = [];
  const separacion = 14;
  const banda = (perfil.volcanes && perfil.volcanes.length) ? BANDA_VOLCANES : 0;
  const arriba0 = 12 + banda;
  const altoUtil = h - arriba0 - 34;
  const altoTopo = topo ? Math.max(60, Math.round((altoUtil - separacion) * 0.32)) : 0;
  const arribaProf = topo ? arriba0 + altoTopo + separacion : arriba0;
  const altoProf = altoUtil - (arribaProf - arriba0);

  // ---- Panel de relieve ----
  let ejeTopo = null;
  if (topo) {
    const validas = topo.alt.filter(Number.isFinite);
    const aMin = Math.min(...validas), aMax = Math.max(...validas);
    const marcas = marcasBonitas(Math.min(aMin, aMax - 100), aMax + 50, 3);
    const y0 = Math.min(marcas[0], aMin), y1 = Math.max(marcas[marcas.length - 1], aMax);
    ejeTopo = ejes(ctx, w, h, 0, perfil.longitud, y0, y1, {
      arriba: arriba0, alto: altoTopo, sinTextoX: true, etiquetaY: 'Altitud (m)', marcasY: marcas
    });
    const { tx, ty, area } = ejeTopo;
    ctx.save();
    ctx.beginPath(); ctx.rect(area.x, area.y, area.w, area.h); ctx.clip();
    if (y0 < 0) {
      ctx.fillStyle = '#cfe6f5';
      ctx.fillRect(area.x, ty(0), area.w, area.y + area.h - ty(0));
    }
    ctx.beginPath();
    ctx.moveTo(tx(0), area.y + area.h);
    let previo = false;
    topo.dist.forEach((d, i) => {
      const a = topo.alt[i];
      if (!Number.isFinite(a)) return;
      ctx.lineTo(tx(d), ty(a));
      previo = true;
    });
    if (previo) {
      ctx.lineTo(tx(perfil.longitud), area.y + area.h);
      ctx.closePath();
      ctx.fillStyle = '#d9c3a0'; ctx.fill();
      ctx.beginPath();
      let primero = true;
      topo.dist.forEach((d, i) => {
        const a = topo.alt[i];
        if (!Number.isFinite(a)) { primero = true; return; }
        if (primero) ctx.moveTo(tx(d), ty(a)); else ctx.lineTo(tx(d), ty(a));
        primero = false;
      });
      ctx.strokeStyle = '#6b4f2c'; ctx.lineWidth = 1.5; ctx.stroke();
    }
    // Cruces con fallas sobre el relieve
    for (const c of perfil.cruces) {
      const k = Math.round((c.along / perfil.longitud) * (topo.dist.length - 1));
      const a = topo.alt[Math.max(0, Math.min(topo.alt.length - 1, k))];
      const x = tx(c.along);
      ctx.beginPath();
      ctx.moveTo(x, area.y); ctx.lineTo(x, Number.isFinite(a) ? ty(a) : area.y + area.h);
      ctx.strokeStyle = '#7a1f00'; ctx.lineWidth = 2; ctx.stroke();
      salida.push({ x, y: Number.isFinite(a) ? ty(a) : area.y + 4, texto: `Cruce con ${c.nombre} (${c.along.toFixed(1)} km)` });
    }
    ctx.restore();
    ctx.lineWidth = 1;
    // Volcanes de la franja, sobre el relieve
    salida.push(...volcanesEnGrafico(ctx, perfil.volcanes || [], area, (p) => {
      const k = Math.round((p.along / perfil.longitud) * (topo.dist.length - 1));
      const a = topo.alt[Math.max(0, Math.min(topo.alt.length - 1, k))];
      return { x: tx(p.along), y: Number.isFinite(a) ? Math.max(area.y + 10, ty(a)) : area.y + 10 };
    }));
    // Exageración vertical
    const kmPorPxX = perfil.longitud / area.w;
    const kmPorPxY = (y1 - y0) / 1000 / area.h;
    const ev = kmPorPxX / kmPorPxY;
    ctx.fillStyle = '#4a5560'; ctx.textAlign = 'right'; ctx.textBaseline = 'top';
    ctx.fillText(`Exag. vertical ×${ev >= 10 ? Math.round(ev) : ev.toFixed(1)}`, area.x + area.w - 4, area.y + 3);
    const paso = Math.max(1, Math.floor(topo.dist.length / 60));
    for (let i = 0; i < topo.dist.length; i += paso) {
      if (!Number.isFinite(topo.alt[i])) continue;
      salida.push({ x: tx(topo.dist[i]), y: ty(topo.alt[i]), texto: `${topo.dist[i].toFixed(1)} km desde A · ${Math.round(topo.alt[i])} m s.n.m.` });
    }
  }

  // ---- Panel de profundidad ----
  const conProf = perfil.dentro.filter((p) => Number.isFinite(p.e.prof));
  const slab = perfil.slab && perfil.slab.length ? perfil.slab : null;
  const profSlab = slab ? Math.max(0, ...slab.map((q) => q.prof).filter(Number.isFinite)) : 0;
  const profMax = Math.min(700, Math.max(10, profSlab * 1.05, ...conProf.map((p) => p.e.prof)));
  const yMax = marcasBonitas(0, profMax * 1.05, 5).slice(-1)[0] || profMax;
  const { tx, ty, area } = ejes(ctx, w, h, 0, perfil.longitud, -5, Math.max(yMax, profMax), {
    invertirY: true, etiquetaX: 'Distancia desde A (km)', etiquetaY: 'Profundidad (km)',
    arriba: arribaProf, alto: altoProf
  });
  {
    // Exageración vertical del panel de profundidad (1 = misma escala en ambos ejes)
    const ev = (perfil.longitud / area.w) / ((Math.max(yMax, profMax) + 5) / area.h);
    ctx.fillStyle = '#4a5560'; ctx.textAlign = 'right'; ctx.textBaseline = 'bottom';
    ctx.fillText(`Exag. vertical ×${ev >= 10 ? Math.round(ev) : ev.toFixed(ev < 1 ? 2 : 1)}`, area.x + area.w - 4, area.y + area.h - 3);
  }
  for (const c of perfil.cruces) {
    const x = tx(c.along);
    ctx.beginPath();
    ctx.moveTo(x, area.y); ctx.lineTo(x, ty(0));
    ctx.strokeStyle = '#7a1f00'; ctx.lineWidth = 2; ctx.stroke();
    if (!topo) salida.push({ x, y: area.y + 4, texto: `Cruce con ${c.nombre} (${c.along.toFixed(1)} km)` });
  }
  ctx.lineWidth = 1;
  // Techo de la placa subducida (Slab2)
  if (slab) {
    ctx.save();
    ctx.beginPath(); ctx.rect(area.x, area.y, area.w, area.h); ctx.clip();
    ctx.beginPath();
    let primero = true;
    for (const q of slab) {
      if (!Number.isFinite(q.prof)) { primero = true; continue; }
      if (primero) ctx.moveTo(tx(q.along), ty(q.prof)); else ctx.lineTo(tx(q.along), ty(q.prof));
      primero = false;
    }
    ctx.strokeStyle = '#3d4b57'; ctx.lineWidth = 3; ctx.setLineDash([8, 5]); ctx.stroke();
    ctx.restore();
    ctx.lineWidth = 1;
    const paso = Math.max(1, Math.floor(slab.length / 40));
    for (let i = 0; i < slab.length; i += paso) {
      const q = slab[i];
      if (Number.isFinite(q.prof)) salida.push({ x: tx(q.along), y: ty(q.prof), texto: `Techo de la placa de Nazca (Slab2): ${Math.round(q.prof)} km a ${q.along.toFixed(0)} km desde A` });
    }
  }
  if (!topo) {
    salida.push(...volcanesEnGrafico(ctx, perfil.volcanes || [], area, (p) => ({ x: tx(p.along), y: ty(0) - 1 })));
  }
  const orden = [...conProf].sort((a, b) => (b.e.mag ?? 0) - (a.e.mag ?? 0));
  for (const p of orden) {
    const x = tx(p.along), y = ty(p.e.prof);
    punto(ctx, x, y, Math.max(2, radioMagnitud(p.e.mag) / 2.2), colorProfundidad(p.e.prof));
    salida.push({ x, y, texto: `${textoEvento(p.e)} · a ${Math.abs(p.perp).toFixed(1)} km de la línea`, evento: p.e });
  }
  ctx.fillStyle = '#5f6b75';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  if (!conProf.length) ctx.fillText('Ningún sismo cargado cae dentro de la franja', area.x + area.w / 2, area.y + area.h / 2);
  if (relieve && relieve.estado !== 'ok' && !topo) {
    ctx.textAlign = 'right'; ctx.textBaseline = 'bottom';
    ctx.fillText(relieve.estado === 'cargando' ? 'Cargando relieve…' : 'Relieve no disponible ahora', area.x + area.w - 4, area.y + area.h - 3);
  }
  // Letras A y B en el panel superior
  const sup = ejeTopo ? ejeTopo.area : area;
  ctx.fillStyle = '#1d232a';
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.textAlign = 'left'; ctx.textBaseline = 'top';
  ctx.fillText('A', sup.x + 3, sup.y + 3);
  ctx.textAlign = 'right';
  ctx.fillText('B', sup.x + sup.w - 3, ejeTopo ? sup.y + 18 : sup.y + 3);
  ctx.font = '11px system-ui, sans-serif';
  return salida;
}

// El puntero y el teclado consultan la misma serie y abren el mismo evento.
function activarDetalle(lienzo, obtenerPuntos, alClic) {
  const caja = document.createElement('div');
  caja.className = 'tooltip-grafico';
  caja.hidden = true;
  caja.setAttribute('aria-hidden', 'true');
  const marca = document.createElement('span');
  marca.className = 'punto-en-foco';
  marca.hidden = true;
  marca.setAttribute('aria-hidden', 'true');
  lienzo.parentElement.append(marca, caja);
  const titulo = lienzo.closest('figure')?.querySelector('figcaption')?.textContent || 'Perfil de profundidad';
  let indice = 0;
  function ocultar() {
    caja.hidden = marca.hidden = true;
  }
  function mostrar(p, texto, teclado) {
    caja.textContent = texto;
    caja.hidden = false;
    marca.hidden = !teclado;
    marca.style.left = p.x + 'px';
    marca.style.top = p.y + 'px';
    const maxX = lienzo.clientWidth - caja.offsetWidth - 4;
    const maxY = lienzo.clientHeight - caja.offsetHeight - 4;
    caja.style.left = Math.max(4, Math.min(p.x + 12, maxX)) + 'px';
    caja.style.top = Math.max(4, p.y + 12 <= maxY ? p.y + 12 : Math.min(maxY, p.y - caja.offsetHeight - 12)) + 'px';
  }
  function seleccionar(pos, visible) {
    const puntos = obtenerPuntos();
    if (!puntos.length) return ocultar();
    indice = Math.max(0, Math.min(pos, puntos.length - 1));
    const p = puntos[indice];
    const fuente = p.evento?.fuente ? ' · ' + p.evento.fuente : '';
    const texto = (indice + 1) + ' de ' + puntos.length + ' · ' + p.texto + fuente;
    lienzo.setAttribute('aria-valuenow', indice + 1);
    lienzo.setAttribute('aria-valuetext', texto);
    if (visible) mostrar(p, texto + (p.evento && alClic ? ' · Enter abre el mapa' : ''), true);
  }
  const detalle = {
    vacio: '',
    sincronizar() {
      ocultar();
      const n = obtenerPuntos().length;
      lienzo.tabIndex = n ? 0 : -1;
      if (!n) {
        indice = 0;
        for (const k of ['valuemin', 'valuemax', 'valuenow', 'valuetext']) lienzo.removeAttribute('aria-' + k);
        lienzo.setAttribute('role', 'img');
        lienzo.setAttribute('aria-label', titulo + '. ' + (detalle.vacio || 'Sin puntos disponibles'));
        return;
      }
      lienzo.setAttribute('role', 'slider');
      lienzo.setAttribute('aria-label', titulo + '. Usa las flechas para recorrer los puntos.');
      lienzo.setAttribute('aria-valuemin', '1');
      lienzo.setAttribute('aria-valuemax', n);
      seleccionar(indice, document.activeElement === lienzo);
    }
  };
  detallesLienzo.set(lienzo, detalle);
  lienzo.addEventListener('focus', () => seleccionar(indice, true));
  lienzo.addEventListener('blur', ocultar);
  lienzo.addEventListener('keydown', (ev) => {
    if (ev.altKey || ev.ctrlKey || ev.metaKey) return;
    const puntos = obtenerPuntos();
    if (!puntos.length) return;
    const paso = Math.max(1, Math.ceil(puntos.length / 10));
    const destinos = { ArrowRight: indice + 1, ArrowUp: indice + 1, ArrowLeft: indice - 1,
      ArrowDown: indice - 1, Home: 0, End: puntos.length - 1, PageUp: indice + paso, PageDown: indice - paso };
    if (Object.hasOwn(destinos, ev.key)) seleccionar(destinos[ev.key], true);
    else if (ev.key === 'Escape') ocultar();
    else if (ev.key === 'Enter' && alClic && puntos[indice]?.evento) alClic(puntos[indice].evento);
    else return;
    ev.preventDefault();
  });
  const buscar = (ev) => {
    const r = lienzo.getBoundingClientRect();
    const x = ev.clientX - r.left, y = ev.clientY - r.top;
    let mejor = null, dMin = 10;
    for (const p of obtenerPuntos()) {
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < dMin) { dMin = d; mejor = p; }
    }
    return { mejor, x, y };
  };
  lienzo.addEventListener('mousemove', (ev) => {
    const { mejor } = buscar(ev);
    if (!mejor) return ocultar();
    mostrar(mejor, mejor.texto, false);
  });
  lienzo.addEventListener('mouseleave', ocultar);
  lienzo.addEventListener('click', (ev) => {
    const { mejor } = buscar(ev);
    if (mejor && mejor.evento && alClic) alClic(mejor.evento);
  });
}
