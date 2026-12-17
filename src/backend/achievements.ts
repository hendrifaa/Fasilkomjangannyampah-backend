import { getSupabase } from './client';
import type { Achievement, UserAchievement } from './types';

export async function listAchievements(): Promise<{
  data: Achievement[] | null;
  error: string | null;
}> {
  const supabase = getSupabase();
  if (!supabase) return { data: null, error: 'Backend belum dikonfigurasi.' };
  try {
    const { data, error } = await supabase.from('achievements').select('*').order('id');
    if (error) {
      console.warn('[backend] listAchievements', error);
      return { data: null, error: error.message };
    }
    return { data: (data as Achievement[] | null) ?? [], error: null };
  } catch (err) {
    console.warn('[backend] listAchievements', err);
    return { data: null, error: 'Daftar pencapaian gagal dimuat.' };
  }
}

export async function listUserAchievements(
  userId: string,
): Promise<{ data: UserAchievement[] | null; error: string | null }> {
  const supabase = getSupabase();
  if (!supabase) return { data: null, error: 'Backend belum dikonfigurasi.' };
  try {
    const { data, error } = await supabase
      .from('user_achievements')
      .select('*')
      .eq('user_id', userId)
      .order('earned_at', { ascending: false });
    if (error) {
      console.warn('[backend] listUserAchievements', error);
      return { data: null, error: error.message };
    }
    return { data: (data as UserAchievement[] | null) ?? [], error: null };
  } catch (err) {
    console.warn('[backend] listUserAchievements', err);
    return { data: null, error: 'Pencapaian pemain gagal dimuat.' };
  }
}
