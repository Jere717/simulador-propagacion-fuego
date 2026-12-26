# MODELO.md — Supuestos, coeficientes y límites del modelo de propagación

Documento para técnicos, instructores y tesistas: qué calcula exactamente el simulador,
de dónde sale cada coeficiente y dónde termina su validez. Versión v5.

## 1. Qué resuelve

Es un modelo de **tiempo de llegada** (isócronas), no de energía: para cada celda del área
calcula en cuántos minutos llega el frente desde cada foco, acumulando el tiempo de tránsito
celda a celda con una velocidad que depende de viento, pendiente, combustible y humedad.
Es la familia de los modelos vectoriales tipo Huygens simplificados a grilla (pariente pobre
de FARSITE), resuelto con Dijkstra sobre 16 direcciones de paso.

- Grilla: 50–100 m de celda, hasta 30 × 30 km (900.000 celdas máx.).
- Horizonte: 1 a 24 h, viento y humedad horarios por foco.
- Salida por celda: minuto de llegada (frente más veloz si hay multifoco), segundo frente
  (para fusión), probabilidad de salto por pavesas.

## 2. Velocidad de avance

```
v(celda) = base[combustible] × fH[humedad] × (1 + 0.25 · I · S) × exp(0.03 · V · cos θ) × exp(0.03 · φ · cos ω) × mult[tipo, severidad] × mask[barreras]
```

| Factor | Valor | Origen / justificación |
|---|---|---|
| `base` por cobertura | pastizal 1,2 · matorral 0,7 · cultivo 0,9 · bosque 0,35 km/h | Orden de magnitud de velocidades de frente en pasto fino seco (≈3–6 km/h observados) escalado por la resistencia de cada cobertura; el bosque denso propaga por superficie más lento que el pastizal por viento. |
| `fH = (32 − humedad)/24`, recortado a [0.05, 1.4] | 1 a 40 % de humedad del combustible | Relación empírica clásica: a menos humedad, más rápido (los ±10 % de punta se recortan para no exagerar). |
| `0.25 · I · S` | I = cos del ángulo solar por hora, S = exposición de ladera | La ladera orientada al sol de la tarde se seca y precalienta: hasta +25 % de velocidad. |
| `exp(0.03 · V · cos θ)` | viento en km/h | Efecto exponencial del viento sobre el frente (Rothermel da exp≈1 con pendiente log). Con 40 km/h a favor ≈ ×3,3; en contra ≈ ×0,3. |
| `exp(0.03 · φ · cos ω)` | pendiente en grados | Regla de campo "doble por cada 10°": exp(0.03·10) ≈ 1,35, exp(0.03·20) ≈ 1,8. Recortada a 45°. |
| `mult` (inteligencia local) | forestal 1,0 · interfaz 0,45 · estructura 0,14 × severidad 0,55–1,4 × continuidad 0,2–1 × penalidad de cobertura 0–1,15 | Un incendio de casa no se propaga como un incendio forestal: sin continuidad vegetal no hay frente (detallado en `inteligencia-foco.js`). |
| `mask` | cortafuego 0/0.3 · calle 0.15 · ripio 0.45 | Fracción de velocidad con que se cruza la barrera. |

**Radio inicial por tipo** (la mancha ya existente al reportar): forestal 150 m × severidad,
interfaz 85 m, estructura 35 m.

## 3. Pavesas (saltos)

```
P(celda destino) = 0.5 · severidad · min(1, ráfaga/60) · ventanaRH · recepción[destino] · exp(−agua_cruzada/600 m)
alcance = alcanceTipo[90–650 m] · f(viento) · densidad · ventanaRH   (solo si viento ≥ 24 km/h)
ventanaRH = 0 si RH ≥ 60 % · lineal 30–60 % · 1 si RH ≤ 30 %
```

La humedad relativa apaga la brasa en vuelo: con aire húmedo no hay salto, por más ráfaga que
haya. Recepción por destino: pastizal 1,0 · matorral 0,8 · bosque 0,9 · urbano 0,5 · roca/agua 0.

## 4. Cortafuegos y barreras lineales

- **Ancho de referencia**: `0.25 × ráfaga(km/h)` en metros, mínimo 4 m, ajustado por vegetación
  a retirar (bosque ×1,5 · pastizal ×0,6). Regla de campo clásica de ancho vs. altura de llama.
- **Estado por celda**: completo (ancho ≥ referencia) / parcial 0.3 (calle, ripio, pendiente > 30°).
- Las calles pavimentadas (0.15) y el ripio (0.45) actúan igual que un cortafuego parcial.

## 5. Datos de entrada y sus limitaciones

| Dato | Fuente | Limitación |
|---|---|---|
| Relieve | AWS Terrain Tiles (Terrarium) | 50–90 m de resolución: micro-relieve (cortados, zagüanillos) invisible. |
| Coberturas | OpenStreetMap (Overpass) | Depende del mapeo local; zonas vacías de mapeo llegan como "sin dato" con velocidad 0.6× matorral. |
| Satélite | Copernicus Sentinel-2 L2A (SCL + NDVI, últimos 60 días, nubes < 60 %) | Mínimo 10 m de píxel y una escena cada pocos días: no es el día del incendio. Rellena donde OSM no tiene dato; nunca pisa vegetación ya mapeada. |
| Clima | Open-Meteo horario por punto de foco | 11 km de celda del modelo: no ve valles ni efecto ladera. Con horizontes ≥ 6 h pierde precisión. |

## 6. Qué NO modela (y por qué lo decimos en pantalla)

- Corona de fuego, vórtices y firestorms (la fusión de frentes se marca, pero su violencia no).
- Combustión posterior (fuego de copas independiente del viento en superficie).
- Combustible muerto/finos diferenciado (no hay equivalentes NFDRS ni carga t/ha).
- Supresión activa (las brigadas no frenan nada en este modelo salvo cortafuegos dibujados).

**Frase de uso**: para planificar y capacitar; no reemplaza sistemas validados ni criterio de
campo. Ese aviso es parte del modelo tanto como estas fórmulas.

## 7. Referencias de contexto (para citar, no implementadas tal cual)

- Rothermel, R. C. (1972). *A mathematical model for predicting fire spread in wildland fuels.*
  USDA INT-115. Base de la familia de modelos de superficie.
- Albini, F. A. (1979). *Spot fire distance from burning trees.* USDA INT-56. Origen de los
  alcances de pavesa.
- Finney, M. A. (1998). *FARSITE: Fire Area Simulator* (modelo de Huygens en grilla — la
  estructura de este simulador es su versión mínima).
- Byram, G. M. (1959). Combustion of forest fuels, en *Forest Fire Control and Use* — contexto
  de intensidad y velocidad.
- Andrews, P. L. (2018). *BehavePlus* — referencia de los rangos de viento/pendiente usados
  como órdenes de magnitud.

Los coeficientes concretos (0.03, 0.25, 0.6, receptividades) son **ajustes empíricos propios**
para obtener órdenes de magnitud razonables con datos abiertos, no valores publicados; citar
este archivo si se usan en un trabajo.
