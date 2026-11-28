import {
  isConfirmedInvitation,
  isReminderRecipient,
  reminderWindowOpen,
} from './reminders';

describe('reminders utils', () => {
  describe('isConfirmedInvitation', () => {
    it('devuelve false sin invitados o cuando ninguno confirmó', () => {
      expect(isConfirmedInvitation({ guests: [] })).toBe(false);
      expect(
        isConfirmedInvitation({ guests: [{ rsvp: 'pending' }, { rsvp: 'declined' }] }),
      ).toBe(false);
    });

    it('devuelve true cuando el último invitado es accepted', () => {
      expect(
        isConfirmedInvitation({
          guests: [{ rsvp: 'declined' }, { rsvp: 'pending' }, { rsvp: 'accepted' }],
        }),
      ).toBe(true);
    });
  });

  describe('isReminderRecipient', () => {
    it('devuelve false sin teléfono o con teléfono vacío aunque haya confirmados', () => {
      expect(
        isReminderRecipient({ phone: null, guests: [{ rsvp: 'accepted' }] }),
      ).toBe(false);
      expect(
        isReminderRecipient({ phone: '', guests: [{ rsvp: 'accepted' }] }),
      ).toBe(false);
      expect(
        isReminderRecipient({ phone: '   ', guests: [{ rsvp: 'accepted' }] }),
      ).toBe(false);
    });

    it('devuelve false con teléfono cuando todos son declined, pending o no hay invitados', () => {
      expect(
        isReminderRecipient({ phone: '+573000000001', guests: [] }),
      ).toBe(false);
      expect(
        isReminderRecipient({
          phone: '+573000000001',
          guests: [{ rsvp: 'declined' }, { rsvp: 'declined' }],
        }),
      ).toBe(false);
      expect(
        isReminderRecipient({
          phone: '+573000000001',
          guests: [{ rsvp: 'pending' }],
        }),
      ).toBe(false);
    });

    it('devuelve true cuando el único accepted es el último invitado del grupo', () => {
      expect(
        isReminderRecipient({
          phone: '+573000000001',
          guests: [{ rsvp: 'declined' }, { rsvp: 'pending' }, { rsvp: 'accepted' }],
        }),
      ).toBe(true);
    });
  });

  describe('reminderWindowOpen', () => {
    const startsAt = '2026-11-29T15:00:00-05:00';

    it('devuelve false a 2 días y al día siguiente del evento, y true a 1 y 0 días en el minuto exacto de medianoche en Bogotá', () => {
      expect(reminderWindowOpen(startsAt, new Date('2026-11-27T23:59:59-05:00'))).toBe(false);
      expect(reminderWindowOpen(startsAt, new Date('2026-11-28T00:00:00-05:00'))).toBe(true);
      expect(reminderWindowOpen(startsAt, new Date('2026-11-28T23:59:59-05:00'))).toBe(true);
      expect(reminderWindowOpen(startsAt, new Date('2026-11-29T00:00:00-05:00'))).toBe(true);
      expect(reminderWindowOpen(startsAt, new Date('2026-11-29T23:59:59-05:00'))).toBe(true);
      expect(reminderWindowOpen(startsAt, new Date('2026-11-30T00:00:00-05:00'))).toBe(false);
    });
  });
});
