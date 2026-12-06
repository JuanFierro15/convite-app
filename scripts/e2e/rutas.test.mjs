import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { RAIZ } from './entorno.mjs';
import {
  RUTAS_CUBIERTAS,
  RUTAS_EXCLUIDAS,
  clasificadasSinRuta,
  exigirRutasClasificadas,
  extraerRutas,
  leerRutas,
  rutasSinClasificar,
  urlDeRuta,
} from './rutas.mjs';

const ARCHIVO_RUTAS = join(RAIZ, 'src', 'app', 'app.routes.ts');

test('cada path de app.routes.ts está en las cubiertas o en las excluidas', () => {
  const rutas = leerRutas(ARCHIVO_RUTAS);
  assert.ok(rutas.length >= 22, `se esperaban al menos 22 paths y hay ${rutas.length}`);
  assert.deepEqual(rutasSinClasificar(rutas), []);
  assert.doesNotThrow(() => exigirRutasClasificadas(rutas));
});

test('las listas no guardan rutas que ya no existen en app.routes.ts', () => {
  assert.deepEqual(clasificadasSinRuta(leerRutas(ARCHIVO_RUTAS)), []);
});

test('hay 18 rutas cubiertas, sin repetidas ni cruzadas con las excluidas', () => {
  assert.equal(RUTAS_CUBIERTAS.length, 18);
  assert.equal(new Set(RUTAS_CUBIERTAS).size, 18);
  for (const ruta of RUTAS_CUBIERTAS) {
    assert.ok(!(ruta in RUTAS_EXCLUIDAS), `'${ruta}' está en las dos listas`);
  }
  for (const [ruta, motivo] of Object.entries(RUTAS_EXCLUIDAS)) {
    assert.ok(motivo.length > 0, `la exclusión '${ruta}' no tiene motivo`);
  }
});

test('una ruta nueva sin clasificar hace fallar la prueba y se nombra', () => {
  const conRutaFalsa = leerRutas(ARCHIVO_RUTAS).concat('eventos/:id/ruta-nueva-falsa');
  assert.deepEqual(rutasSinClasificar(conRutaFalsa), ['eventos/:id/ruta-nueva-falsa']);
  assert.throws(() => exigirRutasClasificadas(conRutaFalsa), {
    name: 'Error',
    message: /Rutas sin clasificar en scripts\/e2e\/rutas\.mjs: 'eventos\/:id\/ruta-nueva-falsa'/,
  });
});

test('extraerRutas lee solo los path de las rutas, también desde un texto cualquiera', () => {
  const texto = `
    export const routes = [
      { path: '', redirectTo: 'eventos' },
      { path: 'a/:id', loadComponent: () => import('./a') },
      { path: "con/comillas-dobles" },
      { path: \`con/plantilla\` },
      { redirectTo: 'no-es-un-path' },
    ];
  `;
  assert.deepEqual(extraerRutas(texto), ['', 'a/:id', 'con/comillas-dobles', 'con/plantilla']);
});

test('urlDeRuta reemplaza todos los parámetros con ids inventados', () => {
  assert.equal(
    urlDeRuta('eventos/:id/presupuesto/gastos/:expenseId'),
    '/eventos/22222222-2222-4222-8222-222222222222/presupuesto/gastos/44444444-4444-4444-8444-444444444444',
  );
  assert.equal(urlDeRuta('i/:code/regalos'), '/i/CODIGOEJEMPLO/regalos');
  assert.equal(urlDeRuta('eventos'), '/eventos');
  for (const ruta of RUTAS_CUBIERTAS) {
    assert.ok(!urlDeRuta(ruta).includes(':'), `queda un parámetro sin reemplazar en '${ruta}'`);
  }
});
