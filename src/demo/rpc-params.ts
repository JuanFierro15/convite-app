import { UnexpectedRequest } from './errors';
import { isRecord } from './request';
import type { Transaction } from './transaction';
import { ColumnType, castValue } from './values';

type Reader<T> = (value: unknown) => T;
type Readers = Record<string, Reader<unknown>>;
export type Values<R extends Readers> = { [K in keyof R]: ReturnType<R[K]> };

const reader =
  <T extends string | number>(type: ColumnType): Reader<T> =>
  (value) =>
    castValue(type, value) as T;

export const text = reader<string>('text');
export const uuid = reader<string>('uuid');
export const date = reader<string>('date');
export const integer = reader<number>('integer');

export const flag: Reader<boolean> = (value) => {
  if (typeof value !== 'boolean') {
    throw new UnexpectedRequest();
  }
  return value;
};

/** Un jsonb llega entero a la función, que lo revisa con sus propias reglas. */
export const json: Reader<unknown> = (value) => value;

export const uuidList: Reader<string[]> = (value) => {
  if (!Array.isArray(value)) {
    throw new UnexpectedRequest();
  }
  return value.map(uuid);
};

/** Solo para los parámetros que la app manda nulos o en los que la función trata el nulo. */
export function nullable<T>(read: Reader<T>): Reader<T | null> {
  return (value) => (value === null ? null : read(value));
}

/** Lee un objeto que debe traer exactamente esos campos, ni uno más ni uno menos. */
export function readObject<R extends Readers>(value: unknown, readers: R): Values<R> {
  const names = Object.keys(readers);
  if (
    !isRecord(value) ||
    Object.keys(value).length !== names.length ||
    !names.every((name) => Object.hasOwn(value, name))
  ) {
    throw new UnexpectedRequest();
  }
  return Object.fromEntries(names.map((name) => [name, readers[name](value[name])])) as Values<R>;
}

interface RpcDefinition<R extends Readers> {
  params: R;
  /** Las del equipo exigen sesión; las del invitado también funcionan sin ella. */
  forTeam: boolean;
  /** No guarda nada: sigue respondiendo con el almacenamiento lleno. */
  readOnly: boolean;
  run(tx: Transaction, args: Values<R>): unknown;
}

export type Rpc = RpcDefinition<Readers>;

/** Liga el tipo de los argumentos a los parámetros declarados. */
export function defineRpc<R extends Readers>(definition: RpcDefinition<R>): Rpc {
  return definition as unknown as Rpc;
}
