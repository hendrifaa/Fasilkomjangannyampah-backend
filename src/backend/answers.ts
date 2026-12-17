import { getSupabase } from './client';
import { CHAPTER_QUESTION_IDS, type OptionLabel } from './types';

/**
 * Submits one chapter choice. A duplicate answer is an idempotent success:
 * the server already recorded the first answer for that question.
 */
export async function submitChoiceAnswer(
  sessionId: string,
  chapterIndex: number,
  optionLabel: OptionLabel,
): Promise<{ error: string | null; alreadyAnswered?: boolean }> {
  const supabase = getSupabase();
  if (!supabase) return { error: 'Backend belum dikonfigurasi.' };
  const questionId = CHAPTER_QUESTION_IDS[chapterIndex];
  if (!questionId) return { error: 'Bab tidak dikenal.' };

  try {
    const { error } = await supabase.rpc('submit_answer', {
      p_session_id: sessionId,
      p_question_id: questionId,
      p_option_label: optionLabel,
    });
    if (error) {
      if ((error.message ?? '').includes('already_answered')) {
        return { error: null, alreadyAnswered: true };
      }
      console.warn('[backend] submit_answer', error);
      return { error: error.message };
    }
    return { error: null };
  } catch (err) {
    console.warn('[backend] submit_answer', err);
    return { error: 'Jawaban gagal disimpan.' };
  }
}
