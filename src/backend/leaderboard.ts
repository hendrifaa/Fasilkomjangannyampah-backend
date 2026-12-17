import { getSupabase } from './client';
import type { LeaderboardRow } from './types';

export type LeaderboardPeriod = 'all' | 'week' | 'day';

export async function getLeaderboard(
  period: LeaderboardPeriod,
): Promise<{ data: LeaderboardRow[] | null; error: string | null }> {
  const supabase = getSupabase();
  if (!supabase) return { data: null, error: 'Backend belum dikonfigurasi.' };
  try {
    const { data, error } = await supabase.rpc('get_leaderboard', {
      p_period: period,
    });
    if (error) {
      console.warn('[backend] get_leaderboard', error);
      return { data: null, error: error.message };
    }
    return { data: (data as LeaderboardRow[] | null) ?? [], error: null };
  } catch (err) {
    console.warn('[backend] get_leaderboard', err);
    return { data: null, error: 'Papan peringkat gagal dimuat.' };
  }
}
