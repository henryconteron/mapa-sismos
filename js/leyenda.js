'use strict';
// Leyenda del mapa (abajo a la derecha). Muestra solo lo que está activo y tiene algo dibujado.

const Leyenda = L.control({ position: 'bottomright' });
Leyenda.onAdd = () => {
  const caja = L.DomUtil.create('div', 'leyenda-mapa');
  caja.innerHTML = '<details><summary>Leyenda</summary><div class="leyenda-cuerpo"></div></details>';
  caja.querySelector('details').open = !enMovil();
  L.DomEvent.disableClickPropagation(caja);
  L.DomEvent.disableScrollPropagation(caja);
  return caja;
};
Leyenda.addTo(mapa);

const activa = (capa) => mapa.hasLayer(capa) && capa.getLayers().length > 0;

function circuloSVG(r, relleno, borde, punteado) {
  const lado = Math.ceil(2 * r + 4);
  return `<svg width="${lado}" height="${lado}" viewBox="0 0 ${lado} ${lado}" aria-hidden="true">` +
    `<circle cx="${lado / 2}" cy="${lado / 2}" r="${r}" fill="${relleno}" stroke="${borde}" stroke-width="1.4"${punteado ? ' stroke-dasharray="3 3"' : ''}/></svg>`;
}

function lineaSVG(color, grosor, punteado) {
  return `<svg width="26" height="12" viewBox="0 0 26 12" aria-hidden="true"><line x1="1" y1="6" x2="25" y2="6" stroke="${color}" stroke-width="${grosor}"${punteado ? ' stroke-dasharray="4 3"' : ''}/></svg>`;
}

let pelotaLeyenda = null;
function iconoPelota() {
  if (!pelotaLeyenda) {
    try { pelotaLeyenda = dibujarPelota(tensorDesdeSDR(0, 45, 90), 18, CLASES_PROF[1].color); } catch (_) { pelotaLeyenda = ''; }
  }
  return pelotaLeyenda ? `<img src="${pelotaLeyenda}" width="18" height="18" alt="">` : '';
}

const fila = (simbolo, texto) => `<li><span class="simbolo">${simbolo}</span><span>${texto}</span></li>`;

function contenidoLeyenda() {
  const partes = [];
  if (activa(capaSismos)) {
    const n = visibles(Estado.recientes).length;
    partes.push(`<h4>Sismos recientes (${n})</h4><p class="sub">Color: profundidad</p><ul>` +
      CLASES_PROF.map((c) => fila(circuloSVG(6, c.color, '#222'), c.etiqueta.replace(/ \(.*\)/, ''))).join('') + '</ul>' +
      '<p class="sub">Tamaño: magnitud</p><ul class="tamanos">' +
      [3, 5, 7].map((m) => fila(circuloSVG(radioMagnitud(m), '#ffffff', '#222'), `M${m}`)).join('') + '</ul>');
  }
  if (activa(capaHist)) partes.push('<ul>' + fila(circuloSVG(7, 'rgba(0,0,0,0.08)', '#111', true), 'Sismo histórico ISC-GEM (borde punteado)') + '</ul>');
  if (activa(capaFM)) {
    partes.push('<ul>' + fila(iconoPelota(), 'Mecanismo focal (hemisferio inferior)') + '</ul>' +
      '<p class="sub">Relleno: compresión, con el color de la profundidad. Blanco: tensión.</p>');
  }
  if (typeof capaReplicas !== 'undefined' && activa(capaReplicas)) {
    partes.push('<ul>' + fila('<span style="color:#6b3fa0;font-size:16px;line-height:1">★</span>', 'Sismo principal') +
      fila(circuloSVG(5, '#a07cd0', '#4b2a73'), `Réplicas (${visibles(Replicas.eventos).length})`) +
      fila(lineaSVG('#6b3fa0', 1.5, true), 'Radio de búsqueda') + '</ul>');
  }
  if (typeof capaVolc !== 'undefined' && activa(capaVolc)) {
    partes.push('<h4>Volcanes (GVP)</h4><ul>' +
      fila(svgVolcan('#c0392b', 13), 'Erupción desde 1900') +
      fila(svgVolcan('#e08a1e', 13), 'Erupción anterior en el Holoceno') +
      fila(svgVolcan('#8a8f94', 13), 'Sin fecha de erupción conocida') + '</ul>');
  }
  if (typeof capaSlab !== 'undefined' && activa(capaSlab)) {
    partes.push('<h4>Placa de Nazca (Slab2)</h4><p class="sub">Curvas de profundidad del techo; color según profundidad</p><ul>' +
      fila(lineaSVG(colorProfundidad(100), 2.2), 'Cada 100 km') + fila(lineaSVG(colorProfundidad(100), 1.2, true), 'Intermedias') + '</ul>');
  }
  if (typeof capaGeo !== 'undefined' && mapa.hasLayer(capaGeo)) {
    partes.push('<p class="sub">Geología: toca el mapa para ver la unidad, su litología y edad (escala regional).</p>');
  }
  const lineas = [];
  if (activa(capaGEM)) lineas.push(fila(lineaSVG('#7a1f00', 2), 'Falla activa (GEM GAF-DB)'));
  if (activa(capaPropia)) lineas.push(fila(lineaSVG('#e6007e', 3.5), 'Mi traza de falla'));
  if (activa(capaPerfil)) {
    lineas.push(fila(lineaSVG('#1d232a', 2.5), 'Línea del perfil A–B'));
    if (Perfil.resultado) lineas.push(fila(lineaSVG('#1d232a', 1, true), `Franja de ±${Perfil.resultado.semiancho} km`));
  }
  if (typeof capaMedicion !== 'undefined' && activa(capaMedicion)) lineas.push(fila(lineaSVG('#0b5cad', 3, true), 'Medición'));
  if (activa(capaUbicacion)) lineas.push(fila(circuloSVG(6, 'rgba(26,115,232,0.15)', '#1a73e8'), 'Mi ubicación y su margen de error'));
  if (lineas.length) partes.push('<ul>' + lineas.join('') + '</ul>');
  return partes.join('');
}

let relojLeyenda = null;
function actualizarLeyenda() {
  clearTimeout(relojLeyenda);
  relojLeyenda = setTimeout(() => {
    const caja = Leyenda.getContainer && Leyenda.getContainer();
    if (!caja) return;
    const html = contenidoLeyenda();
    caja.hidden = !html;
    const cuerpo = caja.querySelector('.leyenda-cuerpo');
    if (cuerpo.innerHTML !== html) cuerpo.innerHTML = html;
  }, 60);
}

mapa.on('layeradd layerremove overlayadd overlayremove', actualizarLeyenda);
Ganchos.trasCambio.push(actualizarLeyenda);
Ganchos.trasFallas.push(actualizarLeyenda);
actualizarLeyenda();
