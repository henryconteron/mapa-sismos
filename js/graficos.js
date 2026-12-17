'use strict';
// Gráficos en <canvas> sin librerías externas.

function prepararLienzo(lienzo) {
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
  const m = { izq: 52, der: 14, arr: 12, aba: 34 };
  const ancho = w - m.izq - m.der, alto = h - m.arr - m.aba;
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
    ctx.fillText(op.formatoX ? op.formatoX(v) : String(v), x, m.arr + alto + 4);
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
  return ev.map((e, i) => ({ x: tx(e.tiempo), y: ty(i + 1), texto: `${i + 1} sismos al ${fechaLocal(e.tiempo)}`, evento: e }));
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
    salida.push({ x, y, texto: `M ${m.toFixed(1)}: ${n} sismos (en ese intervalo)` });
  }
  for (const [m, n] of est.acumulada) {
    const x = tx(m), y = ty(Math.log10(n));
    punto(ctx, x, y, 3, '#0b5cad');
    salida.push({ x, y, texto: `M ≥ ${m.toFixed(1)}: ${n} sismos` });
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

function graficoPerfil(lienzo, perfil) {
  const { ctx, w, h } = prepararLienzo(lienzo);
  if (!perfil || !perfil.dentro.length) {
    return mensajeVacio(ctx, w, h, perfil ? 'Ningún sismo cargado cae dentro de la franja' : 'Traza un perfil en el mapa');
  }
  const profMax = Math.max(10, ...perfil.dentro.map((p) => p.e.prof).filter(Number.isFinite));
  const yMax = marcasBonitas(0, profMax * 1.05, 5).slice(-1)[0] || profMax;
  const { tx, ty, area } = ejes(ctx, w, h, 0, perfil.longitud, -5, Math.max(yMax, profMax), {
    invertirY: true, etiquetaX: 'Distancia desde A (km)', etiquetaY: 'Profundidad (km)'
  });
  // Cruces con fallas en superficie
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  for (const c of perfil.cruces) {
    const x = tx(c.along);
    ctx.beginPath();
    ctx.moveTo(x, area.y); ctx.lineTo(x, ty(0));
    ctx.strokeStyle = '#7a1f00'; ctx.lineWidth = 2; ctx.stroke();
  }
  ctx.lineWidth = 1;
  const salida = perfil.cruces.map((c) => ({ x: tx(c.along), y: area.y + 4, texto: `Cruce con ${c.nombre} (${c.along.toFixed(1)} km)` }));
  const orden = [...perfil.dentro].sort((a, b) => (b.e.mag ?? 0) - (a.e.mag ?? 0));
  for (const p of orden) {
    if (!Number.isFinite(p.e.prof)) continue;
    const x = tx(p.along), y = ty(p.e.prof);
    punto(ctx, x, y, Math.max(2, radioMagnitud(p.e.mag) / 2.2), colorProfundidad(p.e.prof));
    salida.push({ x, y, texto: `${textoEvento(p.e)} · a ${Math.abs(p.perp).toFixed(1)} km de la línea`, evento: p.e });
  }
  ctx.fillStyle = '#1d232a';
  ctx.textAlign = 'left'; ctx.textBaseline = 'top';
  ctx.fillText('A', area.x + 3, area.y + 3);
  ctx.textAlign = 'right';
  ctx.fillText('B', area.x + area.w - 3, area.y + 3);
  return salida;
}

// Muestra el detalle del punto más cercano al cursor
function activarDetalle(lienzo, obtenerPuntos, alClic) {
  const caja = document.createElement('div');
  caja.className = 'tooltip-grafico';
  caja.hidden = true;
  lienzo.parentElement.appendChild(caja);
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
    const { mejor, x, y } = buscar(ev);
    if (!mejor) { caja.hidden = true; return; }
    caja.textContent = mejor.texto;
    caja.hidden = false;
    caja.style.left = Math.min(x + 12, lienzo.clientWidth - 180) + 'px';
    caja.style.top = (y + 12) + 'px';
  });
  lienzo.addEventListener('mouseleave', () => { caja.hidden = true; });
  lienzo.addEventListener('click', (ev) => {
    const { mejor } = buscar(ev);
    if (mejor && mejor.evento && alClic) alClic(mejor.evento);
  });
}
