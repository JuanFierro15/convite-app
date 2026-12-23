import { UnexpectedRequest } from './errors';
import { DEMO_ORIGIN } from './identity';

export interface DemoRequest {
  method: string;
  /** Tal como llegó, sin que URL resuelva los `..`. */
  path: string;
  query: string;
  sameOrigin: boolean;
  headers: Headers;
  body: unknown;
}

export function parseRequest(input: RequestInfo | URL, init: RequestInit | undefined): DemoRequest {
  // supabase-js manda la dirección como texto. Un Request trae el método y el cuerpo aparte.
  const isRequest = typeof input === 'object' && 'url' in input;
  const url = isRequest ? input.url : String(input);
  const [address] = url.split('#', 1);
  const queryStart = address.indexOf('?');
  const target = queryStart === -1 ? address : address.slice(0, queryStart);
  return {
    method: isRequest ? input.method : (init?.method ?? 'GET').toUpperCase(),
    path: target.replace(/^[a-z]+:\/\/[^/]*/i, ''),
    query: queryStart === -1 ? '' : address.slice(queryStart + 1),
    sameOrigin: !isRequest && address === url && url.startsWith(`${DEMO_ORIGIN}/`),
    headers: new Headers(init?.headers),
    body: init?.body,
  };
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function readJson(request: DemoRequest): unknown {
  try {
    return JSON.parse(String(request.body));
  } catch {
    throw new UnexpectedRequest();
  }
}

export function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

export function emptyResponse(status: number): Response {
  return new Response(null, { status });
}
