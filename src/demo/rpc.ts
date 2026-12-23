import type { Database } from '../app/core/supabase/database.types';
import { DbError, UnexpectedRequest } from './errors';
import { DEMO_USER_ID } from './identity';
import { DemoRequest, jsonResponse, readJson } from './request';
import { usesPublicSchema } from './rest';
import { GUEST_RPCS } from './rpc-guest';
import { Rpc, readObject } from './rpc-params';
import { TEAM_RPCS } from './rpc-team';
import { hasSession } from './session';
import type { Transaction } from './transaction';

type RpcName = keyof Database['public']['Functions'];

const RPCS: Record<RpcName, Rpc> = { ...GUEST_RPCS, ...TEAM_RPCS };

export interface RpcCall {
  readOnly: boolean;
  /** Quien llama, como `auth.uid()`: nulo sin sesión. */
  userId: string | null;
  run(tx: Transaction): Response;
}

/** Reconoce la llamada completa o la rechaza, igual que las de las tablas. */
export function parseRpcCall(request: DemoRequest, name: string): RpcCall {
  if (
    !Object.hasOwn(RPCS, name) ||
    request.method !== 'POST' ||
    request.query !== '' ||
    request.headers.get('prefer') !== null ||
    request.headers.get('accept') !== null ||
    !usesPublicSchema(request)
  ) {
    throw new UnexpectedRequest();
  }
  const { params, forTeam, readOnly, run } = RPCS[name as RpcName];
  const args = readObject(readJson(request), params);
  const userId = hasSession(request) ? DEMO_USER_ID : null;
  if (forTeam && userId === null) {
    throw new DbError(401, '42501', `permission denied for function ${name}`);
  }
  return { readOnly, userId, run: (tx) => jsonResponse(200, run(tx, args)) };
}
