import { InjectionToken } from '@angular/core';
import { DemoServer, createDemoSeed, createDemoServer } from '../index';
import type { DemoStorage } from '../store';

// `localStorage` se lee en cada llamada: con el almacenamiento bloqueado, solo nombrarlo lanza un
// error. Aquí adentro lo recibe el servidor, que sigue en memoria.
const browserStorage: DemoStorage = {
  getItem: (key) => localStorage.getItem(key),
  setItem: (key, value) => localStorage.setItem(key, value),
};

async function loadAsset(path: string): Promise<Blob> {
  const response = await fetch(path);
  const file = await response.blob();
  // Pages responde el index.html con 200 cuando el archivo no existe.
  if (!response.ok || !file.type.startsWith('image/')) {
    throw new Error('demo_asset_unavailable');
  }
  return file;
}

/** Donde `ArrivalStoreService` guarda las listas de llegadas, con el prefijo que agrega Preferences. */
const ARRIVALS_PREFIX = 'CapacitorStorage.convite.arrivals.';

/** Sin esperas, a diferencia de `ArrivalStoreService.clearAll`: ninguna pantalla alcanza a leerlas. */
function forgetArrivalLists(): void {
  try {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith(ARRIVALS_PREFIX)) {
        localStorage.removeItem(key);
      }
    }
  } catch {
    // Con el almacenamiento bloqueado tampoco hay listas guardadas.
  }
}

function openServer(): DemoServer {
  let planted = false;
  const server = createDemoServer({
    seed: (now) => {
      planted = true;
      return createDemoSeed(now);
    },
    storage: browserStorage,
    now: () => new Date(),
    loadAsset,
    // El servidor ya deja la llamada en la consola.
    onUnhandled: () => undefined,
  });
  // Si sembró al abrir, los datos son nuevos y las listas guardadas ya no les corresponden.
  if (planted) {
    forgetArrivalLists();
  }
  return server;
}

/** Único servidor simulado de la página. */
export const DEMO_SERVER = new InjectionToken<DemoServer>('DEMO_SERVER', {
  providedIn: 'root',
  factory: openServer,
});
