import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Share } from '@capacitor/share';
import type { Mock } from 'vitest';
import { EventContextService, InvitationsRepository } from '../../app/core';
import { InvitationActionsService } from '../../app/features/invitaciones/invitation-actions.service';
import { MessageShareService as AppMessageShareService } from '../../app/features/invitaciones/message-share.service';
import { environment } from './environment.demo';
import { MessageShareService } from './message-share.service';

vi.mock('@capacitor/share', () => ({ Share: { share: vi.fn() } }));

const EVENT = {
  name: 'Fiesta de <b>Ejemplo</b>',
  starts_at: '2026-11-29T15:00:00-05:00',
  rsvp_deadline: '2026-11-24T23:59:59-05:00',
  venue_name: 'Salón Ejemplo',
  venue_address: null,
  city: 'Neiva',
  map_url: null,
};
const INVITATION = {
  id: 'inv-1',
  kind: 'group',
  group_name: '<b>Familia</b> Ejemplo',
  phone: '+573000000000' as string | null,
  code: 'ABC1234',
  batch_id: null,
};

describe('Envío de mensajes en la demo', () => {
  let actions: InvitationActionsService;
  let repository: Record<'guestLink' | 'markWhatsAppSent' | 'markReminderSent', ReturnType<typeof vi.fn>>;
  let outside: Mock<() => void>;

  beforeEach(() => {
    outside = vi.fn<() => void>();
    vi.stubGlobal('open', outside);
    vi.mocked(Share.share).mockReset().mockImplementation(async () => {
      outside();
      return {};
    });
    Object.assign(navigator, { share: outside, clipboard: { writeText: outside } });
    repository = {
      guestLink: vi.fn().mockReturnValue('https://convite.test/i/ABC1234'),
      markWhatsAppSent: vi.fn().mockResolvedValue(undefined),
      markReminderSent: vi.fn().mockResolvedValue(undefined),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: AppMessageShareService, useExisting: MessageShareService },
        { provide: EventContextService, useValue: { batches: signal([]) } },
        { provide: InvitationsRepository, useValue: repository },
      ],
    });
    actions = TestBed.inject(InvitationActionsService);
  });

  afterEach(() => {
    Object.assign(navigator, { share: undefined, clipboard: undefined });
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    document.querySelectorAll('ion-alert').forEach((alert) => alert.remove());
  });

  const alerts = () => [...document.querySelectorAll<HTMLIonAlertElement>('ion-alert')];

  /** La alerta de Ionic ya dibujada y abierta. */
  async function openAlert(): Promise<HTMLIonAlertElement> {
    await vi.waitFor(() => {
      expect(alerts()).toHaveLength(1);
      expect(alerts()[0].querySelector('.alert-message')).not.toBeNull();
      expect(alerts()[0].classList.contains('overlay-hidden')).toBe(false);
    });
    return alerts()[0];
  }

  const CLOSINGS: Record<string, (alert: HTMLIonAlertElement) => void> = {
    'el botón': (alert) => alert.querySelector<HTMLElement>('.alert-button')?.click(),
    'el fondo': (alert) =>
      alert.querySelector('ion-backdrop')?.dispatchEvent(new CustomEvent('ionBackdropTap', { bubbles: true })),
    'la tecla Escape': () =>
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })),
  };

  for (const [name, close] of Object.entries(CLOSINGS)) {
    it(`cerrar con ${name} deja la invitación enviada una sola vez`, async () => {
      const result = actions.shareWhatsApp(INVITATION, EVENT);
      const alert = await openAlert();
      expect(repository.markWhatsAppSent).not.toHaveBeenCalled();
      close(alert);
      await expect(result).resolves.toEqual({ opened: true, marked: true });
      expect(repository.markWhatsAppSent).toHaveBeenCalledExactlyOnceWith('inv-1');
      expect(repository.markReminderSent).not.toHaveBeenCalled();
      expect(outside).not.toHaveBeenCalled();
    });
  }

  it('muestra el mensaje completo como texto, con sus saltos de línea', async () => {
    const result = actions.shareWhatsApp(INVITATION, EVENT);
    const alert = await openAlert();
    const message = alert.querySelector('.alert-message');
    expect(message?.textContent).toBe(actions.whatsAppMessage(INVITATION, EVENT));
    expect(message?.textContent).toContain('<b>Familia</b> Ejemplo.\n\nLos invitamos');
    expect(message?.querySelector('b')).toBeNull();
    // Los estilos de la franja le conservan los saltos de línea a esta clase.
    expect(alert.classList.contains('demo-message')).toBe(true);
    const explanation = alert.querySelector('.alert-head')?.textContent;
    expect(explanation).toContain('En la app real se abre WhatsApp con este texto.');
    expect(explanation).toContain(environment.guestLinkNote);
    CLOSINGS['el botón'](alert);
    await result;
  });

  it('un recordatorio muestra su propio texto y queda como recordatorio enviado', async () => {
    const result = actions.shareReminder(INVITATION, EVENT);
    const alert = await openAlert();
    expect(alert.querySelector('.alert-message')?.textContent).toBe(
      actions.reminderMessage(INVITATION, EVENT),
    );
    CLOSINGS['el fondo'](alert);
    await expect(result).resolves.toEqual({ opened: true, marked: true });
    expect(repository.markReminderSent).toHaveBeenCalledExactlyOnceWith('inv-1');
    expect(repository.markWhatsAppSent).not.toHaveBeenCalled();
  });

  it('sin teléfono tampoco sale de la demo', async () => {
    const result = actions.shareWhatsApp({ ...INVITATION, phone: null }, EVENT);
    CLOSINGS['el botón'](await openAlert());
    await expect(result).resolves.toEqual({ opened: true, marked: true });
    expect(outside).not.toHaveBeenCalled();
  });

  it('dos toques seguidos abren una alerta y marcan una vez; después se puede enviar otra', async () => {
    const first = actions.shareWhatsApp(INVITATION, EVENT);
    await expect(actions.shareWhatsApp(INVITATION, EVENT)).resolves.toEqual({
      opened: false,
      marked: false,
    });
    CLOSINGS['el botón'](await openAlert());
    await first;
    expect(repository.markWhatsAppSent).toHaveBeenCalledTimes(1);

    const last = actions.shareWhatsApp({ ...INVITATION, id: 'inv-2' }, EVENT);
    CLOSINGS['el botón'](await openAlert());
    await last;
    expect(repository.markWhatsAppSent).toHaveBeenLastCalledWith('inv-2');
  });

  it('recibe lo mismo que el servicio de la app: si no, la demo no compila', () => {
    expectTypeOf<MessageShareService['deliver']>().toEqualTypeOf<
      AppMessageShareService['deliver']
    >();
  });
});
