import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { IonButton, IonContent, IonSpinner, ViewWillEnter } from '@ionic/angular';
import { filter, firstValueFrom } from 'rxjs';
import { APP_ICON_THEME, AuthService, ThemeService } from '../../app/core';
import { DEMO_CREDENTIALS, DEMO_GUEST_CODE } from '../index';

/** Ocupa el lugar del `LoginPage` de la app: se entra sin escribir nada. */
@Component({
  selector: 'app-login',
  templateUrl: './login.page.html',
  styleUrl: './login.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, IonButton, IonContent, IonSpinner],
})
export class LoginPage implements ViewWillEnter {
  private readonly auth = inject(AuthService);
  private readonly theme = inject(ThemeService);
  private readonly router = inject(Router);
  private readonly authReady$ = toObservable(this.auth.ready);

  readonly entering = signal<boolean>(false);
  readonly errorMessage = signal<string | null>(null);

  readonly logoSrc = this.theme.asset(APP_ICON_THEME, 'app-icon.png');
  readonly guestLink = `/i/${DEMO_GUEST_CODE}`;

  async ionViewWillEnter(): Promise<void> {
    this.theme.apply(APP_ICON_THEME);
    this.errorMessage.set(null);

    await firstValueFrom(this.authReady$.pipe(filter((ready) => ready)));

    if (this.auth.session()) {
      await this.openEvents();
    }
  }

  async enter(): Promise<void> {
    if (this.entering()) {
      return;
    }
    this.entering.set(true);
    this.errorMessage.set(null);
    try {
      await this.auth.signIn(DEMO_CREDENTIALS.email, DEMO_CREDENTIALS.password);
      await this.openEvents();
    } catch (err) {
      this.errorMessage.set(
        err instanceof Error && err.message
          ? err.message
          : 'No pudimos entrar. Inténtalo de nuevo.',
      );
    } finally {
      this.entering.set(false);
    }
  }

  private async openEvents(): Promise<void> {
    await this.router.navigateByUrl('/eventos', { replaceUrl: true });
  }
}
