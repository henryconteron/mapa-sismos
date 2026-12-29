'use strict';
// Mecanismos focales: tensores, plano auxiliar y dibujo de "pelotas de playa"
// (proyección de igual área, hemisferio inferior). Sistema de coordenadas: Norte, Este, Abajo.

function tensorDesdeSDR(rumbo, buz, desliz) {
  const f = rumbo * RAD, d = buz * RAD, l = desliz * RAD;
  const sd = Math.sin(d), cd = Math.cos(d), s2d = Math.sin(2 * d), c2d = Math.cos(2 * d);
  const sl = Math.sin(l), cl = Math.cos(l);
  const sf = Math.sin(f), cf = Math.cos(f), s2f = Math.sin(2 * f), c2f = Math.cos(2 * f);
  const nn = -(sd * cl * s2f + s2d * sl * sf * sf);
  const ne = sd * cl * c2f + 0.5 * s2d * sl * s2f;
  const nd = -(cd * cl * cf + c2d * sl * sf);
  const ee = sd * cl * s2f - s2d * sl * cf * cf;
  const ed = -(cd * cl * sf - c2d * sl * cf);
  const dd = s2d * sl;
  return [[nn, ne, nd], [ne, ee, ed], [nd, ed, dd]];
}

// Tensor del USGS en convención r (arriba), t (sur), p (este) → Norte, Este, Abajo
function tensorDesdeUSE([mrr, mtt, mpp, mrt, mrp, mtp]) {
  return [
    [mtt, -mtp, mrt],
    [-mtp, mpp, -mrp],
    [mrt, -mrp, mrr]
  ];
}

function planoAuxiliar(rumbo, buz, desliz) {
  const f = rumbo * RAD, d = buz * RAD, l = desliz * RAD;
  // Normal al plano y vector de deslizamiento
  let n = [-Math.sin(d) * Math.sin(f), Math.sin(d) * Math.cos(f), -Math.cos(d)];
  let s = [
    Math.cos(l) * Math.cos(f) + Math.sin(l) * Math.cos(d) * Math.sin(f),
    Math.cos(l) * Math.sin(f) - Math.sin(l) * Math.cos(d) * Math.cos(f),
    -Math.sin(l) * Math.sin(d)
  ];
  // El plano auxiliar intercambia normal y deslizamiento
  [n, s] = [s, n];
  if (n[2] > 0) { n = n.map((v) => -v); s = s.map((v) => -v); }
  const horizontal = Math.hypot(n[0], n[1]);
  // En un plano horizontal el rumbo es arbitrario. Fijarlo al norte
  // conserva el movimiento si el deslizamiento se mide desde ese rumbo.
  if (horizontal < 1e-12) return { rumbo: 0, buz: 0, desliz: Math.atan2(-s[1], s[0]) / RAD };
  const buz2 = Math.atan2(horizontal, -n[2]);
  const rumbo2 = Math.atan2(-n[0], n[1]);
  const sf = Math.sin(rumbo2), cf = Math.cos(rumbo2);
  // Proyectar el deslizamiento en las dos direcciones del plano evita
  // dividir por el seno del buzamiento cuando este es muy pequeño.
  const ascenso = Math.cos(buz2) * (s[0] * sf - s[1] * cf) - s[2] * Math.sin(buz2);
  const desliz2 = Math.atan2(ascenso, s[0] * cf + s[1] * sf);
  return {
    rumbo: ((rumbo2 / RAD) + 360) % 360,
    buz: buz2 / RAD,
    desliz: desliz2 / RAD
  };
}

// Valores y vectores propios de una matriz simétrica 3×3 (método de Jacobi)
function autovectores3(M) {
  const A = M.map((f) => f.slice());
  const V = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let barrido = 0; barrido < 50; barrido++) {
    let fuera = 0;
    for (let p = 0; p < 2; p++) for (let q = p + 1; q < 3; q++) fuera += A[p][q] * A[p][q];
    if (fuera < 1e-30) break;
    for (let p = 0; p < 2; p++) {
      for (let q = p + 1; q < 3; q++) {
        if (Math.abs(A[p][q]) < 1e-300) continue;
        const th = 0.5 * Math.atan2(2 * A[p][q], A[q][q] - A[p][p]);
        const c = Math.cos(th), s = Math.sin(th);
        for (let k = 0; k < 3; k++) {
          const akp = A[k][p], akq = A[k][q];
          A[k][p] = c * akp - s * akq; A[k][q] = s * akp + c * akq;
        }
        for (let k = 0; k < 3; k++) {
          const apk = A[p][k], aqk = A[q][k];
          A[p][k] = c * apk - s * aqk; A[q][k] = s * apk + c * aqk;
        }
        for (let k = 0; k < 3; k++) {
          const vkp = V[k][p], vkq = V[k][q];
          V[k][p] = c * vkp - s * vkq; V[k][q] = s * vkp + c * vkq;
        }
      }
    }
  }
  return [0, 1, 2].map((i) => ({ valor: A[i][i], vector: [V[0][i], V[1][i], V[2][i]] })).sort((a, b) => b.valor - a.valor);
}

// Acimut e inmersión (grados) de un eje dado en Norte, Este, Abajo
function acimutInmersion(v) {
  let [n, e, d] = v;
  if (d < 0) { n = -n; e = -e; d = -d; }
  return { acimut: ((Math.atan2(e, n) / RAD) + 360) % 360, inmersion: Math.asin(Math.min(1, d)) / RAD };
}

// Ejes T (tensión), B (nulo) y P (presión) del tensor
function ejesPTB(M) {
  const [t, b, p] = autovectores3(M);
  return { T: acimutInmersion(t.vector), B: acimutInmersion(b.vector), P: acimutInmersion(p.vector) };
}

// Clasificación de Frohlich (1992) por la inmersión de los ejes
function clasificarFrohlich(ejes) {
  if (ejes.T.inmersion > 50) return 'Inversa';
  if (ejes.B.inmersion > 60) return 'Rumbo';
  if (ejes.P.inmersion > 60) return 'Normal';
  // La subdivisión del grupo residual es propia del mapa.
  if (Math.abs(ejes.T.inmersion - ejes.P.inmersion) < 1e-9) return 'Oblicua';
  return ejes.T.inmersion > ejes.P.inmersion ? 'Oblicua (componente inversa)' : 'Oblicua (componente normal)';
}

// Clasificación aproximada por el ángulo de deslizamiento de un solo plano (para CSV sin tensor)
function clasificarMecanismo(desliz) {
  if (!Number.isFinite(desliz)) return 'Sin clasificar';
  const r = ((desliz + 180) % 360 + 360) % 360 - 180;
  const a = Math.abs(r);
  if (a <= 30 || a >= 150) return 'Rumbo';
  if (r >= 60 && r <= 120) return 'Inversa';
  if (r <= -60 && r >= -120) return 'Normal';
  return r > 0 ? 'Oblicua inversa' : 'Oblicua normal';
}

// Devuelve un dataURL PNG con la pelota de playa. Cuadrantes de compresión rellenos con "color".
const cachePelotas = new Map();
function dibujarPelota(M, diametro, color) {
  const clave = M.flat().map((v) => v.toPrecision(4)).join(',') + '|' + diametro + '|' + color;
  if (cachePelotas.has(clave)) return cachePelotas.get(clave);
  const escala = 2;
  const n = Math.round(diametro * escala);
  const lienzo = document.createElement('canvas');
  lienzo.width = lienzo.height = n;
  const ctx = lienzo.getContext('2d');
  const img = ctx.createImageData(n, n);
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  const c = (n - 1) / 2;
  for (let py = 0; py < n; py++) {
    for (let px = 0; px < n; px++) {
      const x = (px - c) / c;           // este
      const y = (c - py) / c;           // norte
      const rr = Math.sqrt(x * x + y * y);
      if (rr > 1) continue;
      const inc = 2 * Math.asin(Math.min(1, rr / Math.SQRT2));
      const az = Math.atan2(x, y);
      const v = [Math.sin(inc) * Math.cos(az), Math.sin(inc) * Math.sin(az), Math.cos(inc)];
      let amp = 0;
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) amp += v[i] * M[i][j] * v[j];
      const k = (py * n + px) * 4;
      if (amp > 0) { img.data[k] = r; img.data[k + 1] = g; img.data[k + 2] = b; }
      else { img.data[k] = 255; img.data[k + 1] = 255; img.data[k + 2] = 255; }
      img.data[k + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  ctx.beginPath();
  ctx.arc(c, c, c, 0, 2 * Math.PI);
  ctx.lineWidth = escala;
  ctx.strokeStyle = '#111';
  ctx.stroke();
  const url = lienzo.toDataURL();
  cachePelotas.set(clave, url);
  return url;
}
