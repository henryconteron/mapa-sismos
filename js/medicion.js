'use strict';
// Herramientas de medición: distancia y rumbo, coordenadas (con UTM y altura) y descarga de gráficos en PNG.

const Medicion = { modo: null, puntos: [] };
const capaMedicion = L.layerGroup().addTo(mapa);

const CajaMedicion = L.control({ position: 'topleft' });
CajaMedicion.onAdd = () => {
  const div = L.DomUtil.create('div', 'caja-medicion');
  div.hidden = true;
  L.DomEvent.disableClickPropagation(div);
  return div;
};
CajaMedicion.addTo(mapa);
const cajaMedicion = () => CajaMedicion.getContainer();

// ---------- Geodesia ----------
// Rumbo inicial de 1 a 2 (grados desde el norte, sentido horario)
function rumbo(lat1, lon1, lat2, lon2) {
  const f1 = lat1 * RAD, f2 = lat2 * RAD, dl = (lon2 - lon1) * RAD;
  const y = Math.sin(dl) * Math.cos(f2);
  const x = Math.cos(f1) * Math.sin(f2) - Math.sin(f1) * Math.cos(f2) * Math.cos(dl);
  return (Math.atan2(y, x) / RAD + 360) % 360;
}

function rumboTexto(az) {
  const puntos = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSO', 'SO', 'OSO', 'O', 'ONO', 'NO', 'NNO'];
  return `${az.toFixed(1)}° (${puntos[Math.round(az / 22.5) % 16]})`;
}

function gms(v, pos, neg) {
  const s = v >= 0 ? pos : neg;
  // Redondear en décimas de segundo antes de separar grados y minutos.
  const decimas = Math.round(Math.abs(v) * 36000);
  const g = Math.floor(decimas / 36000), m = Math.floor(decimas / 600) % 60, seg = (decimas % 600) / 10;
  return `${g}° ${String(m).padStart(2, '0')}′ ${seg.toFixed(1).padStart(4, '0')}″ ${s}`;
}

// UTM sobre WGS84 (series de Krüger; error menor a 1 mm dentro de la zona)
function aUTM(lat, lon, zonaFija) {
  const a = 6378137, f = 1 / 298.257223563, k0 = 0.9996;
  if (lon < -180 || lon > 180) lon = ((lon + 180) % 360 + 360) % 360 - 180;
  const zona = zonaFija || Math.min(60, Math.floor((lon + 180) / 6) + 1);
  const lon0 = (zona - 1) * 6 - 180 + 3;
  const n = f / (2 - f);
  const A = a / (1 + n) * (1 + n * n / 4 + n ** 4 / 64);
  const al = [n / 2 - 2 * n * n / 3 + 5 * n ** 3 / 16, 13 * n * n / 48 - 3 * n ** 3 / 5, 61 * n ** 3 / 240];
  const phi = lat * RAD, dl = (lon - lon0) * RAD;
  const e = Math.sqrt(f * (2 - f));
  const t = Math.sinh(Math.atanh(Math.sin(phi)) - e * Math.atanh(e * Math.sin(phi)));
  const xi = Math.atan2(t, Math.cos(dl));
  const eta = Math.atanh(Math.sin(dl) / Math.sqrt(1 + t * t));
  let x = eta, y = xi;
  for (let j = 1; j <= 3; j++) {
    x += al[j - 1] * Math.cos(2 * j * xi) * Math.sinh(2 * j * eta);
    y += al[j - 1] * Math.sin(2 * j * xi) * Math.cosh(2 * j * eta);
  }
  const este = 500000 + k0 * A * x;
  let norte = k0 * A * y;
  const hemisferio = lat < 0 ? 'S' : 'N';
  if (lat < 0) norte += 10000000;
  return { zona, hemisferio, este, norte };
}

// Altura del terreno en un punto (teselas de relieve, zoom 12 ≈ 30 m por píxel en Ecuador)
async function alturaEn(lat, lon) {
  const z = 12;
  const [px, py] = pixelMercator(lat, lon, z);
  const tx = Math.floor(px / 256), ty = Math.floor(py / 256);
  const d = await teselaTopo(z, tx, ty);
  if (!d) return NaN;
  const i = (Math.min(255, Math.floor(py - ty * 256)) * 256 + Math.min(255, Math.floor(px - tx * 256))) * 4;
  return d[i] * 256 + d[i + 1] + d[i + 2] / 256 - 32768;
}

// ---------- Modos ----------
function salirDeModo() {
  Medicion.modo = null;
  $('map').classList.remove('trazando');
  $('btn-medir').classList.remove('activo');
  $('btn-coord').classList.remove('activo');
}

function empezarModo(modo) {
  const igual = Medicion.modo === modo;
  salirDeModo();
  if (igual) {
    if (modo === 'medir') borrarMedicion();
    cajaMedicion().hidden = true;
    estado(modo === 'medir' ? 'Medición terminada.' : 'Listo.');
    return;
  }
  if (typeof Perfil !== 'undefined' && Perfil.trazando) terminarTrazo();
  Medicion.modo = modo;
  $('map').classList.add('trazando');
  $(modo === 'medir' ? 'btn-medir' : 'btn-coord').classList.add('activo');
  $('map').scrollIntoView({ block: 'nearest' });
  if (modo === 'medir') {
    borrarMedicion();
    mostrarCaja('<b>Medir</b><br>Toca puntos en el mapa. <button id="med-deshacer">Deshacer</button> <button id="med-terminar">Terminar</button>');
  } else {
    capaMedicion.clearLayers();
    mostrarCaja('<b>Coordenadas</b><br>Toca un punto para ver sus coordenadas, UTM y altura. <button id="med-terminar">Terminar</button>');
  }
}

function mostrarCaja(html) {
  const c = cajaMedicion();
  c.innerHTML = html;
  c.hidden = false;
}

Ganchos.alBorrar.push(() => {
  salirDeModo();
  borrarMedicion();
  cajaMedicion().textContent = '';
  cajaMedicion().hidden = true;
});

function borrarMedicion() {
  Medicion.puntos = [];
  capaMedicion.clearLayers();
}

function dibujarMedicion() {
  capaMedicion.clearLayers();
  const pts = Medicion.puntos;
  if (!pts.length) return;
  L.polyline(pts.map((p) => [p.lat, p.lon]), { color: '#0b5cad', weight: 3, dashArray: '6 4', interactive: false }).addTo(capaMedicion);
  pts.forEach((p, i) => L.circleMarker([p.lat, p.lon], { radius: 4, color: '#0b5cad', fillColor: '#fff', fillOpacity: 1, weight: 2, interactive: false }).addTo(capaMedicion));
  let total = 0;
  const filas = [];
  for (let i = 1; i < pts.length; i++) {
    const d = distanciaKm(pts[i - 1].lat, pts[i - 1].lon, pts[i].lat, pts[i].lon);
    total += d;
    filas.push(`<tr><td>${i}</td><td class="num">${d < 10 ? d.toFixed(2) : d.toFixed(1)} km</td><td>${rumboTexto(rumbo(pts[i - 1].lat, pts[i - 1].lon, pts[i].lat, pts[i].lon))}</td></tr>`);
  }
  let html = '<b>Medir</b><br>';
  if (pts.length < 2) html += 'Toca el siguiente punto.';
  else {
    html += `Total: <b>${total < 10 ? total.toFixed(2) : total.toFixed(1)} km</b>`;
    if (pts.length > 2) {
      const ini = pts[0], fin = pts[pts.length - 1];
      html += ` · en línea recta ${distanciaKm(ini.lat, ini.lon, fin.lat, fin.lon).toFixed(1)} km`;
    }
    html += `<table class="tabla-medicion"><tr><th>Tramo</th><th>Distancia</th><th>Rumbo</th></tr>${filas.slice(-6).join('')}</table>`;
  }
  html += ' <button id="med-deshacer">Deshacer</button> <button id="med-terminar">Terminar</button>';
  mostrarCaja(html);
}

async function mostrarCoordenadas(ll) {
  const u = aUTM(ll.lat, ll.lng);
  const base = `<h3>Coordenadas</h3><table>` +
    filaTabla('Decimal', `${ll.lat.toFixed(5)}, ${ll.lng.toFixed(5)}`) +
    filaTabla('GMS', `${gms(ll.lat, 'N', 'S')}<br>${gms(ll.lng, 'E', 'O')}`) +
    filaTabla('UTM WGS84', `Zona ${u.zona}${u.hemisferio}<br>E ${Math.round(u.este).toLocaleString('es-EC')} · N ${Math.round(u.norte).toLocaleString('es-EC')}`);
  // Al este de 78° O la zona que corresponde es la 18, pero muchos datos de Ecuador continental usan la 17S en todo el país
  let extra = '';
  if (u.zona === 18 && ll.lat > -5.1 && ll.lat < 1.5 && ll.lng < -75) {
    const u17 = aUTM(ll.lat, ll.lng, 17);
    extra = filaTabla('UTM 17 extendida', `Zona 17${u17.hemisferio}<br>E ${Math.round(u17.este).toLocaleString('es-EC')} · N ${Math.round(u17.norte).toLocaleString('es-EC')}<br><span class="hint">Muchos datos de Ecuador usan la 17S en todo el continente; revisa cuál usa tu mapa.</span>`);
  }
  const popup = L.popup().setLatLng(ll).setContent(base + extra + filaTabla('Altura', 'leyendo…') + '</table>').openOn(mapa);
  const h = await alturaEn(ll.lat, ll.lng).catch(() => NaN);
  popup.setContent(base + extra + filaTabla('Altura', Number.isFinite(h) ? `${Math.round(h).toLocaleString('es-EC')} m s.n.m. <span class="hint">(SRTM; error especificado ≤ 16 m al 90 %)</span>` : 'no disponible ahora') +
    '</table><button class="copiar-coord" data-texto="' + `${ll.lat.toFixed(5)}, ${ll.lng.toFixed(5)}` + '">Copiar decimal</button>');
}

mapa.on('click', (ev) => {
  if (Medicion.modo === 'medir') {
    Medicion.puntos.push({ lat: ev.latlng.lat, lon: ev.latlng.lng });
    dibujarMedicion();
  } else if (Medicion.modo === 'coord') {
    mostrarCoordenadas(ev.latlng);
  }
});

document.addEventListener('click', (ev) => {
  const t = ev.target;
  if (!(t instanceof Element)) return;
  if (t.id === 'med-terminar') { empezarModo(Medicion.modo); cajaMedicion().hidden = true; }
  else if (t.id === 'med-deshacer') { Medicion.puntos.pop(); dibujarMedicion(); }
  else if (t.classList.contains('copiar-coord')) {
    navigator.clipboard.writeText(t.dataset.texto).then(() => { t.textContent = 'Copiado'; }, () => {});
  }
});

$('btn-medir').addEventListener('click', () => empezarModo('medir'));
$('btn-coord').addEventListener('click', () => empezarModo('coord'));

// ---------- PNG de los gráficos ----------
function lienzoConFondo(lienzos, titulo) {
  const ratio = window.devicePixelRatio || 1;
  const margen = 10 * ratio, alturaTitulo = 26 * ratio, pie = 18 * ratio;
  const ancho = Math.max(...lienzos.map((c) => c.width));
  const alto = lienzos.reduce((s, c) => s + c.height + margen, 0) + alturaTitulo + pie;
  const sal = document.createElement('canvas');
  sal.width = ancho + 2 * margen; sal.height = alto;
  const ctx = sal.getContext('2d');
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, sal.width, sal.height);
  ctx.fillStyle = '#1d232a'; ctx.font = `bold ${14 * ratio}px system-ui, sans-serif`;
  ctx.textBaseline = 'top'; ctx.textAlign = 'left';
  ctx.fillText(titulo, margen, 6 * ratio);
  let y = alturaTitulo;
  for (const c of lienzos) { ctx.drawImage(c, margen, y); y += c.height + margen; }
  ctx.font = `${10 * ratio}px system-ui, sans-serif`; ctx.fillStyle = '#5f6b75';
  ctx.fillText(`Mapa de sismos · ${fechaLocal(Date.now())} · Datos: USGS, EMSC, ISC-GEM, GEM GAF-DB, SRTM/GMTED2010, Slab2, GVP`, margen, sal.height - pie + 3 * ratio);
  return sal;
}

function descargarPNG(lienzo, nombre) {
  const a = document.createElement('a');
  a.href = lienzo.toDataURL('image/png');
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

$('btn-png-perfil').addEventListener('click', () => {
  if (!Perfil.resultado) { estado('Primero traza un perfil.'); return; }
  const r = Perfil.resultado;
  const t = `Perfil A–B de ${r.longitud.toFixed(0)} km (franja ±${r.semiancho} km): A ${Perfil.A.lat.toFixed(3)}, ${Perfil.A.lon.toFixed(3)} → B ${Perfil.B.lat.toFixed(3)}, ${Perfil.B.lon.toFixed(3)}`;
  descargarPNG(lienzoConFondo([$('g-perfil')], t), 'perfil-sismos.png');
});
$('btn-png-graficos').addEventListener('click', () => {
  const sel = $('graf-conjunto');
  descargarPNG(lienzoConFondo(['g-magt', 'g-acum', 'g-fm'].map($), `Gráficos: ${sel.options[sel.selectedIndex].text}`), 'graficos-sismos.png');
});

// Al empezar a trazar un perfil se sale de la medición, para que un toque no haga dos cosas
$('perfil-trazar').addEventListener('click', () => {
  if (Medicion.modo) { empezarModo(Medicion.modo); cajaMedicion().hidden = true; }
});
