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
  eventOther: null,
};

function isoOffset(baseMs, offsetMs) {
  return new Date(baseMs + offsetMs).toISOString();
}

async function createEventRow(adminClient, { name, startsAt, rsvpDeadline, createdBy }) {
  const { data, error } = await adminClient
    .from('events')
    .insert({
      name,
      starts_at: startsAt,
      rsvp_deadline: rsvpDeadline,
      created_by: createdBy,
    })
    .select()
    .single();

  if (error || !data) {
    throw new Error(
      `No se pudo crear el evento de prueba ${name}: ${error?.message ?? 'sin datos'}`
    );
  }
  ctx.createdEventIds.push(data.id);
  return data;
}

async function createInvitationRow(eventId, groupName) {
  const { data, error } = await ctx.adminClient
    .from('invitations')
    .insert({
      event_id: eventId,
      group_name: groupName,
      phone: '+573000000001',
    })
    .select()
    .single();

  if (error || !data) {
    throw new Error(
      `No se pudo crear la invitación de prueba ${groupName}: ${error?.message ?? 'sin datos'}`
    );
  }
  return data;
}

before(
  async () => {
    const { url, publishableKey, secretKey } = getEnvConfig();
    ctx.adminClient = createAdminClient(url, secretKey);
    ctx.anonClient = createAnonClient(url, publishableKey);

    ctx.ownerUser = await createTestUser(ctx.adminClient, ctx, 'prop-rec');
    ctx.helperUser = await createTestUser(ctx.adminClient, ctx, 'ayud-rec');
    ctx.otherUser = await createTestUser(ctx.adminClient, ctx, 'otro-rec');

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

    const now = Date.now();
    const in1Day = isoOffset(now, DAY_MS);
    const yesterday = isoOffset(now, -DAY_MS);

    ctx.eventMain = await createEventRow(ctx.adminClient, {
      name: `PRUEBA-${ctx.run}-REC-MAIN`,
      startsAt: in1Day,
      rsvpDeadline: yesterday,
      createdBy: ctx.ownerUser.id,
    });

    const { error: helperErr } = await ctx.adminClient.from('event_members').insert({
      event_id: ctx.eventMain.id,
      user_id: ctx.helperUser.id,
      role: 'helper',
    });
    if (helperErr) {
      throw new Error(`No se pudo asociar el ayudante: ${helperErr.message}`);
    }

    ctx.eventOther = await createEventRow(ctx.adminClient, {
      name: `PRUEBA-${ctx.run}-REC-OTRO`,
      startsAt: in1Day,
      rsvpDeadline: yesterday,
      createdBy: ctx.otherUser.id,
    });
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
  '1. Propietario pone reminder_sent_at en una invitación de su evento y admin lee el valor guardado',
  { timeout: TEST_TIMEOUT_MS },
  async () => {
    const invitation = await createInvitationRow(ctx.eventMain.id, 'Familia Ejemplo 1');
    const sentAt = new Date().toISOString();

    try {
      const { error } = await ctx.ownerClient
        .from('invitations')
        .update({ reminder_sent_at: sentAt })
        .eq('id', invitation.id)
        .is('reminder_sent_at', null);

      assert.equal(error, null, `El propietario debe poder marcar reminder_sent_at: ${error?.message}`);

      const { data: stored, error: readErr } = await ctx.adminClient
        .from('invitations')
        .select('reminder_sent_at')
        .eq('id', invitation.id)
        .single();

      assert.equal(readErr, null);
      assert.ok(stored?.reminder_sent_at, 'reminder_sent_at debe quedar guardado');
      assert.equal(new Date(stored.reminder_sent_at).getTime(), new Date(sentAt).getTime());
    } finally {
      await ctx.adminClient.from('invitations').delete().eq('id', invitation.id);
    }
  }
);

test(
  '2. Ayudante del evento quita reminder_sent_at (null) y admin confirma null',
  { timeout: TEST_TIMEOUT_MS },
  async () => {
    const invitation = await createInvitationRow(ctx.eventMain.id, 'Familia Ejemplo 2');
    const sentAt = new Date().toISOString();

    try {
      const { error: seedErr } = await ctx.adminClient
        .from('invitations')
        .update({ reminder_sent_at: sentAt })
        .eq('id', invitation.id);
      assert.equal(seedErr, null);

      const { error } = await ctx.helperClient
        .from('invitations')
        .update({ reminder_sent_at: null })
        .eq('id', invitation.id);

      assert.equal(error, null, `El ayudante debe poder limpiar reminder_sent_at: ${error?.message}`);

      const { data: stored, error: readErr } = await ctx.adminClient
        .from('invitations')
        .select('reminder_sent_at')
        .eq('id', invitation.id)
        .single();

      assert.equal(readErr, null);
      assert.equal(stored?.reminder_sent_at, null, 'reminder_sent_at debe quedar en null');
    } finally {
      await ctx.adminClient.from('invitations').delete().eq('id', invitation.id);
    }
  }
);

test(
  '3. Miembro de otro evento intenta poner reminder_sent_at: afecta 0 filas y no cambia el registro',
  { timeout: TEST_TIMEOUT_MS },
  async () => {
    const invitation = await createInvitationRow(ctx.eventMain.id, 'Familia Ejemplo 3');

    try {
      const { data: updatedRows, error } = await ctx.otherClient
        .from('invitations')
        .update({ reminder_sent_at: new Date().toISOString() })
        .eq('id', invitation.id)
        .select();

      assert.equal(error, null);
      assert.equal(updatedRows?.length ?? 0, 0, 'Un miembro de otro evento no debe actualizar filas');

      const { data: stored, error: readErr } = await ctx.adminClient
        .from('invitations')
        .select('reminder_sent_at')
        .eq('id', invitation.id)
        .single();

      assert.equal(readErr, null);
      assert.equal(stored?.reminder_sent_at, null, 'reminder_sent_at debe seguir en null');
    } finally {
      await ctx.adminClient.from('invitations').delete().eq('id', invitation.id);
    }
  }
);

test(
  '4. Cliente anónimo intenta poner reminder_sent_at: 0 filas o error de permisos y no cambia el registro',
  { timeout: TEST_TIMEOUT_MS },
  async () => {
    const invitation = await createInvitationRow(ctx.eventMain.id, 'Familia Ejemplo 4');

    try {
      const { data: updatedRows, error } = await ctx.anonClient
        .from('invitations')
        .update({ reminder_sent_at: new Date().toISOString() })
        .eq('id', invitation.id)
        .select();

      if (error) {
        assert.equal(
          error.code,
          '42501',
          `Se esperaba código 42501 para anon, se recibió: ${error.code}`
        );
      } else {
        assert.equal(updatedRows?.length ?? 0, 0, 'anon no debe actualizar filas');
      }

      const { data: stored, error: readErr } = await ctx.adminClient
        .from('invitations')
        .select('reminder_sent_at')
        .eq('id', invitation.id)
        .single();

      assert.equal(readErr, null);
      assert.equal(stored?.reminder_sent_at, null, 'reminder_sent_at debe seguir en null');
    } finally {
      await ctx.adminClient.from('invitations').delete().eq('id', invitation.id);
    }
  }
);
