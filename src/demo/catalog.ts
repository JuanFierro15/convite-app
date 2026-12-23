import type { TableName } from './state';
import type { WritableTable } from './rules';

interface BaseOperation {
  /** Filtros exactos, uno por columna: `columna=eq`, `columna=is.null` o `columna=not.is.null`. */
  where: readonly string[];
  select?: string;
}

export interface ReadOperation extends BaseOperation {
  method: 'GET';
  table: TableName;
  select: string;
  order?: string;
}

export interface InsertOperation extends BaseOperation {
  method: 'POST';
  table: WritableTable;
  body: readonly string[];
  /** La app manda una lista de filas y no pide que se las devuelvan. */
  bulk?: boolean;
  onConflict?: string;
}

export interface UpdateOperation extends BaseOperation {
  method: 'PATCH';
  table: WritableTable;
  body: readonly string[];
}

export interface DeleteOperation extends BaseOperation {
  method: 'DELETE';
  table: TableName;
}

export type Operation = ReadOperation | InsertOperation | UpdateOperation | DeleteOperation;

const EXPENSE_WITH_PAYMENTS =
  '*,expense_payments(*),tasks!expenses_task_same_event(id,title,done_at)';

const EVENT_BODY = [
  'name',
  'event_type',
  'honoree_name',
  'theme_id',
  'starts_at',
  'venue_name',
  'venue_address',
  'city',
  'map_url',
  'welcome_message',
  'rsvp_deadline',
];
const GIFT_BODY = ['name', 'description', 'category', 'kind', 'max_reservations'];
const EXPENSE_BODY = ['category_id', 'description', 'amount_cop', 'note'];
const SENT_BODY = ['whatsapp_sent_at', 'reminder_sent_at'];

const BY_ID = ['id=eq'];
const BY_EVENT = ['event_id=eq'];

/** Todas las llamadas a tablas que hace la app hoy. Lo que no esté aquí no se atiende. */
const OPERATIONS: readonly Operation[] = [
  { method: 'GET', table: 'events', select: '*', where: [], order: 'starts_at.asc' },
  { method: 'GET', table: 'events', select: '*', where: BY_ID },
  { method: 'GET', table: 'events', select: 'id,name,theme_id,starts_at', where: BY_ID },
  { method: 'POST', table: 'events', select: '*', where: [], body: EVENT_BODY },
  { method: 'PATCH', table: 'events', select: '*', where: BY_ID, body: EVENT_BODY },

  { method: 'GET', table: 'event_members', select: 'event_id,role', where: ['user_id=eq'] },
  { method: 'GET', table: 'event_members', select: 'role', where: ['event_id=eq', 'user_id=eq'] },
  { method: 'GET', table: 'event_members', select: 'user_id,role,display_name', where: BY_EVENT },

  {
    method: 'GET',
    table: 'team_profiles',
    select: '*',
    where: ['team_id=eq'],
    order: 'sort_order.asc,name.asc',
  },
  { method: 'GET', table: 'team_profiles', select: '*', where: BY_ID },
  {
    method: 'POST',
    table: 'team_profiles',
    select: '*',
    where: [],
    body: ['id', 'team_id', 'name', 'sort_order'],
  },
  {
    method: 'PATCH',
    table: 'team_profiles',
    select: '*',
    where: BY_ID,
    body: ['name', 'archived_at'],
  },
  { method: 'PATCH', table: 'team_profiles', where: BY_ID, body: ['sort_order'] },
  { method: 'DELETE', table: 'team_profiles', where: BY_ID },

  { method: 'GET', table: 'invitation_batches', select: '*', where: BY_EVENT },
  { method: 'GET', table: 'invitation_batches', select: '*', where: BY_ID },
  {
    method: 'POST',
    table: 'invitation_batches',
    select: '*',
    where: [],
    body: ['id', 'event_id', 'name', 'rsvp_deadline'],
  },
  {
    method: 'PATCH',
    table: 'invitation_batches',
    select: '*',
    where: BY_ID,
    body: ['name', 'rsvp_deadline'],
  },
  { method: 'DELETE', table: 'invitation_batches', where: BY_ID },

  { method: 'GET', table: 'invitations', select: '*,guests(*)', where: BY_EVENT },
  { method: 'GET', table: 'invitations', select: '*,guests(*)', where: BY_ID },
  {
    method: 'GET',
    table: 'invitations',
    select: 'id,group_name',
    where: ['event_id=eq', 'phone=eq'],
  },
  {
    method: 'GET',
    table: 'invitations',
    select:
      'id,code,group_name,kind,guests(id,full_name,rsvp,sort_order,created_at,arrived_at,arrived_by)',
    where: BY_EVENT,
  },
  { method: 'PATCH', table: 'invitations', where: BY_ID, body: SENT_BODY },
  ...SENT_BODY.map((column): Operation => ({
    method: 'PATCH',
    table: 'invitations',
    where: ['id=eq', `${column}=is.null`],
    body: [column],
  })),
  { method: 'DELETE', table: 'invitations', where: BY_ID },

  { method: 'GET', table: 'guests', select: 'event_id,rsvp', where: [] },
  { method: 'GET', table: 'guests', select: 'rsvp', where: BY_EVENT },
  { method: 'GET', table: 'guests', select: 'rsvp,arrived_at', where: BY_EVENT },
  { method: 'PATCH', table: 'guests', where: BY_ID, body: ['rsvp', 'arrived_at'] },

  {
    method: 'GET',
    table: 'gifts',
    select: '*,gift_reservations(id,created_at)',
    where: BY_EVENT,
  },
  { method: 'GET', table: 'gifts', select: '*', where: BY_ID },
  { method: 'GET', table: 'gifts', select: 'name,kind', where: BY_EVENT },
  {
    method: 'POST',
    table: 'gifts',
    select: '*',
    where: [],
    body: ['id', 'event_id', ...GIFT_BODY],
  },
  {
    method: 'POST',
    table: 'gifts',
    where: [],
    body: ['event_id', 'name', 'description', 'category', 'kind', 'sort_order'],
    bulk: true,
  },
  { method: 'PATCH', table: 'gifts', select: '*', where: BY_ID, body: GIFT_BODY },
  { method: 'DELETE', table: 'gifts', where: BY_ID },
  { method: 'DELETE', table: 'gift_reservations', where: BY_ID },

  { method: 'GET', table: 'event_budgets', select: 'budget_cop', where: BY_EVENT },
  {
    method: 'POST',
    table: 'event_budgets',
    where: [],
    body: ['event_id', 'budget_cop'],
    onConflict: 'event_id',
  },
  { method: 'DELETE', table: 'event_budgets', where: BY_EVENT },

  {
    method: 'GET',
    table: 'expense_categories',
    select: '*',
    where: BY_EVENT,
    order: 'sort_order.asc,name.asc',
  },
  { method: 'GET', table: 'expense_categories', select: '*', where: BY_ID },
  { method: 'GET', table: 'expense_categories', select: 'name,sort_order', where: BY_EVENT },
  {
    method: 'POST',
    table: 'expense_categories',
    select: '*',
    where: [],
    body: ['id', 'event_id', 'name', 'sort_order'],
  },
  {
    method: 'POST',
    table: 'expense_categories',
    where: [],
    body: ['event_id', 'name', 'sort_order'],
    bulk: true,
  },
  { method: 'PATCH', table: 'expense_categories', select: '*', where: BY_ID, body: ['name'] },
  { method: 'PATCH', table: 'expense_categories', where: BY_ID, body: ['sort_order'] },
  { method: 'DELETE', table: 'expense_categories', where: BY_ID },

  {
    method: 'GET',
    table: 'expenses',
    select: EXPENSE_WITH_PAYMENTS,
    where: BY_EVENT,
    order: 'created_at.desc',
  },
  { method: 'GET', table: 'expenses', select: EXPENSE_WITH_PAYMENTS, where: BY_ID },
  { method: 'GET', table: 'expenses', select: '*', where: BY_ID },
  { method: 'GET', table: 'expenses', select: 'amount_cop', where: BY_EVENT },
  {
    method: 'GET',
    table: 'expenses',
    select: 'id,task_id,description,amount_cop,expense_payments(amount_cop)',
    where: ['event_id=eq', 'task_id=not.is.null'],
  },
  {
    method: 'GET',
    table: 'expenses',
    select: 'id,description,amount_cop',
    where: ['event_id=eq', 'task_id=is.null'],
  },
  {
    method: 'POST',
    table: 'expenses',
    select: '*',
    where: [],
    body: ['id', 'event_id', ...EXPENSE_BODY],
  },
  { method: 'PATCH', table: 'expenses', select: '*', where: BY_ID, body: EXPENSE_BODY },
  { method: 'DELETE', table: 'expenses', where: BY_ID },

  { method: 'GET', table: 'expense_payments', select: '*', where: BY_ID },
  {
    method: 'POST',
    table: 'expense_payments',
    select: '*',
    where: [],
    body: ['id', 'event_id', 'expense_id', 'amount_cop', 'paid_on', 'paid_by_profile_id'],
  },
  { method: 'DELETE', table: 'expense_payments', where: BY_ID },

  { method: 'GET', table: 'tasks', select: '*', where: BY_EVENT },

  {
    method: 'GET',
    table: 'event_photos',
    select:
      'id,event_id,uploaded_by,created_at,width,height,size_bytes,photo_path,thumb_path',
    where: BY_EVENT,
    order: 'created_at.desc,id.desc',
  },
  { method: 'DELETE', table: 'event_photos', select: 'id', where: BY_ID },
];

export interface RequestShape {
  method: string;
  table: string;
  where: readonly string[];
  select?: string;
  order?: string;
  onConflict?: string;
}

function signature(shape: RequestShape): string {
  const { method, table, where, select, order, onConflict } = shape;
  return JSON.stringify([method, table, [...where].sort(), select, order, onConflict]);
}

const BY_SIGNATURE: ReadonlyMap<string, Operation> = new Map(
  OPERATIONS.map((operation) => [signature(operation), operation]),
);

export function findOperation(shape: RequestShape): Operation | undefined {
  return BY_SIGNATURE.get(signature(shape));
}
