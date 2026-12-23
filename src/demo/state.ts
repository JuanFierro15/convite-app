import type { Tables } from '../app/core/supabase/database.types';

/** `display_name` todavía no está en database.types.ts. */
export type EventMemberRow = Tables<'event_members'> & { display_name: string | null };

/** `event_photos` todavía no está en database.types.ts. */
export interface EventPhotoRow {
  id: string;
  event_id: string;
  uploaded_by: string | null;
  created_at: string;
  width: number;
  height: number;
  size_bytes: number;
  thumb_size_bytes: number;
  photo_path: string;
  thumb_path: string;
}

export interface DemoTables {
  events: Tables<'events'>;
  event_members: EventMemberRow;
  team_profiles: Tables<'team_profiles'>;
  invitation_batches: Tables<'invitation_batches'>;
  invitations: Tables<'invitations'>;
  guests: Tables<'guests'>;
  gifts: Tables<'gifts'>;
  gift_reservations: Tables<'gift_reservations'>;
  rsvp_log: Tables<'rsvp_log'>;
  event_budgets: Tables<'event_budgets'>;
  expense_categories: Tables<'expense_categories'>;
  expenses: Tables<'expenses'>;
  expense_payments: Tables<'expense_payments'>;
  tasks: Tables<'tasks'>;
  event_photos: EventPhotoRow;
}

export type TableName = keyof DemoTables;

export type DemoRows = { [T in TableName]: DemoTables[T][] };

export interface DemoTeamMember {
  user_id: string;
  role: 'owner' | 'helper';
}

/** Equipo del que el usuario de la demo es propietario. */
export interface DemoTeam {
  id: string;
  members: DemoTeamMember[];
}

export interface DemoState extends DemoRows {
  team: DemoTeam;
  /** Ruta de la foto en el almacenamiento (`photo_path` o `thumb_path`) y el recurso que muestra. */
  photoAssets: Record<string, string>;
}

export interface DemoChange {
  table: TableName;
  type: 'INSERT' | 'UPDATE' | 'DELETE';
  /** En `event_budgets` es el evento y en `event_members` la persona: esas tablas no tienen `id`. */
  id: string;
  /** Nulo en `team_profiles`, que es del equipo y no de un evento. */
  eventId: string | null;
}
