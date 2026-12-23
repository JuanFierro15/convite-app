import { TestBed } from '@angular/core/testing';
import { SupabaseClient, createClient } from '@supabase/supabase-js';
import { Database } from '../../app/core/supabase/database.types';
import { SupabaseService } from '../../app/core/supabase/supabase.service';
import {
  DEMO_CREDENTIALS,
  DEMO_ORIGIN,
  DemoChange,
  DemoServer,
  DemoServerOptions,
  DemoState,
  createDemoServer,
  createMinimalSeed,
} from '../index';

/** 22 de diciembre de 2026, 21:00 en Bogotá: en UTC ya es 23. */
export const NOW = new Date('2026-12-23T02:00:00.000Z');
export const NOW_TEXT = '2026-12-23T02:00:00+00:00';
export const TODAY_IN_BOGOTA = '2026-12-22';
export const TOMORROW_IN_BOGOTA = '2026-12-23';

const COPY_KEY = 'convite.demo';

/** Almacenamiento con las mismas fallas que puede tener el del navegador. */
export class FakeStorage {
  readonly values = new Map<string, string>();
  blocked = false;
  full = false;

  getItem(key: string): string | null {
    if (this.blocked) {
      throw new DOMException('Acceso denegado', 'SecurityError');
    }
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    if (this.blocked) {
      throw new DOMException('Acceso denegado', 'SecurityError');
    }
    if (this.full) {
      throw new DOMException('Sin espacio', 'QuotaExceededError');
    }
    this.values.set(key, value);
  }

  removeItem(key: string): void {
    this.values.delete(key);
  }

  get text(): string {
    return this.values.get(COPY_KEY) ?? '';
  }

  set text(value: string) {
    this.values.set(COPY_KEY, value);
  }

  get state(): DemoState {
    return (JSON.parse(this.text) as { state: DemoState }).state;
  }

  /** Cambia los datos guardados por fuera del servidor. */
  editState(edit: (state: DemoState) => void): void {
    const copy = JSON.parse(this.text) as { state: DemoState };
    edit(copy.state);
    this.text = JSON.stringify(copy);
  }
}

export interface DemoSetup {
  storage: FakeStorage;
  server: DemoServer;
  client: SupabaseClient<Database>;
  changes: DemoChange[];
  unhandled: { method: string; path: string }[];
  requestedAssets: string[];
}

export function createDemoClient(server: DemoServer): SupabaseClient<Database> {
  const session = new Map<string, string>();
  return createClient<Database>(DEMO_ORIGIN, 'clave-de-prueba', {
    auth: {
      autoRefreshToken: false,
      detectSessionInUrl: false,
      storageKey: `prueba-${crypto.randomUUID()}`,
      storage: {
        getItem: (key) => session.get(key) ?? null,
        setItem: (key, value) => void session.set(key, value),
        removeItem: (key) => void session.delete(key),
      },
    },
    global: { fetch: server.fetch },
  });
}

export function setUpDemo(
  options: Partial<DemoServerOptions> & { storage?: FakeStorage } = {},
): DemoSetup {
  const storage = options.storage ?? new FakeStorage();
  const changes: DemoChange[] = [];
  const unhandled: { method: string; path: string }[] = [];
  const requestedAssets: string[] = [];
  const server = createDemoServer({
    seed: createMinimalSeed,
    now: () => NOW,
    loadAsset: async (path) => {
      requestedAssets.push(path);
      return new Blob([`imagen ${path}`], { type: 'image/webp' });
    },
    onUnhandled: (info) => unhandled.push(info),
    ...options,
    storage,
  });
  server.onChange((change) => changes.push(change));
  return { storage, server, client: createDemoClient(server), changes, unhandled, requestedAssets };
}

/** Deja lista la inyección para usar los servicios reales de la app contra la demo. */
export function provideDemo(setup: DemoSetup): void {
  TestBed.configureTestingModule({
    providers: [{ provide: SupabaseService, useValue: { client: setup.client } }],
  });
}

export async function signInDemo(client: SupabaseClient<Database>): Promise<void> {
  const { error } = await client.auth.signInWithPassword({ ...DEMO_CREDENTIALS });
  expect(error).toBeNull();
}
