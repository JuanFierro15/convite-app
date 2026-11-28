import { invitationMessage, reminderMessage, whatsappUrl } from './whatsapp';

describe('whatsapp utils', () => {
  const eventData = {
    eventName: 'Baby Shower Eloise',
    startsAt: '2026-11-29T15:00:00-05:00',
    rsvpDeadline: '2026-11-25T04:59:59Z',
    link: 'https://convite-4v8.pages.dev/i/975B4KWFHF',
  };

  it('builds group invitation message when kind is omitted or group', () => {
    const expected =
      'Hola, familia Pérez.\n\n' +
      'Los invitamos al *Baby Shower Eloise*\n' +
      'Domingo 29 de noviembre de 2026, 3:00 p. m.\n\n' +
      'Por favor confirmen su asistencia hasta el 24 de noviembre en este enlace:\n' +
      'https://convite-4v8.pages.dev/i/975B4KWFHF';

    expect(
      invitationMessage({
        ...eventData,
        groupName: 'Familia Pérez',
      }),
    ).toBe(expected);

    expect(
      invitationMessage({
        ...eventData,
        groupName: 'Familia Pérez',
        kind: 'group',
      }),
    ).toBe(expected);
  });

  it('builds individual invitation message when kind is individual', () => {
    const expected =
      'Hola, Laura Peña.\n\n' +
      'Te invitamos al *Baby Shower Eloise*\n' +
      'Domingo 29 de noviembre de 2026, 3:00 p. m.\n\n' +
      'Por favor confirma tu asistencia hasta el 24 de noviembre en este enlace:\n' +
      'https://convite-4v8.pages.dev/i/975B4KWFHF';

    expect(
      invitationMessage({
        ...eventData,
        groupName: 'Laura Peña',
        kind: 'individual',
      }),
    ).toBe(expected);
  });

  it('greets with full name when group name does not start with familia', () => {
    const msg = invitationMessage({
      ...eventData,
      groupName: 'Los Fierro',
      kind: 'group',
    });

    expect(msg).toBe(
      'Hola, Los Fierro.\n\n' +
        'Los invitamos al *Baby Shower Eloise*\n' +
        'Domingo 29 de noviembre de 2026, 3:00 p. m.\n\n' +
        'Por favor confirmen su asistencia hasta el 24 de noviembre en este enlace:\n' +
        'https://convite-4v8.pages.dev/i/975B4KWFHF',
    );
  });

  it('returns encoded wa.me URL when phone is present and null when absent', () => {
    const msg = 'Hola, familia Ejemplo.';
    expect(whatsappUrl('+57 300 123 4567', msg)).toBe(
      `https://wa.me/573001234567?text=${encodeURIComponent(msg)}`,
    );
    expect(whatsappUrl('\u202A300 123 4567\u202C', msg)).toBe(
      `https://wa.me/573001234567?text=${encodeURIComponent(msg)}`,
    );
    expect(whatsappUrl(null, msg)).toBeNull();
    expect(whatsappUrl('', msg)).toBeNull();
    expect(whatsappUrl('invalido', msg)).toBeNull();
  });

  describe('reminderMessage', () => {
    const baseReminder = {
      groupName: 'Familia Ejemplo',
      eventName: 'Fiesta de Ejemplo',
      startsAt: '2026-11-29T20:00:00Z',
      venueName: 'Salón Ejemplo',
      venueAddress: 'Calle 1 # 2-3',
      city: 'Neiva',
      mapUrl: 'https://maps.example.test/salon',
      link: 'https://convite.test/i/ABCDEFGHJK',
    };

    it('genera el texto exacto de grupo con todos los campos a un día del evento', () => {
      const msg = reminderMessage({
        ...baseReminder,
        kind: 'group',
        now: new Date('2026-11-28T15:00:00Z'),
      });

      expect(msg).toBe(
        'Hola, familia Ejemplo.\n\n' +
          'Les recordamos que mañana es el *Fiesta de Ejemplo*\n' +
          'Domingo 29 de noviembre de 2026, 3:00 p. m.\n' +
          'Lugar: Salón Ejemplo, Calle 1 # 2-3, Neiva\n' +
          'Cómo llegar: https://maps.example.test/salon\n\n' +
          'En este enlace está su invitación con el código de entrada:\n' +
          'https://convite.test/i/ABCDEFGHJK\n\n' +
          '¡Los esperamos!',
      );
    });

    it('cambia la frase temporal para 0, 2 y 3 días y respeta la medianoche de Bogotá', () => {
      expect(
        reminderMessage({
          ...baseReminder,
          now: new Date('2026-11-29T10:00:00Z'),
        }),
      ).toContain('Les recordamos que hoy es el *Fiesta de Ejemplo*');

      expect(
        reminderMessage({
          ...baseReminder,
          now: new Date('2026-11-27T15:00:00Z'),
        }),
      ).toContain('Les recordamos que pasado mañana es el *Fiesta de Ejemplo*');

      expect(
        reminderMessage({
          ...baseReminder,
          now: new Date('2026-11-26T15:00:00Z'),
        }),
      ).toContain('Les recordamos que se acerca el *Fiesta de Ejemplo*');

      expect(
        reminderMessage({
          ...baseReminder,
          now: new Date('2026-11-28T04:59:00Z'),
        }),
      ).toContain('Les recordamos que pasado mañana es el *Fiesta de Ejemplo*');

      expect(
        reminderMessage({
          ...baseReminder,
          now: new Date('2026-11-28T05:00:00Z'),
        }),
      ).toContain('Les recordamos que mañana es el *Fiesta de Ejemplo*');
    });

    it('usa redacción individual cuando kind es individual', () => {
      const msg = reminderMessage({
        ...baseReminder,
        groupName: 'Invitado Ejemplo',
        kind: 'individual',
        now: new Date('2026-11-28T15:00:00Z'),
      });

      expect(msg).toBe(
        'Hola, Invitado Ejemplo.\n\n' +
          'Te recordamos que mañana es el *Fiesta de Ejemplo*\n' +
          'Domingo 29 de noviembre de 2026, 3:00 p. m.\n' +
          'Lugar: Salón Ejemplo, Calle 1 # 2-3, Neiva\n' +
          'Cómo llegar: https://maps.example.test/salon\n\n' +
          'En este enlace está tu invitación con el código de entrada:\n' +
          'https://convite.test/i/ABCDEFGHJK\n\n' +
          '¡Te esperamos!',
      );
    });

    it('omite Lugar y Cómo llegar cuando están vacíos o con espacios y junta campos parciales con ", "', () => {
      const withoutLocation = reminderMessage({
        ...baseReminder,
        venueName: null,
        venueAddress: '   ',
        city: '',
        mapUrl: null,
        now: new Date('2026-11-28T15:00:00Z'),
      });

      expect(withoutLocation).toBe(
        'Hola, familia Ejemplo.\n\n' +
          'Les recordamos que mañana es el *Fiesta de Ejemplo*\n' +
          'Domingo 29 de noviembre de 2026, 3:00 p. m.\n\n' +
          'En este enlace está su invitación con el código de entrada:\n' +
          'https://convite.test/i/ABCDEFGHJK\n\n' +
          '¡Los esperamos!',
      );

      const partialLocation = reminderMessage({
        ...baseReminder,
        venueName: '  Salón Ejemplo  ',
        venueAddress: '',
        city: '  Neiva ',
        mapUrl: '   ',
        now: new Date('2026-11-28T15:00:00Z'),
      });

      expect(partialLocation).toContain('Lugar: Salón Ejemplo, Neiva\n\n');
      expect(partialLocation).not.toContain('Cómo llegar');
    });
  });
});
