import { getSupabase } from './client';
import type {
  AdminReflectionPage,
  AdminSurveyAnalytics,
  ReflectionKey,
  SurveyDateRange,
} from './types';

/**
 * Translates the Postgres exceptions raised by the admin survey RPCs into the
 * short Indonesian messages the account overlay shows. Anything unknown keeps
 * the original database message so a real failure is never hidden.
 */
function describeError(error: { message?: string } | null): string {
  const message = error?.message ?? '';
  if (message.includes('not_admin')) return 'Halaman ini hanya untuk admin.';
  if (message.includes('invalid_range')) {
    return 'Rentang tanggal tidak valid: tanggal awal melewati tanggal akhir.';
  }
  if (message.includes('invalid_limit')) return 'Jumlah baris tidak valid.';
  if (message.includes('invalid_question')) {
    return 'Pertanyaan refleksi tidak dikenal.';
  }
  if (message.includes('invalid_offset')) return 'Halaman refleksi tidak valid.';
  return message || 'Permintaan gagal diproses.';
}

/**
 * Admin-only aggregate payload for the survey dashboard.
 *
 * Reads public.get_admin_survey_analytics, which checks public.is_admin()
 * server-side. The survey tables keep owner-only RLS, so this RPC is the only
 * sanctioned way for an admin to see other players' answers.
 */
export async function getAdminSurveyAnalytics(
  range: SurveyDateRange = {},
): Promise<{ data: AdminSurveyAnalytics | null; error: string | null }> {
  const supabase = getSupabase();
  if (!supabase) return { data: null, error: 'Backend belum dikonfigurasi.' };

  try {
    const { data, error } = await supabase.rpc('get_admin_survey_analytics', {
      p_from: range.from ?? null,
      p_to: range.to ?? null,
    });

    if (error) {
      console.warn('[backend] get_admin_survey_analytics', error);
      return { data: null, error: describeError(error) };
    }

    return { data: (data as AdminSurveyAnalytics | null) ?? null, error: null };
  } catch (err) {
    console.warn('[backend] get_admin_survey_analytics', err);
    return { data: null, error: 'Hasil survei gagal dimuat.' };
  }
}

/**
 * Paginated free-text reflections for the admin dashboard.
 *
 * `publicOnly` follows the player's own choice (user_reflections.is_public).
 * Admins can also read private ones for moderation; the UI labels which is
 * which and offers the public-only filter.
 */
export async function getAdminReflectionEntries(
  options: {
    range?: SurveyDateRange;
    question?: ReflectionKey | null;
    publicOnly?: boolean;
    limit?: number;
    offset?: number;
  } = {},
): Promise<{ data: AdminReflectionPage | null; error: string | null }> {
  const supabase = getSupabase();
  if (!supabase) return { data: null, error: 'Backend belum dikonfigurasi.' };

  const limit = Math.min(Math.max(options.limit ?? 10, 1), 200);
  const offset = Math.max(options.offset ?? 0, 0);

  try {
    const { data, error } = await supabase.rpc('get_admin_reflection_entries', {
      p_from: options.range?.from ?? null,
      p_to: options.range?.to ?? null,
      p_question: options.question ?? null,
      p_public_only: options.publicOnly ?? false,
      p_limit: limit,
      p_offset: offset,
    });

    if (error) {
      console.warn('[backend] get_admin_reflection_entries', error);
      return { data: null, error: describeError(error) };
    }

    return { data: (data as AdminReflectionPage | null) ?? null, error: null };
  } catch (err) {
    console.warn('[backend] get_admin_reflection_entries', err);
    return { data: null, error: 'Refleksi pemain gagal dimuat.' };
  }
}