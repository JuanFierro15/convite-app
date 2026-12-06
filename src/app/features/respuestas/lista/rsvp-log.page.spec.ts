import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import {
  NoticeService,
  RealtimeService,
  RsvpLogEntry,
  RsvpLogRepository,
} from '../../../core';
import { EmptyStateComponent, PaginationComponent } from '../../../shared';
import { RSVP_LOG_PAGE_SIZE, RsvpLogPage } from './rsvp-log.page';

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

describe('RsvpLogPage', () => {
  let mockNotice: { show: ReturnType<typeof vi.fn> };
  let fixture: ComponentFixture<RsvpLogPage>;
  let component: RsvpLogPage;
  let mockRsvpLogRepo: {
    list: ReturnType<typeof vi.fn>;
  };
  let mockRealtime: {
    watch: ReturnType<typeof vi.fn>;
  };
  let realtimeCallback: (() => void) | null = null;

  function makeMockEntry(id: string, name: string): RsvpLogEntry {
    return {
      id,
      invitation_id: `inv-${id}`,
      guest_id: `guest-${id}`,
      guest_name: name,
      group_name: `Grupo ${name}`,
      invitation_kind: 'group',
      previous_rsvp: 'pending',
      rsvp: 'accepted',
      source: 'guest',
      actor_name: null,
      created_at: '2026-11-07T14:50:00-05:00',
    };
  }

  function entries(from: number, to: number): RsvpLogEntry[] {
    return Array.from({ length: to - from + 1 }, (_, i) =>
      makeMockEntry(`${from + i}`, `Persona ${from + i}`),
    );
  }

  async function settle(): Promise<void> {
    await new Promise<void>((resolve) => setTimeout(resolve));
    await fixture.whenStable();
    fixture.detectChanges();
  }

  beforeEach(async () => {
    mockNotice = { show: vi.fn().mockResolvedValue(undefined) };
    mockRsvpLogRepo = {
      list: vi.fn().mockResolvedValue({ total: 0, items: [] }),
    };

    mockRealtime = {
      watch: vi.fn().mockImplementation((_eventId, _tables, onChange) => {
        realtimeCallback = onChange;
        return () => {
          realtimeCallback = null;
        };
      }),
    };

    await TestBed.configureTestingModule({
      imports: [RsvpLogPage],
      providers: [
        provideRouter([]),
        { provide: RsvpLogRepository, useValue: mockRsvpLogRepo },
        { provide: RealtimeService, useValue: mockRealtime },
        { provide: NoticeService, useValue: mockNotice },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(RsvpLogPage);
    fixture.componentRef.setInput('id', 'event-123');
    component = fixture.componentInstance;
  });

  it('requests limit 10, offset 0 on initial enter', async () => {
    const items = [makeMockEntry('1', 'Persona 1'), makeMockEntry('2', 'Persona 2')];
    mockRsvpLogRepo.list.mockResolvedValue({ total: 2, items });

    component.ionViewWillEnter();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(mockRsvpLogRepo.list).toHaveBeenCalledWith('event-123', {
      limit: RSVP_LOG_PAGE_SIZE,
      offset: 0,
    });
    expect(component.entries()).toHaveLength(2);
    expect(component.page()).toBe(1);
    expect(component.total()).toBe(2);
  });

  it('requests offset 10 when clicking next page', async () => {
    const page1Items = Array.from({ length: 10 }, (_, i) => makeMockEntry(`${i + 1}`, `Persona ${i + 1}`));
    const page2Items = [makeMockEntry('11', 'Persona 11')];

    mockRsvpLogRepo.list.mockResolvedValueOnce({ total: 11, items: page1Items });
    component.ionViewWillEnter();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(component.page()).toBe(1);
    expect(component.totalPages()).toBe(2);

    mockRsvpLogRepo.list.mockResolvedValueOnce({ total: 11, items: page2Items });

    const paginationDebug = fixture.debugElement.query(By.directive(PaginationComponent));
    expect(paginationDebug).toBeTruthy();
    const paginationComponent = paginationDebug.componentInstance as PaginationComponent;
    paginationComponent.next.emit();

    await fixture.whenStable();
    fixture.detectChanges();

    expect(mockRsvpLogRepo.list).toHaveBeenLastCalledWith('event-123', {
      limit: RSVP_LOG_PAGE_SIZE,
      offset: 10,
    });
    expect(component.page()).toBe(2);
    expect(component.entries()).toHaveLength(1);
  });

  it('renders total text in singular and plural', async () => {
    mockRsvpLogRepo.list.mockResolvedValueOnce({
      total: 1,
      items: [makeMockEntry('1', 'Persona 1')],
    });
    component.ionViewWillEnter();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(component.totalText()).toBe('1 respuesta registrada');
    let labelEl = fixture.debugElement.query(By.css('.totals-label'));
    expect(labelEl.nativeElement.textContent.trim()).toBe('1 respuesta registrada');

    mockRsvpLogRepo.list.mockResolvedValueOnce({
      total: 5,
      items: Array.from({ length: 5 }, (_, i) => makeMockEntry(`${i + 1}`, `Persona ${i + 1}`)),
    });
    await component.loadPage(1);
    fixture.detectChanges();

    expect(component.totalText()).toBe('5 respuestas registradas');
    labelEl = fixture.debugElement.query(By.css('.totals-label'));
    expect(labelEl.nativeElement.textContent.trim()).toBe('5 respuestas registradas');
  });

  it('renders loading state on first load', () => {
    component.loading.set(true);
    component.entries.set([]);
    component.error.set(null);
    fixture.detectChanges();

    const spinner = fixture.debugElement.query(By.css('.loading-state ion-spinner'));
    expect(spinner).toBeTruthy();
    const text = fixture.debugElement.query(By.css('.loading-text'));
    expect(text.nativeElement.textContent).toContain('Cargando respuestas...');
  });

  it('renders error state and retries on action', async () => {
    mockRsvpLogRepo.list.mockRejectedValueOnce(new Error('Fallo de red'));
    component.ionViewWillEnter();
    await fixture.whenStable();
    fixture.detectChanges();

    const emptyStateDebug = fixture.debugElement.query(By.directive(EmptyStateComponent));
    expect(emptyStateDebug).toBeTruthy();
    const emptyState = emptyStateDebug.componentInstance as EmptyStateComponent;
    expect(emptyState.message()).toBe('Fallo de red');
    expect(emptyState.actionLabel()).toBe('Reintentar');

    mockRsvpLogRepo.list.mockResolvedValueOnce({
      total: 1,
      items: [makeMockEntry('1', 'Persona 1')],
    });
    await component.retryLoad();
    fixture.detectChanges();

    expect(component.error()).toBeNull();
    expect(component.entries()).toHaveLength(1);
  });

  it('renders empty state when total is 0', async () => {
    mockRsvpLogRepo.list.mockResolvedValue({ total: 0, items: [] });
    component.ionViewWillEnter();
    await fixture.whenStable();
    fixture.detectChanges();

    const emptyStateDebug = fixture.debugElement.query(By.directive(EmptyStateComponent));
    expect(emptyStateDebug).toBeTruthy();
    const emptyState = emptyStateDebug.componentInstance as EmptyStateComponent;
    expect(emptyState.message()).toBe('Todavía nadie ha respondido.');
    expect(emptyState.actionLabel()).toBeUndefined();
  });

  it('drops to the last valid page if current page exceeds total on reload', async () => {
    mockRsvpLogRepo.list.mockResolvedValueOnce({ total: 11, items: entries(1, 10) });
    component.ionViewWillEnter();
    await settle();

    mockRsvpLogRepo.list.mockResolvedValueOnce({ total: 11, items: [makeMockEntry('11', 'Persona 11')] });
    component.goToNextPage();
    await settle();
    expect(component.page()).toBe(2);

    mockRsvpLogRepo.list
      .mockResolvedValueOnce({ total: 8, items: [] }) // la página 2 ya no existe
      .mockResolvedValueOnce({ total: 8, items: entries(1, 8) }); // última página válida

    await component.reloadCurrentPage();
    fixture.detectChanges();

    expect(component.page()).toBe(1);
    expect(component.totalPages()).toBe(1);
    expect(component.entries()).toHaveLength(8);
    expect(component.entries()[1].id).toBe('2');
    expect(component.entries()[7].id).toBe('8');
  });

  describe('carga ordenada', () => {
    async function enterWithTwoPages(): Promise<void> {
      mockRsvpLogRepo.list.mockResolvedValueOnce({ total: 20, items: entries(1, 10) });
      component.ionViewWillEnter();
      await settle();
      expect(component.page()).toBe(1);
    }

    it('C7: pasar a la página 2 mientras la recarga de la 1 responde tarde no hace saltar la página', async () => {
      await enterWithTwoPages();
      const stalePage1 = deferred<{ total: number; items: RsvpLogEntry[] }>();
      mockRsvpLogRepo.list.mockReturnValueOnce(stalePage1.promise);
      realtimeCallback?.();

      mockRsvpLogRepo.list.mockResolvedValueOnce({ total: 20, items: entries(11, 20) });
      component.goToNextPage();
      await settle();
      expect(component.page()).toBe(2);

      stalePage1.resolve({ total: 20, items: entries(1, 10) });
      await settle();

      expect(component.page()).toBe(2);
      expect(component.entries()).toHaveLength(10);
      expect(component.entries()[1].id).toBe('12');
      expect(component.entries()[9].id).toBe('20');
    });

    it('C8: un aviso de Realtime tras pedir la página 2 y antes de que responda recarga la 2', async () => {
      await enterWithTwoPages();
      const page2 = deferred<{ total: number; items: RsvpLogEntry[] }>();
      mockRsvpLogRepo.list.mockReturnValueOnce(page2.promise);
      component.goToNextPage();

      mockRsvpLogRepo.list.mockResolvedValueOnce({ total: 20, items: entries(11, 20) });
      realtimeCallback?.();

      expect(mockRsvpLogRepo.list).toHaveBeenLastCalledWith('event-123', {
        limit: RSVP_LOG_PAGE_SIZE,
        offset: 10,
      });
      page2.resolve({ total: 20, items: entries(11, 20) });
      await settle();
      expect(component.page()).toBe(2);
    });

    it('C9: una recarga fallida por Realtime conserva la página y las filas, y muestra el aviso', async () => {
      await enterWithTwoPages();
      mockRsvpLogRepo.list.mockRejectedValueOnce(new Error('Sin conexión'));
      realtimeCallback?.();
      await settle();

      expect(component.error()).toBeNull();
      expect(component.page()).toBe(1);
      expect(component.entries()).toHaveLength(10);
      expect(component.entries()[9].id).toBe('10');
      expect(mockNotice.show).toHaveBeenCalledWith('Sin conexión', 'danger');
      expect(fixture.debugElement.query(By.directive(EmptyStateComponent))).toBeNull();
    });

    it('C9: un cambio de página fallido conserva la página y la recarga siguiente pide la que se ve', async () => {
      await enterWithTwoPages();
      mockRsvpLogRepo.list.mockRejectedValueOnce(new Error('Sin conexión'));
      component.goToNextPage();
      await settle();

      expect(component.error()).toBeNull();
      expect(component.page()).toBe(1);
      expect(component.entries()).toHaveLength(10);
      expect(mockNotice.show).toHaveBeenCalledWith('Sin conexión', 'danger');

      mockRsvpLogRepo.list.mockResolvedValueOnce({ total: 20, items: entries(1, 10) });
      realtimeCallback?.();
      expect(mockRsvpLogRepo.list).toHaveBeenLastCalledWith('event-123', {
        limit: RSVP_LOG_PAGE_SIZE,
        offset: 0,
      });
    });

    it('C9: la primera carga fallida sigue mostrando el error a pantalla completa', async () => {
      mockRsvpLogRepo.list.mockRejectedValueOnce(new Error('Fallo de red'));
      component.ionViewWillEnter();
      await settle();

      expect(component.error()).toBe('Fallo de red');
      expect(mockNotice.show).not.toHaveBeenCalled();
      expect(fixture.debugElement.query(By.directive(EmptyStateComponent))).toBeTruthy();
    });

    it('C10: un borrado que deja la página 2 fuera de rango trae la última válida sin estado intermedio', async () => {
      mockRsvpLogRepo.list.mockResolvedValueOnce({ total: 11, items: entries(1, 10) });
      component.ionViewWillEnter();
      await settle();
      mockRsvpLogRepo.list.mockResolvedValueOnce({ total: 11, items: [makeMockEntry('11', 'Persona 11')] });
      component.goToNextPage();
      await settle();
      expect(component.page()).toBe(2);

      const lastValid = deferred<{ total: number; items: RsvpLogEntry[] }>();
      mockRsvpLogRepo.list
        .mockResolvedValueOnce({ total: 10, items: [] })
        .mockReturnValueOnce(lastValid.promise);
      realtimeCallback?.();
      await settle();

      expect(mockRsvpLogRepo.list).toHaveBeenLastCalledWith('event-123', {
        limit: RSVP_LOG_PAGE_SIZE,
        offset: 0,
      });
      // Mientras llega la última página válida no se escribe nada a medias.
      expect(component.page()).toBe(2);
      expect(component.total()).toBe(11);
      expect(component.entries()).toHaveLength(1);

      lastValid.resolve({ total: 10, items: entries(1, 10) });
      await settle();

      expect(component.page()).toBe(1);
      expect(component.total()).toBe(10);
      expect(component.entries()).toHaveLength(10);
      expect(component.entries()[1].id).toBe('2');
      expect(component.entries()[9].id).toBe('10');
    });

    it('C10: si tras los intentos de ajuste el total sigue bajando, aplica página y filas de la misma consulta', async () => {
      mockRsvpLogRepo.list.mockResolvedValueOnce({ total: 50, items: entries(1, 10) });
      component.ionViewWillEnter();
      await settle();

      mockRsvpLogRepo.list
        .mockResolvedValueOnce({ total: 35, items: [] }) // pág 5 -> última 4
        .mockResolvedValueOnce({ total: 25, items: [] }) // pág 4 -> última 3
        .mockResolvedValueOnce({ total: 15, items: [] }) // pág 3 -> última 2
        .mockResolvedValueOnce({ total: 5, items: [] }) // pág 2 -> última 1
        .mockResolvedValueOnce({ total: 5, items: entries(1, 5) }); // fallback pág 1

      await component.loadPage(5);
      fixture.detectChanges();

      expect(component.page()).toBe(1);
      expect(component.total()).toBe(5);
      expect(component.entries()).toHaveLength(5);
      expect(component.entries()[1].id).toBe('2');
      expect(component.entries()[4].id).toBe('5');
    });

    it('al cambiar de evento vuelve a la página 1 y descarta la carga pendiente del evento anterior', async () => {
      await enterWithTwoPages();
      const stale = deferred<{ total: number; items: RsvpLogEntry[] }>();
      mockRsvpLogRepo.list.mockReturnValueOnce(stale.promise);
      realtimeCallback?.();

      fixture.componentRef.setInput('id', 'event-456');
      mockRsvpLogRepo.list.mockResolvedValueOnce({ total: 1, items: [makeMockEntry('99', 'Persona 99')] });
      component.ionViewWillEnter();
      await settle();

      stale.resolve({ total: 20, items: entries(1, 10) });
      await settle();

      expect(component.page()).toBe(1);
      expect(component.total()).toBe(1);
      expect(component.entries()).toHaveLength(1);
      expect(component.entries()[0].id).toBe('99');
    });
  });

  it('watches realtime tables rsvp_log, guests and invitations and stops on leave', () => {
    component.ionViewWillEnter();
    expect(mockRealtime.watch).toHaveBeenCalledWith(
      'event-123',
      ['rsvp_log', 'guests', 'invitations'],
      expect.any(Function),
      expect.anything(),
    );

    component.ionViewWillLeave();
    expect(realtimeCallback).toBeNull();
  });
});
