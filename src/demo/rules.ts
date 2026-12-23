import { toBogotaDateInput } from '../app/core/utils/dates';
import { raised } from './errors';
import { DEMO_USER_ID } from './identity';
import type { DemoState, DemoTables, TableName } from './state';
import { Transaction, addRow } from './transaction';
import { instant, toTimestamp } from './values';

/** Tablas con reglas propias. Las demás solo reciben filas de un efecto o de una RPC que ya validó. */
export type WritableTable = Exclude<
  TableName,
  'event_members' | 'gift_reservations' | 'rsvp_log' | 'event_photos'
>;

export interface TableRules<Row> {
  /** Valores por defecto de la tabla. Lo que no esté aquí ni en la petición viola el not null. */
  defaults?(tx: Transaction): Partial<Row>;
  beforeInsert?(tx: Transaction, row: Row): void;
  beforeUpdate?(tx: Transaction, row: Row, old: Row): void;
  /** En orden alfabético: así las revisa la base, y el primer nombre es el que sale en el error. */
  checks: readonly (readonly [constraint: string, holds: (row: Row) => boolean])[];
  /** Índices únicos en el orden en que se crearon. Una clave nula deja la fila fuera del índice. */
  unique: readonly (readonly [constraint: string, key: (row: Row) => string | null])[];
  references: readonly (readonly [constraint: string, exists: (state: DemoState, row: Row) => boolean])[];
  afterInsert?(tx: Transaction, row: Row): void;
  afterUpdate?(tx: Transaction, row: Row, old: Row): void;
}

/** char_length cuenta caracteres; length contaría dos por cada emoji. */
function charLength(text: string): number {
  return [...text].length;
}

/** btrim quita solo espacios; trim quitaría también tabulaciones y saltos de línea. */
export function btrim(text: string): string {
  let start = 0;
  let end = text.length;
  while (text[start] === ' ') {
    start += 1;
  }
  while (text[end - 1] === ' ') {
    end -= 1;
  }
  return text.slice(start, end);
}

function between(length: number, min: number, max: number): boolean {
  return length >= min && length <= max;
}

/** Clave de los índices sobre lower(btrim(name)). */
function nameKey(ownerId: string, name: string): string {
  return `${ownerId} ${btrim(name).toLowerCase()}`;
}

function eventExists(state: DemoState, row: { event_id: string }): boolean {
  return state.events.some((event) => event.id === row.event_id);
}

function reservationCount(state: DemoState, giftId: string): number {
  return state.gift_reservations.filter((reservation) => reservation.gift_id === giftId).length;
}

export function paidForExpense(state: DemoState, expenseId: string): number {
  return state.expense_payments
    .filter((payment) => payment.expense_id === expenseId)
    .reduce((sum, payment) => sum + payment.amount_cop, 0);
}

/** private.assert_profile_usable */
export function assertProfileUsable(state: DemoState, profileId: string, eventId: string): void {
  const profile = state.team_profiles.find((item) => item.id === profileId);
  if (!profile) {
    throw raised('profile_not_found');
  }
  const event = state.events.find((item) => item.id === eventId);
  if (event?.team_id !== profile.team_id) {
    throw raised('profile_wrong_team');
  }
  if (profile.archived_at !== null) {
    throw raised('profile_archived');
  }
}

function checkBatchDeadline(tx: Transaction, row: DemoTables['invitation_batches']): void {
  const event = tx.state.events.find((item) => item.id === row.event_id);
  if (event && instant(row.rsvp_deadline) > instant(event.starts_at)) {
    throw raised('batch_deadline_after_start');
  }
}

/** private.invitations_check_batch. Una tanda borrada pasa: la rechaza la llave foránea. */
function checkInvitationBatch(tx: Transaction, row: DemoTables['invitations']): void {
  const batch = tx.state.invitation_batches.find((item) => item.id === row.batch_id);
  if (batch && batch.event_id !== row.event_id) {
    throw raised('batch_not_in_event');
  }
}

/** private.generate_invitation_code: 256 es múltiplo de 32, así que ninguna letra sale más. */
function newInvitationCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join('');
}

function newId(): string {
  return crypto.randomUUID();
}

export const RULES: { [T in WritableTable]: TableRules<DemoTables[T]> } = {
  events: {
    defaults: (tx) => ({
      id: newId(),
      event_type: 'other',
      theme_id: 'baby-shower',
      created_by: DEMO_USER_ID,
      created_at: toTimestamp(tx.now),
      updated_at: toTimestamp(tx.now),
      honoree_name: null,
      venue_name: null,
      venue_address: null,
      city: null,
      map_url: null,
      welcome_message: null,
    }),
    // private.events_set_team: el usuario de la demo es propietario de un solo equipo.
    beforeInsert: (tx, row) => {
      row.team_id = tx.state.team.id;
    },
    // private.events_check_batch_deadlines
    beforeUpdate: (tx, row) => {
      const isLate = (batch: DemoTables['invitation_batches']) =>
        batch.event_id === row.id && instant(batch.rsvp_deadline) > instant(row.starts_at);
      if (tx.state.invitation_batches.some(isLate)) {
        throw raised('batch_deadline_after_start');
      }
      row.updated_at = toTimestamp(tx.now);
    },
    checks: [
      [
        'events_event_type_check',
        (row) =>
          ['baby_shower', 'baptism', 'birthday', 'wedding', 'anniversary', 'other'].includes(
            row.event_type,
          ),
      ],
      [
        'events_honoree_name_check',
        (row) =>
          row.honoree_name === null || between(charLength(btrim(row.honoree_name)), 1, 60),
      ],
      ['events_name_length', (row) => between(charLength(row.name), 1, 120)],
      [
        'events_rsvp_deadline_before_start',
        (row) => instant(row.rsvp_deadline) <= instant(row.starts_at),
      ],
      ['events_theme_id_valid', (row) => ['baby-shower', 'honey-bee'].includes(row.theme_id)],
    ],
    unique: [],
    references: [],
    // private.events_add_owner
    afterInsert: (tx, row) => {
      const others = tx.state.team.members.filter((member) => member.user_id !== DEMO_USER_ID);
      for (const { user_id, role } of [{ user_id: DEMO_USER_ID, role: 'owner' }, ...others]) {
        addRow(tx, 'event_members', { event_id: row.id, user_id, role, display_name: null });
      }
    },
  },

  team_profiles: {
    defaults: (tx) => ({
      id: newId(),
      sort_order: 0,
      archived_at: null,
      created_at: toTimestamp(tx.now),
    }),
    checks: [
      ['team_profiles_name_length', (row) => between(charLength(btrim(row.name)), 1, 40)],
    ],
    unique: [
      ['team_profiles_pkey', (row) => row.id],
      [
        'team_profiles_active_name_key',
        (row) => (row.archived_at === null ? nameKey(row.team_id, row.name) : null),
      ],
    ],
    references: [
      ['team_profiles_team_id_fkey', (state, row) => state.team.id === row.team_id],
    ],
  },

  invitation_batches: {
    defaults: (tx) => ({ id: newId(), created_at: toTimestamp(tx.now) }),
    beforeInsert: checkBatchDeadline,
    beforeUpdate: checkBatchDeadline,
    checks: [
      ['invitation_batches_name_length', (row) => between(charLength(btrim(row.name)), 1, 60)],
    ],
    unique: [['invitation_batches_pkey', (row) => row.id]],
    references: [['invitation_batches_event_id_fkey', eventExists]],
  },

  // save_invitation ya valida el tipo, y el código nace con su formato y nunca se cambia.
  invitations: {
    defaults: (tx) => ({
      batch_id: null,
      code: newInvitationCode(),
      whatsapp_sent_at: null,
      reminder_sent_at: null,
      created_at: toTimestamp(tx.now),
      updated_at: toTimestamp(tx.now),
    }),
    beforeInsert: checkInvitationBatch,
    beforeUpdate: (tx, row) => {
      checkInvitationBatch(tx, row);
      row.updated_at = toTimestamp(tx.now);
    },
    checks: [
      ['invitations_group_name_length', (row) => between(charLength(row.group_name), 1, 120)],
      [
        'invitations_phone_format',
        (row) => row.phone === null || /^\+573[0-9]{9}$/.test(row.phone),
      ],
    ],
    unique: [['invitations_code_key', (row) => row.code]],
    references: [
      ['invitations_event_id_fkey', eventExists],
      [
        'invitations_batch_id_fkey',
        (state, row) =>
          row.batch_id === null ||
          state.invitation_batches.some((batch) => batch.id === row.batch_id),
      ],
    ],
  },

  guests: {
    defaults: (tx) => ({
      rsvp: 'pending',
      rsvp_updated_at: null,
      arrived_at: null,
      arrived_by: null,
      created_at: toTimestamp(tx.now),
    }),
    // private.guests_before_write
    beforeUpdate: (tx, row, old) => {
      if (row.rsvp !== old.rsvp) {
        row.rsvp_updated_at = toTimestamp(tx.now);
      }
      if (row.arrived_at === null) {
        row.arrived_by = null;
      } else if (old.arrived_at === null) {
        row.arrived_by = DEMO_USER_ID;
      } else {
        row.arrived_at = old.arrived_at;
      }
    },
    checks: [
      ['guests_full_name_length', (row) => between(charLength(row.full_name), 1, 120)],
      ['guests_rsvp_valid', (row) => ['pending', 'accepted', 'declined'].includes(row.rsvp)],
    ],
    unique: [],
    // save_invitation solo crea personas en la invitación que acaba de guardar.
    references: [],
    // private.guests_log_rsvp
    afterUpdate: (tx, row, old) => {
      if (row.rsvp === old.rsvp) {
        return;
      }
      addRow(tx, 'rsvp_log', {
        id: newId(),
        event_id: row.event_id,
        invitation_id: row.invitation_id,
        guest_id: row.id,
        previous_rsvp: old.rsvp,
        rsvp: row.rsvp,
        source: tx.rsvpSource,
        actor_id: tx.userId,
        created_at: toTimestamp(tx.now),
      });
    },
  },

  gifts: {
    defaults: (tx) => ({
      id: newId(),
      description: null,
      category: null,
      kind: 'unique',
      max_reservations: null,
      sort_order: 0,
      created_at: toTimestamp(tx.now),
    }),
    beforeUpdate: (tx, row, old) => {
      const reserved = reservationCount(tx.state, row.id);
      if (row.max_reservations !== null && reserved > row.max_reservations) {
        throw raised('reservations_exceed_limit');
      }
      if (row.kind !== old.kind && reserved > 0) {
        throw raised('gift_has_reservations');
      }
    },
    checks: [
      [
        'gifts_kind_valid',
        (row) => ['unique', 'repeatable', 'free', 'suggestion', 'envelope'].includes(row.kind),
      ],
      [
        'gifts_max_reservations_valid',
        (row) =>
          row.kind === 'repeatable'
            ? row.max_reservations !== null && row.max_reservations >= 2
            : row.max_reservations === null,
      ],
      ['gifts_name_length', (row) => between(charLength(row.name), 1, 120)],
    ],
    unique: [
      ['gifts_pkey', (row) => row.id],
      ['gifts_one_free_per_event', (row) => (row.kind === 'free' ? row.event_id : null)],
      ['gifts_one_envelope_per_event', (row) => (row.kind === 'envelope' ? row.event_id : null)],
    ],
    references: [['gifts_event_id_fkey', eventExists]],
  },

  event_budgets: {
    checks: [['event_budgets_budget_cop_non_negative', (row) => row.budget_cop >= 0]],
    // Repetir el evento no choca con la llave: la app siempre manda on_conflict.
    unique: [],
    references: [['event_budgets_event_id_fkey', eventExists]],
  },

  expense_categories: {
    defaults: (tx) => ({ id: newId(), sort_order: 0, created_at: toTimestamp(tx.now) }),
    checks: [
      ['expense_categories_name_length', (row) => between(charLength(btrim(row.name)), 1, 40)],
    ],
    unique: [
      ['expense_categories_pkey', (row) => row.id],
      ['expense_categories_name_key', (row) => nameKey(row.event_id, row.name)],
    ],
    references: [['expense_categories_event_id_fkey', eventExists]],
  },

  expenses: {
    defaults: (tx) => ({
      id: newId(),
      task_id: null,
      note: null,
      created_at: toTimestamp(tx.now),
      updated_at: toTimestamp(tx.now),
    }),
    beforeUpdate: (tx, row) => {
      if (paidForExpense(tx.state, row.id) > row.amount_cop) {
        throw raised('amount_below_paid');
      }
      row.updated_at = toTimestamp(tx.now);
    },
    checks: [
      ['expenses_amount_range', (row) => between(row.amount_cop, 1, 999_999_999)],
      ['expenses_description_length', (row) => between(charLength(btrim(row.description)), 1, 120)],
      ['expenses_note_length', (row) => row.note === null || charLength(row.note) <= 500],
    ],
    // Falta expenses_task_id_key: save_task suelta antes los demás gastos de la tarea.
    unique: [['expenses_pkey', (row) => row.id]],
    references: [
      ['expenses_event_id_fkey', eventExists],
      [
        'expenses_category_same_event',
        (state, row) =>
          state.expense_categories.some(
            (category) => category.id === row.category_id && category.event_id === row.event_id,
          ),
      ],
      [
        'expenses_task_same_event',
        (state, row) =>
          row.task_id === null ||
          state.tasks.some((task) => task.id === row.task_id && task.event_id === row.event_id),
      ],
    ],
  },

  tasks: {
    defaults: (tx) => ({
      done_at: null,
      done_by: null,
      created_at: toTimestamp(tx.now),
      updated_at: toTimestamp(tx.now),
    }),
    // private.tasks_check_assignee
    beforeInsert: (tx, row) => {
      if (row.assignee_profile_id !== null) {
        assertProfileUsable(tx.state, row.assignee_profile_id, row.event_id);
      }
    },
    // Una tarea que ya tenía un perfil luego archivado se puede seguir editando.
    beforeUpdate: (tx, row, old) => {
      if (row.assignee_profile_id !== null && row.assignee_profile_id !== old.assignee_profile_id) {
        assertProfileUsable(tx.state, row.assignee_profile_id, row.event_id);
      }
      row.updated_at = toTimestamp(tx.now);
    },
    checks: [
      ['tasks_note_length', (row) => row.note === null || charLength(row.note) <= 500],
      ['tasks_title_length', (row) => between(charLength(btrim(row.title)), 1, 120)],
    ],
    // save_task actualiza la tarea si su id ya existe.
    unique: [],
    // El disparador ya comprobó el perfil.
    references: [['tasks_event_id_fkey', eventExists]],
  },

  expense_payments: {
    defaults: (tx) => ({
      id: newId(),
      paid_on: toBogotaDateInput(tx.now),
      created_at: toTimestamp(tx.now),
    }),
    // private.expense_payments_before_insert
    beforeInsert: (tx, row) => {
      const expense = tx.state.expenses.find((item) => item.id === row.expense_id);
      if (!expense) {
        throw raised('expense_not_found');
      }
      row.event_id = expense.event_id;
      if (row.paid_on > toBogotaDateInput(tx.now)) {
        throw raised('payment_future_date');
      }
      if (paidForExpense(tx.state, expense.id) + row.amount_cop > expense.amount_cop) {
        throw raised('payment_exceeds_expense');
      }
      assertProfileUsable(tx.state, row.paid_by_profile_id, row.event_id);
    },
    checks: [['expense_payments_amount_positive', (row) => row.amount_cop > 0]],
    unique: [['expense_payments_pkey', (row) => row.id]],
    // El disparador ya comprobó el gasto y el perfil.
    references: [],
  },
};

type Dependent = {
  [T in TableName]: {
    table: T;
    column: keyof DemoTables[T] & string;
    /** Llave que impide el borrado. Sin ella ni `setNull`, las filas se borran en cascada. */
    restrictedBy?: string;
    /** Las filas quedan, con la columna en nulo. */
    setNull?: boolean;
  };
}[TableName];

/** Qué filas apuntan a una fila que se borra. */
export const DEPENDENTS: Partial<Record<TableName, readonly Dependent[]>> = {
  // rsvp_log también apunta a la invitación, pero siempre a la de su persona: se va con ella.
  invitations: [
    { table: 'guests', column: 'invitation_id' },
    { table: 'gift_reservations', column: 'invitation_id' },
  ],
  guests: [{ table: 'rsvp_log', column: 'guest_id' }],
  gifts: [{ table: 'gift_reservations', column: 'gift_id' }],
  expenses: [{ table: 'expense_payments', column: 'expense_id' }],
  tasks: [{ table: 'expenses', column: 'task_id', setNull: true }],
  expense_categories: [
    { table: 'expenses', column: 'category_id', restrictedBy: 'expenses_category_same_event' },
  ],
  invitation_batches: [
    { table: 'invitations', column: 'batch_id', restrictedBy: 'invitations_batch_id_fkey' },
  ],
  team_profiles: [
    {
      table: 'tasks',
      column: 'assignee_profile_id',
      restrictedBy: 'tasks_assignee_profile_id_fkey',
    },
    {
      table: 'expense_payments',
      column: 'paid_by_profile_id',
      restrictedBy: 'expense_payments_paid_by_profile_id_fkey',
    },
  ],
};
