import { getSupabase } from './client';
import type { AdminAnalytics } from './types';

export async function getAdminAnalytics(): Promise<{
  data: AdminAnalytics | null;
  error: string | null;
}> {
  const supabase = getSupabase();
  if (!supabase) return { data: null, error: 'Backend belum dikonfigurasi.' };
  try {
    const { data, error } = await supabase.rpc('get_admin_analytics');
    if (error) {
      console.warn('[backend] get_admin_analytics', error);
      if ((error.message ?? '').includes('not_admin')) {
        return { data: null, error: 'Halaman ini hanya untuk admin.' };
      }
      return { data: null, error: error.message };
    }
    return { data: (data as AdminAnalytics | null) ?? null, error: null };
  } catch (err) {
    console.warn('[backend] get_admin_analytics', err);
    return { data: null, error: 'Analitik admin gagal dimuat.' };
  }
}
