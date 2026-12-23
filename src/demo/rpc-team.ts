import { deleteRows, insertRows, newRow, updateRows } from './engine';
import { DbError, UnexpectedRequest, raised } from './errors';
import { DEMO_USER_ID, DEMO_USER_NAME } from './identity';
import { isRecord } from './request';
import { sortRows } from './rest';
import {
  Rpc,
  Values,
  date,
  defineRpc,
  flag,
  integer,
  json,
  nullable,
  readObject,
  text,
  uuid,
  uuidList,
} from './rpc-params';
import { btrim } from './rules';
import type { DemoState, DemoTables } from './state';
import type { Transaction } from './transaction';
import { castValue, instant, toTimestamp } from './values';

const MAX_ARRIVALS = 500;
const MAX_LOG_PAGE = 50;

/** El usuario de la demo es miembro de todos los eventos que existen. */
function assertMember(state: DemoState, eventId: string): void {
  if (!state.events.some((event) => event.id === eventId)) {
    throw raised('not_event_member');
  }
}

/** Texto opcional: sin espacios en los bordes, y nulo si queda vacío. */
function optionalText(value: string | null): string | null {
  return btrim(value ?? '') || null;
}

/** Cambia la fila si el id ya existe; si no, la crea. */
function upsertRow<T extends 'invitations' | 'guests' | 'tasks'>(
  tx: Transaction,
  table: T,
  keys: Partial<DemoTables[T]> & { id: string },
  values: Partial<DemoTables[T]>,
): DemoTables[T] {
  const [updated] = updateRows(tx, table, (row) => row.id === keys.id, values);
  return updated ?? insertRows(tx, table, [{ ...keys, ...values }])[0];
}

const INVITATION_PARAMS = {
  p_invitation_id: uuid,
  p_event_id: uuid,
  p_group_name: text,
  p_phone: nullable(text),
  p_guests: json,
  p_kind: nullable(text),
  p_known_guest_ids: nullable(uuidList),
  p_batch_id: nullable(uuid),
  p_set_batch: nullable(flag),
};

function saveInvitation(tx: Transaction, args: Values<typeof INVITATION_PARAMS>): unknown {
  const { p_invitation_id: id, p_event_id: event_id, p_guests, p_known_guest_ids: known } = args;
  if (!Array.isArray(p_guests) || p_guests.length === 0) {
    throw raised('guests_required');
  }
  if (args.p_kind !== null && args.p_kind !== 'group' && args.p_kind !== 'individual') {
    throw raised('invalid_kind');
  }
  const current = tx.state.invitations.find((item) => item.id === id);
  const kind = args.p_kind ?? current?.kind ?? 'group';
  if (kind === 'individual' && p_guests.length !== 1) {
    throw raised('individual_requires_one_guest');
  }
  const guests = p_guests.map((guest) => readObject(guest, { id: uuid, full_name: text }));
  const guestIds = new Set(guests.map((guest) => guest.id));
  if (current && current.event_id !== event_id) {
    throw raised('invitation_event_mismatch');
  }
  if (tx.state.guests.some((guest) => guestIds.has(guest.id) && guest.invitation_id !== id)) {
    throw raised('guest_not_in_invitation');
  }

  const invitation = upsertRow(
    tx,
    'invitations',
    { id, event_id },
    {
      group_name: args.p_group_name,
      phone: optionalText(args.p_phone),
      kind,
      // Sin p_set_batch, una invitación conserva su tanda y una nueva queda en la primera.
      ...(args.p_set_batch ? { batch_id: args.p_batch_id } : {}),
    },
  );

  // Quien no está en la lista de conocidos lo agregó otra persona del equipo: no se borra.
  deleteRows(
    tx,
    'guests',
    (guest) =>
      guest.invitation_id === id &&
      !guestIds.has(guest.id) &&
      (known === null || known.includes(guest.id)),
  );

  if (guestIds.size < guests.length) {
    throw new DbError(
      500,
      '21000',
      'ON CONFLICT DO UPDATE command cannot affect row a second time',
    );
  }
  guests.forEach((guest, sort_order) => {
    const full_name = kind === 'individual' ? args.p_group_name : guest.full_name;
    upsertRow(tx, 'guests', { id: guest.id, invitation_id: id, event_id }, { full_name, sort_order });
  });

  const saved = tx.state.guests.filter((guest) => guest.invitation_id === id);
  return { ...invitation, guests: sortRows('guests', saved, 'sort_order.asc,created_at.asc') };
}

const TASK_PARAMS = {
  p_task_id: uuid,
  p_event_id: uuid,
  p_title: text,
  p_note: nullable(text),
  p_assignee_profile_id: nullable(uuid),
  p_due_date: date,
  p_expense_action: text,
  p_expense: json,
};

type TaskArgs = Values<typeof TASK_PARAMS>;

const NEW_EXPENSE = { id: uuid, category_id: uuid, description: text, amount_cop: integer };

function unlinkExpenses(tx: Transaction, taskId: string, exceptId?: string): void {
  updateRows(tx, 'expenses', (row) => row.task_id === taskId && row.id !== exceptId, {
    task_id: null,
  });
}

function createLinkedExpense(tx: Transaction, { p_task_id, p_event_id, p_expense }: TaskArgs): void {
  const values = readObject(p_expense, NEW_EXPENSE);
  unlinkExpenses(tx, p_task_id, values.id);
  // Como `on conflict (id) do nothing`: la fila se valida aunque su id ya exista.
  const row = newRow(tx, 'expenses', {
    ...values,
    event_id: p_event_id,
    task_id: p_task_id,
    description: btrim(values.description),
  });
  const existing = tx.state.expenses.find((expense) => expense.id === row.id);
  if (!existing) {
    insertRows(tx, 'expenses', [row]);
  } else if (existing.task_id !== p_task_id) {
    throw raised('expense_already_linked');
  }
}

function linkExpense(tx: Transaction, { p_task_id, p_expense }: TaskArgs): void {
  const { id } = readObject(p_expense, { id: uuid });
  unlinkExpenses(tx, p_task_id, id);
  const linked = updateRows(
    tx,
    'expenses',
    (row) => row.id === id && (row.task_id === null || row.task_id === p_task_id),
    { task_id: p_task_id },
  );
  if (linked.length === 0) {
    throw raised('expense_already_linked');
  }
}

function saveTask(tx: Transaction, args: TaskArgs): unknown {
  const { p_task_id: id, p_event_id: event_id, p_expense_action: action } = args;
  if (!['keep', 'unlink', 'new', 'link'].includes(action)) {
    throw raised('invalid_expense_action');
  }
  if (tx.state.tasks.some((task) => task.id === id && task.event_id !== event_id)) {
    throw raised('event_id_immutable');
  }
  const task = upsertRow(
    tx,
    'tasks',
    { id, event_id },
    {
      title: btrim(args.p_title),
      note: optionalText(args.p_note),
      assignee_profile_id: args.p_assignee_profile_id,
      due_date: args.p_due_date,
    },
  );
  if (action === 'new') {
    createLinkedExpense(tx, args);
  } else if (action === 'link') {
    linkExpense(tx, args);
  } else if (args.p_expense !== null) {
    // La app solo manda el gasto cuando lo crea o lo vincula.
    throw new UnexpectedRequest();
  } else if (action === 'unlink') {
    unlinkExpenses(tx, id);
  }
  return task;
}

function deleteTask(
  tx: Transaction,
  { p_task_id, p_delete_expense }: { p_task_id: string; p_delete_expense: boolean },
): unknown {
  const hasPayments = (expenseId: string) =>
    tx.state.expense_payments.some((payment) => payment.expense_id === expenseId);
  // Un gasto con abonos no se borra: queda sin tarea.
  const deleted = p_delete_expense
    ? deleteRows(tx, 'expenses', (row) => row.task_id === p_task_id && !hasPayments(row.id))
    : [];
  if (deleteRows(tx, 'tasks', (task) => task.id === p_task_id).length === 0) {
    throw raised('task_not_found');
  }
  return { deleted_expense: deleted.length > 0 };
}

function setTaskDone(
  tx: Transaction,
  { p_task_id, p_done }: { p_task_id: string; p_done: boolean },
): unknown {
  const current = tx.state.tasks.find((task) => task.id === p_task_id);
  if (!current) {
    throw raised('task_not_found');
  }
  // Marcarla otra vez conserva la hora y la persona de la primera.
  const [updated] = updateRows(
    tx,
    'tasks',
    (task) => task.id === p_task_id && (task.done_at !== null) !== p_done,
    p_done
      ? { done_at: toTimestamp(tx.now), done_by: DEMO_USER_ID }
      : { done_at: null, done_by: null },
  );
  const { id, done_at, done_by } = updated ?? current;
  return { id, done_at, done_by };
}

function readArrival(tx: Transaction, item: unknown): { guestId: string; arrivedAt: string } {
  if (!isRecord(item)) {
    throw raised('invalid_arrival');
  }
  const { guest_id, arrived_at = null, ...others } = item;
  if (Object.keys(others).length > 0) {
    throw new UnexpectedRequest();
  }
  const now = toTimestamp(tx.now);
  try {
    const guestId = uuid(guest_id);
    const arrivedAt = arrived_at === null ? now : (castValue('timestamp', arrived_at) as string);
    // El reloj del celular puede estar adelantado: una llegada nunca queda en el futuro.
    return { guestId, arrivedAt: instant(arrivedAt) > tx.now.getTime() ? now : arrivedAt };
  } catch {
    throw raised('invalid_arrival');
  }
}

function recordArrivals(
  tx: Transaction,
  { p_event_id, p_arrivals }: { p_event_id: string; p_arrivals: unknown },
): unknown {
  assertMember(tx.state, p_event_id);
  if (!Array.isArray(p_arrivals) || p_arrivals.length === 0) {
    throw raised('arrivals_required');
  }
  if (p_arrivals.length > MAX_ARRIVALS) {
    throw raised('too_many_arrivals');
  }
  return p_arrivals.map((item) => {
    const { guestId, arrivedAt } = readArrival(tx, item);
    const isGuest = (guest: DemoTables['guests']) =>
      guest.id === guestId && guest.event_id === p_event_id;
    const [recorded] = updateRows(
      tx,
      'guests',
      (guest) => isGuest(guest) && guest.arrived_at === null,
      { arrived_at: arrivedAt },
    );
    const guest = recorded ?? tx.state.guests.find(isGuest);
    return {
      guest_id: guestId,
      status: recorded ? 'recorded' : guest ? 'already_arrived' : 'not_found',
      arrived_at: guest?.arrived_at ?? null,
      arrived_by: guest?.arrived_by ?? null,
    };
  });
}

/** Solo se muestra el nombre de quienes siguen siendo miembros del evento. */
function actorName(state: DemoState, entry: DemoTables['rsvp_log']): string | null {
  const member = state.event_members.find(
    (item) => item.event_id === entry.event_id && item.user_id === entry.actor_id,
  );
  // La base lo lee de la cuenta. La demo solo tiene la suya; para los demás usa el del evento.
  return member?.user_id === DEMO_USER_ID ? DEMO_USER_NAME : (member?.display_name ?? null);
}

function listRsvpLog(
  { state }: Transaction,
  args: { p_event_id: string; p_limit: number | null; p_offset: number | null },
): unknown {
  assertMember(state, args.p_event_id);
  const limit = Math.min(Math.max(args.p_limit ?? 10, 1), MAX_LOG_PAGE);
  const offset = Math.max(args.p_offset ?? 0, 0);
  const entries = state.rsvp_log.filter((entry) => entry.event_id === args.p_event_id);
  const page = sortRows('rsvp_log', entries, 'created_at.desc,id.desc').slice(offset, offset + limit);
  return {
    total: entries.length,
    items: page.map((entry) => {
      const guest = state.guests.find((item) => item.id === entry.guest_id);
      const invitation = state.invitations.find((item) => item.id === entry.invitation_id);
      return {
        id: entry.id,
        invitation_id: entry.invitation_id,
        guest_id: entry.guest_id,
        guest_name: guest?.full_name,
        group_name: invitation?.group_name,
        invitation_kind: invitation?.kind,
        previous_rsvp: entry.previous_rsvp,
        rsvp: entry.rsvp,
        source: entry.source,
        actor_name: actorName(state, entry),
        created_at: entry.created_at,
      };
    }),
  };
}

export const TEAM_RPCS = {
  save_invitation: defineRpc({
    params: INVITATION_PARAMS,
    forTeam: true,
    readOnly: false,
    run: saveInvitation,
  }),
  save_task: defineRpc({
    params: TASK_PARAMS,
    forTeam: true,
    readOnly: false,
    run: saveTask,
  }),
  delete_task: defineRpc({
    params: { p_task_id: uuid, p_delete_expense: flag },
    forTeam: true,
    readOnly: false,
    run: deleteTask,
  }),
  set_task_done: defineRpc({
    params: { p_task_id: uuid, p_done: flag },
    forTeam: true,
    readOnly: false,
    run: setTaskDone,
  }),
  record_arrivals: defineRpc({
    params: { p_event_id: uuid, p_arrivals: json },
    forTeam: true,
    readOnly: false,
    run: recordArrivals,
  }),
  list_rsvp_log: defineRpc({
    params: { p_event_id: uuid, p_limit: nullable(integer), p_offset: nullable(integer) },
    forTeam: true,
    readOnly: true,
    run: listRsvpLog,
  }),
  can_manage_profiles: defineRpc({
    params: { p_event_id: uuid },
    forTeam: true,
    readOnly: true,
    run: ({ state }, { p_event_id }) =>
      state.events.some((event) => event.id === p_event_id && event.team_id === state.team.id),
  }),
} satisfies Record<string, Rpc>;
