// Puente CORS para Copernicus (Cloudflare Workers, plan gratuito). Solo reenvía: no guarda ni registra nada.
//
// Cuándo usarlo: si en el simulador, "Diagnosticar conexión" dice que Copernicus bloquea el pedido por CORS.
//
// Cómo publicarlo (unos 5 minutos, sin tarjeta):
//   1. Entrá a https://dash.cloudflare.com → Workers y Pages → Crear → Crear Worker.
//   2. Pegá este archivo completo en el editor, cambiá ORIGENES (abajo) y tocá Implementar.
//   3. Copiá la dirección que te da (https://algo.tu-usuario.workers.dev).
//   4. En el simulador: Satélite → Opciones avanzadas → pegá esa dirección → Guardar y probar.
//
// Seguridad: el ID y el secreto de tu cliente pasan por tu propio Worker (el token se pide a través de él).
// ORIGENES limita qué sitios pueden usar tu puente; poné solo el sitio donde publicás el simulador.
const ORIGENES = [
  'https://simulador-propagacion-fuego.gasparcardenas093.workers.dev', // solo si el Worker sirve el HTML
  'https://TU-USUARIO.github.io',
  'http://localhost:8000',
  'http://127.0.0.1:5500',
  'http://localhost:5500'
];

const DESTINOS = {
  '/token': 'https://identity.dataspace.copernicus.eu/auth/realms/CDSE/protocol/openid-connect/token',
  '/process': 'https://sh.dataspace.copernicus.eu/api/v1/process'
};

export default {
  async fetch(req) {
    const origen = req.headers.get('Origin') ?? '';
    const cors = {
      'Access-Control-Allow-Origin': ORIGENES.includes(origen) ? origen : ORIGENES[0],
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, Accept',
      'Access-Control-Max-Age': '86400',
      Vary: 'Origin'
    };
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

    const { pathname } = new URL(req.url);
    if (req.method === 'GET' && pathname === '/') return Response.json({ ok: true, puente: 'copernicus' }, { headers: cors });

    const destino = DESTINOS[pathname];
    if (req.method !== 'POST' || !destino) return new Response('No encontrado', { status: 404, headers: cors });
    if (!ORIGENES.includes(origen)) return new Response('Sitio no autorizado en este puente', { status: 403, headers: cors });

    const h = new Headers({ 'Content-Type': req.headers.get('Content-Type') ?? 'application/json' });
    for (const k of ['Authorization', 'Accept']) if (req.headers.get(k)) h.set(k, req.headers.get(k));
    let r;
    try { r = await fetch(destino, { method: 'POST', headers: h, body: await req.arrayBuffer() }); }
    catch { return new Response('Copernicus no respondió', { status: 502, headers: cors }); }

    const out = new Headers(cors);
    out.set('Content-Type', r.headers.get('Content-Type') ?? 'application/octet-stream');
    return new Response(r.body, { status: r.status, headers: out });
  }
};
