import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { By } from '@angular/platform-browser';
import { RouterLink, provideRouter } from '@angular/router';
import {
  ArrivalSessionService,
  BudgetRepository,
  EventAttendance,
  EventContextService,
  EventRow,
  EventsRepository,
  InvitationBatchRow,
  NoticeService,
  RealtimeService,
  RsvpLogEntry,
  RsvpLogRepository,
  TaskRow,
  TasksRepository,
  formatCop,
} from '../../../core';
import { PhotoCacheService } from '../../../core/photos/photo-cache.service';
import { EventPhoto } from '../../../core/photos/photo.models';
import { PhotosRepository } from '../../../core/photos/photos.repository';
import { EventDashboardPage } from './event-dashboard.page';

const mockEvent: EventRow = {
  id: 'event-123',
  created_by: 'owner-1',
  name: 'Baby Shower Neiva',
  event_type: 'baby_shower',
  honoree_name: null,
  theme_id: 'honey-bee',
  starts_at: '2026-11-29T15:00:00-05:00',
  venue_name: 'Salón Comunitario',
  venue_address: 'Calle 10 # 5-20',
  city: 'Neiva',
  map_url: null,
  welcome_message: null,
  rsvp_deadline: '2026-11-15T23:59:59-05:00',
  team_id: null,
  created_at: '2026-10-01T00:00:00-05:00',
  updated_at: '2026-10-01T00:00:00-05:00',
};

const mockAttendance: EventAttendance = {
  rsvp: {
    accepted: 25,
    pending: 10,
    declined: 5,
    total: 40,
  },
  arrivals: {
    confirmed: 25,
    arrivedConfirmed: 18,
    arrivedUnconfirmed: 2,
    arrivedTotal: 20,
  },
};

function makeMockTask(overrides: Partial<TaskRow> = {}): TaskRow {
  return {
    id: 'task-1',
    event_id: 'event-123',
    title: 'Tarea de prueba',
    note: null,
    assignee_profile_id: null,
    due_date: '2099-12-31',
    done_at: null,
    done_by: null,
    created_at: '2026-10-01T00:00:00Z',
    updated_at: '2026-10-01T00:00:00Z',
    ...overrides,
  };
}

function makeMockPhoto(id: string, overrides: Partial<EventPhoto> = {}): EventPhoto {
  return {
    id,
    eventId: 'event-123',
    uploadedBy: 'user-1',
    uploaderName: 'Usuario 1',
    uploaderRole: 'owner',
    createdAt: '2026-11-10T12:00:00-05:00',
    width: 1600,
    height: 1200,
    sizeBytes: 150_000,
    photoPath: `event-123/${id}.jpg`,
    thumbPath: `event-123/${id}_thumb.jpg`,
    ...overrides,
  };
}

function deferred<T>(): {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (err: unknown) => void;
} {
  let resolve!: (value: T) => void;
  let reject!: (err: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('EventDashboardPage - Arrivals & Attendance', () => {
  let mockNotice: { show: ReturnType<typeof vi.fn> };
  let fixture: ComponentFixture<EventDashboardPage>;
  let component: EventDashboardPage;
  let mockEventContext: {
    event: ReturnType<typeof signal<EventRow | null>>;
    isOwner: ReturnType<typeof signal<boolean>>;
    batches: ReturnType<typeof signal<InvitationBatchRow[]>>;
    error: ReturnType<typeof signal<string | null>>;
    loading: ReturnType<typeof signal<boolean>>;
    load: ReturnType<typeof vi.fn>;
    clear: ReturnType<typeof vi.fn>;
  };
  let mockEventsRepo: {
    attendanceFor: ReturnType<typeof vi.fn>;
  };
  let mockBudgetRepo: {
    getBudget: ReturnType<typeof vi.fn>;
    committedTotal: ReturnType<typeof vi.fn>;
  };
  let mockArrivalSession: {
    prefetch: ReturnType<typeof vi.fn>;
  };
  let mockTasksRepo: {
    list: ReturnType<typeof vi.fn>;
  };
  let mockRsvpLogRepo: {
    list: ReturnType<typeof vi.fn>;
  };
  let mockRealtime: {
    watch: ReturnType<typeof vi.fn>;
  };
  let mockPhotosRepo: {
    list: ReturnType<typeof vi.fn>;
  };
  let mockPhotoCache: {
    peek: ReturnType<typeof vi.fn>;
    getUrl: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    mockNotice = { show: vi.fn().mockResolvedValue(undefined) };
    mockEventContext = {
      event: signal(mockEvent),
      isOwner: signal(true),
      batches: signal<InvitationBatchRow[]>([]),
      error: signal(null),
      loading: signal(false),
      load: vi.fn().mockResolvedValue(undefined),
      clear: vi.fn(),
    };
    mockEventsRepo = {
      attendanceFor: vi.fn().mockResolvedValue(mockAttendance),
    };
    mockBudgetRepo = {
      getBudget: vi.fn().mockResolvedValue(null),
      committedTotal: vi.fn().mockResolvedValue(0),
    };
    mockArrivalSession = {
      prefetch: vi.fn().mockResolvedValue(undefined),
    };
    mockTasksRepo = {
      list: vi.fn().mockResolvedValue([]),
    };
    mockRsvpLogRepo = {
      list: vi.fn().mockResolvedValue({ total: 0, items: [] }),
    };
    mockRealtime = {
      watch: vi.fn().mockReturnValue(() => {}),
    };
    mockPhotosRepo = {
      list: vi.fn().mockResolvedValue([]),
    };
    mockPhotoCache = {
      peek: vi.fn().mockReturnValue(null),
      getUrl: vi.fn().mockImplementation((path: string) => Promise.resolve(`blob:${path}`)),
    };

    await TestBed.configureTestingModule({
      imports: [EventDashboardPage],
      providers: [
        provideRouter([]),
        { provide: EventContextService, useValue: mockEventContext },
        { provide: EventsRepository, useValue: mockEventsRepo },
        { provide: BudgetRepository, useValue: mockBudgetRepo },
        { provide: TasksRepository, useValue: mockTasksRepo },
        { provide: RsvpLogRepository, useValue: mockRsvpLogRepo },
        { provide: ArrivalSessionService, useValue: mockArrivalSession },
        { provide: RealtimeService, useValue: mockRealtime },
        { provide: PhotosRepository, useValue: mockPhotosRepo },
        { provide: PhotoCacheService, useValue: mockPhotoCache },
        { provide: NoticeService, useValue: mockNotice },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(EventDashboardPage);
    fixture.componentRef.setInput('id', 'event-123');
    component = fixture.componentInstance;
  });

  it('prefetches arrival list and loads attendance data on enter', async () => {
    component.ionViewWillEnter();

    expect(mockArrivalSession.prefetch).toHaveBeenCalledWith('event-123');
    expect(mockEventsRepo.attendanceFor).toHaveBeenCalledWith('event-123');

    await fixture.whenStable();
    fixture.detectChanges();

    expect(component.counts()).toEqual(mockAttendance.rsvp);
    expect(component.arrivals()).toEqual(mockAttendance.arrivals);

    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).toContain(
      'Llegadas: 18 de 25 personas confirmadas · 2 sin confirmar',
    );
  });

  it('renders enabled Llegada con QR card with correct route for owners', async () => {
    mockEventContext.isOwner.set(true);
    component.ionViewWillEnter();
    await fixture.whenStable();
    fixture.detectChanges();

    const linkElements = fixture.debugElement.queryAll(By.directive(RouterLink));
    const arrivalElement = linkElements.find((el) =>
      el.nativeElement.textContent?.includes('Llegada con QR'),
    );

    expect(arrivalElement).toBeTruthy();
    expect(
      arrivalElement?.nativeElement.classList.contains('access-card--disabled'),
    ).toBe(false);
    const routerLinkInstance = arrivalElement?.injector.get(RouterLink);
    expect(routerLinkInstance?.urlTree?.toString()).toBe('/eventos/event-123/llegadas');
    expect(arrivalElement?.nativeElement.textContent).not.toContain('Pronto');

    const titles = Array.from(
      fixture.nativeElement.querySelectorAll('.access-card__title'),
    ).map((el) => (el as HTMLElement).textContent?.trim());
    expect(titles).toContain('Invitaciones');
    expect(titles).not.toContain('Mesas');
  });

  it('renders enabled Llegada con QR card with correct route for helpers', async () => {
    mockEventContext.isOwner.set(false);
    component.ionViewWillEnter();
    await fixture.whenStable();
    fixture.detectChanges();

    const linkElements = fixture.debugElement.queryAll(By.directive(RouterLink));
    const arrivalElement = linkElements.find((el) =>
      el.nativeElement.textContent?.includes('Llegada con QR'),
    );

    expect(arrivalElement).toBeTruthy();
    expect(
      arrivalElement?.nativeElement.classList.contains('access-card--disabled'),
    ).toBe(false);
    const routerLinkInstance = arrivalElement?.injector.get(RouterLink);
    expect(routerLinkInstance?.urlTree?.toString()).toBe('/eventos/event-123/llegadas');
    expect(arrivalElement?.nativeElement.textContent).not.toContain('Pronto');
  });

  it('renders countdown card with cover image and aria-hidden wrapper', async () => {
    component.ionViewWillEnter();
    await fixture.whenStable();
    fixture.detectChanges();

    const cover = fixture.nativeElement.querySelector(
      '.countdown-card__cover',
    ) as HTMLElement | null;
    expect(cover).not.toBeNull();
    expect(cover?.getAttribute('aria-hidden')).toBe('true');

    const img = fixture.nativeElement.querySelector(
      '.countdown-card__cover img.countdown-card__cover-image',
    ) as HTMLImageElement | null;
    expect(img).not.toBeNull();
    expect(img?.getAttribute('alt')).toBe('');
    expect(img?.getAttribute('src')).toMatch(/assets\/themes\/honey-bee\/countdown\.webp$/);
  });

  it('renders countdown title, date and deadline text', async () => {
    component.ionViewWillEnter();
    await fixture.whenStable();
    fixture.detectChanges();

    const titleEl = fixture.nativeElement.querySelector(
      '.countdown-card__title',
    ) as HTMLElement | null;
    const datetimeEl = fixture.nativeElement.querySelector(
      '.countdown-card__datetime',
    ) as HTMLElement | null;
    const deadlineEl = fixture.nativeElement.querySelector(
      '.countdown-card__deadline',
    ) as HTMLElement | null;

    expect(titleEl?.textContent?.trim()).toBe(component.countdownTitle());
    expect(datetimeEl?.textContent?.replace(/\s+/g, ' ').trim()).toContain(
      component.eventDateText(),
    );
    expect(deadlineEl?.textContent?.replace(/\s+/g, ' ').trim()).toContain(
      `Límite para confirmar: ${component.deadlineDateText()}`,
    );
  });

  it('renders updated KPI attendance labels', async () => {
    component.ionViewWillEnter();
    await fixture.whenStable();
    fixture.detectChanges();

    const kpiLabels = Array.from(
      fixture.nativeElement.querySelectorAll('.kpi-card__label'),
    ).map((el) => (el as HTMLElement).textContent?.trim());

    expect(kpiLabels).toEqual(['Confirmaron', 'Sin respuesta', 'No asistirán']);
  });

  it('renders budget card with link to presupuesto and "Van $ X de $ Y" for owner with budget', async () => {
    mockEventContext.isOwner.set(true);
    mockBudgetRepo.getBudget.mockResolvedValue(5_000_000);
    mockBudgetRepo.committedTotal.mockResolvedValue(2_200_000);

    component.ionViewWillEnter();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(mockBudgetRepo.committedTotal).toHaveBeenCalledWith('event-123');

    const linkElements = fixture.debugElement.queryAll(By.directive(RouterLink));
    const budgetElement = linkElements.find((el) =>
      el.nativeElement.textContent?.includes('Presupuesto y gastos'),
    );

    expect(budgetElement).toBeTruthy();
    expect(
      budgetElement?.nativeElement.classList.contains('access-card--disabled'),
    ).toBe(false);
    const routerLinkInstance = budgetElement?.injector.get(RouterLink);
    expect(routerLinkInstance?.urlTree?.toString()).toBe('/eventos/event-123/presupuesto');
    expect(budgetElement?.nativeElement.textContent).not.toContain('Pronto');

    const summaryEl = budgetElement?.nativeElement.querySelector(
      '.access-card__summary',
    ) as HTMLElement | null;
    expect(summaryEl).not.toBeNull();
    const expectedText = `Van ${formatCop(2_200_000)} de ${formatCop(5_000_000)}`;
    expect(summaryEl?.textContent?.trim()).toBe(expectedText);
  });

  it('renders "Van $ X en gastos" summary when owner has no defined budget', async () => {
    mockEventContext.isOwner.set(true);
    mockBudgetRepo.getBudget.mockResolvedValue(null);
    mockBudgetRepo.committedTotal.mockResolvedValue(1_800_000);

    component.ionViewWillEnter();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(mockBudgetRepo.committedTotal).toHaveBeenCalledWith('event-123');

    const summaryEl = fixture.nativeElement.querySelector(
      '.access-card__summary',
    ) as HTMLElement | null;
    expect(summaryEl).not.toBeNull();
    const expectedText = `Van ${formatCop(1_800_000)} en gastos`;
    expect(summaryEl?.textContent?.trim()).toBe(expectedText);
  });

  it('renders enabled Tareas card with routerLink to tareas without Pronto for owner', async () => {
    mockEventContext.isOwner.set(true);
    mockTasksRepo.list.mockResolvedValue([]);

    component.ionViewWillEnter();
    await fixture.whenStable();
    fixture.detectChanges();

    const linkElements = fixture.debugElement.queryAll(By.directive(RouterLink));
    const tasksElement = linkElements.find((el) =>
      el.nativeElement.textContent?.includes('Tareas'),
    );

    expect(tasksElement).toBeTruthy();
    expect(
      tasksElement?.nativeElement.classList.contains('access-card--disabled'),
    ).toBe(false);
    const routerLinkInstance = tasksElement?.injector.get(RouterLink);
    expect(routerLinkInstance?.urlTree?.toString()).toBe('/eventos/event-123/tareas');
    expect(tasksElement?.nativeElement.textContent).not.toContain('Pronto');
  });

  it('renders enabled Tareas card with routerLink to tareas without Pronto for helper', async () => {
    mockEventContext.isOwner.set(false);
    mockTasksRepo.list.mockResolvedValue([]);

    component.ionViewWillEnter();
    await fixture.whenStable();
    fixture.detectChanges();

    const linkElements = fixture.debugElement.queryAll(By.directive(RouterLink));
    const tasksElement = linkElements.find((el) =>
      el.nativeElement.textContent?.includes('Tareas'),
    );

    expect(tasksElement).toBeTruthy();
    expect(
      tasksElement?.nativeElement.classList.contains('access-card--disabled'),
    ).toBe(false);
    const routerLinkInstance = tasksElement?.injector.get(RouterLink);
    expect(routerLinkInstance?.urlTree?.toString()).toBe('/eventos/event-123/tareas');
    expect(tasksElement?.nativeElement.textContent).not.toContain('Pronto');
  });

  it('displays all four tasksCardText summaries on the tasks card', async () => {
    mockEventContext.isOwner.set(true);

    mockTasksRepo.list.mockResolvedValue([]);
    component.ionViewWillEnter();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(component.tasksSummaryText()).toBe('Sin tareas');
    expect(fixture.nativeElement.textContent).toContain('Sin tareas');

    mockTasksRepo.list.mockResolvedValue([
      makeMockTask({ id: 't1', done_at: '2026-11-01T10:00:00Z' }),
    ]);
    component.ionViewWillEnter();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(component.tasksSummaryText()).toBe('Sin pendientes');
    expect(fixture.nativeElement.textContent).toContain('Sin pendientes');

    mockTasksRepo.list.mockResolvedValue([
      makeMockTask({ id: 't1', due_date: '2099-12-01' }),
      makeMockTask({ id: 't2', due_date: '2099-12-02' }),
      makeMockTask({ id: 't3', due_date: '2099-12-03' }),
      makeMockTask({ id: 't4', due_date: '2099-12-04' }),
    ]);
    component.ionViewWillEnter();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(component.tasksSummaryText()).toBe('4 pendientes');
    expect(fixture.nativeElement.textContent).toContain('4 pendientes');

    mockTasksRepo.list.mockResolvedValue([
      makeMockTask({ id: 't1', due_date: '2000-01-01' }),
      makeMockTask({ id: 't2', due_date: '2099-12-02' }),
      makeMockTask({ id: 't3', due_date: '2099-12-03' }),
      makeMockTask({ id: 't4', due_date: '2099-12-04' }),
    ]);
    component.ionViewWillEnter();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(component.tasksSummaryText()).toBe('4 pendientes, 1 vencida');
    expect(fixture.nativeElement.textContent).toContain('4 pendientes, 1 vencida');
  });

  it('calls tasksRepo.list but never BudgetRepository for helpers', async () => {
    mockEventContext.isOwner.set(false);
    mockTasksRepo.list.mockResolvedValue([]);

    component.ionViewWillEnter();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(mockTasksRepo.list).toHaveBeenCalledWith('event-123');
    expect(mockBudgetRepo.committedTotal).not.toHaveBeenCalled();
    expect(mockBudgetRepo.getBudget).not.toHaveBeenCalled();
  });

  it('renders tasks card without summary and without error toast if list fails', async () => {
    mockEventContext.isOwner.set(true);
    mockTasksRepo.list.mockRejectedValue(new Error('Network error'));

    component.ionViewWillEnter();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(mockTasksRepo.list).toHaveBeenCalledWith('event-123');
    expect(component.tasksSummaryText()).toBeNull();

    const linkElements = fixture.debugElement.queryAll(By.directive(RouterLink));
    const tasksElement = linkElements.find((el) =>
      el.nativeElement.textContent?.includes('Tareas'),
    );
    expect(tasksElement).toBeTruthy();
    expect(tasksElement?.nativeElement.querySelector('.access-card__summary')).toBeNull();
    expect(mockNotice.show).not.toHaveBeenCalled();
  });

  describe('cargas ordenadas', () => {
    const newerAttendance: EventAttendance = {
      rsvp: { accepted: 30, pending: 5, declined: 5, total: 40 },
      arrivals: {
        confirmed: 30,
        arrivedConfirmed: 21,
        arrivedUnconfirmed: 1,
        arrivedTotal: 22,
      },
    };

    async function settle(): Promise<void> {
      await new Promise<void>((resolve) => setTimeout(resolve));
      await fixture.whenStable();
      fixture.detectChanges();
    }

    it('C11: una carga inicial y una de Realtime que responden en orden inverso dejan los conteos de la más nueva', async () => {
      const initial = deferred<EventAttendance>();
      const reload = deferred<EventAttendance>();
      mockEventsRepo.attendanceFor
        .mockReturnValueOnce(initial.promise)
        .mockReturnValueOnce(reload.promise);

      component.ionViewWillEnter();
      const watchCallback = mockRealtime.watch.mock.calls[0][2] as () => void;
      watchCallback();

      reload.resolve(newerAttendance);
      await settle();
      initial.resolve(mockAttendance);
      await settle();

      expect(component.counts()).toEqual(newerAttendance.rsvp);
      expect(component.arrivals()).toEqual(newerAttendance.arrivals);
    });

    it('una respuesta vieja de tareas y fotos tampoco pisa a la más nueva', async () => {
      const oldTasks = deferred<TaskRow[]>();
      const oldPhotos = deferred<EventPhoto[]>();
      mockTasksRepo.list
        .mockReturnValueOnce(oldTasks.promise)
        .mockResolvedValueOnce([makeMockTask({ id: 'task-new' })]);
      mockPhotosRepo.list
        .mockReturnValueOnce(oldPhotos.promise)
        .mockResolvedValueOnce([makeMockPhoto('p1'), makeMockPhoto('p2')]);

      component.ionViewWillEnter();
      await settle();
      const watchCallback = mockRealtime.watch.mock.calls[0][2] as () => void;
      watchCallback();
      await settle();
      oldTasks.resolve([]);
      oldPhotos.resolve([makeMockPhoto('p9')]);
      await settle();

      expect(component.tasks()?.map((task) => task.id)).toEqual(['task-new']);
      expect(component.photoCount()).toBe(2);
      expect(component.recentPhotos()[1].id).toBe('p2');
    });

    it('las respuestas recientes viejas no pisan a las nuevas', async () => {
      const oldRecent = deferred<{ total: number; items: RsvpLogEntry[] }>();
      mockRsvpLogRepo.list
        .mockReturnValueOnce(oldRecent.promise)
        .mockResolvedValueOnce({ total: 7, items: [] });

      component.ionViewWillEnter();
      const watchCallback = mockRealtime.watch.mock.calls[0][2] as () => void;
      watchCallback();
      await settle();
      oldRecent.resolve({ total: 1, items: [] });
      await settle();

      expect(component.recentRsvpTotal()).toBe(7);
    });

    it('una recarga fallida con el evento en pantalla conserva los conteos y muestra el aviso', async () => {
      component.ionViewWillEnter();
      await settle();
      mockEventsRepo.attendanceFor.mockRejectedValueOnce(new Error('Sin conexión'));

      const watchCallback = mockRealtime.watch.mock.calls[0][2] as () => void;
      watchCallback();
      await settle();

      expect(component.counts()).toEqual(mockAttendance.rsvp);
      expect(component.arrivals()).toEqual(mockAttendance.arrivals);
      expect(mockNotice.show).toHaveBeenCalledWith('Sin conexión', 'danger');
    });

    it('sin evento cargado, un fallo del resumen no muestra aviso y el error del evento sigue a pantalla completa', async () => {
      mockEventContext.event.set(null);
      mockEventContext.error.set('No pudimos cargar el evento.');
      mockEventsRepo.attendanceFor.mockRejectedValueOnce(new Error('Sin conexión'));

      component.ionViewWillEnter();
      await settle();

      expect(mockNotice.show).not.toHaveBeenCalled();
      expect((fixture.nativeElement as HTMLElement).textContent).toContain(
        'No pudimos cargar el evento.',
      );
    });

    it('una recarga fallida por Realtime con el contexto del evento fallando conserva el panel y muestra el aviso', async () => {
      component.ionViewWillEnter();
      await settle();
      expect((fixture.nativeElement as HTMLElement).textContent).toContain('Baby Shower Neiva');
      const tasksBefore = component.tasksSummaryText();
      const photosBefore = component.photoCount();

      // Contrato nuevo: una recarga fallida del mismo evento deja el evento, el rol y las
      // tandas en el contexto y solo asigna el error.
      mockEventContext.load.mockImplementationOnce(async () => {
        mockEventContext.error.set('No pudimos cargar el evento.');
      });

      const watchCallback = mockRealtime.watch.mock.calls[0][2] as () => void;
      watchCallback();
      await settle();

      const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
      expect(text).toContain('Baby Shower Neiva');
      expect(component.error()).toBeNull();
      expect(component.tasksSummaryText()).toBe(tasksBefore);
      expect(component.photoCount()).toBe(photosBefore);
      expect(mockNotice.show).toHaveBeenCalledTimes(1);
      expect(mockNotice.show).toHaveBeenCalledWith('No pudimos cargar el evento.', 'danger');
    });

    it('C5: una recarga forzada fallida por la vista conserva el panel y avisa una sola vez', async () => {
      component.ionViewWillEnter();
      await settle();
      expect(component.counts()).toEqual(mockAttendance.rsvp);

      mockEventContext.load.mockImplementationOnce(async () => {
        mockEventContext.error.set('No pudimos cargar el evento.');
      });

      await component.retryLoad();
      await settle();

      expect(component.event()?.id).toBe('event-123');
      expect(component.counts()).toEqual(mockAttendance.rsvp);
      expect(component.arrivals()).toEqual(mockAttendance.arrivals);
      expect(mockNotice.show).toHaveBeenCalledTimes(1);
      expect(mockNotice.show).toHaveBeenCalledWith('No pudimos cargar el evento.', 'danger');
    });

    it('C5: una primera carga fallida sin evento en el contexto muestra la pantalla de error, sin aviso', async () => {
      mockEventContext.event.set(null);
      mockEventContext.isOwner.set(false);
      mockEventContext.load.mockImplementationOnce(async () => {
        mockEventContext.error.set('No pudimos cargar el evento.');
      });

      component.ionViewWillEnter();
      await settle();

      expect(mockNotice.show).not.toHaveBeenCalled();
      expect((fixture.nativeElement as HTMLElement).textContent).toContain(
        'No pudimos cargar el evento.',
      );
    });

    it('C5: si el contexto ya traía el evento, la primera carga fallida del panel lo muestra y avisa una sola vez', async () => {
      // El contexto puede traer el evento de una visita anterior, aunque esta instancia del
      // panel todavía no haya hecho una carga buena.
      mockEventContext.load.mockImplementationOnce(async () => {
        mockEventContext.error.set('No pudimos cargar el evento.');
      });

      component.ionViewWillEnter();
      await settle();

      expect((fixture.nativeElement as HTMLElement).textContent).toContain('Baby Shower Neiva');
      expect(mockNotice.show).toHaveBeenCalledTimes(1);
      expect(mockNotice.show).toHaveBeenCalledWith('No pudimos cargar el evento.', 'danger');
    });

    it('C13: no pasa isRelevantDelete a realtime.watch', () => {
      component.ionViewWillEnter();

      expect(mockRealtime.watch.mock.calls[0]).toHaveLength(4);
    });
  });

  it('includes tasks, rsvp_log and event_photos in realtime watch', () => {
    component.ionViewWillEnter();
    expect(mockRealtime.watch).toHaveBeenCalledWith(
      'event-123',
      ['events', 'guests', 'tasks', 'rsvp_log', 'event_photos'],
      expect.any(Function),
      expect.anything(),
    );
  });

  it('calls eventContext.load with { force: true } when realtime watch callback is invoked', async () => {
    component.ionViewWillEnter();
    await fixture.whenStable();

    const watchCallback = mockRealtime.watch.mock.calls[0][2] as () => void;
    mockEventContext.load.mockClear();

    watchCallback();
    await fixture.whenStable();

    expect(mockEventContext.load).toHaveBeenCalledWith('event-123', { force: true });
    expect(component.loading()).toBe(false);
  });

  it('updates countdown title from "Falta 1 día" to "Es hoy" when passing midnight in Bogota', async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2026-11-28T23:59:00-05:00'));

      component.ionViewWillEnter();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(component.countdownTitle()).toBe('Falta 1 día');
      expect(fixture.nativeElement.textContent).toContain('Falta 1 día');

      vi.advanceTimersByTime(120_000);
      fixture.detectChanges();

      expect(component.countdownTitle()).toBe('Es hoy');
      expect(fixture.nativeElement.textContent).toContain('Es hoy');
    } finally {
      component.ionViewWillLeave();
      vi.useRealTimers();
    }
  });

  it('counts task due on Nov 28 as overdue after midnight without reloading tasks', async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2026-11-28T23:59:00-05:00'));

      mockTasksRepo.list.mockResolvedValue([
        makeMockTask({
          id: 'task-nov-28',
          due_date: '2026-11-28',
          done_at: null,
        }),
      ]);

      component.ionViewWillEnter();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(mockTasksRepo.list).toHaveBeenCalledTimes(1);
      expect(component.tasksSummaryText()).toBe('1 pendiente');
      expect(fixture.nativeElement.textContent).toContain('1 pendiente');

      vi.advanceTimersByTime(120_000);
      fixture.detectChanges();

      expect(mockTasksRepo.list).toHaveBeenCalledTimes(1);
      expect(component.tasksSummaryText()).toBe('1 pendiente, 1 vencida');
      expect(fixture.nativeElement.textContent).toContain('1 pendiente, 1 vencida');
    } finally {
      component.ionViewWillLeave();
      vi.useRealTimers();
    }
  });

  it('does not render budget card or mentions and never calls committedTotal for helpers', async () => {
    mockEventContext.isOwner.set(false);
    mockBudgetRepo.getBudget.mockResolvedValue(5_000_000);

    component.ionViewWillEnter();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(mockBudgetRepo.committedTotal).not.toHaveBeenCalled();
    expect(mockBudgetRepo.getBudget).not.toHaveBeenCalled();
    const domText = fixture.nativeElement.textContent ?? '';
    expect(domText).not.toContain('Presupuesto');
    expect(domText).not.toContain('5.000.000');
    expect(domText).not.toContain('5000000');
    expect(component.budgetSummaryText()).toBeNull();
  });

  it('renders budget card without summary and without error toast if committedTotal fails', async () => {
    mockEventContext.isOwner.set(true);
    mockBudgetRepo.committedTotal.mockRejectedValue(new Error('Fetch failed'));

    component.ionViewWillEnter();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(mockBudgetRepo.committedTotal).toHaveBeenCalledWith('event-123');
    expect(component.budgetSummaryText()).toBeNull();

    const linkElements = fixture.debugElement.queryAll(By.directive(RouterLink));
    const budgetElement = linkElements.find((el) =>
      el.nativeElement.textContent?.includes('Presupuesto y gastos'),
    );
    expect(budgetElement).toBeTruthy();
    expect(budgetElement?.nativeElement.querySelector('.access-card__summary')).toBeNull();
    expect(mockNotice.show).not.toHaveBeenCalled();
  });

  it('renders budget card without summary and without error toast if getBudget fails', async () => {
    mockBudgetRepo.getBudget.mockRejectedValue(new Error('Fetch failed'));
    mockBudgetRepo.committedTotal.mockResolvedValue(2_200_000);

    component.ionViewWillEnter();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(mockBudgetRepo.getBudget).toHaveBeenCalledWith('event-123');
    expect(component.budgetSummaryText()).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('Presupuesto y gastos');
    expect(mockNotice.show).not.toHaveBeenCalled();
  });

  it('pide committedTotal sin esperar a que responda getBudget', async () => {
    let resolveBudget: (value: number) => void = () => {};
    mockBudgetRepo.getBudget.mockReturnValue(
      new Promise<number>((resolve) => {
        resolveBudget = resolve;
      }),
    );
    mockBudgetRepo.committedTotal.mockResolvedValue(100);

    component.ionViewWillEnter();
    await vi.waitFor(() => expect(mockBudgetRepo.committedTotal).toHaveBeenCalledTimes(1));
    expect(component.budgetSummaryText()).toBeNull();

    resolveBudget(0);
    await vi.waitFor(() =>
      expect(component.budgetSummaryText()).toBe(`Van ${formatCop(100)} de ${formatCop(0)}`),
    );
  });

  it('resets budgetSummaryText and tasksSummaryText to null when changing event on enter', async () => {
    component.budgetSummaryText.set('Van $ 500.000 en gastos');
    component.tasks.set([makeMockTask()]);
    mockEventContext.event.set(mockEvent);

    fixture.componentRef.setInput('id', 'event-999');
    component.ionViewWillEnter();

    expect(mockEventContext.clear).toHaveBeenCalled();
    expect(component.budgetSummaryText()).toBeNull();
    expect(component.tasksSummaryText()).toBeNull();
  });

  describe('Recent RSVP Section', () => {
    function makeMockRsvpEntry(id: string, name: string): RsvpLogEntry {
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

    it('renders up to 3 recent rsvps and "Ver todas (N)" button pointing to /eventos/{id}/respuestas', async () => {
      const items = [
        makeMockRsvpEntry('1', 'Persona 1'),
        makeMockRsvpEntry('2', 'Persona 2'),
        makeMockRsvpEntry('3', 'Persona 3'),
      ];
      mockRsvpLogRepo.list.mockResolvedValue({ total: 12, items });

      component.ionViewWillEnter();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(mockRsvpLogRepo.list).toHaveBeenCalledWith('event-123', { limit: 3, offset: 0 });

      const itemElements = fixture.debugElement.queryAll(By.css('app-rsvp-log-item'));
      expect(itemElements).toHaveLength(3);

      const viewAllBtn = fixture.debugElement.query(
        By.css('.recent-rsvp-card ion-button[expand="block"]'),
      );
      expect(viewAllBtn).toBeTruthy();
      expect(viewAllBtn.nativeElement.textContent).toContain('Ver todas (12)');
      const routerLinkInstance = viewAllBtn.injector.get(RouterLink);
      expect(routerLinkInstance.urlTree?.toString()).toBe('/eventos/event-123/respuestas');
    });

    it('renders empty message when total === 0 and does not render "Ver todas"', async () => {
      mockRsvpLogRepo.list.mockResolvedValue({ total: 0, items: [] });

      component.ionViewWillEnter();
      await fixture.whenStable();
      fixture.detectChanges();

      const itemElements = fixture.debugElement.queryAll(By.css('app-rsvp-log-item'));
      expect(itemElements).toHaveLength(0);

      const emptyText = fixture.debugElement.query(By.css('.recent-rsvp-card p.text-body'));
      expect(emptyText?.nativeElement.textContent).toContain('Todavía nadie ha respondido.');

      const viewAllBtn = fixture.debugElement.query(
        By.css('.recent-rsvp-card ion-button[expand="block"]'),
      );
      expect(viewAllBtn).toBeNull();
    });

    it('displays error and "Reintentar" button without breaking the rest of dashboard when rsvp load fails', async () => {
      mockRsvpLogRepo.list.mockRejectedValue(new Error('Connection failed'));

      component.ionViewWillEnter();
      await fixture.whenStable();
      fixture.detectChanges();

      const errorText = fixture.debugElement.query(By.css('.recent-rsvp-card p.text-body'));
      expect(errorText?.nativeElement.textContent).toContain('No pudimos cargar las respuestas.');

      const retryBtn = fixture.debugElement.query(By.css('.recent-rsvp-card ion-button'));
      expect(retryBtn?.nativeElement.textContent).toContain('Reintentar');

      expect(fixture.nativeElement.textContent).toContain('Resumen de asistencia');
      expect(component.counts().total).toBe(40);

      mockRsvpLogRepo.list.mockResolvedValue({
        total: 1,
        items: [makeMockRsvpEntry('1', 'Persona 1')],
      });
      await component.retryRecentRsvp();
      fixture.detectChanges();

      expect(mockRsvpLogRepo.list).toHaveBeenCalledTimes(2);
      expect(component.recentRsvpEntries()).toHaveLength(1);
    });

    it('clears previous event recent rsvps when changing event on enter', () => {
      component.recentRsvpEntries.set([makeMockRsvpEntry('1', 'Persona 1')]);
      component.recentRsvpTotal.set(1);
      mockEventContext.event.set(mockEvent);

      fixture.componentRef.setInput('id', 'event-999');
      component.ionViewWillEnter();

      expect(component.recentRsvpEntries()).toEqual([]);
      expect(component.recentRsvpTotal()).toBe(0);
    });
  });

  describe('Gallery Card Section', () => {
    function getCardAriaLabel(cardEl: HTMLElement): string | null {
      return (
        cardEl.getAttribute('aria-label') ??
        cardEl.shadowRoot?.querySelector('.card-native')?.getAttribute('aria-label') ??
        null
      );
    }

    it('renders "Sin fotos todavía" and aria-label "Galería, sin fotos" when there are no photos', async () => {
      mockPhotosRepo.list.mockResolvedValue([]);

      component.ionViewWillEnter();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(mockPhotosRepo.list).toHaveBeenCalledWith('event-123');
      expect(component.photoCount()).toBe(0);
      expect(component.photoSummaryText()).toBe('Sin fotos todavía');
      expect(component.hasPhotos()).toBe(false);

      const linkElements = fixture.debugElement.queryAll(By.directive(RouterLink));
      const galleryCard = linkElements.find((el) =>
        el.nativeElement.textContent?.includes('Galería'),
      );
      expect(galleryCard).toBeTruthy();

      const routerLinkInstance = galleryCard?.injector.get(RouterLink);
      expect(routerLinkInstance?.urlTree?.toString()).toBe('/eventos/event-123/galeria');

      const cardNative = galleryCard?.nativeElement as HTMLElement;
      expect(getCardAriaLabel(cardNative)).toBe('Galería, sin fotos');
      expect(cardNative.textContent).toContain('Sin fotos todavía');

      const parentCol = cardNative.closest('ion-col');
      expect(parentCol?.getAttribute('size')).toBe('6');
    });

    it('renders "5 fotos", 3 thumbnails and "Ver ›" when there are 5 photos', async () => {
      const photos = [
        makeMockPhoto('1'),
        makeMockPhoto('2'),
        makeMockPhoto('3'),
        makeMockPhoto('4'),
        makeMockPhoto('5'),
      ];
      mockPhotosRepo.list.mockResolvedValue(photos);

      component.ionViewWillEnter();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(component.photoCount()).toBe(5);
      expect(component.photoSummaryText()).toBe('5 fotos');
      expect(component.hasPhotos()).toBe(true);

      const linkElements = fixture.debugElement.queryAll(By.directive(RouterLink));
      const galleryCard = linkElements.find((el) =>
        el.nativeElement.textContent?.includes('Galería'),
      );
      expect(galleryCard).toBeTruthy();

      const cardNative = galleryCard?.nativeElement as HTMLElement;
      expect(getCardAriaLabel(cardNative)).toBe('Galería, 5 fotos');
      expect(cardNative.textContent).toContain('5 fotos');
      expect(cardNative.textContent).toContain('Ver ›');

      const parentCol = cardNative.closest('ion-col');
      expect(parentCol?.getAttribute('size')).toBe('12');

      expect(mockPhotoCache.getUrl).toHaveBeenCalledTimes(3);
      expect(mockPhotoCache.getUrl).toHaveBeenCalledWith('event-123/1_thumb.jpg');
      expect(mockPhotoCache.getUrl).toHaveBeenCalledWith('event-123/2_thumb.jpg');
      expect(mockPhotoCache.getUrl).toHaveBeenCalledWith('event-123/3_thumb.jpg');

      const thumbImgs = fixture.debugElement.queryAll(By.css('.access-card__gallery-thumb'));
      expect(thumbImgs).toHaveLength(3);
      for (const img of thumbImgs) {
        expect(img.nativeElement.getAttribute('alt')).toBe('');
      }
    });

    it('renders "1 foto" and 1 thumbnail when there is 1 photo', async () => {
      mockPhotosRepo.list.mockResolvedValue([makeMockPhoto('1')]);

      component.ionViewWillEnter();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(component.photoCount()).toBe(1);
      expect(component.photoSummaryText()).toBe('1 foto');
      expect(component.hasPhotos()).toBe(true);

      const linkElements = fixture.debugElement.queryAll(By.directive(RouterLink));
      const galleryCard = linkElements.find((el) =>
        el.nativeElement.textContent?.includes('Galería'),
      );
      expect(galleryCard).toBeTruthy();

      const cardNative = galleryCard?.nativeElement as HTMLElement;
      expect(getCardAriaLabel(cardNative)).toBe('Galería, 1 foto');
      expect(cardNative.textContent).toContain('1 foto');

      const thumbImgs = fixture.debugElement.queryAll(By.css('.access-card__gallery-thumb'));
      expect(thumbImgs).toHaveLength(1);
    });

    it('renders Galería card for owner in access-grid and for helper in helper-actions', async () => {
      mockEventContext.isOwner.set(true);
      mockPhotosRepo.list.mockResolvedValue([makeMockPhoto('1')]);
      component.ionViewWillEnter();
      await fixture.whenStable();
      fixture.detectChanges();

      const ownerGrid = fixture.debugElement.query(By.css('.access-grid'));
      const ownerCard = ownerGrid.query(By.css('.access-card--gallery-wide'));
      expect(ownerCard).toBeTruthy();

      mockEventContext.isOwner.set(false);
      component.ionViewWillEnter();
      await fixture.whenStable();
      fixture.detectChanges();

      const helperActions = fixture.debugElement.query(By.css('.helper-actions'));
      const helperWideCard = helperActions.query(By.css('.access-card--gallery-wide'));
      expect(helperWideCard).toBeTruthy();

      mockPhotosRepo.list.mockResolvedValue([]);
      component.ionViewWillEnter();
      await fixture.whenStable();
      fixture.detectChanges();

      const helperRowCard = helperActions.query(By.css('.helper-actions__gallery-card'));
      expect(helperRowCard).toBeTruthy();
      expect(helperRowCard.nativeElement.textContent).toContain('Sin fotos todavía');
    });

    it('renders skeleton while thumbnail is loading and updates to image when resolved', async () => {
      let resolveUrl: (url: string) => void = () => {};
      mockPhotoCache.getUrl.mockReturnValue(
        new Promise<string>((resolve) => {
          resolveUrl = resolve;
        }),
      );
      mockPhotosRepo.list.mockResolvedValue([makeMockPhoto('1')]);

      component.ionViewWillEnter();
      await fixture.whenStable();
      fixture.detectChanges();

      const skeleton = fixture.debugElement.query(By.css('.access-card__gallery-skeleton'));
      expect(skeleton).toBeTruthy();

      resolveUrl('blob:event-123/1_thumb.jpg');
      await fixture.whenStable();
      fixture.detectChanges();

      const img = fixture.debugElement.query(By.css('.access-card__gallery-thumb'));
      expect(img).toBeTruthy();
      expect(img.nativeElement.getAttribute('src')).toBe('blob:event-123/1_thumb.jpg');
    });

    it('renders card with title only and without toast when PhotosRepository.list fails, keeping rest of dashboard loaded', async () => {
      mockPhotosRepo.list.mockRejectedValue(new Error('Connection error'));

      component.ionViewWillEnter();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(mockPhotosRepo.list).toHaveBeenCalledWith('event-123');
      expect(component.photoCount()).toBeNull();
      expect(component.photoSummaryText()).toBeNull();
      expect(mockNotice.show).not.toHaveBeenCalled();

      expect(component.counts().total).toBe(40);
      expect(fixture.nativeElement.textContent).toContain('Resumen de asistencia');

      const linkElements = fixture.debugElement.queryAll(By.directive(RouterLink));
      const galleryCard = linkElements.find((el) =>
        el.nativeElement.textContent?.includes('Galería'),
      );
      expect(galleryCard).toBeTruthy();
      expect(galleryCard?.nativeElement.querySelector('.access-card__summary')).toBeNull();
      expect(getCardAriaLabel(galleryCard?.nativeElement as HTMLElement)).toBe('Galería, sin fotos');
    });

    it('resets photoCount, recentPhotos and thumbnailUrls when changing event on enter', () => {
      component.photoCount.set(10);
      component.recentPhotos.set([makeMockPhoto('1')]);
      component.thumbnailUrls.set({ 'event-123/1_thumb.jpg': 'blob:thumb-1' });
      mockEventContext.event.set(mockEvent);

      fixture.componentRef.setInput('id', 'event-999');
      component.ionViewWillEnter();

      expect(component.photoCount()).toBeNull();
      expect(component.recentPhotos()).toEqual([]);
      expect(component.thumbnailUrls()).toEqual({});
    });
  });

  describe('Próxima fecha límite con tandas', () => {
    const batch2: InvitationBatchRow = {
      id: 'batch-2',
      event_id: 'event-123',
      name: 'Segunda tanda',
      rsvp_deadline: '2026-11-20T23:59:59-05:00',
      created_at: '2026-10-02T00:00:00-05:00',
    };
    const batch3: InvitationBatchRow = {
      id: 'batch-3',
      event_id: 'event-123',
      name: 'Tercera tanda',
      rsvp_deadline: '2026-11-25T23:59:59-05:00',
      created_at: '2026-10-03T00:00:00-05:00',
    };

    it('sin tandas muestra la fecha límite del evento', async () => {
      mockEventContext.batches.set([]);
      component.ionViewWillEnter();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(component.deadlineDateText()).toBe('15 de noviembre');
      const deadlineEl = fixture.nativeElement.querySelector('.countdown-card__deadline');
      expect(deadlineEl?.textContent?.replace(/\s+/g, ' ').trim()).toContain(
        'Límite para confirmar: 15 de noviembre',
      );
    });

    it('con primera tanda vencida y segunda vigente muestra la fecha de la segunda tanda', async () => {
      vi.useFakeTimers();
      try {
        vi.setSystemTime(new Date('2026-11-16T10:00:00-05:00'));
        mockEventContext.batches.set([batch2, batch3]);

        component.ionViewWillEnter();
        await fixture.whenStable();
        fixture.detectChanges();

        expect(component.deadlineDateText()).toBe('20 de noviembre');
        const deadlineEl = fixture.nativeElement.querySelector('.countdown-card__deadline');
        expect(deadlineEl?.textContent?.replace(/\s+/g, ' ').trim()).toContain(
          'Límite para confirmar: 20 de noviembre',
        );
      } finally {
        component.ionViewWillLeave();
        vi.useRealTimers();
      }
    });

    it('con todas las tandas vencidas muestra la más tardía', async () => {
      vi.useFakeTimers();
      try {
        vi.setSystemTime(new Date('2026-11-26T10:00:00-05:00'));
        mockEventContext.batches.set([batch2, batch3]);

        component.ionViewWillEnter();
        await fixture.whenStable();
        fixture.detectChanges();

        expect(component.deadlineDateText()).toBe('25 de noviembre');
      } finally {
        component.ionViewWillLeave();
        vi.useRealTimers();
      }
    });

    it('recalcula la fecha límite automáticamente con el reloj del panel al vencer la tanda actual', async () => {
      vi.useFakeTimers();
      try {
        vi.setSystemTime(new Date('2026-11-20T23:59:30-05:00'));
        mockEventContext.batches.set([batch2, batch3]);

        component.ionViewWillEnter();
        await fixture.whenStable();
        fixture.detectChanges();

        expect(component.deadlineDateText()).toBe('20 de noviembre');

        vi.advanceTimersByTime(60_000);
        fixture.detectChanges();

        expect(component.deadlineDateText()).toBe('25 de noviembre');
      } finally {
        component.ionViewWillLeave();
        vi.useRealTimers();
      }
    });
  });

  describe('Tarjeta de recordatorio por WhatsApp', () => {
    it('no aparece dos días antes ni el día después, y aparece el día anterior y el mismo día para propietario y ayudante', async () => {
      vi.useFakeTimers();
      try {
        vi.setSystemTime(new Date('2026-11-27T12:00:00-05:00'));
        component.ionViewWillEnter();
        await fixture.whenStable();
        fixture.detectChanges();
        expect(fixture.nativeElement.querySelector('.reminder-card')).toBeNull();

        vi.setSystemTime(new Date('2026-11-28T09:59:00-05:00'));
        vi.advanceTimersByTime(60_000);
        fixture.detectChanges();

        let card = fixture.nativeElement.querySelector('.reminder-card') as HTMLElement | null;
        expect(card).not.toBeNull();
        expect(card?.textContent).toContain('Recordatorio por WhatsApp');
        expect(card?.textContent).toContain(
          'Mañana es el evento. Recuérdales a las familias que confirmaron.',
        );

        const reminderBtn = fixture.debugElement.query(By.css('.reminder-card__button'));
        expect(reminderBtn?.injector.get(RouterLink)?.urlTree?.toString()).toBe(
          '/eventos/event-123/invitaciones/recordatorios',
        );

        mockEventContext.isOwner.set(false);
        fixture.detectChanges();
        expect(fixture.nativeElement.querySelector('.reminder-card')).not.toBeNull();

        vi.setSystemTime(new Date('2026-11-29T09:59:00-05:00'));
        vi.advanceTimersByTime(60_000);
        fixture.detectChanges();

        card = fixture.nativeElement.querySelector('.reminder-card') as HTMLElement | null;
        expect(card).not.toBeNull();
        expect(card?.textContent).toContain(
          'Hoy es el evento. Recuérdales a las familias que confirmaron.',
        );

        vi.setSystemTime(new Date('2026-11-30T09:59:00-05:00'));
        vi.advanceTimersByTime(60_000);
        fixture.detectChanges();
        expect(fixture.nativeElement.querySelector('.reminder-card')).toBeNull();
      } finally {
        component.ionViewWillLeave();
        vi.useRealTimers();
      }
    });

    it('aparece automáticamente sin recargar cuando el reloj del panel pasa de 23:59 a 00:00 en Bogotá el día anterior', async () => {
      vi.useFakeTimers();
      try {
        vi.setSystemTime(new Date('2026-11-27T23:59:30-05:00'));
        component.ionViewWillEnter();
        await fixture.whenStable();
        fixture.detectChanges();

        expect(fixture.nativeElement.querySelector('.reminder-card')).toBeNull();

        vi.advanceTimersByTime(60_000);
        fixture.detectChanges();

        const card = fixture.nativeElement.querySelector('.reminder-card') as HTMLElement | null;
        expect(card).not.toBeNull();
        expect(card?.textContent).toContain(
          'Mañana es el evento. Recuérdales a las familias que confirmaron.',
        );
      } finally {
        component.ionViewWillLeave();
        vi.useRealTimers();
      }
    });
  });

  describe('panel atado al evento de su id', () => {
    const eventB: EventRow = {
      ...mockEvent,
      id: 'event-999',
      name: 'Evento Ejemplo B',
      rsvp_deadline: '2026-11-15T23:59:59-05:00',
    };
    const batchOfA: InvitationBatchRow = {
      id: 'batch-a',
      event_id: 'event-123',
      name: 'Tanda de A',
      rsvp_deadline: '2026-11-20T23:59:59-05:00',
      created_at: '2026-10-02T00:00:00-05:00',
    };

    beforeEach(() => {
      fixture.componentRef.setInput('id', 'event-999');
    });

    it('con el contexto en otro evento y sin carga buena, event es null, isOwner es false y no usa las tandas de A', () => {
      mockEventContext.event.set(mockEvent);
      mockEventContext.isOwner.set(true);
      mockEventContext.batches.set([batchOfA]);

      expect(component.event()).toBeNull();
      expect(component.isOwner()).toBe(false);
      expect(component.deadlineDateText()).toBe('');
    });

    it('con una carga buena de B y después el contexto en A, el panel de B deja de mostrar el evento, el rol y las tandas', async () => {
      mockEventContext.event.set(eventB);
      mockEventContext.isOwner.set(false);
      mockEventContext.batches.set([]);
      await component.retryLoad();

      mockEventContext.event.set(mockEvent);
      mockEventContext.isOwner.set(true);
      mockEventContext.batches.set([batchOfA]);

      expect(component.event()).toBeNull();
      expect(component.isOwner()).toBe(false);
      expect(component.deadlineDateText()).toBe('');
    });

    it('cuando el contexto vuelve a B, usa de nuevo sus valores', async () => {
      mockEventContext.event.set(eventB);
      mockEventContext.isOwner.set(false);
      await component.retryLoad();

      mockEventContext.event.set(mockEvent);
      expect(component.event()).toBeNull();

      mockEventContext.event.set({ ...eventB, name: 'Evento Ejemplo B renombrado' });
      mockEventContext.isOwner.set(true);
      expect(component.event()?.name).toBe('Evento Ejemplo B renombrado');
      expect(component.isOwner()).toBe(true);
    });

    it('en loadDashboard, si el contexto quedó en A, no pide el presupuesto con el rol de A', async () => {
      mockEventContext.event.set(mockEvent);
      mockEventContext.isOwner.set(true);

      await component.retryLoad();

      expect(mockBudgetRepo.getBudget).not.toHaveBeenCalled();
      expect(mockBudgetRepo.committedTotal).not.toHaveBeenCalled();
      expect(mockTasksRepo.list).toHaveBeenCalledWith('event-999');
    });

    it('si la recarga de B falla, el contexto conserva B y su rol, y el presupuesto se pide con ese rol', async () => {
      mockEventContext.event.set(eventB);
      mockEventContext.isOwner.set(true);
      await component.retryLoad();
      mockBudgetRepo.getBudget.mockClear();
      mockBudgetRepo.committedTotal.mockClear();

      // Contrato: una recarga fallida del mismo evento conserva el evento y el rol.
      mockEventContext.load.mockImplementationOnce(async () => {
        mockEventContext.error.set('No pudimos cargar el evento.');
      });
      await component.retryLoad();

      expect(component.event()?.id).toBe('event-999');
      expect(component.isOwner()).toBe(true);
      expect(mockBudgetRepo.getBudget).toHaveBeenCalledTimes(1);
      expect(mockBudgetRepo.getBudget).toHaveBeenCalledWith('event-999');
      expect(mockBudgetRepo.committedTotal).toHaveBeenCalledWith('event-999');
    });
  });

  describe('resúmenes que sobreviven a una recarga fallida', () => {
    const goodPhotos = [makeMockPhoto('p1'), makeMockPhoto('p2')];

    async function loadGoodOnce(): Promise<void> {
      mockTasksRepo.list.mockResolvedValue([makeMockTask({ id: 't1', due_date: '2099-12-01' })]);
      mockBudgetRepo.getBudget.mockResolvedValue(5_000_000);
      mockBudgetRepo.committedTotal.mockResolvedValue(2_200_000);
      mockPhotosRepo.list.mockResolvedValue(goodPhotos);
      await component.retryLoad();
      await fixture.whenStable();
      expect(component.tasksSummaryText()).toBe('1 pendiente');
      expect(component.budgetSummaryText()).toBe(
        `Van ${formatCop(2_200_000)} de ${formatCop(5_000_000)}`,
      );
      expect(component.photoCount()).toBe(2);
    }

    it('si en la recarga fallan tareas, presupuesto y fotos, se conservan los tres resúmenes', async () => {
      await loadGoodOnce();
      const thumbnailsBefore = component.thumbnailUrls();
      expect(Object.keys(thumbnailsBefore)).toEqual([
        'event-123/p1_thumb.jpg',
        'event-123/p2_thumb.jpg',
      ]);

      mockTasksRepo.list.mockRejectedValue(new Error('Sin conexión'));
      mockBudgetRepo.getBudget.mockRejectedValue(new Error('Sin conexión'));
      mockPhotosRepo.list.mockRejectedValue(new Error('Sin conexión'));
      await component.retryLoad();

      expect(component.tasksSummaryText()).toBe('1 pendiente');
      expect(component.budgetSummaryText()).toBe(
        `Van ${formatCop(2_200_000)} de ${formatCop(5_000_000)}`,
      );
      expect(component.photoCount()).toBe(2);
      expect(component.recentPhotos().map((photo) => photo.id)).toEqual(['p1', 'p2']);
      expect(component.thumbnailUrls()).toEqual(thumbnailsBefore);
      expect(mockNotice.show).not.toHaveBeenCalled();
    });

    it('en la primera carga con las tres consultas fallando, quedan null o vacíos', async () => {
      mockTasksRepo.list.mockRejectedValue(new Error('Sin conexión'));
      mockBudgetRepo.getBudget.mockRejectedValue(new Error('Sin conexión'));
      mockPhotosRepo.list.mockRejectedValue(new Error('Sin conexión'));

      await component.retryLoad();

      expect(component.tasks()).toBeNull();
      expect(component.budgetSummaryText()).toBeNull();
      expect(component.photoCount()).toBeNull();
      expect(component.recentPhotos()).toEqual([]);
      expect(component.thumbnailUrls()).toEqual({});
    });

    it('si en la recarga solo fallan las tareas, presupuesto y fotos sí se actualizan', async () => {
      await loadGoodOnce();

      mockTasksRepo.list.mockRejectedValue(new Error('Sin conexión'));
      mockBudgetRepo.getBudget.mockResolvedValue(6_000_000);
      mockBudgetRepo.committedTotal.mockResolvedValue(100);
      mockPhotosRepo.list.mockResolvedValue([makeMockPhoto('p7'), makeMockPhoto('p8'), makeMockPhoto('p9')]);
      await component.retryLoad();

      expect(component.tasksSummaryText()).toBe('1 pendiente');
      expect(component.budgetSummaryText()).toBe(`Van ${formatCop(100)} de ${formatCop(6_000_000)}`);
      expect(component.photoCount()).toBe(3);
      expect(component.recentPhotos().map((photo) => photo.id)).toEqual(['p7', 'p8', 'p9']);
    });

    it('si en la recarga solo fallan las fotos, tareas y presupuesto sí se actualizan', async () => {
      await loadGoodOnce();

      mockTasksRepo.list.mockResolvedValue([]);
      mockBudgetRepo.getBudget.mockResolvedValue(null);
      mockBudgetRepo.committedTotal.mockResolvedValue(900_000);
      mockPhotosRepo.list.mockRejectedValue(new Error('Sin conexión'));
      await component.retryLoad();

      expect(component.tasksSummaryText()).toBe('Sin tareas');
      expect(component.budgetSummaryText()).toBe(`Van ${formatCop(900_000)} en gastos`);
      expect(component.photoCount()).toBe(2);
      expect(component.recentPhotos().map((photo) => photo.id)).toEqual(['p1', 'p2']);
    });

    it('si en la recarga solo falla el presupuesto, tareas y fotos sí se actualizan y el presupuesto se conserva', async () => {
      await loadGoodOnce();

      mockTasksRepo.list.mockResolvedValue([]);
      mockBudgetRepo.getBudget.mockRejectedValue(new Error('Sin conexión'));
      mockPhotosRepo.list.mockResolvedValue([]);
      await component.retryLoad();

      expect(component.tasksSummaryText()).toBe('Sin tareas');
      expect(component.budgetSummaryText()).toBe(
        `Van ${formatCop(2_200_000)} de ${formatCop(5_000_000)}`,
      );
      expect(component.photoCount()).toBe(0);
      expect(component.recentPhotos()).toEqual([]);
    });
  });

  describe('cambio de evento en la misma instancia (C7)', () => {
    const batchOfA: InvitationBatchRow = {
      id: 'batch-a',
      event_id: 'event-123',
      name: 'Tanda de A',
      rsvp_deadline: '2026-11-20T23:59:59-05:00',
      created_at: '2026-10-02T00:00:00-05:00',
    };

    it('al pasar de A a B no queda el evento, ni los conteos, ni los resúmenes, ni las tandas de A', async () => {
      mockEventContext.batches.set([batchOfA]);
      mockTasksRepo.list.mockResolvedValue([makeMockTask({ id: 'task-a' })]);
      mockBudgetRepo.getBudget.mockResolvedValue(5_000_000);
      mockBudgetRepo.committedTotal.mockResolvedValue(2_200_000);
      mockPhotosRepo.list.mockResolvedValue([makeMockPhoto('photo-a')]);

      component.ionViewWillEnter();
      await fixture.whenStable();
      expect(component.event()?.id).toBe('event-123');
      expect(component.counts()).toEqual(mockAttendance.rsvp);
      expect(component.tasksSummaryText()).toBe('1 pendiente');
      expect(component.budgetSummaryText()).toBe(
        `Van ${formatCop(2_200_000)} de ${formatCop(5_000_000)}`,
      );
      expect(component.photoCount()).toBe(1);

      const pendingContext = deferred<void>();
      const pendingAttendance = deferred<EventAttendance>();
      mockEventContext.load.mockReturnValueOnce(pendingContext.promise);
      mockEventsRepo.attendanceFor.mockReturnValueOnce(pendingAttendance.promise);

      fixture.componentRef.setInput('id', 'event-999');
      component.ionViewWillEnter();

      expect(component.event()).toBeNull();
      expect(component.counts()).toEqual({ accepted: 0, pending: 0, declined: 0, total: 0 });
      expect(component.arrivals()).toEqual({
        confirmed: 0,
        arrivedConfirmed: 0,
        arrivedUnconfirmed: 0,
        arrivedTotal: 0,
      });
      expect(component.tasks()).toBeNull();
      expect(component.budgetSummaryText()).toBeNull();
      expect(component.photoCount()).toBeNull();
      expect(component.recentPhotos()).toEqual([]);
      expect(component.thumbnailUrls()).toEqual({});
      expect(component.deadlineDateText()).toBe('');

      pendingContext.resolve();
      pendingAttendance.resolve(mockAttendance);
      await fixture.whenStable();
    });
  });
});
