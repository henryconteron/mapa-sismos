/* Valor b y ley de Omori con catálogos reales del USGS (dominio público), consultados el 30 de diciembre de 2026.
   Referencia de b: SeismoStats 1.0, UtsuBValueEstimator y Mc por máxima curvatura + 0.2, con las mismas magnitudes. */
"use strict";
const fs = require("fs"), path = require("path");
const leer = f => fs.readFileSync(path.join(__dirname, "..", "js", f), "utf8");
const tramo = (t, a, b) => t.slice(t.indexOf(a), b ? t.indexOf(b) : undefined);
const { ajustarOmori } = new Function(tramo(leer("replicas.js"), "function ventanaGK", "// ---------- Interfaz") + ";return { ajustarOmori };")();
const { estadisticaFM } = new Function(tramo(leer("analisis.js"), "function claseMagnitud") + ";return { estadisticaFM };")();
let n = 0, mal = 0;
const cerca = (a, b, tol, que) => { n++; if (!(Math.abs(a - b) <= tol)) { mal++; console.error("FALLA: " + que + ": " + a + " en vez de " + b); } };

// Ecuador y alrededores (5.5° S a 2° N, 82.5° O a 75° O), 1990 a noviembre de 2026, hasta 60 km y M ≥ 4: sismos por magnitud.
const EC = { "4.0": 53, "4.1": 81, "4.2": 84, "4.3": 144, "4.4": 171, "4.5": 150, "4.6": 128, "4.7": 72, "4.8": 79, "4.9": 59, "5.0": 39, "5.1": 38, "5.2": 15, "5.3": 18, "5.4": 15, "5.5": 14, "5.6": 9, "5.7": 4, "5.8": 7, "5.9": 4, "6.0": 6, "6.1": 3, "6.2": 5, "6.3": 4, "6.4": 1, "6.5": 1, "6.6": 1, "6.7": 1, "6.9": 1, "7.0": 1, "7.2": 1, "7.8": 1 };
const mags = Object.keys(EC).flatMap(k => Array(EC[k]).fill(+k));
let r = estadisticaFM(mags);
cerca(r.n, 1210, 0, "Ecuador: sismos"); cerca(r.nSobre, 527, 0, "Ecuador: sismos sobre Mc");
cerca(r.mc, 4.6, 1e-9, "Ecuador: Mc"); cerca(r.b, 1.0363, 5e-5, "Ecuador: b"); cerca(r.errB, 0.0482, 1e-4, "Ecuador: error de b");

// Réplicas de Pedernales, 16 de abril de 2016 (Mw 7.8), un año: días desde el principal y magnitud.
const PED = ("0.0093 4.5,0.0121 4.7,0.0215 5.5,0.0420 4.5,0.0491 4.3,0.0559 4.1,0.0968 4.8,0.1298 4.6,0.1691 4.8,0.1854 4.4,0.2391 4.6,0.3024 5.8,0.3082 4.6,0.3707 4.4,0.3924 5.6,0.8510 4.5,0.9005 4.4,1.0280 4.4,1.0908 3.9,1.3854 4.3,1.4380 4.4,1.5605 4.9,1.5671 4.1,1.7145 4.5,1.7775 4.9,1.8014 4.6,1.8348 4.1,1.8870 4.9,2.0865 4.9,2.2197 4.4,2.5478 4.4,2.7182 4.7,2.9137 4.4,2.9332 5.6,3.0761 4.2,3.0769 4.3,3.0778 4.4,3.3517 4.5,3.3578 6.2,3.3587 6,3.3738 4.1,3.3852 4.6,3.4007 4.3,3.4755 4.3,3.5102 4.2,3.6819 4.7,3.6891 4.7,3.8968 4.9,3.9395 4.8,4.5227 4.4,4.5799 4.2,5.1285 6,5.1400 5.9,5.1854 4.3,5.1896 5,5.2354 4.3,5.3706 4.8,5.4454 4.3,5.5677 4.4,5.6513 4.8,5.6531 4.9,5.6864 4.4,5.9214 4.3,6.0597 5.7,6.1722 4.8,7.3079 4.3,7.6095 4.4,8.1022 3.9,8.2971 4.1,8.8870 4.7,9.6611 4.4,9.9166 5.4,10.0067 4.1,10.0281 4.1,10.9608 4.2,11.4411 4.1,12.0779 4.3,13.0737 4.2,13.9399 4.3,16.1572 4.5,17.6942 4.5,17.9377 4.3,18.6723 4.4,19.3605 4.1,24.9626 4.2,28.4119 4.8,31.3322 6.7,31.3387 4.8,31.7001 6.9,32.2967 4.5,37.8782 4.6,44.6594 4.4,45.4213 4.9,45.6266 4.7,50.6990 4.5,64.5009 4.3,64.9764 4.1,66.6541 4.3,68.4024 4.3,80.1363 4.3,80.2617 4.2,80.2647 4.6,81.4514 4,82.1876 5.5,82.2953 4.6,84.2820 4.2,85.0851 5.9,85.0920 6.3,85.3208 4.3,88.6938 4.7,89.3152 4.4,93.0791 3.6,94.0568 5.1,95.4994 4.8,96.2728 4.3,131.1853 4.8,150.7028 4.7,193.1995 4.3,228.8172 4.6,239.6138 4.7,239.6635 5.2,239.8130 4.1,240.9564 4.4,246.3007 5.4,246.3100 4.2,246.3741 4.5,247.4523 4.8,247.5077 4.4,247.6548 4.6,247.7366 4.9,247.7477 4.1,248.0460 4.8,269.1096 4.9,273.4071 4.6,289.6000 5.5,304.1761 4.1").split(",").map(x => x.split(" ").map(Number));
r = estadisticaFM(PED.map(q => q[1]));
cerca(r.n, 136, 0, "Pedernales: réplicas"); cerca(r.mc, 4.5, 1e-9, "Pedernales: Mc"); cerca(r.b, 0.794, 5e-4, "Pedernales: b");
const t = PED.filter(q => q[1] >= 4.5 - 1e-9).map(q => q[0]), o = ajustarOmori(t, 0, 365);
cerca(o.n, 71, 0, "Pedernales: réplicas sobre Mc"); cerca(o.p, 0.867, 2e-3, "Pedernales: p"); cerca(o.c, 0.051, 2e-3, "Pedernales: c"); cerca(o.errP, 0.074, 2e-3, "Pedernales: error de p");
// El máximo no mejora al moverse en ninguna dirección (malla independiente del optimizador).
const lnL = (c, p) => { const q = 1 - p, A = Math.abs(q) < 1e-12 ? Math.log((365 + c) / c) : ((365 + c) ** q - c ** q) / q; return t.length * Math.log(t.length / A) - p * t.reduce((s, v) => s + Math.log(v + c), 0) - t.length; };
let mejor = -Infinity;
for (let a = -4; a <= 1; a += 0.02) for (let p = 0.5; p <= 2; p += 0.005) mejor = Math.max(mejor, lnL(10 ** a, p));
n++; if (!(o.logL >= mejor - 1e-6 && o.logL - mejor < 0.01)) { mal++; console.error("FALLA: verosimilitud " + o.logL + " contra la malla " + mejor); }
console.log(mal ? mal + " de " + n + " fallaron" : "Datos reales OK, " + n + " comprobaciones");
process.exit(mal ? 1 : 0);
