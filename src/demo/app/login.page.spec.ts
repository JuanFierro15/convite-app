import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { AuthService } from '../../app/core/auth/auth.service';
import { SupabaseService as AppSupabaseService } from '../../app/core/supabase/supabase.service';
import { DEMO_GUEST_CODE } from '../index';
import { LoginPage } from './login.page';
import { SupabaseService } from './supabase.service';

@Component({ template: '' })
class BlankPage {}

describe('Entrada de la demo', () => {
  let fixture: ComponentFixture<LoginPage>;
  let auth: AuthService;
  let router: Router;

  /** Como abrir la página: la app nueva solo conserva lo que quedó en el navegador. */
  function loadApp(): void {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: '**', component: BlankPage }]),
        { provide: AppSupabaseService, useExisting: SupabaseService },
      ],
    });
    auth = TestBed.inject(AuthService);
    router = TestBed.inject(Router);
  }

  beforeEach(() => {
    localStorage.clear();
    loadApp();
  });

  afterEach(async () => {
    await TestBed.inject(SupabaseService).client.auth.stopAutoRefresh();
    vi.restoreAllMocks();
    localStorage.clear();
    document.documentElement.removeAttribute('data-theme');
  });

  async function openPage(): Promise<void> {
    fixture = TestBed.createComponent(LoginPage);
    fixture.autoDetectChanges();
    await fixture.componentInstance.ionViewWillEnter();
    await fixture.whenStable();
  }

  const element = () => fixture.nativeElement as HTMLElement;

  function button(text: string): HTMLElement {
    const found = [...element().querySelectorAll<HTMLElement>('ion-button')].find((item) =>
      item.textContent?.includes(text),
    );
    if (!found) {
      throw new Error(`No está el botón "${text}"`);
    }
    return found;
  }

  const errorText = () => element().querySelector('[role="alert"]')?.textContent?.trim() ?? null;

  it('explica qué es y que los datos son ficticios, sin pedir nada', async () => {
    await openPage();
    expect(element().textContent).toContain('Todos los datos son ficticios.');
    expect(element().textContent).toContain('Cada visitante tiene su propia copia');
    expect(element().querySelector('input, ion-input, form')).toBeNull();
    expect(element().querySelector('img')?.getAttribute('src')).toBe(
      'assets/themes/honey-bee/app-icon.png',
    );
    expect(document.documentElement.getAttribute('data-theme')).toBe('honey-bee');
    expect(errorText()).toBeNull();
    expect(router.url).toBe('/');
  });

  it('entra como organizador con la cuenta de la demo y llega a sus eventos', async () => {
    await openPage();
    const navigate = vi.spyOn(router, 'navigateByUrl');
    button('Entrar como organizador').click();
    await vi.waitFor(() => expect(router.url).toBe('/eventos'));
    expect(auth.session()).not.toBeNull();
    expect(navigate).toHaveBeenCalledExactlyOnceWith('/eventos', { replaceUrl: true });
  });

  it('dos toques seguidos entran una sola vez', async () => {
    await openPage();
    const signIn = vi.spyOn(auth, 'signIn');
    button('Entrar como organizador').click();
    button('Entrar como organizador').click();
    await vi.waitFor(() => expect(router.url).toBe('/eventos'));
    expect(signIn).toHaveBeenCalledTimes(1);
  });

  it('mientras entra lo muestra, y si falla dice el error y deja intentar otra vez', async () => {
    await openPage();
    let fail: (reason: unknown) => void = () => undefined;
    vi.spyOn(auth, 'signIn').mockReturnValueOnce(new Promise((_, reject) => (fail = reject)));
    button('Entrar como organizador').click();
    await fixture.whenStable();
    expect(element().querySelector('ion-spinner')).not.toBeNull();
    expect(button('Entrar como organizador')).toHaveProperty('disabled', true);

    fail(new Error('No pudimos iniciar sesión.'));
    await vi.waitFor(() => expect(errorText()).toBe('No pudimos iniciar sesión.'));
    await fixture.whenStable();
    expect(element().querySelector('ion-spinner')).toBeNull();
    expect(button('Entrar como organizador')).toHaveProperty('disabled', false);
    expect(router.url).toBe('/');

    button('Entrar como organizador').click();
    await vi.waitFor(() => expect(router.url).toBe('/eventos'));
    await fixture.whenStable();
    expect(errorText()).toBeNull();
  });

  it.each([
    ['que no es un error', 'sin detalle'],
    ['con el mensaje vacío', new Error('')],
  ])('una falla %s también se dice', async (_, reason) => {
    await openPage();
    vi.spyOn(auth, 'signIn').mockRejectedValue(reason);
    button('Entrar como organizador').click();
    await vi.waitFor(() => expect(errorText()).toBe('No pudimos entrar. Inténtalo de nuevo.'));
  });

  it('al volver a la entrada ya no muestra el error de antes', async () => {
    await openPage();
    vi.spyOn(auth, 'signIn').mockRejectedValue(new Error('Falla de prueba.'));
    button('Entrar como organizador').click();
    await vi.waitFor(() => expect(errorText()).toBe('Falla de prueba.'));
    await fixture.componentInstance.ionViewWillEnter();
    await fixture.whenStable();
    expect(errorText()).toBeNull();
  });

  it('con la sesión abierta va directo a los eventos', async () => {
    await auth.signIn('organizador@convite.test', 'demo-convite');
    const signIn = vi.spyOn(auth, 'signIn');
    await openPage();
    expect(router.url).toBe('/eventos');
    expect(signIn).not.toHaveBeenCalled();
  });

  it('al recargar espera a que se lea la sesión guardada y va a los eventos', async () => {
    await auth.signIn('organizador@convite.test', 'demo-convite');
    await TestBed.inject(SupabaseService).client.auth.stopAutoRefresh();
    loadApp();
    expect(auth.ready()).toBe(false);
    await openPage();
    expect(router.url).toBe('/eventos');
  });

  it('ver como invitado abre la invitación de ejemplo sin sesión', async () => {
    await openPage();
    button('Ver como invitado').click();
    await vi.waitFor(() => expect(router.url).toBe(`/i/${DEMO_GUEST_CODE}`));
    expect(auth.session()).toBeNull();
  });
});
