// Inteligencia local de foco: evita exagerar incendios estructurales o urbanos
// cuando no hay continuidad vegetal, y calibra alcance de pavesas y severidad.
// Desde v2: la humedad relativa apaga la ventana de pavesas (con RH alta no hay salto),
// y las notas se escriben sin jerga para operadores que no son bomberos forestales.
// Desde v3: entorno.sembrado marca focos urbanos que se siembran en la vegetación cercana.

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
  // Humedad relativa del aire (0-100). Con aire húmedo las pavesas se apagan en el vuelo.
  const rh = clamp(entorno.humedadPct ?? 40, 0, 100);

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
  // Ventana de pavesas: viento sostenido fuerte Y aire seco. Con RH >= 60 % la brasa se apaga
  // en el vuelo; entre 30 % y 60 % decae linealmente; bajo 30 % está abierta.
  const ventanaRh = rh >= 60 ? 0 : clamp((60 - rh) / 30, 0, 1);
  const pavesasActivas = vientoKmh >= 24 && ventanaRh > 0.15 || (tipoKey !== 'estructura' && sev === 'alta' && ventanaRh > 0.15);
  const radioPavesasM = pavesasActivas
    ? cfg.alcancePavesasM * clamp((vientoKmh - 15) / 35, 0.2, 1.75) * (0.35 + 0.65 * densidad) * ventanaRh
    : 0;

  const riesgoEstructural = tipoKey === 'estructura'
    ? clamp01(0.65 * multSev)
    : clamp01(0.35 * multSev * (1 - densidad * 0.45));

  const notas = {
    estructuraUrbano: 'Foco en una casa: no se propaga solo. Avanza solo si hay vegetación pegada o pavesas con viento fuerte.',
    estructuraSembrado: 'Foco urbano sin combustible en su celda: el frente se siembra en la vegetación más cercana y de ahí avanza; a sotavento de las casas, las alcanza.',
    interfaz: 'Barrio junto a vegetación: el fuego puede saltar del pasto al bosque y de vuelta a las casas. Vigilar ráfagas.',
    forestalSeco: 'Foco en vegetación con aire seco: avance rápido y pavesas de largo alcance.',
    forestal: 'Foco en vegetación: propagación estándar, atenta a la pendiente y al viento.'
  };
  const nota = entorno.sembrado && (tipoKey === 'estructura' || tipoKey === 'interfaz')
    ? notas.estructuraSembrado
    : tipoKey === 'estructura' && (cob === 'urbano' || cob === 'roca')
      ? notas.estructuraUrbano
      : tipoKey === 'interfaz'
        ? notas.interfaz
        : ventanaRh >= 0.9 && tipoKey === 'forestal'
          ? notas.forestalSeco
          : notas.forestal;

  return {
    tipoKey,
    etiquetaTipo: cfg.label,
    radioInicialM: Math.round(cfg.baseRadioM * multSev),
    factorVelocidad,
    radioPavesasM: Math.round(radioPavesasM),
    riesgoEstructural,
    ventanaRh: Math.round(ventanaRh * 100) / 100,
    nota
  };
}