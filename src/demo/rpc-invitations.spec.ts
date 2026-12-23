import { TestBed } from '@angular/core/testing';
import { ArrivalsRepository } from '../app/core/arrivals/arrivals.repository';
import { toUserError } from '../app/core/data/errors';
import { InvitationsRepository } from '../app/core/data/invitations.repository';
import { RsvpLogRepository } from '../app/core/data/rsvp-log.repository';
import { InvitationInput, InvitationWithGuests } from '../app/core/models/invitations';
import { Database } from '../app/core/supabase/database.types';
import { DEMO_USER_ID, DemoState } from './index';
import { MINIMAL_IDS as IDS } from './minimal-seed';
import { DemoSetup, NOW, provideDemo, setUpDemo, signInDemo } from './testing/demo-client';

type SaveArgs = Database['public']['Functions']['save_invitation']['Args'];

const NOT_SAVED = 'No pudimos guardar el cambio. Inténtalo de nuevo.';
const EMOJI = '😀';
const LATER = '2026-12-25T08:00:00+00:00';

function newId(position: number): string {
  return `00000000-0000-4000-8099-${String(position).padStart(12, '0')}`;
}

let setup: DemoSetup;
let now: Date;

function saved(): DemoState {
  return setup.storage.state;
}

function changeNames(): string[] {
  return setup.changes.map(({ type, table, id, eventId }) => [type, table, id, eventId].join(' '));
}

function save(
  invitationId: string,
  input: Partial<InvitationInput>,
  known?: string[],
): Promise<InvitationWithGuests> {
  return TestBed.inject(InvitationsRepository).save(
    IDS.event,
    invitationId,
    {
      kind: 'group',
      group_name: 'Familia Ejemplo',
      phone: null,
      guests: [{ id: IDS.guest.pending, full_name: 'Invitado Uno' }],
      ...input,
    },
    known,
  );
}

/** Llama la RPC sin el repositorio, que no deja pasar un teléfono inválido ni muestra el código. */
function callSave(values: Partial<SaveArgs>) {
  return setup.client.rpc('save_invitation', {
    p_invitation_id: newId(1),
    p_event_id: IDS.event,
    p_group_name: 'Familia Nueva',
    p_phone: '',
    p_guests: [{ id: newId(2), full_name: 'Persona Nueva' }],
    p_kind: 'group',
    p_known_guest_ids: [],
    p_batch_id: null,
    p_set_batch: false,
    ...values,
  });
}

beforeEach(async () => {
  now = NOW;
  setup = setUpDemo({ now: () => now });
  provideDemo(setup);
  await signInDemo(setup.client);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('save_invitation: crear', () => {
  it('guarda a las personas en orden y avisa la invitación y cada persona', async () => {
    const row = await save(newId(1), {
      guests: [
        { id: newId(4), full_name: 'Primera' },
        { id: newId(3), full_name: 'Segunda' },
        { id: newId(2), full_name: 'Tercera' },
      ],
    });
    expect(row.guests.map((guest) => [guest.full_name, guest.sort_order])).toEqual([
      ['Primera', 0],
      ['Segunda', 1],
      ['Tercera', 2],
    ]);
    expect(row).toMatchObject({ phone: null, batch_id: null });
    expect(saved().rsvp_log).toHaveLength(2);
    expect(changeNames()).toEqual([
      `INSERT invitations ${newId(1)} ${IDS.event}`,
      `INSERT guests ${newId(4)} ${IDS.event}`,
      `INSERT guests ${newId(3)} ${IDS.event}`,
      `INSERT guests ${newId(2)} ${IDS.event}`,
    ]);
  });

  it('en una individual, la persona toma el nombre de la invitación', async () => {
    const row = await save(newId(1), {
      kind: 'individual',
      group_name: 'Persona Sola',
      guests: [{ id: newId(2), full_name: 'Otro nombre' }],
    });
    expect(row.kind).toBe('individual');
    expect(row.guests.map((guest) => guest.full_name)).toEqual(['Persona Sola']);
  });

  it('el código sale de los 32 caracteres permitidos', async () => {
    const values = [0, 7, 8, 12, 13, 23, 24, 31, 32, 255];
    vi.spyOn(crypto, 'getRandomValues').mockImplementation((array) => {
      (array as Uint8Array).set(values);
      return array;
    });
    // Alfabeto de la base: ABCDEFGHJKLMNPQRSTUVWXYZ23456789.
    expect((await save(newId(1), { guests: [{ id: newId(2), full_name: 'Persona' }] })).code).toBe(
      'AHJNPZ29A9',
    );
  });

  it('dos invitaciones nuevas no comparten código, y uno repetido se rechaza', async () => {
    const first = await save(newId(1), { guests: [{ id: newId(2), full_name: 'Persona' }] });
    const second = await save(newId(3), { guests: [{ id: newId(4), full_name: 'Persona' }] });
    expect(first.code).not.toBe(second.code);
    vi.spyOn(crypto, 'getRandomValues').mockImplementation((array) => array);
    await save(newId(5), { guests: [{ id: newId(6), full_name: 'Persona' }] });
    const before = setup.storage.text;
    const { error, status } = await callSave({
      p_invitation_id: newId(7),
      p_guests: [{ id: newId(8), full_name: 'Persona' }],
    });
    expect([status, error?.code]).toEqual([409, '23505']);
    expect(error?.message).toContain('"invitations_code_key"');
    expect(setup.storage.text).toBe(before);
  });

  it('sin tipo, una nueva es de grupo y una que ya existe conserva el suyo', async () => {
    const noKind = null as unknown as string;
    const created = await callSave({ p_kind: noKind });
    expect(created.data).toMatchObject({ kind: 'group' });
    const edited = await callSave({
      p_invitation_id: IDS.invitation.individual,
      p_kind: noKind,
      p_guests: [{ id: IDS.guest.declined, full_name: 'Persona Ejemplo' }],
    });
    expect(edited.data).toMatchObject({ kind: 'individual' });
  });

  it('quita los espacios del teléfono y uno vacío o nulo queda sin teléfono', async () => {
    const phones: [sent: string | null, stored: string | null][] = [
      [' +573000000009 ', '+573000000009'],
      ['   ', null],
      [null, null],
    ];
    for (const [sent, stored] of phones) {
      const { data } = await callSave({ p_phone: sent as string });
      expect(data).toMatchObject({ phone: stored });
    }
  });
});

describe('save_invitation: editar', () => {
  it('conserva el código, la creación, los envíos y las respuestas, y cambia updated_at', async () => {
    setup.storage.editState((state) => {
      state.invitations[1].whatsapp_sent_at = '2026-12-20T00:00:00+00:00';
    });
    now = new Date(LATER);
    await save(IDS.invitation.group, {
      group_name: 'Familia Cambiada',
      phone: '3000000005',
      guests: [
        { id: IDS.guest.arrived, full_name: 'Invitado Dos' },
        { id: IDS.guest.pending, full_name: 'Invitado Cambiado' },
      ],
    });
    const { invitations, guests } = saved();
    expect(invitations).toHaveLength(3);
    expect(invitations[1]).toEqual({
      id: IDS.invitation.group,
      event_id: IDS.event,
      batch_id: null,
      group_name: 'Familia Cambiada',
      kind: 'group',
      phone: '+573000000005',
      code: 'AAAAAAAAA2',
      whatsapp_sent_at: '2026-12-20T00:00:00+00:00',
      reminder_sent_at: null,
      created_at: '2026-12-14T02:00:00+00:00',
      updated_at: LATER,
    });
    expect(guests).toHaveLength(4);
    expect(guests[0]).toMatchObject({
      sort_order: 0,
      rsvp: 'accepted',
      rsvp_updated_at: '2026-12-18T02:00:00+00:00',
      arrived_at: '2026-12-22T02:00:00+00:00',
      arrived_by: IDS.helper,
      created_at: '2026-12-14T02:00:00+00:00',
    });
    expect(guests[1]).toMatchObject({ sort_order: 1, full_name: 'Invitado Cambiado' });
    expect(saved().rsvp_log).toHaveLength(2);
    expect(changeNames()).toEqual([
      `UPDATE invitations ${IDS.invitation.group} ${IDS.event}`,
      `UPDATE guests ${IDS.guest.arrived} ${IDS.event}`,
      `UPDATE guests ${IDS.guest.pending} ${IDS.event}`,
    ]);
  });

  it('quita a una persona conocida con su registro, agrega otra y avisa todo', async () => {
    now = new Date(LATER);
    const row = await save(
      IDS.invitation.group,
      {
        guests: [
          { id: IDS.guest.pending, full_name: 'Invitado Uno' },
          { id: newId(2), full_name: 'Persona Nueva' },
        ],
      },
      [IDS.guest.pending, IDS.guest.arrived],
    );
    expect(row.guests.map((guest) => guest.id)).toEqual([IDS.guest.pending, newId(2)]);
    const { guests, rsvp_log } = saved();
    expect(guests.map((guest) => guest.id)).toEqual([
      IDS.guest.pending,
      IDS.guest.declined,
      IDS.guest.otherEvent,
      newId(2),
    ]);
    expect(rsvp_log.map((entry) => entry.id)).toEqual([IDS.log.declined]);
    expect(changeNames()).toEqual([
      `UPDATE invitations ${IDS.invitation.group} ${IDS.event}`,
      `DELETE guests ${IDS.guest.arrived} ${IDS.event}`,
      `DELETE rsvp_log ${IDS.log.arrived} ${IDS.event}`,
      `INSERT guests ${newId(2)} ${IDS.event}`,
    ]);
  });

  it('no quita a una persona que quien edita no conocía', async () => {
    const row = await save(IDS.invitation.group, {}, [IDS.guest.pending]);
    expect(row.guests.map((guest) => guest.id)).toEqual([IDS.guest.pending, IDS.guest.arrived]);
  });

  it('conocer a alguien de otra invitación no lo borra', async () => {
    await save(IDS.invitation.group, {}, [IDS.guest.declined, IDS.guest.otherEvent]);
    expect(saved().guests).toHaveLength(4);
  });

  it('devuelve a las personas por su posición y después por su creación', async () => {
    setup.storage.editState((state) => {
      state.guests[0].created_at = '2026-12-24T00:00:00+00:00';
    });
    // Quien no se conocía conserva su posición, que ahora comparte con otra persona.
    const { data } = await callSave({
      p_invitation_id: IDS.invitation.group,
      p_guests: [
        { id: newId(2), full_name: 'Persona Nueva' },
        { id: IDS.guest.pending, full_name: 'Invitado Uno' },
      ],
      p_known_guest_ids: [IDS.guest.pending],
    });
    expect((data as unknown as InvitationWithGuests).guests.map((guest) => guest.id)).toEqual([
      newId(2),
      IDS.guest.pending,
      IDS.guest.arrived,
    ]);
  });

  it('sin lista de conocidos, quita a todos los que no vienen', async () => {
    const { data } = await callSave({
      p_invitation_id: IDS.invitation.group,
      p_known_guest_ids: null,
    });
    expect((data as unknown as InvitationWithGuests).guests.map((guest) => guest.id)).toEqual([
      newId(2),
    ]);
  });

  it('conserva la tanda si no se manda, y la cambia o la quita si se manda', async () => {
    const guests = [{ id: IDS.guest.declined, full_name: 'Persona Ejemplo' }];
    const edit = (input: Partial<InvitationInput>) =>
      save(IDS.invitation.individual, { kind: 'individual', guests, ...input });
    expect((await edit({})).batch_id).toBe(IDS.batch.used);
    expect((await edit({ batch_id: IDS.batch.empty })).batch_id).toBe(IDS.batch.empty);
    expect((await edit({ batch_id: null })).batch_id).toBeNull();
  });

  it('p_set_batch falso o nulo no usa la tanda que venga', async () => {
    for (const p_set_batch of [false, null as unknown as boolean]) {
      const { data } = await callSave({ p_batch_id: IDS.batch.empty, p_set_batch });
      expect(data).toMatchObject({ batch_id: null });
    }
  });
});

interface Expected {
  status: number;
  code: string;
  name: string;
  shown?: string;
}

const REJECTED: Record<string, [values: Partial<SaveArgs>, expected: Expected]> = {
  'sin personas': [
    { p_guests: [] },
    { status: 400, code: 'P0001', name: 'guests_required', shown: 'Agrega al menos una persona.' },
  ],
  'personas que no son una lista': [
    { p_guests: { id: newId(2) } },
    { status: 400, code: 'P0001', name: 'guests_required', shown: 'Agrega al menos una persona.' },
  ],
  'un tipo que no existe': [
    { p_kind: 'otro' },
    { status: 400, code: 'P0001', name: 'invalid_kind' },
  ],
  'una individual con dos personas': [
    {
      p_kind: 'individual',
      p_guests: [
        { id: newId(2), full_name: 'Uno' },
        { id: newId(3), full_name: 'Dos' },
      ],
    },
    { status: 400, code: 'P0001', name: 'individual_requires_one_guest' },
  ],
  'una invitación de otro evento': [
    { p_invitation_id: IDS.invitation.otherEvent },
    { status: 400, code: 'P0001', name: 'invitation_event_mismatch' },
  ],
  'una persona de otra invitación': [
    {
      p_guests: [
        { id: newId(2), full_name: 'Uno' },
        { id: IDS.guest.declined, full_name: 'Dos' },
      ],
    },
    { status: 400, code: 'P0001', name: 'guest_not_in_invitation' },
  ],
  'la misma persona dos veces': [
    {
      p_guests: [
        { id: newId(2), full_name: 'Uno' },
        { id: newId(2), full_name: 'Dos' },
      ],
    },
    {
      status: 500,
      code: '21000',
      name: 'ON CONFLICT DO UPDATE command cannot affect row a second time',
    },
  ],
  'una segunda persona sin nombre': [
    {
      p_guests: [
        { id: newId(2), full_name: 'Uno' },
        { id: newId(3), full_name: '' },
      ],
    },
    { status: 400, code: '23514', name: 'check constraint "guests_full_name_length"' },
  ],
  'una persona con nombre de 121 caracteres': [
    { p_guests: [{ id: newId(2), full_name: 'a'.repeat(121) }] },
    { status: 400, code: '23514', name: 'check constraint "guests_full_name_length"' },
  ],
  'un nombre de invitación vacío': [
    { p_group_name: '' },
    { status: 400, code: '23514', name: 'check constraint "invitations_group_name_length"' },
  ],
  'un nombre de invitación de 121 caracteres': [
    { p_group_name: 'a'.repeat(121) },
    { status: 400, code: '23514', name: 'check constraint "invitations_group_name_length"' },
  ],
  'una tanda de otro evento': [
    { p_event_id: IDS.otherEvent, p_batch_id: IDS.batch.empty, p_set_batch: true },
    { status: 400, code: 'P0001', name: 'batch_not_in_event' },
  ],
  'una tanda borrada': [
    { p_batch_id: newId(9), p_set_batch: true },
    {
      status: 409,
      code: '23503',
      name: 'insert or update on table "invitations" violates foreign key constraint "invitations_batch_id_fkey"',
      shown: 'Esa tanda ya no existe. Elige otra.',
    },
  ],
  'mover una que ya existe a una tanda borrada': [
    { p_invitation_id: IDS.invitation.individual, p_batch_id: newId(9), p_set_batch: true },
    {
      status: 409,
      code: '23503',
      name: 'insert or update on table "invitations" violates foreign key constraint "invitations_batch_id_fkey"',
      shown: 'Esa tanda ya no existe. Elige otra.',
    },
  ],
  'un evento que no existe': [
    { p_event_id: newId(9) },
    {
      status: 409,
      code: '23503',
      name: 'insert or update on table "invitations" violates foreign key constraint "invitations_event_id_fkey"',
    },
  ],
  ...Object.fromEntries(
    ['3000000000', '+572000000000', '+57300000000', '+5730000000000', 'x+573000000000', '+573abcdefghi'].map(
      (phone): [string, [Partial<SaveArgs>, Expected]] => [
        `el teléfono ${phone}`,
        [
          { p_phone: phone },
          {
            status: 400,
            code: '23514',
            name: 'check constraint "invitations_phone_format"',
            shown: 'El teléfono debe tener 10 dígitos y empezar por 3.',
          },
        ],
      ],
    ),
  ),
};

describe('save_invitation: rechaza sin cambiar nada', () => {
  for (const [name, [values, expected]] of Object.entries(REJECTED)) {
    it(name, async () => {
      const before = setup.storage.text;
      const { error, status } = await callSave(values);
      expect([status, error?.code]).toEqual([expected.status, expected.code]);
      expect(error?.message).toContain(expected.name);
      expect(toUserError(error).message).toBe(expected.shown ?? NOT_SAVED);
      expect(setup.storage.text).toBe(before);
      expect(setup.changes).toEqual([]);
      expect(setup.unhandled).toEqual([]);
    });
  }

  it('mover una que ya existe a una tanda de otro evento', async () => {
    setup.storage.editState((state) => {
      state.invitation_batches[1].event_id = IDS.otherEvent;
    });
    const before = setup.storage.text;
    const { error } = await callSave({
      p_invitation_id: IDS.invitation.group,
      p_batch_id: IDS.batch.empty,
      p_set_batch: true,
    });
    expect(error).toMatchObject({ code: 'P0001', message: 'batch_not_in_event' });
    expect(setup.storage.text).toBe(before);
  });

  it('acepta nombres de 120 caracteres, y un emoji cuenta como uno', async () => {
    const longest = EMOJI.repeat(120);
    const row = await save(newId(1), {
      group_name: longest,
      guests: [{ id: newId(2), full_name: longest }],
    });
    expect([row.group_name, row.guests[0].full_name]).toEqual([longest, longest]);
  });
});

describe('record_arrivals', () => {
  function record(items: unknown, eventId: string = IDS.event) {
    return TestBed.inject(ArrivalsRepository).record(eventId, items as []);
  }

  async function expectRejected(items: unknown, message: string, eventId: string = IDS.event) {
    const before = setup.storage.text;
    const { error, status } = await setup.client.rpc('record_arrivals', {
      p_event_id: eventId,
      p_arrivals: items as [],
    });
    expect([status, error?.code, error?.message]).toEqual([400, 'P0001', message]);
    expect(setup.storage.text).toBe(before);
    expect(setup.changes).toEqual([]);
  }

  it('avisa la llegada nueva, y repetirla conserva la primera sin avisar', async () => {
    const first = { guest_id: IDS.guest.declined, arrived_at: '2026-12-23T01:00:00Z' };
    const second = { ...first, arrived_at: '2026-12-23T01:30:00Z' };
    // Repetida en el mismo envío y en otro.
    const [recorded, repeated] = await record([first, second]);
    expect(recorded.status).toBe('recorded');
    expect(repeated).toEqual({
      guest_id: IDS.guest.declined,
      status: 'already_arrived',
      arrived_at: '2026-12-23T01:00:00+00:00',
      arrived_by: DEMO_USER_ID,
    });
    expect(changeNames()).toEqual([`UPDATE guests ${IDS.guest.declined} ${IDS.event}`]);
    const before = setup.storage.text;
    await expect(record([second])).resolves.toEqual([repeated]);
    expect(setup.storage.text).toBe(before);
    expect(setup.changes).toHaveLength(1);
  });

  it('una llegada futura o sin hora queda en la hora actual', async () => {
    setup.storage.editState((state) => {
      state.guests.push({ ...state.guests[1], id: newId(1) });
    });
    const results = await record([
      { guest_id: IDS.guest.pending, arrived_at: '2026-12-23T02:00:00.001Z' },
      { guest_id: IDS.guest.declined, arrived_at: null },
      { guest_id: newId(1) },
    ]);
    expect(results.map((result) => result.arrived_at)).toEqual([
      '2026-12-23T02:00:00+00:00',
      '2026-12-23T02:00:00+00:00',
      '2026-12-23T02:00:00+00:00',
    ]);
  });

  it('una persona de otro evento o que no existe da not_found y no cambia', async () => {
    const before = setup.storage.text;
    const arrived_at = '2026-12-23T01:00:00Z';
    const results = await record([
      { guest_id: IDS.guest.otherEvent, arrived_at },
      { guest_id: newId(1), arrived_at },
    ]);
    expect(results).toEqual(
      [IDS.guest.otherEvent, newId(1)].map((guest_id) => ({
        guest_id,
        status: 'not_found',
        arrived_at: null,
        arrived_by: null,
      })),
    );
    expect(setup.storage.text).toBe(before);
    expect(setup.changes).toEqual([]);
  });

  it('acepta 500 llegadas y rechaza 501', async () => {
    const items = Array.from({ length: 501 }, () => ({
      guest_id: IDS.guest.pending,
      arrived_at: '2026-12-23T01:00:00Z',
    }));
    await expectRejected(items, 'too_many_arrivals');
    const results = await record(items.slice(1));
    expect(results).toHaveLength(500);
    expect(results.filter((result) => result.status === 'recorded')).toHaveLength(1);
  });

  it('una llegada inválida después de una válida no guarda ninguna', async () => {
    const valid = { guest_id: IDS.guest.pending, arrived_at: '2026-12-23T01:00:00Z' };
    const invalid = [
      { ...valid, guest_id: 'x' },
      { ...valid, guest_id: '' },
      { ...valid, guest_id: null },
      { ...valid, guest_id: 5 },
      { arrived_at: valid.arrived_at },
      { ...valid, arrived_at: 'ayer' },
      { ...valid, arrived_at: '2026-02-30T00:00:00Z' },
      'texto',
      null,
      [],
    ];
    for (const item of invalid) {
      await expectRejected([valid, item], 'invalid_arrival');
    }
  });

  it('exige al menos una llegada y un evento que exista', async () => {
    for (const items of [[], null, {}, 'texto']) {
      await expectRejected(items, 'arrivals_required');
    }
    await expectRejected([], 'not_event_member', newId(1));
  });
});

describe('list_rsvp_log', () => {
  function list(limit: number, offset: number, eventId: string = IDS.event) {
    return TestBed.inject(RsvpLogRepository).list(eventId, { limit, offset });
  }

  /** Sesenta respuestas más, cada una un minuto después de la anterior, guardadas en desorden. */
  function addEntries(): void {
    setup.storage.editState((state) => {
      const base = state.rsvp_log[0];
      const entries = Array.from({ length: 60 }, (_, index) => ({
        ...base,
        id: newId(index),
        created_at: `2026-12-22T10:${String(index).padStart(2, '0')}:00+00:00`,
      }));
      state.rsvp_log = [...entries.slice(30), ...state.rsvp_log, ...entries.slice(0, 30)];
    });
  }

  it('pagina del más nuevo al más viejo, con el total del evento', async () => {
    addEntries();
    const first = await list(2, 0);
    expect(first.total).toBe(62);
    expect(first.items.map((item) => item.id)).toEqual([newId(59), newId(58)]);
    expect((await list(2, 2)).items.map((item) => item.id)).toEqual([newId(57), newId(56)]);
    expect((await list(10, 60)).items.map((item) => item.id)).toEqual([
      IDS.log.declined,
      IDS.log.arrived,
    ]);
    await expect(list(10, 62)).resolves.toEqual({ total: 62, items: [] });
  });

  it('limita la página entre 1 y 50, y sin valores usa 10 desde el principio', async () => {
    addEntries();
    const none = null as unknown as number;
    const sizes = [
      [51, 50],
      [50, 50],
      [0, 1],
      [-5, 1],
      [none, 10],
    ];
    for (const [limit, size] of sizes) {
      expect((await list(limit, 0)).items).toHaveLength(size);
    }
    for (const offset of [-1, none]) {
      expect((await list(1, offset)).items[0].id).toBe(newId(59));
    }
  });

  it('dos respuestas del mismo momento van por id, de mayor a menor', async () => {
    setup.storage.editState((state) => {
      state.rsvp_log[0].created_at = state.rsvp_log[1].created_at;
    });
    expect((await list(10, 0)).items.map((item) => item.id)).toEqual([
      IDS.log.declined,
      IDS.log.arrived,
    ]);
  });

  it('muestra el origen, y el autor solo si sigue siendo miembro del evento', async () => {
    const invitations = TestBed.inject(InvitationsRepository);
    await invitations.setGuestRsvp(IDS.guest.otherEvent, 'accepted');
    // En ese evento el miembro no tiene nombre visible: sale el de su cuenta.
    const [mine] = (await list(10, 0, IDS.otherEvent)).items;
    expect(mine).toMatchObject({
      source: 'team',
      actor_name: 'Organizador Ejemplo',
      guest_name: 'Invitado Aparte',
      group_name: 'Familia Aparte',
    });

    setup.storage.editState((state) => {
      state.rsvp_log[1].actor_id = IDS.helper;
    });
    expect((await list(1, 0)).items[0]).toMatchObject({ source: 'guest', actor_name: 'Ayudante Ejemplo' });
    setup.storage.editState((state) => {
      state.event_members = state.event_members.filter((member) => member.user_id !== IDS.helper);
      state.event_members.push({
        event_id: IDS.otherEvent,
        user_id: IDS.helper,
        role: 'helper',
        display_name: 'Ayudante Ejemplo',
      });
    });
    expect((await list(1, 0)).items[0].actor_name).toBeNull();
    // El repositorio también daría nulo si la RPC omitiera el campo.
    const { data } = await setup.client.rpc('list_rsvp_log', {
      p_event_id: IDS.event,
      p_limit: 1,
      p_offset: 0,
    });
    expect(data).toMatchObject({ items: [{ actor_name: null }] });
  });

  it('un evento sin respuestas da cero, y uno que no existe, un error', async () => {
    await expect(list(10, 0, IDS.otherEvent)).resolves.toEqual({ total: 0, items: [] });
    const { error } = await setup.client.rpc('list_rsvp_log', {
      p_event_id: newId(1),
      p_limit: 10,
      p_offset: 0,
    });
    expect(error).toMatchObject({ code: 'P0001', message: 'not_event_member' });
  });
});
