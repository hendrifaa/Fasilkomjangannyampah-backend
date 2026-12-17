import { getSupabase } from './client';
import type { CompletionResult, CompletionStats } from './types';

/** Completes the session server-side; the RPC recomputes and stores the official result. */
export async function completeSession(
  sessionId: string,
  stats: CompletionStats,
): Promise<{ data: CompletionResult | null; error: string | null }> {
  const supabase = getSupabase();
  if (!supabase) return { data: null, error: 'Backend belum dikonfigurasi.' };
  try {
    const { data, error } = await supabase.rpc('complete_game_session', {
      p_session_id: sessionId,
      p_stats: stats,
    });
    if (error) {
      console.warn('[backend] complete_game_session', error);
      return { data: null, error: error.message };
    }
    return { data: (data as CompletionResult | null) ?? null, error: null };
  } catch (err) {
    console.warn('[backend] complete_game_session', err);
    return { data: null, error: 'Hasil permainan gagal disimpan.' };
  }
}
