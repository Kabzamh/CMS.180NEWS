// Authentication always uses the real, project-validated Supabase client.
import { type SupabaseClient } from '@supabase/supabase-js';
import { newsroomClient } from './newsroomReal';

// Lazy initialisation: do NOT call newsroomClient() at module top level.
// Calling it here would throw at import time when VITE_SUPABASE_URL /
// VITE_SUPABASE_ANON_KEY are not set, which causes import('./App') to reject
// and the "Newsroom connection unavailable" fallback to render. The client
// is created lazily on first access so the app module always loads.
let _client: SupabaseClient | null = null;
function getClient(): SupabaseClient {
  if (!_client) _client = newsroomClient();
  return _client;
}

export default new Proxy({} as SupabaseClient, {
  get(_target, prop) {
    const client = getClient() as unknown as Record<string, unknown>;
    const value = client[prop as string];
    return typeof value === 'function' ? value.bind(client) : value;
  },
});
