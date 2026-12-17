import { getSupabase } from './client';
import type {
  GameResult,
  GameSession,
  HistoryEntry,
  Profile,
  PublicSessionSummary,
  UserAnswerWithText,
  UserReflection,
  UserSurvey,
} from './types';

export async function listMySessions(): Promise<{
  data: HistoryEntry[] | null;
  error: string | null;
}> {
  const supabase = getSupabase();
  if (!supabase) return { data: null, error: 'Backend belum dikonfigurasi.' };
  try {
    const { data: sessionRows, error: sessionError } = await supabase
      .from('game_sessions')
      .select('*')
      .order('started_at', { ascending: false });
    if (sessionError) {
      console.warn('[backend] listMySessions', sessionError);
      return { data: null, error: sessionError.message };
    }
    const sessions = (sessionRows ?? []) as GameSession[];
    if (sessions.length === 0) return { data: [], error: null };

    const { data: resultRows, error: resultError } = await supabase
      .from('game_results')
      .select('*')
      .in(
        'session_id',
        sessions.map((session) => session.id),
      );
    if (resultError) {
      console.warn('[backend] listMySessions results', resultError);
      return { data: null, error: resultError.message };
    }
    const results = (resultRows ?? []) as GameResult[];
    const resultBySession = new Map(results.map((result) => [result.session_id, result]));
    const merged: HistoryEntry[] = sessions.map((session) => ({
      session,
      result: resultBySession.get(session.id) ?? null,
    }));
    return { data: merged, error: null };
  } catch (err) {
    console.warn('[backend] listMySessions', err);
    return { data: null, error: 'Riwayat gagal dimuat.' };
  }
}

export async function getSessionDetail(sessionId: string): Promise<{
  data: {
    session: GameSession;
    result: GameResult | null;
    answers: UserAnswerWithText[];
    surveys: UserSurvey[];
    reflections: UserReflection[];
  } | null;
  error: string | null;
}> {
  const supabase = getSupabase();
  if (!supabase) return { data: null, error: 'Backend belum dikonfigurasi.' };
  try {
    const [sessionRes, resultRes, answersRes, surveysRes, reflectionsRes] =
      await Promise.all([
        supabase.from('game_sessions').select('*').eq('id', sessionId).maybeSingle(),
        supabase.from('game_results').select('*').eq('session_id', sessionId).maybeSingle(),
        supabase.rpc('get_public_session_answers', { p_session_id: sessionId }),
        supabase.from('user_surveys').select('*').eq('session_id', sessionId),
        supabase.from('user_reflections').select('*').eq('session_id', sessionId),
      ]);

    const firstError =
      sessionRes.error ??
      resultRes.error ??
      answersRes.error ??
      surveysRes.error ??
      reflectionsRes.error;
    if (firstError) {
      console.warn('[backend] getSessionDetail', firstError);
      return { data: null, error: firstError.message };
    }

    const session = sessionRes.data as GameSession | null;
    if (!session) return { data: null, error: 'Sesi tidak ditemukan.' };

    return {
      data: {
        session,
        result: (resultRes.data as GameResult | null) ?? null,
        answers: (answersRes.data as UserAnswerWithText[] | null) ?? [],
        surveys: (surveysRes.data as UserSurvey[] | null) ?? [],
        reflections: (reflectionsRes.data as UserReflection[] | null) ?? [],
      },
      error: null,
    };
  } catch (err) {
    console.warn('[backend] getSessionDetail', err);
    return { data: null, error: 'Detail sesi gagal dimuat.' };
  }
}

export async function listPublicResults(userId: string): Promise<{
  data: PublicSessionSummary[] | null;
  error: string | null;
}> {
  const supabase = getSupabase();
  if (!supabase) return { data: null, error: 'Backend belum dikonfigurasi.' };
  try {
    const { data, error } = await supabase
      .from('game_results')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });
    if (error) {
      console.warn('[backend] listPublicResults', error);
      return { data: null, error: error.message };
    }
    const rows = (data ?? []) as GameResult[];
    return {
      data: rows.map((row) => ({
        session_id: row.session_id,
        total_score: row.total_score,
        final_grade: row.final_grade,
        responsibility_score: row.responsibility_score,
        cleanliness_score: row.cleanliness_score,
        completed_spots: row.completed_spots,
        completed_at: row.created_at,
      })),
      error: null,
    };
  } catch (err) {
    console.warn('[backend] listPublicResults', err);
    return { data: null, error: 'Hasil pemain gagal dimuat.' };
  }
}

export async function getPublicProfile(
  userId: string,
): Promise<{ data: Profile | null; error: string | null }> {
  const supabase = getSupabase();
  if (!supabase) return { data: null, error: 'Backend belum dikonfigurasi.' };
  try {
    const { data, error } = await supabase
      .from('profiles')
      .select(
        'id, username, display_name, avatar_url, role, share_answers, created_at, updated_at',
      )
      .eq('id', userId)
      .maybeSingle();
    if (error) {
      console.warn('[backend] getPublicProfile', error);
      return { data: null, error: error.message };
    }
    return { data: (data as Profile | null) ?? null, error: null };
  } catch (err) {
    console.warn('[backend] getPublicProfile', err);
    return { data: null, error: 'Profil gagal dimuat.' };
  }
}

export async function getPublicAnswers(
  sessionId: string,
): Promise<{ data: UserAnswerWithText[] | null; error: string | null }> {
  const supabase = getSupabase();
  if (!supabase) return { data: null, error: 'Backend belum dikonfigurasi.' };
  try {
    const { data, error } = await supabase.rpc('get_public_session_answers', {
      p_session_id: sessionId,
    });
    if (error) {
      console.warn('[backend] get_public_session_answers', error);
      return { data: null, error: error.message };
    }
    return { data: (data as UserAnswerWithText[] | null) ?? [], error: null };
  } catch (err) {
    console.warn('[backend] get_public_session_answers', err);
    return { data: null, error: 'Jawaban gagal dimuat.' };
  }
}

export async function getPublicReflections(
  sessionId: string,
): Promise<{ data: UserReflection[] | null; error: string | null }> {
  const supabase = getSupabase();
  if (!supabase) return { data: null, error: 'Backend belum dikonfigurasi.' };
  try {
    const { data, error } = await supabase.rpc('get_public_reflections', {
      p_session_id: sessionId,
    });
    if (error) {
      console.warn('[backend] get_public_reflections', error);
      return { data: null, error: error.message };
    }
    return { data: (data as UserReflection[] | null) ?? [], error: null };
  } catch (err) {
    console.warn('[backend] get_public_reflections', err);
    return { data: null, error: 'Refleksi gagal dimuat.' };
  }
}
