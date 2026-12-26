// Datos del territorio sin API key: relieve global, coberturas reales y búsqueda de lugares.
// Relieve: AWS Terrain Tiles (formato Terrarium). Coberturas: OpenStreetMap vía Overpass. Lugares: Open-Meteo.
// Desde v2: también pide calles pavimentadas y de ripio (vías) de la vista, que actúan como barreras.
// Para no saturar los espejos de Overpass: un solo pedido por área, timeout corto, y al fallar un
// espejo se prueba el otro; nunca se repite el pedido mientras el área no cambie (lo cachea el SW).
const D = Math.PI / 180;
const TERR = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/';
const OVP = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
const mercX = (lng, z) => ((lng + 180) / 360) * 2 ** z * 256;
const mercY = (lat, z) => ((1 - Math.log(Math.tan(lat * D) + 1 / Math.cos(lat * D)) / Math.PI) / 2) * 2 ** z * 256;

// Relieve: mosaico de teselas Terrarium, muestreado en el centro de cada celda. Altura = R*256 + G + B/256 - 32768.
export async function cargarRelieve(G, zm) {
  const x0 = Math.floor(mercX(G.w, zm) / 256), x1 = Math.floor(mercX(G.e, zm) / 256);
  const y0 = Math.floor(mercY(G.n, zm) / 256), y1 = Math.floor(mercY(G.s, zm) / 256);
  const W = (x1 - x0 + 1) * 256, mos = new Float32Array(W * (y1 - y0 + 1) * 256), jobs = [];
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) jobs.push((async () => {
    const r = await fetch(`${TERR}${zm}/${tx}/${ty}.png`);
    if (!r.ok) throw new Error('relieve ' + r.status);
    const bmp = await createImageBitmap(await r.blob());
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const ctx = c.getContext('2d'); ctx.drawImage(bmp, 0, 0);
    const d = ctx.getImageData(0, 0, 256, 256).data;
    for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
      const p = (y * 256 + x) * 4;
      mos[((ty - y0) * 256 + y) * W + (tx - x0) * 256 + x] = d[p] * 256 + d[p + 1] + d[p + 2] / 256 - 32768;
    }
  })());
  await Promise.all(jobs);
  const z = new Float32Array(G.N);
  for (let j = 0; j < G.ny; j++) for (let i = 0; i < G.nx; i++) {
    const px = Math.floor(mercX(G.lng(i), zm)) - x0 * 256, py = Math.floor(mercY(G.lat(j), zm)) - y0 * 256;
    z[j * G.nx + i] = mos[py * W + px];
  }
  return z;
}

// Coberturas: id 0 sin dato, 1 bosque, 2 matorral, 3 pastizal, 4 cultivo, 5 urbano, 6 roca o arena, 7 humedal, 8 agua.
function idDe(t) {
  if (t.waterway || t.natural === 'water' || ['reservoir', 'basin'].includes(t.landuse)) return 8;
  if (t.natural === 'wetland') return 7;
  if (['residential', 'industrial', 'commercial', 'retail'].includes(t.landuse)) return 5;
  if (['bare_rock', 'sand', 'scree'].includes(t.natural) || t.landuse === 'quarry') return 6;
  if (t.natural === 'grassland' || ['meadow', 'grass'].includes(t.landuse)) return 3;
  if (['farmland', 'orchard', 'vineyard'].includes(t.landuse)) return 4;
  if (['scrub', 'heath'].includes(t.natural)) return 2;
  if (t.natural === 'wood' || t.landuse === 'forest') return 1;
  return 0;
}

// Coberturas y vías: polígonos, cursos de agua y calles de OSM, dibujados en un canvas de la grilla
// (cada clase con su rojo = id*30). Las vías van en un canvas aparte (verde = ancho de calle) para
// no pisar las clases. Un solo query por área con timeout corto para no colgar un espejo de Overpass.
export async function cargarCobertura(G) {
  const bb = `${G.s},${G.w},${G.n},${G.e}`;
  const q = `[out:json][timeout:25];(way["natural"~"water|wetland|wood|scrub|heath|grassland|bare_rock|sand|scree"](${bb});way["landuse"~"forest|meadow|grass|farmland|orchard|vineyard|residential|industrial|commercial|retail|quarry|reservoir|basin"](${bb});way["waterway"~"^(river|canal)$"](${bb});way["highway"~"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|service|track)$"](${bb}););out geom;`;
  let data = null;
  for (const u of OVP) {
    try { const r = await fetch(`${u}?data=${encodeURIComponent(q)}`); if (r.ok) { data = await r.json(); break; } } catch { /* prueba el siguiente servidor */ }
  }
  const cls = new Uint8Array(G.N), vias = [];
  if (!data) return { cls, vias, ok: false };
  const c = document.createElement('canvas'); c.width = G.nx; c.height = G.ny;
  const ctx = c.getContext('2d');
  // Camino (highway): barrera lineal, nunca pisa el canvas de clases (dibujarlo borraría la cobertura de debajo).
  const anchoVia = { motorway: 22, trunk: 18, primary: 14, secondary: 11, tertiary: 9, unclassified: 7, residential: 7, service: 5, track: 4 };
  const els = (data.elements ?? []).map(e => ({ e, t: e.tags ?? {}, id: idDe(e.tags ?? {}) }))
    .filter(x => (x.id || x.t.highway) && x.e.geometry?.length > 1).sort((a, b) => a.id - b.id);
  for (const { e, t, id } of els) {
    if (t.highway) {
      vias.push({ ripio: t.highway === 'track', ancho: anchoVia[t.highway] ?? 6, pts: e.geometry.map(p => [p.lon, p.lat]) });
      continue;                     // la vía no pinta cobertura: solo corta el avance en motor.js
    }
    if (!id) continue;
    const g = e.geometry;
    ctx.beginPath();
    g.forEach((p, i) => { const x = (p.lon - G.w) / G.dLng, y = (G.n - p.lat) / G.dLat; if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
    ctx.strokeStyle = ctx.fillStyle = `rgb(${id * 30},0,0)`;
    if (t.waterway) {
      ctx.lineWidth = Math.max(1, (parseFloat(t.width) || (t.waterway === 'canal' ? 20 : 12)) / G.cellM);
      ctx.lineCap = 'round'; ctx.stroke();
    } else if (g[0].lat === g[g.length - 1].lat && g[0].lon === g[g.length - 1].lon) {
      ctx.closePath(); ctx.fill();
    }
  }
  const img = ctx.getImageData(0, 0, G.nx, G.ny).data;
  for (let k = 0; k < G.N; k++) if (img[k * 4 + 3] >= 128) cls[k] = Math.min(8, Math.round(img[k * 4 + 0] / 30));
  return { cls, vias, ok: true };
}

// Búsqueda de lugares (nombre → coordenadas) con el geocodificador público de Open-Meteo (sin clave).
// Con 3 letras o más hace búsqueda aproximada; devuelve hasta `n` coincidencias para mostrar como sugerencias.
const GEO = 'https://geocoding-api.open-meteo.com/v1/search?';
export async function sugerirLugares(q, signal, n = 8) {
  const r = await fetch(GEO + new URLSearchParams({ name: q, count: n, language: 'es', format: 'json' }), { signal });
  if (!r.ok) throw new Error('geocodificación ' + r.status);
  const j = await r.json();
  return (j.results ?? []).map(l => {
    const detalle = [l.admin2, l.admin1, l.country].filter((x, i, a) => x && x !== l.name && a.indexOf(x) === i);
    return { titulo: l.name, detalle: detalle.join(', '), lat: l.latitude, lng: l.longitude, poblacion: l.population ?? null };
  });
}
export async function buscarLugar(q) { return (await sugerirLugares(q, undefined, 1))[0] ?? null; }

// Agua operativa (I5): hidrantes, tanques, vertientes, reservas y cursos de agua de OSM dentro del
// área cargada, para planificar líneas de manguera y abastecimiento. Query chico (nodos con tags),
// espejos con rebote como el de coberturas; el SW lo cachea igual que el resto.
export async function pedirAguas(G) {
  const bb = `${G.s},${G.w},${G.n},${G.e}`;
  const q = `[out:json][timeout:15];(node["emergency"="fire_hydrant"](${bb});node["man_made"="water_tank"](${bb});node["natural"="spring"](${bb});node["watering_place"](${bb});node["emergency"="water_reservoir"](${bb});node["amenity"="drinking_water"](${bb});way["waterway"~"^(stream|river|canal)$"](${bb}););out center tags 200;`;
  const nombreDe = t => t.ref ? `Hidrante ${t.ref}` : 'Hidrante contra incendio';
  for (const u of OVP) {
    try {
      const r = await fetch(`${u}?data=${encodeURIComponent(q)}`);
      if (!r.ok) continue;
      const j = await r.json(), out = [];
      for (const e of j.elements ?? []) {
        const t = e.tags ?? {};
        const pos = e.type === 'node' ? { lat: e.lat, lng: e.lon } : { lat: e.center?.lat, lng: e.center?.lon };
        if (pos.lat == null) continue;
        if (t.emergency === 'fire_hydrant' || t.fire_hydrant) out.push({ tipo: 'hidrante', nombre: nombreDe(t), detalle: 'Válido solo donde la red de agua lo respalda.', lat: pos.lat, lng: pos.lng });
        else if (t.man_made === 'water_tank') out.push({ tipo: 'bomba', nombre: 'Tanque de agua', detalle: 'Volumen sin dato en OSM: confirmar en campo.', lat: pos.lat, lng: pos.lng });
        else if (t.natural === 'spring') out.push({ tipo: 'agua', nombre: 'Vertiente / naciente', detalle: '', lat: pos.lat, lng: pos.lng });
        else if (t.watering_place) out.push({ tipo: 'agua', nombre: 'Punto de abrevado / carga', detalle: '', lat: pos.lat, lng: pos.lng });
        else if (t.emergency === 'water_reservoir') out.push({ tipo: 'bomba', nombre: 'Reserva de incendio', detalle: '', lat: pos.lat, lng: pos.lng });
        else if (t.amenity === 'drinking_water') out.push({ tipo: 'agua', nombre: 'Agua potable', detalle: 'No apta para carga de autobombas.', lat: pos.lat, lng: pos.lng });
        else if (t.waterway) out.push({ tipo: 'agua', nombre: t.name ? `Curso de agua: ${t.name}` : 'Curso de agua', detalle: 'Línea de agua: para bomba de ladera.', lat: pos.lat, lng: pos.lng });
      }
      return out.slice(0, 200);
    } catch { /* prueba el siguiente espejo */ }
  }
  return [];
}