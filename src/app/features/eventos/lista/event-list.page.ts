import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import {
  ActionSheetController,
  AlertController,
  IonButton,
  IonButtons,
  IonCard,
  IonCardContent,
  IonChip,
  IonContent,
  IonHeader,
  IonIcon,
  IonLabel,
  IonProgressBar,
  IonRefresher,
  IonRefresherContent,
  IonSkeletonText,
  IonText,
  IonTitle,
  IonToolbar,
  RefresherCustomEvent,
  ViewWillEnter,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { addOutline, ellipsisVerticalOutline, logOutOutline } from 'ionicons/icons';
import { filter, firstValueFrom } from 'rxjs';
import {
  APP_ICON_THEME,
  ArrivalStoreService,
  AuthService,
  EventRow,
  EventSummary,
  EventsRepository,
  NoticeService,
  ScreenLoad,
  ThemeService,
  daysUntil,
  formatShortDate,
} from '../../../core';
import { EmptyStateComponent } from '../../../shared';

@Component({
  selector: 'app-event-list',
  standalone: true,
  templateUrl: 'event-list.page.html',
  styleUrls: ['event-list.page.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    IonHeader,
    IonToolbar,
    IonTitle,
    IonButtons,
    IonButton,
    IonIcon,
    IonContent,
    IonRefresher,
    IonRefresherContent,
    IonCard,
    IonCardContent,
    IonProgressBar,
    IonChip,
    IonLabel,
    IonText,
    IonSkeletonText,
    EmptyStateComponent,
  ],
})
export class EventListPage implements ViewWillEnter {
  private readonly auth = inject(AuthService);
  private readonly eventsRepo = inject(EventsRepository);
  private readonly store = inject(ArrivalStoreService);
  private readonly theme = inject(ThemeService);
  private readonly router = inject(Router);
  private readonly actionSheetCtrl = inject(ActionSheetController);
  private readonly alertCtrl = inject(AlertController);
  private readonly notice = inject(NoticeService);
  private readonly screenLoad = new ScreenLoad();
  private readonly authReady$ = toObservable(this.auth.ready);

  readonly events = signal<EventSummary[]>([]);
  readonly loading = this.screenLoad.loading;
  readonly error = this.screenLoad.error;

  readonly skeletonItems = [1, 2, 3] as const;

  readonly greeting = computed<string>(() => {
    const name = this.auth.displayName().trim();
    return name ? `Hola, ${name}` : 'Hola';
  });

  readonly canCreateEvent = computed<boolean>(() => {
    const list = this.events();
    return list.length === 0 || list.some((item) => item.role === 'owner');
  });

  constructor() {
    addIcons({
      addOutline,
      ellipsisVerticalOutline,
      logOutOutline,
    });
  }

  async ionViewWillEnter(): Promise<void> {
    this.theme.apply(APP_ICON_THEME);

    if (!this.auth.ready()) {
      await firstValueFrom(this.authReady$.pipe(filter((ready) => ready)));
    }

    if (!this.auth.session()) {
      await this.router.navigateByUrl('/login', { replaceUrl: true });
      return;
    }

    await this.loadEvents();
  }

  async loadEvents(): Promise<void> {
    await this.screenLoad.run({
      fetch: () => this.eventsRepo.listMine(),
      apply: (list) => this.events.set(list),
      errorMessage: (err) =>
        err instanceof Error && err.message
          ? err.message
          : 'No pudimos cargar tus eventos. Inténtalo de nuevo.',
      onReloadError: (message) => this.notice.show(message, 'danger'),
    });
  }

  async handleRefresh(event: RefresherCustomEvent): Promise<void> {
    try {
      await this.loadEvents();
    } finally {
      await event.target.complete();
    }
  }

  retryLoad(): void {
    void this.loadEvents();
  }

  goToCreateEvent(): void {
    void this.router.navigateByUrl('/eventos/nuevo');
  }

  openEvent(eventId: string): void {
    void this.router.navigateByUrl(`/eventos/${eventId}/panel`);
  }

  async openOptionsMenu(): Promise<void> {
    const sheet = await this.actionSheetCtrl.create({
      buttons: [
        {
          text: 'Cerrar sesión',
          role: 'destructive',
          icon: 'log-out-outline',
          handler: () => {
            void this.signOut();
          },
        },
        {
          text: 'Cancelar',
          role: 'cancel',
        },
      ],
    });
    await sheet.present();
  }

  async signOut(): Promise<void> {
    const pending = await this.store.pendingTotal();
    if (pending > 0) {
      const message =
        pending === 1
          ? 'Hay 1 llegada sin sincronizar en este celular. Si cierras sesión ahora, se perderá.'
          : `Hay ${pending} llegadas sin sincronizar en este celular. Si cierras sesión ahora, se perderán.`;

      const alert = await this.alertCtrl.create({
        header: 'Llegadas sin sincronizar',
        message,
        buttons: [
          {
            text: 'Cancelar',
            role: 'cancel',
          },
          {
            text: 'Cerrar sesión',
            role: 'destructive',
          },
        ],
      });

      await alert.present();
      const { role } = await alert.onDidDismiss();
      if (role !== 'destructive') {
        return;
      }
    }

    try {
      await this.store.clearAll();
      await this.auth.signOut();
    } finally {
      await this.router.navigateByUrl('/login', { replaceUrl: true });
    }
  }

  coverSrc(themeId: string): string {
    return this.theme.asset(themeId, 'hero-cover.webp');
  }

  formatDateAndCity(event: EventRow): string {
    const datePart = formatShortDate(event.starts_at);
    const city = event.city?.trim();
    return city ? `${datePart} · ${city}` : datePart;
  }

  daysBadgeText(startsAt: string): string {
    const days = daysUntil(startsAt);
    if (days > 1) {
      return `Faltan ${days} días`;
    }
    if (days === 1) {
      return 'Falta 1 día';
    }
    if (days === 0) {
      return 'Es hoy';
    }
    return 'Ya pasó';
  }

  daysBadgeClass(startsAt: string): string {
    const days = daysUntil(startsAt);
    if (days >= 1) {
      return 'badge-soft-primary';
    }
    if (days === 0) {
      return 'badge-soft-success';
    }
    return 'badge-soft-medium';
  }

  progressValue(item: EventSummary): number {
    const { accepted, total } = item.counts;
    if (!total || total <= 0) {
      return 0;
    }
    return Math.min(1, Math.max(0, accepted / total));
  }

  progressPercent(item: EventSummary): number {
    const { accepted, total } = item.counts;
    if (!total || total <= 0) {
      return 0;
    }
    return Math.round((accepted / total) * 100);
  }
}
