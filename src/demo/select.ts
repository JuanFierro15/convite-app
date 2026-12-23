import type { DemoState, DemoTables, TableName } from './state';

type AnyRow = Record<string, unknown>;

/** Relaciones que la app pide dentro de otra tabla. */
const RELATIONS: Record<string, (state: DemoState, row: AnyRow) => AnyRow[] | AnyRow | null> = {
  'invitations.guests': (state, row) => linked(state.guests, 'invitation_id', row),
  'gifts.gift_reservations': (state, row) => linked(state.gift_reservations, 'gift_id', row),
  'expenses.expense_payments': (state, row) => linked(state.expense_payments, 'expense_id', row),
  'expenses.tasks': (state, row) =>
    asRow(state.tasks.find((task) => task.id === row['task_id']) ?? null),
};

function asRow(row: object | null): AnyRow | null {
  return row as AnyRow | null;
}

function linked<Row extends object>(
  rows: readonly Row[],
  column: keyof Row & string,
  parent: AnyRow,
): AnyRow[] {
  return rows.filter((row) => row[column] === parent['id']) as AnyRow[];
}

function pick(row: AnyRow, columns: readonly string[]): AnyRow {
  return Object.fromEntries(columns.map((column) => [column, row[column]]));
}

/**
 * Arma la fila que pide `select`. Solo recibe los textos de la lista cerrada de `catalog.ts`,
 * nunca el de la petición.
 */
export function project<T extends TableName>(
  state: DemoState,
  table: T,
  select: string,
  source: DemoTables[T],
): AnyRow {
  const row = source as AnyRow;
  const result: AnyRow = {};
  for (const [, name, inner] of select.matchAll(/([a-z_]+|\*)(?:![a-z_]+)?(?:\(([^)]*)\))?/g)) {
    if (name === '*') {
      Object.assign(result, row);
    } else if (inner === undefined) {
      result[name] = row[name];
    } else {
      const related = RELATIONS[`${table}.${name}`](state, row);
      const shape = (item: AnyRow) => (inner === '*' ? item : pick(item, inner.split(',')));
      result[name] = Array.isArray(related) ? related.map(shape) : related && shape(related);
    }
  }
  return result;
}
