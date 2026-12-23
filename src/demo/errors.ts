/** Llamada que la app no hace hoy: responde 501 y nunca toca los datos. */
export class UnexpectedRequest extends Error {
  override name = 'UnexpectedRequest';
}

/** Error con la misma forma que devuelve PostgREST. */
export class DbError extends Error {
  override name = 'DbError';

  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details: string | null = null,
  ) {
    super(message);
  }
}

/** Equivale a `raise exception` en una función de la base. */
export function raised(message: string): DbError {
  return new DbError(400, 'P0001', message);
}

export function notNullViolation(table: string, column: string): DbError {
  return new DbError(
    400,
    '23502',
    `null value in column "${column}" of relation "${table}" violates not-null constraint`,
  );
}

export function checkViolation(table: string, constraint: string): DbError {
  return new DbError(
    400,
    '23514',
    `new row for relation "${table}" violates check constraint "${constraint}"`,
  );
}

export function uniqueViolation(constraint: string): DbError {
  return new DbError(
    409,
    '23505',
    `duplicate key value violates unique constraint "${constraint}"`,
  );
}

export function missingReference(table: string, constraint: string): DbError {
  return new DbError(
    409,
    '23503',
    `insert or update on table "${table}" violates foreign key constraint "${constraint}"`,
  );
}

export function stillReferenced(table: string, constraint: string, child: string): DbError {
  return new DbError(
    409,
    '23503',
    `update or delete on table "${table}" violates foreign key constraint "${constraint}" on table "${child}"`,
  );
}

export function notSingleRow(count: number): DbError {
  return new DbError(
    406,
    'PGRST116',
    'Cannot coerce the result to a single JSON object',
    `The result contains ${count} rows`,
  );
}
