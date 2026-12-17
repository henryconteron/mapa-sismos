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
  const buz2 = Math.acos(Math.min(1, -n[2]));
  const sb = Math.sin(buz2);
  if (sb < 1e-9) return { rumbo: 0, buz: 0, desliz: 0 };
  const rumbo2 = Math.atan2(-n[0], n[1]);
  const desliz2 = Math.atan2(-s[2] / sb, s[0] * Math.cos(rumbo2) + s[1] * Math.sin(rumbo2));
  return {
    rumbo: ((rumbo2 / RAD) + 360) % 360,
    buz: buz2 / RAD,
    desliz: desliz2 / RAD
  };
}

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
