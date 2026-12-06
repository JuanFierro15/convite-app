import { Injectable, inject } from '@angular/core';
import { ToastController } from '@ionic/angular';

export type NoticeColor = 'primary' | 'success' | 'warning' | 'danger' | 'medium';

export interface NoticeOptions {
  duration?: number;
  positionAnchor?: string;
  cssClass?: string;
}

const DEFAULT_DURATION_MS = 3000;

@Injectable({ providedIn: 'root' })
export class NoticeService {
  private readonly toastController = inject(ToastController);

  async show(
    message: string,
    color: NoticeColor = 'primary',
    options?: NoticeOptions,
  ): Promise<void> {
    const toast = await this.toastController.create({
      message,
      color,
      duration: options?.duration ?? DEFAULT_DURATION_MS,
      position: 'bottom',
      ...(options?.positionAnchor ? { positionAnchor: options.positionAnchor } : {}),
      ...(options?.cssClass ? { cssClass: options.cssClass } : {}),
    });
    await toast.present();
  }
}
