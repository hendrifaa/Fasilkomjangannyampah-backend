import { getSupabase } from './client';
import type {
  ReflectionKey,
  StartSessionResult,
  SurveyAnswerValue,
  SurveyPhase,
} from './types';
import type { ReflectionAnswers, SurveyAnswer } from '../game/types';

const REFLECTION_KEYS: readonly ReflectionKey[] = [
  'feelingOthersTrash',
  'habitToChange',
  'whyUserResponsibility',
];

/** Creates a DB session for the current game (previous in-progress session is abandoned server-side). */
export async function startSession(
  preSurvey: SurveyAnswer,
): Promise<{ sessionId: string | null; error: string | null }> {
  const supabase = getSupabase();
  if (!supabase) return { sessionId: null, error: 'Backend belum dikonfigurasi.' };
  try {
    const { data, error } = await supabase.rpc('start_game_session', {
      p_pre_survey: preSurvey ?? null,
    });
    if (error) {
      console.warn('[backend] start_game_session', error);
      return { sessionId: null, error: error.message };
    }
    const result = data as StartSessionResult | null;
    if (!result?.session_id) {
      return { sessionId: null, error: 'Sesi permainan tidak bisa dimulai.' };
    }
    return { sessionId: result.session_id, error: null };
  } catch (err) {
    console.warn('[backend] start_game_session', err);
    return { sessionId: null, error: 'Sesi permainan tidak bisa dimulai.' };
  }
}

/** Marks an open session as abandoned. Errors are intentionally swallowed. */
export async function abandonSession(sessionId: string): Promise<void> {
  const supabase = getSupabase();
  if (!supabase) return;
  try {
    const { error } = await supabase.rpc('abandon_game_session', {
      p_session_id: sessionId,
    });
    if (error) console.warn('[backend] abandon_game_session', error);
  } catch (err) {
    console.warn('[backend] abandon_game_session', err);
  }
}

/** Upserts one survey answer (one row per session + phase). */
export async function saveSurvey(
  sessionId: string,
  phase: SurveyPhase,
  answer: SurveyAnswerValue,
): Promise<{ error: string | null }> {
  const supabase = getSupabase();
  if (!supabase) return { error: 'Backend belum dikonfigurasi.' };
  try {
    const { error } = await supabase.from('user_surveys').upsert(
      { session_id: sessionId, phase, answer },
      { onConflict: 'session_id,phase' },
    );
    if (error) {
      console.warn('[backend] simpan survey', error);
      return { error: error.message };
    }
    return { error: null };
  } catch (err) {
    console.warn('[backend] simpan survey', err);
    return { error: 'Survey gagal disimpan.' };
  }
}

/** Upserts the non-empty reflection answers of the signed-in player. */
export async function saveReflections(
  sessionId: string,
  reflections: ReflectionAnswers,
): Promise<{ error: string | null }> {
  const supabase = getSupabase();
  if (!supabase) return { error: 'Backend belum dikonfigurasi.' };
  try {
    const { data: userData, error: userError } = await supabase.auth.getUser();
    if (userError) {
      console.warn('[backend] getUser', userError);
      return { error: 'Sesi tidak valid. Silakan masuk lagi.' };
    }
    const userId = userData.user?.id;
    if (!userId) return { error: 'Kamu belum masuk.' };

    const rows = REFLECTION_KEYS.filter(
      (key) => reflections[key].trim().length > 0,
    ).map((key) => ({
      session_id: sessionId,
      user_id: userId,
      reflection_question: key,
      reflection_answer: reflections[key],
      is_public: false,
    }));
    if (rows.length === 0) return { error: null };

    const { error } = await supabase
      .from('user_reflections')
      .upsert(rows, { onConflict: 'session_id,reflection_question' });
    if (error) {
      console.warn('[backend] simpan refleksi', error);
      return { error: error.message };
    }
    return { error: null };
  } catch (err) {
    console.warn('[backend] simpan refleksi', err);
    return { error: 'Refleksi gagal disimpan.' };
  }
}
