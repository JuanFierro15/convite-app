import { DbError, UnexpectedRequest } from './errors';

export type ColumnType = 'text' | 'uuid' | 'integer' | 'bigint' | 'timestamp' | 'date';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIMESTAMP_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(Z|[+-]\d{2}:\d{2})?$/;

const TYPE_LABELS = {
  uuid: 'uuid',
  integer: 'integer',
  bigint: 'bigint',
  timestamp: 'timestamp with time zone',
  date: 'date',
} as const;

/** bigint llega hasta el mayor entero que un número de JavaScript guarda exacto. */
const INTEGER_LIMITS = {
  integer: { min: -2_147_483_648, max: 2_147_483_647 },
  bigint: { min: Number.MIN_SAFE_INTEGER, max: Number.MAX_SAFE_INTEGER },
} as const;

/** Misma escritura que usa la base: en UTC y sin ceros sobrantes en los decimales. */
export function toTimestamp(date: Date): string {
  return date.toISOString().replace(/\.?0*Z/, '+00:00');
}

export function instant(value: string): number {
  return Date.parse(value);
}

function invalidSyntax(code: string, type: keyof typeof TYPE_LABELS, value: unknown): DbError {
  return new DbError(400, code, `invalid input syntax for type ${TYPE_LABELS[type]}: "${value}"`);
}

/** Date corre al mes siguiente un día que no existe (30 de febrero); la base lo rechaza. */
function assertRealDay(value: string): void {
  const day = value.slice(0, 10);
  const parsed = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== day) {
    throw new DbError(400, '22008', `date/time field value out of range: "${value}"`);
  }
}

function castInteger(type: 'integer' | 'bigint', value: number): number {
  if (!Number.isInteger(value)) {
    throw invalidSyntax('22P02', type, value);
  }
  const { min, max } = INTEGER_LIMITS[type];
  if (value < min || value > max) {
    throw new DbError(400, '22003', `value "${value}" is out of range for type ${type}`);
  }
  return value;
}

function castTimestamp(value: string): string {
  const match = TIMESTAMP_PATTERN.exec(value);
  if (!match) {
    throw invalidSyntax('22007', 'timestamp', value);
  }
  assertRealDay(value);
  // Sin zona, la base la toma como UTC y Date como la hora del equipo.
  const parsed = new Date(match[1] ? value : `${value}Z`);
  if (Number.isNaN(parsed.getTime())) {
    throw new DbError(400, '22008', `date/time field value out of range: "${value}"`);
  }
  return toTimestamp(parsed);
}

function castDate(value: string): string {
  if (!DATE_PATTERN.test(value)) {
    throw invalidSyntax('22007', 'date', value);
  }
  assertRealDay(value);
  return value;
}

/**
 * Convierte un valor de la petición al tipo de su columna. Un tipo de JSON que la app no manda
 * (un número donde va un texto) no se reconoce; un texto mal escrito es un error de la base.
 */
export function castValue(type: ColumnType, value: unknown): string | number {
  if (type === 'integer' || type === 'bigint') {
    if (typeof value !== 'number') {
      throw new UnexpectedRequest();
    }
    return castInteger(type, value);
  }
  if (typeof value !== 'string') {
    throw new UnexpectedRequest();
  }
  switch (type) {
    case 'text':
      return value;
    case 'uuid': {
      const lower = value.toLowerCase();
      if (!UUID_PATTERN.test(lower)) {
        throw invalidSyntax('22P02', 'uuid', value);
      }
      return lower;
    }
    case 'timestamp':
      return castTimestamp(value);
    case 'date':
      return castDate(value);
  }
}
