// Preajustes operativos y control de capas/opacidad para el gestor de mapas.
// Desde v2: la base 'sat' del preajuste satelite NO cambia la capa base del mapa
// (los mosaicos Sentinel-2 no son un servicio de teselas); activa la cobertura
// clasificada de satélite encima de la base de calles, que es lo que se ve y se controla
// con la opacidad de coberturas. Los preajustes además salvan qué capas quedan
// encendidas, así que al elegirlos no hace falta tocar nada más.

export const PREAJUSTES_MAPA = {
  frente: {
    label: 'Frente activo',
    base: 'topo',
    capas: { iso: true, lad: false, sol: false, comb: false, pav: false },
    opacidadIso: 0.85,
    opacidadComb: 0.35
  },
  wui: {
    label: 'Barrio / WUI',
    base: 'osm',
    capas: { iso: true, lad: false, sol: false, comb: true, pav: true },
    opacidadIso: 0.65,
    opacidadComb: 0.35
  },
  satelite: {
    label: 'Combustible / Satélite',
    base: 'osm',
    capas: { iso: false, lad: true, sol: false, comb: true, pav: false },
    opacidadIso: 0.6,
    opacidadComb: 0.72
  },
  terreno: {
    label: 'Terreno crítico',
    base: 'topo',
    capas: { iso: true, lad: true, sol: true, comb: false, pav: true },
    opacidadIso: 0.75,
    opacidadComb: 0.45
  },
  limpio: {
    label: 'Mapa limpio',
    base: 'osm',
    capas: { iso: false, lad: false, sol: false, comb: false, pav: false },
    opacidadIso: 0.7,
    opacidadComb: 0.4
  }
};

export function aplicarPreajuste(id, estado) {
  const p = PREAJUSTES_MAPA[id];
  if (!p) return estado;
  return {
    ...estado,
    preset: id,
    base: p.base,
    capas: { ...estado.capas, ...p.capas },
    opacidadIso: p.opacidadIso,
    opacidadComb: p.opacidadComb
  };
}