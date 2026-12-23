import { endOfDayBogota, toBogotaDateInput } from '../app/core/utils/dates';
import { DEMO_USER_ID } from './identity';
import type { DemoRows, DemoState, DemoTables } from './state';
import { toTimestamp } from './values';

const MS_PER_DAY = 86_400_000;

/** Cada tabla usa su propio grupo: dos filas de tablas distintas nunca comparten id. */
const ID_GROUPS = {
  team: 1,
  user: 2,
  event: 3,
  profile: 4,
  batch: 5,
  invitation: 6,
  guest: 7,
  gift: 8,
  reservation: 9,
  category: 10,
  expense: 11,
  payment: 12,
  task: 13,
  photo: 14,
  log: 15,
} as const;

/** El número va escrito junto a cada dato: agregar o quitar otro no cambia los ids. */
export function demoId(group: keyof typeof ID_GROUPS, number: number): string {
  const prefix = String(ID_GROUPS[group]).padStart(3, '0');
  return `00000000-0000-4000-8${prefix}-${String(number).padStart(12, '0')}`;
}

/** Fechas contadas en días de Bogotá desde la visita: negativos ya pasaron, positivos faltan. */
export interface DemoClock {
  day(days: number): string;
  at(days: number, time: string): string;
  endOf(days: number): string;
  /** Momento de hoy, nunca posterior a la visita: la fracción de lo que va del día. */
  earlierToday(fraction: number): string;
}

export function createClock(now: Date): DemoClock {
  const day = (days: number): string =>
    toBogotaDateInput(new Date(now.getTime() + days * MS_PER_DAY));
  const midnight = Date.parse(`${day(0)}T00:00:00-05:00`);
  return {
    day,
    at: (days, time) => toTimestamp(new Date(`${day(days)}T${time}:00-05:00`)),
    endOf: (days) => toTimestamp(new Date(endOfDayBogota(day(days)))),
    earlierToday: (fraction) =>
      toTimestamp(new Date(midnight + (now.getTime() - midnight) * fraction)),
  };
}

/** Filas de un solo evento. Los perfiles son del equipo y van aparte. */
export type EventRows = Omit<DemoRows, 'team_profiles'> & Pick<DemoState, 'photoAssets'>;

interface Answer {
  rsvp: 'accepted' | 'declined';
  source: 'guest' | 'team';
  actor_id: string | null;
  at: string;
}

/** Respuesta que dio la familia desde su invitación. */
export function answered(rsvp: Answer['rsvp'], at: string): Answer {
  return { rsvp, source: 'guest', actor_id: null, at };
}

/** Respuesta que anotó alguien del equipo. */
export function noted(rsvp: Answer['rsvp'], at: string, actor_id: string): Answer {
  return { rsvp, source: 'team', actor_id, at };
}

interface PersonSeed {
  name: string;
  answers: Answer[];
  arrived_at: string | null;
  arrived_by: string | null;
}

/** Una persona con sus respuestas, de la primera a la última. Sin respuestas queda pendiente. */
export function person(name: string, ...answers: Answer[]): PersonSeed {
  return { name, answers, arrived_at: null, arrived_by: null };
}

export function arrived(guest: PersonSeed, arrived_at: string, arrived_by: string): PersonSeed {
  return { ...guest, arrived_at, arrived_by };
}

type InvitationValues = Pick<
  DemoTables['invitations'],
  | 'group_name'
  | 'phone'
  | 'code'
  | 'batch_id'
  | 'created_at'
  | 'whatsapp_sent_at'
  | 'reminder_sent_at'
>;

interface InvitationSeed {
  number: number;
  kind: 'group' | 'individual';
  values: InvitationValues;
  people: PersonSeed[];
}

export function group(
  number: number,
  values: InvitationValues,
  ...people: PersonSeed[]
): InvitationSeed {
  return { number, kind: 'group', values, people };
}

export function individual(
  number: number,
  values: InvitationValues,
  ...answers: Answer[]
): InvitationSeed {
  return { number, kind: 'individual', values, people: [person(values.group_name, ...answers)] };
}

/** El historial sale de las respuestas de cada persona: así siempre termina en la actual. */
export function invitationRows(
  event_id: string,
  seeds: readonly InvitationSeed[]
): Pick<EventRows, 'invitations' | 'guests' | 'rsvp_log'> {
  const rows: Pick<EventRows, 'invitations' | 'guests' | 'rsvp_log'> = {
    invitations: [],
    guests: [],
    rsvp_log: [],
  };
  for (const { number, kind, values, people } of seeds) {
    const invitation_id = demoId('invitation', number);
    rows.invitations.push({
      ...values,
      id: invitation_id,
      event_id,
      kind,
      updated_at: values.reminder_sent_at ?? values.whatsapp_sent_at ?? values.created_at,
    });
    people.forEach(({ name, answers, arrived_at, arrived_by }, sort_order) => {
      const guestNumber = number * 100 + sort_order;
      const guest_id = demoId('guest', guestNumber);
      const current = answers.at(-1);
      rows.guests.push({
        id: guest_id,
        invitation_id,
        event_id,
        full_name: name,
        rsvp: current?.rsvp ?? 'pending',
        rsvp_updated_at: current?.at ?? null,
        sort_order,
        arrived_at,
        arrived_by,
        created_at: values.created_at,
      });
      answers.forEach(({ rsvp, source, actor_id, at }, index) => {
        rows.rsvp_log.push({
          id: demoId('log', guestNumber * 100 + index),
          event_id,
          invitation_id,
          guest_id,
          previous_rsvp: answers[index - 1]?.rsvp ?? 'pending',
          rsvp,
          source,
          actor_id,
          created_at: at,
        });
      });
    });
  }
  return rows;
}

interface GiftSeed {
  number: number;
  name: string;
  kind: 'unique' | 'repeatable' | 'free' | 'suggestion' | 'envelope';
  max_reservations?: number;
  description?: string;
  category?: string;
  /** Número de la invitación que lo apartó y cuándo. */
  reservedBy?: readonly (readonly [invitation: number, at: string])[];
}

export function giftRows(
  event_id: string,
  created_at: string,
  seeds: readonly GiftSeed[]
): Pick<EventRows, 'gifts' | 'gift_reservations'> {
  return {
    gifts: seeds.map(({ number, name, kind, ...gift }, sort_order) => ({
      id: demoId('gift', number),
      event_id,
      name,
      description: gift.description ?? null,
      category: gift.category ?? null,
      kind,
      max_reservations: gift.max_reservations ?? null,
      sort_order,
      created_at,
    })),
    gift_reservations: seeds.flatMap(({ number, kind, reservedBy = [] }) =>
      reservedBy.map(([invitation, at]) => ({
        id: demoId('reservation', number * 100 + invitation),
        gift_id: demoId('gift', number),
        invitation_id: demoId('invitation', invitation),
        event_id,
        is_unique: kind === 'unique',
        created_at: at,
      }))
    ),
  };
}

export function categoryRows(
  event_id: string,
  created_at: string,
  seeds: readonly { number: number; name: string }[]
): Pick<EventRows, 'expense_categories'> {
  return {
    expense_categories: seeds.map(({ number, name }, sort_order) => ({
      id: demoId('category', number),
      event_id,
      name,
      sort_order,
      created_at,
    })),
  };
}

interface PaymentSeed {
  amount_cop: number;
  /** Número del perfil que pagó. */
  by: number;
  daysAgo: number;
}

interface ExpenseSeed {
  number: number;
  /** Número de la categoría. */
  category: number;
  description: string;
  amount_cop: number;
  created_at: string;
  /** Número de la tarea enlazada. */
  task?: number;
  note?: string;
  payments?: readonly PaymentSeed[];
}

export function expenseRows(
  event_id: string,
  clock: DemoClock,
  seeds: readonly ExpenseSeed[]
): Pick<EventRows, 'expenses' | 'expense_payments'> {
  return {
    expenses: seeds.map(({ number, category, task, note, ...expense }) => ({
      id: demoId('expense', number),
      event_id,
      category_id: demoId('category', category),
      task_id: task === undefined ? null : demoId('task', task),
      description: expense.description,
      amount_cop: expense.amount_cop,
      note: note ?? null,
      created_at: expense.created_at,
      updated_at: expense.created_at,
    })),
    expense_payments: seeds.flatMap(({ number, payments = [] }) =>
      payments.map(({ amount_cop, by, daysAgo }, index) => ({
        id: demoId('payment', number * 100 + index),
        expense_id: demoId('expense', number),
        event_id,
        paid_by_profile_id: demoId('profile', by),
        amount_cop,
        paid_on: clock.day(-daysAgo),
        created_at: clock.at(-daysAgo, '18:30'),
      }))
    ),
  };
}

interface TaskSeed {
  number: number;
  title: string;
  /** Días que faltan para la fecha límite. */
  dueIn: number;
  created_at: string;
  done_at?: string;
  /** Número del perfil encargado. */
  assignee?: number;
  note?: string;
}

export function taskRows(
  event_id: string,
  clock: DemoClock,
  seeds: readonly TaskSeed[]
): Pick<EventRows, 'tasks'> {
  return {
    tasks: seeds.map(({ number, title, dueIn, created_at, done_at, assignee, note }) => ({
      id: demoId('task', number),
      event_id,
      title,
      note: note ?? null,
      assignee_profile_id: assignee === undefined ? null : demoId('profile', assignee),
      due_date: clock.day(dueIn),
      done_at: done_at ?? null,
      done_by: done_at === undefined ? null : DEMO_USER_ID,
      created_at,
      updated_at: done_at ?? created_at,
    })),
  };
}

interface PhotoSeed {
  number: number;
  /** Ilustración de `src/assets/themes`, con sus medidas y su peso reales. */
  asset: string;
  width: number;
  height: number;
  size_bytes: number;
  uploaded_by: string;
  created_at: string;
}

export function photoRows(
  event_id: string,
  seeds: readonly PhotoSeed[]
): Pick<EventRows, 'event_photos' | 'photoAssets'> {
  const event_photos = seeds.map((photo) => {
    const id = demoId('photo', photo.number);
    return {
      id,
      event_id,
      uploaded_by: photo.uploaded_by,
      created_at: photo.created_at,
      width: photo.width,
      height: photo.height,
      size_bytes: photo.size_bytes,
      // La miniatura muestra el mismo recurso.
      thumb_size_bytes: photo.size_bytes,
      photo_path: `${event_id}/${id}.jpg`,
      thumb_path: `${event_id}/${id}_thumb.jpg`,
    };
  });
  return {
    event_photos,
    photoAssets: Object.fromEntries(
      seeds.flatMap(({ asset }, index) => [
        [event_photos[index].photo_path, asset],
        [event_photos[index].thumb_path, asset],
      ])
    ),
  };
}
