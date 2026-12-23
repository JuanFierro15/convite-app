import { Database } from '../app/core/supabase/database.types';
import { DEMO_ORIGIN } from './index';
import { MINIMAL_IDS as IDS } from './minimal-seed';
import { DemoSetup, setUpDemo, signInDemo } from './testing/demo-client';

type Functions = Database['public']['Functions'];
type RpcName = keyof Functions;

const NEW_ID = '00000000-0000-4000-8099-000000000001';
const GUEST_ID = '00000000-0000-4000-8099-000000000002';
const LONG = 200_000;

/** Una llamada válida por RPC, con los parámetros que manda la app. */
const VALID: { [N in RpcName]: Required<Functions[N]['Args']> } = {
  get_invitation: { p_code: 'AAAAAAAAA2' },
  set_rsvp: { p_code: 'AAAAAAAAA2', p_guest_id: IDS.guest.pending, p_rsvp: 'accepted' },
  get_gifts: { p_code: 'AAAAAAAAA2' },
  reserve_gift: { p_code: 'AAAAAAAAA2', p_gift_id: IDS.gift.free },
  release_gift: { p_code: 'AAAAAAAAA2', p_gift_id: IDS.gift.unique },
  save_invitation: {
    p_invitation_id: NEW_ID,
    p_event_id: IDS.event,
    p_group_name: 'Familia Nueva',
    p_phone: '',
    p_guests: [{ id: GUEST_ID, full_name: 'Persona Nueva' }],
    p_kind: 'group',
    p_known_guest_ids: [],
    p_batch_id: null,
    p_set_batch: false,
  },
  save_task: {
    p_task_id: NEW_ID,
    p_event_id: IDS.event,
    p_title: 'Tarea nueva',
    p_note: 'Nota de ejemplo',
    p_assignee_profile_id: IDS.profile.payer,
    p_due_date: '2027-01-05',
    p_expense_action: 'keep',
    p_expense: null,
  },
  delete_task: { p_task_id: IDS.task.done, p_delete_expense: false },
  set_task_done: { p_task_id: IDS.task.withExpense, p_done: true },
  record_arrivals: {
    p_event_id: IDS.event,
    p_arrivals: [{ guest_id: IDS.guest.pending, arrived_at: '2026-12-23T01:00:00Z' }],
  },
  list_rsvp_log: { p_event_id: IDS.event, p_limit: 10, p_offset: 0 },
  can_manage_profiles: { p_event_id: IDS.event },
};

const NAMES = Object.keys(VALID) as RpcName[];
const READERS: RpcName[] = ['get_invitation', 'get_gifts', 'list_rsvp_log', 'can_manage_profiles'];
const FOR_GUESTS: RpcName[] = [
  'get_invitation',
  'set_rsvp',
  'get_gifts',
  'reserve_gift',
  'release_gift',
];

let setup: DemoSetup;
let errors: ReturnType<typeof vi.spyOn>;

/** Los argumentos equivocados no caben en los tipos de la app. */
function call(name: string, args: unknown) {
  return setup.client.rpc(name as RpcName, args as never);
}

async function expectUnhandled(name: string, args: unknown): Promise<void> {
  const before = setup.storage.text;
  setup.unhandled.length = 0;
  errors.mockClear();
  const { data, error, status } = await call(name, args);
  const path = `/rest/v1/rpc/${name}`;
  expect([status, error?.code, data]).toEqual([501, 'DEMO_NO_PREVISTO', null]);
  expect(setup.unhandled).toEqual([{ method: 'POST', path }]);
  expect(errors).toHaveBeenCalledExactlyOnceWith('Demo: llamada no prevista', 'POST', path);
  expect(setup.storage.text).toBe(before);
  expect(setup.changes).toEqual([]);
}

async function expectError(name: RpcName, args: unknown, code: string): Promise<void> {
  const before = setup.storage.text;
  const { error } = await call(name, args);
  expect(error?.code).toBe(code);
  expect(setup.storage.text).toBe(before);
  expect(setup.changes).toEqual([]);
}

beforeEach(async () => {
  errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  setup = setUpDemo();
  await signInDemo(setup.client);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Lista cerrada de RPC', () => {
  for (const name of NAMES) {
    describe(name, () => {
      const args: Record<string, unknown> = VALID[name];

      it('atiende la llamada de la app', async () => {
        const { error, status } = await call(name, args);
        expect([error, status]).toEqual([null, 200]);
        expect(setup.unhandled).toEqual([]);
      });

      it('no atiende un parámetro de más, con otro nombre o que falte', async () => {
        await expectUnhandled(name, { ...args, p_extra: 1 });
        for (const param of Object.keys(args)) {
          const { [param]: value, ...others } = args;
          await expectUnhandled(name, others);
          await expectUnhandled(name, { ...others, [`${param}x`]: value });
        }
      });

      for (const param of Object.keys(args).filter((key) => /_id$/.test(key))) {
        it(`rechaza ${param} si no es un uuid`, async () => {
          await expectError(name, { ...args, [param]: 'no-es-un-uuid' }, '22P02');
          await expectUnhandled(name, { ...args, [param]: 5 });
        });
      }

      it('no atiende un cuerpo que no es un objeto', async () => {
        for (const body of ['[]', 'null', '"texto"', '5', '{"p_code":', undefined]) {
          const before = setup.storage.text;
          const response = await setup.server.fetch(`${DEMO_ORIGIN}/rest/v1/rpc/${name}`, {
            method: 'POST',
            body,
          });
          expect(response.status).toBe(501);
          expect(setup.storage.text).toBe(before);
        }
        expect(setup.unhandled).toHaveLength(6);
      });

      it(
        FOR_GUESTS.includes(name) ? 'funciona sin sesión' : 'exige sesión',
        async () => {
          await setup.client.auth.signOut();
          const before = setup.storage.text;
          const { error, status } = await call(name, args);
          if (FOR_GUESTS.includes(name)) {
            expect([error, status]).toEqual([null, 200]);
          } else {
            expect(status).toBe(401);
            expect(error).toMatchObject({
              code: '42501',
              message: `permission denied for function ${name}`,
            });
            expect(setup.storage.text).toBe(before);
          }
        },
      );

      it('con el almacenamiento lleno, lee pero no cambia nada', async () => {
        const before = setup.storage.text;
        setup.storage.full = true;
        const { error } = await call(name, args);
        expect(error?.code).toBe(READERS.includes(name) ? undefined : '53100');
        expect(setup.storage.text).toBe(before);
        expect(setup.changes).toEqual([]);
      });
    });
  }

  it('no atiende una RPC que no existe', async () => {
    for (const name of ['get_invitation2', 'constructor', 'get_invitation/', '', 'GET_INVITATION']) {
      await expectUnhandled(name, VALID.get_invitation);
    }
  });

  it('no atiende un valor de otro tipo ni un nulo que la función no trata', async () => {
    const wrong: [name: RpcName, values: Record<string, unknown>][] = [
      ['get_invitation', { p_code: null }],
      ['get_invitation', { p_code: 5 }],
      ['save_invitation', { p_set_batch: 'true' }],
      ['save_invitation', { p_known_guest_ids: IDS.guest.pending }],
      ['save_invitation', { p_known_guest_ids: [5] }],
      ['save_invitation', { p_guests: [null] }],
      ['save_invitation', { p_guests: [{ id: GUEST_ID }] }],
      ['save_invitation', { p_guests: [{ id: GUEST_ID, full_name: 'Persona', rsvp: 'accepted' }] }],
      ['save_task', { p_title: null }],
      ['save_task', { p_expense: { id: IDS.expense.unpaid } }],
      ['save_task', { p_expense_action: 'unlink', p_expense: { id: IDS.expense.unpaid } }],
      ['save_task', { p_expense_action: 'link' }],
      ['save_task', { p_expense_action: 'link', p_expense: { id: IDS.expense.unpaid, otro: 1 } }],
      ['save_task', { p_expense_action: 'new', p_expense: { id: IDS.expense.unpaid } }],
      ['set_task_done', { p_done: null }],
      ['delete_task', { p_delete_expense: 1 }],
      [
        'record_arrivals',
        { p_arrivals: [{ guest_id: IDS.guest.pending, arrived_at: null, arrived_by: IDS.helper }] },
      ],
      ['list_rsvp_log', { p_limit: '10' }],
    ];
    for (const [name, values] of wrong) {
      await expectUnhandled(name, { ...VALID[name], ...values });
    }
  });

  it('un identificador mal escrito dentro de una lista también se rechaza', async () => {
    await expectError('save_invitation', { ...VALID.save_invitation, p_known_guest_ids: [NEW_ID, 'x'] }, '22P02');
    await expectError(
      'save_invitation',
      { ...VALID.save_invitation, p_guests: [{ id: 'x', full_name: 'Persona' }] },
      '22P02',
    );
  });

  it('no atiende otro método, otra consulta ni otras cabeceras', async () => {
    const url = `${DEMO_ORIGIN}/rest/v1/rpc/get_invitation`;
    const body = JSON.stringify(VALID.get_invitation);
    const calls: [url: string, init: RequestInit][] = [
      [`${url}?p_code=AAAAAAAAA2`, { method: 'GET' }],
      [url, { method: 'PUT', body }],
      [`${url}?select=event`, { method: 'POST', body }],
      [url, { method: 'POST', body, headers: { Prefer: 'count=exact' } }],
      [url, { method: 'POST', body, headers: { Accept: 'application/vnd.pgrst.object+json' } }],
      [url, { method: 'POST', body, headers: { 'Content-Profile': 'private' } }],
    ];
    for (const [target, init] of calls) {
      expect((await setup.server.fetch(target, init)).status).toBe(501);
    }
    expect(setup.unhandled).toHaveLength(calls.length);
    expect((await setup.server.fetch(url, { method: 'POST', body })).status).toBe(200);
  });

  it('responde rápido a 200.000 caracteres en el código o en el nombre', async () => {
    const start = performance.now();
    for (const code of ['A'.repeat(LONG), '-'.repeat(LONG), 'a-'.repeat(LONG / 2)]) {
      const { data, error } = await call('get_invitation', { p_code: code });
      expect([data, error]).toEqual([null, null]);
    }
    const response = await setup.server.fetch(`${DEMO_ORIGIN}/rest/v1/rpc/${'a'.repeat(LONG)}`, {
      method: 'POST',
      body: '{}',
    });
    expect(response.status).toBe(501);
    expect(performance.now() - start).toBeLessThan(1000);
  });
});
