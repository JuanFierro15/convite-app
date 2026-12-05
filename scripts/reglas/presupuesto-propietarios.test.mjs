import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { after, before, test } from 'node:test';
import {
  createAdminClient,
  createAnonClient,
  createAuthenticatedClient,
  createEmptyContext,
  createTestUser,
  getEnvConfig,
  teardownTestContext,
} from './helpers.mjs';

const TEST_TIMEOUT_MS = 30_000;
const DAY_MS = 24 * 60 * 60 * 1000;

const ctx = {
  ...createEmptyContext(),
  run: `${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`,
  ownerUser: null,
  ownerClient: null,
  helperUser: null,
  helperClient: null,
  otherUser: null,
  otherClient: null,
  eventMain: null,
  eventSecond: null,
  eventOther: null,
};

async function createEventRow(suffix, createdBy) {
  const now = Date.now();
  const { data, error } = await ctx.adminClient
    .from('events')
    .insert({
      name: `PRUEBA-${ctx.run}-${suffix}`,
      starts_at: new Date(now + 30 * DAY_MS).toISOString(),
      rsvp_deadline: new Date(now + 20 * DAY_MS).toISOString(),
      created_by: createdBy,
    })
    .select()
    .single();

  if (error || !data) {
    throw new Error(
      `No se pudo crear el evento de prueba ${suffix}: ${error?.message ?? 'sin datos'}`
    );
  }
  ctx.createdEventIds.push(data.id);
  return data;
}

async function seedBudget(eventId, budget) {
  const { error } = await ctx.adminClient
    .from('event_budgets')
    .upsert({ event_id: eventId, budget_cop: budget }, { onConflict: 'event_id' });
  assert.equal(error, null, `No se pudo preparar el presupuesto: ${error?.message}`);
}

async function clearBudget(eventId) {
  const { error } = await ctx.adminClient.from('event_budgets').delete().eq('event_id', eventId);
  assert.equal(error, null, `No se pudo limpiar el presupuesto: ${error?.message}`);
}

async function storedBudget(eventId) {
  const { data, error } = await ctx.adminClient
    .from('event_budgets')
    .select('budget_cop')
    .eq('event_id', eventId)
    .maybeSingle();
  assert.equal(error, null, `El admin debe leer el presupuesto: ${error?.message}`);
  return data?.budget_cop ?? null;
}

function upsertBudget(client, eventId, budget) {
  return client
    .from('event_budgets')
    .upsert({ event_id: eventId, budget_cop: budget }, { onConflict: 'event_id' });
}

async function assertCannotTouch(client, who) {
  const eventId = ctx.eventMain.id;
  await clearBudget(eventId);

  const inserted = await client
    .from('event_budgets')
    .insert({ event_id: eventId, budget_cop: 1 });
  assert.equal(inserted.error?.code, '42501', `${who} no debe poder insertar`);
  assert.equal(await storedBudget(eventId), null);

  await seedBudget(eventId, 800000);

  const read = await client.from('event_budgets').select('*').eq('event_id', eventId);
  assert.equal(read.error, null, `La lectura no debe fallar: ${read.error?.message}`);
  assert.deepEqual(read.data, [], `${who} debe leer 0 filas`);

  const upserted = await upsertBudget(client, eventId, 2);
  assert.equal(upserted.error?.code, '42501', `${who} no debe poder hacer upsert`);
  assert.equal(await storedBudget(eventId), 800000);

  await client.from('event_budgets').update({ budget_cop: 3 }).eq('event_id', eventId);
  assert.equal(await storedBudget(eventId), 800000, `${who} no debe poder cambiar`);

  await client.from('event_budgets').delete().eq('event_id', eventId);
  assert.equal(await storedBudget(eventId), 800000, `${who} no debe poder borrar`);
}

before(
  async () => {
    const { url, publishableKey, secretKey } = getEnvConfig();
    ctx.adminClient = createAdminClient(url, secretKey);
    ctx.anonClient = createAnonClient(url, publishableKey);

    ctx.ownerUser = await createTestUser(ctx.adminClient, ctx, 'prop-pre');
    ctx.helperUser = await createTestUser(ctx.adminClient, ctx, 'ayud-pre');
    ctx.otherUser = await createTestUser(ctx.adminClient, ctx, 'otro-pre');

    ctx.ownerClient = await createAuthenticatedClient(
      url,
      publishableKey,
      ctx.ownerUser.email,
      ctx.ownerUser.password
    );
    ctx.helperClient = await createAuthenticatedClient(
      url,
      publishableKey,
      ctx.helperUser.email,
      ctx.helperUser.password
    );
    ctx.otherClient = await createAuthenticatedClient(
      url,
      publishableKey,
      ctx.otherUser.email,
      ctx.otherUser.password
    );

    ctx.eventMain = await createEventRow('PRE-MAIN', ctx.ownerUser.id);
    ctx.eventSecond = await createEventRow('PRE-SEGUNDO', ctx.ownerUser.id);
    ctx.eventOther = await createEventRow('PRE-OTRO', ctx.otherUser.id);

    const { error } = await ctx.adminClient.from('event_members').insert({
      event_id: ctx.eventMain.id,
      user_id: ctx.helperUser.id,
      role: 'helper',
    });
    if (error) {
      throw new Error(`No se pudo asociar el ayudante: ${error.message}`);
    }
  },
  { timeout: TEST_TIMEOUT_MS }
);

after(
  async () => {
    await teardownTestContext(ctx);
  },
  { timeout: TEST_TIMEOUT_MS }
);

test(
  '1. El propietario crea, lee, cambia y borra el presupuesto de su evento',
  { timeout: TEST_TIMEOUT_MS },
  async () => {
    const eventId = ctx.eventMain.id;
    await clearBudget(eventId);

    const created = await upsertBudget(ctx.ownerClient, eventId, 1000000);
    assert.equal(created.error, null, `Debe poder crear: ${created.error?.message}`);

    const read = await ctx.ownerClient
      .from('event_budgets')
      .select('budget_cop')
      .eq('event_id', eventId)
      .maybeSingle();
    assert.equal(read.error, null, `Debe poder leer: ${read.error?.message}`);
    assert.deepEqual(read.data, { budget_cop: 1000000 });

    const changed = await upsertBudget(ctx.ownerClient, eventId, 2500000);
    assert.equal(changed.error, null, `Debe poder cambiar: ${changed.error?.message}`);
    assert.equal(await storedBudget(eventId), 2500000);

    const removed = await ctx.ownerClient.from('event_budgets').delete().eq('event_id', eventId);
    assert.equal(removed.error, null, `Debe poder borrar: ${removed.error?.message}`);
    assert.equal(await storedBudget(eventId), null);
  }
);

test('2. El presupuesto 0 se acepta y -1 se rechaza', { timeout: TEST_TIMEOUT_MS }, async () => {
  const eventId = ctx.eventMain.id;
  await clearBudget(eventId);

  const inserted = await ctx.ownerClient
    .from('event_budgets')
    .insert({ event_id: eventId, budget_cop: -1 });
  assert.equal(inserted.error?.code, '23514');
  assert.equal(await storedBudget(eventId), null);

  const zero = await upsertBudget(ctx.ownerClient, eventId, 0);
  assert.equal(zero.error, null, `0 es válido: ${zero.error?.message}`);
  assert.equal(await storedBudget(eventId), 0);

  const negative = await upsertBudget(ctx.ownerClient, eventId, -1);
  assert.equal(negative.error?.code, '23514');
  assert.equal(await storedBudget(eventId), 0);
});

test(
  '3. El ayudante del evento no lee, inserta, cambia ni borra el presupuesto',
  { timeout: TEST_TIMEOUT_MS },
  async () => {
    await assertCannotTouch(ctx.helperClient, 'El ayudante');
  }
);

test(
  '4. El propietario de otro evento no lee, inserta, cambia ni borra el presupuesto',
  { timeout: TEST_TIMEOUT_MS },
  async () => {
    await assertCannotTouch(ctx.otherClient, 'El propietario de otro evento');
  }
);

test('5. El cliente anónimo no puede leer', { timeout: TEST_TIMEOUT_MS }, async () => {
  await seedBudget(ctx.eventMain.id, 800000);

  const { data, error } = await ctx.anonClient.from('event_budgets').select('*');

  assert.equal(error?.code, '42501');
  assert.equal(data, null);
});

test(
  '6. La fila de events que lee el ayudante no trae budget_cop',
  { timeout: TEST_TIMEOUT_MS },
  async () => {
    const { data, error } = await ctx.helperClient
      .from('events')
      .select('*')
      .eq('id', ctx.eventMain.id)
      .single();

    assert.equal(error, null, `El ayudante debe leer el evento: ${error?.message}`);
    assert.equal(data.id, ctx.eventMain.id);
    assert.equal(Object.hasOwn(data, 'budget_cop'), false);
  }
);

test(
  '7. No se puede mover un presupuesto a otro evento del mismo propietario',
  { timeout: TEST_TIMEOUT_MS },
  async () => {
    await seedBudget(ctx.eventMain.id, 800000);
    await clearBudget(ctx.eventSecond.id);

    const { error } = await ctx.ownerClient
      .from('event_budgets')
      .update({ event_id: ctx.eventSecond.id })
      .eq('event_id', ctx.eventMain.id);

    assert.match(error?.message ?? '', /event_id_immutable/);
    assert.equal(await storedBudget(ctx.eventMain.id), 800000);
    assert.equal(await storedBudget(ctx.eventSecond.id), null);
  }
);

test('8. Borrar el evento borra su presupuesto', { timeout: TEST_TIMEOUT_MS }, async () => {
  const event = await createEventRow('PRE-BORRAR', ctx.ownerUser.id);
  await seedBudget(event.id, 500000);

  const { error } = await ctx.adminClient.from('events').delete().eq('id', event.id);
  assert.equal(error, null, `No se pudo borrar el evento: ${error?.message}`);

  assert.equal(await storedBudget(event.id), null);
});
