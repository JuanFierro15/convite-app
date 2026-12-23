import { TestBed } from '@angular/core/testing';
import { SupabasePhotoStorageTransport } from '../app/core/photos/photo-storage.transport';
import { DemoServerOptions, PHOTO_ASSETS, createMinimalSeed } from './index';
import { MINIMAL_IDS as IDS } from './minimal-seed';
import { DemoSetup, NOW, provideDemo, setUpDemo } from './testing/demo-client';

const PHOTO = `${IDS.event}/${IDS.photo.newer}.jpg`;

describe('Fotos de la demo', () => {
  let setup: DemoSetup;

  function start(options: Partial<DemoServerOptions> = {}): SupabasePhotoStorageTransport {
    setup = setUpDemo(options as Parameters<typeof setUpDemo>[0]);
    provideDemo(setup);
    return TestBed.inject(SupabasePhotoStorageTransport);
  }

  it('pide solo el recurso de la foto', async () => {
    await start().download(PHOTO);
    expect(setup.requestedAssets).toEqual(['/assets/themes/baby-shower/hero-cover.webp']);
  });

  const tampered = [
    'https://otro.test/assets/themes/honey-bee/hero-cover.webp',
    '//otro.test/x',
    '/assets/themes/../../x',
    '/assets/themes/honey-bee/../honey-bee/hero-cover.webp',
    '/assets/themes/honey-bee/otra.webp',
    '/assets/themes/honey-bee/hero-cover.webp?x=1',
    '',
  ];
  for (const asset of tampered) {
    it(`no pide el recurso cambiado a "${asset}"`, async () => {
      const transport = start();
      setup.storage.editState((state) => {
        state.photoAssets[PHOTO] = asset;
      });
      await expect(transport.download(PHOTO)).rejects.toThrow('No pudimos descargar la foto.');
      expect(setup.requestedAssets).toEqual([]);
      expect(setup.unhandled).toEqual([]);
    });
  }

  for (const name of ['no-existe.jpg', 'constructor', '__proto__']) {
    it(`no encuentra "${name}"`, async () => {
      const { data, error } = await (start(), setup.client.storage.from('event-photos').download(name));
      expect(data).toBeNull();
      expect(error).toMatchObject({ statusCode: '404', message: 'Object not found' });
      expect(setup.requestedAssets).toEqual([]);
    });
  }

  it('si el recurso no carga, la descarga falla con un error', async () => {
    const transport = start({ loadAsset: () => Promise.reject(new TypeError('sin red')) });
    await expect(transport.download(PHOTO)).rejects.toThrow('No pudimos descargar la foto.');
    const { data, error } = await setup.client.storage.from('event-photos').download(PHOTO);
    expect(data).toBeNull();
    expect(error).toMatchObject({ status: 500, statusCode: '500', message: 'asset_unavailable' });
  });

  it('borrar responde solo los archivos que existían', async () => {
    start();
    const { data, error } = await setup.client.storage
      .from('event-photos')
      .remove([PHOTO, 'no-existe.jpg']);
    expect(error).toBeNull();
    expect(data?.map((file) => file.name)).toEqual([PHOTO]);
  });

  it('las fotos de los datos de prueba usan recursos permitidos', () => {
    const { photoAssets, event_photos } = createMinimalSeed(NOW);
    expect(Object.values(photoAssets).every((asset) => PHOTO_ASSETS.has(asset))).toBe(true);
    expect(Object.keys(photoAssets).sort()).toEqual(
      event_photos.flatMap((photo) => [photo.photo_path, photo.thumb_path]).sort(),
    );
  });

  it('todos los recursos permitidos existen', () => {
    const { process } = globalThis as unknown as {
      process: { getBuiltinModule(name: 'node:fs'): { existsSync(path: string): boolean } };
    };
    const { existsSync } = process.getBuiltinModule('node:fs');
    expect(PHOTO_ASSETS.size).toBe(10);
    expect([...PHOTO_ASSETS].filter((asset) => !existsSync(`src${asset}`))).toEqual([]);
  });
});
