import { Location } from '@angular/common';
import { Component, ViewEncapsulation, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { AlertController, IonApp, IonRouterOutlet } from '@ionic/angular';
import { filter, map } from 'rxjs';
import { ArrivalStoreService, ArrivalSyncService, NoticeService } from '../../app/core';
import { ConnectionBannerComponent } from '../../app/shared';
import { DEMO_GUEST_CODE } from '../index';
import { DEMO_SERVER } from './demo-runtime';

const isGuestUrl = (url: string): boolean => url.startsWith('/i/');

/** Ocupa el lugar del `AppComponent` de la app: la misma raíz, con la franja de la demo arriba. */
@Component({
  selector: 'app-root',
  templateUrl: './app.component.html',
  styleUrl: './app.component.scss',
  // Los estilos también ubican lo que Ionic agrega después dentro de `ion-app`.
  encapsulation: ViewEncapsulation.None,
  imports: [IonApp, IonRouterOutlet, RouterLink, ConnectionBannerComponent],
})
export class AppComponent {
  private readonly arrivalSync = inject(ArrivalSyncService);
  private readonly arrivalStore = inject(ArrivalStoreService);
  private readonly alertController = inject(AlertController);
  private readonly notice = inject(NoticeService);
  private readonly server = inject(DEMO_SERVER);

  readonly guestLink = `/i/${DEMO_GUEST_CODE}`;

  readonly guestView = toSignal(
    inject(Router).events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map((event) => isGuestUrl(event.urlAfterRedirects)),
    ),
    { initialValue: isGuestUrl(inject(Location).path()) },
  );

  private restarting = false;

  constructor() {
    this.arrivalSync.start();
  }

  async restart(): Promise<void> {
    if (this.restarting) {
      return;
    }
    this.restarting = true;
    try {
      if (await this.confirmRestart()) {
        await this.resetData();
      }
    } finally {
      this.restarting = false;
    }
  }

  private async confirmRestart(): Promise<boolean> {
    const alert = await this.alertController.create({
      header: '¿Reiniciar la demo?',
      message:
        'Se pierde todo lo que cambiaste: eventos, invitaciones, respuestas, regalos, gastos, tareas y llegadas. Vuelven los datos iniciales.',
      cssClass: 'convite-alert',
      buttons: [
        { text: 'Cancelar', role: 'cancel', cssClass: 'convite-alert__cancel' },
        { text: 'Reiniciar', role: 'destructive', cssClass: 'convite-alert__confirm' },
      ],
    });
    await alert.present();
    const { role } = await alert.onDidDismiss();
    return role === 'destructive';
  }

  private async resetData(): Promise<void> {
    try {
      this.server.reset();
    } catch {
      await this.notice.show(
        'No pudimos reiniciar la demo: este navegador no tiene espacio. Tus cambios siguen guardados.',
        'danger',
        { duration: 5000 },
      );
      return;
    }
    await this.arrivalStore.clearAll();
    // Recargar descarta lo que las pantallas abiertas todavía muestran.
    location.assign('/eventos');
  }
}
