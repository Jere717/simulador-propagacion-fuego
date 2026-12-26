// Worker de simulación: corre el modelo en un hilo aparte para no congelar el mapa.
// El motor es el mismo módulo puro (motor.js + inteligencia-foco.js); acá solo se serializan
// las entradas (la grilla y los arrays tipados pasan por structured clone sin copiar a mano).
import { simular, mascaraCortafuegos, mascaraVias } from './motor.js';

self.onmessage = e => {
  const { tipo, id, G, Tr, lista, H, cfs, rafRef, vias } = e.data;
  if (tipo !== 'correr') return;
  try {
    const mk = cfs.length ? mascaraCortafuegos(G, Tr, cfs, rafRef) : null;
    let mask = null;
    const stats = mk?.stats ?? [];
    if (mk?.mask || vias) {
      mask = new Float32Array(G.N).fill(1);
      for (let k = 0; k < G.N; k++) mask[k] = Math.min(mk?.mask?.[k] ?? 1, vias?.[k] ?? 1);
    }
    const R = simular(G, Tr, lista, H, mask);
    postMessage({ id, ok: true, R, cfStats: stats, mask });
  } catch (err) {
    postMessage({ id, ok: false, error: String(err?.message ?? err) });
  }
};