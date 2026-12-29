'use strict';
// Cercanía de sismos a fallas, perfiles de profundidad y estadística de frecuencia-magnitud.

// Proyección común para la región (Ecuador está cerca del ecuador, el error es < 1 %)
const PROY = proyector(-1.5);

// ---------- Índice de fallas ----------
function crearIndiceFallas() {
  return { fallas: [] };
}

function agregarFallas(indice, geojson, origen) {
  for (const f of geojson.features || []) {
    const lineas = lineasDeGeometria(f.geometry);
    if (!lineas.length) continue;
    const segs = [];
    let minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity;
    for (const linea of lineas) {
      for (let i = 0; i < linea.length; i++) {
        const [x, y] = PROY.aKm(linea[i][1], linea[i][0]);
        minx = Math.min(minx, x); maxx = Math.max(maxx, x);
        miny = Math.min(miny, y); maxy = Math.max(maxy, y);
        if (i > 0) {
          const [px, py] = PROY.aKm(linea[i - 1][1], linea[i - 1][0]);
          segs.push(px, py, x, y);
        }
      }
    }
    if (!segs.length) continue;
    const props = f.properties || {};
    indice.fallas.push({
      nombre: String(props.name || props.nombre || 'Falla sin nombre'),
      props, origen,
      segs: Float64Array.from(segs),
      bbox: [minx, miny, maxx, maxy]
    });
  }
}

function distanciaAFalla(falla, x, y) {
  let d = Infinity;
  const s = falla.segs;
  for (let i = 0; i < s.length; i += 4) {
    d = Math.min(d, distPuntoSegmento(x, y, s[i], s[i + 1], s[i + 2], s[i + 3]));
  }
  return d;
}

// Fallas a menos de "radio" km de un punto, ordenadas por distancia
function fallasCercanas(indice, lat, lon, radio) {
  const [x, y] = PROY.aKm(lat, lon);
  const salida = [];
  for (const f of indice.fallas) {
    const [a, b, c, d] = f.bbox;
    if (x < a - radio || x > c + radio || y < b - radio || y > d + radio) continue;
    const dist = distanciaAFalla(f, x, y);
    if (dist <= radio) salida.push({ falla: f, dist });
  }
  return salida.sort((p, q) => p.dist - q.dist);
}

// Para cada falla, los sismos cuyo epicentro está a ≤ radio km de la traza
function conteoPorFalla(indice, eventos, radio) {
  const conteo = new Map();
  for (const e of eventos) {
    for (const { falla } of fallasCercanas(indice, e.lat, e.lon, radio)) {
      if (!conteo.has(falla)) conteo.set(falla, []);
      conteo.get(falla).push(e);
    }
  }
  return [...conteo.entries()]
    .map(([falla, lista]) => ({ falla, eventos: lista }))
    .sort((a, b) => b.eventos.length - a.eventos.length);
}

// ---------- Perfil de profundidad ----------
// A y B son {lat, lon}. Devuelve los sismos dentro de la franja de ±semiancho km.
function calcularPerfil(A, B, semiancho, eventos, indice) {
  const [ax, ay] = PROY.aKm(A.lat, A.lon);
  const [bx, by] = PROY.aKm(B.lat, B.lon);
  const L = Math.hypot(bx - ax, by - ay);
  if (L < 0.01) return null;
  const ux = (bx - ax) / L, uy = (by - ay) / L;
  const dentro = [];
  for (const e of eventos) {
    const [x, y] = PROY.aKm(e.lat, e.lon);
    const along = (x - ax) * ux + (y - ay) * uy;
    const perp = -(x - ax) * uy + (y - ay) * ux;
    if (along >= 0 && along <= L && Math.abs(perp) <= semiancho) dentro.push({ e, along, perp });
  }
  // Cruces de la línea del perfil con las trazas de falla
  const cruces = [];
  for (const f of indice.fallas) {
    const s = f.segs, posiciones = new Set();
    for (let i = 0; i < s.length; i += 4) {
      const t = interseccion(ax, ay, bx, by, s[i], s[i + 1], s[i + 2], s[i + 3]);
      // Dos segmentos consecutivos pueden compartir el mismo punto de cruce.
      if (t === null || posiciones.has(t.toFixed(12))) continue;
      posiciones.add(t.toFixed(12));
      cruces.push({ nombre: f.nombre, along: t * L });
    }
  }
  // Polígono de la franja en coordenadas geográficas, para dibujarlo en el mapa
  const nx = -uy * semiancho, ny = ux * semiancho;
  const franja = [[ax + nx, ay + ny], [bx + nx, by + ny], [bx - nx, by - ny], [ax - nx, ay - ny]]
    .map(([x, y]) => PROY.aGrados(x, y));
  return { longitud: L, dentro, cruces, franja, semiancho };
}

// Parámetro t (0–1) sobre P1-P2 donde cruza Q1-Q2, o null
function interseccion(p1x, p1y, p2x, p2y, q1x, q1y, q2x, q2y) {
  const rx = p2x - p1x, ry = p2y - p1y, sx = q2x - q1x, sy = q2y - q1y;
  const den = rx * sy - ry * sx;
  if (Math.abs(den) < 1e-12) return null;
  const t = ((q1x - p1x) * sy - (q1y - p1y) * sx) / den;
  const u = ((q1x - p1x) * ry - (q1y - p1y) * rx) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? t : null;
}

// ---------- Frecuencia-magnitud ----------
// Mc por máxima curvatura (+0.2, Woessner y Wiemer 2005), b por máxima verosimilitud con corrección por
// intervalo de magnitud (Aki 1965; Utsu 1965) y su error estándar según Shi y Bolt (1982)
function claseMagnitud(v, dM = 0.1) {
  return Math.round(v / dM) * dM;
}

function estadisticaFM(mags, dM = 0.1) {
  const m = mags.filter(Number.isFinite).map((v) => claseMagnitud(v, dM));
  if (m.length < 2) return null;
  const hist = new Map();
  for (const v of m) {
    const k = v.toFixed(1);
    hist.set(k, (hist.get(k) || 0) + 1);
  }
  let modo = null, maxN = -1;
  for (const [k, n] of hist) if (n > maxN || (n === maxN && Number(k) < Number(modo))) { maxN = n; modo = k; }
  const mc = Number(modo) + 0.2;
  const sobre = m.filter((v) => v >= mc - 1e-9);
  let b = null, errB = null;
  if (sobre.length >= 2) {
    const media = sobre.reduce((s, v) => s + v, 0) / sobre.length;
    const den = media - (mc - dM / 2);
    if (den > 0) {
      b = Math.LOG10E / den;
      // Error estándar de Shi y Bolt (1982)
      const n = sobre.length;
      const sc = sobre.reduce((q, v) => q + (v - media) ** 2, 0);
      errB = 2.30 * b * b * Math.sqrt(sc / (n * (n - 1)));
    }
  }
  const bins = [...hist.keys()].map(Number).sort((p, q) => p - q);
  const incremental = bins.map((k) => [k, hist.get(k.toFixed(1))]);
  const acumulada = bins.map((k) => [k, m.filter((v) => v >= k - 1e-9).length]);
  return { mc, b, errB, nSobre: sobre.length, n: m.length, incremental, acumulada };
}
