// Escenarios: autoguardado del estado completo, biblioteca nombrada, link para compartir
// y casos de ejemplo. Todo vive en localStorage como JSON plano y versionado.
// El estado es un objeto puro (sin referencias al mapa) que la app construye con estadoActual()
// y aplica con aplicarEstado(); acá solo hay serialización y listado.
const KEY_EST = 'simulador.est.v5', KEY_BIBLIO = 'simulador.biblio.v1';

const leer = (k, def) => { try { return JSON.parse(localStorage.getItem(k)) ?? def; } catch { return def; } };
const guardar = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
const nid = () => Math.random().toString(36).slice(2, 9);

// --- Estado completo (lo que la app arma y aplica) ---
export function leerAutosave() { return leer(KEY_EST, null); }
export function guardarAutosave(est) { return guardar(KEY_EST, est); }

// --- Link para compartir: el estado en el hash (#e=…), sin servidor ---
const b64url = s => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64url = s => { const b = s.replace(/-/g, '+').replace(/_/g, '/'); return new TextDecoder().decode(Uint8Array.from(atob(b + '='.repeat((4 - b.length % 4) % 4)), c => c.charCodeAt(0))); };
export function codificarEstado(est) {
  const slim = {
    v: 1, t0: new Date(est.t0).toISOString(), nombre: est.nombre, area: est.area,
    focos: est.focos.map(f => ({ lat: +f.lat.toFixed(5), lng: +f.lng.toFixed(5), tipoFoco: f.tipoFoco, intensidad: f.intensidad, min: f.min, activo: f.activo, viento: f.viento ? { fuente: 'manual', dir: f.viento.dir, vel: f.viento.vel, raf: f.viento.raf, hum: f.viento.hum } : null })),
    cfs: est.cfs.map(c => ({ nombre: c.nombre, ancho: c.ancho, pts: c.pts.map(p => [+p[0].toFixed(5), +p[1].toFixed(5)]) })),
    global: { dir: +est.global.dir, vel: +est.global.vel, raf: +est.global.raf, hum: +est.global.hum }, horizonte: est.horizonte
  };
  return b64url(JSON.stringify(slim));
}
export function decodificarEstado(s) {
  try {
    const j = JSON.parse(unb64url(s));
    if (!j || !Array.isArray(j.focos)) return null;
    return { t0: Date.parse(j.t0), nombre: j.nombre || 'Escenario compartido', area: j.area ?? null, focos: j.focos.map(f => ({ ...f, viento: f.viento ?? null })), cfs: (j.cfs ?? []).map(c => ({ ...c, id: nid() })), global: j.global, horizonte: j.horizonte ?? 3 };
  } catch { return null; }
}
export function linkEstado(est) { return `${location.origin}${location.pathname}#e=${codificarEstado(est)}`; }

// --- Biblioteca: escenarios nombrados, guardados a mano ---
export function leerBiblio() { return leer(KEY_BIBLIO, []); }
export function guardarEnBiblio(est, nombre) {
  const lista = leerBiblio(), nombreFin = (nombre || est.nombre || 'Escenario').slice(0, 60);
  const copia = { ...est, nombre: nombreFin };
  const previo = lista.find(x => x.nombre === nombreFin);
  if (previo) { copia.id = previo.id; Object.assign(previo, copia); } else { copia.id = nid(); lista.push({ id: copia.id, nombre: nombreFin, guardado: Date.now(), estado: copia }); }
  return guardar(KEY_BIBLIO, lista) ? { ok: true, id: copia.id, nombre: nombreFin } : { ok: false };
}
export function borrarDeBiblio(id) { return guardar(KEY_BIBLIO, leerBiblio().filter(x => x.id !== id)); }

// --- Casos de ejemplo: viento manual para que anden igual sin red ni pronóstico ---
const cajaDe = (lat, lng, m) => { const dl = m / 110540, dn = m / (111320 * Math.cos(lat * Math.PI / 180)); return { w: +(lng - dn).toFixed(4), s: +(lat - dl).toFixed(4), e: +(lng + dn).toFixed(4), n: +(lat + dl).toFixed(4) }; };
export const EJEMPLOS = [
  {
    id: 'ej-pastizal', nombre: 'Pastizal con viento fuerte (La Pampa)',
    descripcion: 'Foco en pastizal seco, viento NO 55 km/h y ráfagas de 80: el frente corre y salta pavesas lejos.',
    area: cajaDe(-36.52, -64.18, 8000),
    focos: [{ lat: -36.52, lng: -64.18, tipoFoco: 'forestal', intensidad: 'alta', min: 0, activo: true, viento: { fuente: 'manual', dir: 320, vel: 55, raf: 80, hum: 8 } }],
    cfs: [], global: { dir: 320, vel: 55, raf: 80, hum: 8 }, horizonte: 3
  },
  {
    id: 'ej-wui', nombre: 'Barrio junto al matorral (El Bolsón)',
    descripcion: 'Foco de interfaz al costado del pueblo con viento SO: probá un cortafuego sobre la ruta antes de simular.',
    area: cajaDe(-42.083, -71.542, 6000),
    focos: [{ lat: -42.093, lng: -71.548, tipoFoco: 'interfaz', intensidad: 'media', min: 0, activo: true, viento: { fuente: 'manual', dir: 225, vel: 32, raf: 48, hum: 14 } }],
    cfs: [], global: { dir: 225, vel: 32, raf: 48, hum: 14 }, horizonte: 6
  },
  {
    id: 'ej-ladera', nombre: 'Ladera con viento del oeste (Bariloche)',
    descripcion: 'Foco forestal en ladera oeste con viento del O 45 km/h: el fuego sube la pendiente más de lo que el viento solo explicaría.',
    area: cajaDe(-41.155, -71.315, 9000),
    focos: [{ lat: -41.168, lng: -71.34, tipoFoco: 'forestal', intensidad: 'alta', min: 0, activo: true, viento: { fuente: 'manual', dir: 270, vel: 45, raf: 70, hum: 10 } }],
    cfs: [], global: { dir: 270, vel: 45, raf: 70, hum: 10 }, horizonte: 6
  }
];