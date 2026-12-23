import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { AlertController, ToastController } from '@ionic/angular';
import { ArrivalSnapshot, ArrivalStoreService, ArrivalSyncService, AuthService } from '../../app/core';
import { SupabaseService as AppSupabaseService } from '../../app/core/supabase/supabase.service';
import { DEMO_CREDENTIALS, DEMO_GUEST_CODE } from '../index';
import { AppComponent } from './app.component';
import { SupabaseService } from './supabase.service';

const COPY_KEY = 'convite.demo';
const STRIP_TEXT = 'Demo con datos ficticios. Se reinicia cada día.';

@Component({ template: '' })
class BlankPage {}

describe('Raíz de la demo', () => {
  let fixture: ComponentFixture<AppComponent>;
  let answers: (string | undefined)[];
  let alert: ReturnType<typeof vi.fn>;
  let toast: ReturnType<typeof vi.fn>;
  let assign: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    localStorage.clear();
    answers = [];
    assign = vi.fn();
    alert = vi.fn(async () => ({
      present: async () => undefined,
      onDidDismiss: async () => ({ role: answers.shift() }),
    }));
    toast = vi.fn().mockResolvedValue({ present: vi.fn().mockResolvedValue(undefined) });
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: '**', component: BlankPage }]),
        { provide: AppSupabaseService, useExisting: SupabaseService },
        { provide: AlertController, useValue: { create: alert } },
        { provide: ToastController, useValue: { create: toast } },
      ],
    });
  });

  afterEach(async () => {
    TestBed.inject(ArrivalSyncService).stop();
    await TestBed.inject(SupabaseService).client.auth.stopAutoRefresh();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    localStorage.clear();
    history.replaceState(null, '', '/');
  });

  async function openAt(url: string): Promise<void> {
    await TestBed.inject(Router).navigateByUrl(url);
    fixture = TestBed.createComponent(AppComponent);
    fixture.autoDetectChanges();
    await fixture.whenStable();
  }

  const element = () => fixture.nativeElement as HTMLElement;
  const actions = () => [...element().querySelectorAll<HTMLElement>('.demo-strip__actions > *')];
  const labels = () => actions().map((action) => action.textContent?.trim());

  it('sincroniza las llegadas, como la raíz de la app', async () => {
    const start = vi.spyOn(TestBed.inject(ArrivalSyncService), 'start');
    await openAt('/eventos');
    expect(start).toHaveBeenCalledTimes(1);
    expect(element().querySelector('ion-app > app-connection-banner')).not.toBeNull();
    expect(element().querySelector('ion-app > ion-router-outlet')).not.toBeNull();
  });

  describe('franja', () => {
    for (const url of ['/', '/login', '/eventos', '/eventos/uno/invitaciones/envio']) {
      it(`en ${url} ofrece ver como invitado, en otra pestaña`, async () => {
        await openAt(url);
        expect(element().querySelector('.demo-strip__text')?.textContent).toBe(STRIP_TEXT);
        expect(labels()).toEqual(['Reiniciar', 'Ver como invitado']);
        const [, link] = actions();
        expect(link.getAttribute('href')).toBe(`/i/${DEMO_GUEST_CODE}`);
        expect(link.getAttribute('target')).toBe('_blank');
      });
    }

    for (const url of [`/i/${DEMO_GUEST_CODE}`, `/i/${DEMO_GUEST_CODE}/regalos`]) {
      it(`en ${url} ofrece ver como organizador`, async () => {
        await openAt(url);
        expect(element().querySelector('.demo-strip__text')?.textContent).toBe(STRIP_TEXT);
        expect(labels()).toEqual(['Reiniciar', 'Ver como organizador']);
      });
    }

    it('cambia al navegar entre las dos vistas sin recargar', async () => {
      await openAt(`/i/${DEMO_GUEST_CODE}`);
      const router = TestBed.inject(Router);
      actions()[1].click();
      await vi.waitFor(() => expect(router.url).toBe('/eventos'));
      await fixture.whenStable();
      expect(labels()).toEqual(['Reiniciar', 'Ver como invitado']);
      await router.navigateByUrl(`/i/${DEMO_GUEST_CODE}`);
      await fixture.whenStable();
      expect(labels()).toEqual(['Reiniciar', 'Ver como organizador']);
    });

    it('va antes de ion-app, que se queda con el resto del alto', async () => {
      await openAt('/eventos');
      const app = element().querySelector<HTMLElement>('ion-app');
      expect([...element().children].map((child) => child.localName)).toEqual(['section', 'ion-app']);
      expect(getComputedStyle(app as HTMLElement)).toMatchObject({
        position: 'relative',
        flexGrow: '1',
        minHeight: '0px',
      });
      expect(app?.querySelector('.demo-strip')).toBeNull();
    });

    it('sus botones miden al menos 44 px de alto y bajan de línea si no caben', async () => {
      await openAt('/eventos');
      for (const action of actions()) {
        expect(getComputedStyle(action).minHeight).toBe('44px');
      }
      for (const selector of ['.demo-strip', '.demo-strip__actions']) {
        const row = element().querySelector(selector) as HTMLElement;
        expect(getComputedStyle(row).flexWrap).toBe('wrap');
      }
    });

    it('ubica dentro de ion-app lo que Ionic calcula para la pantalla completa', async () => {
      await openAt('/eventos');
      const app = element().querySelector('ion-app') as HTMLElement;
      const variable = (tag: string, name: string) => {
        const overlay = app.appendChild(document.createElement(tag));
        return getComputedStyle(overlay).getPropertyValue(name).replaceAll(' ', '');
      };
      expect(variable('ion-popover', '--offset-y')).toBe('calc(100%-100dvh)');
      expect(variable('ion-alert', '--max-height')).toBe('min(100%-48px,560px)');
    });

    it('la franja ya libra la barra de estado; el aviso de conexión sigue bajando el contenido', async () => {
      await openAt('/eventos');
      const app = element().querySelector('ion-app') as HTMLElement;
      const top = () =>
        getComputedStyle(app).getPropertyValue('--ion-safe-area-top').replaceAll(' ', '');
      expect(top()).toBe('0px');
      expect(getComputedStyle(app).getPropertyValue('--safe-area-inset-top').trim()).toBe('0px');
      const root = document.documentElement;
      root.classList.add('connection-banner-active');
      expect(top()).toBe('var(--convite-banner-height,0px)');
      root.classList.remove('connection-banner-active');
    });

    it('conserva los saltos de línea del mensaje de WhatsApp', async () => {
      await openAt('/eventos');
      const box = document.createElement('div');
      box.className = 'demo-message';
      box.innerHTML = '<div class="alert-message"></div>';
      element().append(box);
      expect(getComputedStyle(box.firstElementChild as Element).whiteSpace).toBe('pre-line');
    });
  });

  describe('reiniciar', () => {
    let store: ArrivalStoreService;

    beforeEach(async () => {
      await openAt('/eventos');
      await TestBed.inject(AuthService).signIn(DEMO_CREDENTIALS.email, DEMO_CREDENTIALS.password);
      store = TestBed.inject(ArrivalStoreService);
      await change();
      vi.stubGlobal('location', { assign });
    });

    /** Deja un evento cambiado y una lista de llegadas guardada. */
    async function change(): Promise<void> {
      const { client } = TestBed.inject(SupabaseService);
      const { data } = await client.from('events').select('*').order('starts_at');
      const last = data?.at(-1)?.id ?? '';
      const { error } = await client
        .from('events')
        .update({ name: 'Cambiado' })
        .eq('id', last)
        .select()
        .single();
      expect(error).toBeNull();
      await store.mutate(last, () => ({
        snapshot: { version: 1, eventId: last, invitations: [] } as unknown as ArrivalSnapshot,
        result: undefined,
      }));
      await expectChanged();
    }

    const isChanged = () => localStorage.getItem(COPY_KEY)?.includes('Cambiado');

    async function expectChanged(): Promise<void> {
      expect(isChanged()).toBe(true);
      await expect(store.listSnapshots()).resolves.toHaveLength(1);
    }

    async function restart(answer?: string): Promise<void> {
      answers.push(answer);
      await fixture.componentInstance.restart();
    }

    it('el botón pide confirmación y dice qué se pierde', async () => {
      answers.push('cancel');
      actions()[0].click();
      await vi.waitFor(() => expect(alert).toHaveBeenCalledTimes(1));
      const [{ header, message, buttons }] = alert.mock.calls[0];
      expect(header).toBe('¿Reiniciar la demo?');
      expect(message).toContain('Se pierde todo lo que cambiaste');
      expect(buttons.map(({ role }: { role: string }) => role)).toEqual(['cancel', 'destructive']);
    });

    for (const role of ['cancel', 'backdrop', undefined]) {
      it(`cerrar la confirmación con ${role} no cambia nada`, async () => {
        const before = localStorage.getItem(COPY_KEY);
        await restart(role);
        expect(localStorage.getItem(COPY_KEY)).toBe(before);
        await expectChanged();
        expect(assign).not.toHaveBeenCalled();
      });
    }

    it('confirmar vuelve a los datos iniciales, borra las listas y recarga con la sesión abierta', async () => {
      await restart('destructive');
      expect(isChanged()).toBe(false);
      await expect(store.listSnapshots()).resolves.toEqual([]);
      expect(assign).toHaveBeenCalledExactlyOnceWith('/eventos');
      const { data } = await TestBed.inject(SupabaseService).client.auth.getSession();
      expect(data.session?.user.email).toBe(DEMO_CREDENTIALS.email);
      expect(Object.keys(localStorage).some((key) => key.includes('auth-token'))).toBe(true);
      expect(toast).not.toHaveBeenCalled();
    });

    it('recarga solo cuando ya no quedan listas', async () => {
      const events: string[] = [];
      vi.spyOn(store, 'clearAll').mockImplementation(async () => {
        await Promise.resolve();
        events.push('listas borradas');
      });
      assign.mockImplementation(() => events.push('recarga'));
      await restart('destructive');
      expect(events).toEqual(['listas borradas', 'recarga']);
    });

    it('se puede repetir', async () => {
      await restart('destructive');
      await change();
      await restart('destructive');
      expect(isChanged()).toBe(false);
      await expect(store.listSnapshots()).resolves.toEqual([]);
      expect(assign).toHaveBeenCalledTimes(2);
    });

    it('dos toques seguidos piden una sola confirmación', async () => {
      await Promise.all([restart('cancel'), restart('cancel')]);
      expect(alert).toHaveBeenCalledTimes(1);
    });

    it('sin espacio lo dice, no recarga ni borra nada, y después se puede repetir', async () => {
      const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new DOMException('Sin espacio', 'QuotaExceededError');
      });
      await restart('destructive');
      expect(toast).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          message: expect.stringContaining('No pudimos reiniciar la demo'),
          color: 'danger',
          duration: 5000,
        }),
      );
      expect(assign).not.toHaveBeenCalled();
      await expectChanged();

      full.mockRestore();
      await restart('destructive');
      expect(isChanged()).toBe(false);
      expect(assign).toHaveBeenCalledTimes(1);
    });
  });
});
