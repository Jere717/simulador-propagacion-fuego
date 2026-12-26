// Reproductor del frente: anima el avance del fuego hora a hora usando el tiempo de
// llegada por celda que la simulación ya calculó (R.best). No re-simula nada: solo
// umbraliza el campo y repinta el raster con el reloj como cursor.
export function crearReproductor(opts) {
  const { G, Tr, best, T0, H, pintar } = opts;
  let t = 0, timer = null, corr = 0;      // t en minutos desde T0

  const rasterA = min => {
    const c = document.createElement('canvas'); c.width = G.nx; c.height = G.ny;
    const ctx = c.getContext('2d'), img = ctx.createImageData(G.nx, G.ny), d = img.data;
    for (let k = 0; k < G.N; k++) {
      const tt = best[k];
      if (tt === Infinity || tt > min) continue;
      const hFuego = Math.min(1, (min - tt) / 90);            // quemado reciente más vivo
      const alpha = Math.round(120 + 100 * (1 - hFuego));
      const r = Math.round(200 + 55 * (1 - hFuego)), g = Math.round(70 * (1 - hFuego) + 30), b = Math.round(20 * (1 - hFuego) + 8);
      d.set([r, g, b, alpha], k * 4);
    }
    ctx.putImageData(img, 0, 0);
    return L.imageOverlay(c.toDataURL(), [[G.s, G.w], [G.n, G.e]], { interactive: false });
  };

  function pintarAhora() {
    pintar(rasterA(t), t);
  }
  function play() {
    if (timer) return;
    timer = setInterval(() => {
      t = Math.min(H * 60, t + 5);                    // paso de 5 min
      pintarAhora();
      if (t >= H * 60) pausa();
    }, 700);
  }
  function pausa() { clearInterval(timer); timer = null; }
  function fijar(min) { t = clampMin(min); pintarAhora(); }
  const clampMin = m => Math.max(0, Math.min(H * 60, m));
  function destruir() { pausa(); pintar(null, t); }

  return {
    get t() { return t; },
    get H() { return H; },
    get reproduciendo() { return !!timer; },
    play, pausa, fijar, destruir,
    paso: d => fijar(t + d)
  };
}