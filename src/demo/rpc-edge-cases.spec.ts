import { TestBed } from '@angular/core/testing';
import { InvitationsRepository } from '../app/core/data/invitations.repository';
import { TasksRepository } from '../app/core/data/tasks.repository';
import { MINIMAL_IDS as IDS } from './minimal-seed';
import { DemoSetup, NOW, provideDemo, setUpDemo, signInDemo } from './testing/demo-client';

const NEW_ID = '00000000-0000-4000-8099-000000000001';
const OTHER_ID = '00000000-0000-4000-8099-0000000000ab';

describe('RPC: casos poco comunes', () => {
  let setup: DemoSetup;
  let now: Date;

  beforeEach(async () => {
    now = NOW;
    setup = setUpDemo({ now: () => now });
    provideDemo(setup);
    await signInDemo(setup.client);
  });

  function saveTask(values: Record<string, unknown>) {
    return setup.client.rpc('save_task', {
      p_task_id: NEW_ID,
      p_event_id: IDS.event,
      p_title: 'Tarea',
      p_note: '',
      p_assignee_profile_id: null as unknown as string,
      p_due_date: '2027-01-05',
      p_expense_action: 'keep',
      p_expense: null,
      ...values,
    });
  }

  it('borrar con abonos sin pedir el gasto lo conserva sin tarea', async () => {
    await expect(TestBed.inject(TasksRepository).remove(IDS.task.withExpense, false)).resolves.toEqual({
      deleted_expense: false,
    });
    expect(setup.storage.state.expenses.map((e) => e.task_id)).toEqual([null, null]);
    expect(setup.storage.state.expense_payments).toHaveLength(2);
  });

  it('repetir un guardado idéntico no avisa ni cambia', async () => {
    const save = () =>
      TestBed.inject(InvitationsRepository).save(IDS.event, NEW_ID, {
        kind: 'group',
        group_name: 'Familia',
        phone: null,
        guests: [
          { id: OTHER_ID, full_name: 'Uno' },
          { id: IDS.gift.unique, full_name: 'Dos' },
        ],
      });
    await save();
    const before = setup.storage.text;
    setup.changes.length = 0;
    await save();
    expect(setup.storage.text).toBe(before);
    expect(setup.changes).toEqual([]);
  });

  it('la misma persona repetida con otra mayúscula da 21000', async () => {
    const before = setup.storage.text;
    const { error } = await setup.client.rpc('save_invitation', {
      p_invitation_id: NEW_ID,
      p_event_id: IDS.event,
      p_group_name: 'Familia',
      p_phone: '',
      p_guests: [
        { id: OTHER_ID, full_name: 'Uno' },
        { id: OTHER_ID.toUpperCase(), full_name: 'Dos' },
      ],
      p_kind: 'group',
      p_known_guest_ids: [],
      p_batch_id: null as unknown as string,
      p_set_batch: false,
    });
    expect(error?.code).toBe('21000');
    expect(setup.storage.text).toBe(before);
  });

  it('la llegada con zona de Bogotá se guarda en UTC', async () => {
    const { data } = await setup.client.rpc('record_arrivals', {
      p_event_id: IDS.event,
      p_arrivals: [{ guest_id: IDS.guest.declined, arrived_at: '2026-12-22T20:00:00-05:00' }],
    });
    expect((data as { arrived_at: string }[])[0].arrived_at).toBe('2026-12-23T01:00:00+00:00');
  });

  it('gasto nuevo con monto decimal o fuera de rango no cambia nada', async () => {
    for (const [amount_cop, code] of [
      [1.5, '22P02'],
      [3_000_000_000, '22003'],
    ] as const) {
      const before = setup.storage.text;
      const { error } = await saveTask({
        p_expense_action: 'new',
        p_expense: { id: OTHER_ID, category_id: IDS.category.food, description: 'x', amount_cop },
      });
      expect(error?.code).toBe(code);
      expect(setup.storage.text).toBe(before);
    }
  });

  it('tarea nueva con evento inexistente y perfil da profile_wrong_team, como el disparador', async () => {
    const { error } = await saveTask({ p_event_id: OTHER_ID, p_assignee_profile_id: IDS.profile.payer });
    expect(error?.message).toBe('profile_wrong_team');
  });

  it('dos pestañas: la segunda respuesta parte de lo que guardó la primera', async () => {
    const second = setUpDemo({ storage: setup.storage });
    await setup.client.rpc('set_rsvp', { p_code: 'AAAAAAAAA2', p_guest_id: IDS.guest.pending, p_rsvp: 'declined' });
    await second.client.rpc('set_rsvp', { p_code: 'AAAAAAAAA2', p_guest_id: IDS.guest.arrived, p_rsvp: 'declined' });
    expect(setup.storage.state.rsvp_log).toHaveLength(4);
  });

  it('el autor desconocido llega como null, no se omite', async () => {
    const { data } = await setup.client.rpc('list_rsvp_log', {
      p_event_id: IDS.event,
      p_limit: 1,
      p_offset: 0,
    });
    expect((data as { items: object[] }).items[0]).toHaveProperty('actor_name', null);
  });
});
