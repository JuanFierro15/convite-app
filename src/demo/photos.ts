import { UnexpectedRequest } from './errors';
import { DemoRequest, isRecord, jsonResponse, readJson } from './request';
import type { DemoState } from './state';

const PHOTO_FILES = [
  'countdown.webp',
  'empty-state.webp',
  'gift-reserved.webp',
  'hero-cover.webp',
  'rsvp-sent.webp',
];

/** Únicos recursos que la demo puede mostrar como foto. */
export const PHOTO_ASSETS: ReadonlySet<string> = new Set(
  ['baby-shower', 'honey-bee'].flatMap((theme) =>
    PHOTO_FILES.map((file) => `/assets/themes/${theme}/${file}`),
  ),
);

function storageError(status: number, statusCode: string, error: string, message: string): Response {
  return jsonResponse(status, { statusCode, error, message });
}

export async function downloadPhoto(
  state: DemoState,
  name: string,
  loadAsset: (path: string) => Promise<Blob>,
): Promise<Response> {
  // El recurso sale de la copia guardada, que cualquiera puede editar en su navegador.
  const asset = state.photoAssets[name];
  if (!PHOTO_ASSETS.has(asset)) {
    return storageError(400, '404', 'not_found', 'Object not found');
  }
  try {
    const file = await loadAsset(asset);
    return new Response(await file.arrayBuffer(), { headers: { 'Content-Type': file.type } });
  } catch {
    return storageError(500, '500', 'internal', 'asset_unavailable');
  }
}

export function parsePhotoNames(request: DemoRequest): string[] {
  const body = readJson(request);
  const names = isRecord(body) && Object.keys(body).length === 1 ? body['prefixes'] : null;
  if (!Array.isArray(names) || !names.every((name) => typeof name === 'string')) {
    throw new UnexpectedRequest();
  }
  return names;
}

export function removePhotos(state: DemoState, names: readonly string[]): Response {
  const removed = names.filter((name) => Object.hasOwn(state.photoAssets, name));
  for (const name of removed) {
    delete state.photoAssets[name];
  }
  return jsonResponse(
    200,
    removed.map((name) => ({ name, bucket_id: 'event-photos' })),
  );
}
