import type { DemoChange, DemoRows, DemoState, DemoTables, TableName } from './state';

/** Trabajo de una petición sobre su propia copia de los datos: si algo falla, la copia se descarta. */
export interface Transaction {
  readonly state: DemoState;
  readonly now: Date;
  readonly changes: DemoChange[];
  /** Quien hace el cambio, como `auth.uid()`: nulo si responde un invitado sin sesión. */
  readonly userId: string | null;
  /** Como `convite.rsvp_source`: `set_rsvp` lo marca antes de cambiar la respuesta. */
  rsvpSource: 'team' | 'guest';
}

type RowKeys = Record<'id' | 'user_id', string> & { event_id?: string };

export function recordChange<T extends TableName>(
  tx: Transaction,
  table: T,
  type: DemoChange['type'],
  row: DemoTables[T],
): void {
  const keys = row as unknown as RowKeys;
  const id =
    table === 'event_budgets'
      ? (keys.event_id as string)
      : table === 'event_members'
        ? keys.user_id
        : keys.id;
  const eventId = table === 'events' ? keys.id : (keys.event_id ?? null);
  tx.changes.push({ table, type, id, eventId });
}

export function rowsOf<T extends TableName>(state: DemoRows, table: T): DemoTables[T][] {
  return state[table];
}

export function addRow<T extends TableName>(tx: Transaction, table: T, row: DemoTables[T]): void {
  rowsOf(tx.state, table).push(row);
  recordChange(tx, table, 'INSERT', row);
}
