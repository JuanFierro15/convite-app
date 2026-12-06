import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import {
  ActionSheetController,
  IonBackButton,
  IonButton,
  IonButtons,
  IonCol,
  IonContent,
  IonFab,
  IonFabButton,
  IonGrid,
  IonHeader,
  IonIcon,
  IonInfiniteScroll,
  IonInfiniteScrollContent,
  IonModal,
  IonProgressBar,
  IonRefresher,
  IonRefresherContent,
  IonRow,
  IonSkeletonText,
  IonTitle,
  IonToolbar,
  ModalController,
  ViewWillEnter,
  ViewWillLeave,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { add, close, imageOutline } from 'ionicons/icons';
import {
  AuthService,
  EventContextService,
  NetworkStatusService,
  NoticeService,
  RealtimeService,
  ScreenLoad,
  toUserError,
} from '../../core';
import { CameraPermissionService } from '../../core/photos/camera-permission.service';
import { PhotoCacheService } from '../../core/photos/photo-cache.service';
import {
  PhotoCaptureOutcome,
  PhotoCaptureService,
} from '../../core/photos/photo-capture.service';
import { PhotoUploadService } from '../../core/photos/photo-upload.service';
import {
  EventPhoto,
  GALLERY_PICK_LIMIT,
  PHOTO_LIMIT,
  PhotoUpload,
  uploaderLabel,
} from '../../core/photos/photo.models';
import { PhotosRepository } from '../../core/photos/photos.repository';
import {
  CameraPermissionNoticeComponent,
  EmptyStateComponent,
} from '../../shared';
import { PhotoViewerComponent } from './visor/photo-viewer.component';

export const GALLERY_PAGE_CHUNK_SIZE = 24;

@Component({
  selector: 'app-gallery',
  standalone: true,
  imports: [
    IonHeader,
    IonToolbar,
    IonButtons,
    IonBackButton,
    IonTitle,
    IonContent,
    IonRefresher,
    IonRefresherContent,
    IonGrid,
    IonRow,
    IonCol,
    IonButton,
    IonIcon,
    IonSkeletonText,
    IonProgressBar,
    IonInfiniteScroll,
    IonInfiniteScrollContent,
    IonFab,
    IonFabButton,
    IonModal,
    EmptyStateComponent,
    CameraPermissionNoticeComponent,
  ],
  templateUrl: './gallery.page.html',
  styleUrls: ['./gallery.page.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GalleryPage implements ViewWillEnter, ViewWillLeave {
  private readonly eventContext = inject(EventContextService);
  private readonly photosRepo = inject(PhotosRepository);
  private readonly photoCache = inject(PhotoCacheService);
  private readonly photoUpload = inject(PhotoUploadService);
  private readonly photoCapture = inject(PhotoCaptureService);
  private readonly cameraPermission = inject(CameraPermissionService);
  private readonly networkStatus = inject(NetworkStatusService);
  private readonly realtime = inject(RealtimeService);
  private readonly auth = inject(AuthService);
  private readonly modalCtrl = inject(ModalController);
  private readonly actionSheetCtrl = inject(ActionSheetController);
  private readonly notice = inject(NoticeService);
  private readonly destroyRef = inject(DestroyRef);

  readonly id = input.required<string>();

  readonly photoLimit = PHOTO_LIMIT;
  readonly skeletonItems = [1, 2, 3, 4, 5, 6];

  readonly isNative = this.cameraPermission.isNative();

  private readonly screenLoad = new ScreenLoad();
  readonly photos = signal<EventPhoto[]>([]);
  readonly loading = this.screenLoad.loading;
  readonly error = this.screenLoad.error;
  readonly visibleCount = signal<number>(GALLERY_PAGE_CHUNK_SIZE);

  readonly thumbUrls = signal<Record<string, string>>({});
  readonly thumbErrors = signal<Record<string, boolean>>({});
  private readonly fetchingThumbs = new Set<string>();

  readonly uploads = computed<PhotoUpload[]>(() => {
    return this.photoUpload.uploadsFor(this.id())();
  });

  readonly visiblePhotos = computed<EventPhoto[]>(() => {
    return this.photos().slice(0, this.visibleCount());
  });

  readonly permissionModalOpen = signal<boolean>(false);
  readonly permissionKind = signal<'denied' | 'permanently-denied'>('denied');

  private stopRealtime: (() => void) | null = null;
  private activeEventId: string | null = null;

  constructor() {
    addIcons({ add, close, imageOutline });
  }

  ionViewWillEnter(): void {
    const eventId = this.id();
    if (this.activeEventId !== null && this.activeEventId !== eventId) {
      this.screenLoad.reset();
      this.photos.set([]);
      this.visibleCount.set(GALLERY_PAGE_CHUNK_SIZE);
      this.thumbUrls.set({});
      this.thumbErrors.set({});
      this.fetchingThumbs.clear();
    }
    this.activeEventId = eventId;

    void this.initialize(eventId);

    this.stopRealtime?.();
    this.stopRealtime = this.realtime.watch(
      eventId,
      ['event_photos'],
      () => {
        void this.loadPhotos();
      },
      this.destroyRef,
      {
        isRelevantDelete: (table, id) => {
          if (!this.screenLoad.hasLoadedOnce || this.screenLoad.busy) {
            return true;
          }
          if (table === 'event_photos') {
            return this.photos().some((photo) => photo.id === id);
          }
          return true;
        },
      },
    );
  }

  ionViewWillLeave(): void {
    this.stopRealtime?.();
    this.stopRealtime = null;
  }

  async retryLoad(): Promise<void> {
    await this.initialize(this.id());
  }

  async handleRefresh(event: CustomEvent): Promise<void> {
    try {
      await this.loadPhotos();
    } finally {
      const target = event.target as HTMLIonRefresherElement | null;
      await target?.complete();
    }
  }

  private async initialize(eventId: string): Promise<void> {
    if (!this.screenLoad.hasLoadedOnce) {
      this.screenLoad.loading.set(true);
      this.screenLoad.error.set(null);
    }

    try {
      await this.eventContext.load(eventId, { force: !this.screenLoad.hasLoadedOnce });
    } catch (err: unknown) {
      if (this.id() !== eventId) {
        return;
      }
      const message = toUserError(err, 'No pudimos cargar las fotos.').message;
      if (!this.screenLoad.hasLoadedOnce) {
        this.screenLoad.error.set(message);
        this.screenLoad.loading.set(false);
      } else {
        await this.notice.show(message, 'danger');
      }
      return;
    }

    if (this.id() !== eventId) {
      return;
    }

    await this.loadPhotos();
  }

  async loadPhotos(): Promise<void> {
    const eventId = this.id();
    await this.screenLoad.run({
      fetch: () => this.photosRepo.list(eventId),
      apply: (list) => {
        this.photos.set(list);
        this.loadVisibleThumbs();
        PhotoViewerComponent.activeInstance?.syncPhotos(list);
      },
      errorMessage: (err) => toUserError(err, 'No pudimos cargar las fotos.').message,
      onReloadError: (message) => this.notice.show(message, 'danger'),
    });
  }

  loadVisibleThumbs(): void {
    const visible = this.visiblePhotos();
    for (const photo of visible) {
      const path = photo.thumbPath;
      if (this.thumbUrls()[path] || this.thumbErrors()[path] || this.fetchingThumbs.has(path)) {
        continue;
      }
      this.fetchingThumbs.add(path);
      this.photoCache
        .getUrl(path)
        .then((url) => {
          this.thumbUrls.update((m) => ({ ...m, [path]: url }));
        })
        .catch(() => {
          this.thumbErrors.update((m) => ({ ...m, [path]: true }));
        })
        .finally(() => {
          this.fetchingThumbs.delete(path);
        });
    }
  }

  async loadMore(event: CustomEvent): Promise<void> {
    const next = this.visibleCount() + GALLERY_PAGE_CHUNK_SIZE;
    this.visibleCount.set(Math.min(next, this.photos().length));
    this.loadVisibleThumbs();

    const target = event.target as HTMLIonInfiniteScrollElement | null;
    await target?.complete();
    if (this.visibleCount() >= this.photos().length && target) {
      target.disabled = true;
    }
  }

  getPhotoAriaLabel(photo: EventPhoto, index: number): string {
    const total = this.photos().length;
    const userId = this.auth.user()?.id ?? null;
    const label = uploaderLabel(photo, userId);
    return `Foto ${index + 1} de ${total}, ${label}`;
  }

  async openViewer(index: number, event?: Event): Promise<void> {
    const triggerEl = (event?.currentTarget as HTMLElement) ?? null;

    const modal = await this.modalCtrl.create({
      component: PhotoViewerComponent,
      componentProps: {
        photos: this.photos(),
        startIndex: index,
        eventId: this.id(),
      },
      cssClass: 'photo-viewer-modal',
    });

    await modal.present();
    const { data } = await modal.onDidDismiss<{ deleted?: string[] }>();

    if (triggerEl && typeof triggerEl.focus === 'function') {
      triggerEl.focus();
    }

    if (data?.deleted && data.deleted.length > 0) {
      await this.loadPhotos();
    }
  }

  async handleAddPhotoClick(): Promise<void> {
    if (!this.networkStatus.online()) {
      await this.notice.show('Sin conexión. Conéctate para subir fotos.', 'danger');
      return;
    }

    const inProgress = this.uploads().filter((u) => u.status !== 'failed').length;
    if (this.photos().length + inProgress >= PHOTO_LIMIT) {
      await this.notice.show('La galería llegó al límite de 300 fotos.', 'danger');
      return;
    }

    await this.openAddPhotoSheet();
  }

  private async openAddPhotoSheet(): Promise<void> {
    const sheet = await this.actionSheetCtrl.create({
      header: 'Agregar fotos',
      buttons: [
        {
          text: 'Tomar foto',
          handler: () => {
            void this.handleTakePhoto();
          },
        },
        {
          text: 'Elegir de la galería',
          handler: () => {
            void this.handleChooseFromGallery();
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

  async handleTakePhoto(): Promise<void> {
    const outcome = await this.photoCapture.takePhoto();
    await this.processCaptureOutcome(outcome);
  }

  async handleChooseFromGallery(): Promise<void> {
    const available = PHOTO_LIMIT - this.photos().length;
    const max = Math.min(GALLERY_PICK_LIMIT, Math.max(available, 1));
    const outcome = await this.photoCapture.chooseFromGallery(max);
    await this.processCaptureOutcome(outcome);
  }

  private async processCaptureOutcome(outcome: PhotoCaptureOutcome): Promise<void> {
    if (outcome.status === 'captured') {
      const result = await this.photoUpload.enqueue(this.id(), outcome.photos);
      await this.loadPhotos();

      if (result.uploaded > 0) {
        const msg =
          result.uploaded === 1 ? 'Foto subida' : `${result.uploaded} fotos subidas`;
        await this.notice.show(msg, 'success');
      }

      if (result.failed > 0) {
        const msg =
          result.failed === 1
            ? 'No se pudo subir la foto'
            : `No se pudieron subir ${result.failed} fotos`;
        await this.notice.show(msg, 'danger');
      }
    } else if (outcome.status === 'cancelled') {
      // No hacer nada
    } else if (
      outcome.status === 'permission-denied' ||
      outcome.status === 'permission-permanently-denied'
    ) {
      this.permissionKind.set(
        outcome.status === 'permission-permanently-denied'
          ? 'permanently-denied'
          : 'denied',
      );
      this.permissionModalOpen.set(true);
    } else if (outcome.status === 'unavailable') {
      await this.notice.show('No pudimos abrir la cámara.', 'danger');
    }
  }

  onPermissionRetry(): void {
    this.permissionModalOpen.set(false);
    void this.handleTakePhoto();
  }

  async onPermissionOpenSettings(): Promise<void> {
    const opened = await this.cameraPermission.openAppSettings();
    if (!opened) {
      await this.notice.show(
        'No pudimos abrir los ajustes. Ábrelos desde el celular.',
        'danger',
      );
    }
  }

  onPermissionChooseGallery(): void {
    this.permissionModalOpen.set(false);
    void this.handleChooseFromGallery();
  }

  async retryUpload(id: string): Promise<void> {
    const success = await this.photoUpload.retry(id);
    if (success) {
      await this.loadPhotos();
      await this.notice.show('Foto subida', 'success');
    }
  }

  dismissUpload(id: string): void {
    this.photoUpload.dismiss(id);
  }
}
