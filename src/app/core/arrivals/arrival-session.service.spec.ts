import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AuthService } from '../auth/auth.service';
import { ConnectionStatusService } from '../supabase/connection-status.service';
import { ArrivalSnapshot, PendingArrival } from './arrival.models';
import {
  ArrivalSessionService,
  LIST_STALE_AFTER_MS,
  isListStale,
} from './arrival-session.service';
import { ArrivalStoreService } from './arrival-store.service';
import { ArrivalSyncService } from './arrival-sync.service';
import { ArrivalsRepository } from './arrivals.repository';
import { NetworkStatusService } from './network-status.service';

const testSnapshot: ArrivalSnapshot = {
  version: 1,
  eventId: 'event-1',
  userId: 'user-1',
  downloadedAt: '2026-11-29T10:00:00-05:00',
  event: {
    id: 'event-1',
    name: 'Baby Shower Ficticio',
    theme_id: 'default',
    starts_at: '2026-11-29T15:00:00-05:00',
  },
  invitations: [
    {
      id: 'inv-1',
      code: 'ABCD2345GH',
      group_name: 'Familia Ramírez',
      kind: 'group',
      guests: [
        {
          id: 'g-1',
          full_name: 'Carlos Ramírez',
          rsvp: 'accepted',
          sort_order: 1,
          arrived_at: '2026-11-29T15:10:00-05:00',
          arrived_by: 'user-1',
        },
        {
          id: 'g-2',
          full_name: 'Lucía Ramírez',
          rsvp: 'accepted',
          sort_order: 2,
          arrived_at: null,
          arrived_by: null,
        },
      ],
    },
  ],
};

describe('ArrivalSessionService', () => {
  let sessionService: ArrivalSessionService;
  let mockStore: {
    read: ReturnType<typeof vi.fn>;
    mutate: ReturnType<typeof vi.fn>;
  };
  let mockRepo: {
    undo: ReturnType<typeof vi.fn>;
  };
  let mockSync: {
    refreshSnapshot: ReturnType<typeof vi.fn>;
    syncEvent: ReturnType<typeof vi.fn>;
    syncAll: ReturnType<typeof vi.fn>;
    syncing: ReturnType<typeof signal<boolean>>;
    lastError: ReturnType<typeof signal<string | null>>;
    notices: ReturnType<typeof signal<unknown[]>>;
    changes: ReturnType<typeof signal<{ eventId: string; version: number } | null>>;
    dismissNotices: ReturnType<typeof vi.fn>;
  };
  let mockNetwork: {
    online: ReturnType<typeof signal<boolean>>;
  };
  let mockConnectionStatus: {
    retrying: ReturnType<typeof signal<boolean>>;
    slow: ReturnType<typeof signal<boolean>>;
    unreachable: ReturnType<typeof signal<boolean>>;
  };
  let mockAuth: {
    session: ReturnType<typeof signal<unknown>>;
    user: ReturnType<typeof signal<{ id: string } | null>>;
    lastKnownUser: ReturnType<typeof vi.fn>;
  };
  let eventStates: Map<string, { snapshot: ArrivalSnapshot | null; pending: PendingArrival[] }>;
  let storeMutate: (
    eventId: string,
    fn: (state: { snapshot: ArrivalSnapshot | null; pending: PendingArrival[] }) =>
      | { snapshot?: ArrivalSnapshot | null; pending?: PendingArrival[]; result: unknown }
      | Promise<{ snapshot?: ArrivalSnapshot | null; pending?: PendingArrival[]; result: unknown }>,
  ) => Promise<unknown>;

  beforeEach(() => {
    eventStates = new Map<string, { snapshot: ArrivalSnapshot | null; pending: PendingArrival[] }>();
    eventStates.set('event-1', { snapshot: testSnapshot, pending: [] });

    storeMutate = async (eventId, fn) => {
      const state = eventStates.get(eventId) ?? { snapshot: null, pending: [] };
      eventStates.set(eventId, state);
      const outcome = await fn({ snapshot: state.snapshot, pending: [...state.pending] });
      if (outcome.snapshot !== undefined) {
        state.snapshot = outcome.snapshot;
      }
      if (outcome.pending !== undefined) {
        state.pending = outcome.pending;
      }
      return outcome.result;
    };

    mockStore = {
      read: vi.fn().mockImplementation(async (eventId: string) => {
        const state = eventStates.get(eventId) ?? { snapshot: null, pending: [] };
        return { snapshot: state.snapshot, pending: [...state.pending] };
      }),
      mutate: vi.fn().mockImplementation(storeMutate),
    };

    mockRepo = {
      undo: vi.fn().mockResolvedValue(undefined),
    };

    mockSync = {
      refreshSnapshot: vi.fn().mockResolvedValue(testSnapshot),
      syncEvent: vi.fn().mockResolvedValue(undefined),
      syncAll: vi.fn().mockResolvedValue(undefined),
      syncing: signal(false),
      lastError: signal<string | null>(null),
      notices: signal([]),
      changes: signal(null),
      dismissNotices: vi.fn(),
    };

    mockNetwork = {
      online: signal(true),
    };

    mockConnectionStatus = {
      retrying: signal(false),
      slow: signal(false),
      unreachable: signal(false),
    };

    mockAuth = {
      session: signal({ user: { id: 'user-1' } }),
      user: signal({ id: 'user-1' }),
      lastKnownUser: vi.fn().mockResolvedValue({ id: 'user-1', email: 'test@convite.test', displayName: 'Test' }),
    };

    TestBed.configureTestingModule({
      providers: [
        { provide: ArrivalStoreService, useValue: mockStore },
        { provide: ArrivalsRepository, useValue: mockRepo },
        { provide: ArrivalSyncService, useValue: mockSync },
        { provide: NetworkStatusService, useValue: mockNetwork },
        { provide: ConnectionStatusService, useValue: mockConnectionStatus },
        { provide: AuthService, useValue: mockAuth },
      ],
    });

    sessionService = TestBed.inject(ArrivalSessionService);
  });

  it('open reads local store and refreshes snapshot when online and authenticated', async () => {
    await sessionService.open('event-1');

    expect(sessionService.eventId()).toBe('event-1');
    expect(sessionService.snapshot()).toEqual(testSnapshot);
    expect(mockSync.refreshSnapshot).toHaveBeenCalledWith('event-1');
    expect(sessionService.loading()).toBe(false);
    expect(sessionService.refreshing()).toBe(false);
  });

  it('open preserves local list and sets error when refresh fails', async () => {
    mockSync.refreshSnapshot.mockRejectedValueOnce(new Error('Fallo al actualizar'));

    await sessionService.open('event-1');

    expect(sessionService.snapshot()).toEqual(testSnapshot);
    expect(sessionService.error()).toBe('Fallo al actualizar');
    expect(sessionService.refreshing()).toBe(false);
  });

  it('prefetch downloads and saves snapshot silently', async () => {
    await sessionService.prefetch('event-1');
    expect(mockSync.refreshSnapshot).toHaveBeenCalledWith('event-1');

    mockSync.refreshSnapshot.mockRejectedValueOnce(new Error('Error de red'));
    await expect(sessionService.prefetch('event-1')).resolves.toBeUndefined();
  });

  it('register enqueues arrivals and calls sync.syncEvent without blocking', async () => {
    await sessionService.open('event-1');

    const added = await sessionService.register('inv-1', ['g-2']);
    expect(added).toBe(1);
    expect(mockStore.mutate).toHaveBeenCalled();
    expect(mockSync.syncEvent).toHaveBeenCalledWith('event-1');
    expect(sessionService.pendingCount()).toBe(1);
  });

  it('undo removes from local pending queue without network call when guest is pending', async () => {
    await sessionService.open('event-1');
    await sessionService.register('inv-1', ['g-2']);

    mockNetwork.online.set(false); // Can undo pending offline
    await sessionService.undo('g-2');

    expect(mockRepo.undo).not.toHaveBeenCalled();
    expect(sessionService.pendingCount()).toBe(0);
  });

  it('undo throws error if synced arrival is undone without connection', async () => {
    await sessionService.open('event-1');
    mockNetwork.online.set(false);

    await expect(sessionService.undo('g-1')).rejects.toThrow(
      'Para deshacer una llegada ya sincronizada necesitas conexión.',
    );
    expect(mockRepo.undo).not.toHaveBeenCalled();
  });

  it('undo calls repository.undo and clears arrival in snapshot when online', async () => {
    await sessionService.open('event-1');
    mockNetwork.online.set(true);

    await sessionService.undo('g-1');
    expect(mockRepo.undo).toHaveBeenCalledWith('g-1');
    expect(mockStore.mutate).toHaveBeenCalled();
  });

  it('stale signal detects lists older than 60 minutes', async () => {
    const recentSnapshot: ArrivalSnapshot = {
      ...testSnapshot,
      downloadedAt: new Date(Date.now() - 30 * 60 * 1000).toISOString(),
    };
    mockStore.read.mockResolvedValue({ snapshot: recentSnapshot, pending: [] });
    mockSync.refreshSnapshot.mockResolvedValue(recentSnapshot);

    await sessionService.open('event-1');
    expect(sessionService.stale()).toBe(false);

    const staleSnapshot: ArrivalSnapshot = {
      ...testSnapshot,
      downloadedAt: new Date(Date.now() - 65 * 60 * 1000).toISOString(),
    };
    mockStore.read.mockResolvedValue({ snapshot: staleSnapshot, pending: [] });
    mockSync.refreshSnapshot.mockResolvedValue(staleSnapshot);

    await sessionService.open('event-1');
    expect(sessionService.stale()).toBe(true);
  });

  describe('connection signal', () => {
    it('returns online when network is online and server is reachable with no slow/retry requests', async () => {
      mockNetwork.online.set(true);
      mockConnectionStatus.unreachable.set(false);
      mockConnectionStatus.retrying.set(false);
      mockConnectionStatus.slow.set(false);

      expect(sessionService.connection()).toBe('online');
    });

    it('returns slow when retrying or slow is true', async () => {
      mockNetwork.online.set(true);
      mockConnectionStatus.unreachable.set(false);

      mockConnectionStatus.retrying.set(true);
      mockConnectionStatus.slow.set(false);
      expect(sessionService.connection()).toBe('slow');

      mockConnectionStatus.retrying.set(false);
      mockConnectionStatus.slow.set(true);
      expect(sessionService.connection()).toBe('slow');
    });

    it('returns offline when device is offline regardless of server status', async () => {
      mockNetwork.online.set(false);
      mockConnectionStatus.unreachable.set(false);
      mockConnectionStatus.retrying.set(false);
      mockConnectionStatus.slow.set(false);

      expect(sessionService.connection()).toBe('offline');
    });

    it('returns offline when device is online but server is unreachable', async () => {
      mockNetwork.online.set(true);
      mockConnectionStatus.unreachable.set(true);

      expect(sessionService.connection()).toBe('offline');
    });
  });

  describe('syncError and retrySync', () => {
    it('syncError reflects sync.lastError()', () => {
      expect(sessionService.syncError()).toBeNull();
      mockSync.lastError.set('Error al sincronizar');
      expect(sessionService.syncError()).toBe('Error al sincronizar');
    });

    it('retrySync calls sync.syncAll()', async () => {
      await sessionService.retrySync();
      expect(mockSync.syncAll).toHaveBeenCalledTimes(1);
    });
  });

  describe('downloadedAt signal', () => {
    it('returns snapshot downloadedAt or null', async () => {
      expect(sessionService.downloadedAt()).toBeNull();
      await sessionService.open('event-1');
      expect(sessionService.downloadedAt()).toBe(testSnapshot.downloadedAt);
    });
  });

  describe('isListStale', () => {
    const fixedNow = new Date('2026-11-29T15:00:00-05:00');

    it('exports LIST_STALE_AFTER_MS as 60 minutes in ms', () => {
      expect(LIST_STALE_AFTER_MS).toBe(60 * 60 * 1000);
    });

    it('returns false when downloadedAtIso is null or invalid', () => {
      expect(isListStale(null, fixedNow)).toBe(false);
      expect(isListStale('fecha-invalida', fixedNow)).toBe(false);
    });

    it('returns false when downloaded within 60 minutes or exactly 60 minutes ago', () => {
      const thirtyMinAgo = new Date(fixedNow.getTime() - 30 * 60 * 1000).toISOString();
      expect(isListStale(thirtyMinAgo, fixedNow)).toBe(false);

      const exactlySixtyMinAgo = new Date(fixedNow.getTime() - 60 * 60 * 1000).toISOString();
      expect(isListStale(exactlySixtyMinAgo, fixedNow)).toBe(false);
    });

    it('returns true when downloaded more than 60 minutes ago', () => {
      const sixtyOneMinAgo = new Date(fixedNow.getTime() - 61 * 60 * 1000).toISOString();
      expect(isListStale(sixtyOneMinAgo, fixedNow)).toBe(true);

      const twoHoursAgo = new Date(fixedNow.getTime() - 120 * 60 * 1000).toISOString();
      expect(isListStale(twoHoursAgo, fixedNow)).toBe(true);
    });

    it('returns false when date is in the future', () => {
      const future = new Date(fixedNow.getTime() + 10 * 60 * 1000).toISOString();
      expect(isListStale(future, fixedNow)).toBe(false);
    });
  });

  describe('C1 a C5: register y undo con cambio de evento', () => {
    function createDeferred<T>() {
      let resolve!: (value: T) => void;
      const promise = new Promise<T>((res) => {
        resolve = res;
      });
      return { promise, resolve };
    }

    function snapshotFor(eventId: string, groupNames: string[]): ArrivalSnapshot {
      return {
        ...testSnapshot,
        eventId,
        event: {
          ...testSnapshot.event,
          id: eventId,
          name: `Evento ${eventId}`,
        },
        invitations: groupNames.map((groupName, index) => ({
          id: `${eventId}-inv-${index + 1}`,
          code: `B${index + 1}CODE2345`,
          group_name: groupName,
          kind: 'group',
          guests: [
            {
              id: `${eventId}-g-${index + 1}`,
              full_name: `Invitado ${groupName}`,
              rsvp: 'accepted',
              sort_order: 1,
              arrived_at: null,
              arrived_by: null,
            },
          ],
        })),
      };
    }

    function eventB(): ArrivalSnapshot {
      return snapshotFor('evento-b', ['Familia B Uno', 'Familia B Dos']);
    }

    function pendingGuestIds(eventId: string): string[] {
      return (eventStates.get(eventId)?.pending ?? []).map((item) => item.guestId);
    }

    function storedGuest(eventId: string, guestId: string) {
      return eventStates
        .get(eventId)
        ?.snapshot?.invitations.flatMap((inv) => inv.guests)
        .find((guest) => guest.id === guestId);
    }

    async function openEventB(): Promise<ArrivalSnapshot> {
      const b = eventB();
      eventStates.set('evento-b', { snapshot: b, pending: [] });
      mockNetwork.online.set(false);
      await sessionService.open('evento-b');
      expect(sessionService.eventId()).toBe('evento-b');
      return b;
    }

    it('C1: undo de una llegada sincronizada no pisa los signals del evento nuevo', async () => {
      await sessionService.open('event-1');

      const gate = createDeferred<void>();
      mockRepo.undo.mockReturnValueOnce(gate.promise);

      const pendingUndo = sessionService.undo('g-1');
      expect(mockRepo.undo).toHaveBeenCalledWith('g-1');

      const b = await openEventB();

      gate.resolve();
      await pendingUndo;

      expect(sessionService.eventId()).toBe('evento-b');
      expect(sessionService.snapshot()).toEqual(b);
      expect(sessionService.pending()).toEqual([]);
      expect(sessionService.invitations().map((inv) => inv.group_name)).toEqual([
        'Familia B Uno',
        'Familia B Dos',
      ]);

      const guest = storedGuest('event-1', 'g-1');
      expect(guest?.arrived_at).toBeNull();
      expect(guest?.arrived_by).toBeNull();
    });

    it('C2: undo de una llegada en cola no pisa los signals del evento nuevo', async () => {
      await sessionService.open('event-1');
      await sessionService.register('inv-1', ['g-2']);
      expect(pendingGuestIds('event-1')).toEqual(['g-2']);

      const gate = createDeferred<void>();
      mockStore.mutate.mockImplementationOnce(async (eventId: string, fn) => {
        await gate.promise;
        return storeMutate(eventId, fn);
      });

      const pendingUndo = sessionService.undo('g-2');
      expect(mockRepo.undo).not.toHaveBeenCalled();

      const b = await openEventB();

      gate.resolve();
      await pendingUndo;

      expect(sessionService.eventId()).toBe('evento-b');
      expect(sessionService.snapshot()).toEqual(b);
      expect(sessionService.pending()).toEqual([]);
      expect(sessionService.invitations().map((inv) => inv.group_name)).toEqual([
        'Familia B Uno',
        'Familia B Dos',
      ]);
      expect(pendingGuestIds('event-1')).toEqual([]);
    });

    it('C3: register con mutate pendiente guarda en el evento original y no pisa los signals del nuevo', async () => {
      await sessionService.open('event-1');

      const gate = createDeferred<void>();
      mockStore.mutate.mockImplementationOnce(async (eventId: string, fn) => {
        await gate.promise;
        return storeMutate(eventId, fn);
      });

      const pendingRegister = sessionService.register('inv-1', ['g-2']);

      const b = await openEventB();

      gate.resolve();
      const added = await pendingRegister;

      expect(added).toBe(1);
      expect(sessionService.eventId()).toBe('evento-b');
      expect(sessionService.snapshot()).toEqual(b);
      expect(sessionService.pending()).toEqual([]);
      expect(pendingGuestIds('event-1')).toEqual(['g-2']);
      expect(mockSync.syncEvent).toHaveBeenCalledWith('event-1');
      expect(mockSync.syncEvent).not.toHaveBeenCalledWith('evento-b');
    });

    it('C4: register con lastKnownUser pendiente guarda en la cola del evento original y no pisa los signals del nuevo', async () => {
      await sessionService.open('event-1');
      mockAuth.user.set(null);

      const gate = createDeferred<{ id: string }>();
      mockAuth.lastKnownUser.mockReturnValueOnce(gate.promise);

      const pendingRegister = sessionService.register('inv-1', ['g-2']);

      const b = await openEventB();

      gate.resolve({ id: 'user-1' });
      const added = await pendingRegister;

      expect(added).toBe(1);
      expect(sessionService.eventId()).toBe('evento-b');
      expect(sessionService.snapshot()).toEqual(b);
      expect(sessionService.pending()).toEqual([]);
      expect(sessionService.invitations().map((inv) => inv.group_name)).toEqual([
        'Familia B Uno',
        'Familia B Dos',
      ]);
      expect(pendingGuestIds('event-1')).toEqual(['g-2']);
    });

    it('C5: sin cambiar de evento, register y undo actualizan snapshot y pending como hoy', async () => {
      await sessionService.open('event-1');

      await sessionService.register('inv-1', ['g-2']);
      expect(sessionService.pending().map((item) => item.guestId)).toEqual(['g-2']);
      expect(sessionService.invitations()[0].queuedCount).toBe(1);

      await sessionService.undo('g-2');
      expect(sessionService.pending()).toEqual([]);

      await sessionService.undo('g-1');
      const guest = sessionService.snapshot()?.invitations[0].guests[0];
      expect(guest?.id).toBe('g-1');
      expect(guest?.arrived_at).toBeNull();
      expect(guest?.arrived_by).toBeNull();
      expect(sessionService.pending()).toEqual([]);
    });

    it('C5: register rechaza sin evento abierto con el mensaje exacto', async () => {
      await expect(sessionService.register('inv-1', ['g-2'])).rejects.toThrow(
        'No hay evento abierto.',
      );
    });

    it('C5: undo rechaza sin evento abierto con el mensaje exacto', async () => {
      await expect(sessionService.undo('g-1')).rejects.toThrow('No hay evento abierto.');
    });

    it('register con mutate pendiente muestra el registro si se vuelve a abrir el mismo evento', async () => {
      await sessionService.open('event-1');

      const gate = createDeferred<void>();
      mockStore.mutate.mockImplementationOnce(async (eventId: string, fn) => {
        await gate.promise;
        return storeMutate(eventId, fn);
      });

      const pendingRegister = sessionService.register('inv-1', ['g-2']);

      await openEventB();
      await sessionService.open('event-1');

      gate.resolve();
      const added = await pendingRegister;

      expect(added).toBe(1);
      expect(sessionService.eventId()).toBe('event-1');
      expect(sessionService.pending()).toEqual([
        expect.objectContaining({ guestId: 'g-2', invitationId: 'inv-1' }),
      ]);
      expect(pendingGuestIds('event-1')).toEqual(['g-2']);
    });
  });

  describe('C9: ordenamiento de refresh y cambio de evento', () => {
    function createDeferred<T>() {
      let resolve!: (value: T) => void;
      let reject!: (err: unknown) => void;
      const promise = new Promise<T>((res, rej) => {
        resolve = res;
        reject = rej;
      });
      return { promise, resolve, reject };
    }

    function snapshotWithGroups(eventId: string, names: [string, string, string]): ArrivalSnapshot {
      return {
        ...testSnapshot,
        eventId,
        event: {
          ...testSnapshot.event,
          id: eventId,
          name: `Evento ${eventId}`,
        },
        invitations: names.map((groupName, index) => ({
          id: `${eventId}-inv-${index + 1}`,
          code: `CODE${index + 1}23456`,
          group_name: groupName,
          kind: 'group',
          guests: [
            {
              id: `${eventId}-g-${index + 1}`,
              full_name: `Invitado ${groupName}`,
              rsvp: 'accepted',
              sort_order: 1,
              arrived_at: null,
              arrived_by: null,
            },
          ],
        })),
      };
    }

    it('dos refresh que responden en orden inverso dejan la lista de la más nueva', async () => {
      await sessionService.open('event-1');

      const olderSnap = snapshotWithGroups('event-1', ['Vieja 1', 'Vieja 2', 'Vieja 3']);
      const newerSnap = snapshotWithGroups('event-1', ['Nueva 1', 'Nueva 2', 'Nueva 3']);

      const first = createDeferred<ArrivalSnapshot>();
      const second = createDeferred<ArrivalSnapshot>();
      mockSync.refreshSnapshot
        .mockReturnValueOnce(first.promise)
        .mockReturnValueOnce(second.promise);

      const p1 = sessionService.refresh();
      const p2 = sessionService.refresh();

      expect(sessionService.refreshing()).toBe(true);

      second.resolve(newerSnap);
      await p2;
      expect(sessionService.refreshing()).toBe(false);

      first.resolve(olderSnap);
      await p1;

      const names = sessionService.invitations().map((inv) => inv.group_name);
      expect(names).toEqual(['Nueva 1', 'Nueva 2', 'Nueva 3']);
      expect(sessionService.invitations()[1].group_name).toBe('Nueva 2');
      expect(sessionService.invitations()[2].group_name).toBe('Nueva 3');
      expect(sessionService.error()).toBeNull();
      expect(sessionService.refreshing()).toBe(false);
    });

    it('refreshing() sigue en true cuando la actualización vieja termina primero y pasa a false al terminar la última', async () => {
      await sessionService.open('event-1');

      const olderSnap = snapshotWithGroups('event-1', ['Vieja 1', 'Vieja 2', 'Vieja 3']);
      const newerSnap = snapshotWithGroups('event-1', ['Nueva 1', 'Nueva 2', 'Nueva 3']);

      const first = createDeferred<ArrivalSnapshot>();
      const second = createDeferred<ArrivalSnapshot>();
      mockSync.refreshSnapshot
        .mockReturnValueOnce(first.promise)
        .mockReturnValueOnce(second.promise);

      const p1 = sessionService.refresh();
      const p2 = sessionService.refresh();

      first.resolve(olderSnap);
      await p1;

      expect(sessionService.refreshing()).toBe(true);
      expect(sessionService.snapshot()).toEqual(testSnapshot);

      second.resolve(newerSnap);
      await p2;

      expect(sessionService.refreshing()).toBe(false);
      expect(sessionService.invitations()[1].group_name).toBe('Nueva 2');
      expect(sessionService.invitations()[2].group_name).toBe('Nueva 3');
    });

    it('el error de una actualización vieja no se muestra ni limpia refreshing antes de tiempo', async () => {
      await sessionService.open('event-1');

      const newerSnap = snapshotWithGroups('event-1', ['Buena 1', 'Buena 2', 'Buena 3']);

      const first = createDeferred<ArrivalSnapshot>();
      const second = createDeferred<ArrivalSnapshot>();
      mockSync.refreshSnapshot
        .mockReturnValueOnce(first.promise)
        .mockReturnValueOnce(second.promise);

      const p1 = sessionService.refresh();
      const p2 = sessionService.refresh();

      first.reject(new Error('Fallo viejo antes de la nueva'));
      await p1;

      expect(sessionService.error()).toBeNull();
      expect(sessionService.refreshing()).toBe(true);

      second.resolve(newerSnap);
      await p2;

      expect(sessionService.error()).toBeNull();
      expect(sessionService.refreshing()).toBe(false);
      expect(sessionService.invitations()[1].group_name).toBe('Buena 2');
      expect(sessionService.invitations()[2].group_name).toBe('Buena 3');

      const third = createDeferred<ArrivalSnapshot>();
      const fourth = createDeferred<ArrivalSnapshot>();
      mockSync.refreshSnapshot
        .mockReturnValueOnce(third.promise)
        .mockReturnValueOnce(fourth.promise);

      const p3 = sessionService.refresh();
      const p4 = sessionService.refresh();

      const newestSnap = snapshotWithGroups('event-1', ['Última 1', 'Última 2', 'Última 3']);
      fourth.resolve(newestSnap);
      await p4;

      third.reject(new Error('Fallo viejo después de la nueva'));
      await p3;

      expect(sessionService.error()).toBeNull();
      expect(sessionService.invitations()[1].group_name).toBe('Última 2');
      expect(sessionService.invitations()[2].group_name).toBe('Última 3');
    });

    it('una respuesta (buena o mala) del evento anterior no se aplica después de cambiar de evento', async () => {
      await sessionService.open('event-1');

      const event1Late = createDeferred<ArrivalSnapshot>();
      mockSync.refreshSnapshot.mockReturnValueOnce(event1Late.promise);

      const staleRefresh = sessionService.refresh();
      expect(sessionService.refreshing()).toBe(true);

      const event2Snap = snapshotWithGroups('event-2', ['Ev2 Uno', 'Ev2 Dos', 'Ev2 Tres']);
      mockStore.read.mockResolvedValueOnce({ snapshot: event2Snap, pending: [] });
      mockNetwork.online.set(false);

      await sessionService.open('event-2');
      expect(sessionService.eventId()).toBe('event-2');
      expect(sessionService.refreshing()).toBe(false);

      const event1LateSnap = snapshotWithGroups('event-1', ['Ev1 Uno', 'Ev1 Dos', 'Ev1 Tres']);
      event1Late.resolve(event1LateSnap);
      await staleRefresh;

      expect(sessionService.snapshot()).toEqual(event2Snap);
      expect(sessionService.invitations()[1].group_name).toBe('Ev2 Dos');
      expect(sessionService.invitations()[2].group_name).toBe('Ev2 Tres');
      expect(sessionService.error()).toBeNull();
      expect(sessionService.refreshing()).toBe(false);

      mockNetwork.online.set(true);
      const event2LateFail = createDeferred<ArrivalSnapshot>();
      mockSync.refreshSnapshot.mockReturnValueOnce(event2LateFail.promise);

      const staleFailingRefresh = sessionService.refresh();
      const event3Snap = snapshotWithGroups('event-3', ['Ev3 Uno', 'Ev3 Dos', 'Ev3 Tres']);
      mockStore.read.mockResolvedValueOnce({ snapshot: event3Snap, pending: [] });
      mockSync.refreshSnapshot.mockResolvedValueOnce(event3Snap);

      await sessionService.open('event-3');
      event2LateFail.reject(new Error('Error del evento 2'));
      await staleFailingRefresh;

      expect(sessionService.eventId()).toBe('event-3');
      expect(sessionService.snapshot()).toEqual(event3Snap);
      expect(sessionService.invitations()[1].group_name).toBe('Ev3 Dos');
      expect(sessionService.invitations()[2].group_name).toBe('Ev3 Tres');
      expect(sessionService.error()).toBeNull();
      expect(sessionService.refreshing()).toBe(false);
    });
  });
});
