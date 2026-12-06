import { DestroyRef, Injectable, InjectionToken, inject } from '@angular/core';
import { App } from '@capacitor/app';
import { Capacitor, PluginListenerHandle } from '@capacitor/core';
import { SupabaseService } from '../supabase/supabase.service';

export type RealtimeTable =
  | 'events'
  | 'invitations'
  | 'guests'
  | 'gifts'
  | 'gift_reservations'
  | 'tasks'
  | 'rsvp_log'
  | 'event_photos';

export interface RealtimeWatchOptions {
  /**
   * Solo para avisos de borrado: devuelve true si la fila borrada puede estar en pantalla.
   * Sin esta función, todo borrado recarga.
   */
  isRelevantDelete?: (table: RealtimeTable, id: string) => boolean;
}

const DEBOUNCE_MS = 300;
let channelCounter = 0;

export type AppResumeListener = (
  callback: () => void,
) => Promise<PluginListenerHandle> | null;

export const APP_RESUME_LISTENER = new InjectionToken<AppResumeListener>('APP_RESUME_LISTENER', {
  providedIn: 'root',
  factory: () => (callback) =>
    Capacitor.isNativePlatform() ? App.addListener('resume', callback) : null,
});

@Injectable({ providedIn: 'root' })
export class RealtimeService {
  private readonly supabase = inject(SupabaseService);
  private readonly listenResume = inject(APP_RESUME_LISTENER);

  watch(
    eventId: string,
    tables: RealtimeTable[],
    onChange: () => void,
    destroyRef?: DestroyRef,
    options?: RealtimeWatchOptions,
  ): () => void {
    let resolvedDestroyRef = destroyRef;
    if (!resolvedDestroyRef) {
      try {
        resolvedDestroyRef = inject(DestroyRef, { optional: true }) ?? undefined;
      } catch {
        resolvedDestroyRef = undefined;
      }
    }

    channelCounter += 1;
    const channelName = `event-${eventId}-${channelCounter}-${Date.now()}`;
    const channel = this.supabase.client.channel(channelName);

    let timer: ReturnType<typeof setTimeout> | null = null;
    let cleanedUp = false;
    let hasSubscribedOnce = false;
    let isChannelDown = false;
    let resumeHandle: PluginListenerHandle | null = null;

    const scheduleChange = (): void => {
      if (cleanedUp) {
        return;
      }
      if (timer !== null) {
        clearTimeout(timer);
      }
      timer = setTimeout(() => {
        timer = null;
        if (!cleanedUp) {
          onChange();
        }
      }, DEBOUNCE_MS);
    };

    const handleDelete = (table: RealtimeTable, payload: unknown): void => {
      const id = (payload as { old?: { id?: unknown } } | null | undefined)?.old?.id;
      if (typeof id !== 'string' || id === '') {
        scheduleChange();
        return;
      }
      if (table === 'events') {
        if (id === eventId) {
          scheduleChange();
        }
        return;
      }
      if (options?.isRelevantDelete && !isRelevant(options.isRelevantDelete, table, id)) {
        return;
      }
      scheduleChange();
    };

    for (const table of tables) {
      const filter = table === 'events' ? `id=eq.${eventId}` : `event_id=eq.${eventId}`;
      channel.on('postgres_changes', { event: 'INSERT', schema: 'public', table, filter }, scheduleChange);
      channel.on('postgres_changes', { event: 'UPDATE', schema: 'public', table, filter }, scheduleChange);
      // Realtime no permite filtrar DELETE y con RLS el aviso solo trae el id en payload.old: se descartan
      // los borrados de otros eventos (events) o de filas que la pantalla no tiene (isRelevantDelete).
      // Sin id legible se recarga, porque es mejor recargar de más que dejar la pantalla vieja.
      channel.on(
        'postgres_changes',
        { event: 'DELETE', schema: 'public', table },
        (payload: unknown) => handleDelete(table, payload),
      );
    }

    // Los cambios que ocurren con el canal caído o la app en segundo plano no se reenvían al reconectar.
    channel.subscribe((status) => {
      if (cleanedUp) {
        return;
      }
      if (status === 'SUBSCRIBED') {
        if (!hasSubscribedOnce) {
          hasSubscribedOnce = true;
        } else if (isChannelDown) {
          isChannelDown = false;
          scheduleChange();
        }
      } else if (
        status === 'CHANNEL_ERROR' ||
        status === 'TIMED_OUT' ||
        status === 'CLOSED'
      ) {
        if (hasSubscribedOnce) {
          isChannelDown = true;
        }
      }
    });

    const resumeListener = this.listenResume(() => {
      scheduleChange();
    });
    if (resumeListener) {
      void resumeListener
        .then((handle) => {
          if (cleanedUp) {
            void handle.remove().catch(() => {});
          } else {
            resumeHandle = handle;
          }
        })
        .catch(() => {});
    }

    const handleVisibilityChange = (): void => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        scheduleChange();
      }
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }

    const cleanup = (): void => {
      if (cleanedUp) {
        return;
      }
      cleanedUp = true;
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
      if (resumeHandle !== null) {
        void resumeHandle.remove().catch(() => {});
        resumeHandle = null;
      }
      void this.supabase.client.removeChannel(channel);
    };

    resolvedDestroyRef?.onDestroy(cleanup);

    return cleanup;
  }
}

function isRelevant(
  isRelevantDelete: (table: RealtimeTable, id: string) => boolean,
  table: RealtimeTable,
  id: string,
): boolean {
  try {
    return isRelevantDelete(table, id);
  } catch {
    // Si la pantalla no puede decidir, se recarga: es mejor recargar de más que dejarla vieja.
    return true;
  }
}
