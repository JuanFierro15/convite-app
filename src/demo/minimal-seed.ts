import { toBogotaDateInput } from '../app/core/utils/dates';
import { DEMO_USER_ID } from './identity';
import type { DemoState, DemoTables } from './state';
import { toTimestamp } from './values';

const MS_PER_DAY = 86_400_000;

function id(group: number, position: number): string {
  return `00000000-0000-4000-8${String(group).padStart(3, '0')}-${String(position).padStart(12, '0')}`;
}

export const MINIMAL_IDS = {
  team: id(1, 1),
  otherTeam: id(1, 2),
  helper: id(2, 1),
  /** Evento con datos en todas las tablas. */
  event: id(3, 1),
  /** Segundo evento, con lo justo para comprobar que no se mezclan. */
  otherEvent: id(3, 2),
  profile: { payer: id(4, 1), assignee: id(4, 2), free: id(4, 3), archived: id(4, 4), foreign: id(4, 5) },
  batch: { used: id(5, 1), empty: id(5, 2) },
  invitation: { group: id(6, 1), individual: id(6, 2), otherEvent: id(6, 3) },
  guest: { pending: id(7, 1), arrived: id(7, 2), declined: id(7, 3), otherEvent: id(7, 4) },
  gift: { unique: id(8, 1), repeatable: id(8, 2), free: id(8, 3), suggestion: id(8, 4) },
  reservation: { unique: id(9, 1), repeatableGroup: id(9, 2), repeatableIndividual: id(9, 3) },
  category: { decoration: id(10, 1), food: id(10, 2), empty: id(10, 3), otherEvent: id(10, 4) },
  expense: { paid: id(11, 1), unpaid: id(11, 2) },
  payment: { first: id(12, 1), second: id(12, 2) },
  task: { withExpense: id(13, 1), done: id(13, 2) },
  photo: { older: id(14, 1), newer: id(14, 2) },
  log: { arrived: id(15, 1), declined: id(15, 2) },
} as const;

/** Juego de datos pequeño para las pruebas. Las fechas cuentan desde el momento de la siembra. */
export function createMinimalSeed(now: Date): DemoState {
  const ids = MINIMAL_IDS;
  const at = (days: number): string => toTimestamp(new Date(now.getTime() + days * MS_PER_DAY));
  const day = (days: number): string =>
    toBogotaDateInput(new Date(now.getTime() + days * MS_PER_DAY));

  const event = (
    eventId: string,
    values: Pick<DemoTables['events'], 'name' | 'event_type' | 'theme_id' | 'starts_at' | 'rsvp_deadline'>,
  ): DemoTables['events'] => ({
    ...values,
    id: eventId,
    honoree_name: null,
    venue_name: 'Salón de ejemplo',
    venue_address: 'Calle 1 # 2-3',
    city: 'Neiva',
    map_url: null,
    welcome_message: null,
    team_id: ids.team,
    created_by: DEMO_USER_ID,
    created_at: at(-10),
    updated_at: at(-10),
  });

  const profile = (
    profileId: string,
    name: string,
    sort_order: number,
    values: Partial<DemoTables['team_profiles']> = {},
  ): DemoTables['team_profiles'] => ({
    id: profileId,
    team_id: ids.team,
    name,
    sort_order,
    archived_at: null,
    created_at: at(-10),
    ...values,
  });

  const invitation = (
    invitationId: string,
    values: Pick<DemoTables['invitations'], 'event_id' | 'group_name' | 'kind' | 'phone' | 'code' | 'batch_id'>,
  ): DemoTables['invitations'] => ({
    ...values,
    id: invitationId,
    whatsapp_sent_at: null,
    reminder_sent_at: null,
    created_at: at(-9),
    updated_at: at(-9),
  });

  const guest = (
    guestId: string,
    invitation_id: string,
    full_name: string,
    values: Partial<DemoTables['guests']> = {},
  ): DemoTables['guests'] => ({
    id: guestId,
    invitation_id,
    event_id: ids.event,
    full_name,
    rsvp: 'pending',
    rsvp_updated_at: null,
    sort_order: 0,
    arrived_at: null,
    arrived_by: null,
    created_at: at(-9),
    ...values,
  });

  const gift = (
    giftId: string,
    name: string,
    kind: string,
    max_reservations: number | null = null,
  ): DemoTables['gifts'] => ({
    id: giftId,
    event_id: ids.event,
    name,
    description: null,
    category: null,
    kind,
    max_reservations,
    sort_order: 0,
    created_at: at(-8),
  });

  const reservation = (
    reservationId: string,
    gift_id: string,
    invitation_id: string,
    createdDaysAgo: number,
  ): DemoTables['gift_reservations'] => ({
    id: reservationId,
    gift_id,
    invitation_id,
    event_id: ids.event,
    is_unique: gift_id === ids.gift.unique,
    created_at: at(-createdDaysAgo),
  });

  const category = (
    categoryId: string,
    event_id: string,
    name: string,
    sort_order: number,
  ): DemoTables['expense_categories'] => ({
    id: categoryId,
    event_id,
    name,
    sort_order,
    created_at: at(-8),
  });

  const photo = (photoId: string, createdDaysAgo: number): DemoTables['event_photos'] => ({
    id: photoId,
    event_id: ids.event,
    uploaded_by: DEMO_USER_ID,
    created_at: at(-createdDaysAgo),
    width: 1200,
    height: 800,
    size_bytes: 90_000,
    thumb_size_bytes: 30_000,
    photo_path: `${ids.event}/${photoId}.jpg`,
    thumb_path: `${ids.event}/${photoId}_thumb.jpg`,
  });

  const photos = [photo(ids.photo.older, 3), photo(ids.photo.newer, 2)];

  return {
    team: {
      id: ids.team,
      members: [
        { user_id: DEMO_USER_ID, role: 'owner' },
        { user_id: ids.helper, role: 'helper' },
      ],
    },
    events: [
      event(ids.otherEvent, {
        name: 'Cumpleaños de ejemplo',
        event_type: 'birthday',
        theme_id: 'baby-shower',
        starts_at: at(60),
        rsvp_deadline: at(50),
      }),
      event(ids.event, {
        name: 'Baby shower de ejemplo',
        event_type: 'baby_shower',
        theme_id: 'honey-bee',
        starts_at: at(30),
        rsvp_deadline: at(20),
      }),
    ],
    event_members: [
      { event_id: ids.event, user_id: DEMO_USER_ID, role: 'owner', display_name: 'Organizador Ejemplo' },
      { event_id: ids.event, user_id: ids.helper, role: 'helper', display_name: 'Ayudante Ejemplo' },
      { event_id: ids.otherEvent, user_id: DEMO_USER_ID, role: 'owner', display_name: null },
    ],
    team_profiles: [
      profile(ids.profile.free, 'Perfil Libre', 2),
      profile(ids.profile.assignee, 'Perfil Dos', 1),
      profile(ids.profile.payer, 'Perfil Uno', 0),
      profile(ids.profile.archived, 'Perfil Archivado', 3, { archived_at: at(-1) }),
      profile(ids.profile.foreign, 'Perfil Ajeno', 0, { team_id: ids.otherTeam }),
    ],
    invitation_batches: [
      {
        id: ids.batch.used,
        event_id: ids.event,
        name: 'Segunda tanda',
        rsvp_deadline: at(25),
        created_at: at(-7),
      },
      {
        id: ids.batch.empty,
        event_id: ids.event,
        name: 'Tercera tanda',
        rsvp_deadline: at(26),
        created_at: at(-6),
      },
    ],
    invitations: [
      invitation(ids.invitation.individual, {
        event_id: ids.event,
        group_name: 'Persona Ejemplo',
        kind: 'individual',
        phone: '+573000000002',
        code: 'BBBBBBBBB2',
        batch_id: ids.batch.used,
      }),
      invitation(ids.invitation.group, {
        event_id: ids.event,
        group_name: 'Familia Ejemplo',
        kind: 'group',
        phone: '+573000000001',
        code: 'AAAAAAAAA2',
        batch_id: null,
      }),
      invitation(ids.invitation.otherEvent, {
        event_id: ids.otherEvent,
        group_name: 'Familia Aparte',
        kind: 'group',
        phone: '+573000000001',
        code: 'CCCCCCCCC2',
        batch_id: null,
      }),
    ],
    guests: [
      guest(ids.guest.arrived, ids.invitation.group, 'Invitado Dos', {
        rsvp: 'accepted',
        rsvp_updated_at: at(-5),
        sort_order: 1,
        arrived_at: at(-1),
        arrived_by: ids.helper,
      }),
      guest(ids.guest.pending, ids.invitation.group, 'Invitado Uno'),
      guest(ids.guest.declined, ids.invitation.individual, 'Persona Ejemplo', {
        rsvp: 'declined',
        rsvp_updated_at: at(-4),
      }),
      guest(ids.guest.otherEvent, ids.invitation.otherEvent, 'Invitado Aparte', {
        event_id: ids.otherEvent,
      }),
    ],
    gifts: [
      gift(ids.gift.unique, 'Regalo Único', 'unique'),
      gift(ids.gift.repeatable, 'Regalo Repetible', 'repeatable', 3),
      gift(ids.gift.free, 'Regalo Abierto', 'free'),
      gift(ids.gift.suggestion, 'Regalo Sugerido', 'suggestion'),
    ],
    gift_reservations: [
      reservation(ids.reservation.unique, ids.gift.unique, ids.invitation.group, 4),
      reservation(ids.reservation.repeatableIndividual, ids.gift.repeatable, ids.invitation.individual, 2),
      reservation(ids.reservation.repeatableGroup, ids.gift.repeatable, ids.invitation.group, 3),
    ],
    rsvp_log: [
      {
        id: ids.log.arrived,
        event_id: ids.event,
        invitation_id: ids.invitation.group,
        guest_id: ids.guest.arrived,
        previous_rsvp: 'pending',
        rsvp: 'accepted',
        source: 'guest',
        actor_id: null,
        created_at: at(-5),
      },
      {
        id: ids.log.declined,
        event_id: ids.event,
        invitation_id: ids.invitation.individual,
        guest_id: ids.guest.declined,
        previous_rsvp: 'pending',
        rsvp: 'declined',
        source: 'guest',
        actor_id: null,
        created_at: at(-4),
      },
    ],
    event_budgets: [{ event_id: ids.event, budget_cop: 2_000_000 }],
    expense_categories: [
      category(ids.category.food, ids.event, 'Comida y bebidas', 1),
      category(ids.category.empty, ids.event, 'Otros', 2),
      category(ids.category.decoration, ids.event, 'Decoración', 0),
      category(ids.category.otherEvent, ids.otherEvent, 'Decoración', 0),
    ],
    expenses: [
      {
        id: ids.expense.paid,
        event_id: ids.event,
        category_id: ids.category.decoration,
        task_id: ids.task.withExpense,
        description: 'Globos de ejemplo',
        amount_cop: 500_000,
        note: null,
        created_at: at(-6),
        updated_at: at(-6),
      },
      {
        id: ids.expense.unpaid,
        event_id: ids.event,
        category_id: ids.category.food,
        task_id: null,
        description: 'Pasabocas de ejemplo',
        amount_cop: 300_000,
        note: 'Nota de ejemplo',
        created_at: at(-5),
        updated_at: at(-5),
      },
    ],
    expense_payments: [
      {
        id: ids.payment.second,
        expense_id: ids.expense.paid,
        event_id: ids.event,
        paid_by_profile_id: ids.profile.payer,
        amount_cop: 50_000,
        paid_on: day(-1),
        created_at: at(-1),
      },
      {
        id: ids.payment.first,
        expense_id: ids.expense.paid,
        event_id: ids.event,
        paid_by_profile_id: ids.profile.payer,
        amount_cop: 150_000,
        paid_on: day(-2),
        created_at: at(-2),
      },
    ],
    tasks: [
      {
        id: ids.task.withExpense,
        event_id: ids.event,
        title: 'Comprar los globos',
        note: null,
        assignee_profile_id: ids.profile.assignee,
        due_date: day(10),
        done_at: null,
        done_by: null,
        created_at: at(-6),
        updated_at: at(-6),
      },
      {
        id: ids.task.done,
        event_id: ids.event,
        title: 'Reservar el salón',
        note: null,
        assignee_profile_id: null,
        due_date: day(-2),
        done_at: at(-3),
        done_by: DEMO_USER_ID,
        created_at: at(-7),
        updated_at: at(-3),
      },
    ],
    event_photos: photos,
    photoAssets: {
      [photos[0].photo_path]: '/assets/themes/honey-bee/hero-cover.webp',
      [photos[0].thumb_path]: '/assets/themes/honey-bee/hero-cover.webp',
      [photos[1].photo_path]: '/assets/themes/baby-shower/hero-cover.webp',
      [photos[1].thumb_path]: '/assets/themes/baby-shower/hero-cover.webp',
    },
  };
}
