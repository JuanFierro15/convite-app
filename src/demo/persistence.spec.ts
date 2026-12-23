import { createMinimalSeed } from './index';
import { MINIMAL_IDS as IDS } from './minimal-seed';
import { DemoSetup, FakeStorage, NOW, setUpDemo } from './testing/demo-client';

const NEW_ID = '00000000-0000-4000-8099-000000000001';

function removeGift(setup: DemoSetup, id: string): PromiseLike<{ error: { code: string } | null; status: number }> {
  return setup.client.from('gifts').delete().eq('id', id);
}

async function giftNames(setup: DemoSetup): Promise<string[]> {
  const { data, error } = await setup.client.from('gifts').select('name, kind').eq('event_id', IDS.event);
  expect(error).toBeNull();
  return (data ?? []).map((gift) => gift.name);
}

const ALL_GIFTS = ['Regalo Único', 'Regalo Repetible', 'Regalo Abierto', 'Regalo Sugerido'];

describe('Todo o nada', () => {
  it('si falla la segunda fila de una inserción, no entra ninguna', async () => {
    const setup = setUpDemo();
    const before = setup.storage.text;
    const { error } = await setup.client.from('expense_categories').insert([
      { event_id: IDS.event, name: 'Música', sort_order: 3 },
      { event_id: IDS.event, name: 'Decoración', sort_order: 4 },
    ]);
    expect(error?.code).toBe('23505');
    expect(setup.storage.text).toBe(before);
  });

  it('dos filas de la misma inserción tampoco se pueden repetir entre sí', async () => {
    const setup = setUpDemo();
    const before = setup.storage.text;
    const { error } = await setup.client.from('expense_categories').insert([
      { event_id: IDS.event, name: 'Música', sort_order: 3 },
      { event_id: IDS.event, name: 'música', sort_order: 4 },
    ]);
    expect(error?.code).toBe('23505');
    expect(setup.storage.text).toBe(before);
  });

  it('con el almacenamiento lleno, la operación falla y no cambia nada', async () => {
    const setup = setUpDemo();
    const before = setup.storage.text;
    setup.storage.full = true;
    const { error, status } = await removeGift(setup, IDS.gift.repeatable);
    expect(status).toBe(500);
    expect(error).toMatchObject({ code: '53100', message: 'demo_storage_full' });
    expect(setup.storage.text).toBe(before);
    // Leer sigue funcionando, y al liberar espacio también guardar.
    await expect(giftNames(setup)).resolves.toEqual(ALL_GIFTS);
    setup.storage.full = false;
    expect((await removeGift(setup, IDS.gift.repeatable)).error).toBeNull();
    await expect(giftNames(setup)).resolves.toHaveLength(3);
  });
});

describe('Almacenamiento lleno con la app abierta', () => {
  it('reset falla, no cambia nada y después se puede seguir guardando', async () => {
    const setup = setUpDemo();
    await removeGift(setup, IDS.gift.suggestion);
    const before = setup.storage.text;
    setup.storage.full = true;
    expect(() => setup.server.reset()).toThrow('demo_storage_full');
    expect(setup.storage.text).toBe(before);
    setup.storage.full = false;
    await removeGift(setup, IDS.gift.free);
    expect(setup.storage.state.gifts).toHaveLength(2);
  });

  it('si además desapareció la copia, la operación falla en vez de perderse', async () => {
    const setup = setUpDemo();
    setup.storage.removeItem('convite.demo');
    setup.storage.full = true;
    expect((await removeGift(setup, IDS.gift.suggestion)).error?.code).toBe('53100');
    setup.storage.full = false;
    expect((await removeGift(setup, IDS.gift.suggestion)).error).toBeNull();
    expect(setup.storage.state.gifts).toHaveLength(3);
  });
});

describe('Copia guardada en el navegador', () => {
  it('guarda una sola clave, con versión y el día en Bogotá', () => {
    const { storage } = setUpDemo();
    expect([...storage.values.keys()]).toEqual(['convite.demo']);
    expect(JSON.parse(storage.text)).toEqual({
      version: 1,
      day: '2026-12-22',
      state: createMinimalSeed(NOW),
    });
  });

  it('un servidor nuevo ve los cambios del anterior', async () => {
    const first = setUpDemo();
    await removeGift(first, IDS.gift.suggestion);
    const second = setUpDemo({ storage: first.storage });
    await expect(giftNames(second)).resolves.toEqual(ALL_GIFTS.slice(0, 3));
  });

  it('dos servidores alternan escrituras sin borrar lo del otro', async () => {
    const first = setUpDemo();
    const second = setUpDemo({ storage: first.storage });
    await removeGift(first, IDS.gift.suggestion);
    await removeGift(second, IDS.gift.free);
    await removeGift(first, IDS.gift.repeatable);
    await expect(giftNames(first)).resolves.toEqual(['Regalo Único']);
    await expect(giftNames(second)).resolves.toEqual(['Regalo Único']);
  });

  it('escrituras simultáneas de dos servidores quedan todas', async () => {
    const first = setUpDemo();
    const second = setUpDemo({ storage: first.storage });
    await Promise.all([
      removeGift(first, IDS.gift.suggestion),
      removeGift(second, IDS.gift.free),
      removeGift(first, IDS.gift.repeatable),
      removeGift(second, IDS.gift.unique),
    ]);
    await expect(giftNames(first)).resolves.toEqual([]);
  });

  it('reset vuelve a los datos iniciales y se puede repetir', async () => {
    const setup = setUpDemo();
    const initial = setup.storage.text;
    for (let round = 0; round < 2; round++) {
      await removeGift(setup, IDS.gift.suggestion);
      expect(setup.storage.text).not.toBe(initial);
      setup.server.reset();
      expect(setup.storage.text).toBe(initial);
    }
    setup.server.reset();
    expect(setup.storage.text).toBe(initial);
  });

  it('no se siembra de nuevo con la app abierta al pasar la medianoche', async () => {
    let now = NOW;
    const setup = setUpDemo({ now: () => now });
    now = new Date('2026-12-23T05:00:00.000Z');
    await removeGift(setup, IDS.gift.suggestion);
    await expect(giftNames(setup)).resolves.toHaveLength(3);
    // Guardar no cambia el día de la siembra: al recargar, los datos son nuevos.
    const reloaded = setUpDemo({ storage: setup.storage, now: () => now });
    await expect(giftNames(reloaded)).resolves.toEqual(ALL_GIFTS);
    expect(JSON.parse(setup.storage.text)).toMatchObject({ day: '2026-12-23' });
  });

  it('a la última hora del mismo día en Bogotá conserva los cambios', async () => {
    const first = setUpDemo();
    await removeGift(first, IDS.gift.suggestion);
    const now = () => new Date('2026-12-23T04:59:59.999Z');
    await expect(giftNames(setUpDemo({ storage: first.storage, now }))).resolves.toHaveLength(3);
  });

  type Copy = Record<string, unknown> & { state: Record<string, unknown> };
  const edited = (edit: (copy: Copy) => void) => (text: string) => {
    const copy = JSON.parse(text) as Copy;
    edit(copy);
    return JSON.stringify(copy);
  };
  const damaged: Record<string, (text: string) => string> = {
    'texto vacío': () => '',
    'JSON roto': (text) => text.slice(0, -5),
    'JSON que no es un objeto': () => '[]',
    'otra versión': edited((copy) => (copy['version'] = 2)),
    'sin el día': edited((copy) => delete copy['day']),
    'sin los datos': edited((copy) => delete (copy as Record<string, unknown>)['state']),
    'sin una tabla': edited((copy) => delete copy.state['tasks']),
    'una tabla que no es una lista': edited((copy) => (copy.state['tasks'] = {})),
    'una fila que no es un objeto': edited((copy) => (copy.state['tasks'] = [null])),
    'sin el equipo': edited((copy) => delete copy.state['team']),
    'equipo sin miembros': edited((copy) => (copy.state['team'] = { id: IDS.team })),
    'sin los recursos de las fotos': edited((copy) => delete copy.state['photoAssets']),
  };
  for (const [name, damage] of Object.entries(damaged)) {
    it(`con la copia dañada (${name}) hay datos nuevos, al abrir y con la app abierta`, async () => {
      const setup = setUpDemo();
      const initial = setup.storage.text;
      await removeGift(setup, IDS.gift.suggestion);
      setup.storage.text = damage(setup.storage.text);
      setUpDemo({ storage: setup.storage });
      expect(setup.storage.text).toBe(initial);

      setup.storage.text = damage(initial);
      await expect(giftNames(setup)).resolves.toEqual(ALL_GIFTS);
      expect(setup.storage.text).toBe(initial);
    });
  }

  it('con la copia de otro día hay datos nuevos con las fechas de hoy', async () => {
    const yesterday = setUpDemo({ now: () => new Date('2026-12-22T04:00:00.000Z') });
    await removeGift(yesterday, IDS.gift.suggestion);
    const today = setUpDemo({ storage: yesterday.storage });
    await expect(giftNames(today)).resolves.toEqual(ALL_GIFTS);
    expect(today.storage.state).toEqual(createMinimalSeed(NOW));
  });

  it('si la copia desaparece con la app abierta, se siembra de nuevo', async () => {
    const setup = setUpDemo();
    setup.storage.removeItem('convite.demo');
    await expect(giftNames(setup)).resolves.toEqual(ALL_GIFTS);
  });

  it('no toca las otras claves del almacenamiento', async () => {
    const storage = new FakeStorage();
    storage.values.set('convite.lastUser', 'x');
    storage.values.set('otra', 'y');
    const read = vi.spyOn(storage, 'getItem');
    const written = vi.spyOn(storage, 'setItem');
    const removed = vi.spyOn(storage, 'removeItem');
    const setup = setUpDemo({ storage });
    await removeGift(setup, IDS.gift.suggestion);
    setup.server.reset();
    const keys = [...read.mock.calls, ...written.mock.calls].map(([key]) => key);
    expect(new Set(keys)).toEqual(new Set(['convite.demo']));
    expect(removed).not.toHaveBeenCalled();
    expect(storage.values.get('convite.lastUser')).toBe('x');
    expect(storage.values.get('otra')).toBe('y');
  });
});

describe('Sin almacenamiento', () => {
  const failures: Record<string, (storage: FakeStorage) => void> = {
    'bloqueado del todo': (storage) => {
      storage.blocked = true;
    },
    'que no deja escribir': (storage) => {
      storage.full = true;
    },
    'que no deja leer': (storage) => {
      storage.getItem = () => {
        throw new DOMException('Acceso denegado', 'SecurityError');
      };
    },
  };
  for (const [name, breakStorage] of Object.entries(failures)) {
    it(`funciona en memoria con el almacenamiento ${name}`, async () => {
      const storage = new FakeStorage();
      breakStorage(storage);
      const setup = setUpDemo({ storage });
      expect((await removeGift(setup, IDS.gift.suggestion)).error).toBeNull();
      expect((await removeGift(setup, IDS.gift.free)).error).toBeNull();
      await expect(giftNames(setup)).resolves.toEqual(['Regalo Único', 'Regalo Repetible']);
      expect(setup.changes).toHaveLength(2);
      setup.server.reset();
      await expect(giftNames(setup)).resolves.toEqual(ALL_GIFTS);
      expect(storage.values.size).toBe(0);
    });
  }

  it('en memoria, una operación que falla tampoco cambia nada', async () => {
    const storage = new FakeStorage();
    storage.blocked = true;
    const setup = setUpDemo({ storage });
    const { error } = await setup.client.from('gifts').insert([
      { event_id: IDS.event, name: 'Uno' },
      { event_id: NEW_ID, name: 'Dos' },
    ]);
    expect(error?.code).toBe('23503');
    await expect(giftNames(setup)).resolves.toEqual(ALL_GIFTS);
  });
});
