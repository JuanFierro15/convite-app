import { TestBed } from '@angular/core/testing';
import {
  RealtimeService,
  RealtimeTable,
  RealtimeWatchOptions,
} from '../../app/core/realtime/realtime.service';
import { SupabaseService as AppSupabaseService } from '../../app/core/supabase/supabase.service';
import type { DemoChange, DemoChangeListener } from '../index';
import { MINIMAL_IDS as IDS } from '../minimal-seed';
import { DemoSetup, setUpDemo } from '../testing/demo-client';
import { DemoChannel, DemoChannelOptions } from './demo-channel';
import { DEMO_SERVER } from './demo-runtime';
import { SupabaseService } from './supabase.service';

const DEBOUNCE_MS = 300;
const NEW_ID = '00000000-0000-4000-8099-000000000001';

describe('Realtime de la app con el servidor de la demo', () => {
  let setup: DemoSetup;
  let realtime: RealtimeService;
  /** Oyentes que el canal dejó puestos en el servidor. */
  let listeners: Set<DemoChangeListener>;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    localStorage.clear();
    setup = setUpDemo();
    listeners = new Set();
    const { server } = setup;
    const counted: typeof server = {
      ...server,
      onChange: (listener) => {
        listeners.add(listener);
        const stop = server.onChange(listener);
        return () => {
          listeners.delete(listener);
          stop();
        };
      },
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: DEMO_SERVER, useValue: counted },
        { provide: AppSupabaseService, useExisting: SupabaseService },
      ],
    });
    realtime = TestBed.inject(RealtimeService);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  /** Empieza a mirar y devuelve cuántas recargas causó cada paso. */
  function watch(eventId: string, tables: RealtimeTable[], options?: RealtimeWatchOptions) {
    const onChange = vi.fn();
    const stop = realtime.watch(eventId, tables, onChange, undefined, options);
    return {
      stop,
      reloads: () => {
        vi.advanceTimersByTime(DEBOUNCE_MS);
        const count = onChange.mock.calls.length;
        onChange.mockClear();
        return count;
      },
    };
  }

  async function insertGift(event_id: string, id = NEW_ID): Promise<void> {
    const { error } = await setup.client
      .from('gifts')
      .insert({ id, event_id, name: 'Regalo Nuevo' })
      .select()
      .single();
    expect(error).toBeNull();
  }

  async function renameGift(id: string): Promise<void> {
    const { error } = await setup.client
      .from('gifts')
      .update({ name: 'Otro nombre' })
      .eq('id', id)
      .select()
      .single();
    expect(error).toBeNull();
  }

  async function removeGift(id: string): Promise<void> {
    const { error } = await setup.client.from('gifts').delete().eq('id', id);
    expect(error).toBeNull();
  }

  async function renameEvent(id: string): Promise<void> {
    const { error } = await setup.client
      .from('events')
      .update({ name: 'Otro nombre' })
      .eq('id', id)
      .select()
      .single();
    expect(error).toBeNull();
  }

  function announce(change: DemoChange): void {
    for (const listener of [...listeners]) {
      listener(change);
    }
  }

  function changeStorage(key: string | null): void {
    window.dispatchEvent(new StorageEvent('storage', { key }));
  }

  it('recarga al insertar, cambiar y borrar una fila del evento que mira', async () => {
    const screen = watch(IDS.event, ['tasks', 'gifts']);
    expect(screen.reloads()).toBe(0);
    await insertGift(IDS.event);
    expect(screen.reloads()).toBe(1);
    await renameGift(NEW_ID);
    expect(screen.reloads()).toBe(1);
    await renameGift(IDS.gift.suggestion);
    expect(screen.reloads()).toBe(1);
    await removeGift(NEW_ID);
    expect(screen.reloads()).toBe(1);
  });

  it('no recarga por otro evento ni por otra tabla', async () => {
    const otherEvent = watch(IDS.otherEvent, ['gifts', 'events']);
    const otherTable = watch(IDS.event, ['tasks', 'guests']);
    await insertGift(IDS.event);
    await renameGift(NEW_ID);
    await renameEvent(IDS.event);
    expect(otherEvent.reloads()).toBe(0);
    await removeGift(NEW_ID);
    expect(otherTable.reloads()).toBe(0);
  });

  it('recarga al cambiar el propio evento, que se filtra por id', async () => {
    const screen = watch(IDS.event, ['events']);
    await renameEvent(IDS.event);
    expect(screen.reloads()).toBe(1);
    await renameEvent(IDS.otherEvent);
    expect(screen.reloads()).toBe(0);
  });

  it('un borrado llega con el id de la fila y respeta isRelevantDelete', async () => {
    const isRelevantDelete = vi.fn(
      (_table: RealtimeTable, id: string) => id === IDS.gift.suggestion,
    );
    const screen = watch(IDS.event, ['gifts'], { isRelevantDelete });
    await insertGift(IDS.otherEvent);
    await removeGift(NEW_ID);
    expect(isRelevantDelete.mock.calls).toEqual([['gifts', NEW_ID]]);
    expect(screen.reloads()).toBe(0);
    await removeGift(IDS.gift.suggestion);
    expect(isRelevantDelete).toHaveBeenLastCalledWith('gifts', IDS.gift.suggestion);
    expect(screen.reloads()).toBe(1);
  });

  it('borrar el evento avisa solo a quien lo mira', () => {
    // La app todavía no borra eventos: el aviso se emite como lo haría el servidor.
    const screen = watch(IDS.event, ['events']);
    const other = watch(IDS.otherEvent, ['events']);
    announce({ table: 'events', type: 'DELETE', id: IDS.event, eventId: IDS.event });
    expect(screen.reloads()).toBe(1);
    expect(other.reloads()).toBe(0);
  });

  it('la segunda pantalla sigue recibiendo avisos cuando se quita la primera', async () => {
    const first = watch(IDS.event, ['gifts']);
    const second = watch(IDS.event, ['gifts']);
    first.stop();
    await insertGift(IDS.event);
    changeStorage('convite.demo');
    expect(first.reloads()).toBe(0);
    expect(second.reloads()).toBe(1);
  });

  it('un cambio en otra pestaña recarga todas las pantallas, y se puede repetir', () => {
    const screens = [watch(IDS.event, ['gifts']), watch(IDS.otherEvent, ['events'])];
    for (const key of ['convite.demo', null, 'convite.demo']) {
      changeStorage(key);
      expect(screens.map((screen) => screen.reloads())).toEqual([1, 1]);
    }
  });

  it('el cambio de otra pestaña recarga aunque la pantalla filtre los borrados', () => {
    const screen = watch(IDS.event, ['gifts'], { isRelevantDelete: () => false });
    changeStorage('convite.demo');
    expect(screen.reloads()).toBe(1);
  });

  it('otra clave del almacenamiento no recarga', () => {
    const screen = watch(IDS.event, ['gifts']);
    for (const key of ['convite.lastUser', 'convite.demo.otra', '']) {
      changeStorage(key);
      expect(screen.reloads()).toBe(0);
    }
  });

  it('al quitar el canal no deja oyentes en el servidor ni en la ventana', () => {
    const added = vi.spyOn(window, 'addEventListener');
    const removed = vi.spyOn(window, 'removeEventListener');
    const ofStorage = (spy: typeof added | typeof removed) =>
      spy.mock.calls.filter(([type]) => type === 'storage').map(([, listener]) => listener);
    const screens = [watch(IDS.event, ['gifts', 'events']), watch(IDS.event, ['tasks'])];
    expect(listeners.size).toBe(2);
    expect(ofStorage(added)).toHaveLength(2);
    for (const screen of screens) {
      screen.stop();
    }
    expect(listeners.size).toBe(0);
    expect(ofStorage(removed)).toEqual(ofStorage(added));
  });
});

describe('Canal simulado', () => {
  let setup: DemoSetup;
  let channel: DemoChannel;
  const inserts: DemoChannelOptions = {
    event: 'INSERT',
    schema: 'public',
    table: 'gifts',
    filter: `event_id=eq.${IDS.event}`,
  };

  beforeEach(() => {
    setup = setUpDemo();
    channel = new DemoChannel(setup.server);
  });

  afterEach(() => channel.close());

  async function addGift(): Promise<void> {
    const { error } = await setup.client
      .from('gifts')
      .insert([{ event_id: IDS.event, name: 'Regalo Nuevo', sort_order: 9 }]);
    expect(error).toBeNull();
  }

  it('avisa SUBSCRIBED una vez y no entrega nada antes de suscribirse', async () => {
    const received = vi.fn();
    const status = vi.fn();
    channel.on('postgres_changes', inserts, received);
    await addGift();
    expect(received).not.toHaveBeenCalled();
    expect(channel.subscribe(status)).toBe(channel);
    expect(status.mock.calls).toEqual([['SUBSCRIBED']]);
    await addGift();
    // Solo un borrado trae `old`.
    expect(received.mock.calls).toEqual([[{}]]);
  });

  it('cada tipo de aviso llega solo a quien lo pidió', async () => {
    const received: string[] = [];
    channel
      .on('postgres_changes', inserts, () => received.push('INSERT'))
      .on('postgres_changes', { ...inserts, event: 'UPDATE' }, () => received.push('UPDATE'))
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'gifts' }, (payload) =>
        received.push(`DELETE ${payload.old?.id}`),
      )
      .subscribe();
    await addGift();
    await setup.client
      .from('gifts')
      .update({ name: 'Otro nombre' })
      .eq('id', IDS.gift.free)
      .select()
      .single();
    await setup.client.from('gifts').delete().eq('id', IDS.gift.suggestion);
    expect(received).toEqual(['INSERT', 'UPDATE', `DELETE ${IDS.gift.suggestion}`]);
  });

  it('el cambio de otra pestaña llega sin id, también a quien solo mira borrados', () => {
    const received = vi.fn();
    channel
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'gifts' }, received)
      .subscribe();
    window.dispatchEvent(new StorageEvent('storage', { key: 'convite.demo' }));
    expect(received.mock.calls).toEqual([[{}]]);
  });

  it('si un aviso quita el canal, los que faltaban ya no llegan', async () => {
    const received: string[] = [];
    channel
      .on('postgres_changes', inserts, () => {
        received.push('primero');
        channel.close();
      })
      .on('postgres_changes', inserts, () => received.push('segundo'))
      .subscribe();
    await addGift();
    expect(received).toEqual(['primero']);
  });

  it('no se puede suscribir dos veces ni después de quitarlo', async () => {
    const received = vi.fn();
    channel.on('postgres_changes', inserts, received).subscribe();
    expect(() => channel.subscribe()).toThrow('el canal ya se usó');
    channel.close();
    channel.close();
    expect(() => channel.subscribe()).toThrow('el canal ya se usó');
    await addGift();
    expect(received).not.toHaveBeenCalled();
  });

  const unexpected: Record<string, Partial<DemoChannelOptions>> = {
    'sin filtro': { filter: undefined },
    'con filtro vacío': { filter: '' },
    'sin el evento': { filter: 'event_id=eq.' },
    'con otra columna': { filter: `id=eq.${IDS.event}` },
    'con otro operador': { filter: `event_id=neq.${IDS.event}` },
    'con otro separador': { filter: `event_id=eqX${IDS.event}` },
    'con una lista': { filter: `event_id=in.(${IDS.event})` },
    'con dos condiciones': { filter: `event_id=eq.${IDS.event},name=eq.x` },
    'con algo antes': { filter: `x.event_id=eq.${IDS.event}` },
    'de events con la columna de las otras tablas': { table: 'events' },
    'de un borrado': { event: 'DELETE' },
    'de todos los tipos': { event: '*' },
    'de otro esquema': { schema: 'auth' },
    'de un borrado en otro esquema': { schema: 'auth', event: 'DELETE', filter: undefined },
  };
  for (const [name, options] of Object.entries(unexpected)) {
    it(`lanza un error con un filtro ${name}`, () => {
      expect(() =>
        channel.on('postgres_changes', { ...inserts, ...options }, () => undefined),
      ).toThrow('canal no previsto');
    });
  }

  it('lanza un error con algo que no son cambios de la base', () => {
    expect(() => channel.on('broadcast', inserts, () => undefined)).toThrow('canal no previsto');
  });
});
