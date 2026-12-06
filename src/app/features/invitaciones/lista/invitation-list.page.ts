import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { Router } from '@angular/router';
import {
  AlertController,
  IonBackButton,
  IonButton,
  IonButtons,
  IonCard,
  IonCardContent,
  IonChip,
  IonContent,
  IonFab,
  IonFabButton,
  IonHeader,
  IonIcon,
  IonLabel,
  IonSearchbar,
  IonSegment,
  IonSegmentButton,
  IonSelect,
  IonSelectOption,
  IonSpinner,
  IonTitle,
  IonToolbar,
  ModalController,
  ScrollCustomEvent,
  SearchbarCustomEvent,
  SegmentCustomEvent,
  SelectCustomEvent,
  ViewWillEnter,
  ViewWillLeave,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  add,
  checkmarkCircle,
  chevronBackOutline,
  chevronForwardOutline,
  logoWhatsapp,
} from 'ionicons/icons';
import {
  AuthService,
  EventContextService,
  FIRST_BATCH_LABEL,
  GuestRow,
  InvitationStatus,
  InvitationWithGuests,
  InvitationsRepository,
  NoticeService,
  RealtimeService,
  RealtimeTable,
  ScreenLoad,
  batchLabel,
  invitationStatus,
  isReminderRecipient,
  normalizeSearchText,
  paginate,
  reminderWindowOpen,
  rsvpCounts,
  UserError,
  userMessage,
} from '../../../core';
import {
  EmptyStateComponent,
  PaginationComponent,
  ScrollHintDirective,
  StatusBadgeComponent,
} from '../../../shared';
import { createDiscardGuard } from '../formulario/discard-guard';
import { InvitationFormComponent } from '../formulario/invitation-form.component';
import { InvitationActionsService } from '../invitation-actions.service';

export const INVITATIONS_PAGE_SIZE = 6;

const FAB_SCROLL_THRESHOLD = 8;
const FAB_ALWAYS_VISIBLE_TOP = 56;

export type InvitationFilter = 'all' | InvitationStatus;

export interface InvitationListItem {
  invitation: InvitationWithGuests;
  status: InvitationStatus;
  summary: string;
}

function formatInvitationSummary(guests: readonly GuestRow[]): string {
  const counts = rsvpCounts(guests);
  const totalPart = `${counts.total} ${counts.total === 1 ? 'persona' : 'personas'}`;

  const breakdownParts: string[] = [];
  if (counts.accepted > 0) {
    breakdownParts.push(
      `${counts.accepted} ${counts.accepted === 1 ? 'confirmó' : 'confirmaron'}`,
    );
  }
  if (counts.pending > 0) {
    breakdownParts.push(`${counts.pending} sin respuesta`);
  }
  if (counts.declined > 0) {
    breakdownParts.push(
      `${counts.declined} ${counts.declined === 1 ? 'no asistirá' : 'no asistirán'}`,
    );
  }

  if (breakdownParts.length === 0) {
    return totalPart;
  }

  return `${totalPart} · ${breakdownParts.join(', ')}`;
}

@Component({
  selector: 'app-invitation-list',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: 'invitation-list.page.html',
  styleUrls: ['invitation-list.page.scss'],
  imports: [
    IonHeader,
    IonToolbar,
    IonButtons,
    IonBackButton,
    IonTitle,
    IonSearchbar,
    IonSegment,
    IonSegmentButton,
    IonSelect,
    IonSelectOption,
    IonLabel,
    IonContent,
    IonCard,
    IonCardContent,
    IonChip,
    IonButton,
    IonIcon,
    IonFab,
    IonFabButton,
    IonSpinner,
    EmptyStateComponent,
    PaginationComponent,
    ScrollHintDirective,
    StatusBadgeComponent,
  ],
})
export class InvitationListPage implements ViewWillEnter, ViewWillLeave {
  private readonly auth = inject(AuthService);
  private readonly eventContext = inject(EventContextService);
  private readonly invitationsRepository = inject(InvitationsRepository);
  private readonly realtime = inject(RealtimeService);
  private readonly invitationActions = inject(InvitationActionsService);
  private readonly notice = inject(NoticeService);
  private readonly modalController = inject(ModalController);
  private readonly alertController = inject(AlertController);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly id = input.required<string>();

  private readonly screenLoad = new ScreenLoad();
  readonly invitations = signal<InvitationWithGuests[]>([]);
  readonly loading = this.screenLoad.loading;
  readonly error = this.screenLoad.error;
  readonly searchQuery = signal<string>('');
  readonly selectedFilter = signal<InvitationFilter>('all');
  readonly selectedBatchFilter = signal<string>('all');

  readonly batches = this.eventContext.batches;
  readonly firstBatchLabel = FIRST_BATCH_LABEL;
  readonly showBatchFilter = computed<boolean>(() => this.batches().length > 0);
  readonly effectiveBatchFilter = computed<string>(() => {
    const current = this.selectedBatchFilter();
    if (current === 'all' || current === 'first') {
      return current;
    }
    return this.batches().some((batch) => batch.id === current) ? current : 'all';
  });
  readonly showBatchBadges = computed<boolean>(
    () => this.batches().length > 0 && this.effectiveBatchFilter() === 'all',
  );

  private stopRealtime: (() => void) | null = null;
  private watchedEventId: string | null = null;
  readonly now = signal<Date>(new Date());
  private nowTimer: ReturnType<typeof setInterval> | null = null;

  readonly defaultBackHref = computed(() => `/eventos/${this.id()}/panel`);

  readonly content = viewChild(IonContent);
  readonly currentPage = signal<number>(1);
  readonly fabHidden = signal<boolean>(false);
  private lastScrollTop = 0;

  private readonly mappedItems = computed<InvitationListItem[]>(() =>
    this.invitations().map((invitation) => ({
      invitation,
      status: invitationStatus(invitation.guests),
      summary: formatInvitationSummary(invitation.guests),
    })),
  );

  readonly batchFilteredItems = computed<InvitationListItem[]>(() => {
    const items = this.mappedItems();
    const batches = this.batches();
    if (batches.length === 0) {
      return items;
    }

    const batchFilter = this.effectiveBatchFilter();
    if (batchFilter === 'all') {
      return items;
    }
    if (batchFilter === 'first') {
      const batchIds = new Set(batches.map((batch) => batch.id));
      return items.filter(
        ({ invitation }) =>
          invitation.batch_id === null || !batchIds.has(invitation.batch_id),
      );
    }
    return items.filter(({ invitation }) => invitation.batch_id === batchFilter);
  });

  readonly searchedItems = computed<InvitationListItem[]>(() => {
    const query = normalizeSearchText(this.searchQuery()).trim();
    const items = this.batchFilteredItems();
    if (!query) {
      return items;
    }

    return items.filter(({ invitation }) => {
      if (normalizeSearchText(invitation.group_name).includes(query)) {
        return true;
      }
      return invitation.guests.some((guest) =>
        normalizeSearchText(guest.full_name).includes(query),
      );
    });
  });

  readonly filterCounts = computed(() => {
    const items = this.searchedItems();
    let pending = 0;
    let partial = 0;
    let accepted = 0;
    let declined = 0;

    for (const item of items) {
      if (item.status === 'pending') {
        pending += 1;
      } else if (item.status === 'partial') {
        partial += 1;
      } else if (item.status === 'accepted') {
        accepted += 1;
      } else if (item.status === 'declined') {
        declined += 1;
      }
    }

    return {
      all: items.length,
      pending,
      partial,
      accepted,
      declined,
    };
  });

  readonly filteredItems = computed<InvitationListItem[]>(() => {
    const filter = this.selectedFilter();
    const items = this.searchedItems();
    if (filter === 'all') {
      return items;
    }
    return items.filter((item) => item.status === filter);
  });

  readonly pagedItems = computed(() =>
    paginate(this.filteredItems(), this.currentPage(), INVITATIONS_PAGE_SIZE),
  );

  readonly totalsLabel = computed<string>(() => {
    const items = this.filteredItems();
    const invitationCount = items.length;
    const guestCount = items.reduce(
      (sum, item) => sum + item.invitation.guests.length,
      0,
    );
    const invWord = invitationCount === 1 ? 'invitación' : 'invitaciones';
    const guestWord = guestCount === 1 ? 'persona' : 'personas';
    return `${invitationCount} ${invWord} · ${guestCount} ${guestWord}`;
  });

  readonly pendingSendCount = computed<number>(() =>
    this.invitations().filter(
      (invitation) =>
        invitation.phone !== null &&
        invitation.phone !== '' &&
        invitation.whatsapp_sent_at === null,
    ).length,
  );

  readonly pendingReminderCount = computed<number>(() =>
    this.invitations().filter(
      (invitation) =>
        isReminderRecipient(invitation) && invitation.reminder_sent_at === null,
    ).length,
  );

  readonly showReminderButton = computed<boolean>(() => {
    const currentEvent = this.eventContext.event();
    return (
      currentEvent !== null &&
      reminderWindowOpen(currentEvent.starts_at, this.now()) &&
      this.pendingReminderCount() > 0
    );
  });

  constructor() {
    addIcons({
      add,
      logoWhatsapp,
      checkmarkCircle,
      'chevron-back-outline': chevronBackOutline,
      'chevron-forward-outline': chevronForwardOutline,
    });

    this.destroyRef.onDestroy(() => {
      this.stopNowTimer();
    });

    effect(() => {
      const current = this.selectedBatchFilter();
      if (current !== 'all' && current !== 'first') {
        const exists = this.batches().some((batch) => batch.id === current);
        if (!exists) {
          this.selectedBatchFilter.set('all');
          this.currentPage.set(1);
        }
      }
    });
  }

  ionViewWillEnter(): void {
    this.fabHidden.set(false);
    this.startNowTimer();
    void this.initializePage();
  }

  ionViewWillLeave(): void {
    this.stopNowTimer();
  }

  async retryLoad(): Promise<void> {
    await Promise.all([
      this.eventContext.load(this.id(), { force: true }),
      this.reloadInvitations(),
    ]);
  }

  onContentScroll(event: ScrollCustomEvent): void {
    const { scrollTop } = event.detail;
    const delta = scrollTop - this.lastScrollTop;
    if (scrollTop <= FAB_ALWAYS_VISIBLE_TOP) {
      this.fabHidden.set(false);
    } else if (Math.abs(delta) > FAB_SCROLL_THRESHOLD) {
      this.fabHidden.set(delta > 0);
    } else {
      // La posición de referencia no avanza: un arrastre lento llega con pasos de pocos px
      // y debe sumar hasta pasar el umbral.
      return;
    }
    this.lastScrollTop = scrollTop;
  }

  onSearchInput(event: SearchbarCustomEvent): void {
    this.searchQuery.set(event.detail.value ?? '');
    this.currentPage.set(1);
  }

  onFilterChange(event: SegmentCustomEvent): void {
    const value = event.detail.value as InvitationFilter | undefined;
    if (value) {
      this.selectedFilter.set(value);
      this.currentPage.set(1);
    }
  }

  onBatchFilterChange(event: SelectCustomEvent): void {
    const value = event.detail.value;
    if (typeof value === 'string' && value.length > 0) {
      this.selectedBatchFilter.set(value);
      this.currentPage.set(1);
    }
  }

  itemBatchLabel(batchId: string | null): string {
    return batchLabel(batchId, this.batches());
  }

  goToPreviousPage(): void {
    const current = this.pagedItems().page;
    if (current > 1) {
      this.currentPage.set(current - 1);
      this.scrollToTop();
    }
  }

  goToNextPage(): void {
    const { page, totalPages } = this.pagedItems();
    if (page < totalPages) {
      this.currentPage.set(page + 1);
      this.scrollToTop();
    }
  }

  private scrollToTop(): void {
    try {
      const ionContent = this.content();
      if (ionContent && typeof ionContent.scrollToTop === 'function') {
        void ionContent.scrollToTop(300);
      }
    } catch {
      // Entorno sin soporte de scrollToTop (como jsdom)
    }
  }

  sendStateLabel(invitation: InvitationWithGuests): string {
    if (invitation.whatsapp_sent_at !== null) {
      return 'Enviada';
    }
    if (invitation.phone === null || invitation.phone === '') {
      return 'Sin teléfono';
    }
    return 'Sin enviar';
  }

  async openSendQueue(): Promise<void> {
    await this.router.navigate(['/eventos', this.id(), 'invitaciones', 'envio']);
  }

  async openReminderQueue(): Promise<void> {
    await this.router.navigate(['/eventos', this.id(), 'invitaciones', 'recordatorios']);
  }

  async openDetail(invitationId: string): Promise<void> {
    await this.router.navigate(['/eventos', this.id(), 'invitaciones', invitationId]);
  }

  async onShareWhatsApp(
    event: Event,
    invitation: InvitationWithGuests,
  ): Promise<void> {
    event.stopPropagation();
    event.preventDefault();

    let currentEvent = this.eventContext.event();
    if (!currentEvent) {
      await this.eventContext.load(this.id(), { force: true });
      currentEvent = this.eventContext.event();
    }
    if (!currentEvent) {
      await this.invitationActions.showError(
        new UserError(
          this.eventContext.error() ?? 'No pudimos cargar la información. Inténtalo de nuevo.',
        ),
      );
      return;
    }

    const result = await this.invitationActions.shareWhatsApp(invitation, currentEvent);
    if (result.opened) {
      await this.reloadInvitations();
    }
  }

  async openCreateModal(): Promise<void> {
    const guard = createDiscardGuard(this.alertController);
    const modal = await this.modalController.create({
      component: InvitationFormComponent,
      componentProps: {
        eventId: this.id(),
        discardGuard: guard,
      },
      canDismiss: guard.canDismiss,
      breakpoints: [0, 0.9, 1],
      initialBreakpoint: 0.9,
      expandToScroll: false,
    });

    await modal.present();
    const { role } = await modal.onDidDismiss();
    if (role === 'saved') {
      await this.reloadInvitations();
    }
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

  private async initializePage(): Promise<void> {
    const eventId = this.id();
    if (!eventId) {
      this.loading.set(false);
      return;
    }

    if (this.watchedEventId !== null && this.watchedEventId !== eventId) {
      this.screenLoad.reset();
      this.invitations.set([]);
      this.selectedBatchFilter.set('all');
    }

    this.ensureRealtime(eventId);

    await Promise.all([
      this.eventContext.load(eventId),
      this.reloadInvitations(),
    ]);

    if (!this.auth.session() && !this.eventContext.role() && !this.eventContext.error()) {
      await this.router.navigate(['/login']);
    }
  }

  private async reloadInvitations(): Promise<void> {
    const eventId = this.id();
    if (!eventId) {
      this.loading.set(false);
      return;
    }

    await this.screenLoad.run({
      fetch: () => this.invitationsRepository.list(eventId),
      apply: (items) => {
        this.invitations.set(items);
      },
      errorMessage: (err) =>
        userMessage(err, 'No pudimos cargar las invitaciones. Inténtalo de nuevo.'),
      onReloadError: (message) => this.notice.show(message, 'danger'),
    });
  }

  private ensureRealtime(eventId: string): void {
    if (this.watchedEventId === eventId && this.stopRealtime) {
      return;
    }
    this.stopRealtime?.();
    this.watchedEventId = eventId;
    this.stopRealtime = this.realtime.watch(
      eventId,
      ['invitations', 'guests'],
      () => {
        void this.reloadInvitations();
      },
      this.destroyRef,
      {
        isRelevantDelete: (table, id) => this.isRelevantDelete(table, id),
      },
    );
  }

  private isRelevantDelete(table: RealtimeTable, id: string): boolean {
    if (!this.screenLoad.hasLoadedOnce || this.screenLoad.busy) {
      return true;
    }
    const items = this.invitations();
    if (table === 'invitations') {
      return items.some((inv) => inv.id === id);
    }
    if (table === 'guests') {
      return items.some((inv) => inv.guests.some((guest) => guest.id === id));
    }
    return true;
  }
}
