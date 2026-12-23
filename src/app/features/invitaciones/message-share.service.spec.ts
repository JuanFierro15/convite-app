import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Capacitor } from '@capacitor/core';
import { Share } from '@capacitor/share';
import { ToastController } from '@ionic/angular';
import { EventContextService, InvitationsRepository } from '../../core';
import { InvitationActionsService } from './invitation-actions.service';
import { MessageShareService } from './message-share.service';

vi.mock('@capacitor/share', () => ({ Share: { share: vi.fn() } }));

const PHONE = '+573000000000';
const TITLE = 'Fiesta de Ejemplo';
const TEXT = 'Hola, familia Ejemplo.\n\nLos invitamos & esperamos';

const nativeShare = vi.mocked(Share.share);

describe('MessageShareService', () => {
  let service: MessageShareService;
  let open: ReturnType<typeof vi.fn>;
  let share: ReturnType<typeof vi.fn>;
  let writeText: ReturnType<typeof vi.fn>;
  let toast: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    open = vi.fn();
    share = vi.fn().mockResolvedValue(undefined);
    writeText = vi.fn().mockResolvedValue(undefined);
    toast = vi.fn().mockResolvedValue({ present: vi.fn().mockResolvedValue(undefined) });
    vi.stubGlobal('open', open);
    vi.stubGlobal('navigator', { share, clipboard: { writeText } });
    nativeShare.mockReset().mockResolvedValue({});
    TestBed.configureTestingModule({
      providers: [{ provide: ToastController, useValue: { create: toast } }],
    });
    service = TestBed.inject(MessageShareService);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const useNative = () => vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
  const removeShareMenu = () => vi.stubGlobal('navigator', { clipboard: { writeText } });

  it('con teléfono abre el chat en WhatsApp antes de cualquier espera', async () => {
    const result = service.deliver(PHONE, TITLE, TEXT);
    // Después de una espera, el navegador bloquea la ventana.
    expect(open).toHaveBeenCalledExactlyOnceWith(
      `https://wa.me/573000000000?text=${encodeURIComponent(TEXT)}`,
      '_blank',
    );
    await expect(result).resolves.toBe(true);
    expect(share).not.toHaveBeenCalled();
    expect(toast).not.toHaveBeenCalled();
  });

  it('en el celular, sin teléfono, usa la hoja de compartir de Android', async () => {
    useNative();
    await expect(service.deliver(null, TITLE, TEXT)).resolves.toBe(true);
    expect(nativeShare).toHaveBeenCalledExactlyOnceWith({ title: TITLE, text: TEXT });
    expect(open).not.toHaveBeenCalled();
    expect(share).not.toHaveBeenCalled();
  });

  it('cerrar la hoja de Android sin elegir una app no cuenta como envío', async () => {
    useNative();
    nativeShare.mockRejectedValue(new Error('Share canceled'));
    await expect(service.deliver(null, TITLE, TEXT)).resolves.toBe(false);
    expect(share).not.toHaveBeenCalled();
    expect(writeText).not.toHaveBeenCalled();
    expect(toast).not.toHaveBeenCalled();
  });

  it('en el navegador, sin teléfono, usa el menú de compartir', async () => {
    await expect(service.deliver(null, TITLE, TEXT)).resolves.toBe(true);
    expect(share).toHaveBeenCalledExactlyOnceWith({ title: TITLE, text: TEXT });
    expect(nativeShare).not.toHaveBeenCalled();
    expect(writeText).not.toHaveBeenCalled();
  });

  it('cancelar el menú del navegador no cuenta como envío ni copia el mensaje', async () => {
    share.mockRejectedValue(new DOMException('Cancelado', 'AbortError'));
    await expect(service.deliver(null, TITLE, TEXT)).resolves.toBe(false);
    expect(writeText).not.toHaveBeenCalled();
    expect(toast).not.toHaveBeenCalled();
  });

  it('sin menú de compartir copia el mensaje y lo avisa junto al ancla', async () => {
    removeShareMenu();
    await expect(service.deliver(null, TITLE, TEXT, 'pie')).resolves.toBe(false);
    expect(writeText).toHaveBeenCalledExactlyOnceWith(TEXT);
    expect(toast).toHaveBeenCalledExactlyOnceWith({
      message: 'Copiamos el mensaje para que lo compartas.',
      color: 'primary',
      duration: 3000,
      position: 'bottom',
      positionAnchor: 'pie',
    });
  });

  it('sin ancla, el aviso va abajo de la pantalla', async () => {
    removeShareMenu();
    await service.deliver(null, TITLE, TEXT);
    expect(toast.mock.calls[0][0]).not.toHaveProperty('positionAnchor');
  });

  it('si no se puede copiar, muestra un error junto al ancla', async () => {
    removeShareMenu();
    writeText.mockRejectedValue(new DOMException('Write permission denied', 'NotAllowedError'));
    await expect(service.deliver(null, TITLE, TEXT, 'pie')).resolves.toBe(false);
    expect(toast).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        message: 'No pudimos completar la acción. Inténtalo de nuevo.',
        color: 'danger',
        positionAnchor: 'pie',
      }),
    );
  });
});

describe('InvitationActionsService con un mensaje entregado', () => {
  const invitation = {
    id: 'inv-1',
    kind: 'group',
    group_name: 'Familia Ejemplo',
    phone: PHONE,
    code: 'ABC1234',
    batch_id: null,
  };
  const event = {
    name: TITLE,
    starts_at: '2026-11-29T15:00:00-05:00',
    rsvp_deadline: '2026-11-24T23:59:59-05:00',
    venue_name: null,
    venue_address: null,
    city: null,
    map_url: null,
  };
  const mark = vi.fn<() => Promise<void>>();
  const toast = vi.fn();
  let actions: InvitationActionsService;

  beforeEach(() => {
    mark.mockReset().mockResolvedValue(undefined);
    toast.mockReset().mockResolvedValue({ present: async () => undefined });
    TestBed.configureTestingModule({
      providers: [
        { provide: MessageShareService, useValue: { deliver: async () => true } },
        { provide: EventContextService, useValue: { batches: signal([]) } },
        {
          provide: InvitationsRepository,
          useValue: {
            guestLink: () => 'https://convite.test/i/ABC1234',
            markWhatsAppSent: mark,
            markReminderSent: mark,
          },
        },
        { provide: ToastController, useValue: { create: toast } },
      ],
    });
    actions = TestBed.inject(InvitationActionsService);
  });

  const SENDS = {
    'una invitación': () => actions.shareWhatsApp(invitation, event),
    'un recordatorio': () => actions.shareReminder(invitation, event),
  };
  for (const [name, send] of Object.entries(SENDS)) {
    it(`si ${name} se marcó bien, no sale ningún aviso`, async () => {
      await expect(send()).resolves.toEqual({ opened: true, marked: true });
      expect(mark).toHaveBeenCalledExactlyOnceWith('inv-1');
      expect(toast).not.toHaveBeenCalled();
    });

    it(`si ${name} no se pudo marcar, sale un solo aviso`, async () => {
      mark.mockRejectedValue(new Error('sin red'));
      await expect(send()).resolves.toEqual({ opened: true, marked: false });
      expect(toast).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ color: 'warning' }));
    });
  }
});
