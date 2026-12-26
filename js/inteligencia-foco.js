// Inteligencia local de foco: evita exagerar incendios estructurales o urbanos
// cuando no hay continuidad vegetal, y calibra alcance de pavesas y severidad.

export const TIPOS_FOCO = {
  forestal: {
    label: 'Forestal / matorral',
    baseRadioM: 150,
    factorPropagacion: 1.0,
    alcancePavesasM: 650,
    multSel: { baja: 0.72, media: 1.0, alta: 1.35 }
  },
  interfaz: {
    label: 'Barrio / interfaz (WUI)',
    baseRadioM: 85,
    factorPropagacion: 0.45,
    alcancePavesasM: 260,
    multSel: { baja: 0.65, media: 1.0, alta: 1.3 }
  },
  estructura: {
    label: 'Vivienda / estructura',
    baseRadioM: 35,
    factorPropagacion: 0.14,
    alcancePavesasM: 90,
    multSel: { baja: 0.55, media: 1.0, alta: 1.4 }
  }
};

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const clamp01 = x => clamp(x, 0, 1);

export function nombreCobertura(id) {
  return ({
    0: 'sin-dato',
    1: 'bosque',
    2: 'matorral',
    3: 'pastizal',
    4: 'cultivo',
    5: 'urbano',
    6: 'roca',
    7: 'humedal',
    8: 'agua'
  })[id] ?? 'matorral';
}

export function estimarDensidadArbolado(fuelId) {
  return ({ 1: 0.9, 2: 0.6, 4: 0.35, 3: 0.2, 7: 0.25, 5: 0.12, 6: 0.05, 8: 0, 0: 0.4 })[fuelId] ?? 0.4;
}

export function evaluarFocoLocal(foco, entorno = {}) {
  const tipoKey = TIPOS_FOCO[foco.tipoFoco] ? foco.tipoFoco : 'forestal';
  const cfg = TIPOS_FOCO[tipoKey];
  const sev = foco.intensidad ?? 'media';
  const multSev = cfg.multSel[sev] ?? 1.0;

  const fuelId = entorno.fuelId ?? 2;
  const cob = entorno.cobertura ?? nombreCobertura(fuelId);
  const densidad = clamp01(entorno.densidadArbolado ?? estimarDensidadArbolado(fuelId));
  const vientoKmh = Math.max(0, entorno.vientoKmh ?? 0);

  const penCob = ({
    agua: 0.0,
    roca: 0.05,
    urbano: tipoKey === 'estructura' ? 0.22 : 0.42,
    humedal: 0.25,
    cultivo: 0.78,
    pastizal: 0.9,
    matorral: 1.05,
    bosque: 1.15,
    'sin-dato': 0.7
  })[cob] ?? 0.75;

  const continuidad = tipoKey === 'estructura'
    ? (0.2 + 0.8 * densidad)
    : (0.55 + 0.45 * densidad);

  const factorVelocidad = clamp(cfg.factorPropagacion * multSev * penCob * continuidad, 0.04, 1.85);
  const pavesasActivas = vientoKmh >= 24 || (tipoKey !== 'estructura' && sev === 'alta');
  const radioPavesasM = pavesasActivas
    ? cfg.alcancePavesasM * clamp((vientoKmh - 15) / 35, 0.2, 1.75) * (0.35 + 0.65 * densidad)
    : 0;

  const riesgoEstructural = tipoKey === 'estructura'
    ? clamp01(0.65 * multSev)
    : clamp01(0.35 * multSev * (1 - densidad * 0.45));

  return {
    tipoKey,
    etiquetaTipo: cfg.label,
    radioInicialM: Math.round(cfg.baseRadioM * multSev),
    factorVelocidad,
    radioPavesasM: Math.round(radioPavesasM),
    riesgoEstructural,
    nota: tipoKey === 'estructura' && cob === 'urbano'
      ? 'Foco estructural acotado: baja propagación automática sin continuidad vegetal.'
      : tipoKey === 'interfaz'
        ? 'Interfaz urbano-forestal: vigilar bordes con matorral/bosque y ráfagas.'
        : 'Comportamiento forestal estándar.'
  };
}