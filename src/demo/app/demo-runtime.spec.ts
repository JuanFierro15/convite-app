import { TestBed } from '@angular/core/testing';
import { Preferences } from '@capacitor/preferences';
import { ArrivalSnapshot, PendingArrival } from '../../app/core/arrivals/arrival.models';
import { ArrivalStoreService } from '../../app/core/arrivals/arrival-store.service';
import { DEMO_SERVER } from './demo-runtime';

const COPY_KEY = 'convite.demo';
const EVENT_IDS = ['evento-uno', 'evento-dos', 'evento-tres'];

/** 22 de diciembre de 2026 a las 23:59 en Bogotá: en UTC ya es 23. */
const LAST_MINUTE = new Date('2026-12-23T04:59:00.000Z');
const NEXT_DAY = new Date('2026-12-23T05:00:00.000Z');

describe('Listas de llegadas guardadas al abrir la demo', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers({ toFake: ['Date'], now: LAST_MINUTE });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  /** Como recargar la página: la app nueva solo conserva lo que quedó en el navegador. */
  function openDemo(): ArrivalStoreService {
    TestBed.resetTestingModule();
    TestBed.inject(DEMO_SERVER);
    return TestBed.inject(ArrivalStoreService);
  }

  async function saveLists(store: ArrivalStoreService): Promise<void> {
    for (const eventId of EVENT_IDS) {
      await store.mutate(eventId, () => ({
        snapshot: { version: 1, eventId, invitations: [] } as unknown as ArrivalSnapshot,
        pending: [{ guestId: 'invitado' } as PendingArrival],
        result: undefined,
      }));
    }
  }

  async function savedLists(store: ArrivalStoreService): Promise<string[]> {
    const withSnapshot = (await store.listSnapshots()).map((snapshot) => snapshot.eventId);
    return [...withSnapshot, ...(await store.eventIdsWithPending())].sort();
  }

  const ALL_LISTS = [...EVENT_IDS, ...EVENT_IDS].sort();
  const copyDay = () => (JSON.parse(localStorage.getItem(COPY_KEY) ?? '{}') as { day: string }).day;

  it('el mismo día se conservan, también en el último minuto', async () => {
    vi.setSystemTime(new Date('2026-12-22T05:00:00.000Z'));
    await saveLists(openDemo());
    vi.setSystemTime(LAST_MINUTE);
    await expect(savedLists(openDemo())).resolves.toEqual(ALL_LISTS);
    expect(copyDay()).toBe('2026-12-22');
  });

  it('al otro día en Bogotá no queda ninguna, y lo demás del navegador sigue', async () => {
    const store = openDemo();
    await saveLists(store);
    await Preferences.set({ key: 'convite.lastUser', value: 'alguien' });
    localStorage.setItem('sesion', 'abierta');
    vi.setSystemTime(NEXT_DAY);
    await expect(savedLists(openDemo())).resolves.toEqual([]);
    expect(copyDay()).toBe('2026-12-23');
    expect((await Preferences.get({ key: 'convite.lastUser' })).value).toBe('alguien');
    expect(localStorage.getItem('sesion')).toBe('abierta');
  });

  it('se borran sin esperas, antes de que otra parte de la app las lea', async () => {
    await saveLists(openDemo());
    const lists = () => Object.keys(localStorage).filter((key) => key.includes('arrivals'));
    expect(lists()).toHaveLength(6);
    vi.setSystemTime(NEXT_DAY);
    openDemo();
    expect(lists()).toEqual([]);
  });

  it('también se borran si al otro día no cabe la copia nueva', async () => {
    await saveLists(openDemo());
    vi.setSystemTime(NEXT_DAY);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Sin espacio', 'QuotaExceededError');
    });
    await expect(savedLists(openDemo())).resolves.toEqual([]);
  });

  it('reiniciar no las toca: si falla por espacio, no se pierde nada', async () => {
    const store = openDemo();
    await saveLists(store);
    TestBed.inject(DEMO_SERVER).reset();
    await expect(savedLists(store)).resolves.toEqual(ALL_LISTS);
  });

  it('con el almacenamiento bloqueado la demo abre igual', () => {
    vi.spyOn(globalThis, 'localStorage', 'get').mockImplementation(() => {
      throw new DOMException('Acceso denegado', 'SecurityError');
    });
    expect(() => openDemo()).not.toThrow();
  });
});
