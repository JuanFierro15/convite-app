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
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_FORMAT = /^[A-HJ-NP-Z2-9]{10}$/;
const FORMAT_CONSTRAINT = 'invitations_code_format';
const IMMUTABLE_MESSAGE = 'invitation_code_immutable';

const ctx = {
  ...createEmptyContext(),
  run: `${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`,
  ownerUser: null,
  ownerClient: null,
  helperUser: null,
  helperClient: null,
  event: null,
};

// El código es único en toda la tabla: se genera al azar, nunca fijo.
function randomValidCode() {
  return Array.from(
    { length: 10 },
    () => CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)]
  ).join('');
}

function replaceAt(code, index, char) {
  return code.slice(0, index) + char + code.slice(index + 1);
}

async function insertAs(client, groupName, extra = {}) {
  return client
    .from('invitations')
    .insert({
      event_id: ctx.event.id,
      group_name: groupName,
      phone: '+573000000001',
      ...extra,
    })
    .select()
    .single();
}

async function createValidInvitation(groupName) {
  const code = randomValidCode();
  const { data, error } = await insertAs(ctx.ownerClient, groupName, { code });
  if (error || !data) {
    throw new Error(
      `No se pudo crear la invitación de prueba ${groupName}: ${error?.message ?? 'sin datos'}`
    );
  }
  return data;
}

async function readInvitation(id) {
  const { data, error } = await ctx.adminClient
    .from('invitations')
    .select('id, code, group_name')
    .eq('id', id)
    .single();
  assert.equal(error, null, 'Error al leer la invitación con el cliente admin');
  return data;
}

async function countByGroupName(groupName) {
  const { count, error } = await ctx.adminClient
    .from('invitations')
    .select('*', { count: 'exact', head: true })
    .eq('event_id', ctx.event.id)
    .eq('group_name', groupName);
  assert.equal(error, null, 'Error al contar invitaciones con el cliente admin');
  return count;
}

before(
  async () => {
    const { url, publishableKey, secretKey } = getEnvConfig();
    ctx.adminClient = createAdminClient(url, secretKey);
    ctx.anonClient = createAnonClient(url, publishableKey);

    ctx.ownerUser = await createTestUser(ctx.adminClient, ctx, 'prop-cod');
    ctx.helperUser = await createTestUser(ctx.adminClient, ctx, 'ayud-cod');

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

    const now = Date.now();
    const { data: event, error: eventError } = await ctx.adminClient
      .from('events')
      .insert({
        name: `PRUEBA-${ctx.run}-CODIGO`,
        starts_at: new Date(now + 30 * DAY_MS).toISOString(),
        rsvp_deadline: new Date(now + 20 * DAY_MS).toISOString(),
        created_by: ctx.ownerUser.id,
      })
      .select()
      .single();
    if (eventError || !event) {
      throw new Error(
        `No se pudo crear el evento de prueba: ${eventError?.message ?? 'sin datos'}`
      );
    }
    ctx.event = event;
    ctx.createdEventIds.push(event.id);

    const { error: helperError } = await ctx.adminClient
      .from('event_members')
      .insert({
        event_id: ctx.event.id,
        user_id: ctx.helperUser.id,
        role: 'helper',
      });
    if (helperError) {
      throw new Error(`No se pudo asociar el ayudante: ${helperError.message}`);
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

const base = randomValidCode();
const invalidCodes = [
  ['en minúsculas', base.toLowerCase()],
  ['de 9 caracteres', base.slice(0, 9)],
  ['de 11 caracteres', `${base}A`],
  ['con un símbolo en medio', replaceAt(base, 4, '-')],
  ['con un símbolo al final', replaceAt(base, 9, '_')],
  ['con un espacio', replaceAt(base, 3, ' ')],
  ['con salto de línea al final', `${base}\n`],
  ['vacío', ''],
  ...['I', 'O', '0', '1'].flatMap((char) => [
    [`con ${char} al inicio`, replaceAt(base, 0, char)],
    [`con ${char} al final`, replaceAt(base, 9, char)],
  ]),
];

for (const [index, [label, code]] of invalidCodes.entries()) {
  test(
    `C1.${index + 1} el propietario no puede crear una invitación con un código ${label}`,
    { timeout: TEST_TIMEOUT_MS },
    async () => {
      const groupName = `Familia Ejemplo C1-${index + 1}`;

      const { data, error } = await insertAs(ctx.ownerClient, groupName, { code });

      assert.equal(data, null);
      assert.equal(error?.code, '23514');
      assert.match(error.message, new RegExp(FORMAT_CONSTRAINT));
      assert.equal(await countByGroupName(groupName), 0, 'La fila no debe quedar creada');
    }
  );
}

test(
  'C1.x el ayudante tampoco puede crear una invitación con un código inválido',
  { timeout: TEST_TIMEOUT_MS },
  async () => {
    const groupName = 'Familia Ejemplo C1-ayudante';

    const { data, error } = await insertAs(ctx.helperClient, groupName, {
      code: base.toLowerCase(),
    });

    assert.equal(data, null);
    assert.equal(error?.code, '23514');
    assert.match(error.message, new RegExp(FORMAT_CONSTRAINT));
    assert.equal(await countByGroupName(groupName), 0);
  }
);

test(
  'C2.1 un código válido explícito se guarda tal cual, también en los extremos del alfabeto',
  { timeout: TEST_TIMEOUT_MS },
  async () => {
    const codes = [
      randomValidCode(),
      `A${randomValidCode().slice(1, 9)}Z`,
      `2${randomValidCode().slice(1, 9)}9`,
    ];

    for (const [index, code] of codes.entries()) {
      const groupName = `Familia Ejemplo C2-${index + 1}`;
      const { data, error } = await insertAs(ctx.ownerClient, groupName, { code });

      assert.equal(error, null, `Código ${code}: ${error?.message}`);
      assert.equal(data.code, code);
      assert.equal((await readInvitation(data.id)).code, code);
    }
  }
);

test(
  'C2.2 sin código la base genera uno con el formato válido y distinto en cada invitación',
  { timeout: TEST_TIMEOUT_MS },
  async () => {
    const generated = [];
    for (let i = 1; i <= 3; i += 1) {
      const { data, error } = await insertAs(ctx.ownerClient, `Familia Ejemplo C2-auto-${i}`);
      assert.equal(error, null, `Error al insertar sin código: ${error?.message}`);
      assert.match(data.code, CODE_FORMAT);
      assert.equal((await readInvitation(data.id)).code, data.code);
      generated.push(data.code);
    }
    assert.equal(new Set(generated).size, generated.length, 'Los códigos generados deben ser distintos');
  }
);

test(
  'C2.3 un código válido repetido en otra invitación sigue rechazándose por único',
  { timeout: TEST_TIMEOUT_MS },
  async () => {
    const original = await createValidInvitation('Familia Ejemplo C2-unico');

    const { data, error } = await insertAs(ctx.ownerClient, 'Familia Ejemplo C2-unico-2', {
      code: original.code,
    });

    assert.equal(data, null);
    assert.equal(error?.code, '23505');
    assert.equal(await countByGroupName('Familia Ejemplo C2-unico-2'), 0);
  }
);

const updaters = [
  ['el propietario', () => ctx.ownerClient],
  ['el ayudante del mismo evento', () => ctx.helperClient],
  ['el cliente admin (clave secreta)', () => ctx.adminClient],
];

for (const [index, [label, getClient]] of updaters.entries()) {
  test(
    `C3.${index + 1} ${label} no puede cambiar el código de una invitación`,
    { timeout: TEST_TIMEOUT_MS },
    async () => {
      const invitation = await createValidInvitation(`Familia Ejemplo C3-${index + 1}`);

      for (const newCode of [randomValidCode(), randomValidCode()]) {
        const { error } = await getClient()
          .from('invitations')
          .update({ code: newCode })
          .eq('id', invitation.id);

        assert.ok(error, 'Se esperaba un error al cambiar el código');
        assert.equal(error.message, IMMUTABLE_MESSAGE);
        assert.deepEqual(await readInvitation(invitation.id), {
          id: invitation.id,
          code: invitation.code,
          group_name: invitation.group_name,
        });
      }
    }
  );
}

test(
  'C3.4 cambiar el código junto con otro campo falla completo y no cambia nada',
  { timeout: TEST_TIMEOUT_MS },
  async () => {
    const invitation = await createValidInvitation('Familia Ejemplo C3-completo');

    const { error } = await ctx.ownerClient
      .from('invitations')
      .update({ code: randomValidCode(), group_name: 'Familia Ejemplo C3-cambiada' })
      .eq('id', invitation.id);

    assert.ok(error, 'Se esperaba un error al cambiar el código');
    assert.equal(error.message, IMMUTABLE_MESSAGE);
    assert.deepEqual(await readInvitation(invitation.id), {
      id: invitation.id,
      code: invitation.code,
      group_name: invitation.group_name,
    });
  }
);

test(
  'C3.5 el código inmutable sigue valiendo después de actualizar otros campos de la fila',
  { timeout: TEST_TIMEOUT_MS },
  async () => {
    const invitation = await createValidInvitation('Familia Ejemplo C3-despues');

    const { error: renameError } = await ctx.ownerClient
      .from('invitations')
      .update({ group_name: 'Familia Ejemplo C3-despues-2' })
      .eq('id', invitation.id);
    assert.equal(renameError, null);

    const { error } = await ctx.helperClient
      .from('invitations')
      .update({ code: randomValidCode() })
      .eq('id', invitation.id);

    assert.ok(error, 'Se esperaba un error al cambiar el código');
    assert.equal(error.message, IMMUTABLE_MESSAGE);
    assert.equal((await readInvitation(invitation.id)).code, invitation.code);
  }
);

for (const [index, [label, getClient]] of updaters.entries()) {
  test(
    `C4.${index + 1} ${label} puede cambiar group_name y reenviar el mismo código`,
    { timeout: TEST_TIMEOUT_MS },
    async () => {
      const invitation = await createValidInvitation(`Familia Ejemplo C4-${index + 1}`);
      const renamed = `Familia Ejemplo C4-${index + 1} renombrada`;

      const { error: renameError } = await getClient()
        .from('invitations')
        .update({ group_name: renamed })
        .eq('id', invitation.id);
      assert.equal(renameError, null, `Error al cambiar group_name: ${renameError?.message}`);
      assert.equal((await readInvitation(invitation.id)).group_name, renamed);

      const { error: sameCodeError } = await getClient()
        .from('invitations')
        .update({ code: invitation.code, group_name: `${renamed} 2` })
        .eq('id', invitation.id);
      assert.equal(sameCodeError, null, `Error al reenviar el mismo código: ${sameCodeError?.message}`);

      assert.deepEqual(await readInvitation(invitation.id), {
        id: invitation.id,
        code: invitation.code,
        group_name: `${renamed} 2`,
      });
    }
  );
}
