import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AlertController, ToastController } from '@ionic/angular';
import {
  EventContextService,
  InvitationBatchRow,
  InvitationsRepository,
  UserError,
} from '../../core';
import { InvitationActionsService } from './invitation-actions.service';

describe('InvitationActionsService', () => {
  let service: InvitationActionsService;
  let mockEventContext: {
    batches: ReturnType<typeof signal<InvitationBatchRow[]>>;
  };
  let mockInvitationsRepo: {
    guestLink: ReturnType<typeof vi.fn>;
    remove: ReturnType<typeof vi.fn>;
    markWhatsAppSent: ReturnType<typeof vi.fn>;
    markReminderSent: ReturnType<typeof vi.fn>;
  };
  let mockAlertController: { create: ReturnType<typeof vi.fn> };
  let mockToastController: { create: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    mockEventContext = {
      batches: signal<InvitationBatchRow[]>([]),
    };
    mockInvitationsRepo = {
      guestLink: vi.fn().mockReturnValue('https://convite.test/i/ABC1234'),
      remove: vi.fn().mockResolvedValue(undefined),
      markWhatsAppSent: vi.fn().mockResolvedValue(undefined),
      markReminderSent: vi.fn().mockResolvedValue(undefined),
    };
    mockAlertController = {
      create: vi.fn(),
    };
    mockToastController = {
      create: vi.fn().mockResolvedValue({
        present: vi.fn().mockResolvedValue(undefined),
      }),
    };

    TestBed.configureTestingModule({
      providers: [
        InvitationActionsService,
        { provide: EventContextService, useValue: mockEventContext },
        { provide: InvitationsRepository, useValue: mockInvitationsRepo },
        { provide: AlertController, useValue: mockAlertController },
        { provide: ToastController, useValue: mockToastController },
      ],
    });

    service = TestBed.inject(InvitationActionsService);
  });

  it('generates message with whatsAppMessage', () => {
    const msg = service.whatsAppMessage(
      {
        kind: 'individual',
        group_name: 'Persona Ejemplo',
        code: 'ABC1234',
        batch_id: null,
      },
      {
        name: 'Celebración Familiar',
        starts_at: '2026-11-29T15:00:00-05:00',
        rsvp_deadline: '2026-11-24T23:59:59-05:00',
      },
    );

    expect(msg).toContain('Hola, Persona Ejemplo.\n\nTe invitamos al *');
    expect(msg).toContain('https://convite.test/i/ABC1234');
  });

  describe('tandas de invitaciones', () => {
    const batchSecond: InvitationBatchRow = {
      id: 'batch-2',
      event_id: 'evt-1',
      name: 'Segunda tanda',
      rsvp_deadline: '2026-11-18T23:59:59-05:00',
      created_at: '2026-10-02T00:00:00-05:00',
    };
    const batchLast: InvitationBatchRow = {
      id: 'batch-3',
      event_id: 'evt-1',
      name: 'Última tanda',
      rsvp_deadline: '2026-11-26T23:59:59-05:00',
      created_at: '2026-10-03T00:00:00-05:00',
    };
    const event = {
      name: 'Celebración Familiar',
      starts_at: '2026-11-29T15:00:00-05:00',
      rsvp_deadline: '2026-11-10T23:59:59-05:00',
    };

    beforeEach(() => {
      mockEventContext.batches.set([batchSecond, batchLast]);
    });

    it('usa la fecha del evento cuando la invitación es de la primera tanda (batch_id null)', () => {
      const msg = service.whatsAppMessage(
        {
          kind: 'group',
          group_name: 'Familia Ejemplo',
          code: 'FIRST01',
          batch_id: null,
        },
        event,
      );

      expect(msg).toContain('hasta el 10 de noviembre en este enlace:');
    });

    it('usa la fecha límite de la segunda tanda en whatsAppMessage y shareWhatsApp', async () => {
      const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);

      const msg = service.whatsAppMessage(
        {
          kind: 'individual',
          group_name: 'Persona Segunda',
          code: 'SEC0002',
          batch_id: batchSecond.id,
        },
        event,
      );
      expect(msg).toContain('hasta el 18 de noviembre en este enlace:');

      await service.shareWhatsApp(
        {
          id: 'inv-b2',
          kind: 'individual',
          group_name: 'Persona Segunda',
          phone: '+573000000001',
          code: 'SEC0002',
          batch_id: batchSecond.id,
        },
        event,
      );

      const openedUrl = openSpy.mock.calls[0][0] as string;
      expect(decodeURIComponent(openedUrl)).toContain('hasta el 18 de noviembre en este enlace:');
      openSpy.mockRestore();
    });

    it('usa la fecha límite de la última tanda cuando batch_id corresponde a la última tanda', () => {
      const msg = service.whatsAppMessage(
        {
          kind: 'group',
          group_name: 'Familia Última',
          code: 'LAST003',
          batch_id: batchLast.id,
        },
        event,
      );

      expect(msg).toContain('hasta el 26 de noviembre en este enlace:');
    });

    it('usa la fecha del evento cuando el batch_id ya no existe en las tandas del evento', () => {
      const msg = service.whatsAppMessage(
        {
          kind: 'group',
          group_name: 'Familia Borrada',
          code: 'GONE004',
          batch_id: 'batch-deleted',
        },
        event,
      );

      expect(msg).toContain('hasta el 10 de noviembre en este enlace:');
    });
  });

  it('shares message with individual wording when kind is individual and marks as sent', async () => {
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);

    const result = await service.shareWhatsApp(
      {
        id: 'inv-1',
        kind: 'individual',
        group_name: 'Persona Ejemplo',
        phone: '+573001234567',
        code: 'ABC1234',
        batch_id: null,
      },
      {
        name: 'Celebración Familiar',
        starts_at: '2026-11-29T15:00:00-05:00',
        rsvp_deadline: '2026-11-24T23:59:59-05:00',
      },
    );

    expect(result).toEqual({ opened: true, marked: true });
    expect(openSpy).toHaveBeenCalled();
    const openedUrl = openSpy.mock.calls[0][0] as string;
    expect(openedUrl).toContain('wa.me/573001234567');
    expect(decodeURIComponent(openedUrl)).toContain('Hola, Persona Ejemplo.\n\nTe invitamos al *');
    expect(mockInvitationsRepo.markWhatsAppSent).toHaveBeenCalledWith('inv-1');
    openSpy.mockRestore();
  });

  it('shares message with group wording when kind is group and marks as sent', async () => {
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);

    const result = await service.shareWhatsApp(
      {
        id: 'inv-2',
        kind: 'group',
        group_name: 'Familia Ejemplo',
        phone: '+573001234567',
        code: 'ABC1234',
        batch_id: null,
      },
      {
        name: 'Celebración Familiar',
        starts_at: '2026-11-29T15:00:00-05:00',
        rsvp_deadline: '2026-11-24T23:59:59-05:00',
      },
    );

    expect(result).toEqual({ opened: true, marked: true });
    expect(openSpy).toHaveBeenCalled();
    const openedUrl = openSpy.mock.calls[0][0] as string;
    expect(openedUrl).toContain('wa.me/573001234567');
    expect(decodeURIComponent(openedUrl)).toContain('Hola, familia Ejemplo.\n\nLos invitamos al *');
    expect(mockInvitationsRepo.markWhatsAppSent).toHaveBeenCalledWith('inv-2');
    openSpy.mockRestore();
  });

  it('returns false and does not mark when copied to clipboard (no phone, no share api)', async () => {
    const writeTextSpy = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, {
      clipboard: {
        writeText: writeTextSpy,
      },
      share: undefined,
    });

    const result = await service.shareWhatsApp(
      {
        id: 'inv-sin-tel',
        kind: 'group',
        group_name: 'Sin Teléfono',
        phone: null,
        code: 'ABC1234',
        batch_id: null,
      },
      {
        name: 'Celebración Familiar',
        starts_at: '2026-11-29T15:00:00-05:00',
        rsvp_deadline: '2026-11-24T23:59:59-05:00',
      },
    );

    expect(result).toEqual({ opened: false, marked: false });
    expect(writeTextSpy).toHaveBeenCalled();
    expect(mockInvitationsRepo.markWhatsAppSent).not.toHaveBeenCalled();
    expect(mockToastController.create).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'Copiamos el mensaje para que lo compartas.',
        color: 'primary',
      }),
    );
  });

  it('shows warning toast and returns { opened: true, marked: false } if markWhatsAppSent fails by default', async () => {
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);
    mockInvitationsRepo.markWhatsAppSent.mockRejectedValue(new Error('Network error'));

    const result = await service.shareWhatsApp(
      {
        id: 'inv-err',
        kind: 'individual',
        group_name: 'Prueba Error',
        phone: '+573001234567',
        code: 'ABC1234',
        batch_id: null,
      },
      {
        name: 'Celebración Familiar',
        starts_at: '2026-11-29T15:00:00-05:00',
        rsvp_deadline: '2026-11-24T23:59:59-05:00',
      },
    );

    expect(result).toEqual({ opened: true, marked: false });
    expect(mockToastController.create).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'Se abrió WhatsApp, pero no pudimos marcar la invitación como enviada.',
        color: 'warning',
      }),
    );
    openSpy.mockRestore();
  });

  it('does not show warning toast when notifyMarkFailure is false and mark fails', async () => {
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);
    mockInvitationsRepo.markWhatsAppSent.mockRejectedValue(new Error('Network error'));

    const result = await service.shareWhatsApp(
      {
        id: 'inv-err-silent',
        kind: 'individual',
        group_name: 'Prueba Silenciosa',
        phone: '+573001234567',
        code: 'ABC1234',
        batch_id: null,
      },
      {
        name: 'Celebración Familiar',
        starts_at: '2026-11-29T15:00:00-05:00',
        rsvp_deadline: '2026-11-24T23:59:59-05:00',
      },
      { notifyMarkFailure: false },
    );

    expect(result).toEqual({ opened: true, marked: false });
    expect(mockToastController.create).not.toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'Se abrió WhatsApp, pero no pudimos marcar la invitación como enviada.',
      }),
    );
    openSpy.mockRestore();
  });

  it('passes toastAnchor to warning toast when notifyMarkFailure is true and mark fails', async () => {
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);
    mockInvitationsRepo.markWhatsAppSent.mockRejectedValue(new Error('Network error'));

    await service.shareWhatsApp(
      {
        id: 'inv-err-anchor',
        kind: 'individual',
        group_name: 'Prueba Con Ancla',
        phone: '+573001234567',
        code: 'ABC1234',
        batch_id: null,
      },
      {
        name: 'Celebración Familiar',
        starts_at: '2026-11-29T15:00:00-05:00',
        rsvp_deadline: '2026-11-24T23:59:59-05:00',
      },
      { toastAnchor: 'invitation-send-footer' },
    );

    expect(mockToastController.create).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'Se abrió WhatsApp, pero no pudimos marcar la invitación como enviada.',
        color: 'warning',
        positionAnchor: 'invitation-send-footer',
      }),
    );
    openSpy.mockRestore();
  });

  describe('showToast y showError', () => {
    it('creates toast with positionAnchor when positionAnchor is provided to showToast', async () => {
      await service.showToast('Mensaje de prueba', 'primary', 'invitation-send-footer');

      expect(mockToastController.create).toHaveBeenCalledWith(
        expect.objectContaining({
          message: 'Mensaje de prueba',
          color: 'primary',
          position: 'bottom',
          positionAnchor: 'invitation-send-footer',
        }),
      );
    });

    it('creates toast without positionAnchor when positionAnchor is omitted', async () => {
      await service.showToast('Mensaje sin ancla', 'primary');

      const callArgs = mockToastController.create.mock.calls.at(-1)?.[0];
      expect(callArgs).toBeDefined();
      expect(callArgs).not.toHaveProperty('positionAnchor');
      expect(callArgs).toEqual({
        message: 'Mensaje sin ancla',
        duration: 3000,
        color: 'primary',
        position: 'bottom',
      });
    });

    it('showError muestra tal cual el mensaje de un UserError', async () => {
      await service.showError(new UserError('Esta tarea ya no existe.'));

      expect(mockToastController.create).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'Esta tarea ya no existe.' }),
      );
    });

    it.each([
      ['un Error común', new Error('duplicate key value violates unique constraint')],
      ['un texto', 'fallo crudo'],
      ['un objeto con message', { message: 'permission denied' }],
      ['null', null],
      ['undefined', undefined],
    ])('showError usa el texto genérico con %s', async (_caso, err) => {
      await service.showError(err);

      expect(mockToastController.create).toHaveBeenCalledWith(
        expect.objectContaining({
          message: 'No pudimos completar la acción. Inténtalo de nuevo.',
        }),
      );
    });

    it('passes positionAnchor from showError to showToast', async () => {
      await service.showError(new UserError('Error con ancla'), 'invitation-send-footer');

      expect(mockToastController.create).toHaveBeenCalledWith(
        expect.objectContaining({
          message: 'Error con ancla',
          color: 'danger',
          position: 'bottom',
          positionAnchor: 'invitation-send-footer',
        }),
      );
    });
  });

  describe('markSent', () => {
    it('returns true when markWhatsAppSent succeeds', async () => {
      mockInvitationsRepo.markWhatsAppSent.mockResolvedValue(undefined);

      const success = await service.markSent('inv-123');

      expect(success).toBe(true);
      expect(mockInvitationsRepo.markWhatsAppSent).toHaveBeenCalledWith('inv-123');
      expect(mockToastController.create).not.toHaveBeenCalled();
    });

    it('returns false and does not throw or show toast when markWhatsAppSent fails', async () => {
      mockInvitationsRepo.markWhatsAppSent.mockRejectedValue(new Error('DB error'));

      const success = await service.markSent('inv-fail');

      expect(success).toBe(false);
      expect(mockInvitationsRepo.markWhatsAppSent).toHaveBeenCalledWith('inv-fail');
      expect(mockToastController.create).not.toHaveBeenCalled();
    });
  });

  describe('recordatorios', () => {
    const reminderEvent = {
      name: 'Fiesta de Ejemplo',
      starts_at: '2026-11-29T15:00:00-05:00',
      venue_name: 'Salón Ejemplo',
      venue_address: 'Calle 1 # 2-3',
      city: 'Neiva',
      map_url: 'https://maps.example.test/salon',
    };

    it('reminderMessage arma el recordatorio con los datos del evento y el enlace', () => {
      const msg = service.reminderMessage(
        {
          kind: 'group',
          group_name: 'Familia Ejemplo',
          code: 'ABC1234',
        },
        reminderEvent,
        new Date('2026-11-28T10:00:00-05:00'),
      );

      expect(msg).toContain('Hola, familia Ejemplo.\n\nLes recordamos que mañana es el *Fiesta de Ejemplo*');
      expect(msg).toContain('Lugar: Salón Ejemplo, Calle 1 # 2-3, Neiva');
      expect(msg).toContain('Cómo llegar: https://maps.example.test/salon');
      expect(msg).toContain('https://convite.test/i/ABC1234');
    });

    it('shareReminder abre wa.me con el recordatorio codificado y llama markReminderSent sin llamar markWhatsAppSent', async () => {
      const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);

      const result = await service.shareReminder(
        {
          id: 'inv-rem-1',
          kind: 'group',
          group_name: 'Familia Ejemplo',
          phone: '+57 300 123 4567',
          code: 'ABC1234',
        },
        reminderEvent,
      );

      expect(result).toEqual({ opened: true, marked: true });
      expect(openSpy).toHaveBeenCalledTimes(1);
      const openedUrl = openSpy.mock.calls[0][0] as string;
      expect(openedUrl).toMatch(/^https:\/\/wa\.me\/573001234567\?text=/);
      expect(decodeURIComponent(openedUrl)).toContain('Hola, familia Ejemplo.');
      expect(decodeURIComponent(openedUrl)).toContain('https://convite.test/i/ABC1234');
      expect(mockInvitationsRepo.markReminderSent).toHaveBeenCalledWith('inv-rem-1');
      expect(mockInvitationsRepo.markWhatsAppSent).not.toHaveBeenCalled();
      openSpy.mockRestore();
    });

    it('shareReminder muestra toast de advertencia específico si markReminderSent falla', async () => {
      const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);
      mockInvitationsRepo.markReminderSent.mockRejectedValue(new Error('DB error'));

      const result = await service.shareReminder(
        {
          id: 'inv-rem-err',
          kind: 'individual',
          group_name: 'Persona Ejemplo',
          phone: '+573001234567',
          code: 'ABC1234',
        },
        reminderEvent,
        { toastAnchor: 'invitation-send-footer' },
      );

      expect(result).toEqual({ opened: true, marked: false });
      expect(mockToastController.create).toHaveBeenCalledWith(
        expect.objectContaining({
          message: 'Se abrió WhatsApp, pero no pudimos marcar el recordatorio como enviado.',
          color: 'warning',
          positionAnchor: 'invitation-send-footer',
        }),
      );
      openSpy.mockRestore();
    });

    it('markReminderSent devuelve true al guardar y false cuando falla sin lanzar ni mostrar toast', async () => {
      expect(await service.markReminderSent('inv-rem-ok')).toBe(true);
      expect(mockInvitationsRepo.markReminderSent).toHaveBeenCalledWith('inv-rem-ok');

      mockInvitationsRepo.markReminderSent.mockRejectedValueOnce(new Error('DB error'));
      expect(await service.markReminderSent('inv-rem-fail')).toBe(false);
      expect(mockToastController.create).not.toHaveBeenCalled();
    });
  });
});
