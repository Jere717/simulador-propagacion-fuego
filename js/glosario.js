// Glosario con definiciones cortas en criollo de campo. Se abre como diálogo y también
// provee la función de resaltado de términos en los textos de ayuda del panel.
export const GLOSARIO = [
  ['Isócrona', 'Línea que une los puntos que el frente alcanza a la misma hora. Cada color del mapa es una: “hasta acá en 1 h”.'],
  ['Foco', 'El punto donde arranca el fuego. Puede haber varios a la vez (multifoco) y cada uno con su viento.'],
  ['Interfaz / WUI', 'Zona donde las casas llegan hasta la vegetación. “Wildland-Urban Interface”: el fuego puede saltar del pasto al bosque y de vuelta a las casas.'],
  ['Pavesa', 'Brasa encendida que viaja por el aire. Con viento fuerte y aire seco aterriza viva y arranca un foco nuevo lejos del frente.'],
  ['Sotavento', 'El lado hacia donde va el viento (abarado del viento). Las pavesas caen a sotavento del incendio.'],
  ['Barlovento', 'El lado de donde viene el viento.'],
  ['Cortafuego', 'Franja de terreno sin vegetación (ancho de referencia: 0,25 × la ráfaga en km/h, en metros) que frena o detiene el avance.'],
  ['Ráfaga', 'Pico momentáneo de viento. Las ráfagas tiran pavesas y achican el cortafuego necesario.'],
  ['Humedad del combustible', 'Cuánta agua trae la vegetación. Con menos del 10 % arde fácil; arriba de 30 % le cuesta.'],
  ['Ladera crítica', 'Pendiente mayor a 25°: el fuego sube mucho más rápido de lo que explicaría el viento solo.'],
  ['Sol de ladera', 'Laderas que miran al sol de la tarde: más secas y calientes, arden antes.'],
  ['Fusión de frentes', 'Cuando dos frentes que venían separados se juntan: el aire se junta y el fuego se vuelve más violento y coronado.'],
  ['SCL', '“Scene Classification Layer”: la clasificación automática del satélite Sentinel-2 (agua, vegetación, nube, urbano…).'],
  ['NDVI', 'Índice de verdor medido por el satélite. Alto = vegetación densa y viva; bajo = suelo desnudo.'],
  ['Pronóstico por foco', 'Viento y humedad horarios del punto exacto del foco. Etiquetas: “propio” = pedido para ese punto; “cercano” = el más próximo a menos de 30 km; “consenso” = promedio de los demás focos; “global” = los controles manuales de respaldo.'],
  ['T0', 'La fecha y hora en que arranca el escenario. Se fija al crearlo y queda escrita: el mismo escenario da el mismo resultado aunque lo abras mañana.']
];
export const TERMINOS = Object.fromEntries(GLOSARIO.map(([t]) => [t.toLowerCase(), true]));