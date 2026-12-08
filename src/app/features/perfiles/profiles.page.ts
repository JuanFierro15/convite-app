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
  IonRefresher,
  IonRefresherContent,
  IonSpinner,
  IonTitle,
  IonToolbar,
  ViewWillEnter,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  add,
  archiveOutline,
  chevronDownOutline,
  chevronUpOutline,
  createOutline,
  refreshOutline,
  trashOutline,
} from 'ionicons/icons';
import {
  EventContextService,
  EventRow,
  NoticeService,
  ScreenLoad,
  TeamProfileRow,
  TeamProfilesRepository,
  newId,
  toUserError,
} from '../../core';
import { EmptyStateComponent } from '../../shared';

@Component({
  selector: 'app-profiles',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './profiles.page.html',
  styleUrls: ['./profiles.page.scss'],
  imports: [
    IonHeader,
    IonToolbar,
    IonButtons,
    IonBackButton,
    IonTitle,
    IonContent,
    IonRefresher,
    IonRefresherContent,
    IonButton,
    IonIcon,
    IonCard,
    IonCardContent,
    IonSpinner,
    EmptyStateComponent,
  ],
})
export class ProfilesPage implements ViewWillEnter {
  private readonly eventContext = inject(EventContextService);
  private readonly profilesRepo = inject(TeamProfilesRepository);
  private readonly router = inject(Router);
  private readonly alertCtrl = inject(AlertController);
  private readonly notice = inject(NoticeService);

  readonly id = input.required<string>();

  private readonly screenLoad = new ScreenLoad();
  readonly teamId = signal<string | null>(null);
  readonly profiles = signal<TeamProfileRow[]>([]);
  readonly canManage = signal<boolean>(false);
  readonly loading = this.screenLoad.loading;
  readonly error = this.screenLoad.error;
  readonly busy = signal<boolean>(false);
  private readonly pendingProfileIds = new Map<string, string>();
  private loadedEventId: string | null = null;

  readonly activeProfiles = computed<TeamProfileRow[]>(() =>
    this.profiles().filter((p) => p.archived_at === null),
  );

  readonly archivedProfiles = computed<TeamProfileRow[]>(() =>
    this.profiles().filter((p) => p.archived_at !== null),
  );

  constructor() {
    addIcons({
      add,
      archiveOutline,
      createOutline,
      refreshOutline,
      trashOutline,
      'chevron-up-outline': chevronUpOutline,
      'chevron-down-outline': chevronDownOutline,
      'create-outline': createOutline,
      'archive-outline': archiveOutline,
      'refresh-outline': refreshOutline,
      'trash-outline': trashOutline,
    });
  }

  async ionViewWillEnter(): Promise<void> {
    const eventId = this.id();
    if (this.loadedEventId !== null && this.loadedEventId !== eventId) {
      this.screenLoad.reset();
      this.teamId.set(null);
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
      await this.eventContext.load(eventId);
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
        await this.router.navigate(['/eventos', eventId, 'panel'], { replaceUrl: true });
        return;
      }

      handledByRun = true;
      await this.loadProfiles();
    } catch (err) {
      const message = toUserError(err, 'No pudimos cargar los perfiles.').message;
      if (!this.screenLoad.hasLoadedOnce) {
        this.error.set(message);
      } else {
        await this.notice.show(message, 'danger');
      }
    } finally {
      // Si la pantalla ya cambió de evento, el indicador es de la carga nueva.
      if (!handledByRun && !this.screenLoad.hasLoadedOnce && this.id() === eventId) {
        this.loading.set(false);
      }
    }
  }

  retryLoad(): void {
    void this.ionViewWillEnter();
  }

  async handleRefresh(event: CustomEvent): Promise<void> {
    try {
      if (this.teamId()) {
        await this.loadProfiles();
      } else {
        await this.ionViewWillEnter();
      }
    } finally {
      (event.target as HTMLIonRefresherElement)?.complete();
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
      await this.router.navigate(['/eventos', eventId, 'panel'], { replaceUrl: true });
      return null;
    }

    if (contextError !== null || contextEvent?.id !== eventId) {
      const message = contextError ?? 'No pudimos cargar los perfiles.';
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

  async loadProfiles(): Promise<void> {
    const eventId = this.id();
    const event = await this.routeEvent(eventId);
    if (event === null || this.id() !== eventId) {
      return;
    }

    this.teamId.set(event.team_id);
    const teamId = event.team_id;
    if (!teamId) {
      this.loading.set(false);
      return;
    }

    await this.screenLoad.run({
      fetch: async () => {
        const [profiles, canManage] = await Promise.all([
          this.profilesRepo.list(teamId),
          this.profilesRepo.canManage(eventId),
        ]);
        return { profiles, canManage };
      },
      apply: ({ profiles, canManage }) => {
        this.profiles.set(profiles);
        this.canManage.set(canManage);
      },
      errorMessage: (err) => toUserError(err, 'No pudimos cargar los perfiles.').message,
      onReloadError: (message) => this.notice.show(message, 'danger'),
    });
  }

  async openCreateProfileModal(): Promise<void> {
    const creationId = newId();
    const alert = await this.alertCtrl.create({
      header: 'Agregar perfil',
      cssClass: 'convite-alert',
      inputs: [
        {
          name: 'name',
          type: 'text',
          placeholder: 'Nombre del perfil',
          attributes: {
            maxlength: 40,
          },
        },
      ],
      buttons: [
        {
          text: 'Cancelar',
          role: 'cancel',
          cssClass: 'convite-alert__cancel',
        },
        {
          text: 'Guardar',
          cssClass: 'convite-alert__confirm',
          handler: (data: { name?: string }) => {
            const trimmed = data?.name?.trim();
            if (!trimmed) {
              void this.notice.show('Escribe un nombre.', 'danger');
              return false;
            }
            void this.createProfile(trimmed, creationId);
            return true;
          },
        },
      ],
    });

    await alert.present();
  }

  async openRenameProfileModal(profile: TeamProfileRow): Promise<void> {
    const alert = await this.alertCtrl.create({
      header: 'Renombrar perfil',
      cssClass: 'convite-alert',
      inputs: [
        {
          name: 'name',
          type: 'text',
          value: profile.name,
          placeholder: 'Nombre del perfil',
          attributes: {
            maxlength: 40,
          },
        },
      ],
      buttons: [
        {
          text: 'Cancelar',
          role: 'cancel',
          cssClass: 'convite-alert__cancel',
        },
        {
          text: 'Guardar',
          cssClass: 'convite-alert__confirm',
          handler: (data: { name?: string }) => {
            const trimmed = data?.name?.trim();
            if (!trimmed) {
              void this.notice.show('Escribe un nombre.', 'danger');
              return false;
            }
            void this.renameProfile(profile.id, trimmed);
            return true;
          },
        },
      ],
    });

    await alert.present();
  }

  async archiveProfile(profile: TeamProfileRow): Promise<void> {
    if (this.busy()) {
      return;
    }
    this.busy.set(true);
    try {
      await this.profilesRepo.setArchived(profile.id, true);
      await this.loadProfiles();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'No pudimos archivar el perfil.';
      await this.notice.show(message, 'danger');
    } finally {
      this.busy.set(false);
    }
  }

  async unarchiveProfile(profile: TeamProfileRow): Promise<void> {
    if (this.busy()) {
      return;
    }
    this.busy.set(true);
    try {
      await this.profilesRepo.setArchived(profile.id, false);
      await this.loadProfiles();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'No pudimos desarchivar el perfil.';
      await this.notice.show(message, 'danger');
    } finally {
      this.busy.set(false);
    }
  }

  async confirmDeleteProfile(profile: TeamProfileRow): Promise<void> {
    const alert = await this.alertCtrl.create({
      header: 'Borrar perfil',
      message: `¿Borrar a ${profile.name}?`,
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
            void this.deleteProfile(profile.id);
          },
        },
      ],
    });

    await alert.present();
  }

  async moveProfileUp(index: number): Promise<void> {
    const actives = this.activeProfiles();
    if (index <= 0 || index >= actives.length || this.busy()) {
      return;
    }
    this.busy.set(true);
    try {
      await this.profilesRepo.swapOrder(actives[index], actives[index - 1]);
      await this.loadProfiles();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'No pudimos cambiar el orden.';
      await this.notice.show(message, 'danger');
    } finally {
      this.busy.set(false);
    }
  }

  async moveProfileDown(index: number): Promise<void> {
    const actives = this.activeProfiles();
    if (index < 0 || index >= actives.length - 1 || this.busy()) {
      return;
    }
    this.busy.set(true);
    try {
      await this.profilesRepo.swapOrder(actives[index], actives[index + 1]);
      await this.loadProfiles();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'No pudimos cambiar el orden.';
      await this.notice.show(message, 'danger');
    } finally {
      this.busy.set(false);
    }
  }

  private getPendingProfileId(name: string, fallbackId?: string): string {
    const key = name.trim().toLowerCase();
    let id = this.pendingProfileIds.get(key);
    if (!id) {
      id = fallbackId ?? newId();
      this.pendingProfileIds.set(key, id);
    }
    return id;
  }

  private async createProfile(name: string, requestedId?: string): Promise<void> {
    const currentTeamId = this.teamId();
    if (!currentTeamId) {
      return;
    }
    this.busy.set(true);
    const id = this.getPendingProfileId(name, requestedId);
    try {
      const maxOrder = this.profiles().reduce(
        (max, p) => Math.max(max, p.sort_order),
        -1,
      );
      await this.profilesRepo.create(id, currentTeamId, name, maxOrder + 1);
      this.pendingProfileIds.delete(name.trim().toLowerCase());
      await this.loadProfiles();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'No pudimos crear el perfil.';
      await this.notice.show(message, 'danger');
    } finally {
      this.busy.set(false);
    }
  }

  private async renameProfile(id: string, name: string): Promise<void> {
    this.busy.set(true);
    try {
      await this.profilesRepo.rename(id, name);
      await this.loadProfiles();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'No pudimos renombrar el perfil.';
      await this.notice.show(message, 'danger');
    } finally {
      this.busy.set(false);
    }
  }

  private async deleteProfile(id: string): Promise<void> {
    this.busy.set(true);
    try {
      await this.profilesRepo.remove(id);
      await this.loadProfiles();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'No pudimos borrar el perfil.';
      await this.notice.show(message, 'danger');
    } finally {
      this.busy.set(false);
    }
  }
}
