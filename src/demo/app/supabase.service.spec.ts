import { TestBed } from '@angular/core/testing';
import { environment as appEnvironment } from '../../environments/environment';
import { SupabasePhotoStorageTransport } from '../../app/core/photos/photo-storage.transport';
import { PhotosRepository } from '../../app/core/photos/photos.repository';
import { SupabaseService as AppSupabaseService } from '../../app/core/supabase/supabase.service';
import { DEMO_CREDENTIALS, DEMO_ORIGIN } from '../index';
import { DEMO_SERVER } from './demo-runtime';
import { environment } from './environment.demo';
import { SupabaseService } from './supabase.service';

const COPY_KEY = 'convite.demo';

describe('Cliente de la demo en el navegador', () => {
  let requests: string[];
  let sockets: number;
  let answer: () => Response;

  beforeEach(() => {
    localStorage.clear();
    requests = [];
    sockets = 0;
    answer = () => new Response('imagen', { headers: { 'Content-Type': 'image/webp' } });
    vi.stubGlobal('fetch', async (url: string) => {
      requests.push(url);
      return answer();
    });
    vi.stubGlobal(
      'WebSocket',
      class {
        constructor() {
          sockets += 1;
        }
      },
    );
    TestBed.configureTestingModule({
      providers: [{ provide: AppSupabaseService, useExisting: SupabaseService }],
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  const openDemo = () => TestBed.inject(SupabaseService).client;

  async function eventNames(): Promise<string[]> {
    const { data, error } = await openDemo().from('events').select('*').order('starts_at');
    expect(error).toBeNull();
    return (data ?? []).map((event) => event.name);
  }

  async function photoPath(): Promise<string> {
    const [event] = (await openDemo().from('events').select('*').order('starts_at')).data ?? [];
    const [photo] = await TestBed.inject(PhotosRepository).list(event.id);
    return photo.photoPath;
  }

  it('entra, lee los datos ficticios y mira cambios sin salir a la red', async () => {
    const client = openDemo();
    const { error } = await client.auth.signInWithPassword({ ...DEMO_CREDENTIALS });
    expect(error).toBeNull();
    await expect(eventNames()).resolves.toHaveLength(2);
    const filter = { event: 'DELETE', schema: 'public', table: 'gifts' } as const;
    const channel = client.channel('prueba').on('postgres_changes', filter, () => undefined);
    channel.subscribe();
    await expect(client.removeChannel(channel)).resolves.toBe('ok');
    await client.auth.signOut();
    expect(sockets).toBe(0);
    expect(requests).toEqual([]);
  });

  it('usa un solo servidor, con la copia guardada en el navegador', async () => {
    await eventNames();
    expect(TestBed.inject(DEMO_SERVER)).toBe(TestBed.inject(DEMO_SERVER));
    expect(JSON.parse(localStorage.getItem(COPY_KEY) ?? '{}')).toMatchObject({ version: 1 });
    localStorage.removeItem(COPY_KEY);
    await expect(eventNames()).resolves.toHaveLength(2);
    expect(localStorage.getItem(COPY_KEY)).not.toBeNull();
  });

  it('lee los cambios que otra pestaña dejó en la copia', async () => {
    const [, last] = await eventNames();
    const text = localStorage.getItem(COPY_KEY) ?? '';
    expect(text).toContain(last);
    localStorage.setItem(COPY_KEY, text.replaceAll(last, 'Cambiado en otra pestaña'));
    expect((await eventNames())[1]).toBe('Cambiado en otra pestaña');
  });

  it('siembra con el día de hoy', () => {
    openDemo();
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format();
    expect(JSON.parse(localStorage.getItem(COPY_KEY) ?? '{}')).toMatchObject({ day: today });
  });

  it('con el almacenamiento bloqueado abre y guarda los cambios en memoria', async () => {
    vi.spyOn(globalThis, 'localStorage', 'get').mockImplementation(() => {
      throw new DOMException('Acceso denegado', 'SecurityError');
    });
    expect(() => localStorage).toThrow('Acceso denegado');
    const client = openDemo();
    const { error } = await client.auth.signInWithPassword({ ...DEMO_CREDENTIALS });
    expect(error).toBeNull();
    const { data } = await client.from('events').select('*').order('starts_at');
    const [, last] = data ?? [];
    const update = await client
      .from('events')
      .update({ name: 'Nombre cambiado' })
      .eq('id', last.id)
      .select()
      .single();
    expect(update.error).toBeNull();
    expect((await eventNames())[1]).toBe('Nombre cambiado');
  });

  it('una foto se pide al mismo origen', async () => {
    const path = await photoPath();
    const blob = await TestBed.inject(SupabasePhotoStorageTransport).download(path);
    await expect(blob.text()).resolves.toBe('imagen');
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatch(/^\/assets\/themes\/[\w-]+\/[\w-]+\.webp$/);
  });

  const failures: Record<string, () => Response> = {
    'llega index.html con 200': () =>
      new Response('<!DOCTYPE html>', { headers: { 'Content-Type': 'text/html' } }),
    'llega una imagen con 404': () =>
      new Response('imagen', { status: 404, headers: { 'Content-Type': 'image/webp' } }),
    'no hay red': () => {
      throw new TypeError('sin red');
    },
  };
  for (const [name, fail] of Object.entries(failures)) {
    it(`la foto falla con un error si ${name}`, async () => {
      const path = await photoPath();
      answer = fail;
      const transport = TestBed.inject(SupabasePhotoStorageTransport);
      await expect(transport.download(path)).rejects.toThrow('No pudimos descargar la foto.');
      expect(requests).toHaveLength(1);
    });
  }
});

describe('Entorno de la demo', () => {
  it('tiene la forma del entorno de la app y nada de su contenido', () => {
    expect(Object.keys(environment)).toEqual(Object.keys(appEnvironment));
    expect(environment.supabaseUrl).toBe(DEMO_ORIGIN);
    expect(environment.supabasePublishableKey).not.toBe(appEnvironment.supabasePublishableKey);
    expect(environment.production).toBe(true);
  });

  it('los enlaces de invitado abren la propia demo', () => {
    expect(environment.guestBaseUrl).toBe(location.origin);
  });
});
