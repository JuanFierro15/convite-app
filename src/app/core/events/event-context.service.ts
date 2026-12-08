import { Injectable, computed, inject, signal } from '@angular/core';
import { AuthService } from '../auth/auth.service';
import { LOAD_ERROR_MESSAGE, toUserError } from '../data/errors';
import { EventRole, EventRow } from '../models/events';
import { InvitationBatchRow } from '../models/invitation-batches';
import { SupabaseService } from '../supabase/supabase.service';
import { ThemeService } from '../theme/theme.service';
import { sortBatches } from '../utils/invitation-batches';

interface PendingLoad {
  ticket: number;
  eventId: string;
  promise: Promise<void>;
}

@Injectable({ providedIn: 'root' })
export class EventContextService {
  private readonly supabase = inject(SupabaseService);
  private readonly auth = inject(AuthService);
  private readonly theme = inject(ThemeService);

  private readonly eventSignal = signal<EventRow | null>(null);
  private readonly roleSignal = signal<EventRole | null>(null);
  private readonly batchesSignal = signal<InvitationBatchRow[]>([]);
  private readonly loadingSignal = signal<boolean>(false);
  private readonly errorSignal = signal<string | null>(null);

  readonly event = this.eventSignal.asReadonly();
  readonly role = this.roleSignal.asReadonly();
  readonly batches = this.batchesSignal.asReadonly();
  readonly loading = this.loadingSignal.asReadonly();
  readonly error = this.errorSignal.asReadonly();

  readonly isOwner = computed<boolean>(() => this.roleSignal() === 'owner');

  private ticket = 0;
  private settledTicket = 0;
  private pending: PendingLoad | null = null;

  load(eventId: string, options?: { force?: boolean }): Promise<void> {
    if (!options?.force) {
      if (this.pending === null) {
        if (
          this.eventSignal()?.id === eventId &&
          this.roleSignal() !== null &&
          this.errorSignal() === null
        ) {
          return Promise.resolve();
        }
      } else if (this.pending.eventId === eventId) {
        return this.pending.promise;
      }
    }

    const ticket = ++this.ticket;
    this.loadingSignal.set(true);
    this.errorSignal.set(null);
    const promise = this.runLoad(eventId, ticket);
    // runLoad puede terminar antes del primer await (un fallo que lanza de una vez);
    // en ese caso no queda como carga en curso.
    if (this.settledTicket !== ticket) {
      this.pending = { ticket, eventId, promise };
    }
    return promise;
  }

  setBatches(rows: readonly InvitationBatchRow[]): void {
    this.batchesSignal.set(sortBatches(rows));
  }

  clear(): void {
    this.ticket += 1;
    this.pending = null;
    this.eventSignal.set(null);
    this.roleSignal.set(null);
    this.batchesSignal.set([]);
    this.loadingSignal.set(false);
    this.errorSignal.set(null);
  }

  private async runLoad(eventId: string, ticket: number): Promise<void> {
    try {
      const userId =
        this.auth.user()?.id ??
        (await this.supabase.client.auth.getSession()).data.session?.user.id ??
        null;

      if (ticket !== this.ticket) {
        await this.waitForReplacement();
        return;
      }

      if (!userId) {
        this.applyEmpty();
        return;
      }

      const [eventResult, memberResult, batchesResult] = await Promise.all([
        this.supabase.client.from('events').select('*').eq('id', eventId).maybeSingle(),
        this.supabase.client
          .from('event_members')
          .select('role')
          .eq('event_id', eventId)
          .eq('user_id', userId)
          .maybeSingle(),
        this.supabase.client.from('invitation_batches').select('*').eq('event_id', eventId),
      ]);

      if (ticket !== this.ticket) {
        await this.waitForReplacement();
        return;
      }

      if (eventResult.error || memberResult.error || batchesResult.error) {
        this.failLoad(eventId, eventResult.error ?? memberResult.error ?? batchesResult.error);
        return;
      }

      const eventData = eventResult.data;
      const roleData =
        (memberResult.data?.role as EventRole | undefined) ??
        (eventData && eventData.created_by === userId ? 'owner' : null);

      if (!eventData || !roleData) {
        this.applyEmpty();
        return;
      }

      this.eventSignal.set(eventData);
      this.roleSignal.set(roleData);
      this.batchesSignal.set(sortBatches(batchesResult.data ?? []));
      this.theme.apply(eventData.theme_id);
    } catch (err) {
      if (ticket !== this.ticket) {
        await this.waitForReplacement();
        return;
      }
      this.failLoad(eventId, err);
    } finally {
      if (ticket === this.ticket) {
        this.settledTicket = ticket;
        this.pending = null;
        this.loadingSignal.set(false);
      }
    }
  }

  private failLoad(eventId: string, err: unknown): void {
    const message = toUserError(err, LOAD_ERROR_MESSAGE).message;
    // Una recarga fallida del evento que ya se muestra conserva sus datos.
    if (this.eventSignal()?.id !== eventId) {
      this.applyEmpty();
    }
    this.errorSignal.set(message);
  }

  private async waitForReplacement(): Promise<void> {
    const pending = this.pending;
    if (pending !== null) {
      await pending.promise;
    }
  }

  private applyEmpty(): void {
    this.eventSignal.set(null);
    this.roleSignal.set(null);
    this.batchesSignal.set([]);
  }
}
