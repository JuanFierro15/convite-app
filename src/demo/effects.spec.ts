import { DEMO_USER_ID, DemoChange, DemoState } from './index';
import { MINIMAL_IDS as IDS } from './minimal-seed';
import { DemoSetup, NOW, NOW_TEXT, TODAY_IN_BOGOTA, setUpDemo } from './testing/demo-client';

const NEW_ID = '00000000-0000-4000-8099-000000000001';

let setup: DemoSetup;
let now: Date;

function saved(): DemoState {
  return setup.storage.state;
}

function find<Row extends { id: string }>(rows: Row[], id: string): Row {
  const row = rows.find((item) => item.id === id);
  if (!row) {
    throw new Error(`No está la fila ${id}`);
  }
  return row;
}

async function createEvent(): Promise<string> {
  const { data, error } = await setup.client
    .from('events')
    .insert({
      name: 'Evento de ejemplo',
      starts_at: '2027-05-01T15:00:00-05:00',
      rsvp_deadline: '2027-04-20T23:59:59-05:00',
    })
    .select('*')
    .single();
  expect(error).toBeNull();
  return data?.id ?? '';
}

function setRsvp(guestId: string, rsvp: string): PromiseLike<{ error: unknown }> {
  return setup.client.from('guests').update({ rsvp }).eq('id', guestId);
}

beforeEach(() => {
  now = NOW;
  setup = setUpDemo({ now: () => now });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Efectos automáticos de la base', () => {
  it('un evento nuevo toma los valores por defecto, el equipo y sus miembros', async () => {
    const id = await createEvent();
    expect(find(saved().events, id)).toMatchObject({
      event_type: 'other',
      theme_id: 'baby-shower',
      honoree_name: null,
      venue_name: null,
      venue_address: null,
      city: null,
      map_url: null,
      welcome_message: null,
      team_id: IDS.team,
      created_by: DEMO_USER_ID,
      created_at: NOW_TEXT,
      updated_at: NOW_TEXT,
    });
    expect(saved().event_members.filter((member) => member.event_id === id)).toEqual([
      { event_id: id, user_id: DEMO_USER_ID, role: 'owner', display_name: null },
      { event_id: id, user_id: IDS.helper, role: 'helper', display_name: null },
    ]);
  });

  it('las filas que entran sin todas sus columnas toman los valores por defecto', async () => {
    const { client } = setup;
    const inserted = await Promise.all([
      client.from('gifts').insert([{ event_id: IDS.event, name: 'Regalo Nuevo' }]),
      client.from('expense_categories').insert([{ event_id: IDS.event, name: 'Música' }]),
      client.from('team_profiles').insert({ team_id: IDS.team, name: 'Perfil Nuevo' }).select('*').single(),
      client
        .from('invitation_batches')
        .insert({ event_id: IDS.event, name: 'Tanda nueva', rsvp_deadline: NOW_TEXT })
        .select('*')
        .single(),
      client
        .from('expenses')
        .insert({
          event_id: IDS.event,
          category_id: IDS.category.food,
          description: 'Gasto nuevo',
          amount_cop: 1000,
        })
        .select('*')
        .single(),
      client
        .from('expense_payments')
        .insert({
          event_id: IDS.event,
          expense_id: IDS.expense.unpaid,
          amount_cop: 1000,
          paid_by_profile_id: IDS.profile.free,
        })
        .select('*')
        .single(),
    ]);
    expect(inserted.map(({ error }) => error)).toEqual([null, null, null, null, null, null]);

    const state = saved();
    expect(state.gifts.at(-1)).toMatchObject({
      description: null,
      category: null,
      kind: 'unique',
      max_reservations: null,
      sort_order: 0,
      created_at: NOW_TEXT,
    });
    expect(state.expense_categories.at(-1)).toMatchObject({ sort_order: 0, created_at: NOW_TEXT });
    expect(state.team_profiles.at(-1)).toMatchObject({
      sort_order: 0,
      archived_at: null,
      created_at: NOW_TEXT,
    });
    expect(state.invitation_batches.at(-1)).toMatchObject({ created_at: NOW_TEXT });
    expect(state.expenses.at(-1)).toMatchObject({
      task_id: null,
      note: null,
      created_at: NOW_TEXT,
      updated_at: NOW_TEXT,
    });
    // En UTC ya es 23: la fecha por defecto es la de Bogotá.
    expect(state.expense_payments.at(-1)).toMatchObject({
      paid_on: TODAY_IN_BOGOTA,
      created_at: NOW_TEXT,
    });
    for (const rows of [
      state.gifts,
      state.expense_categories,
      state.team_profiles,
      state.invitation_batches,
      state.expenses,
      state.expense_payments,
    ]) {
      expect(rows.at(-1)?.id).toMatch(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
    }
  });

  it('updated_at cambia en eventos, invitaciones y gastos, y created_at no', async () => {
    now = new Date('2026-12-23T03:04:05.678Z');
    await setup.client.from('events').update({ name: 'Otro' }).eq('id', IDS.event).select('*').single();
    await setup.client
      .from('invitations')
      .update({ whatsapp_sent_at: null })
      .eq('id', IDS.invitation.group);
    await setup.client
      .from('expenses')
      .update({ note: 'Otra' })
      .eq('id', IDS.expense.unpaid)
      .select('*')
      .single();
    const updated = '2026-12-23T03:04:05.678+00:00';
    const { events, invitations, expenses } = saved();
    expect(find(events, IDS.event)).toMatchObject({
      updated_at: updated,
      created_at: '2026-12-13T02:00:00+00:00',
    });
    expect(find(events, IDS.otherEvent).updated_at).toBe('2026-12-13T02:00:00+00:00');
    expect(find(invitations, IDS.invitation.group).updated_at).toBe(updated);
    expect(find(invitations, IDS.invitation.individual).updated_at).toBe('2026-12-14T02:00:00+00:00');
    expect(find(expenses, IDS.expense.unpaid).updated_at).toBe(updated);
    expect(find(expenses, IDS.expense.paid).updated_at).toBe('2026-12-17T02:00:00+00:00');
  });

  it('cambiar la respuesta la fecha y la deja en el registro con origen team', async () => {
    await setRsvp(IDS.guest.arrived, 'pending');
    const state = saved();
    expect(find(state.guests, IDS.guest.arrived)).toMatchObject({
      rsvp: 'pending',
      rsvp_updated_at: NOW_TEXT,
      arrived_at: '2026-12-22T02:00:00+00:00',
      arrived_by: IDS.helper,
    });
    expect(state.rsvp_log).toHaveLength(3);
    const { id, ...entry } = state.rsvp_log[2];
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    expect(entry).toEqual({
      event_id: IDS.event,
      invitation_id: IDS.invitation.group,
      guest_id: IDS.guest.arrived,
      previous_rsvp: 'accepted',
      rsvp: 'pending',
      source: 'team',
      actor_id: DEMO_USER_ID,
      created_at: NOW_TEXT,
    });
  });

  it('repetir la misma respuesta no cambia la fecha ni el registro', async () => {
    await setRsvp(IDS.guest.arrived, 'accepted');
    expect(find(saved().guests, IDS.guest.arrived).rsvp_updated_at).toBe('2026-12-18T02:00:00+00:00');
    expect(saved().rsvp_log).toHaveLength(2);
    expect(setup.changes).toEqual([]);
  });

  it('una llegada nueva queda a nombre del usuario y una anterior no se cambia', async () => {
    const arrived_at = '2026-12-22T20:00:00+00:00';
    await setup.client.from('guests').update({ arrived_at }).eq('id', IDS.guest.pending);
    await setup.client.from('guests').update({ arrived_at }).eq('id', IDS.guest.arrived);
    const { guests } = saved();
    expect(find(guests, IDS.guest.pending)).toMatchObject({ arrived_at, arrived_by: DEMO_USER_ID });
    expect(find(guests, IDS.guest.arrived)).toMatchObject({
      arrived_at: '2026-12-22T02:00:00+00:00',
      arrived_by: IDS.helper,
    });
  });

  it('borrar una invitación se lleva sus personas, reservas y registro, y nada más', async () => {
    const before = saved();
    await setup.client.from('invitations').delete().eq('id', IDS.invitation.group);
    const { invitations, guests, gift_reservations, rsvp_log, ...others } = saved();
    expect(invitations.map((row) => row.id)).toEqual([
      IDS.invitation.individual,
      IDS.invitation.otherEvent,
    ]);
    expect(guests.map((row) => row.id)).toEqual([IDS.guest.declined, IDS.guest.otherEvent]);
    expect(gift_reservations.map((row) => row.id)).toEqual([IDS.reservation.repeatableIndividual]);
    expect(rsvp_log.map((row) => row.id)).toEqual([IDS.log.declined]);
    expect({ ...before, ...others }).toEqual(before);
  });

  it('borrar un regalo se lleva sus reservas, y nada más', async () => {
    const before = saved();
    await setup.client.from('gifts').delete().eq('id', IDS.gift.repeatable);
    const { gifts, gift_reservations, ...others } = saved();
    expect(gifts.map((row) => row.id)).toEqual([IDS.gift.unique, IDS.gift.free, IDS.gift.suggestion]);
    expect(gift_reservations.map((row) => row.id)).toEqual([IDS.reservation.unique]);
    expect({ ...before, ...others }).toEqual(before);
  });

  it('borrar un gasto se lleva sus abonos y deja la tarea', async () => {
    const before = saved();
    await setup.client.from('expenses').delete().eq('id', IDS.expense.paid);
    const { expenses, expense_payments, ...others } = saved();
    expect(expenses.map((row) => row.id)).toEqual([IDS.expense.unpaid]);
    expect(expense_payments).toEqual([]);
    expect({ ...before, ...others }).toEqual(before);
  });
});

describe('Avisos de cambios', () => {
  function sorted(changes: readonly DemoChange[]): string[] {
    return changes.map(({ table, type, id, eventId }) => [type, table, id, eventId].join(' ')).sort();
  }

  it('avisa después de guardar', async () => {
    let state: DemoState | undefined;
    setup.server.onChange(() => {
      state = saved();
    });
    await setup.client.from('gifts').delete().eq('id', IDS.gift.suggestion);
    expect(state?.gifts).toHaveLength(3);
  });

  it('avisa la fila borrada y las que se van con ella', async () => {
    await setup.client.from('invitations').delete().eq('id', IDS.invitation.group);
    expect(sorted(setup.changes)).toEqual(
      [
        `DELETE invitations ${IDS.invitation.group} ${IDS.event}`,
        `DELETE guests ${IDS.guest.arrived} ${IDS.event}`,
        `DELETE guests ${IDS.guest.pending} ${IDS.event}`,
        `DELETE gift_reservations ${IDS.reservation.unique} ${IDS.event}`,
        `DELETE gift_reservations ${IDS.reservation.repeatableGroup} ${IDS.event}`,
        `DELETE rsvp_log ${IDS.log.arrived} ${IDS.event}`,
      ].sort(),
    );
  });

  it('avisa el evento nuevo y sus miembros', async () => {
    const id = await createEvent();
    expect(sorted(setup.changes)).toEqual(
      [
        `INSERT events ${id} ${id}`,
        `INSERT event_members ${DEMO_USER_ID} ${id}`,
        `INSERT event_members ${IDS.helper} ${id}`,
      ].sort(),
    );
  });

  it('avisa el cambio de una persona y su registro', async () => {
    await setRsvp(IDS.guest.otherEvent, 'accepted');
    const log = saved().rsvp_log[2].id;
    expect(setup.changes).toEqual([
      { table: 'guests', type: 'UPDATE', id: IDS.guest.otherEvent, eventId: IDS.otherEvent },
      { table: 'rsvp_log', type: 'INSERT', id: log, eventId: IDS.otherEvent },
    ]);
  });

  it('el presupuesto se identifica por su evento y un perfil no tiene evento', async () => {
    await setup.client
      .from('event_budgets')
      .upsert({ event_id: IDS.event, budget_cop: 5 }, { onConflict: 'event_id' });
    await setup.client.from('team_profiles').delete().eq('id', IDS.profile.free);
    expect(setup.changes).toEqual([
      { table: 'event_budgets', type: 'UPDATE', id: IDS.event, eventId: IDS.event },
      { table: 'team_profiles', type: 'DELETE', id: IDS.profile.free, eventId: null },
    ]);
  });

  it('avisa cada fila de una inserción múltiple', async () => {
    await setup.client.from('gifts').insert([
      { event_id: IDS.event, name: 'Uno' },
      { event_id: IDS.otherEvent, name: 'Dos' },
    ]);
    const [one, two] = saved().gifts.slice(4);
    expect(setup.changes).toEqual([
      { table: 'gifts', type: 'INSERT', id: one.id, eventId: IDS.event },
      { table: 'gifts', type: 'INSERT', id: two.id, eventId: IDS.otherEvent },
    ]);
  });

  it('no avisa si la operación falla, si no hay filas o si solo lee', async () => {
    await setup.client.from('invitation_batches').delete().eq('id', IDS.batch.used);
    await setup.client.from('gifts').delete().eq('id', NEW_ID);
    await setRsvp(NEW_ID, 'accepted');
    await setup.client.from('tasks').select('*').eq('event_id', IDS.event);
    setup.storage.full = true;
    await setup.client.from('gifts').delete().eq('id', IDS.gift.suggestion);
    expect(setup.changes).toEqual([]);
  });

  it('un oyente que se quita deja de recibir, y los demás siguen', async () => {
    const received: string[] = [];
    const listener = (change: DemoChange) => received.push(change.id);
    const stopFirst = setup.server.onChange(listener);
    setup.server.onChange(listener);
    await setup.client.from('gifts').delete().eq('id', IDS.gift.suggestion);
    expect(received).toEqual([IDS.gift.suggestion, IDS.gift.suggestion]);
    stopFirst();
    stopFirst();
    await setup.client.from('gifts').delete().eq('id', IDS.gift.free);
    expect(received).toHaveLength(3);
  });

  it('un oyente que se suscribe otra vez durante el aviso recibe el cambio una sola vez', async () => {
    let calls = 0;
    let stop: () => void;
    const listener = () => {
      calls += 1;
      stop();
      // El tope hace que un aviso sin fin falle en vez de colgar la prueba.
      if (calls < 5) {
        stop = setup.server.onChange(listener);
      }
    };
    stop = setup.server.onChange(listener);
    await setup.client.from('gifts').delete().eq('id', IDS.gift.suggestion);
    expect(calls).toBe(1);
  });

  it('un oyente que otro quita durante el aviso ya no lo recibe', async () => {
    const received: string[] = [];
    setup.server.onChange(() => stopSecond());
    const stopSecond = setup.server.onChange((change) => received.push(change.id));
    await setup.client.from('gifts').delete().eq('id', IDS.gift.suggestion);
    expect(received).toEqual([]);
  });

  it('un oyente que falla no afecta a los demás ni a la respuesta', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const failure = new Error('falla del oyente');
    const received: string[] = [];
    setup.server.onChange(() => {
      throw failure;
    });
    setup.server.onChange((change) => received.push(change.id));
    const { error, status } = await setup.client.from('gifts').delete().eq('id', IDS.gift.suggestion);
    expect(error).toBeNull();
    expect(status).toBe(204);
    expect(received).toEqual([IDS.gift.suggestion]);
    expect(errors).toHaveBeenCalledExactlyOnceWith('Demo: falló un oyente de cambios', failure);
  });
});
