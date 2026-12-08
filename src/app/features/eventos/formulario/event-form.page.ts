import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  FormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { Router } from '@angular/router';
import {
  AlertController,
  IonBackButton,
  IonButton,
  IonButtons,
  IonCard,
  IonCardContent,
  IonContent,
  IonHeader,
  IonIcon,
  IonInput,
  IonItem,
  IonList,
  IonSelect,
  IonSelectOption,
  IonSpinner,
  IonTextarea,
  IonTitle,
  IonToolbar,
  ModalController,
  ToastController,
  ViewWillEnter,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { addOutline, createOutline, trashOutline } from 'ionicons/icons';
import {
  BudgetRepository,
  DEFAULT_THEME,
  EVENT_TYPE_OPTIONS,
  EventContextService,
  EventInput,
  EventType,
  EventsRepository,
  FIRST_BATCH_LABEL,
  HONOREE_NAME_MAX,
  InvitationBatchRow,
  InvitationBatchesRepository,
  LOAD_ERROR_MESSAGE,
  ThemeId,
  ThemeService,
  endOfDayBogota,
  formatCopInput,
  formatDayMonth,
  fromBogotaDateTimeInput,
  parseCopInput,
  themeOptionsFor,
  toBogotaDateInput,
  toBogotaDateTimeInput,
  toEventType,
} from '../../../core';
import { CopInputDirective, EmptyStateComponent, ThemePickerComponent } from '../../../shared';
import { BatchFormComponent } from './batch-form.component';

const BUDGET_NOT_SAVED_ON_UPDATE =
  'Guardamos el evento, pero no el presupuesto. Inténtalo de nuevo.';
const BUDGET_NOT_SAVED_ON_CREATE =
  'El evento se creó, pero no el presupuesto. Defínelo en Editar evento.';

function requiredTrimmedValidator(
  control: AbstractControl<string>,
): ValidationErrors | null {
  const value = String(control.value ?? '').trim();
  return value.length > 0 ? null : { required: true };
}

function httpsUrlValidator(
  control: AbstractControl<string>,
): ValidationErrors | null {
  const value = String(control.value ?? '').trim();
  if (!value) {
    return null;
  }
  return value.startsWith('https://') ? null : { httpsUrl: true };
}

function nonNegativeIntegerValidator(
  control: AbstractControl<string | number | null>,
): ValidationErrors | null {
  const raw = String(control.value ?? '').trim();
  if (!raw) {
    return null;
  }
  return parseCopInput(raw) === null ? { nonNegativeInteger: true } : null;
}

function rsvpDeadlineValidator(
  group: AbstractControl,
): ValidationErrors | null {
  const startsAtRaw = String(group.get('starts_at')?.value ?? '').trim();
  const deadlineRaw = String(group.get('rsvp_deadline')?.value ?? '').trim();

  if (!startsAtTrimmedOrValid(startsAtRaw) || !startsAtTrimmedOrValid(deadlineRaw)) {
    return null;
  }

  const startsAtMs = new Date(fromBogotaDateTimeInput(startsAtRaw)).getTime();
  const deadlineMs = new Date(endOfDayBogota(deadlineRaw)).getTime();

  if (Number.isNaN(startsAtMs) || Number.isNaN(deadlineMs)) {
    return null;
  }

  return deadlineMs <= startsAtMs ? null : { deadlineAfterStart: true };
}

function startsAtTrimmedOrValid(value: string): boolean {
  return value.length > 0;
}

function toNullableText(value: string): string | null {
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function toNullableBudget(value: string | number | null | undefined): number | null {
  return parseCopInput(String(value ?? ''));
}

@Component({
  selector: 'app-event-form',
  templateUrl: 'event-form.page.html',
  styleUrls: ['event-form.page.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReactiveFormsModule,
    IonHeader,
    IonToolbar,
    IonButtons,
    IonBackButton,
    IonTitle,
    IonContent,
    IonSpinner,
    IonCard,
    IonCardContent,
    IonList,
    IonItem,
    IonInput,
    IonSelect,
    IonSelectOption,
    IonTextarea,
    IonButton,
    IonIcon,
    EmptyStateComponent,
    ThemePickerComponent,
    CopInputDirective,
  ],
})
export class EventFormPage implements ViewWillEnter {
  private readonly fb = inject(FormBuilder);
  private readonly eventContext = inject(EventContextService);
  private readonly eventsRepo = inject(EventsRepository);
  private readonly budgetRepo = inject(BudgetRepository);
  private readonly batchesRepo = inject(InvitationBatchesRepository);
  private readonly themeService = inject(ThemeService);
  private readonly router = inject(Router);
  private readonly modalCtrl = inject(ModalController);
  private readonly alertCtrl = inject(AlertController);
  private readonly toastCtrl = inject(ToastController);
  private readonly destroyRef = inject(DestroyRef);

  readonly id = input<string>();

  readonly themeOptions = computed(() => themeOptionsFor());
  readonly eventTypeOptions = EVENT_TYPE_OPTIONS;
  readonly honoreeNameMax = HONOREE_NAME_MAX;
  readonly loading = signal<boolean>(false);
  readonly loadError = signal<string | null>(null);
  readonly submitting = signal<boolean>(false);
  readonly deletingBatchId = signal<string | null>(null);
  private openingBatch = false;
  private loadedBudget: number | null = null;

  readonly isEditMode = computed<boolean>(() => Boolean(this.id()));
  readonly batches = this.eventContext.batches;
  readonly firstBatchLabel = FIRST_BATCH_LABEL;
  readonly firstBatchDeadlineLabel = computed<string>(() => {
    const current = this.eventContext.event();
    return current ? formatDayMonth(current.rsvp_deadline) : '';
  });

  readonly pageTitle = computed<string>(() =>
    this.isEditMode() ? 'Editar evento' : 'Nuevo evento',
  );

  readonly backHref = computed<string>(() => {
    const eventId = this.id();
    return eventId ? `/eventos/${eventId}/panel` : '/eventos';
  });

  readonly submitLabel = computed<string>(() =>
    this.isEditMode() ? 'Guardar cambios' : 'Crear evento',
  );

  readonly form = this.fb.nonNullable.group(
    {
      name: ['', [requiredTrimmedValidator, Validators.maxLength(120)]],
      event_type: ['' as EventType | '', [Validators.required]],
      honoree_name: ['', [Validators.maxLength(HONOREE_NAME_MAX)]],
      theme_id: [DEFAULT_THEME as string, [Validators.required]],
      starts_at: ['', [requiredTrimmedValidator]],
      venue_name: ['', [Validators.maxLength(120)]],
      venue_address: ['', [Validators.maxLength(120)]],
      city: ['', [Validators.maxLength(120)]],
      map_url: ['', [httpsUrlValidator]],
      welcome_message: ['', [Validators.maxLength(500)]],
      rsvp_deadline: ['', [requiredTrimmedValidator]],
      budget_cop: ['', [nonNegativeIntegerValidator]],
    },
    { validators: [rsvpDeadlineValidator] },
  );

  constructor() {
    addIcons({ addOutline, createOutline, trashOutline });

    this.form.controls.theme_id.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((themeId) => {
        this.themeService.apply(themeId);
      });
  }

  ionViewWillEnter(): void {
    const eventId = this.id();
    if (!eventId) {
      this.resetForCreate();
      return;
    }
    void this.loadForEdit(eventId);
  }

  retryLoad(): void {
    const eventId = this.id();
    if (eventId) {
      void this.loadForEdit(eventId);
    }
  }

  formatBatchDeadline(rsvpDeadline: string): string {
    return formatDayMonth(rsvpDeadline);
  }

  async openBatchModal(batch?: InvitationBatchRow): Promise<void> {
    const eventId = this.id();
    const currentEvent = this.eventContext.event();
    if (!eventId || !currentEvent || this.deletingBatchId() !== null || this.openingBatch) {
      return;
    }
    this.openingBatch = true;
    try {
      await this.presentBatchModal(eventId, currentEvent.starts_at, batch);
    } finally {
      this.openingBatch = false;
    }
  }

  private async presentBatchModal(
    eventId: string,
    eventStartsAt: string,
    batch?: InvitationBatchRow,
  ): Promise<void> {
    const modal = await this.modalCtrl.create({
      component: BatchFormComponent,
      componentProps: {
        eventId,
        batch,
        eventStartsAt,
        existingBatchCount: this.batches().length,
      },
      breakpoints: [0, 0.9, 1],
      initialBreakpoint: 0.9,
      expandToScroll: false,
    });

    await modal.present();
    const { role, data } = await modal.onWillDismiss<InvitationBatchRow>();
    if (role === 'saved' && data) {
      const current = this.eventContext.batches();
      const exists = current.some((item) => item.id === data.id);
      const next = exists
        ? current.map((item) => (item.id === data.id ? data : item))
        : [...current, data];
      this.eventContext.setBatches(next);
    }
  }

  async confirmDeleteBatch(batch: InvitationBatchRow): Promise<void> {
    if (this.deletingBatchId() !== null) {
      return;
    }

    const alert = await this.alertCtrl.create({
      header: `¿Borrar la tanda ${batch.name}?`,
      message: 'Solo se puede borrar si no tiene invitaciones.',
      cssClass: 'convite-alert',
      buttons: [
        {
          text: 'Cancelar',
          role: 'cancel',
          cssClass: 'convite-alert__cancel',
        },
        {
          text: 'Borrar',
          role: 'destructive',
          cssClass: 'convite-alert__confirm',
        },
      ],
    });

    await alert.present();
    const { role } = await alert.onDidDismiss();
    if (role !== 'destructive') {
      return;
    }

    this.deletingBatchId.set(batch.id);
    try {
      await this.batchesRepo.remove(batch.id);
      this.eventContext.setBatches(
        this.eventContext.batches().filter((item) => item.id !== batch.id),
      );
    } catch (err) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'No pudimos borrar la tanda. Inténtalo de nuevo.';
      await this.showErrorToast(message);
    } finally {
      this.deletingBatchId.set(null);
    }
  }

  async onSubmit(): Promise<void> {
    if (this.form.invalid || this.submitting()) {
      this.form.markAllAsTouched();
      return;
    }

    const raw = this.form.getRawValue();
    if (!raw.event_type) {
      this.form.markAllAsTouched();
      return;
    }

    this.submitting.set(true);
    const payload: EventInput = {
      name: raw.name.trim(),
      event_type: raw.event_type,
      honoree_name: toNullableText(raw.honoree_name),
      theme_id: raw.theme_id,
      starts_at: fromBogotaDateTimeInput(raw.starts_at),
      venue_name: toNullableText(raw.venue_name),
      venue_address: toNullableText(raw.venue_address),
      city: toNullableText(raw.city),
      map_url: toNullableText(raw.map_url),
      welcome_message: toNullableText(raw.welcome_message),
      rsvp_deadline: endOfDayBogota(raw.rsvp_deadline),
    };
    const budget = toNullableBudget(raw.budget_cop);

    try {
      const eventId = this.id();
      if (eventId) {
        await this.eventsRepo.update(eventId, payload);
        await this.eventContext.load(eventId, { force: true });
        if (budget !== this.loadedBudget) {
          if (!(await this.trySetBudget(eventId, budget))) {
            await this.showErrorToast(BUDGET_NOT_SAVED_ON_UPDATE);
            return;
          }
          this.loadedBudget = budget;
        }
        await this.router.navigate(['/eventos', eventId, 'panel'], {
          replaceUrl: true,
        });
      } else {
        const created = await this.eventsRepo.create(payload);
        // El evento ya existe: un fallo del presupuesto no puede dejar el formulario
        // abierto, porque reintentar crearía otro evento.
        const budgetSaved = budget === null || (await this.trySetBudget(created.id, budget));
        await this.router.navigate(['/eventos', created.id, 'panel'], {
          replaceUrl: true,
        });
        if (!budgetSaved) {
          await this.showErrorToast(BUDGET_NOT_SAVED_ON_CREATE);
        }
      }
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'No pudimos guardar el cambio. Inténtalo de nuevo.';
      await this.showErrorToast(message);
    } finally {
      this.submitting.set(false);
    }
  }

  private async trySetBudget(eventId: string, budget: number | null): Promise<boolean> {
    try {
      await this.budgetRepo.setBudget(eventId, budget);
      return true;
    } catch {
      return false;
    }
  }

  private resetForCreate(): void {
    this.loadedBudget = null;
    this.loading.set(false);
    this.loadError.set(null);
    this.form.reset({
      name: '',
      event_type: '',
      honoree_name: '',
      theme_id: DEFAULT_THEME,
      starts_at: '',
      venue_name: '',
      venue_address: '',
      city: '',
      map_url: '',
      welcome_message: '',
      rsvp_deadline: '',
      budget_cop: '',
    });
    this.themeService.apply(DEFAULT_THEME);
  }

  private async loadForEdit(eventId: string): Promise<void> {
    this.loading.set(true);
    this.loadError.set(null);
    try {
      await this.eventContext.load(eventId, { force: true });
      const contextError = this.eventContext.error();
      if (contextError) {
        this.loadError.set(contextError);
        return;
      }

      const currentEvent = this.eventContext.event();
      // Otra carga dejó otro evento en el contexto; sin evento (acceso perdido) se avisa abajo.
      if (currentEvent !== null && currentEvent.id !== eventId) {
        this.loadError.set(LOAD_ERROR_MESSAGE);
        return;
      }

      const currentRole = this.eventContext.role();

      if (currentRole !== 'owner' || !currentEvent) {
        await this.showErrorToast('Solo los propietarios pueden editar el evento.');
        await this.router.navigate(['/eventos', eventId, 'panel'], {
          replaceUrl: true,
        });
        return;
      }

      // Sin el presupuesto cargado no se muestra el formulario: guardarlo vacío lo borraría.
      const budget = await this.budgetRepo.getBudget(eventId);
      this.loadedBudget = budget;

      const resolvedTheme: ThemeId = this.themeService.apply(
        currentEvent.theme_id,
      );

      this.form.reset({
        name: currentEvent.name,
        event_type: toEventType(currentEvent.event_type),
        honoree_name: currentEvent.honoree_name ?? '',
        theme_id: resolvedTheme,
        starts_at: toBogotaDateTimeInput(currentEvent.starts_at),
        venue_name: currentEvent.venue_name ?? '',
        venue_address: currentEvent.venue_address ?? '',
        city: currentEvent.city ?? '',
        map_url: currentEvent.map_url ?? '',
        welcome_message: currentEvent.welcome_message ?? '',
        rsvp_deadline: toBogotaDateInput(currentEvent.rsvp_deadline),
        budget_cop: budget !== null ? formatCopInput(String(budget)).value : '',
      });
    } catch (err) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'No pudimos cargar los datos del evento.';
      this.loadError.set(message);
    } finally {
      this.loading.set(false);
    }
  }

  private async showErrorToast(message: string): Promise<void> {
    const toast = await this.toastCtrl.create({
      message,
      duration: 3000,
      color: 'danger',
      position: 'bottom',
    });
    await toast.present();
  }
}
