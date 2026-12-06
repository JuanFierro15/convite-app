// Prueba e2e del área segura: con la barra de estado de Android simulada (40 px) ningún
// encabezado del panel queda debajo de ella. Todo es simulado: sin sesión real ni red real.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import {
  abrirPagina,
  crearSupabaseSimulado,
  encontrarCarpetaBuild,
  iniciarChrome,
  iniciarServidor,
  rutaDeChrome,
} from './entorno.mjs';
import {
  RutaRedirigidaError,
  medirFranja,
  medirRuta,
  verificarEncabezado,
  verificarFranja,
} from './medicion.mjs';
import { RUTAS_CUBIERTAS } from './rutas.mjs';

let servidor;
let chrome;

before(async () => {
  rutaDeChrome();
  encontrarCarpetaBuild();
  servidor = await iniciarServidor();
  chrome = await iniciarChrome();
});

after(async () => {
  // El servidor se cierra aunque Chrome no suelte su perfil: si no, la prueba queda colgada.
  try {
    await chrome?.cerrar();
  } finally {
    await servidor?.cerrar();
  }
});

async function conPagina(opciones, cuerpo) {
  const supabase = crearSupabaseSimulado(opciones);
  const pagina = await abrirPagina({ cdp: chrome.cdp, origen: servidor.origen, supabase });
  try {
    return await cuerpo({ pagina, supabase });
  } finally {
    await pagina.cerrar();
  }
}

describe('encabezado con la barra de estado de 40 px', () => {
  for (const ruta of RUTAS_CUBIERTAS) {
    test(`'${ruta}'`, async () => {
      await conPagina({}, async ({ pagina }) => {
        const medicion = await medirRuta({ pagina, origen: servidor.origen, ruta });
        verificarEncabezado(ruta, medicion);
        assert.deepEqual(pagina.excepciones, [], `excepciones en la página de '${ruta}'`);
      });
    });
  }
});

describe('la prueba detecta lo que debe detectar', () => {
  test('quitar el área segura de una vista hace fallar su ruta y la nombra', async () => {
    await conPagina({}, async ({ pagina }) => {
      await pagina.inyectarEstilo('ion-toolbar { padding-top: 0 !important; }');
      const medicion = await medirRuta({ pagina, origen: servidor.origen, ruta: 'eventos' });
      assert.throws(() => verificarEncabezado('eventos', medicion), {
        name: 'EncabezadoError',
        message: /^Ruta 'eventos': el primer ion-toolbar tiene padding-top de 0px/,
      });
    });
  });

  test('un guardia que redirige hace fallar la ruta pedida y no mide otra vista', async () => {
    await conPagina({ rol: 'helper' }, async ({ pagina }) => {
      await assert.rejects(
        medirRuta({ pagina, origen: servidor.origen, ruta: 'eventos/:id/regalos' }),
        (error) => {
          assert.ok(error instanceof RutaRedirigidaError, `error inesperado: ${error}`);
          assert.match(error.message, /La ruta 'eventos\/:id\/regalos'/);
          assert.match(error.message, /terminó en \/eventos\/[0-9a-f-]+\/panel/);
          return true;
        },
      );
    });
  });

  test('una petición a un host sin simular hace fallar la prueba con su URL', async () => {
    await conPagina({}, async ({ pagina }) => {
      await medirRuta({ pagina, origen: servidor.origen, ruta: 'eventos' });
      await pagina.evaluar(
        `fetch('https://externo.convite.test/dato.json').then(() => 'ok', () => 'bloqueada')`,
      );
      await assert.rejects(pagina.exigirSinPeticionesExternas(), {
        name: 'Error',
        message: /Petición a un host sin simular: GET https:\/\/externo\.convite\.test\/dato\.json/,
      });
    });
  });

  test('un WebSocket a un host que no es Supabase hace fallar la prueba con su URL', async () => {
    await conPagina({}, async ({ pagina }) => {
      await medirRuta({ pagina, origen: servidor.origen, ruta: 'eventos' });
      await pagina.evaluar(`(() => { new WebSocket('wss://realtime.convite.test/socket'); return true; })()`);
      await assert.rejects(pagina.exigirSinPeticionesExternas(), {
        name: 'Error',
        message: /Se intentó abrir un WebSocket a un host sin simular: wss:\/\/realtime\.convite\.test\/socket/,
      });
    });
  });

  test('verificarEncabezado exige el valor límite exacto de 40 px', () => {
    const base = { paddingTop: 40, tituloTop: 40, conTitulo: true };
    assert.doesNotThrow(() => verificarEncabezado('x', base));
    assert.throws(() => verificarEncabezado('x', { ...base, paddingTop: 39.5 }), {
      name: 'EncabezadoError',
      message: /^Ruta 'x': el primer ion-toolbar tiene padding-top de 39\.5px/,
    });
    assert.throws(() => verificarEncabezado('x', { ...base, tituloTop: 39.9 }), {
      name: 'EncabezadoError',
      message: /Ruta 'x': el ion-title empieza a 39\.9px/,
    });
    assert.throws(() => verificarEncabezado('x', { ...base, tituloTop: null }), {
      name: 'EncabezadoError',
      message: /^Ruta 'x': el ion-title empieza a nullpx/,
    });
  });
});

describe('franja de conexión con la barra de estado de 40 px', () => {
  test('el texto baja de la barra y el título queda bajo la franja', async () => {
    await conPagina({}, async ({ pagina, supabase }) => {
      // Una respuesta que tarda más de 4 s marca la conexión como lenta y muestra la franja.
      supabase.retener('tasks');
      await pagina.ir(`${servidor.origen}/eventos/22222222-2222-4222-8222-222222222222/tareas`);
      const franja = await medirFranja({ pagina });
      assert.match(franja.mensaje, /conexión está lenta/);
      verificarFranja(franja);
      supabase.liberar();
      await pagina.exigirSinPeticionesExternas();
    });
  });

  test('verificarFranja falla con el texto bajo la barra o el título bajo la franja', () => {
    const buena = { textoTop: 40, franjaBottom: 70, tituloTop: 70, mensaje: 'x' };
    assert.doesNotThrow(() => verificarFranja(buena));
    assert.throws(() => verificarFranja({ ...buena, textoTop: 8 }), {
      message: /El texto de la franja empieza a 8px/,
    });
    assert.throws(() => verificarFranja({ ...buena, textoTop: 39.9 }), {
      message: /El texto de la franja empieza a 39\.9px/,
    });
    assert.throws(() => verificarFranja({ ...buena, tituloTop: 69 }), {
      message: /El título del encabezado empieza a 69px/,
    });
    assert.throws(() => verificarFranja(null), { message: /dejó de estar visible/ });
  });
});
