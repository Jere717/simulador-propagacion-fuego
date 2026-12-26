// Modelo simplificado de propagación multifoco: viento y humedad por hora y por foco, cortafuegos con
// ancho, vegetación, pendiente y agua de apoyo, y saltos de pavesas con probabilidad (también sobre agua).
// Planificación y capacitación. No es un predictor operativo: validar con datos y criterio de campo.
export const COMB = {
  0: ['Sin dato (intermedio)', 0.6, '#bdbdbd'],
  1: ['Bosque', 0.35, '#2f5d3a'],
  2: ['Matorral', 0.7, '#8fa15a'],
  3: ['Pastizal', 1.2, '#e7c05b'],
  4: ['Cultivo', 0.9, '#d9c07a'],
  5: ['Urbano (no propaga)', 0, '#8b8b8b'],
  6: ['Roca o arena (no propaga)', 0, '#c8b89a'],
  7: ['Humedal (propaga lento)', 0.15, '#4f9d8a'],
  8: ['Agua (bloquea)', 0, '#2c5f8a']
};
export const INT = { alta: 1.25, media: 1, baja: 0.75 };
export const BANDAS = [1, 2, 3, 6, 12, 24];                 // horas de las isócronas
const D = Math.PI / 180;
const OFFS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1], [2, 1], [2, -1], [-2, 1], [-2, -1], [1, 2], [-1, 2], [1, -2], [-1, -2]]
  .map(([di, dj]) => ({ di, dj, len: Math.hypot(di, dj), b: (Math.atan2(di, -dj) / D + 360) % 360 }));
// Qué tan fácil es que una pavesa encienda cada cobertura (0 = no enciende)
const RECEP = { 0: 0.6, 1: 0.9, 2: 0.8, 3: 1, 4: 0.7, 5: 0.5, 6: 0, 7: 0.2, 8: 0 };
// Vegetación a retirar para un cortafuego: factor sobre el ancho de referencia
const FR = { 0: 1, 1: 1.5, 2: 1, 3: 0.6, 4: 0.6, 5: 0, 6: 0, 7: 0, 8: 0 };

export function crearGrilla(w, s, e, n, cellM = 50) {
  const dLat = cellM / 110540, dLng = cellM / (111320 * Math.cos(((s + n) / 2) * D));
  const nx = Math.round((e - w) / dLng), ny = Math.round((n - s) / dLat);
  return { w, s, e, n, nx, ny, N: nx * ny, dLat, dLng, cellM, lng: i => w + (i + 0.5) * dLng, lat: j => n - (j + 0.5) * dLat };
}

export function celdaDe(G, lng, lat) {
  const i = Math.floor((lng - G.w) / G.dLng), j = Math.floor((G.n - lat) / G.dLat);
  return i < 0 || j < 0 || i >= G.nx || j >= G.ny ? -1 : j * G.nx + i;
}

// Pendiente (grados) y rumbo de máxima pendiente (hacia arriba), por diferencias centrales.
export function derivadas(G, z) {
  const sl = new Float32Array(G.N), ub = new Float32Array(G.N), m = G.cellM;
  for (let j = 0; j < G.ny; j++) for (let i = 0; i < G.nx; i++) {
    const iw = Math.max(i - 1, 0), ie = Math.min(i + 1, G.nx - 1), jn = Math.max(j - 1, 0), js = Math.min(j + 1, G.ny - 1), k = j * G.nx + i;
    const dE = (z[j * G.nx + ie] - z[j * G.nx + iw]) / ((ie - iw) * m);
    const dN = (z[jn * G.nx + i] - z[js * G.nx + i]) / ((js - jn) * m);
    sl[k] = Math.min(45, Math.atan(Math.hypot(dE, dN)) / D);
    ub[k] = (Math.atan2(dE, dN) / D + 360) % 360;
  }
  return { sl, ub };
}

// Velocidad de avance (km/h) hacia el rumbo b. c0: base de la celda con humedad y sol; c: condiciones del foco.
export function velocidad(c0, s, u, b, c) {
  return c0 * Math.exp(0.03 * c.viento * Math.cos((b - c.wd) * D)) * Math.exp(0.03 * s * Math.cos((b - u) * D));
}

// Base de propagación por celda (0 en agua, urbano y roca) y factor de exposición al sol según la ladera.
export function preparar(G, Tr) {
  const base = new Float32Array(G.N), sun = new Float32Array(G.N);
  for (let k = 0; k < G.N; k++) {
    base[k] = Tr.agua[k] ? 0 : COMB[Tr.fuel[k]][1];
    sun[k] = Math.max(0, -Math.cos(Tr.ub[k] * D));
  }
  return { base, sun };
}

// Distancia (m) al agua más cercana dentro del radio. Null si no hay agua en ese radio.
export function aguaCercana(G, Tr, lng, lat, radioM = 1000) {
  const i0 = (lng - G.w) / G.dLng, j0 = (G.n - lat) / G.dLat, r = radioM / G.cellM;
  let best = Infinity;
  for (let j = Math.floor(j0 - r); j <= Math.ceil(j0 + r); j++) for (let i = Math.floor(i0 - r); i <= Math.ceil(i0 + r); i++) {
    if (i < 0 || j < 0 || i >= G.nx || j >= G.ny || !Tr.agua[j * G.nx + i]) continue;
    const d = Math.hypot(i + 0.5 - i0, j + 0.5 - j0) * G.cellM;
    if (d < best && d <= radioM) best = d;
  }
  return best === Infinity ? null : best;
}

// Cortafuegos: máscara de paso por celda (1 libre, 0.3 parcial, 0 cortado) y estadísticas por trazo.
// Ancho de referencia = 0,25 × ráfaga (mínimo 4 m), ajustado por vegetación.
export function mascaraCortafuegos(G, Tr, cfs, rafRef) {
  const mask = new Float32Array(G.N).fill(1), stats = [], req0 = Math.max(4, 0.25 * rafRef);
  const pix = p => [(p[0] - G.w) / G.dLng, (G.n - p[1]) / G.dLat];
  for (const cf of cfs) {
    const marca = new Uint8Array(G.N), r = cf.ancho / 2 / G.cellM, pts = cf.pts.map(pix);
    for (let s = 0; s < pts.length - 1; s++) {
      const [x0, y0] = pts[s], [x1, y1] = pts[s + 1];
      const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2));
      for (let q = 0; q <= n; q++) {
        const x = x0 + ((x1 - x0) * q) / n, y = y0 + ((y1 - y0) * q) / n;
        for (let j = Math.floor(y - r - 1); j <= Math.ceil(y + r + 1); j++) for (let i = Math.floor(x - r - 1); i <= Math.ceil(x + r + 1); i++) {
          if (i >= 0 && j >= 0 && i < G.nx && j < G.ny && (i + 0.5 - x) ** 2 + (j + 0.5 - y) ** 2 <= r * r) marca[j * G.nx + i] = 1;
        }
      }
    }
    const st = { cells: 0, completo: 0, parcial: 0, pendiente: 0, urbano: 0, agua: 0, req: Math.round(req0) };
    for (let k = 0; k < G.N; k++) {
      if (!marca[k]) continue;
      st.cells++;
      if (Tr.agua[k]) { st.agua++; continue; }
      const f = Tr.fuel[k];
      if (f === 5 || f === 6) st.urbano++;
      let v = cf.ancho >= req0 * FR[f] ? 0 : 0.3;
      if (Tr.sl[k] > 30) { st.pendiente++; v = Math.max(v, 0.3); }
      if (v === 0) st.completo++; else st.parcial++;
      mask[k] = Math.min(mask[k], v);
    }
    stats.push(st);
  }
  return { mask, stats };
}

function cola() {
  const k = [], v = [];
  return {
    get size() { return k.length; },
    push(key, val) {
      let i = k.length; k.push(key); v.push(val);
      while (i > 0) { const p = (i - 1) >> 1; if (k[p] <= key) break; k[i] = k[p]; v[i] = v[p]; i = p; }
      k[i] = key; v[i] = val;
    },
    pop() {
      const top = [k[0], v[0]], lk = k.pop(), lv = v.pop(), n = k.length;
      if (n) {
        let i = 0;
        for (;;) {
          let c = 2 * i + 1;
          if (c >= n) break;
          if (c + 1 < n && k[c + 1] < k[c]) c++;
          if (k[c] >= lk) break;
          k[i] = k[c]; v[i] = v[c]; i = c;
        }
        k[i] = lk; v[i] = lv;
      }
      return top;
    }
  };
}

// Tiempo (minutos desde el inicio del escenario) de llegada del frente de un foco a cada celda.
// El viento y la humedad cambian por hora: se usan los valores de la hora en que el frente pasa por cada celda.
function propagar(G, PR, Tr, f, H, mask) {
  const T = new Float64Array(G.N).fill(Infinity), k0 = celdaDe(G, f.lng, f.lat), mult = INT[f.intensidad], tope = H * 60;
  const q = cola();
  T[k0] = f.min; q.push(f.min, k0);
  while (q.size) {
    const [d, k] = q.pop();
    if (d > T[k]) continue;
    const c = f.hc[Math.min(H - 1, Math.floor(d / 60))];
    const c0 = PR.base[k] * c.fH * (1 + 0.25 * c.Ihr * PR.sun[k]);
    if (c0 <= 0) continue;
    const i = k % G.nx, j = (k - i) / G.nx;
    for (const o of OFFS) {
      const ni = i + o.di, nj = j + o.dj;
      if (ni < 0 || nj < 0 || ni >= G.nx || nj >= G.ny) continue;
      const nk = nj * G.nx + ni, mk = mask ? mask[nk] : 1;
      if (mk === 0 || Tr.agua[nk] || PR.base[nk] === 0) continue;
      const v = velocidad(c0, Tr.sl[k], Tr.ub[k], o.b, c) * mult * mk;
      if (v <= 0) continue;
      const t = d + (60 * o.len * G.cellM) / 1000 / v;
      if (t < T[nk] && t <= tope) { T[nk] = t; q.push(t, nk); }
    }
  }
  return T;
}

// Saltos de pavesas: desde celdas quemadas, una pavesa viaja a sotavento (distancia según ráfagas).
// La probabilidad baja con el ancho de agua que cruza y depende de la humedad y de la vegetación de destino.
function saltos(G, Tr, Ts, act, H) {
  const P = new Float32Array(G.N), cs = G.cellM, paso = 3;
  act.forEach((f, i) => {
    const T = Ts[i], pI = f.intensidad === 'alta' ? 1 : f.intensidad === 'media' ? 0.7 : 0.4;
    for (let j = 0; j < G.ny; j += paso) for (let a = 0; a < G.nx; a += paso) {
      const k = j * G.nx + a, t = T[k];
      if (t === Infinity || Tr.agua[k]) continue;
      const c = f.hc[Math.min(H - 1, Math.floor(t / 60))];
      const steps = Math.round(Math.min(2500, 20 * c.raf) / cs);
      const dx = Math.sin(c.wd * D), dy = -Math.cos(c.wd * D);
      const pw = 0.5 * pI * Math.min(1, c.raf / 60) * Math.min(1, Math.max(0.1, (30 - c.humedad) / 22));
      let agua = 0;
      for (let s = 1; s <= steps; s++) {
        const x = Math.round(a + dx * s), y = Math.round(j + dy * s);
        if (x < 0 || y < 0 || x >= G.nx || y >= G.ny) break;
        const q = y * G.nx + x;
        if (Tr.agua[q]) agua++;
        if (s === steps) {
          const p = pw * RECEP[Tr.fuel[q]] * Math.exp(-(agua * cs) / 600);
          if (p > P[q]) P[q] = p;
        }
      }
    }
  });
  return P;
}

// Simulación multifoco. Cada foco trae su pronóstico horario en f.hc; `mask` es el cortafuego (o null).
export function simular(G, Tr, lista, H, mask = null) {
  const PR = preparar(G, Tr), tope = H * 60;
  const act = lista.filter(f => {
    const k = celdaDe(G, f.lng, f.lat);
    return f.activo && k >= 0 && PR.base[k] > 0 && f.min < tope;
  });
  if (!act.length) return null;
  const Ts = act.map(f => propagar(G, PR, Tr, f, H, mask));
  const best = new Float64Array(G.N).fill(Infinity), sec = new Float64Array(G.N).fill(Infinity);
  for (const T of Ts) for (let k = 0; k < G.N; k++) {
    const t = T[k];
    if (t < best[k]) { sec[k] = best[k]; best[k] = t; }
    else if (t < sec[k]) sec[k] = t;
  }
  let n = 0, contacto = Infinity;
  for (let k = 0; k < G.N; k++) { if (best[k] === Infinity) continue; n++; if (sec[k] < contacto) contacto = sec[k]; }
  // Diagnóstico por foco: velocidad máxima teórica con la ráfaga más fuerte del horizonte.
  const info = act.map((f, i) => {
    const c0 = f.hc[0], gmax = Math.max(...f.hc.map(c => c.raf)), mult = INT[f.intensidad], T = Ts[i];
    let vmax = 0, vladera = 0;
    for (let k = 0; k < G.N; k++) {
      if (T[k] === Infinity) continue;
      const v = PR.base[k] * c0.fH * (1 + 0.25 * c0.Ihr * PR.sun[k]) * Math.exp(0.03 * gmax) * Math.exp(0.03 * Tr.sl[k]) * mult;
      if (v > vmax) vmax = v;
      if (Tr.sl[k] > 25 && v > vladera) vladera = v;
    }
    return { vmax, vladera, raf: gmax };
  });
  const P = saltos(G, Tr, Ts, act, H);
  let pmax = 0;
  for (let k = 0; k < G.N; k++) if (P[k] > pmax) pmax = P[k];
  let im = 0;
  info.forEach((x, i) => { if (x.vmax > info[im].vmax) im = i; });
  return {
    PR, best, sec, Ts, act, info, P, pmax,
    area: (n * G.cellM * G.cellM) / 1e4,
    contacto: contacto === Infinity ? null : contacto,
    vmax: info[im].vmax, vmaxFoco: act[im].nombre,
    vladera: Math.max(...info.map(x => x.vladera))
  };
}

// Campo para isócronas: valor = -(minutos desde el inicio). Las celdas sin fuego quedan muy negativas.
export function campoIso(G, best) {
  const v = new Float32Array(G.N);
  for (let k = 0; k < G.N; k++) v[k] = best[k] === Infinity ? -1e4 : -best[k];
  return v;
}
