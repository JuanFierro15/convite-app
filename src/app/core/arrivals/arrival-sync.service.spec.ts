import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AuthService } from '../auth/auth.service';
import { ArrivalSnapshot } from './arrival.models';
import { ArrivalStoreService } from './arrival-store.service';
import { ArrivalSyncService } from './arrival-sync.service';
import { ArrivalsRepository } from './arrivals.repository';
import { NetworkStatusService } from './network-status.service';

function makeSnapshot(eventId: string, tag: string): ArrivalSnapshot {
  return {
    version: 1,
    eventId,
    userId: 'user-1',
    downloadedAt: tag,
    event: { id: eventId, name: 'Evento Ejemplo', theme_id: 'default', starts_at: '2026-11-29' },
    invitations: [],
  };
}

function deferred<T>(): {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason: unknown) => void;
} {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('ArrivalSyncService', () => {
  let syncService: ArrivalSyncService;
  let mockStore: {
    read: ReturnType<typeof vi.fn>;
    mutate: ReturnType<typeof vi.fn>;
    eventIdsWithPending: ReturnType<typeof vi.fn>;
    pendingTotal: ReturnType<typeof vi.fn>;
  };
  let mockRepo: {
    record: ReturnType<typeof vi.fn>;
    download: ReturnType<typeof vi.fn>;
  };
  let mockNetwork: {
    online: ReturnType<typeof signal<boolean>>;
    onReconnect: ReturnType<typeof vi.fn>;
  };
  let mockAuth: {
    session: ReturnType<typeof signal<unknown>>;
    user: ReturnType<typeof signal<unknown>>;
    tryRestoreSession: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    mockStore = {
      read: vi.fn().mockResolvedValue({ snapshot: null, pending: [] }),
      mutate: vi.fn().mockImplementation((_id, fn) =>
        fn({ snapshot: null, pending: [] }),
      ),
      eventIdsWithPending: vi.fn().mockResolvedValue([]),
      pendingTotal: vi.fn().mockResolvedValue(0),
    };

    mockRepo = {
      record: vi.fn().mockResolvedValue([]),
      download: vi.fn().mockResolvedValue({
        version: 1,
        eventId: 'event-1',
        userId: 'user-1',
        downloadedAt: '2026-11-29T10:00:00-05:00',
        event: { id: 'event-1', name: 'Test', theme_id: 'default', starts_at: '2026-11-29' },
        invitations: [],
      }),
    };

    mockNetwork = {
      online: signal(true),
      onReconnect: vi.fn().mockReturnValue(() => {}),
    };

    mockAuth = {
      session: signal({ user: { id: 'user-1' } }),
      user: signal({ id: 'user-1' }),
      tryRestoreSession: vi.fn().mockResolvedValue(true),
    };

    TestBed.configureTestingModule({
      providers: [
        { provide: ArrivalStoreService, useValue: mockStore },
        { provide: ArrivalsRepository, useValue: mockRepo },
        { provide: NetworkStatusService, useValue: mockNetwork },
        { provide: AuthService, useValue: mockAuth },
      ],
    });

    syncService = TestBed.inject(ArrivalSyncService);
  });

  afterEach(() => {
    syncService.stop();
  });

  it('does nothing when offline or when no session exists', async () => {
    mockNetwork.online.set(false);
    await syncService.syncAll();
    expect(mockRepo.record).not.toHaveBeenCalled();

    mockNetwork.online.set(true);
    mockAuth.session.set(null);
    await syncService.syncAll();
    expect(mockRepo.record).not.toHaveBeenCalled();
  });

  it('syncs pending arrivals, mutates store, and redownloads snapshot when changes occurred', async () => {
    mockStore.read.mockResolvedValueOnce({
      snapshot: {
        version: 1,
        eventId: 'event-1',
        userId: 'user-1',
        downloadedAt: '2026-11-29T10:00:00-05:00',
        event: { id: 'event-1', name: 'Test', theme_id: 'default', starts_at: '2026-11-29' },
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
                arrived_at: null,
                arrived_by: null,
              },
            ],
          },
        ],
      },
      pending: [
        {
          guestId: 'g-1',
          invitationId: 'inv-1',
          arrivedAt: '2026-11-29T15:00:00-05:00',
          recordedBy: 'user-1',
        },
      ],
    }).mockResolvedValue({
      snapshot: null,
      pending: [],
    });

    mockRepo.record.mockResolvedValueOnce([
      { guest_id: 'g-1', status: 'recorded', arrived_at: '2026-11-29T15:00:00-05:00', arrived_by: 'user-1' },
    ]);

    await syncService.syncEvent('event-1');

    expect(mockRepo.record).toHaveBeenCalledWith('event-1', [
      { guest_id: 'g-1', arrived_at: '2026-11-29T15:00:00-05:00' },
    ]);
    expect(mockStore.mutate).toHaveBeenCalled();
    expect(mockRepo.download).toHaveBeenCalledWith('event-1', 'user-1');
    expect(syncService.lastError()).toBeNull();
  });

  it('preserves pending queue and sets lastError when record fails with network error', async () => {
    mockStore.read.mockResolvedValue({
      snapshot: null,
      pending: [
        {
          guestId: 'g-1',
          invitationId: 'inv-1',
          arrivedAt: '2026-11-29T15:00:00-05:00',
          recordedBy: 'user-1',
        },
      ],
    });

    mockRepo.record.mockRejectedValueOnce(new Error('Fallo de conexión'));

    await syncService.syncEvent('event-1');

    expect(syncService.lastError()).toBe('Fallo de conexión');
    expect(mockStore.mutate).not.toHaveBeenCalled();
  });

  it('refreshSnapshot downloads and saves fresh snapshot', async () => {
    const snapshot = await syncService.refreshSnapshot('event-1');
    expect(mockRepo.download).toHaveBeenCalledWith('event-1', 'user-1');
    expect(mockStore.mutate).toHaveBeenCalled();
    expect(snapshot.eventId).toBe('event-1');
  });

  it('dismissNotices removes notices matching eventId', () => {
    syncService['noticesSignal'].set([
      {
        eventId: 'event-1',
        guestId: 'g-1',
        fullName: 'Carlos',
        groupName: 'Familia',
        type: 'other_device',
        arrivedAt: null,
        message: 'Aviso',
      },
      {
        eventId: 'event-2',
        guestId: 'g-2',
        fullName: 'Ana',
        groupName: 'Familia 2',
        type: 'not_found',
        arrivedAt: null,
        message: 'Aviso 2',
      },
    ]);

    expect(syncService.notices()).toHaveLength(2);
    syncService.dismissNotices('event-1');
    expect(syncService.notices()).toHaveLength(1);
    expect(syncService.notices()[0].eventId).toBe('event-2');
  });

  describe('descargas que se cruzan', () => {
    let saved: { eventId: string; tag: string }[];

    beforeEach(() => {
      saved = [];
      mockStore.mutate.mockImplementation(async (eventId: string, fn: (state: unknown) => {
        snapshot: ArrivalSnapshot | null;
        result: unknown;
      }) => {
        const out = fn({ snapshot: null, pending: [] });
        if (out.snapshot) {
          saved.push({ eventId, tag: out.snapshot.downloadedAt });
        }
        return out.result;
      });
    });

    const pendingState = {
      snapshot: null,
      pending: [
        {
          guestId: 'g-1',
          invitationId: 'inv-1',
          arrivedAt: '2026-11-29T15:00:00-05:00',
          recordedBy: 'user-1',
        },
      ],
    };
    const recorded = [
      { guest_id: 'g-1', status: 'recorded', arrived_at: '2026-11-29T15:00:00-05:00', arrived_by: 'user-1' },
    ];

    it('si dos descargas del mismo evento responden en orden inverso, solo se guarda la más nueva y la vieja devuelve su lista', async () => {
      const first = deferred<ArrivalSnapshot>();
      const second = deferred<ArrivalSnapshot>();
      mockRepo.download.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);

      const oldRefresh = syncService.refreshSnapshot('event-1');
      const newRefresh = syncService.refreshSnapshot('event-1');

      second.resolve(makeSnapshot('event-1', 'nueva'));
      expect((await newRefresh).downloadedAt).toBe('nueva');
      first.resolve(makeSnapshot('event-1', 'vieja'));
      expect((await oldRefresh).downloadedAt).toBe('vieja');

      expect(saved).toEqual([{ eventId: 'event-1', tag: 'nueva' }]);
      expect(syncService.changes()).toEqual({ eventId: 'event-1', version: 1 });
    });

    it('si las descargas del mismo evento terminan una tras otra, se guardan las dos y avisan las dos', async () => {
      mockRepo.download
        .mockResolvedValueOnce(makeSnapshot('event-1', 'primera'))
        .mockResolvedValueOnce(makeSnapshot('event-1', 'segunda'));

      await syncService.refreshSnapshot('event-1');
      await syncService.refreshSnapshot('event-1');

      expect(saved.map((entry) => entry.tag)).toEqual(['primera', 'segunda']);
      expect(syncService.changes()).toEqual({ eventId: 'event-1', version: 2 });
    });

    it('dos descargas de eventos distintos en paralelo se guardan las dos', async () => {
      const first = deferred<ArrivalSnapshot>();
      const second = deferred<ArrivalSnapshot>();
      mockRepo.download.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);

      const refreshA = syncService.refreshSnapshot('event-1');
      const refreshB = syncService.refreshSnapshot('event-2');
      second.resolve(makeSnapshot('event-2', 'b'));
      await refreshB;
      first.resolve(makeSnapshot('event-1', 'a'));
      await refreshA;

      expect(saved).toEqual([
        { eventId: 'event-2', tag: 'b' },
        { eventId: 'event-1', tag: 'a' },
      ]);
      expect(syncService.changes()).toEqual({ eventId: 'event-1', version: 2 });
    });

    it('una descarga que empezó antes de aplicar resultados de registro y termina después no pisa la lista', async () => {
      const refreshDownload = deferred<ArrivalSnapshot>();
      mockStore.read.mockResolvedValueOnce(pendingState).mockResolvedValue({
        snapshot: null,
        pending: [],
      });
      mockRepo.download.mockReturnValueOnce(refreshDownload.promise);
      // Sin red tras registrar, processEvent no hace su descarga final y la cruzada es la única en juego.
      mockRepo.record.mockImplementationOnce(async () => {
        mockNetwork.online.set(false);
        return recorded;
      });

      const refresh = syncService.refreshSnapshot('event-1');
      await syncService.syncEvent('event-1');
      const versionAfterRecord = syncService.changes()?.version;

      refreshDownload.resolve(makeSnapshot('event-1', 'anterior-al-registro'));
      expect((await refresh).downloadedAt).toBe('anterior-al-registro');

      expect(mockRepo.download).toHaveBeenCalledTimes(1);
      expect(saved).toEqual([]);
      expect(syncService.changes()?.version).toBe(versionAfterRecord);
    });

    it('la descarga final de processEvent sí se guarda', async () => {
      mockStore.read.mockResolvedValueOnce(pendingState).mockResolvedValue({
        snapshot: null,
        pending: [],
      });
      mockRepo.record.mockResolvedValueOnce(recorded);
      mockRepo.download.mockResolvedValueOnce(makeSnapshot('event-1', 'final'));

      await syncService.syncEvent('event-1');

      expect(saved).toEqual([{ eventId: 'event-1', tag: 'final' }]);
      expect(syncService.lastError()).toBeNull();
    });

    it('una descarga vieja que termina después de que la nueva falló tampoco se guarda', async () => {
      const first = deferred<ArrivalSnapshot>();
      const second = deferred<ArrivalSnapshot>();
      mockRepo.download.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);

      const oldRefresh = syncService.refreshSnapshot('event-1');
      const newRefresh = syncService.refreshSnapshot('event-1');
      second.reject(new Error('Sin conexión'));
      await expect(newRefresh).rejects.toThrow('Sin conexión');
      first.resolve(makeSnapshot('event-1', 'vieja'));

      expect((await oldRefresh).downloadedAt).toBe('vieja');
      expect(saved).toEqual([]);
      expect(syncService.changes()).toBeNull();
    });
  });
});
