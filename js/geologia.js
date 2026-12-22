'use strict';
// Mapa geológico de Macrostrat (CC BY 4.0) y relieve sombreado de Esri, como capas sobre el mapa base.

mapa.createPane('geologia');
mapa.getPane('geologia').style.zIndex = 240;
mapa.createPane('sombra');
mapa.getPane('sombra').style.zIndex = 250;
mapa.getPane('sombra').style.mixBlendMode = 'multiply';
mapa.getPane('sombra').style.pointerEvents = 'none';
mapa.getPane('geologia').style.pointerEvents = 'none';

const capaGeo = L.tileLayer('https://tiles.macrostrat.org/carto/{z}/{x}/{y}.png', {
  pane: 'geologia', opacity: 0.6, maxZoom: 19, maxNativeZoom: 14,
  attribution: 'Geología &copy; <a href="https://macrostrat.org" target="_blank" rel="noopener">Macrostrat</a> (CC BY 4.0) y sus fuentes'
});
const capaSombra = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Elevation/World_Hillshade/MapServer/tile/{z}/{y}/{x}', {
  pane: 'sombra', opacity: 0.55, maxZoom: 19, maxNativeZoom: 16,
  attribution: 'Relieve sombreado: Esri, Vantor, Airbus DS, USGS, NGA, NASA, CGIAR y otros'
});
capaGeo.on('tileerror', () => avisoCampo('Cobertura incompleta de Macrostrat'));
capaSombra.on('tileerror', () => avisoCampo('Cobertura incompleta del relieve sombreado'));
controlCapas.addOverlay(capaGeo, 'Mapa geológico (Macrostrat)');
controlCapas.addOverlay(capaSombra, 'Relieve sombreado (Esri)');
enlazarCasilla('lyr-geo', capaGeo);
enlazarCasilla('lyr-sombra', capaSombra);

const enModoEspecial = () =>
  (typeof Perfil !== 'undefined' && Perfil.trazando) || (typeof Medicion !== 'undefined' && Medicion.modo);

function edadTexto(u) {
  const intervalo = u.t_int_name === u.b_int_name ? u.b_int_name : `${u.b_int_name} – ${u.t_int_name}`;
  return `${escaparHTML(intervalo)} (${fmt(u.b_age, 1)}–${fmt(u.t_age, 1)} Ma)`;
}

async function unidadGeologica(ll) {
  const popup = L.popup().setLatLng(ll).setContent('<p class="nota">Buscando la unidad geológica…</p>').openOn(mapa);
  try {
    const url = `https://macrostrat.org/api/v2/geologic_units/map?lat=${ll.lat.toFixed(5)}&lng=${ll.lng.toFixed(5)}`;
    const resp = await fetch(url);
    if (!resp.ok) throw new Error('Macrostrat respondió ' + resp.status);
    const datos = (await resp.json()).success;
    const unidades = (datos && datos.data) || [];
    if (!unidades.length) { popup.setContent('<p class="nota">Macrostrat no tiene una unidad mapeada en este punto.</p>'); return; }
    // La de mayor detalle primero
    const orden = { large: 0, medium: 1, small: 2, tiny: 3 };
    unidades.sort((a, b) => (orden[a.scale] ?? 9) - (orden[b.scale] ?? 9));
    const u = unidades[0];
    let html = `<h3><span class="muestra-color" style="background:${escaparHTML(u.color || '#ccc')}"></span>${escaparHTML(u.name || 'Unidad sin nombre')}</h3><table>`;
    if (u.strat_name) html += filaTabla('Nombre estratigráfico', escaparHTML(u.strat_name));
    if (u.lith) html += filaTabla('Litología', escaparHTML(u.lith));
    html += filaTabla('Edad', edadTexto(u));
    const escalas = { tiny: 'global (aprox. 1:20 000 000 o menor)', small: 'continental (aprox. 1:5 000 000)', medium: 'regional (aprox. 1:250 000 a 1:1 000 000)', large: 'local (mayor que 1:250 000)' };
    html += filaTabla('Escala del mapa', escaparHTML(escalas[u.scale] || u.scale || '?'));
    html += '</table>';
    if (u.descrip) html += `<p class="nota">${escaparHTML(u.descrip)}</p>`;
    const ref = datos.refs && datos.refs[u.source_id];
    if (ref) html += `<p class="nota">Fuente: ${escaparHTML(ref)}</p>`;
    html += '<p class="nota">Mapa de escala regional: el contacto real puede estar a varios km. Datos de Macrostrat (CC BY 4.0).</p>';
    popup.setContent(html);
  } catch (err) {
    popup.setContent('<p class="nota">No pude consultar Macrostrat ahora. Revisa la conexión e inténtalo otra vez.</p>');
  }
}

mapa.on('click', (ev) => {
  if (!mapa.hasLayer(capaGeo) || enModoEspecial()) return;
  unidadGeologica(ev.latlng);
});

Ganchos.estadoURL.push({
  escribir(p) {
    if ($('lyr-geo').checked) p.set('geo', '1');
    if ($('lyr-sombra').checked) p.set('sh', '1');
  }
});

(function leerURLGeologia() {
  if (PARAMS.get('geo') === '1') { $('lyr-geo').checked = true; capaGeo.addTo(mapa); }
  if (PARAMS.get('sh') === '1') { $('lyr-sombra').checked = true; capaSombra.addTo(mapa); }
})();
