// Clasificación de las rutas de src/app/app.routes.ts para la prueba del área segura.
// Una ruta nueva debe agregarse a una de las dos listas; si no, la prueba falla.
import { readFileSync } from 'node:fs';

// Rutas cuya vista tiene `ion-header`: se mide el encabezado de cada una.
export const RUTAS_CUBIERTAS = [
  'eventos',
  'eventos/nuevo',
  'eventos/:id/editar',
  'eventos/:id/panel',
  'eventos/:id/llegadas',
  'eventos/:id/invitaciones',
  'eventos/:id/invitaciones/envio',
  'eventos/:id/invitaciones/recordatorios',
  'eventos/:id/invitaciones/:invitationId',
  'eventos/:id/respuestas',
  'eventos/:id/regalos',
  'eventos/:id/presupuesto',
  'eventos/:id/presupuesto/categorias',
  'eventos/:id/presupuesto/gastos/:expenseId',
  'eventos/:id/perfiles',
  'eventos/:id/tareas',
  'eventos/:id/galeria',
  'i/:code/regalos',
];

// Rutas que no se miden, con el motivo.
export const RUTAS_EXCLUIDAS = {
  '': 'redirige a eventos; no tiene vista',
  '**': 'redirige a eventos; no tiene vista',
  login: 'la pantalla de ingreso no tiene ion-header',
  'i/:code': 'la invitación del invitado no tiene ion-header',
};

export function extraerRutas(textoRutas) {
  return [...textoRutas.matchAll(/\bpath:\s*(['"`])([^'"`]*)\1/g)].map((m) => m[2]);
}

export function leerRutas(archivo) {
  return extraerRutas(readFileSync(archivo, 'utf8'));
}

// Devuelve las rutas que no están ni en las cubiertas ni en las excluidas.
export function rutasSinClasificar(
  rutas,
  cubiertas = RUTAS_CUBIERTAS,
  excluidas = Object.keys(RUTAS_EXCLUIDAS),
) {
  const conocidas = new Set([...cubiertas, ...excluidas]);
  return rutas.filter((ruta) => !conocidas.has(ruta));
}

// Devuelve las rutas clasificadas que ya no existen en app.routes.ts.
export function clasificadasSinRuta(
  rutas,
  cubiertas = RUTAS_CUBIERTAS,
  excluidas = Object.keys(RUTAS_EXCLUIDAS),
) {
  const existentes = new Set(rutas);
  return [...cubiertas, ...excluidas].filter((ruta) => !existentes.has(ruta));
}

export function exigirRutasClasificadas(rutas) {
  const sinClasificar = rutasSinClasificar(rutas);
  if (sinClasificar.length > 0) {
    throw new Error(
      `Rutas sin clasificar en scripts/e2e/rutas.mjs: ${sinClasificar
        .map((r) => `'${r}'`)
        .join(', ')}. Agrégalas a RUTAS_CUBIERTAS (si su vista tiene ion-header) o a RUTAS_EXCLUIDAS con el motivo.`,
    );
  }
}

export const IDS = {
  usuario: '11111111-1111-4111-8111-111111111111',
  evento: '22222222-2222-4222-8222-222222222222',
  invitacion: '33333333-3333-4333-8333-333333333333',
  gasto: '44444444-4444-4444-8444-444444444444',
  codigo: 'CODIGOEJEMPLO',
};

export function urlDeRuta(ruta) {
  return (
    '/' +
    ruta
      .replace(':id', IDS.evento)
      .replace(':invitationId', IDS.invitacion)
      .replace(':expenseId', IDS.gasto)
      .replace(':code', IDS.codigo)
  );
}
