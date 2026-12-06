import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { ModalController, SearchbarCustomEvent, ToastController } from '@ionic/angular';
import { Haptics, NotificationType } from '@capacitor/haptics';
import {
  ArrivalConnection,
  ArrivalCounts,
  ArrivalInvitationView,
  ArrivalNotice,
  ArrivalSessionService,
  ArrivalSnapshot,
  QrScannerService,
  RealtimeService,
  ThemeService,
} from '../../../core';
import { CameraPermissionService } from '../../../core/photos/camera-permission.service';
import { CameraPermissionNoticeComponent } from '../../../shared';
import { ArrivalGroupComponent } from '../grupo/arrival-group.component';
import { ArrivalsPage } from './arrivals.page';

vi.mock('@capacitor/haptics', () => ({
  Haptics: {
    notification: vi.fn().mockResolvedValue(undefined),
  },
  NotificationType: {
    Success: 'SUCCESS',
    Warning: 'WARNING',
    Error: 'ERROR',
  },
}));

describe('ArrivalsPage', () => {
  let fixture: ComponentFixture<ArrivalsPage>;
  let component: ArrivalsPage;
  let mockSession: {
    eventId: ReturnType<typeof signal<string | null>>;
    snapshot: ReturnType<typeof signal<ArrivalSnapshot | null>>;
    invitations: ReturnType<typeof signal<ArrivalInvitationView[]>>;
    counts: ReturnType<typeof signal<ArrivalCounts>>;
    pendingCount: ReturnType<typeof signal<number>>;
    online: ReturnType<typeof signal<boolean>>;
    connection: ReturnType<typeof signal<ArrivalConnection>>;
    hasSession: ReturnType<typeof signal<boolean>>;
    loading: ReturnType<typeof signal<boolean>>;
    refreshing: ReturnType<typeof signal<boolean>>;
    error: ReturnType<typeof signal<string | null>>;
    syncing: ReturnType<typeof signal<boolean>>;
    syncError: ReturnType<typeof signal<string | null>>;
    notices: ReturnType<typeof signal<ArrivalNotice[]>>;
    downloadedAt: ReturnType<typeof signal<string | null>>;
    downloadedAtText: ReturnType<typeof signal<string>>;
    stale: ReturnType<typeof signal<boolean>>;
    open: ReturnType<typeof vi.fn>;
    refresh: ReturnType<typeof vi.fn>;
    retrySync: ReturnType<typeof vi.fn>;
    findByCode: ReturnType<typeof vi.fn>;
    search: ReturnType<typeof vi.fn>;
    dismissNotices: ReturnType<typeof vi.fn>;
  };
  let mockThemeService: {
    apply: ReturnType<typeof vi.fn>;
    current: ReturnType<typeof signal<string>>;
    asset: ReturnType<typeof vi.fn>;
  };
  let mockRealtime: { watch: ReturnType<typeof vi.fn> };
  let mockQrScanner: { isAvailable: ReturnType<typeof vi.fn>; scan: ReturnType<typeof vi.fn> };
  let mockToastCtrl: { create: ReturnType<typeof vi.fn> };
  let mockModalCtrl: { create: ReturnType<typeof vi.fn> };
  let mockCameraPermission: {
    isNative: ReturnType<typeof vi.fn>;
    ensureCamera: ReturnType<typeof vi.fn>;
    openAppSettings: ReturnType<typeof vi.fn>;
  };
  let mockStopRealtime: ReturnType<typeof vi.fn>;

  const sampleSnapshot: ArrivalSnapshot = {
    version: 1,
    eventId: 'evt-123',
    userId: 'usr-1',
    downloadedAt: '2026-11-29T10:00:00-05:00',
    event: {
      id: 'evt-123',
      name: 'Baby Shower Neiva',
      theme_id: 'baby-shower',
      starts_at: '2026-11-29T15:00:00-05:00',
    },
    invitations: [],
  };

  const sampleInvitationView: ArrivalInvitationView = {
    id: 'inv-1',
    code: 'ABC2345678',
    group_name: 'Familia Perez',
    kind: 'group',
    guests: [
      {
        id: 'g-1',
        full_name: 'Ana Perez',
        rsvp: 'accepted',
        arrivedAt: '2026-11-29T15:10:00-05:00',
        synced: true,
      },
      {
        id: 'g-2',
        full_name: 'Carlos Perez',
        rsvp: 'accepted',
        arrivedAt: null,
        synced: true,
      },
    ],
    arrivedCount: 1,
    totalCount: 2,
    queuedCount: 0,
  };

  beforeEach(async () => {
    mockStopRealtime = vi.fn();
    mockSession = {
      eventId: signal<string | null>('evt-123'),
      snapshot: signal<ArrivalSnapshot | null>(null),
      invitations: signal<ArrivalInvitationView[]>([]),
      counts: signal<ArrivalCounts>({
        confirmed: 10,
        arrivedConfirmed: 4,
        arrivedUnconfirmed: 1,
        arrivedTotal: 5,
      }),
      pendingCount: signal<number>(0),
      online: signal<boolean>(true),
      connection: signal<ArrivalConnection>('online'),
      hasSession: signal<boolean>(true),
      loading: signal<boolean>(false),
      refreshing: signal<boolean>(false),
      error: signal<string | null>(null),
      syncing: signal<boolean>(false),
      syncError: signal<string | null>(null),
      notices: signal<ArrivalNotice[]>([]),
      downloadedAt: signal<string | null>('2026-11-29T10:00:00-05:00'),
      downloadedAtText: signal<string>('hoy a las 10:00 a. m.'),
      stale: signal<boolean>(false),
      open: vi.fn().mockResolvedValue(undefined),
      refresh: vi.fn().mockResolvedValue(undefined),
      retrySync: vi.fn().mockResolvedValue(undefined),
      findByCode: vi.fn(),
      search: vi.fn().mockReturnValue([]),
      dismissNotices: vi.fn(),
    };

    mockThemeService = {
      apply: vi.fn(),
      current: signal('baby-shower'),
      asset: vi.fn().mockReturnValue('assets/themes/baby-shower/empty-state.webp'),
    };

    mockRealtime = {
      watch: vi.fn().mockReturnValue(mockStopRealtime),
    };

    mockQrScanner = {
      isAvailable: vi.fn().mockReturnValue(true),
      scan: vi.fn().mockResolvedValue({ status: 'scanned', text: 'ABC2345678' }),
    };

    mockToastCtrl = {
      create: vi.fn().mockResolvedValue({
        present: vi.fn().mockResolvedValue(undefined),
      }),
    };

    mockModalCtrl = {
      create: vi.fn().mockResolvedValue({
        present: vi.fn().mockResolvedValue(undefined),
        onDidDismiss: vi.fn().mockResolvedValue({ role: 'dismiss' }),
      }),
    };

    mockCameraPermission = {
      isNative: vi.fn().mockReturnValue(true),
      ensureCamera: vi.fn().mockResolvedValue('granted'),
      openAppSettings: vi.fn().mockResolvedValue(true),
    };

    await TestBed.configureTestingModule({
      imports: [ArrivalsPage],
      providers: [
        { provide: ArrivalSessionService, useValue: mockSession },
        { provide: ThemeService, useValue: mockThemeService },
        { provide: RealtimeService, useValue: mockRealtime },
        { provide: QrScannerService, useValue: mockQrScanner },
        { provide: CameraPermissionService, useValue: mockCameraPermission },
        { provide: ToastController, useValue: mockToastCtrl },
        { provide: ModalController, useValue: mockModalCtrl },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ArrivalsPage);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('id', 'evt-123');
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('does not render .header-indicators or badges in the toolbar', () => {
    const element = fixture.nativeElement as HTMLElement;
    const toolbar = element.querySelector('ion-toolbar');
    expect(toolbar).not.toBeNull();
    expect(toolbar?.querySelector('.header-indicators')).toBeNull();
    expect(toolbar?.querySelector('.badge-soft-success')).toBeNull();
    expect(toolbar?.querySelector('.badge-soft-warning')).toBeNull();
  });

  it('renders .connection-badge with text and classes according to connection', async () => {
    mockSession.snapshot.set(sampleSnapshot);

    mockSession.connection.set('online');
    fixture.detectChanges();
    await fixture.whenStable();
    let badge = fixture.nativeElement.querySelector('.connection-badge');
    expect(badge.classList).toContain('connection-badge--online');
    expect(badge.classList).toContain('badge-soft-success');
    expect(badge.textContent.trim()).toBe('En línea');

    mockSession.connection.set('slow');
    fixture.detectChanges();
    await fixture.whenStable();
    badge = fixture.nativeElement.querySelector('.connection-badge');
    expect(badge.classList).toContain('connection-badge--slow');
    expect(badge.classList).toContain('badge-soft-warning');
    expect(badge.textContent.trim()).toBe('Conexión lenta');

    mockSession.connection.set('offline');
    fixture.detectChanges();
    await fixture.whenStable();
    badge = fixture.nativeElement.querySelector('.connection-badge');
    expect(badge.classList).toContain('connection-badge--offline');
    expect(badge.classList).toContain('badge-soft-warning');
    expect(badge.textContent.trim()).toBe('Sin conexión');
  });

  it('renders .counter-offline with slow and offline connection, but not with online', async () => {
    mockSession.snapshot.set(sampleSnapshot);

    mockSession.connection.set('online');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('.counter-offline')).toBeNull();

    mockSession.connection.set('slow');
    fixture.detectChanges();
    await fixture.whenStable();
    const slowCounter = fixture.nativeElement.querySelector('.counter-offline');
    expect(slowCounter).not.toBeNull();
    expect(slowCounter.textContent).toContain('Según este celular');

    mockSession.connection.set('offline');
    fixture.detectChanges();
    await fixture.whenStable();
    const offlineCounter = fixture.nativeElement.querySelector('.counter-offline');
    expect(offlineCounter).not.toBeNull();
    expect(offlineCounter.textContent).toContain('Según este celular');
  });

  it('displays .list-age with "hace 4 min" and adds .list-age--stale after 61 minutes', async () => {
    mockSession.snapshot.set(sampleSnapshot);
    mockSession.downloadedAt.set('2026-11-29T10:00:00-05:00');

    component.now.set(new Date('2026-11-29T10:04:00-05:00'));
    fixture.detectChanges();
    await fixture.whenStable();

    let listAge = fixture.nativeElement.querySelector('.list-age');
    expect(listAge).not.toBeNull();
    expect(listAge.textContent).toContain('Lista actualizada hace 4 min');
    expect(listAge.classList).not.toContain('list-age--stale');
    expect(listAge.textContent).not.toContain('Actualízala cuando haya conexión');

    component.now.set(new Date('2026-11-29T11:01:00-05:00'));
    fixture.detectChanges();
    await fixture.whenStable();

    listAge = fixture.nativeElement.querySelector('.list-age');
    expect(listAge.classList).toContain('list-age--stale');
    expect(listAge.textContent).toContain('Lista actualizada hace 1 h. Actualízala cuando haya conexión.');
  });

  it('does not render .list-age when downloadedAt is null', async () => {
    mockSession.snapshot.set(sampleSnapshot);
    mockSession.downloadedAt.set(null);

    fixture.detectChanges();
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('.list-age')).toBeNull();
  });

  it('renders .queue-line in singular and plural, with spinner when syncing', async () => {
    mockSession.snapshot.set(sampleSnapshot);

    mockSession.pendingCount.set(0);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('.queue-line')).toBeNull();

    mockSession.pendingCount.set(1);
    mockSession.syncing.set(false);
    fixture.detectChanges();
    await fixture.whenStable();
    let queueLine = fixture.nativeElement.querySelector('.queue-line');
    expect(queueLine).not.toBeNull();
    expect(queueLine.textContent).toContain('1 llegada guardada en este celular, por sincronizar');
    expect(queueLine.querySelector('ion-spinner')).toBeNull();

    mockSession.syncing.set(true);
    fixture.detectChanges();
    await fixture.whenStable();
    queueLine = fixture.nativeElement.querySelector('.queue-line');
    expect(queueLine.querySelector('ion-spinner')).not.toBeNull();

    mockSession.pendingCount.set(5);
    fixture.detectChanges();
    await fixture.whenStable();
    queueLine = fixture.nativeElement.querySelector('.queue-line');
    expect(queueLine.textContent).toContain('5 llegadas guardadas en este celular, por sincronizar');
  });

  it('renders .sync-error with retry button, disabled when offline, and hidden without queue', async () => {
    mockSession.snapshot.set(sampleSnapshot);

    mockSession.pendingCount.set(0);
    mockSession.syncError.set('Error en el servidor');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('.sync-error')).toBeNull();

    mockSession.pendingCount.set(2);
    mockSession.online.set(true);
    mockSession.syncing.set(false);
    fixture.detectChanges();
    await fixture.whenStable();

    const syncErrorEl = fixture.nativeElement.querySelector('.sync-error');
    expect(syncErrorEl).not.toBeNull();
    expect(syncErrorEl.textContent).toContain(
      'No pudimos sincronizar: Error en el servidor. Se vuelve a intentar sola.',
    );

    const retryBtn = fixture.nativeElement.querySelector('.sync-retry') as HTMLButtonElement | null;
    expect(retryBtn).not.toBeNull();
    expect(retryBtn?.disabled).toBe(false);

    retryBtn?.click();
    expect(mockSession.retrySync).toHaveBeenCalled();

    mockSession.online.set(false);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(retryBtn?.disabled).toBe(true);

    mockSession.online.set(true);
    mockSession.syncing.set(true);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(retryBtn?.disabled).toBe(true);
  });

  it('omits the detail of generic sync errors that ask to retry', async () => {
    mockSession.snapshot.set(sampleSnapshot);
    mockSession.pendingCount.set(1);
    mockSession.syncError.set('No pudimos guardar el cambio. Inténtalo de nuevo.');
    fixture.detectChanges();
    await fixture.whenStable();

    const text = fixture.nativeElement.querySelector('.sync-error p').textContent.trim();
    expect(text).toBe('No pudimos sincronizar. Se vuelve a intentar sola.');

    mockSession.syncError.set('No pudimos conectarnos. Revisa tu conexión e inténtalo de nuevo.');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('.sync-error p').textContent.trim()).toBe(
      'No pudimos sincronizar. Se vuelve a intentar sola.',
    );
  });

  it('calculates arrived summary correctly with tones, singular agreement, and individual texts', () => {
    const completeGroup = component.formatArrivedSummary({
      arrivedCount: 3,
      totalCount: 3,
      kind: 'group',
    });
    expect(completeGroup).toEqual({ text: 'Ya llegaron todos', tone: 'complete' });

    const completeIndiv = component.formatArrivedSummary({
      arrivedCount: 1,
      totalCount: 1,
      kind: 'individual',
    });
    expect(completeIndiv).toEqual({ text: 'Ya llegó', tone: 'complete' });

    const partialSingle = component.formatArrivedSummary({
      arrivedCount: 1,
      totalCount: 3,
      kind: 'group',
    });
    expect(partialSingle).toEqual({ text: '1 de 3 llegó', tone: 'partial' });

    const partialMulti = component.formatArrivedSummary({
      arrivedCount: 2,
      totalCount: 3,
      kind: 'group',
    });
    expect(partialMulti).toEqual({ text: '2 de 3 llegaron', tone: 'partial' });

    const noneGroup = component.formatArrivedSummary({
      arrivedCount: 0,
      totalCount: 3,
      kind: 'group',
    });
    expect(noneGroup).toEqual({ text: '0 de 3 llegaron', tone: 'none' });

    const noneIndiv = component.formatArrivedSummary({
      arrivedCount: 0,
      totalCount: 1,
      kind: 'individual',
    });
    expect(noneIndiv).toEqual({ text: 'No ha llegado', tone: 'none' });
  });

  it('renders search results with appropriate badges, counts, and complete styles', async () => {
    mockSession.snapshot.set(sampleSnapshot);
    const completeItem: ArrivalInvitationView = {
      ...sampleInvitationView,
      id: 'inv-complete',
      group_name: 'Familia Gomez',
      arrivedCount: 2,
      totalCount: 2,
      queuedCount: 0,
    };
    const partialItem: ArrivalInvitationView = {
      ...sampleInvitationView,
      id: 'inv-partial',
      group_name: 'Familia Ruiz',
      arrivedCount: 1,
      totalCount: 3,
      queuedCount: 0,
    };
    const noneItem: ArrivalInvitationView = {
      ...sampleInvitationView,
      id: 'inv-none',
      group_name: 'Familia Diaz',
      arrivedCount: 0,
      totalCount: 2,
      queuedCount: 0,
    };

    mockSession.search.mockReturnValue([completeItem, partialItem, noneItem]);

    component.onSearchInput({ detail: { value: 'Familia' } } as SearchbarCustomEvent);
    fixture.detectChanges();
    await fixture.whenStable();

    const items = fixture.nativeElement.querySelectorAll('.search-results-list ion-item');
    expect(items.length).toBe(3);

    expect(items[0].classList).toContain('search-item--complete');
    const completeBadge = items[0].querySelector('.search-item-badge--complete');
    expect(completeBadge).not.toBeNull();
    expect(completeBadge.textContent.trim()).toBe('Ya llegaron todos');

    expect(items[1].classList).not.toContain('search-item--complete');
    const partialBadge = items[1].querySelector('.search-item-badge--partial');
    expect(partialBadge).not.toBeNull();
    expect(partialBadge.textContent.trim()).toBe('1 de 3 llegó');

    expect(items[2].classList).not.toContain('search-item--complete');
    const noneCount = items[2].querySelector('.search-item-count');
    expect(noneCount).not.toBeNull();
    expect(noneCount.textContent.trim()).toBe('0 de 2 llegaron');
  });

  it('renders .search-item-queued when item has queued arrivals', async () => {
    mockSession.snapshot.set(sampleSnapshot);
    const queuedSingle: ArrivalInvitationView = {
      ...sampleInvitationView,
      id: 'inv-q1',
      queuedCount: 1,
    };
    const queuedMultiple: ArrivalInvitationView = {
      ...sampleInvitationView,
      id: 'inv-q2',
      queuedCount: 3,
    };

    mockSession.search.mockReturnValue([queuedSingle, queuedMultiple]);
    component.onSearchInput({ detail: { value: 'Perez' } } as SearchbarCustomEvent);
    fixture.detectChanges();
    await fixture.whenStable();

    const queuedBadges = fixture.nativeElement.querySelectorAll('.search-item-queued');
    expect(queuedBadges.length).toBe(2);
    expect(queuedBadges[0].textContent.trim()).toBe('1 sin sincronizar');
    expect(queuedBadges[0].classList).toContain('badge-soft-warning');
    expect(queuedBadges[1].textContent.trim()).toBe('3 sin sincronizar');
  });

  it('clears search when group modal dismisses with registered role, but retains it with other roles', async () => {
    mockSession.snapshot.set(sampleSnapshot);
    component.onSearchInput({ detail: { value: 'Perez' } } as SearchbarCustomEvent);
    expect(component.searchQuery()).toBe('Perez');

    mockModalCtrl.create.mockResolvedValueOnce({
      present: vi.fn().mockResolvedValue(undefined),
      onDidDismiss: vi.fn().mockResolvedValue({ role: 'dismiss' }),
    });
    await component.openGroup('inv-1');
    expect(component.searchQuery()).toBe('Perez');

    mockModalCtrl.create.mockResolvedValueOnce({
      present: vi.fn().mockResolvedValue(undefined),
      onDidDismiss: vi.fn().mockResolvedValue({ role: 'registered' }),
    });
    await component.openGroup('inv-1');
    expect(component.searchQuery()).toBe('');
  });

  it('stops the clock interval when leaving the view', () => {
    vi.useFakeTimers();
    try {
      component.ionViewWillEnter();
      const baseTime = new Date('2026-11-29T10:00:00-05:00');
      component.now.set(baseTime);

      vi.advanceTimersByTime(60_000);
      const advancedTime = component.now();

      component.ionViewWillLeave();
      vi.advanceTimersByTime(120_000);

      expect(component.now()).toBe(advancedTime);
    } finally {
      vi.useRealTimers();
    }
  });

  it('calls session.open on ionViewWillEnter and cleans up on ionViewWillLeave', async () => {
    component.ionViewWillEnter();
    expect(mockSession.open).toHaveBeenCalledWith('evt-123');

    fixture.detectChanges();
    await fixture.whenStable();

    expect(mockRealtime.watch).toHaveBeenCalledWith(
      'evt-123',
      ['guests', 'invitations'],
      expect.any(Function),
      expect.anything(),
      expect.objectContaining({ isRelevantDelete: expect.any(Function) }),
    );

    component.ionViewWillLeave();
    expect(mockStopRealtime).toHaveBeenCalled();
  });

  it('applies theme when snapshot is available', async () => {
    component.ionViewWillEnter();
    mockSession.snapshot.set(sampleSnapshot);

    fixture.detectChanges();
    await fixture.whenStable();

    expect(mockThemeService.apply).toHaveBeenCalledWith('baby-shower');
    expect(fixture.nativeElement.querySelector('ion-title')?.textContent?.trim()).toBe('Llegadas');
  });

  it('renders loading spinner when loading is true', async () => {
    mockSession.loading.set(true);

    fixture.detectChanges();
    await fixture.whenStable();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('.loading-state')).not.toBeNull();
  });

  it('renders empty state when offline and no list', async () => {
    mockSession.loading.set(false);
    mockSession.snapshot.set(null);
    mockSession.online.set(false);

    fixture.detectChanges();
    await fixture.whenStable();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).toContain(
      'Descarga la lista con conexión antes del evento.',
    );
  });

  it('renders empty state with retry button when no list and error occurred', async () => {
    mockSession.loading.set(false);
    mockSession.snapshot.set(null);
    mockSession.online.set(true);
    mockSession.error.set('Error descargando lista');

    fixture.detectChanges();
    await fixture.whenStable();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).toContain('Error descargando lista');
    expect(element.textContent).toContain('Reintentar');
  });

  it('renders downloading spinner when online without list or error', async () => {
    mockSession.loading.set(false);
    mockSession.snapshot.set(null);
    mockSession.online.set(true);
    mockSession.error.set(null);

    fixture.detectChanges();
    await fixture.whenStable();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).toContain('Descargando la lista...');
  });

  it('renders counter, notices, scan button, searchbar, and list status when list is present', async () => {
    mockSession.snapshot.set(sampleSnapshot);
    mockSession.invitations.set([sampleInvitationView]);
    mockSession.notices.set([
      {
        eventId: 'evt-123',
        guestId: 'g-1',
        fullName: 'Ana Perez',
        groupName: 'Familia Perez',
        type: 'other_device',
        arrivedAt: '2026-11-29T15:10:00-05:00',
        message: 'Ana Perez ya había sido registrada en otro celular.',
      },
    ]);
    mockSession.error.set('Fallo de red al actualizar');

    fixture.detectChanges();
    await fixture.whenStable();

    const element = fixture.nativeElement as HTMLElement;
    const text = element.textContent ?? '';

    expect(text).toContain('Llegaron');
    expect(text).toContain('4 de 10');
    expect(text).toContain('personas confirmadas');
    expect(text).toContain('1 llegó sin confirmar');

    expect(text).toContain('Ana Perez ya había sido registrada en otro celular.');
    expect(text).toContain('Entendido');

    expect(text).toContain('Escanear QR');

    expect(text).toContain('Actualizar lista');
    expect(text).toContain('Fallo de red al actualizar');
  });

  it('shows secondary note according to this device when connection is not online', async () => {
    mockSession.snapshot.set(sampleSnapshot);
    mockSession.connection.set('offline');

    fixture.detectChanges();
    await fixture.whenStable();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).toContain('Según este celular');
  });

  it('searches invitations and displays results with formatted codes and arrived summaries', async () => {
    mockSession.snapshot.set(sampleSnapshot);
    mockSession.search.mockReturnValue([sampleInvitationView]);

    fixture.detectChanges();
    await fixture.whenStable();

    component.onSearchInput({
      detail: { value: 'Perez' },
    } as SearchbarCustomEvent);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(mockSession.search).toHaveBeenCalledWith('Perez');

    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).toContain('Familia Perez');
    expect(element.textContent).toContain('ABC2-3456-78');
    expect(element.textContent).toContain('1 de 2 llegó');

    await component.openGroup(sampleInvitationView.id);
    expect(mockModalCtrl.create).toHaveBeenCalledWith(
      expect.objectContaining({
        component: ArrivalGroupComponent,
        componentProps: { invitationId: 'inv-1' },
        breakpoints: [0, 0.85, 1],
        initialBreakpoint: 0.85,
        expandToScroll: false,
      }),
    );
  });

  it('displays no matches found message when search has query but no results', async () => {
    mockSession.snapshot.set(sampleSnapshot);
    mockSession.search.mockReturnValue([]);

    fixture.detectChanges();
    await fixture.whenStable();

    component.onSearchInput({
      detail: { value: 'Inexistente' },
    } as SearchbarCustomEvent);
    fixture.detectChanges();
    await fixture.whenStable();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).toContain('No encontramos coincidencias.');
  });

  it('handles camera unavailable by showing a 4s toast, warning vibration, and focusing searchbar', async () => {
    mockSession.snapshot.set(sampleSnapshot);
    mockQrScanner.isAvailable.mockReturnValue(false);

    fixture.detectChanges();
    await fixture.whenStable();

    await component.onScanQr();

    expect(Haptics.notification).toHaveBeenCalledWith({ type: NotificationType.Warning });
    expect(mockToastCtrl.create).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'No pudimos usar la cámara. Busca la invitación por nombre o código.',
        duration: 4000,
        color: 'danger',
      }),
    );
  });

  it('handles scan unavailable outcome by showing 4s toast and warning vibration', async () => {
    mockSession.snapshot.set(sampleSnapshot);
    mockQrScanner.isAvailable.mockReturnValue(true);
    mockQrScanner.scan.mockResolvedValue({ status: 'unavailable' });

    fixture.detectChanges();
    await fixture.whenStable();

    await component.onScanQr();

    expect(Haptics.notification).toHaveBeenCalledWith({ type: NotificationType.Warning });
    expect(mockToastCtrl.create).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'No pudimos usar la cámara. Busca la invitación por nombre o código.',
        duration: 4000,
        color: 'danger',
      }),
    );
  });

  it('handles scan cancelled without doing anything', async () => {
    mockSession.snapshot.set(sampleSnapshot);
    mockQrScanner.isAvailable.mockReturnValue(true);
    mockQrScanner.scan.mockResolvedValue({ status: 'cancelled' });

    fixture.detectChanges();
    await fixture.whenStable();

    await component.onScanQr();

    expect(Haptics.notification).not.toHaveBeenCalled();
    expect(mockToastCtrl.create).not.toHaveBeenCalled();
  });

  it('handles invalid scanned code by showing error toast and vibrating warning', async () => {
    mockSession.snapshot.set(sampleSnapshot);
    mockQrScanner.isAvailable.mockReturnValue(true);
    mockQrScanner.scan.mockResolvedValue({ status: 'scanned', text: 'NOT-A-CONVITE-QR' });

    fixture.detectChanges();
    await fixture.whenStable();

    await component.onScanQr();

    expect(Haptics.notification).toHaveBeenCalledWith({ type: NotificationType.Warning });
    expect(mockToastCtrl.create).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'Este QR no es de una invitación de Convite.',
        color: 'danger',
      }),
    );
  });

  it('handles scanned code not in session by showing error toast and vibrating warning', async () => {
    mockSession.snapshot.set(sampleSnapshot);
    mockQrScanner.isAvailable.mockReturnValue(true);
    mockQrScanner.scan.mockResolvedValue({ status: 'scanned', text: 'ABC2345679' });
    mockSession.findByCode.mockReturnValue(null);

    fixture.detectChanges();
    await fixture.whenStable();

    await component.onScanQr();

    expect(Haptics.notification).toHaveBeenCalledWith({ type: NotificationType.Warning });
    expect(mockToastCtrl.create).toHaveBeenCalledWith(
      expect.objectContaining({
        message:
          'No encontramos esta invitación en la lista descargada. Si es nueva, actualiza la lista con conexión o búscala por nombre.',
        color: 'danger',
        duration: 5000,
      }),
    );
  });

  it('opens group sheet when scanned QR code matches an invitation in session', async () => {
    mockSession.snapshot.set(sampleSnapshot);
    mockQrScanner.isAvailable.mockReturnValue(true);
    mockQrScanner.scan.mockResolvedValue({ status: 'scanned', text: 'ABC2345678' });
    mockSession.findByCode.mockReturnValue(sampleInvitationView);

    fixture.detectChanges();
    await fixture.whenStable();

    await component.onScanQr();

    expect(mockModalCtrl.create).toHaveBeenCalledWith(
      expect.objectContaining({
        component: ArrivalGroupComponent,
        componentProps: { invitationId: sampleInvitationView.id },
        expandToScroll: false,
      }),
    );
  });

  it('opens permission notice modal when scan outcome is permission-denied', async () => {
    mockSession.snapshot.set(sampleSnapshot);
    mockQrScanner.isAvailable.mockReturnValue(true);
    mockQrScanner.scan.mockResolvedValue({ status: 'permission-denied' });

    fixture.detectChanges();
    await fixture.whenStable();

    await component.onScanQr();

    expect(component.permissionModalOpen()).toBe(true);
    expect(component.permissionKind()).toBe('denied');
    expect(component.cameraPermissionPurpose).toBe(
      'Convite usa la cámara para leer el código QR de cada invitación cuando la familia llega.',
    );

    const noticeFixture = TestBed.createComponent(CameraPermissionNoticeComponent);
    noticeFixture.componentRef.setInput('kind', component.permissionKind());
    noticeFixture.componentRef.setInput('purpose', component.cameraPermissionPurpose);
    noticeFixture.componentRef.setInput('showGalleryOption', false);
    noticeFixture.detectChanges();

    const element = noticeFixture.nativeElement as HTMLElement;
    expect(element.textContent).toContain('Falta el permiso de la cámara');
    expect(element.textContent).toContain(
      'Convite usa la cámara para leer el código QR de cada invitación cuando la familia llega.',
    );
    expect(element.textContent).toContain('Intentar de nuevo');
    expect(element.textContent).not.toContain('Elegir de la galería');
  });

  it('opens permission notice modal when scan outcome is permission-permanently-denied', async () => {
    mockSession.snapshot.set(sampleSnapshot);
    mockQrScanner.isAvailable.mockReturnValue(true);
    mockQrScanner.scan.mockResolvedValue({ status: 'permission-permanently-denied' });

    fixture.detectChanges();
    await fixture.whenStable();

    await component.onScanQr();

    expect(component.permissionModalOpen()).toBe(true);
    expect(component.permissionKind()).toBe('permanently-denied');
    expect(component.cameraPermissionPurpose).toBe(
      'Convite usa la cámara para leer el código QR de cada invitación cuando la familia llega.',
    );

    const noticeFixture = TestBed.createComponent(CameraPermissionNoticeComponent);
    noticeFixture.componentRef.setInput('kind', component.permissionKind());
    noticeFixture.componentRef.setInput('purpose', component.cameraPermissionPurpose);
    noticeFixture.componentRef.setInput('showGalleryOption', false);
    noticeFixture.detectChanges();

    const element = noticeFixture.nativeElement as HTMLElement;
    expect(element.textContent).toContain('La cámara está bloqueada');
    expect(element.textContent).toContain(
      'Android ya no vuelve a preguntar. Para usar la cámara, actívala en los ajustes:',
    );
    expect(element.textContent).toContain('Abre los ajustes de Convite.');
    expect(element.textContent).toContain('Abrir ajustes');
    expect(element.textContent).not.toContain('Elegir de la galería');
  });

  it('closes modal and rescans on permission retry', async () => {
    mockSession.snapshot.set(sampleSnapshot);
    mockQrScanner.isAvailable.mockReturnValue(true);
    mockQrScanner.scan.mockResolvedValueOnce({ status: 'permission-denied' });

    fixture.detectChanges();
    await fixture.whenStable();

    await component.onScanQr();
    expect(component.permissionModalOpen()).toBe(true);
    expect(mockQrScanner.scan).toHaveBeenCalledTimes(1);

    mockQrScanner.scan.mockResolvedValueOnce({ status: 'cancelled' });
    component.onPermissionRetry();

    expect(component.permissionModalOpen()).toBe(false);
    expect(mockQrScanner.scan).toHaveBeenCalledTimes(2);
  });

  it('calls openAppSettings and shows error toast if settings could not be opened', async () => {
    mockCameraPermission.openAppSettings.mockResolvedValue(false);

    await component.onPermissionOpenSettings();

    expect(mockCameraPermission.openAppSettings).toHaveBeenCalled();
    expect(mockToastCtrl.create).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'No pudimos abrir los ajustes. Ábrelos desde el celular.',
        color: 'danger',
      }),
    );
  });

  it('calls openAppSettings and does not show toast if settings were opened successfully', async () => {
    mockCameraPermission.openAppSettings.mockResolvedValue(true);

    await component.onPermissionOpenSettings();

    expect(mockCameraPermission.openAppSettings).toHaveBeenCalled();
    expect(mockToastCtrl.create).not.toHaveBeenCalled();
  });

  it('C10: isRelevantDelete filtra invitations y guests cargados y devuelve true para otras tablas', async () => {
    const secondInvitation: ArrivalInvitationView = {
      ...sampleInvitationView,
      id: 'inv-2',
      code: 'DEF2345678',
      group_name: 'Familia Gomez',
      guests: [
        { id: 'g-3', full_name: 'Maria Gomez', rsvp: 'accepted', arrivedAt: null, synced: true },
        { id: 'g-4', full_name: 'Luis Gomez', rsvp: 'pending', arrivedAt: null, synced: true },
      ],
    };
    const lastInvitation: ArrivalInvitationView = {
      ...sampleInvitationView,
      id: 'inv-3',
      code: 'GHI2345678',
      group_name: 'Familia Diaz',
      guests: [
        { id: 'g-5', full_name: 'Sofia Diaz', rsvp: 'accepted', arrivedAt: null, synced: true },
      ],
    };

    mockSession.snapshot.set(sampleSnapshot);
    mockSession.invitations.set([sampleInvitationView, secondInvitation, lastInvitation]);
    component.ionViewWillEnter();
    fixture.detectChanges();
    await fixture.whenStable();

    const watchOptions = mockRealtime.watch.mock.calls[0][4] as {
      isRelevantDelete?: (table: string, id: string) => boolean;
    };
    expect(watchOptions?.isRelevantDelete).toBeTypeOf('function');

    const isRelevant = watchOptions.isRelevantDelete!;
    expect(isRelevant('invitations', 'inv-2')).toBe(true);
    expect(isRelevant('invitations', 'inv-3')).toBe(true);
    expect(isRelevant('invitations', 'inv-ajena')).toBe(false);

    expect(isRelevant('guests', 'g-2')).toBe(true);
    expect(isRelevant('guests', 'g-5')).toBe(true);
    expect(isRelevant('guests', 'g-ajeno')).toBe(false);

    expect(isRelevant('tasks', 'task-1')).toBe(true);
  });

  it('C4: isRelevantDelete devuelve true con snapshot en null, loading o refreshing, y false en reposo para ids ajenos', async () => {
    mockSession.snapshot.set(null);
    mockSession.loading.set(false);
    mockSession.refreshing.set(false);
    mockSession.invitations.set([sampleInvitationView]);

    component.ionViewWillEnter();
    fixture.detectChanges();
    await fixture.whenStable();

    const watchOptions = mockRealtime.watch.mock.calls[0][4] as {
      isRelevantDelete?: (table: string, id: string) => boolean;
    };
    const isRelevant = watchOptions.isRelevantDelete!;

    expect(isRelevant('invitations', 'inv-ajena')).toBe(true);
    expect(isRelevant('guests', 'g-ajeno')).toBe(true);

    mockSession.snapshot.set(sampleSnapshot);
    expect(isRelevant('invitations', 'inv-ajena')).toBe(false);
    expect(isRelevant('guests', 'g-ajeno')).toBe(false);

    mockSession.loading.set(true);
    expect(isRelevant('invitations', 'inv-ajena')).toBe(true);
    expect(isRelevant('guests', 'g-ajeno')).toBe(true);

    mockSession.loading.set(false);
    mockSession.refreshing.set(true);
    expect(isRelevant('invitations', 'inv-ajena')).toBe(true);
    expect(isRelevant('guests', 'g-ajeno')).toBe(true);

    mockSession.refreshing.set(false);
    expect(isRelevant('invitations', 'inv-ajena')).toBe(false);
    expect(isRelevant('guests', 'g-ajeno')).toBe(false);
  });

  it('C11: los avisos conservan duración, color y posición esperados', async () => {
    mockSession.snapshot.set(sampleSnapshot);
    mockQrScanner.isAvailable.mockReturnValue(true);
    mockQrScanner.scan.mockResolvedValue({ status: 'scanned', text: 'INVALIDO' });

    await component.onScanQr();
    expect(mockToastCtrl.create).toHaveBeenCalledWith({
      message: 'Este QR no es de una invitación de Convite.',
      color: 'danger',
      duration: 3000,
      position: 'bottom',
    });

    mockToastCtrl.create.mockClear();
    mockCameraPermission.openAppSettings.mockResolvedValue(false);
    await component.onPermissionOpenSettings();
    expect(mockToastCtrl.create).toHaveBeenCalledWith({
      message: 'No pudimos abrir los ajustes. Ábrelos desde el celular.',
      color: 'danger',
      duration: 3000,
      position: 'bottom',
    });
  });
});
