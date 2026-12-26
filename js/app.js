import { INT, crearGrilla, derivadas, preparar, simular, campoIso, celdaDe, velocidad, aguaCercana, mascaraCortafuegos } from './motor.js';
import { cargarRelieve, cargarCobertura, sugerirLugares } from './terreno.js';
import { credenciales, guardarCredenciales, borrarCredenciales, probarCredenciales, diagnosticarConexion, guardarPuente, puente, clasesSatelite, cacheSat, guardarCacheSat } from './sat.js';
import { iniciarBuscador } from './buscador.js';

const $ = id => document.getElementById(id);
const D = Math.PI / 180, HORA = 3600e3, MIN = 60e3, MAXH = 12;
const BANDAS = [1, 2, 3, 6, 12];                                            // horas de las isócronas (máximo 12 h)
const COL_B = ['#7f0000', '#d32f2f', '#ef6c00', '#ffb300', '#fff176'];      // frente más cercano → más lejano
const COLOR_COB = { 0: '#cfd8dc', 1: '#2e7d32', 2: '#8bc34a', 3: '#e6d26a', 4: '#d7c48a', 5: '#9e9e9e', 6: '#bcaaa4', 7: '#26a69a', 8: '#1e88e5' };
const C_FUS = '#8e24aa', C_PAV = '#ff6d00', C_LAD = '#b71c1c', C_CF = '#00838f', C_VIENTO = '#1565c0', C_AVANCE = '#d32f2f', C_FOCO = '#b71c1c';
const TERR3D = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';
const KEY = 'simulador.v4', KEY_PRON = 'simulador.pron.v4', KEY_CF = 'simulador.cf.v4';
['simulador.v1', 'simulador.snaps.v2', 'simulador.snaps.v3'].forEach(k => localStorage.removeItem(k));

// ---- utilidades
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const horaDe = ms => { const d = new Date(ms); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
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

// ---- escenario: sin focos de demostración. T0 es el inicio (hora entera UTC); los tiempos son minutos desde T0.
const T0 = Math.floor(Date.now() / HORA) * HORA;
let focos = leerJSON(KEY, []), cfs = leerJSON(KEY_CF, []), pron = leerJSON(KEY_PRON, []);
pron = pron.filter(p => Date.now() - p.ts < 72 * HORA);
let G = null, Tr = null, PR = null, RAS = {}, R = null, Rsin = null, CAP = null, mask = null, cfStats = [], obsoleto = true, modo = 'nav', cfDraft = null, cobPct = 0, m3 = null;
const abiertos = new Set(), CAPAS = { iso: true, lad: true, sol: false, comb: true, pav: true };
const buscar = id => focos.find(x => x.id === id);

// ---- pronósticos: solo para focos activos sin dato reciente cerca; un pedido por lote
const frescoCerca = f => pron.some(p => distKm(f.lat, f.lng, p.lat, p.lng) <= 5 && Date.now() - p.ts < 3 * HORA);
function propioDe(f) { return pron.find(p => Math.abs(p.lat - f.lat) < 1e-3 && Math.abs(p.lng - f.lng) < 1e-3); }
function cercanoDe(f, maxKm) {
  let m = null, d = maxKm;
  for (const p of pron) { const x = distKm(f.lat, f.lng, p.lat, p.lng); if (x <= d) { d = x; m = p; } }
  return m ? { p: m, km: d } : null;
}
// Fuente de viento: manual > pronóstico propio > pronóstico más cercano (≤ 30 km) > consenso > global.
function fuenteDe(f) {
  if (f.viento?.fuente === 'manual') return { tipo: 'manual' };
  const own = propioDe(f);
  if (own) return { tipo: 'api', p: own };
  const c = cercanoDe(f, 30);
  return c ? { tipo: 'cercana', p: c.p, km: c.km } : null;
}
function valorEn(p, ms) {
  const idx = clamp(Math.round((ms - p.t0) / HORA), 0, p.v.length - 1), [dir, vel, raf, rh] = p.v[idx];
  return { dir, vel, raf, rh, hum: clamp(Math.round(rh / 5), 3, 40) };   // humedad del combustible ≈ HR / 5 (estimación)
}
function condDe(v, tipo, lng, ms, extra = {}) {
  const hs = (((ms / HORA) % 24) + lng / 15 + 24) % 24, Ihr = Math.max(0, Math.cos(Math.PI * (hs - 15) / 12));
  return { dirViento: v.dir, wd: (v.dir + 180) % 360, viento: v.vel, raf: v.raf, humedad: v.hum, fH: clamp((32 - v.hum) / 24, 0.05, 1.4), Ihr, fuente: tipo, km: extra.km, hhmm: extra.consulta ? horaDe(extra.consulta) : '' };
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
  const q = new URLSearchParams({
    latitude: lote.map(f => f.lat.toFixed(4)).join(','), longitude: lote.map(f => f.lng.toFixed(4)).join(','),
    hourly: 'wind_speed_10m,wind_direction_10m,wind_gusts_10m,relative_humidity_2m', wind_speed_unit: 'kmh', timezone: 'GMT', forecast_days: '2'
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

// ---- mapa
const map = L.map('mapa').setView([-42.085, -71.565], 13);
const cont = map.getContainer();
map.attributionControl.addAttribution('Relieve: AWS Terrain Tiles · Coberturas: © OpenStreetMap · Satélite: Copernicus Sentinel-2 · Clima: Open-Meteo');
const BASES = {
  topo: L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', { maxZoom: 17, subdomains: 'abc', attribution: '© OpenTopoMap' }),
  osm: L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' })
};
let baseActual = BASES.topo.addTo(map), falloTeselas = false;
Object.values(BASES).forEach(b => {
  b.on('tileerror', () => { if (!falloTeselas) { falloTeselas = true; estadoRed(); } });
  b.on('tileload', () => { if (falloTeselas) { falloTeselas = false; estadoRed(); } });
});
document.querySelectorAll('[name=base]').forEach(r => r.addEventListener('change', () => { map.removeLayer(baseActual); baseActual = BASES[r.value].addTo(map); }));
const gIso = L.layerGroup(), gPav = L.layerGroup(), gFoc = L.layerGroup(), gCf = L.layerGroup(), gBorr = L.layerGroup(), gEtq = L.layerGroup();

function raster(color) {
  const c = document.createElement('canvas'); c.width = G.nx; c.height = G.ny;
  const ctx = c.getContext('2d'), img = ctx.createImageData(G.nx, G.ny);
  for (let k = 0; k < G.N; k++) { const px = color(k); if (px) img.data.set(px, k * 4); }
  ctx.putImageData(img, 0, 0);
  return L.imageOverlay(c.toDataURL(), [[G.s, G.w], [G.n, G.e]], { interactive: false });
}
function construirRas() {
  Object.values(RAS).forEach(l => l.remove());
  RAS = {
    comb: raster(k => hexRGBA(COLOR_COB[Tr.fuel[k]], 150)),
    lad: raster(k => (!Tr.agua[k] && Tr.sl[k] > 25 ? hexRGBA(C_LAD, 130) : null)),
    sol: raster(k => (!Tr.agua[k] && -Math.cos(Tr.ub[k] * D) > 0.5 ? [240, 170, 0, 110] : null))
  };
  aplicarCapas();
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
    d.set(hexRGBA(COL_B[b], Tr.fuel[k] === 7 ? 120 : 200), k * 4);
  }
  ctx.putImageData(img, 0, 0);
  return L.imageOverlay(c.toDataURL(), [[G.s, G.w], [G.n, G.e]], { interactive: false });
}
function pavRaster() {
  const c = document.createElement('canvas'); c.width = G.nx; c.height = G.ny;
  const ctx = c.getContext('2d'), img = ctx.createImageData(G.nx, G.ny), d = img.data;
  for (let k = 0; k < G.N; k++) { const p = R.P[k]; if (p > 0.01) d.set([...hexRGB(C_PAV), Math.min(255, Math.round(p * 500))], k * 4); }
  ctx.putImageData(img, 0, 0);
  return L.imageOverlay(c.toDataURL(), [[G.s, G.w], [G.n, G.e]], { interactive: false });
}

// Contornos vectoriales desde campos por celda (exportación, bordes y 3D)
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
    try { const x = turf.intersect(polys[i], polys[j]); if (x) out = out ? turf.union(out, x) : x; } catch { /* par sin superposición válida */ }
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
// Punto del frente más alejado de los focos, donde se escribe la hora de llegada de cada banda.
function puntaFrente(f) {
  const fs = focos.filter(o => o.activo);
  const cx = fs.length ? fs.reduce((a, o) => a + o.lng, 0) / fs.length : (G.w + G.e) / 2;
  const cy = fs.length ? fs.reduce((a, o) => a + o.lat, 0) / fs.length : (G.s + G.n) / 2;
  let best = null, bd = -1;
  for (const [x, y] of f.geometry.coordinates.flat(2)) { const d = (x - cx) ** 2 + (y - cy) ** 2; if (d > bd) { bd = d; best = [y, x]; } }
  return best;
}

// ---- focos: tarjetas, mapa y controles
function pintarFocos() {
  gFoc.clearLayers();
  for (const f of focos) {
    const c = condActual(f);
    gFoc.addLayer(L.circleMarker([f.lat, f.lng], { radius: 8, color: '#fff', weight: 2, fillColor: f.activo ? C_FOCO : '#777', fillOpacity: 1 })
      .bindTooltip(esc(f.nombre), { permanent: true, direction: 'right', offset: [10, 0], className: 'etq' })
      .bindPopup(`<b>${esc(f.nombre)}</b><br>Inicio ${horaDe(T0 + f.min * MIN)}, intensidad ${esc(f.intensidad)}<br>Viento desde ${c.dirViento}° (${cardinal(c.dirViento)}), ${c.viento} km/h<br>Ráfagas ${c.raf} km/h, humedad del combustible ${c.humedad}%<br>Fuente: ${esc(etiqueta(c))}`));
  }
}
const campo = (id, k, txt, val, min, max) => `<label>${txt}<input type="number" data-ed="${k}" data-fid="${id}" value="${val}" min="${min}" max="${max}"></label>`;
function renderFocos() {
  $('focos').innerHTML = focos.map(f => {
    const c = condActual(f), v = f.viento?.fuente === 'manual' ? f.viento : null;
    const fuera = G && celdaDe(G, f.lng, f.lat) < 0;
    const agua = G ? aguaCercana(G, Tr, f.lng, f.lat) : null;
    return `<div class="foco" style="border-left-color:${f.activo ? C_FOCO : '#777'}">
      <div class="fila"><b>${esc(f.nombre)}</b><button class="x" data-del="${f.id}" aria-label="Eliminar ${esc(f.nombre)}">×</button></div>
      <div class="fila">
        <label class="linea"><input type="checkbox" data-act="${f.id}" ${f.activo ? 'checked' : ''}> Activo</label>
        <input type="time" data-hora="${f.id}" value="${horaDe(T0 + f.min * MIN)}" aria-label="Hora de inicio">
        <select data-int="${f.id}" aria-label="Intensidad">${Object.keys(INT).map(k => `<option ${k === f.intensidad ? 'selected' : ''}>${k}</option>`).join('')}</select>
      </div>
      <div class="fila"><span class="tag ${c.fuente}">${esc(etiqueta(c))}</span><span class="ayuda">${cardinal(c.dirViento)} ${c.dirViento}°, ${c.viento} km/h, ráfagas ${c.raf}</span></div>
      <p class="ayuda">${agua === null ? 'Sin agua a menos de 1 km.' : `Agua a ${Math.round(agua)} m.`}${fuera ? ' Fuera del área cargada.' : ''}</p>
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
  }).join('') || '<p class="ayuda">Sin focos. Usá “Añadir foco en mapa” y marcá dónde empieza el fuego.</p>';
  $('escenario').textContent = `Inicio del escenario ${horaDe(T0)} (hora local). Focos activos: ${focos.filter(f => f.activo).length}.`;
  pintarFocos();
  resumenPasos();
}
$('focos').addEventListener('click', e => {
  const id = e.target.dataset?.del;
  if (id) { focos = focos.filter(f => f.id !== id); cambios(); }
});
$('focos').addEventListener('toggle', e => {
  const id = e.target.dataset?.det;
  if (!id) return;
  if (e.target.open) abiertos.add(id); else abiertos.delete(id);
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
  const f = buscar(ds.act ?? ds.hora ?? ds.int);
  if (!f) return;
  if (ds.act !== undefined) {
    f.activo = t.checked;
    cambios();
    if (t.checked) actualizarPron([f]).then(ok => { if (ok) { obsoleto = true; renderFocos(); actualizarEstado(); } });
    return;
  }
  if (ds.hora !== undefined && t.value) f.min = aMinutos(t.value, T0);
  if (ds.int !== undefined) f.intensidad = t.value;
  cambios();
});
function setModo(m) {
  modo = m;
  $('btnAdd').classList.toggle('activo', m === 'foco');
  $('cfBtn').classList.toggle('activo', m === 'cf');
  $('cfEdit').hidden = m !== 'cf';
  $('ayuda').textContent = { nav: '', foco: 'Hacé clic en el mapa donde empieza el fuego.', cf: 'Hacé clic en el mapa para marcar el trazo del cortafuego.' }[m];
  cont.style.cursor = m === 'nav' ? '' : 'crosshair';
}
$('btnAdd').onclick = () => setModo(modo === 'foco' ? 'nav' : 'foco');
// Al colocar un foco: si cae fuera del área cargada, se cargan relieve, coberturas y satélite de ese punto.
map.on('click', async e => {
  const { lat, lng } = e.latlng;
  if (modo === 'cf' && cfDraft) { cfDraft.push([lng, lat]); dibujarBorrador(); return; }
  if (modo !== 'foco' || e.originalEvent?.target?.closest?.('.leaflet-interactive')) return;
  setModo('nav');
  if (!G || celdaDe(G, lng, lat) < 0) {
    aviso('Cargando relieve, coberturas y satélite de ese punto…');
    await cargarAreaB(caja(lat, lng, 3000), false);
    if (!G || celdaDe(G, lng, lat) < 0) return aviso('No se pudo cargar el área de ese punto.');
  }
  const k = celdaDe(G, lng, lat);
  if (Tr.agua[k]) return aviso('Ahí hay agua (lago, río, canal o salar detectado por satélite): un foco no puede empezar allí.');
  if (PR.base[k] === 0) return aviso('Ahí no hay terreno que se pueda quemar (urbano, roca, arena o nieve).');
  const ult = focos[focos.length - 1];
  const f = { id: nid(), nombre: `Foco ${focos.length + 1}`, lng, lat, min: ult ? ult.min : 0, intensidad: 'alta', activo: true, viento: null };
  focos.push(f); cambios();
  aviso('Foco agregado. Pido su pronóstico de viento.');
  actualizarPron([f]).then(ok => { if (ok) { obsoleto = true; renderFocos(); actualizarEstado(); } });
});
map.on('mousemove', e => { $('cur').textContent = `${Math.abs(e.latlng.lat).toFixed(4)}° S, ${Math.abs(e.latlng.lng).toFixed(4)}° O`; });

// ---- cortafuegos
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
  return `<b>${esc(cf.nombre)}</b><br>${km.toFixed(2)} km, ancho ${cf.ancho} m. Ancho de referencia ≈ ${st?.req ?? '—'} m (según ráfagas y vegetación).<br>Trazo completo: ${pc(st?.completo)}%. Parcial: ${pc(st?.parcial)}%.<br>Pendiente mayor a 30°: ${pc(st?.pendiente)}% del trazo.<br>Zona urbana o roca: ${pc(st?.urbano)}%. Sobre agua: ${pc(st?.agua)}%.<br>${ap === null ? 'Sin agua de apoyo a menos de 1 km.' : `Agua de apoyo a ${Math.round(ap)} m.`}`;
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
$('cfTerminar').onclick = () => {
  if (!cfDraft || cfDraft.length < 2) return aviso('El cortafuego necesita al menos dos puntos.');
  const nombre = prompt('Nombre del cortafuego:', `Cortafuego ${cfs.length + 1}`)?.trim();
  if (!nombre) return;
  cfs.push({ id: nid(), nombre, ancho: clamp(+$('cfAncho').value || 8, 1, 60), pts: cfDraft });
  cfDraft = null; dibujarBorrador(); setModo('nav');
  guardarJSON(KEY_CF, cfs); cambios(); pintarCf();
};
$('cfLista').addEventListener('click', e => {
  const id = e.target.dataset?.cfdel;
  if (!id) return;
  cfs = cfs.filter(c => c.id !== id);
  guardarJSON(KEY_CF, cfs); cambios(); pintarCf();
});

// ---- satélite Sentinel-2: una petición por área, con caché de 3 días. Si falla, se usa solo OSM.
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

// ---- áreas: relieve, coberturas y satélite de un rectángulo
const MAX_AREA_M = 30000;
const areaCargada = () => (G ? { w: G.w, s: G.s, e: G.e, n: G.n } : null);
async function cargarAreaB(b, ajustar = true) {
  let la = (b.n + b.s) / 2;
  let sx = (b.e - b.w) * 111.32 * Math.cos(la * D) * 1000, sy = (b.n - b.s) * 110.54 * 1000, recorte = '';
  if (Math.max(sx, sy) > MAX_AREA_M * 1.01) {
    // Una vista muy amplia (monitor grande, zoom alejado) no es un error: se carga el centro, con el máximo permitido.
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
    const fin = new Uint8Array(g.N), agua = new Uint8Array(g.N);
    let con = 0;
    for (let k = 0; k < g.N; k++) {
      const o = cov.cls[k], s = sat.cls ? sat.cls[k] : 0;
      const v = (o === 8 || o === 5 || o === 7) ? o : s === 8 ? 8 : s ? s : o;
      fin[k] = v;
      if (v) con++;
      if (v === 8) agua[k] = 1;
    }
    G = g; Tr = { z, fuel: fin, agua, ...derivadas(g, z) }; PR = preparar(G, Tr);
    cobPct = 100 * con / g.N;
    R = Rsin = CAP = null; obsoleto = true;
    construirRas();
    if (ajustar) map.fitBounds([[g.s, g.w], [g.n, g.e]], { padding: [12, 12] });
    areaKm = { x: sx / 1000, y: sy / 1000 };
    renderFocos(); correr();
    $('areaEstado').textContent = `Área ${(sx / 1000).toFixed(1)} × ${(sy / 1000).toFixed(1)} km, celda ${cell} m (${g.nx} × ${g.ny}). Con dato: ${cobPct.toFixed(0)}%. ${sat.msg}` + (cov.ok ? '' : ' OpenStreetMap no respondió.') + (recorte ? ` ${recorte}` : '');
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
    if (innerWidth < 760) alternarPanel(false);                 // en el celular, mostrar el mapa al elegir
    await cargarAreaB(caja(it.lat, it.lng, 4000));             // 8 × 8 km alrededor del lugar, sin depender del tamaño de la pantalla
  }
});
$('btnAjustar').onclick = () => { if (G) map.fitBounds([[G.s, G.w], [G.n, G.e]], { padding: [12, 12] }); };
$('btnFull').onclick = () => {
  if (document.fullscreenElement) document.exitFullscreen?.();
  else document.querySelector('main').requestFullscreen?.();
};
document.addEventListener('fullscreenchange', () => setTimeout(() => map.invalidateSize(), 150));

// ---- satélite: credenciales (solo en este navegador) y diagnóstico de conexión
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
  const sec = nuevo || (previo && previo.id === id ? previo.secreto : '');   // si el secreto ya está guardado, no hace falta pegarlo de nuevo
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
    if (G) { aviso('Recargo el área con el satélite…'); cargarAreaB(areaCargada(), false); }   // el área ya cargada, no la vista actual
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

// ---- meteorología global (respaldo), capas y simulación
const leerGlobal = () => ({ dir: +$('dir').value, vel: +$('viento').value, raf: +$('raf').value, hum: +$('hum').value });
function pintarParams() {
  const g = leerGlobal();
  $('dirTxt').textContent = `${g.dir}° (${cardinal(g.dir)})`;
  $('vTxt').textContent = `${g.vel} km/h`;
  $('rafTxt').textContent = `${g.raf} km/h`;
  $('humTxt').textContent = `${g.hum}%${g.hum < 10 ? ' (crítico < 10%)' : ''}`;
  $('infoTxt').innerHTML = `Viento global de respaldo desde ${g.dir}° ${cardinal(g.dir)}, ${g.vel} km/h<br>Humedad ${g.hum}%`;
}
document.querySelectorAll('#params input').forEach(r => r.addEventListener('input', () => { pintarParams(); obsoleto = true; renderFocos(); actualizarEstado(); }));
document.querySelectorAll('[data-capa]').forEach(c => {
  c.checked = CAPAS[c.dataset.capa];
  c.onchange = () => { CAPAS[c.dataset.capa] = c.checked; aplicarCapas(); };
});
function aplicarCapas() {
  Object.values(RAS).forEach(l => l.remove()); gIso.remove(); gPav.remove();
  for (const k of ['lad', 'sol', 'comb']) if (CAPAS[k] && RAS[k]) RAS[k].addTo(map);
  if (CAPAS.pav) gPav.addTo(map);
  if (CAPAS.iso) gIso.addTo(map);
  gCf.addTo(map); gBorr.addTo(map); gEtq.addTo(map); gFoc.addTo(map);
}
function vectoresDe(i) {
  const f = R.act[i], c = f.hc[0], k = celdaDe(G, f.lng, f.lat), mult = INT[f.intensidad];
  const c0 = PR.base[k] * c.fH * (1 + 0.25 * c.Ihr * PR.sun[k]);
  for (let b = 0; b < 360; b += 22.5) {
    const v = Math.min(3, velocidad(c0, Tr.sl[k], Tr.ub[k], b, c) * mult);
    let fin = [f.lat, f.lng];
    for (let s = 0.05; s <= v; s += 0.05) {
      const p = destino(f.lat, f.lng, b, s), kk = celdaDe(G, p[1], p[0]);
      if (kk < 0 || PR.base[kk] === 0) break;
      fin = p;
    }
    gIso.addLayer(flecha([f.lat, f.lng], fin, C_AVANCE, 1.5));
  }
  const p = destino(f.lat, f.lng, c.dirViento, 1);
  gIso.addLayer(flecha(p, destino(p[0], p[1], c.wd, Math.min(2.5, 0.6 + c.viento * 0.02)), C_VIENTO, 4));
}
function pintarLeyenda(H) {
  const sw = estilo => `<i class="sw" style="${estilo}"></i>`;
  const horas = BANDAS.filter(h => h <= H);
  const cob = [[1, 'Bosque'], [2, 'Matorral'], [3, 'Pastizal'], [7, 'Humedal: avance lento'], [8, 'Agua: el fuego no la cruza']];
  $('leyendaCuerpo').innerHTML = `<div class="grupo">Llegada del frente</div>
    ${horas.map((h, i) => `<div>${sw(`background:${COL_B[i]};opacity:.8`)}${h} h${R ? `: llega hasta las ${horaDe(T0 + h * 60 * MIN)}` : ''}</div>`).join('')}
    <div>${sw('background:#fff;border:2px dashed ' + C_FUS)}Zona de fusión de frentes</div>
    <div>${sw(`background:${C_PAV};opacity:.75`)}Probabilidad de salto de pavesas</div>
    <div>${sw(`background:${C_LAD};opacity:.5`)}Laderas críticas, más de 25°</div>
    <div class="grupo">Coberturas</div>
    ${cob.map(([id, t]) => `<div>${sw(`background:${COLOR_COB[id]};opacity:.6`)}${t}</div>`).join('')}
    <div class="grupo">Operación</div>
    <div>${sw(`background:${C_FOCO};border-radius:50%;width:11px;height:11px`)}Foco de fuego activo</div>
    <div>${sw(`background:${C_CF};height:4px;border:none`)}Cortafuego</div>
    <div>${sw(`background:${C_AVANCE};height:2px;border:none`)}Avance de cada foco (1 h)</div>
    <div>${sw(`background:${C_VIENTO};height:4px;border:none`)}Viento propio de cada foco</div>`;
}
function pintarSim(H) {
  gIso.clearLayers(); gPav.clearLayers(); gEtq.clearLayers();
  pintarLeyenda(H);
  if (!R || !CAP) return;
  gIso.addLayer(isoRaster(H));
  CAP.bands.forEach(([h, f], i) => {
    gIso.addLayer(L.geoJSON(f, { style: { color: COL_B[i], weight: 1.4, fill: false } }));
    const p = puntaFrente(f);
    if (p) gEtq.addLayer(L.marker(p, { interactive: false, keyboard: false, icon: L.divIcon({ className: 'etq-div', html: `${h} h · llega hasta las ${horaDe(T0 + h * 60 * MIN)}`, iconSize: null }) }));
  });
  if (CAP.fus) gIso.addLayer(L.geoJSON(CAP.fus, { style: { color: C_FUS, weight: 2, dashArray: '6 4', fillColor: C_FUS, fillOpacity: 0.25 } }));
  gPav.addLayer(pavRaster());
  R.act.forEach((_, i) => vectoresDe(i));
}
function diag(H) {
  const el = $('diag');
  if (!R) { el.innerHTML = `<p class="vacio">${focos.length ? 'Sin resultados: activá un foco sobre terreno que se pueda quemar.' : 'Agregá un foco para simular.'}</p>`; return; }
  const conds = R.act.map(f => f.hc[0]);
  const dd = Math.max(...conds.flatMap(a => conds.map(b => angDif(a.dirViento, b.dirViento))));
  const dv = Math.max(...conds.flatMap(a => conds.map(b => Math.abs(a.viento - b.viento))));
  const variable = conds.length > 1 && (dd > 20 || dv > 5);
  const fila = (k, v, clase = '') => `<dt>${k}</dt><dd${clase ? ` class="${clase}"` : ''}>${v}</dd>`;
  const filas = [
    fila('Área proyectada', `${fmtNum(CAP?.area ?? R.area)} ha`, 'principal'),
    fila('Focos activos', `${R.act.length} · horizonte ${H} h desde ${horaDe(T0)}`),
    fila('Fusión de frentes', R.contacto == null ? 'Sin contacto dentro del horizonte' : `Contacto estimado a las ${horaDe(T0 + R.contacto * MIN)}`),
    fila('Viento entre focos', variable ? 'Variable' : 'Uniforme'),
    fila('Velocidad máx. teórica', `${R.vmax.toFixed(1)} km/h con ráfagas, en ${esc(R.vmaxFoco)}`),
    fila('Salto de pavesas', `Hasta ${Math.round(R.pmax * 100)}% de probabilidad en una celda; también sobre agua, según el ancho que cruce`),
    fila('Coberturas con dato', `${cobPct.toFixed(0)}% del área`)
  ];
  if (Rsin && Rsin.area > 0) filas.push(fila('Con cortafuegos', `${fmtNum(R.area)} ha frente a ${fmtNum(Rsin.area)} ha sin ellos: reducción de ${Math.round(100 * (1 - R.area / Rsin.area))}%`));
  el.innerHTML = `<dl class="kv">${filas.join('')}</dl>`
    + (variable ? callout('aviso', 'Viento variable entre focos', `Hasta ${dd.toFixed(0)}° y ${dv.toFixed(0)} km/h de diferencia: cada foco avanza con su propio viento.`) : '')
    + (H >= 6 ? callout('info', 'Horizonte largo', 'Los pronósticos de 6 h o más pierden precisión: usalo para planificar, no para decidir solo.') : '');
}
function correr() {
  if (!G) return aviso('Primero cargá el área del mapa.');
  const H = clamp(+$('horizonte').value, 1, MAXH), g = leerGlobal();
  const lista = focos.map(f => ({ ...f, hc: condsHoras(f, g, H) }));
  const activos = lista.filter(f => f.activo);
  const rafRef = Math.max(g.raf, ...activos.flatMap(f => f.hc.map(c => c.raf)));
  const mk = cfs.length ? mascaraCortafuegos(G, Tr, cfs, rafRef) : null;
  mask = mk?.mask ?? null; cfStats = mk?.stats ?? [];
  R = activos.length ? simular(G, Tr, lista, H, mask) : null;
  Rsin = R && mask ? simular(G, Tr, lista, H, null) : null;
  CAP = R ? calcularCapas(H) : null;
  obsoleto = false;
  if (R) map.fitBounds([[G.s, G.w], [G.n, G.e]], { padding: [12, 12] });
  pintarSim(H); pintarCf(); renderCfLista(); diag(H); actualizarEstado(); actualizar3d();
  if (!R && focos.length) aviso('Ningún foco activo cae sobre terreno que se pueda quemar.');
}
function actualizarEstado() {
  $('btnSim').querySelector('span').textContent = !R ? 'Iniciar simulación' : obsoleto ? 'Actualizar simulación' : 'Simulación al día';
  $('btnSim').dataset.estado = !R || obsoleto ? 'pendiente' : 'listo';
  $('estadoSim').textContent = obsoleto && (R || focos.length) ? 'Hay cambios sin simular.' : '';
  resumenPasos();
}
// Resumen de cada paso (a la derecha del título): se ve el estado sin abrir el paso.
const setRes = (id, txt, tono = '') => { const e = $(id); if (e) { e.textContent = txt; e.dataset.tono = tono; } };
let areaKm = null;
function resumenPasos() {
  const n = focos.filter(f => f.activo).length;
  setRes('resUbic', areaKm ? `${areaKm.x.toLocaleString('es-AR', { maximumFractionDigits: 1 })} × ${areaKm.y.toLocaleString('es-AR', { maximumFractionDigits: 1 })} km` : 'Sin área', areaKm ? 'ok' : 'pend');
  setRes('resFocos', n ? `${n} ${n === 1 ? 'activo' : 'activos'}` : focos.length ? 'Ninguno activo' : 'Sin focos', n ? 'ok' : 'pend');
  setRes('resViento', `${clamp(+$('horizonte').value, 1, MAXH)} h`, 'ok');
  setRes('resCf', cfs.length ? `${cfs.length} ${cfs.length === 1 ? 'trazo' : 'trazos'}` : 'Sin trazos', cfs.length ? 'ok' : '');
  setRes('resSim', !R ? 'Pendiente' : obsoleto ? 'Desactualizada' : 'Al día', R && !obsoleto ? 'ok' : 'pend');
}
function cambios() { obsoleto = true; renderFocos(); guardarJSON(KEY, focos); actualizarEstado(); }
$('horizonte').onchange = () => { obsoleto = true; actualizarEstado(); };
$('btnSim').onclick = async () => {
  $('btnSim').disabled = true;
  $('estadoSim').textContent = 'Pidiendo pronóstico solo para los focos activos sin dato reciente…';
  await actualizarPron(focos);
  $('btnSim').disabled = false;
  correr();
  if (!R && !focos.length && G) aviso('Primero agregá un foco: tocá “Añadir foco” y marcá en el mapa dónde empieza el fuego.');
};
$('btnPav').onclick = () => {
  CAPAS.pav = true; document.querySelector('[data-capa="pav"]').checked = true; aplicarCapas();
  if (R) aviso(`Probabilidad máxima de salto por pavesas: ${Math.round(R.pmax * 100)}%.`);
};
$('btnLimpiar').onclick = () => {
  if (!confirm('¿Borrar todos los focos del escenario?')) return;
  focos = []; R = Rsin = CAP = null; const H = clamp(+$('horizonte').value, 1, MAXH);
  pintarSim(H); cambios(); diag(H);
};

// ---- vista 3D: botones, teclado y relieve Terrarium. Se abre y se cierra sin perder la simulación.
function addCapas3d() {
  const vacio = { type: 'FeatureCollection', features: [] };
  ['iso', 'fus', 'cf', 'focos'].forEach(id => m3.addSource(id, { type: 'geojson', data: vacio }));
  m3.addLayer({ id: 'iso-f', type: 'fill', source: 'iso', paint: { 'fill-color': ['get', 'color'], 'fill-opacity': 0.5 } });
  m3.addLayer({ id: 'iso-l', type: 'line', source: 'iso', paint: { 'line-color': ['get', 'color'], 'line-width': 1.5 } });
  m3.addLayer({ id: 'fus-f', type: 'fill', source: 'fus', paint: { 'fill-color': C_FUS, 'fill-opacity': 0.4 } });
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

// ---- exportación GeoJSON y KML
function coleccion(H) {
  const rasgos = focos.map(f => {
    const c = condActual(f);
    return { type: 'Feature', properties: { tipo: 'foco', nombre: f.nombre, inicio: horaDe(T0 + f.min * MIN), intensidad: f.intensidad, activo: f.activo, viento_fuente: c.fuente, viento_dir: c.dirViento, viento_vel: c.viento, viento_raf: c.raf, humedad: c.humedad }, geometry: { type: 'Point', coordinates: [f.lng, f.lat] } };
  });
  cfs.forEach((cf, i) => rasgos.push({ type: 'Feature', properties: { tipo: 'cortafuego', nombre: cf.nombre, ancho: cf.ancho, completo_pct: cfStats[i] ? Math.round((100 * cfStats[i].completo) / Math.max(1, cfStats[i].cells)) : null }, geometry: { type: 'LineString', coordinates: cf.pts } }));
  if (CAP) {
    for (const [h, f] of CAP.bands) rasgos.push({ ...f, properties: { tipo: 'isocrona', nombre: `Llegada hasta ${horaDe(T0 + h * 60 * MIN)} (${h} h)`, horas: h } });
    if (CAP.fus) rasgos.push({ ...CAP.fus, properties: { tipo: 'fusion', nombre: 'Zona de fusión de frentes' } });
    if (CAP.pav) rasgos.push({ ...CAP.pav, properties: { tipo: 'pavesas', nombre: 'Zona de salto probable (p > 15%)' } });
  }
  return { type: 'FeatureCollection', features: rasgos };
}
function kml(fc) {
  const aCoords = cs => cs.map(([x, y]) => `${x},${y}`).join(' ');
  const pm = fc.features.map(f => {
    const g = f.geometry, p = f.properties;
    let geo;
    if (g.type === 'Point') geo = `<Point><coordinates>${g.coordinates[0]},${g.coordinates[1]}</coordinates></Point>`;
    else if (g.type === 'LineString') geo = `<LineString><coordinates>${aCoords(g.coordinates)}</coordinates></LineString>`;
    else {
      const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
      geo = `<MultiGeometry>${polys.map(poly => `<Polygon>${poly.map((ring, i) => `<${i ? 'inner' : 'outer'}BoundaryIs><LinearRing><coordinates>${aCoords(ring)}</coordinates></LinearRing></${i ? 'inner' : 'outer'}BoundaryIs>`).join('')}</Polygon>`).join('')}</MultiGeometry>`;
    }
    return `<Placemark><name>${esc(p.nombre)}</name><description>${esc(p.tipo)}</description>${geo}</Placemark>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document>\n${pm.join('\n')}\n</Document></kml>`;
}
$('btnGeo').onclick = () => descargar('escenario.geojson', JSON.stringify(coleccion(clamp(+$('horizonte').value, 1, MAXH)), null, 2), 'application/geo+json');
$('btnKml').onclick = () => descargar('escenario.kml', kml(coleccion(clamp(+$('horizonte').value, 1, MAXH))), 'application/vnd.google-earth.kml+xml');

// ---- red y panel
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
// En el celular, tocar fuera del panel (sobre el fondo oscuro) lo cierra.
document.querySelector('main').addEventListener('click', e => { if (e.target === e.currentTarget && innerWidth < 760 && !$('panel').classList.contains('oculto')) alternarPanel(false); });

// ---- tema claro u oscuro (el inicial lo fija un script del <head>)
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

// ---- leyenda plegable y pasos del panel (recuerdan si estaban abiertos)
function alternarLeyenda(abrir) { $('leyenda').classList.toggle('cerrada', !abrir); $('btnLeyenda').setAttribute('aria-expanded', String(abrir)); }
$('btnLeyenda').onclick = () => alternarLeyenda($('leyenda').classList.contains('cerrada'));
if (innerWidth < 760) alternarLeyenda(false);
const uiPasos = leerJSON('simulador.ui.v1', {});
document.querySelectorAll('details.paso').forEach(d => {
  if (d.id in uiPasos) d.open = uiPasos[d.id];
  d.addEventListener('toggle', () => { uiPasos[d.id] = d.open; guardarJSON('simulador.ui.v1', uiPasos); });
});
if (innerWidth < 760) $('panel').classList.add('oculto');
addEventListener('online', estadoRed);
addEventListener('offline', estadoRed);

// ---- arranque: ubicación automática, sin focos de demostración y sin pedidos de pronóstico hasta activar un foco
renderFocos();
pintarParams();
aplicarCapas();
setModo('nav');
pintarLeyenda(MAXH);
estadoRed();
$('shId').value = credenciales()?.id ?? '';
$('shProxy').value = puente();
if (credenciales()) $('shSec').placeholder = 'Guardado en este navegador';
pintarResSat();
actualizarEstado();
diag(clamp(+$('horizonte').value, 1, MAXH));
ubicar();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
