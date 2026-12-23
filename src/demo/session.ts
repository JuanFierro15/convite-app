import { UnexpectedRequest } from './errors';
import { DEMO_CREDENTIALS, DEMO_USER_ID, DEMO_USER_NAME } from './identity';
import { DemoRequest, emptyResponse, isRecord, jsonResponse, readJson } from './request';

const SESSION_SECONDS = 3600;
const USER_CREATED_AT = '2026-01-01T00:00:00Z';
const REFRESH_TOKEN = 'renovacion-demo';

function encodePart(value: object): string {
  return btoa(JSON.stringify(value)).replace(/=+$/, '');
}

/** Tiene la forma de un token, pero no lo firma nadie: ningún servidor lo aceptaría. */
const ACCESS_TOKEN = [
  encodePart({ alg: 'none', typ: 'JWT' }),
  encodePart({
    sub: DEMO_USER_ID,
    role: 'authenticated',
    email: DEMO_CREDENTIALS.email,
    exp: Date.UTC(2100, 0, 1) / 1000,
  }),
  'sin-firma',
].join('.');

const DEMO_USER = {
  id: DEMO_USER_ID,
  aud: 'authenticated',
  role: 'authenticated',
  email: DEMO_CREDENTIALS.email,
  email_confirmed_at: USER_CREATED_AT,
  created_at: USER_CREATED_AT,
  updated_at: USER_CREATED_AT,
  app_metadata: { provider: 'email' },
  user_metadata: { display_name: DEMO_USER_NAME },
};

function authError(status: number, code: string, message: string): Response {
  return jsonResponse(status, { error_code: code, msg: message });
}

function readFields(request: DemoRequest): Record<string, unknown> {
  const body = readJson(request);
  if (!isRecord(body)) {
    throw new UnexpectedRequest();
  }
  return body;
}

// Sin expires_at: supabase-js lo calcula con su propio reloj, que puede no ser el del servidor.
function newSession(): Response {
  return jsonResponse(200, {
    access_token: ACCESS_TOKEN,
    token_type: 'bearer',
    expires_in: SESSION_SECONDS,
    refresh_token: REFRESH_TOKEN,
    user: DEMO_USER,
  });
}

function signIn(request: DemoRequest): Response {
  const { email, password } = readFields(request);
  // Supabase guarda los correos en minúsculas y el teclado del celular pone la primera en mayúscula.
  return String(email).toLowerCase() === DEMO_CREDENTIALS.email &&
    password === DEMO_CREDENTIALS.password
    ? newSession()
    : authError(400, 'invalid_credentials', 'Invalid login credentials');
}

function refresh(request: DemoRequest): Response {
  return readFields(request)['refresh_token'] === REFRESH_TOKEN
    ? newSession()
    : authError(
        400,
        'refresh_token_not_found',
        'Invalid Refresh Token: Refresh Token Not Found',
      );
}

export function hasSession(request: DemoRequest): boolean {
  return request.headers.get('authorization') === `Bearer ${ACCESS_TOKEN}`;
}

function currentUser(request: DemoRequest): Response {
  return hasSession(request)
    ? jsonResponse(200, DEMO_USER)
    : authError(403, 'bad_jwt', 'invalid JWT');
}

export function handleAuth(request: DemoRequest, route: string): Response {
  switch (`${request.method} ${route}?${request.query}`) {
    case 'POST token?grant_type=password':
      return signIn(request);
    case 'POST token?grant_type=refresh_token':
      return refresh(request);
    case 'GET user?':
      return currentUser(request);
    case 'POST logout?scope=global':
      return emptyResponse(204);
    default:
      throw new UnexpectedRequest();
  }
}
