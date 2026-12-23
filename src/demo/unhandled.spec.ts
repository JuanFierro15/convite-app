import { DEMO_ORIGIN } from './index';
import { MINIMAL_IDS as IDS } from './minimal-seed';
import { DemoSetup, NOW, setUpDemo } from './testing/demo-client';

const EVENT = `event_id=eq.${IDS.event}`;
const GIFT = `id=eq.${IDS.gift.suggestion}`;
const RETURN_ROWS = { Prefer: 'return=representation' };

interface Call {
  url: string;
  method?: string;
  headers?: Record<string, string>;
  body?: unknown;
  /** Ruta que debe recibir onUnhandled, si no es la de la dirección. */
  path?: string;
}

function rest(path: string, call: Omit<Call, 'url'> = {}): Call {
  return { url: `${DEMO_ORIGIN}/rest/v1/${path}`, ...call };
}

const newGift = { event_id: IDS.event, name: 'Regalo Nuevo', kind: 'suggestion' };

const UNHANDLED: Record<string, Call> = {
  'tabla que no existe': rest(`otra?select=*&${EVENT}`),
  'tabla teams': rest('teams?select=*'),
  'tabla con el nombre de una propiedad de los objetos': rest('constructor?select=*'),
  'RPC que no existe': rest('rpc/get_invitation2', { method: 'POST', body: { p_code: 'X' } }),
  'método PUT': rest(`gifts?${GIFT}&select=*`, { method: 'PUT', body: newGift }),
  'método HEAD': rest(`gifts?select=*&${GIFT}`, { method: 'HEAD' }),
  'origen que solo empieza igual': {
    url: `https://demo.invalid.otro.test/rest/v1/tasks?select=*&${EVENT}`,
    path: '/rest/v1/tasks',
  },
  'origen con el de la demo como usuario': {
    url: `https://demo.invalid@otro.test/rest/v1/tasks?select=*&${EVENT}`,
    path: '/rest/v1/tasks',
  },
  'origen sin cifrar': {
    url: `http://demo.invalid/rest/v1/tasks?select=*&${EVENT}`,
    path: '/rest/v1/tasks',
  },
  'dirección con fragmento': rest(`tasks?select=*&${EVENT}#x`),
  'filtro neq': rest(`tasks?select=*&event_id=neq.${IDS.event}`),
  'filtro is.null en otra columna': rest(`expenses?select=id,description,amount_cop&${EVENT}&note=is.null`),
  'filtro por una columna que la app no usa': rest(`tasks?select=*&${EVENT}&title=eq.x`),
  'filtro repetido': rest(`tasks?select=*&${EVENT}&event_id=eq.${IDS.otherEvent}`),
  'lectura sin el filtro que manda la app': rest('tasks?select=*'),
  limit: rest(`tasks?select=*&${EVENT}&limit=1`),
  'orden que la app no pide': rest(`tasks?select=*&${EVENT}&order=due_date.asc`),
  'lectura con lista de columnas': rest(`tasks?select=*&${EVENT}&columns="title"`),
  'borrado con cuerpo': rest(`gifts?${GIFT}`, { method: 'DELETE', body: { name: 'Otro' } }),
  'columna que no existe junto a un valor mal escrito': rest('gifts?id=eq.malo&select=*', {
    method: 'PATCH',
    headers: RETURN_ROWS,
    body: { name: 'Otro', precio: 1 },
  }),
  'columnas repetidas en una escritura de una sola fila': rest(`gifts?${GIFT}&select=*&columns="name"`, {
    method: 'PATCH',
    headers: RETURN_ROWS,
    body: { name: 'Otro' },
  }),
  'lectura sin select': rest(`tasks?${EVENT}`),
  'select con una columna que no existe': rest(`gifts?select=name,precio&${EVENT}`),
  'select con una relación de más': rest(`invitations?select=*,guests(*),gifts(*)&${EVENT}`),
  'ruta con dos puntos': rest(`events/../guests?select=event_id,rsvp`),
  'ruta que termina en barra': rest('events/?select=*&order=starts_at.asc'),
  'ruta con la tabla codificada': rest(`%74asks?select=*&${EVENT}`),
  'otro esquema': rest(`tasks?select=*&${EVENT}`, { headers: { 'Accept-Profile': 'private' } }),
  'escritura en otro esquema': rest(`gifts?${GIFT}`, {
    method: 'DELETE',
    headers: { 'Content-Profile': 'private' },
  }),
  'otro formato de respuesta': rest(`tasks?select=*&${EVENT}`, { headers: { Accept: 'text/csv' } }),
  'conteo de filas': rest(`tasks?select=*&${EVENT}`, { headers: { Prefer: 'count=exact' } }),
  'cuerpo con una columna que no existe': rest(`gifts?${GIFT}&select=*`, {
    method: 'PATCH',
    headers: RETURN_ROWS,
    body: { name: 'Otro', precio: 1 },
  }),
  'cuerpo con una columna que la app no escribe': rest(`gifts?${GIFT}&select=*`, {
    method: 'PATCH',
    headers: RETURN_ROWS,
    body: { name: 'Otro', created_at: '2026-01-01T00:00:00Z' },
  }),
  'cuerpo con un texto donde va un número': rest(`gifts?${GIFT}&select=*`, {
    method: 'PATCH',
    headers: RETURN_ROWS,
    body: { max_reservations: '2' },
  }),
  'cuerpo con un número donde va un texto': rest(`gifts?${GIFT}&select=*`, {
    method: 'PATCH',
    headers: RETURN_ROWS,
    body: { name: 5 },
  }),
  'cuerpo vacío': rest(`gifts?${GIFT}&select=*`, {
    method: 'PATCH',
    headers: RETURN_ROWS,
    body: {},
  }),
  'cuerpo que no es un objeto': rest(`gifts?${GIFT}&select=*`, {
    method: 'PATCH',
    headers: RETURN_ROWS,
    body: 'texto',
  }),
  'cuerpo nulo': rest(`gifts?${GIFT}&select=*`, {
    method: 'PATCH',
    headers: RETURN_ROWS,
    body: null,
  }),
  'escritura sin cuerpo': rest(`gifts?${GIFT}&select=*`, { method: 'PATCH', headers: RETURN_ROWS }),
  'inserción de varias filas donde la app manda una': rest('gifts?select=*', {
    method: 'POST',
    headers: RETURN_ROWS,
    body: [newGift],
  }),
  'inserción de una fila donde la app manda una lista': rest('gifts', { method: 'POST', body: newGift }),
  'inserción con columnas distintas a las del cuerpo': rest('gifts?columns="event_id","name"', {
    method: 'POST',
    body: [newGift],
  }),
  'inserción sin la lista de columnas': rest('gifts', { method: 'POST', body: [newGift] }),
  'on_conflict por otra columna': rest('event_budgets?on_conflict=budget_cop', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates' },
    body: { event_id: IDS.event, budget_cop: 1 },
  }),
  'on_conflict que ignora los repetidos': rest('event_budgets?on_conflict=event_id', {
    method: 'POST',
    headers: { Prefer: 'resolution=ignore-duplicates' },
    body: { event_id: IDS.event, budget_cop: 1 },
  }),
  'insertar en event_photos': rest('event_photos', {
    method: 'POST',
    body: { id: IDS.photo.newer, event_id: IDS.event, width: 1, height: 1 },
  }),
  'borrar un evento': rest(`events?id=eq.${IDS.event}`, { method: 'DELETE' }),
  'update sin filtro': rest('gifts?select=*', {
    method: 'PATCH',
    headers: RETURN_ROWS,
    body: { name: 'Otro' },
  }),
  'delete sin filtro': rest('gifts', { method: 'DELETE' }),
  'subir un archivo': {
    url: `${DEMO_ORIGIN}/storage/v1/object/event-photos/${IDS.event}/${IDS.photo.newer}.jpg`,
    method: 'POST',
    body: 'imagen',
  },
  'descargar con transformación': {
    url: `${DEMO_ORIGIN}/storage/v1/object/event-photos/${IDS.event}/${IDS.photo.newer}.jpg?width=10`,
  },
  'otro bucket': { url: `${DEMO_ORIGIN}/storage/v1/object/otro/x.jpg` },
  // Quitando el largo del bucket de la demo, queda la ruta de una foto que sí existe.
  'otro bucket que empieza igual': {
    url: `${DEMO_ORIGIN}/storage/v1/object/event-photosX${IDS.event}/${IDS.photo.newer}.jpg`,
  },
  'borrar fotos de otro bucket': {
    url: `${DEMO_ORIGIN}/storage/v1/object/otro`,
    method: 'DELETE',
    body: { prefixes: ['x.jpg'] },
  },
  'mandar los nombres de las fotos con otro método': {
    url: `${DEMO_ORIGIN}/storage/v1/object/event-photos`,
    method: 'POST',
    body: { prefixes: [`${IDS.event}/${IDS.photo.newer}.jpg`] },
  },
  'borrar fotos con una consulta': {
    url: `${DEMO_ORIGIN}/storage/v1/object/event-photos?x=1`,
    method: 'DELETE',
    body: { prefixes: [`${IDS.event}/${IDS.photo.newer}.jpg`] },
  },
  'borrar una foto por su ruta': {
    url: `${DEMO_ORIGIN}/storage/v1/object/event-photos/${IDS.event}/${IDS.photo.newer}.jpg`,
    method: 'DELETE',
  },
  'borrar fotos sin la lista de nombres': {
    url: `${DEMO_ORIGIN}/storage/v1/object/event-photos`,
    method: 'DELETE',
    body: { prefixes: 'x.jpg' },
  },
  'borrar fotos con un campo de más': {
    url: `${DEMO_ORIGIN}/storage/v1/object/event-photos`,
    method: 'DELETE',
    body: { prefixes: [`${IDS.event}/${IDS.photo.newer}.jpg`], otro: 1 },
  },
  'descargar una foto sin nombre': { url: `${DEMO_ORIGIN}/storage/v1/object/event-photos/` },
  'borrar fotos con un nombre que no es texto': {
    url: `${DEMO_ORIGIN}/storage/v1/object/event-photos`,
    method: 'DELETE',
    body: { prefixes: [1] },
  },
  'borrar fotos con un cuerpo nulo': {
    url: `${DEMO_ORIGIN}/storage/v1/object/event-photos`,
    method: 'DELETE',
    body: null,
  },
  'crear una cuenta': {
    url: `${DEMO_ORIGIN}/auth/v1/signup`,
    method: 'POST',
    body: { email: 'otra@convite.test', password: 'x' },
  },
  'cambiar el usuario': { url: `${DEMO_ORIGIN}/auth/v1/user`, method: 'PUT', body: {} },
  'leer el usuario con una consulta': { url: `${DEMO_ORIGIN}/auth/v1/user?x=1` },
  'salir con otro alcance': { url: `${DEMO_ORIGIN}/auth/v1/logout?scope=local`, method: 'POST' },
  'dirección sin origen': { url: '/x/http://y/z', path: '/x/http://y/z' },
  'origen en mayúsculas': { url: 'HTTPS://otro.test/a', path: '/a' },
  'origen sin ruta': { url: 'https://otro.test', path: '' },
  'origen vacío': { url: 'https:///a', path: '/a' },
  'entrar con un cuerpo que no es un objeto': {
    url: `${DEMO_ORIGIN}/auth/v1/token?grant_type=password`,
    method: 'POST',
    body: [],
  },
  'otra forma de entrar': {
    url: `${DEMO_ORIGIN}/auth/v1/token?grant_type=id_token`,
    method: 'POST',
    body: {},
  },
  'otra ruta de la demo': { url: `${DEMO_ORIGIN}/functions/v1/algo`, method: 'POST', body: {} },
};

describe('Llamadas no previstas', () => {
  let setup: DemoSetup;
  let errors: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    setup = setUpDemo();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  async function expectUnhandled(call: Call): Promise<void> {
    const before = setup.storage.text;
    const { url, method = 'GET', headers, body } = call;
    const response = await setup.server.fetch(url, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const path = call.path ?? url.slice(DEMO_ORIGIN.length).split(/[?#]/)[0];
    expect(response.status).toBe(501);
    expect(await response.json()).toEqual({
      code: 'DEMO_NO_PREVISTO',
      details: null,
      hint: null,
      message: 'La demo no atiende esta llamada.',
    });
    expect(setup.unhandled).toEqual([{ method, path }]);
    expect(errors).toHaveBeenCalledExactlyOnceWith('Demo: llamada no prevista', method, path);
    expect(setup.storage.text).toBe(before);
    expect(setup.changes).toEqual([]);
  }

  for (const [name, call] of Object.entries(UNHANDLED)) {
    it(name, () => expectUnhandled(call));
  }

  it('RPC que sí existe (cambia cuando el bloque d1r agregue las RPC)', () =>
    expectUnhandled(rest('rpc/get_invitation', { method: 'POST', body: { p_code: 'AAAAAAAAA2' } })));

  it('cuerpo que no es JSON', async () => {
    const response = await setup.server.fetch(`${DEMO_ORIGIN}/rest/v1/gifts?${GIFT}&select=*`, {
      method: 'PATCH',
      headers: RETURN_ROWS,
      body: '{"name":',
    });
    expect(response.status).toBe(501);
  });

  it('un Request, aunque su dirección se atienda como texto', async () => {
    const url = `${DEMO_ORIGIN}/rest/v1/tasks?select=*&${EVENT}`;
    expect((await setup.server.fetch(url)).status).toBe(200);
    for (const method of ['GET', 'DELETE']) {
      const response = await setup.server.fetch(new Request(url, { method }));
      expect(response.status).toBe(501);
    }
    expect(setup.unhandled).toEqual([
      { method: 'GET', path: '/rest/v1/tasks' },
      { method: 'DELETE', path: '/rest/v1/tasks' },
    ]);
  });

  it('un fallo interno no se disfraza de llamada no prevista', async () => {
    let now = () => NOW;
    setup = setUpDemo({ now: () => now() });
    now = () => {
      throw new Error('fallo del reloj');
    };
    const url = `${DEMO_ORIGIN}/rest/v1/tasks?select=*&${EVENT}`;
    await expect(setup.server.fetch(url)).rejects.toThrow('fallo del reloj');
    expect(setup.unhandled).toEqual([]);
  });

  it('las mismas direcciones base sí se atienden cuando están completas', async () => {
    const url = `${DEMO_ORIGIN}/rest/v1/tasks?select=*&${EVENT}`;
    for (const input of [url, new URL(url)]) {
      const response = await setup.server.fetch(input, { method: 'get' });
      expect(response.status).toBe(200);
      expect(await response.json()).toHaveLength(2);
    }
    expect(setup.unhandled).toEqual([]);
  });

  const LONG = 200_000;
  const long: Record<string, [url: string, status: number, code?: string]> = {
    select: [`tasks?select=${'('.repeat(LONG)}&${EVENT}`, 501, 'DEMO_NO_PREVISTO'],
    'select con comas': [
      `tasks?select=${'a,'.repeat(LONG / 2)}&${EVENT}`,
      501,
      'DEMO_NO_PREVISTO',
    ],
    'nombre de la tabla': [`${'a'.repeat(LONG)}?select=*`, 501, 'DEMO_NO_PREVISTO'],
    'muchos filtros': [
      `tasks?select=*&${'a&'.repeat(LONG / 2)}${EVENT}`,
      501,
      'DEMO_NO_PREVISTO',
    ],
    'valor de un identificador': [
      `tasks?select=*&event_id=eq.${'a'.repeat(LONG)}`,
      400,
      '22P02',
    ],
    'valor de un texto': [
      `invitations?select=id,group_name&${EVENT}&phone=eq.${'%2B'.repeat(LONG / 3)}`,
      200,
    ],
  };
  for (const [name, [path, status, code]] of Object.entries(long)) {
    it(`responde rápido a 200.000 caracteres: ${name}`, async () => {
      const start = performance.now();
      const response = await setup.server.fetch(`${DEMO_ORIGIN}/rest/v1/${path}`);
      expect(performance.now() - start).toBeLessThan(1000);
      expect(response.status).toBe(status);
      expect(((await response.json()) as { code?: string }).code).toBe(code);
    });
  }

  it('responde rápido a un nombre con 200.000 espacios en medio', async () => {
    const start = performance.now();
    const response = await setup.server.fetch(
      `${DEMO_ORIGIN}/rest/v1/expense_categories?id=eq.${IDS.category.food}&select=*`,
      {
        method: 'PATCH',
        headers: RETURN_ROWS,
        body: JSON.stringify({ name: `a${' '.repeat(LONG)}a` }),
      },
    );
    expect(performance.now() - start).toBeLessThan(1000);
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      code: '23514',
      message: expect.stringContaining('"expense_categories_name_length"'),
    });
  });
});
