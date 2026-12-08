import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { By } from '@angular/platform-browser';
import { Router, provideRouter } from '@angular/router';
import { AlertController, ToastController } from '@ionic/angular';
import {
  EventContextService,
  EventRole,
  EventRow,
  TeamProfileRow,
  TeamProfilesRepository,
} from '../../core';
import { ProfilesPage } from './profiles.page';

describe('ProfilesPage', () => {
  let fixture: ComponentFixture<ProfilesPage>;
  let component: ProfilesPage;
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

  let mockProfilesRepo: {
    list: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    rename: ReturnType<typeof vi.fn>;
    setArchived: ReturnType<typeof vi.fn>;
    remove: ReturnType<typeof vi.fn>;
    swapOrder: ReturnType<typeof vi.fn>;
    canManage: ReturnType<typeof vi.fn>;
  };

  let mockAlertCtrl: {
    create: ReturnType<typeof vi.fn>;
  };

  let mockToastCtrl: {
    create: ReturnType<typeof vi.fn>;
  };

  const sampleActiveProfiles: TeamProfileRow[] = [
    {
      id: 'prof-1',
      team_id: 'team-1',
      name: 'Juan',
      sort_order: 0,
      archived_at: null,
      created_at: '2026-11-01T00:00:00Z',
    },
    {
      id: 'prof-2',
      team_id: 'team-1',
      name: 'Laura',
      sort_order: 1,
      archived_at: null,
      created_at: '2026-11-01T00:00:00Z',
    },
  ];

  const sampleArchivedProfiles: TeamProfileRow[] = [
    {
      id: 'prof-3',
      team_id: 'team-1',
      name: 'Mamá',
      sort_order: 2,
      archived_at: '2026-11-02T10:00:00Z',
      created_at: '2026-11-01T00:00:00Z',
    },
  ];

  const allSampleProfiles = [...sampleActiveProfiles, ...sampleArchivedProfiles];

  beforeEach(async () => {
    mockEventContext = {
      event: signal<EventRow | null>({
        id: 'evt-123',
        name: 'Baby shower',
        event_type: 'baby_shower',
        honoree_name: null,
        city: 'Neiva',
        venue_name: null,
        venue_address: null,
        starts_at: '2026-11-29T15:00:00Z',
        rsvp_deadline: '2026-11-14T23:59:59Z',
        welcome_message: null,
        theme_id: 'baby-shower',
        team_id: 'team-1',
        created_by: 'usr-1',
        created_at: '2026-10-01T00:00:00Z',
        updated_at: '2026-10-01T00:00:00Z',
        map_url: null,
      }),
      role: signal<EventRole | null>('owner'),
      isOwner: signal(true),
      error: signal<string | null>(null),
      loading: signal(false),
      load: vi.fn().mockResolvedValue(undefined),
      clear: vi.fn(),
    };

    mockProfilesRepo = {
      list: vi.fn().mockResolvedValue(allSampleProfiles),
      create: vi.fn().mockResolvedValue({
        id: 'prof-4',
        team_id: 'team-1',
        name: 'Carlos',
        sort_order: 3,
        archived_at: null,
        created_at: '2026-11-01T00:00:00Z',
      }),
      rename: vi.fn().mockResolvedValue({
        id: 'prof-1',
        team_id: 'team-1',
        name: 'Juan Diego',
        sort_order: 0,
        archived_at: null,
        created_at: '2026-11-01T00:00:00Z',
      }),
      setArchived: vi.fn().mockResolvedValue({
        id: 'prof-1',
        team_id: 'team-1',
        name: 'Juan',
        sort_order: 0,
        archived_at: '2026-11-05T00:00:00Z',
        created_at: '2026-11-01T00:00:00Z',
      }),
      remove: vi.fn().mockResolvedValue(undefined),
      swapOrder: vi.fn().mockResolvedValue(undefined),
      canManage: vi.fn().mockResolvedValue(true),
    };

    mockAlertCtrl = {
      create: vi.fn().mockResolvedValue({
        present: vi.fn().mockResolvedValue(undefined),
        onDidDismiss: vi.fn().mockResolvedValue({ role: 'confirm' }),
      }),
    };

    mockToastCtrl = {
      create: vi.fn().mockResolvedValue({
        present: vi.fn().mockResolvedValue(undefined),
      }),
    };

    await TestBed.configureTestingModule({
      imports: [ProfilesPage],
      providers: [
        provideRouter([]),
        { provide: EventContextService, useValue: mockEventContext },
        { provide: TeamProfilesRepository, useValue: mockProfilesRepo },
        { provide: AlertController, useValue: mockAlertCtrl },
        { provide: ToastController, useValue: mockToastCtrl },
      ],
    }).compileComponents();

    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigate').mockResolvedValue(true);

    fixture = TestBed.createComponent(ProfilesPage);
    fixture.componentRef.setInput('id', 'evt-123');
    component = fixture.componentInstance;
  });

  it('sin equipo (no llama a list): muestra estado vacío sin equipo', async () => {
    mockEventContext.event.set({
      id: 'evt-123',
      name: 'Baby shower',
      event_type: 'baby_shower',
      honoree_name: null,
      city: 'Neiva',
      venue_name: null,
      venue_address: null,
      starts_at: '2026-11-29T15:00:00Z',
      rsvp_deadline: '2026-11-14T23:59:59Z',
      welcome_message: null,
      theme_id: 'baby-shower',
      team_id: null,
      created_by: 'usr-1',
      created_at: '2026-10-01T00:00:00Z',
      updated_at: '2026-10-01T00:00:00Z',
      map_url: null,
    });

    await component.ionViewWillEnter();
    fixture.detectChanges();

    expect(mockProfilesRepo.list).not.toHaveBeenCalled();
    expect(component.teamId()).toBeNull();

    const emptyState = fixture.debugElement.query(By.css('app-empty-state'));
    expect(emptyState).toBeTruthy();
    expect(emptyState.nativeElement.textContent).toContain(
      'Este evento no tiene perfiles disponibles.',
    );
  });

  it('canManage falso (sin botones): muestra lista de solo lectura y mensaje informativo', async () => {
    mockProfilesRepo.canManage.mockResolvedValue(false);

    await component.ionViewWillEnter();
    fixture.detectChanges();

    expect(component.canManage()).toBe(false);

    const note = fixture.debugElement.query(By.css('.manage-note'));
    expect(note).toBeTruthy();
    expect(note.nativeElement.textContent).toContain(
      'Solo los propietarios del equipo pueden cambiar los perfiles.',
    );

    const addBtn = fixture.debugElement
      .queryAll(By.css('ion-button'))
      .find((b) => b.nativeElement.textContent.includes('Agregar perfil'));
    expect(addBtn).toBeUndefined();

    const actionButtons = fixture.debugElement.queryAll(By.css('.profile-actions'));
    expect(actionButtons.length).toBe(0);
  });

  it('activos y archivados separados: muestra cada grupo en su respectiva sección', async () => {
    await component.ionViewWillEnter();
    fixture.detectChanges();

    expect(component.activeProfiles().length).toBe(2);
    expect(component.archivedProfiles().length).toBe(1);

    const archivedHeading = fixture.debugElement.query(By.css('.archived-section .section-heading'));
    expect(archivedHeading).toBeTruthy();
    expect(archivedHeading.nativeElement.textContent).toContain(
      'Archivados: no salen en los selectores, pero siguen en el historial.',
    );

    const names = fixture.debugElement.queryAll(By.css('.profile-name'));
    expect(names.map((n) => n.nativeElement.textContent.trim())).toEqual(['Juan', 'Laura', 'Mamá']);
  });

  it('archivar: archiva perfil activo correctamente', async () => {
    await component.ionViewWillEnter();

    await component.archiveProfile(sampleActiveProfiles[0]);

    expect(mockProfilesRepo.setArchived).toHaveBeenCalledWith('prof-1', true);
    expect(mockProfilesRepo.list).toHaveBeenCalled();
  });

  it('desarchivar: desarchiva perfil archivado correctamente', async () => {
    await component.ionViewWillEnter();

    await component.unarchiveProfile(sampleArchivedProfiles[0]);

    expect(mockProfilesRepo.setArchived).toHaveBeenCalledWith('prof-3', false);
    expect(mockProfilesRepo.list).toHaveBeenCalled();
  });

  it('nombre duplicado mostrado en el aviso: muestra mensaje de error al fallar creación', async () => {
    await component.ionViewWillEnter();
    mockProfilesRepo.create.mockRejectedValue(
      new Error('Ya hay un perfil activo con ese nombre.'),
    );

    await component.openCreateProfileModal();
    const alertArgs = mockAlertCtrl.create.mock.calls[0][0];
    const saveButton = alertArgs.buttons.find(
      (b: { text?: string }) => b.text === 'Guardar',
    );

    saveButton.handler({ name: 'Juan' });
    await fixture.whenStable();

    expect(mockToastCtrl.create).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'Ya hay un perfil activo con ese nombre.',
        color: 'danger',
      }),
    );
  });

  it('dos intentos de crear el mismo perfil después de un error envían el mismo id', async () => {
    mockProfilesRepo.create.mockRejectedValueOnce(new Error('Fallo de red'));
    mockProfilesRepo.create.mockResolvedValueOnce({
      id: 'prof-new',
      team_id: 'team-1',
      name: 'Carlos',
      sort_order: 3,
      archived_at: null,
      created_at: '',
    });

    await component.ionViewWillEnter();
    await component.openCreateProfileModal();

    const alertArgs = mockAlertCtrl.create.mock.calls[0][0];
    const saveButton = alertArgs.buttons.find(
      (b: { text?: string }) => b.text === 'Guardar',
    );

    saveButton.handler({ name: 'Carlos' });
    expect(mockProfilesRepo.create).toHaveBeenCalledTimes(1);
    const firstId = mockProfilesRepo.create.mock.calls[0][0];
    expect(typeof firstId).toBe('string');
    expect(firstId.length).toBeGreaterThan(0);

    await component.openCreateProfileModal();
    const secondAlertArgs = mockAlertCtrl.create.mock.calls[1][0];
    const secondSaveButton = secondAlertArgs.buttons.find(
      (b: { text?: string }) => b.text === 'Guardar',
    );
    secondSaveButton.handler({ name: 'Carlos' });

    expect(mockProfilesRepo.create).toHaveBeenCalledTimes(2);
    const secondId = mockProfilesRepo.create.mock.calls[1][0];
    expect(secondId).toBe(firstId);
  });

  it('borrar en uso: muestra aviso específico si el perfil ya se usó', async () => {
    await component.ionViewWillEnter();
    mockProfilesRepo.remove.mockRejectedValue(
      new Error('Este perfil ya se usó. Puedes archivarlo.'),
    );

    await component.confirmDeleteProfile(sampleActiveProfiles[0]);
    const alertArgs = mockAlertCtrl.create.mock.calls[0][0];
    const deleteButton = alertArgs.buttons.find(
      (b: { text?: string }) => b.text === 'Borrar',
    );

    deleteButton.handler();
    await fixture.whenStable();

    expect(mockToastCtrl.create).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'Este perfil ya se usó. Puedes archivarlo.',
        color: 'danger',
      }),
    );
  });

  it('ayudante redirigido: redirige al panel si el rol no es owner', async () => {
    mockEventContext.role.set('helper');
    mockEventContext.isOwner.set(false);

    await component.ionViewWillEnter();

    expect(router.navigate).toHaveBeenCalledWith(['/eventos', 'evt-123', 'panel'], {
      replaceUrl: true,
    });
    expect(mockProfilesRepo.list).not.toHaveBeenCalled();
  });

  it('primera entrada muestra indicador de carga y, si falla, muestra el error a pantalla completa y permite reintentar', async () => {
    let rejectFirst!: (err: unknown) => void;
    mockProfilesRepo.list.mockReturnValueOnce(
      new Promise<TeamProfileRow[]>((_resolve, reject) => {
        rejectFirst = reject;
      }),
    );

    const enterPromise = component.ionViewWillEnter();
    await Promise.resolve();
    fixture.detectChanges();

    expect(component.loading()).toBe(true);
    expect(fixture.debugElement.query(By.css('.loading-state'))).not.toBeNull();

    rejectFirst(new Error('Falla inicial de perfiles'));
    await enterPromise;
    fixture.detectChanges();

    expect(component.loading()).toBe(false);
    expect(component.error()).toBe('No pudimos cargar los perfiles.');
    const emptyState = fixture.debugElement.query(By.css('app-empty-state'));
    expect(emptyState).not.toBeNull();
    expect(emptyState.nativeElement.textContent).toContain('No pudimos cargar los perfiles.');

    component.retryLoad();
    await vi.waitFor(() => expect(component.profiles()).toEqual(allSampleProfiles));
    fixture.detectChanges();

    expect(component.error()).toBeNull();
    expect(component.profiles()[1].name).toBe('Laura');
    expect(component.profiles()[2].name).toBe('Mamá');
  });

  it('al volver a entrar con datos no muestra indicador y, si falla, conserva la lista, deja error en null y muestra aviso', async () => {
    await component.ionViewWillEnter();
    fixture.detectChanges();

    let rejectReload!: (err: unknown) => void;
    mockProfilesRepo.list.mockReturnValueOnce(
      new Promise<TeamProfileRow[]>((_resolve, reject) => {
        rejectReload = reject;
      }),
    );

    const reloadPromise = component.ionViewWillEnter();
    await Promise.resolve();
    fixture.detectChanges();

    expect(component.loading()).toBe(false);
    expect(fixture.debugElement.query(By.css('.loading-state'))).toBeNull();
    expect(fixture.debugElement.queryAll(By.css('.profile-card')).length).toBe(3);

    rejectReload(new Error('Falla al recargar perfiles'));
    await reloadPromise;
    fixture.detectChanges();

    expect(component.loading()).toBe(false);
    expect(component.error()).toBeNull();
    expect(component.profiles()).toEqual(allSampleProfiles);
    expect(component.profiles()[1].name).toBe('Laura');
    expect(component.profiles()[2].name).toBe('Mamá');
    expect(mockToastCtrl.create).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'No pudimos cargar los perfiles.',
        color: 'danger',
        duration: 3000,
      }),
    );
  });

  it('si dos recargas responden en orden inverso conserva los perfiles de la más nueva', async () => {
    await component.ionViewWillEnter();

    let resolveFirst!: (value: TeamProfileRow[]) => void;
    let resolveSecond!: (value: TeamProfileRow[]) => void;
    mockProfilesRepo.list
      .mockReturnValueOnce(
        new Promise<TeamProfileRow[]>((resolve) => {
          resolveFirst = resolve;
        }),
      )
      .mockReturnValueOnce(
        new Promise<TeamProfileRow[]>((resolve) => {
          resolveSecond = resolve;
        }),
      );

    const newerProfiles: TeamProfileRow[] = [
      { ...allSampleProfiles[0], id: 'prof-10', name: 'Sofía' },
      { ...allSampleProfiles[1], id: 'prof-11', name: 'Mateo' },
      { ...allSampleProfiles[2], id: 'prof-12', name: 'Abuela' },
    ];

    const firstReload = component.ionViewWillEnter();
    await Promise.resolve();
    const secondReload = component.handleRefresh(new CustomEvent('ionRefresh'));

    resolveSecond(newerProfiles);
    await secondReload;

    resolveFirst([allSampleProfiles[0]]);
    await firstReload;

    expect(component.profiles()).toEqual(newerProfiles);
    expect(component.profiles()[1].name).toBe('Mateo');
    expect(component.profiles()[2].name).toBe('Abuela');
  });

  it('C1: si EventContextService.load falla al volver a entrar el mismo evento conserva teamId y perfiles y avisa una sola vez', async () => {
    await component.ionViewWillEnter();

    mockEventContext.load.mockImplementationOnce(async () => {
      mockEventContext.error.set('Error de contexto en perfiles');
    });

    await component.ionViewWillEnter();
    fixture.detectChanges();

    expect(component.error()).toBeNull();
    expect(component.teamId()).toBe('team-1');
    expect(component.profiles()).toEqual(allSampleProfiles);
    expect(router.navigate).not.toHaveBeenCalled();
    expect(mockToastCtrl.create).toHaveBeenCalledTimes(1);
    expect(mockToastCtrl.create).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'Error de contexto en perfiles',
        color: 'danger',
        duration: 3000,
      }),
    );
  });

  it('handleRefresh sin teamId tras fallar el contexto en la primera entrada reintenta la entrada completa', async () => {
    const savedEvent = mockEventContext.event();
    mockEventContext.load.mockImplementationOnce(async () => {
      mockEventContext.event.set(null);
      mockEventContext.role.set(null);
      mockEventContext.error.set('Sin señal.');
    });

    await component.ionViewWillEnter();
    fixture.detectChanges();

    expect(component.error()).toBe('Sin señal.');
    expect(component.teamId()).toBeNull();
    expect(mockProfilesRepo.list).not.toHaveBeenCalled();

    mockEventContext.load.mockImplementationOnce(async () => {
      mockEventContext.event.set(savedEvent);
      mockEventContext.role.set('owner');
      mockEventContext.error.set(null);
    });
    const complete = vi.fn();
    await component.handleRefresh({ target: { complete } } as unknown as CustomEvent);
    fixture.detectChanges();

    expect(mockEventContext.load).toHaveBeenCalledTimes(2);
    expect(mockProfilesRepo.list).toHaveBeenCalledTimes(1);
    expect(component.teamId()).toBe('team-1');
    expect(component.profiles()).toEqual(allSampleProfiles);
    expect(component.error()).toBeNull();
    expect(complete).toHaveBeenCalledTimes(1);
  });

  it('C4: con el contexto en otro evento carga el evento de la ruta y usa su team_id', async () => {
    const routeEvent = mockEventContext.event()!;
    mockEventContext.event.set({
      ...routeEvent,
      id: 'evt-otro',
      name: 'Bautizo de ejemplo',
      team_id: 'team-2',
    });
    mockEventContext.load.mockImplementationOnce(async () => {
      mockEventContext.event.set(routeEvent);
    });

    await component.ionViewWillEnter();

    expect(mockEventContext.load).toHaveBeenCalledWith('evt-123');
    expect(mockProfilesRepo.list).toHaveBeenCalledTimes(1);
    expect(mockProfilesRepo.list).toHaveBeenCalledWith('team-1');
    expect(mockProfilesRepo.list).not.toHaveBeenCalledWith('team-2');
    expect(component.teamId()).toBe('team-1');
  });

  it('C4: si falla la carga del evento de la ruta no consulta con el team_id de otro evento', async () => {
    const routeEvent = mockEventContext.event()!;
    mockEventContext.event.set({
      ...routeEvent,
      id: 'evt-otro',
      name: 'Bautizo de ejemplo',
      team_id: 'team-2',
    });
    mockEventContext.load.mockImplementationOnce(async () => {
      mockEventContext.event.set(null);
      mockEventContext.role.set(null);
      mockEventContext.error.set('Sin red al entrar');
    });

    await component.ionViewWillEnter();

    expect(mockProfilesRepo.list).not.toHaveBeenCalled();
    expect(mockProfilesRepo.list).not.toHaveBeenCalledWith('team-2');
    expect(component.teamId()).toBeNull();
    expect(component.error()).toBe('Sin red al entrar');
  });

  it('R1: con carga buena, si falla la recarga del evento de la ruta conserva los perfiles y avisa una sola vez', async () => {
    await component.ionViewWillEnter();
    expect(mockProfilesRepo.list).toHaveBeenCalledTimes(1);

    mockEventContext.event.set({
      ...mockEventContext.event()!,
      id: 'evt-otro',
      name: 'Bautizo de ejemplo',
      team_id: 'team-2',
    });
    mockEventContext.load.mockImplementationOnce(async () => {
      mockEventContext.event.set(null);
      mockEventContext.role.set(null);
      mockEventContext.error.set('Sin red al recargar los perfiles');
    });

    const complete = vi.fn();
    await component.handleRefresh({ target: { complete } } as unknown as CustomEvent);
    fixture.detectChanges();

    expect(complete).toHaveBeenCalledTimes(1);
    expect(mockEventContext.load).toHaveBeenLastCalledWith('evt-123');
    expect(mockProfilesRepo.list).toHaveBeenCalledTimes(1);
    expect(mockProfilesRepo.list).not.toHaveBeenCalledWith('team-2');
    expect(mockProfilesRepo.canManage).toHaveBeenCalledTimes(1);
    expect(mockToastCtrl.create).toHaveBeenCalledTimes(1);
    expect(mockToastCtrl.create).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'Sin red al recargar los perfiles',
        color: 'danger',
      }),
    );
    expect(component.profiles()).toEqual(allSampleProfiles);
    expect(component.teamId()).toBe('team-1');
    expect(component.error()).toBeNull();
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('R2: sin carga buena, si routeEvent falla con el contexto en otro evento muestra el error a pantalla completa sin aviso', async () => {
    mockEventContext.event.set({
      ...mockEventContext.event()!,
      id: 'evt-otro',
      name: 'Bautizo de ejemplo',
      team_id: 'team-2',
    });
    mockEventContext.load
      .mockImplementationOnce(async () => undefined)
      .mockImplementationOnce(async () => {
        mockEventContext.event.set(null);
        mockEventContext.role.set(null);
        mockEventContext.error.set('Sin red al cargar los perfiles');
      });

    await component.ionViewWillEnter();
    fixture.detectChanges();

    expect(mockEventContext.load).toHaveBeenCalledTimes(2);
    expect(component.error()).toBe('Sin red al cargar los perfiles');
    expect(component.loading()).toBe(false);
    expect(fixture.nativeElement.textContent).toContain('Sin red al cargar los perfiles');
    expect(mockToastCtrl.create).not.toHaveBeenCalled();
    expect(mockProfilesRepo.list).not.toHaveBeenCalled();
    expect(mockProfilesRepo.list).not.toHaveBeenCalledWith('team-2');
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('C4: si tras recargar el contexto sigue en otro evento sin error, conserva los perfiles y avisa una sola vez', async () => {
    await component.ionViewWillEnter();
    expect(mockProfilesRepo.list).toHaveBeenCalledTimes(1);

    mockEventContext.event.set({
      ...mockEventContext.event()!,
      id: 'evt-otro',
      name: 'Bautizo de ejemplo',
      team_id: 'team-2',
    });

    const complete = vi.fn();
    await component.handleRefresh({ target: { complete } } as unknown as CustomEvent);

    expect(mockToastCtrl.create).toHaveBeenCalledTimes(1);
    expect(mockToastCtrl.create).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'No pudimos cargar los perfiles.', color: 'danger' }),
    );
    expect(mockProfilesRepo.list).toHaveBeenCalledTimes(1);
    expect(mockProfilesRepo.list).not.toHaveBeenCalledWith('team-2');
    expect(component.teamId()).toBe('team-1');
    expect(component.profiles()).toEqual(allSampleProfiles);
    expect(component.error()).toBeNull();
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('C4: acceso perdido al refrescar tras cambiar el contexto de evento va al panel sin aviso ni consulta del otro team_id', async () => {
    await component.ionViewWillEnter();
    expect(mockProfilesRepo.list).toHaveBeenCalledTimes(1);
    expect(mockProfilesRepo.canManage).toHaveBeenCalledWith('evt-123');

    mockEventContext.event.set({
      ...mockEventContext.event()!,
      id: 'evt-otro',
      name: 'Bautizo de ejemplo',
      team_id: 'team-2',
    });
    mockEventContext.load.mockImplementationOnce(async () => {
      mockEventContext.event.set(null);
      mockEventContext.role.set(null);
      mockEventContext.error.set(null);
    });

    const complete = vi.fn();
    await component.handleRefresh({ target: { complete } } as unknown as CustomEvent);

    expect(complete).toHaveBeenCalledTimes(1);
    expect(mockEventContext.load).toHaveBeenLastCalledWith('evt-123');
    expect(router.navigate).toHaveBeenCalledWith(['/eventos', 'evt-123', 'panel'], {
      replaceUrl: true,
    });
    expect(mockToastCtrl.create).not.toHaveBeenCalled();
    expect(mockProfilesRepo.list).toHaveBeenCalledTimes(1);
    expect(mockProfilesRepo.list).not.toHaveBeenCalledWith('team-2');
    expect(mockProfilesRepo.canManage).toHaveBeenCalledTimes(1);
    expect(mockProfilesRepo.canManage).not.toHaveBeenCalledWith('evt-otro');
    expect(component.teamId()).toBe('team-1');
    expect(component.profiles()).toEqual(allSampleProfiles);
  });

  it('C5: al volver a entrar refresca y al cambiar de evento no queda nada del anterior', async () => {
    await component.ionViewWillEnter();
    expect(component.activeProfiles().length).toBe(2);

    mockProfilesRepo.list.mockResolvedValueOnce([
      { ...sampleActiveProfiles[0], name: 'Juan Diego' },
    ]);
    await component.ionViewWillEnter();
    expect(component.activeProfiles().map((p) => p.name)).toEqual(['Juan Diego']);

    const routeEvent = mockEventContext.event()!;
    const eventB: EventRow = {
      ...routeEvent,
      id: 'evt-otro',
      name: 'Bautizo de ejemplo',
      team_id: 'team-2',
    };
    mockEventContext.load.mockImplementationOnce(async () => {
      mockEventContext.event.set(eventB);
    });
    mockProfilesRepo.list.mockResolvedValue([
      {
        id: 'prof-b',
        team_id: 'team-2',
        name: 'Familia Ejemplo',
        sort_order: 0,
        archived_at: null,
        created_at: '2026-11-01T00:00:00Z',
      },
    ]);

    fixture.componentRef.setInput('id', 'evt-otro');
    await component.ionViewWillEnter();

    expect(mockEventContext.load).toHaveBeenLastCalledWith('evt-otro');
    expect(mockProfilesRepo.list).toHaveBeenCalledTimes(3);
    expect(mockProfilesRepo.list).toHaveBeenLastCalledWith('team-2');
    expect(component.teamId()).toBe('team-2');
    expect(component.profiles().map((p) => p.name)).toEqual(['Familia Ejemplo']);
  });
});
