import { TestBed } from '@angular/core/testing';
import { GuestApiService } from '../app/core/data/guest-api.service';
import { DEMO_USER_ID, DemoState } from './index';
import { MINIMAL_IDS as IDS } from './minimal-seed';
import { DemoSetup, NOW, provideDemo, setUpDemo, signInDemo } from './testing/demo-client';

const NEW_ID = '00000000-0000-4000-8099-000000000001';
const GROUP = 'AAAAAAAAA2';
const INDIVIDUAL = 'BBBBBBBBB2';
const OTHER_EVENT = 'CCCCCCCCC2';

/** Fechas de los datos de prueba, contadas a mano desde NOW (23 de diciembre, 02:00 UTC). */
const EVENT_DEADLINE = '2027-01-12T02:00:00.000Z';
const BATCH_DEADLINE = '2027-01-17T02:00:00.000Z';
const STARTS_AT = '2027-01-22T02:00:00.000Z';

let setup: DemoSetup;
let api: GuestApiService;
let now: Date;

function saved(): DemoState {
  return setup.storage.state;
}

function moveTo(moment: string, offsetMs = 0): void {
  now = new Date(Date.parse(moment) + offsetMs);
}

async function expectRejected(run: () => Promise<unknown>, code: string): Promise<void> {
  const before = setup.storage.text;
  setup.changes.length = 0;
  await expect(run()).rejects.toMatchObject({ code });
  expect(setup.storage.text).toBe(before);
  expect(setup.changes).toEqual([]);
  expect(setup.unhandled).toEqual([]);
}

beforeEach(() => {
  now = NOW;
  setup = setUpDemo({ now: () => now });
  provideDemo(setup);
  api = TestBed.inject(GuestApiService);
});

describe('get_invitation', () => {
  it('acepta el código en minúsculas, con guiones y con espacios', async () => {
    for (const code of ['aaaaaaaaa2', 'AAAAA-AAAA2', ' aaaaa aaaa2 ']) {
      expect((await api.getInvitation(code))?.invitation.id).toBe(IDS.invitation.group);
    }
  });

  it('un código que no existe, vacío o incompleto da null', async () => {
    for (const code of ['ZZZZZZZZZ2', '', '---', 'AAAAAAAAA']) {
      await expect(api.getInvitation(code)).resolves.toBeNull();
    }
    expect(setup.unhandled).toEqual([]);
  });

  it('muestra la fecha de la tanda si la invitación tiene una', async () => {
    expect((await api.getInvitation(INDIVIDUAL))?.event.rsvp_deadline).toBe('2027-01-17T02:00:00+00:00');
    expect((await api.getInvitation(GROUP))?.event.rsvp_deadline).toBe('2027-01-12T02:00:00+00:00');
  });

  it('can_respond y gifts_open cambian en el límite exacto', async () => {
    const flags = async () => {
      const answer = await api.getInvitation(GROUP);
      return [answer?.can_respond, answer?.gifts_open];
    };
    moveTo(EVENT_DEADLINE);
    await expect(flags()).resolves.toEqual([true, true]);
    moveTo(EVENT_DEADLINE, 1);
    await expect(flags()).resolves.toEqual([false, true]);
    moveTo(STARTS_AT, -1);
    await expect(flags()).resolves.toEqual([false, true]);
    moveTo(STARTS_AT);
    await expect(flags()).resolves.toEqual([false, false]);
  });

  it('ordena las personas por su posición y después por su creación', async () => {
    setup.storage.editState((state) => {
      const base = state.guests[0];
      state.guests.unshift(
        { ...base, id: NEW_ID, full_name: 'Más reciente', sort_order: 0, created_at: '2026-12-20T00:00:00+00:00' },
      );
    });
    const names = (await api.getInvitation(GROUP))?.guests.map((guest) => guest.full_name);
    expect(names).toEqual(['Invitado Uno', 'Más reciente', 'Invitado Dos']);
  });
});

describe('set_rsvp', () => {
  it('sin sesión, deja la respuesta en el registro con origen guest y sin autor', async () => {
    moveTo('2026-12-24T10:00:00.500Z');
    await api.setRsvp(GROUP, IDS.guest.pending, 'declined');
    const state = saved();
    expect(state.guests.find((guest) => guest.id === IDS.guest.pending)).toMatchObject({
      rsvp: 'declined',
      rsvp_updated_at: '2026-12-24T10:00:00.5+00:00',
    });
    expect(state.rsvp_log).toHaveLength(3);
    const { id, ...entry } = state.rsvp_log[2];
    expect(entry).toEqual({
      event_id: IDS.event,
      invitation_id: IDS.invitation.group,
      guest_id: IDS.guest.pending,
      previous_rsvp: 'pending',
      rsvp: 'declined',
      source: 'guest',
      actor_id: null,
      created_at: '2026-12-24T10:00:00.5+00:00',
    });
    expect(setup.changes).toEqual([
      { table: 'guests', type: 'UPDATE', id: IDS.guest.pending, eventId: IDS.event },
      { table: 'rsvp_log', type: 'INSERT', id, eventId: IDS.event },
    ]);
  });

  it('con sesión, el origen sigue siendo guest y el autor es el usuario', async () => {
    await signInDemo(setup.client);
    await api.setRsvp(GROUP, IDS.guest.pending, 'accepted');
    expect(saved().rsvp_log[2]).toMatchObject({ source: 'guest', actor_id: DEMO_USER_ID });
  });

  it('después de responder un invitado, un cambio del equipo queda con origen team', async () => {
    await api.setRsvp(GROUP, IDS.guest.pending, 'accepted');
    await setup.client.from('guests').update({ rsvp: 'pending' }).eq('id', IDS.guest.pending);
    expect(saved().rsvp_log.slice(2).map((entry) => entry.source)).toEqual(['guest', 'team']);
  });

  it('repetir la misma respuesta no cambia nada ni avisa', async () => {
    const before = saved();
    const answer = await api.setRsvp(GROUP, IDS.guest.arrived, 'accepted');
    expect(answer.guests[1].rsvp).toBe('accepted');
    expect(saved()).toEqual(before);
    expect(setup.changes).toEqual([]);
  });

  it('la fecha límite del evento se acepta exacta y un milisegundo después no', async () => {
    moveTo(EVENT_DEADLINE);
    await api.setRsvp(GROUP, IDS.guest.pending, 'accepted');
    moveTo(EVENT_DEADLINE, 1);
    await expectRejected(() => api.setRsvp(GROUP, IDS.guest.pending, 'declined'), 'deadline_passed');
  });

  it('una tanda con fecha posterior deja responder después de la del evento', async () => {
    moveTo(BATCH_DEADLINE);
    await api.setRsvp(INDIVIDUAL, IDS.guest.declined, 'accepted');
    expect(saved().guests[2].rsvp).toBe('accepted');
    moveTo(BATCH_DEADLINE, 1);
    await expectRejected(() => api.setRsvp(INDIVIDUAL, IDS.guest.declined, 'declined'), 'deadline_passed');
  });

  it('una tanda con fecha anterior cierra antes que el evento', async () => {
    setup.storage.editState((state) => {
      state.invitation_batches[0].rsvp_deadline = '2027-01-02T02:00:00+00:00';
    });
    moveTo('2027-01-02T02:00:00.001Z');
    await expectRejected(() => api.setRsvp(INDIVIDUAL, IDS.guest.declined, 'accepted'), 'deadline_passed');
    await api.setRsvp(GROUP, IDS.guest.pending, 'accepted');
  });

  it('rechaza un código que no existe y una persona de otra invitación o que no existe', async () => {
    await expectRejected(() => api.setRsvp('ZZZZZZZZZ2', IDS.guest.pending, 'accepted'), 'invalid_code');
    for (const guestId of [IDS.guest.declined, IDS.guest.otherEvent, NEW_ID]) {
      await expectRejected(() => api.setRsvp(GROUP, guestId, 'accepted'), 'guest_not_in_invitation');
    }
  });

  it('solo acepta confirmar o declinar', async () => {
    for (const rsvp of ['pending', '', 'ACCEPTED', null]) {
      await expectRejected(
        () => api.setRsvp(GROUP, IDS.guest.pending, rsvp as 'accepted'),
        'invalid_value',
      );
    }
  });

  it('revisa a la persona antes que la fecha, y la fecha antes que la respuesta', async () => {
    moveTo(EVENT_DEADLINE, 1);
    await expectRejected(() => api.setRsvp(GROUP, NEW_ID, 'accepted'), 'guest_not_in_invitation');
    await expectRejected(
      () => api.setRsvp(GROUP, IDS.guest.pending, 'otra' as 'accepted'),
      'deadline_passed',
    );
  });
});

describe('get_gifts', () => {
  it('ordena por tipo, posición, nombre e id', async () => {
    setup.storage.editState((state) => {
      const base = { ...state.gifts[0], kind: 'suggestion' };
      state.gifts = [
        { ...base, id: `${NEW_ID.slice(0, -1)}9`, name: 'Zeta', sort_order: 0 },
        { ...base, id: `${NEW_ID.slice(0, -1)}8`, name: 'Zeta', sort_order: 0 },
        { ...base, id: `${NEW_ID.slice(0, -1)}7`, name: 'Alfa', sort_order: 1 },
        { ...base, id: `${NEW_ID.slice(0, -1)}6`, name: 'Beta', kind: 'envelope' },
        ...state.gifts,
      ];
    });
    const gifts = await api.getGifts(GROUP);
    expect(gifts.map((gift) => [gift.name, gift.id.slice(-1)])).toEqual([
      ['Regalo Repetible', '2'],
      ['Regalo Abierto', '3'],
      ['Regalo Único', '1'],
      ['Beta', '6'],
      ['Regalo Sugerido', '4'],
      ['Zeta', '8'],
      ['Zeta', '9'],
      ['Alfa', '7'],
    ]);
  });

  it('dice qué apartó esta invitación y nunca qué apartó otra', async () => {
    const mine = (await api.getGifts(GROUP)).find((gift) => gift.kind === 'unique');
    expect(mine).toMatchObject({ reserved_by_me: true, taken: false });
    const { data } = await setup.client.rpc('get_gifts', { p_code: INDIVIDUAL });
    expect(Object.keys((data as object[])[2]).sort()).toEqual([
      'category',
      'description',
      'full',
      'id',
      'kind',
      'max_reservations',
      'name',
      'remaining',
      'reserved_by_me',
      'taken',
    ]);
    const text = JSON.stringify(data);
    for (const secret of [IDS.invitation.group, 'Familia Ejemplo', GROUP, IDS.reservation.unique]) {
      expect(text).not.toContain(secret);
    }
  });

  it('no muestra un cupo negativo cuando hay más apartados que el máximo', async () => {
    setup.storage.editState((state) => {
      state.gifts[1].max_reservations = 2;
      state.gift_reservations.push({ ...state.gift_reservations[1], id: NEW_ID });
    });
    const [gift] = await api.getGifts(GROUP);
    expect(gift).toMatchObject({ remaining: 0, full: true });
  });

  it('un evento sin regalos da una lista vacía y un código que no existe, un error', async () => {
    const { data, error } = await setup.client.rpc('get_gifts', { p_code: OTHER_EVENT });
    expect([data, error]).toEqual([[], null]);
    await expectRejected(() => api.getGifts('ZZZZZZZZZ2'), 'invalid_code');
  });
});

describe('reserve_gift', () => {
  it('guarda la reserva completa y avisa', async () => {
    setup.storage.editState((state) => {
      state.gift_reservations.shift();
    });
    const gifts = await api.reserveGift('bbbbb-bbbb2', IDS.gift.unique);
    expect(gifts[2]).toMatchObject({ id: IDS.gift.unique, reserved_by_me: true, taken: false });
    const { id, ...row } = saved().gift_reservations[2];
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    expect(row).toEqual({
      gift_id: IDS.gift.unique,
      invitation_id: IDS.invitation.individual,
      event_id: IDS.event,
      is_unique: true,
      created_at: '2026-12-23T02:00:00+00:00',
    });
    expect(setup.changes).toEqual([
      { table: 'gift_reservations', type: 'INSERT', id, eventId: IDS.event },
    ]);
  });

  it('un regalo único apartado por otra invitación da already_reserved', async () => {
    await expectRejected(() => api.reserveGift(INDIVIDUAL, IDS.gift.unique), 'already_reserved');
  });

  it('un regalo libre lo pueden apartar varias invitaciones', async () => {
    await api.reserveGift(GROUP, IDS.gift.free);
    await api.reserveGift(INDIVIDUAL, IDS.gift.free);
    expect(saved().gift_reservations.slice(3).map((row) => [row.invitation_id, row.is_unique])).toEqual([
      [IDS.invitation.group, false],
      [IDS.invitation.individual, false],
    ]);
  });

  it('un repetible acepta el último cupo y rechaza el siguiente', async () => {
    setup.storage.editState((state) => {
      state.gift_reservations.pop();
      state.gifts[1].max_reservations = 2;
      state.invitations.push({ ...state.invitations[0], id: NEW_ID, code: 'DDDDDDDDD2' });
    });
    const [gift] = await api.reserveGift(GROUP, IDS.gift.repeatable);
    expect(gift).toMatchObject({ remaining: 0, full: true, reserved_by_me: true });
    await expectRejected(() => api.reserveGift('DDDDDDDDD2', IDS.gift.repeatable), 'gift_full');
    // Quien ya lo tiene no recibe un error aunque no queden cupos.
    await api.reserveGift(GROUP, IDS.gift.repeatable);
    expect(saved().gift_reservations).toHaveLength(3);
  });

  it('apartarlo dos veces no es error, no duplica y no avisa', async () => {
    const before = saved();
    for (const id of [IDS.gift.unique, IDS.gift.repeatable]) {
      const gifts = await api.reserveGift(GROUP, id);
      expect(gifts.find((gift) => gift.id === id)?.reserved_by_me).toBe(true);
    }
    expect(saved()).toEqual(before);
    expect(setup.changes).toEqual([]);
  });

  it('las sugerencias y la lluvia de sobres no se apartan', async () => {
    await expectRejected(() => api.reserveGift(GROUP, IDS.gift.suggestion), 'gift_not_reservable');
    setup.storage.editState((state) => {
      state.gifts[3].kind = 'envelope';
    });
    await expectRejected(() => api.reserveGift(GROUP, IDS.gift.suggestion), 'gift_not_reservable');
  });

  it('rechaza un código que no existe y un regalo de otro evento o que no existe', async () => {
    await expectRejected(() => api.reserveGift('ZZZZZZZZZ2', IDS.gift.free), 'invalid_code');
    await expectRejected(() => api.reserveGift(OTHER_EVENT, IDS.gift.free), 'gift_not_found');
    await expectRejected(() => api.reserveGift(GROUP, NEW_ID), 'gift_not_found');
  });

  it('funciona hasta un milisegundo antes del inicio y se cierra en el inicio exacto', async () => {
    moveTo(STARTS_AT, -1);
    await api.reserveGift(GROUP, IDS.gift.free);
    moveTo(STARTS_AT);
    await expectRejected(() => api.reserveGift(INDIVIDUAL, IDS.gift.free), 'gifts_closed');
    // Cerrados los regalos, ni siquiera quien ya lo tiene recibe la lista.
    await expectRejected(() => api.reserveGift(GROUP, IDS.gift.free), 'gifts_closed');
    await expectRejected(() => api.reserveGift(GROUP, IDS.gift.suggestion), 'gift_not_reservable');
  });
});

describe('release_gift', () => {
  it('quita solo la reserva de esa invitación y avisa', async () => {
    const gifts = await api.releaseGift(GROUP, IDS.gift.repeatable);
    expect(gifts[0]).toMatchObject({ reserved_by_me: false, remaining: 2 });
    expect(saved().gift_reservations.map((row) => row.id)).toEqual([
      IDS.reservation.unique,
      IDS.reservation.repeatableIndividual,
    ]);
    expect(setup.changes).toEqual([
      {
        table: 'gift_reservations',
        type: 'DELETE',
        id: IDS.reservation.repeatableGroup,
        eventId: IDS.event,
      },
    ]);
  });

  it('liberar algo ajeno, dos veces o que no existe da not_reserved_by_you', async () => {
    await expectRejected(() => api.releaseGift(INDIVIDUAL, IDS.gift.unique), 'not_reserved_by_you');
    await expectRejected(() => api.releaseGift(GROUP, NEW_ID), 'not_reserved_by_you');
    await api.releaseGift(GROUP, IDS.gift.unique);
    await expectRejected(() => api.releaseGift(GROUP, IDS.gift.unique), 'not_reserved_by_you');
    await expectRejected(() => api.releaseGift('ZZZZZZZZZ2', IDS.gift.unique), 'invalid_code');
  });

  it('funciona hasta un milisegundo antes del inicio y se cierra en el inicio exacto', async () => {
    moveTo(STARTS_AT, -1);
    await api.releaseGift(GROUP, IDS.gift.unique);
    moveTo(STARTS_AT);
    await expectRejected(() => api.releaseGift(GROUP, IDS.gift.repeatable), 'gifts_closed');
    await expectRejected(() => api.releaseGift(GROUP, IDS.gift.unique), 'not_reserved_by_you');
  });
});
