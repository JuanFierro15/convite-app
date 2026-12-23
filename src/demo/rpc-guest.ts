import { deleteRows, updateRows } from './engine';
import { raised } from './errors';
import { sortRows } from './rest';
import { Rpc, defineRpc, nullable, text, uuid } from './rpc-params';
import type { DemoState, DemoTables } from './state';
import { Transaction, addRow } from './transaction';
import { instant, toTimestamp } from './values';

interface GuestAccess {
  invitation: DemoTables['invitations'];
  event: DemoTables['events'];
}

/** El código se acepta en minúsculas y con guiones o espacios. */
function findAccess(state: DemoState, typedCode: string): GuestAccess | null {
  const code = typedCode.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  const invitation = state.invitations.find((item) => item.code === code);
  if (!invitation) {
    return null;
  }
  const event = state.events.find((item) => item.id === invitation.event_id);
  return { invitation, event: event as DemoTables['events'] };
}

/**
 * En la base, las funciones de regalos también rechazan a un ayudante con sesión (`not_allowed`).
 * El usuario de la demo es propietario de todos los eventos, así que ese caso no existe aquí.
 */
function requireAccess(state: DemoState, code: string): GuestAccess {
  const access = findAccess(state, code);
  if (!access) {
    throw raised('invalid_code');
  }
  return access;
}

/** La fecha de la tanda manda sobre la del evento, sea anterior o posterior. */
function deadlineFor(state: DemoState, { invitation, event }: GuestAccess): string {
  const batch = state.invitation_batches.find((item) => item.id === invitation.batch_id);
  return batch?.rsvp_deadline ?? event.rsvp_deadline;
}

function giftsAreOpen(tx: Transaction, event: DemoTables['events']): boolean {
  return tx.now.getTime() < instant(event.starts_at);
}

function invitationView(tx: Transaction, access: GuestAccess): unknown {
  const { invitation, event } = access;
  const deadline = deadlineFor(tx.state, access);
  const guests = tx.state.guests.filter((guest) => guest.invitation_id === invitation.id);
  return {
    invitation: {
      id: invitation.id,
      group_name: invitation.group_name,
      code: invitation.code,
      kind: invitation.kind,
    },
    event: {
      name: event.name,
      theme_id: event.theme_id,
      event_type: event.event_type,
      honoree_name: event.honoree_name,
      starts_at: event.starts_at,
      venue_name: event.venue_name,
      venue_address: event.venue_address,
      city: event.city,
      map_url: event.map_url,
      welcome_message: event.welcome_message,
      rsvp_deadline: deadline,
    },
    guests: sortRows('guests', guests, 'sort_order.asc,created_at.asc').map(
      ({ id, full_name, rsvp }) => ({ id, full_name, rsvp }),
    ),
    can_respond: tx.now.getTime() <= instant(deadline),
    gifts_open: giftsAreOpen(tx, event),
  };
}

/** Tipos que se pueden apartar, en el orden en que los ve el invitado. */
const RESERVABLE_KINDS = ['repeatable', 'free', 'unique'];

/** Las sugerencias y la lluvia de sobres van juntas al final. */
function kindOrder({ kind }: DemoTables['gifts']): number {
  const position = RESERVABLE_KINDS.indexOf(kind);
  return position === -1 ? RESERVABLE_KINDS.length : position;
}

function reservationsOf(state: DemoState, giftId: string): DemoTables['gift_reservations'][] {
  return state.gift_reservations.filter((reservation) => reservation.gift_id === giftId);
}

/** Dice si un regalo está apartado, nunca por quién. */
function giftsView({ state }: Transaction, { invitation }: GuestAccess): unknown {
  const gifts = state.gifts.filter((gift) => gift.event_id === invitation.event_id);
  return sortRows('gifts', gifts, 'sort_order.asc,name.asc,id.asc')
    .sort((a, b) => kindOrder(a) - kindOrder(b))
    .map((gift) => {
      const reservations = reservationsOf(state, gift.id);
      const isMine = (item: DemoTables['gift_reservations']) =>
        item.invitation_id === invitation.id;
      // Un repetible siempre tiene máximo, y los demás tipos nunca.
      const remaining =
        gift.max_reservations === null
          ? null
          : Math.max(gift.max_reservations - reservations.length, 0);
      return {
        id: gift.id,
        name: gift.name,
        description: gift.description,
        category: gift.category,
        kind: gift.kind,
        max_reservations: gift.max_reservations,
        reserved_by_me: reservations.some(isMine),
        taken: gift.kind === 'unique' && reservations.some((item) => !isMine(item)),
        remaining,
        full: remaining === 0,
      };
    });
}

function setRsvp(
  tx: Transaction,
  { p_code, p_guest_id, p_rsvp }: { p_code: string; p_guest_id: string; p_rsvp: string | null },
): unknown {
  const access = requireAccess(tx.state, p_code);
  const isGuest = (guest: DemoTables['guests']) =>
    guest.id === p_guest_id && guest.invitation_id === access.invitation.id;
  if (!tx.state.guests.some(isGuest)) {
    throw raised('guest_not_in_invitation');
  }
  if (tx.now.getTime() > instant(deadlineFor(tx.state, access))) {
    throw raised('deadline_passed');
  }
  if (p_rsvp !== 'accepted' && p_rsvp !== 'declined') {
    throw raised('invalid_value');
  }
  tx.rsvpSource = 'guest';
  updateRows(tx, 'guests', isGuest, { rsvp: p_rsvp });
  return invitationView(tx, access);
}

interface GiftArgs {
  p_code: string;
  p_gift_id: string;
}

function reserveGift(tx: Transaction, { p_code, p_gift_id }: GiftArgs): unknown {
  const access = requireAccess(tx.state, p_code);
  const { invitation, event } = access;
  const gift = tx.state.gifts.find((item) => item.id === p_gift_id && item.event_id === event.id);
  if (!gift) {
    throw raised('gift_not_found');
  }
  if (!RESERVABLE_KINDS.includes(gift.kind)) {
    throw raised('gift_not_reservable');
  }
  if (!giftsAreOpen(tx, event)) {
    throw raised('gifts_closed');
  }
  const reservations = reservationsOf(tx.state, gift.id);
  if (reservations.some((item) => item.invitation_id === invitation.id)) {
    return giftsView(tx, access);
  }
  if (gift.max_reservations !== null && reservations.length >= gift.max_reservations) {
    throw raised('gift_full');
  }
  const isUnique = gift.kind === 'unique';
  if (isUnique && reservations.length > 0) {
    throw raised('already_reserved');
  }
  addRow(tx, 'gift_reservations', {
    id: crypto.randomUUID(),
    gift_id: gift.id,
    invitation_id: invitation.id,
    event_id: event.id,
    is_unique: isUnique,
    created_at: toTimestamp(tx.now),
  });
  return giftsView(tx, access);
}

function releaseGift(tx: Transaction, { p_code, p_gift_id }: GiftArgs): unknown {
  const access = requireAccess(tx.state, p_code);
  const isMine = (item: DemoTables['gift_reservations']) =>
    item.gift_id === p_gift_id && item.invitation_id === access.invitation.id;
  if (!tx.state.gift_reservations.some(isMine)) {
    throw raised('not_reserved_by_you');
  }
  if (!giftsAreOpen(tx, access.event)) {
    throw raised('gifts_closed');
  }
  deleteRows(tx, 'gift_reservations', isMine);
  return giftsView(tx, access);
}

const BY_CODE = { p_code: text };
const BY_GIFT = { p_code: text, p_gift_id: uuid };

export const GUEST_RPCS = {
  get_invitation: defineRpc({
    params: BY_CODE,
    forTeam: false,
    readOnly: true,
    run: (tx, { p_code }) => {
      const access = findAccess(tx.state, p_code);
      return access && invitationView(tx, access);
    },
  }),
  set_rsvp: defineRpc({
    params: { p_code: text, p_guest_id: uuid, p_rsvp: nullable(text) },
    forTeam: false,
    readOnly: false,
    run: setRsvp,
  }),
  get_gifts: defineRpc({
    params: BY_CODE,
    forTeam: false,
    readOnly: true,
    run: (tx, { p_code }) => giftsView(tx, requireAccess(tx.state, p_code)),
  }),
  reserve_gift: defineRpc({ params: BY_GIFT, forTeam: false, readOnly: false, run: reserveGift }),
  release_gift: defineRpc({ params: BY_GIFT, forTeam: false, readOnly: false, run: releaseGift }),
} satisfies Record<string, Rpc>;
