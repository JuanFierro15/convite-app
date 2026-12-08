import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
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
  IonLabel,
  IonList,
  IonRefresher,
  IonRefresherContent,
  IonSegment,
  IonSegmentButton,
  IonSpinner,
  IonTitle,
  IonToolbar,
  ModalController,
  RefresherCustomEvent,
  ViewWillEnter,
  ViewWillLeave,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  add,
  chevronBackOutline,
  chevronForwardOutline,
  createOutline,
} from 'ionicons/icons';
import {
  BudgetRepository,
  BudgetSummary,
  CategoryBreakdown,
  EventContextService,
  EventRow,
  ExpenseCategoryRow,
  ExpenseStatus,
  ExpenseWithPayments,
  NoticeService,
  ProfileBreakdown,
  RealtimeService,
  ScreenLoad,
  TeamProfileRow,
  TeamProfilesRepository,
  budgetSummary,
  byCategory,
  byProfile,
  expenseStatus,
  expenseStatusBadgeClass,
  expenseStatusLabel,
  formatCop,
  paginate,
  paidTotal,
} from '../../../core';
import { EmptyStateComponent, PaginationComponent } from '../../../shared';
import { createDiscardGuard } from '../../invitaciones/formulario/discard-guard';
import { ExpenseFormComponent } from '../formularios/expense-form.component';

export const EXPENSES_PAGE_SIZE = 6;
export type ExpenseFilter = 'all' | 'to_pay' | 'paid';

export function showsTaskDoneMark(expense: ExpenseWithPayments): boolean {
  if (!expense.task?.done_at) {
    return false;
  }
  const status = expenseStatus(expense.amount_cop, paidTotal(expense.payments ?? []));
  return status !== 'paid';
}

@Component({
  selector: 'app-budget',
  standalone: true,
  templateUrl: './budget.page.html',
  styleUrls: ['./budget.page.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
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
    IonSegment,
    IonSegmentButton,
    IonLabel,
    IonList,
    IonItem,
    IonSpinner,
    EmptyStateComponent,
    PaginationComponent,
  ],
})
export class BudgetPage implements ViewWillEnter, ViewWillLeave {
  private readonly eventContext = inject(EventContextService);
  private readonly budgetRepo = inject(BudgetRepository);
  private readonly teamProfiles = inject(TeamProfilesRepository);
  private readonly realtime = inject(RealtimeService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly router = inject(Router);
  private readonly modalCtrl = inject(ModalController);
  private readonly alertCtrl = inject(AlertController);
  private readonly notice = inject(NoticeService);

  readonly id = input.required<string>();

  readonly showsTaskDoneMark = showsTaskDoneMark;

  private readonly screenLoad = new ScreenLoad();
  readonly budget = signal<number | null>(null);
  readonly expenses = signal<ExpenseWithPayments[]>([]);
  readonly categories = signal<ExpenseCategoryRow[]>([]);
  readonly profiles = signal<TeamProfileRow[]>([]);
  readonly canManage = signal<boolean>(false);
  readonly loading = this.screenLoad.loading;
  readonly error = this.screenLoad.error;
  readonly filter = signal<ExpenseFilter>('all');
  readonly currentPage = signal<number>(1);

  readonly content = viewChild(IonContent);
  readonly expenseListStart = viewChild<ElementRef<HTMLElement>>('expenseListStart');

  private loadedEventId: string | null = null;
  private stopRealtime: (() => void) | null = null;

  readonly summary = computed<BudgetSummary>(() =>
    budgetSummary(this.budget(), this.expenses()),
  );

  readonly categoryBreakdown = computed<CategoryBreakdown[]>(() =>
    byCategory(this.expenses(), this.categories()),
  );

  readonly profileBreakdown = computed<ProfileBreakdown[]>(() =>
    byProfile(this.expenses(), this.profiles()),
  );

  private readonly categoryMap = computed<Map<string, string>>(() => {
    const map = new Map<string, string>();
    for (const cat of this.categories()) {
      map.set(cat.id, cat.name);
    }
    return map;
  });

  readonly filteredExpenses = computed<ExpenseWithPayments[]>(() => {
    const all = this.expenses();
    const active = this.filter();
    if (active === 'to_pay') {
      return all.filter((e) => {
        const st = expenseStatus(e.amount_cop, paidTotal(e.payments ?? []));
        return st === 'pending' || st === 'partial';
      });
    }
    if (active === 'paid') {
      return all.filter((e) => {
        const st = expenseStatus(e.amount_cop, paidTotal(e.payments ?? []));
        return st === 'paid';
      });
    }
    return all;
  });

  readonly pagedExpenses = computed(() =>
    paginate(this.filteredExpenses(), this.currentPage(), EXPENSES_PAGE_SIZE),
  );

  constructor() {
    addIcons({
      add,
      createOutline,
      'chevron-back-outline': chevronBackOutline,
      'chevron-forward-outline': chevronForwardOutline,
    });
  }

  async ionViewWillEnter(): Promise<void> {
    const eventId = this.id();
    await this.initialize(false);
    // Una carga buena ya confirmó el rol de propietario (solo ellos cargan datos aquí),
    // así que un rol en null por una recarga fallida no corta la suscripción. Sin error,
    // el rol en null es acceso perdido: initialize ya mandó al panel.
    const role = this.eventContext.role();
    const keptAfterFailedReload =
      role === null && this.eventContext.error() !== null && this.screenLoad.hasLoadedOnce;
    if (this.id() !== eventId || (role !== 'owner' && !keptAfterFailedReload)) {
      return;
    }

    this.stopRealtime?.();
    this.stopRealtime = this.realtime.watch(
      this.id(),
      ['tasks'],
      () => {
        void this.loadData();
      },
      this.destroyRef,
    );
  }

  ionViewWillLeave(): void {
    this.stopRealtime?.();
    this.stopRealtime = null;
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

  onFilterChange(event: CustomEvent): void {
    const val = (event.detail as { value?: string }).value;
    if (val === 'all' || val === 'to_pay' || val === 'paid') {
      this.filter.set(val);
      this.currentPage.set(1);
    }
  }

  goToPreviousPage(): void {
    const current = this.pagedExpenses().page;
    if (current > 1) {
      this.currentPage.set(current - 1);
      this.scrollToExpenseListStart();
    }
  }

  goToNextPage(): void {
    const { page, totalPages } = this.pagedExpenses();
    if (page < totalPages) {
      this.currentPage.set(page + 1);
      this.scrollToExpenseListStart();
    }
  }

  formatMoney(amount: number): string {
    return formatCop(amount);
  }

  getCategoryName(categoryId: string): string {
    return this.categoryMap().get(categoryId) ?? 'Sin categoría';
  }

  getStatus(expense: ExpenseWithPayments): ExpenseStatus {
    return expenseStatus(expense.amount_cop, paidTotal(expense.payments ?? []));
  }

  getStatusLabel(expense: ExpenseWithPayments): string {
    return expenseStatusLabel(this.getStatus(expense));
  }

  getStatusBadgeClass(expense: ExpenseWithPayments): string {
    return expenseStatusBadgeClass(this.getStatus(expense));
  }

  isPartial(expense: ExpenseWithPayments): boolean {
    return this.getStatus(expense) === 'partial';
  }

  getMissingAmount(expense: ExpenseWithPayments): number {
    return Math.max(0, expense.amount_cop - paidTotal(expense.payments ?? []));
  }

  goToExpenseDetail(expenseId: string): void {
    void this.router.navigate(['/eventos', this.id(), 'presupuesto', 'gastos', expenseId]);
  }

  async openCreateExpense(): Promise<void> {
    if (this.categories().length === 0) {
      const alert = await this.alertCtrl.create({
        header: 'Primero crea una categoría.',
        cssClass: 'convite-alert',
        buttons: [
          {
            text: 'Cancelar',
            role: 'cancel',
            cssClass: 'convite-alert__cancel',
          },
          {
            text: 'Ir a categorías',
            role: 'confirm',
            cssClass: 'convite-alert__confirm',
            handler: () => {
              void this.router.navigate([
                '/eventos',
                this.id(),
                'presupuesto',
                'categorias',
              ]);
            },
          },
        ],
      });
      await alert.present();
      return;
    }

    const guard = createDiscardGuard(this.alertCtrl, 'Lo que escribiste se perderá.');
    const modal = await this.modalCtrl.create({
      component: ExpenseFormComponent,
      componentProps: {
        eventId: this.id(),
        expense: null,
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
      await this.loadData();
    }
  }

  private async initialize(forceContext: boolean): Promise<void> {
    const eventId = this.id();
    if (this.loadedEventId !== null && this.loadedEventId !== eventId) {
      this.screenLoad.reset();
      this.budget.set(null);
      this.expenses.set([]);
      this.categories.set([]);
      this.profiles.set([]);
      this.canManage.set(false);
    }
    this.loadedEventId = eventId;

    if (!this.screenLoad.hasLoadedOnce) {
      this.loading.set(true);
      this.error.set(null);
    }

    let handledByRun = false;
    try {
      await this.eventContext.load(eventId, { force: forceContext });
      if (this.id() !== eventId) {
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
        await this.notice.show('Solo los propietarios pueden ver el presupuesto.', 'danger');
        await this.router.navigate(['/eventos', eventId, 'panel'], { replaceUrl: true });
        return;
      }

      handledByRun = true;
      await this.loadData();
    } finally {
      // Si la pantalla ya cambió de evento, el indicador es de la carga nueva.
      if (!handledByRun && !this.screenLoad.hasLoadedOnce && this.id() === eventId) {
        this.loading.set(false);
      }
    }
  }

  // La pantalla solo usa el evento de su ruta. Si el contexto tiene otro, lo vuelve
  // a cargar y, si no lo consigue, conserva lo que muestra y avisa una vez.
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
      await this.notice.show('Solo los propietarios pueden ver el presupuesto.', 'danger');
      await this.router.navigate(['/eventos', eventId, 'panel'], { replaceUrl: true });
      return null;
    }

    if (contextError !== null || contextEvent?.id !== eventId) {
      const message = contextError ?? 'No pudimos cargar el presupuesto.';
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

  private async loadData(): Promise<void> {
    const eventId = this.id();
    const event = await this.routeEvent(eventId);
    if (event === null || this.id() !== eventId) {
      return;
    }
    const teamId = event.team_id;

    await this.screenLoad.run({
      fetch: async () => {
        const [budget, expenses, categories, profiles, canManage] = await Promise.all([
          this.budgetRepo.getBudget(eventId),
          this.budgetRepo.listExpenses(eventId),
          this.budgetRepo.listCategories(eventId),
          teamId ? this.teamProfiles.list(teamId) : Promise.resolve([]),
          teamId ? this.teamProfiles.canManage(eventId) : Promise.resolve(false),
        ]);
        return { budget, expenses, categories, profiles, canManage };
      },
      apply: ({ budget, expenses, categories, profiles, canManage }) => {
        this.budget.set(budget);
        this.expenses.set(expenses);
        this.categories.set(categories);
        this.profiles.set(profiles);
        this.canManage.set(canManage);
        this.currentPage.set(this.pagedExpenses().page);
      },
      errorMessage: (err) =>
        err instanceof Error && err.message
          ? err.message
          : 'No pudimos cargar el presupuesto.',
      onReloadError: (message) => this.notice.show(message, 'danger'),
    });
  }

  private scrollToExpenseListStart(): void {
    if (typeof requestAnimationFrame === 'undefined') {
      return;
    }
    requestAnimationFrame(async () => {
      try {
        const content = this.content();
        const anchor = this.expenseListStart()?.nativeElement;
        if (!content || !anchor || typeof content.getScrollElement !== 'function') {
          return;
        }
        const scrollEl = await content.getScrollElement();
        if (
          !scrollEl ||
          typeof scrollEl.getBoundingClientRect !== 'function' ||
          typeof anchor.getBoundingClientRect !== 'function'
        ) {
          return;
        }
        const anchorRect = anchor.getBoundingClientRect();
        const scrollRect = scrollEl.getBoundingClientRect();
        const y = Math.max(0, anchorRect.top - scrollRect.top + (scrollEl.scrollTop ?? 0) - 16);
        const prefersReducedMotion =
          typeof window !== 'undefined' &&
          typeof window.matchMedia === 'function' &&
          window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const duration = prefersReducedMotion ? 0 : 300;
        if (typeof content.scrollToPoint === 'function') {
          await content.scrollToPoint(0, y, duration);
        }
      } catch {
        // En entornos sin soporte de scroll no hace nada.
      }
    });
  }
}
