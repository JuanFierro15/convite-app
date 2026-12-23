import { Injectable, inject } from '@angular/core';
import { RealtimeChannel, SupabaseClient, createClient } from '@supabase/supabase-js';
import type { Database } from '../../app/core/supabase/database.types';
import type { DemoServer } from '../server';
import { DemoChannel } from './demo-channel';
import { DEMO_SERVER } from './demo-runtime';
import { environment } from './environment.demo';

function createDemoClient(server: DemoServer): SupabaseClient<Database> {
  const client = createClient<Database>(
    environment.supabaseUrl,
    environment.supabasePublishableKey,
    {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
      },
      global: { fetch: server.fetch },
    },
  );
  client.channel = () => new DemoChannel(server) as unknown as RealtimeChannel;
  client.removeChannel = async (channel) => {
    (channel as unknown as DemoChannel).close();
    return 'ok';
  };
  return client;
}

/** Ocupa el lugar del `SupabaseService` de la app en la compilación `demo`. */
@Injectable({ providedIn: 'root' })
export class SupabaseService {
  readonly client: SupabaseClient<Database> = createDemoClient(inject(DEMO_SERVER));
}
