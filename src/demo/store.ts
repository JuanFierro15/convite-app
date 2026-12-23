import { toBogotaDateInput } from '../app/core/utils/dates';
import { DbError } from './errors';
import { isRecord } from './request';
import { TABLE_NAMES } from './schema';
import type { DemoState } from './state';

export const STORAGE_KEY = 'convite.demo';
const STORAGE_VERSION = 1;

export type DemoStorage = Pick<Storage, 'getItem' | 'setItem'>;

export interface DemoCopy {
  version: number;
  /** Día de la siembra en Bogotá. No cambia al guardar. */
  day: string;
  state: DemoState;
}

export interface DemoStore {
  read(): DemoCopy;
  write(copy: DemoCopy): void;
  reset(): void;
}

function isDemoState(value: unknown): value is DemoState {
  return (
    isRecord(value) &&
    isRecord(value['photoAssets']) &&
    isRecord(value['team']) &&
    Array.isArray(value['team']['members']) &&
    TABLE_NAMES.every((table) => {
      const rows = value[table];
      return Array.isArray(rows) && rows.every(isRecord);
    })
  );
}

function parseCopy(text: string | null): DemoCopy | null {
  let copy: unknown;
  try {
    copy = JSON.parse(String(text));
  } catch {
    return null;
  }
  return isRecord(copy) &&
    copy['version'] === STORAGE_VERSION &&
    typeof copy['day'] === 'string' &&
    isDemoState(copy['state'])
    ? (copy as unknown as DemoCopy)
    : null;
}

export function createStore(
  storage: DemoStorage,
  seed: (now: Date) => DemoState,
  now: () => Date,
): DemoStore {
  /** Con el almacenamiento del navegador bloqueado, la copia vive en `memory`. */
  let blocked = false;
  let memory = '';

  const save = (text: string): void => {
    if (blocked) {
      memory = text;
      return;
    }
    try {
      storage.setItem(STORAGE_KEY, text);
    } catch {
      // 500 y no 503: la capa de red de la app reintenta los 503.
      throw new DbError(500, '53100', 'demo_storage_full');
    }
  };

  const plant = (): DemoCopy => {
    const date = now();
    const text = JSON.stringify({
      version: STORAGE_VERSION,
      day: toBogotaDateInput(date),
      state: seed(date),
    });
    save(text);
    return JSON.parse(text) as DemoCopy;
  };

  const load = (): DemoCopy | null => {
    if (blocked) {
      return parseCopy(memory);
    }
    try {
      return parseCopy(storage.getItem(STORAGE_KEY));
    } catch {
      blocked = true;
      return null;
    }
  };

  if (load()?.day !== toBogotaDateInput(now())) {
    try {
      plant();
    } catch {
      // Sin lugar ni para los datos iniciales, la demo abre en memoria: la primera lectura siembra.
      blocked = true;
    }
  }

  return {
    // Otra pestaña o el visitante pueden dañar la copia con la app abierta.
    read: () => load() ?? plant(),
    write: (copy) => save(JSON.stringify(copy)),
    reset: () => {
      plant();
    },
  };
}
