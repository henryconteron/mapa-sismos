/* Preguntas, dibujos e informe del mapa de sismos. Las piezas comunes (vistas, controles, informe) están en js/marco.js. */
/* global Marco, Estado, Ganchos, Perfil, Replicas, Slab, Volcanes, CONTORNO, METODO, CLASES_PROF, DIA, $, colorProfundidad, fallasCercanas, conteoPorFalla, estadisticaFM, calcularPerfil, profSlab, integralOmori, elegirPrincipal, cargarSismos, abrirPanel, actualizarPerfil, anchoPerfil, radioFallas, fechaCorta, fechaLocal, magMax, mediana, distanciaKm, lineasDeGeometria, combinarCapas */
(function () {
  "use strict";
  var M = Marco, D = M.D, sig = M.sig, esc = M.esc;
  var COLOR = { sismos: "#ffb27a", cerca: "#f6b3d0", hondura: "#8fd4f5", ritmo: "#ffd166", replicas: "#d5c3ea" };
  var CORTES = [["n", "Norte", 0.5], ["c", "Centro", -1.2], ["s", "Sur", -3.3]], PER = [["1", "24 horas"], ["7", "7 días"], ["30", "30 días"], ["90", "90 días"], ["365", "Un año"]];
  function lista() { return Ganchos.conjuntos.recientes(); }
  function grandes() { return lista().concat(Ganchos.conjuntos.historicos()).filter(function (e) { return isFinite(e.mag); }).sort(function (a, b) { return b.mag - a.mag; }); }
  function mayoresRecientes() { return lista().slice().sort(function (a, b) { return b.mag - a.mag; }); }
  function hayGEM() { return Estado.indice.fallas.some(function (f) { return f.origen === "GEM"; }); }
  function hay() { return lista().length > 0; }
  function carga() { return $("reload").disabled; }
  function lugar(e) { return e.lugar ? String(e.lugar).replace(/^(\d+) km ([A-Z]+) of /, function (t, k, r) { return "a " + k + " km de "; }) : e.lat.toFixed(2) + ", " + e.lon.toFixed(2); }
  function hace(t) { var d = (Date.now() - t) / DIA; return d < 1 ? "hoy o ayer" : d < 60 ? "hace " + Math.round(d) + " días" : fechaCorta(t); }
  function elegido() { var l = lista(); if (Estado.elegido && (l.indexOf(Estado.elegido) >= 0 || Ganchos.conjuntos.historicos().indexOf(Estado.elegido) >= 0)) return Estado.elegido; return grandes()[0] || null; }
  function vacio(tit) {
    var texto = carga() ? "Consultando…" : !Estado.filtros ? "Total desconocido" :
      Estado.parcial ? "Catálogo parcial" : Estado.recientes.length ? "Sin sismos visibles" :
      Estado.copia ? "Copia sin sismos" : "Sin sismos en la consulta";
    return { tit: tit, vacio: texto, nota: carga() ? "" : $("status").textContent };
  }
  function pide() { return hay() ? "" : M.et("Primero hacen falta sismos.") + M.accion("ir", "Elegir qué buscar"); }
  function ir() { M.abrir("sismos"); return false; }
  // La base GEM trae nombres como CASCALES_FAULT.
  function nom(f) { var t = f.nombre.replace(/_+/g, " ").trim(); var nombre = t === t.toUpperCase() ? t.toLowerCase().replace(/(^|[ \-(])([a-záéíóúñ])/g, function (z, a, b) { return a + b.toUpperCase(); }) : t; return identificarTraza(f, nombre); }
  function ej() { return Estado.ejemplo ? true : false; }

  // ---------------------------------------------------------------- dibujos
  var vista = null;
  /* Ecuador con los sismos encima, sin fondo externo. c: [lon, lat, semiancho en grados] */
  function mapa(o, q) {
    var u = o.letra, c = q.c || [-78.6, -1.7, 3.9], k = q.c ? Math.min(o.w, o.h) / (2 * c[2]) : Math.min(o.w / 7.8, o.h / 7.3), X = function (l) { return o.w / 2 + (l - c[0]) * k; }, Y = function (l) { return o.h / 2 - (l - c[1]) * k; }, dentro = function (x, y, m) { return x > -m && y > -m && x < o.w + m && y < o.h + m; };
    if (o.sinTexto) k = Math.max(k, o.w / 9.5);
    else if (!q.c) {
      // La consulta continental y la zona visible pueden rebasar el dibujo inicial.
      (q.sismos || []).forEach(function (e) {
        k = Math.min(k, o.w * 0.45 / Math.abs(e.lon - c[0]), o.h * 0.45 / Math.abs(e.lat - c[1]));
      });
    }
    var g = D.rect(0, 0, o.w, o.h, "#c3e4f4"), pol = function (p) { return p.map(function (z) { return [X(z[0]), Y(z[1])]; }); };
    CONTORNO.vecinos.forEach(function (p) { g += D.forma(pol(p), "#eae6ef"); }); if (X(-73) < o.w) g += D.rect(X(-73.05), 0, o.w, o.h, "#eae6ef"); /* más al este todo es tierra */ CONTORNO.ecuador.forEach(function (p) { g += D.forma(pol(p), "#cfe8c0", "stroke='#fff' stroke-width='" + D.n(u * 0.2) + "' stroke-linejoin='round'"); });
    if (q.fallas !== false) Estado.indice.fallas.forEach(function (f) { var a = f.segs, p, i, cerca = q.marca === f; for (i = 0; i < a.length; i += 4) { p = [[a[i], a[i + 1]], [a[i + 2], a[i + 3]]].map(function (z) { var ll = KM(z[0], z[1]); return [X(ll[0]), Y(ll[1])]; }); if (dentro(p[0][0], p[0][1], 60) || dentro(p[1][0], p[1][1], 60)) g += D.trazo(p, cerca ? "#d7191c" : "#a0552f", u * (cerca ? 0.4 : 0.11), cerca ? "" : "opacity='.75'"); } });
    if (q.franja) g += D.forma(q.franja.map(function (z) { return [X(z[1]), Y(z[0])]; }), "#1c1a3a", "opacity='.16'");
    var pts = []; (q.sismos || []).slice().sort(function (a, b) { return (b.mag || 0) - (a.mag || 0); }).forEach(function (e) { var x = X(e.lon), y = Y(e.lat), r = u * Math.max(0.17, 0.055 * Math.pow(1.55, e.mag || 0)); if (!dentro(x, y, r)) return; pts.push([x, y, e]); g += D.circ(x, y, r, colorProfundidad(e.prof), "fill-opacity='.85' stroke='#1c1a3a' stroke-width='" + D.n(u * 0.08) + "'"); });
    if (q.linea) g += D.trazo(q.linea.map(function (z) { return [X(z[0]), Y(z[1])]; }), "#1c1a3a", u * 0.18, "stroke-dasharray='" + D.n(u * 0.5) + " " + D.n(u * 0.4) + "'");
    if (q.sel) { g += D.estrella(X(q.sel.lon), Y(q.sel.lat), u * (o.sinTexto ? 0.9 : 1.1)); if (!o.sinTexto) g += D.placa(X(q.sel.lon), Y(q.sel.lat) - u * 1.7, u * 0.95, "M " + q.sel.mag.toFixed(1), o); }
    if (!o.sinTexto) { var km = [5, 10, 20, 50, 100, 200].filter(function (v) { return v / 111.2 * k < u * 7; }).pop() || 5, l = km / 111.2 * k, y = o.h - u * 0.7; g += D.trazo([[u, y], [u + l, y]], "#fff", u * 0.6) + D.trazo([[u, y], [u + l, y]], D.tinta, u * 0.26) + D.letra(u + l / 2, y - u * 0.5, u * 0.88, km + " km"); vista = pts; }
    return D.svg(o, g, "Mapa de Ecuador con " + pts.length + " sismos");
  }
  var kx = 6371 * Math.PI / 180, kc = kx * Math.cos(-1.5 * Math.PI / 180); function KM(x, y) { return [x / kc, y / kx]; }
  function leyenda() { return "<div class='inf-leyenda'>" + CLASES_PROF.map(function (c) { return "<span><i style='background:" + c.color + "'></i>" + c.etiqueta + "</span>"; }).join("") + "</div>"; }

  /* Corte oeste–este. r: { L, eventos: [{ along, e }], placa: [[along, prof]], volcanes: [along], costa: [along] } */
  function corte(o, r) {
    if (!r) return D.svg(o, "", "Separa los extremos del corte");
    var u = o.letra, top = o.h * 0.2, hon = r.eventos.reduce(function (a, p) { return Math.max(a, isFinite(p.e.prof) ? p.e.prof : 0); }, 0), Z = Math.max(60, Math.min(700, hon * 1.12, 700)); r.placa.forEach(function (p) { if (p[0] < r.L * 0.55 && isFinite(p[1])) Z = Math.max(Z, Math.min(p[1], 180)); }); var X = function (a) { return a / r.L * o.w; }, Y = function (z) { return top + z / Z * (o.h - top - u * 0.6); };
    var g = D.rect(0, 0, o.w, o.h, "#dff1fb") + D.rect(0, top, o.w, o.h - top, "#f0d6ae");
    var id = "k" + Math.random().toString(36).slice(2, 8), p = [];
    g += "<clipPath id='" + id + "'><rect x='0' y='" + D.n(top) + "' width='" + D.n(o.w) + "' height='" + D.n(o.h - top) + "'/></clipPath><g clip-path='url(#" + id + ")'>";
    // El recorte SVG resuelve los extremos profundos. Un vacío de la grilla interrumpe la curva.
    r.placa.concat([[0, NaN]]).forEach(function (z) {
      if (Number.isFinite(z[1])) { p.push([X(z[0]), Y(z[1])]); return; }
      if (p.length > 1) g += D.forma([[p[0][0], o.h * 2]].concat(p, [[p[p.length - 1][0], o.h * 2]]), "#c9a27c") + D.trazo(p, "#2b6fd6", u * 0.5);
      p = [];
    });
    g += "</g>";
    if (r.mar > 0) g += D.rect(0, top - u * 0.5, X(r.mar), u * 0.5, "#5aa9d6"); g += D.rect(X(Math.max(0, r.mar)), top - u * 0.4, o.w, u * 0.4, "#6fae55") + D.trazo([[0, top], [o.w, top]], D.tinta, u * 0.18);
    r.volcanes.forEach(function (a) { g += D.forma([[X(a) - u * 0.9, top - u * 0.3], [X(a) - u * 0.2, top - u * 1.7], [X(a) + u * 0.2, top - u * 1.7], [X(a) + u * 0.9, top - u * 0.3]], "#a5562f", D.borde(u * 0.14)); });
    if (!o.sinTexto) for (var z = [10, 20, 50, 100, 200].filter(function (v) { return Z / v <= 5; })[0] || 200, i = z; i < Z; i += z) g += D.trazo([[0, Y(i)], [o.w, Y(i)]], "#fff", u * 0.09, "opacity='.7'") + D.letra(u * 0.5, Y(i) + u * 0.32, u * 0.85, i + " km", { a: "start", halo: "#f0d6ae" });
    r.eventos.slice().sort(function (a, b) { return b.e.mag - a.e.mag; }).forEach(function (q) { if (!isFinite(q.e.prof)) return; g += D.circ(X(q.along), Y(q.e.prof), u * Math.max(0.2, 0.06 * Math.pow(1.55, q.e.mag || 0)), colorProfundidad(q.e.prof), "fill-opacity='.9' stroke='#1c1a3a' stroke-width='" + D.n(u * 0.08) + "'"); });
    if (!o.sinTexto) g += D.letra(u * 0.6, u * 1.35, u * 0.95, r.a || "Oeste", { a: "start" }) + D.letra(o.w - u * 0.6, u * 1.35, u * 0.95, r.b || "Este", { a: "end" }); return D.svg(o, g, "Corte con la profundidad de los sismos y la placa de Nazca");
  }
  function bandaDe(lat) { return { A: { lat: lat, lon: -81.6 }, B: { lat: lat, lon: -76 } }; }
  function cual() { if (!Perfil.A || !Perfil.B) return "t"; if (Perfil.A.lon !== -81.6 || Perfil.B.lon !== -76) return "m"; var c = CORTES.filter(function (z) { return Math.abs(Perfil.A.lat - z[2]) < 1e-6 && Math.abs(Perfil.B.lat - z[2]) < 1e-6; })[0]; return c ? c[0] : "m"; }
  // Sin corte elegido se juntan todos los sismos, proyectados sobre la línea oeste–este del centro.
  function seccion() {
    var t = cual() === "t", A = t ? bandaDe(-1.2).A : Perfil.A, B = t ? bandaDe(-1.2).B : Perfil.B;
    var l = lista(), w = anchoPerfil();
    if (t) {
      // La sección general proyecta también los extremos del catálogo reciente visible.
      l.forEach(function (e) {
        A.lon = Math.min(A.lon, e.lon - 0.01);
        B.lon = Math.max(B.lon, e.lon + 0.01);
        w = Math.max(w, Math.abs(e.lat - A.lat) * kx + 0.01);
      });
    }
    var r = calcularPerfil(A, B, w, l, { fallas: [] });
    if (!r) return null;
    var L = r.longitud, placa = [], i, mar = 0;
    for (i = 0; i <= 80; i++) { var la = A.lat + (B.lat - A.lat) * i / 80, lo = A.lon + (B.lon - A.lon) * i / 80; placa.push([L * i / 80, Slab.datos ? profSlab(la, lo) : NaN]); if (!CONTORNO.ecuador.concat(CONTORNO.vecinos).some(function (p) { return dentroDe(p, lo, la); }) && lo < -78 && mar >= L * (i - 1.5) / 80) mar = L * i / 80; }
    var v = Volcanes.cargados ? calcularPerfil(A, B, t ? 40 : w, Volcanes.lista, { fallas: [] }).dentro.map(function (p) { return p.along; }) : []; return { L: L, eventos: r.dentro, placa: placa, volcanes: v, mar: mar, todos: t, w: w, franja: r.franja, a: cual() === "m" ? "A" : "Oeste", b: cual() === "m" ? "B" : "Este", A: A, B: B };
  }
  function dentroDe(p, x, y) { var d = false; for (var i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > y) !== (p[j][1] > y) && x < (p[j][0] - p[i][0]) * (y - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) d = !d; return d; }

  /* Cada sismo es un palito: a la derecha los recientes, más alto si es más grande. */
  function palitos(o, l, t0, t1, mc) {
    var u = o.letra, x0 = o.sinTexto ? u * 0.8 : u * 2.6, x1 = o.w - u * 0.9, y0 = o.h - u * (o.sinTexto ? 1 : 2.4), m = l.filter(function (e) { return isFinite(e.mag); }), lo = Math.floor(Math.min.apply(null, m.map(function (e) { return e.mag; }).concat([mc || 9])) * 2) / 2 - 0.5, hi = Math.max.apply(null, m.map(function (e) { return e.mag; })) + 0.5, X = function (t) { return x0 + (t - t0) / (t1 - t0 || 1) * (x1 - x0); }, Y = function (v) { return y0 - (v - lo) / (hi - lo) * (y0 - u * 1.2); }, g = D.rect(0, 0, o.w, o.h, "#fff7e0");
    if (!o.sinTexto) { for (var v = Math.ceil(lo); v < hi; v++) g += D.trazo([[x0, Y(v)], [x1, Y(v)]], "#eadcae", u * 0.09) + D.letra(x0 - u * 0.5, Y(v) + u * 0.32, u * 0.88, "M" + v, { a: "end", halo: "#fff7e0" }); g += D.letra(x0, o.h - u * 0.7, u * 0.88, fechaCorta(t0), { a: "start", halo: "#fff7e0" }) + D.letra(x1, o.h - u * 0.7, u * 0.88, fechaCorta(t1), { a: "end", halo: "#fff7e0" }); }
    m.slice().sort(function (a, b) { return a.mag - b.mag; }).forEach(function (e) { var x = X(e.tiempo), y = Y(e.mag); g += D.trazo([[x, y0], [x, y]], "#c9a24a", u * 0.1) + D.circ(x, y, u * Math.max(0.2, 0.05 * Math.pow(1.5, e.mag)), colorProfundidad(e.prof), "stroke='#1c1a3a' stroke-width='" + D.n(u * 0.09) + "'"); });
    if (mc && !o.sinTexto) g += D.trazo([[x0, Y(mc)], [x1, Y(mc)]], "#e0452f", u * 0.18, "stroke-dasharray='" + D.n(u * 0.6) + " " + D.n(u * 0.45) + "'") + D.placa(x1 - u * 4, Y(mc) - u * 0.8, u * 0.85, "Mc " + mc.toFixed(1), o);
    return D.svg(o, g + D.trazo([[x0, y0], [x1, y0]], D.tinta, u * 0.2), "Sismos en el tiempo, por magnitud");
  }
  /* Réplicas acumuladas y la curva de Omori. a: { t: [días], T, K, c, p } */
  function curva(o, a) {
    var u = o.letra, x0 = o.sinTexto ? u : u * 3.2, x1 = o.w - u, y0 = o.h - u * (o.sinTexto ? 1 : 2.5), N = a.t.length * 1.08 || 1, X = function (t) { return x0 + t / a.T * (x1 - x0); }, Y = function (n) { return y0 - n / N * (y0 - u * 1.2); }, p = [[X(0), y0]], g = D.rect(0, 0, o.w, o.h, "#f3edfa"); a.t.slice().sort(function (b, c) { return b - c; }).forEach(function (t, i) { p.push([X(t), Y(i)], [X(t), Y(i + 1)]); }); p.push([X(a.T), Y(a.t.length)]);
    g += D.forma(p.concat([[X(a.T), y0]]), "#c9b3e8") + D.trazo(p, "#6b3fa0", u * 0.3); if (a.K) { var c = []; for (var i = 0; i <= 60; i++) { var s = a.T * Math.pow(i / 60, 2); c.push([X(s), Y(a.K * integralOmori(0, s, a.c, a.p))]); } g += D.trazo(c, "#e0452f", u * 0.26, "stroke-dasharray='" + D.n(u * 0.7) + " " + D.n(u * 0.5) + "'"); }
    g += D.trazo([[x0, u], [x0, y0], [x1, y0]], D.tinta, u * 0.2); if (!o.sinTexto) g += D.letra(x0 - u * 0.4, Y(a.t.length) + u * 0.3, u * 0.9, String(a.t.length), { a: "end", halo: "#f3edfa" }) + D.letra(x0, o.h - u * 0.7, u * 0.9, "el sismo", { a: "start", halo: "#f3edfa" }) + D.letra(x1, o.h - u * 0.7, u * 0.9, "día " + Math.round(a.T), { a: "end", halo: "#f3edfa" }); return D.svg(o, g, "Réplicas acumuladas con el paso de los días");
  }
  // Para las tarjetas del inicio, cuando todavía no hay datos: dibujos inventados que no se confunden con una medida.
  function azar(n) { var s = 7; function r() { return (s = (s * 16807) % 2147483647) / 2147483647; } var l = []; for (var i = 0; i < n; i++) l.push({ lon: -81.2 + r() * 4, lat: -4.5 + r() * 5.6, mag: 2.6 + 2.6 * Math.pow(r(), 3), prof: [8, 25, 50, 110][Math.floor(r() * 4)], tiempo: i * DIA }); return l; }
  var MUESTRA = azar(26);

  var F = {
    sismos: {
      nombre: "Los sismos", da: "Qué ha temblado en Ecuador", panel: "mapa-sismos", banda: "Mapa, filtros, capas, medición y línea de tiempo.",
      pregunta: function () { return "¿Qué ha temblado?"; },
      estado: function () { return { hay: hay(), texto: M.plural(lista().length, "sismo"), falta: "Buscarlos" }; },
      datos: function () { var p = $("period").value; return M.chips("per", PER.concat(p === "custom" ? [["custom", $("date-from").value + " a " + $("date-to").value]] : []), p, "En los últimos") + M.control("mag") + M.chips("zona", [["ecuador", "Todo el Ecuador"], ["subandina", "Napo"]].concat($("region").value === "vista" ? [["vista", "Lo que se ve en el mapa"]] : []), $("region").value, "Dónde") + (carga() ? M.pista("Consultando a USGS y EMSC…") : M.accion("actualizar", "Actualizar")) + leyenda(); },
      escena: function (o) { return mapa(o, { sismos: lista(), sel: Estado.elegido && lista().indexOf(Estado.elegido) >= 0 ? Estado.elegido : null }); }, ejemplo: ej, ejArriba: "der",
      toque: function (x, y) { var b = null, d = 900; (vista || []).forEach(function (p) { var z = (p[0] - x) * (p[0] - x) + (p[1] - y) * (p[1] - y); if (z < d) { d = z; b = p[2]; } }); if (b) { Estado.elegido = b; return; } Estado.elegido = null; },
      resultado: function () { if (!hay()) return vacio("Los sismos"); var l = lista(), g = mayoresRecientes()[0], e = Estado.elegido && l.indexOf(Estado.elegido) >= 0 ? Estado.elegido : null; if (e) return { tit: "El que tocaste fue de", valor: isFinite(e.mag) ? e.mag.toFixed(1) : "?", u: "M", nota: fechaLocal(e.tiempo) + ", " + lugar(e) + ". A " + (Number.isFinite(e.prof) ? sig(e.prof) : "?") + " km de hondura." }; return { tit: "Se registraron", valor: l.length, u: l.length === 1 ? "sismo" : "sismos", nota: "El mayor fue de M " + g.mag.toFixed(1) + ", " + hace(g.tiempo) + ", " + lugar(g) + ".", aviso: Estado.copia ? "Es la copia guardada del " + fechaCorta(Estado.copia) + "." : Estado.parcial ? "La respuesta llegó incompleta." : "" }; },
      acciones: { per: function (v) { if (v !== "custom") cambia("period", v); }, zona: function (v) { cambia("region", v); }, actualizar: function () { Estado.elegido = null; cargarSismos(); } },
      arte: function (o) { return mapa(o, { sismos: hay() ? lista() : MUESTRA, fallas: false }); }
    },
    cerca: {
      nombre: "La falla cercana", da: "Qué falla queda cerca de un sismo", panel: "fallas", banda: "Cuántos sismos hay cerca de cada traza, con el mapa.",
      pregunta: function () { return "¿Qué falla está cerca?"; },
      estado: function () { var e = elegido(), c = e && cercanas(e)[0]; return { hay: !!c, texto: c ? sig(c.dist) + " km" : "" }; },
      datos: function () { if (!hay()) return pide(); var l = grandes().slice(0, 12), e = elegido(); if (l.indexOf(e) < 0) l.unshift(e); Estado.menu = l; var c = cercanas(e).slice(0, 4); return M.lista("cual", "Sismo", l.map(function (z, i) { return [i, "M " + z.mag.toFixed(1) + ", " + fechaCorta(z.tiempo) + ", " + lugar(z)]; }), l.indexOf(e)) + (c.length ? "<div>" + M.et("Las trazas más cercanas") + "<div class='f-lista'>" + c.map(function (z) { return "<div class='f-dato'><b>" + sig(z.dist) + " km</b><span>" + esc(nom(z.falla)) + "</span></div>"; }).join("") + "</div></div>" : "") + M.pista("También puedes tocar un sismo en el mapa de Los sismos."); },
      escena: function (o) { var e = elegido(); if (!e) return mapa(o, { sismos: [] }); var c = cercanas(e)[0], d = c ? Math.min(3.5, Math.max(0.22, c.dist * 1.7 / 111)) : 1; return mapa(o, { sismos: lista(), sel: e, marca: c && c.falla, c: [e.lon, e.lat, d] }); }, ejemplo: ej, ejArriba: "der",
      resultado: function () { var e = elegido(); if (!e) return vacio("La falla más cercana"); var c = cercanas(e)[0]; if (!c) return { tit: "Cerca de este sismo", vacio: "Sin trazas cercanas", nota: hayGEM() ? "No se encontraron trazas cargadas a 200 km o menos." : "La base GEM no está disponible." }; return { tit: "La traza más cercana pasa a", valor: sig(c.dist), u: "km", nota: (/^Falla sin nombre/.test(nom(c.falla)) ? nom(c.falla) : "Es " + nom(c.falla)) + ". El sismo ocurrió a " + (Number.isFinite(e.prof) ? sig(e.prof) : "?") + " km de hondura.", aviso: "Estar cerca no prueba que esa falla lo causó." }; },
      acciones: { cual: function (i) { Estado.elegido = Estado.menu[+i]; }, ir: ir },
      arte: function (o) { var e = { lon: -78.2, lat: -1.1, mag: 5, prof: 10 }; return mapa(o, { sismos: MUESTRA.slice(0, 9), sel: e, marca: (cercanas(e)[0] || {}).falla, c: [e.lon, e.lat, 0.9] }); }
    },
    hondura: {
      nombre: "La hondura", da: "A qué profundidad ocurren", panel: "perfil", banda: "Corte entre dos puntos del mapa, con relieve, placa y volcanes.",
      pregunta: function () { return "¿Qué tan hondo tiembla?"; },
      estado: function () { var s = seccion(), p = s ? profs(s.eventos.map(function (z) { return z.e; })) : []; return { hay: p.length > 0, texto: p.length ? "Hasta " + Math.round(Math.max.apply(null, p)) + " km" : "" }; },
      datos: function () { if (!hay()) return pide(); var c = cual(), l = profs(lista()), n = function (a, b) { return l.filter(function (z) { return z >= a && z < b; }).length; }; return M.chips("corte", [["t", "Todos juntos"]].concat(CORTES, c === "m" ? [["m", "Mi corte"]] : []), c, "Qué corte") + M.accion("trazar", "Trazar otro en el mapa") + "<div>" + M.et("En toda la zona") + "<div class='f-lista'>" + [[n(-Infinity, 35), "menos de 35 km"], [n(35, 70), "35 a menos de 70 km"], [n(70, 150), "70 a menos de 150 km"], [n(150, Infinity), "150 km o más"]].map(function (z) { return "<div class='f-dato'><b>" + z[0] + "</b><span>" + z[1] + "</span></div>"; }).join("") + "</div></div>"; },
      escena: function (o) { var s = seccion(); return corte(o, s); }, ejemplo: ej, ejArriba: "der",
      resultado: function () { if (!hay()) return vacio("La hondura"); var s = seccion(); if (!s) return { tit: "La hondura", vacio: "Corte inválido", nota: "Separa los extremos A y B." }; var l = s.eventos.filter(function (p) { return Number.isFinite(p.e.prof); }); if (!l.length) return { tit: "En este corte", vacio: "No hay sismos", nota: "Prueba otro, o alarga el tiempo." }; var h = l.reduce(function (a, b) { return b.e.prof > a.e.prof ? b : a; }).e, f = l.filter(function (p) { return p.e.prof === 10 || p.e.prof === 33 || p.e.prof === 35; }).length; return { tit: "El más hondo está a", valor: Math.round(h.prof), u: "km", nota: "Fue de M " + h.mag.toFixed(1) + ", " + lugar(h) + ". " + (Slab.datos ? "La línea azul es la placa de Nazca, que se hunde hacia el este." : ""), aviso: f > l.length * 0.2 ? f + " están a 10, 33 o 35 km. Podrían ser profundidades prefijadas." : "" }; },
      acciones: { corte: function (v) { if (v === "t") { Perfil.A = Perfil.B = null; actualizarPerfil(); return; } var c = CORTES.filter(function (z) { return z[0] === v; })[0]; if (!c) return; var b = bandaDe(c[2]); Perfil.A = b.A; Perfil.B = b.B; confirmarAncho(60); actualizarPerfil(); }, trazar: function () { abrirPanel("perfil"); $("perfil-trazar").click(); return false; }, ir: ir },
      arte: function (o) { if (hay()) return corte(o, seccion()); return corte(o, { L: 600, mar: 130, placa: [[0, 8], [100, 18], [200, 45], [300, 85], [400, 130], [600, 215]], volcanes: [330, 365], eventos: [[60, 15, 4], [120, 25, 5], [170, 32, 3.5], [330, 8, 4], [390, 12, 3.6], [370, 118, 4.4], [440, 150, 3.8], [230, 62, 3.4], [480, 170, 4.2]].map(function (z) { return { along: z[0], e: { prof: z[1], mag: z[2] } }; }) }); }
    },
    ritmo: {
      nombre: "El ritmo", da: "Cada cuánto tiembla", panel: "graficos", banda: "Magnitud en el tiempo, acumulado, Mc y valor b.",
      pregunta: function () { return "¿Cada cuánto tiembla?"; },
      estado: function () { var a = ritmo(); return { hay: !!a, texto: a ? cada(a.dias / a.fm.nSobre) : "" }; },
      datos: function () { if (!hay()) return pide(); var a = ritmo(); if (!a) return M.et(Estado.parcial ? "Catálogo parcial. Se omite el ajuste." : "No hay datos suficientes para calcular el ritmo sobre Mc."); return "<div class='f-lista'>" + [["M " + a.fm.mc.toFixed(1), "desde aquí la lista parece completa (Mc)"], [a.fm.b ? a.fm.b.toFixed(2) + " ± " + a.fm.errB.toFixed(2) : "—", "valor b"], [a.fm.nSobre, "sismos de Mc o más"], [sig(a.dias) + " días", "de registro"]].map(function (z) { return "<div class='f-dato'><b>" + z[0] + "</b><span>" + z[1] + "</span></div>"; }).join("") + "</div>" + M.pista("Un valor b cercano a 1 es lo común: por cada sismo de M 5 hay unos diez de M 4.") + M.accion("mas", "Buscar en un año"); },
      escena: function (o) { var a = ritmo(); return a ? palitos(o, lista(), a.t0, a.t1, a.fm.mc) : palitos(o, [{ mag: 3, tiempo: 0 }].slice(1).concat([]), 0, 1, 0); }, ejemplo: ej, ejArriba: "der",
      resultado: function () { var a = ritmo(); if (!a) return hay() && !Estado.parcial ? { tit: "El ritmo", vacio: "Datos insuficientes", nota: "Hace falta estimar Mc y contar sismos desde ese umbral." } : vacio("El ritmo"); var c = cada(a.dias / a.fm.nSobre).split(" "); return { tit: "Uno de M " + a.fm.mc.toFixed(1) + " o más, cada", valor: c[0], u: c.slice(1).join(" "), nota: "En promedio, en esta zona y en estas fechas. No dice cuándo será el próximo.", aviso: [a.fm.nSobre < 50 ? "Son pocos sismos. El valor b es muy incierto." : "", avisoRitmo(lista())].filter(Boolean).join(" ") }; },
      acciones: { mas: function () { cambia("period", "365"); }, ir: ir },
      arte: function (o) { var l = hay() ? lista() : MUESTRA, t = l.map(function (e) { return e.tiempo; }); return palitos(o, l, Math.min.apply(null, t), Math.max.apply(null, t), 0); }
    },
    replicas: {
      nombre: "Las réplicas", da: "Qué siguió a un sismo grande", panel: "replicas", banda: "Ventana de búsqueda, ley de Omori, Båth y valor b.",
      pregunta: function () { return "¿Qué vino después?"; },
      estado: function () { return { hay: !!(Replicas.principal && Replicas.consulta), texto: Replicas.consulta ? M.plural(Replicas.eventos.length, "réplica") : "", falta: "Elegir un sismo" }; },
      datos: function () { var l = grandes().filter(function (e) { return e.mag >= 4.5; }).slice(0, 10), p = Replicas.principal; if (p && l.indexOf(p) < 0) l.unshift(p); Estado.menuR = l; return (l.length ? M.lista("cual", "Sismo principal", [["", "Elige uno"]].concat(l.map(function (z, i) { return [i, "M " + z.mag.toFixed(1) + ", " + fechaCorta(z.tiempo) + ", " + lugar(z)]; })), p ? l.indexOf(p) : "") : M.et("No hay sismos de M 4.5 o más en la búsqueda.") + M.accion("mas", "Buscar en un año")) + (p ? M.dos(M.campo("radio", "Radio", $("rep-radio").value, "km"), M.campo("dias", "Días", $("rep-dias").value, "")) + (Replicas.cargando ? M.pista("Consultando al USGS…") : M.accion("otra", "Buscar otra vez")) : M.pista("Se piden al USGS los sismos que siguieron, cerca del principal.")); },
      escena: function (o) { var a = Replicas.ajuste; if (Replicas.consulta && a && a.tiempos && a.tiempos.length) return curva(o, { t: a.tiempos, T: (Replicas.consulta.fin - Replicas.principal.tiempo) / DIA, K: a.enBorde ? 0 : a.K, c: a.c, p: a.p }); return mapa(o, { sismos: Replicas.eventos, sel: Replicas.principal, c: Replicas.principal ? [Replicas.principal.lon, Replicas.principal.lat, Math.max(0.3, Number($("rep-radio").value) * 1.15 / 111)] : null }); }, ejemplo: ej, ejArriba: "der",
      resultado: function () { var p = Replicas.principal, q = Replicas.consulta, e = Replicas.eventos, a = Replicas.ajuste; if (Replicas.cargando) return { tit: "Las réplicas", vacio: "Consultando…" }; if (Replicas.avisoVentana) return { tit: "Las réplicas", vacio: "Ventana inválida", nota: Replicas.avisoVentana }; if (Replicas.error) return { tit: "Las réplicas", vacio: "Sin respuesta", nota: "El USGS no contestó. Prueba otra vez." }; if (!p || !q) return { tit: "Las réplicas", vacio: p ? "Actualiza la consulta" : "Sin elegir" }; var g = e.length ? e.reduce(function (x, y) { return y.mag > x.mag ? y : x; }) : null; return { tit: "Le siguieron", valor: e.length, u: e.length === 1 ? "sismo" : "sismos", nota: "Hasta " + q.radio + " km, en " + duracionReplicas(p, q) + ", M ≥ " + q.mMin + "." + (g && !q.parcial && !q.tope ? " El mayor fue de M " + g.mag.toFixed(1) + ", " + fechaCorta(g.tiempo) + "." : "") + (a && a.K && !a.enBorde ? " El ritmo baja con p = " + a.p.toFixed(2) + "." : ""), aviso: q.parcial ? "Catálogo parcial por " + q.descartados + " descartes. Sin ajuste." : q.tope ? "La lista llegó al tope: acorta el radio o los días." : g && g.mag >= p.mag ? "Hubo uno igual o mayor: el que elegiste pudo ser un precursor." : a && a.enBorde ? "Omori sin ajuste fiable por alcanzar el límite de búsqueda." : e.length && !(a && a.K) ? "Son pocas para ajustar la ley de Omori." : "" }; },
      acciones: { cual: function (i) { if (i === "") { invalidarReplicas(true); return; } elegirPrincipal(Estado.menuR[+i], true); }, radio: function (t) { return num("rep-radio", t, 1, 1000); }, dias: function (t) { return num("rep-dias", t, 1, 3650); }, otra: function () { $("rep-analizar").click(); }, mas: function () { cambia("period", "365"); } },
      arte: function (o) { var t = []; for (var i = 0; i < 40; i++) t.push(0.1 * (Math.pow(301, (i + 0.5) / 40) - 1)); return curva(o, { t: t, T: 30, K: 40 / Math.log(301), c: 0.1, p: 1 }); }
    }
  };
  function num(id, t, a, b) { var v = M.leer(t); if (!Number.isInteger(v) || !(v >= a && v <= b)) return "Escribe un entero entre " + a + " y " + b + "."; $(id).value = v; $("rep-analizar").click(); }
  // Las trazas con el mismo nombre se juntan, sin contar dos veces un sismo.
  function profs(l) { return l.map(function (e) { return e.prof; }).filter(Number.isFinite); }
  function cercanas(e) { return fallasCercanas(Estado.indice, e.lat, e.lon, 200); }
  function cada(d) { return d >= 1.5 ? sig(d, 2) + " días" : d * 24 >= 1.5 ? sig(d * 24, 2) + " horas" : sig(d * 1440, 2) + " minutos"; }
  function finObservado(f) { return Math.min(+f.fin, Estado.hasta, Estado.copia || f.consultado || Date.now()); }
  function ritmo() {
    if (Estado.parcial || !Estado.filtros) return null;
    var l = lista(), fm = estadisticaFM(l.map(function (e) { return e.mag; }));
    var t0 = +Estado.filtros.inicio, t1 = finObservado(Estado.filtros);
    if (!fm || !fm.nSobre || t1 <= t0) return null;
    return { fm: fm, t0: t0, t1: t1, dias: (t1 - t0) / DIA };
  }
  function avisoRitmo(l) {
    var tipos = new Set(l.map(function (e) { return e.tipoMag || "?"; }));
    return tipos.size > 1 ? "Se mezclan tipos de magnitud. Mc y b pueden estar sesgados." : "";
  }
  // Cambia un filtro y vuelve a consultar un momento después, por si se cambian varios seguidos.
  var espera = 0;
  Ganchos.alBorrar.push(function () { clearTimeout(espera); Estado.menu = []; Estado.menuR = []; });
  function cambia(id, v) { $(id).value = v; $(id).dispatchEvent(new Event(id === "mag-min" ? "input" : "change")); Estado.elegido = null; Estado.ejemplo = false; clearTimeout(espera); espera = setTimeout(cargarSismos, 600); }
  function ejemplo() { clearTimeout(espera); invalidarReplicas(true); Estado.hasta = Infinity; $("tiempo").value = 1000; $("period").value = "custom"; $("tz").value = "ec"; $("date-from").value = "2016-04-16"; $("date-to").value = "2016-05-31"; $("mag-min").value = 4.5; $("mag-val").textContent = "4.5"; $("region").value = "ecuador"; $("custom-dates").hidden = $("zona-fechas").hidden = false; Estado.ejemplo = true; Estado.elegido = null; escribirURL(); cargarSismos().then(function () { if (!Estado.ejemplo) return; var g = mayoresRecientes()[0]; if (g && g.mag >= 7) elegirPrincipal(g, true); }); }

  // ---------------------------------------------------------------- informe
  function informe(ancho) {
    var l = lista(), f = Estado.filtros, c = f && f.criterios, cif = [], sec = [], bien = [], rev = [], sup = [], fal = [], refs = [], t, g = mayoresRecientes(), a = ritmo(), ZN = { ecuador: "Ecuador continental y alrededores", subandina: "zona subandina norte (Napo)", vista: "lo que se veía en el mapa" };
    if (l.length) {
      cif.push(["sismos", "Sismos", String(l.length), ""], ["sismos", "El mayor", "M " + g[0].mag.toFixed(1), ""]); var p = profs(l); if (p.length) cif.push(["hondura", "El más hondo de toda la zona", String(Math.round(Math.max.apply(null, p))), "km"]); if (a) cif.push(["ritmo", "Uno de M " + a.fm.mc.toFixed(1) + " o más, cada", cada(a.dias / a.fm.nSobre), ""]); if (Replicas.consulta) cif.push(["replicas", "Siguieron al principal", String(Replicas.eventos.length), ""]);
      t = M.tabla([["Fecha (hora de Ecuador)"], ["M", 1], ["Hondura (km)", 1], ["Lugar"]], g.slice(0, 10).map(function (e) { return [fechaLocal(e.tiempo), e.mag.toFixed(1), Number.isFinite(e.prof) ? sig(e.prof) : "—", lugar(e)]; }));
      sec.push({ t: "Los sismos", html: M.figura(mapa(M.caja(ancho, 520), { sismos: l }), "El tamaño es la magnitud y el color, la hondura. " + (hayGEM() ? "Las líneas incluyen fallas activas de GEM." : "La base GEM no está disponible.")) + leyenda() + (f ? "<p>Del " + fechaLocal(+f.inicio) + " al " + fechaLocal(finObservado(f)) + ", con M " + f.magMin + " o más, en " + ZN[c.region] + ".</p>" : "") + t.html + (g.length > 10 ? "<p class='nota'>Los diez mayores.</p>" : ""), txt: (f ? ["Del " + fechaLocal(+f.inicio) + " al " + fechaLocal(finObservado(f)) + ", M " + f.magMin + " o más, " + ZN[c.region]] : []).concat(t.txt) });
      var cf = conteoPorFalla(Estado.indice, l, radioFallas()).slice(0, 8); if (cf.length) { t = M.tabla([["Traza"], ["Sismos cerca", 1], ["M mayor", 1], ["Hondura mediana (km)", 1]], cf.map(function (z) { var x = magMax(z.eventos); return [nom(z.falla), z.eventos.length, isFinite(x) ? x.toFixed(1) : "—", sig(mediana(z.eventos.map(function (e) { return e.prof; })))]; })); sec.push({ t: "Las fallas cercanas", html: "<p>Sismos con epicentro a " + radioFallas() + " km o menos de cada traza. Estar cerca no prueba que esa falla los causó.</p>" + t.html, txt: t.txt }); } refs.push("Styron");
      var s = seccion(), profundidades = s ? profs(s.eventos.map(function (z) { return z.e; })) : []; if (profundidades.length) { sec.push({ t: "La hondura", html: M.figura(corte(M.caja(ancho, 420), s), (s.todos ? "Todos los sismos juntos, vistos desde el sur. La placa y los volcanes son los de 1.2° S." : "Sismos a " + s.w + " km o menos de la línea.") + " La escala vertical está exagerada." + (Slab.datos ? " Línea azul: techo de la placa de Nazca (Slab2)." : "")), txt: [(s.todos ? "Recientes visibles. " : "Recientes en el corte. ") + "De " + sig(Math.min.apply(null, profundidades)) + " a " + sig(Math.max.apply(null, profundidades)) + " km de hondura"] }); if (Slab.datos) refs.push("Hayes"); refs.push("Global Volcanism"); }
      if (a) { sec.push({ t: "El ritmo", html: M.figura(palitos(M.caja(ancho, 340), l, a.t0, a.t1, a.fm.mc), "Cada palito es un sismo. Punteada: desde esa magnitud la lista parece completa.") + (t = M.dl([["Completa desde (Mc)", "M " + a.fm.mc.toFixed(1)], ["Sismos de Mc o más", String(a.fm.nSobre)], ["Valor b", a.fm.b ? a.fm.b.toFixed(2) + " ± " + a.fm.errB.toFixed(2) : "sin sismos suficientes"], ["Promedio", "uno cada " + cada(a.dias / a.fm.nSobre)]])).html, txt: t.txt }); refs.push("Aki, K. (1965)", "Utsu", "Shi", "Woessner"); if (avisoRitmo(l)) rev.push(avisoRitmo(l)); if (a.fm.b && a.fm.nSobre < 50) rev.push("El valor b sale de " + a.fm.nSobre + " sismos: es muy incierto con menos de 50."); }
      if (Estado.parcial) rev.push("La respuesta llegó incompleta: " + $("status").textContent); if (Estado.copia) rev.push("Son datos de la copia guardada el " + fechaLocal(Estado.copia) + "."); var fi = l.filter(function (e) { return e.prof === 10 || e.prof === 33 || e.prof === 35; }).length; if (fi > l.length * 0.2) rev.push(fi + " de " + l.length + " sismos figuran a 10, 33 o 35 km. Esos valores por sí solos no indican si la profundidad fue medida o prefijada."); if (l.some(function (e) { return e.ambiguo; })) rev.push("Hay sismos que podrían estar repetidos entre las dos fuentes."); if (c && c.fuentes.length > 1 && !Estado.parcial && !Estado.copia) bien.push("Respondieron las dos fuentes, USGS y EMSC.");
    }
    var P = Replicas.principal, q = Replicas.consulta, aj = Replicas.ajuste; if (P && q) { var ev = Replicas.eventos, G = ev.length ? ev.reduce(function (x, y) { return y.mag > x.mag ? y : x; }) : null, om = aj && aj.K && !aj.enBorde; t = M.dl([["Principal", "M " + P.mag.toFixed(1) + ", " + fechaLocal(P.tiempo)], ["Ventana", q.radio + " km y " + duracionReplicas(P, q) + ", M ≥ " + q.mMin], [q.parcial || q.tope ? "Disponibles en el catálogo parcial" : "Siguieron", String(ev.length)]].concat(G && !q.parcial && !q.tope ? [["El mayor", "M " + G.mag.toFixed(1) + ", " + fechaCorta(G.tiempo)], ["Diferencia de magnitud", (P.mag - G.mag).toFixed(1) + " (lo típico es 1.2)"]] : [], om ? [["Ley de Omori", "p = " + aj.p.toFixed(2) + (isFinite(aj.errP) ? " ± " + aj.errP.toFixed(2) : "") + ", c = " + aj.c.toPrecision(2) + " días"]] : aj && aj.enBorde ? [["Ley de Omori", "Sin ajuste fiable por alcanzar el límite de búsqueda."]] : [])); sec.push({ t: "Las réplicas", html: (aj && aj.tiempos && aj.tiempos.length ? M.figura(curva(M.caja(ancho, 340), { t: aj.tiempos, T: (q.fin - P.tiempo) / DIA, K: om ? aj.K : 0, c: aj.c, p: aj.p }), "Réplicas acumuladas con M " + aj.mc.toFixed(1) + " o más, agrupadas en décimas." + (om ? " Punteada: ley de Omori ajustada." : "")) : "") + t.html, txt: t.txt }); refs.push("Gardner", "Ogata", "Båth"); if (q.parcial) rev.push("Catálogo parcial de réplicas por " + q.descartados + " descartes. Sin ajuste."); if (q.tope) rev.push("La lista de réplicas llegó al tope del servicio."); sup.push("Las réplicas se eligieron por distancia y tiempo. Alguna puede ser un sismo aparte."); }
    if (l.length) { sup.push("Los sismos vienen de catálogos mundiales" + (c ? " (" + c.fuentes.map(function (z) { return z.toUpperCase(); }).join(" y ") + ")" : "") + ". Les faltan los pequeños, y la posición y la hondura pueden tener errores de varios kilómetros."); if (a) sup.push("El promedio supone que el ritmo no cambia. Las secuencias de réplicas lo alteran."); fal.push("El catálogo del Instituto Geofísico (IG-EPN), que es el oficial y tiene más sismos pequeños."); if (!P) fal.push("Las réplicas de un sismo grande (ficha Las réplicas)."); } else fal.push($("status").textContent || "Los sismos.");
    return { nombre: Estado.ejemplo ? "Pedernales, abril y mayo de 2016" : "Sismos de Ecuador", tipo: "Informe de sismos", ejemplo: Estado.ejemplo ? "Es una búsqueda puesta para probar la página: el sismo de Pedernales y lo que siguió." : "", cifras: cif, secciones: sec, bien: bien, revisar: rev, supuesto: sup, falta: fal, refs: refs.length ? M.referencias(METODO.HTML, refs) : [], pie: "Hecho con Mapa de sismos. Datos: USGS y EMSC. No reemplaza al catálogo oficial del Instituto Geofísico (IG-EPN)." };
  }

  M.iniciar({
    clave: "mapa-sismos:estudio", color: COLOR, orden: ["sismos", "cerca", "hondura", "ritmo", "replicas"], datos: ["sismos", "replicas"], fichas: F, paneles: ["mapa-sismos", "fallas", "perfil", "graficos", "replicas", "metodologia"], metodo: "metodologia", abrirPanel: abrirPanel,
    tuEstudio: "Tu estudio", ejNombre: "Por ejemplo, Sismos de Napo", ejSitio: "Por ejemplo, Archidona", pregunta: "¿Dónde ha temblado?", sub: "Los sismos de Ecuador, consultados ahora mismo: dónde fueron, qué tan hondo y qué falla queda cerca.", conQue: "Busca sismos.",
    controles: { mag: { et: "Magnitud mínima", u: "M", min: 0, max: 7, base: 2.5, paso: 0.1, dec: 1, leer: function () { return Number($("mag-min").value); }, poner: function (v) { $("mag-val").textContent = Number(v).toFixed(1); cambia("mag-min", v); } } },
    hayDatos: function () { return hay() || !!Replicas.consulta || Estado.ejemplo; }, ejemplo: { es: ej, abrir: ejemplo, texto: "Es una búsqueda puesta para probar la página: el sismo de Pedernales, en abril de 2016, y lo que siguió." }, informe: informe
  });
  Ganchos.trasFallas.push(M.refrescar); Ganchos.trasCambio.push(M.refrescar);
})();
