import { InsertOperation, Operation, findOperation } from './catalog';
import { deleteRows, insertRows, updateRows } from './engine';
import { UnexpectedRequest, notSingleRow } from './errors';
import { DemoRequest, emptyResponse, jsonResponse, readJson } from './request';
import type { WritableTable } from './rules';
import { columnSpec } from './schema';
import { project } from './select';
import type { DemoTables, TableName } from './state';
import type { Transaction } from './transaction';
import { castValue, instant } from './values';

type AnyRow = Record<string, unknown>;
type Matcher = (row: object) => boolean;

export interface RestCall {
  operation: Operation;
  matches: Matcher;
  rows: AnyRow[];
  single: boolean;
}

const SINGLE_ACCEPT = 'application/vnd.pgrst.object+json';

/** Como ordena la base los textos: sin separar mayúsculas ni tildes del resto del abecedario. */
const textOrder = new Intl.Collator('en');

function castNullable(table: TableName, column: string, value: unknown): unknown {
  return value === null ? null : castValue(columnSpec(table, column).type, value);
}

function isRowOf(value: unknown, columns: readonly string[]): value is AnyRow {
  // Las posiciones de una lista o de un texto también salen aquí, y ninguna es una columna.
  const names = Object.keys(value ?? {});
  return names.length > 0 && names.every((name) => columns.includes(name));
}

function readBody(request: DemoRequest, operation: Operation, columns: string | undefined): AnyRow[] {
  if (operation.method === 'GET' || operation.method === 'DELETE') {
    if (columns !== undefined || request.body !== undefined) {
      throw new UnexpectedRequest();
    }
    return [];
  }
  const { body: allowed, table } = operation;
  const body = readJson(request);
  const isBulk = operation.method === 'POST' && operation.bulk === true;
  const rows = isBulk ? body : [body];
  if (!Array.isArray(rows) || !rows.every((row) => isRowOf(row, allowed))) {
    throw new UnexpectedRequest();
  }
  // supabase-js repite en la dirección las columnas de una inserción de varias filas.
  const names = [...new Set(rows.flatMap((row) => Object.keys(row)))];
  const expected = isBulk ? names.map((name) => `"${name}"`).join(',') : undefined;
  if (columns !== expected) {
    throw new UnexpectedRequest();
  }
  // Una columna que trae otra fila y a esta le falta entra nula, no con su valor por defecto.
  return rows.map((row) =>
    Object.fromEntries(names.map((name) => [name, castNullable(table, name, row[name] ?? null)])),
  );
}

function expectedPrefer(operation: Operation): string | null {
  if (operation.method === 'GET') {
    return null;
  }
  if (operation.method === 'POST' && operation.onConflict) {
    return 'resolution=merge-duplicates';
  }
  return operation.select ? 'return=representation' : null;
}

export function usesPublicSchema({ headers }: DemoRequest): boolean {
  return ['accept-profile', 'content-profile'].every(
    (name) => (headers.get(name) ?? 'public') === 'public',
  );
}

/** Reconoce la petición completa o la rechaza; lo que no se entiende nunca se ignora. */
export function parseRestCall(request: DemoRequest, table: string): RestCall {
  const entries = [...new URLSearchParams(request.query)];
  const params = new Map(entries);
  if (params.size !== entries.length) {
    throw new UnexpectedRequest();
  }
  const take = (name: string): string | undefined => {
    const value = params.get(name);
    params.delete(name);
    return value;
  };
  const select = take('select');
  const order = take('order');
  const onConflict = take('on_conflict');
  const columns = take('columns');

  // Lo que queda son filtros: `columna=eq.valor`, `columna=is.null` o `columna=not.is.null`.
  const filters = [...params].map(([column, text]) => {
    if (text === 'is.null' || text === 'not.is.null') {
      return { column, operator: text, text: '' };
    }
    if (text.startsWith('eq.')) {
      return { column, operator: 'eq', text: text.slice(3) };
    }
    throw new UnexpectedRequest();
  });

  const operation = findOperation({
    method: request.method,
    table,
    where: filters.map(({ column, operator }) => `${column}=${operator}`),
    select,
    order,
    onConflict,
  });
  const accept = request.headers.get('accept');
  if (
    !operation ||
    !usesPublicSchema(request) ||
    request.headers.get('prefer') !== expectedPrefer(operation) ||
    (accept !== SINGLE_ACCEPT && accept !== null)
  ) {
    throw new UnexpectedRequest();
  }

  const rows = readBody(request, operation, columns);
  const conditions = filters.map(({ column, operator, text }) => {
    if (operator === 'eq') {
      const expected = castValue(columnSpec(operation.table, column).type, text);
      return (row: AnyRow) => row[column] === expected;
    }
    return (row: AnyRow) => (row[column] === null) === (operator === 'is.null');
  });

  return {
    operation,
    matches: (row) => conditions.every((condition) => condition(row as AnyRow)),
    rows,
    single: accept === SINGLE_ACCEPT,
  };
}

function compareValues(table: TableName, column: string, a: unknown, b: unknown): number {
  switch (columnSpec(table, column).type) {
    case 'integer':
      return (a as number) - (b as number);
    case 'timestamp':
      return instant(a as string) - instant(b as string);
    default:
      return textOrder.compare(a as string, b as string);
  }
}

export function sortRows<T extends TableName>(
  table: T,
  rows: DemoTables[T][],
  order: string,
): DemoTables[T][] {
  const criteria = order.split(',').map((item) => item.split('.'));
  return rows.sort((a, b) => {
    for (const [column, direction] of criteria) {
      const result = compareValues(table, column, (a as AnyRow)[column], (b as AnyRow)[column]);
      if (result !== 0) {
        return direction === 'asc' ? result : -result;
      }
    }
    return 0;
  });
}

function insertOrMerge(
  tx: Transaction,
  { table, onConflict }: InsertOperation,
  values: AnyRow[],
): object[] {
  if (onConflict) {
    const [value] = values;
    const isSame = (row: object) => (row as AnyRow)[onConflict] === value[onConflict];
    if (tx.state[table].some(isSame)) {
      return updateRows<WritableTable>(tx, table, isSame, value);
    }
  }
  return insertRows<WritableTable>(tx, table, values);
}

function execute(tx: Transaction, { operation, matches, rows }: RestCall): object[] {
  switch (operation.method) {
    case 'GET': {
      const found: object[] = tx.state[operation.table].filter(matches);
      return operation.order
        ? sortRows(operation.table, found as DemoTables[TableName][], operation.order)
        : found;
    }
    case 'POST':
      return insertOrMerge(tx, operation, rows);
    case 'PATCH':
      return updateRows<WritableTable>(tx, operation.table, matches, rows[0]);
    case 'DELETE':
      return deleteRows<TableName>(tx, operation.table, matches);
  }
}

export function runRestCall(tx: Transaction, call: RestCall): Response {
  const { method, table, select } = call.operation;
  const affected = execute(tx, call);
  if (!select) {
    return emptyResponse(method === 'POST' ? 201 : 204);
  }
  const data = affected.map((row) => project(tx.state, table, select, row as DemoTables[TableName]));
  if (call.single && data.length !== 1) {
    throw notSingleRow(data.length);
  }
  return jsonResponse(method === 'POST' ? 201 : 200, call.single ? data[0] : data);
}
