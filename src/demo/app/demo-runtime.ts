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

/** Único servidor simulado de la página. */
export const DEMO_SERVER = new InjectionToken<DemoServer>('DEMO_SERVER', {
  providedIn: 'root',
  factory: () =>
    createDemoServer({
      seed: createDemoSeed,
      storage: browserStorage,
      now: () => new Date(),
      loadAsset,
      // El servidor ya deja la llamada en la consola.
      onUnhandled: () => undefined,
    }),
});
