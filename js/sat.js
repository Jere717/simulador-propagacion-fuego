// Satélite Sentinel-2 L2A (Copernicus Data Space, Sentinel Hub API).
// Clasifica cada celda del área con la capa SCL (agua, nieve, suelo desnudo, vegetación) y el NDVI.
// Las credenciales (cliente OAuth) las pega el usuario en la app y quedan solo en su navegador.
const URL_TOKEN = 'https://identity.dataspace.copernicus.eu/auth/realms/CDSE/protocol/openid-connect/token';
const URL_PROCESO = 'https://sh.dataspace.copernicus.eu/api/v1/process';
const URL_OIDC = 'https://identity.dataspace.copernicus.eu/auth/realms/CDSE/.well-known/openid-configuration';
const CRED = 'simulador.sh.v1', KEY_CLS = 'simulador.sat.v2', KEY_PUENTE = 'simulador.sat.puente.v1';
let tok = null;

// Error con tipo, para que la interfaz explique qué pasó y qué hacer:
// sin-credenciales | red | tiempo | auth | cuota | pedido | servidor
export class ErrorSat extends Error {
  constructor(tipo, mensaje) { super(mensaje); this.tipo = tipo; }
}

export const credenciales = () => { try { return JSON.parse(localStorage.getItem(CRED)); } catch { return null; } };
export function guardarCredenciales(id, secreto) { localStorage.setItem(CRED, JSON.stringify({ id: id.trim(), secreto: secreto.trim() })); tok = null; }
export function borrarCredenciales() { localStorage.removeItem(CRED); tok = null; }

// Puente propio (opcional): un reenviador que agrega los encabezados CORS. Ver puente/worker.js.
export const puente = () => (localStorage.getItem(KEY_PUENTE) ?? '').replace(/\/+$/, '');
export function guardarPuente(texto) {
  const t = (texto ?? '').trim();
  if (!t) { localStorage.removeItem(KEY_PUENTE); return { ok: true, valor: '' }; }
  let u;
  try { u = new URL(t); } catch { return { ok: false, msg: 'La dirección del puente no es válida. Debe empezar con https://' }; }
  const local = ['localhost', '127.0.0.1'].includes(u.hostname);
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && local)) return { ok: false, msg: 'El puente debe usar https:// (http:// solo vale para localhost).' };
  const valor = (u.origin + u.pathname).replace(/\/+$/, '');
  localStorage.setItem(KEY_PUENTE, valor);
  return { ok: true, valor };
}
const urlToken = () => (puente() ? `${puente()}/token` : URL_TOKEN);
const urlProceso = () => (puente() ? `${puente()}/process` : URL_PROCESO);

// fetch con tiempo máximo. Un fallo del navegador (red, CORS, bloqueador) llega como "red": el navegador no
// distingue la causa, por eso existe diagnosticarConexion().
async function pedir(url, opciones, ms = 20000) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms);
  try { return await fetch(url, { ...opciones, signal: ctl.signal }); }
  catch (e) {
    if (e?.name === 'AbortError') throw new ErrorSat('tiempo', `sin respuesta en ${Math.round(ms / 1000)} s`);
    throw new ErrorSat('red', 'el navegador no pudo completar el pedido (red, bloqueador o CORS)');
  } finally { clearTimeout(t); }
}
async function detalleDe(r) {
  try {
    const txt = (await r.text()).slice(0, 400);
    try { const j = JSON.parse(txt); return j.error?.message ?? j.error_description ?? (typeof j.error === 'string' ? j.error : '') ?? ''; } catch { return ''; }
  } catch { return ''; }
}
async function errorHttp(etapa, r) {
  const det = await detalleDe(r), s = r.status;
  if (etapa === 'token' && (s === 400 || s === 401)) {
    return new ErrorSat('auth', `Copernicus rechazó el cliente OAuth (HTTP ${s}${det ? `: ${det}` : ''}). Verificá Client ID y Client Secret en User Settings → OAuth clients.`);
  }
  if (s === 401 || s === 403) return new ErrorSat('auth', 'Copernicus no autorizó el pedido. Revisá que el cliente OAuth siga vigente y tenga acceso a Sentinel Hub.');
  if (s === 429) return new ErrorSat('cuota', 'Copernicus limitó los pedidos (cuota o demasiados pedidos seguidos). Esperá unos minutos.');
  if (s >= 500) return new ErrorSat('servidor', `El servicio de Copernicus falló (HTTP ${s}). Probá de nuevo más tarde.`);
  return new ErrorSat('pedido', `Copernicus no aceptó el pedido (HTTP ${s})${det ? `: ${det}` : ''}.`);
}

async function token() {
  if (tok && Date.now() < tok.exp) return tok.t;
  const c = credenciales();
  if (!c) throw new ErrorSat('sin-credenciales', 'Faltan el ID y el secreto del cliente.');
  const r = await pedir(urlToken(), {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: c.id, client_secret: c.secreto })
  }, 15000);
  if (!r.ok) throw await errorHttp('token', r);
  const j = await r.json().catch(() => null);
  if (!j?.access_token) throw new ErrorSat('servidor', 'La respuesta de autenticación no trajo el token.');
  tok = { t: j.access_token, exp: Date.now() + Math.max(30, (j.expires_in ?? 300) - 60) * 1000 };
  return tok.t;
}

// Devuelve { ok, tipo, msg }. Nunca lanza.
export async function probarCredenciales() {
  try { await token(); return { ok: true, tipo: 'ok', msg: 'Conexión correcta con Copernicus.' }; }
  catch (e) {
    if (e instanceof ErrorSat) return { ok: false, tipo: e.tipo, msg: e.message };
    return { ok: false, tipo: 'red', msg: String(e?.message ?? e) };
  }
}

// Separa las causas de "Failed to fetch" con cuatro pruebas que no usan tus credenciales:
// 1) ¿hay red? 2) ¿se llega al servidor? (modo no-cors: solo prueba alcance) 3) ¿el servidor permite pedidos de token
// desde una página web (CORS)? 4) ¿lo permite la API de imágenes? Cualquier respuesta HTTP, incluso un 401, prueba que
// el servidor es alcanzable y que CORS lo permite; un error de red en 3 o 4 con 2 correcto indica bloqueo CORS.
export async function diagnosticarConexion() {
  const pasos = [], add = (ok, titulo, detalle = '') => { pasos.push({ ok, titulo, detalle }); return ok; };
  const viaPuente = !!puente();
  let conclusion = null;
  const cerrar = (nivel, titulo, texto) => { conclusion ??= { nivel, titulo, texto }; };

  if (location.protocol === 'file:') {
    add(false, 'Dónde está abierta la app', 'Está abierta como archivo (file://). Abrila desde un sitio web (https://) o desde http://localhost.');
    cerrar('error', 'Abrí la app desde un sitio web', 'Desde un archivo local el navegador no deja pedir datos a Copernicus. Publicala en un sitio https:// (por ejemplo GitHub Pages) o servila en http://localhost.');
  }
  if (!add(navigator.onLine, 'Conexión del dispositivo', navigator.onLine ? 'El navegador informa que hay red.' : 'El navegador informa que no hay red.')) {
    cerrar('error', 'El dispositivo no tiene red', 'Conectate a internet y volvé a probar.');
  }

  if (viaPuente) {
    try {
      const r = await pedir(`${puente()}/`, { method: 'GET' }, 10000);
      add(r.ok, 'Puente propio', r.ok ? 'El puente responde.' : `El puente respondió HTTP ${r.status}.`);
      if (!r.ok) cerrar('error', 'El puente no está funcionando', `Respondió HTTP ${r.status}. Revisá que el Worker esté publicado y que la dirección termine donde corresponde.`);
    } catch (e) {
      add(false, 'Puente propio', 'No se pudo comunicar con el puente (dirección incorrecta o sitio no autorizado en el Worker).');
      cerrar('error', 'No se llega al puente', 'Revisá la dirección del puente y que tu sitio esté en la lista ORIGENES del Worker.');
    }
  } else {
    try { await pedir(URL_OIDC, { method: 'GET', mode: 'no-cors' }, 10000); add(true, 'Alcance de Copernicus', 'El servidor de identidad es alcanzable.'); }
    catch {
      add(false, 'Alcance de Copernicus', 'El navegador no pudo comunicarse con identity.dataspace.copernicus.eu.');
      cerrar('error', 'No se llega a Copernicus', 'Suele ser la red (firewall, VPN o DNS) o un bloqueador de contenido o de rastreo. Probá desde otra red o desactivá el bloqueador para este sitio.');
    }
  }

  if (!conclusion) {
    try {
      const r = await pedir(urlToken(), {
        method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ grant_type: 'client_credentials', client_id: 'diagnostico-simulador', client_secret: 'x' })
      }, 12000);
      add(true, 'Pedido de token de prueba', `Con datos de prueba el servidor contestó HTTP ${r.status} y el navegador pudo leerlo. Falta confirmarlo con tus credenciales: a veces se pueden leer los errores pero no las respuestas correctas.`);
    } catch {
      add(false, 'Pedido de token de prueba', 'El servidor es alcanzable, pero el navegador bloqueó la respuesta (CORS).');
      cerrar('aviso', 'Copernicus no permite este pedido desde una página web (CORS)',
        viaPuente ? 'Aun usando el puente, el navegador bloqueó la respuesta: revisá que el Worker agregue los encabezados CORS y que tu sitio esté en ORIGENES.'
          : 'No es un problema de tus credenciales: el servidor de identidad no autoriza pedidos de token hechos desde un navegador. Salidas: usar un puente propio (archivo puente/worker.js, se pega su dirección en Opciones avanzadas) o seguir sin satélite, que el simulador funciona igual con OpenStreetMap.');
    }
  }
  if (!conclusion) {
    try {
      const r = await pedir(urlProceso(), {
        method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json', Authorization: 'Bearer diagnostico' }, body: '{}'
      }, 12000);
      add(true, 'Pedido de imágenes de prueba', `Con datos de prueba el servidor contestó HTTP ${r.status} y el navegador pudo leerlo.`);
    } catch {
      add(false, 'Pedido de imágenes de prueba', 'El navegador bloqueó la respuesta de la API de imágenes (CORS).');
      cerrar('aviso', 'La API de imágenes no permite pedidos desde una página web (CORS)', 'Hace falta un puente propio (archivo puente/worker.js) o seguir sin satélite.');
    }
  }
  if (!conclusion && credenciales()) {
    const p = await probarCredenciales();
    if (p.ok) add(true, 'Tus credenciales', 'Copernicus las aceptó y el navegador pudo leer la respuesta.');
    else if (p.tipo === 'red' || p.tipo === 'tiempo') {
      // El pedido de prueba se pudo leer, pero el real no: el servidor contesta, y el navegador descarta la respuesta.
      add(false, 'Tus credenciales', 'El pedido con tus credenciales no se pudo completar, aunque el de prueba sí.');
      cerrar('aviso', viaPuente ? 'El puente no pudo completar el pedido con tus credenciales' : 'Copernicus contesta, pero el navegador bloquea la respuesta (CORS)',
        viaPuente ? 'El puente respondió a la prueba pero falló con tus credenciales. Revisá el registro del Worker en Cloudflare.'
          : 'Con datos de prueba el servidor responde y el navegador lo lee, pero con tus credenciales no. Es lo típico de CORS: Copernicus deja leer los errores, y no las respuestas correctas de un cliente OAuth a una página web. Es una señal de que tus credenciales probablemente son válidas. Para confirmarlo, abrí la consola del navegador (F12) y buscá "blocked by CORS policy". La salida es un puente propio (archivo puente/worker.js, se pega su dirección en Opciones avanzadas) o seguir sin satélite, que el simulador funciona igual con OpenStreetMap.');
    } else { add(false, 'Tus credenciales', p.msg); cerrar('error', 'Las credenciales no funcionaron', p.msg); }
  }
  cerrar('ok', 'La conexión con Copernicus funciona', credenciales() ? 'El satélite se usa en la próxima carga de área.' : 'Falta pegar el ID y el secreto del cliente para usar el satélite.');
  return { pasos, conclusion };
}

// Evalscript: devuelve SCL (clase), NDVI codificado en 0..255 y un canal de relleno.
const EVAL = `//VERSION=3
function setup() {
  return { input: ["SCL", "B04", "B08"], output: { bands: 3, sampleType: "UINT8" } };
}
function evaluatePixel(s) {
  const d = s.B08 + s.B04;
  const ndvi = d > 0 ? (s.B08 - s.B04) / d : -1;
  return [s.SCL, Math.max(0, Math.min(255, (ndvi + 1) * 127.5)), 255];
}`;

// Pide una imagen del área (una sola petición por área) y la convierte en clases del simulador:
// 8 agua, 6 roca, arena o nieve (no propagan), 1/2/3 vegetación según NDVI, 0 sin dato.
// SCL 5 (no clasificado, típico de techos y suelo urbano) NO se mapea a roca: se trata como
// 0 sin dato, para no convertir pueblos enteros en "material no combustible" y bloquear focos
// estructurales. El NDVI decide: si hay vegetación real en esa celda, la clasifica como tal.
export async function clasesSatelite(bbox, nx, ny, dias = 60) {
  const t = await token();
  const body = {
    input: {
      bounds: { bbox, properties: { crs: 'http://www.opengis.net/def/crs/EPSG/0/4326' } },
      data: [{ type: 'sentinel-2-l2a', dataFilter: { timeRange: { from: new Date(Date.now() - dias * 864e5).toISOString(), to: new Date().toISOString() }, maxCloudCoverage: 60, mosaickingOrder: 'leastCC' } }]
    },
    output: { width: nx, height: ny, responses: [{ identifier: 'default', format: { type: 'image/png' } }] },
    evalscript: EVAL
  };
  const r = await pedir(urlProceso(), {
    method: 'POST', headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json', Accept: 'image/png' }, body: JSON.stringify(body)
  }, 60000);
  if (!r.ok) { if (r.status === 401) tok = null; throw await errorHttp('proceso', r); }
  let bmp;
  try { bmp = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none' }); }
  catch { throw new ErrorSat('servidor', 'Copernicus devolvió una imagen que no se pudo leer.'); }
  const c = document.createElement('canvas'); c.width = nx; c.height = ny;
  const ctx = c.getContext('2d'); ctx.drawImage(bmp, 0, 0);
  const d = ctx.getImageData(0, 0, nx, ny).data, cls = new Uint8Array(nx * ny);
  for (let k = 0; k < nx * ny; k++) {
    const scl = d[k * 4], ndvi = d[k * 4 + 1] / 127.5 - 1;
    cls[k] = scl === 4
      ? (ndvi >= 0.5 ? 1 : ndvi >= 0.25 ? 2 : 3)            // vegetación: bosque/matorral/pastizal por NDVI
      : scl === 5                                            // no clasificado: techos, asfalto, suelo desnudo
        ? (ndvi >= 0.5 ? 1 : ndvi >= 0.25 ? 2 : 0)           // si hay NDVI alto hay vegetación de verdad; si no, sin dato
        : scl === 6 ? 8                                      // agua
          : scl === 11 ? 6                                   // nieve o hielo: no propaga
            : 0;                                             // nubes, sombras y defectos: sin dato
  }
  return cls;
}

// Caché local (últimas 3 áreas, 3 días de vigencia) para no volver a pedir la misma zona.
const b64 = u => { let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); };
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const leerCache = () => { try { return JSON.parse(localStorage.getItem(KEY_CLS)) ?? []; } catch { return []; } };
export function cacheSat(key) {
  const e = leerCache().find(x => x.key === key);
  return e && Date.now() - e.ts < 3 * 864e5 ? unb64(e.b64) : null;
}
export function guardarCacheSat(key, cls) {
  const list = leerCache().filter(x => x.key !== key);
  list.push({ key, ts: Date.now(), b64: b64(cls) });
  try { localStorage.setItem(KEY_CLS, JSON.stringify(list.slice(-3))); } catch { /* sin espacio: no se guarda */ }
}