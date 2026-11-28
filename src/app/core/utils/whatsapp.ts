import { daysUntil, formatDayMonth, formatLongDate, formatTime } from './dates';
import { InvitationKind } from './invitation-texts';
import { normalizePhone } from './phone';

export interface InvitationMessageParams {
  groupName: string;
  eventName: string;
  startsAt: string | Date;
  rsvpDeadline: string | Date;
  link: string;
  kind?: InvitationKind;
}

export interface ReminderMessageParams {
  groupName: string;
  eventName: string;
  startsAt: string | Date;
  venueName?: string | null;
  venueAddress?: string | null;
  city?: string | null;
  mapUrl?: string | null;
  link: string;
  kind?: InvitationKind;
  now?: Date;
}

function greetingLine(groupName: string): string {
  const trimmedGroup = groupName.trim();
  const match = trimmedGroup.match(/^familia\s+(.+)$/i);
  const saludoName = match ? `familia ${match[1]}` : trimmedGroup;
  return `Hola, ${saludoName}.`;
}

export function eventDateTimeLine(startsAt: string | Date): string {
  const longDate = formatLongDate(startsAt).replace(',', '');
  const capitalizedDate = longDate.charAt(0).toUpperCase() + longDate.slice(1);
  return `${capitalizedDate}, ${formatTime(startsAt)}`;
}

export function invitationMessage({
  groupName,
  eventName,
  startsAt,
  rsvpDeadline,
  link,
  kind = 'group',
}: InvitationMessageParams): string {
  const greeting = greetingLine(groupName);
  const dateTimeLine = eventDateTimeLine(startsAt);
  const deadlineText = formatDayMonth(rsvpDeadline);
  const trimmedEvent = eventName.trim();

  if (kind === 'individual') {
    return (
      `${greeting}\n\n` +
      `Te invitamos al *${trimmedEvent}*\n` +
      `${dateTimeLine}\n\n` +
      `Por favor confirma tu asistencia hasta el ${deadlineText} en este enlace:\n` +
      `${link.trim()}`
    );
  }

  return (
    `${greeting}\n\n` +
    `Los invitamos al *${trimmedEvent}*\n` +
    `${dateTimeLine}\n\n` +
    `Por favor confirmen su asistencia hasta el ${deadlineText} en este enlace:\n` +
    `${link.trim()}`
  );
}

function reminderWhenPhrase(startsAt: string | Date, now: Date): string {
  const days = daysUntil(startsAt, now);
  if (days === 0) {
    return 'hoy es';
  }
  if (days === 1) {
    return 'mañana es';
  }
  if (days === 2) {
    return 'pasado mañana es';
  }
  return 'se acerca';
}

export function reminderMessage({
  groupName,
  eventName,
  startsAt,
  venueName,
  venueAddress,
  city,
  mapUrl,
  link,
  kind = 'group',
  now = new Date(),
}: ReminderMessageParams): string {
  const greeting = greetingLine(groupName);
  const whenText = reminderWhenPhrase(startsAt, now);
  const trimmedEvent = eventName.trim();

  const headerLines = [
    kind === 'individual'
      ? `Te recordamos que ${whenText} el *${trimmedEvent}*`
      : `Les recordamos que ${whenText} el *${trimmedEvent}*`,
    eventDateTimeLine(startsAt),
  ];

  const placeParts = [venueName, venueAddress, city]
    .map((part) => part?.trim() ?? '')
    .filter((part) => part.length > 0);
  if (placeParts.length > 0) {
    headerLines.push(`Lugar: ${placeParts.join(', ')}`);
  }

  const trimmedMapUrl = mapUrl?.trim() ?? '';
  if (trimmedMapUrl.length > 0) {
    headerLines.push(`Cómo llegar: ${trimmedMapUrl}`);
  }

  const linkLine =
    kind === 'individual'
      ? 'En este enlace está tu invitación con el código de entrada:'
      : 'En este enlace está su invitación con el código de entrada:';
  const closingLine = kind === 'individual' ? '¡Te esperamos!' : '¡Los esperamos!';

  return (
    `${greeting}\n\n` +
    `${headerLines.join('\n')}\n\n` +
    `${linkLine}\n` +
    `${link.trim()}\n\n` +
    `${closingLine}`
  );
}

export function whatsappUrl(phone: string | null | undefined, message: string): string | null {
  if (!phone || phone.trim() === '') {
    return null;
  }

  let normalized: string | null;
  try {
    normalized = normalizePhone(phone);
  } catch {
    return null;
  }

  if (!normalized) {
    return null;
  }

  const digits = normalized.replace(/^\+/, '');
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}
