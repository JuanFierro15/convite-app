import { DbError, UnexpectedRequest } from './errors';
import { downloadPhoto, parsePhotoNames, removePhotos } from './photos';
import { DEMO_USER_ID } from './identity';
import { DemoRequest, jsonResponse, parseRequest } from './request';
import { parseRestCall, runRestCall } from './rest';
import { parseRpcCall } from './rpc';
import { handleAuth } from './session';
import type { DemoChange, DemoState } from './state';
import { DemoStorage, createStore } from './store';
import type { Transaction } from './transaction';

export interface DemoServerOptions {
  seed: (now: Date) => DemoState;
  storage: DemoStorage;
  now: () => Date;
  /** Trae un recurso de `/assets/themes/`. */
  loadAsset: (path: string) => Promise<Blob>;
  onUnhandled: (info: { method: string; path: string }) => void;
}

export type DemoChangeListener = (change: DemoChange) => void;

export interface DemoServer {
  fetch: typeof fetch;
  /** Avisa cada cambio guardado. Devuelve la función que quita el oyente. */
  onChange(listener: DemoChangeListener): () => void;
  /** Vuelve a los datos iniciales, sin avisos. Si no hay espacio, lanza un error y no cambia nada. */
  reset(): void;
}

const REST_PATH = '/rest/v1/';
const RPC_PATH = `${REST_PATH}rpc/`;
const AUTH_PATH = '/auth/v1/';
const BUCKET_PATH = '/storage/v1/object/event-photos';

export function createDemoServer(options: DemoServerOptions): DemoServer {
  const store = createStore(options.storage, options.seed, options.now);
  const listeners = new Set<{ notify: DemoChangeListener }>();

  const announce = (changes: readonly DemoChange[]): void => {
    for (const change of changes) {
      // Copia: un oyente que se suscribe otra vez durante el aviso no lo recibe sin fin.
      for (const listener of [...listeners]) {
        try {
          if (listeners.has(listener)) {
            listener.notify(change);
          }
        } catch (error) {
          console.error('Demo: falló un oyente de cambios', error);
        }
      }
    }
  };

  const begin = (state: DemoState, userId: string | null = DEMO_USER_ID): Transaction => ({
    state,
    now: options.now(),
    changes: [],
    userId,
    rsvpSource: 'team',
  });

  // Lee, aplica y guarda sin ningún await en medio: así dos pestañas no se pisan.
  const transact = (work: (tx: Transaction) => Response, userId?: string | null): Response => {
    const copy = store.read();
    const tx = begin(copy.state, userId);
    const response = work(tx);
    store.write(copy);
    announce(tx.changes);
    return response;
  };

  const route = (request: DemoRequest): Response | Promise<Response> => {
    const { method, path, query } = request;
    if (!request.sameOrigin) {
      throw new UnexpectedRequest();
    }
    if (path.startsWith(AUTH_PATH)) {
      return handleAuth(request, path.slice(AUTH_PATH.length));
    }
    if (path.startsWith(RPC_PATH)) {
      const { readOnly, run, userId } = parseRpcCall(request, path.slice(RPC_PATH.length));
      return readOnly ? run(begin(store.read().state, userId)) : transact(run, userId);
    }
    if (path.startsWith(REST_PATH)) {
      const call = parseRestCall(request, path.slice(REST_PATH.length));
      return call.operation.method === 'GET'
        ? runRestCall(begin(store.read().state), call)
        : transact((tx) => runRestCall(tx, call));
    }
    const name = path.startsWith(`${BUCKET_PATH}/`) ? path.slice(BUCKET_PATH.length + 1) : '';
    if (method === 'GET' && name !== '' && query === '') {
      return downloadPhoto(store.read().state, name, options.loadAsset);
    }
    if (method === 'DELETE' && path === BUCKET_PATH && query === '') {
      const names = parsePhotoNames(request);
      return transact((tx) => removePhotos(tx.state, names));
    }
    throw new UnexpectedRequest();
  };

  const respond = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const request = parseRequest(input, init);
    try {
      return await route(request);
    } catch (error) {
      if (error instanceof DbError) {
        const { status, code, details, message } = error;
        return jsonResponse(status, { code, details, hint: null, message });
      }
      if (error instanceof UnexpectedRequest) {
        const { method, path } = request;
        console.error('Demo: llamada no prevista', method, path);
        options.onUnhandled({ method, path });
        return jsonResponse(501, {
          code: 'DEMO_NO_PREVISTO',
          details: null,
          hint: null,
          message: 'La demo no atiende esta llamada.',
        });
      }
      throw error;
    }
  };

  return {
    fetch: respond,
    onChange: (listener) => {
      const entry = { notify: listener };
      listeners.add(entry);
      return () => {
        listeners.delete(entry);
      };
    },
    reset: store.reset,
  };
}
