import { getSupabase } from './client';
import type { PlayerStats } from './types';

export async function getPlayerStats(
  userId: string,
): Promise<{ data: PlayerStats | null; error: string | null }> {
  const supabase = getSupabase();
  if (!supabase) return { data: null, error: 'Backend belum dikonfigurasi.' };
  try {
    const { data, error } = await supabase.rpc('get_player_stats', {
      p_user_id: userId,
    });
    if (error) {
      console.warn('[backend] get_player_stats', error);
      return { data: null, error: error.message };
    }
    return { data: (data as PlayerStats | null) ?? null, error: null };
  } catch (err) {
    console.warn('[backend] get_player_stats', err);
    return { data: null, error: 'Statistik pemain gagal dimuat.' };
  }
}
