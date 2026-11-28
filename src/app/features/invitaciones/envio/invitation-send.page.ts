import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import {
  IonBackButton,
  IonButton,
  IonButtons,
  IonCard,
  IonCardContent,
  IonContent,
  IonFooter,
  IonHeader,
  IonIcon,
  IonProgressBar,
  IonSelect,
  IonSelectOption,
  IonSpinner,
  IonTitle,
  IonToolbar,
  ViewWillEnter,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { alertCircleOutline, checkmarkCircle, logoWhatsapp } from 'ionicons/icons';
import {
  EventContextService,
  EventRow,
  InvitationWithGuests,
  InvitationsRepository,
  RealtimeService,
  formatPhone,
  isConfirmedInvitation,
  isReminderRecipient,
  latestBatchId,
} from '../../../core';
import { EmptyStateComponent } from '../../../shared';
import { InvitationActionsService } from '../invitation-actions.service';

export type InvitationSendMode = 'invitation' | 'reminder';

type SentTimestampField = 'whatsapp_sent_at' | 'reminder_sent_at';

interface SendModeStrategy {
  title: string;
  backHref: string;
  backAriaLabel: string;
  showBatches: boolean;
  sentField: SentTimestampField;
  selectPool: (all: InvitationWithGuests[]) => InvitationWithGuests[];
  isRecipient: (invitation: InvitationWithGuests) => boolean;
  progressLabel: (sent: number, total: number) => string;
  tipText: string;
  markFailedText: string;
  retryButtonLabel: string;
  emptyStateMessage: (
    pool: InvitationWithGuests[],
    recipients: InvitationWithGuests[],
  ) => string;
  noPhoneNote: (count: number) => string;
  previewMessage: (invitation: InvitationWithGuests, event: EventRow) => string;
  share: (
    invitation: InvitationWithGuests,
    event: EventRow,
    options: { notifyMarkFailure?: boolean; toastAnchor?: string },
  ) => Promise<{ opened: boolean; marked: boolean }>;
  mark: (invitationId: string) => Promise<boolean>;
  clear: (invitationId: string) => Promise<void>;
}

@Component({
  selector: 'app-invitation-send',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './invitation-send.page.html',
  styleUrls: ['./invitation-send.page.scss'],
  imports: [
    IonHeader,
    IonToolbar,
    IonButtons,
    IonBackButton,
    IonTitle,
    IonContent,
    IonSpinner,
    IonSelect,
    IonSelectOption,
    IonProgressBar,
    IonIcon,
    IonButton,
    IonCard,
    IonCardContent,
    IonFooter,
    EmptyStateComponent,
  ],
})
export class InvitationSendPage implements ViewWillEnter {
  private readonly eventContext = inject(EventContextService);
  private readonly invitationsRepository = inject(InvitationsRepository);
  private readonly realtime = inject(RealtimeService);
  private readonly invitationActions = inject(InvitationActionsService);
  private readonly destroyRef = inject(DestroyRef);

  readonly id = input.required<string>();
  readonly mode = input<InvitationSendMode>('invitation');

  readonly invitations = signal<InvitationWithGuests[]>([]);
  readonly loading = signal<boolean>(true);
  readonly error = signal<string | null>(null);
  readonly skippedIds = signal<ReadonlySet<string>>(new Set<string>());
  readonly lastOpened = signal<{ id: string; groupName: string } | null>(null);
  readonly markFailed = signal<{ id: string; groupName: string } | null>(null);
  readonly sending = signal<boolean>(false);
  readonly retryingMark = signal<boolean>(false);
  readonly undoing = signal<boolean>(false);
  readonly showPreview = signal<boolean>(false);

  readonly batches = this.eventContext.batches;
  readonly hasBatches = computed<boolean>(() => this.batches().length > 0);
  readonly selectedBatch = signal<string>(
    latestBatchId(this.eventContext.batches()) ?? 'all',
  );

  readonly formatPhone = formatPhone;

  private stopRealtime: (() => void) | null = null;
  private watchedEventId: string | null = null;
  private hasLoadedOnce = false;
  private batchFilterInitialized = false;

  readonly filteredInvitations = computed<InvitationWithGuests[]>(() => {
    const all = this.invitations();
    const currentBatches = this.batches();
    if (currentBatches.length === 0) {
      return all;
    }

    const selected = this.selectedBatch();
    if (selected === 'all') {
      return all;
    }

    const batchIds = new Set(currentBatches.map((batch) => batch.id));
    if (selected === 'first') {
      return all.filter((inv) => inv.batch_id === null || !batchIds.has(inv.batch_id));
    }

    if (!batchIds.has(selected)) {
      return all;
    }

    return all.filter((inv) => inv.batch_id === selected);
  });

  readonly strategy = computed<SendModeStrategy>(() => {
    const eventId = this.id();
    if (this.mode() === 'reminder') {
      return {
        title: 'Enviar recordatorios',
        backHref: `/eventos/${eventId}/panel`,
        backAriaLabel: 'Volver al panel',
        showBatches: false,
        sentField: 'reminder_sent_at',
        selectPool: (all) => all.filter((inv) => isConfirmedInvitation(inv)),
        isRecipient: (inv) => isReminderRecipient(inv),
        progressLabel: (sent, total) => `${sent} de ${total} enviados`,
        tipText:
          'Toca Abrir WhatsApp, envía el recordatorio y vuelve a la app para seguir con la siguiente.',
        markFailedText:
          'Se abrió el chat, pero no pudimos marcar el recordatorio como enviado.',
        retryButtonLabel: 'Marcar como enviado',
        emptyStateMessage: (pool, recipients) => {
          if (pool.length === 0) {
            return 'Todavía nadie ha confirmado su asistencia.';
          }
          if (recipients.length === 0) {
            return 'Ninguna familia que confirmó tiene teléfono.';
          }
          return 'Ya se enviaron todos los recordatorios.';
        },
        noPhoneNote: (count) =>
          count === 1
            ? '1 familia que confirmó no tiene teléfono. Avísale por otro medio.'
            : `${count} familias que confirmaron no tienen teléfono. Avísales por otro medio.`,
        previewMessage: (inv, event) =>
          this.invitationActions.reminderMessage(inv, event),
        share: (inv, event, options) =>
          this.invitationActions.shareReminder(inv, event, options),
        mark: (invitationId) =>
          this.invitationActions.markReminderSent(invitationId),
        clear: (invitationId) =>
          this.invitationsRepository.clearReminderSent(invitationId),
      };
    }

    return {
      title: 'Enviar invitaciones',
      backHref: `/eventos/${eventId}/invitaciones`,
      backAriaLabel: 'Volver a las invitaciones',
      showBatches: this.hasBatches(),
      sentField: 'whatsapp_sent_at',
      selectPool: () => this.filteredInvitations(),
      isRecipient: (inv) => inv.phone !== null && inv.phone !== '',
      progressLabel: (sent, total) => `${sent} de ${total} enviadas`,
      tipText:
        'Toca Abrir WhatsApp, envía el mensaje y vuelve a la app para seguir con la siguiente.',
      markFailedText: 'Se abrió el chat, pero no pudimos marcarla como enviada.',
      retryButtonLabel: 'Marcar como enviada',
      emptyStateMessage: (_pool, recipients) =>
        recipients.length > 0
          ? 'Ya se enviaron todas las invitaciones que tienen teléfono.'
          : 'Ninguna invitación tiene teléfono todavía.',
      noPhoneNote: (count) =>
        count === 1
          ? '1 invitación no tiene teléfono. Compártela desde su detalle.'
          : `${count} invitaciones no tienen teléfono. Compártelas desde su detalle.`,
      previewMessage: (inv, event) =>
        this.invitationActions.whatsAppMessage(inv, event),
      share: (inv, event, options) =>
        this.invitationActions.shareWhatsApp(inv, event, options),
      mark: (invitationId) => this.invitationActions.markSent(invitationId),
      clear: (invitationId) =>
        this.invitationsRepository.clearWhatsAppSent(invitationId),
    };
  });

  readonly pool = computed<InvitationWithGuests[]>(() =>
    this.strategy().selectPool(this.invitations()),
  );

  readonly withPhone = computed<InvitationWithGuests[]>(() => {
    const active = this.strategy();
    return this.pool().filter((inv) => active.isRecipient(inv));
  });

  readonly withoutPhoneCount = computed<number>(
    () => this.pool().length - this.withPhone().length,
  );

  readonly sentCount = computed<number>(() => {
    const field = this.strategy().sentField;
    return this.withPhone().filter((inv) => inv[field] !== null).length;
  });

  readonly queue = computed<InvitationWithGuests[]>(() => {
    const field = this.strategy().sentField;
    const unsent = this.withPhone().filter((inv) => inv[field] === null);
    const skipped = this.skippedIds();
    const unskipped = unsent.filter((inv) => !skipped.has(inv.id));
    const movedToEnd = unsent.filter((inv) => skipped.has(inv.id));
    return [...unskipped, ...movedToEnd];
  });

  readonly current = computed<InvitationWithGuests | null>(
    () => this.queue()[0] ?? null,
  );

  readonly progress = computed<number>(() => {
    const total = this.withPhone().length;
    return total > 0 ? this.sentCount() / total : 0;
  });

  readonly progressLabel = computed<string>(() =>
    this.strategy().progressLabel(this.sentCount(), this.withPhone().length),
  );

  readonly emptyStateMessage = computed<string>(() =>
    this.strategy().emptyStateMessage(this.pool(), this.withPhone()),
  );

  readonly previewText = computed<string>(() => {
    const currentInv = this.current();
    const currentEvent = this.eventContext.event();
    if (currentInv && currentEvent) {
      return this.strategy().previewMessage(currentInv, currentEvent);
    }
    return '';
  });

  readonly noPhoneLabel = computed<string>(() =>
    this.strategy().noPhoneNote(this.withoutPhoneCount()),
  );

  constructor() {
    addIcons({ logoWhatsapp, checkmarkCircle, alertCircleOutline });

    effect(() => {
      const currentBatches = this.batches();
      const selected = this.selectedBatch();
      if (currentBatches.length === 0) {
        if (selected !== 'all') {
          this.selectedBatch.set('all');
        }
        return;
      }
      if (
        selected !== 'all' &&
        selected !== 'first' &&
        !currentBatches.some((batch) => batch.id === selected)
      ) {
        this.selectedBatch.set('all');
      }
    });
  }

  ionViewWillEnter(): void {
    void this.initializePage();
  }

  onBatchChange(event: CustomEvent<{ value?: string }>): void {
    const value = event.detail?.value;
    if (typeof value !== 'string' || value === '') {
      return;
    }
    this.selectedBatch.set(value);
    this.batchFilterInitialized = true;
    this.showPreview.set(false);
  }

  async retryLoad(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    await Promise.all([
      this.eventContext.load(this.id(), { force: true }),
      this.loadInvitations(),
    ]);
    if (this.eventContext.error() && !this.error()) {
      this.error.set(this.eventContext.error());
    } else {
      this.applyInitialBatchSelection();
    }
  }

  async sendCurrent(): Promise<void> {
    if (this.sending()) {
      return;
    }
    const invitation = this.current();
    if (!invitation) {
      return;
    }

    const active = this.strategy();
    this.sending.set(true);
    try {
      let event = this.eventContext.event();
      if (!event) {
        await this.eventContext.load(this.id(), { force: true });
        event = this.eventContext.event();
      }
      if (!event) {
        await this.invitationActions.showError(
          new Error(
            this.eventContext.error() ?? 'No pudimos cargar la información. Inténtalo de nuevo.',
          ),
          'invitation-send-footer',
        );
        return;
      }

      const result = await active.share(invitation, event, {
        notifyMarkFailure: false,
        toastAnchor: 'invitation-send-footer',
      });
      if (result.opened && result.marked) {
        this.markLocalSentField(invitation.id, active.sentField, new Date().toISOString());
        this.clearSkippedId(invitation.id);
        this.lastOpened.set({ id: invitation.id, groupName: invitation.group_name });
        this.markFailed.set(null);
      } else if (result.opened && !result.marked) {
        this.lastOpened.set(null);
        this.markFailed.set({ id: invitation.id, groupName: invitation.group_name });
      }
    } finally {
      this.showPreview.set(false);
      this.sending.set(false);
    }
  }

  async retryMark(): Promise<void> {
    const failed = this.markFailed();
    if (!failed || this.retryingMark()) {
      return;
    }

    const active = this.strategy();
    this.retryingMark.set(true);
    try {
      const ok = await active.mark(failed.id);
      if (ok) {
        this.markLocalSentField(failed.id, active.sentField, new Date().toISOString());
        this.clearSkippedId(failed.id);
        this.lastOpened.set({ id: failed.id, groupName: failed.groupName });
        this.markFailed.set(null);
      }
    } finally {
      this.retryingMark.set(false);
    }
  }

  async undoLast(): Promise<void> {
    const last = this.lastOpened();
    if (!last || this.undoing()) {
      return;
    }

    const active = this.strategy();
    this.undoing.set(true);
    try {
      await active.clear(last.id);
      this.markLocalSentField(last.id, active.sentField, null);
      this.lastOpened.set(null);
    } catch (err) {
      await this.invitationActions.showError(err, 'invitation-send-footer');
    } finally {
      this.undoing.set(false);
    }
  }

  skipCurrent(): void {
    const current = this.current();
    if (!current) {
      return;
    }
    const nextSkipped = new Set(this.skippedIds());
    nextSkipped.add(current.id);
    this.skippedIds.set(nextSkipped);
    this.markFailed.set(null);
    this.showPreview.set(false);
  }

  togglePreview(): void {
    this.showPreview.update((value) => !value);
  }

  private markLocalSentField(
    invitationId: string,
    field: SentTimestampField,
    value: string | null,
  ): void {
    this.invitations.update((items) =>
      items.map((item) =>
        item.id === invitationId ? { ...item, [field]: value } : item,
      ),
    );
  }

  private clearSkippedId(invitationId: string): void {
    if (!this.skippedIds().has(invitationId)) {
      return;
    }
    const nextSkipped = new Set(this.skippedIds());
    nextSkipped.delete(invitationId);
    this.skippedIds.set(nextSkipped);
  }

  private async initializePage(): Promise<void> {
    const eventId = this.id();
    if (!eventId) {
      this.loading.set(false);
      return;
    }

    this.batchFilterInitialized = false;

    if (this.watchedEventId !== null && this.watchedEventId !== eventId) {
      this.hasLoadedOnce = false;
      this.invitations.set([]);
      this.error.set(null);
      this.skippedIds.set(new Set());
      this.selectedBatch.set('all');
      this.lastOpened.set(null);
      this.markFailed.set(null);
    }

    if (!this.hasLoadedOnce) {
      this.loading.set(true);
      this.error.set(null);
    }

    this.ensureRealtime(eventId);

    // force: las tandas no llegan por Realtime y el mensaje usa la fecha de cada tanda.
    await Promise.all([
      this.eventContext.load(eventId, { force: true }),
      this.loadInvitations(),
    ]);

    if (this.eventContext.error() && !this.error()) {
      this.error.set(this.eventContext.error());
    } else {
      this.applyInitialBatchSelection();
    }
  }

  private applyInitialBatchSelection(): void {
    if (
      this.mode() === 'invitation' &&
      !this.eventContext.error() &&
      !this.batchFilterInitialized
    ) {
      this.selectedBatch.set(latestBatchId(this.batches()) ?? 'all');
      this.batchFilterInitialized = true;
    }
  }

  private async loadInvitations(): Promise<void> {
    const eventId = this.id();
    if (!eventId) {
      this.loading.set(false);
      return;
    }

    try {
      const items = await this.invitationsRepository.list(eventId);
      this.invitations.set(items);
      this.error.set(null);
      this.hasLoadedOnce = true;
    } catch (err) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'No pudimos cargar las invitaciones. Inténtalo de nuevo.';
      this.error.set(message);
    } finally {
      this.loading.set(false);
    }
  }

  private async reloadFromRealtime(): Promise<void> {
    const eventId = this.id();
    if (!eventId) {
      return;
    }

    try {
      const [items] = await Promise.all([
        this.invitationsRepository.list(eventId),
        this.eventContext.load(eventId, { force: true }),
      ]);
      this.invitations.set(items);
    } catch {
      // Ignoramos error en segundo plano
    }
  }

  private ensureRealtime(eventId: string): void {
    if (this.watchedEventId === eventId && this.stopRealtime) {
      return;
    }
    this.stopRealtime?.();
    this.watchedEventId = eventId;
    this.stopRealtime = this.realtime.watch(
      eventId,
      ['invitations'],
      () => {
        void this.reloadFromRealtime();
      },
      this.destroyRef,
    );
  }
}
