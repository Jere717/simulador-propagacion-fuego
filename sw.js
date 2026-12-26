// Service Worker. Al cambiar archivos de la app, subí la versión del shell (v6 a v7) para forzar la actualización.
// El caché de uso (RUN) conserva las teselas y coberturas ya visitadas: no se borra al actualizar la app.
// Caché de uso: relieve (teselas Terrarium), coberturas (Overpass) y mapa base. Así una zona visitada
// con conexión vuelve a cargarse sin red.
const SHELL = 'simul-shell-v6', RUN = 'simul-run-v5', MAX_RUN = 2500;
const PRECACHE = [
  './', './index.html', './css/estilos.css', './js/app.js', './js/motor.js', './js/terreno.js', './js/sat.js', './js/buscador.js',
  './manifest.json', './icons/icon-192.png', './icons/icon-512.png',
  'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css',
  'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js',
  'https://cdn.jsdelivr.net/npm/d3@7.9.0/dist/d3.min.js',
  'https://cdn.jsdelivr.net/npm/@turf/turf@6.5.0/turf.min.js',
  'https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.js',
  'https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.css'
];
const KEEP = [SHELL, RUN];

self.addEventListener('install', e => e.waitUntil(
  caches.open(SHELL)
    .then(c => Promise.allSettled(PRECACHE.map(u => c.add(u))))
    .then(() => self.skipWaiting())
));

self.addEventListener('activate', e => e.waitUntil(
  caches.keys()
    .then(ks => Promise.all(ks.filter(k => !KEEP.includes(k)).map(k => caches.delete(k))))
    .then(() => self.clients.claim())
));

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const u = new URL(req.url);
  if (u.hostname === 's3.amazonaws.com' && u.pathname.startsWith('/elevation-tiles-prod/')) {
    e.respondWith(porCache(req, RUN, MAX_RUN));
  } else if (/overpass|kumi\.systems$/.test(u.hostname)) {
    e.respondWith(redPrimero(req, RUN, 80));
  } else if (/(^|\.)(opentopomap|openstreetmap)\.org$/.test(u.hostname)) {
    e.respondWith(porCache(req, RUN, MAX_RUN));
  } else if (u.origin === self.location.origin || /(^|\.)(unpkg\.com|jsdelivr\.net)$/.test(u.hostname)) {
    e.respondWith(porCache(req, SHELL));
  }
});

// Caché primero: si no está, va a la red y guarda la copia. Sin red, devuelve el index en navegación.
async function porCache(req, nombre, max) {
  const c = await caches.open(nombre);
  const hit = await c.match(req);
  if (hit) return hit;
  try {
    const res = await fetch(req);
    if (res.ok || res.type === 'opaque') {
      await c.put(req, res.clone());
      if (max) {
        const keys = await c.keys();
        if (keys.length > max) await c.delete(keys[0]);
      }
    }
    return res;
  } catch {
    if (req.mode === 'navigate') return (await caches.match('./index.html')) ?? Response.error();
    return Response.error();
  }
}

// Red primero (datos que cambian, como coberturas de OSM): si falla, usa la última copia guardada.
async function redPrimero(req, nombre, max) {
  const c = await caches.open(nombre);
  try {
    const res = await fetch(req);
    if (res.ok) {
      await c.put(req, res.clone());
      const keys = await c.keys();
      if (keys.length > max) await c.delete(keys[0]);
    }
    return res;
  } catch {
    return (await c.match(req)) ?? Response.error();
  }
}
