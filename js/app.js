import { INT, crearGrilla, derivadas, preparar, simular, campoIso, celdaDe, velocidad, aguaCercana, mascaraCortafuegos, mascaraVias, semillaDe } from './motor.js';
import { TIPOS_FOCO, evaluarFocoLocal, estimarDensidadArbolado } from './inteligencia-foco.js';
import { cargarRelieve, cargarCobertura, sugerirLugares, pedirAguas } from './terreno.js';
import { credenciales, guardarCredenciales, borrarCredenciales, probarCredenciales, diagnosticarConexion, guardarPuente, puente, clasesSatelite, cacheSat, guardarCacheSat } from './sat.js';
import { PREAJUSTES_MAPA, aplicarPreajuste } from './presets-mapa.js';
import { iniciarBuscador } from './buscador.js';
import { GLOSARIO } from './glosario.js';
import { crearReproductor } from './reproductor.js';
import { leerAutosave, guardarAutosave, leerBiblio, guardarEnBiblio, borrarDeBiblio, codificarEstado, decodificarEstado, linkEstado, EJEMPLOS } from './escenarios.js';

const $ = id => document.getElementById(id);
const D = Math.PI / 180, HORA = 3600e3, MIN = 60e3, MAXH = 24;
const BANDAS = [1, 2, 3, 6, 12, 24];
const COL_B = ['#7f0000', '#d32f2f', '#ef6c00', '#ffb300', '#ffd54f', '#fff176'];
const COLOR_COB = { 0: '#cfd8dc', 1: '#2e7d32', 2: '#8bc34a', 3: '#e6d26a', 4: '#d7c48a', 5: '#9e9e9e', 6: '#bcaaa4', 7: '#26a69a', 8: '#1e88e5' };
const C_FUS = '#8e24aa', C_PAV = '#ff6d00', C_LAD = '#b71c1c', C_CF = '#00838f', C_VIENTO = '#1565c0', C_AVANCE = '#d32f2f', C_FOCO = '#b71c1c', C_AGUA_OP = '#0288d1';
const TERR3D = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';
const KEY = 'simulador.v4', KEY_PRON = 'simulador.pron.v4', KEY_CF = 'simulador.cf.v4', KEY_MAPA = 'simulador.mapa.v1', KEY_T0 = 'simulador.t0.v1';
['simulador.v1', 'simulador.snaps.v2', 'simulador.snaps.v3'].forEach(k => localStorage.removeItem(k));

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const horaDe = ms => { const d = new Date(ms); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const fechaDe = ms => { const d = new Date(ms); return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()} ${horaDe(ms)}`; };
const aMinutos = (hh, base) => { const [h, m] = hh.split(':').map(Number); const d = new Date(base); d.setHours(h, m, 0, 0); let ms = d.getTime(); if (ms < base) ms += 864e5; return Math.round((ms - base) / MIN); };
const fmtNum = x => x.toLocaleString('es-AR', { maximumFractionDigits: 0 });
const nid = () => Math.random().toString(36).slice(2, 9);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const CARD = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSO', 'SO', 'OSO', 'O', 'ONO', 'NO', 'NNO'];
const cardinal = d => CARD[Math.round(d / 22.5) % 16];
const angDif = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
const distKm = (a, b, c, d) => 12742 * Math.asin(Math.sqrt(Math.sin(((c - a) * D) / 2) ** 2 + Math.cos(a * D) * Math.cos(c * D) * Math.sin(((d - b) * D) / 2) ** 2));
const leerJSON = (k, def) => { try { return JSON.parse(localStorage.getItem(k)) ?? def; } catch { return def; } };
const guardarJSON = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { aviso('No se pudo guardar en este dispositivo.'); } };
function aviso(t) { const a = $('aviso'); a.textContent = t; a.classList.add('vis'); clearTimeout(aviso.t); aviso.t = setTimeout(() => a.classList.remove('vis'), 3800); }
function descargar(nombre, txt, tipo) {
  const url = URL.createObjectURL(new Blob([txt], { type: tipo }));
  Object.assign(document.createElement('a'), { href: url, download: nombre }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const destino = (la, lo, b, km) => [la + (km * Math.cos(b * D)) / 110.54, lo + (km * Math.sin(b * D)) / (111.32 * Math.cos(la * D))];
function flecha(p, q, color, w) {
  const dy = (q[0] - p[0]) * 110.54, dx = (q[1] - p[1]) * 111.32 * Math.cos(p[0] * D);
  const b = Math.atan2(dx, dy) / D, h = Math.min(0.3, 0.25 * Math.hypot(dx, dy));
  return L.layerGroup([
    L.polyline([p, q], { color, weight: w }),
    L.polyline([destino(q[0], q[1], b + 150, h), q, destino(q[0], q[1], b - 150, h)], { color, weight: w })
  ]);
}
const claveDe = (la, lo) => `${la.toFixed(3)},${lo.toFixed(3)}`;
const hexRGB = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const hexRGBA = (h, a) => [...hexRGB(h), a];
const promedio = list => {
  const n = list.length, m = k => list.reduce((a, s) => a + s[k], 0) / n;
  const dir = (Math.atan2(list.reduce((a, s) => a + Math.sin(s.dir * D), 0), list.reduce((a, s) => a + Math.cos(s.dir * D), 0)) / D + 360) % 360;
  return { dir: Math.round(dir), vel: Math.round(m('vel')), raf: Math.round(m('raf')), rh: Math.round(m('rh')), hum: Math.round(m('hum')) };
};
const caja = (la, lo, m) => { const dl = m / 110540, dn = m / (111320 * Math.cos(la * D)); return { w: lo - dn, e: lo + dn, s: la - dl, n: la + dl }; };
const callout = (tipo, titulo, texto) => `<div class="callout ${tipo}"><b>${esc(titulo)}</b>${esc(texto)}</div>`;
const vistaB = () => { const b = map.getBounds(); return { w: b.getWest(), s: b.getSouth(), e: b.getEast(), n: b.getNorth() }; };

// T0 del escenario: se fija al abrir por primera vez y queda guardado (B3/C3). Al cambiarlo
// manualmente se re-fija y queda escrito: el escenario es reproducible aunque lo abras mañana.
let T0 = (() => { try { const v = +localStorage.getItem(KEY_T0); if (v && Number.isFinite(v)) return v; } catch { } const t = Math.floor(Date.now() / HORA) * HORA; try { localStorage.setItem(KEY_T0, String(t)); } catch { } return t; })();
let nombreEst = leerJSON('simulador.estnombre.v1', null) || '';
let focos = leerJSON(KEY, []).map(f => ({ tipoFoco: 'forestal', ...f })), cfs = leerJSON(KEY_CF, []), pron = leerJSON(KEY_PRON, []);
pron = pron.filter(p => Date.now() - p.ts < 72 * HORA);
let G = null, Tr = null, PR = null, RAS = {}, R = null, Rsin = null, CAP = null, mask = null, cfStats = [], viasInfo = { cortadas: 0 }, obsoleto = true, modo = 'nav', cfDraft = null, cobPct = 0, m3 = null;
let aguasOps = [];                       // fuentes/hidrantes de OSM para la capa de agua operativa (I5)
let reprod = null, midiendo = false, medPts = [], gMed = L.layerGroup(), gAguas = L.layerGroup();
let ultDeshecho = null;                  // undo de borrado (B4): {focos, cfs, msg}
const abiertos = new Set();
// Estado del mapa (base, capas y opacidades), persistente. Los preajustes lo modifican de un golpe.
let MAPA = Object.assign({ preset: null, base: 'topo', capas: { iso: true, lad: true, sol: false, comb: true, pav: true, aguas: false, vec: true }, opacidadIso: 0.8, opacidadComb: 0.55 }, leerJSON(KEY_MAPA, {}));
MAPA.capas = Object.assign({ iso: true, lad: true, sol: false, comb: true, pav: true, aguas: false, vec: true }, MAPA.capas);
const OPAC = { iso: clamp(+MAPA.opacidadIso || 0.8, 0.2, 1), comb: clamp(+MAPA.opacidadComb || 0.55, 0.1, 1) };
const buscar = id => focos.find(x => x.id === id);

const frescoCerca = f => pron.some(p => distKm(f.lat, f.lng, p.lat, p.lng) <= 5 && Date.now() - p.ts < 3 * HORA);
function propioDe(f) { return pron.find(p => Math.abs(p.lat - f.lat) < 1e-3 && Math.abs(p.lng - f.lng) < 1e-3); }
function cercanoDe(f, maxKm) {
  let m = null, d = maxKm;
  for (const p of pron) { const x = distKm(f.lat, f.lng, p.lat, p.lng); if (x <= d) { d = x; m = p; } }
  return m ? { p: m, km: d } : null;
}
function fuenteDe(f) {
  if (f.viento?.fuente === 'manual') return { tipo: 'manual' };
  const own = propioDe(f);
  if (own) return { tipo: 'api', p: own };
  const c = cercanoDe(f, 30);
  return c ? { tipo: 'cercana', p: c.p, km: c.km } : null;
}
function valorEn(p, ms) {
  const idx = clamp(Math.round((ms - p.t0) / HORA), 0, p.v.length - 1), [dir, vel, raf, rh] = p.v[idx];
  return { dir, vel, raf, rh, hum: clamp(Math.round(rh / 5), 3, 40) };
}
function condDe(v, tipo, lng, ms, extra = {}) {
  const hs = (((ms / HORA) % 24) + lng / 15 + 24) % 24, Ihr = Math.max(0, Math.cos(Math.PI * (hs - 15) / 12));
  // rh real (para la ventana de pavesas); si no vino (viento manual), se estima del combustible (rh ≈ 5 × hum).
  const rh = v.rh ?? v.hum * 5;
  return { dirViento: v.dir, wd: (v.dir + 180) % 360, viento: v.vel, raf: v.raf, humedad: v.hum, rh, fH: clamp((32 - v.hum) / 24, 0.05, 1.4), Ihr, fuente: tipo, km: extra.km, hhmm: extra.consulta ? horaDe(extra.consulta) : '' };
}
function condsHoras(f, g, H) {
  const fte = fuenteDe(f), otros = focos.filter(o => o !== f && o.activo).map(o => fuenteDe(o)?.p).filter(Boolean), out = [];
  for (let j = 0; j < H; j++) {
    const ms = T0 + j * HORA;
    if (fte?.tipo === 'manual') out.push(condDe(f.viento, 'manual', f.lng, ms));
    else if (fte) out.push(condDe(valorEn(fte.p, ms), fte.tipo, f.lng, ms, { km: fte.km, consulta: fte.p.ts }));
    else if (otros.length) out.push(condDe(promedio(otros.map(p => valorEn(p, ms))), 'consenso', f.lng, ms));
    else out.push(condDe(g, 'global', f.lng, ms));
  }
  return out;
}
const condActual = f => condsHoras(f, leerGlobal(), 1)[0];
const etiqueta = c => ({ manual: 'Manual', api: `Pronóstico propio (${c.hhmm})`, cercana: `Cercano ${c.km?.toFixed(0)} km (${c.hhmm})`, consenso: 'Consenso de focos', global: 'Global (respaldo)' })[c.fuente];

async function actualizarPron(lista) {
  const pedir = [];
  for (const f of lista) if (f.activo && f.viento?.fuente !== 'manual' && !frescoCerca(f) && !pedir.some(u => claveDe(u.lat, u.lng) === claveDe(f.lat, f.lng))) pedir.push(f);
  const lote = pedir.slice(0, 20);
  if (!lote.length) return false;
  if (!navigator.onLine) { aviso('Sin red: se usan los pronósticos guardados.'); return false; }
  // T0 pasado o futuro cercano: pide a partir de T0 (pronóstico o archivo reciente), no de "ahora".
  const desde = T0 > Date.now() - 2 * HORA ? T0 : Date.now();
  const q = new URLSearchParams({
    latitude: lote.map(f => f.lat.toFixed(4)).join(','), longitude: lote.map(f => f.lng.toFixed(4)).join(','),
    hourly: 'wind_speed_10m,wind_direction_10m,wind_gusts_10m,relative_humidity_2m', wind_speed_unit: 'kmh', timezone: 'GMT',
    forecast_days: String(clamp(Math.ceil((T0 + MAXH * HORA - desde) / 864e5) + 1, 2, 7))
  });
  const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 9000);
  try {
    const res = await fetch(`https://api.open-meteo.com/v1/forecast?${q}`, { signal: ctl.signal, cache: 'no-store' });
    if (!res.ok) throw new Error(String(res.status));
    const j = await res.json(), arr = Array.isArray(j) ? j : [j], ts = Date.now();
    lote.forEach((f, i) => {
      const h = arr[i]?.hourly;
      if (!h?.time?.length) return;
      const v = h.time.map((_, n) => [Math.round(h.wind_direction_10m[n] ?? 0) % 360, Math.round(h.wind_speed_10m[n] ?? 0), Math.round(h.wind_gusts_10m[n] ?? 0), Math.round(h.relative_humidity_2m[n] ?? 0)]);
      pron = pron.filter(p => !(Math.abs(p.lat - f.lat) < 1e-3 && Math.abs(p.lng - f.lng) < 1e-3));
      pron.push({ ts, lat: f.lat, lng: f.lng, t0: Date.parse(h.time[0] + ':00Z'), v });
    });
    pron = pron.filter(p => ts - p.ts < 72 * HORA);
    guardarJSON(KEY_PRON, pron);
    return true;
  } catch {
    aviso('Sin respuesta del servicio de viento: se usan los últimos pronósticos guardados.');
    return false;
  } finally { clearTimeout(tm); }
}

// --- Diálogo propio (B6): ask(texto) → Promise<string|null>, ok(titulo, texto) → Promise<bool> ---
let dlgResolver = null;
function abrirDlg({ titulo, cuerpo = '', botones = [], alCerrar = null, foco = null }) {
  $('dlgTit').textContent = titulo;
  $('dlgCuerpo').innerHTML = cuerpo;
  const bs = $('dlgBotones');
  bs.innerHTML = '';
  botones.forEach(b => {
    const el = document.createElement('button');
    el.textContent = b.rol === 'cancelar' ? 'Cancelar' : b.texto;
    if (b.cls) el.className = b.cls;
    el.onclick = () => cerrarDlg(b.valor ?? (b.rol === 'cancelar' ? null : b.valor));
    bs.appendChild(el);
  });
  $('dlg').hidden = false;
  dlgResolver = v => { dlgResolver = null; alCerrar?.(v); return v; };
  const destino = foco || $('dlgX');
  setTimeout(() => destino.focus?.(), 30);
}
function cerrarDlg(valor = null) {
  if ($('dlg').hidden) return;
  $('dlg').hidden = true;
  const r = dlgResolver; dlgResolver = null;
  r?.(valor);
}
$('dlgX').onclick = () => cerrarDlg(null);
$('dlg').addEventListener('click', e => { if (e.target === $('dlg')) cerrarDlg(null); });
addEventListener('keydown', e => { if (e.key === 'Escape' && !$('dlg').hidden) cerrarDlg(null); });
function pedirTexto(titulo, etiqueta, valor = '') {
  return new Promise(res => {
    abrirDlg({
      titulo, foco: () => $('dlgInput'),
      cuerpo: `<label>${esc(etiqueta)}<input id="dlgInput" type="text" maxlength="60" value="${esc(valor)}"></label>`,
      botones: [{ texto: 'Aceptar', cls: 'primario', valor: undefined }],
      alCerrar: v => res(v === undefined ? ($('dlgInput')?.value.trim() || null) : v)
    });
    const inp = $('dlgInput');
    inp.onkeydown = e => { if (e.key === 'Enter') cerrarDlg(undefined); };
  });
}
function confirmar(titulo, texto, textoOk = 'Sí, borrar') {
  return new Promise(res => abrirDlg({
    titulo, cuerpo: `<p>${esc(texto)}</p>`, botones: [{ texto: textoOk, cls: 'peligro', valor: true }, { rol: 'cancelar' }],
    alCerrar: v => res(!!v)
  }));
}
function glosarioDlg() {
  abrirDlg({
    titulo: 'Glosario',
    cuerpo: `<ul class="glos">${GLOSARIO.map(([t, d]) => `<li><b>${esc(t)}</b><span>${esc(d)}</span></li>`).join('')}</ul>`,
    botones: [{ texto: 'Cerrar', cls: 'primario', valor: null }]
  });
}
$('btnGlosario').onclick = glosarioDlg;
$('btnGlosario2').onclick = e => { e.preventDefault(); glosarioDlg(); };

// --- Mapa base, capas raster ---
const map = L.map('mapa').setView([-42.085, -71.565], 13);
const cont = map.getContainer();
map.attributionControl.addAttribution('Relieve: AWS Terrain Tiles · Coberturas: © OpenStreetMap · Satélite: Copernicus Sentinel-2 · Clima: Open-Meteo');
const BASES = {
  topo: L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', { maxZoom: 17, subdomains: 'abc', attribution: '© OpenTopoMap' }),
  osm: L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' })
};
function ponerBase(nombre) {
  if (!BASES[nombre]) nombre = 'topo';
  map.removeLayer(baseActual);
  baseActual = BASES[nombre].addTo(map);
  MAPA.base = nombre;
  const r = document.querySelector(`[name=base][value="${nombre}"]`);
  if (r) r.checked = true;
}
let baseActual = BASES[MAPA.base] ?? BASES.topo;
baseActual.addTo(map);
let falloTeselas = false;
Object.values(BASES).forEach(b => {
  b.on('tileerror', () => { if (!falloTeselas) { falloTeselas = true; estadoRed(); } });
  b.on('tileload', () => { if (falloTeselas) { falloTeselas = false; estadoRed(); } });
});
const gIso = L.layerGroup(), gPav = L.layerGroup(), gFoc = L.layerGroup(), gCf = L.layerGroup(), gBorr = L.layerGroup(), gEtq = L.layerGroup(), gRep = L.layerGroup();

// Raster con borde suavizado (feathering) para evitar cortes cuadrados duros sobre lagos o valles,
// y con opacidad viva (la de los controles) para no tapar el mapa base.
function raster(color, feather = 0.14, opKey = 'comb') {
  const c = document.createElement('canvas'); c.width = G.nx; c.height = G.ny;
  const ctx = c.getContext('2d'), img = ctx.createImageData(G.nx, G.ny);
  const op = OPAC[opKey];
  for (let j = 0; j < G.ny; j++) {
    const wy = Math.min(j, G.ny - 1 - j) / Math.max(1, G.ny * feather);
    const fy = clamp(wy, 0.15, 1);
    for (let i = 0; i < G.nx; i++) {
      const k = j * G.nx + i;
      const px = color(k);
      if (!px) continue;
      const wx = Math.min(i, G.nx - 1 - i) / Math.max(1, G.nx * feather);
      const f = clamp(Math.min(fxOr(wx), fy), 0.15, 1);
      img.data.set([px[0], px[1], px[2], Math.round(px[3] * f * op)], k * 4);
    }
  }
  ctx.putImageData(img, 0, 0);
  return L.imageOverlay(c.toDataURL(), [[G.s, G.w], [G.n, G.e]], { interactive: false });
}
const fxOr = x => clamp(x, 0.15, 1);

function construirRas() {
  Object.values(RAS).forEach(l => l.remove());
  RAS = {
    comb: raster(k => {
      const f = Tr.fuel[k];
      const alpha = f === 5 ? 58 : f === 8 ? 135 : 122;
      return hexRGBA(COLOR_COB[f], alpha);
    }),
    lad: raster(k => (!Tr.agua[k] && Tr.sl[k] > 25 ? hexRGBA(C_LAD, 118) : null)),
    sol: raster(k => (!Tr.agua[k] && -Math.cos(Tr.ub[k] * D) > 0.5 ? [240, 170, 0, 96] : null))
  };
}
function isoRaster(H) {
  const bandas = BANDAS.filter(h => h <= H);
  const c = document.createElement('canvas'); c.width = G.nx; c.height = G.ny;
  const ctx = c.getContext('2d'), img = ctx.createImageData(G.nx, G.ny), d = img.data;
  for (let k = 0; k < G.N; k++) {
    const rel = R.best[k];
    if (rel === Infinity) continue;
    const b = bandas.findIndex(h => rel <= h * 60);
    if (b < 0) continue;
    const alpha = Tr.fuel[k] === 7 ? 105 : Tr.fuel[k] === 5 ? 115 : 178;
    d.set(hexRGBA(COL_B[b], alpha * OPAC.iso), k * 4);
  }
  ctx.putImageData(img, 0, 0);
  return L.imageOverlay(c.toDataURL(), [[G.s, G.w], [G.n, G.e]], { interactive: false });
}
function pavRaster() {
  const c = document.createElement('canvas'); c.width = G.nx; c.height = G.ny;
  const ctx = c.getContext('2d'), img = ctx.createImageData(G.nx, G.ny), d = img.data;
  for (let k = 0; k < G.N; k++) { const p = R.P[k]; if (p > 0.01) d.set([...hexRGB(C_PAV), Math.min(220, Math.round(p * 420))], k * 4); }
  ctx.putImageData(img, 0, 0);
  return L.imageOverlay(c.toDataURL(), [[G.s, G.w], [G.n, G.e]], { interactive: false });
}

// Suavizado de la cobertura fusionada (OSM + satélite): filtro de mayoría 3×3. Los bordes de
// bosque/agua llegan pixelados del muestreo y las clases aisladas (ruido de nubes o de OSM)
// disparan falsos frentes; con el modo de la vecindad el borde queda limpio.
function suavizar(g, cls) {
  const out = Uint8Array.from(cls);
  for (let j = 0; j < g.ny; j++) for (let i = 0; i < g.nx; i++) {
    const k = j * g.nx + i, cuenta = new Map();
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const y = j + dj, x = i + di;
      if (y < 0 || x < 0 || y >= g.ny || x >= g.nx) continue;
      const v = cls[y * g.nx + x];
      cuenta.set(v, (cuenta.get(v) ?? 0) + 1);
    }
    let mejor = cls[k], n = 0;
    for (const [v, c] of cuenta) if (v && (c > n || (c === n && v === cls[k]))) { mejor = v; n = c; }
    out[k] = cls[k] || mejor;
  }
  return out;
}

const aGeo = c => (typeof c[0] === 'number' ? [G.w + (c[0] + 0.5) * G.dLng, G.n - (c[1] + 0.5) * G.dLat] : c.map(aGeo));
function contorno(valores, umbral) {
  const f = d3.contours().size([G.nx, G.ny]).thresholds([umbral])(valores)[0];
  const cs = f && (f.geometry ?? f).coordinates;
  return cs && cs.length ? { type: 'Feature', properties: {}, geometry: { type: 'MultiPolygon', coordinates: aGeo(cs) } } : null;
}
function unionDe(polys) {
  let out = polys[0] ?? null;
  for (const p of polys.slice(1)) { try { out = turf.union(out, p) ?? out; } catch { /* conserva lo anterior */ } }
  return out;
}
function fusionDe(polys) {
  let out = null;
  for (let i = 0; i < polys.length; i++) for (let j = i + 1; j < polys.length; j++) {
    try { const x = turf.intersect(polys[i], polys[j]); if (x) out = out ? turf.union(out, x) : x; } catch { /* sin superposición */ }
  }
  return out;
}
function calcularCapas(H) {
  const iso = campoIso(G, R.best);
  const polys = R.Ts.map(T => contorno(campoIso(G, T), -H * 60)).filter(Boolean);
  const uni = unionDe(polys);
  const hayCruce = R.sec.some(v => v < Infinity);
  return {
    bands: BANDAS.filter(h => h <= H).map(h => [h, contorno(iso, -h * 60)]).filter(([, f]) => f),
    fus: fusionDe(polys) ?? (hayCruce ? contorno(Float32Array.from(R.sec, v => (v < Infinity ? 1 : 0)), 0.5) : null),
    pav: contorno(Float32Array.from(R.P, v => (v > 0.15 ? 1 : 0)), 0.5),
    area: uni ? turf.area(uni) / 1e4 : R.area
  };
}
function puntaFrente(f) {
  const fs = focos.filter(o => o.activo);
  const cx = fs.length ? fs.reduce((a, o) => a + o.lng, 0) / fs.length : (G.w + G.e) / 2;
  const cy = fs.length ? fs.reduce((a, o) => a + o.lat, 0) / fs.length : (G.s + G.n) / 2;
  let best = null, bd = -1;
  for (const [x, y] of f.geometry.coordinates.flat(2)) { const d = (x - cx) ** 2 + (y - cy) ** 2; if (d > bd) { bd = d; best = [y, x]; } }
  return best;
}

// --- Focos: render + drag para mover + doble clic para renombrar (P1) + undo (B4) ---
function pintarFocos() {
  gFoc.clearLayers();
  for (const f of focos) {
    const c = condActual(f);
    const k = G ? celdaDe(G, f.lng, f.lat) : -1;
    const intel = evaluarFocoLocal(f, { fuelId: k >= 0 ? Tr.fuel[k] : 2, vientoKmh: c.viento, humedadPct: c.rh });
    const m = L.circleMarker([f.lat, f.lng], { radius: 8, color: '#fff', weight: 2, fillColor: f.activo ? C_FOCO : '#777', fillOpacity: 1, draggable: true })
      .bindTooltip(esc(`${f.nombre} · ${intel.etiquetaTipo}`), { permanent: true, direction: 'right', offset: [10, 0], className: 'etq' })
      .bindPopup(`<b>${esc(f.nombre)}</b> (${esc(intel.etiquetaTipo)})<br>Inicio ${horaDe(T0 + f.min * MIN)}, severidad ${esc(f.intensidad)}<br>Viento desde ${c.dirViento}° (${cardinal(c.dirViento)}), ${c.viento} km/h<br>Ráfagas ${c.raf} km/h, humedad ${c.humedad}%<br>${esc(intel.nota)}`);
    // Mover el foco arrastrando el punto (P1). circleMarker no es draggable nativo: se simula.
    m.on('mousedown', e => { if (modo !== 'nav') return; e.preventDefault?.(); map.dragging.disable(); arrastrarFoco = f; });
    m.on('dblclick', async () => { const nom = await pedirTexto('Renombrar foco', 'Nombre del foco', f.nombre); if (nom) { f.nombre = nom; cambios(); } });
    m.on('click', () => { if (arrastrandoFue) return; });
    m.addTo(gFoc);
    m._focoId = f.id;
  }
}
let arrastrarFoco = null, arrastrandoFue = false;
map.on('mousemove', e => {
  if (!arrastrarFoco) return;
  arrastrandoFue = true;
  arrastrarFoco.lat = e.latlng.lat; arrastrarFoco.lng = e.latlng.lng;
});
map.on('mouseup', () => {
  if (!arrastrarFoco) return;
  if (arrastrandoFue) { arrastrarFoco = null; arrastrandoFue = false; map.dragging.enable(); cambios(); }
  else { arrastrarFoco = null; map.dragging.enable(); }
});

const campo = (id, k, txt, val, min, max) => `<label>${txt}<input type="number" data-ed="${k}" data-fid="${id}" value="${val}" min="${min}" max="${max}"></label>`;
// Tabla horaria del pronóstico por foco (P3): la serie que ya se descargó, a la vista.
function tablaPron(f) {
  const fte = fuenteDe(f);
  if (!fte?.p) return '';
  const p = fte.p, horas = [];
  for (let j = 0; j < Math.min(6, p.v.length); j++) horas.push(p.v[j]);
  const hh = [];
  for (let j = 0; j < horas.length; j++) { const ms = p.t0 + j * HORA; if (ms < T0 - HORA) continue; hh.push({ ms, v: horas[j] }); }
  if (!hh.length) return '';
  return `<details data-det="${f.id}-pron"><summary>Pronóstico por hora (${etiqueta({ fuente: fte.tipo, hhmm: horaDe(p.ts), km: fte.km })})</summary>
    <div class="tabla-pron">${hh.map(x => `<b>${horaDe(x.ms)}</b>`).join('')}<span aria-hidden="true"></span>${hh.map(x => `<span title="Dirección">${cardinal(x.v[0])} ${x.v[0]}°</span>`).join('')}
    ${hh.map(x => `<span title="Velocidad km/h">${x.v[1]} km/h</span>`).join('')}${hh.map(x => `<span title="Ráfagas km/h">ráf ${x.v[2]}</span>`).join('')}</div>
    <p class="ayuda">Viento por hora descargado para este foco. La simulación usa el valor de la hora en que el frente pasa por cada celda.</p></details>`;
}
function renderFocos() {
  $('focos').innerHTML = focos.map(f => {
    const c = condActual(f), v = f.viento?.fuente === 'manual' ? f.viento : null;
    const fuera = G && celdaDe(G, f.lng, f.lat) < 0;
    const k = G ? celdaDe(G, f.lng, f.lat) : -1;
    const agua = G ? aguaCercana(G, Tr, f.lng, f.lat) : null;
    const intel = evaluarFocoLocal(f, { fuelId: k >= 0 ? Tr.fuel[k] : 2, vientoKmh: c.viento, humedadPct: c.rh });
    return `<div class="foco" style="border-left-color:${f.activo ? C_FOCO : '#777'}">
      <div class="fila"><b>${esc(f.nombre)}</b><button class="x" data-del="${f.id}" aria-label="Eliminar ${esc(f.nombre)}">×</button></div>
      <div class="fila">
        <label class="linea"><input type="checkbox" data-act="${f.id}" ${f.activo ? 'checked' : ''}> Activo</label>
        <input type="time" data-hora="${f.id}" value="${horaDe(T0 + f.min * MIN)}" aria-label="Hora de inicio">
        <select data-int="${f.id}" aria-label="Severidad">${Object.keys(INT).map(k => `<option ${k === f.intensidad ? 'selected' : ''}>${k}</option>`).join('')}</select>
      </div>
      <div class="fila">
        <select data-tipo="${f.id}" aria-label="Tipo de foco">${Object.entries(TIPOS_FOCO).map(([val, cfg]) => `<option value="${val}" ${val === (f.tipoFoco || 'forestal') ? 'selected' : ''}>${esc(cfg.label)}</option>`).join('')}</select>
      </div>
      <div class="fila"><span class="tag ${c.fuente}">${esc(etiqueta(c))}</span><span class="ayuda">${cardinal(c.dirViento)} ${c.dirViento}°, ${c.viento} km/h, ráfagas ${c.raf}</span></div>
      <p class="ayuda">${esc(intel.nota)} ${agua === null ? 'Sin agua < 1 km.' : `Agua a ${Math.round(agua)} m.`}${fuera ? ' Fuera del área cargada.' : ''}</p>
      ${tablaPron(f)}
      <details data-det="${f.id}" ${abiertos.has(f.id) ? 'open' : ''}>
        <summary>Viento y humedad manuales</summary>
        <label class="linea"><input type="checkbox" data-propio="${f.id}" ${v ? 'checked' : ''}> Usar valores manuales</label>
        ${v ? `<div class="mini">
          ${campo(f.id, 'dir', 'Dirección (°)', v.dir, 0, 360)}
          ${campo(f.id, 'vel', 'Velocidad (km/h)', v.vel, 0, 150)}
          ${campo(f.id, 'raf', 'Ráfagas (km/h)', v.raf, 0, 200)}
          ${campo(f.id, 'hum', 'Humedad combustible (%)', v.hum, 3, 40)}
        </div>` : '<p class="ayuda">Sin valores manuales: se usa el pronóstico de este punto, el más cercano o el consenso.</p>'}
      </details>
    </div>`;
  }).join('') || '<p class="ayuda">Sin focos. Usá “Añadir foco” y marcá dónde empieza el fuego.</p>';
  $('escenario').textContent = `Inicio ${fechaDe(T0)}. Focos activos: ${focos.filter(f => f.activo).length}.`;
  pintarFocos();
  resumenPasos();
}
$('focos').addEventListener('click', async e => {
  const id = e.target.dataset?.del;
  if (!id) return;
  const f = buscar(id);
  if (!f || !await confirmar('Eliminar foco', `¿Quitar ${f.nombre}? Podés deshacerlo con el botón Deshacer.`)) return;
  ultDeshecho = { msg: `Foco ${f.nombre} eliminado`, focos: focos.map(x => ({ ...x })), cfs: cfs.map(x => ({ ...x })) };
  focos = focos.filter(x => x.id !== id); cambios(); pintarUndo();
});
$('focos').addEventListener('toggle', e => {
  const id = e.target.dataset?.det;
  if (!id) return;
  const clave = id.replace('-pron', '');
  if (e.target.open) abiertos.add(clave); else abiertos.delete(clave);
}, true);
$('focos').addEventListener('change', e => {
  const t = e.target, ds = t.dataset;
  if (ds.propio !== undefined) {
    const f = buscar(ds.propio); if (!f) return;
    if (t.checked) { const c = condActual(f); f.viento = { fuente: 'manual', dir: c.dirViento, vel: c.viento, raf: c.raf, hum: c.humedad }; }
    else f.viento = null;
    return cambios();
  }
  if (ds.ed !== undefined) {
    const f = buscar(ds.fid), val = +t.value;
    if (!f || !f.viento || !Number.isFinite(val)) return;
    f.viento[ds.ed] = val; f.viento.fuente = 'manual';
    return cambios();
  }
  const f = buscar(ds.act ?? ds.hora ?? ds.int ?? ds.tipo);
  if (!f) return;
  if (ds.act !== undefined) {
    f.activo = t.checked;
    cambios();
    if (t.checked) actualizarPron([f]).then(ok => { if (ok) { obsoleto = true; renderFocos(); actualizarEstado(); } });
    return;
  }
  if (ds.hora !== undefined && t.value) f.min = aMinutos(t.value, T0);
  if (ds.int !== undefined) f.intensidad = t.value;
  if (ds.tipo !== undefined) f.tipoFoco = t.value;
  cambios();
});
// Undo (B4): restaura focos/cfs de la última eliminación.
function pintarUndo() {
  const b = $('btnUndo');
  if (!b) return;
  b.hidden = !ultDeshecho;
  if (ultDeshecho) b.querySelector('span').textContent = `Deshacer: ${ultDeshecho.msg}`;
}
document.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && ultDeshecho && $('dlg').hidden) { e.preventDefault(); deshacer(); }
});
$('btnUndo').onclick = deshacer;
function deshacer() {
  if (!ultDeshecho) return;
  focos = ultDeshecho.focos; cfs = ultDeshecho.cfs;
  guardarJSON(KEY, focos); guardarJSON(KEY_CF, cfs);
  const msg = ultDeshecho.msg; ultDeshecho = null;
  cambios(); pintarCf(); renderCfLista(); pintarUndo();
  aviso(`Deshecho: ${msg}.`);
}
function setModo(m) {
  modo = m;
  $('btnAdd').classList.toggle('activo', m === 'foco');
  $('cfBtn').classList.toggle('activo', m === 'cf');
  $('btnMedir').classList.toggle('activo', m === 'medir');
  $('cfEdit').hidden = m !== 'cf';
  $('ayuda').textContent = { nav: '', foco: 'Hacé clic en el mapa donde empieza el fuego.', cf: 'Hacé clic en el mapa para marcar el trazo del cortafuego.', medir: 'Hacé clic para medir: cada clic agrega un tramo; doble clic termina.' }[m];
  cont.style.cursor = m === 'nav' ? '' : 'crosshair';
}
$('btnAdd').onclick = () => setModo(modo === 'foco' ? 'nav' : 'foco');
map.on('click', async e => {
  const { lat, lng } = e.latlng;
  if (midiendo) { medPts.push([lat, lng]); dibujarMed(); return; }
  if (modo === 'cf' && cfDraft) { cfDraft.push([lng, lat]); dibujarBorrador(); return; }
  if (modo !== 'foco' || e.originalEvent?.target?.closest?.('.leaflet-interactive')) return;
  setModo('nav');
  if (!G || celdaDe(G, lng, lat) < 0) {
    aviso('Cargando relieve, coberturas y satélite de ese punto…');
    await cargarAreaB(caja(lat, lng, 3000), false);
    if (!G || celdaDe(G, lng, lat) < 0) return aviso('No se pudo cargar el área de ese punto.');
  }
  const k = celdaDe(G, lng, lat);
  if (Tr.agua[k]) return aviso('Ahí hay agua: un foco no puede empezar allí.');
  // Roca, arena, nieve o zona urbana: el foco se permite igual (estructura o interfaz). Si no hay
  // vegetación combustible cerca, la simulación avisará al correr; el operador no tiene que pelear
  // con la clasificación del satélite (SCL 5 "no clasificado" cubre techos y asfalto).
  const tipoDefault = Tr.fuel[k] === 5 ? 'estructura' : Tr.fuel[k] === 1 || Tr.fuel[k] === 2 ? 'forestal' : 'interfaz';
  const ult = focos[focos.length - 1];
  const f = { id: nid(), nombre: `Foco ${focos.length + 1}`, lng, lat, min: ult ? ult.min : 0, intensidad: tipoDefault === 'estructura' ? 'media' : 'alta', tipoFoco: tipoDefault, activo: true, viento: null };
  focos.push(f); cambios();
  aviso(`Foco agregado (${TIPOS_FOCO[tipoDefault].label}). Pido su pronóstico de viento.`);
  actualizarPron([f]).then(ok => { if (ok) { obsoleto = true; renderFocos(); actualizarEstado(); } });
});
map.on('mousemove', e => { if (!midiendo) $('cur').textContent = `${Math.abs(e.latlng.lat).toFixed(4)}° S, ${Math.abs(e.latlng.lng).toFixed(4)}° O`; });

// --- Medición (I7): regla de distancia con tramos y acumulado ---
$('btnMedir').onclick = () => {
  midiendo = !midiendo;
  if (!midiendo) { medPts = []; gMed.clearLayers(); setModo('nav'); return; }
  setModo('medir');
};
function dibujarMed() {
  gMed.clearLayers();
  if (medPts.length === 1) gMed.addLayer(L.circleMarker(medPts[0], { radius: 5, color: C_CF, weight: 2, fillOpacity: 1 }));
  if (medPts.length < 2) return;
  gMed.addLayer(L.polyline(medPts, { color: C_AGUA_OP, weight: 3, dashArray: '8 6' }));
  const pts = medPts.map(p => [p[1], p[0]]);
  const km = turf.length(turf.lineString(pts), { units: 'kilometers' });
  const ult = medPts[medPts.length - 1];
  gMed.addLayer(L.marker(ult, { interactive: false, keyboard: false, icon: L.divIcon({ className: 'regla-etq', html: `${km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(2)} km`}`, iconSize: null }) }));
}
map.on('dblclick', () => { if (midiendo) { medPts = []; gMed.clearLayers(); } });

// --- Cortafuegos (diálogo propio en vez de prompt) ---
function dibujarBorrador() {
  gBorr.clearLayers();
  if (cfDraft?.length) gBorr.addLayer(L.polyline(cfDraft.map(([x, y]) => [y, x]), { color: C_CF, weight: 3, dashArray: '6 4' }));
}
const aguaApoyo = cf => {
  if (!G) return null;
  let m = null;
  for (const [x, y] of cf.pts) { const d = aguaCercana(G, Tr, x, y); if (d !== null && (m === null || d < m)) m = d; }
  return m;
};
function textoCf(cf, st) {
  const km = turf.length(turf.lineString(cf.pts), { units: 'kilometers' });
  const pc = v => (st?.cells ? Math.round((100 * v) / st.cells) : 0);
  const ap = aguaApoyo(cf);
  return `<b>${esc(cf.nombre)}</b><br>${km.toFixed(2)} km, ancho ${cf.ancho} m. Ancho de referencia ≈ ${st?.req ?? '—'} m.<br>Trazo completo: ${pc(st?.completo)}%. Parcial: ${pc(st?.parcial)}%.<br>Pendiente &gt; 30°: ${pc(st?.pendiente)}%. Urbano/roca: ${pc(st?.urbano)}%. Agua: ${pc(st?.agua)}%.<br>${ap === null ? 'Sin agua de apoyo < 1 km.' : `Agua de apoyo a ${Math.round(ap)} m.`}`;
}
function pintarCf() {
  resumenPasos();
  gCf.clearLayers();
  cfs.forEach((cf, i) => gCf.addLayer(L.polyline(cf.pts.map(([x, y]) => [y, x]), { color: C_CF, weight: 5 }).bindPopup(textoCf(cf, cfStats[i]))));
}
function renderCfLista() {
  $('cfLista').innerHTML = cfs.map((cf, i) => `<li>${textoCf(cf, cfStats[i]).replace(/<br>/g, ' · ')} <button class="x" data-cfdel="${cf.id}">Quitar</button></li>`).join('') || '<li class="ayuda">Sin cortafuegos.</li>';
}
$('cfBtn').onclick = () => { cfDraft = []; setModo('cf'); dibujarBorrador(); };
$('cfCancelar').onclick = () => { cfDraft = null; dibujarBorrador(); setModo('nav'); };
$('cfTerminar').onclick = async () => {
  if (!cfDraft || cfDraft.length < 2) return aviso('El cortafuego necesita al menos dos puntos.');
  const nombre = await pedirTexto('Cortafuego', 'Nombre del trazo', `Cortafuego ${cfs.length + 1}`);
  if (!nombre) return;
  cfs.push({ id: nid(), nombre, ancho: clamp(+$('cfAncho').value || 8, 1, 60), pts: cfDraft });
  cfDraft = null; dibujarBorrador(); setModo('nav');
  guardarJSON(KEY_CF, cfs); cambios(); pintarCf();
};
$('cfLista').addEventListener('click', async e => {
  const id = e.target.dataset?.cfdel;
  if (!id) return;
  const cf = cfs.find(c => c.id === id);
  if (cf && !await confirmar('Quitar cortafuego', `¿Quitar ${cf.nombre}?`)) return;
  ultDeshecho = { msg: `Cortafuego ${cf?.nombre ?? ''} eliminado`, focos: focos.map(x => ({ ...x })), cfs: cfs.map(x => ({ ...x })) };
  cfs = cfs.filter(c => c.id !== id);
  guardarJSON(KEY_CF, cfs); cambios(); pintarCf(); renderCfLista(); pintarUndo();
});

// --- Satélite ---
async function satDe(g) {
  if (!credenciales()) { estadoSat = 'sin'; return { cls: null, msg: 'Sin credenciales de Copernicus: se usa solo OpenStreetMap.' }; }
  const key = `${g.w.toFixed(3)},${g.s.toFixed(3)},${g.e.toFixed(3)},${g.n.toFixed(3)},${g.nx}`;
  const previo = cacheSat(key);
  if (previo) { estadoSat = 'enuso'; return { cls: previo, msg: 'Satélite Sentinel-2 de hace menos de 3 días.' }; }
  if (!navigator.onLine) { estadoSat = 'nodisp'; return { cls: null, msg: 'Sin red: sin satélite para esta zona.' }; }
  try {
    const cls = await clasesSatelite([g.w, g.s, g.e, g.n], g.nx, g.ny);
    guardarCacheSat(key, cls);
    estadoSat = 'enuso';
    return { cls, msg: 'Satélite Sentinel-2 (últimos 60 días, escenas con menos nubes).' };
  } catch (err) {
    estadoSat = 'nodisp';
    const pista = err.tipo === 'red' ? ' Usá "Diagnosticar conexión" en el paso Satélite.' : '';
    return { cls: null, msg: `Satélite no disponible: ${err.message}${pista} Se usa OpenStreetMap.` };
  }
}

// --- Carga de área (B2: el área queda guardada y se reofrece al abrir) ---
const MAX_AREA_M = 30000;
const areaCargada = () => (G ? { w: G.w, s: G.s, e: G.e, n: G.n } : null);
async function cargarAreaB(b, ajustar = true) {
  let la = (b.n + b.s) / 2;
  let sx = (b.e - b.w) * 111.32 * Math.cos(la * D) * 1000, sy = (b.n - b.s) * 110.54 * 1000, recorte = '';
  if (Math.max(sx, sy) > MAX_AREA_M * 1.01) {
    recorte = `La vista abarcaba ${(Math.max(sx, sy) / 1000).toFixed(0)} km: se cargó el centro, de 30 km (máximo).`;
    b = caja(la, (b.w + b.e) / 2, MAX_AREA_M / 2);
    la = (b.n + b.s) / 2; sx = sy = MAX_AREA_M;
    aviso(recorte);
  }
  const cell = Math.max(50, Math.ceil(Math.max(sx, sy) / 300 / 10) * 10);
  const g = crearGrilla(b.w, b.s, b.e, b.n, cell);
  const zm = Math.min(14, Math.max(10, Math.ceil(Math.log2((156543 * Math.cos(la * D)) / cell))));
  $('areaEstado').textContent = 'Cargando relieve, coberturas y satélite…';
  try {
    const [z, cov, sat] = await Promise.all([cargarRelieve(g, zm), cargarCobertura(g), satDe(g)]);
    const agua = new Uint8Array(g.N);
    let sinSuavizar = new Uint8Array(g.N);
    for (let k = 0; k < g.N; k++) {
      const o = cov.cls[k], s = sat.cls ? sat.cls[k] : 0;
      sinSuavizar[k] = (o === 8 || o === 5 || o === 7) ? o : s ? s : (o === 1 || o === 2 || o === 3 || o === 4 ? o : s || o);
    }
    const fin = suavizar(g, sinSuavizar);
    let con = 0;
    for (let k = 0; k < g.N; k++) { if (fin[k]) con++; if (fin[k] === 8) agua[k] = 1; }
    const vias = mascaraVias(g, cov.vias);
    viasInfo = { cortadas: vias.cortadas, ripio: cov.vias?.filter(v => v.ripio).length ?? 0 };
    G = g; Tr = { z, fuel: fin, agua, viasMask: vias.mask, ...derivadas(g, z) }; PR = preparar(G, Tr);
    cobPct = 100 * con / g.N;
    R = Rsin = CAP = null; obsoleto = true;
    construirRas(); aplicarCapas();
    if (ajustar) map.fitBounds([[g.s, g.w], [g.n, g.e]], { padding: [12, 12] });
    areaKm = { x: sx / 1000, y: sy / 1000 };
    guardarJSON('simulador.area.v1', { w: +g.w.toFixed(4), s: +g.s.toFixed(4), e: +g.e.toFixed(4), n: +g.n.toFixed(4), cell });
    renderFocos(); correr();
    const viasTxt = viasInfo.cortadas ? ` Calles/ripio como barrera: ${fmtNum(viasInfo.cortadas)} celdas.` : '';
    const osmTxt = cov.ok ? '' : ' OpenStreetMap no respondió: la cobertura de esta área quedó incompleta.';
    $('areaEstado').textContent = `Área ${(sx / 1000).toFixed(1)} × ${(sy / 1000).toFixed(1)} km, celda ${cell} m (${g.nx} × ${g.ny}). Con dato: ${cobPct.toFixed(0)}%. ${sat.msg}${viasTxt}${osmTxt}` + (recorte ? ` ${recorte}` : '');
    if (!cov.ok) aviso('OpenStreetMap no respondió: la cobertura quedó incompleta. Reintentá con “Cargar esta vista” en un rato.');
    cargarAguas();
    pintarResSat(); resumenPasos();
    return true;
  } catch {
    $('areaEstado').textContent = 'No se pudo cargar el relieve. Hace falta conexión la primera vez; después queda en caché.';
    return false;
  }
}
$('btnArea').onclick = () => cargarAreaB(vistaB());
function ubicar() {
  const porDefecto = () => { const c = map.getCenter(); return cargarAreaB(caja(c.lat, c.lng, 4000)); };
  if (!navigator.geolocation) return porDefecto();
  navigator.geolocation.getCurrentPosition(p => {
    const { latitude: la, longitude: lo } = p.coords;
    map.setView([la, lo], 14, { animate: false });
    cargarAreaB(caja(la, lo, 4000));
  }, porDefecto, { timeout: 8000, maximumAge: 600000 });
}
$('btnGps').onclick = ubicar;
iniciarBuscador({
  input: $('buscar'), lista: $('sugerencias'), boton: $('btnBuscar'), estado: $('sugEstado'),
  buscar: (q, signal) => sugerirLugares(q, signal),
  alElegir: async it => {
    $('lugar').textContent = it.tipo === 'coord' ? `Coordenadas ${it.titulo}` : [it.titulo, it.detalle].filter(Boolean).join(', ');
    map.setView([it.lat, it.lng], 13, { animate: false });
    if (innerWidth < 760) alternarPanel(false);
    await cargarAreaB(caja(it.lat, it.lng, 4000));
  }
});
$('btnAjustar').onclick = () => { if (G) map.fitBounds([[G.s, G.w], [G.n, G.e]], { padding: [12, 12] }); };
$('btnFull').onclick = () => {
  if (document.fullscreenElement) document.exitFullscreen?.();
  else document.querySelector('main').requestFullscreen?.();
};
document.addEventListener('fullscreenchange', () => setTimeout(() => map.invalidateSize(), 150));

// --- Agua operativa (I5): fuentes, hidrantes y torres de OSM dentro del área cargada ---
async function cargarAguas() {
  if (!G) return;
  if (aguasOps.length) pintarAguas();
  try {
    aguasOps = await pedirAguas(G);
  } catch { aguasOps = []; }
  pintarAguas();
}
function pintarAguas() {
  gAguas.clearLayers();
  if (!MAPA.capas.aguas || !aguasOps.length) return;
  aguasOps.forEach(a => {
    const color = a.tipo === 'hidrante' ? '#1565c0' : a.tipo === 'bomba' ? '#00838f' : C_AGUA_OP;
    gAguas.addLayer(L.circleMarker([a.lat, a.lng], { radius: 5, color: '#fff', weight: 1.5, fillColor: color, fillOpacity: 1 })
      .bindTooltip(esc(a.nombre), { direction: 'top', className: 'etq' })
      .bindPopup(`<b>${esc(a.nombre)}</b><br>${a.detalle ? esc(a.detalle) : 'Punto de agua para carga.'}`));
  });
}

// --- Escenario: T0 editable, nombre, biblioteca, compartir, ejemplos (B3, C2, C3, I1, I8) ---
function estadoActual() {
  return { t0: T0, nombre: nombreEst, area: areaCargada(), focos: focos.map(f => ({ id: f.id, nombre: f.nombre, lat: f.lat, lng: f.lng, min: f.min, intensidad: f.intensidad, tipoFoco: f.tipoFoco, activo: f.activo, viento: f.viento ? { ...f.viento } : null })), cfs: cfs.map(c => ({ ...c, pts: c.pts.map(p => [...p]) })), global: leerGlobal(), horizonte: clamp(+$('horizonte').value, 1, MAXH) };
}
function autoguardar() { guardarAutosave(estadoActual()); }
function aplicarEstado(est, cargarArea = true) {
  if (!est) return;
  if (est.t0 && Number.isFinite(est.t0)) fijarT0(est.t0, false);
  nombreEst = est.nombre || '';
  $('estNombre').value = nombreEst;
  setRes('resEst', nombreEst || 'Sin nombre', nombreEst ? 'ok' : 'pend');
  focos = (est.focos ?? []).map(f => ({ tipoFoco: 'forestal', ...f, id: f.id ?? nid() }));
  cfs = (est.cfs ?? []).map(c => ({ id: c.id ?? nid(), nombre: c.nombre, ancho: c.ancho, pts: c.pts }));
  if (est.global) { $('dir').value = est.global.dir; $('viento').value = est.global.vel; $('raf').value = est.global.raf; $('hum').value = est.global.hum; }
  if (est.horizonte) $('horizonte').value = clamp(est.horizonte, 1, MAXH);
  guardarJSON(KEY, focos); guardarJSON(KEY_CF, cfs); pintarParams();
  renderFocos(); renderCfLista(); pintarCf(); actualizarEstado();
  if (cargarArea && est.area) { map.fitBounds([[est.area.s, est.area.w], [est.area.n, est.area.e]]); cargarAreaB(est.area, false); }
  else cambios();
}
function fijarT0(ms, tocarUI = true) {
  T0 = Math.floor((Number.isFinite(ms) ? ms : Date.now()) / MIN) * MIN;
  try { localStorage.setItem(KEY_T0, String(T0)); } catch { }
  if (tocarUI) $('estT0').value = new Date(T0 - new Date(T0).getTimezoneOffset() * MIN).toISOString().slice(0, 16);
}
$('estT0').onchange = () => { if ($('estT0').value) { fijarT0(new Date($('estT0').value).getTime()); renderFocos(); cambios(); aviso(`El escenario ahora arranca el ${fechaDe(T0)}.`); } };
$('estNombre').onchange = () => { nombreEst = $('estNombre').value.trim() || ''; guardarJSON('simulador.estnombre.v1', nombreEst); setRes('resEst', nombreEst || 'Sin nombre', nombreEst ? 'ok' : 'pend'); };
$('btnGuardarEst').onclick = async () => {
  const nombre = await pedirTexto('Guardar escenario', 'Nombre con el que guardarlo', nombreEst || `Escenario ${fechaDe(Date.now())}`);
  if (!nombre) return;
  const r = guardarEnBiblio(estadoActual(), nombre);
  if (!r.ok) return aviso('No se pudo guardar (falta espacio en el navegador).');
  nombreEst = nombre; $('estNombre').value = nombre;
  guardarJSON('simulador.estnombre.v1', nombre); setRes('resEst', nombre, 'ok');
  renderBiblio(); autoguardar();
  aviso(`Guardado “${nombre}”.`);
};
function renderBiblio() {
  const lista = leerBiblio();
  $('biblioLista').innerHTML = lista.map(x => `<li><span><b>${esc(x.nombre)}</b> · ${x.estado?.focos?.length ?? 0} focos · ${fechaDe(x.guardado)}</span>
    <span class="lis-btns"><button class="chip" data-cargar="${x.id}">Abrir</button><button class="x" data-borrar="${x.id}" aria-label="Borrar ${esc(x.nombre)}">×</button></span></li>`).join('')
    || '<li class="ayuda">Todavía no guardaste escenarios con nombre.</li>';
}
$('biblioLista').addEventListener('click', async e => {
  const idC = e.target.dataset?.cargar, idB = e.target.dataset?.borrar;
  if (idC) { const x = leerBiblio().find(y => y.id === idC); if (x) { aplicarEstado({ ...x.estado, nombre: x.nombre }); aviso(`Escenario “${x.nombre}” cargado.`); } return; }
  if (idB) {
    const x = leerBiblio().find(y => y.id === idB);
    if (x && await confirmar('Borrar de la biblioteca', `¿Borrar “${x.nombre}”? No se puede deshacer.`)) { borrarDeBiblio(idB); renderBiblio(); }
  }
});
$('btnCompartir').onclick = async () => {
  const link = linkEstado(estadoActual());
  try {
    await navigator.clipboard.writeText(link);
    aviso('Link copiado. Mandalo por WhatsApp: al abrirlo carga este escenario.');
  } catch {
    abrirDlg({ titulo: 'Link para compartir', cuerpo: `<label>Copiá este link a mano:<input type="url" value="${esc(link)}" readonly></label>`, botones: [{ texto: 'Cerrar', cls: 'primario', valor: null }] });
  }
};
function renderEjemplos() {
  $('ejLista').innerHTML = EJEMPLOS.map(x => `<li><span><b>${esc(x.nombre)}</b><br><span class="ayuda">${esc(x.descripcion)}</span></span> <span class="lis-btns"><button class="chip" data-ej="${x.id}">Abrir</button></span></li>`).join('');
}
$('ejLista').addEventListener('click', e => {
  const id = e.target.dataset?.ej;
  if (!id) return;
  const x = EJEMPLOS.find(y => y.id === id);
  if (!x) return;
  aplicarEstado({ t0: Date.now(), nombre: x.nombre, area: x.area, focos: x.focos.map(f => ({ ...f, id: nid(), nombre: 'Foco 1' })), cfs: [], global: x.global, horizonte: x.horizonte });
  aviso(`Ejemplo “${x.nombre}” cargado. Simulá para ver el avance.`);
});

// --- Satélite UI ---
let estadoSat = credenciales() ? 'guardadas' : 'sin';
function pintarResSat() {
  const m = { sin: ['Sin credenciales', 'pend'], guardadas: ['Guardadas', ''], ok: ['Conectado', 'ok'], enuso: ['En uso', 'ok'], nodisp: ['No disponible', 'error'], error: ['Con problemas', 'error'] }[estadoSat];
  setRes('resSat', m[0], m[1]);
}
const mostrarSat = html => { $('shEstado').innerHTML = html; };
const htmlDiag = ({ pasos, conclusion }) => `<ul class="pasos-diag">${pasos.map(p => `<li class="${p.ok ? 'ok' : 'mal'}"><div><b>${esc(p.titulo)}<span class="solo-lector">${p.ok ? ': correcto' : ': falló'}</span></b><span>${esc(p.detalle)}</span></div></li>`).join('')}</ul>`
  + callout(conclusion.nivel, conclusion.titulo, conclusion.texto);
async function correrDiagnostico() {
  mostrarSat('<p class="ayuda">Probando la conexión con Copernicus…</p>');
  const d = await diagnosticarConexion();
  mostrarSat(htmlDiag(d));
  estadoSat = d.conclusion.nivel === 'ok' ? (credenciales() ? 'ok' : 'sin') : 'error';
  pintarResSat();
}
$('shGuardar').onclick = async () => {
  const btn = $('shGuardar'), id = $('shId').value.trim(), nuevo = $('shSec').value.trim(), previo = credenciales();
  const sec = nuevo || (previo && previo.id === id ? previo.secreto : '');
  if (!id || !sec) return aviso('Pegá el ID de cliente y el secreto.');
  const pu = guardarPuente($('shProxy').value);
  if (!pu.ok) { mostrarSat(callout('error', 'Dirección del puente no válida', pu.msg)); return; }
  guardarCredenciales(id, sec);
  $('shSec').value = ''; $('shSec').placeholder = 'Guardado en este navegador';
  btn.disabled = true; mostrarSat('<p class="ayuda">Probando la conexión…</p>');
  const r = await probarCredenciales();
  btn.disabled = false;
  if (r.ok) {
    estadoSat = 'ok';
    mostrarSat(callout('ok', 'Conexión correcta', 'Copernicus aceptó tus credenciales.'));
    if (G) { aviso('Recargo el área con el satélite…'); cargarAreaB(areaCargada(), false); }
  } else if (r.tipo === 'red' || r.tipo === 'tiempo') {
    estadoSat = 'error';
    mostrarSat(callout('error', 'No se pudo conectar', `${r.msg} Busco la causa…`));
    await correrDiagnostico();
  } else {
    estadoSat = 'error';
    mostrarSat(callout('error', r.tipo === 'cuota' ? 'Límite de pedidos' : 'Las credenciales no funcionaron', r.msg));
  }
  pintarResSat();
};
$('shBorrar').onclick = () => {
  borrarCredenciales(); $('shId').value = ''; $('shSec').value = ''; $('shSec').placeholder = '';
  estadoSat = 'sin'; pintarResSat();
  mostrarSat(callout('info', 'Credenciales borradas', 'Se quitaron de este navegador. El simulador usa solo OpenStreetMap.'));
};
$('shDiag').onclick = async () => { $('shDiag').disabled = true; try { await correrDiagnostico(); } finally { $('shDiag').disabled = false; } };

const leerGlobal = () => ({ dir: +$('dir').value, vel: +$('viento').value, raf: +$('raf').value, hum: +$('hum').value });
function pintarParams() {
  const g = leerGlobal();
  $('dirTxt').textContent = `${g.dir}° (${cardinal(g.dir)})`;
  $('vTxt').textContent = `${g.vel} km/h`;
  $('rafTxt').textContent = `${g.raf} km/h`;
  $('humTxt').textContent = `${g.hum}%${g.hum < 10 ? ' (crítico < 10%)' : ''}`;
  $('infoTxt').innerHTML = `Viento global de respaldo desde ${g.dir}° ${cardinal(g.dir)}, ${g.vel} km/h<br>Humedad ${g.hum}%`;
}
document.querySelectorAll('#params input').forEach(r => r.addEventListener('input', () => { pintarParams(); obsoleto = true; renderFocos(); actualizarEstado(); autoguardar(); }));

// --- Mapa: preajustes, base, capas y opacidad (todo persistente) ---
function pintarChips() { document.querySelectorAll('.chip[data-preset]').forEach(c => c.classList.toggle('activo', c.dataset.preset === MAPA.preset)); }
function pintarCapas() { document.querySelectorAll('[data-capa]').forEach(c => { c.checked = !!MAPA.capas[c.dataset.capa]; }); }
function guardarMapa() { guardarJSON(KEY_MAPA, { preset: MAPA.preset, base: MAPA.base, capas: MAPA.capas, opacidadIso: OPAC.iso, opacidadComb: OPAC.comb }); }
document.querySelectorAll('.chip[data-preset]').forEach(c => c.addEventListener('click', () => {
  MAPA = aplicarPreajuste(c.dataset.preset, MAPA);
  OPAC.iso = clamp(+MAPA.opacidadIso || 0.8, 0.2, 1);
  OPAC.comb = clamp(+MAPA.opacidadComb || 0.55, 0.1, 1);
  ponerBase(MAPA.base);
  pintarChips(); pintarCapas(); pintarOpacidad(); construirRas(); aplicarCapas(); guardarMapa();
}));
document.querySelectorAll('[name=base]').forEach(r => r.addEventListener('change', () => {
  MAPA.preset = null; ponerBase(r.value); pintarChips(); guardarMapa();
}));
function pintarOpacidad() {
  $('opIso').value = Math.round(OPAC.iso * 100);
  $('opIsoTxt').textContent = `${Math.round(OPAC.iso * 100)}%`;
  $('opComb').value = Math.round(OPAC.comb * 100);
  $('opCombTxt').textContent = `${Math.round(OPAC.comb * 100)}%`;
}
$('opIso').addEventListener('input', () => { OPAC.iso = +$('opIso').value / 100; $('opIsoTxt').textContent = `${$('opIso').value}%`; construirRas(); aplicarCapas(); pintarSim(clamp(+$('horizonte').value, 1, MAXH)); guardarMapa(); });
$('opComb').addEventListener('input', () => { OPAC.comb = +$('opComb').value / 100; $('opCombTxt').textContent = `${$('opComb').value}%`; construirRas(); aplicarCapas(); guardarMapa(); });
document.querySelectorAll('[data-capa]').forEach(c => {
  c.addEventListener('change', () => { MAPA.capas[c.dataset.capa] = c.checked; MAPA.preset = null; pintarChips(); aplicarCapas(); guardarMapa(); if (c.dataset.capa === 'aguas') pintarAguas(); });
});
function aplicarCapas() {
  Object.values(RAS).forEach(l => l.remove()); gIso.remove(); gPav.remove(); gRep.remove();
  const cap = k => MAPA.capas[k] ?? true;
  for (const k of ['lad', 'sol', 'comb']) if (cap(k) && RAS[k]) RAS[k].addTo(map);
  if (cap('pav')) gPav.addTo(map);
  if (cap('iso')) gIso.addTo(map);
  if (cap('aguas')) gAguas.addTo(map);
  gCf.addTo(map); gBorr.addTo(map); gEtq.addTo(map); gFoc.addTo(map); gMed.addTo(map);
}
$('btnRecargarSat').onclick = () => { if (G) { aviso('Recargando el área con satélite fresco…'); cargarAreaB(areaCargada(), false); } };
$('btnLimpiarCacheSat').onclick = () => { try { localStorage.removeItem('simulador.sat.v1'); localStorage.removeItem('simulador.sat.v2'); } catch { /* sin acceso */ } aviso('Caché de satélite vaciada: la próxima carga la pide de nuevo.'); };

function vectoresDe(i) {
  const f = R.act[i], c = f.hc[0], k = celdaDe(G, f.lng, f.lat), intel = R.intels[i];
  const mult = intel.factorVelocidad;
  const kb = PR.base[k] > 0 && !Tr.agua[k] ? k : semillaDe(G, PR, Tr, k, 600);
  const c0 = kb >= 0 ? PR.base[kb] * c.fH * (1 + 0.25 * c.Ihr * PR.sun[kb]) : 0;
  for (let b = 0; b < 360; b += 45) {
    const v = Math.min(2.4, velocidad(c0, kb >= 0 ? Tr.sl[kb] : 0, kb >= 0 ? Tr.ub[kb] : 0, b, c) * mult);
    let fin = [f.lat, f.lng];
    for (let s = 0.05; s <= v; s += 0.05) {
      const p = destino(f.lat, f.lng, b, s), kk = celdaDe(G, p[1], p[0]);
      if (kk < 0 || Tr.agua[kk] || Tr.fuel[kk] === 6) break;
      fin = p;
    }
    gIso.addLayer(flecha([f.lat, f.lng], fin, C_AVANCE, 1.5));
  }
  const p = destino(f.lat, f.lng, c.dirViento, 0.8);
  gIso.addLayer(flecha(p, destino(p[0], p[1], c.wd, Math.min(2.2, 0.5 + c.viento * 0.018)), C_VIENTO, 3.5));
}
function pintarLeyenda(H) {
  const sw = estilo => `<i class="sw" style="${estilo}"></i>`;
  const horas = BANDAS.filter(h => h <= H);
  const cob = [[1, 'Bosque'], [2, 'Matorral'], [3, 'Pastizal'], [5, 'Urbano (contención)'], [7, 'Humedal'], [8, 'Agua']];
  $('leyendaCuerpo').innerHTML = `<div class="grupo">Llegada del frente</div>
    ${horas.map((h, i) => `<div>${sw(`background:${COL_B[i]};opacity:.8`)}${h} h${R ? `: hasta las ${horaDe(T0 + h * 60 * MIN)}` : ''}</div>`).join('')}
    <div>${sw('background:#fff;border:2px dashed ' + C_FUS)}Zona de fusión de frentes</div>
    <div>${sw(`background:${C_PAV};opacity:.75`)}Probabilidad de salto de pavesas</div>
    <div>${sw(`background:${C_LAD};opacity:.5`)}Laderas críticas (&gt; 25°)</div>
    <div>${sw(`background:${C_AGUA_OP};border-radius:50%;width:11px;height:11px`)}Agua operativa (capa)</div>
    <div class="grupo">Coberturas</div>
    ${cob.map(([id, t]) => `<div>${sw(`background:${COLOR_COB[id]};opacity:.6`)}${t}</div>`).join('')}
    <div class="grupo">Operación</div>
    <div>${sw(`background:${C_FOCO};border-radius:50%;width:11px;height:11px`)}Foco activo</div>
    <div>${sw(`background:${C_CF};height:4px;border:none`)}Cortafuego</div>
    <div>${sw(`background:${C_AVANCE};height:2px;border:none`)}Avance (1 h)</div>
    <div>${sw(`background:${C_VIENTO};height:4px;border:none`)}Viento propio</div>`;
}
function pintarSim(H) {
  gIso.clearLayers(); gPav.clearLayers(); gEtq.clearLayers();
  pintarLeyenda(H);
  if (!R || !CAP) return;
  gIso.addLayer(isoRaster(H));
  // Etiquetas de hora sin apilarse (B8): el umbral de zoom se adapta al tamaño del área, así en
  // un área de 30 km (zoom inicial ~11) también se ven, no solo a partir de 14.
  const zmin = G.nx > 420 ? 10 : G.nx > 220 ? 12 : 14;
  const mostrarEtq = map.getZoom() >= zmin;
  let prevPt = null;
  CAP.bands.forEach(([h, f], i) => {
    gIso.addLayer(L.geoJSON(f, { style: { color: COL_B[i], weight: 1.4, fill: false } }));
    const p = puntaFrente(f);
    if (p && mostrarEtq) {
      const cerca = prevPt && distKm(prevPt[0], prevPt[1], p[0], p[1]) < 0.45;
      if (!cerca) {
        gEtq.addLayer(L.marker(p, { interactive: false, keyboard: false, icon: L.divIcon({ className: 'etq-div', html: `${h} h`, iconSize: null }) }));
        prevPt = p;
      }
    }
  });
  if (CAP.fus) gIso.addLayer(L.geoJSON(CAP.fus, { style: { color: C_FUS, weight: 2, dashArray: '6 4', fillColor: C_FUS, fillOpacity: 0.22 } }));
  gPav.addLayer(pavRaster());
  if (MAPA.capas.vec) R.act.forEach((_, i) => vectoresDe(i));
}
map.on('zoomend', () => { if (R && CAP) pintarSim(clamp(+$('horizonte').value, 1, MAXH)); });

function diag(H) {
  const el = $('diag');
  if (!R) { el.innerHTML = `<p class="vacio">${focos.length ? 'Sin resultados: activá un foco sobre terreno válido.' : 'Agregá un foco para simular.'}</p>`; return; }
  const conds = R.act.map(f => f.hc[0]);
  const dd = Math.max(...conds.flatMap(a => conds.map(b => angDif(a.dirViento, b.dirViento))));
  const dv = Math.max(...conds.flatMap(a => conds.map(b => Math.abs(a.viento - b.viento))));
  const variable = conds.length > 1 && (dd > 20 || dv > 5);
  const tiposTxt = [...new Set(R.intels.map(x => x.etiquetaTipo))].join(', ');
  const fila = (k, v, clase = '') => `<dt>${k}</dt><dd${clase ? ` class="${clase}"` : ''}>${v}</dd>`;
  const filas = [
    fila('Área proyectada', `${fmtNum(CAP?.area ?? R.area)} ha`, 'principal'),
    fila('Focos / tipo', `${R.act.length} · ${esc(tiposTxt)}`),
    fila('Fusión de frentes', R.contacto == null ? 'Sin contacto dentro del horizonte' : `Contacto estimado a las ${horaDe(T0 + R.contacto * MIN)}`),
    fila('Viento entre focos', variable ? 'Variable' : 'Uniforme'),
    fila('Velocidad máx. teórica', `${R.vmax.toFixed(1)} km/h con ráfagas, en ${esc(R.vmaxFoco)}`),
    fila('Salto de pavesas', `Hasta ${Math.round(R.pmax * 100)}% de probabilidad en una celda`)
  ];
  if (viasInfo.cortadas) filas.push(fila('Barrera de calles', `${fmtNum(viasInfo.cortadas)} celdas frenadas`));
  if (cobPct) filas.push(fila('Coberturas con dato', `${cobPct.toFixed(0)}% del área`));
  el.innerHTML = `<dl class="kv">${filas.join('')}</dl>`
    + (variable ? callout('aviso', 'Viento variable entre focos', `Hasta ${dd.toFixed(0)}° y ${dv.toFixed(0)} km/h de diferencia.`) : '')
    + (H >= 6 ? callout('info', 'Horizonte largo', 'Los pronósticos de 6 h o más pierden precisión.') : '');
}

// --- Simulación (B1): en un worker, con barra de progreso; sin fitBounds automático (B5) ---
let workerSim = null, workerSeq = 0, workerEspera = null;
function asegurarWorker() {
  if (workerSim || !('Worker' in navigator)) return workerSim;
  try {
    workerSim = new Worker(new URL('./worker-sim.js', import.meta.url), { type: 'module' });
    workerSim.onmessage = e => {
      const { id, ok, R: Rw, cfStats: st, mask: mk, error } = e.data;
      if (id !== workerSeq || !workerEspera) return;
      const res = workerEspera; workerEspera = null;
      $('barraProg').hidden = true;
      res(ok ? { R: Rw, cfStats: st, mask: mk } : { error });
    };
    workerSim.onerror = () => {
      const res = workerEspera; workerEspera = null;
      $('barraProg').hidden = true;
      workerSim?.terminate(); workerSim = null;
      res?.(null);                     // sin worker: cae a la simulación local
    };
  } catch { workerSim = null; }
  return workerSim;
}
function simularEnWorker(G, Tr, lista, H, cfs, rafRef, vias) {
  return new Promise(res => {
    const w = asegurarWorker();
    if (!w) return res(null);
    workerEspera = res; workerSeq++;
    const msg = { tipo: 'correr', id: workerSeq, G, Tr, lista, H, cfs, rafRef, vias };
    w.postMessage(msg);
    setTimeout(() => {                    // red de seguridad: 90 s y baja a local
      if (workerEspera === res) { workerEspera = null; $('barraProg').hidden = true; res(null); }
    }, 90000);
  });
}
async function correr() {
  if (!G) return aviso('Primero cargá el área del mapa.');
  const H = clamp(+$('horizonte').value, 1, MAXH), g = leerGlobal();
  const lista = focos.map(f => ({ ...f, tipoFoco: f.tipoFoco || 'forestal', hc: condsHoras(f, g, H) }));
  const activos = lista.filter(f => f.activo);
  const rafRef = Math.max(g.raf, ...activos.flatMap(f => f.hc.map(c => c.raf)));
  $('barraProg').hidden = false;
  const r = await simularEnWorker(G, Tr, lista, H, cfs, rafRef, Tr.viasMask ?? null);
  let Rw = null, st = [], mk = null;
  if (r) { Rw = r.R; st = r.cfStats ?? []; mk = r.mask; }
  else {
    // Fallback local (sin worker): misma lógica, mismo motor.
    const m0 = cfs.length ? mascaraCortafuegos(G, Tr, cfs, rafRef) : null;
    st = m0?.stats ?? [];
    if (m0?.mask || Tr.viasMask) {
      mk = new Float32Array(G.N).fill(1);
      for (let k = 0; k < G.N; k++) mk[k] = Math.min(m0?.mask?.[k] ?? 1, Tr.viasMask?.[k] ?? 1);
    }
    Rw = activos.length ? simular(G, Tr, lista, H, mk) : null;
  }
  mask = mk; cfStats = st;
  R = Rw;
  Rsin = R && mask ? simular(G, Tr, lista, H, null) : null;
  CAP = R ? calcularCapas(H) : null;
  obsoleto = false;
  $('barraProg').hidden = true;
  // B5: no se roba el zoom. Solo se encuadra si el resultado quedó enteramente fuera de la vista.
  if (R && G) {
    const vb = map.getBounds();
    if (vb.getSouth() > G.n || vb.getNorth() < G.s || vb.getWest() > G.e || vb.getEast() < G.w) map.fitBounds([[G.s, G.w], [G.n, G.e]], { padding: [12, 12] });
  }
  pintarSim(H); pintarCf(); renderCfLista(); diag(H); actualizarEstado(); actualizar3d();
  if (R) prepararReproductor(H);
  if (!R && focos.length) aviso('Ningún foco activo encontró vegetación combustible cerca (600 m).');
}
function actualizarEstado() {
  $('btnSim').querySelector('span').textContent = !R ? 'Iniciar simulación' : obsoleto ? 'Actualizar simulación' : 'Simulación al día';
  $('btnSim').dataset.estado = !R || obsoleto ? 'pendiente' : 'listo';
  $('estadoSim').textContent = obsoleto && (R || focos.length) ? 'Hay cambios sin simular.' : '';
  resumenPasos();
}
const setRes = (id, txt, tono = '') => { const e = $(id); if (e) { e.textContent = txt; e.dataset.tono = tono; } };
let areaKm = null;
function resumenPasos() {
  const n = focos.filter(f => f.activo).length;
  setRes('resUbic', areaKm ? `${areaKm.x.toLocaleString('es-AR', { maximumFractionDigits: 1 })} × ${areaKm.y.toLocaleString('es-AR', { maximumFractionDigits: 1 })} km` : 'Sin área', areaKm ? 'ok' : 'pend');
  setRes('resFocos', n ? `${n} ${n === 1 ? 'activo' : 'activos'}` : focos.length ? 'Ninguno activo' : 'Sin focos', n ? 'ok' : 'pend');
  setRes('resViento', `${clamp(+$('horizonte').value, 1, MAXH)} h`, 'ok');
  setRes('resCf', cfs.length ? `${cfs.length} ${cfs.length === 1 ? 'trazo' : 'trazos'}` : 'Sin trazos', cfs.length ? 'ok' : '');
  setRes('resSim', !R ? 'Pendiente' : obsoleto ? 'Desactualizada' : 'Al día', R && !obsoleto ? 'ok' : 'pend');
  setRes('resEst', nombreEst || 'Sin nombre', nombreEst ? 'ok' : 'pend');
}
function cambios() { obsoleto = true; renderFocos(); guardarJSON(KEY, focos); guardarJSON(KEY_CF, cfs); actualizarEstado(); autoguardar(); }
$('horizonte').onchange = () => { obsoleto = true; actualizarEstado(); autoguardar(); };
$('btnSim').onclick = async () => {
  $('btnSim').disabled = true;
  $('estadoSim').textContent = 'Pidiendo pronóstico solo para los focos activos sin dato reciente…';
  await actualizarPron(focos);
  $('btnSim').disabled = false;
  await correr();
  if (!R && !focos.length && G) aviso('Primero agregá un foco: tocá “Añadir foco” y marcá en el mapa dónde empieza el fuego.');
};
$('btnPav').onclick = () => {
  MAPA.capas.pav = true; MAPA.preset = null; pintarCapas(); pintarChips(); aplicarCapas(); guardarMapa();
  if (R) aviso(`Probabilidad máxima de salto por pavesas: ${Math.round(R.pmax * 100)}%.`);
};
$('btnLimpiar').onclick = async () => {
  if (!focos.length && !cfs.length) return;
  if (!await confirmar('Limpiar escenario', '¿Borrar todos los focos y cortafuegos? Se puede deshacer.', 'Sí, limpiar')) return;
  ultDeshecho = { msg: 'escenario limpiado', focos: focos.map(x => ({ ...x })), cfs: cfs.map(x => ({ ...x })) };
  focos = []; cfs = []; R = Rsin = CAP = null; const H = clamp(+$('horizonte').value, 1, MAXH);
  guardarJSON(KEY, focos); guardarJSON(KEY_CF, cfs);
  pintarSim(H); pintarCf(); renderCfLista(); cambios(); diag(H); pintarUndo();
};

// --- Reproductor de la animación del frente (I2) ---
let capaRep = null;
function prepararReproductor(H) {
  if (reprod) { reprod.destruir(); reprod = null; }
  if (capaRep) { capaRep.remove(); capaRep = null; }
  $('reprod').hidden = false;
  $('repSlider').max = H * 60;
  reprod = crearReproductor({
    G, Tr, best: R.best, T0, H,
    pintar: (capa, t) => {
      if (capaRep) capaRep.remove();
      capaRep = capa;
      if (capa) gRep.addLayer(capa);
      $('repHora').textContent = horaDe(T0 + t * MIN);
      $('repSlider').value = t;
    }
  });
}
function pintarPlay() { $('repPlay').querySelector('use')?.setAttribute('href', reprod?.reproduciendo ? '#i-pausa' : '#i-play'); }
$('repPlay').onclick = () => { if (!reprod) return; reprod.reproduciendo ? reprod.pausa() : reprod.play(); pintarPlay(); };
$('repPaso-').onclick = () => reprod?.paso(-15);
$('repPaso+').onclick = () => reprod.paso(15);
$('repSlider').addEventListener('input', () => { reprod?.pausa(); pintarPlay(); reprod?.fijar(+$('repSlider').value); });
$('repCerrar').onclick = () => {
  reprod?.destruir(); reprod = null;
  if (capaRep) { capaRep.remove(); capaRep = null; }
  gRep.clearLayers();
  $('reprod').hidden = true;
};

// --- 3D ---
function addCapas3d() {
  const vacio = { type: 'FeatureCollection', features: [] };
  ['iso', 'fus', 'cf', 'focos'].forEach(id => m3.addSource(id, { type: 'geojson', data: vacio }));
  m3.addLayer({ id: 'iso-f', type: 'fill', source: 'iso', paint: { 'fill-color': ['get', 'color'], 'fill-opacity': 0.45 } });
  m3.addLayer({ id: 'iso-l', type: 'line', source: 'iso', paint: { 'line-color': ['get', 'color'], 'line-width': 1.5 } });
  m3.addLayer({ id: 'fus-f', type: 'fill', source: 'fus', paint: { 'fill-color': C_FUS, 'fill-opacity': 0.35 } });
  m3.addLayer({ id: 'cf-l', type: 'line', source: 'cf', paint: { 'line-color': C_CF, 'line-width': 5 } });
  m3.addLayer({ id: 'focos-c', type: 'circle', source: 'focos', paint: { 'circle-radius': 7, 'circle-color': C_FOCO, 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } });
}
function actualizar3d() {
  if (!m3 || !m3.getSource('iso')) return;
  const fc = features => ({ type: 'FeatureCollection', features });
  m3.getSource('iso').setData(fc(CAP ? CAP.bands.map(([h, f], i) => ({ ...f, properties: { color: COL_B[i] } })) : []));
  m3.getSource('fus').setData(fc(CAP?.fus ? [CAP.fus] : []));
  m3.getSource('cf').setData(fc(cfs.map(cf => ({ type: 'Feature', properties: { nombre: cf.nombre }, geometry: { type: 'LineString', coordinates: cf.pts } }))));
  m3.getSource('focos').setData(fc(focos.map(f => ({ type: 'Feature', properties: { nombre: f.nombre }, geometry: { type: 'Point', coordinates: [f.lng, f.lat] } }))));
}
function abrir3d() {
  $('vista3d').hidden = false;
  if (!m3) {
    const c = map.getCenter();
    m3 = new maplibregl.Map({
      container: 'mapa3d', center: [c.lng, c.lat], zoom: 12.5, pitch: 60, bearing: -15, maxPitch: 85, keyboard: false,
      style: {
        version: 8,
        sources: {
          osm: { type: 'raster', tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'], tileSize: 256, attribution: '© OpenStreetMap' },
          dem: { type: 'raster-dem', tiles: [TERR3D], tileSize: 256, encoding: 'terrarium', maxzoom: 13 }
        },
        layers: [{ id: 'base', type: 'raster', source: 'osm' }],
        terrain: { source: 'dem', exaggeration: 1.4 }
      }
    });
    m3.on('load', () => { addCapas3d(); actualizar3d(); });
  }
  m3.resize();
}
function cerrar3d() { $('vista3d').hidden = true; }
function accion3d(a) {
  if (!m3) return;
  const b = m3.getBearing(), p = m3.getPitch();
  ({
    arriba: () => m3.panBy([0, -100]), abajo: () => m3.panBy([0, 100]),
    izq: () => m3.panBy([-100, 0]), der: () => m3.panBy([100, 0]),
    'giro-': () => m3.easeTo({ bearing: b - 15 }), 'giro+': () => m3.easeTo({ bearing: b + 15 }),
    'incl+': () => m3.easeTo({ pitch: Math.min(85, p + 10) }), 'incl-': () => m3.easeTo({ pitch: Math.max(0, p - 10) }),
    'zoom+': () => m3.zoomIn(), 'zoom-': () => m3.zoomOut(),
    reset: () => G && m3.fitBounds([[G.w, G.s], [G.e, G.n]], { pitch: 60, bearing: -15, padding: 40 })
  })[a]?.();
}
$('btn3d').onclick = abrir3d;
$('btnCerrar3d').onclick = cerrar3d;
document.querySelectorAll('[data-ac]').forEach(b => { b.onclick = () => accion3d(b.dataset.ac); });
$('terreno3d').onchange = () => {
  if (!m3) return;
  const on = $('terreno3d').checked;
  m3.setTerrain(on ? { source: 'dem', exaggeration: 1.4 } : null);
  m3.easeTo({ pitch: on ? 60 : 0 });
};
const TECLAS = { ArrowUp: 'arriba', w: 'arriba', ArrowDown: 'abajo', s: 'abajo', ArrowLeft: 'izq', a: 'izq', ArrowRight: 'der', d: 'der', q: 'giro-', e: 'giro+', r: 'incl+', f: 'incl-', '+': 'zoom+', '=': 'zoom+', '-': 'zoom-', '0': 'reset' };
addEventListener('keydown', e => {
  if ($('vista3d').hidden) return;
  if (e.key === 'Escape') return cerrar3d();
  if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
  const a = TECLAS[e.key] ?? TECLAS[e.key.toLowerCase()];
  if (a) { e.preventDefault(); accion3d(a); }
});

// --- Exportaciones con metadatos (I10) y KML con colores (P5) ---
function metadatos() {
  return {
    generado: new Date().toISOString(),
    t0_escenario: new Date(T0).toISOString(),
    nombre: nombreEst || 'Sin nombre',
    horizonte_h: clamp(+$('horizonte').value, 1, MAXH),
    viento_global: leerGlobal(),
    fuentes: {
      relieve: 'AWS Terrain Tiles (Terrarium)', coberturas: '© OpenStreetMap (Overpass API)',
      satelite: credenciales() ? 'Copernicus Sentinel-2 L2A (SCL + NDVI)' : 'no usado',
      clima: 'Open-Meteo (viento y humedad horarios)',
      modelo: 'Simulador de propagación multifoco v5 (simplificado, para planificación y capacitación)'
    },
    area: areaCargada()
  };
}
function coleccion(H) {
  const rasgos = focos.map(f => {
    const c = condActual(f);
    return { type: 'Feature', properties: { tipo: 'foco', nombre: f.nombre, tipo_foco: f.tipoFoco || 'forestal', inicio: horaDe(T0 + f.min * MIN), intensidad: f.intensidad, activo: f.activo, viento_fuente: c.fuente, viento_dir: c.dirViento, viento_vel: c.viento, viento_raf: c.raf, humedad: c.humedad }, geometry: { type: 'Point', coordinates: [f.lng, f.lat] } };
  });
  cfs.forEach((cf, i) => rasgos.push({ type: 'Feature', properties: { tipo: 'cortafuego', nombre: cf.nombre, ancho: cf.ancho, completo_pct: cfStats[i] ? Math.round((100 * cfStats[i].completo) / Math.max(1, cfStats[i].cells)) : null }, geometry: { type: 'LineString', coordinates: cf.pts } }));
  if (CAP) {
    for (const [h, f] of CAP.bands) rasgos.push({ ...f, properties: { tipo: 'isocrona', nombre: `Llegada hasta ${horaDe(T0 + h * 60 * MIN)} (${h} h)`, horas: h } });
    if (CAP.fus) rasgos.push({ ...CAP.fus, properties: { tipo: 'fusion', nombre: 'Zona de fusión de frentes' } });
    if (CAP.pav) rasgos.push({ ...CAP.pav, properties: { tipo: 'pavesas', nombre: 'Zona de salto probable (p > 15%)' } });
  }
  return { type: 'FeatureCollection', metadata: metadatos(), features: rasgos };
}
const kmlColor = hex => { const [r, g, b] = hexRGB(hex); return `ff${[b, g, r].map(x => x.toString(16).padStart(2, '0')).join('')}`; };
function kml(fc) {
  const aCoords = cs => cs.map(([x, y]) => `${x},${y}`).join(' ');
  const estilo = (id, hex, line = 3) => `<Style id="${id}"><LineStyle><color>${kmlColor(hex)}</color><width>${line}</width></LineStyle><PolyStyle><color>55${kmlColor(hex).slice(2)}</color></PolyStyle></Style>`;
  const pm = fc.features.map(f => {
    const g = f.geometry, p = f.properties;
    let geo;
    if (g.type === 'Point') geo = `<Point><coordinates>${g.coordinates[0]},${g.coordinates[1]}</coordinates></Point>`;
    else if (g.type === 'LineString') geo = `<LineString><coordinates>${aCoords(g.coordinates)}</coordinates></LineString>`;
    else {
      const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
      geo = `<MultiGeometry>${polys.map(poly => `<Polygon>${poly.map((ring, i) => `<${i ? 'inner' : 'outer'}BoundaryIs><LinearRing><coordinates>${aCoords(ring)}</coordinates></LinearRing></${i ? 'inner' : 'outer'}BoundaryIs>`).join('')}</Polygon>`).join('')}</MultiGeometry>`;
    }
    const st = p.tipo === 'cortafuego' ? 'cf' : p.tipo === 'fusion' ? 'fus' : p.tipo === 'pavesas' ? 'pav' : p.horas ? `iso${p.horas}` : 'foco';
    const descr = Object.entries({ tipo: p.tipo, horas: p.horas, intensidad: p.intensidad, viento: p.viento_vel, humedad: p.humedad, generado: fc.metadata?.generado }).filter(([, v]) => v != null).map(([k, v]) => `${k}=${v}`).join(' ');
    return `<Placemark><name>${esc(p.nombre)}</name><styleUrl>#${st}</styleUrl><description>${esc(descr)}</description>${geo}</Placemark>`;
  });
  const bandas = BANDAS.filter(h => h <= clamp(+$('horizonte').value, 1, MAXH));
  return `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document>
${estilo('foco', C_FOCO)}${estilo('cf', C_CF)}${estilo('fus', C_FUS)}${estilo('pav', C_PAV, 2)}${bandas.map((h, i) => estilo(`iso${h}`, COL_B[Math.min(i, COL_B.length - 1)], 2)).join('')}
<name>${esc(nombreEst || 'Escenario de incendio')}</name><description>Generado ${fc.metadata?.generado ?? ''} · T0 ${fc.metadata?.t0_escenario ?? ''} · Modelo simplificado para planificación</description>
${pm.join('\n')}
</Document></kml>`;
}
$('btnGeo').onclick = () => descargar(`escenario-${(nombreEst || 'sin-nombre').replace(/[^\w-]+/g, '_')}.geojson`, JSON.stringify(coleccion(clamp(+$('horizonte').value, 1, MAXH)), null, 2), 'application/geo+json');
$('btnKml').onclick = () => descargar(`escenario-${(nombreEst || 'sin-nombre').replace(/[^\w-]+/g, '_')}.kml`, kml(coleccion(clamp(+$('horizonte').value, 1, MAXH))), 'application/vnd.google-earth.kml+xml');

// --- PNG del mapa con leyenda (I3): compone mapa + placa de título + simbología en un canvas.
// Las teselas son imágenes cross-origin dibujadas por Leaflet en <img>: se capturan vía
// SVG foreignObject (mismo origen de documento, sin CORS por ser blob del propio DOM).
$('btnPng').onclick = async () => {
  if (!G) return aviso('Primero cargá el área.');
  await new Promise(r => setTimeout(r, 350));           // deja asentar las teselas visibles
  const l = $('leyenda').getBoundingClientRect();
  const nodo = $('mapa');
  const { width, height } = nodo.getBoundingClientRect();
  try {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><foreignObject width="100%" height="100%">${new XMLSerializer().serializeToString(nodo)}</foreignObject></svg>`;
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const c = document.createElement('canvas'); c.width = Math.round(width); c.height = Math.round(height + l.height + 90);
    const ctx = c.getContext('2d');
    ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--sup').trim() || '#fff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0);
    // Placa de título + leyenda textual debajo (legible en diapositivas).
    ctx.fillStyle = '#13221a';
    ctx.font = '700 16px system-ui, sans-serif';
    ctx.fillText(`${nombreEst || 'Escenario de incendio'} · ${fechaDe(T0)}`, 12, height + 26);
    ctx.font = '12px system-ui, sans-serif';
    ctx.fillStyle = '#44554b';
    ctx.fillText(`Generado ${fechaDe(Date.now())} · horizonte ${clamp(+$('horizonte').value, 1, MAXH)} h · ${R ? `área proyectada ${fmtNum(CAP?.area ?? R.area)} ha` : 'sin simular'}`, 12, height + 46);
    const items = [...$('leyendaCuerpo').children];
    items.forEach((el, i) => {
      const y = height + 70 + i * 16;
      const sw = el.querySelector('.sw');
      if (sw) { ctx.fillStyle = getComputedStyle(sw).backgroundColor; ctx.fillRect(12, y - 9, 16, 10); ctx.strokeStyle = '#13221a'; ctx.strokeRect(12, y - 9, 16, 10); }
      ctx.fillStyle = '#13221a';
      ctx.font = '12px system-ui, sans-serif';
      ctx.fillText(el.textContent.trim().slice(0, 60), 34, y);
    });
    URL.revokeObjectURL(url);
    const nom = `mapa-${(nombreEst || 'escenario').replace(/[^\w-]+/g, '_')}.png`;
    await new Promise(res => c.toBlob(b => { descargarBlob(nom, b); res(); }, 'image/png'));
    aviso('Imagen PNG descargada.');
  } catch {
    aviso('No se pudo generar la imagen (teselas protegidas por CORS). Usá la captura de pantalla del sistema.');
  }
};
function descargarBlob(nombre, blob) {
  const url = URL.createObjectURL(blob);
  Object.assign(document.createElement('a'), { href: url, download: nombre }).click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

// --- Informe imprimible (I4): diálogo con resumen → window.print() usa el CSS @media print ---
function informeHTML() {
  const H = clamp(+$('horizonte').value, 1, MAXH);
  const focosTxt = focos.map(f => {
    const c = condActual(f);
    return `<tr><td>${esc(f.nombre)}</td><td>${esc(TIPOS_FOCO[f.tipoFoco || 'forestal'].label)}</td><td>${horaDe(T0 + f.min * MIN)}</td><td>${esc(f.intensidad)}</td><td>${cardinal(c.dirViento)} ${c.dirViento}°</td><td>${c.viento} km/h</td><td>${c.raf} km/h</td><td>${c.humedad}%</td></tr>`;
  }).join('');
  const cfTxt = cfs.map((cf, i) => `<tr><td>${esc(cf.nombre)}</td><td>${turf.length(turf.lineString(cf.pts), { units: 'kilometers' }).toFixed(2)} km</td><td>${cf.ancho} m</td><td>${cfStats[i] ? `${Math.round((100 * cfStats[i].completo) / Math.max(1, cfStats[i].cells))}%` : '—'}</td></tr>`).join('');
  const m = metadatos();
  return `<div id="informe">
    <h3 class="tit-informe">${esc(nombreEst || 'Escenario de incendio')}</h3>
    <p>Inicio (T0): <b>${fechaDe(T0)}</b> · Horizonte: <b>${H} h</b> · Área: <b>${areaKm ? `${areaKm.x.toFixed(1)} × ${areaKm.y.toFixed(1)} km` : '—'}</b></p>
    ${R ? `<p><b>Área proyectada: ${fmtNum(CAP?.area ?? R.area)} ha.</b> Fusión de frentes: ${R.contacto == null ? 'sin contacto en el horizonte' : `contacto a las ${horaDe(T0 + R.contacto * MIN)}`}. Velocidad máx. teórica: ${R.vmax.toFixed(1)} km/h con ráfagas (${esc(R.vmaxFoco)}).</p>` : '<p><b>Sin simulación vigente.</b></p>'}
    <h4>Focos</h4>
    <table><tr><th>Foco</th><th>Tipo</th><th>Inicio</th><th>Severidad</th><th>Viento</th><th>Vel.</th><th>Ráf.</th><th>Hum.</th></tr>${focosTxt || '<tr><td colspan="8">sin focos</td></tr>'}</table>
    ${cfs.length ? `<h4>Cortafuegos</h4><table><tr><th>Trazo</th><th>Largo</th><th>Ancho</th><th>Completo</th></tr>${cfTxt}</table>` : ''}
    <p class="ayuda">Fuentes: relieve AWS Terrain Tiles · coberturas © OpenStreetMap · satélite ${credenciales() ? 'Copernicus Sentinel-2' : 'no usado'} · clima Open-Meteo. Generado ${fechaDe(Date.now())} (${m.generado}). Modelo simplificado para planificación y capacitación; no reemplaza sistemas validados ni el criterio de campo.</p>
  </div>`;
}
$('btnInforme').onclick = async () => {
  if (!G) return aviso('Primero cargá el área.');
  const iframe = document.createElement('iframe');
  iframe.style.cssText = 'position:fixed;right:-9999px;width:0;height:0;border:0';
  document.body.appendChild(iframe);
  const doc = iframe.contentDocument;
  const css = [...document.styleSheets].map(s => { try { return [...s.cssRules].map(r => r.cssText).join('\n'); } catch { return ''; } }).join('\n');
  const stilos = await (await fetch('css/estilos.css')).text();
  const m = metadatos();
  doc.open();
  doc.write(`<!doctype html><html lang="es-AR"><head><meta charset="utf-8"><title>Informe ${esc(nombreEst || 'escenario')}</title>
<style>${stilos}
@media print { .no-print { display: none !important; } #informe { display: block !important; } body { background: #fff; color: #13221a; } }
#informe { display: block; max-width: 760px; margin: 0 auto; padding: 24px; }
#informe table { border-collapse: collapse; width: 100%; margin: 8px 0; font-size: .85rem; }
#informe th, #informe td { border: 1px solid #bccac1; padding: 4px 6px; text-align: left; }
#informe h4 { margin: 14px 0 4px; }
</style></head><body>${informeHTML()}
<p class="no-print" style="text-align:center;padding:16px"><button onclick="print()" style="font:inherit;padding:8px 18px">Imprimir / guardar como PDF</button></p>
</body></html>`);
  doc.close();
  setTimeout(() => iframe.remove(), 60000);
  aviso('Informe abierto en una pestaña/ventana propia: imprimilo o guardalo como PDF.');
  const w = window.open('', '_blank');
  if (w) { w.document.write(doc.documentElement.outerHTML); w.document.close(); }
};

// --- Modo presentación (Marta): solo mapa + leyenda + reproductor. Esc sale. ---
let presentando = false;
$('btnPresentar').onclick = () => alternarPresentacion();
function alternarPresentacion(on) {
  presentando = on ?? !presentando;
  document.body.classList.toggle('presentando', presentando);
  $('btnPresentar').classList.toggle('activo', presentando);
  $('btnPresentar').setAttribute('aria-pressed', String(presentando));
  setTimeout(() => map.invalidateSize(), 80);
}
addEventListener('keydown', e => {
  if (e.key === 'Escape' && presentando && $('dlg').hidden && $('vista3d').hidden) { e.preventDefault(); alternarPresentacion(false); }
});

function estadoRed() {
  const ok = navigator.onLine && !falloTeselas, p = $('estado-red');
  p.textContent = ok ? 'En línea' : 'Sin red: caché y datos guardados';
  p.className = 'pill ' + (ok ? 'ok' : 'off');
}
function alternarPanel(abrir) {
  const p = $('panel');
  p.classList.toggle('oculto', abrir === undefined ? !p.classList.contains('oculto') : !abrir);
  setTimeout(() => map.invalidateSize(), 60);
}
$('btnPanel').onclick = () => alternarPanel();
$('btnCerrarPanel').onclick = () => alternarPanel(false);
document.querySelector('main').addEventListener('click', e => { if (e.target === e.currentTarget && innerWidth < 760 && !$('panel').classList.contains('oculto')) alternarPanel(false); });

const raiz = document.documentElement;
function aplicarTema(t, guardar) {
  raiz.dataset.tema = t;
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', t === 'oscuro' ? '#0d2b1f' : '#173d2e');
  $('btnTema').setAttribute('aria-pressed', String(t === 'oscuro'));
  if (guardar) { try { localStorage.setItem('simulador.tema', t); } catch { /* sin espacio */ } }
}
$('btnTema').onclick = () => aplicarTema(raiz.dataset.tema === 'oscuro' ? 'claro' : 'oscuro', true);
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', e => { try { if (!localStorage.getItem('simulador.tema')) aplicarTema(e.matches ? 'oscuro' : 'claro', false); } catch { /* sin acceso */ } });
aplicarTema(raiz.dataset.tema || 'claro', false);

// Contraste alto (accesibilidad): bordes y texto reforzados sobre el mapa, para verlo con sol
// directo o con visión baja. Se guarda aparte del tema claro/oscuro.
function aplicarContraste(on, guardar) {
  raiz.dataset.contraste = on ? 'alto' : 'normal';
  $('btnContraste').setAttribute('aria-pressed', String(on));
  if (guardar) { try { localStorage.setItem('simulador.contraste', on ? 'alto' : 'normal'); } catch { /* sin acceso */ } }
}
let contrasteActual = (() => { try { return localStorage.getItem('simulador.contraste') === 'alto'; } catch { return false; } })();
$('btnContraste').onclick = () => { contrasteActual = !contrasteActual; aplicarContraste(contrasteActual, true); };
aplicarContraste(contrasteActual, false);

function alternarLeyenda(abrir) { $('leyenda').classList.toggle('cerrada', !abrir); $('btnLeyenda').setAttribute('aria-expanded', String(abrir)); }
$('btnLeyenda').onclick = () => alternarLeyenda($('leyenda').classList.contains('cerrada'));
const uiPasos = leerJSON('simulador.ui.v1', {});
document.querySelectorAll('details.paso').forEach(d => {
  if (d.id in uiPasos) d.open = uiPasos[d.id];
  d.addEventListener('toggle', () => { uiPasos[d.id] = d.open; guardarJSON('simulador.ui.v1', uiPasos); });
});
if (innerWidth < 760) { $('panel').classList.add('oculto'); alternarLeyenda(false); }
addEventListener('online', estadoRed);
addEventListener('offline', estadoRed);

// --- Arranque ---
fijarT0(T0, true);
$('estNombre').value = nombreEst;
renderFocos();
pintarParams();
pintarChips();
pintarCapas();
pintarOpacidad();
ponerBase(MAPA.base);
aplicarCapas();
setModo('nav');
pintarLeyenda(MAXH);
estadoRed();
$('shId').value = credenciales()?.id ?? '';
$('shProxy').value = puente();
if (credenciales()) $('shSec').placeholder = 'Guardado en este navegador';
pintarResSat();
renderBiblio();
renderEjemplos();
actualizarEstado();
diag(clamp(+$('horizonte').value, 1, MAXH));
pintarUndo();
autoguardar();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');

// Link compartido en el hash (I1): #e=… reconstruye el escenario completo antes de ubicar.
(async function iniciar() {
  const m = location.hash.match(/#e=([A-Za-z0-9_-]+)/);
  const compartido = m ? decodificarEstado(m[1]) : null;
  if (compartido) {
    history.replaceState(null, '', location.pathname + location.search);
    aplicarEstado(compartido);
    aviso(`Escenario compartido cargado${compartido.nombre ? `: ${compartido.nombre}` : ''}.`);
    return;
  }
  // B2: el área cargada de la sesión anterior se ofrece (recargar ya no la pierde).
  const areaPrev = leerJSON('simulador.area.v1', null);
  if (areaPrev && areaPrev.cell) {
    const g = crearGrilla(areaPrev.w, areaPrev.s, areaPrev.e, areaPrev.n, areaPrev.cell);
    const c = [(g.w + g.e) / 2, (g.s + g.n) / 2];
    map.setView(c, 12);
    $('areaEstado').textContent = 'Recargando el área de la última sesión…';
    try {
      await cargarAreaB({ w: areaPrev.w, s: areaPrev.s, e: areaPrev.e, n: areaPrev.n }, false);
    } catch { /* sin red la primera vez: el usuario carga a mano */ }
  } else ubicar();
})();