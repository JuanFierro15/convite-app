import { TestBed } from '@angular/core/testing';
import { AuthService } from '../app/core/auth/auth.service';
import { DEMO_CREDENTIALS, DEMO_USER_ID } from './index';
import { DemoSetup, NOW, provideDemo, setUpDemo, signInDemo } from './testing/demo-client';

describe('Sesión simulada', () => {
  let setup: DemoSetup;

  beforeEach(() => {
    localStorage.clear();
    setup = setUpDemo();
    provideDemo(setup);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const wrong: Record<string, [email: string, password: string]> = {
    'otra clave': [DEMO_CREDENTIALS.email, 'otra'],
    'la clave con un espacio': [DEMO_CREDENTIALS.email, `${DEMO_CREDENTIALS.password} `],
    'otro correo': ['ayudante@convite.test', DEMO_CREDENTIALS.password],
    'clave vacía': [DEMO_CREDENTIALS.email, ''],
  };
  for (const [name, [email, password]] of Object.entries(wrong)) {
    it(`no entra con ${name}`, async () => {
      const auth = TestBed.inject(AuthService);
      await expect(auth.signIn(email, password)).rejects.toThrow(
        'Correo o contraseña incorrectos.',
      );
      expect(auth.session()).toBeNull();
      expect((await setup.client.auth.getSession()).data.session).toBeNull();
      expect(setup.unhandled).toEqual([]);
    });
  }

  it('entra aunque el teclado ponga la primera letra en mayúscula', async () => {
    const auth = TestBed.inject(AuthService);
    await auth.signIn('Organizador@convite.test', DEMO_CREDENTIALS.password);
    expect(auth.user()?.id).toBe(DEMO_USER_ID);
  });

  it('sale y vuelve a entrar', async () => {
    const auth = TestBed.inject(AuthService);
    for (let round = 0; round < 2; round++) {
      await auth.signIn(DEMO_CREDENTIALS.email, DEMO_CREDENTIALS.password);
      expect(auth.session()).not.toBeNull();
      const { error } = await setup.client.auth.signOut();
      expect(error).toBeNull();
      expect((await setup.client.auth.getSession()).data.session).toBeNull();
    }
    expect(setup.unhandled).toEqual([]);
  });

  it('la sesión dura una hora según el reloj del cliente', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: NOW });
    await signInDemo(setup.client);
    const { session } = (await setup.client.auth.getSession()).data;
    expect(session?.expires_at).toBe(NOW.getTime() / 1000 + 3600);
  });

  it('renueva la sesión con su token y no con otro', async () => {
    await signInDemo(setup.client);
    const renewed = await setup.client.auth.refreshSession();
    expect(renewed.error).toBeNull();
    expect(renewed.data.session?.token_type).toBe('bearer');
    expect(renewed.data.user).toEqual({
      id: DEMO_USER_ID,
      aud: 'authenticated',
      role: 'authenticated',
      email: DEMO_CREDENTIALS.email,
      email_confirmed_at: '2026-01-01T00:00:00Z',
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
      app_metadata: { provider: 'email' },
      user_metadata: { display_name: 'Organizador Ejemplo' },
    });

    const other = await setup.client.auth.refreshSession({ refresh_token: 'otro' });
    expect(other.error).toMatchObject({
      code: 'refresh_token_not_found',
      message: 'Invalid Refresh Token: Refresh Token Not Found',
    });
    expect(other.data.session).toBeNull();
  });

  it('getUser responde al token de la sesión y no a otro', async () => {
    await signInDemo(setup.client);
    const { data, error } = await setup.client.auth.getUser();
    expect(error).toBeNull();
    expect(data.user?.id).toBe(DEMO_USER_ID);

    const other = await setup.client.auth.getUser('a.b.c');
    expect(other.error?.code).toBe('bad_jwt');
    expect(other.data.user).toBeNull();
  });

  it('el token tiene la forma de uno real, sin firma válida', async () => {
    await signInDemo(setup.client);
    const token = (await setup.client.auth.getSession()).data.session?.access_token ?? '';
    const parts = token.split('.');
    expect(parts).toHaveLength(3);
    expect(token).toMatch(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
    expect(JSON.parse(atob(parts[0]))).toEqual({ alg: 'none', typ: 'JWT' });
    expect(JSON.parse(atob(parts[1]))).toEqual({
      sub: DEMO_USER_ID,
      role: 'authenticated',
      email: DEMO_CREDENTIALS.email,
      exp: 4_102_444_800,
    });
  });
});
