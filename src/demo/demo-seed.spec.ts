import { TestBed } from '@angular/core/testing';
import { ArrivalsRepository } from '../app/core/arrivals/arrivals.repository';
import { BudgetRepository } from '../app/core/data/budget.repository';
import { EventsRepository } from '../app/core/data/events.repository';
import { GiftsRepository } from '../app/core/data/gifts.repository';
import { GuestApiService } from '../app/core/data/guest-api.service';
import { InvitationBatchesRepository } from '../app/core/data/invitation-batches.repository';
import { InvitationsRepository } from '../app/core/data/invitations.repository';
import { TasksRepository } from '../app/core/data/tasks.repository';
import { TeamProfilesRepository } from '../app/core/data/team-profiles.repository';
import { EventContextService } from '../app/core/events/event-context.service';
import { SupabasePhotoStorageTransport } from '../app/core/photos/photo-storage.transport';
import { PhotosRepository } from '../app/core/photos/photos.repository';
import { arrivalCounts } from '../app/core/utils/arrival-counts';
import { budgetSummary } from '../app/core/utils/budget-summary';
import { expenseStatus } from '../app/core/utils/expense-status';
import { invitationStatus, rsvpCounts } from '../app/core/utils/invitation-status';
import { paginate } from '../app/core/utils/pagination';
import { isReminderRecipient, reminderWindowOpen } from '../app/core/utils/reminders';
import { groupTasks } from '../app/core/utils/task-groups';
import { insertRows } from './engine';
import {
  DEMO_GUEST_CODE,
  DEMO_USER_ID,
  DemoState,
  DemoTables,
  PHOTO_ASSETS,
  TableName,
  createDemoSeed,
} from './index';
import { RULES, TableRules, WritableTable } from './rules';
import { COLUMNS, TABLE_NAMES, columnSpec } from './schema';
import { DemoSetup, NOW, provideDemo, setUpDemo, signInDemo } from './testing/demo-client';
import type { Transaction } from './transaction';
import { castValue, instant } from './values';

const MAIN = '00000000-0000-4000-8003-000000000001';
const BIRTHDAY = '00000000-0000-4000-8003-000000000002';
const TEAM = '00000000-0000-4000-8001-000000000001';
const HELPER = '00000000-0000-4000-8002-000000000001';
const SECOND_BATCH = '00000000-0000-4000-8005-000000000001';
const NEW_ID = '00000000-0000-4000-8099-000000000001';

/** Horas de visita con las fechas que deben salir, en UTC (Bogotá va cinco horas atrás). */
const VISITS = [
  {
    name: 'medianoche en Bogotá',
    now: '2026-12-22T05:00:00.000Z',
    today: '2026-12-22',
    start: '2027-01-12T20:00:00+00:00',
    closed: '2026-12-20T04:59:59+00:00',
    open: '2027-01-02T04:59:59+00:00',
    birthday: '2026-12-23T21:00:00+00:00',
  },
  {
    name: 'un minuto antes de medianoche',
    now: '2026-12-22T04:59:00.000Z',
    today: '2026-12-21',
    start: '2027-01-11T20:00:00+00:00',
    closed: '2026-12-19T04:59:59+00:00',
    open: '2027-01-01T04:59:59+00:00',
    birthday: '2026-12-22T21:00:00+00:00',
  },
  {
    name: 'fin de mes en la noche',
    now: '2026-05-01T04:30:00.000Z',
    today: '2026-04-30',
    start: '2026-05-21T20:00:00+00:00',
    closed: '2026-04-28T04:59:59+00:00',
    open: '2026-05-11T04:59:59+00:00',
    birthday: '2026-05-01T21:00:00+00:00',
  },
  {
    name: 'último instante del 31 de diciembre',
    now: '2027-01-01T04:59:59.999Z',
    today: '2026-12-31',
    start: '2027-01-21T20:00:00+00:00',
    closed: '2026-12-29T04:59:59+00:00',
    open: '2027-01-11T04:59:59+00:00',
    birthday: '2027-01-01T21:00:00+00:00',
  },
  {
    name: '28 de febrero de un año normal',
    now: '2027-02-28T17:00:00.000Z',
    today: '2027-02-28',
    start: '2027-03-21T20:00:00+00:00',
    closed: '2027-02-26T04:59:59+00:00',
    open: '2027-03-11T04:59:59+00:00',
    birthday: '2027-03-01T21:00:00+00:00',
  },
  {
    name: '28 de febrero de un bisiesto',
    now: '2028-02-28T17:00:00.123Z',
    today: '2028-02-28',
    start: '2028-03-20T20:00:00+00:00',
    closed: '2028-02-26T04:59:59+00:00',
    open: '2028-03-10T04:59:59+00:00',
    birthday: '2028-02-29T21:00:00+00:00',
  },
  {
    name: '29 de febrero',
    now: '2028-02-29T23:15:00.000Z',
    today: '2028-02-29',
    start: '2028-03-21T20:00:00+00:00',
    closed: '2028-02-27T04:59:59+00:00',
    open: '2028-03-11T04:59:59+00:00',
    birthday: '2028-03-01T21:00:00+00:00',
  },
];

type Rows<T extends TableName> = DemoTables[T];
type Constraint<T extends TableName> = readonly [
  name: string,
  holds: (state: DemoState, row: Rows<T>) => boolean
];

function byId<Row extends { id: string }>(
  rows: readonly Row[],
  id: string | null
): Row | undefined {
  return rows.find((row) => row.id === id);
}

function isOnly<Row>(rows: readonly Row[], row: Row, key: (item: Row) => string | null): boolean {
  return key(row) === null || rows.filter((other) => key(other) === key(row)).length === 1;
}

function lengthOf(text: string): number {
  return [...text].length;
}

function inRange(value: number, min: number, max: number): boolean {
  return value >= min && value <= max;
}

function hasEvent(state: DemoState, row: { event_id: string }): boolean {
  return byId(state.events, row.event_id) !== undefined;
}

function isMember(state: DemoState, event_id: string, user_id: string | null): boolean {
  return state.event_members.some((row) => row.event_id === event_id && row.user_id === user_id);
}

const RSVP = ['pending', 'accepted', 'declined'];

/** Reglas de supabase/migrations que rules.ts no tiene. */
const CONSTRAINTS: { [T in TableName]?: readonly Constraint<T>[] } = {
  event_members: [
    ['event_members_event_id_fkey', hasEvent],
    [
      'event_members_pkey',
      (state, row) => isOnly(state.event_members, row, (item) => item.event_id + item.user_id),
    ],
    ['event_members_role_valid', (_, row) => ['owner', 'helper'].includes(row.role)],
    [
      'event_members_display_name_length',
      (_, row) => row.display_name === null || inRange(lengthOf(row.display_name.trim()), 1, 40),
    ],
    [
      'event_members_user_id_fkey',
      (state, row) => state.team.members.some((member) => member.user_id === row.user_id),
    ],
  ],
  invitations: [
    ['invitations_event_id_fkey', hasEvent],
    ['invitations_code_key', (state, row) => isOnly(state.invitations, row, (item) => item.code)],
    ['invitations_code_format', (_, row) => /^[A-HJ-NP-Z2-9]{10}$/.test(row.code)],
    ['invitations_group_name_length', (_, row) => inRange(lengthOf(row.group_name), 1, 120)],
    [
      'invitations_phone_format',
      (_, row) => row.phone === null || /^\+573[0-9]{9}$/.test(row.phone),
    ],
    ['invitations_kind_valid', (_, row) => ['group', 'individual'].includes(row.kind)],
    [
      'batch_not_in_event',
      (state, row) =>
        row.batch_id === null ||
        byId(state.invitation_batches, row.batch_id)?.event_id === row.event_id,
    ],
    [
      'guests_required',
      (state, row) => state.guests.some((guest) => guest.invitation_id === row.id),
    ],
    [
      'individual_requires_one_guest',
      (state, row) =>
        row.kind !== 'individual' ||
        state.guests
          .filter((guest) => guest.invitation_id === row.id)
          .map((guest) => guest.full_name)
          .join() === row.group_name,
    ],
  ],
  guests: [
    [
      'guests_same_event',
      (state, row) => byId(state.invitations, row.invitation_id)?.event_id === row.event_id,
    ],
    ['guests_full_name_length', (_, row) => inRange(lengthOf(row.full_name), 1, 120)],
    ['guests_rsvp_valid', (_, row) => RSVP.includes(row.rsvp)],
    ['guests_arrived_by', (_, row) => (row.arrived_at === null) === (row.arrived_by === null)],
    [
      'guests_arrived_by_member',
      (state, row) => row.arrived_by === null || isMember(state, row.event_id, row.arrived_by),
    ],
    [
      'guests_sort_order',
      (state, row) =>
        isOnly(state.guests, row, (item) => `${item.invitation_id} ${item.sort_order}`),
    ],
  ],
  gift_reservations: [
    [
      'gift_not_reservable',
      (state, row) =>
        ['unique', 'repeatable', 'free'].includes(byId(state.gifts, row.gift_id)?.kind ?? ''),
    ],
    [
      'gift_event_mismatch',
      (state, row) => byId(state.gifts, row.gift_id)?.event_id === row.event_id,
    ],
    [
      'invitation_event_mismatch',
      (state, row) => byId(state.invitations, row.invitation_id)?.event_id === row.event_id,
    ],
    [
      'is_unique',
      (state, row) => row.is_unique === (byId(state.gifts, row.gift_id)?.kind === 'unique'),
    ],
    [
      'gift_reservations_gift_invitation_key',
      (state, row) =>
        isOnly(state.gift_reservations, row, (item) => item.gift_id + item.invitation_id),
    ],
    [
      'gift_reservations_one_per_unique_gift',
      (state, row) =>
        isOnly(state.gift_reservations, row, (item) => (item.is_unique ? item.gift_id : null)),
    ],
    [
      'gift_full',
      (state, row) => {
        const max = byId(state.gifts, row.gift_id)?.max_reservations ?? Infinity;
        return state.gift_reservations.filter((item) => item.gift_id === row.gift_id).length <= max;
      },
    ],
  ],
  rsvp_log: [
    [
      'rsvp_log_guest',
      (state, row) => {
        const guest = byId(state.guests, row.guest_id);
        return guest?.invitation_id === row.invitation_id && guest.event_id === row.event_id;
      },
    ],
    ['rsvp_log_rsvp_valid', (_, row) => RSVP.includes(row.rsvp)],
    [
      'rsvp_log_previous_rsvp_valid',
      (_, row) => row.previous_rsvp === null || RSVP.includes(row.previous_rsvp),
    ],
    ['rsvp_log_changes', (_, row) => row.previous_rsvp !== row.rsvp],
    ['rsvp_log_source_valid', (_, row) => ['guest', 'team'].includes(row.source)],
    [
      'rsvp_log_actor',
      (state, row) =>
        row.source === 'guest'
          ? row.actor_id === null
          : isMember(state, row.event_id, row.actor_id),
    ],
  ],
  tasks: [
    ['tasks_event_id_fkey', hasEvent],
    ['tasks_title_length', (_, row) => inRange(lengthOf(row.title.trim()), 1, 120)],
    ['tasks_note_length', (_, row) => row.note === null || lengthOf(row.note) <= 500],
    ['tasks_done_by_requires_done_at', (_, row) => row.done_by === null || row.done_at !== null],
    [
      'tasks_done_by_member',
      (state, row) => row.done_by === null || isMember(state, row.event_id, row.done_by),
    ],
    [
      'tasks_check_assignee',
      (state, row) => {
        const profile = byId(state.team_profiles, row.assignee_profile_id);
        const event = byId(state.events, row.event_id);
        return (
          row.assignee_profile_id === null ||
          (profile?.team_id === event?.team_id && profile?.archived_at === null)
        );
      },
    ],
  ],
  expenses: [
    [
      'expenses_task_same_event',
      (state, row) =>
        row.task_id === null || byId(state.tasks, row.task_id)?.event_id === row.event_id,
    ],
    ['expenses_task_id_key', (state, row) => isOnly(state.expenses, row, (item) => item.task_id)],
  ],
  event_budgets: [
    [
      'event_budgets_pkey',
      (state, row) => isOnly(state.event_budgets, row, (item) => item.event_id),
    ],
  ],
  event_photos: [
    ['event_photos_event_id_fkey', hasEvent],
    ['event_photos_uploaded_by', (state, row) => isMember(state, row.event_id, row.uploaded_by)],
    ['event_photos_width_valid', (_, row) => inRange(row.width, 1, 1600)],
    ['event_photos_height_valid', (_, row) => inRange(row.height, 1, 1600)],
    ['event_photos_size_valid', (_, row) => inRange(row.size_bytes, 1, 2_097_152)],
    ['event_photos_thumb_size_valid', (_, row) => inRange(row.thumb_size_bytes, 1, 2_097_152)],
    ['photo_path', (_, row) => row.photo_path === `${row.event_id}/${row.id}.jpg`],
    ['thumb_path', (_, row) => row.thumb_path === `${row.event_id}/${row.id}_thumb.jpg`],
    [
      'photo_limit_reached',
      (state, row) =>
        state.event_photos.filter((photo) => photo.event_id === row.event_id).length <= 300,
    ],
    [
      'photo_files_missing',
      (state, row) =>
        PHOTO_ASSETS.has(state.photoAssets[row.photo_path]) &&
        PHOTO_ASSETS.has(state.photoAssets[row.thumb_path]),
    ],
  ],
};

/** Las filas que ya valen se guardan igual a como las escribiría la base. */
function isStoredValue(table: TableName, column: string, value: unknown): boolean {
  if (value === null) {
    return columnSpec(table, column).nullable;
  }
  if (COLUMNS[table][column as keyof (typeof COLUMNS)[typeof table]] === 'boolean') {
    return typeof value === 'boolean';
  }
  try {
    return castValue(columnSpec(table, column).type, value) === value;
  } catch {
    return false;
  }
}

/** Nombre de cada regla que no se cumple, una vez por fila. */
function violations(state: DemoState, now: Date): string[] {
  // Las demás reglas dan por hecho que cada valor es del tipo de su columna.
  const invalid = TABLE_NAMES.flatMap((table) =>
    (state[table] as object[]).flatMap((row) =>
      Object.entries(row)
        .filter(([column, value]) => !isStoredValue(table, column, value))
        .map(([column]) => `${table}.${column}`)
    )
  );
  if (invalid.length > 0) {
    return invalid;
  }
  const found: string[] = [];
  const ids = new Set<string>();
  for (const table of TABLE_NAMES) {
    const rows: readonly object[] = state[table];
    const expectedColumns = Object.keys(COLUMNS[table]).sort().join();
    for (const row of rows) {
      if (Object.keys(row).sort().join() !== expectedColumns) {
        found.push(`${table}: columnas`);
      }
      const { id } = row as { id?: string };
      if (id !== undefined && ids.has(id)) {
        found.push(`${table}: id repetido`);
      }
      ids.add(id ?? '');
      for (const [name, holds] of (CONSTRAINTS[table] ?? []) as readonly Constraint<TableName>[]) {
        if (!holds(state, row as Rows<TableName>)) {
          found.push(name);
        }
      }
    }
  }
  for (const table of Object.keys(RULES) as WritableTable[]) {
    const rules = RULES[table] as unknown as TableRules<object>;
    const rows: readonly object[] = state[table];
    for (const row of rows) {
      found.push(
        ...rules.checks.filter(([, holds]) => !holds(row)).map(([name]) => name),
        ...rules.references.filter(([, exists]) => !exists(state, row)).map(([name]) => name)
      );
    }
    for (const [name, key] of rules.unique) {
      const keys = rows.map(key).filter((value) => value !== null);
      if (new Set(keys).size !== keys.length) {
        found.push(name);
      }
    }
  }
  return [...found, ...replay(state, now)];
}

/** Las tablas con disparador de inserción se vuelven a llenar fila por fila con el motor. */
function replay(state: DemoState, now: Date): string[] {
  const copy = structuredClone(state);
  copy.expense_payments = [];
  copy.invitation_batches = [];
  const tx: Transaction = {
    state: copy,
    now,
    changes: [],
    userId: DEMO_USER_ID,
    rsvpSource: 'team',
  };
  try {
    insertRows(tx, 'invitation_batches', state.invitation_batches);
    insertRows(tx, 'expense_payments', state.expense_payments);
  } catch (error) {
    return [(error as Error).message];
  }
  // El disparador copia el evento del gasto.
  const isSame = copy.expense_payments.every(
    (row, index) => row.event_id === state.expense_payments[index].event_id
  );
  return isSame ? [] : ['expense_payments_expense_same_event'];
}

function ofEvent<Row extends { event_id: string }>(rows: readonly Row[], eventId: string): Row[] {
  return rows.filter((row) => row.event_id === eventId);
}

function guestsOf(state: DemoState, invitationId: string): Rows<'guests'>[] {
  return state.guests.filter((guest) => guest.invitation_id === invitationId);
}

function paidFor(state: DemoState, expenseId: string): number {
  return state.expense_payments
    .filter((payment) => payment.expense_id === expenseId)
    .reduce((sum, payment) => sum + payment.amount_cop, 0);
}

function summaryOf(state: DemoState, eventId: string) {
  const [{ budget_cop }] = ofEvent(state.event_budgets, eventId);
  const expenses = ofEvent(state.expenses, eventId).map((expense) => ({
    ...expense,
    task: null,
    payments: state.expense_payments.filter((payment) => payment.expense_id === expense.id),
  }));
  return budgetSummary(budget_cop, expenses);
}

describe('Reglas de los datos de la demo', () => {
  for (const { name, now } of VISITS) {
    it(`todas las filas cumplen las reglas: ${name}`, () => {
      expect(violations(createDemoSeed(new Date(now)), new Date(now))).toEqual([]);
    });
  }

  /** Un daño por regla, para comprobar que la revisión de arriba lo encuentra. */
  const damages: [rule: string, damage: (state: DemoState) => void][] = [
    ['events_name_length', ({ events }) => (events[1].name = '')],
    ['events.name', ({ events }) => (events[1].name = null as unknown as string)],
    ['tasks.due_date', ({ tasks }) => (tasks[1].due_date = '2026-02-30')],
    [
      'gift_reservations.is_unique',
      ({ gift_reservations: [row] }) => (row.is_unique = 1 as unknown as boolean),
    ],
    ['guests: id repetido', ({ guests }) => (guests[1].id = guests[0].id)],
    ['guests: columnas', ({ guests }) => delete (guests[1] as Partial<Rows<'guests'>>).sort_order],
    ['gifts_one_envelope_per_event', ({ gifts }) => (gifts[12].kind = 'envelope')],
    ['expenses_category_same_event', ({ expenses }) => (expenses[0].event_id = BIRTHDAY)],
    [
      'expense_payments_expense_same_event',
      ({ expense_payments: rows }) => (rows[0].event_id = BIRTHDAY),
    ],
    ['payment_exceeds_expense', ({ expenses }) => (expenses[0].amount_cop = 799_999)],
    ['payment_future_date', ({ expense_payments: rows }) => (rows[0].paid_on = '2026-12-23')],
    ['profile_archived', ({ team_profiles: rows }) => (rows[0].archived_at = rows[0].created_at)],
    [
      'batch_deadline_after_start',
      ({ events }) => (events[0].starts_at = '2027-01-02T04:59:58+00:00'),
    ],
    ['event_members_event_id_fkey', ({ event_members: rows }) => (rows[3].event_id = NEW_ID)],
    ['event_members_pkey', ({ event_members: rows }) => (rows[1].user_id = DEMO_USER_ID)],
    ['event_members_role_valid', ({ event_members: rows }) => (rows[3].role = 'guest')],
    [
      'event_members_display_name_length',
      ({ event_members: rows }) => (rows[3].display_name = ' '),
    ],
    ['event_members_user_id_fkey', ({ event_members: rows }) => (rows[3].user_id = NEW_ID)],
    ['invitations_event_id_fkey', ({ invitations: rows }) => (rows[1].event_id = NEW_ID)],
    ['invitations_code_key', ({ invitations: rows }) => (rows[26].code = rows[0].code)],
    ['invitations_code_format', ({ invitations: rows }) => (rows[26].code = 'AAAAAAAAA1')],
    [
      'invitations_group_name_length',
      ({ invitations: rows }) => (rows[26].group_name = 'a'.repeat(121)),
    ],
    ['invitations_phone_format', ({ invitations: rows }) => (rows[26].phone = '+572000000028')],
    ['invitations_kind_valid', ({ invitations: rows }) => (rows[26].kind = 'family')],
    ['batch_not_in_event', ({ invitations: rows }) => (rows[26].batch_id = SECOND_BATCH)],
    ['guests_required', ({ guests }) => (guests[4].invitation_id = guests[0].invitation_id)],
    [
      'individual_requires_one_guest',
      ({ guests }) => (guests[0].invitation_id = guests[4].invitation_id),
    ],
    ['individual_requires_one_guest', ({ guests }) => (guests[4].full_name = 'Otro Nombre')],
    ['guests_same_event', ({ guests }) => (guests[1].event_id = BIRTHDAY)],
    ['guests_full_name_length', ({ guests }) => (guests[1].full_name = '')],
    ['guests_rsvp_valid', ({ guests }) => (guests[1].rsvp = 'maybe')],
    ['guests_arrived_by', ({ guests }) => (guests[1].arrived_by = HELPER)],
    ['guests_arrived_by_member', ({ guests }) => (guests[1].arrived_by = NEW_ID)],
    ['guests_sort_order', ({ guests }) => (guests[1].sort_order = 0)],
    ['gift_not_reservable', ({ gifts }) => (gifts[0].kind = 'suggestion')],
    ['gift_event_mismatch', ({ gifts }) => (gifts[0].event_id = BIRTHDAY)],
    ['invitation_event_mismatch', ({ invitations: rows }) => (rows[0].event_id = BIRTHDAY)],
    ['is_unique', ({ gift_reservations: rows }) => (rows[0].is_unique = true)],
    [
      'gift_reservations_gift_invitation_key',
      ({ gift_reservations: rows }) => (rows[1].invitation_id = rows[0].invitation_id),
    ],
    [
      'gift_reservations_one_per_unique_gift',
      ({ gift_reservations: rows }) =>
        rows
          .filter((row) => row.is_unique)
          .forEach((row, _, all) => (row.gift_id = all[0].gift_id)),
    ],
    ['gift_full', ({ gifts }) => (gifts[0].max_reservations = 2)],
    ['rsvp_log_guest', ({ rsvp_log: rows }) => (rows[0].guest_id = NEW_ID)],
    ['rsvp_log_rsvp_valid', ({ rsvp_log: rows }) => (rows[0].rsvp = 'maybe')],
    ['rsvp_log_previous_rsvp_valid', ({ rsvp_log: rows }) => (rows[0].previous_rsvp = 'maybe')],
    ['rsvp_log_changes', ({ rsvp_log: rows }) => (rows[0].previous_rsvp = 'accepted')],
    ['rsvp_log_source_valid', ({ rsvp_log: rows }) => (rows[0].source = 'other')],
    ['rsvp_log_actor', ({ rsvp_log: rows }) => (rows[0].actor_id = DEMO_USER_ID)],
    ['tasks_event_id_fkey', ({ tasks }) => (tasks[1].event_id = NEW_ID)],
    ['tasks_title_length', ({ tasks }) => (tasks[1].title = '  ')],
    ['tasks_note_length', ({ tasks }) => (tasks[1].note = 'a'.repeat(501))],
    ['tasks_done_by_requires_done_at', ({ tasks }) => (tasks[1].done_at = null)],
    ['tasks_done_by_member', ({ tasks }) => (tasks[1].done_by = NEW_ID)],
    [
      'tasks_check_assignee',
      ({ tasks }) => (tasks[1].assignee_profile_id = '00000000-0000-4000-8004-000000000005'),
    ],
    ['tasks_check_assignee', ({ tasks }) => (tasks[1].assignee_profile_id = NEW_ID)],
    ['expenses_task_same_event', ({ tasks }) => (tasks[0].event_id = BIRTHDAY)],
    ['expenses_task_id_key', ({ expenses }) => (expenses[1].task_id = expenses[0].task_id)],
    ['event_budgets_pkey', ({ event_budgets: rows }) => (rows[1].event_id = MAIN)],
    ['event_photos_event_id_fkey', ({ event_photos: rows }) => (rows[9].event_id = NEW_ID)],
    ['event_photos_uploaded_by', ({ event_photos: rows }) => (rows[9].uploaded_by = NEW_ID)],
    ['event_photos_width_valid', ({ event_photos: rows }) => (rows[9].width = 1601)],
    ['event_photos_height_valid', ({ event_photos: rows }) => (rows[9].height = 0)],
    ['event_photos_size_valid', ({ event_photos: rows }) => (rows[9].size_bytes = 2_097_153)],
    ['event_photos_thumb_size_valid', ({ event_photos: rows }) => (rows[9].thumb_size_bytes = 0)],
    ['photo_path', ({ event_photos: rows }) => (rows[9].photo_path = rows[8].photo_path)],
    ['thumb_path', ({ event_photos: rows }) => (rows[9].thumb_path = rows[9].photo_path)],
    [
      'photo_limit_reached',
      ({ event_photos: rows }) => rows.push(...Array<Rows<'event_photos'>>(296).fill(rows[0])),
    ],
    [
      'photo_files_missing',
      ({ photoAssets, event_photos: rows }) => delete photoAssets[rows[9].thumb_path],
    ],
  ];
  for (const [rule, damage] of damages) {
    it(`la revisión encuentra un daño en ${rule}`, () => {
      const state = createDemoSeed(NOW);
      damage(state);
      expect(violations(state, NOW)).toContain(rule);
    });
  }
});

describe('Fechas de los datos de la demo', () => {
  for (const { name, now: nowText, today, start, closed, open, birthday } of VISITS) {
    describe(name, () => {
      const now = new Date(nowText);
      const state = createDemoSeed(now);

      it('el evento principal queda a tres semanas, con una tanda cerrada y otra abierta', () => {
        const [main] = state.events;
        expect(main).toMatchObject({ id: MAIN, starts_at: start, rsvp_deadline: closed });
        expect(state.invitation_batches).toMatchObject([
          { id: SECOND_BATCH, event_id: MAIN, rsvp_deadline: open },
        ]);
        expect(instant(closed)).toBeLessThan(now.getTime());
        expect(instant(open)).toBeGreaterThan(now.getTime());
        expect(instant(open)).toBeLessThan(instant(start));
        expect(reminderWindowOpen(main.starts_at, now)).toBe(false);
      });

      it('el cumpleaños es al día siguiente, con los recordatorios abiertos', () => {
        const [, second] = state.events;
        expect(second).toMatchObject({ id: BIRTHDAY, starts_at: birthday });
        expect(reminderWindowOpen(second.starts_at, now)).toBe(true);
      });

      it('nada de lo ya ocurrido queda después de la visita', () => {
        const pastColumns = [
          'created_at',
          'updated_at',
          'whatsapp_sent_at',
          'reminder_sent_at',
          'rsvp_updated_at',
          'arrived_at',
          'done_at',
          'archived_at',
        ];
        let checked = 0;
        for (const table of TABLE_NAMES) {
          for (const row of state[table] as object[] as Record<string, string | null>[]) {
            for (const column of pastColumns) {
              const value = row[column];
              if (typeof value === 'string') {
                checked += 1;
                expect(instant(value), `${table}.${column}`).toBeLessThanOrEqual(now.getTime());
              }
            }
          }
        }
        expect(checked).toBeGreaterThan(300);
        expect(state.expense_payments.every((payment) => payment.paid_on <= today)).toBe(true);
      });

      it('los hechos ocurren en orden', () => {
        const time = (value: string | null | undefined) => instant(value ?? '');
        for (const table of TABLE_NAMES) {
          for (const row of state[table] as { event_id?: string; created_at?: string }[]) {
            if (row.event_id && row.created_at) {
              const event = byId(state.events, row.event_id);
              expect(time(row.created_at)).toBeGreaterThan(time(event?.created_at));
            }
          }
        }
        for (const row of state.invitations) {
          const batch = byId(state.invitation_batches, row.batch_id);
          if (batch) {
            expect(time(row.created_at)).toBeGreaterThan(time(batch.created_at));
          }
          if (row.whatsapp_sent_at) {
            expect(time(row.whatsapp_sent_at)).toBeGreaterThan(time(row.created_at));
          }
          if (row.reminder_sent_at) {
            const event = byId(state.events, row.event_id);
            expect(reminderWindowOpen(event?.starts_at ?? '', new Date(row.reminder_sent_at))).toBe(
              true
            );
          }
        }
        for (const row of state.rsvp_log) {
          const invitation = byId(state.invitations, row.invitation_id);
          expect(time(row.created_at)).toBeGreaterThan(time(invitation?.created_at));
          if (row.source === 'guest') {
            const deadline =
              byId(state.invitation_batches, invitation?.batch_id ?? null)?.rsvp_deadline ??
              byId(state.events, row.event_id)?.rsvp_deadline;
            expect(time(row.created_at)).toBeGreaterThan(time(invitation?.whatsapp_sent_at));
            expect(time(row.created_at)).toBeLessThanOrEqual(time(deadline));
          }
        }
        for (const row of state.gift_reservations) {
          expect(time(row.created_at)).toBeGreaterThan(
            time(byId(state.gifts, row.gift_id)?.created_at)
          );
          expect(time(row.created_at)).toBeGreaterThan(
            time(byId(state.invitations, row.invitation_id)?.whatsapp_sent_at)
          );
        }
        for (const row of state.expense_payments) {
          expect(time(row.created_at)).toBeGreaterThan(
            time(byId(state.expenses, row.expense_id)?.created_at)
          );
          expect(new Date(time(row.created_at) - 5 * 3_600_000).toISOString().slice(0, 10)).toBe(
            row.paid_on
          );
        }
        for (const row of state.expenses.filter((expense) => expense.task_id !== null)) {
          expect(time(row.created_at)).toBeGreaterThan(
            time(byId(state.tasks, row.task_id)?.created_at)
          );
        }
        for (const row of state.tasks.filter((task) => task.done_at !== null)) {
          expect(time(row.done_at)).toBeGreaterThan(time(row.created_at));
        }
      });
    });
  }

  it('los recordatorios y las llegadas de hoy caen dentro de lo que va del día', () => {
    const state = createDemoSeed(NOW);
    expect(state.invitations.flatMap((row) => row.reminder_sent_at ?? [])).toEqual([
      '2026-12-22T09:12:00+00:00',
      '2026-12-22T10:15:00+00:00',
    ]);
    expect(
      state.guests
        .filter((guest) => guest.arrived_at !== null)
        .map((guest) => [guest.full_name, guest.arrived_at, guest.arrived_by])
    ).toEqual([
      ['Mauricio Cortés', '2026-12-22T17:36:00+00:00', DEMO_USER_ID],
      ['Diana Cortés', '2026-12-22T17:36:00+00:00', DEMO_USER_ID],
      ['Gabriela Navarro', '2026-12-22T19:42:00+00:00', HELPER],
      ['Orlando Montoya', '2026-12-22T21:48:00+00:00', HELPER],
    ]);
  });
});

describe('Contenido de la demo', () => {
  const state = createDemoSeed(NOW);

  it('tiene los dos eventos, uno de cada tema', () => {
    expect(state.events.map((event) => [event.name, event.event_type, event.theme_id])).toEqual([
      ['Baby shower de Martina', 'baby_shower', 'baby-shower'],
      ['Cumpleaños de Emilia', 'birthday', 'honey-bee'],
    ]);
    expect(state.events.every((event) => event.team_id === TEAM && event.city === 'Neiva')).toBe(
      true
    );
  });

  it('las invitaciones muestran todos los estados, enviadas y por enviar', () => {
    const shown = ofEvent(state.invitations, MAIN).map((row) => [
      row.group_name,
      row.kind,
      row.batch_id === null ? 'primera' : 'segunda',
      row.whatsapp_sent_at === null ? 'por enviar' : 'enviada',
      invitationStatus(guestsOf(state, row.id)),
      guestsOf(state, row.id).length,
    ]);
    expect(shown).toEqual([
      ['Familia Castro', 'group', 'primera', 'enviada', 'accepted', 4],
      ['Andrés Gómez', 'individual', 'primera', 'enviada', 'accepted', 1],
      ['Camila Díaz', 'individual', 'primera', 'enviada', 'pending', 1],
      ['Familia Herrera', 'group', 'primera', 'enviada', 'declined', 3],
      ['Familia Salazar', 'group', 'primera', 'enviada', 'partial', 4],
      ['Beatriz Moreno', 'individual', 'primera', 'enviada', 'declined', 1],
      ['Familia Ortiz', 'group', 'primera', 'enviada', 'pending', 2],
      ['Primos Vargas', 'group', 'primera', 'enviada', 'partial', 3],
      ['Compañeros de la oficina', 'group', 'primera', 'por enviar', 'accepted', 3],
      ['Familia Mendoza', 'group', 'segunda', 'enviada', 'partial', 4],
      ['Carolina Suárez', 'individual', 'segunda', 'enviada', 'accepted', 1],
      ['Familia Peña', 'group', 'segunda', 'enviada', 'pending', 3],
      ['Óscar Lozano', 'individual', 'segunda', 'por enviar', 'pending', 1],
      ['Familia Cárdenas', 'group', 'segunda', 'por enviar', 'pending', 3],
      ['Gloria Ramírez', 'individual', 'segunda', 'por enviar', 'declined', 1],
      ['Vecinos del conjunto', 'group', 'segunda', 'por enviar', 'partial', 2],
      ['Familia Quintero', 'group', 'segunda', 'enviada', 'accepted', 2],
      ['Familia Acosta', 'group', 'segunda', 'por enviar', 'declined', 2],
      ['Hernán Pardo', 'individual', 'segunda', 'por enviar', 'accepted', 1],
    ]);
  });

  it('las asistencias cuadran', () => {
    const counts = (eventId: string) => rsvpCounts(ofEvent(state.guests, eventId));
    expect(counts(MAIN)).toEqual({ accepted: 20, pending: 12, declined: 10, total: 42 });
    expect(counts(BIRTHDAY)).toEqual({ accepted: 13, pending: 3, declined: 2, total: 18 });
  });

  it('las llegadas cuadran', () => {
    const counts = (eventId: string) =>
      arrivalCounts(
        ofEvent(state.guests, eventId).map((guest) => ({
          rsvp: guest.rsvp,
          arrived: guest.arrived_at !== null,
        }))
      );
    expect(counts(MAIN)).toEqual({
      confirmed: 20,
      arrivedConfirmed: 0,
      arrivedUnconfirmed: 0,
      arrivedTotal: 0,
    });
    expect(counts(BIRTHDAY)).toEqual({
      confirmed: 13,
      arrivedConfirmed: 3,
      arrivedUnconfirmed: 1,
      arrivedTotal: 4,
    });
  });

  it('el cumpleaños tiene recordatorios enviados y pendientes', () => {
    const recipients = ofEvent(state.invitations, BIRTHDAY)
      .filter((row) => isReminderRecipient({ phone: row.phone, guests: guestsOf(state, row.id) }))
      .map((row) => [row.group_name, row.reminder_sent_at !== null]);
    expect(recipients).toEqual([
      ['Familia Cortés', true],
      ['Familia Guerrero', false],
      ['Lorena Bermúdez', false],
      ['Familia Navarro', true],
      ['Adriana Vega', false],
      ['Familia Montoya', false],
    ]);
  });

  it('hay más de una página de invitaciones, regalos y gastos', () => {
    const pages = (rows: readonly { event_id: string }[]) =>
      paginate(ofEvent(rows, MAIN), 1, 6).totalPages;
    expect(pages(state.invitations)).toBe(4);
    expect(pages(state.gifts)).toBe(3);
    expect(pages(state.expenses)).toBe(2);
  });

  it('los regalos muestran los cinco tipos con sus reservas', () => {
    const shown = (eventId: string) =>
      ofEvent(state.gifts, eventId).map((gift) => [
        gift.name,
        gift.kind,
        state.gift_reservations.filter((row) => row.gift_id === gift.id).length,
        gift.max_reservations,
      ]);
    expect(shown(MAIN)).toEqual([
      ['Pañales etapa 1', 'repeatable', 3, 3],
      ['Pañales etapa 2', 'repeatable', 3, 4],
      ['Pañitos húmedos', 'repeatable', 1, 5],
      ['Regalo libre', 'free', 1, null],
      ['Coche para bebé', 'unique', 1, null],
      ['Bañera con soporte', 'unique', 1, null],
      ['Móvil musical para la cuna', 'unique', 1, null],
      ['Corral portátil', 'unique', 0, null],
      ['Monitor para bebé', 'unique', 0, null],
      ['Pañalera con cambiador', 'unique', 0, null],
      ['Silla mecedora para bebé', 'unique', 0, null],
      ['Ropa de 3 a 6 meses', 'suggestion', 0, null],
      ['Cobijas livianas', 'suggestion', 0, null],
      ['Lluvia de sobres', 'envelope', 0, null],
    ]);
    expect(shown(BIRTHDAY)).toEqual([
      ['Cuentos ilustrados', 'repeatable', 1, 4],
      ['Bicicleta con rueditas', 'unique', 1, null],
      ['Juego de té de madera', 'unique', 0, null],
      ['Ropa talla 6', 'suggestion', 0, null],
      ['Lluvia de sobres', 'envelope', 0, null],
    ]);
  });

  it('los gastos cuadran con sus abonos, estados y tareas', () => {
    const shown = (eventId: string) =>
      ofEvent(state.expenses, eventId).map((expense) => {
        const paid = paidFor(state, expense.id);
        return [
          expense.description,
          expense.amount_cop,
          paid,
          expenseStatus(expense.amount_cop, paid),
          byId(state.tasks, expense.task_id)?.title,
        ];
      });
    expect(shown(MAIN)).toEqual([
      ['Alquiler del salón', 800_000, 800_000, 'paid', 'Reservar el salón'],
      ['Torta y cupcakes', 280_000, 140_000, 'partial', 'Confirmar el pedido de la torta'],
      ['Pasabocas', 650_000, 300_000, 'partial', undefined],
      ['Bebidas y hielo', 180_000, 0, 'pending', 'Comprar las bebidas y el hielo'],
      ['Arco de globos', 320_000, 320_000, 'paid', undefined],
      ['Centros de mesa', 150_000, 0, 'pending', undefined],
      ['Recordatorios para los invitados', 210_000, 210_000, 'paid', undefined],
      ['Fotografía', 450_000, 150_000, 'partial', undefined],
      ['Sonido y micrófono', 200_000, 0, 'pending', undefined],
      ['Premios para los juegos', 90_000, 90_000, 'paid', undefined],
    ]);
    expect(shown(BIRTHDAY)).toEqual([
      ['Torta de miel', 160_000, 160_000, 'paid', 'Recoger la torta'],
      ['Flores y abejas de papel', 220_000, 120_000, 'partial', undefined],
      ['Refrigerios para los niños', 340_000, 0, 'pending', undefined],
    ]);
  });

  it('el resumen del presupuesto cuadra', () => {
    expect(summaryOf(state, MAIN)).toEqual({
      budget: 3_500_000,
      committed: 3_330_000,
      paid: 2_010_000,
      toPay: 1_320_000,
      available: 170_000,
      overBy: 0,
    });
    expect(summaryOf(state, BIRTHDAY)).toEqual({
      budget: 1_200_000,
      committed: 720_000,
      paid: 280_000,
      toPay: 440_000,
      available: 480_000,
      overBy: 0,
    });
  });

  it('hay tareas vencidas, próximas y hechas', () => {
    const shown = (eventId: string) => {
      const groups = groupTasks(ofEvent(state.tasks, eventId), '2026-12-22');
      const titles = (rows: Rows<'tasks'>[]) => rows.map((task) => [task.title, task.due_date]);
      return [titles(groups.overdue), titles(groups.upcoming), titles(groups.done)];
    };
    expect(shown(MAIN)).toEqual([
      [
        ['Llamar a quienes no han respondido', '2026-12-20'],
        ['Separar el sonido', '2026-12-21'],
      ],
      [
        ['Enviar las invitaciones que faltan de la segunda tanda', '2026-12-23'],
        ['Confirmar el pedido de la torta', '2026-12-27'],
        ['Preparar la lista de canciones', '2027-01-03'],
        ['Comprar las bebidas y el hielo', '2027-01-11'],
        ['Decorar el salón', '2027-01-12'],
      ],
      [
        ['Comprar los premios de los juegos', '2026-12-20'],
        ['Hacer la lista de invitados', '2026-11-21'],
        ['Reservar el salón', '2026-11-16'],
      ],
    ]);
    expect(shown(BIRTHDAY)).toEqual([
      [['Llenar la piñata', '2026-12-21']],
      [
        ['Enviar los recordatorios', '2026-12-22'],
        ['Recoger la torta', '2026-12-23'],
      ],
      [['Comprar las velas', '2026-12-19']],
    ]);
  });

  it('el historial de cada persona es continuo y termina en su respuesta actual', () => {
    for (const guest of state.guests) {
      const log = state.rsvp_log
        .filter((row) => row.guest_id === guest.id)
        .sort((a, b) => instant(a.created_at) - instant(b.created_at));
      expect(log.map((row) => row.previous_rsvp)).toEqual(
        ['pending', ...log.map((row) => row.rsvp)].slice(0, log.length)
      );
      expect(log.at(-1)?.rsvp ?? 'pending', guest.full_name).toBe(guest.rsvp);
      expect(log.at(-1)?.created_at ?? null, guest.full_name).toBe(guest.rsvp_updated_at);
    }
  });

  it('el historial tiene respuestas de los invitados y del equipo', () => {
    const sources = (eventId: string) => {
      const rows = ofEvent(state.rsvp_log, eventId);
      return {
        guest: rows.filter((row) => row.source === 'guest').length,
        team: rows.filter((row) => row.source === 'team').length,
      };
    };
    expect(sources(MAIN)).toEqual({ guest: 23, team: 9 });
    expect(sources(BIRTHDAY)).toEqual({ guest: 14, team: 1 });
    const changes = (name: string) => {
      const guest = state.guests.find((row) => row.full_name === name);
      return state.rsvp_log
        .filter((row) => row.guest_id === guest?.id)
        .map((row) => [row.previous_rsvp, row.rsvp, row.source, row.actor_id, row.created_at]);
    };
    expect(changes('Felipe Vargas')).toEqual([
      ['pending', 'accepted', 'guest', null, '2026-12-04T02:12:00+00:00'],
      ['accepted', 'declined', 'team', DEMO_USER_ID, '2026-12-20T23:05:00+00:00'],
    ]);
    expect(changes('Gloria Ramírez')).toEqual([
      ['pending', 'declined', 'team', HELPER, '2026-12-18T16:30:00+00:00'],
    ]);
    expect(changes('Paola Mendoza')).toEqual([
      ['pending', 'declined', 'guest', null, '2026-12-17T01:15:00+00:00'],
      ['declined', 'accepted', 'guest', null, '2026-12-18T13:26:00+00:00'],
    ]);
  });

  it('una invitación cambia de fecha con el envío y con el recordatorio', () => {
    const updated = (name: string) =>
      state.invitations.find((row) => row.group_name === name)?.updated_at;
    expect(updated('Óscar Lozano')).toBe('2026-12-15T00:20:00+00:00');
    expect(updated('Familia Castro')).toBe('2026-11-24T14:40:00+00:00');
    expect(updated('Familia Cortés')).toBe('2026-12-22T09:12:00+00:00');
  });

  it('los campos opcionales quedan con su valor o en nulo', () => {
    const gift = (name: string) => state.gifts.find((row) => row.name === name);
    expect(gift('Corral portátil')).toMatchObject({
      description: 'Con colchoneta.',
      category: 'Descanso',
      sort_order: 7,
    });
    expect(gift('Bicicleta con rueditas')).toMatchObject({
      description: null,
      category: null,
      sort_order: 1,
    });
    const expense = (name: string) => state.expenses.find((row) => row.description === name);
    expect(expense('Torta y cupcakes')?.note).toBe('Torta de vainilla para 40 porciones.');
    expect(expense('Pasabocas')).toMatchObject({ note: null, task_id: null });
    const task = (title: string) => state.tasks.find((row) => row.title === title);
    expect(task('Preparar la lista de canciones')).toMatchObject({
      note: null,
      assignee_profile_id: null,
      done_at: null,
      done_by: null,
      created_at: '2026-12-17T00:10:00+00:00',
      updated_at: '2026-12-17T00:10:00+00:00',
    });
    expect(task('Reservar el salón')).toMatchObject({
      assignee_profile_id: '00000000-0000-4000-8004-000000000001',
      done_at: '2026-11-15T23:40:00+00:00',
      done_by: DEMO_USER_ID,
      updated_at: '2026-11-15T23:40:00+00:00',
    });
    expect(task('Decorar el salón')?.note).toBe('Llegar a la 1:00 p. m. con el arco de globos.');
  });

  it('el código de la demo abre una invitación que muestra todo lo del invitado', () => {
    expect(DEMO_GUEST_CODE).toBe('MDZ4QRK7HT');
    const found = state.invitations.filter((row) => row.code === DEMO_GUEST_CODE);
    expect(found).toMatchObject([
      {
        event_id: MAIN,
        batch_id: SECOND_BATCH,
        group_name: 'Familia Mendoza',
        kind: 'group',
        whatsapp_sent_at: '2026-12-15T15:05:00+00:00',
      },
    ]);
    expect(guestsOf(state, found[0].id).map((guest) => [guest.full_name, guest.rsvp])).toEqual([
      ['Ricardo Mendoza', 'accepted'],
      ['Paola Mendoza', 'accepted'],
      ['Isabela Mendoza', 'pending'],
      ['Nicolás Mendoza', 'declined'],
    ]);
    const reserved = state.gift_reservations.filter((row) => row.invitation_id === found[0].id);
    expect(reserved.map((row) => byId(state.gifts, row.gift_id))).toMatchObject([
      { name: 'Bañera con soporte', kind: 'unique' },
    ]);
  });

  it('no tiene datos de contacto reales', () => {
    const phones = state.invitations.map((row) => row.phone);
    expect(phones.filter((phone) => phone === null)).toHaveLength(1);
    expect(phones.every((phone) => phone === null || /^\+5730000000\d{2}$/.test(phone))).toBe(true);
    expect(new Set(phones).size).toBe(27);
    expect(JSON.stringify(state)).not.toContain('@');
    const numbers = JSON.stringify(state).match(/(?<![\d-])3\d{9}(?!\d)/g);
    expect(numbers).toBeNull();
  });

  it('las fotos son ilustraciones del repositorio, con su peso real', () => {
    const { process } = globalThis as unknown as {
      process: { getBuiltinModule(name: 'node:fs'): { statSync(path: string): { size: number } } };
    };
    const { statSync } = process.getBuiltinModule('node:fs');
    expect(ofEvent(state.event_photos, MAIN)).toHaveLength(5);
    expect(ofEvent(state.event_photos, BIRTHDAY)).toHaveLength(5);
    expect(Object.keys(state.photoAssets)).toHaveLength(20);
    for (const photo of state.event_photos) {
      const asset = state.photoAssets[photo.photo_path];
      const theme = photo.event_id === MAIN ? 'baby-shower' : 'honey-bee';
      expect(asset.startsWith(`/assets/themes/${theme}/`)).toBe(true);
      expect(state.photoAssets[photo.thumb_path]).toBe(asset);
      expect([photo.size_bytes, photo.thumb_size_bytes]).toEqual(
        Array(2).fill(statSync(`src${asset}`).size)
      );
    }
    expect(new Set(Object.values(state.photoAssets)).size).toBe(10);
  });

  it('dos siembras con la misma hora son idénticas y no comparten datos', () => {
    const first = createDemoSeed(new Date(NOW));
    const text = JSON.stringify(first);
    first.guests[0].rsvp = 'declined';
    first.team.members.pop();
    delete first.photoAssets[first.event_photos[0].photo_path];
    expect(JSON.stringify(createDemoSeed(new Date(NOW)))).toBe(text);
  });

  it('los ids y los códigos no dependen de la hora', () => {
    const keys = (now: Date) => {
      const { team, invitations, ...tables } = createDemoSeed(now);
      return [
        team,
        invitations.map((row) => [row.id, row.code]),
        TABLE_NAMES.filter((table) => table !== 'invitations').map((table) =>
          (tables[table] as { id?: string }[]).map((row) => row.id)
        ),
      ];
    };
    expect(keys(new Date(VISITS[6].now))).toEqual(keys(NOW));
  });
});

describe('Datos de la demo en el servidor simulado', () => {
  let setup: DemoSetup;

  beforeEach(async () => {
    localStorage.clear();
    setup = setUpDemo({ seed: createDemoSeed });
    provideDemo(setup);
    await signInDemo(setup.client);
  });

  afterEach(() => {
    expect(setup.unhandled).toEqual([]);
    localStorage.clear();
  });

  it('la app lee los dos eventos con su contexto', async () => {
    const events = await TestBed.inject(EventsRepository).listMine();
    expect(events.map(({ event }) => event.name).sort()).toEqual([
      'Baby shower de Martina',
      'Cumpleaños de Emilia',
    ]);
    const context = TestBed.inject(EventContextService);
    await context.load(MAIN);
    expect(context.isOwner()).toBe(true);
    expect(context.batches().map((batch) => batch.name)).toEqual(['Segunda tanda']);
    await context.load(BIRTHDAY);
    expect(context.event()?.name).toBe('Cumpleaños de Emilia');
    expect(context.isOwner()).toBe(true);
    expect(context.batches()).toEqual([]);
  });

  const expectedRows = [
    {
      id: MAIN,
      invitations: 19,
      gifts: 14,
      expenses: 10,
      categories: 7,
      tasks: 10,
      batches: 1,
      budget: 3_500_000,
    },
    {
      id: BIRTHDAY,
      invitations: 8,
      gifts: 5,
      expenses: 3,
      categories: 3,
      tasks: 4,
      batches: 0,
      budget: 1_200_000,
    },
  ];
  for (const expected of expectedRows) {
    it(`los repositorios leen todo el evento ${expected.id}`, async () => {
      const { id } = expected;
      const budget = TestBed.inject(BudgetRepository);
      const photos = await TestBed.inject(PhotosRepository).list(id);
      expect({
        id,
        invitations: (await TestBed.inject(InvitationsRepository).list(id)).length,
        gifts: (await TestBed.inject(GiftsRepository).list(id)).length,
        expenses: (await budget.listExpenses(id)).length,
        categories: (await budget.listCategories(id)).length,
        tasks: (await TestBed.inject(TasksRepository).list(id)).length,
        batches: (await TestBed.inject(InvitationBatchesRepository).list(id)).length,
        budget: await budget.getBudget(id),
      }).toEqual(expected);
      expect(photos.map((photo) => photo.uploaderName).sort()).toEqual([
        'Organizador Ejemplo',
        'Organizador Ejemplo',
        'Organizador Ejemplo',
        'Valentina Ruiz',
        'Valentina Ruiz',
      ]);
      const transport = TestBed.inject(SupabasePhotoStorageTransport);
      for (const photo of photos) {
        await transport.download(photo.photoPath);
        await transport.download(photo.thumbPath);
      }
      expect(setup.requestedAssets).toHaveLength(10);
      const snapshot = await TestBed.inject(ArrivalsRepository).download(id, DEMO_USER_ID);
      expect(snapshot.invitations).toHaveLength(expected.invitations);
    });
  }

  it('las listas salen en el orden en que se escribieron', async () => {
    const budget = TestBed.inject(BudgetRepository);
    expect((await budget.listCategories(MAIN)).map((row) => row.name)).toEqual([
      'Lugar',
      'Decoración',
      'Comida y bebidas',
      'Torta y postres',
      'Recordatorios',
      'Entretenimiento',
      'Otros',
    ]);
    const profiles = await TestBed.inject(TeamProfilesRepository).list(TEAM);
    expect(profiles.map((row) => [row.name, row.archived_at !== null])).toEqual([
      ['Laura', false],
      ['Mateo', false],
      ['Abuela Rosa', false],
      ['Tía Patricia', false],
      ['Primo Julián', true],
    ]);
    const family = (await TestBed.inject(InvitationsRepository).list(MAIN)).find(
      (row) => row.group_name === 'Familia Castro'
    );
    expect(family?.guests.map((guest) => guest.full_name)).toEqual([
      'Jorge Castro',
      'Lucía Castro',
      'Tomás Castro',
      'Elena Castro',
    ]);
  });

  it('la copia guardada pesa menos de 1 MB', () => {
    expect(setup.storage.state.events).toHaveLength(2);
    // El navegador guarda cada carácter en dos bytes.
    expect(setup.storage.text.length * 2).toBeLessThan(1_000_000);
  });
});

describe('Invitación que abre "Ver como invitado"', () => {
  it('sin sesión, muestra el grupo, las respuestas y el regalo apartado', async () => {
    const setup = setUpDemo({ seed: createDemoSeed });
    provideDemo(setup);
    const api = TestBed.inject(GuestApiService);

    const answer = await api.getInvitation(DEMO_GUEST_CODE);
    expect(answer).toMatchObject({
      invitation: { group_name: 'Familia Mendoza', code: 'MDZ4QRK7HT', kind: 'group' },
      event: { name: 'Baby shower de Martina', rsvp_deadline: '2027-01-02T04:59:59+00:00' },
      can_respond: true,
      gifts_open: true,
    });
    expect(answer?.guests.map((guest) => [guest.full_name, guest.rsvp])).toEqual([
      ['Ricardo Mendoza', 'accepted'],
      ['Paola Mendoza', 'accepted'],
      ['Isabela Mendoza', 'pending'],
      ['Nicolás Mendoza', 'declined'],
    ]);

    const gifts = await api.getGifts(DEMO_GUEST_CODE);
    expect(gifts).toHaveLength(14);
    expect(gifts.filter((gift) => gift.reserved_by_me)).toMatchObject([
      { name: 'Bañera con soporte', kind: 'unique', taken: false },
    ]);
    expect(setup.unhandled).toEqual([]);
  });
});
