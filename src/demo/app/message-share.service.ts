import { Injectable, inject } from '@angular/core';
import { AlertController } from '@ionic/angular';
import { environment } from './environment.demo';

/** Ocupa el lugar del `MessageShareService` de la app: muestra el mensaje en vez de enviarlo. */
@Injectable({ providedIn: 'root' })
export class MessageShareService {
  private readonly alertController = inject(AlertController);
  private showing = false;

  /** Cerrar la alerta, de cualquier forma, cuenta como haber enviado el mensaje. */
  async deliver(
    _phone: string | null,
    _title: string,
    text: string,
    _toastAnchor?: string,
  ): Promise<boolean> {
    // Dos toques seguidos abrirían dos alertas y marcarían dos veces.
    if (this.showing) {
      return false;
    }
    this.showing = true;
    try {
      const alert = await this.alertController.create({
        header: 'Mensaje de WhatsApp',
        subHeader: `En la app real se abre WhatsApp con este texto. ${environment.guestLinkNote}`,
        message: text,
        cssClass: ['convite-alert', 'demo-message'],
        buttons: [{ text: 'Entendido', role: 'cancel', cssClass: 'convite-alert__confirm' }],
      });
      await alert.present();
      await alert.onDidDismiss();
      return true;
    } finally {
      this.showing = false;
    }
  }
}
