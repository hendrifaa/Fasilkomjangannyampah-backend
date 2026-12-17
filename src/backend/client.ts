import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const rawUrl: unknown = import.meta.env.VITE_SUPABASE_URL;
const rawKey: unknown = import.meta.env.VITE_SUPABASE_ANON_KEY;

const supabaseUrl = typeof rawUrl === 'string' ? rawUrl.trim() : '';
const supabaseAnonKey = typeof rawKey === 'string' ? rawKey.trim() : '';

/** True only when both env vars are present and not placeholder values. */
export const isBackendEnabled: boolean =
  supabaseUrl.length > 0 &&
  supabaseAnonKey.length > 0 &&
  !supabaseUrl.includes('YOUR_PROJECT_REF') &&
  !supabaseAnonKey.includes('YOUR_SUPABASE_ANON_KEY') &&
  supabaseUrl.startsWith('http');

let cachedClient: SupabaseClient | null = null;

/** Null when backend disabled. Memoised singleton otherwise. */
export function getSupabase(): SupabaseClient | null {
  if (!isBackendEnabled) return null;
  if (!cachedClient) {
    cachedClient = createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
  }
  return cachedClient;
}
