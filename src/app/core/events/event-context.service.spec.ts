import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AuthService } from '../auth/auth.service';
import { LOAD_ERROR_MESSAGE } from '../data/errors';
import { EventRow } from '../models/events';
import { InvitationBatchRow } from '../models/invitation-batches';
import { SupabaseService } from '../supabase/supabase.service';
import { ThemeService } from '../theme/theme.service';
import { CONNECTION_ERROR_MESSAGE } from '../utils/messages';
import { EventContextService } from './event-context.service';

function makeEvent(id: string, overrides: Partial<EventRow> = {}): EventRow {
  return {
    id,
    name: `Evento ${id}`,
    event_type: 'other',
    honoree_name: null,
    theme_id: 'baby-shower',
    starts_at: '2026-11-29T15:00:00-05:00',
    rsvp_deadline: '2026-11-15T23:59:59-05:00',
    venue_name: 'Salón Ejemplo',
    venue_address: 'Calle 1 # 2-3',
    city: 'Neiva',
    map_url: null,
    welcome_message: null,
    team_id: 'team-1',
    created_by: 'user-1',
    created_at: '2026-10-01T10:00:00Z',
    updated_at: '2026-10-01T10:00:00Z',
    ...overrides,
  };
}

function makeBatch(
  id: string,
  rsvpDeadline: string,
  createdAt = '2026-10-01T10:00:00Z',
  eventId = 'evt-1',
): InvitationBatchRow {
  return {
    id,
    event_id: eventId,
    name: `Tanda ${id}`,
    rsvp_deadline: rsvpDeadline,
    created_at: createdAt,
  };
}

type MaybePromise<T> = T | Promise<T>;

interface EventResponse {
  data: EventRow | null;
  error: unknown;
}

interface MemberResponse {
  data: { role: string } | null;
  error: unknown;
}

interface BatchesResponse {
  data: InvitationBatchRow[] | null;
  error: unknown;
}

interface QueryMockConfig {
  eventResult: MaybePromise<EventResponse>;
  memberResult: MaybePromise<MemberResponse>;
  batchesResult: MaybePromise<BatchesResponse>;
  throwOn?: 'events' | 'event_members' | 'invitation_batches';
}

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (err: unknown) => void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (err: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function okLoad(
  eventId: string,
  role: string,
  batches: InvitationBatchRow[] = [],
  eventOverrides: Partial<EventRow> = {},
): { eventResult: EventResponse; memberResult: MemberResponse; batchesResult: BatchesResponse } {
  return {
    eventResult: { data: makeEvent(eventId, eventOverrides), error: null },
    memberResult: { data: { role }, error: null },
    batchesResult: { data: batches, error: null },
  };
}

function pendingLoad(): {
  config: QueryMockConfig;
  respond: (responses: {
    eventResult: EventResponse;
    memberResult: MemberResponse;
    batchesResult: BatchesResponse;
  }) => void;
} {
  const event = deferred<EventResponse>();
  const member = deferred<MemberResponse>();
  const batches = deferred<BatchesResponse>();
  return {
    config: {
      eventResult: event.promise,
      memberResult: member.promise,
      batchesResult: batches.promise,
    },
    respond: (responses) => {
      event.resolve(responses.eventResult);
      member.resolve(responses.memberResult);
      batches.resolve(responses.batchesResult);
    },
  };
}

async function flush(): Promise<void> {
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
}

describe('EventContextService', () => {
  let service: EventContextService;
  let mockAuthUser: ReturnType<typeof signal<{ id: string } | null>>;
  let mockTheme: { apply: ReturnType<typeof vi.fn> };
  let mockSupabase: {
    client: {
      auth: { getSession: ReturnType<typeof vi.fn> };
      from: ReturnType<typeof vi.fn>;
    };
  };
  let queryConfigs: QueryMockConfig[];
  let queryIndex: number;
  let activeConfig: QueryMockConfig | null;

  function setupFromResponses(config: QueryMockConfig): void {
    queryConfigs.push(config);
  }

  beforeEach(() => {
    queryConfigs = [];
    queryIndex = 0;
    activeConfig = null;
    mockAuthUser = signal<{ id: string } | null>({ id: 'user-1' });
    mockTheme = { apply: vi.fn() };
    mockSupabase = {
      client: {
        auth: {
          getSession: vi.fn().mockResolvedValue({ data: { session: null } }),
        },
        from: vi.fn().mockImplementation((table: string) => {
          if (table === 'events') {
            activeConfig = queryConfigs[queryIndex] ?? null;
            queryIndex += 1;
            if (!activeConfig) {
              throw new Error('Falta configuración para la consulta de eventos');
            }
            if (activeConfig.throwOn === 'events') {
              throw new Error('Fallo inesperado al consultar eventos');
            }
            const config = activeConfig;
            return {
              select: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  maybeSingle: vi.fn().mockReturnValue(config.eventResult),
                }),
              }),
            };
          }

          if (table === 'event_members') {
            if (!activeConfig) {
              throw new Error('Falta configuración para la consulta de miembros');
            }
            if (activeConfig.throwOn === 'event_members') {
              throw new Error('Fallo inesperado al consultar miembros');
            }
            const config = activeConfig;
            return {
              select: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  eq: vi.fn().mockReturnValue({
                    maybeSingle: vi.fn().mockReturnValue(config.memberResult),
                  }),
                }),
              }),
            };
          }

          if (table === 'invitation_batches') {
            if (!activeConfig) {
              throw new Error('Falta configuración para la consulta de tandas');
            }
            if (activeConfig.throwOn === 'invitation_batches') {
              throw new Error('Fallo inesperado al consultar tandas');
            }
            const config = activeConfig;
            return {
              select: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue(config.batchesResult),
              }),
            };
          }

          throw new Error(`Tabla inesperada: ${table}`);
        }),
      },
    };

    TestBed.configureTestingModule({
      providers: [
        { provide: SupabaseService, useValue: mockSupabase },
        { provide: AuthService, useValue: { user: mockAuthUser.asReadonly() } },
        { provide: ThemeService, useValue: mockTheme },
      ],
    });

    service = TestBed.inject(EventContextService);
  });

  it('carga correctamente con 0, 1 y 3 tandas desordenadas y las deja ordenadas', async () => {
    setupFromResponses({
      eventResult: { data: makeEvent('evt-0'), error: null },
      memberResult: { data: { role: 'owner' }, error: null },
      batchesResult: { data: [], error: null },
    });

    await service.load('evt-0');
    expect(service.event()?.id).toBe('evt-0');
    expect(service.batches()).toEqual([]);

    const oneBatch = makeBatch('b-1', '2026-11-18T23:59:59-05:00', '2026-10-01T10:00:00Z', 'evt-1');
    setupFromResponses({
      eventResult: { data: makeEvent('evt-1'), error: null },
      memberResult: { data: { role: 'helper' }, error: null },
      batchesResult: { data: [oneBatch], error: null },
    });

    await service.load('evt-1');
    expect(service.event()?.id).toBe('evt-1');
    expect(service.role()).toBe('helper');
    expect(service.batches()).toEqual([oneBatch]);

    const unordered = [
      makeBatch('b-last', '2026-11-24T23:59:59-05:00', '2026-10-01T10:00:00Z', 'evt-3'),
      makeBatch('b-tie-late', '2026-11-20T23:59:59-05:00', '2026-10-05T10:00:00Z', 'evt-3'),
      makeBatch('b-tie-early', '2026-11-20T23:59:59-05:00', '2026-10-02T10:00:00Z', 'evt-3'),
    ];
    setupFromResponses({
      eventResult: { data: makeEvent('evt-3'), error: null },
      memberResult: { data: { role: 'owner' }, error: null },
      batchesResult: { data: unordered, error: null },
    });

    await service.load('evt-3');
    expect(service.batches().map((b) => b.id)).toEqual(['b-tie-early', 'b-tie-late', 'b-last']);
  });

  it('cuando falla la consulta de tandas deja evento y tandas vacíos y asigna el error de carga', async () => {
    setupFromResponses({
      eventResult: { data: makeEvent('evt-1'), error: null },
      memberResult: { data: { role: 'owner' }, error: null },
      batchesResult: { data: null, error: { message: 'db_failure' } },
    });

    await service.load('evt-1');

    expect(service.event()).toBeNull();
    expect(service.role()).toBeNull();
    expect(service.batches()).toEqual([]);
    expect(service.error()).toBe(LOAD_ERROR_MESSAGE);
    expect(service.loading()).toBe(false);
  });

  it('cuando hay fallo de red al consultar tandas deja evento y tandas vacíos con mensaje de conexión', async () => {
    setupFromResponses({
      eventResult: { data: makeEvent('evt-1'), error: null },
      memberResult: { data: { role: 'owner' }, error: null },
      batchesResult: { data: null, error: { message: 'TypeError: Failed to fetch' } },
    });

    await service.load('evt-1');

    expect(service.event()).toBeNull();
    expect(service.batches()).toEqual([]);
    expect(service.error()).toBe(CONNECTION_ERROR_MESSAGE);
  });

  it('setBatches ordena las tandas y no comparte el arreglo recibido', () => {
    const input = [
      makeBatch('b-2', '2026-11-22T23:59:59-05:00'),
      makeBatch('b-1', '2026-11-18T23:59:59-05:00'),
    ];

    service.setBatches(input);
    expect(service.batches().map((b) => b.id)).toEqual(['b-1', 'b-2']);

    input.push(makeBatch('b-3', '2026-11-16T23:59:59-05:00'));
    expect(service.batches().map((b) => b.id)).toEqual(['b-1', 'b-2']);
  });

  it('clear vacía el evento, el rol y las tandas', async () => {
    setupFromResponses({
      eventResult: { data: makeEvent('evt-1'), error: null },
      memberResult: { data: { role: 'owner' }, error: null },
      batchesResult: {
        data: [makeBatch('b-1', '2026-11-18T23:59:59-05:00')],
        error: null,
      },
    });

    await service.load('evt-1');
    expect(service.batches()).toHaveLength(1);

    service.clear();

    expect(service.event()).toBeNull();
    expect(service.role()).toBeNull();
    expect(service.batches()).toEqual([]);
    expect(service.error()).toBeNull();
  });

  it('cambiar de evento no conserva las tandas del anterior (ni en éxito sin tandas ni ante fallo o sin sesión)', async () => {
    setupFromResponses({
      eventResult: { data: makeEvent('evt-1'), error: null },
      memberResult: { data: { role: 'owner' }, error: null },
      batchesResult: {
        data: [makeBatch('b-1', '2026-11-18T23:59:59-05:00', '2026-10-01T10:00:00Z', 'evt-1')],
        error: null,
      },
    });
    await service.load('evt-1');
    expect(service.batches().map((b) => b.id)).toEqual(['b-1']);

    // Segundo evento sin tandas no conserva las de evt-1
    setupFromResponses({
      eventResult: { data: makeEvent('evt-2'), error: null },
      memberResult: { data: { role: 'owner' }, error: null },
      batchesResult: { data: [], error: null },
    });
    await service.load('evt-2');
    expect(service.event()?.id).toBe('evt-2');
    expect(service.batches()).toEqual([]);

    // Recargamos con tandas y luego cambiamos a uno que no existe
    setupFromResponses({
      eventResult: { data: makeEvent('evt-2'), error: null },
      memberResult: { data: { role: 'owner' }, error: null },
      batchesResult: {
        data: [makeBatch('b-2', '2026-11-19T23:59:59-05:00', '2026-10-01T10:00:00Z', 'evt-2')],
        error: null,
      },
    });
    await service.load('evt-2', { force: true });
    expect(service.batches().map((b) => b.id)).toEqual(['b-2']);

    setupFromResponses({
      eventResult: { data: null, error: null },
      memberResult: { data: null, error: null },
      batchesResult: { data: [], error: null },
    });
    await service.load('evt-missing');
    expect(service.event()).toBeNull();
    expect(service.batches()).toEqual([]);
  });

  it('C1: con dos recargas forzadas del mismo evento gana la última respuesta', async () => {
    const first = pendingLoad();
    const second = pendingLoad();
    setupFromResponses(first.config);
    setupFromResponses(second.config);

    const firstLoad = service.load('evt-1', { force: true });
    const secondLoad = service.load('evt-1', { force: true });

    second.respond({
      eventResult: { data: makeEvent('evt-1', { name: 'Segunda versión', theme_id: 'tema-dos' }), error: null },
      memberResult: { data: { role: 'helper' }, error: null },
      batchesResult: {
        data: [makeBatch('b-2', '2026-11-22T23:59:59-05:00')],
        error: null,
      },
    });
    await secondLoad;

    first.respond({
      eventResult: { data: makeEvent('evt-1', { name: 'Primera versión', theme_id: 'tema-uno' }), error: null },
      memberResult: { data: { role: 'owner' }, error: null },
      batchesResult: {
        data: [makeBatch('b-1', '2026-11-18T23:59:59-05:00')],
        error: null,
      },
    });
    await firstLoad;

    expect(service.event()?.name).toBe('Segunda versión');
    expect(service.event()?.theme_id).toBe('tema-dos');
    expect(service.role()).toBe('helper');
    expect(service.batches().map((b) => b.id)).toEqual(['b-2']);
    expect(mockTheme.apply).toHaveBeenCalledTimes(1);
    expect(mockTheme.apply).toHaveBeenCalledWith('tema-dos');
  });

  it('C2: cargar A y después B deja B aunque A responda de último', async () => {
    const loadA = pendingLoad();
    const loadB = pendingLoad();
    setupFromResponses(loadA.config);
    setupFromResponses(loadB.config);

    const firstLoad = service.load('evt-a');
    const secondLoad = service.load('evt-b');

    loadB.respond(okLoad('evt-b', 'helper', [makeBatch('b-b', '2026-11-22T23:59:59-05:00')], { theme_id: 'tema-b' }));
    await secondLoad;

    loadA.respond(okLoad('evt-a', 'owner', [makeBatch('b-a', '2026-11-18T23:59:59-05:00')], { theme_id: 'tema-a' }));
    await firstLoad;

    expect(service.event()?.id).toBe('evt-b');
    expect(service.role()).toBe('helper');
    expect(service.batches().map((b) => b.id)).toEqual(['b-b']);
    expect(mockTheme.apply).toHaveBeenCalledTimes(1);
    expect(mockTheme.apply).toHaveBeenCalledWith('tema-b');
  });

  it('C3: la carga reemplazada no resuelve antes que la última y deja el contexto asentado', async () => {
    const loadA = pendingLoad();
    const loadB = pendingLoad();
    setupFromResponses(loadA.config);
    setupFromResponses(loadB.config);

    const order: string[] = [];
    const firstLoad = service.load('evt-a').then(() => {
      order.push('a');
    });
    const secondLoad = service.load('evt-b').then(() => {
      order.push('b');
    });

    loadA.respond(okLoad('evt-a', 'owner'));
    await flush();
    expect(order).toEqual([]);

    loadB.respond(okLoad('evt-b', 'helper'));
    await Promise.all([firstLoad, secondLoad]);

    expect(order).toEqual(['b', 'a']);
    expect(service.event()?.id).toBe('evt-b');
    expect(service.role()).toBe('helper');
    expect(service.loading()).toBe(false);
  });

  it('C4: clear durante una carga deja el contexto vacío y la carga resuelve', async () => {
    const load = pendingLoad();
    setupFromResponses(load.config);

    const promise = service.load('evt-1');
    service.clear();
    load.respond(okLoad('evt-1', 'owner', [makeBatch('b-1', '2026-11-18T23:59:59-05:00')]));

    await promise;

    expect(service.event()).toBeNull();
    expect(service.role()).toBeNull();
    expect(service.batches()).toEqual([]);
    expect(service.error()).toBeNull();
    expect(service.loading()).toBe(false);
    expect(mockTheme.apply).not.toHaveBeenCalled();
  });

  it('C5a: con el evento cargado y sin cargas en curso, load sin force no consulta', async () => {
    setupFromResponses(okLoad('evt-a', 'owner'));

    await service.load('evt-a');
    mockSupabase.client.from.mockClear();

    await service.load('evt-a');

    expect(mockSupabase.client.from).not.toHaveBeenCalled();
    expect(service.event()?.id).toBe('evt-a');
  });

  it('C5b: con una carga forzada del mismo evento en curso, load sin force no consulta y resuelve después', async () => {
    const load = pendingLoad();
    setupFromResponses(load.config);

    const forced = service.load('evt-a', { force: true });
    const shortcut = service.load('evt-a');

    expect(mockSupabase.client.from).toHaveBeenCalledTimes(3);

    let forcedResolved = false;
    let shortcutResolved = false;
    void forced.then(() => {
      forcedResolved = true;
    });
    void shortcut.then(() => {
      shortcutResolved = true;
    });

    await flush();
    expect(shortcutResolved).toBe(false);
    expect(forcedResolved).toBe(false);

    load.respond(okLoad('evt-a', 'helper'));
    await Promise.all([forced, shortcut]);

    expect(mockSupabase.client.from).toHaveBeenCalledTimes(3);
    expect(service.event()?.id).toBe('evt-a');
    expect(service.role()).toBe('helper');
  });

  it('C5c: con A cargado y una carga de B en curso, load de A consulta y el contexto termina en A', async () => {
    setupFromResponses(okLoad('evt-a', 'owner'));
    await service.load('evt-a');

    const loadB = pendingLoad();
    setupFromResponses(loadB.config);
    const pendingB = service.load('evt-b');

    setupFromResponses(okLoad('evt-a', 'helper'));
    await service.load('evt-a');

    expect(service.event()?.id).toBe('evt-a');
    expect(service.role()).toBe('helper');

    loadB.respond(okLoad('evt-b', 'owner'));
    await pendingB;

    expect(service.event()?.id).toBe('evt-a');
    expect(service.role()).toBe('helper');
  });

  it('C13: una carga que lanza de una vez no deja una carga en curso fantasma', async () => {
    setupFromResponses({
      eventResult: { data: makeEvent('evt-a'), error: null },
      memberResult: { data: { role: 'owner' }, error: null },
      batchesResult: { data: [], error: null },
      throwOn: 'events',
    });

    await service.load('evt-a');

    expect(service.event()).toBeNull();
    expect(service.error()).toBe(LOAD_ERROR_MESSAGE);
    expect(service.loading()).toBe(false);

    setupFromResponses(okLoad('evt-a', 'owner'));
    mockSupabase.client.from.mockClear();

    await service.load('evt-a');

    // Si la falla anterior hubiera quedado como "carga en curso" del mismo evento,
    // este load no volvería a consultar y el contexto seguiría vacío.
    expect(mockSupabase.client.from).toHaveBeenCalledTimes(3);
    expect(service.event()?.id).toBe('evt-a');
    expect(service.error()).toBeNull();
  });

  describe('C6: una recarga fallida del mismo evento conserva los datos', () => {
    const preservedBatch = makeBatch('b-a', '2026-11-18T23:59:59-05:00');

    async function loadEventA(): Promise<void> {
      setupFromResponses(okLoad('evt-a', 'owner', [preservedBatch]));
      await service.load('evt-a');
      expect(service.event()?.id).toBe('evt-a');
    }

    it('cuando falla la consulta de eventos', async () => {
      await loadEventA();
      setupFromResponses({
        eventResult: { data: null, error: { message: 'db_failure' } },
        memberResult: { data: { role: 'owner' }, error: null },
        batchesResult: { data: [], error: null },
      });

      await service.load('evt-a', { force: true });

      expect(service.event()?.id).toBe('evt-a');
      expect(service.role()).toBe('owner');
      expect(service.batches().map((b) => b.id)).toEqual(['b-a']);
      expect(service.error()).toBe(LOAD_ERROR_MESSAGE);
      expect(service.loading()).toBe(false);
    });

    it('cuando falla la consulta de miembros', async () => {
      await loadEventA();
      setupFromResponses({
        eventResult: { data: makeEvent('evt-a'), error: null },
        memberResult: { data: null, error: { message: 'db_failure' } },
        batchesResult: { data: [], error: null },
      });

      await service.load('evt-a', { force: true });

      expect(service.event()?.id).toBe('evt-a');
      expect(service.role()).toBe('owner');
      expect(service.batches().map((b) => b.id)).toEqual(['b-a']);
      expect(service.error()).toBe(LOAD_ERROR_MESSAGE);
      expect(service.loading()).toBe(false);
    });

    it('cuando falla la consulta de tandas', async () => {
      await loadEventA();
      setupFromResponses({
        eventResult: { data: makeEvent('evt-a'), error: null },
        memberResult: { data: { role: 'owner' }, error: null },
        batchesResult: { data: null, error: { message: 'db_failure' } },
      });

      await service.load('evt-a', { force: true });

      expect(service.event()?.id).toBe('evt-a');
      expect(service.role()).toBe('owner');
      expect(service.batches().map((b) => b.id)).toEqual(['b-a']);
      expect(service.error()).toBe(LOAD_ERROR_MESSAGE);
      expect(service.loading()).toBe(false);
    });

    it('cuando algo lanza durante la carga', async () => {
      await loadEventA();
      setupFromResponses({
        eventResult: { data: makeEvent('evt-a'), error: null },
        memberResult: { data: { role: 'owner' }, error: null },
        batchesResult: { data: [], error: null },
        throwOn: 'events',
      });

      await service.load('evt-a', { force: true });

      expect(service.event()?.id).toBe('evt-a');
      expect(service.role()).toBe('owner');
      expect(service.batches().map((b) => b.id)).toEqual(['b-a']);
      expect(service.error()).toBe(LOAD_ERROR_MESSAGE);
      expect(service.loading()).toBe(false);
    });
  });

  it('C7: con A cargado, una carga de B que falla deja todo vacío y asigna el error', async () => {
    setupFromResponses(okLoad('evt-a', 'owner', [makeBatch('b-a', '2026-11-18T23:59:59-05:00')]));
    await service.load('evt-a');

    setupFromResponses({
      eventResult: { data: null, error: null },
      memberResult: { data: { role: 'owner' }, error: null },
      batchesResult: { data: null, error: { message: 'db_failure' } },
    });

    await service.load('evt-b');

    expect(service.event()).toBeNull();
    expect(service.role()).toBeNull();
    expect(service.batches()).toEqual([]);
    expect(service.error()).toBe(LOAD_ERROR_MESSAGE);
    expect(service.loading()).toBe(false);
  });

  describe('C8: el acceso perdido no es una falla', () => {
    async function loadEventA(): Promise<void> {
      setupFromResponses(okLoad('evt-a', 'owner', [makeBatch('b-a', '2026-11-18T23:59:59-05:00')]));
      await service.load('evt-a');
      expect(service.event()?.id).toBe('evt-a');
    }

    it('cuando la consulta responde sin evento', async () => {
      await loadEventA();
      setupFromResponses({
        eventResult: { data: null, error: null },
        memberResult: { data: { role: 'owner' }, error: null },
        batchesResult: { data: [], error: null },
      });

      await service.load('evt-a', { force: true });

      expect(service.event()).toBeNull();
      expect(service.role()).toBeNull();
      expect(service.batches()).toEqual([]);
      expect(service.error()).toBeNull();
      expect(service.loading()).toBe(false);
    });

    it('cuando no hay fila de miembro y el usuario no es el creador', async () => {
      await loadEventA();
      setupFromResponses({
        eventResult: { data: makeEvent('evt-a', { created_by: 'otro-usuario' }), error: null },
        memberResult: { data: null, error: null },
        batchesResult: { data: [], error: null },
      });

      await service.load('evt-a', { force: true });

      expect(service.event()).toBeNull();
      expect(service.role()).toBeNull();
      expect(service.batches()).toEqual([]);
      expect(service.error()).toBeNull();
      expect(service.loading()).toBe(false);
    });

    it('cuando no hay usuario', async () => {
      await loadEventA();
      mockAuthUser.set(null);
      mockSupabase.client.from.mockClear();

      await service.load('evt-a', { force: true });

      expect(mockSupabase.client.from).not.toHaveBeenCalled();
      expect(service.event()).toBeNull();
      expect(service.role()).toBeNull();
      expect(service.batches()).toEqual([]);
      expect(service.error()).toBeNull();
      expect(service.loading()).toBe(false);
    });
  });

  it('C9: dos recargas fallidas seguidas conservan el evento y una buena lo actualiza', async () => {
    setupFromResponses(okLoad('evt-a', 'owner', [makeBatch('b-a', '2026-11-18T23:59:59-05:00')]));
    await service.load('evt-a');

    const failure: QueryMockConfig = {
      eventResult: { data: null, error: { message: 'db_failure' } },
      memberResult: { data: { role: 'owner' }, error: null },
      batchesResult: { data: [], error: null },
    };

    setupFromResponses(failure);
    await service.load('evt-a', { force: true });
    expect(service.event()?.id).toBe('evt-a');
    expect(service.error()).toBe(LOAD_ERROR_MESSAGE);
    expect(service.batches().map((b) => b.id)).toEqual(['b-a']);

    setupFromResponses(failure);
    await service.load('evt-a', { force: true });
    expect(service.event()?.id).toBe('evt-a');
    expect(service.role()).toBe('owner');
    expect(service.error()).toBe(LOAD_ERROR_MESSAGE);
    expect(service.batches().map((b) => b.id)).toEqual(['b-a']);

    setupFromResponses(
      okLoad('evt-a', 'helper', [makeBatch('b-new', '2026-11-24T23:59:59-05:00')], {
        name: 'Evento actualizado',
      }),
    );
    await service.load('evt-a', { force: true });

    expect(service.event()?.name).toBe('Evento actualizado');
    expect(service.role()).toBe('helper');
    expect(service.batches().map((b) => b.id)).toEqual(['b-new']);
    expect(service.error()).toBeNull();
    expect(service.loading()).toBe(false);
  });

  describe('C1: el atajo sin force no toma cuando hay error', () => {
    const preservedBatch = makeBatch('b-a', '2026-11-18T23:59:59-05:00');

    async function loadEventWithError(): Promise<void> {
      setupFromResponses(okLoad('evt-a', 'owner', [preservedBatch]));
      await service.load('evt-a');
      setupFromResponses({
        eventResult: { data: null, error: { message: 'db_failure' } },
        memberResult: { data: { role: 'owner' }, error: null },
        batchesResult: { data: [], error: null },
      });
      await service.load('evt-a', { force: true });

      expect(service.event()?.id).toBe('evt-a');
      expect(service.role()).toBe('owner');
      expect(service.batches().map((b) => b.id)).toEqual(['b-a']);
      expect(service.error()).toBe(LOAD_ERROR_MESSAGE);
    }

    it('vuelve a consultar y limpia el error cuando la carga sale bien', async () => {
      await loadEventWithError();

      setupFromResponses(
        okLoad('evt-a', 'helper', [makeBatch('b-new', '2026-11-24T23:59:59-05:00')], {
          name: 'Evento recuperado',
        }),
      );
      mockSupabase.client.from.mockClear();

      await service.load('evt-a');

      expect(mockSupabase.client.from).toHaveBeenCalledTimes(3);
      expect(service.event()?.name).toBe('Evento recuperado');
      expect(service.role()).toBe('helper');
      expect(service.batches().map((b) => b.id)).toEqual(['b-new']);
      expect(service.error()).toBeNull();
      expect(service.loading()).toBe(false);
    });

    it('vuelve a consultar y conserva el evento con el error si vuelve a fallar', async () => {
      await loadEventWithError();

      setupFromResponses({
        eventResult: { data: makeEvent('evt-a'), error: null },
        memberResult: { data: { role: 'owner' }, error: null },
        batchesResult: { data: null, error: { message: 'db_failure' } },
      });
      mockSupabase.client.from.mockClear();

      await service.load('evt-a');

      expect(mockSupabase.client.from).toHaveBeenCalledTimes(3);
      expect(service.event()?.id).toBe('evt-a');
      expect(service.role()).toBe('owner');
      expect(service.batches().map((b) => b.id)).toEqual(['b-a']);
      expect(service.error()).toBe(LOAD_ERROR_MESSAGE);
      expect(service.loading()).toBe(false);
    });
  });
});
