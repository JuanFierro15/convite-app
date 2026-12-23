import { SupabaseClient } from '@supabase/supabase-js';
import { toUserError } from '../app/core/data/errors';
import { Database } from '../app/core/supabase/database.types';
import { MINIMAL_IDS as IDS } from './minimal-seed';
import {
  DemoSetup,
  TODAY_IN_BOGOTA,
  TOMORROW_IN_BOGOTA,
  setUpDemo,
} from './testing/demo-client';

type Tables = Database['public']['Tables'];
type Inserts = { [T in keyof Tables]: Tables[T]['Insert'] };
type Updates = { [T in keyof Tables]: Tables[T]['Update'] };

interface Result {
  error: { code: string; message: string } | null;
  status: number;
}

interface Expected {
  status: number;
  code: string;
  /** Nombre de la restricción o texto de la excepción. */
  name: string;
  /** Mensaje que ve la persona, cuando la app reconoce el error. */
  shown?: string;
}

const NEW_ID = '00000000-0000-4000-8099-000000000001';
const EMOJI = '😀';

/** Los datos de prueba empiezan el evento 30 días después de NOW. */
const STARTS_AT = '2027-01-22T02:00:00+00:00';
const ONE_SECOND_LATER = '2027-01-22T02:00:01+00:00';

let setup: DemoSetup;

function newEvent(values: Partial<Inserts['events']> = {}): PromiseLike<Result> {
  return setup.client
    .from('events')
    .insert({
      name: 'Evento de ejemplo',
      event_type: 'other',
      theme_id: 'baby-shower',
      starts_at: STARTS_AT,
      rsvp_deadline: STARTS_AT,
      ...values,
    })
    .select('*')
    .single();
}

function changeEvent(values: Updates['events']): PromiseLike<Result> {
  return setup.client.from('events').update(values).eq('id', IDS.event).select('*').single();
}

function newGift(values: Partial<Inserts['gifts']>): PromiseLike<Result> {
  return setup.client
    .from('gifts')
    .insert({
      id: NEW_ID,
      event_id: IDS.event,
      name: 'Regalo Nuevo',
      description: null,
      category: null,
      kind: 'suggestion',
      max_reservations: null,
      ...values,
    })
    .select('*')
    .single();
}

function changeGift(id: string, values: Updates['gifts']): PromiseLike<Result> {
  return setup.client.from('gifts').update(values).eq('id', id).select('*').single();
}

function newBatch(values: Partial<Inserts['invitation_batches']>): PromiseLike<Result> {
  return setup.client
    .from('invitation_batches')
    .insert({
      id: NEW_ID,
      event_id: IDS.event,
      name: 'Tanda nueva',
      rsvp_deadline: STARTS_AT,
      ...values,
    })
    .select('*')
    .single();
}

function newCategory(values: Partial<Inserts['expense_categories']>): PromiseLike<Result> {
  return setup.client
    .from('expense_categories')
    .insert({ id: NEW_ID, event_id: IDS.event, name: 'Categoría nueva', sort_order: 9, ...values })
    .select('*')
    .single();
}

function newProfile(values: Partial<Inserts['team_profiles']>): PromiseLike<Result> {
  return setup.client
    .from('team_profiles')
    .insert({ id: NEW_ID, team_id: IDS.team, name: 'Perfil Nuevo', sort_order: 9, ...values })
    .select('*')
    .single();
}

function changeProfile(id: string, values: Updates['team_profiles']): PromiseLike<Result> {
  return setup.client.from('team_profiles').update(values).eq('id', id).select('*').single();
}

function newExpense(values: Partial<Inserts['expenses']>): PromiseLike<Result> {
  return setup.client
    .from('expenses')
    .insert({
      id: NEW_ID,
      event_id: IDS.event,
      category_id: IDS.category.food,
      description: 'Gasto nuevo',
      amount_cop: 1000,
      note: null,
      ...values,
    })
    .select('*')
    .single();
}

function changeExpense(id: string, values: Updates['expenses']): PromiseLike<Result> {
  return setup.client.from('expenses').update(values).eq('id', id).select('*').single();
}

/** El gasto pagado en parte vale 500.000 y tiene 200.000 abonados: faltan 300.000. */
function newPayment(values: Partial<Inserts['expense_payments']>): PromiseLike<Result> {
  return setup.client
    .from('expense_payments')
    .insert({
      id: NEW_ID,
      event_id: IDS.event,
      expense_id: IDS.expense.paid,
      amount_cop: 1000,
      paid_on: TODAY_IN_BOGOTA,
      paid_by_profile_id: IDS.profile.payer,
      ...values,
    })
    .select('*')
    .single();
}

function setBudget(values: Inserts['event_budgets']): PromiseLike<Result> {
  return setup.client.from('event_budgets').upsert(values, { onConflict: 'event_id' });
}

function raised(name: string, shown?: string): Expected {
  return { status: 400, code: 'P0001', name, shown };
}

function check(name: string, shown?: string): Expected {
  return { status: 400, code: '23514', name: `violates check constraint "${name}"`, shown };
}

function unique(name: string, shown?: string): Expected {
  return { status: 409, code: '23505', name: `violates unique constraint "${name}"`, shown };
}

/** Error de llave al insertar o cambiar la fila que apunta a otra. */
function missing(table: string, name: string, shown?: string): Expected {
  const text = `insert or update on table "${table}" violates foreign key constraint "${name}"`;
  return { status: 409, code: '23503', name: text, shown };
}

/** Error de llave al borrar una fila a la que otra apunta. */
function inUse(table: string, name: string, child: string, shown?: string): Expected {
  const text = `update or delete on table "${table}" violates foreign key constraint "${name}" on table "${child}"`;
  return { status: 409, code: '23503', name: text, shown };
}

const SECOND_FREE = 'Este evento ya tiene un regalo libre.';
const SECOND_ENVELOPE = 'Este evento ya tiene una lluvia de sobres.';
const GIFT_LIMIT =
  'Un regalo repetible necesita un límite de 2 familias o más; los demás tipos no llevan límite.';
const LIMIT_BELOW = 'El límite no puede ser menor que las familias que ya eligieron este regalo.';
const KIND_LOCKED =
  'Ya hay familias que eligieron este regalo, así que no se puede cambiar su tipo.';
const CATEGORY_IN_USE =
  'Esta categoría tiene gastos. Muévelos a otra categoría antes de borrarla.';
const NOT_SAVED = 'No pudimos guardar el cambio. Inténtalo de nuevo.';
const CATEGORY_NAME = 'Ya hay una categoría con ese nombre.';
const PROFILE_NAME = 'Ya hay un perfil activo con ese nombre.';
const PROFILE_USED = 'Este perfil ya se usó. Puedes archivarlo.';
const PROFILE_UNAVAILABLE = 'Ese perfil no está disponible para este evento.';
const DEADLINE = 'La fecha límite debe ser anterior o igual a la fecha del evento.';
const BATCH_DEADLINE =
  'La fecha límite de cada tanda debe ser anterior o igual a la fecha del evento.';
const BATCH_NAME = 'El nombre de la tanda debe tener entre 1 y 60 caracteres.';

const REJECTED: Record<string, [run: () => PromiseLike<Result>, expected: Expected]> = {
  'segundo regalo libre del evento': [
    () => newGift({ kind: 'free' }),
    unique('gifts_one_free_per_event', SECOND_FREE),
  ],
  'cambiar un regalo a libre cuando ya hay uno': [
    () => changeGift(IDS.gift.suggestion, { kind: 'free' }),
    unique('gifts_one_free_per_event', SECOND_FREE),
  ],
  'segunda lluvia de sobres del evento': [
    async () => {
      await changeGift(IDS.gift.suggestion, { kind: 'envelope' });
      return newGift({ kind: 'envelope' });
    },
    unique('gifts_one_envelope_per_event', SECOND_ENVELOPE),
  ],
  'regalo con el id de otro': [() => newGift({ id: IDS.gift.unique }), unique('gifts_pkey')],
  'regalo repetible con máximo 1': [
    () => newGift({ kind: 'repeatable', max_reservations: 1 }),
    check('gifts_max_reservations_valid', GIFT_LIMIT),
  ],
  'regalo repetible sin máximo': [
    () => newGift({ kind: 'repeatable' }),
    check('gifts_max_reservations_valid', GIFT_LIMIT),
  ],
  'regalo no repetible con máximo': [
    () => newGift({ kind: 'unique', max_reservations: 2 }),
    check('gifts_max_reservations_valid', GIFT_LIMIT),
  ],
  'regalo de un tipo que no existe': [() => newGift({ kind: 'otro' }), check('gifts_kind_valid')],
  'regalo sin nombre': [() => newGift({ name: '' }), check('gifts_name_length')],
  'regalo con nombre de 121 caracteres': [
    () => newGift({ name: 'a'.repeat(121) }),
    check('gifts_name_length'),
  ],
  'regalo de un evento que no existe': [
    () => newGift({ event_id: NEW_ID }),
    missing('gifts', 'gifts_event_id_fkey'),
  ],
  'máximo por debajo de los apartados': [
    async () => {
      setup.storage.editState((state) => {
        state.gift_reservations.push({
          ...state.gift_reservations[2],
          id: NEW_ID,
          invitation_id: IDS.invitation.otherEvent,
        });
      });
      return changeGift(IDS.gift.repeatable, { kind: 'repeatable', max_reservations: 2 });
    },
    raised('reservations_exceed_limit', LIMIT_BELOW),
  ],
  'cambiar el tipo de un regalo apartado': [
    () => changeGift(IDS.gift.unique, { kind: 'suggestion' }),
    raised('gift_has_reservations', KIND_LOCKED),
  ],

  'categoría con nombre repetido, sin contar mayúsculas ni espacios': [
    () => newCategory({ name: '  DECORACIÓN ' }),
    unique('expense_categories_name_key', CATEGORY_NAME),
  ],
  'renombrar una categoría con el nombre de otra': [
    () =>
      setup.client
        .from('expense_categories')
        .update({ name: 'otros' })
        .eq('id', IDS.category.food)
        .select('*')
        .single(),
    unique('expense_categories_name_key', CATEGORY_NAME),
  ],
  'categoría con el id de otra': [
    () => newCategory({ id: IDS.category.food }),
    unique('expense_categories_pkey'),
  ],
  'categoría con nombre de solo espacios': [
    () => newCategory({ name: '   ' }),
    check('expense_categories_name_length'),
  ],
  'categoría con nombre de 41 caracteres': [
    () => newCategory({ name: 'a'.repeat(41) }),
    check('expense_categories_name_length'),
  ],
  'categoría de un evento que no existe': [
    () => newCategory({ event_id: NEW_ID }),
    missing('expense_categories', 'expense_categories_event_id_fkey'),
  ],
  'borrar una categoría con gastos': [
    () => setup.client.from('expense_categories').delete().eq('id', IDS.category.food),
    inUse(
      'expense_categories',
      'expenses_category_same_event',
      'expenses',
      CATEGORY_IN_USE,
    ),
  ],

  'perfil activo con nombre repetido, sin contar mayúsculas ni espacios': [
    () => newProfile({ name: ' perfil UNO  ' }),
    unique('team_profiles_active_name_key', PROFILE_NAME),
  ],
  'reactivar un perfil cuyo nombre ya usa otro': [
    async () => {
      await changeProfile(IDS.profile.free, { name: 'Perfil Archivado' });
      return changeProfile(IDS.profile.archived, { archived_at: null });
    },
    unique('team_profiles_active_name_key', PROFILE_NAME),
  ],
  'perfil con el id de otro': [
    () => newProfile({ id: IDS.profile.payer }),
    unique('team_profiles_pkey'),
  ],
  'perfil con nombre de solo espacios': [
    () => newProfile({ name: ' ' }),
    check('team_profiles_name_length'),
  ],
  'perfil con nombre de 41 caracteres': [
    () => newProfile({ name: 'a'.repeat(41) }),
    check('team_profiles_name_length'),
  ],
  'perfil de un equipo que no existe': [
    () => newProfile({ team_id: NEW_ID }),
    missing('team_profiles', 'team_profiles_team_id_fkey'),
  ],
  'borrar un perfil usado en una tarea': [
    () => setup.client.from('team_profiles').delete().eq('id', IDS.profile.assignee),
    inUse('team_profiles', 'tasks_assignee_profile_id_fkey', 'tasks', PROFILE_USED),
  ],
  'borrar un perfil usado en un abono': [
    () => setup.client.from('team_profiles').delete().eq('id', IDS.profile.payer),
    inUse(
      'team_profiles',
      'expense_payments_paid_by_profile_id_fkey',
      'expense_payments',
      PROFILE_USED,
    ),
  ],

  'abono que supera por un peso lo que falta': [
    () => newPayment({ amount_cop: 300_001 }),
    raised('payment_exceeds_expense', 'El pago supera lo que falta por pagar.'),
  ],
  'abono con fecha de mañana en Bogotá': [
    () => newPayment({ paid_on: TOMORROW_IN_BOGOTA }),
    raised('payment_future_date', 'La fecha del pago no puede ser futura.'),
  ],
  'abono de cero': [() => newPayment({ amount_cop: 0 }), check('expense_payments_amount_positive')],
  'abono con el id de otro': [
    () => newPayment({ id: IDS.payment.first }),
    unique('expense_payments_pkey'),
  ],
  'abono de un gasto que no existe': [
    () => newPayment({ expense_id: NEW_ID }),
    raised('expense_not_found', NOT_SAVED),
  ],
  'abono de un perfil archivado': [
    () => newPayment({ paid_by_profile_id: IDS.profile.archived }),
    raised('profile_archived', 'Ese perfil está archivado. Elige otro.'),
  ],
  'abono de un perfil de otro equipo': [
    () => newPayment({ paid_by_profile_id: IDS.profile.foreign }),
    raised('profile_wrong_team', PROFILE_UNAVAILABLE),
  ],
  'abono de un perfil que no existe': [
    () => newPayment({ paid_by_profile_id: NEW_ID }),
    raised('profile_not_found', PROFILE_UNAVAILABLE),
  ],

  'bajar un gasto un peso por debajo de lo pagado': [
    () => changeExpense(IDS.expense.paid, { amount_cop: 199_999 }),
    raised('amount_below_paid', 'El monto no puede ser menor que lo que ya se pagó.'),
  ],
  'gasto de cero': [() => newExpense({ amount_cop: 0 }), check('expenses_amount_range')],
  'gasto de mil millones': [
    () => newExpense({ amount_cop: 1_000_000_000 }),
    check('expenses_amount_range'),
  ],
  'gasto con descripción de solo espacios': [
    () => newExpense({ description: '  ' }),
    check('expenses_description_length'),
  ],
  'gasto con descripción de 121 caracteres': [
    () => newExpense({ description: 'a'.repeat(121) }),
    check('expenses_description_length'),
  ],
  'gasto con nota de 501 caracteres': [
    () => newExpense({ note: 'a'.repeat(501) }),
    check('expenses_note_length'),
  ],
  'gasto con el id de otro': [
    () => newExpense({ id: IDS.expense.paid }),
    unique('expenses_pkey'),
  ],
  'gasto con una categoría de otro evento': [
    () => newExpense({ category_id: IDS.category.otherEvent }),
    missing('expenses', 'expenses_category_same_event', CATEGORY_IN_USE),
  ],
  'gasto con una categoría que no existe': [
    () => newExpense({ category_id: NEW_ID }),
    missing('expenses', 'expenses_category_same_event', CATEGORY_IN_USE),
  ],
  'mover un gasto a una categoría de otro evento': [
    () => changeExpense(IDS.expense.unpaid, { category_id: IDS.category.otherEvent }),
    missing('expenses', 'expenses_category_same_event', CATEGORY_IN_USE),
  ],
  'gasto de un evento que no existe': [
    () => newExpense({ event_id: NEW_ID }),
    missing('expenses', 'expenses_event_id_fkey'),
  ],

  'presupuesto negativo': [
    () => setBudget({ event_id: IDS.event, budget_cop: -1 }),
    check('event_budgets_budget_cop_non_negative'),
  ],
  'presupuesto de un evento que no existe': [
    () => setBudget({ event_id: NEW_ID, budget_cop: 1 }),
    missing('event_budgets', 'event_budgets_event_id_fkey'),
  ],

  'límite del evento un segundo después del inicio': [
    () => newEvent({ rsvp_deadline: ONE_SECOND_LATER }),
    check('events_rsvp_deadline_before_start', DEADLINE),
  ],
  'mover el límite del evento después del inicio': [
    () => changeEvent({ rsvp_deadline: ONE_SECOND_LATER }),
    check('events_rsvp_deadline_before_start', DEADLINE),
  ],
  'mover el inicio antes de una tanda': [
    // La última tanda cierra 26 días después de NOW y el límite del evento va por delante.
    () => changeEvent({ starts_at: '2027-01-18T01:59:59+00:00' }),
    raised('batch_deadline_after_start', BATCH_DEADLINE),
  ],
  'evento sin nombre': [() => newEvent({ name: '' }), check('events_name_length')],
  'evento con nombre de 121 caracteres': [
    () => newEvent({ name: 'a'.repeat(121) }),
    check('events_name_length'),
  ],
  'evento con festejado de solo espacios': [
    () => newEvent({ honoree_name: '  ' }),
    check('events_honoree_name_check'),
  ],
  'evento con festejado de 61 caracteres': [
    () => newEvent({ honoree_name: 'a'.repeat(61) }),
    check('events_honoree_name_check'),
  ],
  'evento de un tipo que no existe': [
    () => newEvent({ event_type: 'otro' }),
    check('events_event_type_check'),
  ],
  'evento con el tema que se quitó': [
    () => newEvent({ theme_id: 'bautizo' }),
    check('events_theme_id_valid'),
  ],

  'tanda un segundo después del inicio': [
    () => newBatch({ rsvp_deadline: ONE_SECOND_LATER }),
    raised('batch_deadline_after_start', BATCH_DEADLINE),
  ],
  'mover una tanda después del inicio': [
    () =>
      setup.client
        .from('invitation_batches')
        .update({ name: 'Tercera tanda', rsvp_deadline: ONE_SECOND_LATER })
        .eq('id', IDS.batch.empty)
        .select('*')
        .single(),
    raised('batch_deadline_after_start', BATCH_DEADLINE),
  ],
  'tanda con nombre de solo espacios': [
    () => newBatch({ name: ' ' }),
    check('invitation_batches_name_length', BATCH_NAME),
  ],
  'tanda con nombre de 61 caracteres': [
    () => newBatch({ name: 'a'.repeat(61) }),
    check('invitation_batches_name_length', BATCH_NAME),
  ],
  'tanda con el id de otra': [
    () => newBatch({ id: IDS.batch.used }),
    unique('invitation_batches_pkey'),
  ],
  'tanda de un evento que no existe': [
    () => newBatch({ event_id: NEW_ID }),
    missing('invitation_batches', 'invitation_batches_event_id_fkey'),
  ],
  'borrar una tanda con invitaciones': [
    () => setup.client.from('invitation_batches').delete().eq('id', IDS.batch.used),
    inUse(
      'invitation_batches',
      'invitations_batch_id_fkey',
      'invitations',
      'Esta tanda tiene invitaciones. Muévelas a otra tanda antes de borrarla.',
    ),
  ],

  'respuesta que no existe': [
    () => setup.client.from('guests').update({ rsvp: 'quizás' }).eq('id', IDS.guest.pending),
    check('guests_rsvp_valid'),
  ],

  'columna obligatoria en nulo': [
    () => newExpense({ amount_cop: null as unknown as number }),
    {
      status: 400,
      code: '23502',
      name: 'null value in column "amount_cop" of relation "expenses" violates not-null constraint',
    },
  ],
  'columna que trae otra fila de la inserción y a esta le falta': [
    () =>
      setup.client.from('expense_categories').insert([
        { event_id: IDS.event, name: 'Música', sort_order: 3 },
        { event_id: IDS.event, name: 'Lugar' },
      ]),
    {
      status: 400,
      code: '23502',
      name: 'null value in column "sort_order" of relation "expense_categories" violates not-null constraint',
    },
  ],
  'columna que solo trae la última fila de la inserción': [
    () =>
      setup.client.from('expense_categories').insert([
        { event_id: IDS.event, name: 'Lugar' },
        { event_id: IDS.event, name: 'Música', sort_order: 3 },
      ]),
    {
      status: 400,
      code: '23502',
      name: 'null value in column "sort_order" of relation "expense_categories" violates not-null constraint',
    },
  ],
  'columna obligatoria que falta': [
    () => setup.client.from('event_budgets').upsert({ event_id: IDS.otherEvent } as Inserts['event_budgets'], {
      onConflict: 'event_id',
    }),
    {
      status: 400,
      code: '23502',
      name: 'null value in column "budget_cop" of relation "event_budgets" violates not-null constraint',
    },
  ],
  'monto con decimales': [
    () => newExpense({ amount_cop: 10.5 }),
    { status: 400, code: '22P02', name: 'invalid input syntax for type integer: "10.5"' },
  ],
  'monto más grande que un entero de la base': [
    () => newExpense({ amount_cop: 2_147_483_648 }),
    { status: 400, code: '22003', name: 'out of range for type integer' },
  ],
  'orden más pequeño que un entero de la base': [
    () => newCategory({ sort_order: -2_147_483_649 }),
    { status: 400, code: '22003', name: 'out of range for type integer' },
  ],
  'presupuesto más grande que un bigint de la base': [
    () => setBudget({ event_id: IDS.event, budget_cop: 10_000_000_000_000_000_000 }),
    { status: 400, code: '22003', name: 'out of range for type bigint' },
  ],
  'presupuesto más pequeño que un bigint de la base': [
    () => setBudget({ event_id: IDS.event, budget_cop: -10_000_000_000_000_000_000 }),
    { status: 400, code: '22003', name: 'out of range for type bigint' },
  ],
  'identificador mal escrito en un filtro': [
    () => setup.client.from('tasks').select('*').eq('event_id', 'no-es-un-id'),
    { status: 400, code: '22P02', name: 'invalid input syntax for type uuid: "no-es-un-id"' },
  ],
  'fecha y hora mal escritas': [
    () => newEvent({ starts_at: 'mañana' }),
    { status: 400, code: '22007', name: 'timestamp with time zone: "mañana"' },
  ],
  'fecha y hora de un día que no existe': [
    () => newEvent({ starts_at: '2027-02-30T10:00:00-05:00' }),
    { status: 400, code: '22008', name: 'date/time field value out of range' },
  ],
  'fecha con un mes que no existe': [
    () => newPayment({ paid_on: '2026-13-01' }),
    { status: 400, code: '22008', name: 'date/time field value out of range' },
  ],
  'hora que no existe': [
    () => newEvent({ starts_at: '2027-02-20T25:00:00-05:00' }),
    { status: 400, code: '22008', name: 'date/time field value out of range' },
  ],
  'fecha de pago mal escrita': [
    () => newPayment({ paid_on: '22/12/2026' }),
    { status: 400, code: '22007', name: 'invalid input syntax for type date: "22/12/2026"' },
  ],
  'fecha de pago que no existe': [
    () => newPayment({ paid_on: '2026-02-29' }),
    { status: 400, code: '22008', name: 'date/time field value out of range' },
  ],
  'cambiar con single() una fila que no existe': [
    () => setup.client.from('events').update({ name: 'X' }).eq('id', NEW_ID).select('*').single(),
    { status: 406, code: 'PGRST116', name: 'Cannot coerce the result to a single JSON object' },
  ],
  'leer con single() cuando hay dos filas': [
    () => setup.client.from('invitation_batches').select('*').eq('event_id', IDS.event).single(),
    { status: 406, code: 'PGRST116', name: 'Cannot coerce the result to a single JSON object' },
  ],
  'leer con single() una fila que no existe': [
    () => setup.client.from('invitation_batches').select('*').eq('id', NEW_ID).single(),
    { status: 406, code: 'PGRST116', name: 'Cannot coerce the result to a single JSON object' },
  ],
};

const ACCEPTED: Record<string, () => PromiseLike<Result>> = {
  'regalo libre en un evento que no tiene': () =>
    newGift({ event_id: IDS.otherEvent, kind: 'free' }),
  'editar el regalo libre que ya existe': () =>
    changeGift(IDS.gift.free, { name: 'Otro nombre', kind: 'free' }),
  'segundo regalo de un tipo sin límite por evento': () => newGift({ kind: 'suggestion' }),
  'regalo repetible con máximo 2': () => newGift({ kind: 'repeatable', max_reservations: 2 }),
  'máximo igual a los apartados': () => changeGift(IDS.gift.repeatable, { max_reservations: 2 }),
  'editar sin cambiar el tipo un regalo apartado': () =>
    changeGift(IDS.gift.unique, { name: 'Otro nombre', kind: 'unique' }),
  'cambiar el tipo de un regalo sin apartar': () =>
    changeGift(IDS.gift.suggestion, { kind: 'unique' }),
  'regalo con nombre de 120 emojis': () => newGift({ name: EMOJI.repeat(120) }),
  'orden igual al mayor entero de la base': () => newCategory({ sort_order: 2_147_483_647 }),
  'orden igual al menor entero de la base': () => newCategory({ sort_order: -2_147_483_648 }),
  'categoría con el nombre de una de otro evento': () =>
    newCategory({ event_id: IDS.otherEvent, name: 'Otros' }),
  'categoría que solo cambia en la tilde': () => newCategory({ name: 'Decoracion' }),
  // btrim quita espacios, no tabulaciones: para el índice es otro nombre.
  'categoría que solo cambia en una tabulación': () => newCategory({ name: 'Otros\t' }),
  'categoría de 40 caracteres entre espacios': () => newCategory({ name: `  ${'a'.repeat(40)}  ` }),
  'categoría renombrada con su mismo nombre': () =>
    setup.client
      .from('expense_categories')
      .update({ name: 'DECORACIÓN' })
      .eq('id', IDS.category.decoration)
      .select('*')
      .single(),
  'perfil con el nombre de uno archivado': () => newProfile({ name: 'Perfil Archivado' }),
  'perfil con el nombre de uno de otro equipo': () => newProfile({ name: 'Perfil Ajeno' }),
  'perfil con nombre de 40 caracteres': () => newProfile({ name: 'a'.repeat(40) }),
  'abono exacto por lo que falta': () => newPayment({ amount_cop: 300_000 }),
  // Los 200.000 abonados son del otro gasto: a este le falta todo.
  'abono por el valor completo de un gasto sin abonos': () =>
    newPayment({ expense_id: IDS.expense.unpaid, amount_cop: 300_000 }),
  'bajar un gasto sin abonos por debajo de lo pagado en otro': () =>
    changeExpense(IDS.expense.unpaid, { amount_cop: 1 }),
  'abono de un peso': () => newPayment({ amount_cop: 1 }),
  'bajar un gasto hasta lo pagado': () => changeExpense(IDS.expense.paid, { amount_cop: 200_000 }),
  'gasto de un peso': () => newExpense({ amount_cop: 1 }),
  'gasto de 999.999.999': () => newExpense({ amount_cop: 999_999_999 }),
  'gasto con los textos en su largo máximo': () =>
    newExpense({ description: ` ${EMOJI.repeat(120)} `, note: EMOJI.repeat(500) }),
  'presupuesto de cero': () => setBudget({ event_id: IDS.event, budget_cop: 0 }),
  // budget_cop es bigint: no tiene el tope de los montos de los gastos.
  'presupuesto mayor que un entero de 32 bits': () =>
    setBudget({ event_id: IDS.event, budget_cop: 3_000_000_000 }),
  'límite del evento igual al inicio': () => newEvent(),
  'evento con los textos en su largo máximo': () =>
    newEvent({ name: EMOJI.repeat(120), honoree_name: ` ${EMOJI.repeat(60)} ` }),
  'evento con el otro tema': () => newEvent({ theme_id: 'honey-bee' }),
  // La tanda más tardía de los datos de prueba cierra justo a esa hora.
  'mover el inicio hasta la última tanda': () =>
    changeEvent({ starts_at: '2027-01-18T02:00:00+00:00' }),
  'adelantar un evento sin tandas antes de las tandas de otro': () =>
    setup.client
      .from('events')
      .update({ starts_at: '2027-01-01T00:00:00Z', rsvp_deadline: '2027-01-01T00:00:00Z' })
      .eq('id', IDS.otherEvent)
      .select('*')
      .single(),
  'tanda que cierra a la hora del inicio': () => newBatch({}),
  'tanda con nombre de 60 caracteres': () => newBatch({ name: ` ${'a'.repeat(60)} ` }),
};

const BAD_UUIDS = [
  `x${NEW_ID}`,
  `${NEW_ID}x`,
  'g0000000-0000-4000-8099-000000000001',
  '00000000-g000-4000-8099-000000000001',
  '00000000-0000-g000-8099-000000000001',
  '00000000-0000-4000-g099-000000000001',
  '00000000-0000-4000-8099-g00000000001',
  '00000000-0000-4000-8099-00000000001',
];

const BAD_DATES = [
  'x2026-12-01',
  '2026-12-01xyz',
  '2o26-12-01',
  '2026-1a-01',
  '2026-12-0a',
  '2026/12/01',
];

const BAD_TIMESTAMPS = [
  'x2027-01-05T10:20:30Z',
  '2027-01-05T10:20:30Zx',
  '2o27-01-05T10:20:30Z',
  '2027-a1-05T10:20:30Z',
  '2027-01-a5T10:20:30Z',
  '2027-01-05 10:20:30Z',
  '2027-01-05Ta0:20:30Z',
  '2027-01-05T10:a0:30Z',
  '2027-01-05T10:20:a0Z',
  '2027-01-05T10:20:30.1234567Z',
  '2027-01-05T10:20:30.Z',
  '2027-01-05T10:20:30,5Z',
  '2027-01-05T10:20:30.aZ',
  '2027-01-05T10:20:30_05:00',
  '2027-01-05T10:20:30-a5:00',
  '2027-01-05T10:20:30-05:a0',
  '2027-01-05T10:20:30-05',
];

const GOOD_TIMESTAMPS: Record<string, string> = {
  '2027-01-05T10:20:30Z': '2027-01-05T10:20:30+00:00',
  '2027-01-05T10:20:30.5Z': '2027-01-05T10:20:30.5+00:00',
  '2027-01-05T10:20:30.120000Z': '2027-01-05T10:20:30.12+00:00',
  '2027-01-05T10:20:30-05:00': '2027-01-05T15:20:30+00:00',
  '2027-01-05T10:20:30+05:30': '2027-01-05T04:50:30+00:00',
};

describe('Reglas de la base', () => {
  beforeEach(() => {
    setup = setUpDemo();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    expect(setup.unhandled).toEqual([]);
  });

  for (const [name, [run, expected]] of Object.entries(REJECTED)) {
    it(`rechaza: ${name}`, async () => {
      const { error, status } = await run();
      expect(status).toBe(expected.status);
      expect(error?.code).toBe(expected.code);
      expect(error?.message).toContain(expected.name);
      if (expected.shown) {
        expect(toUserError(error).message).toBe(expected.shown);
      }
    });
  }

  for (const [name, run] of Object.entries(ACCEPTED)) {
    it(`acepta: ${name}`, async () => {
      const { error } = await run();
      expect(error).toBeNull();
    });
  }

  for (const id of BAD_UUIDS) {
    it(`rechaza el identificador ${id}`, async () => {
      const { error } = await newCategory({ id });
      expect(error).toMatchObject({
        code: '22P02',
        message: `invalid input syntax for type uuid: "${id}"`,
      });
    });
  }

  for (const paid_on of BAD_DATES) {
    it(`rechaza la fecha ${paid_on}`, async () => {
      const { error } = await newPayment({ paid_on });
      expect(error).toMatchObject({
        code: '22007',
        message: `invalid input syntax for type date: "${paid_on}"`,
      });
    });
  }

  for (const rsvp_deadline of BAD_TIMESTAMPS) {
    it(`rechaza la fecha y hora ${rsvp_deadline}`, async () => {
      const { error } = await newBatch({ rsvp_deadline });
      expect(error).toMatchObject({
        code: '22007',
        message: `invalid input syntax for type timestamp with time zone: "${rsvp_deadline}"`,
      });
    });
  }

  for (const [rsvp_deadline, stored] of Object.entries(GOOD_TIMESTAMPS)) {
    it(`guarda ${rsvp_deadline} como ${stored}`, async () => {
      expect((await newBatch({ rsvp_deadline })).error).toBeNull();
      expect(setup.storage.state.invitation_batches[2].rsvp_deadline).toBe(stored);
    });
  }

  for (const type of ['baby_shower', 'baptism', 'birthday', 'wedding', 'anniversary', 'other']) {
    it(`acepta el tipo de evento ${type}`, async () => {
      expect((await newEvent({ event_type: type })).error).toBeNull();
    });
  }

  it('responde con los códigos de PostgREST cuando todo sale bien', async () => {
    const { client } = setup;
    const results = [
      await client.from('gifts').select('*').eq('id', IDS.gift.free).maybeSingle(),
      await newGift({}),
      await client.from('gifts').insert([{ event_id: IDS.event, name: 'Otro' }]),
      await changeGift(NEW_ID, { name: 'Otro nombre' }),
      await client.from('guests').update({ rsvp: 'accepted' }).eq('id', IDS.guest.pending),
      await client.from('gifts').delete().eq('id', NEW_ID),
    ];
    expect(results.map(({ status }) => status)).toEqual([200, 201, 201, 200, 204, 204]);
  });

  it('un abono compara el equipo del perfil con el del evento de su gasto', async () => {
    const setTeam = (eventId: string, team: string | null) =>
      setup.storage.editState((state) => {
        for (const event of state.events) {
          event.team_id = event.id === eventId ? team : IDS.team;
        }
      });
    setTeam(IDS.otherEvent, null);
    expect((await newPayment({})).error).toBeNull();
    setTeam(IDS.event, null);
    const { error } = await newPayment({ id: IDS.payment.first });
    expect(error?.message).toBe('profile_wrong_team');
  });

  it('un abono queda en el evento de su gasto, no en el que mande la petición', async () => {
    await newPayment({ event_id: IDS.otherEvent });
    const payment = setup.storage.state.expense_payments.find((row) => row.id === NEW_ID);
    expect(payment?.event_id).toBe(IDS.event);
  });

  it('una fecha sin zona se toma en UTC, no en la hora del equipo', async () => {
    vi.stubEnv('TZ', 'America/Bogota');
    expect(new Date(2027, 0, 5).getTimezoneOffset()).toBe(300);
    await newBatch({ rsvp_deadline: '2027-01-05T10:20:30.120' });
    const batch = setup.storage.state.invitation_batches.find((row) => row.id === NEW_ID);
    expect(batch?.rsvp_deadline).toBe('2027-01-05T10:20:30.12+00:00');
  });

  it('un identificador en mayúsculas es el mismo', async () => {
    const id = '0000000a-0000-4000-8099-00000000000b';
    await newCategory({ id: id.toUpperCase() });
    expect(setup.storage.state.expense_categories.some((row) => row.id === id)).toBe(true);
  });

  it('con el mismo orden, las categorías van por nombre sin separar tildes ni mayúsculas', async () => {
    for (const [position, name] of ['Zapatos', 'Árboles', 'barco'].entries()) {
      await newCategory({ id: NEW_ID.replace(/1$/, String(position)), name, sort_order: 0 });
    }
    const { data } = await setup.client
      .from('expense_categories')
      .select('*')
      .eq('event_id', IDS.event)
      .order('sort_order', { ascending: true })
      .order('name', { ascending: true });
    expect(data?.map((row) => row.name)).toEqual([
      'Árboles',
      'barco',
      'Decoración',
      'Zapatos',
      'Comida y bebidas',
      'Otros',
    ]);
  });

  it('el orden 10 va después del 2', async () => {
    await newCategory({ name: 'Al final', sort_order: 10 });
    const { data } = await setup.client
      .from('expense_categories')
      .select('*')
      .eq('event_id', IDS.event)
      .order('sort_order', { ascending: true })
      .order('name', { ascending: true });
    expect(data?.map((row) => row.sort_order)).toEqual([0, 1, 2, 10]);
  });

  it('medio segundo cuenta en el orden por fecha', async () => {
    setup.storage.editState((state) => {
      state.expenses[0].created_at = '2026-12-01T00:00:00.5+00:00';
      state.expenses[1].created_at = '2026-12-01T00:00:00+00:00';
    });
    const { data } = await setup.client
      .from('expenses')
      .select('*, expense_payments(*), tasks!expenses_task_same_event(id, title, done_at)')
      .eq('event_id', IDS.event)
      .order('created_at', { ascending: false });
    expect(data?.map((row) => row.id)).toEqual([IDS.expense.paid, IDS.expense.unpaid]);
  });

  it('los filtros se reconocen en cualquier orden', async () => {
    const { data } = await setup.client
      .from('invitations')
      .select('id, group_name')
      .eq('phone', '+573000000001')
      .eq('event_id', IDS.event);
    expect(data).toEqual([{ id: IDS.invitation.group, group_name: 'Familia Ejemplo' }]);
  });

  it('los eventos salen del más próximo al más lejano', async () => {
    const { data } = await setup.client
      .from('events')
      .select('*')
      .order('starts_at', { ascending: true });
    expect(data?.map((row) => row.id)).toEqual([IDS.event, IDS.otherEvent]);
  });

  it('las fotos de la misma hora van por identificador, de mayor a menor', async () => {
    setup.storage.editState((state) => {
      state.event_photos[0].created_at = state.event_photos[1].created_at;
    });
    const { data } = await (setup.client as unknown as SupabaseClient)
      .from('event_photos')
      .select(
        'id, event_id, uploaded_by, created_at, width, height, size_bytes, photo_path, thumb_path',
      )
      .eq('event_id', IDS.event)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false });
    expect(data?.map((row) => row.id)).toEqual([IDS.photo.newer, IDS.photo.older]);
  });

  it('las relaciones traen solo las columnas pedidas, y nulo si no hay fila', async () => {
    const gifts = await setup.client
      .from('gifts')
      .select('*, gift_reservations(id, created_at)')
      .eq('event_id', IDS.event);
    expect(gifts.data?.[0].gift_reservations).toEqual([
      { id: IDS.reservation.unique, created_at: '2026-12-19T02:00:00+00:00' },
    ]);
    const expense = await setup.client
      .from('expenses')
      .select('*, expense_payments(*), tasks!expenses_task_same_event(id, title, done_at)')
      .eq('id', IDS.expense.unpaid)
      .maybeSingle();
    expect(expense.data?.tasks).toBeNull();
    expect(expense.data?.expense_payments).toEqual([]);
  });

  it('los errores tienen la forma completa de PostgREST', async () => {
    const { error } = await newPayment({ expense_id: NEW_ID });
    expect({ ...error }).toEqual({
      code: 'P0001',
      details: null,
      hint: null,
      message: 'expense_not_found',
    });
  });

  it('single() sin filas dice cuántas encontró', async () => {
    const { error } = await setup.client.from('invitation_batches').select('*').eq('id', NEW_ID).single();
    expect(error?.details).toBe('The result contains 0 rows');
  });
});
