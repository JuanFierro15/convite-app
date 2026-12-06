// Mediciones del encabezado de la vista activa con la barra de estado simulada.
import { BARRA_ESTADO_PX } from './entorno.mjs';
import { urlDeRuta } from './rutas.mjs';

const esperar = (ms) => new Promise((resolver) => setTimeout(resolver, ms));

const VISTA_ACTIVA =
  'ion-router-outlet > .ion-page:not(.ion-page-hidden):not(.ion-page-invisible)';

export class RutaRedirigidaError extends Error {
  constructor(ruta, pedida, final) {
    super(
      `La ruta '${ruta}' (${pedida}) terminó en ${final}: un guardia la redirigió y no se midió su vista.`,
    );
    this.name = 'RutaRedirigidaError';
  }
}

export class EncabezadoError extends Error {
  constructor(ruta, detalle) {
    super(`Ruta '${ruta}': ${detalle}`);
    this.name = 'EncabezadoError';
  }
}

const LEER_ENCABEZADO = `(() => {
  const vista = document.querySelector(${JSON.stringify(VISTA_ACTIVA)});
  if (!vista) return { estado: 'sin-vista', ruta: location.pathname };
  const encabezado = vista.querySelector(':scope > ion-header');
  if (!encabezado) return { estado: 'sin-encabezado', ruta: location.pathname };
  const barra = encabezado.querySelector('ion-toolbar');
  if (!barra) return { estado: 'sin-barra', ruta: location.pathname };
  const titulo = barra.querySelector('ion-title');
  const primero = titulo ?? [...barra.children].find((el) => el.getBoundingClientRect().height > 0) ?? null;
  const caja = primero ? primero.getBoundingClientRect() : null;
  return {
    estado: 'ok',
    ruta: location.pathname,
    paddingTop: parseFloat(getComputedStyle(barra).paddingTop),
    tituloTop: caja ? caja.top : null,
    conTitulo: !!titulo,
    textoTitulo: primero ? primero.textContent.trim().slice(0, 40) : '',
  };
})()`;

async function esperarVista(pagina, ruta, limiteMs = 20000) {
  const url = urlDeRuta(ruta);
  const inicio = Date.now();
  let ultima = null;
  while (Date.now() - inicio < limiteMs) {
    ultima = await pagina.evaluar(LEER_ENCABEZADO).catch(() => null);
    // Una vista activa en otra URL significa que un guardia redirigió la ruta.
    if (ultima && ultima.estado !== 'sin-vista' && ultima.ruta !== url) {
      throw new RutaRedirigidaError(ruta, url, ultima.ruta);
    }
    if (ultima && ultima.estado === 'ok') return ultima;
    await esperar(150);
  }
  const actual = await pagina.evaluar('location.pathname').catch(() => '?');
  if (actual !== url) throw new RutaRedirigidaError(ruta, url, actual);
  throw new EncabezadoError(
    ruta,
    `la vista no mostró un encabezado medible en ${limiteMs} ms (último estado: ${JSON.stringify(ultima)}).`,
  );
}

// Espera a que el toolbar deje de moverse (transición de Ionic) y devuelve la medición final.
async function medirEstable(pagina, ruta) {
  let anterior = null;
  for (let i = 0; i < 20; i++) {
    const actual = await pagina.evaluar(LEER_ENCABEZADO);
    if (
      actual.estado === 'ok' &&
      anterior &&
      anterior.tituloTop === actual.tituloTop &&
      anterior.paddingTop === actual.paddingTop
    ) {
      return actual;
    }
    anterior = actual;
    await esperar(150);
  }
  return anterior;
}

export function verificarEncabezado(ruta, medicion, minimo = BARRA_ESTADO_PX) {
  if (medicion.paddingTop < minimo) {
    throw new EncabezadoError(
      ruta,
      `el primer ion-toolbar tiene padding-top de ${medicion.paddingTop}px y debería tener al menos ${minimo}px: queda bajo la barra de estado.`,
    );
  }
  if (medicion.tituloTop === null || medicion.tituloTop < minimo) {
    throw new EncabezadoError(
      ruta,
      `${medicion.conTitulo ? 'el ion-title' : 'el primer contenido del toolbar'} empieza a ${medicion.tituloTop}px y debería empezar a ${minimo}px o más.`,
    );
  }
}

/** Navega a la ruta pedida y mide su encabezado. Falla si un guardia la redirige. */
export async function medirRuta({ pagina, origen, ruta }) {
  await pagina.ir(`${origen}${urlDeRuta(ruta)}`);
  await esperarVista(pagina, ruta);
  const medicion = await medirEstable(pagina, ruta);
  await pagina.exigirSinPeticionesExternas();
  const final = await pagina.evaluar('location.pathname');
  if (final !== urlDeRuta(ruta)) {
    throw new RutaRedirigidaError(ruta, urlDeRuta(ruta), final);
  }
  if (!medicion || medicion.estado !== 'ok') {
    throw new EncabezadoError(ruta, `no se pudo medir el encabezado (${JSON.stringify(medicion)}).`);
  }
  return medicion;
}

const LEER_FRANJA = `(() => {
  const franja = document.querySelector('.connection-banner--visible');
  if (!franja) return null;
  const rango = document.createRange();
  rango.selectNodeContents(franja);
  const texto = rango.getBoundingClientRect();
  const vista = document.querySelector(${JSON.stringify(VISTA_ACTIVA)});
  const titulo = vista?.querySelector(':scope > ion-header ion-toolbar ion-title');
  return {
    textoTop: texto.top,
    franjaBottom: franja.getBoundingClientRect().bottom,
    tituloTop: titulo ? titulo.getBoundingClientRect().top : null,
    mensaje: franja.textContent.trim(),
  };
})()`;

/** Con la franja de conexión visible: el texto baja de la barra y el título queda bajo la franja. */
export async function medirFranja({ pagina, limiteMs = 15000 }) {
  const inicio = Date.now();
  let franja = null;
  while (Date.now() - inicio < limiteMs && !franja) {
    franja = await pagina.evaluar(LEER_FRANJA);
    if (!franja) await esperar(200);
  }
  if (!franja) throw new Error(`La franja de conexión no apareció en ${limiteMs} ms.`);
  // Deja que la franja publique su alto y que Ionic mueva los encabezados.
  await esperar(600);
  return pagina.evaluar(LEER_FRANJA);
}

export function verificarFranja(franja, minimo = BARRA_ESTADO_PX) {
  if (!franja) throw new Error('La franja de conexión dejó de estar visible al medirla.');
  if (franja.textoTop < minimo) {
    throw new Error(
      `El texto de la franja empieza a ${franja.textoTop}px y debería empezar a ${minimo}px o más: queda bajo la barra de estado.`,
    );
  }
  if (franja.tituloTop === null || franja.tituloTop < franja.franjaBottom) {
    throw new Error(
      `El título del encabezado empieza a ${franja.tituloTop}px y debería quedar bajo el borde inferior de la franja (${franja.franjaBottom}px).`,
    );
  }
}
