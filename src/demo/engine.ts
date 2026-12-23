import {
  checkViolation,
  missingReference,
  notNullViolation,
  stillReferenced,
  uniqueViolation,
} from './errors';
import { DEPENDENTS, RULES, TableRules, WritableTable } from './rules';
import { COLUMNS, columnSpec } from './schema';
import type { DemoTables, TableName } from './state';
import { Transaction, addRow, recordChange, rowsOf } from './transaction';

function assertValues<T extends WritableTable>(table: T, row: DemoTables[T]): void {
  const rules: TableRules<DemoTables[T]> = RULES[table];
  const values = row as Record<string, unknown>;
  for (const column of Object.keys(COLUMNS[table])) {
    if (!columnSpec(table, column).nullable && (values[column] ?? null) === null) {
      throw notNullViolation(table, column);
    }
  }
  for (const [constraint, holds] of rules.checks) {
    if (!holds(row)) {
      throw checkViolation(table, constraint);
    }
  }
}

function assertUnique<T extends WritableTable>(
  tx: Transaction,
  table: T,
  row: DemoTables[T],
  old?: DemoTables[T],
): void {
  const rules: TableRules<DemoTables[T]> = RULES[table];
  const rows = rowsOf(tx.state, table);
  for (const [constraint, key] of rules.unique) {
    const value = key(row);
    if (value !== null && rows.some((other) => other !== old && key(other) === value)) {
      throw uniqueViolation(constraint);
    }
  }
}

/** Las llaves foráneas se revisan al final, cuando ya entraron todas las filas. */
function assertReferences<T extends WritableTable>(
  tx: Transaction,
  table: T,
  row: DemoTables[T],
): void {
  const rules: TableRules<DemoTables[T]> = RULES[table];
  for (const [constraint, exists] of rules.references) {
    if (!exists(tx.state, row)) {
      throw missingReference(table, constraint);
    }
  }
}

/** Fila lista para entrar: con sus valores por defecto, su disparador y sus restricciones propias. */
export function newRow<T extends WritableTable>(
  tx: Transaction,
  table: T,
  value: Partial<DemoTables[T]>,
): DemoTables[T] {
  const rules: TableRules<DemoTables[T]> = RULES[table];
  const row = { ...rules.defaults?.(tx), ...value } as DemoTables[T];
  rules.beforeInsert?.(tx, row);
  assertValues(table, row);
  return row;
}

export function insertRows<T extends WritableTable>(
  tx: Transaction,
  table: T,
  values: readonly Partial<DemoTables[T]>[],
): DemoTables[T][] {
  const rules: TableRules<DemoTables[T]> = RULES[table];
  const inserted = values.map((value) => {
    const row = newRow(tx, table, value);
    assertUnique(tx, table, row);
    addRow(tx, table, row);
    return row;
  });
  for (const row of inserted) {
    assertReferences(tx, table, row);
    rules.afterInsert?.(tx, row);
  }
  return inserted;
}

export function updateRows<T extends WritableTable>(
  tx: Transaction,
  table: T,
  matches: (row: DemoTables[T]) => boolean,
  patch: Partial<DemoTables[T]>,
): DemoTables[T][] {
  const rules: TableRules<DemoTables[T]> = RULES[table];
  const rows = rowsOf(tx.state, table);
  return rows.filter(matches).map((old) => {
    const row: DemoTables[T] = { ...old, ...patch };
    rules.beforeUpdate?.(tx, row, old);
    assertValues(table, row);
    assertUnique(tx, table, row, old);
    rows[rows.indexOf(old)] = row;
    assertReferences(tx, table, row);
    if ((Object.keys(row) as (keyof typeof row)[]).some((column) => row[column] !== old[column])) {
      recordChange(tx, table, 'UPDATE', row);
    }
    rules.afterUpdate?.(tx, row, old);
    return row;
  });
}

export function deleteRows<T extends TableName>(
  tx: Transaction,
  table: T,
  matches: (row: DemoTables[T]) => boolean,
): DemoTables[T][] {
  const rows = rowsOf(tx.state, table);
  const removed = rows.filter(matches);
  for (const row of removed) {
    rows.splice(rows.indexOf(row), 1);
    recordChange(tx, table, 'DELETE', row);
    const { id } = row as { id: string };
    for (const { table: child, column, restrictedBy, setNull } of DEPENDENTS[table] ?? []) {
      const pointsToRow = (item: DemoTables[TableName]) =>
        (item as unknown as Record<string, unknown>)[column] === id;
      if (setNull) {
        updateRows<WritableTable>(tx, child as WritableTable, pointsToRow, { [column]: null });
      } else if (!restrictedBy) {
        deleteRows(tx, child, pointsToRow);
      } else if (tx.state[child].some(pointsToRow)) {
        throw stillReferenced(table, restrictedBy, child);
      }
    }
  }
  return removed;
}
