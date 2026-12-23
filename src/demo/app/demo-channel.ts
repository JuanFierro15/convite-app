import type { DemoServer } from '../server';
import type { DemoChange } from '../state';
import { STORAGE_KEY } from '../store';

export interface DemoChannelOptions {
  event: string;
  schema: string;
  table: string;
  filter?: string;
}

/** Lo que `RealtimeService` lee de un aviso. Sin `old.id` recarga siempre. */
export interface DemoChannelPayload {
  old?: { id: string };
}

interface Binding {
  matches: (change: DemoChange) => boolean;
  callback: (payload: DemoChannelPayload) => void;
}

/** Evento que mira el canal, o nulo en un borrado, que Realtime no permite filtrar. */
function watchedEvent({ event, schema, table, filter }: DemoChannelOptions): string | null {
  if (schema === 'public' && event === 'DELETE' && filter === undefined) {
    return null;
  }
  const column = table === 'events' ? 'id' : 'event_id';
  const [, id] = new RegExp(`^${column}=eq\\.([\\w-]+)$`).exec(filter ?? '') ?? [];
  if (schema !== 'public' || !['INSERT', 'UPDATE'].includes(event) || !id) {
    throw new Error(`Demo: canal no previsto (${event} ${schema}.${table} ${filter})`);
  }
  return id;
}

/** Canal de Realtime que recibe los cambios del servidor simulado, sin abrir un WebSocket. */
export class DemoChannel {
  private readonly bindings: Binding[] = [];
  private state: 'new' | 'subscribed' | 'closed' = 'new';
  private stopChanges = (): void => undefined;

  constructor(private readonly server: Pick<DemoServer, 'onChange'>) {}

  on(
    type: string,
    options: DemoChannelOptions,
    callback: (payload: DemoChannelPayload) => void,
  ): this {
    if (type !== 'postgres_changes') {
      throw new Error(`Demo: canal no previsto (${type})`);
    }
    const eventId = watchedEvent(options);
    this.bindings.push({
      matches: (change) =>
        change.table === options.table &&
        change.type === options.event &&
        (eventId === null || change.eventId === eventId),
      callback,
    });
    return this;
  }

  subscribe(callback?: (status: 'SUBSCRIBED') => void): this {
    if (this.state !== 'new') {
      throw new Error('Demo: el canal ya se usó');
    }
    this.state = 'subscribed';
    this.stopChanges = this.server.onChange((change) =>
      this.deliver(
        change.type === 'DELETE' ? { old: { id: change.id } } : {},
        (binding) => binding.matches(change),
      ),
    );
    window.addEventListener('storage', this.handleStorage);
    callback?.('SUBSCRIBED');
    return this;
  }

  close(): void {
    this.state = 'closed';
    this.stopChanges();
    window.removeEventListener('storage', this.handleStorage);
  }

  /** Otra pestaña cambió la copia, o borró todo (clave nula), y no se sabe qué fila: se avisa a todos. */
  private readonly handleStorage = ({ key }: StorageEvent): void => {
    if (key === STORAGE_KEY || key === null) {
      this.deliver({}, () => true);
    }
  };

  private deliver(payload: DemoChannelPayload, wants: (binding: Binding) => boolean): void {
    for (const binding of this.bindings.filter(wants)) {
      // Un aviso puede quitar el canal: los que faltan ya no llegan.
      if (this.state === 'subscribed') {
        binding.callback(payload);
      }
    }
  }
}
