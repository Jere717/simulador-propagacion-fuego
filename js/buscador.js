// Buscador de lugares con sugerencias (patrón "combobox con lista" de WAI-ARIA).
// - Sugiere mientras se escribe (con espera de unos milisegundos y pedidos cancelables).
// - Teclado completo: flechas, Enter, Escape. Lectores de pantalla: roles y aria-activedescendant.
// - Guarda los últimos lugares elegidos: se pueden volver a elegir sin conexión.
// - Acepta coordenadas ("-42.085, -71.565") para ir a un punto recibido por radio o mensaje.
const KEY = 'simulador.lugares.v1', MAX_RECIENTES = 8;
const RE_COORD = /^\s*([-+]?\d{1,3}(?:[.,]\d+)?)\s*[,; ]\s*([-+]?\d{1,3}(?:[.,]\d+)?)\s*$/;

export function leerCoordenadas(txt) {
  const m = RE_COORD.exec(txt);
  if (!m) return null;
  const lat = parseFloat(m[1].replace(',', '.')), lng = parseFloat(m[2].replace(',', '.'));
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
}
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const leer = () => { try { const v = JSON.parse(localStorage.getItem(KEY)); return Array.isArray(v) ? v : []; } catch { return []; } };
const recordar = it => {
  const lista = [it, ...leer().filter(x => Math.abs(x.lat - it.lat) > 0.01 || Math.abs(x.lng - it.lng) > 0.01)].slice(0, MAX_RECIENTES);
  try { localStorage.setItem(KEY, JSON.stringify(lista)); } catch { /* sin espacio: no se guarda */ }
};
const sinAcentos = s => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const ICONOS = { pin: 'i-pin', reciente: 'i-reloj', coord: 'i-gps' };

/**
 * @param {object} o
 * @param {HTMLInputElement} o.input   campo de texto
 * @param {HTMLElement} o.lista        <ul> de sugerencias
 * @param {HTMLElement} o.boton        botón "Buscar"
 * @param {HTMLElement} o.estado       región aria-live (texto para lectores de pantalla)
 * @param {(q:string, signal:AbortSignal)=>Promise<Array>} o.buscar  devuelve [{titulo, detalle, lat, lng, poblacion}]
 * @param {(it:object)=>void} o.alElegir
 */
export function iniciarBuscador({ input, lista, boton, estado, buscar, alElegir, minLetras = 3, espera = 260 }) {
  let items = [], activo = -1, ctl = null, timer = null, seq = 0, quiereElegir = false;
  const abierta = () => !lista.hidden;
  const anunciar = t => { estado.textContent = t; };

  function cerrar() {
    lista.hidden = true; activo = -1;
    input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant');
  }
  function marcar(i) {
    activo = i;
    const opts = lista.querySelectorAll('[role=option]');
    opts.forEach((li, n) => li.setAttribute('aria-selected', String(n === i)));
    const li = opts[i];
    if (li) { input.setAttribute('aria-activedescendant', li.id); li.scrollIntoView({ block: 'nearest' }); } else input.removeAttribute('aria-activedescendant');
  }
  function pintar(grupos, mensaje) {
    items = grupos.flatMap(g => g.items);
    let n = 0;
    lista.innerHTML = grupos.map(g => (g.titulo ? `<li role="presentation" class="grupo">${esc(g.titulo)}</li>` : '')
      + g.items.map(it => {
        const id = `sug-${n++}`, hab = it.poblacion ? `${it.poblacion.toLocaleString('es-AR')} hab.` : '';
        return `<li role="option" id="${id}" aria-selected="false" data-i="${n - 1}"><svg class="ico" aria-hidden="true"><use href="#${ICONOS[it.tipo ?? 'pin']}"/></svg>`
          + `<span class="txt"><b>${esc(it.titulo)}</b><small>${esc([it.detalle, hab].filter(Boolean).join(' · '))}</small></span></li>`;
      }).join('')).join('') + (mensaje ? `<li role="presentation" class="msg">${esc(mensaje)}</li>` : '');
    lista.hidden = !(items.length || mensaje);
    input.setAttribute('aria-expanded', String(!lista.hidden));
    activo = -1; input.removeAttribute('aria-activedescendant');
  }
  const recientes = (q = '') => {
    const f = sinAcentos(q);
    return leer().filter(x => !f || sinAcentos(`${x.titulo} ${x.detalle}`).includes(f)).map(x => ({ ...x, tipo: 'reciente' }));
  };

  function elegir(it) {
    if (!it) return;
    clearTimeout(timer); ctl?.abort(); seq++;
    if (it.tipo !== 'coord') recordar({ titulo: it.titulo, detalle: it.detalle, lat: it.lat, lng: it.lng, poblacion: it.poblacion ?? null });
    input.value = it.tipo === 'coord' ? it.titulo : [it.titulo, it.detalle].filter(Boolean).join(', ');
    cerrar();
    anunciar(`Elegido: ${it.titulo}`);
    alElegir(it);
  }

  async function actualizar(inmediato = false) {
    const q = input.value.trim(), mi = ++seq;
    clearTimeout(timer); ctl?.abort();
    if (!q) {
      const r = recientes();
      return r.length ? pintar([{ titulo: 'Recientes', items: r }]) : cerrar();
    }
    const c = leerCoordenadas(q);
    if (c) return pintar([{ items: [{ tipo: 'coord', titulo: `${c.lat.toFixed(4)}, ${c.lng.toFixed(4)}`, detalle: 'Ir a estas coordenadas', lat: c.lat, lng: c.lng }] }]);
    if (q.length < minLetras) {
      const r = recientes(q);
      return pintar(r.length ? [{ titulo: 'Recientes', items: r }] : [], `Escribí al menos ${minLetras} letras.`);
    }
    pintar([], 'Buscando…');
    timer = setTimeout(async () => {
      ctl = new AbortController();
      const tm = setTimeout(() => ctl.abort(), 8000);
      try {
        const r = (await buscar(q, ctl.signal)).map(x => ({ ...x, tipo: 'pin' }));
        if (mi !== seq) return;
        const rec = recientes(q).filter(x => !r.some(y => Math.abs(y.lat - x.lat) < 0.01 && Math.abs(y.lng - x.lng) < 0.01));
        pintar([{ items: r }, ...(rec.length ? [{ titulo: 'Recientes', items: rec }] : [])], r.length || rec.length ? '' : 'No encontré ese lugar. Probá con otro nombre o con coordenadas.');
        anunciar(r.length ? `${r.length} sugerencias` : 'Sin resultados');
        if (quiereElegir) { quiereElegir = false; elegir(items[0]); }
      } catch (e) {
        if (mi !== seq) return;
        const rec = recientes(q);
        pintar(rec.length ? [{ titulo: 'Recientes (sin conexión)', items: rec }] : [], rec.length ? '' : 'Sin conexión: no se puede buscar. Podés escribir coordenadas.');
        anunciar('No se pudo buscar: sin conexión');
        quiereElegir = false;
      } finally { clearTimeout(tm); }
    }, inmediato ? 0 : espera);
  }

  input.addEventListener('input', () => actualizar());
  input.addEventListener('focus', () => { if (!input.value.trim() && leer().length) actualizar(); });
  input.addEventListener('blur', () => setTimeout(cerrar, 120));
  input.addEventListener('keydown', e => {
    if (e.isComposing) return;
    const n = items.length;
    if (e.key === 'ArrowDown') { e.preventDefault(); if (!abierta()) return actualizar(); if (n) marcar((activo + 1) % n); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); if (n) marcar(activo <= 0 ? n - 1 : activo - 1); }
    else if (e.key === 'Enter') { e.preventDefault(); confirmar(); }
    else if (e.key === 'Escape') { if (abierta()) { e.preventDefault(); cerrar(); } else if (input.value) { input.value = ''; } }
  });
  // pointerdown + preventDefault: elegir sin que el campo pierda el foco antes de tiempo
  lista.addEventListener('pointerdown', e => { if (e.target.closest('[role=option]')) e.preventDefault(); });
  lista.addEventListener('click', e => { const li = e.target.closest('[role=option]'); if (li) elegir(items[+li.dataset.i]); });
  lista.addEventListener('pointermove', e => { const li = e.target.closest('[role=option]'); if (li && +li.dataset.i !== activo) marcar(+li.dataset.i); });

  function confirmar() {
    if (activo >= 0 && items[activo]) return elegir(items[activo]);
    const q = input.value.trim();
    if (!q) return;
    const c = leerCoordenadas(q);
    if (c) return elegir({ tipo: 'coord', titulo: `${c.lat.toFixed(4)}, ${c.lng.toFixed(4)}`, lat: c.lat, lng: c.lng });
    if (items.length) return elegir(items[0]);
    if (q.length >= minLetras) { quiereElegir = true; actualizar(true); }   // todavía no hay resultados: se elige el primero al llegar
  }
  boton.addEventListener('click', () => { input.focus(); confirmar(); });
  return { cerrar, elegir };
}
