import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Router, provideRouter } from '@angular/router';
import { AlertController, ModalController, ToastController } from '@ionic/angular';
import {
  BudgetRepository,
  EventContextService,
  EventRole,
  EventRow,
  RealtimeService,
  TaskExpenseLink,
  TaskRow,
  TasksRepository,
  TeamProfileRow,
  TeamProfilesRepository,
} from '../../../core';
import { PaymentFormComponent } from '../../presupuesto/formularios/payment-form.component';
import { TaskFormComponent } from '../formulario/task-form.component';
import { TasksPage } from './tasks.page';

describe('TasksPage', () => {
  let fixture: ComponentFixture<TasksPage>;
  let component: TasksPage;
  let router: Router;

  let mockEventContext: {
    event: ReturnType<typeof signal<EventRow | null>>;
    role: ReturnType<typeof signal<EventRole | null>>;
    isOwner: ReturnType<typeof signal<boolean>>;
    error: ReturnType<typeof signal<string | null>>;
    loading: ReturnType<typeof signal<boolean>>;
    load: ReturnType<typeof vi.fn>;
    clear: ReturnType<typeof vi.fn>;
  };
  let mockTasksRepo: {
    list: ReturnType<typeof vi.fn>;
    setDone: ReturnType<typeof vi.fn>;
    save: ReturnType<typeof vi.fn>;
    remove: ReturnType<typeof vi.fn>;
  };
  let mockBudgetRepo: {
    linksForTasks: ReturnType<typeof vi.fn>;
  };
  let mockTeamProfilesRepo: {
    list: ReturnType<typeof vi.fn>;
    canManage: ReturnType<typeof vi.fn>;
  };
  let mockRealtime: {
    watch: ReturnType<typeof vi.fn>;
  };
  let mockModalCtrl: {
    create: ReturnType<typeof vi.fn>;
  };
  let mockAlertCtrl: {
    create: ReturnType<typeof vi.fn>;
  };
  let mockToastCtrl: {
    create: ReturnType<typeof vi.fn>;
  };
  let mockStopRealtime: ReturnType<typeof vi.fn>;

  const mockEvent: EventRow = {
    id: 'evt-1',
    created_by: 'user-1',
    name: 'Baby Shower de Ejemplo',
    event_type: 'baby_shower',
    honoree_name: null,
    starts_at: '2026-11-29T15:00:00-05:00',
    rsvp_deadline: '2026-11-14T23:59:59-05:00',
    venue_name: 'Casa Campestre',
    venue_address: 'Calle 1 # 2-3',
    city: 'Neiva',
    map_url: null,
    welcome_message: null,
    theme_id: 'honey-bee',
    team_id: 'team-1',
    created_at: '2026-10-01T00:00:00Z',
    updated_at: '2026-10-01T00:00:00Z',
  };

  const mockProfiles: TeamProfileRow[] = [
    {
      id: 'prof-1',
      team_id: 'team-1',
      name: 'Juan',
      sort_order: 1,
      archived_at: null,
      created_at: '2026-10-01T00:00:00Z',
    },
    {
      id: 'prof-2',
      team_id: 'team-1',
      name: 'Laura',
      sort_order: 2,
      archived_at: null,
      created_at: '2026-10-01T00:00:00Z',
    },
  ];

  const mockTasks: TaskRow[] = [
    {
      id: 'task-overdue',
      event_id: 'evt-1',
      title: 'Comprar cinta decorativa',
      note: null,
      assignee_profile_id: 'prof-1',
      due_date: '2026-11-01', // Vencida respecto a 2026-11-05
      done_at: null,
      done_by: null,
      created_at: '2026-10-10T00:00:00Z',
      updated_at: '2026-10-10T00:00:00Z',
    },
    {
      id: 'task-upcoming',
      event_id: 'evt-1',
      title: 'Recoger la torta',
      note: null,
      assignee_profile_id: 'prof-2',
      due_date: '2026-11-28',
      done_at: null,
      done_by: null,
      created_at: '2026-10-12T00:00:00Z',
      updated_at: '2026-10-12T00:00:00Z',
    },
    {
      id: 'task-done',
      event_id: 'evt-1',
      title: 'Reservar el local',
      note: null,
      assignee_profile_id: null,
      due_date: '2026-10-20',
      done_at: '2026-10-20T10:00:00Z',
      done_by: 'user-1',
      created_at: '2026-10-01T00:00:00Z',
      updated_at: '2026-10-20T10:00:00Z',
    },
  ];

  const mockLinks: TaskExpenseLink[] = [
    {
      task_id: 'task-upcoming',
      expense_id: 'exp-1',
      description: 'Torta de fresas',
      amount_cop: 150000,
      paid_cop: 50000, // Abonado: falta 100.000 por pagar
    },
  ];

  beforeEach(async () => {
    mockStopRealtime = vi.fn();
    mockEventContext = {
      event: signal<EventRow | null>(mockEvent),
      role: signal<EventRole | null>('owner'),
      isOwner: signal<boolean>(true),
      error: signal<string | null>(null),
      loading: signal<boolean>(false),
      load: vi.fn().mockResolvedValue(undefined),
      clear: vi.fn(),
    };

    mockTasksRepo = {
      list: vi.fn().mockResolvedValue([...mockTasks]),
      setDone: vi.fn().mockImplementation((id: string, done: boolean) =>
        Promise.resolve({
          id,
          done_at: done ? '2026-11-05T12:00:00Z' : null,
          done_by: done ? 'user-1' : null,
        }),
      ),
      save: vi.fn().mockResolvedValue(mockTasks[0]),
      remove: vi.fn().mockResolvedValue({ deleted_expense: false }),
    };

    mockBudgetRepo = {
      linksForTasks: vi.fn().mockResolvedValue([...mockLinks]),
    };

    mockTeamProfilesRepo = {
      list: vi.fn().mockResolvedValue([...mockProfiles]),
      canManage: vi.fn().mockResolvedValue(true),
    };

    mockRealtime = {
      watch: vi.fn().mockReturnValue(mockStopRealtime),
    };

    mockModalCtrl = {
      create: vi.fn().mockResolvedValue({
        present: vi.fn().mockResolvedValue(undefined),
        onWillDismiss: vi.fn().mockResolvedValue({ role: 'cancel' }),
      }),
    };

    mockAlertCtrl = {
      create: vi.fn().mockResolvedValue({
        present: vi.fn().mockResolvedValue(undefined),
      }),
    };

    mockToastCtrl = {
      create: vi.fn().mockResolvedValue({
        present: vi.fn().mockResolvedValue(undefined),
      }),
    };

    await TestBed.configureTestingModule({
      imports: [TasksPage],
      providers: [
        provideRouter([]),
        { provide: EventContextService, useValue: mockEventContext },
        { provide: TasksRepository, useValue: mockTasksRepo },
        { provide: BudgetRepository, useValue: mockBudgetRepo },
        { provide: TeamProfilesRepository, useValue: mockTeamProfilesRepo },
        { provide: RealtimeService, useValue: mockRealtime },
        { provide: ModalController, useValue: mockModalCtrl },
        { provide: AlertController, useValue: mockAlertCtrl },
        { provide: ToastController, useValue: mockToastCtrl },
      ],
    }).compileComponents();

    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigate').mockResolvedValue(true);

    fixture = TestBed.createComponent(TasksPage);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('id', 'evt-1');
  });

  it('muestra tres grupos y mantiene Hechas plegadas por defecto', async () => {
    component.ionViewWillEnter();
    await fixture.whenStable();
    component.today.set('2026-11-05');
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;

    const overdueSection = compiled.querySelector('section[aria-labelledby="overdue-heading"]');
    expect(overdueSection).not.toBeNull();
    expect(overdueSection?.textContent).toContain('Vencidas');
    expect(overdueSection?.textContent).toContain('Comprar cinta decorativa');

    const upcomingSection = compiled.querySelector('section[aria-labelledby="upcoming-heading"]');
    expect(upcomingSection).not.toBeNull();
    expect(upcomingSection?.textContent).toContain('Próximas');
    expect(upcomingSection?.textContent).toContain('Recoger la torta');

    const doneToggle = compiled.querySelector('.done-toggle-btn');
    expect(doneToggle).not.toBeNull();
    expect(doneToggle?.textContent).toContain('Hechas (1)');
    expect(doneToggle?.getAttribute('aria-expanded')).toBe('false');

    expect(compiled.querySelector('.tasks-group--done .tasks-list')).toBeNull();

    component.toggleShowDone();
    fixture.detectChanges();

    expect(doneToggle?.getAttribute('aria-expanded')).toBe('true');
    const doneList = compiled.querySelector('.tasks-group--done .tasks-list');
    expect(doneList).not.toBeNull();
    expect(doneList?.textContent).toContain('Reservar el local');
  });

  it('filtra por perfil y por Sin asignar', async () => {
    component.ionViewWillEnter();
    await fixture.whenStable();
    component.today.set('2026-11-05');
    fixture.detectChanges();

    component.selectedFilter.set('prof-1');
    expect(component.filteredTasks().map((t) => t.id)).toEqual(['task-overdue']);

    component.selectedFilter.set('unassigned');
    expect(component.filteredTasks().map((t) => t.id)).toEqual(['task-done']);

    component.selectedFilter.set('prof-inexistente');
    expect(component.filteredTasks().length).toBe(0);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('No hay tareas de este perfil.');
  });

  it('ayudante: sin botones de agregar ni editar, sin llamadas a BudgetRepository ni canManage, y sin mención de gasto', async () => {
    mockEventContext.isOwner.set(false);
    mockEventContext.role.set('helper');

    component.ionViewWillEnter();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(mockBudgetRepo.linksForTasks).not.toHaveBeenCalled();
    expect(mockTeamProfilesRepo.canManage).not.toHaveBeenCalled();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.top-actions')).toBeNull();
    expect(compiled.querySelector('.task-edit-btn')).toBeNull();
    expect(compiled.textContent?.toLowerCase()).not.toContain('gasto');
  });

  it('marca una tarea y revierte optimismo si falla la petición', async () => {
    component.ionViewWillEnter();
    await fixture.whenStable();
    component.today.set('2026-11-05');

    mockTasksRepo.setDone.mockRejectedValueOnce(new Error('Sin conexión'));

    const taskToToggle = component.tasks().find((t) => t.id === 'task-overdue')!;
    await component.toggleTaskDone(taskToToggle);

    const taskAfter = component.tasks().find((t) => t.id === 'task-overdue')!;
    expect(taskAfter.done_at).toBeNull();
    expect(mockToastCtrl.create).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'Sin conexión' }),
    );
  });

  it('pregunta de pago: propietario con gasto abonado sí, pagado no, deshacer no, ayudante no', async () => {
    component.ionViewWillEnter();
    await fixture.whenStable();
    component.today.set('2026-11-05');

    const taskUpcoming = component.tasks().find((t) => t.id === 'task-upcoming')!;
    await component.toggleTaskDone(taskUpcoming);

    expect(mockAlertCtrl.create).toHaveBeenCalledWith(
      expect.objectContaining({
        cssClass: 'convite-alert',
        header: '¿Registrar el pago?',
        message: expect.stringContaining('Esta tarea tiene un gasto con'),
      }),
    );

    mockAlertCtrl.create.mockClear();

    component.links.set([
      {
        task_id: 'task-overdue',
        expense_id: 'exp-2',
        description: 'Cintas',
        amount_cop: 50000,
        paid_cop: 50000, // Totalmente pagado
      },
    ]);
    const taskOverdue = component.tasks().find((t) => t.id === 'task-overdue')!;
    await component.toggleTaskDone(taskOverdue);
    expect(mockAlertCtrl.create).not.toHaveBeenCalled();

    mockAlertCtrl.create.mockClear();
    const taskDone = component.tasks().find((t) => t.id === 'task-done')!;
    await component.toggleTaskDone(taskDone);
    expect(mockAlertCtrl.create).not.toHaveBeenCalled();

    mockEventContext.isOwner.set(false);
    mockAlertCtrl.create.mockClear();
    await component.toggleTaskDone(taskUpcoming);
    expect(mockAlertCtrl.create).not.toHaveBeenCalled();
  });

  it('botón Registrar pago abre el formulario con el saldo restante', async () => {
    component.ionViewWillEnter();
    await fixture.whenStable();
    component.today.set('2026-11-05');

    const taskUpcoming = component.tasks().find((t) => t.id === 'task-upcoming')!;
    await component.toggleTaskDone(taskUpcoming);

    const alertConfig = mockAlertCtrl.create.mock.calls[0][0];
    const registerBtn = alertConfig.buttons.find(
      (b: { text: string }) => b.text === 'Registrar pago',
    );
    expect(registerBtn).toBeDefined();

    await registerBtn.handler();

    expect(mockModalCtrl.create).toHaveBeenCalledWith(
      expect.objectContaining({
        component: PaymentFormComponent,
        componentProps: expect.objectContaining({
          expenseId: 'exp-1',
          balance: 100000,
        }),
      }),
    );
  });

  it('tocar el lápiz de editar no marca la tarea', () => {
    component.today.set('2026-11-05');
    component.ionViewWillEnter();

    const mockEventObj = {
      stopPropagation: vi.fn(),
    } as unknown as MouseEvent;

    const task = component.tasks()[0];
    component.onEditTask(mockEventObj, task);

    expect(mockEventObj.stopPropagation).toHaveBeenCalled();
    expect(mockTasksRepo.setDone).not.toHaveBeenCalled();
    expect(mockModalCtrl.create).toHaveBeenCalledWith(
      expect.objectContaining({
        component: TaskFormComponent,
        componentProps: expect.objectContaining({ task }),
      }),
    );
  });

  it('borrar tarea en sus tres casos con la casilla desmarcada por defecto', async () => {
    component.ionViewWillEnter();
    await fixture.whenStable();
    component.today.set('2026-11-05');

    mockModalCtrl.create.mockResolvedValue({
      present: vi.fn().mockResolvedValue(undefined),
      onWillDismiss: vi.fn().mockResolvedValue({ role: 'delete' }),
    });

    const taskSinGasto = component.tasks().find((t) => t.id === 'task-overdue')!;
    await component.openTaskModal(taskSinGasto);

    expect(mockAlertCtrl.create).toHaveBeenCalledWith(
      expect.objectContaining({
        header: 'Borrar tarea',
        message: '¿Borrar Comprar cinta decorativa?',
      }),
    );

    mockAlertCtrl.create.mockClear();
    component.links.set([
      {
        task_id: 'task-overdue',
        expense_id: 'exp-sin-pagos',
        description: 'Cintas',
        amount_cop: 25000,
        paid_cop: 0,
      },
      {
        task_id: 'task-upcoming',
        expense_id: 'exp-1',
        description: 'Torta de fresas',
        amount_cop: 150000,
        paid_cop: 50000,
      },
    ]);

    await component.openTaskModal(taskSinGasto);

    expect(mockAlertCtrl.create).toHaveBeenCalledWith(
      expect.objectContaining({
        header: 'Borrar tarea',
        message: expect.stringContaining('Tiene un gasto de'),
        inputs: [
          expect.objectContaining({
            type: 'checkbox',
            label: 'Borrar también el gasto',
            checked: false,
          }),
        ],
      }),
    );

    mockAlertCtrl.create.mockClear();
    const taskConPagos = component.tasks().find((t) => t.id === 'task-upcoming')!;
    await component.openTaskModal(taskConPagos);

    expect(mockAlertCtrl.create).toHaveBeenCalledWith(
      expect.objectContaining({
        header: 'Borrar tarea',
        message:
          '¿Borrar Recoger la torta? Su gasto tiene pagos, así que se conserva y queda sin tarea.',
      }),
    );
  });

  it('Realtime: watch con [tasks] al entrar y detenido al salir', () => {
    component.ionViewWillEnter();
    expect(mockRealtime.watch).toHaveBeenCalledWith(
      'evt-1',
      ['tasks'],
      expect.any(Function),
      expect.anything(),
      expect.objectContaining({ isRelevantDelete: expect.any(Function) }),
    );

    component.ionViewWillLeave();
    expect(mockStopRealtime).toHaveBeenCalled();
  });

  it('C4: con el contexto en otro evento currentEvent es null e isOwner es false', () => {
    mockEventContext.event.set({
      ...mockEvent,
      id: 'evt-2',
      name: 'Bautizo de ejemplo',
      team_id: 'team-2',
    });
    mockEventContext.isOwner.set(true);

    expect(component.currentEvent()).toBeNull();
    expect(component.isOwner()).toBe(false);
  });

  it('C4: con el contexto en otro evento, un aviso de Realtime recarga el evento de la ruta', async () => {
    component.ionViewWillEnter();
    await fixture.whenStable();
    expect(mockTasksRepo.list).toHaveBeenCalledTimes(1);
    expect(mockTeamProfilesRepo.list).toHaveBeenLastCalledWith('team-1');

    const routeEvent = mockEventContext.event()!;
    mockEventContext.event.set({
      ...routeEvent,
      id: 'evt-2',
      name: 'Bautizo de ejemplo',
      team_id: 'team-2',
    });
    mockEventContext.load.mockImplementationOnce(async () => {
      mockEventContext.event.set(routeEvent);
    });

    const realtimeCallback = mockRealtime.watch.mock.calls[0][2] as () => void;
    realtimeCallback();
    await fixture.whenStable();

    expect(mockEventContext.load).toHaveBeenLastCalledWith('evt-1', { force: false });
    expect(mockTasksRepo.list).toHaveBeenCalledTimes(2);
    expect(component.currentEvent()?.id).toBe('evt-1');
    expect(component.isOwner()).toBe(true);
    expect(mockTeamProfilesRepo.list).not.toHaveBeenCalledWith('team-2');
    expect(component.profiles()).toEqual(mockProfiles);
  });

  it('T1: con carga buena previa y el contexto en otro evento, initialize conserva los datos y avisa una sola vez', async () => {
    component.ionViewWillEnter();
    await fixture.whenStable();
    expect(mockTasksRepo.list).toHaveBeenCalledTimes(1);

    mockEventContext.event.set({
      ...mockEvent,
      id: 'evt-2',
      name: 'Bautizo de ejemplo',
      team_id: 'team-2',
    });
    // La carga termina sin error, pero el contexto se queda en el otro evento.
    mockEventContext.load.mockImplementationOnce(async () => undefined);

    component.ionViewWillEnter();
    await vi.waitFor(() => expect(mockToastCtrl.create).toHaveBeenCalledTimes(1));
    fixture.detectChanges();

    expect(mockEventContext.load).toHaveBeenLastCalledWith('evt-1', { force: false });
    expect(mockTasksRepo.list).toHaveBeenCalledTimes(1);
    expect(mockTeamProfilesRepo.list).toHaveBeenCalledTimes(1);
    expect(mockTeamProfilesRepo.list).not.toHaveBeenCalledWith('team-2');
    expect(component.tasks()).toEqual(mockTasks);
    expect(component.profiles()).toEqual(mockProfiles);
    expect(component.links()).toEqual(mockLinks);
    expect(component.canManage()).toBe(true);
    expect(mockToastCtrl.create).toHaveBeenCalledWith({
      message: 'No pudimos cargar las tareas.',
      color: 'danger',
      duration: 3500,
      position: 'bottom',
    });
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('T1: sin carga buena previa y el contexto en otro evento, initialize muestra el error a pantalla completa', async () => {
    mockEventContext.event.set({
      ...mockEvent,
      id: 'evt-2',
      name: 'Bautizo de ejemplo',
      team_id: 'team-2',
    });
    mockEventContext.load.mockImplementationOnce(async () => undefined);

    component.ionViewWillEnter();
    await vi.waitFor(() => expect(component.error()).toBe('No pudimos cargar las tareas.'));
    fixture.detectChanges();

    expect(component.loading()).toBe(false);
    expect(fixture.nativeElement.textContent).toContain('No pudimos cargar las tareas.');
    expect(mockTasksRepo.list).not.toHaveBeenCalled();
    expect(mockTeamProfilesRepo.list).not.toHaveBeenCalled();
    expect(mockToastCtrl.create).not.toHaveBeenCalled();
  });

  it('T2: sin evento, sin rol y sin error, initialize va al panel sin avisar ni consultar', async () => {
    mockEventContext.event.set(null);
    mockEventContext.role.set(null);
    mockEventContext.isOwner.set(false);
    mockEventContext.load.mockImplementationOnce(async () => undefined);

    component.ionViewWillEnter();
    await vi.waitFor(() => expect(router.navigate).toHaveBeenCalledTimes(1));

    expect(router.navigate).toHaveBeenCalledWith(['/eventos', 'evt-1', 'panel'], {
      replaceUrl: true,
    });
    expect(mockToastCtrl.create).not.toHaveBeenCalled();
    expect(mockTasksRepo.list).not.toHaveBeenCalled();
    expect(mockTeamProfilesRepo.list).not.toHaveBeenCalled();
    expect(component.error()).toBeNull();
  });

  it('T3: con el contexto en otro evento, guardar en el modal vuelve a cargar el evento de la ruta y conserva los perfiles', async () => {
    component.ionViewWillEnter();
    await fixture.whenStable();
    expect(mockTasksRepo.list).toHaveBeenCalledTimes(1);
    const task = component.tasks()[0];

    mockEventContext.event.set({
      ...mockEvent,
      id: 'evt-2',
      name: 'Bautizo de ejemplo',
      team_id: 'team-2',
    });
    mockEventContext.load.mockImplementationOnce(async () => {
      mockEventContext.event.set(mockEvent);
      mockEventContext.role.set('owner');
    });
    mockModalCtrl.create.mockResolvedValue({
      present: vi.fn().mockResolvedValue(undefined),
      onWillDismiss: vi.fn().mockResolvedValue({ role: 'saved' }),
    });

    await component.openTaskModal(task);

    expect(mockEventContext.load).toHaveBeenLastCalledWith('evt-1', { force: false });
    expect(mockTasksRepo.list).toHaveBeenCalledTimes(2);
    expect(mockEventContext.load.mock.invocationCallOrder[1]).toBeLessThan(
      mockTasksRepo.list.mock.invocationCallOrder[1],
    );
    expect(mockTeamProfilesRepo.list).toHaveBeenLastCalledWith('team-1');
    expect(component.profiles()).toEqual(mockProfiles);
    expect(component.currentEvent()?.id).toBe('evt-1');
    expect(component.isOwner()).toBe(true);
  });

  it('C5: al volver a entrar recarga y al cambiar de evento no deja datos del anterior', async () => {
    component.ionViewWillEnter();
    await fixture.whenStable();
    expect(component.tasks().map((t) => t.id)).toEqual([
      'task-overdue',
      'task-upcoming',
      'task-done',
    ]);
    expect(component.currentEvent()?.id).toBe('evt-1');

    mockTasksRepo.list.mockResolvedValueOnce([
      { ...mockTasks[0], title: 'Título actualizado' },
    ]);
    component.ionViewWillEnter();
    await vi.waitFor(() =>
      expect(component.tasks().map((t) => t.title)).toEqual(['Título actualizado']),
    );

    const eventB: EventRow = {
      ...mockEvent,
      id: 'evt-2',
      name: 'Bautizo de ejemplo',
      team_id: 'team-2',
    };
    mockEventContext.load.mockImplementationOnce(async () => {
      mockEventContext.event.set(eventB);
    });
    mockTasksRepo.list.mockResolvedValue([
      { ...mockTasks[0], id: 'task-b', event_id: 'evt-2', title: 'Tarea del bautizo' },
    ]);
    mockBudgetRepo.linksForTasks.mockResolvedValue([]);
    mockTeamProfilesRepo.list.mockResolvedValue([
      { ...mockProfiles[0], id: 'prof-b', team_id: 'team-2', name: 'Familia Ejemplo' },
    ]);

    fixture.componentRef.setInput('id', 'evt-2');
    component.ionViewWillEnter();
    await vi.waitFor(() => expect(component.tasks().map((t) => t.id)).toEqual(['task-b']));

    expect(mockEventContext.load).toHaveBeenLastCalledWith('evt-2', { force: true });
    expect(mockTasksRepo.list).toHaveBeenLastCalledWith('evt-2');
    expect(component.profiles().map((p) => p.team_id)).toEqual(['team-2']);
    expect(component.currentEvent()?.id).toBe('evt-2');
    expect(component.isOwner()).toBe(true);
  });

  it('tocar .task-info-btn no llama a toggleTaskDone y muestra la descripción; otra vez la oculta; aria-expanded cambia', async () => {
    const taskWithNote: TaskRow = {
      ...mockTasks[0],
      note: 'Esta es la descripción detallada de la tarea.',
    };
    mockTasksRepo.list.mockResolvedValue([taskWithNote]);

    component.ionViewWillEnter();
    await fixture.whenStable();
    component.today.set('2026-11-05');
    fixture.detectChanges();

    const toggleSpy = vi.spyOn(component, 'toggleTaskDone');
    const infoBtn = fixture.debugElement.query(By.css('.task-info-btn'));
    expect(infoBtn).not.toBeNull();
    expect(infoBtn.attributes['aria-expanded']).toBe('false');
    expect(fixture.debugElement.query(By.css('.task-detail'))).toBeNull();

    infoBtn.nativeElement.click();
    fixture.detectChanges();

    expect(toggleSpy).not.toHaveBeenCalled();
    expect(infoBtn.attributes['aria-expanded']).toBe('true');
    const detail = fixture.debugElement.query(By.css('.task-detail'));
    expect(detail).not.toBeNull();
    expect(detail.nativeElement.textContent).toContain('Esta es la descripción detallada de la tarea.');

    infoBtn.nativeElement.click();
    fixture.detectChanges();

    expect(toggleSpy).not.toHaveBeenCalled();
    expect(infoBtn.attributes['aria-expanded']).toBe('false');
    expect(fixture.debugElement.query(By.css('.task-detail'))).toBeNull();
  });

  it('una tarea con note: null muestra "Sin descripción."', async () => {
    const taskWithoutNote: TaskRow = {
      ...mockTasks[0],
      note: null,
    };
    mockTasksRepo.list.mockResolvedValue([taskWithoutNote]);

    component.ionViewWillEnter();
    await fixture.whenStable();
    component.today.set('2026-11-05');
    fixture.detectChanges();

    const infoBtn = fixture.debugElement.query(By.css('.task-info-btn'));
    infoBtn.nativeElement.click();
    fixture.detectChanges();

    const detail = fixture.debugElement.query(By.css('.task-detail'));
    expect(detail).not.toBeNull();
    expect(detail.nativeElement.textContent).toContain('Sin descripción.');
  });

  it('tocar .task-checkbox-btn llama a toggleTaskDone una sola vez y no despliega la descripción', async () => {
    component.ionViewWillEnter();
    await fixture.whenStable();
    component.today.set('2026-11-05');
    fixture.detectChanges();

    const toggleSpy = vi.spyOn(component, 'toggleTaskDone');
    const checkboxBtn = fixture.debugElement.query(By.css('.task-checkbox-btn'));
    expect(checkboxBtn).not.toBeNull();

    checkboxBtn.nativeElement.click();
    fixture.detectChanges();

    expect(toggleSpy).toHaveBeenCalledTimes(1);
    expect(component.expandedTaskIds().size).toBe(0);
    expect(fixture.debugElement.query(By.css('.task-detail'))).toBeNull();
  });

  it('un ayudante también puede desplegar la descripción', async () => {
    mockEventContext.isOwner.set(false);
    mockEventContext.role.set('helper');

    const taskWithNote: TaskRow = {
      ...mockTasks[0],
      note: 'Instrucciones para ayudantes.',
    };
    mockTasksRepo.list.mockResolvedValue([taskWithNote]);

    component.ionViewWillEnter();
    await fixture.whenStable();
    component.today.set('2026-11-05');
    fixture.detectChanges();

    const infoBtn = fixture.debugElement.query(By.css('.task-info-btn'));
    expect(infoBtn).not.toBeNull();

    infoBtn.nativeElement.click();
    fixture.detectChanges();

    const detail = fixture.debugElement.query(By.css('.task-detail'));
    expect(detail).not.toBeNull();
    expect(detail.nativeElement.textContent).toContain('Instrucciones para ayudantes.');
  });

  it('con 12 tareas pendientes (3 vencidas y 9 próximas): página 1 muestra 10 filas con ambos títulos, página 2 muestra 2 filas y solo Próximas, con "Página 1 de 2"', async () => {
    const overdueTasks: TaskRow[] = Array.from({ length: 3 }, (_, i) => ({
      id: `task-ov-${i + 1}`,
      event_id: 'evt-1',
      title: `Tarea vencida ${i + 1}`,
      note: null,
      assignee_profile_id: null,
      due_date: '2026-11-01',
      done_at: null,
      done_by: null,
      created_at: '2026-10-01T00:00:00Z',
      updated_at: '2026-10-01T00:00:00Z',
    }));

    const upcomingTasks: TaskRow[] = Array.from({ length: 9 }, (_, i) => ({
      id: `task-up-${i + 1}`,
      event_id: 'evt-1',
      title: `Tarea próxima ${i + 1}`,
      note: null,
      assignee_profile_id: null,
      due_date: '2026-11-20',
      done_at: null,
      done_by: null,
      created_at: '2026-10-01T00:00:00Z',
      updated_at: '2026-10-01T00:00:00Z',
    }));

    mockTasksRepo.list.mockResolvedValue([...overdueTasks, ...upcomingTasks]);

    component.ionViewWillEnter();
    await fixture.whenStable();
    component.today.set('2026-11-05');
    fixture.detectChanges();

    const page1Status = fixture.debugElement.query(By.css('.pagination__status'));
    expect(page1Status).not.toBeNull();
    expect(page1Status.nativeElement.textContent.trim()).toBe('Página 1 de 2');

    const overdueHeadingP1 = fixture.debugElement.query(By.css('#overdue-heading'));
    const upcomingHeadingP1 = fixture.debugElement.query(By.css('#upcoming-heading'));
    expect(overdueHeadingP1).not.toBeNull();
    expect(upcomingHeadingP1).not.toBeNull();

    let overdueRows = fixture.debugElement.queryAll(
      By.css('section[aria-labelledby="overdue-heading"] .task-row'),
    );
    let upcomingRows = fixture.debugElement.queryAll(
      By.css('section[aria-labelledby="upcoming-heading"] .task-row'),
    );
    expect(overdueRows.length).toBe(3);
    expect(upcomingRows.length).toBe(7);

    component.goToNextPage();
    fixture.detectChanges();

    expect(page1Status.nativeElement.textContent.trim()).toBe('Página 2 de 2');

    const overdueHeadingP2 = fixture.debugElement.query(By.css('#overdue-heading'));
    const upcomingHeadingP2 = fixture.debugElement.query(By.css('#upcoming-heading'));
    expect(overdueHeadingP2).toBeNull();
    expect(upcomingHeadingP2).not.toBeNull();

    upcomingRows = fixture.debugElement.queryAll(
      By.css('section[aria-labelledby="upcoming-heading"] .task-row'),
    );
    expect(upcomingRows.length).toBe(2);
  });

  it('las tareas hechas aparecen fuera de la paginación en todas las páginas', async () => {
    const overdueTasks: TaskRow[] = Array.from({ length: 3 }, (_, i) => ({
      id: `task-ov-${i + 1}`,
      event_id: 'evt-1',
      title: `Tarea vencida ${i + 1}`,
      note: null,
      assignee_profile_id: null,
      due_date: '2026-11-01',
      done_at: null,
      done_by: null,
      created_at: '2026-10-01T00:00:00Z',
      updated_at: '2026-10-01T00:00:00Z',
    }));

    const upcomingTasks: TaskRow[] = Array.from({ length: 9 }, (_, i) => ({
      id: `task-up-${i + 1}`,
      event_id: 'evt-1',
      title: `Tarea próxima ${i + 1}`,
      note: null,
      assignee_profile_id: null,
      due_date: '2026-11-20',
      done_at: null,
      done_by: null,
      created_at: '2026-10-01T00:00:00Z',
      updated_at: '2026-10-01T00:00:00Z',
    }));

    const doneTask: TaskRow = {
      id: 'task-done-always',
      event_id: 'evt-1',
      title: 'Tarea hecha de prueba',
      note: null,
      assignee_profile_id: null,
      due_date: '2026-10-10',
      done_at: '2026-10-10T10:00:00Z',
      done_by: 'user-1',
      created_at: '2026-10-01T00:00:00Z',
      updated_at: '2026-10-10T00:00:00Z',
    };

    mockTasksRepo.list.mockResolvedValue([...overdueTasks, ...upcomingTasks, doneTask]);

    component.ionViewWillEnter();
    await fixture.whenStable();
    component.today.set('2026-11-05');
    fixture.detectChanges();

    component.showDone.set(true);
    fixture.detectChanges();

    let doneSection = fixture.debugElement.query(By.css('.tasks-group--done'));
    expect(doneSection).not.toBeNull();
    expect(doneSection.nativeElement.textContent).toContain('Tarea hecha de prueba');

    component.goToNextPage();
    fixture.detectChanges();

    doneSection = fixture.debugElement.query(By.css('.tasks-group--done'));
    expect(doneSection).not.toBeNull();
    expect(doneSection.nativeElement.textContent).toContain('Tarea hecha de prueba');
  });

  it('cambiar el filtro vuelve a la página 1', async () => {
    const upcomingTasks: TaskRow[] = Array.from({ length: 15 }, (_, i) => ({
      id: `task-up-${i + 1}`,
      event_id: 'evt-1',
      title: `Tarea próxima ${i + 1}`,
      note: null,
      assignee_profile_id: i === 0 ? 'prof-1' : 'prof-2',
      due_date: '2026-11-20',
      done_at: null,
      done_by: null,
      created_at: '2026-10-01T00:00:00Z',
      updated_at: '2026-10-01T00:00:00Z',
    }));

    mockTasksRepo.list.mockResolvedValue(upcomingTasks);

    component.ionViewWillEnter();
    await fixture.whenStable();
    component.today.set('2026-11-05');
    fixture.detectChanges();

    component.goToNextPage();
    expect(component.currentPage()).toBe(2);

    component.onFilterChange(new CustomEvent('ionChange', { detail: { value: 'prof-1' } }));
    expect(component.currentPage()).toBe(1);
  });

  describe('carga ordenada, errores y borrados de Realtime', () => {
    function createDeferred<T>() {
      let resolve!: (value: T) => void;
      let reject!: (err: unknown) => void;
      const promise = new Promise<T>((res, rej) => {
        resolve = res;
        reject = rej;
      });
      return { promise, resolve, reject };
    }

    it('C7: dos cargas (entrada y Realtime) en orden inverso dejan los datos de la más nueva', async () => {
      const oldTasks: TaskRow[] = [
        { ...mockTasks[0], title: 'Vieja 1' },
        { ...mockTasks[1], title: 'Vieja 2' },
        { ...mockTasks[2], title: 'Vieja 3' },
      ];
      const newTasks: TaskRow[] = [
        { ...mockTasks[0], title: 'Nueva 1' },
        { ...mockTasks[1], title: 'Nueva 2' },
        { ...mockTasks[2], title: 'Nueva 3' },
      ];

      const firstLoad = createDeferred<TaskRow[]>();
      const secondLoad = createDeferred<TaskRow[]>();
      mockTasksRepo.list
        .mockReturnValueOnce(firstLoad.promise)
        .mockReturnValueOnce(secondLoad.promise);
      mockTeamProfilesRepo.canManage
        .mockResolvedValueOnce(false)
        .mockResolvedValueOnce(true);

      component.ionViewWillEnter();
      await Promise.resolve();
      await Promise.resolve();

      const realtimeCallback = mockRealtime.watch.mock.calls[0][2] as () => void;
      realtimeCallback();

      secondLoad.resolve(newTasks);
      await Promise.resolve();
      await Promise.resolve();

      firstLoad.resolve(oldTasks);
      await fixture.whenStable();

      expect(component.tasks().map((t) => t.title)).toEqual(['Nueva 1', 'Nueva 2', 'Nueva 3']);
      expect(component.tasks()[1].title).toBe('Nueva 2');
      expect(component.tasks()[2].title).toBe('Nueva 3');
      expect(component.canManage()).toBe(true);
      expect(component.loading()).toBe(false);
      expect(component.error()).toBeNull();
    });

    it('C3: primera carga fallida muestra error a pantalla completa y recarga fallida conserva tareas y avisa con 3500 ms', async () => {
      mockTasksRepo.list.mockRejectedValueOnce(new Error('Sin red inicial'));
      component.ionViewWillEnter();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(component.error()).toBe('Sin red inicial');
      expect(fixture.nativeElement.textContent).toContain('Sin red inicial');
      expect(mockToastCtrl.create).not.toHaveBeenCalled();

      mockTasksRepo.list.mockResolvedValueOnce([...mockTasks]);
      await component.retryLoad();
      fixture.detectChanges();

      expect(component.error()).toBeNull();
      expect(component.tasks()).toHaveLength(3);

      mockTasksRepo.list.mockRejectedValueOnce(new Error('Fallo al recargar tareas'));
      const complete = vi.fn().mockResolvedValue(undefined);
      await component.handleRefresh({ target: { complete } } as unknown as CustomEvent);
      fixture.detectChanges();

      expect(complete).toHaveBeenCalledTimes(1);
      expect(component.error()).toBeNull();
      expect(component.tasks()[1].id).toBe('task-upcoming');
      expect(component.tasks()[2].id).toBe('task-done');
      expect(mockToastCtrl.create).toHaveBeenCalledWith({
        message: 'Fallo al recargar tareas',
        color: 'danger',
        duration: 3500,
        position: 'bottom',
      });
    });

    it('C3: error del contexto de evento muestra pantalla completa antes de la primera carga y aviso tras cargar', async () => {
      mockEventContext.load.mockImplementationOnce(async () => {
        mockEventContext.event.set(null);
        mockEventContext.role.set(null);
        mockEventContext.isOwner.set(false);
        mockEventContext.error.set('Error de contexto inicial');
      });

      component.ionViewWillEnter();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(component.error()).toBe('Error de contexto inicial');
      expect(fixture.nativeElement.textContent).toContain('Error de contexto inicial');
      expect(mockToastCtrl.create).not.toHaveBeenCalled();

      mockEventContext.load.mockImplementationOnce(async () => {
        mockEventContext.event.set(mockEvent);
        mockEventContext.role.set('owner');
        mockEventContext.isOwner.set(true);
        mockEventContext.error.set(null);
      });
      await component.retryLoad();
      fixture.detectChanges();

      expect(component.error()).toBeNull();
      expect(component.tasks()).toHaveLength(3);
      expect(component.isOwner()).toBe(true);

      mockEventContext.load.mockImplementationOnce(async () => {
        mockEventContext.error.set('Error al recargar contexto');
      });

      component.ionViewWillEnter();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(component.error()).toBeNull();
      expect(component.tasks()[1].id).toBe('task-upcoming');
      expect(component.tasks()[2].id).toBe('task-done');
      expect(component.isOwner()).toBe(true);
      expect(fixture.nativeElement.querySelector('.top-actions')).not.toBeNull();
      expect(mockToastCtrl.create).toHaveBeenCalledWith({
        message: 'Error al recargar contexto',
        color: 'danger',
        duration: 3500,
        position: 'bottom',
      });
    });

    it('C10: isRelevantDelete filtra tasks por ids cargados y devuelve true para otras tablas', async () => {
      component.ionViewWillEnter();
      await fixture.whenStable();

      const watchOptions = mockRealtime.watch.mock.calls[0][4] as {
        isRelevantDelete?: (table: string, id: string) => boolean;
      };
      expect(watchOptions?.isRelevantDelete).toBeTypeOf('function');

      const isRelevant = watchOptions.isRelevantDelete!;
      expect(isRelevant('tasks', 'task-upcoming')).toBe(true);
      expect(isRelevant('tasks', 'task-done')).toBe(true);
      expect(isRelevant('tasks', 'task-ajena')).toBe(false);
      expect(isRelevant('guests', 'guest-1')).toBe(true);
    });

    it('C4: isRelevantDelete devuelve true para tasks mientras la primera carga está pendiente o falló', async () => {
      const pendingLoad = createDeferred<TaskRow[]>();
      mockTasksRepo.list.mockReturnValueOnce(pendingLoad.promise);

      component.ionViewWillEnter();
      await Promise.resolve();
      await Promise.resolve();

      const watchOptions = mockRealtime.watch.mock.calls[0][4] as {
        isRelevantDelete?: (table: string, id: string) => boolean;
      };
      const isRelevant = watchOptions.isRelevantDelete!;

      expect(isRelevant('tasks', 'cualquiera')).toBe(true);

      pendingLoad.reject(new Error('Sin red'));
      await fixture.whenStable();

      expect(isRelevant('tasks', 'cualquiera')).toBe(true);
    });

    it('C2: isRelevantDelete devuelve true para tasks ajenos durante una recarga en curso y false al terminar', async () => {
      const reloadLoad = createDeferred<TaskRow[]>();
      mockTasksRepo.list
        .mockResolvedValueOnce([...mockTasks])
        .mockReturnValueOnce(reloadLoad.promise);

      component.ionViewWillEnter();
      await Promise.resolve();
      await Promise.resolve();
      await fixture.whenStable();

      const watchOptions = mockRealtime.watch.mock.calls[0][4] as {
        isRelevantDelete?: (table: string, id: string) => boolean;
      };
      const isRelevant = watchOptions.isRelevantDelete!;
      expect(isRelevant('tasks', 'task-ajena')).toBe(false);

      const realtimeCallback = mockRealtime.watch.mock.calls[0][2] as () => void;
      realtimeCallback();

      expect(isRelevant('tasks', 'task-ajena')).toBe(true);

      reloadLoad.resolve([...mockTasks]);
      await Promise.resolve();
      await Promise.resolve();
      await fixture.whenStable();

      expect(isRelevant('tasks', 'task-ajena')).toBe(false);
    });

    describe('sin evento cargado, el aviso de Realtime y el refresher reintentan la entrada', () => {
      async function settle(): Promise<void> {
        for (let i = 0; i < 10; i += 1) {
          await Promise.resolve();
        }
        await fixture.whenStable();
      }

      function failContextOnce(): void {
        mockEventContext.load.mockImplementationOnce(async () => {
          mockEventContext.event.set(null);
          mockEventContext.role.set(null);
          mockEventContext.isOwner.set(false);
          mockEventContext.error.set('Sin señal.');
        });
      }

      function succeedContextOnce(): void {
        mockEventContext.load.mockImplementationOnce(async () => {
          mockEventContext.event.set(mockEvent);
          mockEventContext.role.set('owner');
          mockEventContext.isOwner.set(true);
          mockEventContext.error.set(null);
        });
      }

      it('un aviso de Realtime vuelve a pedir el contexto y deja la vista de propietaria con sus perfiles', async () => {
        failContextOnce();
        component.ionViewWillEnter();
        await settle();
        fixture.detectChanges();

        expect(component.error()).toBe('Sin señal.');
        expect(mockEventContext.load).toHaveBeenCalledTimes(1);
        expect(mockTasksRepo.list).not.toHaveBeenCalled();

        succeedContextOnce();
        const realtimeCallback = mockRealtime.watch.mock.calls[0][2] as () => void;
        realtimeCallback();
        await settle();
        fixture.detectChanges();

        expect(mockEventContext.load).toHaveBeenCalledTimes(2);
        expect(component.error()).toBeNull();
        expect(component.isOwner()).toBe(true);
        expect(component.profiles().map((profile) => profile.id)).toEqual(['prof-1', 'prof-2']);
        expect(component.tasks()).toHaveLength(3);
        expect(fixture.nativeElement.querySelector('.top-actions')).not.toBeNull();
      });

      it('handleRefresh vuelve a pedir el contexto y deja la vista de propietaria con sus perfiles', async () => {
        failContextOnce();
        component.ionViewWillEnter();
        await settle();
        fixture.detectChanges();

        expect(component.error()).toBe('Sin señal.');

        succeedContextOnce();
        const complete = vi.fn().mockResolvedValue(undefined);
        await component.handleRefresh({ target: { complete } } as unknown as CustomEvent);
        await settle();
        fixture.detectChanges();

        expect(mockEventContext.load).toHaveBeenCalledTimes(2);
        expect(complete).toHaveBeenCalledTimes(1);
        expect(component.error()).toBeNull();
        expect(component.isOwner()).toBe(true);
        expect(component.profiles().map((profile) => profile.id)).toEqual(['prof-1', 'prof-2']);
        expect(fixture.nativeElement.querySelector('.top-actions')).not.toBeNull();
      });

      it('con el evento cargado, un aviso de Realtime solo recarga los datos y no vuelve a pedir el contexto', async () => {
        component.ionViewWillEnter();
        await settle();
        expect(mockEventContext.load).toHaveBeenCalledTimes(1);
        expect(mockTasksRepo.list).toHaveBeenCalledTimes(1);

        const realtimeCallback = mockRealtime.watch.mock.calls[0][2] as () => void;
        realtimeCallback();
        await settle();

        expect(mockEventContext.load).toHaveBeenCalledTimes(1);
        expect(mockTasksRepo.list).toHaveBeenCalledTimes(2);
      });

      it('con el evento cargado, handleRefresh solo recarga los datos y completa el refresher', async () => {
        component.ionViewWillEnter();
        await settle();

        const complete = vi.fn().mockResolvedValue(undefined);
        await component.handleRefresh({ target: { complete } } as unknown as CustomEvent);

        expect(mockEventContext.load).toHaveBeenCalledTimes(1);
        expect(mockTasksRepo.list).toHaveBeenCalledTimes(2);
        expect(complete).toHaveBeenCalledTimes(1);
      });
    });
  });
});
