import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import {
  IonBackButton,
  IonButton,
  IonButtons,
  IonCard,
  IonCardContent,
  IonCol,
  IonContent,
  IonGrid,
  IonHeader,
  IonIcon,
  IonList,
  IonRow,
  IonSkeletonText,
  IonSpinner,
  IonTitle,
  IonToolbar,
  ViewWillEnter,
  ViewWillLeave,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  alarmOutline,
  checkboxOutline,
  checkmarkCircle,
  closeCircle,
  createOutline,
  giftOutline,
  gridOutline,
  imagesOutline,
  logoWhatsapp,
  mailOutline,
  qrCodeOutline,
  time,
  walletOutline,
} from 'ionicons/icons';
import {
  ArrivalCounts,
  ArrivalSessionService,
  BudgetRepository,
  EventContextService,
  EventRow,
  EventsRepository,
  InvitationBatchRow,
  NoticeService,
  RealtimeService,
  RsvpCounts,
  RsvpLogEntry,
  RsvpLogRepository,
  ScreenLoad,
  TABLES_ENABLED,
  TaskRow,
  TasksRepository,
  ThemeService,
  budgetCardText,
  daysUntil,
  formatTime,
  nextDeadline,
  reminderWindowOpen,
  tasksCardText,
  toBogotaDateInput,
} from '../../../core';
import { PhotoCacheService } from '../../../core/photos/photo-cache.service';
import { EventPhoto } from '../../../core/photos/photo.models';
import { PhotosRepository } from '../../../core/photos/photos.repository';
import { EmptyStateComponent, RsvpLogItemComponent } from '../../../shared';

const RECENT_RSVP_LIMIT = 3;

const DAY_MONTH_FORMATTER = new Intl.DateTimeFormat('es-CO', {
  day: 'numeric',
  month: 'long',
  timeZone: 'America/Bogota',
});

function formatDayMonthBogota(iso: string): string {
  const trimmed = iso.trim();
  const date = /^\d{4}-\d{2}-\d{2}$/.test(trimmed)
    ? new Date(`${trimmed}T00:00:00-05:00`)
    : new Date(trimmed);
  return DAY_MONTH_FORMATTER.format(date).replace(/\s+/g, ' ');
}

@Component({
  selector: 'app-event-dashboard',
  templateUrl: 'event-dashboard.page.html',
  styleUrls: ['event-dashboard.page.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    IonHeader,
    IonToolbar,
    IonButtons,
    IonBackButton,
    IonTitle,
    IonButton,
    IonIcon,
    IonContent,
    IonSpinner,
    IonCard,
    IonCardContent,
    IonGrid,
    IonRow,
    IonCol,
    IonSkeletonText,
    IonList,
    EmptyStateComponent,
    RsvpLogItemComponent,
  ],
})
export class EventDashboardPage implements ViewWillEnter, ViewWillLeave {
  private readonly eventContext = inject(EventContextService);
  private readonly eventsRepo = inject(EventsRepository);
  private readonly budgetRepo = inject(BudgetRepository);
  private readonly tasksRepo = inject(TasksRepository);
  private readonly arrivalSession = inject(ArrivalSessionService);
  private readonly rsvpLogRepo = inject(RsvpLogRepository);
  private readonly photosRepo = inject(PhotosRepository);
  private readonly photoCache = inject(PhotoCacheService);
  private readonly realtime = inject(RealtimeService);
  private readonly themeService = inject(ThemeService);
  private readonly router = inject(Router);
  private readonly notice = inject(NoticeService);
  private readonly screenLoad = new ScreenLoad();
  private readonly destroyRef = inject(DestroyRef);

  readonly id = input.required<string>();

  protected readonly tablesEnabled = TABLES_ENABLED;

  private readonly lastGoodEvent = signal<EventRow | null>(null);
  private readonly lastGoodIsOwner = signal<boolean | null>(null);
  private readonly lastGoodBatches = signal<InvitationBatchRow[] | null>(null);

  // Los datos del contexto solo valen si son del evento de esta pantalla.
  private readonly contextMatches = computed<boolean>(
    () => this.eventContext.event()?.id === this.id(),
  );
  private readonly lastGoodMatches = computed<boolean>(
    () => this.lastGoodEvent()?.id === this.id(),
  );

  readonly event = computed<EventRow | null>(() => {
    if (this.contextMatches()) {
      return this.eventContext.event();
    }
    return this.lastGoodMatches() ? this.lastGoodEvent() : null;
  });

  readonly isOwner = computed<boolean>(() => {
    if (this.contextMatches()) {
      return this.eventContext.isOwner();
    }
    return this.lastGoodMatches() ? (this.lastGoodIsOwner() ?? false) : false;
  });

  private readonly batches = computed<InvitationBatchRow[]>(() => {
    if (this.contextMatches()) {
      return this.eventContext.batches();
    }
    return this.lastGoodMatches() ? (this.lastGoodBatches() ?? []) : [];
  });

  readonly error = computed<string | null>(() =>
    this.event() !== null ? null : this.eventContext.error(),
  );
  readonly counts = signal<RsvpCounts>({
    accepted: 0,
    pending: 0,
    declined: 0,
    total: 0,
  });
  readonly arrivals = signal<ArrivalCounts>({
    confirmed: 0,
    arrivedConfirmed: 0,
    arrivedUnconfirmed: 0,
    arrivedTotal: 0,
  });
  readonly budgetSummaryText = signal<string | null>(null);
  readonly tasks = signal<TaskRow[] | null>(null);
  readonly tasksSummaryText = computed<string | null>(() => {
    const list = this.tasks();
    if (list === null) {
      return null;
    }
    return tasksCardText(list, toBogotaDateInput(this.now()));
  });
  readonly photoCount = signal<number | null>(null);
  readonly recentPhotos = signal<EventPhoto[]>([]);
  readonly thumbnailUrls = signal<Record<string, string>>({});
  readonly hasPhotos = computed<boolean>(() => (this.photoCount() ?? 0) > 0);
  // La galería con fotos ocupa toda la fila: si antes queda un número impar de accesos, el último se ensancha.
  readonly qrCardWide = computed<boolean>(() => this.hasPhotos() && !this.tablesEnabled);
  readonly photoSummaryText = computed<string | null>(() => {
    const count = this.photoCount();
    if (count === null) {
      return null;
    }
    if (count === 0) {
      return 'Sin fotos todavía';
    }
    if (count === 1) {
      return '1 foto';
    }
    return `${count} fotos`;
  });
  readonly galleryAriaLabel = computed<string>(() => {
    const count = this.photoCount();
    if (count === null || count === 0) {
      return 'Galería, sin fotos';
    }
    if (count === 1) {
      return 'Galería, 1 foto';
    }
    return `Galería, ${count} fotos`;
  });
  readonly recentRsvpEntries = signal<RsvpLogEntry[]>([]);
  readonly recentRsvpTotal = signal<number>(0);
  readonly recentRsvpLoading = signal<boolean>(true);
  readonly recentRsvpError = signal<boolean>(false);
  readonly now = signal<Date>(new Date());
  private nowTimer: ReturnType<typeof setInterval> | null = null;
  private recentRsvpTicket = 0;

  readonly loading = computed<boolean>(
    () => (this.screenLoad.loading() || this.eventContext.loading()) && this.event() === null,
  );

  readonly countdownCoverUrl = computed(() =>
    this.themeService.asset(this.event()?.theme_id, 'countdown.webp'),
  );

  readonly countdownTitle = computed<string>(() => {
    const currentEvent = this.event();
    if (!currentEvent) {
      return '';
    }
    const remaining = daysUntil(currentEvent.starts_at, this.now());
    if (remaining > 1) {
      return `Faltan ${remaining} días`;
    }
    if (remaining === 1) {
      return 'Falta 1 día';
    }
    if (remaining === 0) {
      return 'Es hoy';
    }
    return 'El evento ya pasó';
  });

  readonly showReminderCard = computed<boolean>(() => {
    const currentEvent = this.event();
    return currentEvent ? reminderWindowOpen(currentEvent.starts_at, this.now()) : false;
  });

  readonly reminderCardText = computed<string>(() => {
    const currentEvent = this.event();
    if (!currentEvent) {
      return '';
    }
    return daysUntil(currentEvent.starts_at, this.now()) === 0
      ? 'Hoy es el evento. Recuérdales a las familias que confirmaron.'
      : 'Mañana es el evento. Recuérdales a las familias que confirmaron.';
  });

  readonly eventDateText = computed<string>(() => {
    const currentEvent = this.event();
    return currentEvent ? formatDayMonthBogota(currentEvent.starts_at) : '';
  });

  readonly eventTimeText = computed<string>(() => {
    const currentEvent = this.event();
    return currentEvent ? formatTime(currentEvent.starts_at) : '';
  });

  readonly deadlineDateText = computed<string>(() => {
    const currentEvent = this.event();
    if (!currentEvent) {
      return '';
    }
    const deadline = nextDeadline(
      currentEvent.rsvp_deadline,
      this.batches(),
      this.now(),
    );
    return formatDayMonthBogota(deadline);
  });

  private stopRealtime: (() => void) | null = null;

  constructor() {
    addIcons({
      createOutline,
      alarmOutline,
      checkmarkCircle,
      time,
      closeCircle,
      mailOutline,
      giftOutline,
      gridOutline,
      walletOutline,
      checkboxOutline,
      qrCodeOutline,
      imagesOutline,
      logoWhatsapp,
    });

    this.destroyRef.onDestroy(() => {
      this.stopNowTimer();
    });
  }

  ionViewWillEnter(): void {
    const eventId = this.id();
    if (this.event()?.id !== eventId) {
      this.eventContext.clear();
      this.lastGoodEvent.set(null);
      this.lastGoodIsOwner.set(null);
      this.lastGoodBatches.set(null);
      this.screenLoad.reset();
      this.budgetSummaryText.set(null);
      this.tasks.set(null);
      this.counts.set({ accepted: 0, pending: 0, declined: 0, total: 0 });
      this.arrivals.set({
        confirmed: 0,
        arrivedConfirmed: 0,
        arrivedUnconfirmed: 0,
        arrivedTotal: 0,
      });
      this.recentRsvpEntries.set([]);
      this.recentRsvpTotal.set(0);
      this.recentRsvpLoading.set(true);
      this.recentRsvpError.set(false);
      this.photoCount.set(null);
      this.recentPhotos.set([]);
      this.thumbnailUrls.set({});
    }
    this.startNowTimer();
    void this.loadDashboard(eventId, { forceEvent: true });
    void this.arrivalSession.prefetch(eventId);

    this.stopRealtime?.();
    this.stopRealtime = this.realtime.watch(
      eventId,
      ['events', 'guests', 'tasks', 'rsvp_log', 'event_photos'],
      () => {
        void this.loadDashboard(this.id(), { forceEvent: true });
      },
      this.destroyRef,
    );
  }

  ionViewWillLeave(): void {
    this.stopRealtime?.();
    this.stopRealtime = null;
    this.stopNowTimer();
  }

  async goBackToEvents(): Promise<void> {
    await this.router.navigate(['/eventos']);
  }

  async retryLoad(): Promise<void> {
    await this.loadDashboard(this.id(), { forceEvent: true });
  }

  async retryRecentRsvp(): Promise<void> {
    this.recentRsvpLoading.set(true);
    this.recentRsvpError.set(false);
    await this.loadRecentRsvp(this.id());
  }

  private startNowTimer(): void {
    this.stopNowTimer();
    this.now.set(new Date());
    this.nowTimer = setInterval(() => {
      this.now.set(new Date());
    }, 60_000);
  }

  private stopNowTimer(): void {
    if (this.nowTimer !== null) {
      clearInterval(this.nowTimer);
      this.nowTimer = null;
    }
  }

  private async loadRecentRsvp(eventId: string): Promise<void> {
    this.recentRsvpTicket += 1;
    const ticket = this.recentRsvpTicket;
    try {
      const page = await this.rsvpLogRepo.list(eventId, { limit: RECENT_RSVP_LIMIT, offset: 0 });
      if (ticket !== this.recentRsvpTicket) {
        return;
      }
      this.recentRsvpEntries.set(page.items);
      this.recentRsvpTotal.set(page.total);
      this.recentRsvpError.set(false);
    } catch {
      if (ticket !== this.recentRsvpTicket) {
        return;
      }
      this.recentRsvpError.set(true);
    }
    this.recentRsvpLoading.set(false);
  }

  private async loadDashboard(
    eventId: string,
    options: { forceEvent?: boolean } = {},
  ): Promise<void> {
    void this.loadRecentRsvp(eventId);
    await this.screenLoad.run({
      fetch: async () => {
        const [contextResult, attendanceResult] = await Promise.allSettled([
          this.eventContext.load(eventId, { force: options.forceEvent ?? true }),
          this.eventsRepo.attendanceFor(eventId),
        ]);
        const contextError =
          contextResult.status === 'rejected'
            ? contextResult.reason instanceof Error
              ? contextResult.reason.message
              : 'No pudimos cargar el evento.'
            : this.eventContext.error();
        const loadedEvent = this.eventContext.event();
        const loadedIsOwner = this.eventContext.isOwner();
        const loadedBatches = this.eventContext.batches();
        const owner = loadedEvent?.id === eventId ? loadedIsOwner : this.isOwner();
        const [tasks, budget, photos] = await Promise.all([
          this.tasksRepo.list(eventId).catch(() => null),
          owner
            ? Promise.all([
                this.budgetRepo.getBudget(eventId),
                this.budgetRepo.committedTotal(eventId),
              ])
                .then(([budgetValue, total]) => budgetCardText(budgetValue, total))
                .catch(() => null)
            : Promise.resolve<string | null | undefined>(undefined),
          this.photosRepo.list(eventId).catch(() => null),
        ]);
        return {
          contextError,
          loadedEvent,
          loadedIsOwner,
          loadedBatches,
          attendanceResult,
          tasks,
          budget,
          photos,
        };
      },
      apply: ({
        contextError,
        loadedEvent,
        loadedIsOwner,
        loadedBatches,
        attendanceResult,
        tasks,
        budget,
        photos,
      }) => {
        const hadGoodEvent = this.lastGoodEvent()?.id === eventId;
        if (contextError) {
          // Una recarga fallida del mismo evento lo deja en el contexto (también el que trajo
          // otra visita): la pantalla lo sigue mostrando y hay que avisar de la falla.
          if (this.event() !== null) {
            void this.notice.show(contextError, 'danger');
          }
        } else if (loadedEvent && loadedEvent.id === eventId) {
          this.lastGoodEvent.set(loadedEvent);
          this.lastGoodIsOwner.set(loadedIsOwner);
          this.lastGoodBatches.set(loadedBatches);
        } else if (loadedEvent === null) {
          // El servicio respondió sin error pero sin evento: ya no existe o se perdió el acceso.
          this.lastGoodEvent.set(null);
          this.lastGoodIsOwner.set(null);
          this.lastGoodBatches.set(null);
        }

        if (attendanceResult.status === 'fulfilled') {
          this.counts.set(attendanceResult.value.rsvp);
          this.arrivals.set(attendanceResult.value.arrivals);
        } else if (!contextError && this.event() !== null) {
          const reason: unknown = attendanceResult.reason;
          const message =
            reason instanceof Error ? reason.message : 'No pudimos cargar el resumen del evento.';
          void this.notice.show(message, 'danger');
        }
        // Con una carga buena del mismo evento, una consulta secundaria que falla no borra lo que ya se mostraba.
        if (tasks !== null || !hadGoodEvent) {
          this.tasks.set(tasks);
        }
        if (budget !== undefined && (budget !== null || !hadGoodEvent)) {
          this.budgetSummaryText.set(budget);
        }
        if (photos) {
          this.photoCount.set(photos.length);
          const recent = photos.slice(0, 3);
          this.recentPhotos.set(recent);
          this.loadThumbnails(recent);
        } else if (!hadGoodEvent) {
          this.photoCount.set(null);
          this.recentPhotos.set([]);
          this.thumbnailUrls.set({});
        }
      },
      errorMessage: (err) =>
        err instanceof Error ? err.message : 'No pudimos cargar el resumen del evento.',
      onReloadError: (message) => this.notice.show(message, 'danger'),
    });
  }

  private loadThumbnails(photos: EventPhoto[]): void {
    for (const photo of photos) {
      const cached = this.photoCache.peek(photo.thumbPath);
      if (cached) {
        this.thumbnailUrls.update((current) => ({
          ...current,
          [photo.thumbPath]: cached,
        }));
      }
      void this.photoCache
        .getUrl(photo.thumbPath)
        .then((url) => {
          this.thumbnailUrls.update((current) => ({
            ...current,
            [photo.thumbPath]: url,
          }));
        })
        .catch(() => {
          // Si falla la descarga de la miniatura, se mantiene el skeleton.
        });
    }
  }
}
