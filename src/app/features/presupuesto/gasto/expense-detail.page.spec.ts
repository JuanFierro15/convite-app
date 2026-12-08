import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Router, provideRouter } from '@angular/router';
import {
  AlertController,
  ModalController,
  ToastController,
} from '@ionic/angular';
import {
  BudgetRepository,
  EventContextService,
  EventRole,
  EventRow,
  ExpenseCategoryRow,
  ExpenseWithPayments,
  TeamProfileRow,
  TeamProfilesRepository,
  formatCop,
} from '../../../core';
import { ExpenseDetailPage } from './expense-detail.page';

describe('ExpenseDetailPage', () => {
  let fixture: ComponentFixture<ExpenseDetailPage>;
  let component: ExpenseDetailPage;
  let mockEventContext: {
    event: ReturnType<typeof signal<EventRow | null>>;
    role: ReturnType<typeof signal<EventRole | null>>;
    isOwner: ReturnType<typeof signal<boolean>>;
    error: ReturnType<typeof signal<string | null>>;
    loading: ReturnType<typeof signal<boolean>>;
    load: ReturnType<typeof vi.fn>;
    clear: ReturnType<typeof vi.fn>;
  };
  let mockBudgetRepo: {
    getExpense: ReturnType<typeof vi.fn>;
    listCategories: ReturnType<typeof vi.fn>;
    removeExpense: ReturnType<typeof vi.fn>;
    removePayment: ReturnType<typeof vi.fn>;
  };
  let mockTeamProfilesRepo: {
    list: ReturnType<typeof vi.fn>;
    canManage: ReturnType<typeof vi.fn>;
  };
  let router: Router;
  let mockModalCtrl: {
    create: ReturnType<typeof vi.fn>;
  };
  let mockAlertCtrl: {
    create: ReturnType<typeof vi.fn>;
  };
  let mockToastCtrl: {
    create: ReturnType<typeof vi.fn>;
  };

  const mockCategories: ExpenseCategoryRow[] = [
    {
      id: 'cat-1',
      event_id: 'evt-1',
      name: 'Comida y bebidas',
      sort_order: 1,
      created_at: '2026-10-01T00:00:00Z',
    },
  ];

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
      name: 'Laura (archivada)',
      sort_order: 2,
      archived_at: '2026-10-20T00:00:00Z',
      created_at: '2026-10-01T00:00:00Z',
    },
  ];

  const mockPartialExpense: ExpenseWithPayments = {
    id: 'exp-1',
    event_id: 'evt-1',
    category_id: 'cat-1',
    description: 'Bebidas y hielo',
    amount_cop: 200000,
    note: 'Llevar factura',
    task_id: null,
    created_at: '2026-10-01T00:00:00Z',
    updated_at: '2026-10-01T00:00:00Z',
    payments: [
      {
        id: 'pay-1',
        event_id: 'evt-1',
        expense_id: 'exp-1',
        amount_cop: 60000,
        paid_on: '2026-10-15',
        paid_by_profile_id: 'prof-1',
        created_at: '2026-10-15T10:00:00Z',
      },
    ],
    task: null,
  };

  const mockPaidExpense: ExpenseWithPayments = {
    id: 'exp-2',
    event_id: 'evt-1',
    category_id: 'cat-1',
    description: 'Alquiler de sillas',
    amount_cop: 150000,
    note: null,
    task_id: null,
    created_at: '2026-10-01T00:00:00Z',
    updated_at: '2026-10-01T00:00:00Z',
    payments: [
      {
        id: 'pay-2',
        event_id: 'evt-1',
        expense_id: 'exp-2',
        amount_cop: 150000,
        paid_on: '2026-10-10',
        paid_by_profile_id: 'prof-2',
        created_at: '2026-10-10T10:00:00Z',
      },
    ],
    task: null,
  };

  const mockExpenseWithTask: ExpenseWithPayments = {
    id: 'exp-3',
    event_id: 'evt-1',
    category_id: 'cat-1',
    description: 'Torta del baby shower',
    amount_cop: 180000,
    note: null,
    task_id: 'task-1',
    created_at: '2026-10-01T00:00:00Z',
    updated_at: '2026-10-01T00:00:00Z',
    payments: [],
    task: {
      id: 'task-1',
      title: 'Pedir la torta temática',
      done_at: null,
    },
  };

  beforeEach(async () => {
    mockEventContext = {
      event: signal<EventRow | null>({
        id: 'evt-1',
        name: 'Baby Shower',
        event_type: 'baby_shower',
        honoree_name: null,
        starts_at: '2026-11-29T15:00:00-05:00',
        theme_id: 'baby-shower',
        team_id: 'team-1',
        venue_name: null,
        venue_address: null,
        city: 'Neiva',
        map_url: null,
        welcome_message: null,
        rsvp_deadline: '2026-11-20',
        created_by: 'user-1',
        created_at: '2026-10-01T00:00:00Z',
        updated_at: '2026-10-01T00:00:00Z',
      }),
      role: signal<EventRole | null>('owner'),
      isOwner: signal<boolean>(true),
      error: signal<string | null>(null),
      loading: signal<boolean>(false),
      load: vi.fn().mockResolvedValue(undefined),
      clear: vi.fn(),
    };

    mockBudgetRepo = {
      getExpense: vi.fn().mockResolvedValue(mockPartialExpense),
      listCategories: vi.fn().mockResolvedValue(mockCategories),
      removeExpense: vi.fn().mockResolvedValue(undefined),
      removePayment: vi.fn().mockResolvedValue(undefined),
    };

    mockTeamProfilesRepo = {
      list: vi.fn().mockResolvedValue(mockProfiles),
      canManage: vi.fn().mockResolvedValue(true),
    };

    mockModalCtrl = {
      create: vi.fn(),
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
      imports: [ExpenseDetailPage],
      providers: [
        provideRouter([]),
        { provide: EventContextService, useValue: mockEventContext },
        { provide: BudgetRepository, useValue: mockBudgetRepo },
        { provide: TeamProfilesRepository, useValue: mockTeamProfilesRepo },
        { provide: ModalController, useValue: mockModalCtrl },
        { provide: AlertController, useValue: mockAlertCtrl },
        { provide: ToastController, useValue: mockToastCtrl },
      ],
    }).compileComponents();

    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigate').mockResolvedValue(true);

    fixture = TestBed.createComponent(ExpenseDetailPage);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('id', 'evt-1');
    fixture.componentRef.setInput('expenseId', 'exp-1');
  });

  it('redirige al panel si el rol no es propietario', async () => {
    mockEventContext.role.set('helper');
    mockEventContext.isOwner.set(false);

    await component.ionViewWillEnter();

    expect(router.navigate).toHaveBeenCalledWith(['/eventos', 'evt-1', 'panel'], {
      replaceUrl: true,
    });
    expect(mockBudgetRepo.getExpense).not.toHaveBeenCalled();
  });

  it('muestra estado abonado y saldo faltante', async () => {
    await component.ionViewWillEnter();
    fixture.detectChanges();

    expect(component.status()).toBe('partial');
    expect(component.statusLabel()).toBe('Abonado');
    expect(component.balance()).toBe(140000);

    const balanceEl = fixture.debugElement.query(By.css('.balance-missing'));
    expect(balanceEl).not.toBeNull();
    expect(balanceEl.nativeElement.textContent).toContain(`Faltan ${formatCop(140000)}`);

    const registerBtn = fixture.debugElement.query(By.css('.register-payment-btn'));
    expect(registerBtn).not.toBeNull();
  });

  it('muestra estado pagado sin botón de "Registrar pago" y con el aviso correspondiente', async () => {
    mockBudgetRepo.getExpense.mockResolvedValue(mockPaidExpense);
    fixture.componentRef.setInput('expenseId', 'exp-2');

    await component.ionViewWillEnter();
    fixture.detectChanges();

    expect(component.status()).toBe('paid');
    expect(component.statusLabel()).toBe('Pagado');

    const registerBtn = fixture.debugElement.query(By.css('.register-payment-btn'));
    expect(registerBtn).toBeNull();

    const paidNotice = fixture.debugElement.query(By.css('.paid-notice'));
    expect(paidNotice).not.toBeNull();
    expect(paidNotice.nativeElement.textContent).toContain('Este gasto ya está pagado.');
  });

  it('confirma borrado de gasto sin pagos', async () => {
    mockBudgetRepo.getExpense.mockResolvedValue({
      ...mockPartialExpense,
      payments: [],
    });

    await component.ionViewWillEnter();
    await component.confirmDeleteExpense();

    expect(mockAlertCtrl.create).toHaveBeenCalledWith(
      expect.objectContaining({
        header: 'Borrar gasto',
        message: `¿Borrar ${mockPartialExpense.description}?`,
      }),
    );
  });

  it('confirma borrado de gasto con pagos indicando el monto pagado', async () => {
    await component.ionViewWillEnter();
    await component.confirmDeleteExpense();

    expect(mockAlertCtrl.create).toHaveBeenCalledWith(
      expect.objectContaining({
        header: 'Borrar gasto',
        message: `¿Borrar ${mockPartialExpense.description}? Ya se habían pagado ${formatCop(60000)} y esos pagos también se borran.`,
      }),
    );
  });

  it('confirma borrado de gasto con tarea agregando "La tarea se conserva."', async () => {
    mockBudgetRepo.getExpense.mockResolvedValue(mockExpenseWithTask);
    fixture.componentRef.setInput('expenseId', 'exp-3');

    await component.ionViewWillEnter();
    await component.confirmDeleteExpense();

    expect(mockAlertCtrl.create).toHaveBeenCalledWith(
      expect.objectContaining({
        header: 'Borrar gasto',
        message: `¿Borrar ${mockExpenseWithTask.description}? La tarea se conserva.`,
      }),
    );
  });

  it('muestra estado vacío cuando el gasto ya no existe', async () => {
    mockBudgetRepo.getExpense.mockResolvedValue(null);

    await component.ionViewWillEnter();
    fixture.detectChanges();

    const emptyState = fixture.debugElement.query(By.css('app-empty-state'));
    expect(emptyState).not.toBeNull();
    expect(emptyState.nativeElement.textContent).toContain('Este gasto ya no existe.');
  });

  it('confirma y borra un pago individualmente', async () => {
    await component.ionViewWillEnter();
    const payment = mockPartialExpense.payments[0];

    await component.confirmDeletePayment(payment);

    expect(mockAlertCtrl.create).toHaveBeenCalledWith(
      expect.objectContaining({
        header: 'Borrar pago',
        message: `¿Borrar este pago de ${formatCop(60000)}?`,
      }),
    );
  });

  it('primera carga fallida muestra error a pantalla completa y recarga fallida conserva el gasto y muestra aviso', async () => {
    mockBudgetRepo.getExpense.mockRejectedValueOnce(new Error('Falla inicial del gasto'));

    await component.ionViewWillEnter();
    fixture.detectChanges();

    expect(component.error()).toBe('Falla inicial del gasto');
    const emptyState = fixture.debugElement.query(By.css('app-empty-state'));
    expect(emptyState).not.toBeNull();
    expect(emptyState.nativeElement.textContent).toContain('Falla inicial del gasto');

    component.retryLoad();
    await vi.waitFor(() => expect(component.expense()).toEqual(mockPartialExpense));
    expect(component.error()).toBeNull();

    mockBudgetRepo.getExpense.mockRejectedValueOnce(new Error('Falla al recargar gasto'));
    await component.ionViewWillEnter();

    expect(component.error()).toBeNull();
    expect(component.expense()).toEqual(mockPartialExpense);
    expect(mockToastCtrl.create).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'Falla al recargar gasto',
        color: 'danger',
        duration: 3000,
      }),
    );
  });

  it('al cambiar de gasto, una carga del gasto anterior que responde tarde no pisa el gasto nuevo', async () => {
    let resolveFirst!: (value: ExpenseWithPayments | null) => void;
    let resolveSecond!: (value: ExpenseWithPayments | null) => void;

    mockBudgetRepo.getExpense
      .mockReturnValueOnce(
        new Promise<ExpenseWithPayments | null>((resolve) => {
          resolveFirst = resolve;
        }),
      )
      .mockReturnValueOnce(
        new Promise<ExpenseWithPayments | null>((resolve) => {
          resolveSecond = resolve;
        }),
      );

    const enterFirst = component.ionViewWillEnter();
    await vi.waitFor(() => expect(mockBudgetRepo.getExpense).toHaveBeenCalledTimes(1));

    fixture.componentRef.setInput('expenseId', 'exp-2');
    const enterSecond = component.ionViewWillEnter();
    await vi.waitFor(() => expect(mockBudgetRepo.getExpense).toHaveBeenCalledTimes(2));

    resolveSecond(mockPaidExpense);
    await enterSecond;

    resolveFirst(mockPartialExpense);
    await enterFirst;

    expect(component.expense()).toEqual(mockPaidExpense);
    expect(component.expense()?.id).toBe('exp-2');
    expect(component.error()).toBeNull();
  });

  it('si dos recargas del mismo gasto responden en orden inverso conserva la más nueva', async () => {
    await component.ionViewWillEnter();

    let resolveFirst!: (value: ExpenseWithPayments | null) => void;
    let resolveSecond!: (value: ExpenseWithPayments | null) => void;
    mockBudgetRepo.getExpense
      .mockReturnValueOnce(
        new Promise<ExpenseWithPayments | null>((resolve) => {
          resolveFirst = resolve;
        }),
      )
      .mockReturnValueOnce(
        new Promise<ExpenseWithPayments | null>((resolve) => {
          resolveSecond = resolve;
        }),
      );

    const updatedExpense: ExpenseWithPayments = {
      ...mockPartialExpense,
      description: 'Bebidas actualizadas',
      amount_cop: 250000,
    };

    const firstReload = component.ionViewWillEnter();
    await Promise.resolve();
    const secondReload = component.handleRefresh({
      target: { complete: vi.fn() },
    } as unknown as Parameters<ExpenseDetailPage['handleRefresh']>[0]);

    resolveSecond(updatedExpense);
    await secondReload;

    resolveFirst(mockPartialExpense);
    await firstReload;

    expect(component.expense()).toEqual(updatedExpense);
  });

  it('C1: si EventContextService.load falla al recargar el mismo evento conserva el gasto y avisa una sola vez', async () => {
    await component.ionViewWillEnter();

    mockEventContext.load.mockImplementationOnce(async () => {
      mockEventContext.error.set('Error de contexto en gasto');
    });

    const complete = vi.fn();
    await component.handleRefresh({
      target: { complete },
    } as unknown as Parameters<ExpenseDetailPage['handleRefresh']>[0]);

    expect(complete).toHaveBeenCalledTimes(1);
    expect(component.error()).toBeNull();
    expect(component.expense()).toEqual(mockPartialExpense);
    expect(component.categories()).toEqual(mockCategories);
    expect(component.profiles()).toEqual(mockProfiles);
    expect(mockToastCtrl.create).toHaveBeenCalledTimes(1);
    expect(mockToastCtrl.create).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'Error de contexto en gasto',
        color: 'danger',
        duration: 3000,
      }),
    );
  });

  it('C4: con el contexto en otro evento, una recarga carga el de la ruta y usa su team_id', async () => {
    const routeEvent = mockEventContext.event()!;
    await component.ionViewWillEnter();
    expect(mockTeamProfilesRepo.list).toHaveBeenCalledTimes(1);
    expect(mockTeamProfilesRepo.list).toHaveBeenLastCalledWith('team-1');

    mockEventContext.event.set({
      ...routeEvent,
      id: 'evt-2',
      name: 'Bautizo de ejemplo',
      team_id: 'team-2',
    });
    mockEventContext.load.mockImplementationOnce(async () => {
      mockEventContext.event.set(routeEvent);
    });

    const complete = vi.fn();
    await component.handleRefresh({
      target: { complete },
    } as unknown as Parameters<ExpenseDetailPage['handleRefresh']>[0]);

    expect(mockEventContext.load).toHaveBeenLastCalledWith('evt-1', { force: true });
    expect(mockTeamProfilesRepo.list).toHaveBeenCalledTimes(2);
    expect(mockTeamProfilesRepo.list).not.toHaveBeenCalledWith('team-2');
    expect(mockTeamProfilesRepo.list).toHaveBeenLastCalledWith('team-1');
    expect(component.profiles()).toEqual(mockProfiles);
    expect(component.expense()).toEqual(mockPartialExpense);
  });

  it('C4: si falla la recarga del evento de la ruta no consulta con el team_id de otro evento', async () => {
    const routeEvent = mockEventContext.event()!;
    await component.ionViewWillEnter();
    expect(mockTeamProfilesRepo.list).toHaveBeenCalledTimes(1);

    mockEventContext.event.set({
      ...routeEvent,
      id: 'evt-2',
      name: 'Bautizo de ejemplo',
      team_id: 'team-2',
    });
    mockEventContext.load.mockImplementationOnce(async () => {
      mockEventContext.event.set(null);
      mockEventContext.role.set(null);
      mockEventContext.error.set('Sin red al recargar el gasto');
    });

    const complete = vi.fn();
    await component.handleRefresh({
      target: { complete },
    } as unknown as Parameters<ExpenseDetailPage['handleRefresh']>[0]);

    expect(mockTeamProfilesRepo.list).toHaveBeenCalledTimes(1);
    expect(mockTeamProfilesRepo.list).not.toHaveBeenCalledWith('team-2');
    expect(component.expense()).toEqual(mockPartialExpense);
    expect(component.profiles()).toEqual(mockProfiles);
    expect(component.error()).toBeNull();
    expect(mockToastCtrl.create).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'Sin red al recargar el gasto', color: 'danger' }),
    );
  });

  it('R1: con carga buena, si falla la recarga del evento de la ruta conserva el gasto y avisa una sola vez', async () => {
    await component.ionViewWillEnter();
    expect(mockBudgetRepo.getExpense).toHaveBeenCalledTimes(1);

    const routeEvent = mockEventContext.event()!;
    mockEventContext.event.set({
      ...routeEvent,
      id: 'evt-2',
      name: 'Bautizo de ejemplo',
      team_id: 'team-2',
    });
    // La recarga de initialize deja el contexto en el otro evento; la de routeEvent falla.
    mockEventContext.load
      .mockImplementationOnce(async () => undefined)
      .mockImplementationOnce(async () => {
        mockEventContext.event.set(null);
        mockEventContext.role.set(null);
        mockEventContext.error.set('Sin red al recargar el gasto');
      });

    const complete = vi.fn();
    await component.handleRefresh({
      target: { complete },
    } as unknown as Parameters<ExpenseDetailPage['handleRefresh']>[0]);
    fixture.detectChanges();

    expect(complete).toHaveBeenCalledTimes(1);
    expect(mockEventContext.load).toHaveBeenLastCalledWith('evt-1');
    expect(mockBudgetRepo.getExpense).toHaveBeenCalledTimes(1);
    expect(mockBudgetRepo.listCategories).toHaveBeenCalledTimes(1);
    expect(mockTeamProfilesRepo.list).toHaveBeenCalledTimes(1);
    expect(mockTeamProfilesRepo.list).not.toHaveBeenCalledWith('team-2');
    expect(mockTeamProfilesRepo.canManage).toHaveBeenCalledTimes(1);
    expect(mockToastCtrl.create).toHaveBeenCalledTimes(1);
    expect(mockToastCtrl.create).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'Sin red al recargar el gasto',
        color: 'danger',
      }),
    );
    expect(component.expense()).toEqual(mockPartialExpense);
    expect(component.categories()).toEqual(mockCategories);
    expect(component.profiles()).toEqual(mockProfiles);
    expect(component.error()).toBeNull();
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('R2: sin carga buena, si routeEvent falla con el contexto en otro evento muestra el error a pantalla completa sin aviso', async () => {
    const routeEvent = mockEventContext.event()!;
    mockEventContext.event.set({
      ...routeEvent,
      id: 'evt-2',
      name: 'Bautizo de ejemplo',
      team_id: 'team-2',
    });
    mockEventContext.load
      .mockImplementationOnce(async () => undefined)
      .mockImplementationOnce(async () => {
        mockEventContext.event.set(null);
        mockEventContext.role.set(null);
        mockEventContext.error.set('Sin red al cargar el gasto');
      });

    await component.ionViewWillEnter();
    fixture.detectChanges();

    expect(mockEventContext.load).toHaveBeenCalledTimes(2);
    expect(component.error()).toBe('Sin red al cargar el gasto');
    expect(component.loading()).toBe(false);
    expect(fixture.nativeElement.textContent).toContain('Sin red al cargar el gasto');
    expect(mockToastCtrl.create).not.toHaveBeenCalled();
    expect(mockBudgetRepo.getExpense).not.toHaveBeenCalled();
    expect(mockTeamProfilesRepo.list).not.toHaveBeenCalled();
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('R3: si expenseId cambia mientras routeEvent espera la carga, no consulta ni aplica el gasto anterior', async () => {
    await component.ionViewWillEnter();
    expect(mockBudgetRepo.getExpense).toHaveBeenCalledTimes(1);
    expect(component.expense()?.id).toBe('exp-1');

    const routeEvent = mockEventContext.event()!;
    mockEventContext.event.set({
      ...routeEvent,
      id: 'evt-2',
      name: 'Bautizo de ejemplo',
      team_id: 'team-2',
    });

    let finishLoad!: () => void;
    mockEventContext.load.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finishLoad = () => {
            mockEventContext.event.set(routeEvent);
            resolve();
          };
        }),
    );

    const pendingLoad = component.loadExpenseData();
    await vi.waitFor(() => expect(mockEventContext.load).toHaveBeenCalledTimes(2));

    fixture.componentRef.setInput('expenseId', 'exp-2');
    finishLoad();
    await pendingLoad;

    expect(mockBudgetRepo.getExpense).toHaveBeenCalledTimes(1);
    expect(mockBudgetRepo.getExpense).not.toHaveBeenCalledWith('exp-2');
    expect(component.expense()?.id).toBe('exp-1');
    expect(component.categories()).toEqual(mockCategories);
    expect(component.profiles()).toEqual(mockProfiles);
    expect(mockToastCtrl.create).not.toHaveBeenCalled();
  });

  it('C4: si tras recargar el contexto sigue en otro evento sin error, conserva el gasto y avisa una sola vez', async () => {
    await component.ionViewWillEnter();
    expect(mockTeamProfilesRepo.list).toHaveBeenCalledTimes(1);

    mockEventContext.event.set({
      ...mockEventContext.event()!,
      id: 'evt-2',
      name: 'Bautizo de ejemplo',
      team_id: 'team-2',
    });

    const complete = vi.fn();
    await component.handleRefresh({
      target: { complete },
    } as unknown as Parameters<ExpenseDetailPage['handleRefresh']>[0]);

    expect(mockToastCtrl.create).toHaveBeenCalledTimes(1);
    expect(mockToastCtrl.create).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'No pudimos cargar el gasto.', color: 'danger' }),
    );
    expect(mockTeamProfilesRepo.list).toHaveBeenCalledTimes(1);
    expect(mockTeamProfilesRepo.list).not.toHaveBeenCalledWith('team-2');
    expect(component.expense()).toEqual(mockPartialExpense);
    expect(component.profiles()).toEqual(mockProfiles);
    expect(component.error()).toBeNull();
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('C4: acceso perdido al refrescar tras cambiar el contexto de evento avisa, va al panel y no consulta el otro team_id', async () => {
    const routeEvent = mockEventContext.event()!;
    await component.ionViewWillEnter();
    expect(mockTeamProfilesRepo.list).toHaveBeenCalledTimes(1);
    expect(mockTeamProfilesRepo.canManage).toHaveBeenCalledWith('evt-1');

    mockEventContext.event.set({
      ...routeEvent,
      id: 'evt-2',
      name: 'Bautizo de ejemplo',
      team_id: 'team-2',
    });

    // La recarga de initialize deja el contexto en el otro evento; la de routeEvent lo deja sin acceso.
    mockEventContext.load
      .mockImplementationOnce(async () => undefined)
      .mockImplementationOnce(async () => {
        mockEventContext.event.set(null);
        mockEventContext.role.set(null);
        mockEventContext.error.set(null);
      });

    const complete = vi.fn();
    await component.handleRefresh({
      target: { complete },
    } as unknown as Parameters<ExpenseDetailPage['handleRefresh']>[0]);

    expect(complete).toHaveBeenCalledTimes(1);
    expect(mockEventContext.load).toHaveBeenLastCalledWith('evt-1');
    expect(router.navigate).toHaveBeenCalledWith(['/eventos', 'evt-1', 'panel'], {
      replaceUrl: true,
    });
    expect(mockToastCtrl.create).toHaveBeenCalledTimes(1);
    expect(mockToastCtrl.create).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'Solo los propietarios pueden ver los gastos.',
        color: 'danger',
      }),
    );
    expect(mockTeamProfilesRepo.list).toHaveBeenCalledTimes(1);
    expect(mockTeamProfilesRepo.list).not.toHaveBeenCalledWith('team-2');
    expect(mockTeamProfilesRepo.canManage).toHaveBeenCalledTimes(1);
    expect(mockTeamProfilesRepo.canManage).not.toHaveBeenCalledWith('evt-2');
    expect(component.expense()).toEqual(mockPartialExpense);
  });

  it('C5: al volver a entrar recarga el gasto y al cambiar de evento no deja datos del anterior', async () => {
    await component.ionViewWillEnter();
    expect(component.expense()?.id).toBe('exp-1');
    expect(component.profiles().length).toBe(2);

    mockBudgetRepo.getExpense.mockResolvedValueOnce({
      ...mockPartialExpense,
      description: 'Bebidas actualizadas',
    });
    await component.ionViewWillEnter();
    expect(component.expense()?.description).toBe('Bebidas actualizadas');

    const routeEvent = mockEventContext.event()!;
    const eventB: EventRow = {
      ...routeEvent,
      id: 'evt-2',
      name: 'Bautizo de ejemplo',
      team_id: 'team-2',
    };
    mockEventContext.load.mockImplementationOnce(async () => {
      mockEventContext.event.set(eventB);
    });
    mockBudgetRepo.getExpense.mockResolvedValue({
      ...mockPaidExpense,
      id: 'exp-b',
      event_id: 'evt-2',
      description: 'Salón de ejemplo',
    });
    mockBudgetRepo.listCategories.mockResolvedValue([
      { ...mockCategories[0], id: 'cat-b', event_id: 'evt-2', name: 'Salón' },
    ]);
    mockTeamProfilesRepo.list.mockResolvedValue([
      { ...mockProfiles[0], id: 'prof-b', team_id: 'team-2', name: 'Familia Ejemplo' },
    ]);

    fixture.componentRef.setInput('id', 'evt-2');
    fixture.componentRef.setInput('expenseId', 'exp-b');
    await component.ionViewWillEnter();

    expect(mockEventContext.load).toHaveBeenLastCalledWith('evt-2', { force: false });
    expect(component.expense()?.id).toBe('exp-b');
    expect(component.expense()?.description).toBe('Salón de ejemplo');
    expect(component.categories().map((c) => c.name)).toEqual(['Salón']);
    expect(component.profiles().map((p) => p.team_id)).toEqual(['team-2']);
    expect(mockTeamProfilesRepo.list).toHaveBeenLastCalledWith('team-2');
  });
});
