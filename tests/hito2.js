async () => {
  const casos = [];
  const probar = (nombre, ok, detalle = '') => casos.push([nombre, !!ok, detalle]);
  const ids = lista => lista.map(e => e.id).sort().join(',');
  const real = window.fetch;
  const us = (id, tiempo = Date.now() - 3600000, prof = 10, mag = 5, lat = -1, lon = -78) =>
    ({ id, properties: { time: tiempo, mag, magType: 'mw' }, geometry: { coordinates: [lon, lat, prof] } });
  const json = features => Response.json({ features });
  const set = (id, v) => { if ($(id)) $(id).value = v; };
  const parametros = () => new URLSearchParams(Estado.enlace);
  const peticiones = [];
  $('src-emsc').checked = false;
  set('period', 'custom');
  set('date-from', '2026-12-10');
  set('date-to', '2026-12-10');
  const inicio = Date.parse('2026-12-10T05:00:00Z');
  const dia = 86400000;
  const registros = [
    us('antes', inicio - 1), us('a', inicio, -2), us('b', inicio + dia - 1, 700),
    us('despues', inicio + dia), us('nula', inicio, null), us('sinM', inicio, 2, null),
    us('lat', inicio, 2, 5, 91), us('lon', inicio, 2, 5, -1, 181),
    us('fuera', inicio, 10, 5, -5, -90), us('sinHora', null)
  ];
  window.fetch = async url => { peticiones.push(new URL(url)); return json(registros); };
  set('depth-min', -2);
  await cargarSismos();
  probar('día continental e inválidos', ids(Estado.recientes) === 'a,b', ids(Estado.recientes));
  probar('descartes explícitos', /8 (descart|registro)/i.test($('status').textContent), $('status').textContent);
  probar('consulta UTC cubre fracción final', peticiones[0].searchParams.get('endtime').startsWith('2026-12-11T04:59:59.999'));
  escribirURL();
  probar('enlace civil', parametros().get('tz') === 'ec' && parametros().get('d') === '2026-12-10,2026-12-10');
  set('tz', 'utc');
  window.fetch = async () => json([us('z', inicio - 18000000), us('fin', inicio - 18000000 + dia - 1), us('x', inicio + dia - 1)]);
  await cargarSismos();
  probar('día UTC', ids(Estado.recientes) === 'fin,z', ids(Estado.recientes));
  escribirURL();
  probar('enlace UTC', parametros().get('tz') === 'utc');
  set('depth-min', 50);
  set('depth-max', 10);
  let llamadas = 0;
  window.fetch = async () => { llamadas++; return json([]); };
  await cargarSismos();
  probar('rango invertido sin petición', !llamadas && /profundidad/i.test($('status').textContent));
  set('depth-min', 0);
  set('depth-max', 700);
  set('period', '30');
  const f = leerFiltros();
  escribirURL();
  probar('ventana móvil', f.fin - f.inicio === 30 * dia && !parametros().has('d'));
  window.fetch = async () => json([{ id: 'neg', properties: { time: new Date().toISOString(), mag: 5 },
    geometry: { coordinates: [-78, -1, 3] } }]);
  const em = await cargarEMSC(f);
  probar('EMSC conserva profundidad negativa desde Z', em[0].prof === -3, em[0].prof);

  const sismo = (id, fuente, tiempo, km = 0) => ({
    id, fuente, tiempo, lat: 0, lon: km / RADIO_TIERRA / RAD, prof: 10, mag: 5, otras: []
  });
  for (const [ms, km, n] of [[30000,60,1],[30001,60,2],[30000,60.001,2]]) {
    const par = unirRepetidos([sismo('u','USGS',0), sismo('e','EMSC',ms,km)]);
    probar('límite ' + ms + ' ms / ' + km + ' km', par.length === n, par.length);
  }
  const triples = [sismo('u','USGS',0), sismo('b','EMSC',1000), sismo('a','EMSC',0)];
  const r1 = unirRepetidos(triples), r2 = unirRepetidos(triples.slice().reverse());
  probar('ambigüedad sin pérdida', ids(r1) === 'a,b,u' && r1.every(e => e.ambiguo), ids(r1));
  probar('permutación y sin mutación', JSON.stringify(r1) === JSON.stringify(r2) && triples.every(e => !e.otras.length));
  const par = unirRepetidos([sismo('u','USGS',0),sismo('e','EMSC',5000,20)]);
  probar('pareja trazable', par.length === 1 && par[0].otras[0]?.id === 'e' &&
    Math.abs(par[0].otras[0]?.distanciaKm - 20) < .001 && par[0].otras[0]?.diferenciaMs === 5000);

  const t = Date.now() - dia;
  window.fetch = async url => String(url).includes('seismicportal')
    ? json([{ id: 'em-1', properties: { time: new Date(t + 5000).toISOString(), mag: 5, depth: 10 },
      geometry: { coordinates: [-78, -1, -10] } }]) : json([us('us-1',t)]);
  $('src-emsc').checked = true;
  await cargarSismos();
  probar('consulta integrada pareada', ids(Estado.recientes) === 'us-1' &&
    Estado.recientes[0].otras[0]?.id === 'em-1');
  const validarDescarga = descargar;
  const salidas = {};
  descargar = (nombre, datos) => { salidas[nombre.split('.').pop()] = datos; };
  exportarCSV();
  exportarGeoJSON();
  descargar = validarDescarga;
  const exportado = JSON.parse(salidas.geojson).features[0].properties;
  probar('intervalo exportado y origen', exportado.consulta?.recientes?.inicio === Estado.filtros.inicio.toISOString() &&
    salidas.csv.includes(Estado.filtros.fin.toISOString()) && salidas.csv.includes('em-1'));
  window.fetch = async url => String(url).includes('seismicportal')
    ? new Response(null, { status: 503 }) : json([us('solo',t),us('otro',t + 60000)]);
  await cargarSismos();
  abrirHoja('graficos');
  probar('sin b para recientes parciales', !Hoja.puntos.fm.length && /parcial/i.test($('texto-b').textContent));
  abrirPanel('metodologia');
  Estado.parcial = false;
  const esquina = Estado.indice.fallas[0].segs;
  const [lat, lon] = PROY.aGrados(esquina[0], esquina[1]);
  const a = eventoUSGS(us('s1', t, 10, 5, lat, lon)), b = eventoUSGS(us('s2', t + 10000, 10, 5, lat, lon));
  const h = { ...a, fuente: 'ISC-GEM (vía USGS)' };
  Estado.recientes = [a,b];
  Historico.cargados = true;
  Historico.eventos = [h, { ...h, id: 'h', tiempo: t-90000 }];
  capaHist.addTo(mapa);
  Estado.hasta = t;
  dibujarSismos();
  avisarCambio();
  dibujarTablaFallas();
  probar('tabla de fallas y tiempo', filasFallas.some(fila => ids(fila.eventos) === 's1'));
  probar('perfil con solapamiento y fecha', ids(eventosParaPerfil()) === 'h,s1', ids(eventosParaPerfil()));
  probar('exportación sin doble conteo', ids(eventosExportar()) === 'h,s1', ids(eventosExportar()));
  mapa.removeLayer(capaSismos);
  dibujarTablaFallas();
  probar('ocultar recientes limpia tabla y gráficos', !filasFallas.length && !Ganchos.conjuntos.recientes().length);
  mapa.removeLayer(capaHist);
  probar('ninguna capa seleccionada', !eventosParaPerfil().length && !eventosExportar().length);
  mapa.addLayer(capaSismos);
  Estado.hasta = Infinity;
  Estado.recientes = par;
  const descargas = {};
  const original = descargar;
  descargar = (nombre, datos) => { descargas[nombre.split('.').pop()] = datos; };
  exportarCSV();
  exportarGeoJSON();
  descargar = original;
  const props = JSON.parse(descargas.geojson).features[0].properties;
  probar('CSV y GeoJSON con asociación', descargas.csv.includes('asociaciones') &&
    descargas.csv.includes('5000') && props.asociaciones?.[0]?.id === 'e' && props.id === 'u');
  probar('contexto de consulta en exportaciones', descargas.csv.includes('consulta') && !!props.consulta);
  const pendiente = [];
  const originales = cargarMecanismosUSGS;
  let completar;
  cargarMecanismosUSGS = () => new Promise(resolve => { completar = resolve; });
  const mecanismoViejo = cargarMecanismos();
  window.fetch = url => new Promise(resolve => pendiente.push(resolve));
  const vieja = cargarHistoricos();
  set('region','subandina');
  $('region').dispatchEvent(new Event('change'));
  window.fetch = async () => json([us('napo'), us('sur', t, 5, 5, -4)]);
  pendiente.forEach(resolve => resolve(json([us('anterior', t, 5, 5, -4)])));
  completar({ lista: [a], omitidos: 0, tope: false });
  await mecanismoViejo;
  cargarMecanismosUSGS = originales;
  probar('mecanismo tardío descartado', !Mecanismos.usgs.length);
  await vieja;
  probar('respuesta histórica tardía descartada', !Historico.eventos.length, ids(Historico.eventos));
  await cargarHistoricos();
  probar('rectángulo Napo histórico', ids(Historico.eventos) === 'napo', ids(Historico.eventos));
  set('region','ecuador');
  $('region').dispatchEvent(new Event('change'));
  probar('invalidación al cambiar región', !Historico.eventos.length);
  window.fetch = real;

  const ubicacion = navigator.geolocation;
  const gps = ubicacion.getCurrentPosition;
  const portapapeles = navigator.clipboard.writeText;
  let enlace;
  navigator.clipboard.writeText = async x => { enlace = new URL(x); };
  ubicacion.getCurrentPosition = (ok, error) => error({ code: 1 });
  miUbicacion();
  escribirURL();
  probar('GPS denegado permite vista normal', parametros().has('v') && /permiso/.test($('aviso').textContent));
  ubicacion.getCurrentPosition = ok => ok({ coords: { latitude: -1.23456, longitude: -78.12345, accuracy: 10 } });
  miUbicacion();
  await new Promise(r => setTimeout(r, 600));
  await copiarEnlace();
  probar('GPS ausente en barra y copia', !parametros().has('v') && !enlace.hash.includes('v='));
  if ($('compartir-centro')) $('compartir-centro').checked = true;
  await copiarEnlace();
  const compartido = new URLSearchParams(enlace.hash.slice(1)).get('v');
  probar('centro consentido coincide con la vista', compartido?.startsWith(mapa.getCenter().lat.toFixed(4)));
  probar('consentimiento de un solo uso', enlace.hash.includes('v=') && !parametros().has('v') && !$('compartir-centro')?.checked);
  await copiarEnlace();
  probar('segunda copia sin ubicación', !enlace.hash.includes('v='));
  ubicacion.getCurrentPosition = gps;
  navigator.clipboard.writeText = portapapeles;
  return casos;
}
