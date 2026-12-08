import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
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
  IonItem,
  IonList,
  IonRefresher,
  IonRefresherContent,
  IonSpinner,
  IonTitle,
  IonToolbar,
  ModalController,
  RefresherCustomEvent,
  ViewWillEnter,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  chevronBackOutline,
  createOutline,
  trashOutline,
} from 'ionicons/icons';
import {
  BudgetRepository,
  EventContextService,
  EventRow,
  ExpenseCategoryRow,
  ExpensePaymentRow,
  ExpenseStatus,
  ExpenseWithPayments,
  NoticeService,
  ScreenLoad,
  TeamProfileRow,
  TeamProfilesRepository,
  expenseStatus,
  expenseStatusBadgeClass,
  expenseStatusLabel,
  formatCop,
  formatDayMonth,
  paidTotal,
} from '../../../core';
import { EmptyStateComponent } from '../../../shared';
import { createDiscardGuard } from '../../invitaciones/formulario/discard-guard';
import { ExpenseFormComponent } from '../formularios/expense-form.component';
import { openPaymentForm } from '../formularios/payment-form.component';

@Component({
  selector: 'app-expense-detail',
  standalone: true,
  templateUrl: './expense-detail.page.html',
  styleUrls: ['./expense-detail.page.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    IonHeader,
    IonToolbar,
    IonButtons,
    IonBackButton,
    IonTitle,
    IonContent,
    IonRefresher,
    IonRefresherContent,
    IonCard,
    IonCardContent,
    IonButton,
    IonIcon,
    IonList,
    IonItem,
    IonSpinner,
    EmptyStateComponent,
  ],
})
export class ExpenseDetailPage implements ViewWillEnter {
  private readonly eventContext = inject(EventContextService);
  private readonly budgetRepo = inject(BudgetRepository);
  private readonly teamProfiles = inject(TeamProfilesRepository);
  private readonly router = inject(Router);
  private readonly modalCtrl = inject(ModalController);
  private readonly alertCtrl = inject(AlertController);
  private readonly notice = inject(NoticeService);

  readonly id = input.required<string>();
  readonly expenseId = input.required<string>();

  private readonly screenLoad = new ScreenLoad();
  readonly expense = signal<ExpenseWithPayments | null>(null);
  readonly categories = signal<ExpenseCategoryRow[]>([]);
  readonly profiles = signal<TeamProfileRow[]>([]);
  readonly canManageProfiles = signal<boolean>(false);
  readonly loading = this.screenLoad.loading;
  readonly error = this.screenLoad.error;
  readonly deletingPaymentId = signal<string | null>(null);
  readonly deletingExpense = signal<boolean>(false);

  private loadedEventId: string | null = null;
  private loadedExpenseId: string | null = null;

  readonly paid = computed<number>(() => paidTotal(this.expense()?.payments ?? []));

  readonly balance = computed<number>(() => {
    const exp = this.expense();
    if (!exp) {
      return 0;
    }
    return Math.max(0, exp.amount_cop - this.paid());
  });

  readonly status = computed<ExpenseStatus>(() => {
    const exp = this.expense();
    if (!exp) {
      return 'pending';
    }
    return expenseStatus(exp.amount_cop, this.paid());
  });

  readonly statusLabel = computed<string>(() => expenseStatusLabel(this.status()));

  readonly statusBadgeClass = computed<string>(() => expenseStatusBadgeClass(this.status()));

  readonly categoryName = computed<string>(() => {
    const exp = this.expense();
    if (!exp) {
      return '';
    }
    const cat = this.categories().find((c) => c.id === exp.category_id);
    return cat ? cat.name : 'Sin categoría';
  });

  readonly activeProfiles = computed<TeamProfileRow[]>(() =>
    this.profiles().filter((p) => !p.archived_at),
  );

  private readonly profileMap = computed<Map<string, string>>(() => {
    const map = new Map<string, string>();
    for (const p of this.profiles()) {
      map.set(p.id, p.name);
    }
    return map;
  });

  constructor() {
    addIcons({
      trashOutline,
      createOutline,
      'chevron-back-outline': chevronBackOutline,
    });
  }

  async ionViewWillEnter(): Promise<void> {
    await this.initialize(false);
  }

  async handleRefresh(event: RefresherCustomEvent): Promise<void> {
    try {
      await this.initialize(true);
    } finally {
      event.target.complete();
    }
  }

  retryLoad(): void {
    void this.initialize(true);
  }

  getProfileName(profileId: string): string {
    return this.profileMap().get(profileId) ?? 'Perfil no disponible';
  }

  formatMoney(amount: number): string {
    return formatCop(amount);
  }

  formatDate(dateStr: string): string {
    return formatDayMonth(dateStr);
  }

  private async initialize(forceContext: boolean): Promise<void> {
    const eventId = this.id();
    const expenseId = this.expenseId();
    if (
      (this.loadedEventId !== null && this.loadedEventId !== eventId) ||
      (this.loadedExpenseId !== null && this.loadedExpenseId !== expenseId)
    ) {
      this.screenLoad.reset();
      this.expense.set(null);
      if (this.loadedEventId !== eventId) {
        this.categories.set([]);
        this.profiles.set([]);
        this.canManageProfiles.set(false);
      }
    }
    this.loadedEventId = eventId;
    this.loadedExpenseId = expenseId;

    if (!this.screenLoad.hasLoadedOnce) {
      this.loading.set(true);
      this.error.set(null);
    }

    let handledByRun = false;
    try {
      await this.eventContext.load(eventId, { force: forceContext });
      if (this.id() !== eventId || this.expenseId() !== expenseId) {
        return;
      }

      const contextError = this.eventContext.error();
      if (contextError) {
        if (!this.screenLoad.hasLoadedOnce) {
          this.error.set(contextError);
        } else {
          await this.notice.show(contextError, 'danger');
        }
        return;
      }

      if (this.eventContext.role() !== 'owner') {
        await this.notice.show('Solo los propietarios pueden ver los gastos.', 'danger');
        await this.router.navigate(['/eventos', eventId, 'panel'], { replaceUrl: true });
        return;
      }

      handledByRun = true;
      await this.loadExpenseData();
    } finally {
      // Si la pantalla ya cambió de gasto, el indicador es de la carga nueva.
      if (
        !handledByRun &&
        !this.screenLoad.hasLoadedOnce &&
        this.id() === eventId &&
        this.expenseId() === expenseId
      ) {
        this.loading.set(false);
      }
    }
  }

  // Solo se usa el evento de la ruta. Si el contexto tiene otro, lo vuelve a cargar
  // y, si no lo consigue, conserva lo que muestra y avisa una vez.
  private async routeEvent(eventId: string): Promise<EventRow | null> {
    const current = this.eventContext.event();
    if (current?.id === eventId) {
      return current;
    }

    await this.eventContext.load(eventId);
    if (this.id() !== eventId) {
      return null;
    }

    const contextEvent = this.eventContext.event();
    const contextError = this.eventContext.error();

    if (contextError === null && this.eventContext.role() === null) {
      await this.notice.show('Solo los propietarios pueden ver los gastos.', 'danger');
      await this.router.navigate(['/eventos', eventId, 'panel'], { replaceUrl: true });
      return null;
    }

    if (contextError !== null || contextEvent?.id !== eventId) {
      const message = contextError ?? 'No pudimos cargar el gasto.';
      if (!this.screenLoad.hasLoadedOnce) {
        this.error.set(message);
        this.loading.set(false);
      } else {
        await this.notice.show(message, 'danger');
      }
      return null;
    }

    return contextEvent;
  }

  async loadExpenseData(): Promise<void> {
    const eventId = this.id();
    const expenseId = this.expenseId();
    const event = await this.routeEvent(eventId);
    if (event === null || this.id() !== eventId || this.expenseId() !== expenseId) {
      return;
    }
    const teamId = event.team_id;

    await this.screenLoad.run({
      fetch: async () => {
        const [expense, categories, profiles, canManageProfiles] = await Promise.all([
          this.budgetRepo.getExpense(expenseId),
          this.budgetRepo.listCategories(eventId),
          teamId ? this.teamProfiles.list(teamId) : Promise.resolve([]),
          teamId ? this.teamProfiles.canManage(eventId) : Promise.resolve(false),
        ]);
        return { expense, categories, profiles, canManageProfiles };
      },
      apply: ({ expense, categories, profiles, canManageProfiles }) => {
        this.expense.set(expense);
        this.categories.set(categories);
        this.profiles.set(profiles);
        this.canManageProfiles.set(canManageProfiles);
      },
      errorMessage: (err) => (err instanceof Error ? err.message : 'No pudimos cargar el gasto.'),
      onReloadError: (message) => this.notice.show(message, 'danger'),
    });
  }

  async openEdit(): Promise<void> {
    const current = this.expense();
    if (!current) {
      return;
    }

    const guard = createDiscardGuard(this.alertCtrl, 'Lo que escribiste se perderá.');
    const modal = await this.modalCtrl.create({
      component: ExpenseFormComponent,
      componentProps: {
        eventId: this.id(),
        expense: current,
        categories: this.categories(),
        discardGuard: guard,
      },
      canDismiss: guard.canDismiss,
      breakpoints: [0, 0.9, 1],
      initialBreakpoint: 0.9,
      expandToScroll: false,
    });

    await modal.present();
    const { role } = await modal.onWillDismiss();
    if (role === 'saved') {
      await this.loadExpenseData();
    }
  }

  async openRegisterPayment(): Promise<void> {
    const current = this.expense();
    if (!current || this.status() === 'paid') {
      return;
    }

    const role = await openPaymentForm(this.modalCtrl, this.alertCtrl, this.router, {
      eventId: this.id(),
      expenseId: current.id,
      balance: this.balance(),
      profiles: this.activeProfiles(),
      canManageProfiles: this.canManageProfiles(),
    });

    if (role === 'saved') {
      await this.loadExpenseData();
    }
  }

  async confirmDeletePayment(payment: ExpensePaymentRow): Promise<void> {
    if (this.deletingPaymentId() !== null) {
      return;
    }

    const alert = await this.alertCtrl.create({
      header: 'Borrar pago',
      message: `¿Borrar este pago de ${formatCop(payment.amount_cop)}?`,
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
          handler: () => {
            void this.deletePayment(payment.id);
          },
        },
      ],
    });

    await alert.present();
  }

  private async deletePayment(paymentId: string): Promise<void> {
    this.deletingPaymentId.set(paymentId);
    try {
      await this.budgetRepo.removePayment(paymentId);
      await this.loadExpenseData();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'No pudimos borrar el pago.';
      await this.notice.show(message, 'danger');
    } finally {
      this.deletingPaymentId.set(null);
    }
  }

  async confirmDeleteExpense(): Promise<void> {
    const current = this.expense();
    if (!current || this.deletingExpense()) {
      return;
    }

    const hasPayments = (current.payments?.length ?? 0) > 0;
    const paidCop = this.paid();

    let message = hasPayments
      ? `¿Borrar ${current.description}? Ya se habían pagado ${formatCop(paidCop)} y esos pagos también se borran.`
      : `¿Borrar ${current.description}?`;

    if (current.task) {
      message += ' La tarea se conserva.';
    }

    const alert = await this.alertCtrl.create({
      header: 'Borrar gasto',
      message,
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
          handler: () => {
            void this.deleteExpense();
          },
        },
      ],
    });

    await alert.present();
  }

  private async deleteExpense(): Promise<void> {
    const current = this.expense();
    if (!current) {
      return;
    }

    this.deletingExpense.set(true);
    try {
      await this.budgetRepo.removeExpense(current.id);
      await this.router.navigate(['/eventos', this.id(), 'presupuesto'], { replaceUrl: true });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'No pudimos borrar el gasto.';
      await this.notice.show(message, 'danger');
    } finally {
      this.deletingExpense.set(false);
    }
  }

  goToBudget(): void {
    void this.router.navigate(['/eventos', this.id(), 'presupuesto'], { replaceUrl: true });
  }
}
