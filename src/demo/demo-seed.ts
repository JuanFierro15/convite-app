import { babyShowerRows } from './demo-seed-baby-shower';
import { birthdayRows } from './demo-seed-birthday';
import { createClock } from './demo-seed-builder';
import { demoTeam, profileRows } from './demo-seed-team';
import type { DemoState } from './state';

export { DEMO_GUEST_CODE } from './demo-seed-baby-shower';

/** Datos que ve quien visita la demo. Todo es inventado y las fechas cuentan desde la visita. */
export function createDemoSeed(now: Date): DemoState {
  const clock = createClock(now);
  const main = babyShowerRows(clock);
  const second = birthdayRows(clock);
  return {
    team: demoTeam(),
    team_profiles: profileRows(clock),
    events: [...main.events, ...second.events],
    event_members: [...main.event_members, ...second.event_members],
    invitation_batches: [...main.invitation_batches, ...second.invitation_batches],
    invitations: [...main.invitations, ...second.invitations],
    guests: [...main.guests, ...second.guests],
    rsvp_log: [...main.rsvp_log, ...second.rsvp_log],
    gifts: [...main.gifts, ...second.gifts],
    gift_reservations: [...main.gift_reservations, ...second.gift_reservations],
    event_budgets: [...main.event_budgets, ...second.event_budgets],
    expense_categories: [...main.expense_categories, ...second.expense_categories],
    expenses: [...main.expenses, ...second.expenses],
    expense_payments: [...main.expense_payments, ...second.expense_payments],
    tasks: [...main.tasks, ...second.tasks],
    event_photos: [...main.event_photos, ...second.event_photos],
    photoAssets: { ...main.photoAssets, ...second.photoAssets },
  };
}
