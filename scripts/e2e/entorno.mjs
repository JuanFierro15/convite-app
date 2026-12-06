// Entorno de la prueba e2e: servidor estático, Chrome sin ventana, cliente CDP y Supabase simulado.
// Sin dependencias nuevas: solo Node 24 y el Chrome instalado.
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { IDS } from './rutas.mjs';

export const RAIZ = fileURLToPath(new URL('../../', import.meta.url));
export const CARPETA_BUILD = join(RAIZ, '.e2e', 'www');
export const BARRA_ESTADO_PX = 40;
export const VENTANA = { width: 360, height: 780 };

const CHROME_POR_DEFECTO = 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const esperar = (ms) => new Promise((resolver) => setTimeout(resolver, ms));

// ---------- Limpieza garantizada ----------
const limpiezas = new Set();
let limpiezaInstalada = false;

function ejecutarLimpiezas() {
  for (const limpiar of [...limpiezas]) {
    limpiezas.delete(limpiar);
    try {
      limpiar();
    } catch {
      // Una limpieza que falla no debe impedir las demás.
    }
  }
}

function instalarLimpiezaGlobal() {
  if (limpiezaInstalada) return;
  limpiezaInstalada = true;
  process.on('exit', ejecutarLimpiezas);
  for (const senal of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) {
    try {
      process.on(senal, () => {
        ejecutarLimpiezas();
        process.exit(1);
      });
    } catch {
      // La señal no existe en esta plataforma.
    }
  }
}

function registrarLimpieza(limpiar) {
  instalarLimpiezaGlobal();
  limpiezas.add(limpiar);
  return () => {
    limpiezas.delete(limpiar);
    limpiar();
  };
}

// ---------- Datos de Supabase ----------
export function leerEntornoSupabase() {
  const texto = readFileSync(join(RAIZ, 'src', 'environments', 'environment.ts'), 'utf8');
  const url = texto.match(/supabaseUrl:\s*'([^']+)'/)?.[1];
  if (!url) throw new Error('No se encontró supabaseUrl en src/environments/environment.ts');
  const host = new URL(url).host;
  return { url, host, ref: host.split('.')[0] };
}

function base64Url(texto) {
  return Buffer.from(texto).toString('base64url');
}

export function crearUsuarioFalso() {
  return {
    id: IDS.usuario,
    aud: 'authenticated',
    role: 'authenticated',
    email: 'organizador@convite.test',
    email_confirmed_at: '2026-01-01T00:00:00Z',
    app_metadata: { provider: 'email', providers: ['email'] },
    user_metadata: { display_name: 'Organizador Ejemplo' },
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  };
}

export function crearSesionFalsa() {
  const vence = Math.floor(Date.now() / 1000) + 10 * 365 * 24 * 3600;
  const token = [
    base64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' })),
    base64Url(
      JSON.stringify({ sub: IDS.usuario, role: 'authenticated', aud: 'authenticated', exp: vence }),
    ),
    base64Url('firma-falsa'),
  ].join('.');
  return {
    access_token: token,
    refresh_token: 'refresco-falso',
    token_type: 'bearer',
    expires_in: 10 * 365 * 24 * 3600,
    expires_at: vence,
    user: crearUsuarioFalso(),
  };
}

function crearEvento() {
  return {
    id: IDS.evento,
    name: 'Evento Ejemplo',
    event_type: 'baby_shower',
    honoree_name: 'Familia Ejemplo',
    theme_id: 'baby-shower',
    starts_at: '2030-11-29T20:00:00Z',
    rsvp_deadline: '2030-11-20T20:00:00Z',
    venue_name: 'Salón Ejemplo',
    venue_address: 'Calle 1 # 2-3',
    city: 'Neiva',
    map_url: null,
    welcome_message: null,
    team_id: null,
    created_by: IDS.usuario,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  };
}

// ---------- Servidor estático (SPA) ----------
const TIPOS = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.ico': 'image/x-icon',
  '.map': 'application/json',
};

export function encontrarCarpetaBuild(carpeta = CARPETA_BUILD) {
  for (const candidata of [join(carpeta, 'browser'), carpeta]) {
    if (existsSync(join(candidata, 'index.html'))) return candidata;
  }
  throw new Error(
    `No hay un build en ${carpeta}. Corre "npm run test:e2e", que compila antes de probar.`,
  );
}

export async function iniciarServidor(carpeta = encontrarCarpetaBuild()) {
  const raiz = resolve(carpeta);
  const servidor = createServer((req, res) => {
    const ruta = decodeURIComponent(new URL(req.url, 'http://local').pathname);
    let archivo = normalize(join(raiz, ruta));
    const dentro = archivo === raiz || archivo.startsWith(raiz + sep);
    const esArchivo = dentro && existsSync(archivo) && statSync(archivo).isFile();
    if (!esArchivo) {
      // Es una SPA: cualquier ruta que no sea un archivo recibe index.html.
      archivo = join(raiz, 'index.html');
    }
    res.writeHead(200, {
      'content-type': TIPOS[extname(archivo).toLowerCase()] ?? 'application/octet-stream',
      'cache-control': 'no-store',
    });
    res.end(readFileSync(archivo));
  });
  await new Promise((listo, fallo) => {
    servidor.once('error', fallo);
    servidor.listen(0, '127.0.0.1', listo);
  });
  const { port } = servidor.address();
  const cerrar = () => {
    servidor.closeAllConnections?.();
    servidor.close();
  };
  const cerrado = new Promise((listo) => servidor.once('close', listo));
  const quitar = registrarLimpieza(cerrar);
  return {
    port,
    origen: `http://127.0.0.1:${port}`,
    async cerrar() {
      quitar();
      await cerrado;
    },
  };
}

// ---------- Chrome sin ventana ----------
export function rutaDeChrome() {
  const ruta = process.env.CHROME_PATH ?? CHROME_POR_DEFECTO;
  if (!existsSync(ruta)) {
    throw new Error(
      `No se encontró Chrome en "${ruta}". Instálalo o apunta la variable de entorno CHROME_PATH al ejecutable.`,
    );
  }
  return ruta;
}

function dormirSync(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

// Chrome tarda un momento en soltar los archivos del perfil después de morir.
function borrarCarpeta(carpeta, limiteMs = 15000) {
  const inicio = Date.now();
  for (;;) {
    try {
      rmSync(carpeta, { recursive: true, force: true });
      return;
    } catch (error) {
      if (Date.now() - inicio > limiteMs) throw error;
      dormirSync(250);
    }
  }
}

function matarArbol(pid) {
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    try {
      process.kill(pid, 'SIGKILL');
    } catch {
      // Ya terminó.
    }
  }
}

// Una corrida interrumpida a la fuerza (taskkill /F) no alcanza a borrar su perfil temporal.
// Se borran los de más de media hora; los recientes pueden ser de otra corrida en curso.
function borrarPerfilesViejos(maxEdadMs = 30 * 60 * 1000) {
  for (const nombre of readdirSync(tmpdir())) {
    if (!nombre.startsWith('convite-e2e-')) continue;
    const carpeta = join(tmpdir(), nombre);
    try {
      if (Date.now() - statSync(carpeta).mtimeMs > maxEdadMs) {
        rmSync(carpeta, { recursive: true, force: true });
      }
    } catch {
      // Está en uso o ya no existe: se deja.
    }
  }
}

export async function iniciarChrome() {
  const ejecutable = rutaDeChrome();
  borrarPerfilesViejos();
  const perfil = mkdtempSync(join(tmpdir(), 'convite-e2e-'));
  const proceso = spawn(
    ejecutable,
    [
      '--headless=new',
      '--remote-debugging-port=0',
      `--user-data-dir=${perfil}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-extensions',
      '--disable-background-networking',
      '--disable-component-update',
      '--disable-sync',
      '--disable-gpu',
      '--disable-breakpad',
      'about:blank',
    ],
    { stdio: 'ignore' },
  );
  proceso.unref();
  const pid = proceso.pid;
  let cerrado = false;
  const cerrarSync = () => {
    if (cerrado) return;
    cerrado = true;
    if (pid) matarArbol(pid);
    borrarCarpeta(perfil);
  };
  const quitar = registrarLimpieza(cerrarSync);

  try {
    // Con el puerto 0, Chrome escribe el puerto real en DevToolsActivePort.
    const archivoPuerto = join(perfil, 'DevToolsActivePort');
    let urlWs = null;
    for (let i = 0; i < 100 && !urlWs; i++) {
      if (proceso.exitCode !== null) {
        throw new Error(`Chrome terminó al arrancar (código ${proceso.exitCode}).`);
      }
      if (existsSync(archivoPuerto)) {
        const [puerto, rutaWs] = readFileSync(archivoPuerto, 'utf8').split(/\r?\n/);
        if (puerto && rutaWs) urlWs = `ws://127.0.0.1:${puerto}${rutaWs}`;
      }
      if (!urlWs) await esperar(200);
    }
    if (!urlWs) throw new Error('Chrome no abrió el puerto de depuración a tiempo.');
    const cdp = await conectarCdp(urlWs);
    return {
      cdp,
      perfil,
      pid,
      async cerrar() {
        cdp.cerrar();
        quitar();
      },
    };
  } catch (error) {
    quitar();
    throw error;
  }
}

// ---------- Cliente CDP ----------
export async function conectarCdp(urlWs) {
  const ws = new WebSocket(urlWs);
  await new Promise((listo, fallo) => {
    ws.addEventListener('open', listo, { once: true });
    ws.addEventListener('error', () => fallo(new Error('No se pudo conectar al CDP de Chrome.')), {
      once: true,
    });
  });
  let contador = 0;
  const pendientes = new Map();
  const oyentes = new Set();
  ws.addEventListener('message', (evento) => {
    const mensaje = JSON.parse(evento.data);
    if (mensaje.id && pendientes.has(mensaje.id)) {
      const { resolver, rechazar } = pendientes.get(mensaje.id);
      pendientes.delete(mensaje.id);
      if (mensaje.error) rechazar(new Error(`CDP: ${JSON.stringify(mensaje.error)}`));
      else resolver(mensaje.result);
    } else if (mensaje.method) {
      for (const oyente of [...oyentes]) oyente(mensaje);
    }
  });
  ws.addEventListener('close', () => {
    for (const { rechazar } of pendientes.values()) rechazar(new Error('CDP cerrado.'));
    pendientes.clear();
  });
  return {
    enviar(metodo, params = {}, sessionId) {
      return new Promise((resolver, rechazar) => {
        const id = ++contador;
        pendientes.set(id, { resolver, rechazar });
        ws.send(JSON.stringify({ id, method: metodo, params, ...(sessionId ? { sessionId } : {}) }));
      });
    },
    escuchar(oyente) {
      oyentes.add(oyente);
      return () => oyentes.delete(oyente);
    },
    cerrar() {
      try {
        ws.close();
      } catch {
        // Ya cerrado.
      }
    },
  };
}

// ---------- Supabase simulado ----------
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
  'access-control-expose-headers': '*',
};

function respuestaJson(estado, cuerpo, extra = {}) {
  return {
    responseCode: estado,
    responseHeaders: Object.entries({
      ...CORS,
      'content-type': 'application/json; charset=utf-8',
      ...extra,
    }).map(([name, value]) => ({ name, value })),
    body: Buffer.from(JSON.stringify(cuerpo)).toString('base64'),
  };
}

/**
 * Responde con datos mínimos inventados a todo lo que pida la app a Supabase.
 * `opciones.rol`: 'owner' (por defecto) o 'helper'.
 * `retener(tabla)`: lista de tablas cuya respuesta se queda esperando hasta liberar().
 */
export function crearSupabaseSimulado({ rol = 'owner' } = {}) {
  const evento = crearEvento();
  const tablas = {
    events: [evento],
    event_members: [{ event_id: IDS.evento, user_id: IDS.usuario, role: rol, created_at: evento.created_at }],
  };
  const retenidas = new Set();
  let compuertas = [];
  const vistas = [];

  const simulador = {
    vistas,
    retener(...nombres) {
      for (const nombre of nombres) retenidas.add(nombre);
    },
    liberar() {
      retenidas.clear();
      const abiertas = compuertas;
      compuertas = [];
      for (const abrir of abiertas) abrir();
    },
    async responder({ metodo, url, aceptar, prefer }) {
      const ruta = new URL(url).pathname;
      vistas.push(`${metodo} ${ruta}`);
      if (metodo === 'OPTIONS') {
        return { responseCode: 204, responseHeaders: Object.entries(CORS).map(([name, value]) => ({ name, value })) };
      }
      if (ruta.startsWith('/auth/v1/')) {
        if (ruta.endsWith('/user')) return respuestaJson(200, crearUsuarioFalso());
        if (ruta.endsWith('/token')) return respuestaJson(200, crearSesionFalsa());
        if (ruta.endsWith('/logout')) return respuestaJson(204, null);
        return respuestaJson(200, {});
      }
      if (ruta.startsWith('/rest/v1/rpc/')) {
        const nombre = ruta.slice('/rest/v1/rpc/'.length);
        return respuestaJson(200, nombre === 'can_manage_profiles' ? rol === 'owner' : null);
      }
      if (ruta.startsWith('/rest/v1/')) {
        const tabla = ruta.slice('/rest/v1/'.length);
        if (retenidas.has(tabla)) {
          await new Promise((abrir) => compuertas.push(abrir));
        }
        const filas = tablas[tabla] ?? [];
        const rango = filas.length > 0 ? `0-${filas.length - 1}/${filas.length}` : '*/0';
        if (metodo === 'HEAD') return respuestaJson(200, null, { 'content-range': rango });
        if (aceptar.includes('vnd.pgrst.object')) {
          if (filas.length === 1) return respuestaJson(200, filas[0], { 'content-range': rango });
          return respuestaJson(
            406,
            { code: 'PGRST116', details: 'The result contains 0 rows', hint: null, message: 'Cannot coerce the result to a single JSON object' },
            { 'content-range': rango },
          );
        }
        if (metodo === 'GET') return respuestaJson(200, filas, { 'content-range': rango });
        // Escrituras: la prueba nunca debería escribir; se responde vacío por si una vista lo intenta.
        return respuestaJson(prefer.includes('return=minimal') ? 204 : 200, prefer.includes('return=minimal') ? null : filas);
      }
      return respuestaJson(404, { message: 'Ruta no simulada' });
    },
  };
  return simulador;
}

// ---------- Página controlada ----------
const SCRIPT_AREA_SEGURA = `(() => {
  const poner = () => {
    if (!document.documentElement) return false;
    document.documentElement.style.setProperty('--safe-area-inset-top', '${BARRA_ESTADO_PX}px');
    return true;
  };
  if (!poner()) {
    const observador = new MutationObserver(() => { if (poner()) observador.disconnect(); });
    observador.observe(document, { childList: true });
  }
})();`;

// Cada intento de abrir un WebSocket (Realtime) se anota y nunca se conecta.
const SCRIPT_SIN_WEBSOCKET = `(() => {
  window.__intentosWebSocket = [];
  class WebSocketFalso extends EventTarget {
    constructor(url) {
      super();
      this.url = String(url);
      this.readyState = 3;
      window.__intentosWebSocket.push(this.url);
      setTimeout(() => this.dispatchEvent(new Event('error')), 0);
    }
    send() {}
    close() {}
  }
  Object.assign(WebSocketFalso, { CONNECTING: 0, OPEN: 1, CLOSING: 2, CLOSED: 3 });
  window.WebSocket = WebSocketFalso;
})();`;

function scriptSesion(clave, sesion) {
  return `(() => { try { localStorage.setItem(${JSON.stringify(clave)}, ${JSON.stringify(JSON.stringify(sesion))}); } catch {} })();`;
}

/**
 * Abre una pestaña a 360 x 780 con la barra de estado simulada, la sesión falsa y
 * todas las peticiones interceptadas. `supabase` es el simulador de crearSupabaseSimulado().
 */
export async function abrirPagina({ cdp, origen, supabase }) {
  const entorno = leerEntornoSupabase();
  const { targetId } = await cdp.enviar('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.enviar('Target.attachToTarget', { targetId, flatten: true });
  const enviar = (metodo, params) => cdp.enviar(metodo, params, sessionId);

  const externas = [];
  const websockets = [];
  const excepciones = [];

  const quitarOyente = cdp.escuchar((mensaje) => {
    if (mensaje.sessionId !== sessionId) return;
    if (mensaje.method === 'Network.webSocketCreated') {
      websockets.push(mensaje.params.url);
    } else if (mensaje.method === 'Runtime.exceptionThrown') {
      const detalle = mensaje.params.exceptionDetails;
      excepciones.push(detalle.exception?.description?.split('\n')[0] ?? detalle.text);
    } else if (mensaje.method === 'Fetch.requestPaused') {
      void atender(mensaje.params);
    }
  });

  async function atender({ requestId, request }) {
    const destino = new URL(request.url);
    const continuar = () => enviar('Fetch.continueRequest', { requestId }).catch(() => {});
    if (!['http:', 'https:', 'ws:', 'wss:'].includes(destino.protocol)) {
      await continuar();
    } else if (destino.origin === origen) {
      await continuar();
    } else if (destino.host === entorno.host) {
      try {
        const respuesta = await supabase.responder({
          metodo: request.method,
          url: request.url,
          aceptar: request.headers.Accept ?? request.headers.accept ?? '',
          prefer: request.headers.Prefer ?? request.headers.prefer ?? '',
        });
        await enviar('Fetch.fulfillRequest', { requestId, ...respuesta }).catch(() => {});
      } catch (error) {
        externas.push(`error al simular ${request.url}: ${error.message}`);
        await enviar('Fetch.failRequest', { requestId, errorReason: 'Failed' }).catch(() => {});
      }
    } else {
      externas.push(`${request.method} ${request.url}`);
      await enviar('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' }).catch(() => {});
    }
  }

  await enviar('Page.enable');
  await enviar('Runtime.enable');
  await enviar('Network.enable');
  await enviar('Fetch.enable', { patterns: [{ urlPattern: '*', requestStage: 'Request' }] });
  await enviar('Emulation.setDeviceMetricsOverride', {
    ...VENTANA,
    deviceScaleFactor: 2,
    mobile: true,
  });
  const clave = `sb-${entorno.ref}-auth-token`;
  for (const source of [SCRIPT_AREA_SEGURA, SCRIPT_SIN_WEBSOCKET, scriptSesion(clave, crearSesionFalsa())]) {
    await enviar('Page.addScriptToEvaluateOnNewDocument', { source });
  }

  const evaluar = async (expresion) => {
    const r = await enviar('Runtime.evaluate', {
      expression: expresion,
      returnByValue: true,
      awaitPromise: true,
    });
    if (r.exceptionDetails) {
      throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    }
    return r.result.value;
  };

  const pagina = {
    evaluar,
    excepciones,
    async ir(url) {
      await enviar('Page.navigate', { url });
    },
    // El estilo se agrega en cada documento nuevo, también en el que carga la próxima navegación.
    async inyectarEstilo(css) {
      await enviar('Page.addScriptToEvaluateOnNewDocument', {
        source: `document.addEventListener('DOMContentLoaded', () => {
          const s = document.createElement('style');
          s.textContent = ${JSON.stringify(css)};
          document.documentElement.appendChild(s);
        });`,
      });
    },
    // Intentos de WebSocket que la página hizo (todos quedan bloqueados por el reemplazo de WebSocket).
    async intentosWebSocket() {
      return evaluar('window.__intentosWebSocket ?? []').catch(() => []);
    },
    // Falla si la app pidió algo a un host sin simular, abrió un WebSocket real o intentó
    // abrir uno hacia un host que no es Supabase. El Realtime de Supabase se bloquea sin fallar.
    async exigirSinPeticionesExternas() {
      const intentos = await pagina.intentosWebSocket();
      const ajenos = intentos.filter((url) => new URL(url).host !== entorno.host);
      if (externas.length > 0) {
        throw new Error(`Petición a un host sin simular: ${externas.join('; ')}`);
      }
      if (websockets.length > 0) {
        throw new Error(`Se abrió un WebSocket real: ${websockets.join('; ')}`);
      }
      if (ajenos.length > 0) {
        throw new Error(`Se intentó abrir un WebSocket a un host sin simular: ${ajenos.join('; ')}`);
      }
    },
    async cerrar() {
      quitarOyente();
      supabase.liberar();
      await cdp.enviar('Target.closeTarget', { targetId }).catch(() => {});
    },
  };
  return pagina;
}
