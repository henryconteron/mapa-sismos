async (tiempos) => {
  const casos = [];
  const comprobar = (nombre, ok, detalle = '') => casos.push([nombre, !!ok, detalle]);
  const original = window.fetch;
  const evento = (id, hora) => ({
    id, geometry: { coordinates: [-78, -1, 30] },
    properties: { time: hora, mag: 5, magType: 'mw', detail: 'https://example.invalid/detalle' }
  });
  const ahora = Date.now();
  const us = evento('us', ahora - 86400000);
  const em = evento('em', new Date(ahora - 3600000).toISOString());
  // EMSC usa Z negativa para hipocentros bajo la superficie.
  em.geometry.coordinates[2] = -30;
  em.properties.depth = 30;
  const respuesta = (estado, features) => estado === 200
    ? Response.json({ features }) : new Response(null, { status: estado });
  const simular = (u, e) => {
    window.fetch = async url => String(url).includes('seismicportal')
      ? respuesta(e, [em]) : respuesta(u, [us]);
  };
  const recientes = async (u, e) => {
    simular(u, e);
    await cargarSismos();
    return $('status').textContent;
  };
  const exportados = () => eventosExportar().length;
  localStorage.clear();
  let msg = await recientes(200, 200);
  comprobar('dos fuentes', exportados() === 2, msg);
  const fechaOriginal = +Estado.filtros.fin;
  estado('Aviso independiente');
  comprobar('estado persistente', $('status').textContent === msg);
  const copiaInicial = Ganchos.respaldo.recuperar();
  comprobar('copia con origen y recuentos', copiaInicial?.conteo?.length === 2 &&
    copiaInicial.filtros.criterios.fuentes.length === 2);
  $('mag-min').value = 7;
  $('mag-min').dispatchEvent(new Event('input'));
  comprobar('edición invalida datos antiguos', !exportados());
  $('mag-min').value = 2.5;
  msg = await recientes(200, 503);
  comprobar('parcial sin perder copia', /parcial/i.test(msg) && exportados() === 1 &&
    Ganchos.respaldo.recuperar()?.eventos.length === 2, msg);
  msg = await recientes(503, 503);
  comprobar('copia compatible', /copia/i.test(msg) && exportados() === 2, msg);
  comprobar('fecha real de copia', +Estado.filtros?.fin === fechaOriginal);
  for (const id of ['dedupe', 'src-emsc']) {
    $(id).checked = false;
    await recientes(503, 503);
    comprobar('rechaza copia al cambiar ' + id, !exportados());
    $(id).checked = true;
  }
  $('region').value = 'subandina';
  $('mag-min').value = 7;
  msg = await recientes(503, 503);
  comprobar('Napo M7 sin datos ajenos', !exportados() && /filtros/i.test(msg), msg);
  $('region').value = 'ecuador';
  $('mag-min').value = 2.5;
  await recientes(200, 200);
  localStorage.clear();
  msg = await recientes(503, 503);
  comprobar('503 sin respaldo', !exportados() && !/0 sismos/i.test(msg), msg);
  localStorage.setItem('mapa-sismos:recientes:v1', JSON.stringify({ guardado: ahora, eventos: [eventoUSGS(us)] }));
  await recientes(503, 503);
  comprobar('respaldo antiguo no aplicable', !exportados());
  localStorage.clear();
  msg = await recientes(204, 204);
  comprobar('204 es vacío', !exportados() && /0 sismos/i.test(msg), msg);
  await recientes(503, 503);
  comprobar('copia válida de respuesta vacía', !exportados() && /copia local/i.test($('status').textContent));
  const guardar = Storage.prototype.setItem;
  Storage.prototype.setItem = () => { throw new DOMException('Cuota', 'QuotaExceededError'); };
  try {
    msg = await recientes(200, 200);
    comprobar('cuota', exportados() === 2 && /no se pudo guardar/i.test(msg), msg);
  } finally { Storage.prototype.setItem = guardar; }

  const usgs = cargarUSGS;
  $('src-emsc').checked = false;
  try {
    for (const n of [4001, 20000]) {
      cargarUSGS = async () => Array.from({ length: n }, (_, i) =>
        ({ ...eventoUSGS(us), id: String(i), mag: i ? 1 : 5 }));
      if (n === 4001) $('mag-min').value = 0;
      else $('mag-min').value = 2.5;
      await cargarSismos();
      msg = $('status').textContent;
      comprobar('límite ' + n, n === 4001
        ? /4001/.test(msg) && /copia/i.test(msg) && Ganchos.respaldo.recuperar()?.eventos.length !== 4000
        : /tope|límite/i.test(msg) && /parcial/i.test(msg), msg);
    }
  } finally { cargarUSGS = usgs; }
  localStorage.clear();
  const timer = window.setTimeout;
  window.setTimeout = (fn, ms, ...args) => timer(fn, ms >= 10000 ? 5 : ms, ...args);
  window.fetch = (url, opts) => new Promise((resolve, reject) => {
    opts?.signal?.addEventListener('abort', () => reject(opts.signal.reason));
    timer(() => resolve(respuesta(204)), 200);
  });
  try {
    await cargarSismos();
    msg = $('status').textContent;
    comprobar('plazo de espera', /tiempo|plazo/i.test(msg) && !$('reload').disabled, msg);
  } finally { window.setTimeout = timer; }
  $('src-emsc').checked = true;
  window.fetch = async url => respuesta(url.includes('iscgemsup') ? 503 : 200, [us]);
  await cargarHistoricos();
  msg = $('estado-hist')?.textContent || $('status').textContent;
  comprobar('suplemento fallido', /parcial/i.test(msg) && /suplement/i.test(msg), msg);
  window.fetch = async url => respuesta(url.includes('iscgemsup') ? 200 : 503, [us]);
  await cargarHistoricos();
  msg = $('estado-hist')?.textContent || $('status').textContent;
  comprobar('principal fallido', /parcial/i.test(msg) && /principal/i.test(msg) && Historico.eventos.length === 1);
  simular(503, 503);
  await cargarHistoricos();
  comprobar('histórico fallido sin remanentes', Historico.eventos.length === 0);
  window.fetch = async url => respuesta(url.includes('detalle') ? 503 : 200, [us]);
  await cargarMecanismos();
  msg = $('estado-fm')?.textContent || $('status').textContent;
  comprobar('detalle omitido', /parcial/i.test(msg) && /1 detalle/i.test(msg), msg);

  window.fetch = original;
  await cargarSlab();
  mapa.addLayer(capaSlab);
  const a = { lat: 0, lon: -84 }, b = { lat: 0, lon: -74 };
  const r = calcularPerfil(a, b, 10, [{ ...eventoUSGS(us), lat: 0, prof: 100 }], Estado.indice);
  const real = slabEnPerfil(a, b, r.longitud);
  const vacio = real.map(q => ({ ...q, prof: NaN }));
  const completo = real.map(q => ({ ...q, prof: 75 }));
  const cv = document.body.appendChild(document.createElement('canvas'));
  for (const slab of [real, vacio, completo, null]) {
    r.slab = slab;
    const punto = graficoPerfil(cv, r, null).find(q => q.evento);
    comprobar('perfil huecos=' + (slab?.filter(q => !Number.isFinite(q.prof)).length ?? 'sin capa'),
      Number.isFinite(punto?.y), String(punto?.y));
  }
  // El trazo discontinuo del modelo debe reiniciarse tras un hueco interior.
  const ctx = cv.getContext('2d');
  const trazos = [], camino = [];
  const comenzar = ctx.beginPath.bind(ctx), pintar = ctx.stroke.bind(ctx);
  ctx.beginPath = () => { camino.length = 0; comenzar(); };
  ctx.stroke = () => {
    if (ctx.getLineDash().join(',') === '8,5') trazos.push(...camino);
    pintar();
  };
  for (const metodo of ['moveTo', 'lineTo']) {
    const dibujar = ctx[metodo].bind(ctx);
    ctx[metodo] = (x, y) => {
      camino.push(metodo);
      dibujar(x, y);
    };
  }
  r.slab = [10, 20, NaN, 40, 50].map((prof, i) => ({ prof, along: i * 50 }));
  graficoPerfil(cv, r, null);
  comprobar('sin puente entre tramos', trazos.join() === 'moveTo,lineTo,moveTo,lineTo', trazos);
  cv.remove();
  Replicas.principal = eventoUSGS(us);
  abrirHoja('replicas');
  for (const code of [503, 204, 503]) {
    simular(code, code);
    await analizarReplicas();
    redibujarHoja();
    msg = $('rep-texto').textContent;
    comprobar('réplicas ' + code, code === 204 ? /catálogo0/.test(msg)
      : /no pude|no se pudo|error/i.test(msg) && !Replicas.ajuste, msg.slice(0, 130));
  }
  // Aislar el tope de consulta del error anterior.
  Replicas.error = false;
  Replicas.consulta = { radio: 50, dias: 7, fin: ahora, tope: true };
  Replicas.eventos = tiempos.map((t, i) => ({
    tiempo: us.properties.time + t * 8640000, mag: i % 2 ? 3 : 4
  }));
  calcularReplicas();
  comprobar('sin ajuste con tope', !Replicas.ajuste);
  $('graf-conjunto').value = 'replicas';
  abrirHoja('graficos');
  comprobar('sin b en gráficos de réplicas truncadas', /parcial/i.test($('texto-b').textContent) &&
    !Hoja.puntos.fm.length);
  abrirHoja('replicas');
  Replicas.consulta.tope = false;
  calcularReplicas();
  comprobar('ajuste completo habilitado', Number.isFinite(Replicas.ajuste?.K));
  for (const tope of [true, false]) {
    Replicas.consulta.tope = tope;
    Replicas.ajuste = { mc: 3, b: 1, K: 6, p: 1, c: .1, n: 50, tiempos, errB: .1 };
    comprobar('sin probabilidad tope=' + tope, !textoReplicas().includes('Próximos 7 días'));
  }
  let soltar;
  window.fetch = () => new Promise(resolve => { soltar = resolve; });
  const vieja = analizarReplicas();
  simular(204, 204);
  await analizarReplicas();
  soltar(respuesta(200, [evento('tardia', ahora - 30000)]));
  await vieja;
  comprobar('respuesta de réplicas fuera de orden', !Replicas.eventos.length && !Replicas.error);
  const aj = ajustarOmori(tiempos, 0, 10);
  comprobar('Omori por cuantiles', Math.abs(aj.p - 1) < .01 && Math.abs(aj.c - .1) < .002 &&
    Math.abs(aj.K - 300 / Math.log(101)) < .2, [aj.p, aj.c, aj.K]);
  abrirPanel('metodologia');
  await recientes(200, 200);
  window.fetch = async () => new Promise(resolve => setTimeout(() => resolve(respuesta(200, [us])), 20));
  const pendiente = cargarSismos();
  comprobar('sin exportación durante la carga', !exportados());
  $('mag-min').value = 7;
  await pendiente;
  comprobar('filtro cambiado en vuelo', !exportados() && !$('reload').disabled);
  $('mag-min').value = 2.5;
  await recientes(200, 200);
  escribirURL();
  window.fetch = original;
  return casos;
}
