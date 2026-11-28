import { daysUntil } from './dates';
import { normalizeRsvp } from './invitation-status';

export interface ReminderCandidate {
  phone: string | null;
  guests: readonly { rsvp: string }[];
}

export function isConfirmedInvitation(
  invitation: Pick<ReminderCandidate, 'guests'>,
): boolean {
  return invitation.guests.some((guest) => normalizeRsvp(guest.rsvp) === 'accepted');
}

export function isReminderRecipient(invitation: ReminderCandidate): boolean {
  return (
    invitation.phone !== null &&
    invitation.phone.trim() !== '' &&
    isConfirmedInvitation(invitation)
  );
}

export function reminderWindowOpen(
  startsAt: string | Date,
  now: Date = new Date(),
): boolean {
  const days = daysUntil(startsAt, now);
  return days === 0 || days === 1;
}
